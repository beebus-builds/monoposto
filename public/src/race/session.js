// ============================================================
// RaceSession — owns the whole simulation for one event:
//  - state machine: grid → countdown → racing → cooldown → finished
//    (plus practice & qualifying modes)
//  - fixed-step physics for every car, AI control, collisions
//  - laps, checkpoints, sector & lap timing, gaps, fastest lap
//  - flags: green / yellow / safety car / blue / chequered
//  - pit stops (player + AI), pit-speed penalties, compounds
//  - marshal recovery for wrecked cars
//  - standings & results
// Emits events through session.emit(type, payload) → the game
// routes them to UI / audio / weather.
// ============================================================
import { buildTrack, nearestSample, nearestSampleFull, lateralOffsetAt,
  surfaceAt, inPitZone, drsZoneAt, ROAD_HALF, CP_RADIUS, wrapAngle } from '../tracks/trackData.js';
import { CarEntity } from '../vehicles/carEntity.js';
import { createAiDriver, aiUpdate, planPitStop } from '../ai/aiDriver.js';
import { buildRoster, DIFFICULTIES } from '../ai/roster.js';
import { resolveCarCollisions, resolveBarrier } from '../physics/collisions.js';
import { makeRng } from '../core/rng.js';
import { maxSteerAt } from '../physics/carPhysics.js';

export const PHYS_DT = 1 / 120;

const POINTS = { 1: 25, 2: 18, 3: 15, 4: 12, 5: 10, 6: 8, 7: 6, 8: 4, 9: 2, 10: 1 };

export class RaceSession {
  /**
   * @param game   the Game instance (engine, input, audio hooks…)
   * @param config { trackData, mode, laps, aiCount, difficulty, seed,
   *                 startFrom ('pole'|'mid'|'back'), assists, pitAssist,
   *                 playerName, playerColor, playerModel, qualifyingResults }
   */
  constructor(game, config) {
    this.game = game;
    this.config = config;
    this.track = buildTrack(config.trackData);
    this.rng = makeRng(config.seed || 'race');
    this.mode = config.mode || 'race';           // practice | qualifying | race
    this.totalLaps = config.laps || 5;
    this.assists = config.assists || { tc: true, abs: true, stability: true };
    this.pitAssist = config.pitAssist !== false;

    this.state = 'grid';                          // grid|countdown|racing|cooldown|finished
    this.stateTime = 0;
    this.raceTime = 0;
    this.countdownLights = 0;
    this.goAt = 0;

    this.entities = [];                           // CarEntity[]
    this.player = null;
    this.worldViews = [];                         // per-AI world snapshots
    this.flags = { phase: 'grid', sc: false, yellowFrom: null, yellowTo: null };
    this.standings = [];                          // sorted entity refs
    this.fastestLap = { time: Infinity, entity: null };
    this.events = [];                             // drained by the game each frame

    this.scTimer = 0;
    this.yellowTimer = 0;
    this.incidentPos = null;
    this.cooldownLeft = 0;

    this.pitRequest = false;
    this.pitCompound = 'medium';
    this.playerPit = { mode: 'none', laneIdx: 0, serviceLeft: 0, violTime: 0 };

    this._buildField();
    this._buildWorldViews();
  }

  emit(type, payload = {}) {
    this.game.onSessionEvent({ type, ...payload });
  }

