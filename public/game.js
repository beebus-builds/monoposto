import * as THREE from 'three';

// ============================================================
// Constants
// ============================================================
const ROAD_HALF = 7;              // meters, half road width
const SAMPLE_SPACING = 5;         // meters between centerline samples
const MAX_SPEED = 72;             // ~260 km/h
const OFFTRACK_MAX = 24;
const ACCEL = 34;
const BRAKE = 52;
const REVERSE_ACCEL = 18;
const MAX_REVERSE = -14;
const WHEEL_R = 0.37;            // meters, wheel radius of the GLB car model
const TOTAL_LAPS_FALLBACK = 3;

// Fallback demo circuit if tracks.json is unavailable
const DEFAULT_TRACK = {
  id: 'demo', gp: 'Demo GP', flag: '🏁', name: 'Demo Circuit', lengthM: 0,
  theme: { grass: 0x4a9e4f, sky: 0x87ceeb, decor: 'trees' },
  points: [
    [0, 0], [70, 0], [110, 10], [130, 40], [120, 75], [90, 90],
    [60, 85], [40, 100], [45, 130], [75, 145], [70, 175], [35, 190],
    [-10, 185], [-40, 165], [-45, 130], [-75, 115], [-105, 125],
    [-130, 105], [-125, 70], [-95, 55], [-90, 25], [-60, 5],
  ],
};

// ============================================================
// Three.js basics (persistent)
// ============================================================
const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87ceeb);
scene.fog = new THREE.Fog(0x87ceeb, 300, 1200);

const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.1, 4000);

const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x3f7f3f, 0.95);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 1.0);
sun.position.set(120, 220, 80);
scene.add(sun);

// ============================================================
// Track state
// ============================================================
let TRACKS = [DEFAULT_TRACK];
let T = null;            // current track: geometry + data
let worldGroup = null;   // all scenery, rebuilt per track

function seededRand(seedStr) {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) { h ^= seedStr.charCodeAt(i); h = Math.imul(h, 16777619); }
  return () => { h |= 0; h = (h + 0x6D2B79F5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function buildTrack(trackData) {
  const pts = trackData.points.map(([x, z]) => new THREE.Vector3(x, 0, z));
  const curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5);
  const approxLen = curve.getLength();
  const N = Math.max(200, Math.min(2600, Math.round(approxLen / SAMPLE_SPACING)));
  const pathPoints = curve.getSpacedPoints(N).slice(0, N);

  const tangents = pathPoints.map((_, i) => {
    const a = pathPoints[(i - 1 + N) % N];
    const b = pathPoints[(i + 1) % N];
    return new THREE.Vector3().subVectors(b, a).normalize();
  });
  const sides = tangents.map(t => new THREE.Vector3(t.z, 0, -t.x));

  const cpCount = Math.max(10, Math.min(48, Math.round(approxLen / 150)));
  const checkpoints = [];
  for (let c = 0; c < cpCount; c++) {
    checkpoints.push(pathPoints[Math.round(c * N / cpCount) % N].clone());
  }

  // bounding box
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of pathPoints) {
    if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z; if (p.z > maxZ) maxZ = p.z;
  }

  T = {
    data: trackData,
    pathPoints, tangents, sides,
    count: N,
    checkpoints, cpCount,
    cpRadius: 26,
    length: approxLen,
    bbox: { minX, maxX, minZ, maxZ, cx: (minX + maxX) / 2, cz: (minZ + maxZ) / 2, w: maxX - minX, h: maxZ - minZ },
  };
}

function disposeWorld() {
  if (!worldGroup) return;
  worldGroup.traverse(obj => {
    if (obj.isInstancedMesh) obj.dispose();
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) { if (m.map) m.map.dispose(); m.dispose(); }
    }
  });
  scene.remove(worldGroup);
  worldGroup = null;
}

