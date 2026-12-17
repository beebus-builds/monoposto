// ============================================================
// Car model system.
//
//  - Loads GLB/GLTF cars (the Blender f1-car.glb plus any user
//    models dropped into public/assets/cars/ via manifest.json).
//  - INSPECTS each model's scene graph before use: finds wheel
//    nodes by name heuristics, derives axle positions from the
//    bounding box when nodes are missing, normalises scale so
//    every car is ~5.3 m long, and recentres the origin.
//  - Creates steer pivots + spin pivots for every wheel; falls
//    back to procedural wheels when a model has none.
//  - A detailed procedural F1 car is the final fallback (and is
//    used for the garage preview when no GLB exists).
//
// Tripo/model-import notes (see README):
//  - Name wheel nodes "Wheel_FL/FR/RL/RR" (or anything containing
//    "wheel"/"tire") for automatic steering + spin animation.
//  - Model should face +Z. Scale is fixed automatically.
//  - A material named "Body" is tinted with the team colour.
// ============================================================
import * as THREE from 'three';

const CAR_LENGTH = 5.3;          // metres — normalisation target

export const carTemplates = {
  list: [],                      // [{id, name, template, wheels, bodyMats}]
  ready: false,
};

// ------------------------------------------------------------
// Loading + inspection
// ------------------------------------------------------------
async function loadGLTF(url) {
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  return new GLTFLoader().loadAsync(url);
}

/** Find wheel-like nodes in a scene graph. */
function findWheelNodes(root) {
  const wheels = [];
  root.traverse((o) => {
    if (!o.isMesh && !o.isGroup) return;
    const n = (o.name || '').toLowerCase();
    if (/wheel|tire|roue|rim/.test(n)) wheels.push(o);
  });
  // de-duplicate: keep the deepest nodes (children of a wheel group
  // would double-count) — drop any node that is an ancestor of another
  return wheels.filter((w) => !wheels.some((o) => o !== w && o.parent && isDescendant(o, w)));
}

function isDescendant(node, ancestor) {
  let p = node.parent;
  while (p) {
    if (p === ancestor) return true;
    p = p.parent;
  }
  return false;
}

/**
 * Inspect + normalise a loaded model into a usable car template.
 * Returns { template, wheelInfos, bodyMats, accentMats } or null on failure.
 */
