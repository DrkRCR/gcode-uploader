# Infinity Layers — Creality Print Edition

Send sliced `.gcode` files **directly from Creality Print 6.x** (and **OrcaSlicer / PrusaSlicer**) over your local Wi-Fi straight to a USB-connected Marlin 3D printer (such as a stock **Creality Ender-3 V3 SE**) — **no SD card, no manual export/re-upload, and no PowerShell required after setup.**

The original Web Serial dashboard in the repository root stays untouched.

## Features

- **Native Creality Print LAN Emulator** (`Send to Lan Printer` → `My Device`):
  - HTTP port **`80`**: `GET /info` and `POST /upload/<filename>.gcode`
  - WebSocket port **`9999`**: `ws://<your-ip>:9999/` (`wsslicer` subprotocol), live telemetry, heartbeats, and `opGcodeFile` auto-print
- **Moonraker & OctoPrint Compatibility** (port **`7125`**): works out of the box with **OrcaSlicer** and **PrusaSlicer**
- **Auto-Print or Pre-Flight Review:**
  - **Start Print** → strips `M73`, analyzes, visualizes, and auto-starts printing immediately (when USB is connected)
  - **Send Only** → loads into the 2D Layer Visualizer and opens **Pre-flight Check**
- **Web Serial USB Auto-Reconnect:** Remembers your authorized printer port (`usbVendorId`/`usbProductId` + baud rate) and reconnects silently on reload, plus detects physical USB unplug immediately
- **Phone Push Notifications (`ntfy.sh`, Discord, Telegram):** Server-side delivery with zero CORS issues; config is saved locally in `notifications.json` (gitignored) and shared with the Windows desktop widget
- **Multi-Tab Safety Guard:** A second disconnected viewer tab (or phone browser) can never overwrite an active USB-connected/printing session
- **Optional Muggy Meter Humidity Integration:** Displays live room temp/humidity from a local Widget Store / Muggy Meter bridge inside **Creality Print Link** and **Pre-flight Check** (warns at `>= 55%` for PETG/TPU, `>= 65%` for PLA)
- **Silent Windows Launcher & Auto-Start:** Runs quietly in the background with no visible terminal window

## Quick Start (Windows — 1 Click)

### Requirements
- **Node.js LTS** (18+): https://nodejs.org/
- **Chrome, Edge, or Brave** (Web Serial API support)

### 1. Start the Bridge & Dashboard
Double-click **`Setup & Start.bat`** inside `creality-print-edition/`.
It will automatically:
1. Install dependencies (first run only)
2. Build `dist/` (first run only)
3. Start the bridge silently in the background (`:80`, `:9999`, `:7125`, `:5174`)
4. Open **`http://localhost:5174`** in your browser

> First time only: click **Connect** in the dashboard and select your printer's USB COM port. After that, the dashboard auto-reconnects whenever the tab opens.

### 2. Install Ender-3 V3 SE LAN Presets (Optional — Creality Print 6.x)
Because stock Ender-3 V3 SE has no built-in Wi-Fi model code in Creality Print, this bridge emulates `F005` (**Ender-3 V3 KE**).
To print safely with **Marlin 2 V3 SE speeds, accelerations (`2500 mm/s²`), jerks (`8–10 mm/s`), and start/end G-code**:
1. Double-click **`presets\Install Creality Print Presets.bat`**
2. Restart **Creality Print 6.x**
3. Select:
   - **Printer:** `Creality Ender-3 V3 SE (Infinity Layers LAN)`
   - **Process:** `0.12mm Fine`, `0.16mm Optimal`, or `0.20mm Standard V3 SE (KE LAN)`

### 3. Connect Creality Print
1. Copy the PC IP shown in the dashboard's **Creality Print Link** card (e.g. `192.168.1.5`).
2. In **Creality Print** → **Device** → **`+ Manual Add`** → choose the **`Creality`** tab (not `Other`).
3. Enter your PC IP into the 4 boxes and click **OK**.
4. Slice your model → click **Send to Lan Printer** → turn **Print Calibration** off → click **Start Print** or **Send Only**.

## Phone Push Notifications (`ntfy.sh`)
1. Install the free **ntfy** app on iPhone (App Store) or Android (Play Store).
2. Tap **`+`** and subscribe to a **private random topic name** (e.g. `il-ender3-k84m29xp`).
3. Click **Alerts** in the dashboard header → enable **ntfy.sh Phone Push** → paste the exact same topic name → click **Send Test Alert**.
   - Also supports **Discord Webhook** and **Telegram Bot**.
   - See `notifications.example.json` for the config schema (`notifications.json` is gitignored).
   - **iPhone tip:** Lock your phone or leave the `ntfy` app before testing, and allow `ntfy` in your Focus/Sleep mode if you want overnight alerts.

## Background Controls (Windows)
Inside `launcher\`:
- **`Start Infinity Layers.vbs`** — Start silently & open dashboard (pass `--no-browser` for background-only)
- **`Stop Infinity Layers.bat`** — Stop the background bridge
- **`Toggle Auto-Start at Login.bat`** — Enable/disable silent startup on Windows login

## Manual CLI Usage
```bash
cd creality-print-edition
npm install
npm run build:start   # production mode (serves dist/ + all bridges)
# or:
npm run dev           # Vite dev server on :5174 + all bridges
```

## Ports & Environment Variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `DASHBOARD_PORT` | `5174` | Web dashboard UI (`5173` stays free for original app) |
| `CREALITY_HTTP_PORT` | `80` | Creality native LAN `/info` and `/upload` |
| `CREALITY_WS_PORT` | `9999` | Creality native LAN `wsslicer` WebSocket |
| `MOONRAKER_PORT` | `7125` | Moonraker + `octoprint_compat` REST/WS API |
| `CREALITY_MODEL` | `F005` | Emulated model code (`F005` = Ender-3 V3 KE, `F001` = Ender-3 V3) |
| `CREALITY_HOSTNAME` | `InfinityLayers-Ender3V3` | Reported printer hostname |
| `WIDGET_TELEMETRY_PORT` | `17488` | Local desktop widget telemetry bridge |

## Troubleshooting
- **Port `80` in use:** Set `CREALITY_HTTP_PORT` or stop whatever service holds port `80` (IIS, Apache, etc.).
- **Creality Print can't find the PC:** Allow Node.js through Windows Defender Firewall on **Private** networks, and confirm both devices are on the same subnet.
- **"Printer profile is not compatible":** Make sure you selected **`Creality Ender-3 V3 SE (Infinity Layers LAN)`** (or a V3 KE preset) instead of the stock V3 SE preset.
- **Bridge logs:** Check `creality-print-edition/bridge.log` (auto-created when started via the silent launcher).
