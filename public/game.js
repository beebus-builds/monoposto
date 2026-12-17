import * as THREE from 'three';

// ============================================================
// Track definition
// ============================================================
const CONTROL_POINTS = [
  [0, 0], [70, 0], [110, 10], [130, 40], [120, 75], [90, 90],
  [60, 85], [40, 100], [45, 130], [75, 145], [70, 175], [35, 190],
  [-10, 185], [-40, 165], [-45, 130], [-75, 115], [-105, 125],
  [-130, 105], [-125, 70], [-95, 55], [-90, 25], [-60, 5],
];

const ROAD_HALF = 7;          // half width of the road
const SAMPLES = 600;          // centerline samples
const CP_COUNT = 24;          // checkpoints
const CP_RADIUS = 18;         // must pass within this distance of a checkpoint
const TOTAL_LAPS_FALLBACK = 3;

const curve = new THREE.CatmullRomCurve3(
  CONTROL_POINTS.map(([x, z]) => new THREE.Vector3(x, 0, z)),
  true, 'catmullrom', 0.5
);
const pathPoints = curve.getSpacedPoints(SAMPLES).slice(0, SAMPLES); // closed loop
const tangents = pathPoints.map((_, i) => {
  const a = pathPoints[(i - 1 + SAMPLES) % SAMPLES];
  const b = pathPoints[(i + 1) % SAMPLES];
  return new THREE.Vector3().subVectors(b, a).normalize();
});
const sides = tangents.map(t => new THREE.Vector3(t.z, 0, -t.x)); // right side

const cpStep = Math.floor(SAMPLES / CP_COUNT);
const checkpointPositions = [];
for (let c = 0; c < CP_COUNT; c++) checkpointPositions.push(pathPoints[c * cpStep].clone());

// ============================================================
// Scene setup
// ============================================================
const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87ceeb);
scene.fog = new THREE.Fog(0x87ceeb, 350, 950);

const camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.1, 2000);

scene.add(new THREE.HemisphereLight(0xcfe8ff, 0x3f7f3f, 0.95));
const sun = new THREE.DirectionalLight(0xffffff, 1.0);
sun.position.set(120, 220, 80);
scene.add(sun);

// Grass
const grass = new THREE.Mesh(
  new THREE.PlaneGeometry(2400, 2400),
  new THREE.MeshLambertMaterial({ color: 0x4a9e4f })
);
grass.rotation.x = -Math.PI / 2;
grass.position.y = -0.06;
scene.add(grass);

function ribbonGeometry(halfWidth, y, offsetFn) {
  const positions = [];
  const indices = [];
  for (let i = 0; i <= SAMPLES; i++) {
    const idx = i % SAMPLES;
    const p = pathPoints[idx];
    const s = sides[idx];
    const hw = offsetFn ? offsetFn(idx) : halfWidth;
    positions.push(p.x + s.x * hw, y, p.z + s.z * hw);
    positions.push(p.x - s.x * hw, y, p.z - s.z * hw);
    if (i < SAMPLES) {
      const a = i * 2, b = i * 2 + 1, c = i * 2 + 2, d = i * 2 + 3;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Road
const road = new THREE.Mesh(
  ribbonGeometry(ROAD_HALF, 0),
  new THREE.MeshLambertMaterial({ color: 0x3a3f47 })
);
scene.add(road);

// White edge lines
for (const side of [1, -1]) {
  const line = new THREE.Mesh(
    ribbonGeometry(0.35, 0.02, () => side * (ROAD_HALF - 0.45)),
    new THREE.MeshBasicMaterial({ color: 0xffffff })
  );
  // rebuild with offset: shift the whole ribbon laterally
  const pos = line.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const idx = Math.floor(i / 2) % SAMPLES;
    const p = pathPoints[idx];
    const s = sides[idx];
    const cx = p.x + s.x * side * (ROAD_HALF - 0.45);
    const cz = p.z + s.z * side * (ROAD_HALF - 0.45);
    const off = (i % 2 === 0 ? 0.35 : -0.35);
    pos.setXYZ(i, cx + s.x * off, 0.02, cz + s.z * off);
  }
  pos.needsUpdate = true;
  scene.add(line);
}

// Start/finish line (checker-ish stripe)
{
  const p = pathPoints[0];
  const s = sides[0];
  const stripe = new THREE.Mesh(
    new THREE.PlaneGeometry(ROAD_HALF * 2, 3),
    new THREE.MeshBasicMaterial({ color: 0xffffff })
  );
  stripe.rotation.x = -Math.PI / 2;
  stripe.rotation.z = -Math.atan2(s.z, s.x);
  stripe.position.set(p.x, 0.03, p.z);
  scene.add(stripe);

  // start gantry poles
  const poleMat = new THREE.MeshLambertMaterial({ color: 0xdddddd });
  for (const side of [1, -1]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 8, 8), poleMat);
    pole.position.set(p.x + s.x * side * (ROAD_HALF + 1), 4, p.z + s.z * side * (ROAD_HALF + 1));
    scene.add(pole);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry((ROAD_HALF + 1) * 2, 1, 1), new THREE.MeshLambertMaterial({ color: 0xe10600 }));
  beam.position.set(p.x, 8, p.z);
  beam.rotation.y = Math.atan2(s.x, s.z);
  scene.add(beam);
}

