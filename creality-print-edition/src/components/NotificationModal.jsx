import { useState, useEffect } from 'react';
import { Bell, X, Send, Check, ShieldCheck, Smartphone } from 'lucide-react';
import {
  getNotificationConfig,
  loadNotificationConfigFromBridge,
  saveNotificationConfig,
  requestBrowserNotificationPermission,
  dispatchPrintNotification,
} from '../lib/notifications';

export default function NotificationModal({ isOpen, onClose }) {
  const [config, setConfig] = useState(getNotificationConfig());
  const [browserPermission, setBrowserPermission] = useState('default');
  const [testStatus, setTestStatus] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    loadNotificationConfigFromBridge().then((merged) => {
      if (cancelled) return;
      setConfig(merged);
      if (typeof window !== 'undefined' && 'Notification' in window) {
        setBrowserPermission(Notification.permission);
      }
    });
    return () => { cancelled = true; };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleChange = (field, val) => {
    const updated = { ...config, [field]: val };
    setConfig(updated);
    saveNotificationConfig(updated);
  };

  const handleRequestBrowser = async () => {
    const perm = await requestBrowserNotificationPermission();
    setBrowserPermission(perm);
    if (perm === 'granted') {
      handleChange('browserEnabled', true);
    }
  };

  const handleTest = async () => {
    setTestStatus('Sending test alert...');
    const res = await dispatchPrintNotification('test');
    if (res?.ok) {
      setTestStatus('Test alert sent! Check your phone / Discord / Telegram.');
    } else if (config.browserEnabled && browserPermission === 'granted') {
      setTestStatus('Browser alert sent! Configure ntfy/Discord/Telegram for phone push.');
    } else {
      setTestStatus('No phone channel enabled yet — add an ntfy topic, Discord, or Telegram.');
    }
    setTimeout(() => setTestStatus(''), 4500);
  };

  const inputStyle = {
    width: '100%',
    padding: '0.5rem',
    fontSize: '0.8rem',
    borderRadius: '6px',
    border: '1px solid var(--border)',
    background: 'var(--surface)',
    color: 'var(--text-main)',
  };

  return (
    <div
      className="modal-backdrop"
      style={{
        position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
        background: 'rgba(0, 0, 0, 0.75)',
        backdropFilter: 'blur(8px)',
        zIndex: 9999,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: '1rem',
      }}
    >
      <div
        className="modal-content"
        style={{
          background: 'var(--surface)',
          border: '1px solid var(--border)',
          borderRadius: '16px',
          width: '100%',
          maxWidth: '540px',
          padding: '1.5rem',
          boxShadow: '0 20px 40px rgba(0,0,0,0.6)',
          display: 'flex', flexDirection: 'column', gap: '1rem',
          maxHeight: '90vh', overflowY: 'auto',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border)', paddingBottom: '0.8rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <div style={{ background: 'rgba(79, 70, 229, 0.2)', padding: '0.5rem', borderRadius: '8px', color: '#a5b4fc' }}>
              <Bell size={20} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.1rem' }}>Phone Notifications</h3>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Shared between Dashboard & Widget Store</span>
            </div>
          </div>
          <button className="btn-icon" onClick={onClose} style={{ background: 'transparent' }}>
            <X size={18} />
          </button>
        </div>

        {/* 1. ntfy.sh Phone Push (Easiest, zero signup) */}
        <div style={{ background: 'rgba(16, 185, 129, 0.08)', padding: '1rem', borderRadius: '10px', border: '1px solid rgba(16, 185, 129, 0.3)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.45rem' }}>
            <span style={{ fontWeight: 600, fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#34d399' }}>
              <Smartphone size={16} /> ntfy.sh Phone Push (Recommended)
            </span>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8rem', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={Boolean(config.ntfyEnabled)}
                onChange={(e) => handleChange('ntfyEnabled', e.target.checked)}
              />
              <span>Enable</span>
            </label>
          </div>
          <p style={{ fontSize: '0.78rem', color: '#cbd5e1', marginBottom: '0.6rem', lineHeight: 1.4 }}>
            Install the free <strong>ntfy</strong> app on Android/iOS, tap <strong>+</strong>, and subscribe to a private topic name below (no account needed).
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            <input
              type="text"
              placeholder="Topic name (e.g. infinity-layers-vedde-3d)"
              value={config.ntfyTopic || ''}
              onChange={(e) => handleChange('ntfyTopic', e.target.value.trim())}
              style={inputStyle}
            />
            <input
              type="url"
              placeholder="Server URL (default: https://ntfy.sh)"
              value={config.ntfyServer || 'https://ntfy.sh'}
              onChange={(e) => handleChange('ntfyServer', e.target.value.trim())}
              style={{ ...inputStyle, fontSize: '0.75rem', opacity: 0.85 }}
            />
          </div>
        </div>

        {/* 2. Browser Native Notification */}
        <div style={{ background: 'rgba(0,0,0,0.25)', padding: '0.9rem', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.06)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.45rem' }}>
            <span style={{ fontWeight: 600, fontSize: '0.88rem' }}>Browser Desktop Alert</span>
            <span style={{
              fontSize: '0.72rem', fontWeight: 600, padding: '0.18rem 0.5rem', borderRadius: '999px',
              background: browserPermission === 'granted' ? 'rgba(16, 185, 129, 0.2)' : 'rgba(239, 68, 68, 0.2)',
              color: browserPermission === 'granted' ? '#10b981' : '#f87171',
            }}>
              {browserPermission === 'granted' ? 'Granted' : 'Permission Needed'}
            </span>
          </div>
          {browserPermission !== 'granted' ? (
            <button className="btn-secondary" onClick={handleRequestBrowser} style={{ width: '100%', fontSize: '0.82rem' }}>
              <ShieldCheck size={15} /> Enable Browser Alerts
            </button>
          ) : (
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.82rem', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={Boolean(config.browserEnabled)}
                onChange={(e) => handleChange('browserEnabled', e.target.checked)}
              />
              <span>Show browser popups on alerts</span>
            </label>
          )}
        </div>

        {/* 3. Discord Webhook */}
        <div style={{ background: 'rgba(0,0,0,0.25)', padding: '0.9rem', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.06)' }}>
          <span style={{ fontWeight: 600, fontSize: '0.88rem', display: 'block', marginBottom: '0.4rem' }}>
            Discord Webhook (Optional)
          </span>
          <input
            type="url"
            placeholder="https://discord.com/api/webhooks/..."
            value={config.discordUrl || ''}
            onChange={(e) => handleChange('discordUrl', e.target.value.trim())}
            style={inputStyle}
          />
        </div>

        {/* 4. Telegram Bot */}
        <div style={{ background: 'rgba(0,0,0,0.25)', padding: '0.9rem', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.06)' }}>
          <span style={{ fontWeight: 600, fontSize: '0.88rem', display: 'block', marginBottom: '0.4rem' }}>
            Telegram Bot (Optional)
          </span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            <input
              type="text"
              placeholder="Bot Token (e.g. 123456:ABC-DEF1234...)"
              value={config.telegramBotToken || ''}
              onChange={(e) => handleChange('telegramBotToken', e.target.value.trim())}
              style={inputStyle}
            />
            <input
              type="text"
              placeholder="Chat ID (e.g. 987654321)"
              value={config.telegramChatId || ''}
              onChange={(e) => handleChange('telegramChatId', e.target.value.trim())}
              style={inputStyle}
            />
          </div>
        </div>

        {/* 5. Trigger Preferences */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', fontSize: '0.84rem' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={Boolean(config.notifyOnPrintComplete)}
              onChange={(e) => handleChange('notifyOnPrintComplete', e.target.checked)}
            />
            <span>Notify when <strong>Print Completes</strong></span>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={Boolean(config.notifyOnFilamentChange)}
              onChange={(e) => handleChange('notifyOnFilamentChange', e.target.checked)}
            />
            <span>Notify on <strong>Filament Change Pause</strong></span>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={Boolean(config.notifyOnHumidityWarning)}
              onChange={(e) => handleChange('notifyOnHumidityWarning', e.target.checked)}
            />
            <span>Notify on <strong>High Room Humidity (Muggy Meter)</strong></span>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={Boolean(config.notifyOnDisconnect)}
              onChange={(e) => handleChange('notifyOnDisconnect', e.target.checked)}
            />
            <span>Notify on <strong>Low Laptop Battery / Urgent Alerts</strong></span>
          </label>
        </div>

        {testStatus && (
          <div style={{ fontSize: '0.8rem', color: '#a5b4fc', textAlign: 'center' }}>
            {testStatus}
          </div>
        )}

        <div style={{ display: 'flex', gap: '0.8rem', borderTop: '1px solid var(--border)', paddingTop: '0.8rem' }}>
          <button type="button" className="btn-secondary" onClick={handleTest} style={{ flex: 1, fontSize: '0.85rem' }}>
            <Send size={15} /> Send Test Alert
          </button>
          <button type="button" className="btn-primary" onClick={onClose} style={{ flex: 1, fontSize: '0.85rem' }}>
            <Check size={15} /> Done
          </button>
        </div>
      </div>
    </div>
  );
}
