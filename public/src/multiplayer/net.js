// ============================================================
// Multiplayer net client — WebSocket protocol compatible with
// server.js: rooms with 4-letter codes, host config (laps /
// track / weather / AI fill), countdown, 20 Hz state relay,
// standings, results, and slot reconnection.
//
// The server is authoritative for race state (laps, finishes,
// standings). Clients simulate their own car + locally-seeded
// AI fill and relay positions at 20 Hz.
// ============================================================

export class NetClient {
  constructor() {
    this.ws = null;
    this.myId = null;
    this.code = null;
    this.hostId = null;
    this.phase = 'menu';        // menu | lobby | countdown | racing | finished
    this.config = { laps: 3, trackId: null, weather: 'clear', aiFill: 0 };
    this.players = [];          // lobby roster [{id,name,color,finished}]
    this.remoteStates = new Map();   // id -> {x,z,heading,speed,lap,cp,pr, tx,tz,theading, tspeed, tlap, tcp, tpr}
    this.standings = [];
    this.connected = false;
    this.onEvent = null;        // (msg) => void — the game routes everything
    this._lastSend = 0;
  }

  get supported() { return typeof WebSocket !== 'undefined'; }

  connect() {
    return new Promise((resolve, reject) => {
      if (this.ws && this.ws.readyState === 1) return resolve();
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      let ws;
      try {
        ws = new WebSocket(`${proto}://${location.host}`);
      } catch (e) { return reject(e); }
      this.ws = ws;
      const timeout = setTimeout(() => { try { ws.close(); } catch {} reject(new Error('connection timeout')); }, 8000);
      ws.onopen = () => {
        clearTimeout(timeout);
        this.connected = true;
        resolve();
      };
      ws.onerror = () => { clearTimeout(timeout); };
      ws.onclose = () => {
        this.connected = false;
        if (this.onEvent) this.onEvent({ type: 'closed' });
      };
      ws.onmessage = (ev) => {
        let msg;
        try { msg = JSON.parse(ev.data); } catch { return; }
        this._handle(msg);
      };
    });
  }

  _handle(msg) {
    switch (msg.type) {
      case 'joined':
        this.myId = msg.id;
        this.code = msg.code;
        if (msg.config) this.config = { ...this.config, ...msg.config };
        if (msg.phase) this.phase = msg.phase;
        break;
      case 'lobby':
        this.hostId = msg.hostId;
        this.phase = msg.phase;
        this.players = msg.players || [];
        if (msg.config) this.config = { ...msg.config, ...msg.config };
        break;
      case 'state': {
        let rs = this.remoteStates.get(msg.id);
        if (!rs) {
          rs = { x: msg.x, z: msg.z, heading: msg.heading, speed: msg.speed,
                 lap: msg.lap, cp: msg.cp, pr: msg.pr,
                 tx: msg.x, tz: msg.z, theading: msg.heading, tspeed: msg.speed,
                 tlap: msg.lap, tcp: msg.cp, tpr: msg.pr };
          this.remoteStates.set(msg.id, rs);
        } else {
          rs.tx = msg.x; rs.tz = msg.z; rs.theading = msg.heading; rs.tspeed = msg.speed;
          rs.tlap = msg.lap; rs.tcp = msg.cp; rs.tpr = msg.pr;
        }
        break;
      }
      case 'playerLeft':
        this.remoteStates.delete(msg.id);
        this.players = this.players.filter(p => p.id !== msg.id);
        break;
      case 'standings':
        this.standings = msg.order || [];
        break;
      case 'pong':
        break;
    }
    if (this.onEvent) this.onEvent(msg);
  }

  send(msg) {
    if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(msg));
  }

  create(name) { this.send({ type: 'create', name }); }
  join(code, name) { this.send({ type: 'join', code: String(code).toUpperCase().trim(), name }); }
  rejoin(code, id, name) { this.send({ type: 'rejoin', code, id, name }); }
  setConfig(cfg) { this.send({ type: 'setConfig', ...cfg }); }
  selectTrack(id) { this.send({ type: 'selectTrack', id }); }
  start() { this.send({ type: 'start' }); }
  toLobby() { this.send({ type: 'toLobby' }); }

  /** 20 Hz car state broadcast (throttled internally). */
  sendState(s) {
    const now = performance.now();
    if (now - this._lastSend < 48) return;
    this._lastSend = now;
    this.send({
      type: 'state',
      x: +s.x.toFixed(2),
      z: +s.z.toFixed(2),
      heading: +s.heading.toFixed(3),
      speed: +s.speed.toFixed(1),
      lap: s.lap | 0,
      cp: s.cp | 0,
      pr: s.pr != null ? +s.pr.toFixed(4) : null,
    });
  }

  /** Interpolate remote car states for rendering. */
  interpolateRemotes(dt) {
    const k = 1 - Math.exp(-dt * 12);
    for (const rs of this.remoteStates.values()) {
      rs.x += (rs.tx - rs.x) * k;
      rs.z += (rs.tz - rs.z) * k;
      rs.heading += shortDelta(rs.heading, rs.theading) * k;
      rs.speed += (rs.tspeed - rs.speed) * k;
      rs.lap = rs.tlap; rs.cp = rs.tcp;
      if (rs.tpr != null) rs.pr = rs.tpr;
    }
  }
}

function shortDelta(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}