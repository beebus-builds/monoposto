// ============================================================
// Monoposto Racing — main game orchestration.
//
// Modes: menu (attract) · garage (preview) · session (offline
// race weekend) · mp (multiplayer). Owns the render loop with
// a fixed-step physics accumulator, routes session events to
// HUD/audio, and manages career + multiplayer flow.
// ============================================================
import * as THREE from 'three';
import { Engine } from './core/engine.js';
import { Input } from './core/input.js';
import { AudioSystem } from './audio/audio.js';
import { Weather } from './weather/weather.js';
import { CameraRig } from './camera/cameraRig.js';
import { Screens } from './ui/screens.js';
import { Hud } from './ui/hud.js';
import { NetClient } from './multiplayer/net.js';
import { loadSettings, saveSettings, loadCareer, saveCareer, newCareer } from './core/settings.js';
import { loadCarModels, carTemplates, createCarVisual } from './vehicles/carModel.js';
import { loadTrackside } from './tracks/trackside.js';
import { buildWorld } from './tracks/worldBuilder.js';
import { RaceSession, PHYS_DT } from './race/session.js';
import { CarEntity } from './vehicles/carEntity.js';
import { buildTrack, nearestSampleFull } from './tracks/trackData.js';
import { makeRng } from './core/rng.js';

const $ = (id) => document.getElementById(id);

class Game {
  constructor() {
    this.engine = new Engine($('game'));
    this.input = new Input();
    this.input.attach();
    this.audio = new AudioSystem();
    this.weather = new Weather(this.engine);
    this.rig = new CameraRig(this.engine.camera);
    this.net = new NetClient();
    this.settings = loadSettings();
    this.screens = new Screens(this);
    this.hud = new Hud(this);

    this.TRACKS = [];
    this.mode = 'loading';        // loading | menu | garage | session | mp
    this.session = null;
    this.sessionConfig = null;
    this.sessionMode = null;
    this.career = loadCareer();
    this.paused = false;
    this.acc = 0;
    this.lastT = performance.now();
    this.worldRefs = null;
    this._menuTrack = null;
    this._audioAcc = 0;
    this._lastMyId = null;
    this._lastRoomCode = null;

    // garage preview
    this.garage = null;
    this.livery = {
      color: this.settings.teamColor || '#e10600',
      accent: this.settings.teamAccent || '#f2f2f2',
      number: this.settings.carNumber ?? 27,
      modelId: this.settings.carModel || null,
    };

    this.screens.actions = {
      startQuick: (cfg) => this.startSession({ ...cfg, mode: 'race' }),
      startPractice: (cfg) => this.startSession({ ...cfg, mode: 'practice', aiCount: 0 }),
      newCareer: () => this.startNewCareer(),
      careerNext: () => this.careerNextRace(),
    };
    this.screens.bind();
    this.screens.syncSettingsForm(this.settings);
    this.rig.shakeEnabled = this.settings.shake !== false;

    this.net.onEvent = (msg) => this.onNet(msg);

    // audio must start from a user gesture
    const gesture = () => { this.audio.init(); this.applyVolumes(); };
    window.addEventListener('pointerdown', gesture, { once: true });
    window.addEventListener('keydown', gesture, { once: true });
  }

  // ============================================================
  // Boot
  // ============================================================
  async boot() {
    this.setProgress(10, 'Loading circuits…');
    await this.loadTracks();
    this.setProgress(45, 'Loading cars…');
    await loadCarModels();
    this.setProgress(75, 'Building trackside…');
    await loadTrackside();
    this.setProgress(100, 'Ready');

    this.screens.setup.trackId = this.TRACKS[0]?.id || null;
    this.buildMenuWorld();

    this.screens.show('main');
    this.mode = 'menu';
    $('mainStatus').textContent =
      `${this.TRACKS.length} circuits · ${carTemplates.list.length} car model${carTemplates.list.length > 1 ? 's' : ''}`;
    requestAnimationFrame((t) => this.frame(t));
  }

  setProgress(pct, text) {
    const f = $('loadFill'), t = $('loadText');
    if (f) f.style.width = pct + '%';
    if (t) t.textContent = text;
  }

