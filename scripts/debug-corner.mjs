import { CarPhysics } from '../public/src/physics/carPhysics.js';
const DT = 1 / 120;
const car = new CarPhysics();
for (let i = 0; i < 5 / DT; i++) car.step(DT, { throttle: 0.8, brake: 0, steer: 0 }, { tc: true });
console.log(`start: v=${car.kmh.toFixed(0)} km/h heading=${car.heading.toFixed(3)}`);
for (let i = 0; i < 3 / DT; i++) {
  car.step(DT, { throttle: 0.55, brake: 0, steer: 0.4 }, { tc: true });
  if (i % 15 === 0) {
    const d = car.dbg;
    const sh = Math.sin(car.heading), ch = Math.cos(car.heading);
    const vLong = car.vx * sh + car.vz * ch;
    const vLat = car.vx * ch - car.vz * sh;
    console.log(
      `t=${(i * DT).toFixed(2)} v=${car.kmh.toFixed(0)} yaw=${car.yawRate.toFixed(2)} ` +
      `vLat=${vLat.toFixed(1)} aF=${d.alphaF.toFixed(2)} aR=${d.alphaR.toFixed(2)} ` +
      `fyF=${d.fyF.toFixed(0)} fyR=${d.fyR.toFixed(0)} M=${d.moment.toFixed(0)} ` +
      `fzF=${d.fzF.toFixed(0)} fzR=${d.fzR.toFixed(0)}`
    );
  }
}