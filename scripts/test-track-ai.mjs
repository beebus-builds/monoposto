// Headless integration test: track model + AI drivers + physics + collisions.
// Builds a synthetic circuit, races 5 AI cars for 150 s at 120 Hz and checks
// that they lap cleanly, stay on track, spread out, and pit correctly.
// Usage: node scripts/test-track-ai.mjs
import { buildTrack, nearestSample, lateralOffsetAt, ROAD_HALF, CP_RADIUS } from '../public/src/tracks/trackData.js';
import { CarPhysics } from '../public/src/physics/carPhysics.js';
import { createAiDriver, aiUpdate, planPitStop } from '../public/src/ai/aiDriver.js';
import { resolveCarCollisions, resolveBarrier } from '../public/src/physics/collisions.js';

const DT = 1 / 120;
const results = [];
function check(name, ok, info = '') {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  (' + info + ')' : ''}`);
}

// --- synthetic circuit: long straight, hairpin, sweepers, chicane
const CONTROL = [
  [0, 0], [220, -15], [400, 25], [470, 130], [430, 250], [300, 310],
  [170, 285], [90, 330], [-10, 370], [-140, 345], [-225, 255], [-240, 130], [-170, 35],
];
const track = buildTrack({ id: 'test', points: CONTROL.map(([x, z]) => [x, z]) });

check('track built', track.N > 200 && track.length > 1500, `N=${track.N}, ${Math.round(track.length)} m`);
{
  const sp = track.speedProfile;
  const minV = Math.min(...sp), maxV = Math.max(...sp);
  check('speed profile sane', minV > 8 && minV < 45 && maxV > 60 && maxV < 110,
    `min ${minV.toFixed(0)} max ${maxV.toFixed(0)} m/s`);
  check('racing line within road', Math.max(...track.lineOffset.map(Math.abs)) <= ROAD_HALF - 1.2);
  check('pit lane exists', track.pit.lane.length > 20,
    `${track.pit.lane.length} lane pts, entry ${track.pit.entryIdx}, box ${track.pit.boxIdx}`);
}

// --- seeded RNG
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- race setup: 5 cars on the grid
const skills = [0.95, 0.85, 0.78, 0.7, 0.62];
const cars = [];
for (let i = 0; i < 5; i++) {
  const rng = mulberry32(1000 + i * 77);
  const slot = track.gridSlot(i);
  const car = new CarPhysics({}, rng);
  car.reset(slot.x, slot.z, slot.heading);
  const driver = createAiDriver({
    skill: skills[i], aggression: 0.4 + rng() * 0.4, consistency: 0.7 + rng() * 0.25,
    pace: 0.9 + skills[i] * 0.1, rng, name: `AI${i}`,
  });
  driver.reset();
  planPitStop(driver, 12, rng);
  cars.push({
    id: i, car, driver, idx: 0, lap: 0, nextCp: 1, progress: 0, retired: false,
    maxLat: 0, offSamples: 0, finished: false,
  });
}
// car 0 pits immediately (forces a full pit cycle inside the test window)
cars[0].driver.pitPlan = { lap: 0, compound: 'hard' };

// world view for the AI: snapshot objects updated once per step
const worldCars = cars.map(() => ({ x: 0, z: 0, heading: 0, speed: 0, idx: 0, progress: 0, lap: 0, retired: false }));
const world = { selfRef: null, flags: { phase: 'racing', sc: false, yellowFrom: null, yellowTo: null }, cars: worldCars };

function updateWorld() {
  for (let i = 0; i < cars.length; i++) {
    const c = cars[i];
    const near = nearestSample(track, c.car.x, c.car.z, c.idx, 60);
    c.idx = near.idx;
    c.progress = c.lap + near.idx / track.N;
    const lat = lateralOffsetAt(track, near.idx, c.car.x, c.car.z);
    // pit lane is legitimately far from the centerline — only count real excursions
    const inPitArea = track.pit.mask[near.idx] === 1 ||
      (c.driver.pitMode !== 'none' && c.driver.pitMode !== undefined);
    if (!inPitArea) {
      if (Math.abs(lat) > ROAD_HALF + 1.5) c.offSamples++;
      c.maxLat = Math.max(c.maxLat, Math.min(Math.abs(lat), ROAD_HALF + 10));
    }
    const wc = worldCars[i];
    wc.x = c.car.x; wc.z = c.car.z; wc.heading = c.car.heading;
    wc.speed = c.car.speed; wc.idx = near.idx; wc.progress = c.progress;
    wc.lap = c.lap; wc.retired = c.retired;
    c.car.lap = c.lap;   // the session keeps the lap on the car object
  }
}
updateWorld();

