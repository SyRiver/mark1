import fsp from 'node:fs/promises'
import path from 'node:path'
import { dshHome, expandHome } from './plugin-settings.js'

let zstdDecompressSync = null
try {
  const zlib = await import('node:zlib')
  zstdDecompressSync = typeof zlib.zstdDecompressSync === 'function' ? zlib.zstdDecompressSync : null
} catch {}

const SESSION_FILE = /\.jsonl(?:\.zst(?:d)?)?$/i

/**
 * DSH appends one zstd frame per event. Decode frame by frame so the same code
 * works on Node versions whose concatenated-frame decoder only returns the
 * first frame, and drop the incomplete tail of a live session instead of
 * losing the whole file.
 */
async function decompressZstd(raw) {
  if (!zstdDecompressSync) throw new Error('zstd support is not available in this Node.js')
  const magic = Buffer.from([0x28, 0xb5, 0x2f, 0xfd])
  const offsets = []
  let from = 0
  while (true) {
    const index = raw.indexOf(magic, from)
    if (index < 0) break
    offsets.push(index)
    from = index + 1
  }
  if (!offsets.length) return zstdDecompressSync(raw).toString('utf8')
  const chunks = []
  for (let index = 0; index < offsets.length; index++) {
    const end = index + 1 < offsets.length ? offsets[index + 1] : raw.length
    const segment = raw.subarray(offsets[index], end)
    try {
      const output = zstdDecompressSync(segment)
      if (output && output.length) chunks.push(output)
    } catch {}
  }
  if (!chunks.length) throw new Error('zstd data has no complete frame')
  return Buffer.concat(chunks).toString('utf8')
}

function tokenNumber(value) {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? Math.round(number) : 0
}

function usageTotals(usage) {
  if (!usage || typeof usage !== 'object') return null
  const input = tokenNumber(usage.inputTokens)
  const output = tokenNumber(usage.outputTokens)
  const cacheRead = tokenNumber(usage.cacheReadTokens)
  const cacheWrite = tokenNumber(usage.cacheWriteTokens)
  const total = input + output + cacheRead + cacheWrite
  if (!total && usage.totalTokens === undefined) return null
  return { input, output, cacheRead, cacheWrite, total }
}

function priceOf(pricing, provider, model, usage) {
  if (!usage) return null
  const keys = [`${provider}/${model}`, model]
  let entry = null
  for (const key of keys) {
    if (pricing && pricing[key]) {
      entry = pricing[key]
      break
    }
  }
  if (!entry && String(model).toLowerCase().includes('deepseek-flash')) {
    entry = pricing && pricing['deepseek-account/deepseek-flash']
  }
  if (!entry) return null
  if (entry.blended !== undefined) return (usage.total * Number(entry.blended)) / 1_000_000
  const inputPrice = Number(entry.input) || 0
  const cacheReadPrice = entry.cache_read !== undefined ? Number(entry.cache_read) || 0 : inputPrice
  const cacheWritePrice = entry.cache_write !== undefined ? Number(entry.cache_write) || 0 : inputPrice
  const outputPrice = Number(entry.output) || 0
  return (
    (usage.input * inputPrice +
      usage.cacheRead * cacheReadPrice +
      usage.cacheWrite * cacheWritePrice +
      usage.output * outputPrice) /
    1_000_000
  )
}

function streamStats(stream) {
  let first = null
  let last = null
  let decodeMs = 0
  if (Array.isArray(stream)) {
    for (const part of stream) {
      if (!part || typeof part !== 'object') continue
      if (typeof part.time === 'number') {
        if (first === null) first = part.time
        last = part.time
      }
      if (Array.isArray(part.dt)) {
        for (const delta of part.dt) {
          const number = Number(delta)
          if (Number.isFinite(number) && number > 0) decodeMs += number
        }
      }
    }
  }
  return { first, last, decodeMs }
}

