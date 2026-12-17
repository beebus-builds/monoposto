import { CarPhysics } from '../public/src/physics/carPhysics.js';
const DT = 1 / 120;

console.log('--- ACCEL timeline (TC on) ---');
{
  const car = new CarPhysics();
  for (let i = 0; i < 12 / DT; i++) {
    car.step(DT, { throttle: 1, brake: 0, steer: 0 }, { tc: true });
    if (i % 120 === 0) {
      console.log(`t=${(i * DT).toFixed(0)}s v=${car.kmh.toFixed(0)} gear=${car.gear} rpm=${car.rpm.toFixed(0)} spin=${car.wheelSpinSpeed.toFixed(1)} thrOut=${car.throttleOut.toFixed(2)}`);
    }
  }
}

console.log('--- BRAKE from 200 km/h (ABS on) ---');
{
  const car = new CarPhysics();
  for (let i = 0; i < 14 / DT; i++) car.step(DT, { throttle: 1, brake: 0, steer: 0 }, { tc: true });
  console.log(`start brake at ${car.kmh.toFixed(0)} km/h, gear ${car.gear}`);
  let dist = 0;
  for (let i = 0; i < 8 / DT; i++) {
    const px = car.x, pz = car.z;
    car.step(DT, { throttle: 0, brake: 1, steer: 0 }, { abs: true });
    dist += Math.hypot(car.x - px, car.z - pz);
    if (i % 60 === 0) {
      console.log(`t=${(i * DT).toFixed(2)}s v=${car.kmh.toFixed(0)} dist=${dist.toFixed(1)} slipF=${car.slipFront.toFixed(2)} brakeOut=${car.brakeOut.toFixed(2)} omegaF=${car.omegaFront.toFixed(1)}`);
    }
    if (car.speed < 0.5) { console.log(`STOPPED after ${dist.toFixed(1)} m`); break; }
  }
}