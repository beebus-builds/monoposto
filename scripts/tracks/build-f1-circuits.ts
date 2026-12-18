/**
 * Builds Octane Union's shipped real-circuit outlines (track_data.json in public/tracks/f1_*) from the MIT-licensed
 * GeoJSON of F1 circuits by Tomislav Bacinger (https://github.com/bacinger/f1-circuits, pinned commit below).
 *
 * The GeoJSON gives a closed outline (longitude, latitude) of each circuit, with no elevation, width or 3D model.
 * This script projects it to metres, sets the real race direction, resamples it every 5 m and generates what the
 * simulator needs: tangent and curvature, a minimum-curvature racing line, kerbs, run-off and wall distances,
 * corner list, sectors, checkpoints, a 20-slot grid behind the start/finish line, TV cameras and a DRS zone on the
 * longest straight. The circuit is flat (y = 0) and uses the game's procedural stand-in, like the Test Pad.
 *
 *   npx tsx scripts/tracks/build-f1-circuits.ts [--file <f1-circuits.geojson>] [id,id,...]
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "../..");
const OUT_ROOT = path.join(ROOT, "public/tracks");
const SOURCE_URL = "https://raw.githubusercontent.com/bacinger/f1-circuits/fda4a2f74728fa033c81ba8d3b628966a4a095d2/f1-circuits.geojson";
const SOURCE_REPO = "https://github.com/bacinger/f1-circuits";
const SOURCE_LICENSE_URL = "https://github.com/bacinger/f1-circuits/blob/master/LICENSE.md";

const SAMPLE_SPACING_M = 5;
const LAT_PROFILE_OFFSETS = [-12, -8, -5, -2.5, 0, 2.5, 5, 8, 12];
const GRID_SLOTS = 20;
const GRID_SPACING_M = 8;
const GRID_POLE_BACK_M = 6;
const GRID_LATERAL_M = 2.8;
const DEFAULT_WIDTH_M = 14;
const WALL_MAX_M = 19.5;

const DEG = Math.PI / 180;
const round = (n: number, dp = 3): number => {
  const f = 10 ** dp;
  const v = Math.round(n * f) / f;
  return Object.is(v, -0) ? 0 : v;
};

interface CircuitSpec {
  geo: string;
  id: string;
  shortName: string;
  country: string;
  city: string;
  direction: "clockwise" | "anticlockwise";
  widthM?: number;
  type?: "permanent" | "street";
}

/** The circuits to ship, in menu order: the 24 circuits of the F1 calendar, then eight classic Grand Prix venues. */
const CIRCUITS: CircuitSpec[] = [
  { geo: "au-1953", id: "f1_albert_park", shortName: "Melbourne", country: "Australia", city: "Melbourne", direction: "clockwise", widthM: 13, type: "street" },
  { geo: "cn-2004", id: "f1_shanghai", shortName: "Shanghai", country: "China", city: "Shanghai", direction: "clockwise" },
  { geo: "jp-1962", id: "f1_suzuka", shortName: "Suzuka", country: "Japan", city: "Suzuka", direction: "clockwise" },
  { geo: "bh-2002", id: "f1_bahrain", shortName: "Bahrain", country: "Bahrain", city: "Sakhir", direction: "clockwise" },
  { geo: "sa-2021", id: "f1_jeddah", shortName: "Jeddah", country: "Saudi Arabia", city: "Jeddah", direction: "anticlockwise", widthM: 12, type: "street" },
  { geo: "us-2022", id: "f1_miami", shortName: "Miami", country: "United States", city: "Miami", direction: "anticlockwise", widthM: 13 },
  { geo: "ca-1978", id: "f1_montreal", shortName: "Montreal", country: "Canada", city: "Montreal", direction: "clockwise", widthM: 13, type: "street" },
  { geo: "mc-1929", id: "f1_monaco", shortName: "Monaco", country: "Monaco", city: "Monte Carlo", direction: "clockwise", widthM: 12, type: "street" },
  { geo: "es-1991", id: "f1_barcelona", shortName: "Barcelona", country: "Spain", city: "Barcelona", direction: "clockwise" },
  { geo: "at-1969", id: "f1_spielberg", shortName: "Spielberg", country: "Austria", city: "Spielberg", direction: "clockwise" },
  { geo: "gb-1948", id: "f1_silverstone", shortName: "Silverstone", country: "United Kingdom", city: "Silverstone", direction: "clockwise" },
  { geo: "be-1925", id: "f1_spa", shortName: "Spa", country: "Belgium", city: "Spa-Francorchamps", direction: "clockwise" },
  { geo: "hu-1986", id: "f1_hungaroring", shortName: "Budapest", country: "Hungary", city: "Budapest", direction: "clockwise" },
  { geo: "nl-1948", id: "f1_zandvoort", shortName: "Zandvoort", country: "Netherlands", city: "Zandvoort", direction: "clockwise" },
  { geo: "it-1922", id: "f1_monza", shortName: "Monza", country: "Italy", city: "Monza", direction: "clockwise" },
  { geo: "es-2026", id: "f1_madrid", shortName: "Madrid", country: "Spain", city: "Madrid", direction: "clockwise", widthM: 13, type: "street" },
  { geo: "az-2016", id: "f1_baku", shortName: "Baku", country: "Azerbaijan", city: "Baku", direction: "anticlockwise", widthM: 12, type: "street" },
  { geo: "sg-2008", id: "f1_marina_bay", shortName: "Singapore", country: "Singapore", city: "Singapore", direction: "anticlockwise", widthM: 12, type: "street" },
  { geo: "us-2012", id: "f1_cota", shortName: "Austin", country: "United States", city: "Austin", direction: "anticlockwise" },
  { geo: "mx-1962", id: "f1_mexico_city", shortName: "Mexico City", country: "Mexico", city: "Mexico City", direction: "clockwise" },
  { geo: "br-1940", id: "f1_interlagos", shortName: "São Paulo", country: "Brazil", city: "São Paulo", direction: "anticlockwise" },
  { geo: "us-2023", id: "f1_las_vegas", shortName: "Las Vegas", country: "United States", city: "Las Vegas", direction: "anticlockwise", widthM: 12, type: "street" },
  { geo: "qa-2004", id: "f1_lusail", shortName: "Lusail", country: "Qatar", city: "Lusail", direction: "clockwise" },
  { geo: "ae-2009", id: "f1_yas_marina", shortName: "Abu Dhabi", country: "United Arab Emirates", city: "Yas Island", direction: "anticlockwise" },
  { geo: "it-1953", id: "f1_imola", shortName: "Imola", country: "Italy", city: "Imola", direction: "anticlockwise" },
  { geo: "de-1927", id: "f1_nurburgring", shortName: "Nürburgring", country: "Germany", city: "Nürburg", direction: "clockwise" },
  { geo: "fr-1969", id: "f1_paul_ricard", shortName: "Paul Ricard", country: "France", city: "Le Castellet", direction: "clockwise" },
  { geo: "de-1932", id: "f1_hockenheim", shortName: "Hockenheim", country: "Germany", city: "Hockenheim", direction: "clockwise" },
  { geo: "pt-2008", id: "f1_portimao", shortName: "Portimão", country: "Portugal", city: "Portimão", direction: "clockwise" },
  { geo: "it-1914", id: "f1_mugello", shortName: "Mugello", country: "Italy", city: "Scarperia", direction: "clockwise" },
  { geo: "my-1999", id: "f1_sepang", shortName: "Sepang", country: "Malaysia", city: "Sepang", direction: "clockwise" },
  { geo: "tr-2005", id: "f1_istanbul", shortName: "Istanbul", country: "Turkey", city: "Istanbul", direction: "anticlockwise" },
];