  // ------------------------------------------------------------
  // Field construction
  // ------------------------------------------------------------
  _buildField() {
    const cfg = this.config;
    const diff = DIFFICULTIES[cfg.difficulty] || DIFFICULTIES.pro;
    const aiCount = cfg.aiCount != null ? cfg.aiCount : 19;

    // grid order: player slot first, then AI by simulated qualifying pace
    const playerSlot = cfg.startFrom === 'back' ? Math.min(19, aiCount)
      : cfg.startFrom === 'mid' ? Math.min(9, aiCount) : 0;

    const roster = buildRoster(this.rng, {
      playerSlot,
      playerName: cfg.playerName || 'You',
      playerColor: cfg.playerColor || '#e10600',
    });

    const placeOn = (entity, gridSlot) => {
      const pose = this.track.gridSlot(gridSlot);
      entity.placeAt(pose.x, pose.z, pose.heading);
    };

    // player
    this.player = new CarEntity({
      id: 'player', name: cfg.playerName || 'You',
      color: cfg.playerColor || '#e10600', accent: '#f2f2f2',
      number: cfg.playerNumber ?? 27, teamName: cfg.playerTeam || 'Your Team',
      isPlayer: true, modelId: cfg.playerModel, rng: this.rng,
    });
    this.entities.push(this.player);
    placeOn(this.player, playerSlot);

    // AI
    const diffRng = makeRng((cfg.seed || 'race') + ':ai');
    let made = 0;
    let slotI = 0;
    while (made < aiCount && slotI < 20) {
      if (slotI === playerSlot) { slotI++; continue; }
      const r = this._nextRosterEntry(roster, made);
      const skill = clamp01(diff.skill + (diffRng() - 0.5) * 0.14);
      const driver = createAiDriver({
        skill,
        aggression: 0.3 + diffRng() * 0.55,
        consistency: 0.62 + diffRng() * 0.33,
        pace: diff.pace * (0.985 + diffRng() * 0.03),
        mistakeScale: diff.mistake,
        rng: makeRng((cfg.seed || 'race') + ':drv' + made),
        name: r.name,
      });
      driver.reset();
      const ent = new CarEntity({
        id: 'ai' + made, name: r.name,
        color: r.team.color, accent: r.team.accent,
        number: r.number, teamName: r.team.name,
        modelId: cfg.aiModel, rng: makeRng((cfg.seed || 'race') + ':car' + made),
      });
      ent.driver = driver;
      this.entities.push(ent);
      placeOn(ent, slotI);
      made++;
      slotI++;
    }

    // qualifying-ordered grid (if results provided, reorder AI + player)
    if (cfg.gridOrder) {
      const order = cfg.gridOrder;   // array of ids, pole first
      order.forEach((id, i) => {
        const ent = this.entities.find(e => e.id === id);
        if (!ent) return;
        const pose = this.track.gridSlot(Math.min(19, i));
        ent.placeAt(pose.x, pose.z, pose.heading);
      });
    }

    // pit plans
    for (const ent of this.entities) {
      if (ent.driver) {
        if (this.mode === 'race' && this.totalLaps >= 3) planPitStop(ent.driver, this.totalLaps, this.rng);
        else ent.driver.pitPlan = null;
      }
    }

    this._resetTiming();
  }

  _nextRosterEntry(roster, made) {
    // deterministic pick of the made-th non-player roster entry
    const others = roster.filter((r) => !r.isPlayer);
    return others[made % others.length];
  }

  _resetTiming() {
    for (const ent of this.entities) {
      ent.lap = 0; ent.nextCp = 1; ent.finished = false; ent.finishTime = 0;
      ent.penaltyTime = 0; ent.bestLap = null; ent.lastLap = null;
      ent.lapStart = 0; ent.sectorTimes = [null, null, null];
      ent.currentSectorStart = 0; ent.retired = false; ent.recoveredAt = -999;
      ent.progress = 0;
    }
  }

  _buildWorldViews() {
    this.worldViews = this.entities.map((ent, i) => ({
      selfRef: { lap: 0, id: ent.id },
      cars: this.entities.map((o, j) => ({
        id: o.id, x: 0, z: 0, heading: 0, speed: 0, idx: 0, progress: 0,
        lap: 0, retired: false, _j: j,
      })),
      flags: this.flags,
      self: i,
    }));
  }

  // ------------------------------------------------------------
  // State transitions
  // ------------------------------------------------------------
  startCountdown() {
    if (this.state !== 'grid') return;
    if (this.netMode) return;   // multiplayer countdown is server-driven
    this.state = 'countdown';
    this.stateTime = 0;
    this.countdownLights = 0;
    this.goAt = 4 + this.rng() * 1.6;    // F1-style random lights-out
    this.flags.phase = 'countdown';
    this.emit('countdown', { lights: 0 });
  }

  beginRacing() {
    this.state = 'racing';
    this.stateTime = 0;
    this.raceTime = 0;
    this.flags.phase = 'racing';
    this.emit('go', {});
    for (const ent of this.entities) ent.lapStart = 0;
  }

