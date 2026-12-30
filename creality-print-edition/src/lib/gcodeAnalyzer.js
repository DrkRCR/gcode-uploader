/**
 * Strips M73 progress-reporting commands, carriage returns, and blank lines
 * from incoming G-code so files are lighter in RAM/storage and faster to stream on older devices.
 */
export function stripM73Commands(gcodeString) {
  if (typeof gcodeString !== 'string' || !gcodeString) {
    return { gcode: '', removedCount: 0, savedBytes: 0 };
  }

  const lines = gcodeString.split(/\r?\n/);
  const keptLines = [];
  let removedCount = 0;

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;

    // Inspect only the command portion before any inline ';' comment
    const commentIdx = trimmed.indexOf(';');
    const cmdPart = (commentIdx === -1 ? trimmed : trimmed.slice(0, commentIdx)).trim().toUpperCase();

    if (/^M73(?:\s|$)/.test(cmdPart)) {
      removedCount++;
      continue;
    }

    keptLines.push(trimmed);
  }

  const gcode = keptLines.join('\n');
  const savedBytes = Math.max(0, gcodeString.length - gcode.length);
  return { gcode, removedCount, savedBytes };
}

export function analyzeGcode(gcodeString) {
  let maxX = 0, maxY = 0, maxZ = 0;
  let maxHotend = 0, maxBed = 0;
  let estimatedTimeStr = null;
  let estimatedTimeSeconds = null;
  let autoDetectedProfileId = null;

  let currentZ = 0;
  let currentLayer = 0;
  let totalLayers = 0;
  let currentTool = 0;

  const filamentChanges = [];
  let lastPauseLine = -999;
  let lastPauseZ = -999;

  const lines = gcodeString.split('\n');

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const line = rawLine.trim();

    // Skip empty lines
    if (!line) continue;

    // Check comments for metadata and layer info
    if (line.startsWith(';')) {
      const lowerLine = line.toLowerCase();

      // ETA detection
      if (lowerLine.includes('estimated printing time')) {
        const timeMatch = line.match(/estimated printing time(?:\s*\(.*?\))?\s*=\s*(.*)/i);
        if (timeMatch) {
          estimatedTimeStr = timeMatch[1].trim();
          let totalSecs = 0;
          const hMatch = estimatedTimeStr.match(/(\d+)h/i);
          if (hMatch) totalSecs += parseInt(hMatch[1]) * 3600;
          const mMatch = estimatedTimeStr.match(/(\d+)m/i);
          if (mMatch) totalSecs += parseInt(mMatch[1]) * 60;
          const sMatch = estimatedTimeStr.match(/(\d+)s/i);
          if (sMatch) totalSecs += parseInt(sMatch[1]);
          if (totalSecs > 0) estimatedTimeSeconds = totalSecs;
        }
      } else if (line.startsWith(';TIME:')) {
        // Cura time in seconds
        const seconds = parseInt(line.substring(6));
        if (!isNaN(seconds)) {
          estimatedTimeSeconds = seconds;
          const h = Math.floor(seconds / 3600);
          const m = Math.floor((seconds % 3600) / 60);
          estimatedTimeStr = h > 0 ? `${h}h ${m}m` : `${m}m`;
        }
      }

      // Layer detection (Cura, PrusaSlicer, OrcaSlicer, Bambu)
      const curaLayerMatch = line.match(/^;LAYER:(\d+)/i);
      if (curaLayerMatch) {
        currentLayer = parseInt(curaLayerMatch[1]) + 1; // 1-indexed for display
        if (currentLayer > totalLayers) totalLayers = currentLayer;
      }

      const prusaLayerMatch = line.match(/^;LAYER_CHANGE/i) || line.match(/^;AFTER_LAYER_CHANGE/i);
      if (prusaLayerMatch) {
        currentLayer++;
        if (currentLayer > totalLayers) totalLayers = currentLayer;
      }

      const layerCountMatch = line.match(/;LAYER_COUNT:(\d+)/i) || line.match(/;total layers count\s*=\s*(\d+)/i);
      if (layerCountMatch) {
        const count = parseInt(layerCountMatch[1]);
        if (!isNaN(count) && count > totalLayers) totalLayers = count;
      }

      // Filament / Color change comments (ignore ,STOP or ,END tags)
      const isStopTag = lowerLine.includes(',stop') || lowerLine.includes(',end');
      const isColorChangeComment = !isStopTag && (
        lowerLine.includes('color_change') || 
        lowerLine.includes('filament change') || 
        lowerLine.includes('pause_at_height') ||
        lowerLine.includes('pause at height')
      );

      if (isColorChangeComment) {
        // Only register if not already registered for this height within 10 lines
        const isDuplicate = (i - lastPauseLine <= 10) && (Math.abs(currentZ - lastPauseZ) <= 0.05);
        if (!isDuplicate) {
          lastPauseLine = i;
          lastPauseZ = currentZ;
          filamentChanges.push({
            id: filamentChanges.length + 1,
            lineIndex: i,
            z: Number(currentZ.toFixed(2)),
            layer: currentLayer || 1,
            command: 'PAUSE (Slicer Marker)',
            type: 'comment',
            description: `Color change at Z=${currentZ.toFixed(2)}mm${currentLayer ? ` (Layer ${currentLayer})` : ''}`
          });
        }
      }

      // Auto-detection of printer profile
      if (lowerLine.includes('printer_model = mk3s')) autoDetectedProfileId = 'mk3s';
      if (lowerLine.includes('printer_model = mk4')) autoDetectedProfileId = 'mk4';
      if (lowerLine.includes('printer_model = xl')) autoDetectedProfileId = 'xl';
      if (lowerLine.includes('x1c')) autoDetectedProfileId = 'x1c';
      if (lowerLine.includes('p1p') || lowerLine.includes('p1s')) autoDetectedProfileId = 'p1p';
      if (lowerLine.includes('ender_3_v3_se') || lowerLine.includes('ender 3 v3 se')) autoDetectedProfileId = 'ender3v3se';
      else if (lowerLine.includes('ender_3_v3_ke') || lowerLine.includes('ender 3 v3 ke')) autoDetectedProfileId = 'ender3v3ke';
      else if (lowerLine.includes('ender_3_v3') || lowerLine.includes('ender 3 v3')) autoDetectedProfileId = 'ender3v3';
      else if (lowerLine.includes('ender_3') || lowerLine.includes('ender3')) autoDetectedProfileId = 'ender3';

      continue; // No commands in pure comment lines
    }

    // Strip inline comments for parsing commands
    const commentPart = line.includes(';') ? line.substring(line.indexOf(';')) : '';
    const cmd = line.split(';')[0].trim().toUpperCase();
    if (!cmd) continue;

    // Check movements and update currentZ
    if (cmd.startsWith('G0') || cmd.startsWith('G1')) {
      const parts = cmd.split(/\s+/);
      for (const part of parts) {
        if (part.startsWith('X')) {
          const val = parseFloat(part.substring(1));
          if (!isNaN(val) && val > maxX) maxX = val;
        } else if (part.startsWith('Y')) {
          const val = parseFloat(part.substring(1));
          if (!isNaN(val) && val > maxY) maxY = val;
        } else if (part.startsWith('Z')) {
          const val = parseFloat(part.substring(1));
          if (!isNaN(val)) {
            currentZ = val;
            if (val > maxZ) maxZ = val;
          }
        }
      }
    }

    // Check temperatures
    if (cmd.startsWith('M104') || cmd.startsWith('M109')) {
      const match = cmd.match(/S([\d.]+)/);
      if (match) {
        const val = parseFloat(match[1]);
        if (val > maxHotend) maxHotend = val;
      }
    }
    if (cmd.startsWith('M140') || cmd.startsWith('M190')) {
      const match = cmd.match(/S([\d.]+)/);
      if (match) {
        const val = parseFloat(match[1]);
        if (val > maxBed) maxBed = val;
      }
    }

    // Check for Tool change commands (T0, T1, T2...)
    const toolMatch = cmd.match(/^T(\d+)/);
    if (toolMatch) {
      const newTool = parseInt(toolMatch[1]);
      if (newTool !== currentTool) {
        // Tool change
        if (i - lastPauseLine > 10 && Math.abs(currentZ - lastPauseZ) > 0.05) {
          lastPauseLine = i;
          lastPauseZ = currentZ;
          filamentChanges.push({
            id: filamentChanges.length + 1,
            lineIndex: i,
            z: Number(currentZ.toFixed(2)),
            layer: currentLayer || 1,
            command: `T${newTool}`,
            type: 'tool_change',
            targetTool: newTool,
            description: `Tool / Filament swap to Tool ${newTool} at Z=${currentZ.toFixed(2)}mm${currentLayer ? ` (Layer ${currentLayer})` : ''}`
          });
        }
        currentTool = newTool;
      }
    }

    // Check for M600 (Filament Change)
    if (cmd === 'M600' || cmd.startsWith('M600 ')) {
      // If we previously captured a comment within 10 lines at this same height, upgrade it to M600
      const recent = filamentChanges[filamentChanges.length - 1];
      if (recent && (i - recent.lineIndex <= 10 && Math.abs(recent.z - currentZ) <= 0.05)) {
        recent.command = cmd;
        recent.type = 'm600';
        recent.lineIndex = i;
        recent.description = `Filament change (M600) at Z=${currentZ.toFixed(2)}mm${currentLayer ? ` (Layer ${currentLayer})` : ''}`;
      } else {
        lastPauseLine = i;
        lastPauseZ = currentZ;
        filamentChanges.push({
          id: filamentChanges.length + 1,
          lineIndex: i,
          z: Number(currentZ.toFixed(2)),
          layer: currentLayer || 1,
          command: cmd,
          type: 'm600',
          description: `Filament change (M600) at Z=${currentZ.toFixed(2)}mm${currentLayer ? ` (Layer ${currentLayer})` : ''}`
        });
      }
    }

    // Check for M0 / M1 (Unconditional stop / pause)
    if (cmd === 'M0' || cmd.startsWith('M0 ') || cmd === 'M1' || cmd.startsWith('M1 ') || cmd === 'M25' || cmd === 'PAUSE') {
      const recent = filamentChanges[filamentChanges.length - 1];
      if (recent && (i - recent.lineIndex <= 10 && Math.abs(recent.z - currentZ) <= 0.05)) {
        recent.command = cmd;
        recent.type = 'pause';
        recent.lineIndex = i;
      } else {
        lastPauseLine = i;
        lastPauseZ = currentZ;
        const msg = commentPart ? commentPart.replace(';', '').trim() : '';
        filamentChanges.push({
          id: filamentChanges.length + 1,
          lineIndex: i,
          z: Number(currentZ.toFixed(2)),
          layer: currentLayer || 1,
          command: cmd,
          type: 'pause',
          description: msg ? `Pause (${msg}) at Z=${currentZ.toFixed(2)}mm` : `Pause (${cmd}) at Z=${currentZ.toFixed(2)}mm${currentLayer ? ` (Layer ${currentLayer})` : ''}`
        });
      }
    }
  }

  return {
    bounds: { x: maxX, y: maxY, z: maxZ },
    temps: { hotend: maxHotend, bed: maxBed },
    estimatedTime: estimatedTimeStr,
    estimatedTimeSeconds: estimatedTimeSeconds,
    suggestedProfile: autoDetectedProfileId,
    filamentChanges,
    hasMultiFilament: filamentChanges.length > 0,
    totalColors: filamentChanges.length + 1,
    totalLayers: totalLayers || Math.max(1, Math.round(maxZ / 0.2))
  };
}

