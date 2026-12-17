// ============================================================
// Persistent settings (localStorage) + career save.
// ============================================================

const KEY = 'monoposto.settings.v1';
const CAREER_KEY = 'monoposto.career.v1';

export const DEFAULTS = {
  playerName: '',
  graphics: 'high',            // low | medium | high | ultra
  masterVolume: 0.8,
  engineVolume: 0.85,
  ambientVolume: 0.7,
  assists: { tc: true, abs: true, stability: true },
  pitAssist: true,
  difficulty: 'pro',           // rookie | pro | legend
  laps: 5,
  aiCount: 19,
  startFrom: 'pole',           // pole | mid | back
  weather: 'auto',             // auto | clear | cloudy | lightRain | heavyRain
  timeOfDay: 'day',            // day | dusk | night
  carModel: null,              // null = first available
  teamColor: '#e10600',
  teamAccent: '#f2f2f2',
  carNumber: 27,
  shake: true,
};

export function loadSettings() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed = JSON.parse(raw);
    return { ...DEFAULTS, ...parsed, assists: { ...DEFAULTS.assists, ...(parsed.assists || {}) } };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ }
}

// ------------------------------------------------------------
// Career save: { season: [ {gpId, result:{pos, points}, dnq?} ], standings: {...}, seasonIndex }
// ------------------------------------------------------------
export function loadCareer() {
  try {
    const raw = localStorage.getItem(CAREER_KEY);
    if (raw) return JSON.parse(raw);
  } catch { /* ignore */ }
  return null;
}

export function saveCareer(c) {
  try { localStorage.setItem(CAREER_KEY, JSON.stringify(c)); } catch { /* ignore */ }
}

export function newCareer(gpIds) {
  return {
    gpIds,
    index: 0,
    results: gpIds.map(() => null),
    standings: {},   // driverKey → points (player key = 'YOU')
    started: Date.now(),
  };
}