  // ------------------------------------------------------------
  // Main fixed step
  // ------------------------------------------------------------
  step(dt, playerInput) {
    this.stateTime += dt;
    if (this.state === 'racing' || this.state === 'cooldown') this.raceTime += dt;

    // --- state machine
    if (this.state === 'grid') {
      if (this.mode === 'race' && this.stateTime > 1.2) this.startCountdown();
      if ((this.mode === 'practice' || (this.mode === 'qualifying' && !this.qualDone)) && this.stateTime > 0.8) {
        this.beginRacing();
      }
    } else if (this.state === 'countdown') {
      const lights = Math.min(5, Math.floor(this.stateTime));
      if (lights !== this.countdownLights) {
        this.countdownLights = lights;
        this.emit('countdown', { lights });
      }
      // jump start detection
      if (playerInput && playerInput.throttle > 0.3 && this.stateTime < this.goAt && !this._jumped) {
        this._jumped = true;
        this.player.penaltyTime += 5;
        this.emit('message', { text: 'JUMP START — +5s penalty', kind: 'warn' });
      }
      if (this.stateTime >= this.goAt) this.beginRacing();
    }

    const racing = this.state === 'racing' || this.state === 'cooldown' || this.mode === 'practice' || this.mode === 'qualifying';
    if (!racing && this.state !== 'countdown') {
      this._updateVisuals(dt);
      return;
    }

    // --- control: player
    this._controlPlayer(dt, playerInput);

    // --- control: AI (30 Hz each, throttled inside aiUpdate)
    this._syncWorldViews();
    for (const ent of this.entities) {
      if (!ent.driver) continue;
      const view = this.worldViews[this.entities.indexOf(ent)];
      const input = aiUpdate(ent.driver, ent.car, this.track, view, dt);
      ent._input = input;
    }

    // --- aero environment (DRS zones + slipstream tow) — computed once per
    // step so player input, AI decisions and physics all agree on it
    this._updateAero();

    // --- physics for everyone (weather grip applies to the whole field)
    const gripMul = this._playerGripMul();
    for (const ent of this.entities) {
      ent.snapshot();
      const inp = ent._input || { throttle: 0, brake: 0, steer: 0 };
      ent.car.step(dt, inp, {
        tc: ent.isPlayer ? this.assists.tc : true,
        abs: ent.isPlayer ? this.assists.abs : true,
        stability: ent.isPlayer ? this.assists.stability : true,
        gripMul,
        drsAllowed: ent._drsAllowed !== false,
        draft: ent._aeroDraft || 0,
      });
    }

    // --- collisions (60 Hz is plenty)
    this._collisionTick = (this._collisionTick || 0) + 1;
    if (this._collisionTick % 2 === 0) this._resolveCollisions();

    // --- surface, barriers, laps, timing, flags
    for (const ent of this.entities) this._updateEntity(ent, dt);

    this._updateFlags(dt);
    this._updateStandings();
    this._updateVisuals(dt);
  }

  _playerGripMul() { return this.game.weather ? this.game.weather.gripMul : 1; }

  /**
   * Per-car aero environment: DRS zone availability plus the slipstream tow
   * from the car directly ahead. Stored on the entities and mirrored onto
   * the car objects so the AI driver and the HUD read the same values.
   */
  _updateAero() {
    const track = this.track;
    const racing = this.state === 'racing' || this.state === 'cooldown';
    const drsLive = racing && !this.flags.sc && this.flags.yellowFrom == null;
    for (const ent of this.entities) {
      const car = ent.car;
      const near = nearestSample(track, car.x, car.z, ent._aeroIdx ?? 0, 60);
      ent._aeroIdx = near.idx;
      ent._drsAllowed = drsLive && drsZoneAt(track, near.idx);

      let draft = 0;
      if (car.speed > 10 && !car.retired) {
        const sh = Math.sin(car.heading), ch = Math.cos(car.heading);
        const range = car.s.draftRange, minGap = car.s.draftMinGap;
        for (const other of this.entities) {
          if (other === ent || other.retired || other.car.speed < 2) continue;
          const dx = other.car.x - car.x, dz = other.car.z - car.z;
          const gap = dx * sh + dz * ch - 4.6;            // nose-to-tail distance
          if (gap <= 0 || gap > range) continue;
          const lat = dx * ch - dz * sh;                  // + = right of us
          if (Math.abs(lat) > car.s.draftLateralMax) continue;
          if (Math.abs(wrapAngle(other.car.heading - car.heading)) > 0.3) continue;
          const d = Math.max(0, Math.min(1, (range - gap) / (range - minGap)));
          if (d > draft) draft = d;
        }
      }
      ent._aeroDraft = draft;
      car.draft = draft;
      car.drsAllowed = ent._drsAllowed;
    }
  }

