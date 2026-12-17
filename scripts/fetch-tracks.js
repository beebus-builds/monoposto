// Fetches real F1 circuit geometry from OpenStreetMap (Overpass API)
// and bakes it into public/tracks.json for the game.
//
// Data (c) OpenStreetMap contributors, ODbL — https://www.openstreetmap.org/copyright
//
// Usage: node scripts/fetch-tracks.js [--force]
//   Merges with existing public/tracks.json by default (keeps successful OSM tracks).
const fs = require('fs');
const path = require('path');

// overpass-api.de family first (same data, three hostnames spread the load).
// kumi.systems & private.coffee have had broken osm3s replicas (empty/error
// responses) — kept as last resorts in case they recover.
const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter',
  'https://z.overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

// 2026 F1 calendar (Bahrain & Saudi cancelled; Bahrain GP runs at Sepang; Madrid = Madring)
const CIRCUITS = [
  { id: 'albertpark', gp: 'Australian GP', flag: '🇦🇺', name: 'Albert Park', keywords: 'albert park', lat: -37.849, lon: 144.968, d: 0.035, theme: { grass: 0x4a9e4f, sky: 0x87ceeb, decor: 'trees' } },
  { id: 'shanghai', gp: 'Chinese GP', flag: '🇨🇳', name: 'Shanghai International Circuit', keywords: 'shanghai', lat: 31.338, lon: 121.22, d: 0.04, theme: { grass: 0x5aa552, sky: 0x9ad0ec, decor: 'trees' } },
  { id: 'suzuka', gp: 'Japanese GP', flag: '🇯🇵', name: 'Suzuka', keywords: 'suzuka', lat: 34.843, lon: 136.541, d: 0.045, theme: { grass: 0x3e8e41, sky: 0x8ecae6, decor: 'trees' } },
  { id: 'miami', gp: 'Miami GP', flag: '🇺🇸', name: 'Miami International Autodrome', keywords: 'miami', lat: 25.958, lon: -80.239, d: 0.035, theme: { grass: 0x6aa84f, sky: 0x7ec8e3, decor: 'urban' } },
  { id: 'montreal', gp: 'Canadian GP', flag: '🇨🇦', name: 'Circuit Gilles Villeneuve', keywords: 'gilles|vileneuve', lat: 45.5, lon: -73.522, d: 0.03, theme: { grass: 0x4f9d4f, sky: 0x87ceeb, decor: 'trees' } },
  { id: 'monaco', gp: 'Monaco GP', flag: '🇲🇨', name: 'Circuit de Monaco', keywords: 'monaco|monte carlo', lat: 43.734, lon: 7.4205, d: 0.022, theme: { grass: 0x4a9e4f, sky: 0x74c0e8, decor: 'urban' } },
  { id: 'barcelona', gp: 'Spanish GP', flag: '🇪🇸', name: 'Circuit de Barcelona-Catalunya', keywords: 'catalunya|barcelona', lat: 41.57, lon: 2.2611, d: 0.035, theme: { grass: 0x9a8f4e, sky: 0x87ceeb, decor: 'desert' } },
  { id: 'redbullring', gp: 'Austrian GP', flag: '🇦🇹', name: 'Red Bull Ring', keywords: 'red bull ring|spielberg', lat: 47.2205, lon: 14.764, d: 0.035, theme: { grass: 0x3f8f3f, sky: 0x86c4ee, decor: 'trees' } },
  { id: 'silverstone', gp: 'British GP', flag: '🇬🇧', name: 'Silverstone', keywords: 'silverstone', lat: 52.0786, lon: -1.0169, d: 0.045, theme: { grass: 0x57a05a, sky: 0x9db8d2, decor: 'trees' } },
  { id: 'spa', gp: 'Belgian GP', flag: '🇧🇪', name: 'Spa-Francorchamps', keywords: 'spa-francorchamps|francorchamps', lat: 50.4515, lon: 5.9714, d: 0.06, theme: { grass: 0x357a38, sky: 0x8ab4d8, decor: 'trees' } },
  { id: 'hungaroring', gp: 'Hungarian GP', flag: '🇭🇺', name: 'Hungaroring', keywords: 'hungaroring', lat: 47.5789, lon: 19.2486, d: 0.03, theme: { grass: 0x5c9e4a, sky: 0x87ceeb, decor: 'trees' } },
  { id: 'zandvoort', gp: 'Dutch GP', flag: '🇳🇱', name: 'Zandvoort', keywords: 'zandvoort', lat: 52.3564, lon: 4.5434, d: 0.03, theme: { grass: 0x7a9e52, sky: 0x8fb8de, decor: 'dunes' } },
  { id: 'monza', gp: 'Italian GP', flag: '🇮🇹', name: 'Monza', keywords: 'monza', lat: 45.6156, lon: 9.2811, d: 0.045, theme: { grass: 0x47934a, sky: 0x87ceeb, decor: 'trees' } },
  { id: 'madring', gp: 'Madrid GP', flag: '🇪🇸', name: 'Madring', keywords: 'madring', lat: 40.4674, lon: -3.6556, d: 0.03, theme: { grass: 0x9a8f4e, sky: 0x87ceeb, decor: 'urban' }, handDrawn: true },
  { id: 'baku', gp: 'Azerbaijan GP', flag: '🇦🇿', name: 'Baku City Circuit', keywords: 'baku', lat: 40.3725, lon: 49.853, d: 0.035, theme: { grass: 0x6f9a4e, sky: 0x8cc0e8, decor: 'urban' } },
  { id: 'sepang', gp: 'Bahrain GP (at Sepang)', flag: '🇲🇾', name: 'Sepang International Circuit', keywords: 'sepang', lat: 2.7608, lon: 101.738, d: 0.04, theme: { grass: 0x3fa34d, sky: 0x8fd0f0, decor: 'trees' } },
  { id: 'marinabay', gp: 'Singapore GP', flag: '🇸🇬', name: 'Marina Bay Street Circuit', keywords: 'marina bay|singapore', lat: 1.2914, lon: 103.864, d: 0.03, theme: { grass: 0x4a9e4f, sky: 0x2c3e65, decor: 'urban', night: true } },
  { id: 'cota', gp: 'United States GP', flag: '🇺🇸', name: 'Circuit of the Americas', keywords: 'circuit of the Americas|americas', lat: 30.1327, lon: -97.6396, d: 0.04, theme: { grass: 0x9a8a55, sky: 0x87ceeb, decor: 'desert' } },
  { id: 'mexicocity', gp: 'Mexico City GP', flag: '🇲🇽', name: 'Autódromo Hermanos Rodríguez', keywords: 'hermanos', lat: 19.4042, lon: -99.0903, d: 0.035, theme: { grass: 0x6f9a4e, sky: 0x7fb2e5, decor: 'urban' } },
  { id: 'interlagos', gp: 'São Paulo GP', flag: '🇧🇷', name: 'Autódromo José Carlos Pace', keywords: 'jose carlos pace|interlagos', lat: -23.7034, lon: -46.6992, d: 0.035, theme: { grass: 0x3fa04a, sky: 0x82c8f0, decor: 'trees' } },
  { id: 'lasvegas', gp: 'Las Vegas GP', flag: '🇺🇸', name: 'Las Vegas Strip Circuit', keywords: 'las vegas|vegas', lat: 36.1163, lon: -115.1713, d: 0.045, theme: { grass: 0x8a7d4a, sky: 0x1c2a4a, decor: 'urban', night: true } },
  { id: 'lusail', gp: 'Qatar GP', flag: '🇶🇦', name: 'Lusail International Circuit', keywords: 'lusail', lat: 25.4314, lon: 51.4512, d: 0.035, theme: { grass: 0x9a8f5a, sky: 0x87ceeb, decor: 'desert' } },
  { id: 'yasmarina', gp: 'Abu Dhabi GP', flag: '🇦🇪', name: 'Yas Marina Circuit', keywords: 'yas', lat: 24.4672, lon: 54.4974, d: 0.035, theme: { grass: 0x8f9a5a, sky: 0x8ec7e8, decor: 'dunes' } },
];

