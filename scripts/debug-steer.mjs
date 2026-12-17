import { buildTrack, nearestSample, lateralOffsetAt, linePoint } from '../public/src/tracks/trackData.js';
import { CarPhysics, maxSteerAt } from '../public/src/physics/carPhysics.js';
import { createAiDriver, aiUpdate } from '../public/src/ai/aiDriver.js';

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

const rng = mulberry32(1000);
const slot = track.gridSlot(0);
const car = new CarPhysics({}, rng);
car.reset(slot.x, slot.z, slot.heading);
const driver = createAiDriver({ skill: 0.95, aggression: 0.5, consistency: 0.9, pace: 0.99, rng, name: 'solo' });
driver.reset();
const world = { selfRef: null, flags: { phase: 'racing', sc: false }, cars: [] };

let laps = 0, nextCp = 1, lastPrint = -10;
const lapTimes = [];
let lapStart = 0;
for (let step = 0; step < 130 / DT; step++) {
  const input = aiUpdate(driver, car, track, world, DT);
  car.step(DT, input, { tc: true, abs: true, stability: true });
  // lap counting
  const cp = track.checkpoints[nextCp];
  const cdx = cp.x - car.x, cdz = cp.z - car.z;
  if (cdx * cdx + cdz * cdz < 26 * 26) {
    if (nextCp === 0) {
      const t = step * DT;
      if (lapStart > 0) lapTimes.push(t - lapStart);
      lapStart = t;
      laps++;
    }
    nextCp = (nextCp + 1) % track.cpCount;
  }
  const t = step * DT;
  if (t - lastPrint >= 10) {
    lastPrint = t;
    console.log(`t=${t.toFixed(0)}s v=${car.kmh.toFixed(0)} idx=${driver.lastIdx} laps=${laps} lat=${lateralOffsetAt(track, driver.lastIdx, car.x, car.z).toFixed(1)} dmg=${(car.damage * 100).toFixed(0)}`);
  }
  if (t >= 55 && t <= 90 && step % 60 === 0) {
    const near = nearestSample(track, car.x, car.z, driver.lastIdx, 200);
    console.log(`   [${t.toFixed(0)}s pos=(${car.x.toFixed(0)},${car.z.toFixed(0)}) hdg=${car.heading.toFixed(2)} gear=${car.gear} surf=${car.surface} pit=${driver.pitMode} rec=${driver.recover.toFixed(1)} stall=${car.stalled?1:0} thr=${driver.input.throttle.toFixed(2)} brk=${driver.input.brake.toFixed(2)} str=${driver.input.steer.toFixed(2)} trueIdx=${near.idx} trueLat=${lateralOffsetAt(track, near.idx, car.x, car.z).toFixed(1)} v=${car.kmh.toFixed(0)}]`);
  }
  if (step % 30 === 0 && false) {
    const near = nearestSample(track, car.x, car.z, driver.lastIdx, 60);
    const lat = lateralOffsetAt(track, near.idx, car.x, car.z);
    const g = driver.dbg || {};
    const ti = (near.idx + 8) % track.N;
    const lp = linePoint(track, ti, 0);
    console.log(`t=${(step * DT).toFixed(2)} v=${car.kmh.toFixed(0)} idx=${near.idx} lat=${lat.toFixed(2)} ` +
      `lineOff[${near.idx}]=${track.lineOffset[near.idx].toFixed(2)} off[${ti}]=${track.lineOffset[ti].toFixed(2)} ` +
      `avLat=${(g.avoidLateral ?? 0).toFixed(2)} dist=${car.distance.toFixed(0)} ` +
      `target=(${lp.x.toFixed(1)},${lp.z.toFixed(1)}) car=(${car.x.toFixed(1)},${car.z.toFixed(1)}) ` +
      `hErr=${(g.headingErr ?? 0).toFixed(2)} str=${input.steer.toFixed(2)} κ=${track.curvatureSmooth[ti].toFixed(4)}`);
  }
}