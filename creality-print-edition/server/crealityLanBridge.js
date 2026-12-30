import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { URL } from 'node:url';

const WS_MAGIC_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const DEFAULT_CREALITY_HTTP_PORT = Number(process.env.CREALITY_HTTP_PORT || 80);
const DEFAULT_CREALITY_WS_PORT = Number(process.env.CREALITY_WS_PORT || 9999);
const DEFAULT_CREALITY_MODEL = process.env.CREALITY_MODEL || 'F005'; // Ender-3 V3 KE (networked)
const DEFAULT_CREALITY_HOSTNAME = process.env.CREALITY_HOSTNAME || 'InfinityLayers-Ender3V3';
const DEFAULT_CREALITY_VERSION = process.env.CREALITY_VERSION || '1.1.0.15';

function getPrimaryMacAddress() {
  const interfaces = os.networkInterfaces();
  for (const list of Object.values(interfaces)) {
    if (!list) continue;
    for (const info of list) {
      if (info.family === 'IPv4' && !info.internal && info.mac && info.mac !== '00:00:00:00:00:00') {
        return info.mac.replace(/:/g, '').toUpperCase();
      }
    }
  }
  return 'A4B1C2D3E4F5';
}

function getPrimaryIp() {
  const interfaces = os.networkInterfaces();
  for (const list of Object.values(interfaces)) {
    if (!list) continue;
    for (const info of list) {
      if (info.family === 'IPv4' && !info.internal) {
        return info.address;
      }
    }
  }
  return '127.0.0.1';
}

function encodeWsFrame(text) {
  const payload = Buffer.from(text, 'utf8');
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x81;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function decodeWsFrames(buffer) {
  const frames = [];
  let offset = 0;

  while (offset + 2 <= buffer.length) {
    const byte1 = buffer[offset];
    const byte2 = buffer[offset + 1];
    const opcode = byte1 & 0x0f;
    const masked = (byte2 & 0x80) !== 0;
    let payloadLen = byte2 & 0x7f;
    let cursor = offset + 2;

    if (payloadLen === 126) {
      if (cursor + 2 > buffer.length) break;
      payloadLen = buffer.readUInt16BE(cursor);
      cursor += 2;
    } else if (payloadLen === 127) {
      if (cursor + 8 > buffer.length) break;
      payloadLen = Number(buffer.readBigUInt64BE(cursor));
      cursor += 8;
    }

    const maskLen = masked ? 4 : 0;
    if (cursor + maskLen + payloadLen > buffer.length) break;

    let payload;
    if (masked) {
      const mask = buffer.subarray(cursor, cursor + 4);
      cursor += 4;
      payload = Buffer.alloc(payloadLen);
      for (let i = 0; i < payloadLen; i++) {
        payload[i] = buffer[cursor + i] ^ mask[i % 4];
      }
    } else {
      payload = buffer.subarray(cursor, cursor + payloadLen);
    }
    cursor += payloadLen;

    frames.push({ opcode, payload });
    offset = cursor;
  }

  return { frames, remaining: buffer.subarray(offset) };
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS, HEAD',
    'Access-Control-Allow-Headers': '*',
  });
  res.end(body);
}