  // ------------------------------------------------------------
  // Player control (input → car, pit assist, recovery)
  // ------------------------------------------------------------
  _controlPlayer(dt, input) {
    const car = this.player.car;
    const pp = this.playerPit;

    // wrecked → marshal recovery (same rules as the AI)
    if (car.retired) {
      this.player._input = { throttle: 0, brake: 1, steer: 0 };
      if (!this.player._recoveredAt) this.player._recoveredAt = this.raceTime;
      if (this.raceTime - this.player._recoveredAt > 3) {
        const near = nearestSampleFull(this.track, car.x, car.z);
        const p = this.track.points[near.idx];
        const tg = this.track.tangents[near.idx];
        const comp = car.compound;
        car.reset(p.x, p.z, Math.atan2(tg.x, tg.z));
        car.setCompound(comp);
        car.damage = 0.35;
        this.player._recoveredAt = -999;
        this.emit('message', { text: 'Marshall recovery — back on track (time lost)', kind: 'info' });
        this.emit('recovered', {});
      }
      return;
    }
    this.player._recoveredAt = -999;

    // pit request handling
    if (input.pit) {
      this.pitRequest = true;
      input.pit = false;
    }
    if (input.compound) {
      this.pitCompound = input.compound;
      input.compound = null;
    }

    const near = nearestSample(this.track, car.x, car.z, this._playerIdx || 0, 80);
    this._playerIdx = near.idx;
    const lat = lateralOffsetAt(this.track, near.idx, car.x, car.z);
    const surf = surfaceAt(this.track, near.idx, lat);
    car.setSurface(surf, car.wet);

    // cool-down after finishing: auto coast, no input
    if (this.state === 'cooldown') {
      this.player._input = { throttle: 0, brake: car.speed > 30 ? 0.15 : 0, steer: 0 };
      return;
    }

    // in the pits (assist drives the lane)
    if (pp.mode !== 'none') {
      this._pitControl(dt, near.idx);
      return;
    }

    // auto-pit: request queued and close to the entry
    if (this.pitRequest && this.state === 'racing') {
      const toEntry = (this.track.pit.entryIdx - near.idx + this.track.N) % this.track.N;
      if (toEntry <= this.track.pit.approach && Math.abs(lat) < ROAD_HALF + 1 && car.speed < 80) {
        pp.mode = 'inlane';
        pp.laneIdx = 0;
        pp.violTime = 0;
        this.pitRequest = false;
        this.emit('message', { text: `PIT ENTRY — ${this.pitCompound.toUpperCase()} compound planned`, kind: 'info' });
      }
    }

    this.player._input = {
      throttle: input.throttle, brake: input.brake, steer: input.steer,
      handbrake: input.handbrake,
    };
  }

