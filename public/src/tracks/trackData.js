// ============================================================
// Track model — pure JS (no THREE) so tracks + AI can be
// validated headlessly in Node.
//
// A Track is built from a closed loop of [x, z] (or [x, z, y])
// points and contains everything the game needs:
//  - centerline samples, tangents, sides, curvature
//  - AI speed profile (corner limits + brake/accel feasibility)
//  - racing line lateral offsets
//  - checkpoints, sectors, grid slots
//  - pit lane geometry + pit box
//  - minimap normalization data
// ============================================================

export const ROAD_HALF = 7;          // meters, half road width
export const SPACING = 5;            // target meters between samples
export const PIT_OFFSET = ROAD_HALF + 5.4;   // pit lane centerline lateral offset (left side)
export const PIT_LIMIT = 16.7;       // m/s (~60 km/h)
export const CP_RADIUS = 26;

// uniform Catmull-Rom through p0..p3 at parameter t (component-wise)
function cr(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

export function wrapAngle(a) {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

/**
 * Build a Track from raw track data { id, points: [[x,z] | [x,z,y]], ... }.
 */
export function buildTrack(data) {
  const pts = data.points.map(p => ({ x: p[0], z: p[1], y: p[2] || 0 }));
  const nCtrl = pts.length;

  // --- resample through a closed Catmull-Rom at ~SPACING meters
  // estimate perimeter
  let perim = 0;
  for (let i = 0; i < nCtrl; i++) {
    const a = pts[i], b = pts[(i + 1) % nCtrl];
    perim += Math.hypot(b.x - a.x, b.z - a.z);
  }
  const N = clamp(Math.round(perim / SPACING), 200, 3000);
  const points = [];
  for (let i = 0; i < N; i++) {
    const g = (i * nCtrl) / N;             // global control-point coordinate
    const seg = Math.floor(g);
    const t = g - seg;
    const p0 = pts[(seg - 1 + nCtrl) % nCtrl];
    const p1 = pts[seg % nCtrl];
    const p2 = pts[(seg + 1) % nCtrl];
    const p3 = pts[(seg + 2) % nCtrl];
    points.push({
      x: cr(p0.x, p1.x, p2.x, p3.x, t),
      z: cr(p0.z, p1.z, p2.z, p3.z, t),
      y: cr(p0.y, p1.y, p2.y, p3.y, t),
    });
  }

  // --- tangents / sides
  const tangents = [], sides = [];
  for (let i = 0; i < N; i++) {
    const a = points[(i - 1 + N) % N];
    const b = points[(i + 1) % N];
    let tx = b.x - a.x, tz = b.z - a.z;
    const l = Math.hypot(tx, tz) || 1;
    tx /= l; tz /= l;
    tangents.push({ x: tx, z: tz });
    sides.push({ x: tz, z: -tx });         // +side = right of travel direction
  }

  // --- signed curvature (positive = turning right), lightly smoothed
  const ds = perim / N;
  let curvRaw = new Array(N);
  for (let i = 0; i < N; i++) {
    const t1 = tangents[(i - 2 + N) % N];
    const t2 = tangents[(i + 2) % N];
    curvRaw[i] = (t1.z * t2.x - t1.x * t2.z) / (4 * ds);
  }
  const smoothWin = (arr, win) => {
    const out = new Array(arr.length);
    for (let i = 0; i < arr.length; i++) {
      let s = 0;
      for (let o = -win; o <= win; o++) s += arr[(i + o + arr.length) % arr.length];
      out[i] = s / (2 * win + 1);
    }
    return out;
  };
  const curvature = smoothWin(curvRaw, 4);
  const curvatureSmooth = smoothWin(curvature, 10);   // for racing line

  // --- AI speed profile
  // lateral grip with downforce: aLat(v) = g * (mu0 + muDF * v²/(v²+900)).
  // Slightly conservative vs. the car's true limit so brake points stay makeable.
  const aLatAt = (v) => 9.81 * (1.32 + 1.12 * (v * v) / (v * v + 900));
  // Tyre-limited braking is ~12-20 m/s² depending on speed/aero — the profile
  // must stay achievable or AI brake-points arrive too late and hit barriers.
  const A_BRAKE = 18.5;
  const aAccAt = (v) => Math.min(9.2, 640000 / (800 * Math.max(v, 9))) * 0.92;
  let speedProfile = new Array(N).fill(45);
  for (let iter = 0; iter < 3; iter++) {
    for (let i = 0; i < N; i++) {
      const k = Math.max(Math.abs(curvature[i]), 1e-4);
      speedProfile[i] = Math.min(110, Math.sqrt(aLatAt(speedProfile[i]) / k));
    }
  }
  // backward pass (braking feasibility), twice for wrap-around consistency
  for (let pass = 0; pass < 2; pass++) {
    for (let i = N - 1; i >= 0; i--) {
      const nxt = speedProfile[(i + 1) % N];
      speedProfile[i] = Math.min(speedProfile[i], Math.sqrt(nxt * nxt + 2 * A_BRAKE * ds));
    }
  }
  // forward pass (acceleration feasibility)
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < N; i++) {
      const prv = speedProfile[(i - 1 + N) % N];
      speedProfile[i] = Math.min(speedProfile[i], Math.sqrt(prv * prv + 2 * aAccAt(prv) * ds));
    }
  }

  // --- racing line lateral offsets (+ = right side = inside of right-handers)
  let lineOffset = new Array(N).fill(0);
  for (let i = 0; i < N; i++) {
    const k = Math.abs(curvatureSmooth[i]);
    const amount = k < 0.0006 ? 0 : Math.min(3.4, (k - 0.0006) * 780);
    lineOffset[i] = Math.sign(curvatureSmooth[i]) * amount;
  }
  lineOffset = smoothWin(lineOffset, 16);
  lineOffset = smoothWin(lineOffset, 16);
  for (let i = 0; i < N; i++) lineOffset[i] = clamp(lineOffset[i], -(ROAD_HALF - 1.3), ROAD_HALF - 1.3);

  // --- DRS zones: contiguous fast, near-straight stretches of the lap.
  // A zone is live when the race layer has the car inside it under green.
  const fast = new Array(N);
  for (let i = 0; i < N; i++) {
    fast[i] = speedProfile[i] >= 50 && Math.abs(curvatureSmooth[i]) < 0.0012;
  }
  const drsZones = [];
  if (fast.some(Boolean) && !fast.every(Boolean)) {
    // scan from a non-fast sample so runs straddling index 0 stay whole
    const scanStart = fast.indexOf(false);
    let runStart = -1;
    for (let k = 0; k <= 2 * N; k++) {
      const on = k < 2 * N && fast[(scanStart + k) % N];
      if (on && runStart < 0) runStart = k;
      if (!on && runStart >= 0) {
        const lenM = (k - runStart) * ds;
        if (lenM >= 90) {
          drsZones.push({
            from: (scanStart + runStart) % N,
            to: (scanStart + k - 1) % N,
            len: Math.round(lenM),
          });
        }
        runStart = -1;
      }
    }
  }

  // --- checkpoints (lap validation) + sector boundaries
  const cpCount = clamp(Math.round(perim / 150), 10, 48);
  const checkpoints = [];
  for (let c = 0; c < cpCount; c++) {
    checkpoints.push(points[Math.round((c * N) / cpCount) % N]);
  }
  const sectorCps = [0, Math.floor(cpCount / 3), Math.floor((2 * cpCount) / 3)];

  // --- bounding box
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z; if (p.z > maxZ) maxZ = p.z;
  }
  const bbox = { minX, maxX, minZ, maxZ, cx: (minX + maxX) / 2, cz: (minZ + maxZ) / 2, w: maxX - minX, h: maxZ - minZ };

  // --- pit lane (left side, around the start/finish straight)
  // The lane spline includes an approach stretch on the centerline before
  // the entry so AI (and players) can brake from full speed in a straight line.
  const APPROACH = Math.round(350 / ds);               // ~350 m of straight-line approach
  const entryIdx = (N - Math.round(190 / ds)) % N;    // ~190 m before the line
  const exitIdx = Math.round(130 / ds) % N;           // ~130 m after the line
  const boxIdx = (N - Math.round(95 / ds)) % N;       // pit box ~95 m before the line
  const pitZone = [];                                  // sample indices of the actual lane
  const pitMask = new Uint8Array(N);
  {
    let i = entryIdx;
    while (true) {
      pitZone.push(i);
      pitMask[i] = 1;
      if (i === exitIdx) break;
      i = (i + 1) % N;
      if (pitZone.length > N) break;
    }
  }
  // extended spline: approach samples (offset 0) + lane samples (ramped offset)
  const laneStart = (entryIdx - APPROACH + N) % N;
  const laneSamples = [];
  {
    let i = laneStart;
    const total = pitZone.length + APPROACH;
    for (let j = 0; j < total; j++) {
      laneSamples.push(i);
      i = (i + 1) % N;
    }
  }
  const laneRampLen = Math.max(4, Math.round(pitZone.length * 0.16));
  // The approach follows the RACING LINE (not the centerline — cars arrive
  // apex-side), then the lane ramps over to the pit lane offset and back.
  const entryLineOff = lineOffset[entryIdx];
  const exitLineOff = lineOffset[exitIdx];
  const pitLane = laneSamples.map((idx, j) => {
    const lj = j - APPROACH;                            // <0 = approach
    let off;
    if (lj < 0) {
      off = lineOffset[idx];
    } else {
      const rampIn = clamp(lj / laneRampLen, 0, 1);
      const rampOut = clamp((pitZone.length - 1 - lj) / laneRampLen, 0, 1);
      off = rampIn <= rampOut
        ? entryLineOff + (-PIT_OFFSET - entryLineOff) * rampIn
        : -PIT_OFFSET + (exitLineOff + PIT_OFFSET) * (1 - rampOut);
    }
    const p = points[idx], s = sides[idx];
    return { x: p.x + s.x * off, z: p.z + s.z * off, y: p.y, idx };
  });
  // cumulative distance along the lane spline (for braking curves)
  const laneDist = new Array(pitLane.length);
  laneDist[0] = 0;
  for (let j = 1; j < pitLane.length; j++) {
    laneDist[j] = laneDist[j - 1] + Math.hypot(pitLane[j].x - pitLane[j - 1].x, pitLane[j].z - pitLane[j - 1].z);
  }
  const laneBoxJ = clamp((boxIdx - laneStart + N) % N, 0, pitLane.length - 1);

  // --- grid slots (20 cars, staggered pairs)
  const gridSlot = (index) => {
    const row = Math.floor(index / 2);
    const col = index % 2;
    const back = 12 + row * 8.5;
    const lateral = col === 0 ? -3.2 : 3.2;
    const p = points[0], t = tangents[0], s = sides[0];
    return {
      x: p.x - t.x * back + s.x * lateral,
      z: p.z - t.z * back + s.z * lateral,
      y: p.y,
      heading: Math.atan2(t.x, t.z),
    };
  };

  // --- minimap normalization
  const mapScale = 1 / Math.max(bbox.w, bbox.h);
  const minimap = {
    scale: mapScale,
    cx: bbox.cx, cz: bbox.cz,
    points: points.filter((_, i) => i % 4 === 0).map(p => ({ x: (p.x - bbox.cx) * mapScale, z: (p.z - bbox.cz) * mapScale })),
    pit: pitLane.filter((_, i) => i % 6 === 0).map(p => ({ x: (p.x - bbox.cx) * mapScale, z: (p.z - bbox.cz) * mapScale })),
  };

  return {
    data, N, ds, length: perim,
    points, tangents, sides,
    curvature, curvatureSmooth,
    speedProfile, lineOffset,
    drsZones,
    checkpoints, cpCount, sectorCps,
    bbox, gridSlot,
    pit: {
      entryIdx, exitIdx, boxIdx, lane: pitLane, zone: pitZone, mask: pitMask,
      limit: PIT_LIMIT, laneDist, laneBoxJ, approach: APPROACH, laneStart,
    },
    minimap,
    hasElevation: points.some(p => Math.abs(p.y) > 0.01),
  };
}

