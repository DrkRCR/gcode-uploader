// Parser and Helper for Marlin Bed Mesh Leveling (M420 V / G29)

const MESH_HEADER_RE = /\b(Bilinear Leveling Grid|Mesh Bed Leveling|Bed Topography Report|Bed Leveling Grid|Subdivided with bicubic interpolation)\b/i;

// Real bed probe deviations are typically within ±0.5–2mm. Anything beyond ±10mm
// is a parsing artifact (e.g., M114 positions, temperatures, or steps/mm).
export const MAX_VALID_MESH_ABS_MM = 10;

function stripLogPrefix(line) {
  let s = String(line ?? '').trim();
  if (!s) return '';
  // Ignore outgoing commands and dashboard status banners
  if (s.startsWith('>') || s.startsWith('---')) return null;
  if (s.startsWith('<')) s = s.slice(1).trim();
  s = s.replace(/^Recv:\s*/i, '').trim();
  return s;
}

function parseGridRow(line) {
  if (!line) return null;
  // Reject firmware status, echo, position (X:/Y:/Z:), temp (T:/B:), or command lines
  if (/[A-Za-z:]/.test(line)) return null;
  // Reject UBL coordinate headers like "(  0,220)   (220,220)"
  if (/\(\s*\d+\s*,\s*\d+\s*\)/.test(line)) return null;

  // Strip optional UBL row prefix like "4 |" and unwrap brackets/commas
  let cleaned = line.replace(/^\d+\s*\|\s*/, '').trim();
  cleaned = cleaned.replace(/[[\],]/g, ' ').trim();

  const tokens = cleaned.split(/\s+/).filter(Boolean);
  if (tokens.length < 2) return null;

  const isFloat = (t) => /^[-+]?\d+\.\d+$/.test(t);
  const floatTokens = tokens.filter(isFloat);
  if (floatTokens.length < 2) return null;

  // Only allow at most one non-float token, and it must be a leading integer row index
  const nonFloatTokens = tokens.filter((t) => !isFloat(t));
  if (nonFloatTokens.length > 1) return null;
  if (nonFloatTokens.length === 1) {
    if (!/^\d+$/.test(nonFloatTokens[0]) || tokens[0] !== nonFloatTokens[0]) {
      return null;
    }
  }

  const values = floatTokens.map((n) => parseFloat(n));
  if (values.some((v) => !Number.isFinite(v))) return null;
  return values;
}

/**
 * Sanity-check a parsed or cached bed mesh object.
 * Rejects malformed grids or physically implausible deviations (e.g. > ±10mm).
 */
export function isValidBedMesh(mesh) {
  if (!mesh || !Array.isArray(mesh.grid) || mesh.grid.length < 2) return false;
  const cols = mesh.grid[0]?.length ?? 0;
  if (cols < 2) return false;

  for (const row of mesh.grid) {
    if (!Array.isArray(row) || row.length !== cols) return false;
    for (const val of row) {
      if (typeof val !== 'number' || !Number.isFinite(val)) return false;
      if (Math.abs(val) > MAX_VALID_MESH_ABS_MM) return false;
    }
  }

  if (typeof mesh.min !== 'number' || !Number.isFinite(mesh.min) || Math.abs(mesh.min) > MAX_VALID_MESH_ABS_MM) return false;
  if (typeof mesh.max !== 'number' || !Number.isFinite(mesh.max) || Math.abs(mesh.max) > MAX_VALID_MESH_ABS_MM) return false;
  if (typeof mesh.range !== 'number' || !Number.isFinite(mesh.range) || mesh.range < 0 || mesh.range > MAX_VALID_MESH_ABS_MM * 2) return false;

  return true;
}

/**
 * Parses terminal lines for bed mesh leveling matrix.
 * Requires an explicit Marlin mesh report header so unrelated terminal output
 * (M114 positions, M92/M203 settings, temperatures, etc.) is never treated as a mesh.
 * @param {Array<string>} terminalLogs - Array of recent terminal log lines
 * @returns {Object|null} { type, grid, rows, cols, min, max, range, avg, corners, timestamp }
 */
export function parseBedMeshFromLogs(terminalLogs) {
  if (!Array.isArray(terminalLogs) || terminalLogs.length === 0) return null;

  // Search backwards for the latest explicit Marlin mesh header
  let headerIndex = -1;
  let type = '';

  for (let i = terminalLogs.length - 1; i >= 0; i--) {
    const line = stripLogPrefix(terminalLogs[i]);
    if (!line) continue;
    const match = line.match(MESH_HEADER_RE);
    if (match) {
      headerIndex = i;
      type = match[1];
      break;
    }
  }

  if (headerIndex === -1) return null;

  const gridLines = [];
  let expectedCols = 0;

  for (let i = headerIndex + 1; i < Math.min(headerIndex + 40, terminalLogs.length); i++) {
    const line = stripLogPrefix(terminalLogs[i]);
    if (line === null) {
      if (gridLines.length > 0) break;
      continue;
    }
    if (!line) {
      if (gridLines.length > 0) break;
      continue;
    }

    // Abort scanning before rows start if the response already ended
    if (gridLines.length === 0 && (/^ok\b/i.test(line) || /^error:/i.test(line))) {
      return null;
    }

    const row = parseGridRow(line);
    if (row) {
      if (expectedCols === 0) {
        expectedCols = row.length;
      } else if (row.length !== expectedCols) {
        // Column count changed — we've hit the end of the grid
        break;
      }
      gridLines.push(row);
    } else if (gridLines.length > 0) {
      // First non-row line after collecting rows ends the grid
      break;
    }
  }

  if (gridLines.length < 2 || expectedCols < 2) return null;

  const rows = gridLines.length;
  const cols = expectedCols;

  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  let count = 0;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const val = gridLines[r][c];
      if (!Number.isFinite(val)) return null;
      if (val < min) min = val;
      if (val > max) max = val;
      sum += val;
      count++;
    }
  }

  const range = count > 0 ? Number((max - min).toFixed(3)) : 0;
  const avg = count > 0 ? Number((sum / count).toFixed(3)) : 0;

  // Extract the 4 bed corners (assuming standard grid orientation)
  // [0][0] = Back-Left or Front-Left
  const cFL = gridLines[rows - 1]?.[0] ?? 0;
  const cFR = gridLines[rows - 1]?.[cols - 1] ?? 0;
  const cBL = gridLines[0]?.[0] ?? 0;
  const cBR = gridLines[0]?.[cols - 1] ?? 0;

  const mesh = {
    type,
    grid: gridLines,
    rows,
    cols,
    min: Number(min.toFixed(3)),
    max: Number(max.toFixed(3)),
    range,
    avg,
    corners: {
      frontLeft: cFL,
      frontRight: cFR,
      backLeft: cBL,
      backRight: cBR
    },
    timestamp: Date.now()
  };

  return isValidBedMesh(mesh) ? mesh : null;
}

/**
 * Generate a demo mesh for testing and visualization
 */
export function getDemoBedMesh() {
  return {
    grid: [
      [ 0.045,  0.020, -0.015, -0.040 ],
      [ 0.030,  0.005, -0.010, -0.025 ],
      [ 0.015, -0.005, -0.020, -0.035 ],
      [-0.010, -0.025, -0.045, -0.060 ]
    ],
    rows: 4,
    cols: 4,
    min: -0.060,
    max: 0.045,
    range: 0.105,
    avg: -0.012,
    corners: {
      frontLeft: -0.010,
      frontRight: -0.060,
      backLeft: 0.045,
      backRight: -0.040
    },
    timestamp: Date.now()
  };
}
