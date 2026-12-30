import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import https from 'node:https';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_CONFIG_PATH = path.resolve(__dirname, '..', 'notifications.json');

const DEFAULT_CONFIG = {
  ntfyEnabled: false,
  ntfyServer: 'https://ntfy.sh',
  ntfyTopic: '',
  discordUrl: '',
  telegramBotToken: '',
  telegramChatId: '',
  notifyOnPrintComplete: true,
  notifyOnFilamentChange: true,
  notifyOnHumidityWarning: true,
  notifyOnDisconnect: true,
  humidityThresholdPla: 65,
  humidityThresholdPetg: 55,
  humidityThresholdTpu: 55,
};

function sanitizeConfig(raw = {}) {
  return {
    ntfyEnabled: Boolean(raw.ntfyEnabled),
    ntfyServer: String(raw.ntfyServer || 'https://ntfy.sh').trim().replace(/\/+$/, ''),
    ntfyTopic: String(raw.ntfyTopic || '').trim().replace(/^\/+|\/+$/g, ''),
    discordUrl: String(raw.discordUrl || '').trim(),
    telegramBotToken: String(raw.telegramBotToken || '').trim(),
    telegramChatId: String(raw.telegramChatId || '').trim(),
    notifyOnPrintComplete: raw.notifyOnPrintComplete !== false,
    notifyOnFilamentChange: raw.notifyOnFilamentChange !== false,
    notifyOnHumidityWarning: raw.notifyOnHumidityWarning !== false,
    notifyOnDisconnect: raw.notifyOnDisconnect !== false,
    humidityThresholdPla: Math.max(20, Math.min(95, Number(raw.humidityThresholdPla) || 65)),
    humidityThresholdPetg: Math.max(20, Math.min(95, Number(raw.humidityThresholdPetg) || 55)),
    humidityThresholdTpu: Math.max(20, Math.min(95, Number(raw.humidityThresholdTpu) || 55)),
  };
}

function sendHttpRequest(urlStr, { method = 'POST', headers = {}, body = '' } = {}) {
  return new Promise((resolve) => {
    let urlObj;
    try {
      urlObj = new URL(urlStr);
    } catch (err) {
      resolve({ ok: false, error: err.message });
      return;
    }

    const client = urlObj.protocol === 'https:' ? https : http;
    const payload = Buffer.from(body, 'utf8');
    const req = client.request({
      hostname: urlObj.hostname,
      port: urlObj.port || (urlObj.protocol === 'https:' ? 443 : 80),
      path: `${urlObj.pathname}${urlObj.search}`,
      method,
      headers: {
        ...headers,
        'Content-Length': payload.length,
      },
      timeout: 7000,
    }, (res) => {
      res.resume();
      res.on('end', () => {
        resolve({ ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode });
      });
    });

    req.on('timeout', () => {
      req.destroy();
      resolve({ ok: false, error: 'timeout' });
    });
    req.on('error', (err) => {
      resolve({ ok: false, error: err.message });
    });
    if (payload.length > 0) req.write(payload);
    req.end();
  });
}

function createNotifier(configPath = DEFAULT_CONFIG_PATH) {
  let config = { ...DEFAULT_CONFIG };

  try {
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      config = sanitizeConfig(parsed);
    }
  } catch {
    config = { ...DEFAULT_CONFIG };
  }

  function getConfig() {
    return { ...config };
  }

  function saveConfig(patch = {}) {
    config = sanitizeConfig({ ...config, ...patch });
    try {
      fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf8');
    } catch (err) {
      console.warn('[Notifier] Could not save notifications.json:', err.message);
    }
    return getConfig();
  }

  async function sendNtfy(title, message, priority = 'default', tags = '') {
    if (!config.ntfyEnabled || !config.ntfyTopic) return { skipped: true };
    const url = `${config.ntfyServer || 'https://ntfy.sh'}/${encodeURIComponent(config.ntfyTopic)}`;
    const safeTitle = String(title || 'Infinity Layers').replace(/[\r\n]/g, ' ').replace(/[^\x20-\x7E]/g, '').trim() || 'Infinity Layers';
    const headers = {
      'Content-Type': 'text/plain; charset=utf-8',
      'Title': safeTitle,
      'Priority': String(priority || 'default'),
    };
    if (tags) headers['Tags'] = tags;
    return sendHttpRequest(url, { method: 'POST', headers, body: String(message || '') });
  }

  async function sendDiscord(title, message, color = 0x4f46e5) {
    if (!config.discordUrl || !config.discordUrl.startsWith('http')) return { skipped: true };
    const payload = JSON.stringify({
      username: 'Infinity Layers 3D',
      embeds: [{
        title: String(title || 'Infinity Layers'),
        description: String(message || ''),
        color,
        timestamp: new Date().toISOString(),
        footer: { text: 'Infinity Layers · Creality Print Bridge' },
      }],
    });
    return sendHttpRequest(config.discordUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
    });
  }

  async function sendTelegram(title, message) {
    if (!config.telegramBotToken || !config.telegramChatId) return { skipped: true };
    const url = `https://api.telegram.org/bot${config.telegramBotToken}/sendMessage`;
    const text = `Infinity Layers 3D\n\n${title}\n${message}`;
    const payload = JSON.stringify({
      chat_id: config.telegramChatId,
      text,
    });
    return sendHttpRequest(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
    });
  }

  async function dispatch({ type = 'info', title = '', message = '', priority = 'default', tags = '', color = 0x4f46e5 } = {}) {
    if (type === 'print_complete' && !config.notifyOnPrintComplete) return { skipped: true, reason: 'disabled' };
    if (type === 'filament_change' && !config.notifyOnFilamentChange) return { skipped: true, reason: 'disabled' };
    if (type === 'humidity_warning' && !config.notifyOnHumidityWarning) return { skipped: true, reason: 'disabled' };
    if (type === 'disconnect' && !config.notifyOnDisconnect) return { skipped: true, reason: 'disabled' };

    const [ntfy, discord, telegram] = await Promise.all([
      sendNtfy(title, message, priority, tags),
      sendDiscord(title, message, color),
      sendTelegram(title, message),
    ]);

    return {
      ok: Boolean(ntfy.ok || discord.ok || telegram.ok),
      channels: { ntfy, discord, telegram },
    };
  }

  function hasAnyChannel() {
    return Boolean(
      (config.ntfyEnabled && config.ntfyTopic) ||
      (config.discordUrl && config.discordUrl.startsWith('http')) ||
      (config.telegramBotToken && config.telegramChatId)
    );
  }

  return { getConfig, saveConfig, dispatch, hasAnyChannel };
}

export { createNotifier };
