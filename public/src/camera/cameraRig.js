// ============================================================
// Camera rig — chase / cockpit / T-cam / rear / trackside /
// cinematic orbit, with trauma-based shake, speed FOV and
// per-mode smoothing. Cycles with the C key.
// ============================================================
import * as THREE from 'three';

const MODES = ['chase', 'cockpit', 'tcam', 'rear', 'trackside', 'cinematic'];

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.mode = 'chase';
    this.trauma = 0;
    this.fovKick = 0;
    this.time = 0;
    this._pos = new THREE.Vector3(0, 60, -80);
    this._look = new THREE.Vector3();
    this._tracksideIdx = 0;
    this._tracksideTimer = 0;
    this.tracksidePoints = [];
    this.cinematicAngle = 0;
    this.shakeEnabled = true;
  }

  setMode(m) {
    if (!MODES.includes(m)) return;
    this.mode = m;
    this._snapNext = true;
  }

  cycle() {
    const i = MODES.indexOf(this.mode);
    this.setMode(MODES[(i + 1) % MODES.length]);
    return this.mode;
  }

  addTrauma(t) {
    this.trauma = Math.min(1, this.trauma + t);
  }

  addFovKick(v) { this.fovKick = Math.min(6, this.fovKick + v); }

  /**
   * @param dt seconds
   * @param player CarEntity (render state)
   * @param opts { worldRefs, attract: bool }
   */
  update(dt, player, opts = {}) {
    this.time += dt;
    const cam = this.camera;

    let desiredPos = this._desiredPos || (this._desiredPos = new THREE.Vector3());
    let desiredLook = this._desiredLook || (this._desiredLook = new THREE.Vector3());
    let targetFov = 66;
    let posK = 6, lookK = 9;   // smoothing rates

    // attract mode (menu): slow orbit — no car needed
    if (!player || opts.attract) {
      const a = this.time * 0.07;
      desiredPos.set(Math.cos(a) * 64, 26, Math.sin(a) * 64);
      desiredLook.set(0, 1, 0);
      targetFov = 55;
      posK = 2; lookK = 2;
      this._applyCamera(dt, desiredPos, desiredLook, targetFov, posK, lookK, 0, null);
      return;
    }

    const car = player;
    const pos = car.renderPos;
    const heading = car.renderHeading;
    const fx = Math.sin(heading), fz = Math.cos(heading);      // forward
    const rx = Math.cos(heading), rz = -Math.sin(heading);      // right
    const speed = car.car.speed;
    const steer = car.car.steer;

    switch (this.mode) {
      case 'chase': {
        const dist = 9.6 + speed * 0.05;
        const height = 3.7 + speed * 0.012;
        desiredPos.set(pos.x - fx * dist, pos.y + height, pos.z - fz * dist);
        desiredLook.set(pos.x + fx * 9, pos.y + 1.3, pos.z + fz * 9);
        targetFov = 62 + Math.min(15, speed * 0.16);
        posK = 5.5; lookK = 8;
        break;
      }
      case 'cockpit': {
        desiredPos.set(pos.x + fx * 0.25 + rx * 0.0, pos.y + 1.06, pos.z + fz * 0.25);
        desiredLook.set(pos.x + fx * 26 + rx * steer * 3.2, pos.y + 1.0, pos.z + fz * 26 - rz * steer * 3.2);
        targetFov = 68 + Math.min(12, speed * 0.12);
        posK = 30; lookK = 20;   // near-rigid
        break;
      }
      case 'tcam': {
        desiredPos.set(pos.x + rx * 8.2 + fx * 4.5, pos.y + 3.0, pos.z + rz * 8.2 + fz * 4.5);
        desiredLook.set(pos.x, pos.y + 0.6, pos.z);
        targetFov = 52;
        posK = 4.5; lookK = 7;
        break;
      }
      case 'rear': {
        desiredPos.set(pos.x - fx * 9.2, pos.y + 3.4, pos.z - fz * 9.2);
        desiredLook.set(pos.x - fx * 30, pos.y + 1.2, pos.z - fz * 30);
        targetFov = 64 + Math.min(10, speed * 0.1);
        posK = 7; lookK = 10;
        break;
      }
      case 'trackside': {
        this._tracksideTimer -= dt;
        const pts = opts.tracksidePoints || this.tracksidePoints;
        if (pts && pts.length) {
          if (this._snapNext || this._tracksideTimer <= 0) {
            // pick a point ahead of the player
            let best = -1, bestD = Infinity;
            for (let i = 0; i < pts.length; i++) {
              const d = Math.hypot(pts[i].x - pos.x, pts[i].z - pos.z);
              if (d > 25 && d < bestD) { bestD = d; best = i; }
            }
            this._tracksideIdx = best >= 0 ? best : 0;
            this._tracksideTimer = 8;
            this._snapNext = false;
          }
          const p = pts[this._tracksideIdx];
          const d = Math.hypot(p.x - pos.x, p.z - pos.z);
          if (d < 14) this._tracksideTimer = 0;   // car passed it → recut
          desiredPos.set(p.x, 2.6, p.z);
          desiredLook.set(pos.x, pos.y + 0.7, pos.z);
          targetFov = 38;
          posK = 60; lookK = 60;                  // hard cut
        } else {
          desiredPos.set(pos.x - fx * 12, pos.y + 5, pos.z - fz * 12);
          desiredLook.copy(pos);
        }
        break;
      }
      case 'cinematic': {
        this.cinematicAngle += dt * 0.22;
        const r = 13;
        desiredPos.set(
          pos.x + Math.cos(this.cinematicAngle) * r,
          pos.y + 4.6,
          pos.z + Math.sin(this.cinematicAngle) * r
        );
        desiredLook.set(pos.x, pos.y + 0.7, pos.z);
        targetFov = 48;
        posK = 3; lookK = 5;
        break;
      }
    }

    this._applyCamera(dt, desiredPos, desiredLook, targetFov, posK, lookK, speed, car);
  }

  /** Smoothing + shake + FOV + final camera placement. */
  _applyCamera(dt, desiredPos, desiredLook, targetFov, posK, lookK, speed, car) {
    const cam = this.camera;
    const snap = this._snapNext && this.mode !== 'trackside';
    if (snap) {
      this._pos.copy(desiredPos);
      this._look.copy(desiredLook);
      this._snapNext = false;
    } else {
      const pk = 1 - Math.exp(-dt * posK);
      const lk = 1 - Math.exp(-dt * lookK);
      this._pos.lerp(desiredPos, pk);
      this._look.lerp(desiredLook, lk);
    }

    // trauma shake
    this.trauma = Math.max(0, this.trauma - dt * 1.7);
    this.fovKick = Math.max(0, this.fovKick - dt * 10);
    let shakeX = 0, shakeY = 0, shakeZ = 0;
    if (this.shakeEnabled && this.trauma > 0.01) {
      const s = this.trauma * this.trauma * 0.55;
      shakeX = (Math.sin(this.time * 47.3) + Math.sin(this.time * 91.7)) * 0.5 * s;
      shakeY = (Math.sin(this.time * 53.1) + Math.sin(this.time * 83.3)) * 0.5 * s;
      shakeZ = (Math.sin(this.time * 61.9) + Math.sin(this.time * 97.1)) * 0.5 * s;
    }
    // grass rumble
    if (car && car.car.surface === 'grass' && speed > 6 && this.shakeEnabled) {
      const r = Math.min(0.16, speed * 0.003);
      shakeX += (Math.random() - 0.5) * r;
      shakeY += (Math.random() - 0.5) * r;
    }

    cam.position.set(this._pos.x + shakeX, this._pos.y + shakeY, this._pos.z + shakeZ);
    cam.lookAt(this._look.x + shakeX * 0.5, this._look.y + shakeY * 0.5, this._look.z);

    // cockpit roll with lateral G
    if (car && this.mode === 'cockpit') {
      cam.rotation.z += THREE.MathUtils.clamp(car.car.latAccel * 0.004, -0.05, 0.05);
    }

    const fov = targetFov + this.fovKick;
    if (Math.abs(cam.fov - fov) > 0.05) {
      cam.fov += (fov - cam.fov) * Math.min(1, dt * 5);
      cam.updateProjectionMatrix();
    }
  }
}