async function collectFiles(root) {
  const out = []
  const stack = [root]
  while (stack.length) {
    const directory = stack.pop()
    let entries
    try {
      entries = await fsp.readdir(directory, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      const full = path.join(directory, entry.name)
      if (entry.isDirectory()) stack.push(full)
      else if (entry.isFile() && SESSION_FILE.test(entry.name)) out.push(full)
    }
  }
  return out
}

function parseSessionText(text, sessionId, filePath, pricing) {
  const now = Date.now()
  const todayStart = new Date()
  todayStart.setHours(0, 0, 0, 0)
  const todayMs = todayStart.getTime()

  let title = ''
  let cwd = ''
  let createdAt = 0
  let lastAt = 0
  let provider = ''
  let model = ''
  let turnOpen = false
  let stepStartAt = 0
  let lastTps = null
  let lastTtft = null
  let todayInput = 0
  let todayOutput = 0
  let todayCacheRead = 0
  let todayCacheWrite = 0
  let todayCost = 0
  let todayCostKnown = true
  let totalTokens = 0
  let totalCost = 0
  let totalCostKnown = true
  const todayTurns = new Set()
  let todaySteps = 0

  const lines = text.split(/\r?\n/)
  for (const line of lines) {
    if (!line) continue
    let event
    try {
      event = JSON.parse(line)
    } catch {
      continue
    }
    if (!event || typeof event !== 'object') continue
    const type = event.type
    const time = Number(event.time) || 0
    if (time > lastAt) lastAt = time

    if (type === 'session') {
      if (event.id) sessionId = String(event.id)
      if (event.cwd) cwd = String(event.cwd)
      if (event.createdAt) createdAt = Number(event.createdAt) || createdAt
      continue
    }
    if (type === 'session/title' && event.data && event.data.title) {
      title = String(event.data.title)
      continue
    }
    if (type === 'request/header' && event.data && event.data.header && event.data.header.config) {
      if (event.data.header.config.provider) provider = String(event.data.header.config.provider)
      if (event.data.header.config.model) model = String(event.data.header.config.model)
      continue
    }
    if (type === 'turn/start') {
      turnOpen = true
      continue
    }
    if (type === 'turn/end') {
      turnOpen = false
      continue
    }
    if (type === 'step/start') {
      stepStartAt = time
      continue
    }
    if (type !== 'assistant/message') continue
    const usage = usageTotals(event.data && event.data.usage)
    if (!usage) continue
    const messageModel = (event.data && event.data.header && event.data.header.config && event.data.header.config.model) || model
    const messageProvider = (event.data && event.data.header && event.data.header.config && event.data.header.config.provider) || provider
    const cost = priceOf(pricing, messageProvider, messageModel, usage)
    const effectiveCost = cost === null ? null : cost
    totalTokens += usage.total
    if (effectiveCost === null) totalCostKnown = false
    else totalCost += effectiveCost

    if (time >= todayMs) {
      todayInput += usage.input
      todayOutput += usage.output
      todayCacheRead += usage.cacheRead
      todayCacheWrite += usage.cacheWrite
      todayCost += effectiveCost === null ? 0 : effectiveCost
      if (effectiveCost === null) todayCostKnown = false
      if (event.data && event.data.turn !== undefined) todayTurns.add(Number(event.data.turn))
      todaySteps++
      const stats = streamStats(event.data && event.data.stream)
      if (stats.decodeMs > 0 && usage.output > 0) {
        lastTps = usage.output / (stats.decodeMs / 1000)
      }
      if (stats.first !== null && stepStartAt > 0 && stats.first >= stepStartAt) {
        lastTtft = (stats.first - stepStartAt) / 1000
      }
    }
  }

  const todayTokens = todayInput + todayOutput + todayCacheRead + todayCacheWrite
  const live = turnOpen && now - lastAt < 60_000
  return {
    sessionId,
    path: filePath,
    title,
    cwd,
    createdAt,
    lastAt,
    provider,
    model,
    live,
    generatingForS: live ? Math.max(0, (now - lastAt) / 1000) : null,
    tps: lastTps,
    ttft: lastTtft,
    todayTokens,
    todayInput,
    todayOutput,
    todayCacheRead,
    todayCacheWrite,
    todayCost: todayCostKnown ? todayCost : null,
    todayTurns: todayTurns.size,
    todaySteps,
    totalTokens,
    totalCost: totalCostKnown ? totalCost : null,
    turnOpen,
  }
}

export class DshUsage {
  constructor(settings) {
    this.settings = settings
    this.cache = null
    this.cacheAt = 0
    this.fileCache = new Map()
    this.account = null
    this.lastError = ''
  }

  setSettings(settings) {
    this.settings = settings
    this.fileCache.clear()
    this.cache = null
    this.cacheAt = 0
  }

  setAccount(account) {
    this.account = account
  }

  async snapshot(force = false) {
    if (!force && this.cache && Date.now() - this.cacheAt < 5000) return this.cache
    if (force) this.fileCache.clear()
    const started = Date.now()
    this.lastError = ''
    const configured = this.settings.dsh.sessionsDir
    const root = configured === '~/.dsh/sessions'
      ? path.join(dshHome(), 'sessions')
      : expandHome(configured)
    let files = []
    try {
      files = await collectFiles(root)
    } catch (error) {
      this.lastError = error instanceof Error ? error.message : String(error)
    }
    const recent = []
    for (const file of files) {
      let stat
      try {
        stat = await fsp.stat(file)
      } catch {
        continue
      }
      recent.push({ file, mtimeMs: stat.mtimeMs, size: stat.size })
    }
    recent.sort((a, b) => b.mtimeMs - a.mtimeMs)
    const dayStart = new Date()
    dayStart.setHours(0, 0, 0, 0)
    const candidates = recent
      .filter((item, index) => item.mtimeMs >= dayStart.getTime() || index < 12)
      .slice(0, 300)

    const parsed = []
    for (const item of candidates) {
      const cacheKey = item.file
      const cached = this.fileCache.get(cacheKey)
      if (cached && cached.mtimeMs === item.mtimeMs && cached.size === item.size) {
        parsed.push(cached.session)
        continue
      }
      let session = null
      try {
        const raw = await fsp.readFile(item.file)
        let text
        if (item.file.toLowerCase().endsWith('.zst') || item.file.toLowerCase().endsWith('.zstd')) {
          text = await decompressZstd(raw)
        } else {
          text = raw.toString('utf8')
        }
        if (!text) throw new Error('decompressed session is empty')
        session = parseSessionText(text, path.basename(path.dirname(item.file)), item.file, this.settings.dsh.pricing)
      } catch (error) {
        this.lastError = error instanceof Error ? error.message : String(error)
      }
      if (session) {
        this.fileCache.set(cacheKey, { mtimeMs: item.mtimeMs, size: item.size, session })
        parsed.push(session)
      }
    }

    const todaySessions = parsed.filter((session) => session.todayTokens > 0 || session.todayTurns > 0)
    const withPricing = []
    for (const session of parsed) {
      let cost = null
      if (session.totalCost !== null) cost = session.totalCost
      withPricing.push({ ...session, totalCost: cost })
    }
    const recentTasks = [...withPricing]
      .filter((session) => session.todayTokens > 0 || session.turnOpen || Date.now() - session.lastAt < 86400000)
      .sort((a, b) => b.lastAt - a.lastAt)
      .slice(0, 3)
      .map((session, index) => ({
        id: session.sessionId,
        title: this.settings.maskTaskTitles
          ? `Task ${index + 1}`
          : session.title || `Session ${session.sessionId.slice(-6)}`,
        workspace: this.settings.maskTaskTitles ? '' : session.cwd,
        model: session.model,
        tokens: session.totalTokens,
        todayTokens: session.todayTokens,
        cost: session.totalCost,
        steps: session.todaySteps,
        updatedAt: session.lastAt,
        live: session.live,
        generatingForS: session.generatingForS,
        tps: session.tps,
      }))

    const todayTokens = todaySessions.reduce((sum, session) => sum + session.todayTokens, 0)
    const todayInput = todaySessions.reduce((sum, session) => sum + session.todayInput, 0)
    const todayOutput = todaySessions.reduce((sum, session) => sum + session.todayOutput, 0)
    const todayCacheRead = todaySessions.reduce((sum, session) => sum + session.todayCacheRead, 0)
    const todayCacheWrite = todaySessions.reduce((sum, session) => sum + session.todayCacheWrite, 0)
    const todayTurns = todaySessions.reduce((sum, session) => sum + session.todayTurns, 0)
    const todaySteps = todaySessions.reduce((sum, session) => sum + session.todaySteps, 0)
    const todayCosts = todaySessions.filter((session) => session.todayCost !== null)
    const todayCost = todayCosts.length === todaySessions.length && todaySessions.length > 0
      ? todayCosts.reduce((sum, session) => sum + session.todayCost, 0)
      : null
    const live = parsed.find((session) => session.live) || null
    const latest = parsed.sort((a, b) => b.lastAt - a.lastAt)[0] || null

    const result = {
      available: files.length > 0,
      note: files.length ? '' : `No DSH sessions found at ${root}`,
      root,
      scannedSessions: candidates.length,
      scanMs: Date.now() - started,
      todayTokens,
      todayInput,
      todayOutput,
      todayCacheRead,
      todayCacheWrite,
      todayCost,
      todayTurns,
      todaySteps,
      todayTasks: todaySessions.length,
      live: Boolean(live),
      generatingForS: live ? live.generatingForS : null,
      tps: live ? live.tps : latest ? latest.tps : null,
      ttft: live ? live.ttft : latest ? latest.ttft : null,
      model: latest ? latest.model : '',
      provider: latest ? latest.provider : '',
      lastActivity: latest ? latest.lastAt : 0,
      recent: recentTasks,
      balance: this.account ? this.account.balance : null,
      bonus: this.account ? this.account.bonus : null,
      currency: this.account ? this.account.currency : 'CNY',
      accountUpdatedAt: this.account ? this.account.updatedAt : '',
      accountError: this.account ? this.account.error : '',
      lastError: this.lastError,
    }
    this.cache = result
    this.cacheAt = Date.now()
    return result
  }
}

export { parseSessionText }





