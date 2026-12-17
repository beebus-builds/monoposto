import { buildTrack, nearestSample, lateralOffsetAt, linePoint, CP_RADIUS } from '../public/src/tracks/trackData.js';
import { CarPhysics } from '../public/src/physics/carPhysics.js';
import { createAiDriver, aiUpdate, planPitStop } from '../public/src/ai/aiDriver.js';
import { resolveCarCollisions, resolveBarrier } from '../public/src/physics/collisions.js';

const DT = 1 / 120;
const CONTROL = [
  [0, 0], [220, -15], [400, 25], [470, 130], [430, 250], [300, 310],
  [170, 285], [90, 330], [-10, 370], [-140, 345], [-225, 255], [-240, 130], [-170, 35],
];
const track = buildTrack({ id: 'test', points: CONTROL.map(([x, z]) => [x, z]) });

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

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
  cars.push({ id: i, car, driver, idx: 0, lap: 0, nextCp: 1, retired: false });
}
cars[0].driver.pitPlan = { lap: 0, compound: 'hard' };
console.log('pit plans:', cars.map(c => `AI${c.id}:${JSON.stringify(c.driver.pitPlan)}`).join(' '));

const worldCars = cars.map((c, i) => ({ id: i, x: 0, z: 0, heading: 0, speed: 0, idx: 0, progress: 0, lap: 0, retired: false }));
const world = { selfRef: null, flags: { phase: 'racing', sc: false }, cars: worldCars };

function updateWorld() {
  for (let i = 0; i < cars.length; i++) {
    const c = cars[i];
    const near = nearestSample(track, c.car.x, c.car.z, c.idx, 60);
    c.idx = near.idx;
    const wc = worldCars[i];
    wc.x = c.car.x; wc.z = c.car.z; wc.heading = c.car.heading;
    wc.speed = c.car.speed; wc.idx = near.idx; wc.lap = c.lap; wc.retired = c.retired;
    c.car.lap = c.lap;
    c.lastLat = lateralOffsetAt(track, near.idx, c.car.x, c.car.z);
  }
}
updateWorld();

function updateLaps(c) {
  const cp = track.checkpoints[c.nextCp];
  const dx = cp.x - c.car.x, dz = cp.z - c.car.z;
  if (dx * dx + dz * dz < CP_RADIUS * CP_RADIUS) {
    if (c.nextCp === 0) c.lap++;
    c.nextCp = (c.nextCp + 1) % track.cpCount;
  }
}

const WATCH = process.argv[2] ? process.argv[2].split(',').map(Number) : [0, 3];
const T0 = Number(process.argv[3] ?? 0), T1 = Number(process.argv[4] ?? 90);
for (let step = 0; step < T1 / DT; step++) {
  for (const c of cars) {
    world.selfRef = worldCars[c.id];
    const input = aiUpdate(c.driver, c.car, track, world, DT);
    c.car.step(DT, input, { tc: true, abs: true, stability: true });
    updateLaps(c);
  }
  const bodies = cars.map(c => ({ car: c.car, x: c.car.x, z: c.car.z, heading: c.car.heading }));
  resolveCarCollisions(bodies);
  for (const c of cars) {
    const near = nearestSample(track, c.car.x, c.car.z, c.idx, 60);
    resolveBarrier(track, { car: c.car }, near.idx, lateralOffsetAt(track, near.idx, c.car.x, c.car.z));
  }
  updateWorld();
  const t = step * DT;
  // anomaly-only logging: slow on track, wide, or wrecked
  if (step % 30 === 0) {
    for (const c of cars) {
      const d = c.driver;
      const wide = Math.abs(c.lastLat ?? 0) > 8 && d.pitMode === 'none';
      const slow = c.car.kmh < 60 && d.pitMode === 'none' && d.recover <= 0 && !c.car.retired;
      const wrecked = c.car.retired;
      const full = process.env.FULL && WATCH.includes(c.id) && t >= T0 && t <= T1;
      if (wide || slow || wrecked || full) {
        const g = d.dbg || {};
        console.log(`t=${t.toFixed(1)}s AI${c.id}[${wrecked ? 'WRECKED' : wide ? 'WIDE' : slow ? 'SLOW' : 'FULL'} v=${c.car.kmh.toFixed(0)} idx=${c.idx} lap=${c.lap} lat=${(c.lastLat ?? 0).toFixed(1)} pit=${d.pitMode} dmg=${(c.car.damage * 100).toFixed(0)} surf=${c.car.surface} str=${d.input.steer.toFixed(2)} thr=${d.input.throttle.toFixed(2)} hErr=${(g.headingErr ?? 0).toFixed(2)} av=${(g.avoidLateral ?? 0).toFixed(2)} vT=${(g.vTarget ?? 0).toFixed(1)} near=${g.nearestId}@${(g.nearestDF ?? 0).toFixed(1)},${(g.nearestDL ?? 0).toFixed(1)}]`);
      }
    }
  }
  if (t >= T0 && t <= T1 && step % 15 === 0) {
    for (const c of cars) {
      if (!WATCH.includes(c.id)) continue;
      const d = c.driver;
      const g = d.dbg || {};
      const lane = d.pitMode !== 'none'
        ? ` lane=${d.laneIdx}/${track.pit.lane.length} boxD=${Math.hypot(track.pit.lane[track.pit.laneBoxJ].x - c.car.x, track.pit.lane[track.pit.laneBoxJ].z - c.car.z).toFixed(1)}`
        : '';
      console.log(`t=${t.toFixed(2)}s AI${c.id}[v=${c.car.kmh.toFixed(1)} idx=${c.idx} lap=${c.lap} pit=${d.pitMode} rec=${d.recover.toFixed(1)} mis=${d.misalign.toFixed(1)} lat=${c.lastLat?.toFixed(1)} ` +
        `str=${d.input.steer.toFixed(2)} thr=${d.input.throttle.toFixed(2)} brk=${d.input.brake.toFixed(2)} gear=${c.car.gear} stalled=${c.car.stalled?1:0} dmg=${(c.car.damage*100).toFixed(0)} surf=${c.car.surface} hErr=${(g.headingErr ?? 0).toFixed(2)} vT=${(g.vTarget ?? 0).toFixed(1)}${lane}]`);
    }
  }
}