// Trees for a sense of speed (kept off the road)
{
  const trunkGeo = new THREE.CylinderGeometry(0.4, 0.55, 3, 6);
  const leafGeo = new THREE.ConeGeometry(2.6, 6, 7);
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x6b4a2b });
  const leafMat = new THREE.MeshLambertMaterial({ color: 0x2e7d32 });
  let placed = 0, attempts = 0;
  const rand = (() => { let s = 12345; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  while (placed < 70 && attempts < 2000) {
    attempts++;
    const x = (rand() - 0.5) * 520;
    const z = (rand() - 0.5) * 520 + 90;
    let minD = Infinity;
    for (let i = 0; i < SAMPLES; i += 6) {
      const dx = pathPoints[i].x - x, dz = pathPoints[i].z - z;
      const d = dx * dx + dz * dz;
      if (d < minD) minD = d;
    }
    if (minD < 22 * 22) continue;
    const tree = new THREE.Group();
    const trunk = new THREE.Mesh(trunkGeo, trunkMat); trunk.position.y = 1.5;
    const leaf = new THREE.Mesh(leafGeo, leafMat); leaf.position.y = 5.5;
    tree.add(trunk, leaf);
    tree.position.set(x, 0, z);
    const sc = 0.8 + rand() * 0.8;
    tree.scale.setScalar(sc);
    scene.add(tree);
    placed++;
  }
}

// ============================================================
// Cars
// ============================================================
function makeCarMesh(color) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshLambertMaterial({ color });
  const darkMat = new THREE.MeshLambertMaterial({ color: 0x1c1c1c });
  const whiteMat = new THREE.MeshLambertMaterial({ color: 0xf2f2f2 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.5, 4.0), bodyMat);
  body.position.y = 0.55;
  g.add(body);

  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.34, 1.5), bodyMat);
  nose.position.set(0, 0.45, 2.7);
  g.add(nose);

  const frontWing = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.1, 0.75), darkMat);
  frontWing.position.set(0, 0.22, 3.45);
  g.add(frontWing);

  const rearWing = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.12, 0.62), darkMat);
  rearWing.position.set(0, 1.15, -2.05);
  g.add(rearWing);
  const rwStay = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.6, 0.12), darkMat);
  rwStay.position.set(0, 0.85, -2.0);
  g.add(rwStay);

  const cockpit = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.3, 1.1), darkMat);
  cockpit.position.set(0, 0.9, 0.1);
  g.add(cockpit);

  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), whiteMat);
  helmet.position.set(0, 1.05, 0.1);
  g.add(helmet);

  const wheelGeo = new THREE.CylinderGeometry(0.44, 0.44, 0.5, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  for (const [wx, wz] of [[1.05, 1.55], [-1.05, 1.55], [1.15, -1.5], [-1.15, -1.5]]) {
    const w = new THREE.Mesh(wheelGeo, darkMat);
    w.position.set(wx, 0.44, wz);
    g.add(w);
  }
  return g;
}

// Name tag above remote cars
function makeTag(name, color) {
  const cvs = document.createElement('canvas');
  cvs.width = 256; cvs.height = 64;
  const ctx = cvs.getContext('2d');
  ctx.fillStyle = 'rgba(8,14,24,0.75)';
  ctx.beginPath();
  ctx.roundRect(28, 8, 200, 48, 12);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.font = 'bold 30px Segoe UI, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name.slice(0, 12), 128, 33);
  const tex = new THREE.CanvasTexture(cvs);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
  sprite.scale.set(6, 1.5, 1);
  sprite.position.y = 3.2;
  return sprite;
}