function inspectModel(gltfScene, id, displayName) {
  const root = gltfScene;

  // --- bounding box of the whole model (pre-normalisation)
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  box.getSize(size);
  const len = Math.max(size.x, size.z);
  if (!Number.isFinite(len) || len <= 0.01) {
    console.warn(`[carModel] "${displayName}" has no usable geometry`);
    return null;
  }

  // --- normalise: scale to CAR_LENGTH along its longest horizontal axis
  const scale = CAR_LENGTH / len;
  root.scale.setScalar(scale);
  root.updateMatrixWorld(true);
  const box2 = new THREE.Box3().setFromObject(root);
  const center = new THREE.Vector3();
  box2.getCenter(center);
  // recentre X/Z, sit the chassis on y=0 (wheels included via bbox min)
  root.position.set(-center.x, -box2.min.y, -center.z);

  const wrapper = new THREE.Group();
  wrapper.name = `car_${id}`;
  wrapper.add(root);

  // --- wheels: named nodes first, bounding-box derivation second
  let wheelNodes = findWheelNodes(wrapper);
  const wheelInfos = [];
  if (wheelNodes.length >= 3) {
    for (const node of wheelNodes) {
      const wb = new THREE.Box3().setFromObject(node);
      const wc = new THREE.Vector3();
      wb.getCenter(wc);
      // wrapper-space position (root was offset)
      const local = wc.clone().sub(wrapper.position).multiplyScalar(1);
      wheelInfos.push({
        node,
        x: local.x, y: local.y, z: local.z,
        radius: Math.max(0.15, (wb.max.y - wb.min.y) / 2),
        isFront: local.z > 0,
      });
    }
  } else {
    // No usable wheel nodes — derive axle positions from the bbox and
    // build procedural wheels (documented fallback for Tripo imports).
    wheelNodes = null;
    const b = new THREE.Box3().setFromObject(wrapper);
    const front = b.max.z, rear = b.min.z;
    const width = b.max.x - b.min.x;
    const wheelR = Math.min(0.42, Math.max(0.26, (b.max.y - b.min.y) * 0.32));
    const axleX = Math.max(0.55, width / 2 - wheelR * 0.7);
    const specs = [
      { x: axleX, z: front - wheelR * 2.2, isFront: true },
      { x: -axleX, z: front - wheelR * 2.2, isFront: true },
      { x: axleX, z: rear + wheelR * 2.0, isFront: false },
      { x: -axleX, z: rear + wheelR * 2.0, isFront: false },
    ];
    for (const s of specs) {
      const w = buildProceduralWheel(wheelR, s.isFront);
      w.position.set(s.x, wheelR, s.z);
      wrapper.add(w);
      wheelInfos.push({ node: w, x: s.x, y: wheelR, z: s.z, radius: wheelR, isFront: s.isFront, procedural: true });
    }
  }

  // --- materials: collect tintable body + accent materials
  const bodyMats = [], accentMats = [];
  wrapper.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m) continue;
      const mn = (m.name || '').toLowerCase();
      if (mn === 'body' || mn.includes('paint') || mn.includes('livery')) bodyMats.push(m);
      else if (mn.includes('accent') || mn.includes('stripe')) accentMats.push(m);
    }
  });
  // If nothing was named, tint the largest-area white/grey material
  if (!bodyMats.length) {
    let best = null, bestArea = 0;
    wrapper.traverse((o) => {
      if (!o.isMesh || !o.material || Array.isArray(o.material)) return;
      const m = o.material;
      if (m.color && m.color.getHex() > 0x606060) {
        const g = o.geometry;
        const area = g && g.attributes.position ? g.attributes.position.count : 0;
        if (area > bestArea) { bestArea = area; best = m; }
      }
    });
    if (best) bodyMats.push(best);
  }

  // --- DRS flap node: imported models name it "DRS"/"DRSFlap" or "RearWing"
  // (Sketchfab/BlendSwap convention); procedural cars name it "DRSFlap".
  let drsNode = null;
  wrapper.traverse((o) => {
    if (drsNode) return;
    if (/drs/i.test(o.name || '')) drsNode = o;
  });
  if (!drsNode) {
    wrapper.traverse((o) => {
      if (drsNode) return;
      if (/rear.?wing/i.test(o.name || '')) drsNode = o;
    });
  }

  return { id, name: displayName, template: wrapper, wheelInfos, bodyMats, accentMats, drsNode, hasNamedWheels: !!wheelNodes };
}

/** Procedural wheel: tire + rim + brake disc, spun around local X. */
function buildProceduralWheel(radius, isFront) {
  const g = new THREE.Group();
  const tire = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, radius * (isFront ? 0.62 : 0.78), 22),
    new THREE.MeshStandardMaterial({ color: 0x181818, roughness: 0.94, metalness: 0.0 })
  );
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, radius * (isFront ? 0.64 : 0.8), 14),
    new THREE.MeshStandardMaterial({ color: 0x8a8f98, roughness: 0.3, metalness: 0.9 })
  );
  rim.rotation.z = Math.PI / 2;
  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.5, radius * 0.5, 0.06, 16),
    new THREE.MeshStandardMaterial({ color: 0x555a63, roughness: 0.4, metalness: 0.7 })
  );
  disc.rotation.z = Math.PI / 2;
  disc.name = 'BrakeDisc';
  g.add(tire, rim, disc);
  return g;
}

