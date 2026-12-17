// ============================================================
// AI race driver — drives the same CarPhysics as the player.
//
//  - follows the track's racing line via pure pursuit + curvature feedforward
//  - tracks the precomputed speed profile with brake-point lookahead
//  - overtakes, defends, follows at a safe gap, avoids incidents
//  - seeded "mistakes" (lifts, overcooked entries, locks) scaled by skill
//  - pit-stop strategy: plans a stop lap, boxes, services, rejoins
//  - respects safety car / yellow flags / formation / countdown
//
// Deterministic given (seed, fixed dt, same world) — used for both
// single-player and locally-simulated multiplayer AI fill.
// ============================================================

import { clamp, wrapAngle, nearestSample, linePoint, lateralOffsetAt,
  surfaceAt, inPitZone, ROAD_HALF, PIT_OFFSET } from '../tracks/trackData.js';
import { maxSteerAt } from '../physics/carPhysics.js';

const AI_HZ = 30;                 // control update rate
const AI_DT = 1 / AI_HZ;

export function createAiDriver(opts = {}) {
  const {
    skill = 0.8,                 // 0..1 driving skill
    aggression = 0.5,            // 0..1 overtaking/defense eagerness
    consistency = 0.8,           // 0..1 mistake resistance
    pace = 0.95,                 // target-speed multiplier
    mistakeScale = 1,
    rng = Math.random,
    name = 'AI',
  } = opts;

  return {
    name, skill, aggression, consistency, pace, mistakeScale, rng,
    // runtime state (reset per session)
    reset() {
      this.lastIdx = 0;
      this.noise = 0;
      this.mistake = null;         // {type, t}
      this.pitMode = 'none';       // none | inlane | stopped | exiting
      this.pitPlan = null;         // {lap, compound}
      this.pitted = false;
      this.pitViolTime = 0;
      this.stuckTime = 0;
      this.recover = 0;            // recovery timer (pivot back onto track)
      this.misalign = 0;           // sustained misalignment timer
      this.reactTimer = 0;         // start reaction delay
      this.acc = 0;                // control-rate accumulator
      this.input = { throttle: 0, brake: 0, steer: 0 };
      this.laneIdx = 0;            // current pit-lane spline index
      this.serviceLeft = 0;
      this.lastSteerSign = 1;
      this.launchLat = null;       // grid-slot lateral held during the launch
      this.retiredTime = 0;        // wrecked-car marshal timer
      this.offTrackTime = 0;       // far-off-track emergency timer
      this.pitAttempts = 0;        // box-stop attempts (misses retry, then abandon)
    },
  };
}

/** Plan a pit stop for this driver (called by the session at race start). */
export function planPitStop(driver, totalLaps, rng = Math.random) {
  if (totalLaps < 4) {
    driver.pitPlan = rng() < 0.5 ? null : { lap: 1 + Math.floor(rng() * (totalLaps - 1)), compound: 'medium' };
  } else {
    const lap = 1 + Math.floor(rng() * (totalLaps - 2));
    const r = rng();
    const compound = r < 0.4 ? 'soft' : r < 0.8 ? 'medium' : 'hard';
    driver.pitPlan = { lap, compound };
  }
}

/**
 * Advance the driver. Call every physics step; internally throttled to AI_HZ.
 * @param driver  from createAiDriver
 * @param car     CarPhysics instance
 * @param track   Track from buildTrack
 * @param world   { cars: [{x,z,heading,speed,idx,progress,retired,id}], flags: {sc, yellowFrom, yellowTo, phase} }
 *                phase: 'grid' | 'formation' | 'countdown' | 'racing' | 'finished'
 */
