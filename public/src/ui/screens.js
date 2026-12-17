// ============================================================
// Screens — menu navigation, quick-race setup, career, garage
// and settings bindings. Pure DOM; the Game object wires the
// actual flow through the callbacks set on `this.actions`.
// ============================================================

const $ = (id) => document.getElementById(id);

export class Screens {
  constructor(game) {
    this.game = game;
    this.current = 'loading';
    this.actions = {};          // filled by game: startQuick, startCareerRace, ...
    this.setup = {
      trackId: null,
      laps: 5,
      aiCount: 19,
      difficulty: 'pro',
      startFrom: 'pole',
      weather: 'clear',
      timeOfDay: 'day',
      qualifying: false,
    };
    this.mpSetup = { laps: 5, aiFill: 0, weather: 'clear', trackId: null };
  }

  show(name) {
    for (const el of document.querySelectorAll('.screen')) el.classList.add('hidden');
    const el = $('scr-' + name);
    if (el) el.classList.remove('hidden');
    this.current = name;
  }

  toast(text, kind = 'info', ms = 3200) {
    const box = $('toasts');
    const t = document.createElement('div');
    t.className = 'toast';
    if (kind === 'warn') t.style.borderLeftColor = 'var(--gold)';
    if (kind === 'good') t.style.borderLeftColor = 'var(--green)';
    t.textContent = text;
    box.appendChild(t);
    setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity .4s'; }, ms);
    setTimeout(() => t.remove(), ms + 500);
  }