  /** Automated pit-lane traversal for the player (steer + limiter assist). */
  _pitControl(dt, nearIdx) {
    const car = this.player.car;
    const pp = this.playerPit;
    const pit = this.track.pit;

    if (pp.mode === 'stopped') {
      pp.serviceLeft -= dt;
      this.player._input = { throttle: 0, brake: 1, steer: 0 };
      if (pp.serviceLeft <= 0) {
        car.setCompound(this.pitCompound);
        car.tires.front.wear = 0; car.tires.rear.wear = 0;
        car.tires.front.temp = 70; car.tires.rear.temp = 70;
        pp.mode = 'exiting';
        this.emit('message', { text: `${this.pitCompound.toUpperCase()} TYRES FITTED — release`, kind: 'good' });
        this.emit('pitDone', {});
      }
      return;
    }

    // lane position tracking
    const lane = pit.lane;
    let bestJ = pp.laneIdx, bestD = Infinity;
    for (let o = -8; o <= 16; o++) {
      const j = Math.max(0, Math.min(lane.length - 1, pp.laneIdx + o));
      const lp = lane[j];
      const d = (lp.x - car.x) ** 2 + (lp.z - car.z) ** 2;
      if (d < bestD) { bestD = d; bestJ = j; }
    }
    pp.laneIdx = bestJ;

    const box = lane[pit.laneBoxJ];
    const distToBox = Math.hypot(box.x - car.x, box.z - car.z);

    if (pp.mode === 'inlane' &&
        ((bestJ >= pit.laneBoxJ - 1 && bestJ <= pit.laneBoxJ + 3 && car.speed < 8) ||
         (distToBox < 3 && car.speed < 5))) {
      pp.mode = 'stopped';
      pp.serviceLeft = 2.2 + (car.tires.front.wear + car.tires.rear.wear) * 1.4 + this.rng() * 0.5;
      this.emit('message', { text: 'PIT STOP', kind: 'info' });
      this.player._input = { throttle: 0, brake: 1, steer: 0 };
      return;
    }

    // steering along the lane
    const lookJ = Math.max(0, Math.min(lane.length - 1,
      pp.laneIdx + Math.round(Math.max(6, Math.min(18, 5 + car.speed * 0.5)) / this.track.ds)));
    const tp = lane[lookJ];
    const desired = Math.atan2(tp.x - car.x, tp.z - car.z);
    const herr = wrapAngle(desired - car.heading);
    const steerGain = 1.6 * (1 - clamp01(car.speed / 90) * 0.6);
    const steer = Math.max(-1, Math.min(1, herr * steerGain / Math.max(0.08, maxSteerAt(car.speed))));

    // speed: braking curve + crawl approaching the box, accelerate past it
    const distAlong = pit.laneDist[pit.laneBoxJ] - pit.laneDist[bestJ];
    let vTarget = distAlong >= 0
      ? Math.min(pit.limit, Math.sqrt(pit.limit * pit.limit + 28 * Math.max(0, distAlong - 6)), 1.5 + distAlong * 0.8)
      : Math.min(pit.limit, 9 + (-distAlong) * 0.3);
    const err = vTarget - car.forwardSpeed;
    const throttle = err > 0.4 ? Math.min(0.85, err * 0.4) : 0;
    const brake = err < -0.6 ? Math.min(1, -err * 0.2) : 0;

    // pit-speed penalty (only when assist is off do we let the player override;
    // with assist the limiter is enforced by physics anyway)
    if (car.forwardSpeed > pit.limit + 1.5) {
      pp.violTime += dt;
      if (pp.violTime > 0.4) {
        this.player.penaltyTime += 3;
        pp.violTime = -4;   // cooldown before re-triggering
        this.emit('message', { text: 'PIT SPEED LIMIT — +3s penalty', kind: 'warn' });
        this.emit('penalty', { seconds: 3, reason: 'pit' });
      }
    } else if (pp.violTime > 0) {
      pp.violTime = Math.max(0, pp.violTime - dt);
    }

    // exit merge
    if (pp.mode === 'exiting' && bestJ >= lane.length - 3) {
      pp.mode = 'none';
      this._playerIdx = pit.exitIdx;
      this.emit('message', { text: 'PIT EXIT — merge left', kind: 'info' });
    }

    this.player._input = { throttle, brake, steer };
  }

