// Smoke test: two clients create/join a room, configure, race, finish,
// get results, and exercise rejoin + AI-fill seed broadcast.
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
  check('lobby carries config', lobbyB.config && typeof lobbyB.config.laps === 'number');

  // non-host cannot start
  b.send({ type: 'start' });
  let rejected = true;
  try { await b.waitFor('countdown', 700); rejected = false; } catch { /* timeout = correctly rejected */ }
  check('non-host start rejected', rejected);

  // host config: laps + weather + AI fill broadcast to everyone
  a.send({ type: 'setConfig', laps: 5, weather: 'lightRain', aiFill: 4 });
  await new Promise(r => setTimeout(r, 400));
  const cfgLobby = [...b.inbox].reverse().find(m => m.type === 'lobby' && m.config && m.config.laps === 5);
  check('host setConfig broadcasts', !!cfgLobby && cfgLobby.config.weather === 'lightRain' && cfgLobby.config.aiFill === 4);

  // non-host config rejected
  b.send({ type: 'setConfig', laps: 9 });
  await new Promise(r => setTimeout(r, 400));
  const badCfg = [...b.inbox].reverse().find(m => m.type === 'lobby' && m.config && m.config.laps === 9);
  check('non-host setConfig ignored', !badCfg);

  // track selection: host picks, everyone sees it; non-host cannot
  a.send({ type: 'selectTrack', id: 'monza' });
  await new Promise(r => setTimeout(r, 400));
  let bGotTrack = [...b.inbox].reverse().find(m => m.type === 'lobby' && m.config && m.config.trackId === 'monza');
  check('host selectTrack broadcasts', !!bGotTrack);
  b.send({ type: 'selectTrack', id: 'spa' });
  await new Promise(r => setTimeout(r, 400));
  bGotTrack = [...b.inbox].reverse().find(m => m.type === 'lobby' && m.config && m.config.trackId === 'spa');
  check('non-host selectTrack ignored', !bGotTrack);

  // start: raceStart (seed + config) then countdown
  a.send({ type: 'start' });
  const rs = await a.waitFor('raceStart');
  check('raceStart carries seed + config', typeof rs.seed === 'string' && rs.seed.length >= 4 && rs.config.laps === 5);
  const cd = await a.waitFor('countdown');
  check('countdown starts', cd.n === 3);
  await b.waitFor('countdown');
  await a.waitFor('go');
  await b.waitFor('go');
  check('go message received', true);

  // state relay (with continuous progress field)
  a.send({ type: 'state', x: 1, z: 2, heading: 0.5, speed: 10, lap: 0, cp: 1, pr: 0.25 });
  const relayed = await b.waitFor('state');
  check('state relayed to other player', relayed.x === 1 && relayed.cp === 1 && relayed.pr === 0.25);

  // standings
  a.send({ type: 'state', x: 1, z: 2, heading: 0.5, speed: 10, lap: 1, cp: 5, pr: 1.2 });
  await new Promise(r => setTimeout(r, 1300));
  const st = a.inbox.filter(m => m.type === 'standings').pop();
  check('standings broadcast', !!st && st.order.length === 2);

  // --- rejoin flow: Bob drops, reconnects into the same slot
  const bobId = b.inbox.find(m => m.type === 'joined').id;
  b.ws.close();
  await new Promise(r => setTimeout(r, 300));
  const left = a.inbox.find(m => m.type === 'playerLeft' && m.id === bobId);
  check('playerLeft on disconnect', !!left);

  const b2 = await client('Bob');
  b2.send({ type: 'rejoin', code: joined.code, id: bobId, name: 'Bob' });
  const rejoined = await b2.waitFor('joined');
  check('rejoin restores slot', rejoined.rejoin === true && rejoined.id === bobId);
  const rejoinLobby = await b2.waitFor('lobby');
  check('rejoin broadcasts lobby', rejoinLobby.players.length === 2);

  // both finish -> raceOver (config.laps = 5)
  a.send({ type: 'state', x: 0, z: 0, heading: 0, speed: 5, lap: 5, cp: 0, pr: 5 });
  const fin = await a.waitFor('playerFinished');
  check('finish detected at config laps', fin.order === 1);
  b2.send({ type: 'state', x: 0, z: 0, heading: 0, speed: 5, lap: 5, cp: 0, pr: 5 });
  const over = await a.waitFor('raceOver');
  check('raceOver when all finished', over.standings.length === 2);

  // host returns to lobby (wait for a lobby message that actually reflects
  // the reset — earlier lobby snapshots are still in the inbox)
  a.send({ type: 'toLobby' });
  await a.waitFor('backToLobby');
  const deadline = Date.now() + 5000;
  let lobby2 = null;
  while (Date.now() < deadline && !lobby2) {
    lobby2 = [...b2.inbox].reverse().find(m => m.type === 'lobby' && m.phase === 'lobby');
    if (!lobby2) await new Promise(r => setTimeout(r, 100));
  }
  check('back to lobby resets', !!lobby2 && lobby2.phase === 'lobby');

  a.ws.close();
  b2.ws.close();

  const failed = results.filter(r => !r.ok);
  console.log(failed.length === 0 ? '\nALL TESTS PASSED' : `\n${failed.length} TEST(S) FAILED`);
  process.exit(failed.length === 0 ? 0 : 1);
})().catch((err) => { console.error('SMOKE ERROR:', err.message); process.exit(1); });