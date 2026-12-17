const express = require('express');
const http = require('http');
const path = require('path');
const { WebSocketServer } = require('ws');

const app = express();
const PORT = process.env.PORT || 3000;
const MAX_PLAYERS = 12;
const REJOIN_TTL = 120000;   // keep disconnected slots around for 2 min

app.use(express.static(path.join(__dirname, 'public')));
app.get('/healthz', (req, res) => res.json({ ok: true, rooms: rooms.size }));

const server = http.createServer(app);
const wss = new WebSocketServer({ server });

const COLORS = [
  '#e10600', '#00a2ff', '#ffcc00', '#00d97e', '#ff7a00', '#b967ff',
  '#00e5ff', '#ff4fa3', '#8bcc2b', '#ff5e78', '#7d7dff', '#c0c0c0',
];

/** code -> room */
const rooms = new Map();

function genCode() {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let code;
  do {
    code = '';
    for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
  } while (rooms.has(code));
  return code;
}

const playersOf = (room) => [...room.players.values()];
const send = (ws, msg) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); };
const sendTo = (room, msg, exceptId = null) => {
  for (const p of playersOf(room)) if (p.id !== exceptId) send(p.ws, msg);
};

function lobbyPayload(room) {
  return {
    type: 'lobby',
    code: room.code,
    hostId: room.hostId,
    phase: room.phase,
    config: { ...room.config },
    players: playersOf(room).map(p => ({ id: p.id, name: p.name, color: p.color, finished: p.finished })),
  };
}

function clearTimers(room) {
  if (room.countdownTimer) { clearInterval(room.countdownTimer); room.countdownTimer = null; }
  if (room.standingsTimer) { clearInterval(room.standingsTimer); room.standingsTimer = null; }
}

function resetRaceState(room) {
  for (const p of playersOf(room)) {
    p.lap = 0;
    p.cp = 0;
    p.finished = false;
    p.state = null;
  }
  room.finishOrder = [];
}

function joinAs(ws, room, name) {
  const id = room.nextId++;
  const used = new Set(playersOf(room).map(p => p.color));
  const color = COLORS.find(c => !used.has(c)) || COLORS[id % COLORS.length];
  const player = {
    id, ws,
    name: String(name || 'Player').trim().slice(0, 16) || 'Player',
    color,
    lap: 0, cp: 0, finished: false, state: null,
  };
  room.players.set(id, player);
  ws.room = room;
  ws.playerId = id;
  if (room.hostId == null) room.hostId = id;
  send(ws, { type: 'joined', id, code: room.code, phase: room.phase, config: { ...room.config } });
  sendTo(room, lobbyPayload(room));
}

function leaveRoom(ws, { keepSlot = false } = {}) {
  const room = ws.room;
  if (!room) return;
  const id = ws.playerId;
  const player = room.players.get(id);
  room.players.delete(id);
  ws.room = null;
  ws.playerId = null;

  if (room.players.size === 0) {
    if (!keepSlot) {
      clearTimers(room);
      rooms.delete(room.code);
      return;
    }
    // empty but slots may allow rejoin — schedule cleanup if nobody returns
    const code = room.code;
    setTimeout(() => {
      const r = rooms.get(code);
      if (r && r.players.size === 0) {
        clearTimers(r);
        rooms.delete(code);
      }
    }, REJOIN_TTL + 5000);
  }
  // keep a reconnection slot (name/color/last state) for REJOIN_TTL
  if (player && keepSlot) {
    room.slots.set(id, {
      name: player.name, color: player.color, state: player.state,
      lap: player.lap, cp: player.cp, finished: player.finished,
      expires: Date.now() + REJOIN_TTL,
    });
    setTimeout(() => {
      const slot = room.slots.get(id);
      if (slot && slot.expires <= Date.now()) room.slots.delete(id);
    }, REJOIN_TTL + 1000);
  }

  if (room.hostId === id) {
    const next = playersOf(room)[0];
    room.hostId = next ? next.id : (room.slots.keys().next().value ?? null);
  }

  sendTo(room, { type: 'playerLeft', id });
  sendTo(room, lobbyPayload(room));

  // If the race is running and everyone left who could finish, end it.
  if (room.phase === 'racing' && playersOf(room).length > 0 &&
      playersOf(room).every(p => p.finished)) {
    endRace(room);
  }
}

function progressOf(p) {
  return (p.lap || 0) * 1000 + (p.cp || 0);
}

function standingsList(room) {
  const ps = playersOf(room).slice().sort((a, b) => {
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    if (a.finished && b.finished) {
      return room.finishOrder.indexOf(a.id) - room.finishOrder.indexOf(b.id);
    }
    return progressOf(b) - progressOf(a);
  });
  return ps.map(p => ({
    id: p.id, name: p.name, color: p.color, finished: p.finished,
    lap: p.lap, cp: p.cp, pr: p.pr != null ? p.pr : null,
  }));
}

function broadcastStandings(room) {
  sendTo(room, { type: 'standings', order: standingsList(room) });
}

function startRace(room) {
  clearTimers(room);
  resetRaceState(room);
  room.phase = 'countdown';
  sendTo(room, lobbyPayload(room));
  // race seed: every client simulates the same AI fill + weather details
  const seed = Math.random().toString(36).slice(2, 10);
  sendTo(room, { type: 'raceStart', seed, config: { ...room.config } });

  let n = 3;
  sendTo(room, { type: 'countdown', n });
  room.countdownTimer = setInterval(() => {
    n--;
    if (n > 0) {
      sendTo(room, { type: 'countdown', n });
    } else {
      clearInterval(room.countdownTimer);
      room.countdownTimer = null;
      sendTo(room, { type: 'go' });
      room.phase = 'racing';
      room.standingsTimer = setInterval(() => broadcastStandings(room), 1000);
    }
  }, 1000);
}