  // ------------------------------------------------------------
  bind() {
    const g = this.game;

    // back buttons
    for (const btn of document.querySelectorAll('.btn.back')) {
      btn.addEventListener('click', () => {
        g.audio.uiBack();
        this.show(btn.dataset.back);
        if (btn.dataset.back === 'main') g.onScreenLeave();
      });
    }

    // main menu
    $('btnQuick').addEventListener('click', () => { g.audio.uiClick(); this.openQuick(); });
    $('btnCareer').addEventListener('click', () => { g.audio.uiClick(); this.openCareer(); });
    $('btnMulti').addEventListener('click', () => { g.audio.uiClick(); this.openMultiplayer(); });
    $('btnGarage').addEventListener('click', () => { g.audio.uiClick(); g.openGarage(); });
    $('btnSettings').addEventListener('click', () => { g.audio.uiClick(); this.show('settings'); });
    $('btnCredits').addEventListener('click', () => { g.audio.uiClick(); this.show('credits'); });

    // quick setup chips
    this.bindChips('lapsChips', (v) => { this.setup.laps = +v; });
    this.bindChips('aiChips', (v) => { this.setup.aiCount = +v; });
    this.bindChips('diffChips', (v) => { this.setup.difficulty = v; });
    this.bindChips('gridChips', (v) => { this.setup.startFrom = v; });
    this.bindChips('weatherChips', (v) => { this.setup.weather = v; });
    this.bindChips('todChips', (v) => { this.setup.timeOfDay = v; });
    $('qualCheck').addEventListener('change', (e) => { this.setup.qualifying = e.target.checked; });

    $('btnStartQuick').addEventListener('click', () => {
      g.audio.uiClick();
      this.actions.startQuick?.({ ...this.setup });
    });
    $('btnPractice')?.addEventListener('click', () => {
      g.audio.uiClick();
      this.actions.startPractice?.({ ...this.setup });
    });

    // career
    $('btnNewCareer').addEventListener('click', () => { g.audio.uiClick(); this.actions.newCareer?.(); });
    $('btnNextCareer').addEventListener('click', () => { g.audio.uiClick(); this.actions.careerNext?.(); });

    // multiplayer
    $('btnCreateRoom').addEventListener('click', () => {
      g.audio.uiClick();
      const name = $('mpName').value.trim() || $('nameInput').value.trim() || 'Player';
      g.mpCreate(name);
    });
    $('btnJoinRoom').addEventListener('click', () => {
      g.audio.uiClick();
      const name = $('mpName').value.trim() || $('nameInput').value.trim() || 'Player';
      const code = $('mpCode').value.trim().toUpperCase();
      if (code.length !== 4) { $('mpError').textContent = 'Enter the 4-letter room code.'; return; }
      g.mpJoin(code, name);
    });
    $('mpCode').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btnJoinRoom').click(); });
    $('mpName').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btnCreateRoom').click(); });
    $('btnLeaveRoom').addEventListener('click', () => { g.mpLeave(); this.show('mp'); });
    $('btnStartMP').addEventListener('click', () => { g.audio.uiClick(); g.mpStart(); });

    this.bindChips('mpLapChips', (v) => { this.mpSetup.laps = +v; g.mpSendConfig({ laps: +v }); });
    this.bindChips('mpAiChips', (v) => { this.mpSetup.aiFill = +v; g.mpSendConfig({ aiFill: +v }); });
    this.bindChips('mpWeatherChips', (v) => { this.mpSetup.weather = v; g.mpSendConfig({ weather: v }); });

    // settings
    this.bindChips('gfxChips', (v) => { g.applyGraphics(v); });
    $('volMaster').addEventListener('input', (e) => g.audio.setVolume('master', +e.target.value));
    $('volEngine').addEventListener('input', (e) => g.audio.setVolume('engine', +e.target.value));
    $('volAmbient').addEventListener('input', (e) => g.audio.setVolume('ambient', +e.target.value));
    $('asmTC').addEventListener('change', (e) => g.updateAssist('tc', e.target.checked));
    $('asmABS').addEventListener('change', (e) => g.updateAssist('abs', e.target.checked));
    $('asmStab').addEventListener('change', (e) => g.updateAssist('stability', e.target.checked));
    $('asmPit').addEventListener('change', (e) => g.updateSetting('pitAssist', e.target.checked));
    $('chkShake').addEventListener('change', (e) => g.updateSetting('shake', e.target.checked));

    // results
    $('btnResultsMenu').addEventListener('click', () => { g.audio.uiClick(); g.quitToMenu(); });
    $('btnResultsAgain').addEventListener('click', () => { g.audio.uiClick(); g.resultsAgain(); });
    $('btnResultsNext').addEventListener('click', () => { g.audio.uiClick(); g.resultsNext(); });

    // pause
    $('btnResume').addEventListener('click', () => { g.audio.uiClick(); g.setPaused(false); });
    $('btnRestart').addEventListener('click', () => { g.audio.uiClick(); g.restartSession(); });
    $('btnPauseSettings').addEventListener('click', () => { g.audio.uiClick(); this.show('settings'); this._pauseBack = true; });
    $('btnQuit').addEventListener('click', () => { g.audio.uiClick(); g.quitToMenu(); });

    // disconnect
    $('btnReconnect').addEventListener('click', () => { g.mpReconnect(); });
    $('btnDisconnMenu').addEventListener('click', () => g.quitToMenu());

    // name input persists
    $('nameInput').addEventListener('change', (e) => g.updateSetting('playerName', e.target.value.trim()));
  }

  bindChips(groupId, onChange) {
    const group = $(groupId);
    if (!group) return;
    for (const chip of group.querySelectorAll('.chip')) {
      chip.addEventListener('click', () => {
        for (const c of group.querySelectorAll('.chip')) c.classList.remove('sel');
        chip.classList.add('sel');
        this.game.audio.uiClick();
        onChange(chip.dataset.v);
      });
    }
  }

  setChips(groupId, value) {
    const group = $(groupId);
    if (!group) return;
    for (const c of group.querySelectorAll('.chip')) {
      c.classList.toggle('sel', c.dataset.v === String(value));
    }
  }

  // ------------------------------------------------------------
  openQuick() {
    this.buildTrackGrid('trackGrid', this.setup.trackId, (id) => { this.setup.trackId = id; });
    this.setChips('lapsChips', this.setup.laps);
    this.setChips('aiChips', this.setup.aiCount);
    this.setChips('diffChips', this.setup.difficulty);
    this.setChips('gridChips', this.setup.startFrom);
    this.show('quick');
  }