// ============================================================
// Grid placement
// ============================================================
const startTangent = tangents[0];
const startSide = sides[0];
const startHeading = Math.atan2(startTangent.x, startTangent.z);

function gridSlot(index) {
  const row = Math.floor(index / 2);
  const col = index % 2;
  const back = 10 + row * 9;
  const lateral = col === 0 ? -3.4 : 3.4;
  return {
    x: pathPoints[0].x - startTangent.x * back + startSide.x * lateral,
    z: pathPoints[0].z - startTangent.z * back + startSide.z * lateral,
    heading: startHeading,
  };
}

// ============================================================
// Input
// ============================================================
const keys = { throttle: false, brake: false, left: false, right: false };

const keyMap = {
  ArrowUp: 'throttle', KeyW: 'throttle',
  ArrowDown: 'brake', KeyS: 'brake',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  Space: 'brake',
};

window.addEventListener('keydown', (e) => {
  const k = keyMap[e.code];
  if (k) { keys[k] = true; e.preventDefault(); }
});
window.addEventListener('keyup', (e) => {
  const k = keyMap[e.code];
  if (k) { keys[k] = false; e.preventDefault(); }
});

// Touch controls
if ('ontouchstart' in window) {
  document.getElementById('touch').classList.remove('hidden');
  for (const btn of document.querySelectorAll('#touch button')) {
    const k = btn.dataset.key;
    const on = (e) => { e.preventDefault(); keys[k] = true; };
    const off = (e) => { e.preventDefault(); keys[k] = false; };
    btn.addEventListener('touchstart', on);
    btn.addEventListener('touchend', off);
    btn.addEventListener('touchcancel', off);
    btn.addEventListener('mousedown', on);
    btn.addEventListener('mouseup', off);
    btn.addEventListener('mouseleave', off);
  }
}

// ============================================================
// Networking
// ============================================================
let ws = null;
let myId = null;
let roomCode = null;
let hostId = null;
let totalLaps = TOTAL_LAPS_FALLBACK;
let lobbyPlayers = [];       // [{id,name,color}] in join order
let phase = 'menu';          // menu | lobby | countdown | racing | finished
let standingsOrder = [];

const remoteCars = new Map(); // id -> {mesh, tag, x, z, heading, tx, tz, theading, name, color}

function connect() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  ws = new WebSocket(`${proto}://${location.host}`);

  ws.onopen = () => {
    document.getElementById('disconnect').classList.add('hidden');
  };

  ws.onmessage = (ev) => {
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }
    handleServer(msg);
  };

  ws.onclose = () => {
    if (phase !== 'menu') {
      document.getElementById('disconnect').classList.remove('hidden');
    }
  };
}

function netSend(msg) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg));
}

function handleServer(msg) {
  switch (msg.type) {
    case 'joined':
      myId = msg.id;
      roomCode = msg.code;
      totalLaps = msg.laps || TOTAL_LAPS_FALLBACK;
      break;

    case 'lobby':
      hostId = msg.hostId;
      lobbyPlayers = msg.players;
      totalLaps = msg.laps || totalLaps;
      renderLobby();
      break;

    case 'error':
      showMenuError(msg.message);
      break;

    case 'countdown':
      onCountdown(msg.n);
      break;

    case 'go':
      phase = 'racing';
      hideAllOverlays();
      document.getElementById('hud').classList.remove('hidden');
      hideCountdown();
      break;

    case 'state': {
      const rc = remoteCars.get(msg.id);
      if (!rc) break;
      rc.tx = msg.x; rc.tz = msg.z; rc.theading = msg.heading;
      break;
    }

    case 'playerLeft':
      removeRemoteCar(msg.id);
      break;

    case 'standings':
      standingsOrder = msg.order;
      renderHud();
      break;

    case 'playerFinished':
      if (msg.id === myId) {
        document.getElementById('finishedNote').classList.remove('hidden');
      }
      break;

    case 'raceOver':
      onRaceOver(msg.standings);
      break;

    case 'backToLobby':
      phase = 'lobby';
      document.getElementById('hud').classList.add('hidden');
      document.getElementById('finishedNote').classList.add('hidden');
      showLobby();
      break;
  }
}

