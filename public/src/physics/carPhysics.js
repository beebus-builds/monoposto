// ============================================================
// Vehicle physics — fixed-timestep bicycle model with:
//  - Slip-curve tire model (combined slip via friction ellipse)
//  - Per-axle wheel dynamics (real wheelspin / lockup, TC + ABS)
//  - Engine torque curve, 8-speed gearbox, differential
//  - Weight transfer, downforce, drag, rolling resistance
//  - Tire temperature + degradation, surface grip, damage
// Pure JS (no THREE) so it can be unit-tested in Node.
//
// Coordinate conventions (XZ plane, Y up):
//  heading ψ: forward = (sin ψ, cos ψ), right = (cos ψ, -sin ψ)
//  positive steer / yaw rate = turning right
// ============================================================

export const DEFAULT_SPEC = {
  // chassis
  mass: 795,             // kg (F1 minimum weight)
  wheelbase: 3.6,        // m
  cgHeight: 0.32,        // m
  inertiaZ: 1050,        // yaw inertia kg·m²
  wheelRadius: 0.36,     // m
  wheelInertia: 1.15,    // kg·m² per driven/braked axle (reflected)
  // engine (crank torque curve, interpolated)
  idleRpm: 3600,
  maxRpm: 13200,
  shiftUpRpm: 12700,
  shiftDownRpm: 7600,
  shiftTime: 0.055,      // s of torque cut per shift
  torqueRpm: [1500, 3000, 5000, 7000, 9000, 10500, 12000, 13200],
  torqueNm: [150, 245, 340, 410, 450, 468, 452, 398],
  engineBrakeNm: 55,     // base engine braking at crank
  // drivetrain
  gears: [4.9, 3.75, 3.0, 2.45, 2.05, 1.78, 1.62, 1.42],
  finalDrive: 3.4,
  reverseRatio: 11.0,
  maxReverseSpeed: 11,   // m/s
  // aero
  clAfront: 1.25,        // Cl·A front (m²)
  clArear: 1.75,         // Cl·A rear (m²)
  dragArea: 1.22,        // Cd·A (m²)
  rollingRes: 0.014,
  // aero devices — DRS + slipstream (tuning documented in docs/vehicle-physics.md)
  drsDragMul: 0.62,        // Cd·A multiplier with the DRS flap open
  drsDownforceMul: 0.78,   // Cl·A multiplier with the DRS flap open
  drsMinSpeed: 27,         // m/s (~97 km/h) activation floor
  drsFlapAnimRate: 10,     // 1/s exponential ease of the flap visual
  draftRange: 24,          // m — nose-to-tail gap where the tow fades out
  draftMinGap: 5,          // m — closer than this is dirty air, no tow
  draftDragMul: 0.70,      // Cd·A multiplier at full draft
  draftLateralMax: 2.2,    // m — max sideways miss for a usable tow
  // tires
  tireMu: 1.64,          // peak friction coefficient (dry slick, base)
  loadSensitivity: 0.075,// μ loss per unit of normalized extra load
  tireWearRate: 0.0028,
  optimalTemp: 94,       // °C
  // brakes
  brakeTorque: 4600,     // N·m per axle at full pedal
  brakeBiasFront: 0.62,
  // assists behavior
  tcSlipSpeed: 4.5,      // m/s of wheel slip before TC cuts in
  absSlipRatio: 0.22,
};

export const COMPOUNDS = {
  soft:   { grip: 1.035, wear: 1.55, color: '#ff2d2d', label: 'S' },
  medium: { grip: 1.0,   wear: 1.0,  color: '#ffcc00', label: 'M' },
  hard:   { grip: 0.965, wear: 0.62, color: '#e8e8e8', label: 'H' },
  wet:    { grip: 0.62,  wear: 1.2,  color: '#2d7bff', label: 'W' },
};

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }

/** Max steering angle (rad) available at a given speed — shared with the AI
 *  so its steering commands map to the same geometry as the player's. */
export function maxSteerAt(speed) {
  return 0.42 * (1 - clamp(speed / 110, 0, 0.62));
}

/**
 * Normalized tire slip curve. Rises smoothly to 1.0 at |x| = peak,
 * then falls to `fallTo` at large slip and stays there. C¹ continuous.
 * Lateral: peak ≈ 0.135 rad (~7.7°), fallTo 0.62 — breakaway is catchable.
 * Longitudinal: peak ≈ 0.16 ratio, fallTo 0.72 — spinning/locked tires keep
 * a sane fraction of grip (friction ellipse still applies on top).
 */
