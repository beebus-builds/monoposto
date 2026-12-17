// ============================================================
// CarEntity — binds a CarPhysics simulation to its 3D visual.
// Owns: interpolated render state (fixed-step physics → smooth
// rendering), wheel spin/steer animation, body pitch/roll from
// accelerations, brake-disc glow, damage smoke, name tag.
// ============================================================
import * as THREE from 'three';
import { CarPhysics } from '../physics/carPhysics.js';
import { createCarVisual, getCarTemplate } from './carModel.js';

const WHEEL_R_FALLBACK = 0.36;

export class CarEntity {
  /**
   * @param opts { id, name, color, accent, number, teamName, isPlayer,
   *               modelId, rng, spec }
   */
  constructor(opts = {}) {
    this.id = opts.id ?? 0;
    this.name = opts.name || 'Driver';
    this.color = opts.color || '#e10600';
    this.accent = opts.accent || '#ffffff';
    this.number = opts.number ?? null;
    this.teamName = opts.teamName || '';
    this.isPlayer = !!opts.isPlayer;
    this.rng = opts.rng || Math.random;

    this.physics = new CarPhysics(opts.spec || {}, this.rng);
    this.visual = createCarVisual(getCarTemplate(opts.modelId), {
      color: this.color, accent: this.accent, number: this.number,
    });
    this.group = this.visual.group;

    // render interpolation state
    this.prev = { x: 0, z: 0, heading: 0, y: 0 };
    this.cur = { x: 0, z: 0, heading: 0, y: 0 };
    this.renderPos = new THREE.Vector3();
    this.renderHeading = 0;

    // smoothed body dynamics (pitch/roll)
    this.pitch = 0; this.roll = 0;
    this.smoothLong = 0; this.smoothLat = 0;
    this._drsAnim = 0;   // 0..1 eased DRS flap pose

    // session state owned by the race layer
    this.lap = 0;
    this.nextCp = 1;
    this.progress = 0;
    this.finished = false;
    this.finishTime = 0;
    this.penaltyTime = 0;       // seconds added (pit speed, jump start…)
    this.bestLap = null;
    this.lastLap = null;
    this.lapStart = 0;
    this.sectorTimes = [null, null, null];
    this.currentSectorStart = 0;
    this.retired = false;
    this.recoveredAt = -999;

    this.group.userData.entity = this;
  }

  get car() { return this.physics; }

  /** Place the car at a world pose (also resets interpolation). */
  placeAt(x, z, heading, y = 0) {
    this.physics.reset(x, z, heading);
    this.prev.x = this.cur.x = x;
    this.prev.z = this.cur.z = z;
    this.prev.heading = this.cur.heading = heading;
    this.prev.y = this.cur.y = y;
    this.pitch = this.roll = 0;
    this.smoothLong = this.smoothLat = 0;
    this.applyRender(1);
  }

  /** Snapshot the physics state for interpolation (call before stepping). */
  snapshot() {
    const p = this.physics;
    this.prev.x = this.cur.x; this.prev.z = this.cur.z;
    this.prev.heading = this.cur.heading; this.prev.y = this.cur.y;
    this.cur.x = p.x; this.cur.z = p.z; this.cur.heading = p.heading;
    this.cur.y = p.surfaceY || 0;
  }

  /** Interpolated visual transform + animations. alpha ∈ [0,1]. */
  applyRender(alpha, surfaceYAt = null) {
    const p = this.physics;
    const a = Math.max(0, Math.min(1, alpha));
    let x = this.prev.x + (this.cur.x - this.prev.x) * a;
    let z = this.prev.z + (this.cur.z - this.prev.z) * a;
    let heading = this.prev.heading + shortAngleDelta(this.prev.heading, this.cur.heading) * a;
    let y = this.prev.y + (this.cur.y - this.prev.y) * a;
    if (surfaceYAt) y = surfaceYAt(x, z);

    this.group.position.set(x, y, z);
    this.group.rotation.y = heading;
    this.renderPos.set(x, y, z);
    this.renderHeading = heading;

    // real frame delta for smooth per-second animations
    const now = performance.now() / 1000;
    const dt = this._lastRenderT
      ? Math.min(0.1, Math.max(0.001, now - this._lastRenderT))
      : 1 / 60;
    this._lastRenderT = now;

    // body pitch (accel/brake squat) & roll (cornering lean)
    const targetPitch = THREE.MathUtils.clamp(-p.longAccel * 0.015, -0.06, 0.06);
    const targetRoll = THREE.MathUtils.clamp(p.latAccel * 0.019, -0.085, 0.085);
    const k = 1 - Math.exp(-dt * 11);
    this.smoothLong += (targetPitch - this.smoothLong) * k;
    this.smoothLat += (targetRoll - this.smoothLat) * k;
    this.group.rotation.x = this.smoothLong;
    this.group.rotation.z = this.smoothLat;

    // wheels: spin from the physics wheel omegas (NOT body speed) so launch
    // wheelspin and brake lockup are actually visible on the car
    const steerAngle = p.steer;
    for (const w of this.visual.wheels) {
      const omega = w.isFront ? p.omegaFront : p.omegaRear;
      w.spin += omega * dt;
      if (w.spin > 6283 || w.spin < -6283) w.spin %= Math.PI * 2; // keep precision sane
      w.node.rotation.x = w.spin;
      if (w.isFront) w.node.rotation.y = steerAngle;
    }

    // brake discs glow with brake input
    const brakeHeat = THREE.MathUtils.clamp(p.brakeOut * (p.speed / 40), 0, 1);
    for (const d of this.visual.brakeDiscs) {
      d.material.emissive.setRGB(brakeHeat * 0.9, brakeHeat * 0.18, 0);
    }

    // DRS flap eases open/closed with the physics state (visual only)
    if (this.visual.drsFlap) {
      const target = p.drsOpen ? 1 : 0;
      this._drsAnim += (target - this._drsAnim) * Math.min(1, dt * p.s.drsFlapAnimRate);
      this.visual.drsFlap.rotation.x = this._drsAnim * 0.55;
    }
  }

  /** Tag sprite with the driver name (multiplayer). */
  addTag() {
    const sprite = makeNameTag(this.name, this.color);
    sprite.position.y = 2.6;
    this.group.add(sprite);
    this.tag = sprite;
    return sprite;
  }

  /**
   * Fade/hide the name tag by camera distance so a car sitting right next
   * to the chase camera (e.g. the grid slot behind you) doesn't fill the
   * screen with a giant sprite. camX/camZ = camera world position.
   */
  updateTag(camX, camZ) {
    if (!this.tag) return;
    const d = Math.hypot(this.group.position.x - camX, this.group.position.z - camZ);
    const vis = clamp01((d - 7) / 7);   // 0 inside 7 m → 1 beyond 14 m
    this.tag.visible = vis > 0.02;
    this.tag.material.opacity = vis;
  }
}

function shortAngleDelta(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

export function makeNameTag(name, color) {
  const cvs = document.createElement('canvas');
  cvs.width = 256; cvs.height = 64;
  const ctx = cvs.getContext('2d');
  ctx.fillStyle = 'rgba(8,14,24,0.78)';
  ctx.beginPath();
  ctx.roundRect(28, 8, 200, 48, 12);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.fillRect(36, 16, 6, 32);
  ctx.fillStyle = '#eef3f8';
  ctx.font = 'bold 28px Segoe UI, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(name).slice(0, 13), 136, 33);
  const tex = new THREE.CanvasTexture(cvs);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sprite.scale.set(5.4, 1.35, 1);
  return sprite;
}