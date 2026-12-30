import { useState, useEffect, useRef } from 'react';
import { 
  Upload, Play, Pause, Square, AlertTriangle, CheckCircle, Clock, X, 
  Palette, Bell, Volume2, ArrowUpFromLine, ArrowDownToLine, Layers, Music,
  Sliders, ShieldAlert, Trash2, Wifi
} from 'lucide-react';
import { analyzeGcode, stripM73Commands } from '../lib/gcodeAnalyzer';
import { getProfileById } from '../lib/printers';
import GcodeTweakerModal from './GcodeTweakerModal';

export default function PrintManager({ 
  isPrinting, printProgress, startPrint, pausePrint, resumePrint, stopPrint, 
  activeProfileId, setActiveProfileId, liveEta, elapsedTime,
  totalCopies, completedCopies, isWaitingForClear, continueNextCopy,
  // Multi-Filament & Beeper props
  isFilamentChangePause, currentFilamentChange, resumeFilamentChange,
  unloadFilament, purgeFilament, beepPrinter, alertBeeper,
  autoPauseFilament, setAutoPauseFilament,
  beepOnFilament, setBeepOnFilament,
  soundAlertFilament, setSoundAlertFilament,
  selectedMelody, setSelectedMelody, playMelody, melodies,
  setPreviewGcode,
  requestFilamentChange,
  // Save My Print (Recovery) & Smart Park props
  interruptedJob, resumeInterruptedPrint, discardInterruptedPrint,
  smartPark, setSmartPark,
  // Creality Print / Moonraker Bridge incoming job
  incomingSlicerJob, onConsumeSlicerJob,
  // Live Muggy Meter room environment
  roomEnv
}) {
  const [file, setFile] = useState(null);
  const [gcodeContent, setGcodeContent] = useState('');
  
  const [analysis, setAnalysis] = useState(null);
  const [warnings, setWarnings] = useState([]);
  const [showPreflight, setShowPreflight] = useState(false);
  const [copies, setCopies] = useState(1);
  const [showChangesList, setShowChangesList] = useState(false);
  const [showTweakerModal, setShowTweakerModal] = useState(false);
  const [stripStats, setStripStats] = useState(null);
  const [incomingMeta, setIncomingMeta] = useState(null);
  const processedJobIdRef = useRef(null);

  const processIncomingGcode = (rawContent, selectedFile) => {
    const { gcode, removedCount, savedBytes } = stripM73Commands(rawContent);
    setFile(selectedFile);
    setGcodeContent(gcode);
    setPreviewGcode?.(gcode);
    setStripStats({ removedCount, savedBytes });

    const result = analyzeGcode(gcode);

    let profileToUseId = activeProfileId;
    if (result.suggestedProfile && result.suggestedProfile !== activeProfileId) {
      profileToUseId = result.suggestedProfile;
      setActiveProfileId(profileToUseId); // Auto-detect
    }

    setAnalysis(result);
    validateGcode(result, profileToUseId);
    setShowPreflight(true);
    return { gcode, result };
  };

  // Automatically receive files uploaded via Creality Print / Moonraker Bridge
  useEffect(() => {
    if (!incomingSlicerJob || processedJobIdRef.current === incomingSlicerJob.id) return;
    processedJobIdRef.current = incomingSlicerJob.id;

    const { gcode, removedCount, savedBytes } = stripM73Commands(incomingSlicerJob.gcode);
    const result = analyzeGcode(gcode);

    let profileToUseId = activeProfileId;
    if (result.suggestedProfile && result.suggestedProfile !== activeProfileId) {
      profileToUseId = result.suggestedProfile;
      setActiveProfileId(profileToUseId);
    }

    setFile({ name: incomingSlicerJob.filename });
    setGcodeContent(gcode);
    setPreviewGcode?.(gcode);
    setStripStats({ removedCount, savedBytes });
    setAnalysis(result);
    setIncomingMeta({
      source: incomingSlicerJob.source,
      printRequested: Boolean(incomingSlicerJob.printRequested),
      deferredBecauseDisconnected: Boolean(incomingSlicerJob.deferredBecauseDisconnected),
    });
    validateGcode(result, profileToUseId);

    const canAutoStart =
      Boolean(incomingSlicerJob.printRequested) &&
      !incomingSlicerJob.deferredBecauseDisconnected &&
      !isPrinting;

    if (canAutoStart) {
      setShowPreflight(false);
      startPrint(gcode, 1, result?.estimatedTimeSeconds, result?.filamentChanges || [], incomingSlicerJob.filename);
    } else {
      setShowPreflight(true);
    }

    onConsumeSlicerJob?.(incomingSlicerJob.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingSlicerJob]);

  const handleApplyTweaks = (updatedGcode) => {
    setGcodeContent(updatedGcode);
    setPreviewGcode?.(updatedGcode);
    const result = analyzeGcode(updatedGcode);
    setAnalysis(result);
    validateGcode(result, activeProfileId);
  };

  const handleFileChange = (e) => {
    const selected = e.target.files[0];
    if (selected) {
      const reader = new FileReader();
      reader.onload = (event) => {
        processIncomingGcode(event.target.result, selected);
      };
      reader.readAsText(selected);
    }
  };

  const loadDemoFile = async () => {
    try {
      const res = await fetch('/multi_color_test_sample.gcode');
      if (!res.ok) throw new Error('Sample file could not be fetched');
      const content = await res.text();
      processIncomingGcode(content, { name: 'multi_color_test_sample.gcode' });
    } catch (err) {
      console.error(err);
      alert('Could not load demo G-Code file: ' + err.message);
    }
  };

  const validateGcode = (result, profileId) => {
    const profile = getProfileById(profileId);
    let newWarnings = [];
    
    if (result.bounds.x > profile.volume.x) newWarnings.push(`X-axis (${result.bounds.x}mm) exceeds printer max (${profile.volume.x}mm)`);
    if (result.bounds.y > profile.volume.y) newWarnings.push(`Y-axis (${result.bounds.y}mm) exceeds printer max (${profile.volume.y}mm)`);
    if (result.bounds.z > profile.volume.z) newWarnings.push(`Z-axis (${result.bounds.z}mm) exceeds printer max (${profile.volume.z}mm)`);
    
    if (result.temps.hotend > profile.maxTemp.hotend) newWarnings.push(`Hotend temp (${result.temps.hotend}°C) exceeds max (${profile.maxTemp.hotend}°C)`);
    if (result.temps.bed > profile.maxTemp.bed) newWarnings.push(`Bed temp (${result.temps.bed}°C) exceeds max (${profile.maxTemp.bed}°C)`);
    
    setWarnings(newWarnings);
  };

  const handleStart = () => {
    setShowPreflight(false);
    if (gcodeContent) {
      startPrint(gcodeContent, copies, analysis?.estimatedTimeSeconds, analysis?.filamentChanges || [], file?.name || 'model.gcode');
    }
  };
  
  const cancelPreflight = () => {
    setShowPreflight(false);
    setFile(null);
    setGcodeContent('');
    setPreviewGcode?.(null);
    setAnalysis(null);
    setWarnings([]);
    setCopies(1);
    setShowChangesList(false);
    setStripStats(null);
    setIncomingMeta(null);
  };

  return (
    <div className="panel print-panel">
      <h2>Print Manager {totalCopies > 1 && !showPreflight && `(Copy ${completedCopies + 1} of ${totalCopies})`}</h2>
      
      {/* Save My Print Crash Recovery Banner */}
      {interruptedJob && !isPrinting && (
        <div className="recovery-banner" style={{
          padding: '1rem',
          background: 'linear-gradient(135deg, rgba(239, 68, 68, 0.2), rgba(185, 28, 28, 0.1))',
          border: '2px solid #ef4444',
          borderRadius: '10px',
          marginBottom: '1rem',
          boxShadow: '0 0 20px rgba(239, 68, 68, 0.3)'
        }}>
          <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.6rem'}}>
            <div style={{display: 'flex', alignItems: 'center', gap: '0.6rem'}}>
              <ShieldAlert size={22} color="#ef4444" />
              <h3 style={{margin: 0, color: '#ef4444', fontSize: '1.05rem', fontWeight: 'bold'}}>
                Interrupted Print Detected!
              </h3>
            </div>
            <span style={{
              background: 'rgba(239, 68, 68, 0.2)', 
              color: '#fca5a5', 
              padding: '0.2rem 0.5rem', 
              borderRadius: '999px', 
              fontSize: '0.75rem', 
              fontWeight: 'bold',
              border: '1px solid #ef4444'
            }}>
              Save My Print
            </span>
          </div>

          <p style={{fontSize: '0.85rem', color: 'var(--text-muted)', margin: '0.4rem 0'}}>
            A previous print was stopped unexpectedly (disconnect/power cut). You can safely resume from the exact layer without crashing the nozzle into your printed part!
          </p>

          <div style={{
            background: 'rgba(0,0,0,0.3)', 
            padding: '0.6rem', 
            borderRadius: '6px', 
            fontSize: '0.8rem', 
            margin: '0.6rem 0',
            fontFamily: 'monospace'
          }}>
            <div><strong>File:</strong> {interruptedJob.fileName || 'Unknown File'}</div>
            <div><strong>Progress:</strong> {interruptedJob.progress?.toFixed(1) || 0}% (Line {interruptedJob.lastIndex} of {interruptedJob.totalLines})</div>
            <div><strong>Last Z-Height:</strong> {interruptedJob.lastZ ? `${interruptedJob.lastZ.toFixed(2)}mm` : 'Unknown'}</div>
          </div>

          <div style={{display: 'flex', gap: '0.6rem', marginTop: '0.6rem'}}>
            <button
              type="button"
              className="btn-primary"
              onClick={resumeInterruptedPrint}
              style={{
                flex: 2, 
                padding: '0.6rem 1rem', 
                background: 'linear-gradient(90deg, #10b981, #059669)',
                fontWeight: 'bold',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.4rem'
              }}
            >
              <Play size={16} /> Resume from Z={interruptedJob.lastZ ? interruptedJob.lastZ.toFixed(2) : '?'}mm
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={discardInterruptedPrint}
              style={{
                flex: 1, 
                padding: '0.6rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.4rem',
                color: '#f87171'
              }}
            >
              <Trash2 size={16} /> Discard
            </button>
          </div>
        </div>
      )}

      {showPreflight && analysis ? (
        <div className="preflight-modal">
          <div className="preflight-header">
            <h3>Pre-flight Check</h3>
            <button className="btn-icon" onClick={cancelPreflight}><X size={18}/></button>
          </div>
          
          <div className="preflight-details">
            {incomingMeta && (
              <div style={{
                marginBottom: '0.7rem',
                padding: '0.5rem 0.7rem',
                borderRadius: '8px',
                background: incomingMeta.printRequested ? 'rgba(245, 158, 11, 0.14)' : 'rgba(79, 70, 229, 0.14)',
                border: `1px solid ${incomingMeta.printRequested ? 'rgba(245, 158, 11, 0.4)' : 'rgba(99, 102, 241, 0.4)'}`,
                color: incomingMeta.printRequested ? '#fde68a' : '#c7d2fe',
                fontSize: '0.82rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.45rem',
              }}>
                <Wifi size={15} />
                <span>
                  {incomingMeta.deferredBecauseDisconnected
                    ? 'Received via Creality Print (Auto-print was requested while USB was disconnected). Review & click Start Print.'
                    : incomingMeta.printRequested
                      ? 'Received via Creality Print while another print was active. Ready when you are.'
                      : 'Received directly from Creality Print via Moonraker Bridge.'}
                </span>
              </div>
            )}
            <p><strong>File:</strong> {file?.name}</p>
            <p><strong>Profile:</strong> {getProfileById(activeProfileId).name} {analysis.suggestedProfile ? '(Auto-detected)' : ''}</p>
            <p><strong>Est. Time:</strong> {analysis.estimatedTime || 'Unknown'}</p>
            <p><strong>Dimensions:</strong> {analysis.bounds.x}x{analysis.bounds.y}x{analysis.bounds.z}mm</p>
            <p><strong>Peak Temps:</strong> H:{analysis.temps.hotend}°C / B:{analysis.temps.bed}°C</p>
            {roomEnv && roomEnv.humidity != null && (() => {
              const fn = (file?.name || '').toLowerCase();
              const mat = fn.includes('tpu') ? 'TPU' : (fn.includes('petg') || analysis.temps.hotend >= 235) ? 'PETG' : 'PLA';
              const thresh = (mat === 'PETG' || mat === 'TPU') ? 55 : 65;
              const isHigh = roomEnv.humidity >= thresh;
              return (
                <p style={{
                  marginTop: '0.45rem',
                  padding: '0.4rem 0.65rem',
                  borderRadius: '6px',
                  fontSize: '0.82rem',
                  background: isHigh ? 'rgba(245, 158, 11, 0.14)' : 'rgba(16, 185, 129, 0.12)',
                  border: `1px solid ${isHigh ? 'rgba(245, 158, 11, 0.45)' : 'rgba(16, 185, 129, 0.35)'}`,
                  color: isHigh ? '#fde68a' : '#6ee7b7',
                }}>
                  <strong>Muggy Meter:</strong> {roomEnv.tempC != null ? `${Number(roomEnv.tempC).toFixed(1)}°C · ` : ''}{Math.round(roomEnv.humidity)}% RH
                  {isHigh
                    ? ` — High for ${mat} (>${thresh}%). Watch for stringing/popping!`
                    : ` — Safe for ${mat} (limit ${thresh}%).`}
                </p>
              );
            })()}
            {stripStats && (stripStats.removedCount > 0 || stripStats.savedBytes > 0) && (
              <p style={{color: '#10b981', fontSize: '0.85rem'}}>
                <strong>Lightweight Mode:</strong> Stripped {stripStats.removedCount} <code>M73</code> cmd{stripStats.removedCount === 1 ? '' : 's'} ({(stripStats.savedBytes / 1024).toFixed(1)} KB saved)
              </p>
            )}
            
            <div style={{marginTop: '0.8rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem'}}>
              <div style={{display: 'flex', alignItems: 'center', gap: '0.8rem'}}>
                <strong>Sequence Copies:</strong>
                <input 
                  type="number" 
                  min="1" 
                  max="99" 
                  value={copies} 
                  onChange={(e) => setCopies(parseInt(e.target.value) || 1)} 
                  style={{width: '60px', padding: '0.3rem', borderRadius: '4px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text-main)'}} 
                />
              </div>

              <button
                type="button"
                className="btn-secondary"
                onClick={() => setShowTweakerModal(true)}
                style={{fontSize: '0.8rem', padding: '0.4rem 0.8rem', display: 'flex', alignItems: 'center', gap: '0.4rem', borderColor: '#818cf8', color: '#c7d2fe'}}
                title="Inject pauses, change temperatures, or edit G-code directly in your browser"
              >
                <Sliders size={14} color="#818cf8" /> Quick Tweaker
              </button>
            </div>

            {/* Smart Park & Anti-Ooze Settings */}
            <div style={{marginTop: '0.8rem', padding: '0.6rem 0.8rem', background: 'rgba(255,255,255,0.03)', borderRadius: '6px', border: '1px solid rgba(255,255,255,0.07)'}}>
              <label style={{display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.85rem'}}>
                <input 
                  type="checkbox" 
                  checked={smartPark} 
                  onChange={(e) => setSmartPark?.(e.target.checked)} 
                />
                <span><strong>Smart Park & Anti-Ooze:</strong> Lift +3mm, retract 2mm, park at corner (X10 Y10) on pause</span>
              </label>
            </div>

            {/* Multi-Filament & Color Change Detection Banner */}
            {analysis.hasMultiFilament ? (
              <div className="filament-detection-card" style={{marginTop: '1rem', padding: '0.8rem', background: 'rgba(99, 102, 241, 0.12)', border: '1px solid rgba(99, 102, 241, 0.3)', borderRadius: '8px'}}>
                <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
                  <div style={{display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#a5b4fc', fontWeight: 'bold'}}>
                    <Palette size={18} />
                    <span>Multi-Filament Print Detected</span>
                  </div>
                  <span className="badge" style={{background: '#4f46e5', color: '#fff', padding: '0.2rem 0.6rem', borderRadius: '999px', fontSize: '0.8rem', fontWeight: 'bold'}}>
                    {analysis.filamentChanges.length} Pause{analysis.filamentChanges.length > 1 ? 's' : ''} ({analysis.totalColors} Colors)
                  </span>
                </div>
                
                <p style={{fontSize: '0.85rem', color: 'var(--text-muted)', margin: '0.5rem 0'}}>
                  The slicer included pause or filament change commands (e.g. M600 / M0 / Color changes).
                </p>

                <button 
                  type="button"
                  className="btn-secondary" 
                  onClick={() => setShowChangesList(!showChangesList)}
                  style={{fontSize: '0.8rem', padding: '0.3rem 0.7rem', marginTop: '0.3rem', width: 'auto'}}
                >
                  {showChangesList ? 'Hide Pause Schedule' : `View ${analysis.filamentChanges.length} Pause Point(s)`}
                </button>

                {showChangesList && (
                  <div style={{marginTop: '0.6rem', maxHeight: '160px', overflowY: 'auto', background: 'rgba(0,0,0,0.3)', borderRadius: '6px', padding: '0.5rem', fontSize: '0.8rem'}}>
                    {analysis.filamentChanges.map((fc) => (
                      <div key={fc.id} style={{display: 'flex', justifyContent: 'space-between', padding: '0.3rem 0', borderBottom: '1px solid rgba(255,255,255,0.05)'}}>
                        <span><strong>#{fc.id}:</strong> Z={fc.z}mm {fc.layer ? `(Layer ${fc.layer})` : ''}</span>
                        <code style={{color: '#93c5fd', fontSize: '0.75rem'}}>{fc.command}</code>
                      </div>
                    ))}
                  </div>
                )}

                {/* Multi-Filament Options */}
                <div style={{marginTop: '0.8rem', borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: '0.6rem', display: 'flex', flexDirection: 'column', gap: '0.4rem', fontSize: '0.85rem'}}>
                  <label style={{display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer'}}>
                    <input 
                      type="checkbox" 
                      checked={autoPauseFilament} 
                      onChange={(e) => setAutoPauseFilament(e.target.checked)} 
                    />
                    <span>Auto-pause streamer at filament change points</span>
                  </label>
                  <label style={{display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer'}}>
                    <input 
                      type="checkbox" 
                      checked={beepOnFilament} 
                      onChange={(e) => setBeepOnFilament(e.target.checked)} 
                    />
                    <span style={{display: 'flex', alignItems: 'center', gap: '0.3rem'}}>
                      <Bell size={14} color="#f59e0b" /> Sound printer buzzer (M300) on pause
                    </span>
                  </label>
                  <label style={{display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer'}}>
                    <input 
                      type="checkbox" 
                      checked={soundAlertFilament} 
                      onChange={(e) => setSoundAlertFilament(e.target.checked)} 
                    />
                    <span style={{display: 'flex', alignItems: 'center', gap: '0.3rem'}}>
                      <Volume2 size={14} color="#10b981" /> Play browser audio chime
                    </span>
                  </label>

                  {/* Song Melody Picker */}
                  <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '0.5rem', paddingTop: '0.5rem', borderTop: '1px dashed rgba(255,255,255,0.1)', gap: '0.5rem'}}>
                    <div style={{display: 'flex', alignItems: 'center', gap: '0.4rem', flex: 1}}>
                      <Music size={15} color="#fbc531" />
                      <span style={{fontSize: '0.82rem', color: '#fbc531', fontWeight: 'bold', whiteSpace: 'nowrap'}}>Alert Song:</span>
                      <select 
                        value={selectedMelody || 'cheques'} 
                        onChange={(e) => setSelectedMelody?.(e.target.value)}
                        style={{flex: 1, padding: '0.3rem 0.5rem', fontSize: '0.8rem', background: 'rgba(0,0,0,0.4)', borderRadius: '6px'}}
                      >
                        {melodies && Object.entries(melodies).map(([key, m]) => (
                          <option key={key} value={key}>
                            {m.emoji} {m.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <button 
                      type="button"
                      className="btn-secondary"
                      onClick={() => playMelody?.(selectedMelody)}
                      style={{fontSize: '0.75rem', padding: '0.3rem 0.6rem', whiteSpace: 'nowrap'}}
                      title="Preview this song melody on printer buzzer and dashboard"
                    >
                      <Play size={12} /> Test Song
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
          </div>

          {warnings.length > 0 ? (
            <div className="preflight-warnings">
              <div className="warning-title"><AlertTriangle size={18}/> Safety Warnings</div>
              <ul>
                {warnings.map((w, i) => <li key={i}>{w}</li>)}
              </ul>
              <p className="warning-override">Are you absolutely sure you want to proceed?</p>
            </div>
          ) : (
            <div className="preflight-success">
              <CheckCircle size={18}/> All safety checks passed!
            </div>
          )}

          <div className="preflight-actions">
            <button className="btn-secondary" onClick={cancelPreflight}>Cancel</button>
            <button className={warnings.length > 0 ? "btn-danger" : "btn-primary"} onClick={handleStart}>
              {warnings.length > 0 ? "Print Anyway" : "Start Print"}
            </button>
          </div>
        </div>
      ) : isWaitingForClear ? (
        <div className="clear-bed-modal" style={{padding: '2rem', textAlign: 'center', background: 'rgba(239, 68, 68, 0.1)', border: '2px solid var(--accent-red)', borderRadius: '8px', marginTop: '1rem'}}>
          <h3 style={{color: 'var(--accent-red)', fontSize: '1.5rem', marginBottom: '1rem'}}>Print Complete!</h3>
          <p style={{marginBottom: '2rem'}}>Please remove the printed part from the build plate before continuing.</p>
          <button className="btn-primary" onClick={continueNextCopy} style={{padding: '1rem 2rem', fontSize: '1.2rem', width: '100%'}}>
            Confirm Bed is Clear & Print Next
          </button>
          <button className="btn-secondary" onClick={stopPrint} style={{marginTop: '1rem', width: '100%'}}>
            Cancel Remaining Sequence
          </button>
        </div>
      ) : isFilamentChangePause ? (
        /* Filament Change Required Interactive Modal */
        <div className="filament-change-modal" style={{
          padding: '1.5rem', 
          background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.15), rgba(79, 70, 229, 0.15))', 
          border: '2px solid #f59e0b', 
          borderRadius: '12px', 
          marginTop: '1rem',
          boxShadow: '0 0 25px rgba(245, 158, 11, 0.25)'
        }}>
          <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem'}}>
            <div style={{display: 'flex', alignItems: 'center', gap: '0.6rem'}}>
              <div style={{background: '#f59e0b', padding: '0.4rem', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
                <Bell size={24} color="#0f172a" />
              </div>
              <div>
                <h3 style={{color: '#f59e0b', fontSize: '1.2rem', margin: 0}}>Filament Change Required!</h3>
                <span style={{fontSize: '0.8rem', color: 'var(--text-muted)'}}>
                  Print is paused waiting for your material swap
                </span>
              </div>
            </div>
            {currentFilamentChange?.id && (
              <span style={{background: 'rgba(245, 158, 11, 0.2)', border: '1px solid #f59e0b', color: '#f59e0b', padding: '0.2rem 0.6rem', borderRadius: '999px', fontSize: '0.8rem', fontWeight: 'bold'}}>
                {typeof currentFilamentChange.id === 'number' ? `Pause #${currentFilamentChange.id}` : currentFilamentChange.id}
              </span>
            )}
          </div>

          <div style={{background: 'rgba(0,0,0,0.3)', padding: '0.8rem', borderRadius: '8px', marginBottom: '1rem', fontSize: '0.9rem'}}>
            <p style={{margin: '0.2rem 0'}}><strong>Status:</strong> {currentFilamentChange?.description || 'Filament change triggered'}</p>
            {currentFilamentChange?.z !== undefined && currentFilamentChange.z !== 'N/A' && (
              <p style={{margin: '0.2rem 0'}}><strong>Position:</strong> Z = {currentFilamentChange.z}mm {currentFilamentChange.layer ? `| Layer ${currentFilamentChange.layer}` : ''}</p>
            )}
            <p style={{margin: '0.2rem 0', color: '#a5b4fc', fontSize: '0.8rem'}}>
              Hotend temperature is preserved. Swap filament now, purge old color if needed, then resume.
            </p>
          </div>

          {/* Quick Helper Actions */}
          <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.6rem', marginBottom: '1rem'}}>
            <button 
              type="button"
              className="btn-secondary" 
              onClick={() => playMelody?.(selectedMelody)}
              style={{fontSize: '0.8rem', padding: '0.5rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.3rem', color: '#fbc531'}}
              title="Replay the chosen song melody on printer buzzer and dashboard"
            >
              <Music size={16} /> Replay Song
            </button>
            <button 
              type="button"
              className="btn-secondary" 
              onClick={() => unloadFilament?.(50)}
              style={{fontSize: '0.8rem', padding: '0.5rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.3rem'}}
              title="Retract old filament 50mm"
            >
              <ArrowUpFromLine size={16} /> Unload (-50mm)
            </button>
            <button 
              type="button"
              className="btn-secondary" 
              onClick={() => purgeFilament?.(30)}
              style={{fontSize: '0.8rem', padding: '0.5rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.3rem'}}
              title="Extrude new filament 30mm to flush old color"
            >
              <ArrowDownToLine size={16} /> Purge (+30mm)
            </button>
          </div>

          <div style={{display: 'flex', gap: '0.8rem'}}>
            <button 
              type="button"
              className="btn-primary" 
              onClick={resumeFilamentChange} 
              style={{
                flex: 2, 
                padding: '0.8rem', 
                fontSize: '1rem', 
                fontWeight: 'bold', 
                background: 'linear-gradient(90deg, #10b981, #059669)',
                boxShadow: '0 4px 15px rgba(16, 185, 129, 0.3)'
              }}
            >
              <Play size={18} /> Confirm & Resume Print
            </button>
            <button 
              type="button"
              className="btn-danger" 
              onClick={stopPrint} 
              style={{flex: 1, padding: '0.8rem'}}
            >
              <Square size={16} /> Abort Print
            </button>
          </div>
        </div>
      ) : !isPrinting && printProgress === 0 ? (
        <div className="upload-area">
          <input type="file" accept=".gcode" onChange={handleFileChange} id="file-upload" className="hidden-input" />
          <label htmlFor="file-upload" className="upload-label">
            <Upload size={32} />
            <span>{file ? file.name : 'Select or drop G-Code file'}</span>
          </label>
          <div style={{marginTop: '1rem', borderTop: '1px dashed rgba(255,255,255,0.1)', paddingTop: '0.8rem', display: 'flex', justifyContent: 'center'}}>
            <button 
              type="button" 
              className="btn-secondary" 
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); loadDemoFile(); }}
              style={{fontSize: '0.8rem', padding: '0.4rem 0.8rem', display: 'flex', alignItems: 'center', gap: '0.4rem'}}
            >
              <Palette size={14} color="#a5b4fc" /> Load Multi-Filament Demo File
            </button>
          </div>
        </div>
      ) : (
        <div className="print-progress-area">
          <div className="progress-bar-container">
            <div className="progress-bar" style={{ width: `${printProgress}%` }}></div>
          </div>
          <div className="progress-stats">
            <span>{printProgress.toFixed(1)}%</span>
            <span className="file-name">{file?.name}</span>
          </div>
          
          <div className="eta-display" style={{display:'flex', alignItems:'center', justifyContent: 'space-between', margin:'0.5rem 0', color:'var(--accent-blue)'}}>
            <div style={{display:'flex', alignItems:'center', gap:'0.5rem'}}>
              <Clock size={16}/> <span>ETA: {liveEta || '...'}</span>
            </div>
            {elapsedTime && (
              <div style={{display:'flex', alignItems:'center', gap:'0.5rem', opacity: 0.8}}>
                <span>Elapsed: {elapsedTime}</span>
              </div>
            )}
          </div>

          {/* Indicator if print has multi-filament changes scheduled */}
          {analysis?.hasMultiFilament && (
            <div style={{
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'space-between', 
              padding: '0.4rem 0.8rem', 
              background: 'rgba(99, 102, 241, 0.1)', 
              borderRadius: '6px',
              border: '1px solid rgba(99, 102, 241, 0.2)',
              fontSize: '0.8rem',
              color: '#a5b4fc'
            }}>
              <div style={{display: 'flex', alignItems: 'center', gap: '0.4rem'}}>
                <Palette size={14} />
                <span>Multi-Filament: {analysis.filamentChanges.length} Pause(s) configured</span>
              </div>
              <button 
                type="button"
                className="btn-secondary"
                onClick={() => beepPrinter?.(1000, 150)}
                style={{padding: '0.2rem 0.5rem', fontSize: '0.75rem', height: 'auto'}}
                title="Test printer beeper"
              >
                <Bell size={12} /> Test Buzzer
              </button>
            </div>
          )}
          
          <div className="print-controls" style={{display: 'flex', gap: '0.6rem', flexWrap: 'wrap'}}>
            {isPrinting ? (
              <button className="btn-warning" onClick={pausePrint} style={{flex: 1}}><Pause size={18}/> Pause</button>
            ) : (
              <button className="btn-primary" onClick={resumePrint} style={{flex: 1}}><Play size={18}/> Resume</button>
            )}

            <button 
              type="button"
              className="btn-secondary" 
              onClick={requestFilamentChange}
              style={{
                flex: 1.2,
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center',
                gap: '0.4rem', 
                background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.2), rgba(99, 102, 241, 0.2))',
                borderColor: '#f59e0b',
                color: '#fef08a',
                fontWeight: 'bold',
                padding: '0.5rem 0.8rem'
              }}
              title="Pause print immediately, lock steppers (M84 S0), park nozzle safely, and open Filament Swap modal"
            >
              <Palette size={16} color="#f59e0b" /> Swap Spool
            </button>

            <button className="btn-danger" onClick={stopPrint} style={{flex: 1}}><Square size={18}/> Stop</button>
          </div>
        </div>
      )}

      {/* Quick Tweaker Modal */}
      <GcodeTweakerModal
        isOpen={showTweakerModal}
        onClose={() => setShowTweakerModal(false)}
        gcodeContent={gcodeContent}
        fileName={file?.name}
        onApplyChanges={handleApplyTweaks}
      />
    </div>
  );
}
