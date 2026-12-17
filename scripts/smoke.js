// Smoke test: two clients create/join a room, race, finish, get results.
const WebSocket = require('ws');

const URL = process.env.URL || 'ws://localhost:3000';
const results = [];
function check(name, ok) {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
}

function client(name) {
  const ws = new WebSocket(URL);
  const c = { ws, name, inbox: [], waiters: [] };
  ws.on('message', (d) => {
    const msg = JSON.parse(d);
    c.inbox.push(msg);
    c.waiters = c.waiters.filter(w => {
      if (w.type === msg.type) { w.resolve(msg); return false; }
      return true;
    });
  });
  c.waitFor = (type, timeout = 8000) => new Promise((resolve, reject) => {
    const found = c.inbox.find(m => m.type === type);
    if (found) return resolve(found);
    const timer = setTimeout(() => reject(new Error(`${name}: timeout waiting for ${type}`)), timeout);
    c.waiters.push({ type, resolve: (m) => { clearTimeout(timer); resolve(m); } });
  });
  c.send = (msg) => ws.send(JSON.stringify(msg));
  return new Promise((resolve) => ws.on('open', () => resolve(c)));
}

(async () => {
  const a = await client('Alice');
  a.send({ type: 'create', name: 'Alice' });
  const joined = await a.waitFor('joined');
  check('create room', typeof joined.code === 'string' && joined.code.length === 4);
  await a.waitFor('lobby');

  const b = await client('Bob');
  b.send({ type: 'join', code: joined.code, name: 'Bob' });
  await b.waitFor('joined');
  const lobbyB = await b.waitFor('lobby');
  check('join room, 2 players', lobbyB.players.length === 2);

  // non-host cannot start
  b.send({ type: 'start' });
  let rejected = true;
  try { await b.waitFor('countdown', 700); rejected = false; } catch { /* timeout = correctly rejected */ }
  check('non-host start rejected', rejected);

  // track selection: host picks, everyone sees it; non-host cannot
  b.send({ type: 'selectTrack', id: 'monza' });
  await new Promise(r => setTimeout(r, 500));
  let bGotTrack = a.inbox.some(m => m.type === 'lobby' && m.trackId === 'monza');
  check('non-host selectTrack ignored', !bGotTrack);

  a.send({ type: 'selectTrack', id: 'spa' });
  let lobbyTrack = null;
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline && !lobbyTrack) {
    lobbyTrack = [...a.inbox].reverse().find(m => m.type === 'lobby' && m.trackId === 'spa');
    if (!lobbyTrack) await new Promise(r => setTimeout(r, 100));
  }
  check('host selectTrack broadcasts', !!lobbyTrack);

  a.send({ type: 'start' });
  const cd = await a.waitFor('countdown');
  check('countdown starts', cd.n === 3);
  await b.waitFor('countdown');
  await a.waitFor('go');
  await b.waitFor('go');
  check('go message received', true);

  // state relay
  a.send({ type: 'state', x: 1, z: 2, heading: 0.5, speed: 10, lap: 0, cp: 1 });
  const relayed = await b.waitFor('state');
  check('state relayed to other player', relayed.x === 1 && relayed.cp === 1);

  // standings
  a.send({ type: 'state', x: 1, z: 2, heading: 0.5, speed: 10, lap: 1, cp: 5 });
  await new Promise(r => setTimeout(r, 1300));
  const st = a.inbox.filter(m => m.type === 'standings').pop();
  check('standings broadcast', !!st && st.order.length === 2);

  // both finish -> raceOver
  a.send({ type: 'state', x: 0, z: 0, heading: 0, speed: 5, lap: 3, cp: 0 });
  const fin = await a.waitFor('playerFinished');
  check('finish detected', fin.order === 1);
  b.send({ type: 'state', x: 0, z: 0, heading: 0, speed: 5, lap: 3, cp: 0 });
  const over = await a.waitFor('raceOver');
  check('raceOver when all finished', over.standings.length === 2);

  // host returns to lobby
  a.send({ type: 'toLobby' });
  await a.waitFor('backToLobby');
  const lobby2 = await b.waitFor('lobby');
  check('back to lobby resets', lobby2.phase === 'lobby');

  a.ws.close();
  b.ws.close();

  const failed = results.filter(r => !r.ok);
  console.log(failed.length === 0 ? '\nALL TESTS PASSED' : `\n${failed.length} TEST(S) FAILED`);
  process.exit(failed.length === 0 ? 0 : 1);
})().catch((err) => { console.error('SMOKE ERROR:', err.message); process.exit(1); });