const MIT_LICENSE = `MIT License

Copyright (c) 2019-2025 Tomislav Bacinger

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
`;

type LngLat = [number, number];
interface Feature {
  properties: { id: string; Location: string; Name: string; opened?: number; firstgp?: number; length?: number };
  geometry: { type: string; coordinates: LngLat[] };
}

interface Pt {
  x: number;
  z: number;
}

const wrapPi = (a: number): number => {
  let v = a;
  while (v > Math.PI) v -= 2 * Math.PI;
  while (v < -Math.PI) v += 2 * Math.PI;
  return v;
};

/** Signed area of a closed loop in x-east / z-south metres: positive on a clockwise lap. */
function signedArea(pts: Pt[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p.x * q.z - q.x * p.z;
  }
  return a / 2;
}

/** Solves A·X = B for a dense n×n system with partial pivoting (n is a circuit's GeoJSON point count, ~200). */
function solveDense(A: number[][], B: number[]): number[] {
  const n = B.length;
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(A[r][col]) > Math.abs(A[piv][col])) piv = r;
    if (piv !== col) {
      [A[col], A[piv]] = [A[piv], A[col]];
      [B[col], B[piv]] = [B[piv], B[col]];
    }
    const d = A[col][col];
    if (Math.abs(d) < 1e-12) throw new Error("singular spline system");
    for (let r = col + 1; r < n; r++) {
      const f = A[r][col] / d;
      if (f === 0) continue;
      for (let c = col; c < n; c++) A[r][c] -= f * A[col][c];
      B[r] -= f * B[col];
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = B[r];
    for (let c = r + 1; c < n; c++) s -= A[r][c] * x[c];
    x[r] = s / A[r][r];
  }
  return x;
}