  // ------------------------------------------------------------
  // Per-entity bookkeeping
  // ------------------------------------------------------------
  _updateEntity(ent, dt) {
    const car = ent.car;

    // surface from track position
    if (!ent.isPlayer || this.playerPit.mode === 'none') {
      const near = nearestSample(this.track, car.x, car.z, ent._idx || 0, 70);
      ent._idx = near.idx;
      const lat = lateralOffsetAt(this.track, near.idx, car.x, car.z);
      car.setSurface(surfaceAt(this.track, near.idx, lat), car.wet);
      ent._lat = lat;
      ent._nearIdx = near.idx;
    } else {
      const near = nearestSample(this.track, car.x, car.z, this._playerIdx || 0, 70);
      ent._nearIdx = near.idx;
    }

    // laps & checkpoints
    if ((this.state === 'racing' || this.mode === 'practice' || this.mode === 'qualifying') && !ent.finished) {
      const cp = this.track.checkpoints[ent.nextCp];
      const dx = cp.x - car.x, dz = cp.z - car.z;
      if (dx * dx + dz * dz < CP_RADIUS * CP_RADIUS) {
        this._onCheckpoint(ent);
      }
    }

    // progress for standings
    ent.progress = ent.lap + (ent._nearIdx || 0) / this.track.N;

    // AI marshal recovery
    if (car.retired && ent.driver && !ent.finished) {
      ent.driver.retiredTime = (ent.driver.retiredTime || 0) + dt;
      if (ent.driver.retiredTime > 3) {
        const near = nearestSampleFull(this.track, car.x, car.z);
        const p = this.track.points[near.idx];
        const tg = this.track.tangents[near.idx];
        const comp = car.compound;
        car.reset(p.x, p.z, Math.atan2(tg.x, tg.z));
        car.setCompound(comp);
        car.damage = 0.35;
        ent.driver.retiredTime = 0;
        ent.driver.launchLat = null;
        this.emit('recovered', { entity: ent.id });
      }
    }

    // incident detection (stopped or wrecked on track → yellow/SC)
    if (this.state === 'racing' && !ent.finished && !inPitZone(this.track, ent._nearIdx || 0)) {
      const stopped = car.speed < 2 && !car.retired;
      if (car.retired || stopped) {
        ent._incidentTime = (ent._incidentTime || 0) + dt;
        if (ent._incidentTime > (car.retired ? 0.5 : 3.5)) {
          this._triggerIncident(ent);
        }
      } else {
        ent._incidentTime = 0;
      }
      // marshal recovery for cars stuck against barriers (not wrecked, just
      // pinned) — otherwise a pile-up blocks the whole race forever
      if (stopped && !car.retired) {
        ent._stuckTime = (ent._stuckTime || 0) + dt;
        if (ent._stuckTime > 6) {
          const near = nearestSampleFull(this.track, car.x, car.z);
          const p = this.track.points[near.idx];
          const tg = this.track.tangents[near.idx];
          const comp = car.compound;
          car.reset(p.x, p.z, Math.atan2(tg.x, tg.z));
          car.setCompound(comp);
          ent._stuckTime = 0;
          ent._incidentTime = 0;
          if (ent.driver) { ent.driver.misalign = 0; ent.driver.stuckTime = 0; }
          this.emit('message', { text: `${ent.name} recovered by marshals`, kind: 'info' });
        }
      } else {
        ent._stuckTime = 0;
      }
    }
  }

  _onCheckpoint(ent) {
    const now = this.raceTime;
    const cps = this.track.sectorCps;
    if (ent.nextCp === cps[1]) {
      ent.sectorTimes[0] = now - ent.lapStart;
      ent.currentSectorStart = now;
    } else if (ent.nextCp === cps[2]) {
      ent.sectorTimes[1] = now - ent.currentSectorStart;
      ent.currentSectorStart = now;
    }
    if (ent.nextCp === 0) {
      // lap complete
      const lapTime = now - ent.lapStart;
      ent.sectorTimes[2] = now - ent.currentSectorStart;
      ent.lastLap = lapTime;
      ent.lapStart = now;
      if (this.mode !== 'practice' && lapTime > 5) {
        if (lapTime < ent.bestLap || ent.bestLap == null) ent.bestLap = lapTime;
        if (lapTime < this.fastestLap.time && this.state === 'racing') {
          this.fastestLap = { time: lapTime, entity: ent };
          this.emit('fastestLap', { entity: ent.id, name: ent.name, time: lapTime, color: ent.color });
        }
      }
      ent.lap++;
      if (ent.isPlayer) this.emit('playerLap', { lap: ent.lap, total: this.totalLaps, time: lapTime });

      const isRace = this.mode === 'race';
      if (isRace && ent.lap >= this.totalLaps && !ent.finished) {
        ent.finished = true;
        ent.finishTime = now + ent.penaltyTime;
        if (ent.isPlayer) this._onPlayerFinish();
        else this.emit('aiFinished', { entity: ent.id, name: ent.name });
      }
    }
    ent.nextCp = (ent.nextCp + 1) % this.track.cpCount;
  }

  _onPlayerFinish() {
    this.emit('playerFinished', { time: this.player.finishTime, best: this.player.bestLap });
    if (this.netMode) {
      // multiplayer: the server decides when the race is over (raceOver)
      this.emit('chequered', {});
      return;
    }
    if (this.mode === 'race') {
      this.state = 'cooldown';
      this.cooldownLeft = 14;      // seconds of cool-down while AI race on
      this.emit('chequered', {});
    } else {
      this._finish();
    }
  }

