# Infinity Layers — G-Code Uploader

A browser-based Web Serial 3D printer streamer and dashboard built with React + Vite.

## Editions & Components

| Folder | Description |
| --- | --- |
| [root (`src/`)](.) | Original **Infinity Layers** Web Serial G-Code Streamer (port `5173`) |
| **[`creality-print-edition/`](creality-print-edition/README.md)** | Standalone copy with **Native Creality Print LAN (`:80/:9999`)**, **Moonraker/OctoPrint (`:7125`)**, **USB auto-reconnect**, **`ntfy.sh` / Discord / Telegram phone push**, **silent Windows launcher**, and **Ender-3 V3 SE LAN presets** (port `5174`) |
| [`desktop-widget/`](desktop-widget/) | Companion Windows system-tray widget (`InfinityLayersWidget.exe`) with live progress, temps, print controls, and Creality Bridge manager |
| [`lite-version/`](lite-version/) | Minimal lightweight streamer build |
| [`GCODE Uploader APK/`](GCODE%20Uploader%20APK/) | Capacitor Android wrapper |

## Quick Start

### Original Dashboard
```bash
npm install
npm run dev
```
Open `http://localhost:5173` in Chrome, Edge, or Brave.

### Creality Print Edition (Direct LAN Printing from Creality Print 6.x / OrcaSlicer)
On Windows, simply double-click **`creality-print-edition\Setup & Start.bat`** — full guide in **[`creality-print-edition/README.md`](creality-print-edition/README.md)**.

### Optional Windows Desktop Widget
```powershell
cd desktop-widget
.\build.ps1
.\InfinityLayersWidget.exe
```