/** Periodic natural cubic spline through closed points (chord-length parameter), evaluated into fine points. */
function splineResample(pts: Pt[], spacingM: number): { samples: Pt[]; lengthM: number; ds: number } {
  const n = pts.length;
  const u = new Array<number>(n + 1).fill(0);
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % n];
    u[i + 1] = u[i] + Math.hypot(q.x - p.x, q.z - p.z);
  }
  const total = u[n];
  const h = (i: number) => u[i + 1] - u[i];
  const A: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const bx = new Array<number>(n).fill(0);
  const bz = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    const im = (i - 1 + n) % n;
    const ip = (i + 1) % n;
    const hm = h(im);
    const hi = h(i);
    A[i][im] = hm;
    A[i][i] = 2 * (hm + hi);
    A[i][ip] = hi;
    const p0 = pts[im];
    const p1 = pts[i];
    const p2 = pts[ip];
    bx[i] = 6 * ((p2.x - p1.x) / hi - (p1.x - p0.x) / hm);
    bz[i] = 6 * ((p2.z - p1.z) / hi - (p1.z - p0.z) / hm);
  }
  const mx = solveDense(
    A.map((r) => r.slice()),
    bx
  );
  const mz = solveDense(
    A.map((r) => r.slice()),
    bz
  );
  const evalAt = (i: number, t: number): Pt => {
    const i1 = (i + 1) % n;
    const hi = h(i);
    const a = (hi - t) / hi;
    const b = t / hi;
    const cx0 = pts[i].x,
      cx1 = pts[i1].x;
    const cz0 = pts[i].z,
      cz1 = pts[i1].z;
    const term = (m0: number, m1: number, p0: number, p1: number) =>
      m0 * ((hi - t) ** 3) / (6 * hi) + m1 * (t ** 3) / (6 * hi) + (p0 - m0 * hi * hi / 6) * a + (p1 - m1 * hi * hi / 6) * b;
    return { x: term(mx[i], mx[i1], cx0, cx1), z: term(mz[i], mz[i1], cz0, cz1) };
  };

  // Fine trace at 0.25 m for accurate arc-length resampling
  const fineStep = 0.25;
  const finePts: Pt[] = [];
  const fineS: number[] = [];
  let acc = 0;
  let prev: Pt | null = null;
  for (let i = 0; i < n; i++) {
    const hi = h(i);
    const steps = Math.max(1, Math.round(hi / fineStep));
    for (let k = 0; k < steps; k++) {
      const t = (k / steps) * hi;
      const p = evalAt(i, t);
      if (prev) acc += Math.hypot(p.x - prev.x, p.z - prev.z);
      finePts.push(p);
      fineS.push(acc);
      prev = p;
    }
  }
  // close the loop back to the first point
  acc += Math.hypot(finePts[0].x - prev!.x, finePts[0].z - prev!.z);
  const lengthM = acc;
  const count = Math.round(lengthM / spacingM);
  const ds = lengthM / count;
  const samples: Pt[] = [];
  let lo = 0;
  for (let k = 0; k < count; k++) {
    const target = k * ds;
    while (lo < finePts.length - 1 && fineS[lo + 1] < target) lo++;
    const a = finePts[lo];
    const b = finePts[(lo + 1) % finePts.length];
    const s0 = fineS[lo];
    const s1 = lo + 1 < finePts.length ? fineS[lo + 1] : lengthM;
    const t = Math.min(1, Math.max(0, (target - s0) / Math.max(1e-9, s1 - s0)));
    samples.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
  }
  const x0 = samples[0].x;
  const z0 = samples[0].z;
  for (const p of samples) {
    p.x -= x0;
    p.z -= z0;
  }
  return { samples, lengthM, ds };
}

interface TrackSample {
  x: number;
  z: number;
  tx: number;
  tz: number;
  rx: number;
  rz: number;
  k: number;
}

function computeGeometry(pts: Pt[]): { samples: TrackSample[]; ds: number } {
  const n = pts.length;
  const ds = 1; // placeholder, overwritten by caller scaling
  const tangents: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[(i - 1 + n) % n];
    const b = pts[(i + 1) % n];
    // tangent over ±2 samples smooths spline-knot noise
    const a2 = pts[(i - 2 + n) % n];
    const b2 = pts[(i + 2) % n];
    const dx = b2.x - a2.x;
    const dz = b2.z - a2.z;
    const l = Math.hypot(dx, dz) || 1;
    tangents.push([dx / l, dz / l]);
  }
  return { samples: pts.map((p, i) => ({ x: p.x, z: p.z, tx: tangents[i][0], tz: tangents[i][1], rx: -tangents[i][1], rz: tangents[i][0], k: 0 })), ds };
}

/** Curvature (+ right) per sample from the heading change over ±1 sample, with light smoothing. */
function computeCurvature(samples: TrackSample[], ds: number): void {
  const n = samples.length;
  const heading = samples.map((s) => Math.atan2(s.tz, s.tx));
  const k = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    const im = (i - 1 + n) % n;
    const ip = (i + 1) % n;
    k[i] = (wrapPi(heading[i] - heading[im]) + wrapPi(heading[ip] - heading[i])) / (2 * ds);
  }
  const smooth = (arr: number[], passes: number): number[] => {
    let cur = arr.slice();
    for (let p = 0; p < passes; p++) {
      const next = new Array<number>(n).fill(0);
      for (let i = 0; i < n; i++) next[i] = 0.25 * cur[(i - 1 + n) % n] + 0.5 * cur[i] + 0.25 * cur[(i + 1) % n];
      cur = next;
    }
    return cur;
  };
  const ks = smooth(k, 2);
  for (let i = 0; i < n; i++) samples[i].k = ks[i];
}