/**
 * Finds the start line of the actual printed model (skipping start-G-code homing/priming).
 */
function findPrintBodyStart(lines) {
  let firstLayerMarker = -1;
  let firstExtrusionZLine = -1;
  let lastZMove = -1;
  let isRelative = false;

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;

    if (trimmed.startsWith(';')) {
      if (
        firstLayerMarker === -1 &&
        (/^;LAYER:\d+/i.test(trimmed) || /^;LAYER_CHANGE/i.test(trimmed) || /^;AFTER_LAYER_CHANGE/i.test(trimmed))
      ) {
        firstLayerMarker = i;
        break;
      }
      continue;
    }

    const cmd = trimmed.split(';')[0].trim().toUpperCase();
    if (cmd === 'G91') { isRelative = true; continue; }
    if (cmd === 'G90') { isRelative = false; continue; }

    if (!isRelative && (cmd.startsWith('G0') || cmd.startsWith('G1'))) {
      if (/\bZ[\d.]+/.test(cmd)) lastZMove = i;
      const eMatch = cmd.match(/\bE(-?[\d.]+)/);
      if (eMatch && parseFloat(eMatch[1]) > 0 && firstExtrusionZLine === -1) {
        firstExtrusionZLine = lastZMove !== -1 ? lastZMove : i;
      }
    }
  }

  if (firstLayerMarker !== -1) return firstLayerMarker;
  if (firstExtrusionZLine !== -1) return firstExtrusionZLine;
  return 0;
}