// Hand-drawn fallback layouts (approximations, meters) used when OSM has no data.
const HAND_DRAWN = {
  madring: [
    [0, 0], [500, -40], [900, -160], [1150, -400], [1100, -700], [850, -850],
    [500, -820], [250, -900], [-100, -950], [-450, -850], [-600, -600],
    [-550, -350], [-650, -150], [-450, 20], [-150, 60],
  ],
  // Albert Park: no highway=raceway ways in OSM (verified 2026-12-17).
  // Long start straight, tight east-end complex, lake-side sweepers, chicane.
  // Point order starts mid-straight so the grid/gantry sit on the straight.
  albertpark: [
    [-600, 110], [420, 50], [900, 170], [1180, 470],
    [1020, 800], [640, 990], [150, 1040], [-330, 980],
    [-540, 820], [-720, 880], [-900, 720], [-1120, 560],
    [-1230, 340], [-1050, 150],
  ],
};

const SAMPLE_SPACING = 5; // meters between centerline samples
const FORCE = process.argv.includes('--force');

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function overpass(query) {
  let lastErr;
  for (let attempt = 0; attempt < ENDPOINTS.length * 2; attempt++) {
    const ep = ENDPOINTS[attempt % ENDPOINTS.length];
    try {
      const res = await fetch(ep, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'monoposto-racing-game/1.0 (personal hobby project)' },
        body: 'data=' + encodeURIComponent(query),
      });
      const text = await res.text();
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const trimmed = text.trimStart();
      if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) {
        throw new Error(`non-JSON response: ${text.slice(0, 80).replace(/\s+/g, ' ')}`);
      }
      return JSON.parse(text);
    } catch (e) {
      lastErr = e;
      // exponential backoff: overpass-api.de returns 502 "at capacity" and asks for it
      const backoff = Math.min(90000, 6000 * 2 ** attempt);
      console.log(`    (retry on ${ep.split('/')[2]} in ${Math.round(backoff / 1000)}s: ${e.message.slice(0, 60)})`);
      await sleep(backoff);
    }
  }
  throw lastErr;
}