  async loadTracks() {
    try {
      const res = await fetch('/tracks.json?' + Date.now());
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (Array.isArray(data.tracks) && data.tracks.length) this.TRACKS = data.tracks;
    } catch (err) {
      console.warn('tracks.json unavailable', err);
    }
    if (!this.TRACKS.length) {
      this.TRACKS = [{
        id: 'demo', gp: 'Demo GP', flag: '🏁', name: 'Demo Circuit', lengthM: 0,
        theme: { grass: 0x4a9e4f, sky: 0x87ceeb, decor: 'trees' },
        points: [
          [0, 0], [70, 0], [110, 10], [130, 40], [120, 75], [90, 90],
          [60, 85], [40, 100], [45, 130], [75, 145], [70, 175], [35, 190],
          [-10, 185], [-40, 165], [-45, 130], [-75, 115], [-105, 125],
          [-130, 105], [-125, 70], [-95, 55], [-90, 25], [-60, 5],
        ],
      }];
    }
  }

  trackById(id) {
    return this.TRACKS.find(t => t.id === id) || this.TRACKS[0];
  }

  buildMenuWorld(trackId) {
    const trackData = this.trackById(trackId);
    const track = buildTrack(trackData);
    this._menuTrack = track;
    this.worldRefs = buildWorld(this.engine, track, this.settings.graphics);
    this.rig.tracksidePoints = this.worldRefs?.tracksidePoints || [];
  }

  // ============================================================
  // Session lifecycle (offline)
  // ============================================================
  startSession(cfg) {
    this.audio.init();
    let config = { ...cfg };
    // qualifying option: run a qualifying session first, then the race
    if (config.qualifying && (config.mode || 'race') === 'race') {
      config.mode = 'qualifying';
    }

    const trackData = this.trackById(config.trackId || this.screens.setup.trackId);
    const seed = config.seed || makeSeed();
    const weatherPreset = config.weather && config.weather !== 'auto' ? config.weather : this.resolveAutoWeather();
    const tod = config.timeOfDay === 'night' ? 22 : config.timeOfDay === 'dusk' ? 18.6 : 12;

    const sessionCfg = {
      trackData,
      mode: config.mode || 'race',
      laps: config.laps || this.settings.laps,
      aiCount: config.mode === 'practice' ? 0 : (config.aiCount != null ? config.aiCount : this.settings.aiCount),
      difficulty: config.difficulty || this.settings.difficulty,
      startFrom: config.startFrom || this.settings.startFrom,
      assists: { ...this.settings.assists },
      pitAssist: this.settings.pitAssist,
      seed,
      playerName: this.settings.playerName || 'You',
      playerColor: this.livery.color,
      playerNumber: this.livery.number,
      playerModel: this.livery.modelId,
      gridOrder: config.gridOrder || null,
      qualTime: config.qualTime || 180,
      career: !!config.career,
      weather: weatherPreset,
      timeOfDay: tod,
    };
    this.sessionConfig = sessionCfg;
    this._createSession(sessionCfg);
  }

  _createSession(cfg) {
    this.clearSession();
    this.session = new RaceSession(this, cfg);
    this.sessionMode = cfg.mode;
    this.weather.setPreset(cfg.weather);
    this.weather.setTimeOfDay(cfg.timeOfDay);
    this.weather.setQuality(this.settings.graphics);

    this.worldRefs = buildWorld(this.engine, this.session.track, this.settings.graphics);
    this.weather.attachWorld(this.worldRefs);
    this.rig.tracksidePoints = this.worldRefs.tracksidePoints;

    for (const ent of this.session.entities) {
      this.engine.scene.add(ent.group);
      if (!ent.isPlayer) ent.addTag();
    }

    this.mode = 'session';
    this.paused = false;
    this.acc = 0;
    this.screens.show('none');
    this.hud.show();
    this.hud.flagBanner(null);
    if (cfg.mode === 'practice') {
      this.hud.message('FREE PRACTICE · R resets · P pits · C camera', 'info');
    } else if (cfg.mode === 'qualifying') {
      this.hud.message('QUALIFYING — set your best lap', 'info');
    }
    if (this.rig.mode === 'cinematic') this.rig.setMode('chase');
  }

  clearSession() {
    if (!this.session) return;
    for (const ent of this.session.entities) {
      this.engine.scene.remove(ent.group);
      disposeGroup(ent.group);
    }
    this.session = null;
    this.hud.hide();
  }

  quitToMenu() {
    this.clearSession();
    if (this.net.connected && this.net.code) this.net.send({ type: 'toLobby' });
    this.net.myId = null;
    this.net.code = null;
    this.net.players = [];
    this.net.remoteStates.clear();
    this.buildMenuWorld();
    this.screens.show('main');
    this.screens.renderCareer(this.career);
    this.mode = 'menu';
    this.rig.setMode('chase');
  }

