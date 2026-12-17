// ============================================================
// Race HUD — timing tower, lap/sector timing, speed/gear/RPM
// with shift lights, tyre widget, damage, minimap, flags and
// centre messages. DOM updated at ~15 Hz (cheap diffs only).
// ============================================================

const $ = (id) => document.getElementById(id);

export class Hud {
  constructor(game) {
    this.game = game;
    this.root = $('hud');
    this._lastUpdate = 0;
    this._lastTower = '';
    this.messages = [];
    this.flagState = null;
    this.minimapCtx = $('hudMinimap').getContext('2d');
    this._minimapPts = null;
  }

  show() { this.root.classList.remove('hidden'); }
  hide() {
    this.root.classList.add('hidden');
    $('hudFlagBanner').classList.add('hidden');
    $('hudCountdown').classList.add('hidden');
  }

  /**
   * @param dt seconds since last call
   * @param session RaceSession (or null in attract mode)
   */
  update(dt, session) {
    if (!session || !session.player) return;
    const now = performance.now();
    if (now - this._lastUpdate < 66) return;   // ~15 Hz
    this._lastUpdate = now;

    const p = session.player;
    const car = p.car;
    const hud = session.hudState();

    // --- top bar
    $('hudPos').textContent = hud.position === '-' ? 'P–' : `P${hud.position}`;
    $('hudLap').textContent = session.mode === 'practice'
      ? 'PRACTICE'
      : `LAP ${Math.min(hud.lap, hud.totalLaps)}/${hud.totalLaps}`;
    $('hudTrack').textContent = `${session.track.data.flag || ''} ${session.track.data.name}`;
    $('hudTime').textContent = fmtTime(session.raceTime);

    // --- drive widget
    $('hudSpeed').innerHTML = `${Math.round(Math.abs(car.forwardSpeed) * 3.6)}<small>km/h</small>`;
    $('hudGear').textContent = car.gear === -1 ? 'R' : (car.speed < 0.5 && car.throttleOut < 0.05 ? 'N' : String(car.gear));
    const rpmN = Math.min(1, car.rpm / 13200);
    $('hudRpmFill').style.width = (rpmN * 100).toFixed(1) + '%';
    // shift lights: 5 segments, light up with rpm, all flash on shift
    const lights = $('hudShiftLights');
    const seg = Math.floor(rpmN * 5.4);
    const flash = car.justShifted !== 0 && (now % 200 < 100);
    let html = '';
    for (let i = 0; i < 5; i++) {
      const on = flash ? 'on3' : i < seg ? (i < 2 ? 'on1' : i < 4 ? 'on2' : 'on3') : '';
      html += `<i class="${on}"></i>`;
    }
    lights.innerHTML = html;

    // --- tyres (wear bars + compound colour border)
    this.updateTyres(car);

    // --- damage
    $('hudDamageFill').style.width = (car.damage * 100).toFixed(0) + '%';

    // --- compound indicator
    $('hudCompound').textContent = compoundLabel(car.compound);

    // --- DRS lamp: dim while the zone is live, bright green while open
    const drsEl = $('hudDrs');
    if (drsEl) {
      const live = !!car.drsAvailable;
      drsEl.classList.toggle('hidden', !live && !car.drsOpen);
      drsEl.classList.toggle('open', !!car.drsOpen);
      drsEl.textContent = car.drsOpen ? 'DRS OPEN' : 'DRS';
    }

    // --- pit strip
    const nearPit = session.mode === 'race' &&
      (session.pitRequest || session.playerPit.mode !== 'none' ||
       (session._playerIdx != null &&
        (session.track.pit.entryIdx - session._playerIdx + session.track.N) % session.track.N < 60));
    $('hudPit').classList.toggle('hidden', !nearPit);
    if (nearPit) {
      $('hudPitText').textContent = session.playerPit.mode !== 'none'
        ? pitModeText(session.playerPit.mode)
        : session.pitRequest ? 'PIT QUEUED — entering lane…' : 'PIT — press P to box · 1/2/3/4 = compound';
    }

    // --- timing panel
    const tp = $('hudTiming');
    tp.classList.remove('hidden');
    $('hudLastLap').textContent = p.lastLap ? fmtLap(p.lastLap) : '—:——.———';
    const s = p.sectorTimes;
    $('hudSector').textContent = (s[0] || s[1])
      ? `S1 ${s[0] ? fmtLap(s[0]) : '—'}  S2 ${s[1] ? fmtLap(s[1]) : '—'}`
      : '';
    $('hudBest').textContent = session.fastestLap.entity
      ? `FL ${fmtLap(session.fastestLap.time)} · ${session.fastestLap.entity.name}`
      : (p.bestLap ? `BEST ${fmtLap(p.bestLap)}` : '');

    // --- tower
    this.updateTower(hud.standings, session);

    // --- minimap
    this.drawMinimap(session);
  }

  updateTyres(car) {
    const compoundColor = {
      soft: '#ff2d2d', medium: '#ffcc00', hard: '#e8e8e8', wet: '#2d7bff',
    }[car.compound] || '#ffcc00';
    for (const [id, tire] of [['tyreFL', car.tires.front], ['tyreFR', car.tires.front],
      ['tyreRL', car.tires.rear], ['tyreRR', car.tires.rear]]) {
      const el = $(id);
      el.style.borderColor = compoundColor;
      // inner wear overlay: white = fresh, fades as wear grows; temp tint
      let inner = el.querySelector('i');
      if (!inner) { inner = document.createElement('i'); el.appendChild(inner); }
      const wear = tire.wear;
      const heat = Math.min(1, Math.max(0, (tire.temp - 60) / 70));
      const r = Math.round(40 + heat * 160);
      const gg = Math.round(46 + (1 - heat) * 40 - wear * 20);
      const b = Math.round(56 - heat * 20);
      inner.style.background = `rgb(${r},${Math.max(20, gg)},${Math.max(20, b)})`;
      inner.style.opacity = String(0.5 + wear * 0.5);
    }
  }

