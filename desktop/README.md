# Agent Pulse Desktop

A native Windows floating card for the same data as the DSH plugin: CPU temperature, memory, network, agent-client process usage, and today's DSH usage.

## Run

1. Download `AgentPulse-Desktop.zip` from the [latest release](https://github.com/SyRiver/mark1/releases/latest/download/AgentPulse-Desktop.zip).
2. Unzip it anywhere and run `AgentPulse.exe`.
3. The card appears in the top-right corner. Drag it, pin it, switch to compact mode, or minimize it to the system tray.

No installer is required. Settings and logs are stored in `%APPDATA%\AgentPulse`, not next to the executable.

## What it shows

- **CPU temperature** from HWiNFO shared memory, LibreHardwareMonitor WMI, or the ACPI thermal zone. If no real sensor is readable, the card shows `--°C`; it never invents a value.
- **CPU / memory / network** and a CPU sparkline.
- **Agent clients**: Codex, MiMo, DSH, WorkBuddy (configurable in `%APPDATA%\AgentPulse\config.json`).
- **DSH usage**: today's tokens, estimated cost, TPS/first-token latency, and the last three tasks, read from local `~/.dsh/sessions`. The DSH account balance is read from the local DSH login through the platform billing interface.

## Configuration

Open the gear.

| Setting | Meaning |
|---|---|
| Theme | Dark or light. |
| Refresh interval | 500–5000 ms. |
| Opacity | 0.5–1.0. |
| Always on top | Keep the card above other windows. |
| Hide offline agents | Hide clients that are not running. |
| Temperature source | Auto (HWiNFO → LHM → ACPI), HWiNFO, LHM, ACPI, or off. |
| Usage source | DSH account billing, or token-based estimate only. |
| Mask task titles | Show `Task 1/2/3` instead of session titles. |

Advanced process rules and pricing are in `%APPDATA%\AgentPulse\config.json`.

## Privacy

- No relay base URL, API key, account token, or session title is bundled.
- Settings are local. The app reads local DSH session logs and the local DSH account grant; it sends no data anywhere except the DSH platform billing request made by the local login.
- Logs live in `%APPDATA%\AgentPulse\agentpulse-desktop.log`.

## Build from source

```powershell
python -m pip install -r requirements.txt
python -m pip install pyinstaller
.\build.ps1
```

Output: `dist\AgentPulse-Desktop.zip` (onedir, no Python installation required).
