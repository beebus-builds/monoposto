// ============================================================
// World builder — constructs the 3D circuit for a Track:
// road ribbons, kerbs, barriers, gantry, grandstands, pit lane
// with garages, ad boards and themed scenery (instanced).
// Returns references the weather / audio / camera systems need.
// ============================================================
import * as THREE from 'three';
import { ROAD_HALF } from './trackData.js';
import { trackside, cloneProp, addPropInstances } from './trackside.js';
import { QUALITY } from '../core/engine.js';

let worldGroup = null;
let gantryLamps = [];

export function getWorldGroup() { return worldGroup; }
export function getGantryLamps() { return gantryLamps; }

function seededRand(seedStr) {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) { h ^= seedStr.charCodeAt(i); h = Math.imul(h, 16777619); }
  return () => {
    h |= 0; h = (h + 0x6D2B79F5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function disposeWorld(scene) {
  if (!worldGroup) return;
  worldGroup.traverse((obj) => {
    if (obj.isInstancedMesh) obj.dispose();
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) { if (m.map) m.map.dispose(); m.dispose(); }
    }
  });
  scene.remove(worldGroup);
  worldGroup = null;
  gantryLamps = [];
}

// ribbon along the centerline at a lateral half-width
function ribbonGeometry(track, halfWidth, y, lateralCenter = 0) {
  const positions = [];
  const indices = [];
  const N = track.N;
  for (let i = 0; i <= N; i++) {
    const idx = i % N;
    const p = track.points[idx];
    const s = track.sides[idx];
    positions.push(p.x + s.x * (lateralCenter + halfWidth), (p.y || 0) + y, p.z + s.z * (lateralCenter + halfWidth));
    positions.push(p.x + s.x * (lateralCenter - halfWidth), (p.y || 0) + y, p.z + s.z * (lateralCenter - halfWidth));
    if (i < N) {
      const a = i * 2, b = i * 2 + 1, c = i * 2 + 2, d = i * 2 + 3;
      indices.push(a, b, c, b, d, c);   // upward-facing winding
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function edgeRibbon(track, offset, width, y, color) {
  return new THREE.Mesh(
    ribbonGeometry(track, width / 2, y, offset),
    new THREE.MeshBasicMaterial({ color })
  );
}

/** Ribbon following an arbitrary polyline (pit lane). */
function polylineRibbon(points, halfWidth, y, color, opacity = 1) {
  const positions = [];
  const indices = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(points.length - 1, i + 1)];
    let tx = b.x - a.x, tz = b.z - a.z;
    const l = Math.hypot(tx, tz) || 1;
    tx /= l; tz /= l;
    const sx = tz, sz = -tx;
    positions.push(p.x + sx * halfWidth, (p.y || 0) + y, p.z + sz * halfWidth);
    positions.push(p.x - sx * halfWidth, (p.y || 0) + y, p.z - sz * halfWidth);
    if (i < points.length - 1) {
      const v = i * 2;
      indices.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mat = new THREE.MeshLambertMaterial({ color, transparent: opacity < 1, opacity });
  return new THREE.Mesh(geo, mat);
}

/**
 * Build (or rebuild) the world for a track.
 * @returns refs { roadMat, crowdPoints, tracksidePoints, pitBox, startPose }
 */
export function buildWorld(engine, track, qualityName = 'high') {
  const q = QUALITY[qualityName] || QUALITY.high;
  const scene = engine.scene;
  disposeWorld(scene);
  gantryLamps = [];
  worldGroup = new THREE.Group();
  worldGroup.name = 'world';

  const theme = track.data.theme || { grass: 0x4a9e4f, sky: 0x87ceeb, decor: 'trees' };
  const night = !!theme.night;
  const rand = seededRand(track.data.id || 'track');

  // sky / fog / light mood
  scene.background = new THREE.Color(theme.sky);
  scene.fog.color = new THREE.Color(theme.sky);
  scene.fog.near = 300 * q.fogScale;
  scene.fog.far = Math.min(2200, Math.max(900, track.length * 0.28)) * q.fogScale;
  engine.sun.intensity = night ? 0.25 : 1.6;
  engine.hemi.intensity = night ? 0.45 : 0.95;
  engine.hemi.groundColor.set(theme.grass);

  // grass / ground
  const groundSize = Math.max(track.bbox.w, track.bbox.h) + 2800;
  const grass = new THREE.Mesh(
    new THREE.PlaneGeometry(groundSize, groundSize),
    new THREE.MeshLambertMaterial({ color: theme.grass })
  );
  grass.rotation.x = -Math.PI / 2;
  grass.position.set(track.bbox.cx, -0.06, track.bbox.cz);
  grass.receiveShadow = q.shadows;
  worldGroup.add(grass);

  // road (Phong so weather can add wet sheen) + edge lines
  const roadMat = new THREE.MeshPhongMaterial({
    color: night ? 0x2c2f36 : 0x3a3f47,
    shininess: 4,
    specular: 0x222222,
  });
  const road = new THREE.Mesh(ribbonGeometry(track, ROAD_HALF, 0), roadMat);
  road.receiveShadow = q.shadows;
  worldGroup.add(road);
  worldGroup.add(edgeRibbon(track, ROAD_HALF - 0.45, 0.35, 0.02, 0xffffff));
  worldGroup.add(edgeRibbon(track, -(ROAD_HALF - 0.45), 0.35, 0.02, 0xffffff));

  // start/finish line + grid boxes
  {
    const p = track.points[0];
    const s = track.sides[0];
    const t = track.tangents[0];
    const rot = Math.atan2(t.x, t.z);
    const stripe = new THREE.Mesh(
      new THREE.PlaneGeometry(ROAD_HALF * 2, 3),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    stripe.rotation.x = -Math.PI / 2;
    stripe.rotation.z = -rot + Math.PI / 2;
    stripe.position.set(p.x, 0.03, p.z);
    worldGroup.add(stripe);
    // grid slot boxes
    const boxMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 });
    for (let i = 0; i < 20; i++) {
      const slot = track.gridSlot(i);
      const mark = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.5), boxMat);
      mark.rotation.x = -Math.PI / 2;
      mark.rotation.z = -slot.heading + Math.PI / 2;
      mark.position.set(slot.x, 0.025, slot.z);
      worldGroup.add(mark);
    }
  }

  // start gantry with light panel
  {
    const p = track.points[0];
    const t = track.tangents[0];
    const s = track.sides[0];
    const rot = Math.atan2(t.x, t.z);
    if (trackside.templates && trackside.templates.gantry) {
      const g = cloneProp(trackside.templates.gantry);
      g.traverse((o) => {
        if (o.isMesh && o.name.startsWith('LightLamp')) {
          o.material.emissive = new THREE.Color(0xff2200);
          o.material.emissiveIntensity = 0;
          gantryLamps.push(o);
        }
      });
      gantryLamps.sort((a, b) => lampX(a) - lampX(b));
      g.position.set(p.x, 0, p.z);
      g.rotation.y = rot;
      worldGroup.add(g);
    } else {
      const poleMat = new THREE.MeshLambertMaterial({ color: 0xdddddd });
      for (const side of [1, -1]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 8, 8), poleMat);
        pole.position.set(p.x + s.x * side * (ROAD_HALF + 1), 4, p.z + s.z * side * (ROAD_HALF + 1));
        worldGroup.add(pole);
      }
      const beam = new THREE.Mesh(
        new THREE.BoxGeometry((ROAD_HALF + 1) * 2, 1, 1),
        new THREE.MeshLambertMaterial({ color: 0xe10600 })
      );
      beam.position.set(p.x, 8, p.z);
      beam.rotation.y = rot + Math.PI / 2;
      worldGroup.add(beam);
      // 5 light pods on the beam
      for (let i = 0; i < 5; i++) {
        const off = (i - 2) * 2.2;
        const lamp = new THREE.Mesh(
          new THREE.SphereGeometry(0.55, 10, 8),
          new THREE.MeshLambertMaterial({ color: 0x330000, emissive: 0xff2200, emissiveIntensity: 0 })
        );
        lamp.position.set(p.x + s.x * off, 7.2, p.z + s.z * off);
        gantryLamps.push(lamp);
        worldGroup.add(lamp);
      }
    }
  }

  // grandstands + pit building along the start straight
  const crowdPoints = [];
  const tracksidePoints = [];
  {
    const p = track.points[0];
    const t = track.tangents[0];
    const s = track.sides[0];
    const rot = Math.atan2(t.x, t.z);
    const tpl = trackside.templates || {};
    let stands = 0;
    if (tpl.grandstand) {
      for (const seg of [{ a: -15, side: 1 }, { a: -55, side: 1 }, { a: -15, side: -1 }, { a: -55, side: -1 }]) {
        const g = cloneProp(tpl.grandstand);
        const gx = p.x + t.x * seg.a + s.x * seg.side * (ROAD_HALF + 16);
        const gz = p.z + t.z * seg.a + s.z * seg.side * (ROAD_HALF + 16);
        g.position.set(gx, 0, gz);
        g.rotation.y = seg.side === 1 ? rot : rot + Math.PI;
        worldGroup.add(g);
        crowdPoints.push({ x: gx, z: gz });
        stands++;
      }
    }
    if (!stands) {
      const standMat = new THREE.MeshLambertMaterial({ color: night ? 0x3a4152 : 0x8d99a8 });
      const roofMat = new THREE.MeshLambertMaterial({ color: 0xd8dde3 });
      for (const side of [1, -1]) {
        const stand = new THREE.Group();
        const base = new THREE.Mesh(new THREE.BoxGeometry(12, 8, 70), standMat);
        base.position.y = 4;
        const roof = new THREE.Mesh(new THREE.BoxGeometry(15, 0.6, 72), roofMat);
        roof.position.set(0, 10.5, 0);
        roof.rotation.z = side * 0.12;
        stand.add(base, roof);
        // crowd = instanced colored blocks on the steps
        if (q.standCrowd) {
          const crowdGeo = new THREE.BoxGeometry(0.5, 0.9, 0.5);
          const crowdMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
          const count = 240;
          const im = new THREE.InstancedMesh(crowdGeo, crowdMat, count);
          const dummy = new THREE.Object3D();
          const col = new THREE.Color();
          for (let i = 0; i < count; i++) {
            const row = Math.floor(i / 24);
            dummy.position.set(-4 + row * 1.4, 8.6 - row * 0.9, -32 + (i % 24) * 2.7 + rand() * 1.4);
            dummy.updateMatrix();
            im.setMatrixAt(i, dummy.matrix);
            col.setHSL(rand(), 0.55, 0.5);
            im.setColorAt(i, col);
          }
          im.instanceMatrix.needsUpdate = true;
          stand.add(im);
        }
        const sx = p.x + t.x * -30 + s.x * side * (ROAD_HALF + 15);
        const sz = p.z + t.z * -30 + s.z * side * (ROAD_HALF + 15);
        stand.position.set(sx, 0, sz);
        stand.rotation.y = rot;
        worldGroup.add(stand);
        crowdPoints.push({ x: sx, z: sz });
      }
    }
    if (tpl.pit) {
      const g = cloneProp(tpl.pit);
      const px = p.x + t.x * -40 - s.x * (ROAD_HALF + 21);
      const pz = p.z + t.z * -40 - s.z * (ROAD_HALF + 21);
      g.position.set(px, 0, pz);
      g.rotation.y = rot + Math.PI;
      worldGroup.add(g);
    }
    // Grab3D-inspired roadside furniture: fuel-station canopies set back from
    // the straight, front (-X in Blender space) facing the track
    if (tpl.roadsideStand) {
      for (const seg of [{ a: -75, side: 1 }, { a: -130, side: -1 }]) {
        const g = cloneProp(tpl.roadsideStand);
        const gx = p.x + t.x * seg.a + s.x * seg.side * (ROAD_HALF + 26);
        const gz = p.z + t.z * seg.a + s.z * seg.side * (ROAD_HALF + 26);
        g.position.set(gx, 0, gz);
        g.rotation.y = seg.side === 1 ? rot : rot + Math.PI;
        worldGroup.add(g);
      }
    }
    // a few trackside camera positions (spectator cam)
    for (let i = 0; i < 6; i++) {
      const idx = Math.floor((i + 0.5) * track.N / 6) % track.N;
      const pp = track.points[idx];
      const ss = track.sides[idx];
      const side = i % 2 === 0 ? 1 : -1;
      tracksidePoints.push({
        x: pp.x + ss.x * side * (ROAD_HALF + 12),
        z: pp.z + ss.z * side * (ROAD_HALF + 12),
        idx,
      });
    }
  }

  // pit lane: surface ribbon, box markings, pit wall (mid section only)
  {
    const lane = track.pit.lane;
    const laneOnly = lane.slice(track.pit.approach);   // actual lane (past approach)
    if (laneOnly.length > 4) {
      worldGroup.add(polylineRibbon(laneOnly, 2.6, 0.015, 0x4a4f57));
      // white edge lines
      worldGroup.add(polylineRibbon(laneOnly, 2.6, 0.03, 0xffffff, 0.0)); // placeholder (invisible)
      // pit box markings
      const boxJ = track.pit.laneBoxJ - track.pit.approach;
      const bp = laneOnly[clamp(boxJ, 0, laneOnly.length - 1)];
      const bn = laneOnly[clamp(boxJ + 1, 0, laneOnly.length - 1)];
      let tx = bn.x - bp.x, tz = bn.z - bp.z;
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl; tz /= tl;
      const boxMark = new THREE.Mesh(
        new THREE.PlaneGeometry(4.6, 0.4),
        new THREE.MeshBasicMaterial({ color: 0xf2f2f2 })
      );
      boxMark.rotation.x = -Math.PI / 2;
      boxMark.rotation.z = -Math.atan2(tx, tz) + Math.PI / 2;
      boxMark.position.set(bp.x, 0.04, bp.z);
      worldGroup.add(boxMark);
      // pit wall: low white barrier on the track side, mid section only
      const wallFrom = Math.floor(laneOnly.length * 0.18);
      const wallTo = Math.ceil(laneOnly.length * 0.82);
      const wallPts = [];
      for (let j = wallFrom; j <= wallTo && j < laneOnly.length; j += 2) {
        const pp = laneOnly[j];
        const a = laneOnly[Math.max(0, j - 1)];
        const b = laneOnly[Math.min(laneOnly.length - 1, j + 1)];
        let wx = b.x - a.x, wz = b.z - a.z;
        const wl = Math.hypot(wx, wz) || 1;
        wx /= wl; wz /= wl;
        // track side = toward the centerline = +side of travel... lane is on
        // the left, so the wall sits on the lane's right edge
        wallPts.push({ x: pp.x + wz * 2.9, z: pp.z - wx * 2.9, rot: Math.atan2(wx, wz) });
      }
      if (wallPts.length) {
        const wallMat = new THREE.MeshLambertMaterial({ color: 0xe8e8e8 });
        const segGeo = new THREE.BoxGeometry(0.4, 1.0, 3.2);
        const im = new THREE.InstancedMesh(segGeo, wallMat, wallPts.length);
        const dummy = new THREE.Object3D();
        wallPts.forEach((w, i) => {
          dummy.position.set(w.x, 0.5, w.z);
          dummy.rotation.set(0, w.rot, 0);
          dummy.updateMatrix();
          im.setMatrixAt(i, dummy.matrix);
        });
        im.instanceMatrix.needsUpdate = true;
        worldGroup.add(im);
      }
    }
  }

  // advertising boards along the start straight
  {
    const boardGeo = new THREE.BoxGeometry(4, 1.2, 0.15);
    const boardMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const placements = [];
    const palette = [0xe10600, 0x00a2ff, 0xffcc00, 0x00d97e, 0x1c1e22, 0xff7a00];
    const col = new THREE.Color();
    for (let i = 0; i < 26; i++) {
      const idx = Math.floor(rand() * track.N * 0.12) % track.N;   // near the line
      const p = track.points[idx];
      const s = track.sides[idx];
      const side = rand() < 0.5 ? 1 : -1;
      placements.push({
        x: p.x + s.x * side * (ROAD_HALF + 5.5),
        z: p.z + s.z * side * (ROAD_HALF + 5.5),
        rot: Math.atan2(track.tangents[idx].x, track.tangents[idx].z) + Math.PI / 2,
        color: palette[Math.floor(rand() * palette.length)],
      });
    }
    if (placements.length) {
      const im = new THREE.InstancedMesh(boardGeo, boardMat, placements.length);
      const dummy = new THREE.Object3D();
      placements.forEach((b, i) => {
        dummy.position.set(b.x, 0.7, b.z);
        dummy.rotation.set(0, b.rot, 0);
        dummy.updateMatrix();
        im.setMatrixAt(i, dummy.matrix);
        im.setColorAt(i, col.set(b.color));
      });
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      worldGroup.add(im);
    }
  }

  // big two-post billboards at corner exits, panel facing the track
  {
    const tpl = trackside.templates || {};
    if (tpl.billboard) {
      const placements = [];
      let lastIdx = -1e9;
      const N = track.N;
      for (let i = 0; i < N && placements.length < 10; i++) {
        if (i - lastIdx < N / 10) continue;
        if (Math.abs(track.curvature[i]) < 0.2) continue;
        if (track.pit.mask[i] === 1) continue;
        const side = placements.length % 2 === 0 ? 1 : -1;
        const p = track.points[i];
        const s = track.sides[i];
        placements.push({
          x: p.x + s.x * side * (ROAD_HALF + 13),
          z: p.z + s.z * side * (ROAD_HALF + 13),
          rot: side === 1 ? Math.atan2(track.tangents[i].x, track.tangents[i].z)
                          : Math.atan2(track.tangents[i].x, track.tangents[i].z) + Math.PI,
        });
        lastIdx = i;
      }
      addPropInstances(worldGroup, tpl.billboard, placements);
    }
  }

  // kerbs, barriers, tire walls — matching the collision model:
  // the left barrier OPENS UP inside the pit-lane zone
  buildTracksideScenery(worldGroup, track, q);

  // themed scenery (instanced)
  buildScenery(worldGroup, track, q, rand);

  scene.add(worldGroup);

  const startPose = {
    x: track.points[0].x, z: track.points[0].z,
    heading: Math.atan2(track.tangents[0].x, track.tangents[0].z),
  };

  return { roadMat, crowdPoints, tracksidePoints, startPose };
}

