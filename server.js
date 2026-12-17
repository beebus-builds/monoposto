const express = require('express');
const http = require('http');
const path = require('path');
const { WebSocketServer } = require('ws');

const app = express();
const PORT = process.env.PORT || 3000;
const TOTAL_LAPS = 3;
const MAX_PLAYERS = 12;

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

const lobbyPayload = (room) => ({
  type: 'lobby',
  code: room.code,
  hostId: room.hostId,
  laps: room.laps,
  phase: room.phase,
  trackId: room.trackId || null,
  players: playersOf(room).map(p => ({ id: p.id, name: p.name, color: p.color })),
});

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
  send(ws, { type: 'joined', id, code: room.code, laps: room.laps });
  sendTo(room, lobbyPayload(room));
}

function leaveRoom(ws) {
  const room = ws.room;
  if (!room) return;
  const id = ws.playerId;
  room.players.delete(id);
  ws.room = null;
  ws.playerId = null;

  if (room.players.size === 0) {
    clearTimers(room);
    rooms.delete(room.code);
    return;
  }
  if (room.hostId === id) room.hostId = playersOf(room)[0].id;

  sendTo(room, { type: 'playerLeft', id });
  sendTo(room, lobbyPayload(room));

  // If the race is running and everyone left who could finish, end it.
  if (room.phase === 'racing' && playersOf(room).every(p => p.finished)) {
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
  return ps.map(p => ({ id: p.id, name: p.name, color: p.color, finished: p.finished, lap: p.lap }));
}

function broadcastStandings(room) {
  sendTo(room, { type: 'standings', order: standingsList(room) });
}

function startRace(room) {
  clearTimers(room);
  resetRaceState(room);
  room.phase = 'countdown';
  sendTo(room, lobbyPayload(room));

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

function handle(ws, msg) {
  switch (msg.type) {
    case 'create': {
      leaveRoom(ws);
      const code = genCode();
      const room = {
        code,
        hostId: null,
        players: new Map(),
        nextId: 1,
        phase: 'lobby',
        laps: TOTAL_LAPS,
        trackId: null,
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
      room.trackId = id;
      sendTo(room, lobbyPayload(room));
      break;
    }

    case 'state': {
      const room = ws.room;
      if (!room || room.phase !== 'racing') return;
      const p = room.players.get(ws.playerId);
      if (!p || p.finished) return;

      p.state = {
        x: +msg.x || 0,
        z: +msg.z || 0,
        heading: +msg.heading || 0,
        speed: +msg.speed || 0,
        lap: msg.lap | 0,
        cp: msg.cp | 0,
      };
      sendTo(room, { type: 'state', id: p.id, ...p.state }, p.id);

      if (p.state.lap >= room.laps && !p.finished) {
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
  ws.on('close', () => leaveRoom(ws));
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