export function aiUpdate(driver, car, track, world, dt) {
  driver.acc += dt;
  if (driver.acc < AI_DT) return driver.input;
  driver.acc = 0;

  const phase = world.flags?.phase || 'racing';
  const rng = driver.rng;

  // ---------- countdown: hold on the grid ----------
  if (phase === 'countdown' || phase === 'grid') {
    driver.input = { throttle: 0, brake: 1, steer: 0 };
    return driver.input;
  }

  // ---------- locate on track ----------
  const near = nearestSample(track, car.x, car.z, driver.lastIdx, 60);
  driver.lastIdx = near.idx;
  const idx = near.idx;
  const lat = lateralOffsetAt(track, idx, car.x, car.z);
  const surface = surfaceAt(track, idx, lat);
  car.setSurface(surface, car.wet);

  // remember the launch lateral (grid slot) once per session
  if (driver.launchLat == null) driver.launchLat = lat;

  const vLong = car.forwardSpeed;
  const speed = car.speed;

  // ---------- finished: roll to a stop ----------
  if (phase === 'finished') {
    driver.input = { throttle: 0, brake: speed > 1 ? 0.5 : 0, steer: 0 };
    return driver.input;
  }

  // ---------- wrecked: marshal recovery ----------
  // (the session does the same for the player, with a message + penalty)
  if (car.retired) {
    driver.retiredTime += AI_DT;
    driver.input = { throttle: 0, brake: 1, steer: 0 };
    if (driver.retiredTime > 3.0) {
      const i = driver.lastIdx;
      const p = track.points[i];
      const tg = track.tangents[i];
      const comp = car.compound;
      car.reset(p.x, p.z, Math.atan2(tg.x, tg.z));
      car.setCompound(comp);
      car.damage = 0.35;                       // limps home on a repaired chassis
      driver.retiredTime = 0;
      driver.misalign = 0;
      driver.stuckTime = 0;
      driver.launchLat = null;                 // re-init launch blend at new spot
    }
    return driver.input;
  }

  // the session keeps the current lap on the car object (or the world view)
  const myLap = world.selfRef?.lap ?? car.lap ?? 0;

  // ---------- stuck / misalignment recovery (runs in every mode) ----------
  if (phase === 'racing' && surface !== 'pit' && speed < 1.3 && !car.retired) {
    driver.stuckTime += AI_DT;
  } else {
    driver.stuckTime = Math.max(0, driver.stuckTime - AI_DT * 2);
  }
  if (driver.stuckTime > 3.5 && driver.recover <= 0) {
    driver.recover = 3.0;
    driver.stuckTime = 0;
    driver.misalign = 0;
  }
  // recovery: scrub speed and pivot back onto the track direction, then creep away
  if (driver.recover > 0) {
    driver.recover -= AI_DT;
    const tg = track.tangents[driver.lastIdx];
    const trackHeading = Math.atan2(tg.x, tg.z);
    const herr = wrapAngle(trackHeading - car.heading);
    car.vx *= 0.9; car.vz *= 0.9;
    car.yawRate = 0;
    if (Math.abs(herr) > 0.35) {
      car.heading += clamp(herr * 2.2 * AI_DT, -1.5 * AI_DT, 1.5 * AI_DT);
      driver.input = { throttle: 0, brake: 0.25, steer: 0 };
    } else {
      car.gear = 1;
      driver.input = { throttle: 0.35, brake: 0, steer: clamp(herr * 1.5, -0.4, 0.4) };
    }
    if (driver.recover <= 0) car.gear = 1;
    return driver.input;
  }

  // ---------- pit lane handling ----------
  const pit = track.pit;
  if (driver.pitMode === 'inlane' || driver.pitMode === 'stopped' || driver.pitMode === 'exiting') {
    return pitControl(driver, car, track, world, idx, dt);
  }
  // decide to dive into the pits: start the braking approach ~350 m out.
  // Guard: only commit when on the road at a sane speed — never pit while
  // spinning or barrier-scraping. A missed box stop retries at most twice,
  // then the plan is abandoned so the car races to the flag.
  if (driver.pitPlan && !driver.pitted && myLap >= driver.pitPlan.lap &&
      phase === 'racing' && !world.flags?.sc) {
    if (driver.pitAttempts > 2) {
      driver.pitPlan = null;
    } else {
      const toEntry = (pit.entryIdx - idx + track.N) % track.N;
      if (toEntry <= pit.approach && Math.abs(lat) < ROAD_HALF + 0.5 && car.speed < 78) {
        driver.pitMode = 'inlane';
        driver.laneIdx = 0;
        driver.pitAttempts++;
      }
    }
  }

  // ---------- target speed ----------
  const tireWear = (car.tires.front.wear + car.tires.rear.wear) * 0.5;
  const tireTempFactor = tireGripFactor(car);
  let paceFactor = driver.pace * (0.93 + driver.skill * 0.07) * tireTempFactor * (1 - tireWear * 0.10);
  if (car.wet > 0.3) paceFactor *= car.compound === 'wet' ? 0.92 : 0.72;
  if (car.damage > 0.4) paceFactor *= 1 - (car.damage - 0.4) * 0.5;

  // brake-point lookahead: min of the profile over the next braking window
  const windowSamples = clamp(Math.round((speed * 1.25) / track.ds), 2, 34);
  let vTarget = Infinity;
  for (let o = 0; o <= windowSamples; o++) {
    const v = track.speedProfile[(idx + o) % track.N];
    if (v < vTarget) vTarget = v;
  }
  vTarget *= paceFactor;

  // ---------- flags & session states ----------
  const flags = world.flags || {};
  const noOvertake = !!flags.sc;
  if (flags.sc) {
    vTarget = Math.min(vTarget, 21);
  }
  if (flags.yellowFrom != null && flags.yellowTo != null) {
    const inYellow = idxInRange(idx, flags.yellowFrom, flags.yellowTo, track.N);
    const upcoming = idxInRange((idx + 12) % track.N, flags.yellowFrom, flags.yellowTo, track.N);
    if (inYellow || upcoming) {
      vTarget = Math.min(vTarget, inYellow ? 17 : 24);
    }
  }
  if (phase === 'formation') {
    vTarget = Math.min(vTarget * 0.55, 26);
  }

  // ---------- mistakes (seeded, skill-scaled; never at low speed) ----------
  if (driver.mistake) {
    driver.mistake.t -= AI_DT;
    if (driver.mistake.t <= 0) driver.mistake = null;
  } else if (phase === 'racing' && !flags.sc) {
    const rate = (0.045 + (1 - driver.skill) * 0.22 + driver.aggression * 0.03) *
      driver.mistakeScale * driver.consistency * clamp((speed - 14) / 16, 0, 1);
    if (rng() < rate * AI_DT) {
      const r = rng();
      if (r < 0.4) driver.mistake = { type: 'lift', t: 0.5 + rng() * 0.9 };
      else if (r < 0.75) driver.mistake = { type: 'overcook', t: 0.9 + rng() * 1.2 };
      else driver.mistake = { type: 'lock', t: 0.3 + rng() * 0.5 };
    }
  }
  if (driver.mistake?.type === 'overcook') vTarget *= 1.085;

  // ---------- traffic: overtaking / following / defending ----------
  let avoidLateral = 0;
  let overtaking = false;
  const me = { x: car.x, z: car.z, h: car.heading };
  const sh = Math.sin(me.h), ch = Math.cos(me.h);
  let leader = null, leaderGap = Infinity;
  // launch convergence window (grid lanes merging onto the racing line)
  const launchBlend = clamp(car.distance / 260, 0, 1);
  // racing discipline: only attempt passes on reasonably straight sections —
  // shifting lateral mid-corner-entry at speed is how cars end up in barriers
  const kAhead1 = Math.abs(track.curvatureSmooth[(idx + 12) % track.N]);
  const kAhead2 = Math.abs(track.curvatureSmooth[(idx + 30) % track.N]);
  const canPass = kAhead1 < 0.0032 && kAhead2 < 0.0032;

  let nearest = null;
  for (const other of world.cars) {
    if (other === world.selfRef || other.retired) continue;
    const dx = other.x - car.x, dz = other.z - car.z;
    const dF = dx * sh + dz * ch;          // + ahead
    const dL = dx * ch - dz * sh;          // + right
    const d2 = dx * dx + dz * dz;
    if (d2 > 45 * 45) continue;
    if (!nearest || d2 < nearest.d2) nearest = { id: other.id ?? '?', dF, dL, d2, speed: other.speed };

    let shifted = false;
    if (dF > 0.5 && dF < 34 && Math.abs(dL) < 3.6) {
      // car ahead
      if (dF < leaderGap) { leaderGap = dF; leader = other; }
      const closing = speed > other.speed + 0.6;
      const gapNeeded = 7 + speed * 0.5;
      if (dF < 6.5) {
        // right on the gearbox — just follow, never attempt a pass here
        vTarget = Math.min(vTarget, other.speed * 0.96);
      } else if (closing && dF < 15 && canPass && !noOvertake && phase !== 'formation') {
        // plan the pass: move to the roomier side of the track
        const side = dL > 0 ? -1 : 1;
        const curOff = track.lineOffset[idx];
        const edge = ROAD_HALF - 1.0;
        const room = side > 0 ? (edge - curOff) : (curOff + edge);
        const shift = Math.min(2.8 + driver.aggression, Math.max(0.6, room * 0.8));
        avoidLateral += side * shift;
        overtaking = true;
        shifted = true;
      } else if (dF < gapNeeded) {
        vTarget = Math.min(vTarget, Math.max(other.speed * 0.985, 8));
      }
    } else if (dF < -2 && dF > -26 && Math.abs(dL) < 4.5) {
      // car behind closing fast → defend (aggression)
      const theirSpeed = other.speed;
      if (theirSpeed > speed + 2.5 && driver.aggression > 0.45 && !noOvertake) {
        const coverSide = dL > 0 ? 1 : -1;   // they're on my right/left → cover that side
        avoidLateral += coverSide * 1.4 * driver.aggression;
      }
    }
    // door-to-door: give a truly-alongside car a breathing nudge (capped —
    // a big lateral swing at speed is how cars end up in the barriers).
    // Cars far behind in the tow do NOT count as alongside.
    if (!shifted && dF > -4 && dF < 8 && Math.abs(dL) < 3.6) {
      const gain = launchBlend < 1 ? 1.0 : 0.5;
      const nudge = Math.min((3.6 - Math.abs(dL)) * gain, 1.6);
      avoidLateral -= nudge * (dL >= 0 ? 1 : -1);
    }
  }
  // safety car: keep a big gap, no heroics
  if (flags.sc && leader && leaderGap < 30) {
    vTarget = Math.min(vTarget, Math.max(leader.speed * 0.92, 10));
  }

  // ---------- steering: pure pursuit + curvature feedforward ----------
  // FAR OFF TRACK: emergency mode — aim at the centerline, cap speed, and
  // pivot-recover if still lost. Without this a car that leaves the circuit
  // at speed can chase the line in ever-widening arcs and never come back.
  // (The pit lane sits ~12 m from the centerline — exclude it explicitly.)
  const inPitCorridor = track.pit.mask[idx] === 1 || driver.pitMode !== 'none';
  const farOff = Math.abs(lat) > 12 && !inPitCorridor;
  if (farOff) driver.offTrackTime += AI_DT;
  else driver.offTrackTime = 0;

  const kTarget = Math.abs(track.curvatureSmooth[(idx + 6) % track.N]);
  const cornerFactor = farOff ? 1 : 1 - clamp((kTarget - 0.0055) * 130, 0, 0.5);
  const lookMeters = clamp((7 + speed * 0.85) * cornerFactor, 8, 58);
  const lookSamples = Math.round(lookMeters / track.ds);
  const targetIdx = (idx + lookSamples) % track.N;
  // clamp the TOTAL offset (racing line + avoidance) to stay on the road
  const edge = ROAD_HALF - 1.0;
  const lineOff = farOff ? 0 : track.lineOffset[targetIdx];
  const raceOff = farOff ? 0 : clamp(lineOff + avoidLateral, -edge, edge);
  // launch discipline: hold the grid-slot lateral for the first ~260 m so
  // side-by-side grid slots don't converge into the same line and collide
  const totalOff = driver.launchLat != null && launchBlend < 1 && !farOff
    ? driver.launchLat * (1 - launchBlend) + raceOff * launchBlend
    : raceOff;
  avoidLateral = totalOff - lineOff;
  const tp = linePoint(track, targetIdx, avoidLateral);
  if (farOff) {
    vTarget = Math.min(vTarget, 28);
    if (driver.offTrackTime > 2.5 && car.speed < 32 && driver.recover <= 0) {
      driver.recover = 3.0;
      driver.offTrackTime = 0;
      driver.input = { throttle: 0, brake: 0.5, steer: 0 };
      return driver.input;
    }
  }
  const desiredHeading = Math.atan2(tp.x - car.x, tp.z - car.z);
  const headingErr = wrapAngle(desiredHeading - car.heading);

  // sustained misalignment (donking in circles / driving backwards) → recovery
  if (Math.abs(headingErr) > 1.25 && speed < 14) {
    driver.misalign += AI_DT;
    if (driver.misalign > 1.6) {
      driver.recover = 3.0;
      driver.misalign = 0;
      driver.input = { throttle: 0, brake: 0.3, steer: 0 };
      return driver.input;
    }
  } else {
    driver.misalign = Math.max(0, driver.misalign - AI_DT * 2);
  }

  const kappa = track.curvatureSmooth[targetIdx];
  const deltaCurve = Math.atan(3.6 * kappa);           // bicycle-model steer for this radius
  // heading gain tapers with speed — full gain at 200+ km/h makes the
  // pure-pursuit loop oscillate (steer saturation limit cycle)
  const headingGain = 0.82 * (1 - clamp(speed / 160, 0, 0.45));
  const deltaDesired = deltaCurve * 1.12 + headingErr * headingGain;
  let steerCmd = clamp(deltaDesired / Math.max(0.05, maxSteerAt(speed)), -1, 1);

  // cross-track recovery: pure pursuit barely reacts to a large lateral
  // offset at speed (the far target looks almost straight ahead) — bias the
  // steering directly back toward the target line
  const latError = totalOff - lat;                     // + = target is to my right
  steerCmd = clamp(steerCmd + clamp(latError * 0.055, -0.35, 0.35), -1, 1);

  // seeded steering noise (Ornstein-Uhlenbeck-ish), calmer at high speed
  const noiseAmp = ((1 - driver.skill) * 0.42 + (1 - driver.consistency) * 0.25) *
    (1 - clamp(speed / 130, 0, 0.55));
  driver.noise = driver.noise * 0.8 + (rng() * 2 - 1) * noiseAmp * 0.34;
  steerCmd = clamp(steerCmd + driver.noise * (phase === 'racing' ? 1 : 0.2), -1, 1);
  if (Math.abs(steerCmd) > 0.15) driver.lastSteerSign = Math.sign(steerCmd);

  // ---------- longitudinal control ----------
  const err = vTarget - vLong;
  let throttle = 0, brake = 0;
  if (err > 0.6) {
    // a clean tow adds a little extra commitment on the straight
    throttle = clamp(err * 0.32 + (overtaking ? 0.15 : 0) + (car.draft || 0) * 0.1, 0, 1);
  } else if (err < -0.8) {
    brake = clamp(-err * 0.14, 0, 1);
    if (driver.mistake?.type === 'lock') brake = clamp(brake * 1.25, 0, 1);
  }
  if (driver.mistake?.type === 'lift') throttle *= 0.2;

  // pit-lane speed limiter awareness while still on track near the entry
  if (surface === 'pit' && speed > pit.limit + 0.8) brake = Math.max(brake, 0.6);

  // DRS: open the flap while accelerating inside a live zone — the drag cut
  // buys the overtake; physics closes it automatically under braking
  const drs = !!(car.drsAllowed && car.speed > car.s.drsMinSpeed &&
    throttle > 0.4 && driver.pitMode === 'none');

  driver.input = { throttle, brake, steer: steerCmd, drs };
  driver.dbg = { headingErr, avoidLateral, deltaCurve, steerCmd, vTarget, vLong, nearestId: nearest?.id ?? -1, nearestDF: nearest?.dF ?? 0, nearestDL: nearest?.dL ?? 0 };
  return driver.input;
}