function lampX(mesh) {
  if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
  const bb = mesh.geometry.boundingBox;
  return mesh.position.x + (bb.min.x + bb.max.x) / 2;
}

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

function buildTracksideScenery(group, track, q) {
  const { armco, tireWall } = trackside.templates || {};
  const dummy = new THREE.Object3D();
  const kerbGeo = new THREE.BoxGeometry(1.1, 0.12, 5.4);
  const kerbRed = [], kerbWhite = [], armcoPl = [], tirePl = [];
  const startZone = Math.round(track.N * 0.06);
  const N = track.N;

  for (let i = 0; i < N; i++) {
    const p = track.points[i];
    const s = track.sides[i];
    const t = track.tangents[i];
    const rot = Math.atan2(t.x, t.z);
    const c = track.curvature[i];
    const inCorner = Math.abs(c) > 0.08;
    const inStart = i < startZone || i >= N - startZone;
    const inPitZone = track.pit.mask[i] === 1;

    if (inCorner) {
      const off = Math.sign(c) * (ROAD_HALF - 0.55);
      const item = { x: p.x + s.x * off, z: p.z + s.z * off, rot };
      (i % 2 === 0 ? kerbRed : kerbWhite).push(item);
    }
    if (inCorner || inStart) {
      for (const side of [1, -1]) {
        // left barrier opens for the pit lane
        if (side === -1 && inPitZone) continue;
        const off = side * (ROAD_HALF + 3.0);
        armcoPl.push({ x: p.x + s.x * off, z: p.z + s.z * off, rot });
      }
      if (inCorner && Math.abs(c) > 0.30) {
        const off = -Math.sign(c) * (ROAD_HALF + 2.6);
        if (!(off < 0 && inPitZone)) {
          tirePl.push({ x: p.x + s.x * off, z: p.z + s.z * off, rot });
        }
      }
    }
  }

  const addInst = (geo, mat, items, y) => {
    if (!items.length) return;
    const count = Math.max(1, Math.round(items.length * (q.decorScale < 0.6 ? 0.7 : 1)));
    const im = new THREE.InstancedMesh(geo, mat, count);
    for (let i = 0; i < count; i++) {
      const it = items[Math.floor(i * items.length / count)];
      dummy.position.set(it.x, y, it.z);
      dummy.rotation.set(0, it.rot, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
    }
    im.instanceMatrix.needsUpdate = true;
    group.add(im);
  };
  addInst(kerbGeo, new THREE.MeshLambertMaterial({ color: 0xc00000 }), kerbRed, 0.06);
  addInst(kerbGeo, new THREE.MeshLambertMaterial({ color: 0xf2f2f2 }), kerbWhite, 0.06);
  addPropInstances(group, armco, armcoPl);
  addPropInstances(group, tireWall, tirePl);
}

function buildScenery(group, track, q, rand) {
  const theme = track.data.theme || { decor: 'trees' };
  const night = !!track.data.theme?.night;
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const density = q.decorScale;

  const placeOutsideTrack = (minDist, tries, cb) => {
    const { minX, maxX, minZ, maxZ } = track.bbox;
    const pad = 260;
    let placed = 0, att = 0;
    const target = Math.round(tries * density);
    while (placed < target && att < target * 40) {
      att++;
      const x = minX - pad + rand() * (track.bbox.w + pad * 2);
      const z = minZ - pad + rand() * (track.bbox.h + pad * 2);
      let minD = Infinity;
      for (let i = 0; i < track.N; i += 4) {
        const dx = track.points[i].x - x, dz = track.points[i].z - z;
        const d = dx * dx + dz * dz;
        if (d < minD) minD = d;
        if (minD < minDist * minDist) break;
      }
      if (minD < minDist * minDist) continue;
      cb(x, z, placed);
      placed++;
    }
  };

  const base = (track.bbox.w * track.bbox.h);
  if (theme.decor === 'trees') {
    const count = Math.min(160, Math.round(base / 30000) + 40);
    const trunks = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.4, 0.55, 3, 6),
      new THREE.MeshLambertMaterial({ color: 0x6b4a2b }), count);
    const leaves = new THREE.InstancedMesh(
      new THREE.ConeGeometry(2.6, 6, 7),
      new THREE.MeshLambertMaterial({ color: 0x2e7d32 }), count);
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
    group.add(trunks, leaves);
  } else if (theme.decor === 'urban') {
    const count = Math.min(130, Math.round(base / 35000) + 40);
    const mat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      emissive: night ? 0x2a2410 : 0x000000,
    });
    const boxes = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, count);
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
    group.add(boxes);
  } else if (theme.decor === 'desert') {
    const count = Math.min(120, Math.round(base / 40000) + 30);
    const rocks = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(1.6, 0),
      new THREE.MeshLambertMaterial({ color: 0x9c8a6a }), count);
    const bushes = new THREE.InstancedMesh(
      new THREE.ConeGeometry(1.1, 1.6, 5),
      new THREE.MeshLambertMaterial({ color: 0x7a7a3f }), count);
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
    group.add(rocks, bushes);
  } else if (theme.decor === 'dunes') {
    const count = Math.min(90, Math.round(base / 50000) + 25);
    const dunes = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshLambertMaterial({ color: 0xd9c48a }), count);
    const trees = new THREE.InstancedMesh(
      new THREE.ConeGeometry(2.2, 5, 6),
      new THREE.MeshLambertMaterial({ color: 0x356e35 }), Math.ceil(count / 2));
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
    group.add(dunes, trees);
  }
}