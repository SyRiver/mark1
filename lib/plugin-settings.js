import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const USAGE_RECORD_KEY = 'agent-pulse/usage'

export const DEFAULT_AGENTS = [
  {
    id: 'codex',
    name: 'Codex',
    color: '#22c55e',
    processNames: ['codex.exe', 'chatgpt.exe', 'codex-computer-use-swift.exe', 'codex-windows-sandbox-service.exe'],
    cmdlineKeywords: ['@openai/codex', '\\codex\\', 'openai.codex'],
    enabled: true,
  },
  {
    id: 'mimo',
    name: 'MiMo',
    color: '#38bdf8',
    processNames: ['xiaomi mimo.exe', 'mimo.exe', 'mimo-desktop.exe', 'mimocode.exe'],
    cmdlineKeywords: ['xiaomi mimo', 'mimocode', 'mimo-desktop'],
    enabled: true,
  },
  {
    id: 'deepseek-harness',
    name: 'DeepSeek Harness',
    color: '#a78bfa',
    processNames: ['deepseek harness.exe'],
    cmdlineKeywords: ['dsh-desktop', 'deepseek harness', '\\dsh\\'],
    enabled: true,
  },
  {
    id: 'workbuddy',
    name: 'WorkBuddy',
    color: '#f59e0b',
    processNames: ['workbuddy.exe'],
    cmdlineKeywords: ['\\workbuddy\\', '.workbuddy'],
    enabled: true,
  },
]

export const DEFAULT_SETTINGS = {
  version: 1,
  enabled: true,
  refreshMs: 1000,
  temperatureMode: 'auto',
  showDsh: true,
  showAgents: true,
  hideOffline: false,
  maskTaskTitles: true,
  usage: {
    enabled: false,
    label: 'My relay',
    provider: 'auto',
    baseUrl: '',
    currency: 'USD',
    monthlyBudget: 0,
    custom: {
      balanceUrl: '',
      usageUrl: '',
      balancePath: '',
      todayCostPath: '',
      todayTokensPath: '',
      todayRequestsPath: '',
    },
  },
  dsh: {
    sessionsDir: '~/.dsh/sessions',
    pricing: {
      'deepseek-account/deepseek-flash': { input: 2.0, cache_read: 0.2, output: 3.0 },
    },
  },
  agents: DEFAULT_AGENTS,
}

const PROVIDERS = new Set(['auto', 'oneapi', 'deepseek', 'openrouter', 'custom'])
const TEMP_MODES = new Set(['auto', 'hwinfo', 'lhm', 'acpi', 'off'])
const CURRENCIES = new Set(['USD', 'CNY'])

function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

function clampInt(value, min, max, fallback) {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.max(min, Math.min(max, Math.round(number)))
}

function clampNumber(value, min, max, fallback) {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.max(min, Math.min(max, number))
}

function text(value, maxLength) {
  if (typeof value !== 'string') return ''
  return value.trim().slice(0, maxLength)
}

function isHttpUrl(value) {
  try {
    const url = new URL(value)
    if (url.protocol === 'https:') return true
    if (url.protocol !== 'http:') return false
    const host = url.hostname.toLowerCase()
    return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1'
  } catch {
    return false
  }
}

export function dshHome() {
  return process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
}

export function dataDir() {
  return path.join(dshHome(), 'agent-pulse')
}

export function settingsPath() {
  return path.join(dataDir(), 'settings.json')
}

export function rulesPath() {
  return path.join(dataDir(), 'rules.json')
}

export function expandHome(value) {
  const raw = String(value || '').trim()
  if (raw === '~') return os.homedir()
  if (raw.startsWith('~/') || raw.startsWith('~\\')) return path.join(os.homedir(), raw.slice(2))
  return raw
}

export function loadSettings() {
  const defaults = clone(DEFAULT_SETTINGS)
  try {
    const raw = fs.readFileSync(settingsPath(), 'utf8')
    const parsed = JSON.parse(raw)
    return normalizeSettings(parsed, defaults, { trusted: true })
  } catch {
    return defaults
  }
}

export function saveSettings(settings) {
  fs.mkdirSync(dataDir(), { recursive: true })
  const target = settingsPath()
  const temporary = `${target}.tmp-${process.pid}-${Date.now()}`
  fs.writeFileSync(temporary, JSON.stringify(settings, null, 2), { encoding: 'utf8', mode: 0o600 })
  fs.renameSync(temporary, target)
}

export function saveRules(agents) {
  fs.mkdirSync(dataDir(), { recursive: true })
  const target = rulesPath()
  const temporary = `${target}.tmp-${process.pid}-${Date.now()}`
  fs.writeFileSync(temporary, JSON.stringify(agents, null, 2), { encoding: 'utf8', mode: 0o600 })
  fs.renameSync(temporary, target)
}

/**
 * Merge a user patch over `current`. Unknown keys are ignored; values are
 * bounded so a malformed settings file cannot break the host.
 */