/**
 * Advances past layer-header comments and the layer's opening Z move so a pause
 * sits cleanly at the target layer's Z height.
 */
function advancePastLayerHeader(lines, idx) {
  let cursor = idx + 1;
  const limit = Math.min(lines.length, idx + 8);
  while (cursor < limit) {
    const t = lines[cursor].trim();
    if (!t || t.startsWith(';')) {
      // Stop before any existing color-change marker so we don't skip past it
      if (/^;COLOR_CHANGE/i.test(t)) break;
      cursor++;
      continue;
    }
    const cmd = t.split(';')[0].trim().toUpperCase();
    if ((cmd.startsWith('G0') || cmd.startsWith('G1')) && /\bZ[\d.]+/.test(cmd) && !/\bE[\d.]+/.test(cmd)) {
      cursor++;
      break;
    }
    break;
  }
  return cursor;
}

/**
 * Locates the line index where a pause command should be injected by layer # or Z height (mm).
 */
export function findPauseInjectionIndex(lines, { targetLayer, targetZ }) {
  if (!Array.isArray(lines) || lines.length === 0) return -1;

  if (targetLayer !== undefined && targetLayer !== null && targetLayer !== '') {
    const layerNum = parseInt(targetLayer, 10);
    if (isNaN(layerNum) || layerNum < 1) return -1;

    // Detect layer comment convention in a quick pass
    let hasLayerNumber = false;
    let hasZeroIndexedLayer = false;
    let hasLayerChange = false;
    let hasAfterLayerChange = false;

    for (let i = 0; i < lines.length; i++) {
      const t = lines[i].trim();
      if (!t.startsWith(';')) continue;
      if (/^;LAYER:0\b/i.test(t)) { hasLayerNumber = true; hasZeroIndexedLayer = true; break; }
      if (/^;LAYER:\d+/i.test(t)) hasLayerNumber = true;
      else if (/^;LAYER_CHANGE/i.test(t)) hasLayerChange = true;
      else if (/^;AFTER_LAYER_CHANGE/i.test(t)) hasAfterLayerChange = true;
    }

    if (hasLayerNumber) {
      for (let i = 0; i < lines.length; i++) {
        const m = lines[i].trim().match(/^;LAYER:(\d+)/i);
        if (m) {
          const parsed = parseInt(m[1], 10);
          const displayLayer = hasZeroIndexedLayer ? parsed + 1 : parsed;
          if (displayLayer === layerNum) {
            return advancePastLayerHeader(lines, i);
          }
        }
      }
      return -1;
    }

    if (hasLayerChange || hasAfterLayerChange) {
      const markerRegex = hasLayerChange ? /^;LAYER_CHANGE/i : /^;AFTER_LAYER_CHANGE/i;
      let currentLayer = 0;
      for (let i = 0; i < lines.length; i++) {
        if (markerRegex.test(lines[i].trim())) {
          currentLayer++;
          if (currentLayer === layerNum) {
            return advancePastLayerHeader(lines, i);
          }
        }
      }
      return -1;
    }

    // Fallback for commentless G-code: count Z increases after print body starts
    const startIdx = findPrintBodyStart(lines);
    let currentLayer = 0;
    let lastZ = -1;
    let isRelative = false;

    for (let i = startIdx; i < lines.length; i++) {
      const t = lines[i].trim();
      if (!t || t.startsWith(';')) continue;
      const cmd = t.split(';')[0].trim().toUpperCase();
      if (cmd === 'G91') { isRelative = true; continue; }
      if (cmd === 'G90') { isRelative = false; continue; }
      if (!isRelative && (cmd.startsWith('G0') || cmd.startsWith('G1'))) {
        const zMatch = cmd.match(/\bZ([\d.]+)/);
        if (zMatch) {
          const zVal = parseFloat(zMatch[1]);
          if (lastZ < 0 || zVal - lastZ >= 0.05) {
            currentLayer++;
            lastZ = zVal;
            if (currentLayer === layerNum) {
              return i + 1;
            }
          }
        }
      }
    }
    return -1;
  }

  if (targetZ !== undefined && targetZ !== null && targetZ !== '') {
    const zHeight = parseFloat(targetZ);
    if (isNaN(zHeight) || zHeight < 0) return -1;

    const startIdx = findPrintBodyStart(lines);
    let isRelative = false;

    for (let i = startIdx; i < lines.length; i++) {
      const trimmed = lines[i].trim();
      if (!trimmed) continue;

      if (trimmed.startsWith(';')) {
        const zCommentMatch = trimmed.match(/^;Z:\s*([\d.]+)/i);
        if (zCommentMatch && parseFloat(zCommentMatch[1]) >= zHeight - 0.05) {
          return advancePastLayerHeader(lines, i);
        }
        continue;
      }

      const cmd = trimmed.split(';')[0].trim().toUpperCase();
      if (cmd === 'G91') { isRelative = true; continue; }
      if (cmd === 'G90') { isRelative = false; continue; }

      if (!isRelative && (cmd.startsWith('G0') || cmd.startsWith('G1'))) {
        const zMatch = cmd.match(/\bZ([\d.]+)/);
        if (zMatch && parseFloat(zMatch[1]) >= zHeight - 0.05) {
          return i + 1;
        }
      }
    }
  }

  return -1;
}