function endRace(room) {
  clearTimers(room);
  room.phase = 'finished';
  sendTo(room, { type: 'raceOver', standings: standingsList(room) });
}

function backToLobby(room) {
  clearTimers(room);
  resetRaceState(room);
  room.phase = 'lobby';
  sendTo(room, { type: 'backToLobby' });
  sendTo(room, lobbyPayload(room));
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function handle(ws, msg) {
  switch (msg.type) {
    case 'create': {
      leaveRoom(ws);
      const code = genCode();
      const room = {
        code,
        hostId: null,
        players: new Map(),
        slots: new Map(),
        nextId: 1,
        phase: 'lobby',
        config: { laps: 3, trackId: null, weather: 'clear', aiFill: 0 },
        finishOrder: [],
        countdownTimer: null,
        standingsTimer: null,
      };
      rooms.set(code, room);
      joinAs(ws, room, msg.name);
      break;
    }

    case 'join': {
      const code = String(msg.code || '').toUpperCase().trim();
      const room = rooms.get(code);
      if (!room) return send(ws, { type: 'error', message: `Room "${code}" not found.` });
      if (room.players.size >= MAX_PLAYERS) return send(ws, { type: 'error', message: 'Room is full.' });
      leaveRoom(ws);
      joinAs(ws, room, msg.name);
      break;
    }

    case 'rejoin': {
      const code = String(msg.code || '').toUpperCase().trim();
      const room = rooms.get(code);
      const id = msg.id | 0;
      const slot = room && room.slots.get(id);
      if (!room || !slot || slot.expires < Date.now()) {
        return send(ws, { type: 'error', message: 'Could not rejoin that session.' });
      }
      if ([...room.players.values()].some(p => p.id === id)) {
        return send(ws, { type: 'error', message: 'That slot is already connected.' });
      }
      room.slots.delete(id);
      leaveRoom(ws);
      // restore the slot with the same id
      const player = {
        id, ws,
        name: slot.name, color: slot.color,
        lap: slot.lap || 0, cp: slot.cp || 0,
        finished: slot.finished || false, state: slot.state || null,
      };
      room.players.set(id, player);
      ws.room = room;
      ws.playerId = id;
      send(ws, {
        type: 'joined', id, code: room.code, phase: room.phase,
        config: { ...room.config }, rejoin: true, lastState: slot.state,
        standings: standingsList(room),
      });
      sendTo(room, lobbyPayload(room));
      break;
    }

    case 'setConfig': {
      const room = ws.room;
      if (!room || room.hostId !== ws.playerId) return;
      if (room.phase !== 'lobby' && room.phase !== 'finished') return;
      const c = room.config;
      if (msg.laps != null) c.laps = clamp(msg.laps | 0, 1, 50);
      if (msg.trackId != null) c.trackId = String(msg.trackId).slice(0, 32);
      if (msg.weather != null && ['clear', 'cloudy', 'lightRain', 'heavyRain'].includes(msg.weather)) {
        c.weather = msg.weather;
      }
      if (msg.aiFill != null) c.aiFill = clamp(msg.aiFill | 0, 0, 19);
      sendTo(room, lobbyPayload(room));
      break;
    }

    case 'start': {
      const room = ws.room;
      if (!room || room.hostId !== ws.playerId) return;
      if (room.phase !== 'lobby' && room.phase !== 'finished') return;
      if (playersOf(room).length < 1) return;
      startRace(room);
      break;
    }

    case 'toLobby': {
      const room = ws.room;
      if (!room || room.hostId !== ws.playerId) return;
      backToLobby(room);
      break;
    }

    case 'selectTrack': {
      const room = ws.room;
      if (!room || room.hostId !== ws.playerId) return;
      if (room.phase !== 'lobby' && room.phase !== 'finished') return;
      const id = String(msg.id || '').slice(0, 32);
      if (!id) return;
      room.config.trackId = id;
      sendTo(room, lobbyPayload(room));
      break;
    }

    case 'state': {
      const room = ws.room;
      if (!room) return;
      if (room.phase !== 'racing' && room.phase !== 'countdown') return;
      const p = room.players.get(ws.playerId);
      if (!p || p.finished) return;

      p.state = {
        x: +msg.x || 0,
        z: +msg.z || 0,
        heading: +msg.heading || 0,
        speed: +msg.speed || 0,
        lap: msg.lap | 0,
        cp: msg.cp | 0,
        pr: msg.pr != null ? +msg.pr : null,
      };
      if (msg.pr != null) p.pr = +msg.pr;
      sendTo(room, { type: 'state', id: p.id, ...p.state }, p.id);

      if (room.phase === 'racing' && p.state.lap >= room.config.laps && !p.finished) {
        p.finished = true;
        room.finishOrder.push(p.id);
        sendTo(room, { type: 'playerFinished', id: p.id, order: room.finishOrder.length });
        if (playersOf(room).every(q => q.finished)) endRace(room);
        else broadcastStandings(room);
      }
      break;
    }

    case 'ping':
      send(ws, { type: 'pong', t: msg.t });
      break;
  }
}

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.room = null;
  ws.playerId = null;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    try { handle(ws, msg); } catch (err) { console.error('handler error:', err); }
  });
  ws.on('close', () => leaveRoom(ws, { keepSlot: true }));
});

const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, 30000);

wss.on('close', () => clearInterval(heartbeat));

server.listen(PORT, () => {
  console.log(`Monoposto Racing listening on http://localhost:${PORT}`);
});