// ------------------------------------------------------------
// Query helpers
// ------------------------------------------------------------

/** Nearest centerline sample to (x, z). Searches ±window around hintIdx. */
export function nearestSample(track, x, z, hintIdx = 0, window = 80) {
  const { points, N } = track;
  let best = hintIdx, bestD = Infinity;
  for (let o = -window; o <= window; o++) {
    const i = (hintIdx + o + N) % N;
    const dx = points[i].x - x, dz = points[i].z - z;
    const d = dx * dx + dz * dz;
    if (d < bestD) { bestD = d; best = i; }
  }
  // if the hinted search failed badly (teleport/wild guess), do a coarse full scan
  if (bestD > 90 * 90) {
    for (let i = 0; i < N; i += 3) {
      const dx = points[i].x - x, dz = points[i].z - z;
      const d = dx * dx + dz * dz;
      if (d < bestD) { bestD = d; best = i; }
    }
  }
  return { idx: best, dist: Math.sqrt(bestD) };
}

/** Full scan (used at spawn / teleport). */
export function nearestSampleFull(track, x, z) {
  return nearestSample(track, x, z, 0, Math.floor(track.N / 2) + 2);
}

/** Signed lateral offset of (x, z) from the centerline at idx (+ = right). */
export function lateralOffsetAt(track, idx, x, z) {
  const p = track.points[idx], s = track.sides[idx];
  return (x - p.x) * s.x + (z - p.z) * s.z;
}