// ------------------------------------------------------------
// Procedural fallback car (used when no GLB loads at all)
// ------------------------------------------------------------
export function buildProceduralCar() {
  const g = new THREE.Group();
  g.name = 'car_procedural';
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, name: 'Body', roughness: 0.28, metalness: 0.05,
    clearcoat: 0.65, clearcoatRoughness: 0.12,
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1c1e22, roughness: 0.5, metalness: 0.25 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0xdddddd, name: 'Accent', roughness: 0.35, metalness: 0.4 });
  const carbonMat = new THREE.MeshStandardMaterial({ color: 0x26282c, roughness: 0.42, metalness: 0.35 });

  // chassis + nose
  const tub = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.42, 2.5), bodyMat);
  tub.position.set(0, 0.42, -0.1);
  const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.34, 1.7, 8), bodyMat);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 0.34, 1.95);
  // sidepods
  const podL = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.34, 1.5), bodyMat);
  podL.position.set(0.62, 0.4, -0.25);
  const podR = podL.clone(); podR.position.x = -0.62;
  // engine cover + airbox
  const cover = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.5, 1.4), bodyMat);
  cover.position.set(0, 0.62, -0.9);
  const airbox = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.3, 10), darkMat);
  airbox.rotation.x = Math.PI / 2;
  airbox.position.set(0, 0.92, -0.55);
  // cockpit + halo + helmet
  const cockpit = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.18, 0.9), carbonMat);
  cockpit.position.set(0, 0.66, 0.45);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), accentMat);
  helmet.position.set(0, 0.78, 0.42);
  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.035, 6, 14, Math.PI), darkMat);
  halo.rotation.x = Math.PI / 2;
  halo.rotation.z = Math.PI;
  halo.position.set(0, 0.82, 0.42);
  // front wing
  const fwMain = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.06, 0.55), carbonMat);
  fwMain.position.set(0, 0.14, 2.6);
  const fwFlap = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.05, 0.3), bodyMat);
  fwFlap.position.set(0, 0.26, 2.48);
  const fwEndL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.3, 0.7), bodyMat);
  fwEndL.position.set(0.95, 0.22, 2.55);
  const fwEndR = fwEndL.clone(); fwEndR.position.x = -0.95;
  // rear wing
  const rwMain = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.07, 0.42), carbonMat);
  rwMain.position.set(0, 0.98, -2.05);
  const rwFlap = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.06, 0.26), bodyMat);
  rwFlap.position.set(0, 1.14, -2.0);
  rwFlap.name = 'DRSFlap';   // animated open/closed by CarEntity
  const rwEndL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.42, 0.55), darkMat);
  rwEndL.position.set(0.53, 0.95, -2.05);
  const rwEndR = rwEndL.clone(); rwEndR.position.x = -0.53;
  const rwStay = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.55, 0.1), darkMat);
  rwStay.position.set(0, 0.72, -2.0);
  // floor
  const floor = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.05, 3.1), carbonMat);
  floor.position.set(0, 0.16, 0.1);

  g.add(tub, nose, podL, podR, cover, airbox, cockpit, helmet, halo,
    fwMain, fwFlap, fwEndL, fwEndR, rwMain, rwFlap, rwEndL, rwEndR, rwStay, floor);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });

  // wheels
  const wheelInfos = [];
  const specs = [
    { x: 0.82, z: 1.45, r: 0.34, front: true },
    { x: -0.82, z: 1.45, r: 0.34, front: true },
    { x: 0.9, z: -1.35, r: 0.38, front: false },
    { x: -0.9, z: -1.35, r: 0.38, front: false },
  ];
  for (const s of specs) {
    const w = buildProceduralWheel(s.r, s.front);
    w.position.set(s.x, s.r, s.z);
    g.add(w);
    wheelInfos.push({ node: w, x: s.x, y: s.r, z: s.z, radius: s.r, isFront: s.front, procedural: true });
  }

  return {
    id: 'procedural', name: 'Procedural F1', template: g,
    wheelInfos, bodyMats: [bodyMat], accentMats: [accentMat],
    hasNamedWheels: true,
  };
}

// ------------------------------------------------------------
// Public API
// ------------------------------------------------------------