/**
 * Inserts an M600 or M0 pause block into G-code at the specified layer # or Z height.
 */
export function injectPauseInGcode(gcodeString, { targetLayer, targetZ, pauseType = 'M600' }) {
  if (typeof gcodeString !== 'string' || !gcodeString) {
    return { success: false, error: 'No G-Code content loaded.' };
  }

  const lines = gcodeString.split(/\r?\n/);
  const injectedIndex = findPauseInjectionIndex(lines, { targetLayer, targetZ });

  if (injectedIndex === -1) {
    return {
      success: false,
      error: targetLayer
        ? `Could not locate Layer ${targetLayer} in this G-Code file.`
        : `Could not locate Z=${targetZ}mm in this G-Code file.`
    };
  }

  const pauseLines = pauseType === 'M600'
    ? ['; --- INJECTED BY INFINITY LAYERS QUICK TWEAKER ---', ';COLOR_CHANGE,START', 'M600', ';COLOR_CHANGE,STOP']
    : ['; --- INJECTED BY INFINITY LAYERS QUICK TWEAKER ---', 'M0 Pause at Layer'];

  lines.splice(injectedIndex, 0, ...pauseLines);

  const locationLabel = targetLayer ? `Layer ${targetLayer}` : `Z=${targetZ}mm`;
  return {
    success: true,
    gcode: lines.join('\n'),
    injectedIndex,
    description: `Injected ${pauseType} at ${locationLabel}`
  };
}

/**
 * Removes a pause command (and any adjacent Quick Tweaker / COLOR_CHANGE marker lines).
 */
export function removePauseFromGcode(gcodeString, lineIndex) {
  if (typeof gcodeString !== 'string' || !gcodeString) return gcodeString;
  const lines = gcodeString.split(/\r?\n/);
  if (lineIndex < 0 || lineIndex >= lines.length) return gcodeString;

  const isMarker = (idx) => {
    if (idx < 0 || idx >= lines.length) return false;
    const t = lines[idx].trim().toUpperCase();
    return (
      t.includes('INJECTED BY INFINITY LAYERS QUICK TWEAKER') ||
      t.startsWith(';COLOR_CHANGE')
    );
  };

  let start = lineIndex;
  let end = lineIndex;
  while (start > 0 && isMarker(start - 1)) start--;
  while (end + 1 < lines.length && isMarker(end + 1)) end++;

  lines.splice(start, end - start + 1);
  return lines.join('\n');
}
