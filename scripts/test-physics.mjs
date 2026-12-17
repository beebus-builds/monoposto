// Headless physics validation — runs the car model in Node (no browser needed).
// Usage: node scripts/test-physics.js
import { CarPhysics, clamp } from '../public/src/physics/carPhysics.js';

const DT = 1 / 120;
const results = [];
function check(name, ok, info = '') {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  (' + info + ')' : ''}`);
}

function sim(car, seconds, inputFn, env = {}) {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    car.step(DT, inputFn(car, i * DT, i), env);
    if (!Number.isFinite(car.x) || !Number.isFinite(car.heading)) {
      throw new Error('NaN state at step ' + i);
    }
  }
}

// 1) 0-100 km/h with TC
{
  const car2 = new CarPhysics();
  let t100 = null;
  for (let i = 0; i < 12 / DT; i++) {
    car2.step(DT, { throttle: 1, brake: 0, steer: 0 }, { tc: true });
    if (t100 === null && car2.kmh >= 100) t100 = i * DT;
  }
  check('0-100 km/h in 2.0-5.0 s', t100 !== null && t100 > 2.0 && t100 < 5.0, `${t100?.toFixed(2)}s`);
}

// 2) braking distance 100-0 with ABS
{
  const car = new CarPhysics();
  // wind up to exactly ~100 km/h
  for (let i = 0; i < 12 / DT && car.kmh < 100; i++) {
    car.step(DT, { throttle: 1, brake: 0, steer: 0 }, { tc: true });
  }
  const v0 = car.speed;
  let dist = 0;
  for (let i = 0; i < 10 / DT; i++) {
    const prev = { x: car.x, z: car.z };
    car.step(DT, { throttle: 0, brake: 1, steer: 0 }, { abs: true });
    dist += Math.hypot(car.x - prev.x, car.z - prev.z);
    if (car.speed < 0.5) break;
  }
  check('100-0 braking in 25-55 m', v0 * 3.6 > 95 && dist < 55 && dist > 25,
    `${(v0 * 3.6).toFixed(0)} km/h → ${dist.toFixed(1)} m`);
}

// 3) steady corner: turn direction matches steer direction, no spin
{
  const car = new CarPhysics();
  sim(car, 5, () => ({ throttle: 0.8, brake: 0, steer: 0 }), { tc: true }); // ~140 km/h
  const heading0 = car.heading;
  sim(car, 4, () => ({ throttle: 0.55, brake: 0, steer: 0.4 }), { tc: true });
  const turned = car.heading - heading0;
  check('steer right → turns right (positive yaw)', turned > 0.2,
    `Δψ=${turned.toFixed(2)} rad, yaw=${car.yawRate.toFixed(2)} rad/s, v=${car.kmh.toFixed(0)} km/h`);
  check('corner is stable (no spin)', Math.abs(car.yawRate) < 1.0 && car.speed > 12,
    `yaw=${car.yawRate.toFixed(2)}`);
}

// 4) top speed on a long straight (45 s)
{
  const car = new CarPhysics();
  sim(car, 45, () => ({ throttle: 1, brake: 0, steer: 0 }), { tc: true });
  check('top speed 305-345 km/h', car.kmh > 305 && car.kmh < 345, `${car.kmh.toFixed(0)} km/h`);
  check('reaches 7th+ gear', car.gear >= 7, `gear ${car.gear}, rpm ${car.rpm.toFixed(0)}`);
}

// 5) 60 s chaos stability (random inputs, never NaN, bounded state)
{
  const car = new CarPhysics();
  let seed = 12345;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  sim(car, 60, () => ({
    throttle: rnd(), brake: rnd() > 0.7 ? rnd() : 0, steer: rnd() * 2 - 1, handbrake: rnd() > 0.97,
  }), { tc: rnd() > 0.5, abs: rnd() > 0.5 });
  check('60s chaos: finite state', Number.isFinite(car.x) && Number.isFinite(car.speed),
    `speed=${car.kmh.toFixed(0)} km/h damage=${(car.damage * 100).toFixed(0)}%`);
  check('speed bounded', car.speed < 110, `${(car.speed * 3.6).toFixed(0)} km/h`);
}

// 6) grass surface slows the car dramatically
{
  const car = new CarPhysics();
  sim(car, 8, () => ({ throttle: 1, brake: 0, steer: 0 }), { tc: true });
  const vDry = car.speed;
  car.setSurface('grass');
  sim(car, 4, () => ({ throttle: 1, brake: 0, steer: 0 }), { tc: true });
  check('grass slows car', car.speed < vDry * 0.72, `${(vDry * 3.6).toFixed(0)} → ${(car.speed * 3.6).toFixed(0)} km/h`);
  car.setSurface('track');
}