  updateTower(rows, session) {
    const key = rows.map(r => r.id + (r.gap || '') + (r.finished ? 'f' : '') + (r.penalty ? 'p' : '')).join('|');
    if (key === this._lastTower) return;
    this._lastTower = key;
    const tower = $('hudTower');
    let html = '';
    rows.slice(0, 12).forEach((r, i) => {
      html += `<div class="row${r.isPlayer ? ' me' : ''}">
        <span class="pos">${i + 1}</span>
        <span class="bar" style="background:${r.color}"></span>
        <span class="nm">${escapeHtml(r.name)}${r.penalty ? ` <span class="pen">+${Math.round(r.penalty)}s</span>` : ''}</span>
        <span class="gp">${r.finished ? '🏁' : (i === 0 ? 'LED' : r.gap)}</span>
      </div>`;
    });
    tower.innerHTML = html;
  }

  drawMinimap(session) {
    const ctx = this.minimapCtx;
    const W = 180, H = 180;
    ctx.clearRect(0, 0, W, H);
    const mm = session.track.minimap;
    if (!this._minimapPts || this._mmTrack !== session.track) {
      this._minimapPts = mm;
      this._mmTrack = session.track;
    }
    const scale = Math.min(W, H) * 0.82;
    const ox = W / 2, oy = H / 2;
    const toXY = (p) => [ox + p.x * scale, oy + p.z * scale];

    // track outline
    ctx.beginPath();
    const pts = this._minimapPts.points;
    pts.forEach((p, i) => {
      const [x, y] = toXY(p);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.strokeStyle = 'rgba(200, 214, 228, 0.75)';
    ctx.lineWidth = 3.5;
    ctx.stroke();

    // pit lane
    ctx.beginPath();
    this._minimapPts.pit.forEach((p, i) => {
      const [x, y] = toXY(p);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = 'rgba(255, 204, 0, 0.4)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // start line
    const sp = session.track.points[0];
    const [sx, sy] = toXY({ x: (sp.x - mm.cx) * mm.scale, z: (sp.z - mm.cz) * mm.scale });
    ctx.fillStyle = '#fff';
    ctx.fillRect(sx - 2, sy - 2, 4, 4);

    // cars
    for (const ent of session.entities) {
      if (ent.isNetGhost) continue;
      const x = (ent.car.x - mm.cx) * mm.scale;
      const z = (ent.car.z - mm.cz) * mm.scale;
      const [px, py] = toXY({ x, z });
      ctx.beginPath();
      ctx.arc(px, py, ent.isPlayer ? 4.2 : 3, 0, Math.PI * 2);
      ctx.fillStyle = ent.isPlayer ? '#ffffff' : ent.color;
      ctx.fill();
      if (ent.isPlayer) {
        ctx.strokeStyle = '#e10600';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
  }

  // ------------------------------------------------------------
  // Events
  // ------------------------------------------------------------
  countdown(lights) {
    const el = $('hudCountdown');
    el.classList.remove('hidden');
    if (lights > 0) {
      el.textContent = '';
      // render F1 light panel
      let html = '<div class="lightsPanel">';
      for (let i = 0; i < 5; i++) {
        html += `<span class="light ${i < lights ? 'on' : ''}"></span>`;
      }
      html += '</div>';
      el.innerHTML = html;
    }
  }

  go() {
    const el = $('hudCountdown');
    el.innerHTML = 'GO!';
    setTimeout(() => el.classList.add('hidden'), 900);
  }

  flagBanner(kind) {
    const el = $('hudFlagBanner');
    if (!kind || kind === 'clear') {
      el.classList.add('hidden');
      this.flagState = null;
      return;
    }
    const labels = { yellow: 'YELLOW FLAG', sc: 'SAFETY CAR', blue: 'BLUE FLAG', green: 'GREEN', checkered: '' };
    el.className = kind;
    el.id = 'hudFlagBanner';
    el.classList.remove('hidden');
    el.textContent = labels[kind] || '';
    this.flagState = kind;
    if (kind === 'checkered') setTimeout(() => el.classList.add('hidden'), 5000);
  }

  message(text, kind = 'info') {
    const box = $('hudMessages');
    const el = document.createElement('div');
    el.className = 'hudMsg ' + kind;
    el.textContent = text;
    box.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .4s'; }, 2600);
    setTimeout(() => el.remove(), 3100);
    // cap the feed
    while (box.children.length > 4) box.removeChild(box.firstChild);
  }

  setFlagsPips(flags, blue) {
    const box = $('hudFlags');
    let html = '';
    if (flags.sc) html += '<span class="flagPip" style="background:#ffcc00"></span>';
    else if (flags.yellowFrom != null) html += '<span class="flagPip" style="background:#ffcc00"></span><span class="flagPip" style="background:#141414"></span>';
    if (blue) html += '<span class="flagPip" style="background:#00a2ff"></span>';
    box.innerHTML = html;
  }
}

// ------------------------------------------------------------
function fmtTime(t) {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

function fmtLap(t) {
  if (t == null || !Number.isFinite(t)) return '—:——.———';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(3)}`;
}

function compoundLabel(c) {
  return { soft: 'SOFT', medium: 'MEDIUM', hard: 'HARD', wet: 'WET' }[c] || c.toUpperCase();
}

function pitModeText(mode) {
  return { inlane: 'PIT LANE — limiter active', stopped: 'SERVICING…', exiting: 'PIT EXIT — merge left' }[mode] || '';
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}