const USER_AGENT = 'AgentPulse/0.1'

function maskKey(key) {
  const value = String(key || '').trim()
  if (value.length <= 8) return value ? '****' : ''
  return `${value.slice(0, 4)}...${value.slice(-4)}`
}

function isoDate(date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

async function requestJson(url, headers, timeoutMs = 12000) {
  let response
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    response = await fetch(url, {
      headers: { accept: 'application/json', 'user-agent': USER_AGENT, ...headers },
      signal: controller.signal,
      redirect: 'error',
    })
  } catch {
    throw new Error('Cannot reach the usage endpoint (network error)')
  } finally {
    clearTimeout(timer)
  }
  let text = ''
  try {
    text = await response.text()
  } catch {}
  let payload
  try {
    payload = text ? JSON.parse(text) : {}
  } catch {
    payload = null
  }
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error(`API key rejected (HTTP ${response.status})`)
    }
    throw new Error(`Usage endpoint returned HTTP ${response.status}`)
  }
  if (!payload || typeof payload !== 'object') throw new Error('Usage endpoint did not return JSON')
  return payload
}

function numberOrNull(value) {
  if (value === null || value === undefined || value === '') return null
  const number = Number(String(value).replace(/,/g, ''))
  return Number.isFinite(number) ? number : null
}

function money(value) {
  return value === null ? null : Math.round(value * 1e6) / 1e6
}

function baseCandidates(baseUrl) {
  const clean = String(baseUrl || '').trim().replace(/\/+$/, '')
  if (!clean) return []
  const candidates = [clean]
  if (/\/v1$/i.test(clean)) candidates.push(clean.replace(/\/v1$/i, ''))
  else candidates.push(`${clean}/v1`)
  return [...new Set(candidates)]
}

async function fetchOneApi(settings, key) {
  const bases = baseCandidates(settings.usage.baseUrl)
  if (!bases.length) throw new Error('Relay base URL is empty')
  const headers = { authorization: `Bearer ${key}` }
  const monthStart = new Date()
  monthStart.setDate(1)
  const today = isoDate(new Date())
  const month = isoDate(monthStart)

  let limit = null
  let subscription = null
  let subscriptionError = ''
  for (const base of bases) {
    try {
      const payload = await requestJson(`${base}/dashboard/billing/subscription`, headers)
      const candidate = numberOrNull(payload.hard_limit_usd) ?? numberOrNull(payload.system_hard_limit_usd)
      if (candidate !== null) {
        limit = candidate
        subscription = payload
        break
      }
    } catch (error) {
      subscriptionError = error instanceof Error ? error.message : String(error)
    }
  }

  let monthCost = null
  let todayCost = null
  let usageNote = ''
  for (const base of bases) {
    try {
      const monthPayload = await requestJson(
        `${base}/dashboard/billing/usage?start_date=${month}&end_date=${today}`,
        headers,
      )
      const raw = numberOrNull(monthPayload.total_usage)
      if (raw !== null) monthCost = raw / 100
      break
    } catch (error) {
      usageNote = error instanceof Error ? error.message : String(error)
    }
  }
  for (const base of bases) {
    try {
      const dayPayload = await requestJson(
        `${base}/dashboard/billing/usage?start_date=${today}&end_date=${today}`,
        headers,
      )
      const raw = numberOrNull(dayPayload.total_usage)
      if (raw !== null) todayCost = raw / 100
      break
    } catch {}
  }

  if (limit === null && monthCost === null && todayCost === null) {
    throw new Error(subscriptionError || usageNote || 'The relay did not expose a billing endpoint')
  }
  const remaining = limit !== null && monthCost !== null ? limit - monthCost : null
  return {
    ok: true,
    provider: 'oneapi',
    currency: 'USD',
    balance: remaining,
    remaining,
    limit,
    monthCost: money(monthCost),
    todayCost: money(todayCost),
    todayTokens: null,
    todayRequests: null,
    note: subscription ? '' : 'The relay exposes usage but not a balance.',
  }
}

async function fetchDeepSeek(settings, key) {
  const clean = String(settings.usage.baseUrl || 'https://api.deepseek.com').trim().replace(/\/+$/, '')
  const bases = []
  if (clean) bases.push(clean.replace(/\/v1$/i, ''))
  if (!bases.includes('https://api.deepseek.com')) bases.push('https://api.deepseek.com')
  const headers = { authorization: `Bearer ${key}` }
  let lastError = null
  for (const base of bases) {
    try {
      const payload = await requestJson(`${base}/user/balance`, headers)
      const infos = Array.isArray(payload.balance_infos) ? payload.balance_infos : []
      if (!infos.length) throw new Error('DeepSeek balance response has no balance_infos')
      const preferred = infos.find((item) => String(item.currency).toUpperCase() === 'CNY') || infos[0]
      const balance = numberOrNull(preferred.total_balance)
      return {
        ok: true,
        provider: 'deepseek',
        currency: String(preferred.currency || 'CNY').toUpperCase(),
        balance,
        remaining: balance,
        limit: null,
        monthCost: null,
        todayCost: null,
        todayTokens: null,
        todayRequests: null,
        bonus: numberOrNull(preferred.granted_balance),
        note: payload.is_available === false ? 'The account balance is not available.' : '',
      }
    } catch (error) {
      lastError = error
    }
  }
  throw lastError || new Error('DeepSeek balance endpoint failed')
}

