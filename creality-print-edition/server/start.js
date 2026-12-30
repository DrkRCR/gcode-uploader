import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMoonrakerBridge, getLocalIPv4Addresses, DEFAULT_MOONRAKER_PORT } from './moonrakerBridge.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.resolve(__dirname, '..', 'dist');
const dashboardPort = Number(process.env.DASHBOARD_PORT || 5174);
const moonrakerPort = DEFAULT_MOONRAKER_PORT;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.gcode': 'text/plain; charset=utf-8',
};

const bridge = createMoonrakerBridge({ moonrakerPort, dashboardPort });

await bridge.startMoonrakerServer();

const server = http.createServer(async (req, res) => {
  const handled = await bridge.handleRequest(req, res);
  if (handled) return;

  if (!fs.existsSync(distDir)) {
    res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Dashboard build not found. Run "npm run build" first, or use "npm run dev".');
    return;
  }

  const urlObj = new URL(req.url || '/', 'http://localhost');
  let reqPath = decodeURIComponent(urlObj.pathname);
  if (reqPath === '/') reqPath = '/index.html';

  let filePath = path.join(distDir, reqPath);
  if (!filePath.startsWith(distDir)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(distDir, 'index.html');
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
  });
  fs.createReadStream(filePath).pipe(res);
});

server.on('upgrade', (req, socket, head) => {
  if (!bridge.handleUpgrade(req, socket, head)) {
    socket.destroy();
  }
});

server.listen(dashboardPort, '0.0.0.0', () => {
  const ips = getLocalIPv4Addresses();
  const primary = ips[0]?.address || '127.0.0.1';
  console.log(`[Infinity Layers] Dashboard (Creality Print Edition) running at:`);
  console.log(`  Local:   http://localhost:${dashboardPort}`);
  console.log(`  Network: http://${primary}:${dashboardPort}`);
});

function shutdown() {
  bridge.stopMoonrakerServer();
  server.close(() => process.exit(0));
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