export function slipCurve(x, peak = 0.135, fallTo = 0.62) {
  const ax = Math.abs(x);
  if (ax <= peak) return Math.sign(x) * Math.sin((ax / peak) * Math.PI / 2);
  const t = Math.min(1, (ax - peak) / 1.2);
  const s = t * t * (3 - 2 * t); // smoothstep
  return Math.sign(x) * (1 - (1 - fallTo) * s);
}

function interpTable(xs, ys, x) {
  if (x <= xs[0]) return ys[0];
  const n = xs.length;
  if (x >= xs[n - 1]) return ys[n - 1];
  let i = 1;
  while (x > xs[i]) i++;
  const t = (x - xs[i - 1]) / (xs[i] - xs[i - 1]);
  return ys[i - 1] + (ys[i] - ys[i - 1]) * t;
}

export class CarPhysics {
  constructor(spec = {}, rng = null) {
    this.s = { ...DEFAULT_SPEC, ...spec };
    this.rng = rng || (() => Math.random());
    this.justShifted = 0; // 1 up, -1 down, 0 none (consumed by audio/FX each frame)
    this.reset(0, 0, 0);
  }

  reset(x, z, heading) {
    const s = this.s;
    this.x = x; this.z = z;
    this.heading = heading;
    this.vx = 0; this.vz = 0;          // world velocity
    this.yawRate = 0;
    this.steer = 0;                     // actual steering angle (rad, smoothed)
    this.gear = 1;                      // 1..8 forward, -1 reverse
    this.rpm = s.idleRpm;
    this.shiftTimer = 0;
    this.omegaRear = 0;                 // rear wheel angular velocity (rad/s)
    this.omegaFront = 0;                // front wheel angular velocity
    this.throttleOut = 0;               // post-TC throttle actually applied
    this.brakeOut = 0;                  // post-ABS brake
    this.slipFront = 0; this.slipRear = 0;   // 0..1 slip magnitudes (audio/FX)
    this.wheelSpinSpeed = 0;            // m/s of rear wheel slip (FX)
    this.latAccel = 0; this.longAccel = 0;   // body-frame accelerations (visuals/G-force)
    this.tires = {
      front: { temp: 72, wear: 0 },
      rear: { temp: 72, wear: 0 },
    };
    this.compound = 'medium';
    this.damage = 0;                    // 0..1
    this.retired = false;
    this.stalled = false;               // engine died (big collision)
    this.offTrack = false;
    this.surface = 'track';             // track | grass | pit
    this.wet = 0;                       // 0 dry .. 1 full wet
    this.prevAx = 0;                    // previous-step longitudinal accel (weight transfer)
    this.lastImpact = 0;                // impulse magnitude of latest collision (FX/audio)
    this.distance = 0;                  // odometer
    this.justShifted = 0;
    this.drsOpen = false;               // DRS flap currently open
    this.drsAvailable = false;          // race layer says the zone is live here
    this.draft = 0;                     // 0..1 slipstream effectiveness
  }

  get speed() { return Math.hypot(this.vx, this.vz); }
  get forwardSpeed() {
    return this.vx * Math.sin(this.heading) + this.vz * Math.cos(this.heading);
  }
  get kmh() { return this.speed * 3.6; }

  setCompound(name) {
    if (COMPOUNDS[name]) this.compound = name;
  }

  setSurface(surface, wet = this.wet) {
    this.surface = surface;
    this.wet = wet;
  }

  // ---- engine -------------------------------------------------
  torqueAt(rpm) {
    const s = this.s;
    let t = interpTable(s.torqueRpm, s.torqueNm, rpm);
    // hybrid boost: small extra torque in the mid band
    t += 26 * Math.exp(-(((rpm - 8200) / 2600) ** 2));
    return t * (1 - 0.5 * this.damage);
  }

  /** Signed total gear ratio (includes final drive). Negative = reverse. */
  gearRatio(gear) {
    const s = this.s;
    if (gear === -1) return -s.reverseRatio;
    return s.gears[clamp(gear - 1, 0, s.gears.length - 1)] * s.finalDrive;
  }