/** Minimum-curvature racing line offset (m, + right), same relaxation as scripts/tracks/build-test-pad.ts. */
function computeRacingLine(samples: TrackSample[], ds: number, maxOffsetM: number): number[] {
  const n = samples.length;
  const ro = new Float64Array(n);
  const reg = 2e-6;
  const step = 0.08 * ds ** 4;
  const grad = new Float64Array(n);
  const kLine = new Float64Array(n);
  for (let iter = 0; iter < 1500; iter++) {
    for (let i = 0; i < n; i++) {
      const im = (i - 1 + n) % n;
      const ip = (i + 1) % n;
      kLine[i] = samples[i].k - (ro[ip] - 2 * ro[i] + ro[im]) / (ds * ds);
    }
    const invDs2 = 1 / (ds * ds);
    for (let i = 0; i < n; i++) {
      const im = (i - 1 + n) % n;
      const ip = (i + 1) % n;
      grad[i] = 2 * (-kLine[im] + 2 * kLine[i] - kLine[ip]) * invDs2 + 2 * reg * ro[i];
    }
    for (let i = 0; i < n; i++) {
      let v = ro[i] - step * grad[i];
      if (v > maxOffsetM) v = maxOffsetM;
      else if (v < -maxOffsetM) v = -maxOffsetM;
      ro[i] = v;
    }
  }
  const tmp = new Float64Array(n);
  for (let pass = 0; pass < 4; pass++) {
    for (let i = 0; i < n; i++) tmp[i] = 0.25 * ro[(i - 1 + n) % n] + 0.5 * ro[i] + 0.25 * ro[(i + 1) % n];
    ro.set(tmp);
  }
  return Array.from(ro);
}

/** Simple quasi-steady speed profile (km/h) along the racing line, as build-test-pad.ts. */
function computeSimpleSpeedProfile(samples: TrackSample[], ro: number[], ds: number): { vKmh: number[]; gas: number[]; brk: number[] } {
  const n = samples.length;
  const pts = samples.map((s, i) => [s.x + s.rx * ro[i], s.z + s.rz * ro[i]] as const);
  const vMaxMs = 92;
  const v = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 2 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 2) % n];
    const ax = p1[0] - p0[0];
    const az = p1[1] - p0[1];
    const bx = p2[0] - p1[0];
    const bz = p2[1] - p1[1];
    const al = Math.hypot(ax, az) || 1;
    const bl = Math.hypot(bx, bz) || 1;
    const cross = (ax * bz - az * bx) / (al * bl);
    const dot = Math.max(-1, Math.min(1, (ax * bx + az * bz) / (al * bl)));
    const dTheta = Math.abs(Math.atan2(cross, dot));
    const chord = Math.hypot(p2[0] - p0[0], p2[1] - p0[1]) || 1;
    const k = dTheta / (0.5 * chord);
    if (k < 1e-4) v[i] = vMaxMs;
    else {
      let vi = Math.sqrt(18 / k);
      for (let it = 0; it < 4; it++) {
        const aLat = 18.5 + 0.0042 * vi * vi;
        vi = Math.min(vMaxMs, Math.sqrt(aLat / k));
      }
      v[i] = vi;
    }
  }
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      const vi = v[i];
      const aLong = Math.max(1.5, 13.5 * (1 - (vi / vMaxMs) ** 1.6));
      const vNext = Math.sqrt(vi * vi + 2 * aLong * ds);
      if (vNext < v[next]) v[next] = vNext;
    }
  }
  for (let pass = 0; pass < 2; pass++) {
    for (let i = n - 1; i >= 0; i--) {
      const prev = (i - 1 + n) % n;
      const vi = v[i];
      const aBrk = 22 + 0.0045 * vi * vi;
      const vPrev = Math.sqrt(vi * vi + 2 * aBrk * ds);
      if (vPrev < v[prev]) v[prev] = vPrev;
    }
  }
  const vKmh: number[] = [];
  const gas: number[] = [];
  const brk: number[] = [];
  for (let i = 0; i < n; i++) {
    const v0 = v[i];
    const v1 = v[(i + 1) % n];
    const dv = v1 - v0;
    vKmh.push(round(v0 * 3.6, 1));
    if (dv < -0.35) {
      gas.push(0);
      brk.push(1);
    } else if (dv < 0.05 && v0 < vMaxMs - 2) {
      gas.push(0.5);
      brk.push(0);
    } else {
      gas.push(1);
      brk.push(0);
    }
  }
  return { vKmh, gas, brk };
}

function estimateGear(speedKmh: number): number {
  if (speedKmh < 85) return 2;
  if (speedKmh < 125) return 3;
  if (speedKmh < 165) return 4;
  if (speedKmh < 210) return 5;
  if (speedKmh < 255) return 6;
  if (speedKmh < 295) return 7;
  return 8;
}