function createCrealityLanBridge({
  httpPort = DEFAULT_CREALITY_HTTP_PORT,
  wsPort = DEFAULT_CREALITY_WS_PORT,
  dashboardPort = 5174,
  model = DEFAULT_CREALITY_MODEL,
  hostname = DEFAULT_CREALITY_HOSTNAME,
  version = DEFAULT_CREALITY_VERSION,
  readRawBody,
  parseMultipartFormData,
  saveUploadedFile,
  triggerStartPrint,
  getTelemetry,
  broadcastCommand,
  onActivity,
}) {
  const mac = getPrimaryMacAddress();
  const wsClients = new Set();

  let httpServer = null;
  let wsServer = null;
  let boundHttpPort = null;
  let boundWsPort = null;
  let httpError = null;
  let wsError = null;
  let pushTimer = null;
  let lastUploadPath = '';
  const recentLogs = [];

  function logEvent(message) {
    const entry = { at: Date.now(), message };
    recentLogs.unshift(entry);
    if (recentLogs.length > 30) recentLogs.length = 30;
    console.log(`[Creality LAN] ${message}`);
  }

  function buildInfoPayload() {
    return {
      mac,
      model,
      hostname,
      version,
      modelVersion: `CR-V1.0.0_${version}`,
      ip: getPrimaryIp(),
    };
  }

  function buildTelemetryPayload() {
    const t = getTelemetry();
    const isPrinting = Boolean(t.isPrinting);
    const isPaused = Boolean(t.isPaused || t.isFilamentChangePause);
    // Creality native state: 0 = idle, 1 = printing, 5 = paused
    const state = isPrinting ? 1 : isPaused ? 5 : 0;
    const progress = Math.max(0, Math.min(100, Math.round(Number(t.printProgress) || 0)));
    const fileName = t.fileName || '';
    const filePath = fileName ? `/usr/data/printer_data/gcodes/${fileName}` : '';
    const zPos = Number(t.currentZ) || 0;

    return {
      connect: 1,
      deviceState: state,
      state,
      model,
      hostname,
      mac,
      modelVersion: `CR-V1.0.0_${version}`,
      nozzleTemp: (Number(t.hotendTemp) || 0).toFixed(2),
      targetNozzleTemp: Math.round(Number(t.hotendTarget) || 0),
      bedTemp0: (Number(t.bedTemp) || 0).toFixed(2),
      targetBedTemp0: Math.round(Number(t.bedTarget) || 0),
      boxTemp: 0,
      targetBoxTemp: 0,
      printProgress: progress,
      printFileName: filePath,
      printJobTime: Math.round(Number(t.elapsedSeconds) || 0),
      printLeftTime: 0,
      curPosition: `X:0.00 Y:0.00 Z:${zPos.toFixed(2)}`,
      layer: 0,
      totalLayer: 0,
      curFeedratePct: 100,
      curFlowratePct: 100,
      realTimeSpeed: 0,
      realTimeFlow: 0,
      fan: 0,
      fanAuxiliary: 0,
      fanCase: 0,
      lightSw: 0,
      err: { errcode: 0, key: 0 },
      totalUsage: 0,
      usedMaterialLength: 0,
      boxsInfo: {
        state: 0,
        boxList: [],
      },
      // Hint fields used by some Creality Print 5.x/6.x builds
      tfCard: 1,
      aiSw: 0,
      autoLevelResult: '',
      upgradeStatus: 0,
    };
  }

  function broadcastWs(payloadObj) {
    if (wsClients.size === 0) return;
    const frame = encodeWsFrame(JSON.stringify(payloadObj));
    for (const client of wsClients) {
      try {
        if (!client.socket.destroyed) client.socket.write(frame);
      } catch {
        wsClients.delete(client);
      }
    }
  }

  function handleWsMessage(client, rawText) {
    let msg;
    try {
      msg = JSON.parse(rawText);
    } catch {
      return;
    }

    onActivity?.({ type: 'creality_ws', at: Date.now() });

    // Heartbeat echo
    if (msg.ModeCode === 'heart_beat') {
      client.socket.write(encodeWsFrame(JSON.stringify({
        ModeCode: 'heart_beat',
        msg: msg.msg || String(Date.now()),
      })));
      return;
    }

    // Parameter / state polling
    if (msg.method === 'get') {
      const params = msg.params || {};
      if (params.boxsInfo) {
        client.socket.write(encodeWsFrame(JSON.stringify({
          boxsInfo: { state: 0, boxList: [] },
        })));
      }
      client.socket.write(encodeWsFrame(JSON.stringify(buildTelemetryPayload())));
      return;
    }

    // Control commands
    if (msg.method === 'set' && msg.params && typeof msg.params === 'object') {
      const p = msg.params;
      logEvent(`WS set: ${JSON.stringify(p).slice(0, 180)}`);

      if (typeof p.opGcodeFile === 'string') {
        const raw = p.opGcodeFile;
        // Format: "printprt:/usr/data/printer_data/gcodes/foo.gcode" or "deleteprt:..."
        if (raw.startsWith('printprt:') || raw.includes('.gcode')) {
          const cleanPath = raw.replace(/^(printprt|selectprt|deleteprt):/i, '');
          const fileName = path.basename(cleanPath.replace(/\\/g, '/'));
          if (raw.toLowerCase().startsWith('printprt:') || raw.toLowerCase().startsWith('selectprt:')) {
            logEvent(`Auto-start requested for "${fileName}"`);
            triggerStartPrint(fileName, 'creality_lan');
          }
        }
      }

      if (p.pause === 1 || p.pause === true) {
        broadcastCommand('pause', 'creality_lan');
      } else if (p.pause === 0 || p.pause === false) {
        broadcastCommand('resume', 'creality_lan');
      }

      if (p.stop === 1 || p.stop === true) {
        broadcastCommand('cancel', 'creality_lan');
      }

      if (typeof p.gcodeCmd === 'string' && p.gcodeCmd.trim()) {
        broadcastCommand('gcode', 'creality_lan', p.gcodeCmd.trim());
      }

      if (p.nozzleTempControl !== undefined) {
        const temp = Number(p.nozzleTempControl);
        if (!Number.isNaN(temp) && temp >= 0 && temp <= 350) {
          broadcastCommand('gcode', 'creality_lan', `M104 S${Math.round(temp)}`);
        }
      }

      if (p.bedTempControl !== undefined) {
        const temp = Number(p.bedTempControl);
        if (!Number.isNaN(temp) && temp >= 0 && temp <= 150) {
          broadcastCommand('gcode', 'creality_lan', `M140 S${Math.round(temp)}`);
        }
      }

      // Respond with fresh state
      client.socket.write(encodeWsFrame(JSON.stringify(buildTelemetryPayload())));
    }
  }

  function handleWsUpgrade(req, socket, head) {
    const requestedProto = req.headers['sec-websocket-protocol'] || '';
    const key = req.headers['sec-websocket-key'];
    if (!key) {
      socket.destroy();
      return;
    }

    const accept = crypto
      .createHash('sha1')
      .update(key + WS_MAGIC_GUID)
      .digest('base64');

    const headers = [
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${accept}`,
    ];

    // Echo wsslicer subprotocol if requested (required by strict Creality clients)
    if (requestedProto) {
      const selected = requestedProto
        .split(',')
        .map((s) => s.trim())
        .find((s) => s.toLowerCase() === 'wsslicer') || requestedProto.split(',')[0].trim();
      if (selected) headers.push(`Sec-WebSocket-Protocol: ${selected}`);
    }

    socket.write(`${headers.join('\r\n')}\r\n\r\n`);

    const client = { socket, buffer: Buffer.alloc(0) };
    wsClients.add(client);
    logEvent(`Creality Print WS connected (${wsClients.size} active, proto=${requestedProto || 'none'})`);
    onActivity?.({ type: 'creality_ws_connect', at: Date.now() });

    // Immediately send printer state so Creality Print marks device Online/Idle
    try {
      socket.write(encodeWsFrame(JSON.stringify(buildTelemetryPayload())));
    } catch {
      // ignore
    }

    const onData = (chunk) => {
      client.buffer = Buffer.concat([client.buffer, chunk]);
      const { frames, remaining } = decodeWsFrames(client.buffer);
      client.buffer = remaining;

      for (const frame of frames) {
        if (frame.opcode === 0x08) {
          wsClients.delete(client);
          socket.end();
          return;
        }
        if (frame.opcode === 0x09) {
          const pong = Buffer.concat([Buffer.from([0x8a, frame.payload.length]), frame.payload]);
          socket.write(pong);
          continue;
        }
        if (frame.opcode === 0x01) {
          handleWsMessage(client, frame.payload.toString('utf8'));
        }
      }
    };

    if (head && head.length > 0) onData(head);
    socket.on('data', onData);
    socket.on('close', () => {
      wsClients.delete(client);
      logEvent(`Creality Print WS disconnected (${wsClients.size} active)`);
    });
    socket.on('error', () => {
      wsClients.delete(client);
    });
  }

  async function handleHttpRequest(req, res) {
    const method = (req.method || 'GET').toUpperCase();
    const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = urlObj.pathname;

    if (method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS, HEAD',
        'Access-Control-Allow-Headers': '*',
      });
      res.end();
      return;
    }

    onActivity?.({ type: 'creality_http', path: pathname, at: Date.now() });

    try {
      // 1. Device discovery & identity probe (GET /info)
      if (pathname === '/info' && (method === 'GET' || method === 'HEAD')) {
        logEvent(`HTTP ${method} /info from ${req.socket.remoteAddress}`);
        sendJson(res, 200, buildInfoPayload());
        return;
      }

      // 2. Native Creality Print G-code upload: POST /upload/<filename> or POST /upload
      if ((pathname === '/upload' || pathname.startsWith('/upload/')) && method === 'POST') {
        const pathFilename = pathname.startsWith('/upload/')
          ? decodeURIComponent(pathname.slice('/upload/'.length))
          : '';
        const contentType = req.headers['content-type'] || '';
        const body = await readRawBody(req);

        let targetName = pathFilename;
        let fileBuffer = body;

        if (contentType.toLowerCase().includes('multipart/form-data')) {
          const { fields, files } = parseMultipartFormData(body, contentType);
          const uploaded = files.find((f) => f.fieldName === 'file') || files[0];
          if (!uploaded) {
            sendJson(res, 400, { code: 400, msg: 'No file in multipart upload' });
            return;
          }
          fileBuffer = uploaded.data;
          if (!targetName) targetName = fields.filename || uploaded.filename;
        }

        const normalizedName = (targetName || `creality_${Date.now()}.gcode`).replace(/\s+/g, '_');
        const { record } = saveUploadedFile(normalizedName, fileBuffer, {
          printRequested: false, // Creality Print follows up with WS opGcodeFile if "Start Print" was clicked
          source: 'creality_lan',
        });

        lastUploadPath = `/usr/data/printer_data/gcodes/${record.filename}`;
        logEvent(`Uploaded "${record.filename}" (${record.size} bytes) via native Creality LAN`);

        sendJson(res, 200, {
          code: 0,
          msg: 'success',
          filename: record.filename,
          path: lastUploadPath,
          size: record.size,
        });
        return;
      }

      // 3. Fallback status endpoints some Creality Print builds check
      if (pathname === '/api/info' || pathname === '/status') {
        sendJson(res, 200, { ...buildInfoPayload(), ...buildTelemetryPayload() });
        return;
      }

      // 4. Redirect browser hits on port 80 `/` to the Infinity Layers dashboard
      if (pathname === '/' && method === 'GET') {
        const hostOnly = (req.headers.host || getPrimaryIp()).split(':')[0];
        res.writeHead(302, {
          Location: `http://${hostOnly}:${dashboardPort}/`,
        });
        res.end();
        return;
      }

      sendJson(res, 404, { code: 404, msg: `Not found: ${method} ${pathname}` });
    } catch (err) {
      sendJson(res, 500, { code: 500, msg: err?.message || 'Creality LAN upload error' });
    }
  }

  function start() {
    const httpPromise = new Promise((resolve) => {
      if (httpServer) return resolve(boundHttpPort);
      const server = http.createServer(handleHttpRequest);
      server.on('error', (err) => {
        httpError = err.code === 'EADDRINUSE'
          ? `Port ${httpPort} is already in use`
          : err.code === 'EACCES'
            ? `Permission denied binding port ${httpPort}`
            : err.message;
        console.warn(`[Creality LAN] HTTP port ${httpPort}: ${httpError}`);
        resolve(null);
      });
      server.listen(httpPort, '0.0.0.0', () => {
        httpServer = server;
        boundHttpPort = httpPort;
        httpError = null;
        logEvent(`HTTP server listening on http://0.0.0.0:${httpPort} (/info, /upload)`);
        resolve(httpPort);
      });
    });

    const wsPromise = new Promise((resolve) => {
      if (wsServer) return resolve(boundWsPort);
      const server = http.createServer((req, res) => {
        // Also answer /info on port 9999 just in case a client probes it over HTTP
        const urlObj = new URL(req.url || '/', 'http://localhost');
        if (urlObj.pathname === '/info') {
          sendJson(res, 200, buildInfoPayload());
          return;
        }
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end('Infinity Layers Creality LAN WebSocket Server');
      });
      server.on('upgrade', handleWsUpgrade);
      server.on('error', (err) => {
        wsError = err.code === 'EADDRINUSE'
          ? `Port ${wsPort} is already in use`
          : err.message;
        console.warn(`[Creality LAN] WS port ${wsPort}: ${wsError}`);
        resolve(null);
      });
      server.listen(wsPort, '0.0.0.0', () => {
        wsServer = server;
        boundWsPort = wsPort;
        wsError = null;
        logEvent(`WebSocket server listening on ws://0.0.0.0:${wsPort} (subprotocol: wsslicer)`);
        resolve(wsPort);
      });
    });

    if (!pushTimer) {
      pushTimer = setInterval(() => {
        if (wsClients.size > 0) {
          broadcastWs(buildTelemetryPayload());
        }
      }, 2000);
    }

    return Promise.all([httpPromise, wsPromise]);
  }

  function stop() {
    if (pushTimer) {
      clearInterval(pushTimer);
      pushTimer = null;
    }
    for (const client of wsClients) {
      try { client.socket.destroy(); } catch { /* ignore */ }
    }
    wsClients.clear();
    if (httpServer) {
      httpServer.close();
      httpServer = null;
      boundHttpPort = null;
    }
    if (wsServer) {
      wsServer.close();
      wsServer = null;
      boundWsPort = null;
    }
  }

  function notifyTelemetry() {
    if (wsClients.size > 0) {
      broadcastWs(buildTelemetryPayload());
    }
  }

  function getStatus() {
    return {
      httpPort: boundHttpPort || httpPort,
      httpBound: Boolean(boundHttpPort),
      httpError,
      wsPort: boundWsPort || wsPort,
      wsBound: Boolean(boundWsPort),
      wsError,
      wsClients: wsClients.size,
      model,
      hostname,
      mac,
      recentLogs: recentLogs.slice(0, 8),
    };
  }

  return {
    start,
    stop,
    notifyTelemetry,
    getStatus,
    buildInfoPayload,
    buildTelemetryPayload,
  };
}

export {
  createCrealityLanBridge,
  DEFAULT_CREALITY_HTTP_PORT,
  DEFAULT_CREALITY_WS_PORT,
};