  updateGearbox(dt, wheelOmega) {
    const s = this.s;
    this.justShifted = 0;
    if (this.shiftTimer > 0) { this.shiftTimer -= dt; return; }
    const ratio = Math.abs(this.gearRatio(this.gear));
    const rpmWheel = Math.abs(wheelOmega) * 60 / (2 * Math.PI);
    let rpm = rpmWheel * ratio;
    if (Math.abs(this.forwardSpeed) < 0.4) rpm = s.idleRpm;
    this.rpm = clamp(rpm, s.idleRpm * 0.92, s.maxRpm + 200);

    if (this.gear === -1) return;
    if (this.rpm > s.shiftUpRpm && this.gear < s.gears.length) {
      this.gear++; this.shiftTimer = s.shiftTime; this.justShifted = 1;
    } else if (this.rpm < s.shiftDownRpm && this.gear > 1 && this.forwardSpeed > 4) {
      this.gear--; this.shiftTimer = s.shiftTime; this.justShifted = -1;
    }
  }

  // ---- main step ------------------------------------------------
  /**
   * @param dt fixed timestep (s)
   * @param input {throttle 0..1, brake 0..1, steer -1..1 (right+), handbrake bool, drs bool}
   * @param env {gripMul, tc, abs, stability, drsAllowed bool, draft 0..1}
   */
  step(dt, input, env = {}) {
    const s = this.s;
    const grip = env.gripMul != null ? env.gripMul : 1;
    this.lastImpact = 0;

    if (this.retired) input = { throttle: 0, brake: 1, steer: 0 };

    // --- steering: rate-limited, faster at low speed, reduced authority at high speed
    const steerCmd = clamp(input.steer || 0, -1, 1);
    const speed = this.speed;
    const maxSteer = maxSteerAt(speed);   // rad (~24° → 9°)
    const steerRate = 4.0 + 5.5 * clamp(1 - speed / 40, 0, 1);
    const steerTarget = steerCmd * maxSteer;
    this.steer += clamp(steerTarget - this.steer, -steerRate * dt, steerRate * dt);

    // --- aero devices: DRS state machine + slipstream draft ----------------
    // The race layer supplies drsAllowed (inside a live DRS zone) and draft
    // (tow from the car ahead). The flap opens on request above the activation
    // speed and closes on brake, lift, zone exit or leaving the racing surface.
    this.drsAvailable = env.drsAllowed !== false && this.surface === 'track' && !this.retired;
    const drsWanted = !!input.drs;
    const drsSpeedOk = this.speed >= s.drsMinSpeed;
    const drsBraked = (input.brake || 0) > 0.1;
    if (drsWanted && this.drsAvailable && drsSpeedOk && !drsBraked) this.drsOpen = true;
    else if (!drsWanted || !this.drsAvailable || !drsSpeedOk || drsBraked) this.drsOpen = false;
    this.draft = clamp(env.draft || 0, 0, 1);

    // --- body-frame velocities
    const sh = Math.sin(this.heading), ch = Math.cos(this.heading);
    const vLong = this.vx * sh + this.vz * ch;         // + forward
    const vLat = this.vx * ch - this.vz * sh;          // + right
    const w = this.yawRate;

    // --- vertical loads (static + transfer from prev-step accel + downforce)
    const g = 9.81;
    const m = s.mass;
    const L = s.wheelbase;
    const lf = L * 0.46, lr = L * 0.54;              // CG slightly forward of center
    const v2 = speed * speed;
    const dfTotal = 0.5 * 1.225 * (s.clAfront + s.clArear) * v2 *
      (this.drsOpen ? s.drsDownforceMul : 1);
    let fzF = m * g * (lr / L) - m * this.prevAx * s.cgHeight / L + dfTotal * 0.42;
    let fzR = m * g * (lf / L) + m * this.prevAx * s.cgHeight / L + dfTotal * 0.58;
    fzF = Math.max(200, fzF); fzR = Math.max(200, fzR);

    // --- surface & tire state
    const surfMu = this.surface === 'grass' ? 0.30 : 1.0;
    const wetMu = lerp(1.0, this.compound === 'wet' ? 1.08 : 0.62, this.wet);
    const compoundGrip = COMPOUNDS[this.compound]?.grip ?? 1;
    const tempFactor = (tire) => {
      const d = (tire.temp - s.optimalTemp) / 46;
      return 0.74 + 0.28 * Math.exp(-d * d);
    };
    const wearFactor = (tire) => 1 - 0.38 * tire.wear * tire.wear;
    const muOf = (fz, tire) => {
      const ref = m * g * 0.5;
      const load = 1 - s.loadSensitivity * Math.max(0, fz / ref - 1);
      return s.tireMu * surfMu * wetMu * compoundGrip * load *
        tempFactor(tire) * wearFactor(tire) * grip;
    };
    const muF = muOf(fzF, this.tires.front);
    const muR = muOf(fzR, this.tires.rear);

    // --- engine / drivetrain ------------------------------------
    const r = s.wheelRadius;
    const reverseMode = this.gear === -1;
    let throttle = clamp(input.throttle || 0, 0, 1);
    const brakePedal = clamp(input.brake || 0, 0, 1);

    if (this.stalled) {
      if (this.speed < 3) this.stalled = false; // bump-start
      throttle = 0;
    }

    // Wheel torque (positive = forward push). Reverse gear inverts direction.
    let wheelTorque = 0;
    if (reverseMode) {
      if (throttle > 0.1 && vLong <= 0.3 && vLong > -s.maxReverseSpeed) {
        wheelTorque = -this.torqueAt(s.idleRpm + 2600) * throttle * 0.85;
      } else if (brakePedal > 0.1 && vLong >= -0.3) {
        wheelTorque = this.torqueAt(s.idleRpm + 2200) * brakePedal * 0.5; // brake out of reverse
      } else if (brakePedal > 0.1 && vLong < -0.3) {
        wheelTorque = this.torqueAt(s.idleRpm + 2600) * brakePedal;       // slow the reverse
      }
      // coasting in R: mild engine braking
      if (throttle <= 0.1 && brakePedal <= 0.1 && Math.abs(vLong) > 0.3) {
        wheelTorque = Math.sign(vLong) * 260;
      }
    } else if (this.shiftTimer > 0) {
      wheelTorque = 0;
    } else if (throttle > 0.02 && vLong > -0.5) {
      wheelTorque = this.torqueAt(Math.max(this.rpm, s.idleRpm)) * throttle * Math.abs(this.gearRatio(this.gear));
      if (Math.abs(vLong) < 0.6) wheelTorque += 340 * throttle; // launch creep
    } else if (throttle < 0.08) {
      // engine braking
      wheelTorque = -(s.engineBrakeNm + this.rpm * 0.016) * clamp(speed / 6, 0, 1) * Math.abs(this.gearRatio(this.gear)) * 0.25;
    }

    // --- brakes --------------------------------------------------
    let brakeFront = brakePedal * s.brakeTorque * s.brakeBiasFront;
    let brakeRear = brakePedal * s.brakeTorque * (1 - s.brakeBiasFront) * 0.8;
    if (input.handbrake) { brakeRear += s.brakeTorque * 0.55; brakeFront = 0; }

    // --- rear wheel dynamics (drive + rear brake) ----------------
    this.throttleOut = throttle;
    let slipSpeedR = this.omegaRear * r - vLong;
    let fxR = muR * fzR * slipCurve(clamp(slipSpeedR / Math.max(Math.abs(vLong), 1.2), -3, 3), 0.16, 0.72);
    let dOmegaR = (wheelTorque - fxR * r) / s.wheelInertia;
    if (brakeRear > 0) {
      const brakeDecel = brakeRear / s.wheelInertia;
      if (Math.abs(this.omegaRear) > 0.5) dOmegaR -= brakeDecel * Math.sign(this.omegaRear);
    }
    this.omegaRear += dOmegaR * dt;
    // clamp runaway wheelspin / lockup
    const maxSpin = vLong + 34;
    if (this.omegaRear * r > maxSpin) this.omegaRear = maxSpin / r;
    if (this.omegaRear * r < vLong - 30) this.omegaRear = (vLong - 30) / r;
    // Traction control: hard-cap wheel speed so slip stays near tcSlipSpeed.
    // (Post-integration clamp — stable, no torque oscillation.)
    if (env.tc !== false && !reverseMode && throttle > 0.15 && wheelTorque > 0) {
      const omegaTC = (Math.max(vLong, 0) + s.tcSlipSpeed) / r;
      if (this.omegaRear > omegaTC) {
        this.omegaRear = omegaTC;
        this.throttleOut = Math.min(this.throttleOut, throttle * 0.6);
      }
    }
    if (Math.abs(vLong) < 0.4 && Math.abs(this.omegaRear * r - vLong) < 0.4) {
      this.omegaRear = vLong / r;
    }

    // recompute rear force with updated wheel speed
    slipSpeedR = this.omegaRear * r - vLong;
    fxR = muR * fzR * slipCurve(clamp(slipSpeedR / Math.max(Math.abs(vLong), 1.2), -3, 3), 0.16, 0.72);
    this.wheelSpinSpeed = Math.abs(slipSpeedR);
    this.slipRear = clamp(Math.abs(slipSpeedR) / Math.max(Math.abs(vLong), 1.2) * 1.4, 0, 1);

    // --- front wheel dynamics (brake / ABS) -----------------------
    let slipSpeedF = this.omegaFront * r - vLong;
    let fxFront = muF * fzF * slipCurve(clamp(slipSpeedF / Math.max(Math.abs(vLong), 1.2), -3, 3), 0.16, 0.72);
    let dOmegaF = -fxFront * r / s.wheelInertia;
    if (brakeFront > 0) {
      const brakeDecel = brakeFront / s.wheelInertia;
      dOmegaF -= brakeDecel * Math.sign(this.omegaFront || 1);
    }
    this.omegaFront += dOmegaF * dt;
    if (this.omegaFront * r < vLong - 30) this.omegaFront = (vLong - 30) / r;

    // ABS: release brake when locking
    this.brakeOut = brakePedal;
    if (env.abs !== false && brakePedal > 0.15 && vLong > 3) {
      const lockRatio = (vLong - this.omegaFront * r) / Math.max(vLong, 1.2);
      if (lockRatio > s.absSlipRatio) {
        this.brakeOut = brakePedal * 0.35; // pulse-release feedback
        brakeFront *= 0.3;
        this.omegaFront += (brakeFront / s.wheelInertia) * dt * 2.4; // recover wheel
      }
    }
    if (brakeFront <= 0 && Math.abs(vLong) > 0.5) {
      // free rolling: match wheel to ground speed
      this.omegaFront = vLong / r;
      fxFront = 0;
    } else {
      slipSpeedF = this.omegaFront * r - vLong;
      fxFront = muF * fzF * slipCurve(clamp(slipSpeedF / Math.max(Math.abs(vLong), 1.2), -3, 3), 0.16, 0.72);
    }
    this.slipFront = clamp(Math.abs(slipSpeedF) / Math.max(Math.abs(vLong), 1.2) * 1.5, 0, 1);

    // --- lateral tire forces --------------------------------------
    const vRef = Math.max(Math.abs(vLong), 0.9);
    const alphaF = Math.atan2(vLat + w * lf, vRef) - this.steer * Math.sign(vLong || 1);
    const alphaR = Math.atan2(vLat - w * lr, vRef);
    // parking-speed blend: tires need some motion to generate force
    const parkFactor = clamp(Math.abs(vLong) / 2.5, 0, 1);
    let fyF = -muF * fzF * slipCurve(alphaF) * parkFactor;
    let fyR = -muR * fzR * slipCurve(alphaR) * parkFactor;

    // combined-slip friction ellipse
    const limF = muF * fzF, limR = muR * fzR;
    const magF = Math.hypot(fxFront, fyF);
    if (magF > limF && magF > 0.01) { const k = limF / magF; fxFront *= k; fyF *= k; }
    const magR = Math.hypot(fxR, fyR);
    if (magR > limR && magR > 0.01) { const k = limR / magR; fxR *= k; fyR *= k; }

    // --- resistive forces ------------------------------------------
    // DRS opens the flap (drag cut, some downforce loss); a clean tow behind
    // another car scales drag toward draftDragMul at full draft.
    const dragMul = (this.drsOpen ? s.drsDragMul : 1) * lerp(1, s.draftDragMul, this.draft);
    const drag = 0.5 * 1.225 * s.dragArea * v2 * dragMul * (this.surface === 'grass' ? 3.2 : 1);
    const roll = s.rollingRes * (fzF + fzR) * (this.surface === 'grass' ? 5.0 : 1);
    const dir = Math.sign(vLong) || 0;
    let fLongTotal = fxR + fxFront - drag * dir - roll * dir;
    if (this.surface === 'grass' && speed > 4) {
      fLongTotal += (this.rng() - 0.5) * speed * 26; // roughness
    }
    const fLatTotal = fyF + fyR;

    // --- integrate body ------------------------------------------------
    const aLong = fLongTotal / m;
    const aLat = fLatTotal / m;
    const axWorld = aLong * sh + aLat * ch;
    const azWorld = aLong * ch - aLat * sh;
    this.vx += axWorld * dt;
    this.vz += azWorld * dt;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.distance += speed * dt;

    // yaw dynamics
    let moment = lf * fyF * Math.cos(this.steer) - lr * fyR;
    // Stability control: catches genuine spins without fighting legitimate
    // low-grip cornering (alphaR of 0.25-0.4 rad is normal on wet tyres).
    // alphaR < 0 = rear sliding left (over-rotating right): correction moment
    // takes the sign of alphaR, same direction as the natural tyre correction.
    if (env.stability !== false) {
      const spinRisk = Math.abs(alphaR) * clamp(speed / 25, 0, 1);
      if (spinRisk > 0.34) {
        const corr = clamp((spinRisk - 0.34) * m * speed * 0.35, 0, 3200);
        moment += Math.sign(alphaR) * corr;
        this.throttleOut *= 0.8;
      }
    }
    moment -= w * 240; // yaw damping
    if (this.damage > 0.25) moment += (this.rng() - 0.5) * this.damage * 900;
    this.yawRate += (moment / s.inertiaZ) * dt;
    this.yawRate = clamp(this.yawRate, -3.4, 3.4);
    this.heading += this.yawRate * dt;
    if (this.heading > Math.PI) this.heading -= 2 * Math.PI;
    if (this.heading < -Math.PI) this.heading += 2 * Math.PI;

    this.latAccel = aLat; this.longAccel = aLong;
    this.prevAx = aLong;
    this.dbg = { alphaF, alphaR, fyF, fyR, fxR, fxFront, fzF, fzR, muF, muR, moment, drsOpen: this.drsOpen, draft: this.draft };

    // --- gearbox update
    this.updateGearbox(dt, this.omegaRear);

    // --- tire temperature & wear ------------------------------------
    // Temperature relaxes toward a target set by instantaneous slip intensity.
    const ambient = lerp(24, 18, this.wet);
    for (const key of ['front', 'rear']) {
      const tire = this.tires[key];
      const slip = key === 'front' ? this.slipFront : this.slipRear;
      const alpha = Math.abs(key === 'front' ? alphaF : alphaR);
      const intensity = clamp(
        (slip * 1.7 + clamp(alpha * 3.2, 0, 1.2)) * clamp(speed / 32, 0, 1.25), 0, 1.6);
      const target = ambient + 16 + intensity * 68;   // ~40°C idle → ~135°C maximum abuse
      const tau = target > tire.temp ? 20 : 48;       // heats faster than it cools
      tire.temp += (target - tire.temp) * (1 - Math.exp(-dt / tau));
      tire.temp = clamp(tire.temp, ambient - 4, 165);
      const wearDemand = (slip * 0.85 + clamp(alpha * 2.4, 0, 1) * 0.5) * clamp(speed / 38, 0.15, 1.4);
      tire.wear = clamp(tire.wear + wearDemand * s.tireWearRate * (COMPOUNDS[this.compound]?.wear ?? 1) * dt, 0, 1);
    }

    if (this.damage >= 1) this.retired = true;
    return this;
  }

