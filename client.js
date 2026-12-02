window.__ModuleLoader__.load({
  id: 'dsh-agent-pulse',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useRef, useMemo, useCallback, useSyncExternalStore } = React
    const API = '/agent-pulse-api'
    const DESKTOP_URL = 'https://github.com/SyRiver/mark1/releases/latest/download/AgentPulse-Desktop.zip'

    const DICT = {
      en: {
        title: 'Agent Pulse',
        cpu: 'CPU', memory: 'Mem', network: 'Net', temperature: 'Temp',
        running: 'running', idle: 'idle', offline: 'offline',
        agents: 'Agent clients', noAgents: 'No target agent is running',
        usage: 'Usage', dsh: 'DSH usage', relay: 'Relay',
        balance: 'Balance', today: 'Today', limit: 'Limit', remaining: 'Remaining', month: 'Month',
        tokens: 'tokens', requests: 'requests', tasks: 'tasks', turns: 'turns', steps: 'steps',
        tps: 'TPS', ttft: 'TTFT', model: 'Model', updated: 'Updated', recent: 'Recent tasks',
        noTasks: 'No task today', live: 'Generating', idleState: 'Idle', unavailable: 'Unavailable',
        starting: 'Starting…', setupTitle: 'Connect your relay',
        setupBody: 'Add the relay base URL and API key in Settings to see balance and today spend.',
        openSettings: 'Open settings', settings: 'Settings', display: 'Display',
        showDsh: 'Show DSH usage page', showAgents: 'Show agent clients', hideOffline: 'Hide offline agents',
        maskTitles: 'Mask task titles', refresh: 'Refresh interval (ms)', tempSource: 'Temperature source',
        tempAuto: 'Auto (HWiNFO → LHM → ACPI)', tempHwinfo: 'HWiNFO shared memory',
        tempLhm: 'LibreHardwareMonitor WMI', tempAcpi: 'ACPI thermal zone', tempOff: 'Off',
        tempHint: 'Reads real sensors only; shows -- when none is available.',
        usageSource: 'Usage source', enableRelay: 'Enable custom relay', label: 'Display name',
        provider: 'Provider', providerAuto: 'Auto detect',
        providerOneapi: 'OpenAI-compatible relay (OneAPI/NewAPI)', providerDeepseek: 'DeepSeek official',
        providerOpenrouter: 'OpenRouter', providerCustom: 'Custom JSON', baseUrl: 'Base URL',
        apiKey: 'API key', apiKeySaved: 'A key is saved. Leave blank to keep it.',
        currency: 'Currency', budget: 'Monthly budget (optional)',
        customBalanceUrl: 'Balance URL', customUsageUrl: 'Usage URL (optional)',
        customPaths: 'JSON paths', balancePath: 'Balance path', todayCostPath: 'Today cost path',
        todayTokensPath: 'Today tokens path', todayRequestsPath: 'Today requests path',
        save: 'Save', cancel: 'Cancel', test: 'Test connection', testing: 'Testing…',
        saved: 'Saved', clearKey: 'Clear saved key',
        clearKeyHint: 'The saved key will be deleted when you save.',
        privacy: 'Reads locally. The API key stays in the DSH credential store and is never returned to this page.',
        pin: 'Lock position', unpin: 'Unlock position', compact: 'Compact mode', expand: 'Full mode',
        minimize: 'Minimize', close: 'Close', back: 'Back', hostOffline: 'Host offline',
        stale: 'Sampler is not responding', sample: 'sample', now: 'just now',
        minutesAgo: 'min ago', hoursAgo: 'h ago', notConfigured: 'Not configured',
        source: 'Source', disabled: 'Turned off', noData: 'No data', keyMasked: 'Key',
        dshAccount: 'DSH account', estimated: 'estimated', tasksToday: 'today',
        customHint: 'Advanced: map JSON dot paths for relays with a non-standard billing response.',
        sectionAdvanced: 'Advanced JSON mapping', refreshHint: '500–5000 ms',
        desktopTitle: 'Desktop floating window',
        desktopBody: 'A native Windows floating card with the same monitors; download, unzip and run AgentPulse.exe.',
        desktopDownload: 'Download desktop app',
        testOk: 'Connection OK', testFail: 'Connection failed', toastSaved: 'Settings saved',
        toastKeyCleared: 'Saved key cleared', noKey: 'No API key',
      },
      zh: {
        title: 'Agent Pulse',
        cpu: 'CPU', memory: '内存', network: '网络', temperature: '温度',
        running: '运行中', idle: '空闲', offline: '未运行',
        agents: 'Agent 客户端', noAgents: '未检测到运行中的目标 Agent',
        usage: '用量', dsh: 'DSH 用量', relay: '中转站',
        balance: '余额', today: '今日', limit: '限额', remaining: '剩余', month: '本月',
        tokens: 'token', requests: '次', tasks: '个任务', turns: '轮', steps: '步',
        tps: 'TPS', ttft: '首字', model: '模型', updated: '更新', recent: '近三次任务',
        noTasks: '今天暂无任务', live: '生成中', idleState: '空闲', unavailable: '不可用',
        starting: '启动中…', setupTitle: '接入你自己的中转站',
        setupBody: '在设置中填入中转站 Base URL 与 API Key，即可显示余额和今日消费。',
        openSettings: '打开设置', settings: '设置', display: '显示',
        showDsh: '显示 DSH 用量页', showAgents: '显示 Agent 客户端', hideOffline: '隐藏未运行的 Agent',
        maskTitles: '任务名脱敏', refresh: '刷新间隔 (毫秒)', tempSource: '温度来源',
        tempAuto: '自动（HWiNFO → LHM → ACPI）', tempHwinfo: 'HWiNFO 共享内存',
        tempLhm: 'LibreHardwareMonitor WMI', tempAcpi: 'ACPI 温区', tempOff: '关闭',
        tempHint: '只读取真实传感器；不可用时显示 --。',
        usageSource: '用量来源', enableRelay: '启用自定义中转站', label: '显示名称',
        provider: '服务商', providerAuto: '自动识别',
        providerOneapi: 'OpenAI 兼容中转站（OneAPI/NewAPI）', providerDeepseek: 'DeepSeek 官方',
        providerOpenrouter: 'OpenRouter', providerCustom: '自定义 JSON', baseUrl: 'Base URL',
        apiKey: 'API Key', apiKeySaved: '已保存 Key，留空则保持不变。',
        currency: '货币', budget: '月度预算（可选）',
        customBalanceUrl: '余额接口 URL', customUsageUrl: '用量接口 URL（可选）',
        customPaths: 'JSON 路径', balancePath: '余额路径', todayCostPath: '今日消费路径',
        todayTokensPath: '今日 token 路径', todayRequestsPath: '今日请求数路径',
        save: '保存', cancel: '取消', test: '测试连接', testing: '测试中…',
        saved: '已保存', clearKey: '清除已保存的 Key',
        clearKeyHint: '保存后将删除已保存的 Key。',
        privacy: '数据在本机读取。API Key 保存在 DSH 凭据库，不会回传到本页面。',
        pin: '锁定位置', unpin: '解除锁定', compact: '紧凑模式', expand: '完整模式',
        minimize: '最小化', close: '关闭', back: '返回', hostOffline: 'Host 离线',
        stale: '采样器无响应', sample: '采样', now: '刚刚',
        minutesAgo: '分钟前', hoursAgo: '小时前', notConfigured: '未配置',
        source: '来源', disabled: '已关闭', noData: '暂无数据', keyMasked: 'Key',
        dshAccount: 'DSH 账号', estimated: '折算', tasksToday: '今日',
        customHint: '高级：为中转站的非常规账单响应配置 JSON 路径。',
        sectionAdvanced: '高级 JSON 映射', refreshHint: '500–5000 毫秒',
        desktopTitle: '桌面悬浮窗',
        desktopBody: '原生 Windows 悬浮卡片，监控项与这里相同；下载解压后运行 AgentPulse.exe。',
        desktopDownload: '下载桌面版',
        testOk: '连接成功', testFail: '连接失败', toastSaved: '设置已保存',
        toastKeyCleared: '已清除保存的 Key', noKey: '未设置 API Key',
      },
    }

    const CSS = `
      .ap-root{position:fixed;z-index:2147483000;pointer-events:none;font-family:inherit;font-size:12px;line-height:1.35;color:var(--dsw-alias-label-primary)}
      .ap-card{pointer-events:auto;width:344px;max-width:calc(100vw - 16px);border-radius:14px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-overlay);box-shadow:0 18px 48px rgba(0,0,0,.24);overflow:hidden;backdrop-filter:blur(18px)}
      .ap-head{display:flex;align-items:center;gap:6px;padding:9px 10px 8px;cursor:grab;user-select:none}
      .ap-head.locked{cursor:default}
      .ap-head.dragging{cursor:grabbing}
      .ap-title{font-weight:600;font-size:12px;letter-spacing:.2px;white-space:nowrap}
      .ap-meta{font-size:10px;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .ap-actions{margin-left:auto;display:flex;gap:4px;align-items:center}
      .ap-iconbtn{width:22px;height:22px;display:grid;place-items:center;border:none;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;padding:0}
      .ap-iconbtn:hover{background:color-mix(in srgb,var(--dsw-alias-label-secondary) 14%,transparent);color:var(--dsw-alias-label-primary)}
      .ap-iconbtn.active{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 18%,transparent);color:var(--dsw-alias-brand-primary)}
      .ap-body{padding:0 10px 10px;display:flex;flex-direction:column;gap:8px;max-height:calc(100vh - 96px);overflow-y:auto}
      .ap-body::-webkit-scrollbar{width:5px}.ap-body::-webkit-scrollbar-thumb{background:color-mix(in srgb,var(--dsw-alias-label-secondary) 30%,transparent);border-radius:4px}
      .ap-grid3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
      .ap-sys{background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 72%,transparent);border:1px solid var(--dsw-alias-border-l1);border-radius:9px;padding:6px 7px;min-width:0}
      .ap-sys-label{font-size:10px;color:var(--dsw-alias-label-secondary);display:flex;align-items:center;justify-content:space-between;gap:4px}
      .ap-sys-value{font-size:13px;font-weight:600;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .ap-bar{height:4px;border-radius:999px;background:color-mix(in srgb,var(--dsw-alias-label-secondary) 18%,transparent);overflow:hidden;margin-top:4px}
      .ap-bar>i{display:block;height:100%;border-radius:999px;background:var(--dsw-alias-brand-primary);transition:width .35s ease}
      .ap-temp{font-size:10px;font-weight:600;color:var(--dsw-alias-brand-primary);white-space:nowrap}
      .ap-temp.warm{color:var(--dsw-alias-state-warn-primary)}
      .ap-temp.hot{color:var(--dsw-alias-state-error-primary)}
      .ap-temp.muted{color:var(--dsw-alias-label-secondary);font-weight:400}
      .ap-spark{display:flex;align-items:center;gap:8px;padding:4px 8px;border-radius:8px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 58%,transparent);border:1px solid var(--dsw-alias-border-l1)}
      .ap-spark-label{font-size:10px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
      .ap-spark svg{display:block;width:100%;height:27px}
      .ap-section-title{display:flex;align-items:center;justify-content:space-between;font-size:11px;font-weight:600;gap:6px}
      .ap-section-title .ap-muted{font-weight:400}
      .ap-agent{background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 72%,transparent);border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:6px 8px;display:flex;flex-direction:column;gap:3px}
      .ap-agent-top{display:flex;align-items:center;gap:5px;min-width:0}
      .ap-dot{width:6px;height:6px;border-radius:50%;flex:none;background:var(--dsw-alias-label-secondary)}
      .ap-dot.live{box-shadow:0 0 0 3px color-mix(in srgb,currentColor 18%,transparent)}
      .ap-agent-name{font-size:11px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .ap-badge{font-size:10px;margin-left:auto;white-space:nowrap}
      .ap-agent-sub{display:flex;justify-content:space-between;gap:6px;font-size:10px;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden}
      .ap-usage{display:flex;flex-direction:column;gap:6px;min-height:170px}
      .ap-tabs{display:flex;gap:4px;padding:3px;border-radius:8px;background:color-mix(in srgb,var(--dsw-alias-label-secondary) 12%,transparent)}
      .ap-tab{flex:1;border:none;background:transparent;color:var(--dsw-alias-label-secondary);font-size:10px;padding:4px 6px;border-radius:6px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-family:inherit}
      .ap-tab.active{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);box-shadow:0 1px 2px rgba(0,0,0,.08)}
      .ap-money{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
      .ap-money strong{font-size:13px;font-weight:650}
      .ap-money .ok{color:var(--dsw-alias-state-success-primary)}
      .ap-money .info{color:var(--dsw-alias-brand-primary)}
      .ap-muted{color:var(--dsw-alias-label-secondary);font-size:10px}
      .ap-note{font-size:10px;color:var(--dsw-alias-label-secondary);line-height:1.4}
      .ap-error{color:var(--dsw-alias-state-error-primary)}
      .ap-warn{color:var(--dsw-alias-state-warn-primary)}
      .ap-task{background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 62%,transparent);border-radius:7px;padding:5px 7px;display:flex;flex-direction:column;gap:2px;border:1px solid color-mix(in srgb,var(--dsw-alias-border-l1) 70%,transparent)}
      .ap-task-top{display:flex;justify-content:space-between;gap:6px;font-size:11px}
      .ap-task-name{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .ap-task-cost{color:var(--dsw-alias-state-warn-primary);font-weight:600;white-space:nowrap}
      .ap-setup{display:flex;flex-direction:column;gap:6px;align-items:flex-start;background:color-mix(in srgb,var(--dsw-alias-brand-primary) 8%,transparent);border:1px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 30%,transparent);border-radius:9px;padding:9px}
      .ap-setup-title{font-size:11px;font-weight:600}
      .ap-btn{border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-primary);border-radius:7px;padding:6px 10px;font-size:11px;cursor:pointer;font-family:inherit}
      .ap-btn:hover{background:color-mix(in srgb,var(--dsw-alias-label-secondary) 10%,transparent)}
      .ap-btn.primary{background:var(--dsw-alias-brand-primary);border-color:transparent;color:#fff}
      .ap-btn.primary:hover{filter:brightness(1.05)}
      .ap-btn:disabled{opacity:.5;cursor:default}
      .ap-settings{padding:0 10px 10px;display:flex;flex-direction:column;gap:10px;max-height:calc(100vh - 96px);overflow-y:auto}
      .ap-settings::-webkit-scrollbar{width:5px}.ap-settings::-webkit-scrollbar-thumb{background:color-mix(in srgb,var(--dsw-alias-label-secondary) 30%,transparent);border-radius:4px}
      .ap-group{display:flex;flex-direction:column;gap:6px;padding:8px;border-radius:9px;border:1px solid var(--dsw-alias-border-l1);background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 50%,transparent)}
      .ap-group-title{font-size:10px;font-weight:650;color:var(--dsw-alias-label-secondary);letter-spacing:.3px;text-transform:uppercase}
      .ap-field{display:flex;flex-direction:column;gap:3px;min-width:0}
      .ap-field>label{font-size:10px;color:var(--dsw-alias-label-secondary)}
      .ap-input,.ap-select{width:100%;box-sizing:border-box;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-primary);border-radius:6px;padding:5px 7px;font-size:11px;font-family:inherit;outline:none;min-width:0}
      .ap-input:focus,.ap-select:focus{border-color:var(--dsw-alias-brand-primary);box-shadow:0 0 0 2px color-mix(in srgb,var(--dsw-alias-brand-primary) 16%,transparent)}
      .ap-row{display:flex;gap:8px;align-items:center;min-width:0}
      .ap-row>*{min-width:0}
      .ap-switch{width:30px;height:17px;border-radius:999px;border:none;background:color-mix(in srgb,var(--dsw-alias-label-secondary) 30%,transparent);position:relative;cursor:pointer;flex:none;padding:0;transition:background .18s}
      .ap-switch::after{content:'';position:absolute;top:2px;left:2px;width:13px;height:13px;border-radius:50%;background:#fff;transition:transform .18s;box-shadow:0 1px 2px rgba(0,0,0,.2)}
      .ap-switch[aria-checked="true"]{background:var(--dsw-alias-brand-primary)}
      .ap-switch[aria-checked="true"]::after{transform:translateX(13px)}
      .ap-toggle-row{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11px}
      .ap-hint{font-size:9px;color:var(--dsw-alias-label-secondary);line-height:1.4}
      .ap-actions-row{display:flex;gap:6px;justify-content:flex-end;align-items:center}
      .ap-status{font-size:10px;border-radius:6px;padding:5px 7px;line-height:1.4;word-break:break-word}
      .ap-status.ok{color:var(--dsw-alias-state-success-primary);background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 10%,transparent)}
      .ap-status.err{color:var(--dsw-alias-state-error-primary);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 10%,transparent)}
      .ap-pill{pointer-events:auto;position:fixed;z-index:2147483000;display:flex;align-items:center;gap:6px;padding:6px 10px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-overlay);color:var(--dsw-alias-label-primary);box-shadow:0 8px 24px rgba(0,0,0,.2);cursor:pointer;font-size:11px;font-family:inherit;backdrop-filter:blur(14px)}
      .ap-pill:hover{border-color:var(--dsw-alias-brand-primary)}
      .ap-pill .ap-dot{background:var(--dsw-alias-state-success-primary);box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-state-success-primary) 18%,transparent)}
      .ap-pill b{font-weight:600}
    `

    const EMPTY_SNAPSHOT = Object.freeze({ active: 'en' })

    function useLang(ctx) {
      const locale = ctx && typeof ctx.get === 'function' ? ctx.get('locale') : null
      const subscribe = useMemo(() => {
        if (!locale || typeof locale.subscribe !== 'function') return () => () => {}
        return (onChange) => locale.subscribe(onChange)
      }, [locale])
      const getSnapshot = useMemo(() => {
        if (!locale || typeof locale.getSnapshot !== 'function') return () => EMPTY_SNAPSHOT
        return () => locale.getSnapshot()
      }, [locale])
      const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
      const active = snapshot && snapshot.active ? String(snapshot.active) : ''
      if (active.toLowerCase().startsWith('zh')) return 'zh'
      if (active) return 'en'
      try {
        return String(navigator.language || 'en').toLowerCase().startsWith('zh') ? 'zh' : 'en'
      } catch {
        return 'en'
      }
    }

    function usePersistedState(key, initial) {
      const fallback = typeof initial === 'function' ? initial() : initial
      const [value, setValue] = useState(() => {
        try {
          const raw = window.localStorage.getItem(key)
          return raw === null ? fallback : JSON.parse(raw)
        } catch {
          return fallback
        }
      })
      useEffect(() => {
        const timer = setTimeout(() => {
          try { window.localStorage.setItem(key, JSON.stringify(value)) } catch {}
        }, 180)
        return () => clearTimeout(timer)
      }, [key, value])
      return [value, setValue]
    }

    function fmtTokens(value) {
      const n = Number(value) || 0
      if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`
      if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`
      if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`
      return String(Math.round(n))
    }

    function money(value, currency, approx = false) {
      if (value === null || value === undefined || !Number.isFinite(Number(value))) return '--'
      const n = Number(value)
      const symbol = currency === 'CNY' ? '¥' : '$'
      const prefix = approx ? '≈' : ''
      if (Math.abs(n) >= 100) return `${prefix}${symbol}${n.toFixed(0)}`
      if (Math.abs(n) >= 1) return `${prefix}${symbol}${n.toFixed(2)}`
      if (Math.abs(n) >= 0.0001) return `${prefix}${symbol}${n.toFixed(4)}`
      return `${prefix}${symbol}${n.toFixed(6)}`
    }

    function speed(value) {
      const n = Number(value) || 0
      if (n < 1024) return `${n.toFixed(0)}B/s`
      if (n < 1024 ** 2) return `${(n / 1024).toFixed(0)}K/s`
      return `${(n / 1024 ** 2).toFixed(1)}M/s`
    }

    function ago(ts, dict) {
      if (!ts) return '--'
      const seconds = Math.max(0, (Date.now() - ts) / 1000)
      if (seconds < 60) return dict.now
      if (seconds < 3600) return `${Math.floor(seconds / 60)} ${dict.minutesAgo}`
      if (seconds < 86400) return `${Math.floor(seconds / 3600)} ${dict.hoursAgo}`
      try { return new Date(ts).toLocaleString() } catch { return '--' }
    }

    function clampPosition(left, top, minimized) {
      const width = minimized ? 190 : Math.min(344, window.innerWidth - 16)
      const height = minimized ? 42 : 620
      const maxLeft = Math.max(8, window.innerWidth - width - 8)
      const maxTop = Math.max(8, window.innerHeight - height - 8)
      return {
        left: Math.min(Math.max(8, Number(left) || 8), maxLeft),
        top: Math.min(Math.max(8, Number(top) || 8), maxTop),
      }
    }

    function initialPosition() {
      const width = Math.min(344, window.innerWidth - 16)
      return { left: Math.max(8, window.innerWidth - width - 18), top: 16 }
    }

    function Icon({ name, size = 14 }) {
      const common = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }
      if (name === 'pin') return h('svg', common, h('path', { d: 'M9 3h6l-1 6 4 3v2H6v-2l4-3-1-6Z' }), h('path', { d: 'M12 14v7' }))
      if (name === 'compact') return h('svg', common, h('rect', { x: 4, y: 5, width: 16, height: 6, rx: 2 }), h('rect', { x: 4, y: 13, width: 16, height: 6, rx: 2 }))
      if (name === 'gear') return h('svg', common, h('circle', { cx: 12, cy: 12, r: 3.2 }), h('path', { d: 'M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.2a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.2a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.2a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.2a1.6 1.6 0 0 0-1.5 1Z' }))
      if (name === 'minimize') return h('svg', common, h('path', { d: 'M5 12h14' }))
      if (name === 'back') return h('svg', common, h('path', { d: 'M15 5l-7 7 7 7' }))
      return h('svg', common, h('circle', { cx: 12, cy: 12, r: 8 }))
    }

    function IconButton({ label, onClick, active, children }) {
      return h('button', {
        type: 'button', className: `ap-iconbtn${active ? ' active' : ''}`, title: label, 'aria-label': label,
        onClick: (event) => { event.stopPropagation(); if (onClick) onClick(event) },
      }, children)
    }

    function Toggle({ checked, onChange, label }) {
      return h('button', {
        type: 'button', className: 'ap-switch', role: 'switch', 'aria-checked': checked ? 'true' : 'false',
        'aria-label': label, title: label, onClick: () => onChange(!checked),
      })
    }

    function ToggleRow({ label, checked, onChange }) {
      return h('div', { className: 'ap-toggle-row' },
        h('span', null, label),
        h(Toggle, { checked, onChange, label }),
      )
    }

    function Bar({ value, color }) {
      const width = Math.max(0, Math.min(100, Number(value) || 0))
      return h('div', { className: 'ap-bar' }, h('i', { style: { width: `${width}%`, background: color || 'var(--dsw-alias-brand-primary)' } }))
    }

    function Sparkline({ values }) {
      const list = values.length ? values : [0]
      const points = list.map((value, index) => {
        const x = list.length === 1 ? 0 : (index / (list.length - 1)) * 100
        const y = 27 - (Math.max(0, Math.min(100, value)) / 100) * 23
        return `${x.toFixed(2)},${y.toFixed(2)}`
      })
      const area = `2,27 ${points.join(' ')} 100,27`
      return h('svg', { viewBox: '0 0 100 30', preserveAspectRatio: 'none', 'aria-hidden': true },
        h('polygon', { points: area, fill: 'var(--dsw-alias-brand-primary)', opacity: 0.12 }),
        h('polyline', { points: points.join(' '), fill: 'none', stroke: 'var(--dsw-alias-brand-primary)', strokeWidth: 1.6, strokeLinejoin: 'round', strokeLinecap: 'round', vectorEffect: 'non-scaling-stroke' }),
      )
    }

    function TempBadge({ temp, dict }) {
      if (!temp || temp.value === null || temp.value === undefined) {
        const state = temp && temp.state === 'off' ? dict.disabled : dict.unavailable
        return h('span', { className: 'ap-temp muted', title: `${dict.temperature}: ${state}${temp && temp.detail ? `\n${temp.detail}` : ''}` }, '--°C')
      }
      const value = Number(temp.value)
      const cls = value >= 80 ? 'hot' : value >= 65 ? 'warm' : ''
      return h('span', {
        className: `ap-temp ${cls}`,
        title: `${dict.temperature}: ${value.toFixed(1)}°C\n${dict.source}: ${temp.source || '--'}${temp.detail ? `\n${temp.detail}` : ''}`,
      }, `${value.toFixed(1)}°C`)
    }

    function SystemGrid({ snap, dict }) {
      const cpu = snap && snap.cpu ? snap.cpu : { percent: 0 }
      const mem = snap && snap.mem ? snap.mem : { usedGb: 0, totalGb: 0, percent: 0 }
      const net = snap && snap.net ? snap.net : { upBps: 0, downBps: 0 }
      return h('div', { className: 'ap-grid3' },
        h('div', { className: 'ap-sys' },
          h('div', { className: 'ap-sys-label' }, h('span', null, dict.cpu), h(TempBadge, { temp: snap && snap.temp, dict })),
          h('div', { className: 'ap-sys-value' }, `${Number(cpu.percent || 0).toFixed(1)}%`),
          h(Bar, { value: cpu.percent }),
        ),
        h('div', { className: 'ap-sys' },
          h('div', { className: 'ap-sys-label' }, h('span', null, dict.memory)),
          h('div', { className: 'ap-sys-value' }, `${Number(mem.usedGb || 0).toFixed(1)}/${Number(mem.totalGb || 0).toFixed(0)}G`),
          h(Bar, { value: mem.percent, color: 'var(--dsw-alias-state-warn-primary)' }),
        ),
        h('div', { className: 'ap-sys' },
          h('div', { className: 'ap-sys-label' }, h('span', null, dict.network)),
          h('div', { className: 'ap-sys-value' }, speed((net.upBps || 0) + (net.downBps || 0))),
          h('div', { className: 'ap-muted', style: { marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, `↑${speed(net.upBps)} ↓${speed(net.downBps)}`),
        ),
      )
    }

    function AgentRow({ agent, dict }) {
      const running = Boolean(agent.running)
      const status = agent.status === 'active' ? dict.running : agent.status === 'idle' ? dict.idle : dict.offline
      const statusColor = agent.status === 'active'
        ? 'var(--dsw-alias-state-success-primary)'
        : agent.status === 'idle'
          ? 'var(--dsw-alias-label-secondary)'
          : 'var(--dsw-alias-state-idle-primary)'
      const color = running ? agent.color : 'var(--dsw-alias-label-secondary)'
      return h('div', { className: 'ap-agent' },
        h('div', { className: 'ap-agent-top' },
          h('span', { className: `ap-dot${agent.status === 'active' ? ' live' : ''}`, style: { background: color, color } }),
          h('span', { className: 'ap-agent-name' }, agent.name || agent.id),
          h('span', { className: 'ap-badge', style: { color: statusColor } }, status),
        ),
        h('div', { className: 'ap-agent-sub' },
          h('span', null, running ? `${dict.agents}: ${agent.processCount}` : '—'),
          h('span', { title: agent.topProcess || '' }, running ? `${Number(agent.memoryMb || 0).toFixed(0)} MB · CPU ${Number(agent.cpuPercent || 0).toFixed(1)}%` : '—'),
        ),
        running ? h(Bar, { value: agent.cpuPercent, color: agent.color }) : null,
      )
    }

    function MoneyRow({ leftLabel, leftValue, leftClass, rightLabel, rightValue, rightClass, title }) {
      return h('div', { className: 'ap-money', title: title || '' },
        h('span', { className: 'ap-muted' }, leftLabel, ' ',
          h('strong', { className: leftClass || 'ok' }, leftValue)),
        h('span', { className: 'ap-muted' }, rightLabel, ' ',
          h('strong', { className: rightClass || 'info' }, rightValue)),
      )
    }

    function DshPage({ dsh, dict }) {
      if (!dsh) return h('div', { className: 'ap-note' }, dict.starting)
      if (!dsh.available) {
        return h('div', { className: 'ap-setup' },
          h('div', { className: 'ap-setup-title' }, dict.dsh),
          h('div', { className: 'ap-note' }, dsh.note || dict.noData),
        )
      }
      const state = dsh.live ? `${dict.live} ${Number(dsh.generatingForS || 0).toFixed(1)}s` : dict.idleState
      const tasks = Array.isArray(dsh.recent) ? dsh.recent : []
      const meta = []
      if (dsh.tps !== null && dsh.tps !== undefined) meta.push(`${dict.tps} ${Number(dsh.tps).toFixed(0)}/s`)
      if (dsh.ttft !== null && dsh.ttft !== undefined) meta.push(`${dict.ttft} ${Number(dsh.ttft).toFixed(2)}s`)
      if (dsh.model) meta.push(String(dsh.model).slice(0, 28))
      const todayParts = [`${fmtTokens(dsh.todayTokens)} tok`, `${dsh.todayTurns || 0} ${dict.turns}`]
      return h('div', { className: 'ap-usage' },
        h('div', { className: 'ap-section-title' },
          h('span', null, dict.dsh),
          h('span', { className: 'ap-muted', style: { color: dsh.live ? 'var(--dsw-alias-state-success-primary)' : 'var(--dsw-alias-label-secondary)' } }, dsh.live ? '● ' : '○ ', state),
        ),
        h(MoneyRow, {
          leftLabel: dict.balance,
          leftValue: money(dsh.balance, dsh.currency || 'CNY'),
          rightLabel: dict.today,
          rightValue: money(dsh.todayCost, dsh.currency || 'CNY', true),
          title: `${dict.dshAccount}: ${dict.balance} ${money(dsh.balance, dsh.currency || 'CNY')}${dsh.bonus ? ` · bonus ${money(dsh.bonus, dsh.currency || 'CNY')}` : ''}\n${dict.today}: ${money(dsh.todayCost, dsh.currency || 'CNY', true)} (${dict.estimated})`,
        }),
        h('div', { className: 'ap-note' }, meta.length ? meta.join(' · ') : `${dict.tps} --`),
        h('div', { className: 'ap-muted' }, todayParts.join(' · '), ' · ', dsh.todaySteps || 0, ' ', dict.steps),
        h('div', { className: 'ap-section-title', style: { marginTop: 2 } },
          h('span', { className: 'ap-muted' }, dict.recent),
          h('span', { className: 'ap-muted' }, `${dict.tasksToday} ${dsh.todayTasks || 0} · ${dsh.todayTurns || 0} ${dict.turns}`),
        ),
        tasks.length
          ? tasks.map((task, index) => h('div', { className: 'ap-task', key: `${task.id || index}` },
              h('div', { className: 'ap-task-top' },
                h('span', { className: 'ap-task-name', title: task.workspace || '' }, task.title || `Task ${index + 1}`),
                h('span', { className: 'ap-task-cost' }, task.cost !== null && task.cost !== undefined ? money(task.cost, dsh.currency || 'CNY', true) : `${fmtTokens(task.tokens)} tok`),
              ),
              h('div', { className: 'ap-muted' }, `${ago(task.updatedAt, dict)} · ${fmtTokens(task.tokens)} tok · ${task.steps || 0} ${dict.steps}${task.live ? ` · ${dict.live}` : ''}`),
            ))
          : h('div', { className: 'ap-note' }, dict.noTasks),
        dsh.accountError ? h('div', { className: 'ap-note ap-error' }, dsh.accountError) : null,
        dsh.lastError ? h('div', { className: 'ap-note ap-error' }, dsh.lastError) : null,
      )
    }

    function RelayPage({ relay, dict, onOpenSettings }) {
      if (!relay) return h('div', { className: 'ap-note' }, dict.starting)
      if (!relay.configured) {
        return h('div', { className: 'ap-usage' },
          h('div', { className: 'ap-setup' },
            h('div', { className: 'ap-setup-title' }, dict.setupTitle),
            h('div', { className: 'ap-note' }, relay.note || dict.setupBody),
            h('button', { type: 'button', className: 'ap-btn primary', onClick: onOpenSettings }, dict.openSettings),
          ),
        )
      }
      const meta = []
      if (relay.provider) meta.push(relay.provider)
      if (relay.limit !== null && relay.limit !== undefined) meta.push(`${dict.limit} ${money(relay.limit, relay.currency)}`)
      if (relay.monthCost !== null && relay.monthCost !== undefined) meta.push(`${dict.month} ${money(relay.monthCost, relay.currency)}`)
      if (relay.todayTokens !== null && relay.todayTokens !== undefined) meta.push(`${fmtTokens(relay.todayTokens)} tok`)
      if (relay.todayRequests !== null && relay.todayRequests !== undefined) meta.push(`${relay.todayRequests} ${dict.requests}`)
      if (relay.maskedKey) meta.push(`${dict.keyMasked} ${relay.maskedKey}`)
      const percent = relay.limit && relay.remaining !== null && relay.limit > 0 ? (relay.remaining / relay.limit) * 100 : null
      return h('div', { className: 'ap-usage' },
        h('div', { className: 'ap-section-title' },
          h('span', null, `${dict.usage} · ${relay.label || dict.relay}`),
          h('span', { className: 'ap-muted', style: { color: relay.ok ? 'var(--dsw-alias-state-success-primary)' : 'var(--dsw-alias-label-secondary)' } }, relay.ok ? '● ' : '○ ', relay.ok ? dict.saved : relay.updatedAt || ''),
        ),
        relay.error ? h('div', { className: 'ap-note ap-error' }, relay.error) : null,
        h(MoneyRow, {
          leftLabel: dict.balance,
          leftValue: money(relay.balance, relay.currency),
          rightLabel: dict.today,
          rightValue: money(relay.todayCost, relay.currency),
          title: `${relay.label || dict.relay}\n${relay.note || ''}`,
        }),
        percent !== null ? h(Bar, { value: percent, color: percent <= 15 ? 'var(--dsw-alias-state-error-primary)' : percent <= 35 ? 'var(--dsw-alias-state-warn-primary)' : 'var(--dsw-alias-state-success-primary)' }) : null,
        h('div', { className: 'ap-note' }, meta.length ? meta.join(' · ') : dict.noData),
        relay.note ? h('div', { className: 'ap-note' }, relay.note) : null,
        relay.updatedAt ? h('div', { className: 'ap-muted' }, `${dict.updated} ${relay.updatedAt}`) : null,
      )
    }

    function Field({ label, hint, children }) {
      return h('div', { className: 'ap-field' },
        h('label', null, label),
        children,
        hint ? h('div', { className: 'ap-hint' }, hint) : null,
      )
    }

    function SettingsPanel({ config, keyConfigured, dict, onClose, onSaved }) {
      const [draft, setDraft] = useState(() => ({
        ...JSON.parse(JSON.stringify(config || {})),
        apiKey: '',
        clearKey: false,
      }))
      const [busy, setBusy] = useState(false)
      const [status, setStatus] = useState(null)
      const [testBusy, setTestBusy] = useState(false)

      const usage = draft.usage || {}
      const custom = usage.custom || {}
      const setUsage = (key, value) => setDraft((current) => ({ ...current, usage: { ...(current.usage || {}), [key]: value } }))
      const setCustom = (key, value) => setDraft((current) => ({ ...current, usage: { ...(current.usage || {}), custom: { ...((current.usage || {}).custom || {}), [key]: value } } }))
      const setRoot = (key, value) => setDraft((current) => ({ ...current, [key]: value }))

      const save = async () => {
        setBusy(true)
        setStatus(null)
        try {
          const payload = {
            settings: {
              enabled: draft.enabled !== false,
              refreshMs: Number(draft.refreshMs) || 1000,
              temperatureMode: draft.temperatureMode || 'auto',
              showDsh: Boolean(draft.showDsh),
              showAgents: Boolean(draft.showAgents),
              hideOffline: Boolean(draft.hideOffline),
              maskTaskTitles: Boolean(draft.maskTaskTitles),
              usage: {
                enabled: Boolean(usage.enabled),
                label: usage.label || 'My relay',
                provider: usage.provider || 'auto',
                baseUrl: usage.baseUrl || '',
                currency: usage.currency || 'USD',
                monthlyBudget: Number(usage.monthlyBudget) || 0,
                custom: {
                  balanceUrl: custom.balanceUrl || '',
                  usageUrl: custom.usageUrl || '',
                  balancePath: custom.balancePath || '',
                  todayCostPath: custom.todayCostPath || '',
                  todayTokensPath: custom.todayTokensPath || '',
                  todayRequestsPath: custom.todayRequestsPath || '',
                },
              },
            },
            apiKey: draft.apiKey ? draft.apiKey : undefined,
            clearKey: Boolean(draft.clearKey),
          }
          const response = await fetch(`${API}/config`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(payload),
          })
          const result = await response.json()
          if (!result.ok) throw new Error(result.error || 'save failed')
          onSaved(result.config, result.keyConfigured)
        } catch (error) {
          setStatus({ ok: false, text: String(error.message || error) })
        } finally {
          setBusy(false)
        }
      }

      const test = async () => {
        setTestBusy(true)
        setStatus(null)
        try {
          const response = await fetch(`${API}/usage/test`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              usage: {
                enabled: true,
                label: usage.label || 'My relay',
                provider: usage.provider || 'auto',
                baseUrl: usage.baseUrl || '',
                currency: usage.currency || 'USD',
                monthlyBudget: Number(usage.monthlyBudget) || 0,
                custom: {
                  balanceUrl: custom.balanceUrl || '',
                  usageUrl: custom.usageUrl || '',
                  balancePath: custom.balancePath || '',
                  todayCostPath: custom.todayCostPath || '',
                  todayTokensPath: custom.todayTokensPath || '',
                  todayRequestsPath: custom.todayRequestsPath || '',
                },
              },
              apiKey: draft.apiKey || undefined,
            }),
          })
          const result = await response.json()
          if (!result.ok) throw new Error(result.error || 'test failed')
          const probe = result.result || {}
          if (probe.ok) {
            const parts = []
            if (probe.balance !== null && probe.balance !== undefined) parts.push(`${dict.balance} ${money(probe.balance, probe.currency || usage.currency)}`)
            if (probe.todayCost !== null && probe.todayCost !== undefined) parts.push(`${dict.today} ${money(probe.todayCost, probe.currency || usage.currency)}`)
            setStatus({ ok: true, text: `${dict.testOk}${parts.length ? ` · ${parts.join(' · ')}` : ''}` })
          } else {
            setStatus({ ok: false, text: `${dict.testFail}: ${probe.error || probe.note || dict.noData}` })
          }
        } catch (error) {
          setStatus({ ok: false, text: `${dict.testFail}: ${String(error.message || error)}` })
        } finally {
          setTestBusy(false)
        }
      }

      return h('div', { className: 'ap-settings' },
        h('div', { className: 'ap-section-title' },
          h('span', null, dict.settings),
          h('button', { type: 'button', className: 'ap-btn', onClick: onClose }, dict.back),
        ),
        h('div', { className: 'ap-group' },
          h('div', { className: 'ap-group-title' }, dict.display),
          h(ToggleRow, { label: dict.showDsh, checked: Boolean(draft.showDsh), onChange: (value) => setRoot('showDsh', value) }),
          h(ToggleRow, { label: dict.showAgents, checked: Boolean(draft.showAgents), onChange: (value) => setRoot('showAgents', value) }),
          h(ToggleRow, { label: dict.hideOffline, checked: Boolean(draft.hideOffline), onChange: (value) => setRoot('hideOffline', value) }),
          h(ToggleRow, { label: dict.maskTitles, checked: Boolean(draft.maskTaskTitles), onChange: (value) => setRoot('maskTaskTitles', value) }),
          h(Field, { label: dict.refresh, hint: dict.refreshHint },
            h('input', { className: 'ap-input', type: 'number', min: 500, max: 5000, step: 100, value: draft.refreshMs || 1000, onChange: (event) => setRoot('refreshMs', Number(event.target.value)) }),
          ),
          h(Field, { label: dict.tempSource, hint: dict.tempHint },
            h('select', { className: 'ap-select', value: draft.temperatureMode || 'auto', onChange: (event) => setRoot('temperatureMode', event.target.value) },
              h('option', { value: 'auto' }, dict.tempAuto),
              h('option', { value: 'hwinfo' }, dict.tempHwinfo),
              h('option', { value: 'lhm' }, dict.tempLhm),
              h('option', { value: 'acpi' }, dict.tempAcpi),
              h('option', { value: 'off' }, dict.tempOff),
            ),
          ),
        ),
        h('div', { className: 'ap-group' },
          h('div', { className: 'ap-group-title' }, dict.usageSource),
          h(ToggleRow, { label: dict.enableRelay, checked: Boolean(usage.enabled), onChange: (value) => setUsage('enabled', value) }),
          h('div', { className: 'ap-row' },
            h(Field, { label: dict.label }, h('input', { className: 'ap-input', value: usage.label || '', maxLength: 40, onChange: (event) => setUsage('label', event.target.value) })),
            h(Field, { label: dict.currency }, h('select', { className: 'ap-select', value: usage.currency || 'USD', onChange: (event) => setUsage('currency', event.target.value) },
              h('option', { value: 'USD' }, 'USD ($)'),
              h('option', { value: 'CNY' }, 'CNY (¥)'),
            )),
          ),
          h(Field, { label: dict.provider }, h('select', { className: 'ap-select', value: usage.provider || 'auto', onChange: (event) => setUsage('provider', event.target.value) },
            h('option', { value: 'auto' }, dict.providerAuto),
            h('option', { value: 'oneapi' }, dict.providerOneapi),
            h('option', { value: 'deepseek' }, dict.providerDeepseek),
            h('option', { value: 'openrouter' }, dict.providerOpenrouter),
            h('option', { value: 'custom' }, dict.providerCustom),
          )),
          h(Field, { label: dict.baseUrl, hint: 'https://your-relay.example.com' },
            h('input', { className: 'ap-input', value: usage.baseUrl || '', placeholder: 'https://your-relay.example.com', onChange: (event) => setUsage('baseUrl', event.target.value) }),
          ),
          h(Field, { label: dict.apiKey, hint: keyConfigured ? dict.apiKeySaved : dict.privacy },
            h('input', { className: 'ap-input', type: 'password', value: draft.apiKey || '', placeholder: keyConfigured ? '••••••••' : 'sk-...', autoComplete: 'off', onChange: (event) => setDraft((current) => ({ ...current, apiKey: event.target.value, clearKey: false })) }),
          ),
          h(Field, { label: dict.budget },
            h('input', { className: 'ap-input', type: 'number', min: 0, step: 1, value: usage.monthlyBudget || 0, onChange: (event) => setUsage('monthlyBudget', Number(event.target.value)) }),
          ),
          keyConfigured ? h('div', { className: 'ap-toggle-row' },
            h('span', { className: 'ap-hint', style: { color: draft.clearKey ? 'var(--dsw-alias-state-error-primary)' : undefined } }, draft.clearKey ? dict.clearKeyHint : ''),
            h('button', { type: 'button', className: 'ap-btn', onClick: () => setDraft((current) => ({ ...current, clearKey: !current.clearKey, apiKey: '' })) }, dict.clearKey),
          ) : null,
          usage.provider === 'custom' ? h('div', { className: 'ap-group', style: { background: 'transparent', padding: 0 } },
            h('div', { className: 'ap-group-title' }, dict.sectionAdvanced),
            h('div', { className: 'ap-hint' }, dict.customHint),
            h(Field, { label: dict.customBalanceUrl }, h('input', { className: 'ap-input', value: custom.balanceUrl || '', onChange: (event) => setCustom('balanceUrl', event.target.value) })),
            h(Field, { label: dict.customUsageUrl }, h('input', { className: 'ap-input', value: custom.usageUrl || '', onChange: (event) => setCustom('usageUrl', event.target.value) })),
            h(Field, { label: dict.customPaths }, h('div', { className: 'ap-row' },
              h('input', { className: 'ap-input', placeholder: 'data.balance', value: custom.balancePath || '', onChange: (event) => setCustom('balancePath', event.target.value) }),
              h('input', { className: 'ap-input', placeholder: 'data.today_cost', value: custom.todayCostPath || '', onChange: (event) => setCustom('todayCostPath', event.target.value) }),
            )),
            h('div', { className: 'ap-row' },
              h('input', { className: 'ap-input', placeholder: 'today tokens path', value: custom.todayTokensPath || '', onChange: (event) => setCustom('todayTokensPath', event.target.value) }),
              h('input', { className: 'ap-input', placeholder: 'today requests path', value: custom.todayRequestsPath || '', onChange: (event) => setCustom('todayRequestsPath', event.target.value) }),
            ),
          ) : null,
        ),
        h('div', { className: 'ap-group' },
          h('div', { className: 'ap-group-title' }, dict.desktopTitle),
          h('div', { className: 'ap-hint' }, dict.desktopBody),
          h('a', {
            className: 'ap-btn primary',
            href: DESKTOP_URL,
            target: '_blank',
            rel: 'noreferrer',
            style: { display: 'inline-block', textDecoration: 'none', textAlign: 'center' },
          }, dict.desktopDownload),
        ),
        status ? h('div', { className: `ap-status ${status.ok ? 'ok' : 'err'}` }, status.text) : null,
        h('div', { className: 'ap-actions-row' },
          h('button', { type: 'button', className: 'ap-btn', disabled: testBusy || busy, onClick: test }, testBusy ? dict.testing : dict.test),
          h('button', { type: 'button', className: 'ap-btn primary', disabled: busy || testBusy, onClick: save }, dict.save),
        ),
        h('div', { className: 'ap-hint' }, dict.privacy),
      )
    }

    function Widget({ ctx }) {
      const dict = DICT[useLang(ctx)] || DICT.en
      const [config, setConfig] = useState(null)
      const [keyConfigured, setKeyConfigured] = useState(false)
      const [configError, setConfigError] = useState('')
      const [snapshot, setSnapshot] = useState(null)
      const [usage, setUsage] = useState(null)
      const [usageError, setUsageError] = useState('')
      const [reloadSeq, setReloadSeq] = useState(0)
      const [tab, setTab] = useState('dsh')
      const [settingsOpen, setSettingsOpen] = useState(false)
      const [minimized, setMinimized] = useState(false)
      const [dragging, setDragging] = useState(false)
      const [spark, setSpark] = useState(() => Array(40).fill(0))
      const [position, setPosition] = usePersistedState('agent-pulse.position.v1', initialPosition)
      const [pinned, setPinned] = usePersistedState('agent-pulse.pinned.v1', false)
      const [compact, setCompact] = usePersistedState('agent-pulse.compact.v1', false)
      const dragRef = useRef(null)
      const safePosition = position && typeof position === 'object' ? position : initialPosition()
      const pos = clampPosition(safePosition.left, safePosition.top, minimized)

      const loadConfig = useCallback(async () => {
        try {
          const response = await fetch(`${API}/config`, { cache: 'no-store' })
          const result = await response.json()
          if (!result.ok) throw new Error(result.error || 'config failed')
          setConfig(result.config)
          setKeyConfigured(Boolean(result.keyConfigured))
          setConfigError('')
        } catch (error) {
          setConfigError(String(error.message || error))
        }
      }, [])

      useEffect(() => { loadConfig() }, [loadConfig])

      const refreshMs = Math.max(500, Math.min(5000, Number(config && config.refreshMs) || 1000))

      useEffect(() => {
        let alive = true
        let timer = null
        const tick = async () => {
          try {
            const response = await fetch(`${API}/snapshot`, { cache: 'no-store' })
            const result = await response.json()
            if (alive && result.ok) setSnapshot(result)
          } catch {}
          if (alive) timer = setTimeout(tick, refreshMs)
        }
        tick()
        return () => { alive = false; if (timer) clearTimeout(timer) }
      }, [refreshMs])

      useEffect(() => {
        if (!snapshot || !snapshot.ts) return
        const cpu = snapshot.cpu ? Number(snapshot.cpu.percent) || 0 : 0
        setSpark((current) => [...current.slice(-39), cpu])
      }, [snapshot && snapshot.ts])

      useEffect(() => {
        let alive = true
        let timer = null
        const tick = async (force) => {
          if (document.visibilityState === 'hidden') {
            if (alive) timer = setTimeout(() => tick(false), 12000)
            return
          }
          try {
            const response = await fetch(`${API}/usage${force ? '?force=1' : ''}`, { cache: 'no-store' })
            const result = await response.json()
            if (alive && result.ok) { setUsage(result); setUsageError('') }
            else if (alive && result.error) setUsageError(result.error)
          } catch {
            if (alive) setUsageError(dict.hostOffline)
          }
          if (alive) timer = setTimeout(() => tick(false), 12000)
        }
        tick(reloadSeq > 0)
        return () => { alive = false; if (timer) clearTimeout(timer) }
      }, [reloadSeq, dict.hostOffline])

      const showDsh = config ? config.showDsh !== false : snapshot && snapshot.config ? snapshot.config.showDsh !== false : true
      const showAgents = config ? config.showAgents !== false : snapshot && snapshot.config ? snapshot.config.showAgents !== false : true
      const hideOffline = config ? Boolean(config.hideOffline) : snapshot && snapshot.config ? Boolean(snapshot.config.hideOffline) : false
      const agents = snapshot && Array.isArray(snapshot.agents) ? snapshot.agents : []
      const shownAgents = (hideOffline ? agents.filter((agent) => agent.running) : agents).slice(0, 6)
      const runningCount = agents.filter((agent) => agent.running).length
      const dsh = usage ? usage.dsh : null
      const relay = usage ? usage.relay : null
      const relayLabel = (config && config.usage && config.usage.label) || dict.relay

      useEffect(() => {
        if (!showDsh && tab === 'dsh') setTab('relay')
      }, [showDsh, tab])

      useEffect(() => {
        if (!configError) return
        const timer = setTimeout(() => setConfigError(''), 6000)
        return () => clearTimeout(timer)
      }, [configError])

      const onPointerDown = (event) => {
        if (pinned || event.button !== 0) return
        if (event.target && typeof event.target.closest === 'function' && event.target.closest('button,input,select,textarea,a')) return
        dragRef.current = { x: event.clientX, y: event.clientY, left: pos.left, top: pos.top }
        setDragging(true)
        try { event.currentTarget.setPointerCapture(event.pointerId) } catch {}
        event.preventDefault()
      }
      const onPointerMove = (event) => {
        if (!dragRef.current) return
        const next = clampPosition(
          dragRef.current.left + event.clientX - dragRef.current.x,
          dragRef.current.top + event.clientY - dragRef.current.y,
          minimized,
        )
        setPosition(next)
      }
      const onPointerUp = () => {
        dragRef.current = null
        setDragging(false)
      }

      useEffect(() => {
        const onResize = () => setPosition((current) => clampPosition(current.left, current.top, minimized))
        window.addEventListener('resize', onResize)
        return () => window.removeEventListener('resize', onResize)
      }, [minimized, setPosition])

      const openSettings = () => { setSettingsOpen(true); setMinimized(false) }

      if (minimized) {
        const cpu = snapshot && snapshot.cpu ? Number(snapshot.cpu.percent) || 0 : null
        const temp = snapshot && snapshot.temp && snapshot.temp.value !== null && snapshot.temp.value !== undefined ? Number(snapshot.temp.value) : null
        return h('button', {
          type: 'button',
          className: 'ap-pill',
          style: { left: pos.left, top: pos.top },
          title: dict.title,
          onClick: () => setMinimized(false),
        },
          h('span', { className: 'ap-dot' }),
          h('b', null, 'AP'),
          cpu === null ? null : h('span', null, `CPU ${cpu.toFixed(0)}%`),
          temp === null ? null : h('span', { className: `ap-temp ${temp >= 80 ? 'hot' : temp >= 65 ? 'warm' : ''}` }, `${temp.toFixed(0)}°C`),
        )
      }

      const header = h('div', {
        className: `ap-head${pinned ? ' locked' : ''}${dragging ? ' dragging' : ''}`,
        onPointerDown,
        onPointerMove,
        onPointerUp,
        onPointerCancel: onPointerUp,
      },
        h('span', { className: 'ap-dot', style: { background: 'var(--dsw-alias-state-success-primary)', color: 'var(--dsw-alias-state-success-primary)' } }),
        h('span', { className: 'ap-title' }, dict.title),
        h('span', { className: 'ap-meta' }, snapshot && snapshot.sampleMs ? `${snapshot.sampleMs.toFixed(0)}ms` : ''),
        h('span', { className: 'ap-actions' },
          h(IconButton, { label: pinned ? dict.unpin : dict.pin, active: pinned, onClick: () => setPinned(!pinned) }, h(Icon, { name: 'pin' })),
          h(IconButton, { label: compact ? dict.expand : dict.compact, active: compact, onClick: () => setCompact(!compact) }, h(Icon, { name: 'compact' })),
          h(IconButton, { label: dict.settings, active: settingsOpen, onClick: openSettings }, h(Icon, { name: 'gear' })),
          h(IconButton, { label: dict.minimize, onClick: () => setMinimized(true) }, h(Icon, { name: 'minimize' })),
        ),
      )

      let body
      if (settingsOpen) {
        body = h(SettingsPanel, {
          config,
          keyConfigured,
          dict,
          onClose: () => setSettingsOpen(false),
          onSaved: (nextConfig, nextKey) => {
            setConfig(nextConfig)
            setKeyConfigured(Boolean(nextKey))
            setSettingsOpen(false)
            setReloadSeq((value) => value + 1)
            loadConfig()
          },
        })
      } else {
        const tabs = []
        if (showDsh) tabs.push({ id: 'dsh', label: dict.dsh })
        tabs.push({ id: 'relay', label: relayLabel })
        const activeTab = tabs.some((item) => item.id === tab) ? tab : tabs[0].id
        const usageBody = h('div', { className: 'ap-usage' },
          tabs.length > 1 ? h('div', { className: 'ap-tabs' },
            tabs.map((item) => h('button', {
              key: item.id,
              type: 'button',
              className: `ap-tab${activeTab === item.id ? ' active' : ''}`,
              onClick: () => setTab(item.id),
            }, item.label)),
          ) : null,
          usageError ? h('div', { className: 'ap-note ap-error' }, usageError) : null,
          activeTab === 'dsh' ? h(DshPage, { dsh, dict }) : h(RelayPage, { relay, dict, onOpenSettings: openSettings }),
        )

        body = h('div', { className: 'ap-body' },
          h(SystemGrid, { snap: snapshot, dict }),
          compact ? null : h('div', { className: 'ap-spark' },
            h('span', { className: 'ap-spark-label' }, 'CPU'),
            h(Sparkline, { values: spark }),
          ),
          showAgents ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6 } },
            h('div', { className: 'ap-section-title' },
              h('span', null, dict.agents),
              h('span', { className: 'ap-muted' }, `${runningCount} ${dict.running}`),
            ),
            compact ? null : (shownAgents.length
              ? shownAgents.map((agent) => h(AgentRow, { key: agent.id, agent, dict }))
              : h('div', { className: 'ap-note' }, dict.noAgents)),
          ) : null,
          usageBody,
          configError ? h('div', { className: 'ap-note ap-error' }, `${dict.hostOffline}: ${configError}`) : null,
        )
      }

      return h('div', { className: 'ap-root', style: { left: pos.left, top: pos.top } },
        h('div', { className: 'ap-card' },
          header,
          body,
        ),
      )
    }

    class WidgetBoundary extends React.Component {
      constructor(props) {
        super(props)
        this.state = { failed: false }
      }
      static getDerivedStateFromError() {
        return { failed: true }
      }
      render() {
        if (this.state.failed) return null
        return this.props.children
      }
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        const style = document.createElement('style')
        style.setAttribute('data-agent-pulse', '1')
        style.textContent = CSS
        const removeStyle = () => { try { style.remove() } catch {} }
        if (typeof ctx.effect === 'function') {
          ctx.effect(() => {
            document.head.appendChild(style)
            return removeStyle
          })
        } else {
          document.head.appendChild(style)
        }
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay', id: 'agent-pulse', order: 30,
        }, () => h(WidgetBoundary, null, h(Widget, { ctx }))))
      },
    }
  },
})