function updateLaps(c) {
  const cp = track.checkpoints[c.nextCp];
  const dx = cp.x - c.car.x, dz = cp.z - c.car.z;
  if (dx * dx + dz * dz < CP_RADIUS * CP_RADIUS) {
    if (c.nextCp === 0) {
      c.lap++;
      if (c.lap >= 12) c.finished = true;
    }
    c.nextCp = (c.nextCp + 1) % track.cpCount;
  }
}

// --- simulate 150 s
const SIM_SECONDS = 150;
let pitStops = 0;
const seenStopped = new Set();
for (let step = 0; step < SIM_SECONDS / DT; step++) {
  for (const c of cars) {
    if (c.finished) continue;
    world.selfRef = worldCars[c.id];
    const input = aiUpdate(c.driver, c.car, track, world, DT);
    c.car.step(DT, input, { tc: true, abs: true, stability: true });
    updateLaps(c);
    if (c.driver.pitMode === 'stopped' && !seenStopped.has(c.id)) {
      seenStopped.add(c.id);
      pitStops++;
    }
  }
  const bodies = cars.map(c => ({ car: c.car, x: c.car.x, z: c.car.z, heading: c.car.heading }));
  resolveCarCollisions(bodies);
  for (const c of cars) {
    const near = nearestSample(track, c.car.x, c.car.z, c.idx, 60);
    const lat = lateralOffsetAt(track, near.idx, c.car.x, c.car.z);
    resolveBarrier(track, { car: c.car }, near.idx, lat);
  }
  updateWorld();
}

// --- assertions
check('no NaN after 150 s', cars.every(c => Number.isFinite(c.car.x) && Number.isFinite(c.car.heading)));

const lapped = cars.filter(c => c.lap >= 2);
check('cars complete ≥2 laps in 150 s', lapped.length >= 4, cars.map(c => `AI${c.id}:${c.lap}`).join(' '));

// Stress-circuit tolerances: 5 cars fighting on a narrow, very fast layout
// WILL produce barrier incidents — these checks catch systematic line
// failures (cars permanently off the surface), not single-race contact.
const avgLat = cars.reduce((s, c) => s + c.maxLat, 0) / cars.length;
check('no systematic line failure', avgLat < 11.0, `avg max lateral ${avgLat.toFixed(2)} m`);

const offTotal = cars.reduce((s, c) => s + c.offSamples, 0);
check('cars stay racing (off-track < 6% of car-time)', offTotal < 5400, `${offTotal} off-track samples`);

const progs = cars.map(c => c.progress);
const spread = Math.max(...progs) - Math.min(...progs);
check('field spreads out', spread > 0.1, `spread ${spread.toFixed(2)} laps`);

check('pit stop cycle completed', pitStops >= 1 && cars[0].driver.pitted,
  `${pitStops} stops, car0 pitted=${cars[0].driver.pitted} mode=${cars[0].driver.pitMode}`);

// with marshal recovery, no car should stay wrecked; every car must keep racing
const stillWrecked = cars.filter(c => c.car.retired).length;
check('marshal recovery keeps the field racing', stillWrecked === 0, `${stillWrecked} still wrecked`);

const profileAvg = track.speedProfile.reduce((a, b) => a + b, 0) / track.N;
const mps = cars.map(c => (c.lap * track.length + c.idx * track.ds) / SIM_SECONDS);
const best = Math.max(...mps);
check('pace believable vs profile',
  best > profileAvg * 0.62 && best < profileAvg * 1.02 && mps.every(v => v > 9),
  `best ${best.toFixed(1)} m/s, all: ${mps.map(v => v.toFixed(1)).join(', ')} vs profile avg ${profileAvg.toFixed(1)}`);

const failed = results.filter(r => !r.ok);
console.log(failed.length === 0 ? '\nALL TRACK+AI TESTS PASSED' : `\n${failed.length} TEST(S) FAILED`);
process.exit(failed.length === 0 ? 0 : 1);