// Two queries per circuit: named match first, then any raceway in the bbox.
// Named-only is not enough: some circuits are mapped in a local script (Suzuka:
// romaji regex only hits a neighbouring karting track) or split across ways
// where just one carries the name (Miami). The broad query is only fired when
// the named set fails to stitch a plausible loop.
async function fetchCircuitWaySets(c) {
  const { lat, lon, d, keywords } = c;
  const bb = `${lat - d},${lon - d},${lat + d},${lon + d}`;
  const run = async (q) => {
    const data = await overpass(q);
    return data.elements.filter(e => e.geometry && e.geometry.length > 1);
  };
  const named = await run(`[out:json][timeout:90];way["highway"="raceway"]["name"~"${keywords}",i](${bb});out geom;`);
  const fetchAny = () => run(`[out:json][timeout:90];way["highway"="raceway"](${bb});out geom;`);
  return { named, fetchAny };
}

// ------------------------------------------------------------
// Stitch raceway ways into a single closed loop.
// 1) build edge graph from way geometries
// 2) iteratively prune degree-1 nodes (kills pit lanes & spurs)
// 3) walk remaining edges, preferring straightest continuation
//    and one-way direction; keep the longest closed loop
// ------------------------------------------------------------
function stitchWays(ways) {
  const key = (n) => `${n.lat.toFixed(6)},${n.lon.toFixed(6)}`;
  const edges = [];                 // {a, b, oneway}
  const adj = new Map();            // node -> [edgeIdx]
  const push = (m, k, v) => { if (!m.has(k)) m.set(k, []); m.get(k).push(v); };

  for (const w of ways) {
    const g = w.geometry;
    const oneway = !!(w.tags && (w.tags.oneway === 'yes' || w.tags.oneway === '1' || w.tags.junction === 'roundabout'));
    for (let i = 0; i < g.length - 1; i++) {
      const a = key(g[i]), b = key(g[i + 1]);
      const ei = edges.length;
      edges.push({ a, b, oneway });
      push(adj, a, ei);
      push(adj, b, ei);
    }
  }

  // prune degree-1 edges iteratively
  const removed = new Set();
  let changed = true;
  while (changed) {
    changed = false;
    const deg = new Map();
    for (let ei = 0; ei < edges.length; ei++) {
      if (removed.has(ei)) continue;
      const { a, b } = edges[ei];
      deg.set(a, (deg.get(a) || 0) + 1);
      deg.set(b, (deg.get(b) || 0) + 1);
    }
    for (let ei = 0; ei < edges.length; ei++) {
      if (removed.has(ei)) continue;
      const { a, b } = edges[ei];
      if ((deg.get(a) || 0) === 1 || (deg.get(b) || 0) === 1) {
        removed.add(ei);
        changed = true;
      }
    }
  }

  const remaining = [];
  for (let ei = 0; ei < edges.length; ei++) if (!removed.has(ei)) remaining.push(ei);
  if (remaining.length < 60) return null;

  const radj = new Map();
  for (const ei of remaining) {
    const { a, b } = edges[ei];
    push(radj, a, ei);
    push(radj, b, ei);
  }

  const toXY = (k) => { const [la, lo] = k.split(',').map(Number); return [lo, -la]; };
  const sub = (p, q) => [p[0] - q[0], p[1] - q[1]];
  const norm = (v) => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
  const ang = (u, v) => Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1])));

  let bestLoop = null;

  const tryWalk = (startEi) => {
    const used = new Set();
    const nodes = [];
    const e0 = edges[startEi];
    let cur = e0.a;
    nodes.push(cur);
    used.add(startEi);
    cur = e0.b;
    nodes.push(cur);
    let prevDir = norm(sub(toXY(cur), toXY(e0.a)));
    let guard = 0;
    while (guard++ < 60000) {
      const cands = (radj.get(cur) || []).filter(x => !used.has(x));
      if (cands.length === 0) break;
      // prefer a one-way edge continuing in its stored direction
      let pick = -1;
      for (const x of cands) {
        const ed = edges[x];
        if (ed.oneway && ed.a === cur) { pick = x; break; }
      }
      if (pick === -1) {
        let bestA = Infinity;
        for (const x of cands) {
          const ed = edges[x];
          const to = ed.a === cur ? ed.b : ed.a;
          const d = norm(sub(toXY(to), toXY(cur)));
          const a2 = ang(prevDir, d);
          if (a2 < bestA) { bestA = a2; pick = x; }
        }
      }
      used.add(pick);
      const ed = edges[pick];
      const to = ed.a === cur ? ed.b : ed.a;
      prevDir = norm(sub(toXY(to), toXY(cur)));
      cur = to;
      nodes.push(cur);
      if (cur === nodes[0]) break;
    }
    if (cur === nodes[0] && nodes.length > (bestLoop ? bestLoop.length : 60)) {
      bestLoop = nodes;
    }
  };

  const step = Math.max(1, Math.floor(remaining.length / 200));
  for (let i = 0; i < remaining.length; i += step) tryWalk(remaining[i]);

  if (!bestLoop) return null;
  const pts = [];
  for (const k of bestLoop) {
    if (pts.length === 0 || pts[pts.length - 1] !== k) pts.push(k);
  }
  if (pts.length > 2 && pts[0] === pts[pts.length - 1]) pts.pop();
  return pts;
}

