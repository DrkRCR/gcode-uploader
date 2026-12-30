import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { moonrakerBridgePlugin } from './server/viteMoonrakerPlugin.js'

const DASHBOARD_PORT = Number(process.env.DASHBOARD_PORT || 5174)
const MOONRAKER_PORT = Number(process.env.MOONRAKER_PORT || 7125)

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    moonrakerBridgePlugin({
      dashboardPort: DASHBOARD_PORT,
      moonrakerPort: MOONRAKER_PORT,
    }),
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'logo.png'],
      workbox: {
        // Never intercept Moonraker / Bridge API requests in the Service Worker
        navigateFallbackDenylist: [/^\/api\//, /^\/server\//, /^\/printer\//, /^\/machine\//, /^\/access\//, /^\/websocket/],
      },
      manifest: {
        name: 'Infinity Layers (Creality Print Edition)',
        short_name: 'Infinity Print',
        description: 'Web Serial GCODE Streamer with Moonraker Bridge for Creality Print',
        theme_color: '#0f172a',
        background_color: '#0f172a',
        display: 'standalone',
        icons: [
          {
            src: 'logo.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: 'logo.png',
            sizes: '512x512',
            type: 'image/png'
          }
        ]
      }
    })
  ],
  server: {
    host: true,
    port: DASHBOARD_PORT,
    strictPort: false,
  },
  preview: {
    host: true,
    port: DASHBOARD_PORT,
  },
})