/** Load every available car model (GLB list + procedural fallback). */
export async function loadCarModels() {
  carTemplates.list = [];
  // 1) user/imported cars via optional manifest
  let manifest = [];
  try {
    const res = await fetch('assets/cars/manifest.json?' + Date.now());
    if (res.ok) manifest = await res.json();
  } catch { /* no manifest — fine */ }

  for (const entry of manifest) {
    try {
      const gltf = await loadGLTF(entry.file);
      const info = inspectModel(gltf.scene, entry.id, entry.name || entry.id);
      if (info) carTemplates.list.push(info);
    } catch (err) {
      console.warn(`[carModel] failed to load ${entry.file}`, err);
    }
  }
  // 2) the built-in Blender car
  try {
    const gltf = await loadGLTF('assets/f1-car.glb');
    const info = inspectModel(gltf.scene, 'f1', 'Formula Car');
    if (info) carTemplates.list.unshift(info);
  } catch (err) {
    console.warn('[carModel] f1-car.glb unavailable — procedural cars only', err);
  }
  // 3) procedural fallback always available (and last in the list)
  carTemplates.list.push(buildProceduralCar());
  carTemplates.ready = true;
  return carTemplates.list;
}

export function getCarTemplate(id) {
  return carTemplates.list.find((t) => t.id === id) || carTemplates.list[carTemplates.list.length - 1];
}

/**
 * Build a car visual instance from a template.
 * Returns { group, wheels: [{pivot, spin, isFront, radius}], setLivery(color, accent), brakeDiscs }
 */
export function createCarVisual(templateInfo, { color = 0xe10600, accent = 0xffffff, number = null } = {}) {
  const info = templateInfo || carTemplates.list[carTemplates.list.length - 1];
  const group = info.template.clone(true);

  // Parallel traversal: clone() preserves hierarchy order, so pairing the
  // two traversals gives an exact template-node → clone-node map.
  const origNodes = [], cloneNodes = [];
  info.template.traverse((o) => origNodes.push(o));
  group.traverse((o) => cloneNodes.push(o));
  const nodeMap = new Map();
  for (let i = 0; i < Math.min(origNodes.length, cloneNodes.length); i++) {
    nodeMap.set(origNodes[i], cloneNodes[i]);
  }

  // clone materials so each car can be tinted independently
  const bodyMats = [], accentMats = [];
  group.traverse((o) => {
    if (!o.isMesh) return;
    o.material = o.material.clone();
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m) continue;
      // PBR materials reflect the scene environment map (engine.setEnvironment)
      if (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial) m.envMapIntensity = 1.0;
      const mn = (m.name || '').toLowerCase();
      if (mn === 'body' || mn.includes('paint') || mn.includes('livery')) bodyMats.push(m);
      else if (mn.includes('accent') || mn.includes('stripe')) accentMats.push(m);
    }
  });
  // paint gets a stronger reflection kick than matte carbon/rubber
  for (const m of bodyMats) if (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial) m.envMapIntensity = 1.3;
  if (!bodyMats.length) {
    group.traverse((o) => {
      if (o.isMesh && o.material && o.material.color && o.material.color.getHex() > 0x606060) bodyMats.push(o.material);
    });
  }

  const setLivery = (c, a) => {
    for (const m of bodyMats) m.color.set(c);
    if (a != null) for (const m of accentMats) m.color.set(a);
  };
  setLivery(color, accent);

  // wheels: exact node mapping from the template
  const wheels = [];
  const brakeDiscs = [];
  for (const wi of info.wheelInfos) {
    const node = nodeMap.get(wi.node);
    if (!node) continue;
    wheels.push({ node, isFront: wi.isFront, radius: wi.radius, spin: 0 });
    node.traverse((o) => { if (o.name === 'BrakeDisc') brakeDiscs.push(o); });
  }
  const drsFlap = info.drsNode ? (nodeMap.get(info.drsNode) || null) : null;

  return { group, wheels, bodyMats, accentMats, setLivery, brakeDiscs, drsFlap, templateId: info.id };
}