function metersFromKeys(loopKeys, lat0, lon0) {
  const kx = 111320 * Math.cos(lat0 * Math.PI / 180);
  const kz = 110540;
  return loopKeys.map(k => {
    const [la, lo] = k.split(',').map(Number);
    return [(lo - lon0) * kx, (lat0 - la) * kz];
  });
}

function resample(loopMeters, spacing) {
  const pts = loopMeters.slice();
  pts.push(loopMeters[0]);
  let total = 0;
  const segs = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const d = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    segs.push(d);
    total += d;
  }
  const n = Math.max(60, Math.round(total / spacing));
  const out = [];
  let segI = 0, acc = 0;
  const stepLen = total / n;
  for (let i = 0; i < n; i++) {
    const target = i * stepLen;
    while (segI < segs.length - 1 && acc + segs[segI] < target) { acc += segs[segI]; segI++; }
    const t = segs[segI] > 0 ? (target - acc) / segs[segI] : 0;
    out.push([
      pts[segI][0] + (pts[segI + 1][0] - pts[segI][0]) * t,
      pts[segI][1] + (pts[segI + 1][1] - pts[segI][1]) * t,
    ]);
  }
  return { points: out, length: total };
}

function smooth(points, iterations = 2) {
  let pts = points;
  for (let it = 0; it < iterations; it++) {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[(i - 1 + pts.length) % pts.length];
      const b = pts[i];
      const c = pts[(i + 1) % pts.length];
      out.push([(a[0] + 2 * b[0] + c[0]) / 4, (a[1] + 2 * b[1] + c[1]) / 4]);
    }
    pts = out;
  }
  return pts;
}

function centerAndRound(points) {
  let cx = 0, cz = 0;
  for (const [x, z] of points) { cx += x; cz += z; }
  cx /= points.length; cz /= points.length;
  return points.map(([x, z]) => [Math.round((x - cx) * 10) / 10, Math.round((z - cz) * 10) / 10]);
}

// Build a game-ready track entry from a hand-drawn control-point loop
function buildHandDrawn(c) {
  const r = resample(HAND_DRAWN[c.id].map(([x, z]) => [x, z]), SAMPLE_SPACING);
  return {
    id: c.id, gp: c.gp, flag: c.flag, name: c.name,
    lengthM: Math.round(r.length),
    theme: c.theme,
    source: 'hand-drawn (approximation)',
    points: centerAndRound(smooth(r.points)),
  };
}