  onScreenLeave() {
    if (this.mode === 'garage') this.closeGarage();
  }

  // ============================================================
  // Career
  // ============================================================
  startNewCareer() {
    const picks = ['albertpark', 'suzuka', 'miami', 'montreal']
      .filter(id => this.TRACKS.some(t => t.id === id));
    const extra = this.TRACKS.map(t => t.id).filter(id => !picks.includes(id));
    while (picks.length < 4 && extra.length) picks.push(extra.shift());
    this.career = newCareer(picks);
    this.career.seed = 'career-' + Date.now();
    saveCareer(this.career);
    this.careerNextRace();
  }

  careerNextRace() {
    if (!this.career || this.career.index >= this.career.gpIds.length) return;
    const gpId = this.career.gpIds[this.career.index];
    this.startSession({
      trackId: gpId,
      mode: 'race',
      laps: 6,
      aiCount: 19,
      difficulty: this.settings.difficulty,
      startFrom: this.settings.startFrom,
      seed: this.career.seed,          // fixed seed → consistent roster all season
      career: true,
    });
  }

  recordCareerResult(results) {
    if (!this.career) return;
    const idx = this.career.index;
    const me = results.find(r => r.isPlayer);
    const pos = me ? me.pos : results.length;
    const points = me ? me.points : 0;
    this.career.results[idx] = { pos, points, gpId: this.career.gpIds[idx] };
    for (const r of results) {
      const key = r.isPlayer ? 'YOU' : r.name;
      this.career.standings[key] = (this.career.standings[key] || 0) + (r.points || 0);
    }
    this.career.index++;
    saveCareer(this.career);
  }

  // ============================================================
  // Multiplayer
  // ============================================================
  async mpCreate(name) {
    try {
      $('mpError').textContent = '';
      await this.net.connect();
      this.net.create(name);
    } catch (e) {
      $('mpError').textContent = 'Could not reach the server.';
    }
  }

  async mpJoin(code, name) {
    try {
      $('mpError').textContent = '';
      await this.net.connect();
      this.net.join(code, name);
    } catch (e) {
      $('mpError').textContent = 'Could not reach the server.';
    }
  }

  mpSendConfig(cfg) {
    if (this.net.myId === this.net.hostId) this.net.setConfig(cfg);
  }

  mpLeave() {
    this.net.send({ type: 'toLobby' });
    this.clearSession();
    this.net.myId = null;
    this.net.code = null;
    this.net.players = [];
    this.buildMenuWorld();
    this.mode = 'menu';
  }

  mpStart() {
    this.net.start();   // server runs the countdown and broadcasts raceStart
  }

  mpReconnect() {
    if (this._lastRoomCode && this._lastMyId != null) {
      this.net.connect()
        .then(() => this.net.rejoin(this._lastRoomCode, this._lastMyId, this.settings.playerName || 'Player'))
        .catch(() => this.showDisconnect());
    } else {
      location.reload();
    }
  }

  showDisconnect() {
    $('scr-disconnect').classList.remove('hidden');
  }

  onNet(msg) {
    switch (msg.type) {
      case 'joined':
        this._lastMyId = msg.id;
        this._lastRoomCode = msg.code;
        if (msg.rejoin) {
          this.screens.toast('Reconnected!', 'good');
          if (msg.lastState && this.session?.player) {
            const s = msg.lastState;
            const p = this.session.player.car;
            p.x = s.x; p.z = s.z; p.heading = s.heading;
            p.vx = p.vz = 0;
          }
        }
        break;
      case 'lobby':
        this._lastRoomCode = msg.code;
        this.screens.renderLobby();
        if (this.mode === 'menu' && this.net.code) this.screens.showMPLobby();
        break;
      case 'error':
        $('mpError').textContent = msg.message || 'Error';
        this.screens.toast(msg.message, 'warn');
        break;
      case 'raceStart':
        this.startMPRace(msg.seed, msg.config);
        break;
      case 'countdown':
        this.hud.countdown(msg.n);
        this.audio.countdown(msg.n);
        break;
      case 'go':
        if (this.session) {
          this.session.state = 'racing';
          this.session.flags.phase = 'racing';
          this.session.stateTime = 0;
          for (const ent of this.session.entities) ent.lapStart = 0;
        }
        this.hud.go();
        this.audio.countdown(0);
        break;
      case 'playerLeft':
        this.screens.toast('A player left', 'info');
        break;
      case 'playerFinished':
        if (msg.id === this.net.myId) {
          this.hud.message('FINISHED — waiting for others…', 'good');
        }
        break;
      case 'standings':
        if (this.session) this.applyNetStandings(msg.order);
        break;
      case 'raceOver':
        this.finishMPRace(msg.standings);
        break;
      case 'backToLobby':
        this.clearSession();
        this.buildMenuWorld();
        this.screens.showMPLobby();
        this.screens.renderLobby();
        this.mode = 'menu';
        break;
      case 'closed':
        if (this.mode === 'mp' || this.session) this.showDisconnect();
        break;
    }
  }