function ribbonGeometry(halfWidth, y) {
  const positions = [];
  const indices = [];
  for (let i = 0; i <= T.count; i++) {
    const idx = i % T.count;
    const p = T.pathPoints[idx];
    const s = T.sides[idx];
    positions.push(p.x + s.x * halfWidth, y, p.z + s.z * halfWidth);
    positions.push(p.x - s.x * halfWidth, y, p.z - s.z * halfWidth);
    if (i < T.count) {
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

function ribbonEdge(offset, width, y, color) {
  // thin ribbon at lateral offset from centerline
  const positions = [];
  const indices = [];
  for (let i = 0; i <= T.count; i++) {
    const idx = i % T.count;
    const p = T.pathPoints[idx];
    const s = T.sides[idx];
    positions.push(p.x + s.x * (offset + width / 2), y, p.z + s.z * (offset + width / 2));
    positions.push(p.x + s.x * (offset - width / 2), y, p.z + s.z * (offset - width / 2));
    if (i < T.count) {
      const a = i * 2, b = i * 2 + 1, c = i * 2 + 2, d = i * 2 + 3;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color }));
}

function buildWorld() {
  disposeWorld();
  worldGroup = new THREE.Group();
  const theme = T.data.theme || { grass: 0x4a9e4f, sky: 0x87ceeb, decor: 'trees' };
  const night = !!theme.night;
  const rand = seededRand(T.data.id || 'track');

  // sky / fog / light mood
  scene.background = new THREE.Color(theme.sky);
  scene.fog.color = new THREE.Color(theme.sky);
  scene.fog.near = 300;
  scene.fog.far = Math.min(2000, Math.max(900, T.length * 0.28));
  sun.intensity = night ? 0.25 : 1.0;
  hemi.intensity = night ? 0.45 : 0.95;
  hemi.ground.set(theme.grass);

  // grass / ground
  const groundSize = Math.max(T.bbox.w, T.bbox.h) + 2600;
  const grass = new THREE.Mesh(
    new THREE.PlaneGeometry(groundSize, groundSize),
    new THREE.MeshLambertMaterial({ color: theme.grass })
  );
  grass.rotation.x = -Math.PI / 2;
  grass.position.set(T.bbox.cx, -0.06, T.bbox.cz);
  worldGroup.add(grass);

  // road + edge lines
  worldGroup.add(new THREE.Mesh(ribbonGeometry(ROAD_HALF, 0), new THREE.MeshLambertMaterial({ color: night ? 0x2c2f36 : 0x3a3f47 })));
  worldGroup.add(ribbonEdge(ROAD_HALF - 0.45, 0.35, 0.02, 0xffffff));
  worldGroup.add(ribbonEdge(-(ROAD_HALF - 0.45), 0.35, 0.02, 0xffffff));

  // start/finish line + gantry
  {
    const p = T.pathPoints[0];
    const s = T.sides[0];
    const t = T.tangents[0];
    const stripe = new THREE.Mesh(
      new THREE.PlaneGeometry(ROAD_HALF * 2, 3),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    stripe.rotation.x = -Math.PI / 2;
    stripe.rotation.z = -Math.atan2(s.z, s.x);
    stripe.position.set(p.x, 0.03, p.z);
    worldGroup.add(stripe);

    if (tracksideTemplates && tracksideTemplates.gantry) {
      const g = tracksideTemplates.gantry.clone(true);
      g.traverse((o) => {
        if (o.isMesh) {
          o.geometry = o.geometry.clone();   // disposeWorld owns world geometry
          o.material = o.material.clone();
        }
      });
      g.position.set(p.x, 0, p.z);
      g.rotation.y = Math.atan2(t.x, t.z);
      worldGroup.add(g);
    } else {
      const poleMat = new THREE.MeshLambertMaterial({ color: 0xdddddd });
      for (const side of [1, -1]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 8, 8), poleMat);
        pole.position.set(p.x + s.x * side * (ROAD_HALF + 1), 4, p.z + s.z * side * (ROAD_HALF + 1));
        worldGroup.add(pole);
      }
      const beam = new THREE.Mesh(new THREE.BoxGeometry((ROAD_HALF + 1) * 2, 1, 1), new THREE.MeshLambertMaterial({ color: 0xe10600 }));
      beam.position.set(p.x, 8, p.z);
      beam.rotation.y = Math.atan2(s.x, s.z);
      worldGroup.add(beam);
    }
  }

  // grandstands near the start line
  {
    const p = T.pathPoints[0];
    const t = T.tangents[0];
    const s = T.sides[0];
    const standMat = new THREE.MeshLambertMaterial({ color: night ? 0x3a4152 : 0x8d99a8 });
    const roofMat = new THREE.MeshLambertMaterial({ color: 0xd8dde3 });
    for (const side of [1, -1]) {
      const stand = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(10, 7, 70), standMat);
      base.position.y = 3.5;
      const roof = new THREE.Mesh(new THREE.BoxGeometry(13, 0.6, 72), roofMat);
      roof.position.set(0, 9.5, 0);
      roof.rotation.z = side * 0.12;
      stand.add(base, roof);
      stand.position.set(
        p.x + t.x * -30 + s.x * side * (ROAD_HALF + 14),
        0,
        p.z + t.z * -30 + s.z * side * (ROAD_HALF + 14)
      );
      stand.rotation.y = Math.atan2(t.x, t.z);
      worldGroup.add(stand);
    }
  }

  // scenery by theme (instanced for performance)
  const placeOutsideTrack = (minDist, tries, cb) => {
    const { minX, maxX, minZ, maxZ } = T.bbox;
    const pad = 260;
    let placed = 0, att = 0;
    while (placed < tries && att < tries * 40) {
      att++;
      const x = minX - pad + rand() * (T.bbox.w + pad * 2);
      const z = minZ - pad + rand() * (T.bbox.h + pad * 2);
      let minD = Infinity;
      for (let i = 0; i < T.count; i += 4) {
        const dx = T.pathPoints[i].x - x, dz = T.pathPoints[i].z - z;
        const d = dx * dx + dz * dz;
        if (d < minD) minD = d;
        if (minD < minDist * minDist) break;
      }
      if (minD < minDist * minDist) continue;
      cb(x, z, placed);
      placed++;
    }
  };

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  if (theme.decor === 'trees') {
    const count = Math.min(160, Math.round((T.bbox.w * T.bbox.h) / 30000) + 40);
    const trunkGeo = new THREE.CylinderGeometry(0.4, 0.55, 3, 6);
    const leafGeo = new THREE.ConeGeometry(2.6, 6, 7);
    const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshLambertMaterial({ color: 0x6b4a2b }), count);
    const leaves = new THREE.InstancedMesh(leafGeo, new THREE.MeshLambertMaterial({ color: 0x2e7d32 }), count);
    let n = 0;
    placeOutsideTrack(20, count, (x, z) => {
      const sc = 0.8 + rand() * 0.9;
      dummy.position.set(x, 1.5 * sc, z); dummy.scale.setScalar(sc); dummy.rotation.y = rand() * 6.28;
      dummy.updateMatrix(); trunks.setMatrixAt(n, dummy.matrix);
      dummy.position.y = 5.5 * sc; dummy.updateMatrix(); leaves.setMatrixAt(n, dummy.matrix);
      color.setHSL(0.3 + rand() * 0.06, 0.5, 0.28 + rand() * 0.12);
      leaves.setColorAt(n, color);
      n++;
    });
    trunks.count = leaves.count = n;
    worldGroup.add(trunks, leaves);
  } else if (theme.decor === 'urban') {
    const count = Math.min(130, Math.round((T.bbox.w * T.bbox.h) / 35000) + 40);
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      emissive: night ? 0x2a2410 : 0x000000,
    });
    const boxes = new THREE.InstancedMesh(boxGeo, mat, count);
    const palette = night
      ? [0x39415a, 0x2f3a52, 0x424a63, 0x333c55]
      : [0xb8b2a7, 0xa9a294, 0xc4bdb0, 0x9d968a, 0xd6cfc2];
    let n = 0;
    placeOutsideTrack(34, count, (x, z) => {
      const w = 10 + rand() * 22, d = 10 + rand() * 22, h = (night ? 14 : 9) + rand() * (night ? 42 : 28);
      dummy.position.set(x, h / 2, z);
      dummy.scale.set(w, h, d);
      dummy.rotation.y = rand() < 0.5 ? 0 : Math.PI / 2;
      dummy.updateMatrix();
      boxes.setMatrixAt(n, dummy.matrix);
      color.set(palette[Math.floor(rand() * palette.length)]);
      boxes.setColorAt(n, color);
      n++;
    });
    boxes.count = n;
    worldGroup.add(boxes);
  } else if (theme.decor === 'desert') {
    const count = Math.min(120, Math.round((T.bbox.w * T.bbox.h) / 40000) + 30);
    const rockGeo = new THREE.DodecahedronGeometry(1.6, 0);
    const rocks = new THREE.InstancedMesh(rockGeo, new THREE.MeshLambertMaterial({ color: 0x9c8a6a }), count);
    const bushGeo = new THREE.ConeGeometry(1.1, 1.6, 5);
    const bushes = new THREE.InstancedMesh(bushGeo, new THREE.MeshLambertMaterial({ color: 0x7a7a3f }), count);
    let n = 0;
    placeOutsideTrack(16, count, (x, z) => {
      const sc = 0.6 + rand() * 1.6;
      dummy.position.set(x, sc * 0.8, z); dummy.scale.setScalar(sc); dummy.rotation.set(rand(), rand() * 6.28, rand());
      dummy.updateMatrix(); rocks.setMatrixAt(n, dummy.matrix);
      dummy.position.set(x + 4, 0.8, z - 3); dummy.scale.setScalar(0.7 + rand()); dummy.rotation.set(0, rand() * 6.28, 0);
      dummy.updateMatrix(); bushes.setMatrixAt(n, dummy.matrix);
      n++;
    });
    rocks.count = bushes.count = n;
    worldGroup.add(rocks, bushes);
  } else if (theme.decor === 'dunes') {
    const count = Math.min(90, Math.round((T.bbox.w * T.bbox.h) / 50000) + 25);
    const duneGeo = new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    const dunes = new THREE.InstancedMesh(duneGeo, new THREE.MeshLambertMaterial({ color: 0xd9c48a }), count);
    const treeGeo = new THREE.ConeGeometry(2.2, 5, 6);
    const trees = new THREE.InstancedMesh(treeGeo, new THREE.MeshLambertMaterial({ color: 0x356e35 }), Math.ceil(count / 2));
    let n = 0, m = 0;
    placeOutsideTrack(18, count, (x, z) => {
      const sc = 6 + rand() * 16;
      dummy.position.set(x, 0, z);
      dummy.scale.set(sc, sc * (0.18 + rand() * 0.12), sc * (0.7 + rand() * 0.6));
      dummy.rotation.y = rand() * 6.28;
      dummy.updateMatrix();
      dunes.setMatrixAt(n, dummy.matrix);
      n++;
      if (rand() < 0.5 && m < trees.count) {
        dummy.position.set(x + sc * 0.6, 2.5, z); dummy.scale.setScalar(0.8 + rand() * 0.6); dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix(); trees.setMatrixAt(m, dummy.matrix); m++;
      }
    });
    dunes.count = n; trees.count = m;
    worldGroup.add(dunes, trees);
  }

  // kerbs, barriers, tire walls (instanced; no-ops if trackside.glb is missing)
  buildTracksideScenery(worldGroup);

  scene.add(worldGroup);
}