// 7) wet surface reduces grip: less yaw authority, more sliding
{
  const dry = new CarPhysics();
  sim(dry, 6, () => ({ throttle: 0.75, brake: 0, steer: 0.5 }), { tc: true });
  const wet = new CarPhysics();
  wet.setSurface('track', 1); // full wet
  sim(wet, 6, () => ({ throttle: 0.75, brake: 0, steer: 0.5 }), { tc: true });
  const dryLat = Math.abs(dry.vx * Math.cos(dry.heading) - dry.vz * Math.sin(dry.heading));
  const wetLat = Math.abs(wet.vx * Math.cos(wet.heading) - wet.vz * Math.sin(wet.heading));
  check('wet = lower grip (less yaw, more slide)',
    Math.abs(wet.yawRate) < Math.abs(dry.yawRate) && wetLat > dryLat * 1.2,
    `dry yaw ${dry.yawRate.toFixed(2)}/slide ${dryLat.toFixed(1)} vs wet ${wet.yawRate.toFixed(2)}/${wetLat.toFixed(1)}`);
}

// 8) TC off → wheelspin on launch; TC on → slip speed held near threshold
{
  const noTc = new CarPhysics();
  let maxSpin = 0;
  for (let i = 0; i < 3 / DT; i++) {
    noTc.step(DT, { throttle: 1, brake: 0, steer: 0 }, { tc: false });
    maxSpin = Math.max(maxSpin, noTc.wheelSpinSpeed);
  }
  const withTc = new CarPhysics();
  let maxSpinTc = 0;
  for (let i = 0; i < 3 / DT; i++) {
    withTc.step(DT, { throttle: 1, brake: 0, steer: 0 }, { tc: true });
    maxSpinTc = Math.max(maxSpinTc, withTc.wheelSpinSpeed);
  }
  check('TC off allows big wheelspin', maxSpin > 12, `slip speed=${maxSpin.toFixed(1)} m/s`);
  check('TC on holds slip near threshold', maxSpinTc < 12, `slip speed_tc=${maxSpinTc.toFixed(1)} m/s`);
}

// 9) collision impulse adds damage + changes velocity
{
  const car = new CarPhysics();
  sim(car, 5, () => ({ throttle: 1, brake: 0, steer: 0 }), { tc: true });
  const vBefore = car.speed;
  car.applyImpulse(-car.s.mass * 4, 0, 0, 1.2);
  check('impulse changes velocity + damage', car.damage > 0 && car.speed !== vBefore,
    `damage=${(car.damage * 100).toFixed(1)}%`);
}

// 10) reverse gear works
{
  const car = new CarPhysics();
  car.gear = -1;
  sim(car, 4, () => ({ throttle: 1, brake: 0, steer: 0 }), { tc: true });
  check('reverse moves backwards', car.forwardSpeed < -1.5, `v=${car.forwardSpeed.toFixed(1)} m/s`);
}

// 11) tire temperature + wear under sustained hard use
{
  const car = new CarPhysics();
  sim(car, 45, (c, t) => ({ throttle: 1, brake: 0, steer: Math.sin(t * 0.7) * 0.85 }), { tc: true });
  check('tires heat into operating window', car.tires.rear.temp > 80 || car.tires.front.temp > 80,
    `F ${car.tires.front.temp.toFixed(0)}°C R ${car.tires.rear.temp.toFixed(0)}°C`);
  check('tire wear accumulates', car.tires.rear.wear > 0.005, `wear=${(car.tires.rear.wear * 100).toFixed(2)}%`);
}

// 12) DRS: an open flap cuts drag → measurably faster over the same stretch
{
  const a = new CarPhysics();
  const b = new CarPhysics();
  for (let i = 0; i < 20 / DT; i++) {
    a.step(DT, { throttle: 1, brake: 0, steer: 0 }, { tc: true, drsAllowed: true });
    b.step(DT, { throttle: 1, brake: 0, steer: 0 }, { tc: true });
  }
  const v0 = a.kmh;
  for (let i = 0; i < 6 / DT; i++) {
    a.step(DT, { throttle: 1, brake: 0, steer: 0, drs: true }, { tc: true, drsAllowed: true });
    b.step(DT, { throttle: 1, brake: 0, steer: 0 }, { tc: true, drsAllowed: false });
  }
  check('DRS open pulls faster', a.drsOpen && a.kmh > b.kmh + 3,
    `${v0.toFixed(0)} → ${(a.kmh).toFixed(0)} km/h (DRS) vs ${(b.kmh).toFixed(0)} (closed)`);
}

// 13) slipstream: a full tow cuts drag for the chasing car
{
  const lead = new CarPhysics();
  const chase = new CarPhysics();
  for (let i = 0; i < 20 / DT; i++) {
    lead.step(DT, { throttle: 1, brake: 0, steer: 0 }, { tc: true });
    chase.step(DT, { throttle: 1, brake: 0, steer: 0 }, { tc: true });
  }
  for (let i = 0; i < 6 / DT; i++) {
    lead.step(DT, { throttle: 1, brake: 0, steer: 0 }, { tc: true });
    chase.step(DT, { throttle: 1, brake: 0, steer: 0 }, { tc: true, draft: 1 });
  }
  check('slipstream boosts the tow', chase.speed > lead.speed + 1.5,
    `${(chase.kmh).toFixed(0)} vs ${(lead.kmh).toFixed(0)} km/h at full draft`);
}

const failed = results.filter(r => !r.ok);
console.log(failed.length === 0 ? '\nALL PHYSICS TESTS PASSED' : `\n${failed.length} TEST(S) FAILED`);
process.exit(failed.length === 0 ? 0 : 1);