(async () => {
  const dest = path.join(__dirname, '..', 'public', 'tracks.json');

  // merge with the previous file: OSM tracks are kept as-is; hand-drawn tracks
  // are retried against OSM every run but never lost if the fetch fails again
  const kept = new Map();
  if (!FORCE) {
    try {
      const prev = JSON.parse(fs.readFileSync(dest, 'utf8'));
      for (const t of prev.tracks || []) kept.set(t.id, t);
      if (kept.size) console.log(`Previous file has ${kept.size} track(s): ${[...kept.keys()].join(', ')}`);
    } catch { /* no previous file */ }
  }

  const tracks = [];
  // Seed the output with everything from the previous file up front: an
  // interrupted run must never lose tracks it hasn't reached yet. OSM entries
  // are final; hand-drawn ones stay as fallback while we retry OSM for them.
  for (const c of CIRCUITS) {
    const prev = kept.get(c.id);
    if (prev) tracks.push(prev);
  }
  const replaceTrack = (t) => {
    const i = tracks.findIndex(x => x.id === t.id);
    if (i >= 0) tracks[i] = t; else tracks.push(t);
  };
  const failed = [];

  // Write incrementally after every circuit so an interrupted run keeps its progress
  const writeOut = () => {
    const out = {
      version: 1,
      generated: new Date().toISOString(),
      attribution: 'Track geometry (c) OpenStreetMap contributors, ODbL — https://www.openstreetmap.org/copyright',
      tracks,
    };
    fs.writeFileSync(dest, JSON.stringify(out));
  };

  for (const c of CIRCUITS) {
    const prev = kept.get(c.id);
    if (prev && prev.source && prev.source.startsWith('osm')) {
      console.log(`${c.flag} ${c.name}… kept from previous run (${prev.lengthM} m)`);
      continue;
    }
    process.stdout.write(`${c.flag} ${c.name}… `);
    try {
      if (c.handDrawn && HAND_DRAWN[c.id]) {
        const t = buildHandDrawn(c);
        replaceTrack(t);
        console.log(`OK  ${t.points.length} pts, ${t.lengthM} m  [${t.source}]`);
        writeOut();
        continue;
      }

      // stitch the named way set first; if it doesn't yield a plausible loop,
      // retry with every raceway way in the bbox (handles local-script names
      // and circuits where only one segment carries the name)
      const tryWays = (ways, label) => {
        if (!ways.length) return null;
        const loopKeys = stitchWays(ways);
        if (!loopKeys) return null;
        const r = resample(metersFromKeys(loopKeys, c.lat, c.lon), SAMPLE_SPACING);
        if (r.length < 1500) return null;
        process.stdout.write(`(${label}: ${ways.length} ways, ${Math.round(r.length)} m) `);
        return {
          id: c.id, gp: c.gp, flag: c.flag, name: c.name,
          lengthM: Math.round(r.length),
          theme: c.theme,
          source: 'osm',
          points: centerAndRound(smooth(r.points)),
        };
      };
      const { named, fetchAny } = await fetchCircuitWaySets(c);
      let t = tryWays(named, 'named');
      if (!t) {
        const any = await fetchAny();
        if (!named.length && !any.length) throw new Error('no raceway ways found in OSM');
        t = tryWays(any, 'any-raceway');
        if (!t) throw new Error('could not stitch a plausible loop (>= 1500 m)');
      }
      replaceTrack(t);
      console.log(`OK  ${t.points.length} pts  [osm]`);
      writeOut();
    } catch (err) {
      // OSM missing or unreachable: a seeded hand-drawn entry (if any) stays;
      // otherwise build one now so the circuit is never dropped from the game
      const hasHandPrev = prev && prev.source && prev.source.startsWith('hand');
      if (!hasHandPrev && HAND_DRAWN[c.id]) {
        const t = buildHandDrawn(c);
        replaceTrack(t);
        console.log(`FAILED (${err.message}) — using hand-drawn fallback (${t.lengthM} m)`);
        writeOut();
      } else if (!hasHandPrev) {
        console.log(`FAILED: ${err.message}`);
        failed.push({ id: c.id, name: c.name, error: err.message });
      } else {
        console.log(`FAILED (${err.message}) — keeping hand-drawn entry (${prev.lengthM} m)`);
      }
    }
    await sleep(4000); // be polite to Overpass
  }

  writeOut();
  console.log(`\nWrote ${tracks.length}/${CIRCUITS.length} tracks to ${dest}`);
  if (failed.length) console.log('Failed:', failed.map(f => `${f.id} (${f.error})`).join(', '));
})().catch(e => { console.error(e); process.exit(1); });