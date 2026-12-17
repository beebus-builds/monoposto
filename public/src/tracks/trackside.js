// ============================================================
// Trackside furniture — loads the Blender-built GLB props
// (start gantry, Armco, tire walls, grandstands, pit building)
// and instances them along the circuit. Falls back to nothing
// (procedural scenery takes over) when the GLB is missing.
// ============================================================
import * as THREE from 'three';

export const trackside = {
  templates: null,   // { gantry, armco, tireWall, grandstand, pit }
  lamps: [],         // start-light meshes on the current gantry (left→right)
};

async function load() {
  try {
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    const gltf = await new GLTFLoader().loadAsync('assets/trackside.glb');
    const find = (name) => {
      let found = null;
      gltf.scene.traverse((o) => { if (!found && o.name === name) found = o; });
      return found;
    };
    trackside.templates = {
      gantry: find('Gantry'),
      armco: find('Armco'),
      tireWall: find('TireWall'),
      grandstand: find('Grandstand'),
      pit: find('PitBuilding'),
      roadsideStand: find('RoadsideStand'),
      billboard: find('Billboard'),
    };
  } catch (err) {
    console.warn('[trackside] trackside.glb unavailable — procedural fallbacks', err);
    trackside.templates = null;
  }
}

let loaded = false;
export async function loadTrackside() {
  if (loaded) return;
  loaded = true;
  await load();
}

function lampCenterX(mesh) {
  if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
  const bb = mesh.geometry.boundingBox;
  return mesh.position.x + (bb.min.x + bb.max.x) / 2;
}

/** F1 start lights: `count` lamps glow red, the rest stay dark (0 on GO). */
export function setGantryLights(count) {
  for (let i = 0; i < trackside.lamps.length; i++) {
    trackside.lamps[i].material.emissiveIntensity = i < count ? 2.5 : 0;
  }
}

/** Clone a prop template (geometry+material cloned so dispose can own it). */
export function cloneProp(template) {
  const g = template.clone(true);
  g.traverse((o) => {
    if (o.isMesh) {
      o.geometry = o.geometry.clone();
      o.material = o.material.clone();
    }
  });
  return g;
}

/** Instance one prop template at many placements. */
export function addPropInstances(group, template, placements) {
  if (!template || !placements.length) return;
  const dummy = new THREE.Object3D();
  template.traverse((o) => {
    if (!o.isMesh) return;
    const im = new THREE.InstancedMesh(o.geometry.clone(), o.material.clone(), placements.length);
    placements.forEach((it, i) => {
      dummy.position.set(it.x, it.y || 0, it.z);
      dummy.rotation.set(0, it.rot || 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
    });
    im.instanceMatrix.needsUpdate = true;
    group.add(im);
  });
}