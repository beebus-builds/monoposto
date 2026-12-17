// ============================================================
// Audio — fully synthesised with WebAudio (no asset files):
//  - V6-hybrid engine note reacting to RPM/throttle/gear
//  - up to 3 positional AI engine voices
//  - tyre squeal, wind, rain, crowd, collisions, pit crew
//  - UI blips, countdown beeps
// The AudioContext is created on the first user gesture.
// ============================================================

export class AudioSystem {
  constructor() {
    this.ctx = null;
    this.started = false;
    this.muted = false;
    this.volumes = { master: 0.8, engine: 0.85, sfx: 0.9, ambient: 0.7 };
    this._noiseBuf = null;
  }

  /** Call from a user gesture (click/keydown). */
  init() {
    if (this.started) { this._resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.started = true;
    const ctx = this.ctx = new AC();

    this.master = ctx.createGain();
    this.master.gain.value = this.volumes.master;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 6;
    this.master.connect(comp);
    comp.connect(ctx.destination);

    this.busEngine = ctx.createGain(); this.busEngine.gain.value = this.volumes.engine;
    this.busSfx = ctx.createGain(); this.busSfx.gain.value = this.volumes.sfx;
    this.busAmbient = ctx.createGain(); this.busAmbient.gain.value = this.volumes.ambient;
    this.busEngine.connect(this.master);
    this.busSfx.connect(this.master);
    this.busAmbient.connect(this.master);

    // shared white-noise buffer
    const len = ctx.sampleRate * 2;
    this._noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this._noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    this._buildPlayerEngine();
    this._buildAiEngines(3);
    this._buildLoops();
    this._resume();
  }

  _resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  setVolume(channel, v) {
    this.volumes[channel] = v;
    if (!this.ctx) return;
    const map = { master: this.master, engine: this.busEngine, sfx: this.busSfx, ambient: this.busAmbient };
    if (map[channel]) map[channel].gain.value = this.muted ? 0 : v;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : this.volumes.master;
    return this.muted;
  }

  _noiseSource(loop = true) {
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuf;
    src.loop = loop;
    return src;
  }

  // ---------- player engine voice ----------
  _buildPlayerEngine() {
    const ctx = this.ctx;
    const g = ctx.createGain(); g.gain.value = 0;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.Q.value = 0.8;

    const osc1 = ctx.createOscillator(); osc1.type = 'sawtooth'; osc1.frequency.value = 90;
    const osc2 = ctx.createOscillator(); osc2.type = 'square'; osc2.frequency.value = 45;
    const g2 = ctx.createGain(); g2.gain.value = 0.5;
    const noise = this._noiseSource();
    const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 300; nf.Q.value = 0.6;
    const ng = ctx.createGain(); ng.gain.value = 0.25;
    // turbo whistle
    const turbo = ctx.createOscillator(); turbo.type = 'sine'; turbo.frequency.value = 2400;
    const tg = ctx.createGain(); tg.gain.value = 0;

    osc1.connect(lp); osc2.connect(g2); g2.connect(lp);
    noise.connect(nf); nf.connect(ng); ng.connect(lp);
    lp.connect(g);
    turbo.connect(tg); tg.connect(g);
    g.connect(this.busEngine);
    osc1.start(); osc2.start(); noise.start(); turbo.start();

    this._pEng = { g, lp, osc1, osc2, ng, nf, turbo, tg };
  }

  // ---------- AI engine voices (cheap, positional-ish) ----------
  _buildAiEngines(n) {
    this._aiEng = [];
    for (let i = 0; i < n; i++) {
      const ctx = this.ctx;
      const g = ctx.createGain(); g.gain.value = 0;
      const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700;
      const osc = ctx.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = 80;
      const noise = this._noiseSource();
      const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 250; nf.Q.value = 0.5;
      const ng = ctx.createGain(); ng.gain.value = 0.3;
      osc.connect(lp); noise.connect(nf); nf.connect(ng); ng.connect(lp);
      lp.connect(g);
      if (pan) { g.connect(pan); pan.connect(this.busEngine); } else g.connect(this.busEngine);
      osc.start(); noise.start();
      this._aiEng.push({ g, lp, osc, ng, nf, pan });
    }
  }

  // ---------- ambient loops ----------
  _buildLoops() {
    const ctx = this.ctx;
    // wind
    this._wind = this._loopVoice({ type: 'lowpass', freq: 500, q: 0.4 }, 0);
    // rain
    this._rain = this._loopVoice({ type: 'highpass', freq: 600, q: 0.5 }, 0);
    // crowd
    this._crowd = this._loopVoice({ type: 'bandpass', freq: 480, q: 0.7 }, 0);
    // tyre squeal (player)
    this._squeal = this._loopVoice({ type: 'bandpass', freq: 950, q: 2.2 }, 0);
  }

  _loopVoice(filterSpec, gain0) {
    const ctx = this.ctx;
    const src = this._noiseSource();
    const f = ctx.createBiquadFilter();
    f.type = filterSpec.type; f.frequency.value = filterSpec.freq; f.Q.value = filterSpec.q;
    const g = ctx.createGain(); g.gain.value = gain0;
    src.connect(f); f.connect(g); g.connect(this.busAmbient);
    src.start();
    return { src, f, g };
  }

  // ---------- per-frame update ----------
  /**
   * @param s { rpm, maxRpm, throttle, speed, slipRear, slipFront, brakeOut,
   *           justShifted, surface, wet, rainIntensity, crowdDist,
   *           aiCars: [{rpm, throttle, speed, dist, panX}], active }
   */
  update(s) {
    if (!this.started || !this._pEng) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const T = 0.03;   // smoothing time constant

    // --- player engine
    const e = this._pEng;
    const rpmN = Math.min(1, s.rpm / (s.maxRpm || 13200));
    const f0 = 55 + rpmN * 300;
    e.osc1.frequency.setTargetAtTime(f0, now, T);
    e.osc2.frequency.setTargetAtTime(f0 * 0.5, now, T);
    e.lp.frequency.setTargetAtTime(500 + rpmN * 2600 + s.throttle * 900, now, T);
    e.nf.frequency.setTargetAtTime(200 + rpmN * 500, now, T);
    const vol = s.active ? (0.05 + s.throttle * 0.22 + rpmN * 0.12) : 0;
    e.g.gain.setTargetAtTime(this.muted ? 0 : vol, now, T);
    e.turbo.frequency.setTargetAtTime(1800 + rpmN * 2600, now, T);
    e.tg.gain.setTargetAtTime(s.active ? rpmN * s.throttle * 0.035 : 0, now, T);
    if (s.justShifted) {
      e.g.gain.setTargetAtTime(vol * 0.35, now, 0.01);
      e.g.gain.setTargetAtTime(vol, now + 0.07, 0.05);
    }

    // --- AI engines (nearest 3)
    const ai = s.aiCars || [];
    for (let i = 0; i < this._aiEng.length; i++) {
      const v = this._aiEng[i];
      const c = ai[i];
      if (!c || !s.active) { v.g.gain.setTargetAtTime(0, now, 0.1); continue; }
      const near = Math.max(0, 1 - c.dist / 70);
      const rpmNF = Math.min(1, c.rpm / 13200);
      v.osc.frequency.setTargetAtTime(50 + rpmNF * 260, now, 0.06);
      v.lp.frequency.setTargetAtTime(400 + rpmNF * 1600, now, 0.06);
      v.g.gain.setTargetAtTime(near * near * (0.04 + c.throttle * 0.1), now, 0.08);
      if (v.pan) v.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, c.panX)), now, 0.1);
    }

    // --- loops
    const speedN = Math.min(1, s.speed / 90);
    this._wind.g.gain.setTargetAtTime(s.active ? speedN * speedN * 0.16 : 0, now, 0.15);
    this._wind.f.frequency.setTargetAtTime(300 + speedN * 900, now, 0.2);
    this._rain.g.gain.setTargetAtTime((s.rainIntensity || 0) * 0.2, now, 0.3);
    const crowdG = s.crowdDist != null ? Math.max(0, 1 - s.crowdDist / 140) : 0;
    this._crowd.g.gain.setTargetAtTime(s.active ? crowdG * (0.05 + speedN * 0.05) : 0.01, now, 0.4);
    const slip = Math.max(s.slipRear || 0, (s.slipFront || 0) * 0.7);
    const squealVol = s.active && s.surface !== 'grass' ? Math.min(0.22, slip * speedN * 0.3 + (s.brakeOut > 0.5 && s.speed > 20 ? 0.03 : 0)) : 0;
    this._squeal.g.gain.setTargetAtTime(squealVol, now, 0.06);
    this._squeal.f.frequency.setTargetAtTime(800 + slip * 500, now, 0.1);
  }

  // ---------- one-shots ----------
  collision(strength = 0.5) {
    if (!this.started || this.muted) return;
    const ctx = this.ctx, now = ctx.currentTime;
    const noise = this._noiseSource(false);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900 + strength * 1500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.min(0.5, 0.12 + strength * 0.4), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18 + strength * 0.2);
    noise.connect(f); f.connect(g); g.connect(this.busSfx);
    noise.start(now); noise.stop(now + 0.4);
    // thud
    const osc = ctx.createOscillator(); osc.type = 'sine';
    osc.frequency.setValueAtTime(130, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.16);
    const og = ctx.createGain();
    og.gain.setValueAtTime(Math.min(0.4, strength * 0.4), now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(og); og.connect(this.busSfx);
    osc.start(now); osc.stop(now + 0.3);
  }

  kerb() {
    if (!this.started || this.muted) return;
    const ctx = this.ctx, now = ctx.currentTime;
    const noise = this._noiseSource(false);
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 220; f.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.1, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    noise.connect(f); f.connect(g); g.connect(this.busSfx);
    noise.start(now); noise.stop(now + 0.12);
  }

  beep(freq = 440, dur = 0.12, vol = 0.16) {
    if (!this.started || this.muted) return;
    const ctx = this.ctx, now = ctx.currentTime;
    const osc = ctx.createOscillator(); osc.type = 'square'; osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g); g.connect(this.busSfx);
    osc.start(now); osc.stop(now + dur + 0.02);
  }

  uiClick() { this.beep(660, 0.05, 0.08); }
  uiBack() { this.beep(330, 0.07, 0.08); }
  countdown(n) { this.beep(n > 0 ? 440 : 880, n > 0 ? 0.14 : 0.4, 0.2); }
  pitCrew() {
    if (!this.started || this.muted) return;
    const ctx = this.ctx, now = ctx.currentTime;
    const noise = this._noiseSource(false);
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1600; f.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.12, now + 0.08);
    g.gain.linearRampToValueAtTime(0.001, now + 0.9);
    noise.connect(f); f.connect(g); g.connect(this.busSfx);
    noise.start(now); noise.stop(now + 1);
  }
}