// State broadcast at 20 Hz
setInterval(() => {
  if (phase !== 'racing' || localFinished) return;
  netSend({
    type: 'state',
    x: +car.x.toFixed(2),
    z: +car.z.toFixed(2),
    heading: +car.heading.toFixed(3),
    speed: +car.speed.toFixed(1),
    lap: car.lap,
    cp: car.nextCp,
  });
}, 50);

// ============================================================
// UI
// ============================================================
const $ = (id) => document.getElementById(id);

function showMenuError(text) { $('menuError').textContent = text || ''; }

function hideAllOverlays() {
  for (const id of ['menu', 'lobby', 'results', 'disconnect']) $(id).classList.add('hidden');
}

function showLobby() {
  hideAllOverlays();
  $('lobby').classList.remove('hidden');
  $('roomCode').textContent = roomCode || '----';
  renderLobby();
}

function renderLobby() {
  if (phase === 'menu') return;
  const list = $('playerList');
  list.innerHTML = '';
  for (const p of lobbyPlayers) {
    const li = document.createElement('li');
    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.style.background = p.color;
    const name = document.createElement('span');
    name.textContent = p.name + (p.id === myId ? ' (you)' : '');
    li.append(dot, name);
    if (p.id === hostId) {
      const host = document.createElement('span');
      host.className = 'host';
      host.textContent = 'HOST';
      li.appendChild(host);
    }
    list.appendChild(li);
  }
  const isHost = myId === hostId;
  $('startBtn').classList.toggle('hidden', !isHost);
  $('waitingHost').classList.toggle('hidden', isHost);
}

function renderHud() {
  $('hudLap').textContent = `LAP ${Math.min(car.lap + 1, totalLaps)}/${totalLaps}`;
  if (standingsOrder.length) {
    const idx = standingsOrder.findIndex(s => s.id === myId);
    $('hudPos').textContent = idx >= 0 ? `POS ${idx + 1}/${standingsOrder.length}` : 'POS -';
  }
}

function onCountdown(n) {
  phase = 'countdown';
  hideAllOverlays();
  document.getElementById('hud').classList.remove('hidden');
  resetLocalCarToGrid();
  resetRemoteCarsToGrid();
  const el = $('countdown');
  el.classList.remove('hidden');
  el.textContent = n > 0 ? String(n) : 'GO!';
  if (n <= 0) setTimeout(hideCountdown, 900);
}

function hideCountdown() {
  $('countdown').classList.add('hidden');
}

function onRaceOver(standings) {
  phase = 'finished';
  document.getElementById('hud').classList.add('hidden');
  document.getElementById('finishedNote').classList.add('hidden');
  hideAllOverlays();
  $('results').classList.remove('hidden');
  const list = $('resultsList');
  list.innerHTML = '';
  standings.forEach((s, i) => {
    const li = document.createElement('li');
    const place = document.createElement('span');
    place.className = 'place';
    place.textContent = `${i + 1}.`;
    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.style.background = s.color;
    const name = document.createElement('span');
    name.textContent = s.name + (s.id === myId ? ' (you)' : '');
    li.append(place, dot, name);
    if (!s.finished) {
      const dnf = document.createElement('span');
      dnf.className = 'dnf';
      dnf.textContent = 'DNF';
      li.appendChild(dnf);
    }
    list.appendChild(li);
  });
  const isHost = myId === hostId;
  $('againBtn').classList.toggle('hidden', !isHost);
  $('resultsWaiting').classList.toggle('hidden', isHost);
}