  buildTrackGrid(containerId, selectedId, onSelect) {
    const box = $(containerId);
    if (!box) return;
    box.innerHTML = '';
    for (const tr of this.game.TRACKS) {
      const b = document.createElement('button');
      b.className = 'trackCard' + (tr.id === selectedId ? ' sel' : '');
      b.innerHTML = `<span class="tFlag">${tr.flag || '🏁'}</span><span class="tGp">${tr.gp || tr.name}</span>` +
        `<span class="tMeta">${tr.name} · ${tr.lengthM ? (tr.lengthM / 1000).toFixed(2) + ' km' : ''}</span>`;
      b.addEventListener('click', () => {
        this.game.audio.uiClick();
        onSelect(tr.id);
        for (const c of box.querySelectorAll('.trackCard')) c.classList.remove('sel');
        b.classList.add('sel');
      });
      box.appendChild(b);
    }
  }

  openMultiplayer() {
    $('mpConnect').classList.remove('hidden');
    $('mpLobby').classList.add('hidden');
    $('mpName').value = this.game.settings.playerName || '';
    $('mpError').textContent = '';
    this.show('mp');
  }

  showMPLobby() {
    $('mpConnect').classList.add('hidden');
    $('mpLobby').classList.remove('hidden');
    this.buildTrackGrid('mpTrackGrid', this.game.net.config.trackId, (id) => {
      this.game.mpSendConfig({ trackId: id });
    });
    this.show('mp');
  }

  renderLobby() {
    const net = this.game.net;
    $('roomCode').textContent = net.code || '----';
    const list = $('playerList');
    list.innerHTML = '';
    for (const p of net.players) {
      const li = document.createElement('li');
      li.innerHTML = `<span class="dot" style="background:${p.color}"></span>` +
        `<span>${escapeHtml(p.name)}${p.id === net.myId ? ' (you)' : ''}</span>` +
        (p.id === net.hostId ? '<span class="host">HOST</span>' : '');
      list.appendChild(li);
    }
    const isHost = net.myId === net.hostId;
    $('btnStartMP').classList.toggle('hidden', !isHost);
    $('mpWaiting').classList.toggle('hidden', isHost);
    // host-only editing of config chips
    for (const gid of ['mpLapChips', 'mpAiChips', 'mpWeatherChips']) {
      const grp = $(gid);
      if (grp) grp.style.pointerEvents = isHost ? 'auto' : 'none';
      if (grp) grp.style.opacity = isHost ? '1' : '0.55';
    }
    // sync chip selections from server config
    this.setChips('mpLapChips', net.config.laps);
    this.setChips('mpAiChips', net.config.aiFill);
    this.setChips('mpWeatherChips', net.config.weather);
    this.mpSetup = { ...net.config };
    // refresh track grid selection
    const box = $('mpTrackGrid');
    if (box) {
      for (const c of box.querySelectorAll('.trackCard')) {
        c.style.pointerEvents = isHost ? 'auto' : 'none';
        c.style.opacity = isHost ? '1' : '0.75';
      }
      const sel = box.querySelector('.trackCard.sel');
      if (sel && net.config.trackId) {
        for (const c of box.querySelectorAll('.trackCard')) c.classList.remove('sel');
        const match = [...box.querySelectorAll('.trackCard')].find(c =>
          c.textContent.includes(this.game.TRACKS.find(t => t.id === net.config.trackId)?.gp || '###'));
        if (match) match.classList.add('sel');
      }
    }
  }

  // ------------------------------------------------------------
  renderCareer(career) {
    const body = $('careerBody');
    if (!career) {
      body.innerHTML = '<p class="dim">No season in progress. Start a new season to race four grands prix and fight for the title.</p>';
      $('btnNextCareer').classList.add('hidden');
      return;
    }
    const gps = career.gpIds;
    let html = '<div class="careerGrid">';
    gps.forEach((id, i) => {
      const tr = this.game.TRACKS.find(t => t.id === id);
      const res = career.results[i];
      html += `<div class="careerGP${res ? ' done' : ''}">
        <span class="tFlag">${tr?.flag || '🏁'}</span> <b>${tr?.gp || id}</b><br/>
        ${res ? `<span class="cRes">P${res.pos}</span> <span class="dim">+${res.points} pts</span>`
              : (i === career.index ? '<span class="dim">NEXT UP</span>' : '<span class="dim">—</span>')}
      </div>`;
    });
    html += '</div>';
    // standings
    const rows = Object.entries(career.standings)
      .sort((a, b) => b[1] - a[1]).slice(0, 8);
    html += '<h3 class="sectTitle">CHAMPIONSHIP</h3><table class="standingsTable"><tr><th>#</th><th>Driver</th><th>Pts</th></tr>';
    rows.forEach(([name, pts], i) => {
      html += `<tr class="${name === 'YOU' ? 'me' : ''}"><td>${i + 1}</td><td>${escapeHtml(name)}</td><td>${pts}</td></tr>`;
    });
    html += '</table>';
    body.innerHTML = html;
    const done = career.index >= gps.length;
    $('btnNextCareer').classList.toggle('hidden', done);
    if (done) {
      const champ = rows[0]?.[0] === 'YOU' ? '🏆 YOU ARE CHAMPION!' : `Season over — ${escapeHtml(rows[0]?.[0] || '?')} is champion.`;
      this.toast(champ, 'good', 6000);
    }
  }