export function normalizeSettings(patch, current = DEFAULT_SETTINGS, options = {}) {
  const base = clone(current)
  const source = patch && typeof patch === 'object' ? patch : {}
  const out = clone(base)

  if ('enabled' in source) out.enabled = Boolean(source.enabled)
  if ('refreshMs' in source) out.refreshMs = clampInt(source.refreshMs, 500, 5000, base.refreshMs)
  if ('temperatureMode' in source) {
    const mode = String(source.temperatureMode || '').toLowerCase()
    if (TEMP_MODES.has(mode)) out.temperatureMode = mode
  }
  if ('showDsh' in source) out.showDsh = Boolean(source.showDsh)
  if ('showAgents' in source) out.showAgents = Boolean(source.showAgents)
  if ('hideOffline' in source) out.hideOffline = Boolean(source.hideOffline)
  if ('maskTaskTitles' in source) out.maskTaskTitles = Boolean(source.maskTaskTitles)

  if (source.usage && typeof source.usage === 'object') {
    const usage = source.usage
    if ('enabled' in usage) out.usage.enabled = Boolean(usage.enabled)
    if ('label' in usage) out.usage.label = text(usage.label, 40) || base.usage.label
    if ('provider' in usage) {
      const provider = String(usage.provider || '').toLowerCase()
      if (PROVIDERS.has(provider)) out.usage.provider = provider
    }
    if ('baseUrl' in usage) {
      const value = text(usage.baseUrl, 500)
      if (value && !isHttpUrl(value)) throw new Error('Base URL must use HTTPS, or HTTP on localhost.')
      out.usage.baseUrl = value
    }
    if ('currency' in usage) {
      const currency = String(usage.currency || '').toUpperCase()
      if (CURRENCIES.has(currency)) out.usage.currency = currency
    }
    if ('monthlyBudget' in usage) {
      out.usage.monthlyBudget = clampNumber(usage.monthlyBudget, 0, 1e9, 0)
    }
    if (usage.custom && typeof usage.custom === 'object') {
      const custom = usage.custom
      for (const key of ['balanceUrl', 'usageUrl']) {
        if (key in custom) {
          const value = text(custom[key], 500)
          if (value && !isHttpUrl(value)) throw new Error('Custom URL must use HTTPS, or HTTP on localhost.')
          out.usage.custom[key] = value
        }
      }
      for (const key of ['balancePath', 'todayCostPath', 'todayTokensPath', 'todayRequestsPath']) {
        if (key in custom) out.usage.custom[key] = text(custom[key], 200)
      }
    }
  }

  if (source.dsh && typeof source.dsh === 'object') {
    if ('sessionsDir' in source.dsh) {
      out.dsh.sessionsDir = text(source.dsh.sessionsDir, 500) || base.dsh.sessionsDir
    }
    if (source.dsh.pricing && typeof source.dsh.pricing === 'object') {
      const pricing = {}
      for (const [key, value] of Object.entries(source.dsh.pricing)) {
        if (!value || typeof value !== 'object') continue
        const entry = {}
        for (const field of ['input', 'cache_read', 'cache_write', 'output', 'blended']) {
          if (value[field] !== undefined) {
            const number = Number(value[field])
            if (Number.isFinite(number) && number >= 0) entry[field] = number
          }
        }
        if (Object.keys(entry).length) pricing[String(key).slice(0, 200)] = entry
      }
      if (Object.keys(pricing).length) out.dsh.pricing = pricing
    }
  }

  if (Array.isArray(source.agents)) {
    const agents = []
    for (const rule of source.agents.slice(0, 20)) {
      if (!rule || typeof rule !== 'object') continue
      const id = text(rule.id, 40)
      const name = text(rule.name, 40)
      if (!id || !name) continue
      agents.push({
        id,
        name,
        color: /^#[0-9a-f]{6}$/i.test(String(rule.color || '')) ? String(rule.color) : '#38bdf8',
        processNames: Array.isArray(rule.processNames)
          ? rule.processNames.map((item) => text(item, 120)).filter(Boolean).slice(0, 20)
          : [],
        cmdlineKeywords: Array.isArray(rule.cmdlineKeywords)
          ? rule.cmdlineKeywords.map((item) => text(item, 120)).filter(Boolean).slice(0, 20)
          : [],
        enabled: rule.enabled !== false,
      })
    }
    if (agents.length) out.agents = agents
  }

  out.version = 1
  return out
}

/** Configuration safe to send to the browser. The API key is intentionally absent. */
export function publicSettings(settings) {
  return {
    enabled: settings.enabled,
    refreshMs: settings.refreshMs,
    temperatureMode: settings.temperatureMode,
    showDsh: settings.showDsh,
    showAgents: settings.showAgents,
    hideOffline: settings.hideOffline,
    maskTaskTitles: settings.maskTaskTitles,
    usage: clone(settings.usage),
    dsh: { sessionsDir: settings.dsh.sessionsDir },
    agents: clone(settings.agents),
  }
}

export async function readStoredKey(ctx) {
  try {
    const record = await ctx.credentials.readRecord(USAGE_RECORD_KEY)
    if (record && record.kind === 'api-key' && typeof record.key === 'string') return record.key
  } catch {}
  return process.env.AGENT_PULSE_API_KEY || ''
}

export async function storeKey(ctx, key) {
  const value = String(key || '').trim()
  if (!value) throw new Error('API key cannot be empty.')
  await ctx.credentials.modifyRecord(USAGE_RECORD_KEY, async () => ({ kind: 'api-key', key: value }))
}

export async function clearStoredKey(ctx) {
  await ctx.credentials.deleteRecord(USAGE_RECORD_KEY)
}
