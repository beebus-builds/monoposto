// ============================================================
// Weather & time of day.
//  - presets: clear / cloudy / light rain / heavy rain
//  - grip multiplier feeds the physics (player AND AI)
//  - rain particle field around the camera, spray behind cars
//  - day→night sun position, sky/fog/light colour
//  - wet-look road material (darker + sheen)
// ============================================================
import * as THREE from 'three';
import { QUALITY } from '../core/engine.js';

export const WEATHER_PRESETS = {
  clear:     { label: 'Clear',      sky: 0x87ceeb, fog: 0x9ad0e8, sun: 1.7,  hemi: 0.95, grip: 1.0,  rain: 0,   wet: 0,   sunColor: 0xfff4e0 },
  cloudy:    { label: 'Cloudy',     sky: 0x9fb0bd, fog: 0xa8b6c2, sun: 0.95, hemi: 0.85, grip: 0.97, rain: 0,   wet: 0,   sunColor: 0xf2ede2 },
  lightRain: { label: 'Light Rain', sky: 0x74828f, fog: 0x7d8b98, sun: 0.6,  hemi: 0.7,  grip: 0.84, rain: 0.5, wet: 0.55, sunColor: 0xdde4ea },
  heavyRain: { label: 'Heavy Rain', sky: 0x59636e, fog: 0x5f6a75, sun: 0.4,  hemi: 0.55, grip: 0.7,  rain: 1.0, wet: 1.0,  sunColor: 0xc8d2dc },
};

export class Weather {
  constructor(engine) {
    this.engine = engine;
    this.preset = 'clear';
    this.intensity = 0;        // current rain intensity 0..1 (lerped)
    this.wetness = 0;          // track wetness 0..1 (lerped)
    this.gripMul = 1;
    this.timeOfDay = 12;       // hours
    this.roadMat = null;
    this._dryColor = new THREE.Color(0x3a3f47);
    this._wetColor = new THREE.Color(0x1e232a);
    this._rainPts = null;
    this._spray = null;
    this._rainData = null;
    this._sprayData = null;
    this.quality = QUALITY.high;
    this._envKind = 'day';   // engine starts on the day env
  }

  attachWorld(refs) {
    this.roadMat = refs.roadMat;
    this._dryColor.copy(refs.roadMat.color);
  }

  setPreset(name) {
    if (WEATHER_PRESETS[name]) this.preset = name;
  }

  setQuality(name) {
    this.quality = QUALITY[name] || QUALITY.high;
    this._buildRain();
  }

  setTimeOfDay(h) {
    this.timeOfDay = ((h % 24) + 24) % 24;
  }