  // ---- collisions -------------------------------------------------
  /** Apply an impulse (N·s) at a world-space offset (rx, rz) from CG. */
  applyImpulse(jx, jz, rx, rz) {
    const m = this.s.mass;
    this.vx += jx / m;
    this.vz += jz / m;
    const torque = rx * jz - rz * jx;
    this.yawRate += (torque / this.s.inertiaZ) * 0.9;
    const mag = Math.hypot(jx, jz);
    this.damage = clamp(this.damage + mag / 52000, 0, 1);
    this.lastImpact = Math.max(this.lastImpact, mag);
    if (mag > 9000) this.stalled = true;
  }

  translate(dx, dz) { this.x += dx; this.z += dz; }

  /** Bounce off a wall with the given world-space normal. Returns impact speed. */
  reflect(normalX, normalZ, restitution = 0.25) {
    const vn = this.vx * normalX + this.vz * normalZ;
    if (vn >= 0) return 0;
    const j = -(1 + restitution) * vn * this.s.mass;
    this.damage = clamp(this.damage + Math.abs(vn) / 70, 0, 1);
    this.lastImpact = Math.max(this.lastImpact, Math.abs(vn) * this.s.mass);
    if (Math.abs(vn) > 14) this.stalled = true;
    this.vx += (j * normalX) / this.s.mass;
    this.vz += (j * normalZ) / this.s.mass;
    this.vx *= 0.82; this.vz *= 0.82;  // scrub speed
    this.yawRate *= 0.6;
    return Math.abs(vn);
  }
}