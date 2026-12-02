const VERSION = '0.1.1'
// Bump this when Host-half modules change in a running install; a fresh dsh
// process does not need it, but a hot-reloaded bundle can otherwise reuse the
// previous ESM module instance.
const MODULE_REVISION = '22'

const [{ DshUsage }, { Monitor }, { RelayUsage, testUsage }, settingsModule] = await Promise.all([
  import(`./lib/session-usage.js?v=${MODULE_REVISION}`),
  import(`./lib/system-monitor.js?v=${MODULE_REVISION}`),
  import(`./lib/usage-providers.js?v=${MODULE_REVISION}`),
  import(`./lib/plugin-settings.js?v=${MODULE_REVISION}`),
])

const {
  clearStoredKey,
  loadSettings,
  normalizeSettings,
  publicSettings,
  readStoredKey,
  saveSettings,
  storeKey,
} = settingsModule

function sendJson(res, status, value) {
  const payload = JSON.stringify(value)
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.setHeader('content-length', Buffer.byteLength(payload))
  res.end(payload)
}

function readNodeBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > 65536) {
        reject(new Error('Request body is too large.'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function readJson(text) {
  if (!text) return {}
  if (text.length > 65536) throw new Error('Request body is too large.')
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('Request body is not valid JSON.')
  }
  if (!parsed || typeof parsed !== 'object') throw new Error('Request body must be a JSON object.')
  return parsed
}
class AgentPulse {
  constructor(ctx) {
    this.ctx = ctx
    this.settings = loadSettings()
    this.monitor = new Monitor(this.settings)
    this.dsh = new DshUsage(this.settings)
    this.key = ''
    this.relay = new RelayUsage(this.settings, '')
    this.accountTimer = null
    this.accountService = null
    this.started = false
  }

  async init() {
    this.key = await readStoredKey(this.ctx)
    this.relay.setSettings(this.settings, this.key)
    this.dsh.setSettings(this.settings)
  }

  start() {
    if (this.started) return
    this.started = true
    this.monitor.start()
    this.startAccountPolling()
  }

  startAccountPolling() {
    const account = this.ctx.get('deepseekAccount')
    if (!account) return
    this.accountService = account
    const poll = async () => {
      try {
        const metadata = {
          version: VERSION,
          locale: 'zh_CN',
          timezoneOffsetSeconds: -new Date().getTimezoneOffset() * 60,
        }
        const result = await account.getBalance(metadata)
        if (result && result.status === 'ready') {
          const wallets = Array.isArray(result.value) ? result.value : []
          const normal = wallets.find((wallet) => wallet.currency === 'CNY') || wallets[0]
          const bonusWallets = Array.isArray(result.bonusWallets) ? result.bonusWallets : []
          const bonus = bonusWallets[0]
          this.dsh.setAccount({
            balance: normal ? Number(normal.balance) : null,
            bonus: bonus ? Number(bonus.balance) : null,
            currency: normal ? normal.currency : 'CNY',
            updatedAt: new Date().toLocaleTimeString(),
            error: '',
          })
          return
        }
        this.dsh.setAccount({ balance: null, bonus: null, currency: 'CNY', updatedAt: new Date().toLocaleTimeString(), error: '' })
      } catch {
        this.dsh.setAccount({
          balance: null,
          bonus: null,
          currency: 'CNY',
          updatedAt: new Date().toLocaleTimeString(),
          error: 'Account balance unavailable',
        })
      }
    }
    poll()
    this.accountTimer = setInterval(poll, 60000)
  }

  async updateSettings(patch, options = {}) {
    const next = normalizeSettings(patch, this.settings)
    let key = this.key
    if (typeof options.apiKey === 'string' && options.apiKey.trim()) {
      await storeKey(this.ctx, options.apiKey.trim())
      key = options.apiKey.trim()
    }
    if (options.clearKey) {
      await clearStoredKey(this.ctx)
      key = ''
    }
    saveSettings(next)
    this.settings = next
    this.key = key
    this.monitor.setSettings(next)
    this.dsh.setSettings(next)
    this.relay.setSettings(next, key)
    return { config: publicSettings(next), keyConfigured: Boolean(key) }
  }

  async snapshot() {
    return {
      ok: true,
      version: VERSION,
      config: {
        showDsh: this.settings.showDsh,
        showAgents: this.settings.showAgents,
        hideOffline: this.settings.hideOffline,
      },
      ...this.monitor.snapshot(),
    }
  }

  async usage(force = false) {
    const [dsh, relay] = await Promise.all([this.dsh.snapshot(force), this.relay.snapshot(force)])
    return { ok: true, dsh, relay, ts: Date.now() }
  }

  dispose() {
    this.started = false
    if (this.accountTimer) {
      clearInterval(this.accountTimer)
      this.accountTimer = null
    }
    this.monitor.stop()
  }
}

const API_BASE = '/agent-pulse-api'

async function dispatch(app, method, url, bodyText) {
  const path = url.pathname
  if (method === 'OPTIONS') return { status: 204, value: null }
  if (method === 'GET' && path === `${API_BASE}/ping`) {
    return { status: 200, value: { ok: true, version: VERSION, rev: MODULE_REVISION, ts: Date.now() } }
  }
  if (method === 'GET' && path === `${API_BASE}/snapshot`) {
    return { status: 200, value: await app.snapshot() }
  }
  if (method === 'GET' && path === `${API_BASE}/usage`) {
    try {
      const force = url.searchParams.get('force') === '1'
      return { status: 200, value: await app.usage(force) }
    } catch (error) {
      return { status: 500, value: { ok: false, error: error instanceof Error ? error.message : String(error) } }
    }
  }
  if (method === 'GET' && path === `${API_BASE}/config`) {
    const key = await readStoredKey(app.ctx)
    return { status: 200, value: { ok: true, config: publicSettings(app.settings), keyConfigured: Boolean(key) } }
  }
  if (method === 'POST' && path === `${API_BASE}/config`) {
    try {
      const body = readJson(bodyText)
      const patch = body.settings && typeof body.settings === 'object' ? body.settings : body
      const result = await app.updateSettings(patch, {
        apiKey: typeof body.apiKey === 'string' ? body.apiKey : undefined,
        clearKey: Boolean(body.clearKey),
      })
      return { status: 200, value: { ok: true, ...result } }
    } catch (error) {
      return { status: 400, value: { ok: false, error: error instanceof Error ? error.message : String(error) } }
    }
  }
  if (method === 'POST' && path === `${API_BASE}/usage/test`) {
    try {
      const body = readJson(bodyText)
      const probe = body.usage && typeof body.usage === 'object' ? body.usage : body
      const merged = normalizeSettings({ usage: probe }, app.settings)
      const key = typeof body.apiKey === 'string' && body.apiKey.trim() ? body.apiKey.trim() : await readStoredKey(app.ctx)
      const result = await testUsage({ ...app.settings, usage: merged.usage }, key)
      return { status: 200, value: { ok: true, result } }
    } catch (error) {
      return { status: 400, value: { ok: false, error: error instanceof Error ? error.message : String(error) } }
    }
  }
  return { status: 404, value: { ok: false, error: 'not found' } }
}

async function handleNode(app, req, res) {
  try {
    const remote = req.socket && req.socket.remoteAddress
    if (remote && !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(remote)) {
      sendJson(res, 403, { ok: false, error: 'local access only' })
      return
    }
    const origin = req.headers.origin
    if (origin) {
      try {
        const originUrl = new URL(origin)
        const allowedUrl = new URL(app.ctx.webServer.getOrigin())
        const loopback = ['127.0.0.1', 'localhost', '[::1]', '::1']
        if (originUrl.port !== allowedUrl.port || !loopback.includes(originUrl.hostname)) {
          sendJson(res, 403, { ok: false, error: 'origin not allowed' })
          return
        }
      } catch {}
    }
    const bodyText = req.method === 'POST' ? await readNodeBody(req) : ''
    const url = new URL(req.url || '/', 'http://127.0.0.1')
    const result = await dispatch(app, req.method, url, bodyText)
    if (result.status === 204) {
      res.statusCode = 204
      res.end()
      return
    }
    sendJson(res, result.status, result.value)
  } catch (error) {
    sendJson(res, 400, { ok: false, error: error instanceof Error ? error.message : String(error) })
  }
}
export const inject = ['webServer', 'credentials']

export async function apply(ctx) {
  const app = new AgentPulse(ctx)
  await app.init()
  ctx.effect(() => () => app.dispose())
  ctx.effect(() =>
    ctx.webServer.register({
      kind: 'prefix',
      path: API_BASE,
      handler: (request, response) => handleNode(app, request, response),
    }),
  )
  app.start()
}
