// ============================================================
// Trackside furniture (kerbs, Armco, tire walls, gantry GLB)
// ============================================================
let tracksideTemplates = null;   // { gantry, armco, tireWall } from trackside.glb

async function loadTrackside() {
  try {
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    const gltf = await new GLTFLoader().loadAsync('assets/trackside.glb');
    const find = (name) => {
      let found = null;
      gltf.scene.traverse((o) => { if (!found && o.name === name) found = o; });
      return found;
    };
    tracksideTemplates = {
      gantry: find('Gantry'),
      armco: find('Armco'),
      tireWall: find('TireWall'),
    };
  } catch (err) {
    console.warn('trackside.glb unavailable, skipping trackside furniture', err);
    tracksideTemplates = null;
  }
}

// Instance one prop template at many placements (geometry+material cloned per
// build so disposeWorld can own everything in worldGroup)
function addPropInstances(group, template, placements) {
  if (!template || !placements.length) return;
  const dummy = new THREE.Object3D();
  template.traverse((o) => {
    if (!o.isMesh) return;
    const im = new THREE.InstancedMesh(o.geometry.clone(), o.material.clone(), placements.length);
    placements.forEach((it, i) => {
      dummy.position.set(it.x, 0, it.z);
      dummy.rotation.set(0, it.rot, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
    });
    im.instanceMatrix.needsUpdate = true;
    group.add(im);
  });
}

function buildTracksideScenery(group) {
  const { armco, tireWall } = tracksideTemplates || {};

  // signed curvature per sample from tangents 4 samples apart (>0 = turning left)
  const curv = new Array(T.count).fill(0);
  for (let i = 0; i < T.count; i++) {
    const t1 = T.tangents[(i - 2 + T.count) % T.count];
    const t2 = T.tangents[(i + 2) % T.count];
    curv[i] = t1.z * t2.x - t1.x * t2.z;
  }

  const dummy = new THREE.Object3D();
  const kerbGeo = new THREE.BoxGeometry(1.1, 0.12, 5.4);
  const kerbRed = [], kerbWhite = [], armcoPl = [], tirePl = [];
  const startZone = Math.round(T.count * 0.06);

  for (let i = 0; i < T.count; i++) {
    const p = T.pathPoints[i];
    const s = T.sides[i];
    const t = T.tangents[i];
    const rot = Math.atan2(t.x, t.z);
    const c = curv[i];
    const inCorner = Math.abs(c) > 0.08;          // radius < ~250 m
    const inStart = i < startZone || i >= T.count - startZone;
    if (inCorner) {
      const off = Math.sign(c) * (ROAD_HALF - 0.55);   // inside of the corner
      const item = { x: p.x + s.x * off, z: p.z + s.z * off, rot };
      (i % 2 === 0 ? kerbRed : kerbWhite).push(item);
    }
    if (inCorner || inStart) {
      for (const side of [1, -1]) {
        const off = side * (ROAD_HALF + 1.8);
        armcoPl.push({ x: p.x + s.x * off, z: p.z + s.z * off, rot });
      }
      if (inCorner && Math.abs(c) > 0.30) {            // radius < ~67 m
        const off = -Math.sign(c) * (ROAD_HALF + 1.4); // outside of the corner
        tirePl.push({ x: p.x + s.x * off, z: p.z + s.z * off, rot });
      }
    }
  }

  const addInst = (geo, mat, items, y) => {
    if (!items.length) return;
    const im = new THREE.InstancedMesh(geo, mat, items.length);
    items.forEach((it, i) => {
      dummy.position.set(it.x, y, it.z);
      dummy.rotation.set(0, it.rot, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
    });
    im.instanceMatrix.needsUpdate = true;
    group.add(im);
  };
  addInst(kerbGeo, new THREE.MeshLambertMaterial({ color: 0xc00000 }), kerbRed, 0.06);
  addInst(kerbGeo, new THREE.MeshLambertMaterial({ color: 0xf2f2f2 }), kerbWhite, 0.06);
  addPropInstances(group, armco, armcoPl);
  addPropInstances(group, tireWall, tirePl);
}

// ============================================================
// Cars
// ============================================================
let carTemplate = null;   // GLB car template; null → procedural fallback cars

async function loadCarModel() {
  try {
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    const gltf = await new GLTFLoader().loadAsync('assets/f1-car.glb');
    carTemplate = gltf.scene;
  } catch (err) {
    console.warn('f1-car.glb unavailable, using procedural cars', err);
    carTemplate = null;
  }
}

function collectWheels(root) {
  const wheels = [];
  root.traverse((o) => { if (o.name.startsWith('Wheel_')) wheels.push(o); });
  return wheels;
}

function spinWheels(mesh, dt, speed) {
  const wheels = mesh && mesh.userData && mesh.userData.wheels;
  if (!wheels) return;
  const d = (speed / WHEEL_R) * dt;
  for (const w of wheels) w.rotation.x += d;
}

function makeCarMesh(color) {
  if (carTemplate) {
    const g = carTemplate.clone(true);
    g.traverse((o) => {
      if (o.isMesh && o.material && o.material.name === 'Body') {
        o.material = o.material.clone();
        o.material.color.set(color);
      }
    });
    g.userData.wheels = collectWheels(g);
    return g;
  }
  return makeProceduralCar(color);
}

function makeProceduralCar(color) {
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
function gridSlot(index) {
  const row = Math.floor(index / 2);
  const col = index % 2;
  const back = 10 + row * 9;
  const lateral = col === 0 ? -3.4 : 3.4;
  const p = T.pathPoints[0];
  const t = T.tangents[0];
  const s = T.sides[0];
  return {
    x: p.x - t.x * back + s.x * lateral,
    z: p.z - t.z * back + s.z * lateral,
    heading: Math.atan2(t.x, t.z),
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
let lobbyPlayers = [];
let phase = 'menu';          // menu | lobby | countdown | racing | finished
let standingsOrder = [];
let selectedTrackId = null;

const remoteCars = new Map();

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
      if (msg.trackId) selectedTrackId = msg.trackId;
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
      rc.tx = msg.x; rc.tz = msg.z; rc.theading = msg.heading; rc.speed = msg.speed;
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

function currentTrackId() {
  return selectedTrackId || TRACKS[0].id;
}

function renderTrackPicker() {
  const box = $('trackPicker');
  box.innerHTML = '';
  const isHost = myId === hostId;
  const sel = currentTrackId();
  for (const tr of TRACKS) {
    const b = document.createElement('button');
    b.className = 'trackBtn' + (tr.id === sel ? ' selected' : '');
    b.disabled = !isHost;
    b.innerHTML = `<span class="tFlag">${tr.flag}</span><span class="tLen">${tr.gp}</span><span class="tName">${tr.name}</span><span class="tLen">${tr.lengthM ? (tr.lengthM / 1000).toFixed(2) + ' km' : ''}</span>`;
    b.addEventListener('click', () => {
      if (!isHost) return;
      selectedTrackId = tr.id;
      netSend({ type: 'selectTrack', id: tr.id });
      renderTrackPicker();
    });
    box.appendChild(b);
  }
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
  renderTrackPicker();
}

function renderHud() {
  if (!T) return;
  $('hudTrack').textContent = `${T.data.flag} ${T.data.name}`;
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

  // build the selected track if needed
  const want = currentTrackId();
  if (!T || T.data.id !== want) {
    const data = TRACKS.find(t => t.id === want) || TRACKS[0];
    buildTrack(data);
    buildWorld();
  }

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
// Local car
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

  // full scan for nearest centerline index
  let best = 0, bestD = Infinity;
  for (let i = 0; i < T.count; i++) {
    const dx = T.pathPoints[i].x - car.x, dz = T.pathPoints[i].z - car.z;
    const d = dx * dx + dz * dz;
    if (d < bestD) { bestD = d; best = i; }
  }
  car.nearestIdx = best;

  if (localMesh) { scene.remove(localMesh); localMesh = null; }
  const me = lobbyPlayers.find(p => p.id === myId) || { name: 'You', color: '#e10600' };
  localMesh = makeCarMesh(me.color);
  scene.add(localMesh);

  const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
  camera.position.set(car.x - fx * 12, 5.5, car.z - fz * 12);
  camLook.set(car.x + fx * 10, 1.6, car.z + fz * 10);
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
  const rc = { mesh, tag, x: 0, z: 0, heading: 0, tx: 0, tz: 0, theading: 0, speed: 0, name: p.name, color: p.color };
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
  let best = car.nearestIdx, bestD = Infinity;
  for (let o = -60; o <= 60; o++) {
    const i = (car.nearestIdx + o + T.count) % T.count;
    const dx = T.pathPoints[i].x - x, dz = T.pathPoints[i].z - z;
    const d = dx * dx + dz * dz;
    if (d < bestD) { bestD = d; best = i; }
  }
  return { idx: best, dist: Math.sqrt(bestD) };
}

function updateLocalCar(dt) {
  if (!T) return;
  if (phase !== 'racing' || localFinished) {
    if (localMesh) { localMesh.position.set(car.x, 0, car.z); localMesh.rotation.y = car.heading; }
    return;
  }

  if (keys.throttle) {
    car.speed += ACCEL * dt;
  } else if (keys.brake) {
    if (car.speed > 0.5) car.speed -= BRAKE * dt;
    else car.speed -= REVERSE_ACCEL * dt;
  }

  const drag = car.offTrack ? 1.4 : 0.35;
  car.speed -= car.speed * drag * dt;

  const maxFwd = car.offTrack ? OFFTRACK_MAX : MAX_SPEED;
  if (car.speed > maxFwd) car.speed += (maxFwd - car.speed) * Math.min(1, dt * 3);
  car.speed = Math.max(MAX_REVERSE, Math.min(MAX_SPEED, car.speed));
  if (Math.abs(car.speed) < 0.05 && !keys.throttle && !keys.brake) car.speed = 0;

  const steerInput = (keys.left ? -1 : 0) + (keys.right ? 1 : 0);
  car.steer += (steerInput - car.steer) * Math.min(1, dt * 10);
  const speedFactor = Math.min(1, Math.abs(car.speed) / 12) * (1 - Math.abs(car.speed) / 140);
  const dir = car.speed >= 0 ? 1 : -1;
  car.heading += car.steer * 2.3 * speedFactor * dir * dt;

  const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
  car.x += fx * car.speed * dt;
  car.z += fz * car.speed * dt;

  const near = nearestCenterlineIdx(car.x, car.z);
  car.nearestIdx = near.idx;
  car.offTrack = near.dist > ROAD_HALF + 0.6;

  // checkpoints & laps
  const cpTarget = T.checkpoints[car.nextCp];
  const cdx = cpTarget.x - car.x, cdz = cpTarget.z - car.z;
  if (cdx * cdx + cdz * cdz < T.cpRadius * T.cpRadius) {
    if (car.nextCp === 0) {
      car.lap++;
      renderHud();
      if (car.lap >= totalLaps) {
        localFinished = true;
        netSend({ type: 'state', x: +car.x.toFixed(2), z: +car.z.toFixed(2), heading: +car.heading.toFixed(3), speed: +car.speed.toFixed(1), lap: car.lap, cp: car.nextCp });
        return;
      }
    }
    car.nextCp = (car.nextCp + 1) % T.cpCount;
  }

  collide();

  if (localMesh) {
    localMesh.position.set(car.x, 0, car.z);
    localMesh.rotation.y = car.heading;
    spinWheels(localMesh, dt, car.speed);
  }
  updateCamera(dt, fx, fz);

  $('hudSpeed').innerHTML = `${Math.round(Math.abs(car.speed) * 3.6)} <small>km/h</small>`;
}

function collide() {
  for (const rc of remoteCars.values()) {
    const dx = car.x - rc.x, dz = car.z - rc.z;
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
  const desired = new THREE.Vector3(car.x - fx * 12, 5.5, car.z - fz * 12);
  camera.position.lerp(desired, 1 - Math.exp(-dt * 5));
  const lookTarget = new THREE.Vector3(car.x + fx * 10, 1.6, car.z + fz * 10);
  camLook.lerp(lookTarget, 1 - Math.exp(-dt * 8));
  camera.lookAt(camLook);
  // speed FOV kick
  const targetFov = 68 + Math.min(12, Math.abs(car.speed) * 0.16);
  if (Math.abs(camera.fov - targetFov) > 0.1) {
    camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 4);
    camera.updateProjectionMatrix();
  }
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
    spinWheels(rc.mesh, dt, rc.speed || 0);
  }
}

// ============================================================
// Boot
// ============================================================
async function loadTracks() {
  try {
    const res = await fetch('/tracks.json?' + Date.now());
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (Array.isArray(data.tracks) && data.tracks.length) {
      TRACKS = data.tracks;
      // prefer Monza as default (classic), else first
      const def = TRACKS.find(t => t.id === 'monza') || TRACKS[0];
      selectedTrackId = selectedTrackId || def.id;
    }
  } catch (err) {
    console.warn('tracks.json unavailable, using demo track', err);
    TRACKS = [DEFAULT_TRACK];
    selectedTrackId = 'demo';
  }
}

(async () => {
  await Promise.all([loadTracks(), loadCarModel(), loadTrackside()]);
  buildTrack(TRACKS.find(t => t.id === currentTrackId()) || TRACKS[0]);
  buildWorld();
})();

let lastT = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  updateLocalCar(dt);
  updateRemoteCars(dt);
  if (T) renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Idle attract camera
camera.position.set(0, 60, -80);
camera.lookAt(0, 0, 90);