interface Run {
  start: number; // first sample index
  end: number; // last sample index (inclusive, along the loop, may wrap)
  length: number; // sample count
}

/** Finds circular runs of samples where `mask(i)` is true, merging runs that wrap past index 0. */
function circularRuns(n: number, mask: (i: number) => boolean, minSamples: number): Run[] {
  const runs: Run[] = [];
  let i = 0;
  while (i < n) {
    if (!mask(i)) {
      i++;
      continue;
    }
    const start = i;
    while (i < n && mask(i)) i++;
    runs.push({ start, end: i - 1, length: i - start });
  }
  if (runs.length > 1 && runs[0].start === 0 && runs[runs.length - 1].end === n - 1) {
    const first = runs.shift()!;
    const last = runs.pop()!;
    runs.push({ start: last.start, end: first.end + n, length: last.length + first.length });
  }
  const filtered = runs.filter((r) => r.length >= minSamples);
  // start the list at the first run beginning after s = 0
  filtered.sort((a, b) => a.start - b.start);
  const before0 = filtered.filter((r) => r.start < 0);
  return [...filtered.filter((r) => r.start >= 0), ...before0];
}

function buildCircuit(spec: CircuitSpec, feature: Feature) {
  const coords: LngLat[] = feature.geometry.coordinates.slice();
  // drop the closing duplicate so the ring has unique vertices
  if (coords.length > 1 && coords[0][0] === coords[coords.length - 1][0] && coords[0][1] === coords[coords.length - 1][1]) coords.pop();
  const lon0 = coords.reduce((a, c) => a + c[0], 0) / coords.length;
  const lat0 = coords.reduce((a, c) => a + c[1], 0) / coords.length;
  const metresPerDegLat = 111_320;
  const metresPerDegLon = 111_320 * Math.cos(lat0 * DEG);
  let pts: Pt[] = coords.map(([lon, lat]) => ({ x: (lon - lon0) * metresPerDegLon, z: -(lat - lat0) * metresPerDegLat }));
  // Drop repeated points (a zero-length spline knot would divide by zero)
  pts = pts.filter((p, i) => i === 0 || Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z) > 0.05);
  while (pts.length > 2 && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].z - pts[pts.length - 1].z) <= 0.05) pts.pop();
  // The GeoJSON ring direction is arbitrary on a couple of circuits: reverse it when it differs from the real race direction
  const clockwise = signedArea(pts) > 0;
  if (clockwise !== (spec.direction === "clockwise")) pts = [pts[0], ...pts.slice(1).reverse()];

  const { samples: rawSamples, lengthM, ds } = splineResample(pts, SAMPLE_SPACING_M);
  const { samples } = computeGeometry(rawSamples);
  computeCurvature(samples, ds);
  const n = samples.length;
  const L = lengthM;
  const widthM = spec.widthM ?? DEFAULT_WIDTH_M;
  const halfW = widthM / 2;

  // Racing line inside the road, with a tyre's width of margin from the edge
  const ro = computeRacingLine(samples, ds, halfW - 2.3);
  const { vKmh, gas, brk } = computeSimpleSpeedProfile(samples, ro, ds);

  // Corners: runs where |k| exceeds 1/250 m⁻¹ (radius under 250 m)
  const K_CORNER = 1 / 250;
  const cornerRuns = circularRuns(n, (i) => Math.abs(samples[i].k) > K_CORNER, 3);
  // Merge neighbouring same-direction runs separated by a tiny gap (a gentle kink inside one corner)
  const mergedRuns: { start: number; end: number }[] = [];
  for (const r of cornerRuns) {
    const last = mergedRuns[mergedRuns.length - 1];
    if (last) {
      const gap = r.start - last.end - 1;
      const signSame = Math.sign(samples[((last.start + last.end) / 2) | 0]?.k ?? 0) === Math.sign(samples[r.start % n].k);
      if (gap >= 0 && gap * ds < 18 && last.end < n && signSame) {
        last.end = r.end;
        continue;
      }
    }
    mergedRuns.push({ start: r.start, end: r.end });
  }
  const turnSpans: { number: number; startS: number; endS: number; apexIdx: number; angleDeg: number; radiusM: number; dir: "left" | "right"; apexKmh: number }[] = [];
  for (const r of mergedRuns) {
    let sum = 0;
    let maxAbs = 0;
    let apexIdx = r.start % n;
    for (let j = r.start; j <= r.end; j++) {
      const idx = ((j % n) + n) % n;
      sum += samples[idx].k * ds;
      if (Math.abs(samples[idx].k) > maxAbs) {
        maxAbs = Math.abs(samples[idx].k);
        apexIdx = idx;
      }
    }
    const angleDeg = Math.abs(sum) / DEG;
    if (angleDeg < 8) continue;
    const startS = r.start * ds;
    const endS = (r.end + 1) * ds;
    turnSpans.push({
      number: 0,
      startS,
      endS,
      apexIdx,
      angleDeg,
      radiusM: 1 / maxAbs,
      dir: sum > 0 ? "right" : "left",
      apexKmh: 0,
    });
  }
  // number corners in lap order from the start/finish line
  turnSpans.sort((a, b) => ((a.startS % L) + L) % L - (((b.startS % L) + L) % L));
  const sampleTurn = new Int16Array(n); // corner number per sample (0 = straight)
  turnSpans.forEach((t, i) => {
    t.number = i + 1;
    let minV = vKmh[t.apexIdx];
    for (let j = Math.round(t.startS / ds); j < Math.round(t.endS / ds); j++) minV = Math.min(minV, vKmh[((j % n) + n) % n]);
    t.apexKmh = Math.round(minV);
    for (let j = Math.round(t.startS / ds); j < Math.round(t.endS / ds); j++) sampleTurn[((j % n) + n) % n] = t.number;
  });

  // Sectors at the lap thirds
  const sec2Start = Math.round(n / 3) * ds;
  const sec3Start = Math.round((2 * n) / 3) * ds;
  const sectorOfS = (s: number): 1 | 2 | 3 => (s < sec2Start ? 1 : s < sec3Start ? 2 : 3);

  const sampleAtS = (s: number) => {
    const w = ((s % L) + L) % L;
    const fi = w / ds;
    const i0 = Math.floor(fi) % n;
    const i1 = (i0 + 1) % n;
    const t = fi - Math.floor(fi);
    const a = samples[i0];
    const b = samples[i1];
    const tx = a.tx + (b.tx - a.tx) * t;
    const tz = a.tz + (b.tz - a.tz) * t;
    const tl = Math.hypot(tx, tz) || 1;
    return {
      x: a.x + (b.x - a.x) * t,
      z: a.z + (b.z - a.z) * t,
      tx: tx / tl,
      tz: tz / tl,
      rx: -tz / tl,
      rz: tx / tl,
      k: a.k + (b.k - a.k) * t,
    };
  };
  const gateAt = (s: number) => {
    const pt = sampleAtS(s);
    return {
      s: round(s, 1),
      left: [round(pt.x - pt.rx * halfW), 0, round(pt.z - pt.rz * halfW)],
      right: [round(pt.x + pt.rx * halfW), 0, round(pt.z + pt.rz * halfW)],
      normal: [round(pt.tx, 5), 0, round(pt.tz, 5)],
    };
  };

  const sectors = [
    { id: 1, startS: 0, endS: round(sec2Start, 1), gate: gateAt(0) },
    { id: 2, startS: round(sec2Start, 1), endS: round(sec3Start, 1), gate: gateAt(sec2Start) },
    { id: 3, startS: round(sec3Start, 1), endS: round(L, 1), gate: gateAt(sec3Start) },
  ];

  const checkpointCount = Math.max(4, Math.round(L / 200));
  const checkpoints = [];
  for (let id = 0; id < checkpointCount; id++) {
    const s = (id * L) / checkpointCount;
    const g = gateAt(s);
    checkpoints.push({ id, s: g.s, left: g.left, right: g.right, normal: g.normal });
  }

  // 20 staggered grid slots behind the start/finish line
  const spawnGrid = [];
  for (let i = 0; i < GRID_SLOTS; i++) {
    const slot = i + 1;
    const s = ((L - GRID_POLE_BACK_M - i * GRID_SPACING_M) % L + L) % L;
    const lateral = slot % 2 === 1 ? GRID_LATERAL_M : -GRID_LATERAL_M;
    const pt = sampleAtS(s);
    const x = pt.x + pt.rx * lateral;
    const z = pt.z + pt.rz * lateral;
    spawnGrid.push({
      slot,
      s: round(s, 2),
      lateral: round(lateral, 2),
      position: [round(x), 0, round(z)],
      yawRad: round(Math.atan2(pt.tx, pt.tz), 5),
      forward: [round(pt.tx, 5), 0, round(pt.tz, 5)],
    });
  }

  // Turn metadata
  const turnMetadata = turnSpans.map((t) => {
    const dir = t.dir;
    const r = Math.round(t.radiusM);
    const deg = Math.round(t.angleDeg);
    const gear = estimateGear(t.apexKmh);
    return {
      number: t.number,
      name: `Turn ${t.number}`,
      complexName: `Turn ${t.number}`,
      sector: sectorOfS(t.startS),
      elevationM: 0,
      bankingDeg: 0,
      apexSpeedKmh: t.apexKmh,
      gear,
      direction: dir,
      radiusM: r,
      angleDeg: deg,
      description: `${dir === "right" ? "Right" : "Left"}-hander, ${deg} deg at R=${r} m, apex ${t.apexKmh} km/h in gear ${gear}.`,
      sApprox: Math.round(t.apexIdx * ds),
    };
  });

  // One DRS zone on the longest straight (radius over 400 m): detection 80 m before it, active after the first 40 m
  const straightRuns = circularRuns(n, (i) => Math.abs(samples[i].k) < 1 / 400, 20).sort((a, b) => b.length - a.length);
  const drsZones: { id: string; detection: number; start: number; end: number }[] = [];
  if (straightRuns.length) {
    const run = straightRuns[0];
    const runStart = run.start * ds;
    const runLen = run.length * ds;
    if (runLen > 280) {
      const startS = runStart + 40;
      const endS = runStart + runLen - 50;
      const detectS = runStart - 80;
      const norm = (v: number) => round((((v % L) + L) % L) / L, 4);
      if (endS - startS > 120) drsZones.push({ id: "DRS_1", detection: norm(detectS), start: norm(startS), end: norm(endS) });
    }
  }

  // Six trackside TV cameras, evenly spaced, 8 m up and 20 m outside the road
  const cameras = [];
  const numCams = 6;
  for (let c = 0; c < numCams; c++) {
    const inPoint = round(c / numCams, 4);
    const outPoint = round((c + 1) / numCams, 4);
    const midS = ((c + 0.5) / numCams) * L;
    const pt = sampleAtS(midS);
    const lookPt = sampleAtS(midS - 35);
    const side = pt.k >= 0 ? -1 : 1;
    const camX = pt.x + pt.rx * side * 20;
    const camY = 8;
    const camZ = pt.z + pt.rz * side * 20;
    const dx = lookPt.x - camX;
    const dy = 1 - camY;
    const dz = lookPt.z - camZ;
    const dl = Math.hypot(dx, dy, dz) || 1;
    cameras.push({
      name: `CAM_${c + 1}`,
      position: [round(camX), camY, round(camZ)],
      forward: [round(dx / dl, 5), round(dy / dl, 5), round(dz / dl, 5)],
      up: [0, 1, 0],
      minFov: 16,
      maxFov: 46,
      inPoint,
      outPoint,
    });
  }

  // Kerbs: inside at the apex, outside on corner exit (same rule as the Test Pad)
  const kL = new Uint8Array(n);
  const kR = new Uint8Array(n);
  for (const t of turnSpans) {
    const isRight = t.dir === "right";
    const inside = isRight ? kR : kL;
    const outside = isRight ? kL : kR;
    const first = Math.round((t.startS + 8) / ds);
    const last = Math.round((t.endS - 4) / ds);
    for (let j = first; j <= last; j++) inside[((j % n) + n) % n] = 1;
    const outFirst = Math.round((t.endS - 12) / ds);
    const outLast = Math.round((t.endS + 22) / ds);
    for (let j = outFirst; j <= outLast; j++) outside[((j % n) + n) % n] = 1;
  }

  // Barrier distances from the centreline: 19.5 m on straights and outside edges, pulled in on tight inside apexes
  const rawWallL = new Float64Array(n);
  const rawWallR = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const k = samples[i].k;
    const absK = Math.abs(k);
    const real = 1 / Math.max(absK, 1e-9); // radius of curvature (m)
    const inside = Math.min(WALL_MAX_M, Math.max(halfW + 1.5, 0.65 * real), 0.9 * real);
    rawWallL[i] = k < -1e-4 ? inside : WALL_MAX_M;
    rawWallR[i] = k > 1e-4 ? inside : WALL_MAX_M;
  }
  const smoothWall = (arr: Float64Array): Float64Array => {
    const out = new Float64Array(arr);
    const tmp = new Float64Array(arr.length);
    for (let pass = 0; pass < 6; pass++) {
      for (let i = 0; i < arr.length; i++) tmp[i] = 0.25 * out[(i - 1 + arr.length) % arr.length] + 0.5 * out[i] + 0.25 * out[(i + 1) % arr.length];
      out.set(tmp);
    }
    return out;
  };
  const wallLArr = smoothWall(rawWallL);
  const wallRArr = smoothWall(rawWallR);

  const leftBnd: number[][] = [];
  const rightBnd: number[][] = [];
  const wallLeftBnd: number[][] = [];
  const wallRightBnd: number[][] = [];
  const rawSamplesOut = [];
  for (let i = 0; i < n; i++) {
    const pt = samples[i];
    const rOff = ro[i];
    const s = i * ds;
    const wallL = round(wallLArr[i], 2);
    const wallR = round(wallRArr[i], 2);
    const runoffL = round(wallL - halfW, 2);
    const runoffR = round(wallR - halfW, 2);
    const sec = sectorOfS(s);
    leftBnd.push([round(pt.x - pt.rx * halfW), 0, round(pt.z - pt.rz * halfW)]);
    rightBnd.push([round(pt.x + pt.rx * halfW), 0, round(pt.z + pt.rz * halfW)]);
    wallLeftBnd.push([round(pt.x - pt.rx * wallL), 0, round(pt.z - pt.rz * wallL)]);
    wallRightBnd.push([round(pt.x + pt.rx * wallR), 0, round(pt.z + pt.rz * wallR)]);
    rawSamplesOut.push({
      s: round(s, 3),
      p: [round(pt.x), 0, round(pt.z)],
      r: [round(pt.x + pt.rx * rOff), 0, round(pt.z + pt.rz * rOff)],
      t: [round(pt.tx, 5), 0, round(pt.tz, 5)],
      yProf: [0, 0, 0, 0, 0, 0, 0, 0, 0],
      ro: round(rOff, 3),
      w: widthM,
      b: 0,
      g: 1,
      v: vKmh[i],
      gas: gas[i],
      brk: brk[i],
      sec,
      turn: sampleTurn[i],
      zone: sampleTurn[i] === 0 ? "main_straight" : "runoff",
      kL: kL[i],
      kR: kR[i],
      rL: runoffL,
      rR: runoffR,
      gL: 0,
      gR: 0,
      wL: wallL,
      wR: wallR,
      roGt3: round(rOff, 3),
    });
  }

  const metaName = feature.properties.Name;
  const metaCity = spec.city || feature.properties.Location;
  const data = {
    metadata: {
      name: metaName,
      shortName: spec.shortName,
      description: `${metaName} (${spec.shortName}): the real Grand Prix layout, built from the open GeoJSON outline of bacinger/f1-circuits (MIT) by scripts/tracks/build-f1-circuits.ts. Flat circuit with no 3D scenery, ${(L / 1000).toFixed(3)} km, ${turnMetadata.length} corners.`,
      country: spec.country,
      city: metaCity,
      lengthMeters: round(L, 2),
      widthMeters: `${widthM}m`,
      pitboxes: 0,
      direction: spec.direction,
      geotags: [],
      author: "Tomislav Bacinger (bacinger/f1-circuits, MIT), converted for Octane Union (scripts/tracks/build-f1-circuits.ts)",
      originOffset: [0, 0, 0],
      latProfileOffsets: LAT_PROFILE_OFFSETS,
      sampleSpacingM: round(ds, 4),
      elevationRangeM: [0, 0],
      baseAltitudeM: 0,
      surfaces: { roadGrip: 1, tarmacGrip: 0.78, kerbGrip: 0.96 },
      surfaceTable: { kerb: { bumpHeightM: 0.016, bumpLengthM: 0.8, bumpRise: 0.8125 } },
      otherLayoutRoads: [],
    },
    drsZones,
    cameras,
    turns: turnMetadata,
    sectors,
    checkpoints,
    spawnGrid,
    pitLane: { none: true },
    boundaries: { spacingM: round(ds, 4), left: leftBnd, right: rightBnd, wallLeft: wallLeftBnd, wallRight: wallRightBnd },
    samples: rawSamplesOut,
  };

  const license = `# ${metaName} circuit data licence

The outline of **${metaName}** is from [bacinger/f1-circuits](${SOURCE_REPO}) by Tomislav Bacinger, licensed under the
[MIT License](${SOURCE_LICENSE_URL}). Changes for Octane Union (\`scripts/tracks/build-f1-circuits.ts\`): projected from
longitude/latitude to metres, set to the circuit's race direction, resampled every 5 m, and the racing line, kerbs,
run-off and barrier distances, corner list, sectors, grid, cameras, DRS zone and speed profile generated for the game.
The GeoJSON gives no elevation and no 3D model: this circuit is flat and drawn with the game's procedural stand-in.

${MIT_LICENSE}`;

  return { data, license, turnCount: turnMetadata.length, minRadiusM: Math.min(...turnMetadata.map((t) => t.radiusM)), drsZones: drsZones.length };
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  let file = "";
  const only = new Set<string>();
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--file") file = args[++i];
    else for (const id of args[i].split(",")) if (id) only.add(id);
  }
  let text: string;
  if (file) text = readFileSync(file, "utf8");
  else {
    const res = await fetch(SOURCE_URL);
    if (!res.ok) throw new Error(`could not fetch ${SOURCE_URL}: ${res.status}`);
    text = await res.text();
  }
  const geo = JSON.parse(text) as { features: Feature[] };
  const byId = new Map(geo.features.map((f) => [f.properties.id, f]));
  const specs = CIRCUITS.filter((c) => only.size === 0 || only.has(c.id) || only.has(c.geo));
  let built = 0;
  for (const spec of specs) {
    const feature = byId.get(spec.geo);
    if (!feature) throw new Error(`no GeoJSON feature ${spec.geo} for ${spec.id}`);
    const { data, license, turnCount, minRadiusM, drsZones } = buildCircuit(spec, feature);
    const dir = path.join(OUT_ROOT, spec.id);
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "track_data.json"), `${JSON.stringify(data)}\n`);
    writeFileSync(path.join(dir, "LICENSE.md"), license);
    built++;
    console.log(
      `${spec.id.padEnd(16)} ${String(data.metadata.lengthMeters).padStart(8)} m  ${String(data.samples.length).padStart(4)} samples  ${String(turnCount).padStart(2)} turns  minR=${String(minRadiusM).padStart(3)} m  DRS=${drsZones}  ${spec.direction}`
    );
  }
  console.log(`Wrote ${built} circuit(s) under public/tracks/`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