  startMPRace(seed, config) {
    const trackData = this.trackById(config.trackId || this.net.config.trackId);
    const cfg = {
      trackData,
      mode: 'race',
      laps: config.laps || 3,
      aiCount: config.aiFill || 0,
      difficulty: this.settings.difficulty,
      startFrom: 'mid',
      seed,
      assists: { ...this.settings.assists },
      pitAssist: this.settings.pitAssist,
      playerName: this.settings.playerName || 'You',
      playerColor: this.livery.color,
      playerNumber: this.livery.number,
      playerModel: this.livery.modelId,
      weather: config.weather || 'clear',
      timeOfDay: 12,
    };
    this.sessionConfig = cfg;
    this._createSession(cfg);
    this.mode = 'mp';
    this.session.netMode = true;
    this.session.state = 'grid';   // wait for the server's GO

    for (const p of this.net.players) {
      if (p.id === this.net.myId) continue;
      this.addNetGhost(p);
    }
    this.hud.message('MULTIPLAYER — lights out to race', 'info');
  }

  addNetGhost(p) {
    if (!this.session) return;
    if (this.session.entities.some(e => e.id === 'p' + p.id)) return;
    const ent = new CarEntity({
      id: 'p' + p.id, name: p.name, color: p.color, accent: '#ffffff',
      number: 0, teamName: '', rng: makeRng('ghost' + p.id),
    });
    ent.netGhost = true;
    ent.netId = p.id;
    const slot = this.session.track.gridSlot(12);
    ent.placeAt(slot.x, slot.z, slot.heading);
    this.session.entities.push(ent);
    this.engine.scene.add(ent.group);
    ent.addTag();
  }

  applyNetStandings(order) {
    if (!this.session) return;
    for (const row of order) {
      const ent = this.session.entities.find(e =>
        e.id === 'p' + row.id || (e.isPlayer && row.id === this.net.myId));
      if (!ent) continue;
      ent.lap = row.lap || 0;
      if (row.pr != null) ent.progress = row.pr;
      else ent.progress = ent.lap + (row.cp || 0) / Math.max(1, this.session.track.cpCount);
      ent.finished = !!row.finished;
    }
    this.session._updateStandings();
  }

  finishMPRace(serverStandings) {
    if (!this.session) return;
    const session = this.session;
    const aiRows = session.entities
      .filter(e => e.driver)
      .map(e => ({
        id: e.id, name: e.name, color: e.color, team: e.teamName,
        finished: e.finished, isPlayer: false,
        progress: e.progress, bestLap: e.bestLap, penalty: e.penaltyTime,
      }));
    const humanRows = serverStandings.map((row, i) => {
      const ent = session.entities.find(e =>
        e.id === 'p' + row.id || (e.isPlayer && row.id === this.net.myId));
      return {
        pos: i + 1, id: 'p' + row.id, name: row.name, color: row.color,
        team: ent?.teamName || '', finished: row.finished,
        isPlayer: row.id === this.net.myId,
        bestLap: ent?.bestLap ?? null, penalty: 0, progress: row.pr ?? 0,
      };
    });
    const all = [...humanRows, ...aiRows];
    all.sort((a, b) => {
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      if (a.finished && b.finished) return (a.pos || 0) - (b.pos || 0);
      return (b.progress || 0) - (a.progress || 0);
    });
    all.forEach((r, i) => { r.pos = i + 1; r.points = 0; });
    session.state = 'finished';
    this.showResults({
      standings: all,
      fastestLap: session.fastestLap.entity
        ? {
            name: session.fastestLap.entity.name,
            color: session.fastestLap.entity.color,
            time: session.fastestLap.time,
          }
        : null,
      raceTime: session.raceTime,
      isMP: true,
    });
  }

