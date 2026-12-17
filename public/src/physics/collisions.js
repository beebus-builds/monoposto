// ============================================================
// Vehicle collisions — car-vs-car (2-circle capsule per car) and
// car-vs-barrier (track edges). Impulses feed CarPhysics so
// damage, yaw kicks and speed scrub all behave consistently.
// Pure JS — usable in headless tests.
// ============================================================

import { ROAD_HALF, PIT_OFFSET } from '../tracks/trackData.js';

const CAR_RADIUS = 1.42;        // collision circle radius
const AXLE_OFFSET = 1.45;       // front/rear circle offset from CG
const WALL_MARGIN = 3.4;        // barrier distance beyond road edge

/** World-space collision circles for a car-like body. */
export function carCircles(x, z, heading) {
  const sh = Math.sin(heading), ch = Math.cos(heading);
  return [
    { x: x + sh * AXLE_OFFSET, z: z + ch * AXLE_OFFSET, r: CAR_RADIUS },
    { x: x - sh * AXLE_OFFSET, z: z - ch * AXLE_OFFSET, r: CAR_RADIUS },
  ];
}

/**
 * Resolve car-vs-car overlaps. `bodies` is an array of
 * { car (CarPhysics), x, z, heading, id }.
 * Returns the largest impact magnitude this step (for FX/audio).
 */
export function resolveCarCollisions(bodies) {
  let maxImpact = 0;
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i], b = bodies[j];
      if (a.car.retired && b.car.retired) continue;
      const ca = carCircles(a.x, a.z, a.heading);
      const cb = carCircles(b.x, b.z, b.heading);
      for (const pa of ca) {
        for (const pb of cb) {
          const dx = pb.x - pa.x, dz = pb.z - pa.z;
          const minD = pa.r + pb.r;
          const d2 = dx * dx + dz * dz;
          if (d2 >= minD * minD || d2 < 1e-6) continue;
          const d = Math.sqrt(d2);
          const nx = dx / d, nz = dz / d;
          const overlap = minD - d;

          // positional separation (half each)
          a.car.translate(-nx * overlap * 0.5, -nz * overlap * 0.5);
          b.car.translate(nx * overlap * 0.5, nz * overlap * 0.5);

          // relative velocity along the normal
          const rvx = b.car.vx - a.car.vx, rvz = b.car.vz - a.car.vz;
          const vn = rvx * nx + rvz * nz;
          if (vn < 0) {
            const restitution = 0.12;
            const mA = a.car.s.mass, mB = b.car.s.mass;
            const jImp = (-(1 + restitution) * vn) / (1 / mA + 1 / mB);
            const jx = jImp * nx, jz = jImp * nz;
            // contact offsets relative to each CG (for yaw kicks)
            const rax = pa.x - a.x, raz = pa.z - a.z;
            const rbx = pb.x - b.x, rbz = pb.z - b.z;
            a.car.applyImpulse(-jx, -jz, rax, raz);
            b.car.applyImpulse(jx, jz, rbx, rbz);
            // tangential scrub
            const tvx = rvx - vn * nx, tvz = rvz - vn * nz;
            const tm = Math.hypot(tvx, tvz);
            if (tm > 0.4) {
              const ft = Math.min(tm * 40, 2600);
              a.car.applyImpulse((tvx / tm) * ft * 0.5, (tvz / tm) * ft * 0.5, rax, raz);
              b.car.applyImpulse((-tvx / tm) * ft * 0.5, (-tvz / tm) * ft * 0.5, rbx, rbz);
            }
            maxImpact = Math.max(maxImpact, Math.abs(jImp));
          }
        }
      }
    }
  }
  return maxImpact;
}

/**
 * Keep a car inside the barriers: reflects off the wall when the car
 * crosses the barrier line. Uses the track centerline frame.
 * Inside the pit-lane zone the left barrier opens up so cars can use the
 * pit lane (which sits outside the main barriers); the right barrier stays.
 * Returns impact speed (0 if no wall contact).
 */
export function resolveBarrier(track, body, idx, latOffset) {
  const { car } = body;
  const i = ((idx % track.N) + track.N) % track.N;
  const inPit = track.pit.mask[i] === 1;
  const rightLimit = ROAD_HALF + WALL_MARGIN;
  const leftLimit = inPit ? PIT_OFFSET + 4.2 : rightLimit;
  let limit, sign;
  if (latOffset > rightLimit) { limit = rightLimit; sign = 1; }
  else if (latOffset < -leftLimit) { limit = leftLimit; sign = -1; }
  else return 0;
  const s = track.sides[i];
  // normal points back toward the centerline
  const nx = -s.x * sign, nz = -s.z * sign;
  const impact = car.reflect(nx, nz, 0.22);
  // push back inside
  const excess = Math.abs(latOffset) - limit;
  car.translate(-s.x * sign * excess, -s.z * sign * excess);
  return impact;
}