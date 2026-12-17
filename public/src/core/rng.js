// Deterministic RNG utilities — seeded, serialisable, no Math.random
// in anything that must agree between clients (AI sim, race setup).

export function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeRng(seed) {
  return mulberry32(typeof seed === 'string' ? hashString(seed) : (seed | 0));
}

/** Random seed string for a race (used by multiplayer AI fill). */
export function raceSeedString() {
  return Math.random().toString(36).slice(2, 10);
}