async function fetchOpenRouter(settings, key) {
  const headers = { authorization: `Bearer ${key}` }
  const payload = await requestJson('https://openrouter.ai/api/v1/auth/key', headers)
  const data = payload.data && typeof payload.data === 'object' ? payload.data : payload
  const used = numberOrNull(data.usage)
  const limit = numberOrNull(data.limit)
  const remaining = numberOrNull(data.limit_remaining) ?? (limit !== null && used !== null ? limit - used : null)
  return {
    ok: true,
    provider: 'openrouter',
    currency: 'USD',
    balance: remaining,
    remaining,
    limit,
    monthCost: money(used),
    todayCost: null,
    todayTokens: null,
    todayRequests: null,
    note: data.is_free_tier ? 'This key is on the OpenRouter free tier.' : '',
  }
}

function getPath(value, path) {
  if (!path) return undefined
  let current = value
  const parts = String(path).replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean)
  for (const part of parts) {
    if (current === null || current === undefined) return undefined
    current = current[part]
  }
  return current
}

async function fetchCustom(settings, key) {
  const custom = settings.usage.custom || {}
  const today = isoDate(new Date())
  const monthStart = new Date()
  monthStart.setDate(1)
  const month = isoDate(monthStart)
  const replace = (value) =>
    String(value || '')
      .replaceAll('{date}', today)
      .replaceAll('{start}', month)
      .replaceAll('{end}', today)
  const balanceUrl = replace(custom.balanceUrl || settings.usage.baseUrl)
  if (!balanceUrl) throw new Error('Custom provider needs a balance URL or base URL')
  const usageUrl = custom.usageUrl ? replace(custom.usageUrl) : ''
  const headers = { authorization: `Bearer ${key}` }
  const balanceJson = await requestJson(balanceUrl, headers)
  const usageJson = usageUrl && usageUrl !== balanceUrl ? await requestJson(usageUrl, headers) : balanceJson
  const balance = numberOrNull(getPath(balanceJson, custom.balancePath))
  const todayCost = numberOrNull(getPath(usageJson, custom.todayCostPath))
  const todayTokens = numberOrNull(getPath(usageJson, custom.todayTokensPath))
  const todayRequests = numberOrNull(getPath(usageJson, custom.todayRequestsPath))
  if (balance === null && todayCost === null && todayTokens === null && todayRequests === null) {
    throw new Error('Custom JSON paths matched no values')
  }
  return {
    ok: true,
    provider: 'custom',
    currency: settings.usage.currency,
    balance,
    remaining: balance,
    limit: null,
    monthCost: null,
    todayCost: money(todayCost),
    todayTokens: todayTokens === null ? null : Math.round(todayTokens),
    todayRequests: todayRequests === null ? null : Math.round(todayRequests),
    note: '',
  }
}

export function resolveProvider(usage) {
  const provider = String(usage.provider || 'auto').toLowerCase()
  if (provider !== 'auto') return provider
  try {
    const host = new URL(usage.baseUrl).hostname.toLowerCase()
    if (host === 'api.deepseek.com' || host.endsWith('.deepseek.com')) return 'deepseek'
    if (host.includes('openrouter.ai')) return 'openrouter'
  } catch {}
  return 'oneapi'
}

export class RelayUsage {
  constructor(settings, key) {
    this.settings = settings
    this.key = key || ''
    this.cache = null
    this.cacheAt = 0
  }

  setSettings(settings, key) {
    this.settings = settings
    this.key = key || ''
    this.cache = null
    this.cacheAt = 0
  }

  async fetch() {
    const usage = this.settings.usage
    const key = String(this.key || process.env.AGENT_PULSE_API_KEY || '').trim()
    const result = {
      ok: false,
      configured: Boolean(usage.enabled && usage.baseUrl && key),
      enabled: Boolean(usage.enabled),
      provider: resolveProvider(usage),
      label: usage.label || 'My relay',
      baseUrl: usage.baseUrl || '',
      currency: usage.currency || 'USD',
      balance: null,
      remaining: null,
      limit: null,
      monthCost: null,
      todayCost: null,
      todayTokens: null,
      todayRequests: null,
      bonus: null,
      note: '',
      error: '',
      maskedKey: maskKey(key),
      updatedAt: new Date().toLocaleTimeString(),
    }
    if (!usage.enabled) {
      result.note = 'Usage source is turned off.'
      return result
    }
    if (!usage.baseUrl) {
      result.note = 'Add the relay base URL in the settings panel.'
      return result
    }
    if (!key) {
      result.note = 'Add the relay API key in the settings panel.'
      return result
    }
    try {
      let payload
      if (result.provider === 'deepseek') payload = await fetchDeepSeek(this.settings, key)
      else if (result.provider === 'openrouter') payload = await fetchOpenRouter(this.settings, key)
      else if (result.provider === 'custom') payload = await fetchCustom(this.settings, key)
      else payload = await fetchOneApi(this.settings, key)
      return { ...result, ...payload, configured: true, enabled: true }
    } catch (error) {
      result.error = error instanceof Error ? error.message : String(error)
      return result
    }
  }

  async snapshot(force = false) {
    if (!force && this.cache && Date.now() - this.cacheAt < 15000) return this.cache
    this.cache = await this.fetch()
    this.cacheAt = Date.now()
    return this.cache
  }
}

export async function testUsage(settings, key) {
  const probe = new RelayUsage(settings, key)
  return probe.fetch()
}