  // ------------------------------------------------------------
  syncSettingsForm(settings) {
    this.setChips('gfxChips', settings.graphics);
    $('volMaster').value = settings.masterVolume;
    $('volEngine').value = settings.engineVolume;
    $('volAmbient').value = settings.ambientVolume;
    $('asmTC').checked = settings.assists.tc;
    $('asmABS').checked = settings.assists.abs;
    $('asmStab').checked = settings.assists.stability;
    $('asmPit').checked = settings.pitAssist;
    $('chkShake').checked = settings.shake;
    $('nameInput').value = settings.playerName || '';
    $('mpName').value = settings.playerName || '';
  }

  // garage
  renderGarage(state, carTemplates) {
    const sw = $('teamSwatches');
    sw.innerHTML = '';
    for (const t of TEAM_COLORS) {
      const b = document.createElement('button');
      b.className = 'swatch' + (t.color === state.color ? ' sel' : '');
      b.style.background = t.color;
      b.title = t.name;
      b.addEventListener('click', () => {
        this.game.audio.uiClick();
        state.color = t.color; state.accent = t.accent;
        this.game.saveLivery(state);
        this.renderGarage(state, carTemplates);
        this.game.refreshGarageCar();
      });
      sw.appendChild(b);
    }
    $('numValue').textContent = state.number;
    $('numMinus').onclick = () => { state.number = Math.max(1, state.number - 1); $('numValue').textContent = state.number; this.game.saveLivery(state); this.game.refreshGarageCar(); };
    $('numPlus').onclick = () => { state.number = Math.min(99, state.number + 1); $('numValue').textContent = state.number; this.game.saveLivery(state); this.game.refreshGarageCar(); };

    const ml = $('modelList');
    ml.innerHTML = '';
    for (const t of carTemplates) {
      const b = document.createElement('button');
      b.className = 'btn modelBtn' + (t.id === state.modelId ? ' sel' : '');
      b.textContent = t.name + (t.hasNamedWheels ? '' : ' (fallback wheels)');
      b.addEventListener('click', () => {
        this.game.audio.uiClick();
        state.modelId = t.id;
        this.game.saveLivery(state);
        this.renderGarage(state, carTemplates);
        this.game.refreshGarageCar();
      });
      ml.appendChild(b);
    }
  }
}

export const TEAM_COLORS = [
  { name: 'Scarlet', color: '#e10600', accent: '#141414' },
  { name: 'Azure', color: '#00a2ff', accent: '#f2f6fa' },
  { name: 'Papaya', color: '#ff7a00', accent: '#26221e' },
  { name: 'Mint', color: '#00d97e', accent: '#0b3d2e' },
  { name: 'Violet', color: '#b967ff', accent: '#f2f2f2' },
  { name: 'Ice', color: '#00e5ff', accent: '#16324a' },
  { name: 'Rosso', color: '#d10a3e', accent: '#ffcc00' },
  { name: 'Lime', color: '#8bcc2b', accent: '#20242a' },
  { name: 'Solar', color: '#ffcc00', accent: '#1a1a2e' },
  { name: 'Orchid', color: '#ff4fa3', accent: '#e8e8e8' },
  { name: 'Midnight', color: '#2a3550', accent: '#c0c8d8' },
  { name: 'Pearl', color: '#e8e8e8', accent: '#c00000' },
];

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}