  _finish() {
    if (this.state === 'finished') return;
    this.state = 'finished';
    this.flags.phase = 'finished';
    this._updateStandings();
    this.emit('results', {
      standings: this.standings.map((e, i) => ({
        pos: i + 1, id: e.id, name: e.name, color: e.color, team: e.teamName,
        finished: e.finished, isPlayer: e.isPlayer,
        gap: this._gapText(e, this.standings[0]),
        bestLap: e.bestLap, penalty: e.penaltyTime,
        points: this.mode === 'race' ? (POINTS[i + 1] || 0) : 0,
      })),
      fastestLap: this.fastestLap.entity
        ? { name: this.fastestLap.entity.name, color: this.fastestLap.entity.color, time: this.fastestLap.time }
        : null,
      raceTime: this.raceTime,
    });
  }

  // ------------------------------------------------------------
  // Flags & incidents
  // ------------------------------------------------------------
  _triggerIncident(ent) {
    if (this.state !== 'racing') return;
    const idx = ent._nearIdx || 0;
    this.incidentPos = { x: ent.car.x, z: ent.car.z, idx };
    const retired = ent.car.retired;
    this.yellowTimer = retired ? 8 : 5;
    this.flags.yellowFrom = (idx - 8 + this.track.N) % this.track.N;
    this.flags.yellowTo = (idx + 40) % this.track.N;
    if (retired) {
      this.scTimer = Math.max(this.scTimer, 6);
      this.flags.sc = true;
      this.emit('flag', { flag: 'sc' });
      this.emit('message', { text: 'SAFETY CAR DEPLOYED', kind: 'warn' });
    } else {
      this.emit('flag', { flag: 'yellow' });
      this.emit('message', { text: 'YELLOW FLAG', kind: 'warn' });
    }
    ent._incidentTime = -999;   // don't retrigger while parked
  }

  _updateFlags(dt) {
    if (this.state !== 'racing' && this.state !== 'cooldown') return;

    // yellow countdown
    if (this.yellowTimer > 0) {
      this.yellowTimer -= dt;
      if (this.yellowTimer <= 0 && !this.flags.sc) {
        this.flags.yellowFrom = null; this.flags.yellowTo = null;
        this.emit('flag', { flag: 'green' });
      }
    }
    // safety car
    if (this.flags.sc) {
      this.scTimer -= dt;
      const anyStopped = this.entities.some(e =>
        (e.car.retired || (e.car.speed < 2 && !e.finished)) && e._incidentTime > -100);
      if (this.scTimer > 0 && anyStopped) this.scTimer = Math.max(this.scTimer, 3);
      if (this.scTimer <= 0) {
        this.flags.sc = false;
        this.flags.yellowFrom = null; this.flags.yellowTo = null;
        this.emit('flag', { flag: 'green' });
        this.emit('message', { text: 'SAFETY CAR IN — GREEN FLAG', kind: 'good' });
      }
    }
    // blue flag: someone about to lap the player
    if (this.player && !this.player.finished && this.state === 'racing') {
      let blue = false;
      for (const e of this.entities) {
        if (e === this.player || e.finished) continue;
        if (e.progress - this.player.progress > 0.92 && e.progress - this.player.progress < 1.6) {
          const d = Math.hypot(e.car.x - this.player.car.x, e.car.z - this.player.car.z);
          if (d < 120) { blue = true; break; }
        }
      }
      if (blue !== this._blueFlag) {
        this._blueFlag = blue;
        this.emit('flag', { flag: blue ? 'blue' : 'clear' });
      }
    }
    // cooldown → results
    if (this.state === 'cooldown') {
      this.cooldownLeft -= dt;
      const allAiDone = this.entities.every(e => e.isPlayer || e.finished || e.car.retired);
      if (this.cooldownLeft <= 0 || allAiDone) this._finish();
    }
    // qualifying timer
    if (this.mode === 'qualifying' && !this.qualDone && this.stateTime > (this.config.qualTime || 240)) {
      this._finishQualifying();
    }
  }