// ------------------------------------------------------------
// Pit lane controller
// ------------------------------------------------------------
function pitControl(driver, car, track, world, idx, dt) {
  const pit = track.pit;
  const rng = driver.rng;

  if (driver.pitMode === 'stopped') {
    driver.serviceLeft -= dt;
    driver.input = { throttle: 0, brake: 1, steer: 0 };
    if (driver.serviceLeft <= 0) {
      // tyres changed
      car.setCompound(driver.pitPlan?.compound || 'medium');
      car.tires.front.wear = 0; car.tires.rear.wear = 0;
      car.tires.front.temp = 70; car.tires.rear.temp = 70;
      driver.pitted = true;
      driver.pitMode = 'exiting';
    }
    return driver.input;
  }

  // find my position along the lane spline
  let bestJ = driver.laneIdx, bestD = Infinity;
  for (let o = -8; o <= 16; o++) {
    const j = clamp(driver.laneIdx + o, 0, pit.lane.length - 1);
    const lp = pit.lane[j];
    const d = (lp.x - car.x) ** 2 + (lp.z - car.z) ** 2;
    if (d < bestD) { bestD = d; bestJ = j; }
  }
  driver.laneIdx = bestJ;

  const box = pit.lane[pit.laneBoxJ];
  const distToBox = Math.hypot(box.x - car.x, box.z - car.z);

  // Box capture by lane index (reliable at crawl speed) + Euclidean fallback
  if (driver.pitMode === 'inlane' &&
      ((bestJ >= pit.laneBoxJ - 1 && bestJ <= pit.laneBoxJ + 3 && car.speed < 8) ||
       (distToBox < 3.0 && car.speed < 5.0))) {
    driver.pitMode = 'stopped';
    driver.serviceLeft = 2.3 + (car.tires.front.wear + car.tires.rear.wear) * 1.4 + rng() * 0.6;
    driver.input = { throttle: 0, brake: 1, steer: 0 };
    return driver.input;
  }

  // pure pursuit along the lane
  const lookJ = clamp(driver.laneIdx + Math.round(clamp(5 + car.speed * 0.5, 6, 18) / track.ds), 0, pit.lane.length - 1);
  const tp = pit.lane[lookJ];
  const desiredHeading = Math.atan2(tp.x - car.x, tp.z - car.z);
  const headingErr = wrapAngle(desiredHeading - car.heading);

  // misalignment recovery inside the lane too (e.g. entered while sliding)
  if (Math.abs(headingErr) > 1.25 && car.speed < 12) {
    driver.misalign += dt;
    if (driver.misalign > 1.2) {
      driver.recover = 2.5;
      driver.misalign = 0;
      driver.input = { throttle: 0, brake: 0.4, steer: 0 };
      return driver.input;
    }
  } else {
    driver.misalign = Math.max(0, driver.misalign - dt * 2);
  }

  // braking curve toward the box: feasible decel + crawl at the end;
  // once past the box, accelerate out of the lane
  const distAlong = pit.laneDist[pit.laneBoxJ] - pit.laneDist[bestJ];
  let vTarget = distAlong >= 0
    ? Math.min(
        pit.limit,
        Math.sqrt(pit.limit * pit.limit + 2 * 14 * Math.max(0, distAlong - 6)),
        1.5 + distAlong * 0.8,
      )
    : Math.min(pit.limit, 9 + (-distAlong) * 0.3);
  if (driver.pitMode === 'exiting' && bestJ >= pit.lane.length - 3) {
    // merge back onto the racing line
    driver.pitMode = 'none';
    driver.lastIdx = pit.exitIdx;
  }
  const err = vTarget - car.forwardSpeed;
  const throttle = err > 0.4 ? clamp(err * 0.4, 0, 0.85) : 0;
  const brake = err < -0.6 ? clamp(-err * 0.2, 0, 1) : 0;
  // steering gain tapers with speed — a full-lock snap at 200 km/h in the
  // braking approach sends the car sliding into the gravel
  const steerGain = 1.6 * (1 - clamp(car.speed / 90, 0, 0.6));
  const steer = clamp(headingErr * steerGain / Math.max(0.08, maxSteerAt(car.speed)), -1, 1);

  if (car.forwardSpeed > pit.limit + 0.8) driver.pitViolTime += dt;

  driver.input = { throttle, brake, steer };
  return driver.input;
}

// ------------------------------------------------------------
// helpers
// ------------------------------------------------------------
function idxInRange(idx, from, to, N) {
  if (from <= to) return idx >= from && idx <= to;
  return idx >= from || idx <= to;   // wrapped range
}

function tireGripFactor(car) {
  const f = (t) => {
    const d = (t.temp - 94) / 46;
    return 0.74 + 0.28 * Math.exp(-d * d);
  };
  return (f(car.tires.front) + f(car.tires.rear)) * 0.5;
}