  // ============================================================
  // Session events (RaceSession.emit → here)
  // ============================================================
  onSessionEvent(evt) {
    switch (evt.type) {
      case 'countdown':
        this.hud.countdown(evt.lights);
        this.audio.countdown(evt.lights);
        break;
      case 'go':
        this.hud.go();
        this.audio.countdown(0);
        break;
      case 'message':
        this.hud.message(evt.text, evt.kind);
        if (evt.kind === 'warn') this.audio.beep(220, 0.2, 0.12);
        break;
      case 'flag':
        this.hud.flagBanner(evt.flag === 'clear' ? null : evt.flag);
        break;
      case 'fastestLap':
        this.hud.message(`FASTEST LAP — ${evt.name} ${formatLapTime(evt.time)}`, 'good');
        break;
      case 'playerLap':
        if (evt.lap < evt.total) this.hud.message(`LAP ${evt.lap + 1}/${evt.total}`, 'info');
        break;
      case 'pitDone':
        this.audio.pitCrew();
        break;
      case 'penalty':
        this.audio.beep(180, 0.25, 0.15);
        break;
      case 'impact':
        this.audio.collision(evt.strength);
        this.rig.addTrauma(0.25 + evt.strength * 0.5);
        break;
      case 'recovered':
        this.rig.addTrauma(0.2);
        break;
      case 'playerFinished':
        this.hud.flagBanner('checkered');
        break;
      case 'chequered':
        this.hud.flagBanner('checkered');
        break;
      case 'qualifyingDone':
        this.startRaceAfterQualifying(evt.gridOrder);
        break;
      case 'results':
        if (this.sessionConfig?.career) this.recordCareerResult(evt.standings);
        this.showResults(evt);
        break;
    }
  }

  startRaceAfterQualifying(gridOrder) {
    this.hud.message('GRID LOCKED — race starting', 'good');
    const cfg = {
      ...this.sessionConfig,
      mode: 'race',
      gridOrder,
      seed: this.sessionConfig.seed + ':r',
    };
    setTimeout(() => {
      if (this.mode !== 'session') return;
      this.startSession(cfg);
    }, 1600);
  }

  showResults(evt) {
    const list = $('resultsList');
    list.innerHTML = '';
    const title = $('resultsTitle');
    if (this.sessionMode === 'practice') title.textContent = 'PRACTICE OVER';
    else if (evt.isMP) title.textContent = 'MULTIPLAYER RESULTS';
    else if (this.sessionMode === 'qualifying') title.textContent = 'QUALIFYING RESULTS';
    else title.textContent = 'RACE RESULTS';

    const summary = $('resultsSummary');
    const fl = evt.fastestLap;
    summary.innerHTML =
      `<span>Time <b>${formatClock(evt.raceTime)}</b></span>` +
      (fl ? `<span>Fastest lap <b style="color:${fl.color}">${escapeHtml(fl.name)} — ${formatLapTime(fl.time)}</b></span>` : '');

    evt.standings.forEach((r) => {
      const li = document.createElement('li');
      if (r.isPlayer) li.classList.add('me');
      li.innerHTML =
        `<span class="place">${r.pos}</span>` +
        `<span class="dot" style="background:${r.color}"></span>` +
        `<span><span class="rName">${escapeHtml(r.name)}${r.isPlayer && r.name !== 'You' ? ' (you)' : ''}</span><br/><span class="rTeam">${escapeHtml(r.team || '')}</span></span>` +
        (r.finished
          ? `<span class="rGap">${r.pos === 1 ? 'WINNER' : (r.gap || '')}${r.penalty ? ` +${Math.round(r.penalty)}s` : ''}</span>` +
            (r.bestLap ? `<span class="rBest">best ${formatLapTime(r.bestLap)}</span>` : '')
          : '<span class="dnf">DNF</span>');
      list.appendChild(li);
    });

    const isCareer = !!this.sessionConfig?.career && this.sessionMode !== 'practice';
    const seasonDone = isCareer && this.career && this.career.index >= this.career.gpIds.length;
    $('btnResultsNext').classList.toggle('hidden', !isCareer);
    $('btnResultsAgain').classList.toggle('hidden', isCareer || evt.isMP);
    $('btnResultsNext').textContent = seasonDone ? 'SEASON SUMMARY ›' : 'NEXT RACE ›';

    this.hud.hide();
    this.screens.show('results');
    this.rig.setMode('cinematic');
    this.audio.beep(660, 0.15, 0.12);
    setTimeout(() => this.audio.beep(880, 0.3, 0.12), 160);
  }

