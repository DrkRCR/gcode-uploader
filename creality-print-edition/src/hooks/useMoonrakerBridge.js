import { useState, useEffect, useRef, useCallback } from 'react';

export function useMoonrakerBridge({ printer, onIncomingJob }) {
  const [bridgeOnline, setBridgeOnline] = useState(false);
  const [bridgeInfo, setBridgeInfo] = useState(null);
  const [inboxFiles, setInboxFiles] = useState([]);
  const [lastNotice, setLastNotice] = useState(null);

  const printerRef = useRef(printer);
  const onIncomingJobRef = useRef(onIncomingJob);
  const tabIdRef = useRef(null);

  useEffect(() => {
    printerRef.current = printer;
  }, [printer]);

  useEffect(() => {
    onIncomingJobRef.current = onIncomingJob;
  }, [onIncomingJob]);

  const refreshFiles = useCallback(async () => {
    try {
      const res = await fetch('/api/bridge/files');
      if (res.ok) {
        const data = await res.json();
        setInboxFiles(Array.isArray(data.files) ? data.files : []);
      }
    } catch {
      // Bridge unreachable
    }
  }, []);

  const refreshInfo = useCallback(async () => {
    try {
      const res = await fetch('/api/bridge/info');
      if (res.ok) {
        const data = await res.json();
        setBridgeInfo(data);
      }
    } catch {
      // Bridge unreachable
    }
  }, []);

  const fetchAndDispatchJob = useCallback(async (meta, forcePrint = undefined) => {
    try {
      const url = meta.downloadUrl || `/api/bridge/files/${encodeURIComponent(meta.filename)}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const gcode = await res.text();
      const printRequested = forcePrint !== undefined ? forcePrint : Boolean(meta.printRequested);

      const job = {
        id: meta.id || `${Date.now()}_${meta.filename}`,
        filename: meta.filename,
        size: meta.size || gcode.length,
        gcode,
        printRequested,
        source: meta.source || 'moonraker',
        uploadedAt: meta.uploadedAt || Date.now(),
      };

      setLastNotice({
        id: job.id,
        type: printRequested ? 'autoprint' : 'upload',
        filename: job.filename,
        source: job.source,
        connected: Boolean(printerRef.current?.isConnected),
        printing: Boolean(printerRef.current?.isPrinting),
        at: Date.now(),
      });

      onIncomingJobRef.current?.(job);
    } catch (err) {
      console.error('[Moonraker Bridge] Failed to fetch uploaded G-code:', err);
      setLastNotice({
        id: `err_${Date.now()}`,
        type: 'error',
        filename: meta.filename,
        message: err.message,
        at: Date.now(),
      });
    }
  }, []);

  const loadStoredFile = useCallback(async (filename, printRequested = false) => {
    await fetchAndDispatchJob(
      {
        id: `manual_${Date.now()}_${filename}`,
        filename,
        downloadUrl: `/api/bridge/files/${encodeURIComponent(filename)}`,
        printRequested,
        source: 'inbox',
        uploadedAt: Date.now(),
      },
      printRequested
    );
  }, [fetchAndDispatchJob]);

  const deleteStoredFile = useCallback(async (filename) => {
    try {
      const res = await fetch(`/api/bridge/files/${encodeURIComponent(filename)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setInboxFiles((prev) => prev.filter((f) => f.filename !== filename));
      }
    } catch (err) {
      console.error('[Moonraker Bridge] Delete failed:', err);
    }
  }, []);

  const sendTestUpload = useCallback(async (printRequested = false) => {
    try {
      await fetch('/api/bridge/test-upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ print: printRequested }),
      });
    } catch (err) {
      console.error('[Moonraker Bridge] Test upload failed:', err);
    }
  }, []);

  const clearNotice = useCallback(() => setLastNotice(null), []);

  // Subscribe to SSE live events from the Moonraker Bridge
  useEffect(() => {
    let source = null;
    let cancelled = false;

    const initialTimer = setTimeout(() => {
      if (!cancelled) {
        refreshInfo();
        refreshFiles();
      }
    }, 0);

    const connectSse = () => {
      if (cancelled) return;
      try {
        source = new EventSource('/api/bridge/events');
      } catch {
        setBridgeOnline(false);
        return;
      }

      source.addEventListener('open', () => {
        if (!cancelled) setBridgeOnline(true);
      });

      source.addEventListener('error', () => {
        if (!cancelled) setBridgeOnline(false);
      });

      source.addEventListener('bridge_status', (e) => {
        try {
          setBridgeInfo(JSON.parse(e.data));
          setBridgeOnline(true);
        } catch {
          // ignore
        }
      });

      source.addEventListener('file_uploaded', (e) => {
        try {
          const meta = JSON.parse(e.data);
          refreshFiles();
          fetchAndDispatchJob(meta);
        } catch {
          // ignore
        }
      });

      source.addEventListener('start_print', (e) => {
        try {
          const meta = JSON.parse(e.data);
          fetchAndDispatchJob(meta, true);
        } catch {
          // ignore
        }
      });

      source.addEventListener('file_deleted', (e) => {
        try {
          const { filename } = JSON.parse(e.data);
          setInboxFiles((prev) => prev.filter((f) => f.filename !== filename));
        } catch {
          // ignore
        }
      });

      source.addEventListener('remote_command', (e) => {
        try {
          const data = JSON.parse(e.data);
          const p = printerRef.current;
          if (!p?.isConnected) return;

          if (data.command === 'pause' && p.isPrinting) {
            p.pausePrint();
          } else if (data.command === 'resume' && !p.isPrinting && p.printProgress > 0) {
            if (p.isFilamentChangePause) p.resumeFilamentChange();
            else p.resumePrint();
          } else if (data.command === 'cancel' || data.command === 'stop') {
            p.stopPrint();
          } else if (data.command === 'beep') {
            p.beepPrinter?.(1000, 200);
          } else if (data.command === 'estop') {
            p.sendCommand('M112');
          } else if (data.command === 'gcode' && data.script) {
            const lines = String(data.script).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
            for (const line of lines) {
              p.sendCommand(line);
            }
          }
        } catch {
          // ignore
        }
      });
    };

    connectSse();

    return () => {
      cancelled = true;
      clearTimeout(initialTimer);
      if (source) source.close();
    };
  }, [fetchAndDispatchJob, refreshFiles, refreshInfo]);

  // Push live telemetry from browser dashboard -> Moonraker/Creality Bridge -> Widget Store
  const pushTelemetryOnce = useCallback(async () => {
    const p = printerRef.current;
    if (!tabIdRef.current) {
      tabIdRef.current = `tab_${Math.random().toString(36).slice(2, 10)}_${Date.now()}`;
    }
    try {
      const live = typeof p?.getTelemetrySnapshot === 'function' ? p.getTelemetrySnapshot() : {};
      const snapshot = {
        tabId: tabIdRef.current,
        isConnected: Boolean(p?.isConnected),
        isPrinting: Boolean(p?.isPrinting),
        isPaused: Boolean(p && !p.isPrinting && p.printProgress > 0 && !p.isFilamentChangePause && !p.isWaitingForClear),
        isFilamentChangePause: Boolean(p?.isFilamentChangePause),
        isWaitingForClear: Boolean(p?.isWaitingForClear),
        printProgress: Number(p?.printProgress) || 0,
        hotendTemp: Number(p?.hotendTemp) || 0,
        hotendTarget: Number(p?.hotendTarget) || 0,
        bedTemp: Number(p?.bedTemp) || 0,
        bedTarget: Number(p?.bedTarget) || 0,
        liveEta: p?.liveEta || '',
        elapsedTime: p?.elapsedTime || '',
        elapsedSeconds: Number(p?.elapsedSeconds) || 0,
        fileName: live.fileName || '',
        printerName: p?.activeProfileName || 'Infinity Layers Printer',
        currentZ: Number(live.currentZ) || 0,
        currentLine: Number(p?.currentPrintIndex) || 0,
        totalLines: Number(p?.activeGcodeLines?.length) || 0,
      };

      const res = await fetch('/api/bridge/telemetry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(snapshot),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.status) setBridgeInfo(data.status);
        setBridgeOnline(true);
      }
    } catch {
      setBridgeOnline(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    let timerId = null;

    const loop = async () => {
      if (cancelled) return;
      await pushTelemetryOnce();
      if (!cancelled) {
        timerId = setTimeout(loop, 1200);
      }
    };

    timerId = setTimeout(loop, 400);
    return () => {
      cancelled = true;
      if (timerId) clearTimeout(timerId);
    };
  }, [pushTelemetryOnce]);

  // Push immediately whenever key printer states change (instant dashboard -> widget update)
  useEffect(() => {
    const t = setTimeout(() => {
      pushTelemetryOnce();
    }, 50);
    return () => clearTimeout(t);
  }, [
    pushTelemetryOnce,
    printer.isConnected,
    printer.isPrinting,
    printer.isFilamentChangePause,
    printer.isWaitingForClear,
    printer.hotendTarget,
    printer.bedTarget,
    printer.activeProfileName,
  ]);

  return {
    bridgeOnline,
    bridgeInfo,
    inboxFiles,
    lastNotice,
    clearNotice,
    refreshFiles,
    loadStoredFile,
    deleteStoredFile,
    sendTestUpload,
  };
}