// Menu buttons
$('createBtn').addEventListener('click', () => {
  const name = $('nameInput').value.trim() || 'Player';
  connectIfNeeded(() => netSend({ type: 'create', name }));
});
$('joinBtn').addEventListener('click', () => {
  const name = $('nameInput').value.trim() || 'Player';
  const code = $('codeInput').value.trim().toUpperCase();
  if (code.length !== 4) return showMenuError('Enter the 4-letter room code.');
  connectIfNeeded(() => netSend({ type: 'join', code, name }));
});
$('codeInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('joinBtn').click(); });
$('nameInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('createBtn').click(); });

$('startBtn').addEventListener('click', () => netSend({ type: 'start' }));
$('againBtn').addEventListener('click', () => netSend({ type: 'toLobby' }));
$('leaveBtn').addEventListener('click', () => location.reload());
$('reconnectBtn').addEventListener('click', () => location.reload());

function connectIfNeeded(afterOpen) {
  showMenuError('');
  if (ws && ws.readyState === 1) { afterOpen(); return; }
  connect();
  const iv = setInterval(() => {
    if (ws && ws.readyState === 1) { clearInterval(iv); afterOpen(); }
  }, 100);
  setTimeout(() => clearInterval(iv), 8000);
}

// Transition from menu into lobby view once "joined" + first "lobby" arrive
setInterval(() => {
  if (phase === 'menu' && roomCode && ws && ws.readyState === 1 && lobbyPlayers.length) {
    phase = 'lobby';
    showLobby();
  }
}, 200);

// ============================================================
// Local car physics
// ============================================================
const car = {
  x: 0, z: 0, heading: 0, speed: 0,
  steer: 0,
  lap: 0, nextCp: 1,
  nearestIdx: 0,
  offTrack: false,
};
let localFinished = false;
let localMesh = null;

function resetLocalCarToGrid() {
  localFinished = false;
  car.lap = 0;
  car.nextCp = 1;
  car.speed = 0;
  car.steer = 0;
  const slot = gridSlot(Math.max(0, lobbyPlayers.findIndex(p => p.id === myId)));
  car.x = slot.x;
  car.z = slot.z;
  car.heading = slot.heading;
  car.nearestIdx = 0;

  if (localMesh) { scene.remove(localMesh); localMesh = null; }

  const me = lobbyPlayers.find(p => p.id === myId) || { name: 'You', color: '#e10600' };
  localMesh = makeCarMesh(me.color);
  scene.add(localMesh);

  // Camera snap behind car
  const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
  camera.position.set(car.x - fx * 11, 5, car.z - fz * 11);
  camLook.set(car.x + fx * 8, 1.5, car.z + fz * 8);
  camera.lookAt(camLook);

  renderHud();
}

function resetRemoteCarsToGrid() {
  lobbyPlayers.forEach((p, i) => {
    if (p.id === myId) return;
    ensureRemoteCar(p);
    const rc = remoteCars.get(p.id);
    const slot = gridSlot(i);
    rc.x = rc.tx = slot.x;
    rc.z = rc.tz = slot.z;
    rc.heading = rc.theading = slot.heading;
    rc.mesh.position.set(rc.x, 0, rc.z);
    rc.mesh.rotation.y = rc.heading;
  });
}

function ensureRemoteCar(p) {
  if (remoteCars.has(p.id)) return remoteCars.get(p.id);
  const mesh = makeCarMesh(p.color);
  const tag = makeTag(p.name, p.color);
  mesh.add(tag);
  scene.add(mesh);
  const rc = { mesh, tag, x: 0, z: 0, heading: 0, tx: 0, tz: 0, theading: 0, name: p.name, color: p.color };
  remoteCars.set(p.id, rc);
  return rc;
}

function removeRemoteCar(id) {
  const rc = remoteCars.get(id);
  if (!rc) return;
  scene.remove(rc.mesh);
  remoteCars.delete(id);
}

function nearestCenterlineIdx(x, z) {
  // windowed search around last known index
  let best = car.nearestIdx, bestD = Infinity;
  for (let o = -40; o <= 40; o++) {
    const i = (car.nearestIdx + o + SAMPLES) % SAMPLES;
    const dx = pathPoints[i].x - x, dz = pathPoints[i].z - z;
    const d = dx * dx + dz * dz;
    if (d < bestD) { bestD = d; best = i; }
  }
  return { idx: best, dist: Math.sqrt(bestD) };
}

const ACCEL = 30;
const BRAKE = 46;
const REVERSE_ACCEL = 16;
const MAX_SPEED = 60;        // ~216 km/h
const OFFTRACK_MAX = 20;
const MAX_REVERSE = -14;

function updateLocalCar(dt) {
  if (phase !== 'racing' || localFinished) {
    // still smooth mesh toward state
    if (localMesh) { localMesh.position.set(car.x, 0, car.z); localMesh.rotation.y = car.heading; }
    return;
  }

  // engine / brakes
  if (keys.throttle) {
    car.speed += ACCEL * dt;
  } else if (keys.brake) {
    if (car.speed > 0.5) car.speed -= BRAKE * dt;
    else car.speed -= REVERSE_ACCEL * dt;
  }

  // drag
  const drag = car.offTrack ? 1.4 : 0.35;
  car.speed -= car.speed * drag * dt;

  const maxFwd = car.offTrack ? OFFTRACK_MAX : MAX_SPEED;
  if (car.speed > maxFwd) car.speed += (maxFwd - car.speed) * Math.min(1, dt * 3);
  car.speed = Math.max(MAX_REVERSE, Math.min(MAX_SPEED, car.speed));
  if (Math.abs(car.speed) < 0.05 && !keys.throttle && !keys.brake) car.speed = 0;

  // steering (smoothed input, speed sensitive)
  const steerInput = (keys.left ? -1 : 0) + (keys.right ? 1 : 0);
  car.steer += (steerInput - car.steer) * Math.min(1, dt * 10);
  const speedFactor = Math.min(1, Math.abs(car.speed) / 12) * (1 - Math.abs(car.speed) / 110);
  const dir = car.speed >= 0 ? 1 : -1;
  car.heading += car.steer * 2.3 * speedFactor * dir * dt;

  // move
  const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
  car.x += fx * car.speed * dt;
  car.z += fz * car.speed * dt;

  // track bounds & off-track
  const near = nearestCenterlineIdx(car.x, car.z);
  car.nearestIdx = near.idx;
  car.offTrack = near.dist > ROAD_HALF + 0.6;

  // checkpoints & laps
  const cpTarget = checkpointPositions[car.nextCp];
  const cdx = cpTarget.x - car.x, cdz = cpTarget.z - car.z;
  if (cdx * cdx + cdz * cdz < CP_RADIUS * CP_RADIUS) {
    if (car.nextCp === 0) {
      car.lap++;
      renderHud();
      if (car.lap >= totalLaps) {
        localFinished = true;
        netSend({ type: 'state', x: +car.x.toFixed(2), z: +car.z.toFixed(2), heading: +car.heading.toFixed(3), speed: +car.speed.toFixed(1), lap: car.lap, cp: car.nextCp });
        return;
      }
    }
    car.nextCp = (car.nextCp + 1) % CP_COUNT;
  }

  // car-vs-car collision (simple push apart)
  collide();

  // mesh + camera
  if (localMesh) {
    localMesh.position.set(car.x, 0, car.z);
    localMesh.rotation.y = car.heading;
  }
  updateCamera(dt, fx, fz);

  $('hudSpeed').innerHTML = `${Math.round(Math.abs(car.speed) * 3.6)} <small>km/h</small>`;
}

function collide() {
  const others = [];
  for (const [id, rc] of remoteCars) others.push({ id, x: rc.x, z: rc.z });
  for (const o of others) {
    const dx = car.x - o.x, dz = car.z - o.z;
    const d2 = dx * dx + dz * dz;
    const minD = 3.3;
    if (d2 > 0.0001 && d2 < minD * minD) {
      const d = Math.sqrt(d2);
      const push = (minD - d);
      car.x += (dx / d) * push * 0.6;
      car.z += (dz / d) * push * 0.6;
      car.speed *= 0.92;
    }
  }
}

const camLook = new THREE.Vector3();
function updateCamera(dt, fx, fz) {
  const desired = new THREE.Vector3(car.x - fx * 11, 5.2, car.z - fz * 11);
  const k = 1 - Math.exp(-dt * 5);
  camera.position.lerp(desired, k);
  const lookTarget = new THREE.Vector3(car.x + fx * 8, 1.6, car.z + fz * 8);
  camLook.lerp(lookTarget, 1 - Math.exp(-dt * 8));
  camera.lookAt(camLook);
}

function lerpAngle(a, b, t) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

function updateRemoteCars(dt) {
  const k = 1 - Math.exp(-dt * 12);
  for (const rc of remoteCars.values()) {
    rc.x += (rc.tx - rc.x) * k;
    rc.z += (rc.tz - rc.z) * k;
    rc.heading = lerpAngle(rc.heading, rc.theading, k);
    rc.mesh.position.set(rc.x, 0, rc.z);
    rc.mesh.rotation.y = rc.heading;
  }
}

// ============================================================
// Main loop
// ============================================================
let lastT = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  updateLocalCar(dt);
  updateRemoteCars(dt);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Idle attract camera before joining
camera.position.set(0, 60, -80);
camera.lookAt(0, 0, 90);