# Agent Pulse

[English](README.md)

一个用于 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）的可拖动悬浮监测卡片：CPU 温度、内存、网络、AI 客户端进程占用、今日 DSH 用量，以及用户自己配置的中转站余额与今日消费。

![Agent Pulse 悬浮卡片](docs/preview.svg)

> 示意图中的数据均为虚构并已脱敏。插件不内置任何中转站 URL 或 API Key：两者默认为空，由用户在设置中填写。

## 功能

- **悬浮卡片**：注册在 DSH Web UI 的 `shell.overlay`，可拖动、锁定位置、紧凑模式、最小化为小胶囊；齿轮打开设置。
- **CPU / 内存 / 网络**：CPU 由 `os.cpus()` 差分计算，内存来自系统，网络来自 Windows 性能计数器（回环网卡已排除，失败时回退到网卡统计）。
- **CPU 温度**（只显示真实传感器）：
  1. **HWiNFO 共享内存**（`Global\HWiNFO_SENS_SM2`），按头部声明的传感器/读数步长解析；需要 HWiNFO 开启 *Shared Memory Support*。
  2. **LibreHardwareMonitor WMI**（`root/LibreHardwareMonitor` 的 `Sensor` 类），需要 LHM 运行并开启 WMI。
  3. **ACPI 温区**兜底，并做活性校验：连续 6 次几乎不变的值判定为占位值，不当作 CPU 温度。
  - 全部不可用时显示 `--°C`，悬停可看原因；绝不伪造温度。
- **Agent 客户端**：按进程名和命令行关键字匹配并遍历进程树，显示 Codex、MiMo、DSH、WorkBuddy 的 CPU、内存、进程数；可隐藏未运行项。
- **DSH 用量**：只读取本机 `~/.dsh/sessions`，支持边写边读的多帧 zstd 日志；显示今日 token、今日折算消费、轮/步数、实时 TPS/首字延迟和最近三次任务。任务名默认脱敏。
- **DSH 账号余额**：当 DSH 的 `deepseekAccount` 服务可用时读取，不直接读凭据文件。
- **中转站用量**：在卡片设置中填写 Base URL 和 API Key。支持：
  - OpenAI 兼容中转站（**OneAPI / NewAPI**）：`/v1/dashboard/billing/subscription` 与 `/v1/dashboard/billing/usage`；
  - **DeepSeek 官方** `GET /user/balance`；
  - **OpenRouter** `GET /api/v1/auth/key`；
  - **自定义 JSON**：可填余额/用量 URL 与点路径。
- **主题**：使用 DSH 的 `--dsw-alias-*` 主题变量，跟随明暗主题；只有数据颜色（CPU/内存/网络、Agent 颜色）使用字面色。

## 安装

包声明了 `dsh.bundle`，无构建步骤。

```sh
dsh plugin --profile <profile> add <路径或 Git 地址>
```

或在 DSH Web UI 中打开 **插件 → 添加插件**，选择本目录/仓库。插件是 profile bundle，重启后仍生效。

## 桌面悬浮窗

DSH 插件本身是 DSH Web UI 内的悬浮层。要得到和原桌面程序一样的原生 Windows 悬浮窗，请从同一个 Release 下载 **桌面 companion**：

[AgentPulse-Desktop.zip](https://github.com/SyRiver/mark1/releases/latest/download/AgentPulse-Desktop.zip)

解压后运行 `AgentPulse.exe`。它使用相同的 CPU 温度、Agent 客户端和 DSH 用量逻辑，配置保存在 `%APPDATA%\AgentPulse`，不需要安装 Python。桌面 companion 仅支持 Windows；用量页读取本机 DSH 会话。

## 配置你自己的数据

点击卡片右上角齿轮。

| 设置 | 含义 |
|---|---|
| **用量来源 → 启用自定义中转站** | 打开中转站页。 |
| **显示名称** | 页签名称，例如 `我的中转站`。 |
| **服务商** | 自动识别 / OpenAI 兼容中转站 / DeepSeek 官方 / OpenRouter / 自定义 JSON。 |
| **Base URL** | 中转站地址，例如 `https://relay.example.com`。除 `http://localhost` / `http://127.0.0.1` 外必须使用 HTTPS。 |
| **API Key** | 以 `agent-pulse/usage` 记录保存在 DSH 凭据库；不会回传到浏览器，也不会写入插件设置文件。 |
| **自定义 JSON** | 非常规账单接口的余额/用量 URL 与点路径（`data.balance`、`data.today_cost` 等）。 |
| **温度来源** | 自动 / HWiNFO / LibreHardwareMonitor / ACPI / 关闭。 |
| **刷新间隔** | 500–5000 毫秒。 |

**测试连接**按钮可在不保存的情况下探测当前配置。设置文件位于 `$DSH_HOME/agent-pulse/settings.json`，其中不含密钥。

### Windows 温度说明

- **HWiNFO**：在 Sensors 设置中启用 *Shared Memory Support*；插件以只读方式访问共享内存。免费版共享内存有时限，过期后重新勾选即可。
- **LibreHardwareMonitor**：运行 LHM 并启用 WMI。
- **ACPI**：不少笔记本只暴露固定占位值；活性校验会识别并提示，而不是显示假温度。
- macOS/Linux 仍显示 CPU、内存和用量；温度与逐进程采样仅支持 Windows。

## 隐私

- 系统与会话数据都在 DSH Host 进程内本机读取。
- 插件**不内置**任何中转站 URL、API Key、账号 token 或会话标题。用量来源默认关闭且为空。
- 中转站 API Key 通过 `ctx.credentials.modifyRecord()` 保存，只会发送给你配置的中转站；本地 HTTP 路由不会返回它。
- 本地路由 `/agent-pulse-api/*` 只返回快照、用量状态和脱敏后的设置；不返回密钥。
- DSH 任务名默认脱敏为 `Task 1`、`Task 2`……；不会修改会话文件。

## 限制

- CPU 温度与逐进程/Agent 采样仅支持 Windows。
- DSH 用量需要带 zstd 支持的 Node.js（使用 DSH Host 自带的 Node）。若不可用，DSH 页会提示无法读取会话。
- 中转站适配器只覆盖上述已知账单接口；私有协议请用 **自定义 JSON**。
- 悬浮卡片是 `shell.overlay` 里的 Web UI，不是原生桌面窗口。
- 插件详情图是示意图，不是真实账号截图。实时 UI 已通过 Host 路由和插槽注册验证；像素级浏览器检查需要已登录的 DSH 桌面页面。

## 开发

- Node.js 22.15+（DSH 会话日志的 zstd）；开发环境为 Node 24。
- `node --check index.js client.js lib/*.js` 做语法检查。
- Host 半注册 `/agent-pulse-api/{ping,snapshot,usage,config,usage/test}`；Client 半在 `shell.overlay` 注册卡片。
- 无构建步骤、无运行时依赖。

## 许可证

MIT，见 [LICENSE](LICENSE)。