  _buildRain() {
    const scene = this.engine.scene;
    if (this._rainPts) { scene.remove(this._rainPts); this._rainPts.geometry.dispose(); this._rainPts.material.dispose(); }
    const count = this.quality.rainCount;
    const pos = new Float32Array(count * 3);
    const vel = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 70;
      pos[i * 3 + 1] = Math.random() * 26;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 70;
      vel[i] = 16 + Math.random() * 12;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xbfd4e2, size: 0.09, transparent: true, opacity: 0.55,
      depthWrite: false, sizeAttenuation: true,
    });
    this._rainPts = new THREE.Points(geo, mat);
    this._rainPts.frustumCulled = false;
    this._rainPts.visible = false;
    this._rainData = { vel };
    scene.add(this._rainPts);

    // spray behind the player car
    if (this.quality.spray) {
      const n = 220;
      const spos = new Float32Array(n * 3);
      const sdata = { life: new Float32Array(n), vx: new Float32Array(n), vy: new Float32Array(n), vz: new Float32Array(n), next: 0, n };
      for (let i = 0; i < n; i++) { spos[i * 3 + 1] = -100; sdata.life[i] = 0; }
      const sgeo = new THREE.BufferGeometry();
      sgeo.setAttribute('position', new THREE.BufferAttribute(spos, 3));
      const smat = new THREE.PointsMaterial({
        color: 0xdfe8ee, size: 0.5, transparent: true, opacity: 0.4,
        depthWrite: false, sizeAttenuation: true,
      });
      this._spray = new THREE.Points(sgeo, smat);
      this._spray.frustumCulled = false;
      this._spray.visible = false;
      this._sprayData = sdata;
      scene.add(this._spray);
    }
  }

  /**
   * @param dt seconds
   * @param camera THREE camera (rain box follows it)
   * @param player CarEntity (spray emitter) — optional
   */
  update(dt, camera, player = null) {
    const preset = WEATHER_PRESETS[this.preset] || WEATHER_PRESETS.clear;
    const scene = this.engine.scene;

    // lerp intensity/wetness toward the preset
    const k = 1 - Math.exp(-dt / 6);
    this.intensity += (preset.rain - this.intensity) * k;
    this.wetness += (preset.wet - this.wetness) * k;
    this.gripMul = 1 - (1 - preset.grip) * Math.max(this.wetness, this.intensity * 0.8);

    // sky / fog / lights
    const night = this._isNight();
    const skyC = new THREE.Color(night ? 0x0a1424 : preset.sky);

    // environment-map mood follows time-of-day + rain (discrete swaps only —
    // PMREM maps are cached per mood in the engine)
    const t = this.timeOfDay;
    const envKind = night ? 'night'
      : ((t > 17.4 && t <= 19.5) || (t >= 5.5 && t < 7.2)) ? 'dusk'
      : this.intensity > 0.3 ? 'overcast'
      : 'day';
    if (envKind !== this._envKind) {
      this._envKind = envKind;
      this.engine.setEnvironment(envKind);
    }
    if (this.intensity > 0.2) skyC.lerp(new THREE.Color(0x4a545e), this.intensity * 0.5);
    scene.background = skyC;
    scene.fog.color.lerp(night ? new THREE.Color(0x0c1626) : new THREE.Color(preset.fog), k);
    scene.fog.near = 240 - this.intensity * 120;
    scene.fog.far = (night ? 700 : 1400) - this.intensity * 500;

    const sun = this.engine.sun;
    const hemi = this.engine.hemi;
    const targetSun = night ? 0.12 : preset.sun * (1 - this.intensity * 0.45);
    sun.intensity += (targetSun - sun.intensity) * k;
    hemi.intensity += ((night ? 0.3 : preset.hemi) - hemi.intensity) * k;
    sun.color.lerp(new THREE.Color(night ? 0x8aa4cc : preset.sunColor), k);

    // sun position from time of day (elevation arc, fixed azimuth)
    const ang = ((this.timeOfDay - 6) / 12) * Math.PI;   // 6h→0, 12h→π/2, 18h→π
    const elev = Math.sin(ang);
    const azim = 0.6;
    const dist = 400;
    sun.position.set(
      camera.position.x + Math.cos(azim) * dist * Math.max(0.15, Math.cos(elev * 0.5)) * 0.6,
      Math.max(30, elev * dist),
      camera.position.z + Math.sin(azim) * dist * 0.6
    );
    sun.target.position.copy(camera.position);

    // wet road look
    if (this.roadMat) {
      const w = this.wetness;
      this.roadMat.color.copy(this._dryColor).lerp(this._wetColor, w);
      this.roadMat.shininess = 4 + w * 70;
      this.roadMat.specular.setScalar(0.13 + w * 0.5);
      this.roadMat.needsUpdate = false;
    }

    // rain particles
    const raining = this.intensity > 0.06;
    if (this._rainPts) {
      this._rainPts.visible = raining;
      if (raining) {
        const pos = this._rainPts.geometry.attributes.position;
        const arr = pos.array;
        const n = Math.floor(this._rainData.vel.length * Math.min(1, 0.25 + this.intensity));
        const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
        for (let i = 0; i < n; i++) {
          let x = arr[i * 3], y = arr[i * 3 + 1], z = arr[i * 3 + 2];
          y -= this._rainData.vel[i] * dt * (0.6 + this.intensity * 0.7);
          x += dt * 2.2;   // slight wind
          // wrap into the camera box
          if (y < cy - 4) { y += 30; x = cx + (Math.random() - 0.5) * 70; z = cz + (Math.random() - 0.5) * 70; }
          if (x > cx + 35) x -= 70;
          if (z > cz + 35) z -= 70;
          if (z < cz - 35) z += 70;
          arr[i * 3] = x; arr[i * 3 + 1] = y; arr[i * 3 + 2] = z;
        }
        pos.needsUpdate = true;
        this._rainPts.geometry.setDrawRange(0, n);
        this._rainPts.material.opacity = 0.3 + this.intensity * 0.4;
      }
    }

    // spray behind the player
    if (this._spray && player) {
      const car = player.car;
      const spraying = this.wetness > 0.25 && car.speed > 9 && car.surface !== 'grass';
      this._spray.visible = spraying;
      if (spraying) {
        const d = this._sprayData;
        const pos = this._spray.geometry.attributes.position;
        const arr = pos.array;
        // emit 3 particles per frame from the rear axle
        const bx = player.renderPos.x - Math.sin(player.renderHeading) * 1.6;
        const bz = player.renderPos.z - Math.cos(player.renderHeading) * 1.6;
        for (let e = 0; e < 3; e++) {
          const i = d.next; d.next = (d.next + 1) % d.n;
          arr[i * 3] = bx + (Math.random() - 0.5) * 1.6;
          arr[i * 3 + 1] = 0.25;
          arr[i * 3 + 2] = bz + (Math.random() - 0.5) * 1.6;
          d.life[i] = 0.55 + Math.random() * 0.3;
          d.vx[i] = -Math.sin(player.renderHeading) * (2 + Math.random() * 3) + (Math.random() - 0.5) * 2;
          d.vy[i] = 1.5 + Math.random() * 2;
          d.vz[i] = -Math.cos(player.renderHeading) * (2 + Math.random() * 3) + (Math.random() - 0.5) * 2;
        }
        for (let i = 0; i < d.n; i++) {
          if (d.life[i] <= 0) { arr[i * 3 + 1] = -100; continue; }
          d.life[i] -= dt;
          arr[i * 3] += d.vx[i] * dt;
          arr[i * 3 + 1] += d.vy[i] * dt;
          arr[i * 3 + 2] += d.vz[i] * dt;
          d.vy[i] -= 4 * dt;
        }
        pos.needsUpdate = true;
        this._spray.material.opacity = 0.22 + this.wetness * 0.25;
      }
    }
  }

  _isNight() {
    const t = this.timeOfDay;
    return t < 5.5 || t > 19.5;
  }
}