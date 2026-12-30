// Notification Manager for Browser Push, ntfy.sh Phone Push, Discord & Telegram
// Syncs config to the local Node bridge (/api/bridge/notifications) so both
// the dashboard and WidgetStore.exe share the exact same phone push channels.

const STORAGE_KEY = 'infinity_notifications_cfg';

export const DEFAULT_NOTIFICATION_CONFIG = {
  browserEnabled: false,
  ntfyEnabled: false,
  ntfyServer: 'https://ntfy.sh',
  ntfyTopic: '',
  notifyOnFilamentChange: true,
  notifyOnPrintComplete: true,
  notifyOnHumidityWarning: true,
  notifyOnDisconnect: true,
  humidityThresholdPla: 65,
  humidityThresholdPetg: 55,
  humidityThresholdTpu: 55,
  discordUrl: '',
  telegramBotToken: '',
  telegramChatId: '',
};

export function getNotificationConfig() {
  if (typeof window === 'undefined') return { ...DEFAULT_NOTIFICATION_CONFIG };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return { ...DEFAULT_NOTIFICATION_CONFIG, ...JSON.parse(raw) };
  } catch (e) {
    console.warn('Error reading notification config:', e);
  }
  return { ...DEFAULT_NOTIFICATION_CONFIG };
}

export async function loadNotificationConfigFromBridge() {
  const local = getNotificationConfig();
  try {
    const res = await fetch('/api/bridge/notifications');
    if (res.ok) {
      const serverCfg = await res.json();
      const merged = { ...local, ...serverCfg, browserEnabled: local.browserEnabled };
      if (typeof window !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
      }
      return merged;
    }
  } catch {
    // Bridge offline; fall back to localStorage
  }
  return local;
}

export function saveNotificationConfig(cfg) {
  const merged = { ...DEFAULT_NOTIFICATION_CONFIG, ...cfg };
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
    } catch (e) {
      console.warn('Error saving notification config:', e);
    }
  }
  // Persist to Node bridge so WidgetStore.exe can trigger phone alerts too
  fetch('/api/bridge/notifications', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(merged),
  }).catch(() => {});
}

export async function requestBrowserNotificationPermission() {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') {
    return 'granted';
  }
  try {
    return await Notification.requestPermission();
  } catch (err) {
    console.warn('Notification permission error:', err);
    return 'denied';
  }
}

export function sendBrowserNotification(title, body, icon = '/logo.png') {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    new Notification(title, {
      body,
      icon,
      badge: icon,
      vibrate: [200, 100, 200],
    });
  } catch (err) {
    console.warn('Error displaying browser notification:', err);
  }
}

export async function dispatchPrintNotification(type, details = {}) {
  const cfg = getNotificationConfig();

  let title = '';
  let body = '';
  let priority = 'default';
  let tags = '';
  let color = 0x10b981;

  if (type === 'filament_change') {
    if (!cfg.notifyOnFilamentChange) return { skipped: true };
    title = 'Filament Change Required!';
    body = `Print is paused at Z=${details.z || '?'}mm (Layer ${details.layer || '?'}). Please swap filament and resume.`;
    priority = 'high';
    tags = 'bell,art';
    color = 0xf59e0b;
  } else if (type === 'print_complete') {
    if (!cfg.notifyOnPrintComplete) return { skipped: true };
    title = 'Print Complete!';
    body = `File "${details.fileName || 'Job'}" finished successfully${details.elapsedTime ? ` in ${details.elapsedTime}` : ''}.`;
    priority = 'default';
    tags = 'white_check_mark,tada';
    color = 0x10b981;
  } else if (type === 'humidity_warning') {
    if (!cfg.notifyOnHumidityWarning) return { skipped: true };
    title = `High Humidity (${details.humidity ?? '?'}%)`;
    body = details.message || 'Room humidity is high for the selected filament.';
    priority = 'high';
    tags = 'droplet,warning';
    color = 0xf59e0b;
  } else if (type === 'disconnect') {
    if (!cfg.notifyOnDisconnect) return { skipped: true };
    title = details.title || 'Printer Attention Needed';
    body = details.message || 'Printer USB disconnected or requires attention.';
    priority = 'urgent';
    tags = 'warning';
    color = 0xef4444;
  } else if (type === 'test') {
    title = 'Infinity Layers Test Alert';
    body = 'Phone push notifications are configured and working properly!';
    priority = 'default';
    tags = 'bell,white_check_mark';
    color = 0x6366f1;
  }

  // 1. Browser Native Notification
  if (cfg.browserEnabled && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    sendBrowserNotification(title, body);
  }

  // 2. Server-side Phone Push (ntfy.sh / Discord / Telegram — zero CORS issues)
  try {
    const res = await fetch('/api/bridge/notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type, title, message: body, priority, tags, color }),
    });
    if (res.ok) {
      return await res.json();
    }
  } catch (err) {
    console.warn('Bridge notification dispatch failed:', err);
  }

  return { ok: false };
}
