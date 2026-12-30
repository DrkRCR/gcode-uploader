import { useState } from 'react';
import {
  Wifi, Copy, Check, HelpCircle, Trash2, UploadCloud, Play,
  FolderOpen, FlaskConical, AlertTriangle
} from 'lucide-react';

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatAge(timestamp) {
  if (!timestamp) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min}m ago`;
  const hrs = Math.floor(min / 60);
  return `${hrs}h ago`;
}

export default function CrealityPrintPanel({
  bridgeOnline,
  bridgeInfo,
  inboxFiles,
  isConnected,
  isPrinting,
  loadStoredFile,
  deleteStoredFile,
  sendTestUpload,
}) {
  const [copiedKey, setCopiedKey] = useState(null);
  const [showGuide, setShowGuide] = useState(false);

  const primaryIp = bridgeInfo?.primaryIp || window.location.hostname || '127.0.0.1';
  const moonrakerPort = bridgeInfo?.moonrakerPort || 7125;
  const dashboardPort = bridgeInfo?.dashboardPort || Number(window.location.port) || 5174;
  const crealityLan = bridgeInfo?.crealityLan || null;
  const moonrakerEndpoint = `${primaryIp}:${moonrakerPort}`;
  const dashboardEndpoint = `${primaryIp}:${dashboardPort}`;
  const wsClients = (bridgeInfo?.websocketClients || 0) + (crealityLan?.wsClients || 0);
  const moonrakerError = bridgeInfo?.moonrakerError || null;
  const lanActive = Boolean(crealityLan?.httpBound && crealityLan?.wsBound);
  const lanError = crealityLan?.httpError || crealityLan?.wsError || null;

  const copyValue = async (value, key) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      window.prompt('Copy this address:', value);
    }
  };

  return (
    <div className="panel creality-bridge-panel" style={{ borderColor: bridgeOnline ? 'rgba(16, 185, 129, 0.35)' : 'rgba(239, 68, 68, 0.35)' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
        <h2 style={{ margin: 0 }}>
          <Wifi size={20} color={bridgeOnline ? '#10b981' : '#ef4444'} />
          Creality Print Link
        </h2>
        <span
          style={{
            fontSize: '0.72rem',
            fontWeight: 700,
            padding: '0.2rem 0.55rem',
            borderRadius: '999px',
            textTransform: 'uppercase',
            letterSpacing: '0.04em',
            background: bridgeOnline ? 'rgba(16, 185, 129, 0.16)' : 'rgba(239, 68, 68, 0.16)',
            color: bridgeOnline ? '#34d399' : '#f87171',
            border: `1px solid ${bridgeOnline ? 'rgba(16, 185, 129, 0.35)' : 'rgba(239, 68, 68, 0.35)'}`,
          }}
        >
          {bridgeOnline ? (lanActive ? 'LAN :80/:9999' : `Moonraker :${moonrakerPort}`) : 'Bridge Offline'}
        </span>
      </div>

      {(moonrakerError || lanError) && (
        <div
          style={{
            background: 'rgba(245, 158, 11, 0.12)',
            border: '1px solid rgba(245, 158, 11, 0.4)',
            color: '#fcd34d',
            borderRadius: '8px',
            padding: '0.55rem 0.7rem',
            fontSize: '0.78rem',
            display: 'flex',
            gap: '0.45rem',
            alignItems: 'flex-start',
          }}
        >
          <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: '2px' }} />
          <span>{lanError || moonrakerError}</span>
        </div>
      )}

      {/* Ready-to-copy endpoint card */}
      <div
        style={{
          background: 'rgba(0, 0, 0, 0.32)',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: '10px',
          padding: '0.75rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.55rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '0.72rem', color: '#34d399', textTransform: 'uppercase', letterSpacing: '0.04em', fontWeight: 700 }}>
              Creality Print Native LAN (Send Print)
            </div>
            <code style={{ fontSize: '1rem', color: '#f8fafc', fontWeight: 700, wordBreak: 'break-all' }}>
              {primaryIp}
            </code>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
              HTTP :{crealityLan?.httpPort || 80} ({crealityLan?.httpBound ? 'on' : 'off'}) · WS :{crealityLan?.wsPort || 9999} ({crealityLan?.wsBound ? 'on' : 'off'}) · Model {crealityLan?.model || 'F005'}
            </div>
          </div>
          <button
            type="button"
            className="btn-primary"
            onClick={() => copyValue(primaryIp, 'lan')}
            style={{ padding: '0.38rem 0.65rem', fontSize: '0.78rem', whiteSpace: 'nowrap' }}
            title="Copy raw IP for Creality Print Manual Add"
          >
            {copiedKey === 'lan' ? <Check size={14} color="#d1fae5" /> : <Copy size={14} />}
            {copiedKey === 'lan' ? 'Copied' : 'Copy IP'}
          </button>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', borderTop: '1px dashed rgba(255,255,255,0.08)', paddingTop: '0.45rem' }}>
          <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
            Moonraker / OrcaSlicer: <code style={{ color: '#a5b4fc' }}>{moonrakerEndpoint}</code>
          </span>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => copyValue(moonrakerEndpoint, 'moonraker')}
            style={{ padding: '0.2rem 0.5rem', fontSize: '0.7rem' }}
          >
            {copiedKey === 'moonraker' ? <Check size={12} color="#10b981" /> : <Copy size={12} />}
            {copiedKey === 'moonraker' ? 'Copied' : 'Copy'}
          </button>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
          <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
            Dashboard: <code style={{ color: '#cbd5e1' }}>{dashboardEndpoint}</code>
          </span>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => copyValue(dashboardEndpoint, 'dashboard')}
            style={{ padding: '0.2rem 0.5rem', fontSize: '0.7rem' }}
          >
            {copiedKey === 'dashboard' ? <Check size={12} color="#10b981" /> : <Copy size={12} />}
            {copiedKey === 'dashboard' ? 'Copied' : 'Copy'}
          </button>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem', color: 'var(--text-muted)', paddingTop: '0.2rem', flexWrap: 'wrap', gap: '0.35rem' }}>
          <span>WS: <strong style={{ color: wsClients > 0 ? '#34d399' : '#e2e8f0' }}>{wsClients}</strong></span>
          <span>
            Widget: <strong style={{ color: bridgeInfo?.widgetConnected ? '#34d399' : '#94a3b8' }}>
              {bridgeInfo?.widgetConnected ? 'Linked' : 'Offline'}
            </strong>
          </span>
          {bridgeInfo?.roomEnv && (
            <span>
              Room: <strong style={{ color: bridgeInfo.roomEnv.humidity >= 65 ? '#f87171' : bridgeInfo.roomEnv.humidity >= 55 ? '#fbbf24' : '#34d399' }}>
                {Math.round(bridgeInfo.roomEnv.humidity)}%
              </strong>
              {bridgeInfo.roomEnv.tempC != null ? ` · ${Number(bridgeInfo.roomEnv.tempC).toFixed(0)}°C` : ''}
            </span>
          )}
          <span>
            {bridgeInfo?.lastSlicerActivity
              ? `Ping: ${formatAge(bridgeInfo.lastSlicerActivity.at)}`
              : 'Waiting…'}
          </span>
        </div>
      </div>

      {/* Action buttons */}
      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => setShowGuide((prev) => !prev)}
          style={{ flex: 1, fontSize: '0.78rem', padding: '0.42rem 0.65rem' }}
        >
          <HelpCircle size={14} /> {showGuide ? 'Hide Setup' : 'Setup Guide'}
        </button>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => sendTestUpload(false)}
          style={{ flex: 1, fontSize: '0.78rem', padding: '0.42rem 0.65rem' }}
          title="Simulate a Creality Print G-code upload into the dashboard"
        >
          <FlaskConical size={14} color="#a5b4fc" /> Test Upload
        </button>
      </div>

      {/* Setup guide */}
      {showGuide && (
        <div
          style={{
            background: 'rgba(79, 70, 229, 0.1)',
            border: '1px solid rgba(99, 102, 241, 0.3)',
            borderRadius: '10px',
            padding: '0.75rem',
            fontSize: '0.8rem',
            color: '#e2e8f0',
            lineHeight: 1.5,
          }}
        >
          <ol style={{ paddingLeft: '1.2rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            <li>In <strong>Creality Print</strong> → <strong>Device</strong>, remove the old <code>Fluidd</code> entry if present.</li>
            <li>Click <strong>+ Manual Add</strong> → enter <code>{primaryIp}</code> (no port needed for native Creality LAN).</li>
            <li>Creality Print probes port <code>80</code> (<code>/info</code>) and connects to WebSocket port <code>9999</code> (<code>wsslicer</code>).</li>
            <li>Use a networked preset (like <strong>Ender-3 V3 KE</strong>, since V3 SE is SD-only) if <strong>Send to Lan Printer</strong> filters out V3 SE.</li>
            <li>Slice & click <strong>Send to Lan Printer</strong>:
              <ul style={{ paddingLeft: '1.1rem', marginTop: '0.2rem', color: '#cbd5e1' }}>
                <li><strong>Start Print</strong> → uploads to <code>:80/upload</code>, sends <code>opGcodeFile</code> on <code>:9999</code>, and auto-prints when USB is connected.</li>
                <li><strong>Send Only</strong> → opens Pre-flight Check & 2D Layer Visualizer first.</li>
              </ul>
            </li>
          </ol>
          <p style={{ marginTop: '0.5rem', fontSize: '0.74rem', color: '#94a3b8' }}>
            Moonraker/OrcaSlicer also stays active on <code>http://{moonrakerEndpoint}</code>.
          </p>
        </div>
      )}

      {/* Received files inbox */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <UploadCloud size={14} /> Received from Slicer ({inboxFiles.length})
          </span>
          {!isConnected && inboxFiles.length > 0 && (
            <span style={{ color: '#fbbf24', fontSize: '0.72rem' }}>Connect USB to print</span>
          )}
        </div>

        {inboxFiles.length === 0 ? (
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', opacity: 0.75, textAlign: 'center', padding: '0.6rem', background: 'rgba(0,0,0,0.2)', borderRadius: '8px' }}>
            No G-code received yet. Send a slice from Creality Print or click <strong>Test Upload</strong>.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', maxHeight: '185px', overflowY: 'auto' }}>
            {inboxFiles.slice(0, 8).map((file) => (
              <div
                key={file.filename}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.5rem',
                  background: 'rgba(0,0,0,0.28)',
                  border: '1px solid rgba(255,255,255,0.06)',
                  borderRadius: '8px',
                  padding: '0.45rem 0.6rem',
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: '0.8rem', color: '#f1f5f9', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={file.filename}>
                    {file.filename}
                  </div>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                    {formatBytes(file.size)} · {file.slicer || 'Slicer'}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '0.3rem', flexShrink: 0 }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => loadStoredFile(file.filename, false)}
                    style={{ padding: '0.3rem 0.45rem', fontSize: '0.72rem' }}
                    title="Preview in 2D visualizer & Pre-flight Check"
                  >
                    <FolderOpen size={13} />
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => loadStoredFile(file.filename, true)}
                    disabled={!isConnected || isPrinting}
                    style={{ padding: '0.3rem 0.45rem', fontSize: '0.72rem', opacity: !isConnected || isPrinting ? 0.45 : 1 }}
                    title={isConnected ? 'Print immediately' : 'Connect USB first'}
                  >
                    <Play size={13} />
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => deleteStoredFile(file.filename)}
                    style={{ padding: '0.3rem 0.45rem', fontSize: '0.72rem', color: '#f87171' }}
                    title="Delete stored file"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