  resultsAgain() {
    const cfg = { ...this.sessionConfig };
    delete cfg.gridOrder;
    this.startSession(cfg);
  }

  resultsNext() {
    if (this.sessionConfig?.career) {
      this.screens.show('career');
      this.screens.renderCareer(this.career);
    } else {
      this.quitToMenu();
    }
  }

  // ============================================================
  // Garage
  // ============================================================
  openGarage() {
    if (!this.garage) this._buildGarage();
    this.mode = 'garage';
    this.screens.renderGarage(this.livery, carTemplates.list);
    this.screens.show('garage');
    this.refreshGarageCar();
  }

  closeGarage() {
    this.mode = 'menu';
  }

  _buildGarage() {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1018);
    // studio reflections for the paint/clearcoat (day env from the engine)
    scene.environment = this.engine.scene.environment;
    const cam = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);

    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(4, 6, 3);
    const fill = new THREE.DirectionalLight(0x88aaff, 0.7);
    fill.position.set(-5, 3, -4);
    const rim = new THREE.DirectionalLight(0xe10600, 0.9);
    rim.position.set(0, 2, -6);
    scene.add(key, fill, rim, new THREE.AmbientLight(0x334055, 1.1));

    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(4.4, 4.6, 0.12, 48),
      new THREE.MeshStandardMaterial({ color: 0x141a24, metalness: 0.6, roughness: 0.4 })
    );
    disc.position.y = -0.06;
    scene.add(disc);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(4.5, 0.03, 8, 64),
      new THREE.MeshBasicMaterial({ color: 0xe10600 })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.02;
    scene.add(ring);

    const pivot = new THREE.Group();
    scene.add(pivot);

    this.garage = {
      scene, cam, pivot,
      dist: 8.5, angle: 0.6, height: 2.4,
      dragging: false, lastX: 0, lastY: 0,
      carVisual: null,
    };

    const canvas = this.engine.canvas;
    canvas.addEventListener('pointerdown', (e) => {
      if (this.mode !== 'garage') return;
      this.garage.dragging = true;
      this.garage.lastX = e.clientX; this.garage.lastY = e.clientY;
    });
    window.addEventListener('pointermove', (e) => {
      if (this.mode !== 'garage' || !this.garage?.dragging) return;
      this.garage.angle += (e.clientX - this.garage.lastX) * 0.01;
      this.garage.height = clamp(this.garage.height + (e.clientY - this.garage.lastY) * 0.02, 0.6, 6);
      this.garage.lastX = e.clientX; this.garage.lastY = e.clientY;
    });
    window.addEventListener('pointerup', () => { if (this.garage) this.garage.dragging = false; });
    canvas.addEventListener('wheel', (e) => {
      if (this.mode !== 'garage') return;
      e.preventDefault();
      this.garage.dist = clamp(this.garage.dist + e.deltaY * 0.004, 5, 14);
    }, { passive: false });
  }

  refreshGarageCar() {
    const g = this.garage;
    if (!g) return;
    if (g.carVisual) {
      g.pivot.remove(g.carVisual.group);
      disposeGroup(g.carVisual.group);
    }
    const tpl = carTemplates.list.find(t => t.id === this.livery.modelId) || carTemplates.list[0];
    g.carVisual = createCarVisual(tpl, {
      color: this.livery.color, accent: this.livery.accent, number: this.livery.number,
    });
    g.pivot.add(g.carVisual.group);
  }

  saveLivery(state) {
    this.settings.teamColor = state.color;
    this.settings.teamAccent = state.accent;
    this.settings.carNumber = state.number;
    this.settings.carModel = state.modelId;
    saveSettings(this.settings);
  }

  // ============================================================
  // Settings
  // ============================================================
  applyGraphics(name) {
    this.settings.graphics = name;
    saveSettings(this.settings);
    this.engine.applyQuality(name);
    this.weather.setQuality(name);
    if (this.session) {
      this.worldRefs = buildWorld(this.engine, this.session.track, name);
      this.weather.attachWorld(this.worldRefs);
      this.rig.tracksidePoints = this.worldRefs.tracksidePoints;
    } else if (this._menuTrack) {
      this.worldRefs = buildWorld(this.engine, this._menuTrack, name);
      this.rig.tracksidePoints = this.worldRefs?.tracksidePoints || [];
    }
  }

  updateAssist(key, value) {
    this.settings.assists[key] = value;
    saveSettings(this.settings);
    if (this.session) this.session.assists[key] = value;
  }

  updateSetting(key, value) {
    this.settings[key] = value;
    saveSettings(this.settings);
    if (key === 'shake') this.rig.shakeEnabled = !!value;
  }

  applyVolumes() {
    this.audio.setVolume('master', this.settings.masterVolume);
    this.audio.setVolume('engine', this.settings.engineVolume);
    this.audio.setVolume('ambient', this.settings.ambientVolume);
  }

  resolveAutoWeather() {
    const w = this.settings.weather;
    return w && w !== 'auto' ? w : 'clear';
  }

  // ============================================================
  // Pause / actions
  // ============================================================
  setPaused(p) {
    if (!this.session) return;
    this.paused = p;
    if (p) this.screens.show('pause');
    else this.screens.show('none');
  }

  restartSession() {
    const cfg = this.sessionConfig;
    if (!cfg) return;
    this.paused = false;
    if (cfg.career) this.careerNextRace();
    else this.startSession({ ...cfg });
  }

  handleActions() {
    const inp = this.input;
    if (inp.consume('mute')) {
      const m = this.audio.toggleMute();
      this.screens.toast(m ? 'Muted' : 'Sound on', 'info', 1200);
    }
    if (inp.consume('pause')) {
      if (this.screens.current === 'settings' && this._pauseBack) {
        this._pauseBack = false;
        this.screens.show(this.session && !this.paused ? 'none' : 'pause');
      } else if (this.session && (this.mode === 'session' || this.mode === 'mp')) {
        this.setPaused(!this.paused);
      }
    }
    if (!this.session || this.paused) return;

    if (inp.consume('camera')) {
      const m = this.rig.cycle();
      this.hud.message(`Camera: ${m.toUpperCase()}`, 'info');
    }
    if (inp.consume('reset')) {
      this.resetPlayerToTrack();
    }
  }

  resetPlayerToTrack() {
    const s = this.session;
    if (!s?.player) return;
    const car = s.player.car;
    const near = nearestSampleFull(s.track, car.x, car.z);
    const p = s.track.points[near.idx];
    const t = s.track.tangents[near.idx];
    car.reset(p.x, p.z, Math.atan2(t.x, t.z));
    car.damage = Math.max(0, car.damage - 0.1);
    this.hud.message('Reset to track', 'info');
  }

  _playerInput() {
    const st = this.input.state;
    return {
      throttle: st.throttle,
      brake: st.brake,
      steer: st.steer,
      handbrake: st.handbrake,
      drs: st.drs,
      pit: !!this.input.consume('pit'),
      compound: this.input.consume('compound') || null,
    };
  }

  // ============================================================
  // Main loop
  // ============================================================
  frame(now) {
    requestAnimationFrame((t) => this.frame(t));
    const dt = Math.min(0.1, (now - this.lastT) / 1000);
    this.lastT = now;

    this.input.update(dt);
    this.handleActions();

    const inSession = (this.mode === 'session' || this.mode === 'mp') && this.session && !this.paused;

    if (inSession) {
      const s = this.session;
      this.acc += dt;
      let steps = 0;
      // held inputs apply to EVERY fixed step in the frame (one-shot actions
      // like pit/compound are consumed once, inside _playerInput)
      const playerInput = this._playerInput();
      while (this.acc >= PHYS_DT && steps < 12) {
        s.step(PHYS_DT, playerInput);
        this.acc -= PHYS_DT;
        steps++;
      }
      if (steps >= 12) this.acc = 0;
      const alpha = this.acc / PHYS_DT;

      for (const ent of s.entities) {
        if (ent.netGhost) this.updateNetGhost(ent, dt);
        else ent.applyRender(alpha);
      }

      if (this.mode === 'mp' && s.player && !s.player.finished) {
        const car = s.player.car;
        this.net.sendState({
          x: car.x, z: car.z, heading: car.heading, speed: car.speed,
          lap: s.player.lap, cp: s.player.nextCp,
          pr: s.player.progress,
        });
        this.net.interpolateRemotes(dt);
      }

      this.hud.setFlagsPips(s.flags, s._blueFlag);
      this.hud.update(dt, s);
    }

    if (this.mode === 'garage' && this.garage) {
      this.renderGarage(dt);
      return;
    }

    const playerEnt = inSession ? this.session.player : null;
    const showPlayer = playerEnt && playerEnt.group.parent === this.engine.scene;
    if (showPlayer) this.engine.updateShadowFocus(playerEnt.renderPos.x, playerEnt.renderPos.z);

    this.rig.update(dt, showPlayer ? playerEnt : null, {
      attract: !showPlayer,
      tracksidePoints: this.rig.tracksidePoints,
    });

    // name tags fade out when their car is right at the chase camera
    if (inSession) {
      const cam = this.engine.camera.position;
      for (const ent of this.session.entities) ent.updateTag(cam.x, cam.z);
    }

    this.weather.update(dt, this.engine.camera, showPlayer ? playerEnt : null);
    this.updateAudio(dt, inSession && showPlayer);

    this.engine.render();
  }

  updateNetGhost(ent, dt) {
    const rs = this.net.remoteStates.get(ent.netId);
    if (!rs) return;
    const k = 1 - Math.exp(-dt * 10);
    ent.car.x += (rs.x - ent.car.x) * k;
    ent.car.z += (rs.z - ent.car.z) * k;
    let d = (rs.heading - ent.car.heading) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    ent.car.heading += d * k;
    ent.prev.x = ent.car.x; ent.prev.z = ent.car.z; ent.prev.heading = ent.car.heading;
    ent.cur.x = ent.car.x; ent.cur.z = ent.car.z; ent.cur.heading = ent.car.heading;
    ent.applyRender(1);
    for (const w of ent.visual.wheels) {
      w.spin += (rs.speed / Math.max(0.15, w.radius)) * dt;
      w.node.rotation.x = w.spin;
    }
  }

  updateAudio(dt, active) {
    if (!this.audio.started) return;
    this._audioAcc += dt;
    if (this._audioAcc < 1 / 30) return;
    this._audioAcc = 0;

    const s = this.session;
    if (!active || !s?.player) {
      this.audio.update({ active: false, rpm: 0, throttle: 0, speed: 0 });
      return;
    }
    const car = s.player.car;
    const cam = this.engine.camera;
    const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
    const aiCars = [];
    for (const ent of s.entities) {
      if (ent.isPlayer || !ent.driver) continue;
      const dx = ent.car.x - cam.position.x;
      const dz = ent.car.z - cam.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 75) continue;
      aiCars.push({
        rpm: ent.car.rpm, throttle: ent.car.throttleOut, speed: ent.car.speed,
        dist, panX: (dx * camRight.x + dz * camRight.z) / Math.max(8, dist),
      });
    }
    aiCars.sort((a, b) => a.dist - b.dist);

    let crowdDist = 400;
    if (this.worldRefs?.crowdPoints) {
      for (const c of this.worldRefs.crowdPoints) {
        const d = Math.hypot(c.x - car.x, c.z - car.z);
        if (d < crowdDist) crowdDist = d;
      }
    }

    this.audio.update({
      active: true,
      rpm: car.rpm, maxRpm: 13200,
      throttle: car.throttleOut,
      speed: car.speed,
      slipRear: car.slipRear, slipFront: car.slipFront,
      brakeOut: car.brakeOut,
      justShifted: car.justShifted,
      surface: car.surface,
      rainIntensity: this.weather.intensity,
      crowdDist,
      aiCars: aiCars.slice(0, 3),
    });
    if (car.justShifted) this.rig.addFovKick(1.6);
  }

  renderGarage(dt) {
    const g = this.garage;
    g.pivot.rotation.y += dt * 0.15;
    const a = g.angle;
    g.cam.position.set(Math.sin(a) * g.dist, g.height, Math.cos(a) * g.dist);
    g.cam.lookAt(0, 0.55, 0);
    g.cam.aspect = window.innerWidth / window.innerHeight;
    g.cam.updateProjectionMatrix();
    this.engine.renderer.render(g.scene, g.cam);
  }
}

// ============================================================
// helpers
// ============================================================
function disposeGroup(group) {
  group.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) { if (m.map) m.map.dispose(); m.dispose(); }
    }
  });
}

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function makeSeed() { return Math.random().toString(36).slice(2, 10); }

function formatLapTime(t) {
  if (t == null || !Number.isFinite(t)) return '—';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(3)}`;
}
function formatClock(t) {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

// ============================================================
// Boot
// ============================================================
const game = new Game();
game.boot().catch((err) => {
  console.error('Boot failed:', err);
  const el = $('loadText');
  if (el) el.textContent = 'Boot failed — see console. ' + (err?.message || '');
});

window.__game = game;   // debugging hook