  _finishQualifying() {
    // grid = merge of best laps (AI use simulated pace when they never set one)
    const rows = this.entities.map(e => {
      let t = e.bestLap;
      if (t == null && e.driver) {
        // simulated qualifying time from skill
        const base = this.track.length / 55;
        t = base * (1.18 - e.driver.skill * 0.22) * (0.99 + this.rng() * 0.03);
      }
      if (t == null) t = this.track.length / 40 + 5;
      return { id: e.id, t: t + (e.penaltyTime || 0) };
    });
    rows.sort((a, b) => a.t - b.t);
    const gridOrder = rows.map(r => r.id);
    this.qualDone = true;
    this.emit('qualifyingDone', { gridOrder });
    this.state = 'grid';
    this.stateTime = 0;
    // re-place on the new grid
    gridOrder.forEach((id, i) => {
      const ent = this.entities.find(e => e.id === id);
      if (!ent) return;
      const pose = this.track.gridSlot(Math.min(19, i));
      ent.placeAt(pose.x, pose.z, pose.heading);
    });
    this._resetTiming();
    this.raceTime = 0;
  }

  // ------------------------------------------------------------
  // Collisions
  // ------------------------------------------------------------
  _resolveCollisions() {
    const bodies = this.entities.map(e => ({
      car: e.car, x: e.car.x, z: e.car.z, heading: e.car.heading, id: e.id,
    }));
    const impact = resolveCarCollisions(bodies);
    if (impact > 4000 && this.player && bodies.some(b => b.id === 'player')) {
      this.emit('impact', { strength: Math.min(1, impact / 20000) });
    }
    for (const e of this.entities) {
      const hit = resolveBarrier(this.track, { car: e.car }, e._nearIdx || 0, e._lat || 0);
      if (hit > 6 && e.isPlayer) this.emit('impact', { strength: Math.min(1, hit / 30) });
    }
  }

  // ------------------------------------------------------------
  // Standings & world views
  // ------------------------------------------------------------
  _updateStandings() {
    this.standings = this.entities.slice().sort((a, b) => {
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      return b.progress - a.progress;
    });
  }

  _gapText(ent, leader) {
    if (ent === leader) return 'LED';
    if (!leader) return '';
    const dProg = (leader.progress - ent.progress) * this.track.length;
    const v = Math.max(18, ent.car.speed);
    const gap = dProg / v;
    if (gap < 0.05) return '0.0';
    return gap < 60 ? `+${gap.toFixed(1)}` : `+${Math.floor(gap / 60)}:${(gap % 60).toFixed(0).padStart(2, '0')}`;
  }

  _syncWorldViews() {
    for (let i = 0; i < this.entities.length; i++) {
      const ent = this.entities[i];
      const view = this.worldViews[i];
      view.selfRef.lap = ent.lap;
      view.selfRef.id = ent.id;
      view.flags = this.flags;
      for (let j = 0; j < this.entities.length; j++) {
        const o = this.entities[j];
        const slot = view.cars[j];
        slot.id = o.id;
        slot.x = o.car.x; slot.z = o.car.z; slot.heading = o.car.heading;
        slot.speed = o.car.speed; slot.idx = o._nearIdx || 0;
        slot.progress = o.progress; slot.lap = o.lap;
        slot.retired = o.car.retired || o.finished;
      }
    }
  }

  // ------------------------------------------------------------
  // Visual sync (called after physics; rendering interpolates)
  // ------------------------------------------------------------
  _updateVisuals(dt) {
    for (const ent of this.entities) {
      ent.applyRenderAlpha = 1;   // game loop drives interpolation; keep 1 here
    }
  }

  /** HUD-facing snapshot. */
  hudState() {
    const p = this.player;
    const pos = this.standings.indexOf(p) + 1;
    return {
      state: this.state,
      mode: this.mode,
      raceTime: this.raceTime,
      lap: Math.min(p.lap + 1, this.totalLaps),
      totalLaps: this.totalLaps,
      position: pos || '-',
      fieldSize: this.entities.length,
      flags: this.flags,
      blue: this._blueFlag || false,
      pitRequest: this.pitRequest,
      pitMode: this.playerPit.mode,
      pitCompound: this.pitCompound,
      standings: this.standings.slice(0, 12).map((e) => ({
        id: e.id, name: e.name, color: e.color, team: e.teamName,
        gap: this._gapText(e, this.standings[0]),
        lap: e.lap, finished: e.finished, isPlayer: e.isPlayer,
        penalty: e.penaltyTime, bestLap: e.bestLap,
      })),
      fastestLap: this.fastestLap.entity
        ? { name: this.fastestLap.entity.name, time: this.fastestLap.time } : null,
    };
  }
}

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }