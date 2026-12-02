import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'
import { rulesPath, saveRules } from './plugin-settings.js'

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function cpuSample() {
  let idle = 0
  let total = 0
  for (const cpu of os.cpus()) {
    for (const value of Object.values(cpu.times)) total += Number(value) || 0
    idle += Number(cpu.times.idle) || 0
  }
  return { idle, total }
}

function percent(used, total) {
  if (!total) return 0
  return Math.max(0, Math.min(100, (used / total) * 100))
}

export class Monitor {
  constructor(settings) {
    this.settings = settings
    this.child = null
    this.reader = null
    this.latest = null
    this.lastLineAt = 0
    this.lastError = ''
    this.stopping = false
    this.generation = 0
    this.restartTimer = null
    this.backoffMs = 1000
    this.cpuPrev = cpuSample()
    this.cpuValue = 0
    this.cpuAt = 0
  }

  start() {
    if (!this.settings.enabled) return
    if (process.platform !== 'win32') return
    this.stopping = false
    this.writeRules()
    this.spawnHelper()
  }

  setSettings(settings) {
    const previous = this.settings
    this.settings = settings
    this.writeRules()
    const intervalChanged = previous.refreshMs !== settings.refreshMs
    const tempChanged = previous.temperatureMode !== settings.temperatureMode
    const agentsChanged = JSON.stringify(previous.agents) !== JSON.stringify(settings.agents)
    if (!settings.enabled) {
      this.stop()
      return
    }
    if (!this.child) {
      this.start()
      return
    }
    if (intervalChanged || tempChanged || agentsChanged) this.restart()
  }

  writeRules() {
    try {
      saveRules(this.settings.agents)
    } catch {}
  }

  scriptPath() {
    return path.join(PACKAGE_ROOT, 'monitor.ps1')
  }

  spawnHelper() {
    if (this.stopping || process.platform !== 'win32') return
    const script = this.scriptPath()
    if (!fs.existsSync(script)) {
      this.lastError = 'monitor.ps1 is missing'
      return
    }
    const powershell =
      process.env.SystemRoot
        ? path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
        : 'powershell.exe'
    const interval = Math.max(500, Math.min(5000, Number(this.settings.refreshMs) || 1000))
    const args = [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      script,
      '-IntervalMs',
      String(interval),
      '-RulesPath',
      rulesPath(),
      '-TempMode',
      String(this.settings.temperatureMode || 'auto'),
    ]
    let child
    try {
      child = spawn(powershell, args, {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    } catch (error) {
      this.lastError = error instanceof Error ? error.message : String(error)
      this.scheduleRestart()
      return
    }
    const generation = ++this.generation
    this.child = child
    this.lastError = ''
    const reader = readline.createInterface({ input: child.stdout })
    this.reader = reader
    reader.on('line', (line) => this.onLine(line))
    const errors = []
    child.stderr.on('data', (chunk) => {
      const text = String(chunk || '').trim()
      if (!text) return
      errors.push(text)
      while (errors.length > 12) errors.shift()
      this.lastError = errors.join('\n').slice(0, 3000)
    })
    child.on('error', (error) => {
      if (generation !== this.generation) return
      this.lastError = error instanceof Error ? error.message : String(error)
      this.child = null
      this.scheduleRestart()
    })
    child.on('exit', () => {
      if (generation !== this.generation) return
      this.child = null
      if (this.reader) {
        try { this.reader.close() } catch {}
        this.reader = null
      }
      if (!this.stopping) this.scheduleRestart()
    })
  }

  onLine(line) {
    const trimmed = String(line || '').trim()
    if (!trimmed.startsWith('{')) return
    let payload
    try {
      payload = JSON.parse(trimmed)
    } catch {
      return
    }
    if (!payload || typeof payload !== 'object') return
    this.latest = payload
    this.lastLineAt = Date.now()
    this.backoffMs = 1000
  }

  scheduleRestart() {
    if (this.stopping || this.restartTimer) return
    const delay = this.backoffMs
    this.backoffMs = Math.min(15000, Math.round(this.backoffMs * 1.8))
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null
      this.spawnHelper()
    }, delay)
  }

  restart() {
    if (!this.child) {
      this.start()
      return
    }
    this.generation++
    try { this.child.kill() } catch {}
    this.child = null
    this.latest = null
    this.lastLineAt = 0
    if (this.restartTimer) {
      clearTimeout(this.restartTimer)
      this.restartTimer = null
    }
    setTimeout(() => {
      if (!this.stopping) this.spawnHelper()
    }, 120)
  }

  snapshot() {
    const now = Date.now()
    if (now - this.cpuAt >= 350) {
      const current = cpuSample()
      const deltaTotal = current.total - this.cpuPrev.total
      const deltaIdle = current.idle - this.cpuPrev.idle
      this.cpuPrev = current
      this.cpuAt = now
      this.cpuValue = deltaTotal > 0 ? percent(deltaTotal - deltaIdle, deltaTotal) : 0
    }
    const totalMem = os.totalmem()
    const freeMem = os.freemem()
    const usedMem = Math.max(0, totalMem - freeMem)
    const stale = !this.lastLineAt || now - this.lastLineAt > 8000
    const latest = this.latest || {}
    let temp = latest.temp
    if (!temp) {
      temp = {
        value: null,
        source: '',
        state: process.platform === 'win32' ? 'unavailable' : 'off',
        detail: process.platform === 'win32' ? 'temperature sampler is starting' : 'Windows-only feature',
      }
    } else if (stale && temp.state === 'ok') {
      temp = { value: null, source: temp.source, state: 'unavailable', detail: 'temperature sampler is not responding' }
    }
    const agents = stale ? [] : Array.isArray(latest.agents) ? latest.agents : []
    return {
      ts: now,
      cpu: { percent: Number(this.cpuValue.toFixed(1)), cores: os.cpus().length },
      mem: {
        usedGb: Number((usedMem / 1024 ** 3).toFixed(1)),
        totalGb: Number((totalMem / 1024 ** 3).toFixed(1)),
        percent: Number(percent(usedMem, totalMem).toFixed(1)),
      },
      net: {
        upBps: Number(latest.net && latest.net.up) || 0,
        downBps: Number(latest.net && latest.net.down) || 0,
      },
      temp,
      agents,
      procTotal: Number(latest.procTotal) || 0,
      sampleMs: Number(latest.sampleMs) || 0,
      platform: process.platform,
      stale,
      helper: {
        running: Boolean(this.child),
        ageMs: this.lastLineAt ? now - this.lastLineAt : null,
        error: this.lastError || '',
      },
    }
  }

  stop() {
    this.stopping = true
    if (this.restartTimer) {
      clearTimeout(this.restartTimer)
      this.restartTimer = null
    }
    if (this.reader) {
      try { this.reader.close() } catch {}
      this.reader = null
    }
    if (this.child) {
      this.generation++
      try { this.child.kill() } catch {}
      this.child = null
    }
  }
}