/** Point on the racing line at sample idx with an extra lateral shift. */
export function linePoint(track, idx, extraLateral = 0) {
  const i = ((idx % track.N) + track.N) % track.N;
  const p = track.points[i], s = track.sides[i];
  const off = track.lineOffset[i] + extraLateral;
  return { x: p.x + s.x * off, z: p.z + s.z * off, y: p.y };
}

/** Progress in laps (float) for ordering/standings. */
export function progressOf(lap, idx) {
  return lap + idx / 10000; // idx/N is < 1; fine for ordering at sample resolution
}

/** Is this sample index inside the pit lane zone? */
export function inPitZone(track, idx) {
  return track.pit.mask[((idx % track.N) + track.N) % track.N] === 1;
}

/** Is this sample index inside a DRS zone? (handles wrapped ranges) */
export function drsZoneAt(track, idx) {
  const i = ((idx % track.N) + track.N) % track.N;
  for (const z of track.drsZones) {
    if (z.from <= z.to ? (i >= z.from && i <= z.to) : (i >= z.from || i <= z.to)) return true;
  }
  return false;
}

/** Surface type for a position: 'track' | 'grass' | 'pit'. */
export function surfaceAt(track, idx, latOffset) {
  if (inPitZone(track, idx) && Math.abs(latOffset + PIT_OFFSET) < 4.5) return 'pit';
  return Math.abs(latOffset) > ROAD_HALF + 0.6 ? 'grass' : 'track';
}