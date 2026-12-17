// Fictional teams & drivers for the AI grid (20-car fields).
// Names/brands are invented — no real-team likeness.

export const TEAMS = [
  { id: 'scarlet',    name: 'Scarlet Racing',        color: '#e10600', accent: '#141414' },
  { id: 'azure',      name: 'Azure Grand Prix',      color: '#00a2ff', accent: '#f2f6fa' },
  { id: 'vulcan',     name: 'Vulcan Formula',        color: '#ff7a00', accent: '#26221e' },
  { id: 'tempest',    name: 'Tempest F1',            color: '#00d97e', accent: '#0b3d2e' },
  { id: 'meridian',   name: 'Meridian GP',           color: '#b967ff', accent: '#f2f2f2' },
  { id: 'aurora',     name: 'Aurora Racing',         color: '#00e5ff', accent: '#16324a' },
  { id: 'ferramonte', name: 'Ferramonte Corse',      color: '#d10a3e', accent: '#ffcc00' },
  { id: 'nordstern',  name: 'Nordstern Motorsport',  color: '#8bcc2b', accent: '#20242a' },
  { id: 'solstice',   name: 'Solstice GP',           color: '#ffcc00', accent: '#1a1a2e' },
  { id: 'cygnus',     name: 'Cygnus Racing',         color: '#ff4fa3', accent: '#e8e8e8' },
];

export const DRIVER_NAMES = [
  'A. Marchetti', 'L. van Dijk', 'S. Nakamura', 'R. Castillo', 'J. Beaumont',
  'K. Novak', 'T. Okafor', 'M. Silvestri', 'D. Haraldsen', 'P. Ferreira',
  'E. Lindqvist', 'H. Tanaka', 'C. Moreau', 'V. Petrov', 'O. Adeyemi',
  'F. Ricciardi', 'N. Blackwood', 'G. Alvarez', 'I. Kovač', 'W. Zhang',
  'B. Sørensen', 'Y. Kaur', 'Z. Mbatha', 'Q. Delacroix', 'U. Brandt',
  'X. Moretti', 'R. Osei', 'S. Halvorsen', 'T. Iwasaki', 'L. Duarte',
];

export const DIFFICULTIES = {
  rookie: { label: 'Rookie', skill: 0.62, pace: 0.875, mistake: 1.7 },
  pro:    { label: 'Pro',    skill: 0.80, pace: 0.955, mistake: 1.0 },
  legend: { label: 'Legend', skill: 0.94, pace: 1.005, mistake: 0.55 },
};

/**
 * Build a 20-entry grid roster (team + driver per slot).
 * rng: seeded () => [0,1). slot 0 = pole.
 */
export function buildRoster(rng, { playerSlot = -1, playerName = 'You', playerColor = '#e10600' } = {}) {
  const teams = TEAMS.slice();
  // shuffle teams deterministically
  for (let i = teams.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [teams[i], teams[j]] = [teams[j], teams[i]];
  }
  const names = DRIVER_NAMES.slice();
  for (let i = names.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [names[i], names[j]] = [names[j], names[i]];
  }
  const roster = [];
  let nameI = 0;
  for (let slot = 0; slot < 20; slot++) {
    if (slot === playerSlot) {
      roster.push({ slot, isPlayer: true, name: playerName, team: { id: 'player', name: 'Your Team', color: playerColor, accent: '#f2f2f2' }, number: 27 });
      continue;
    }
    const team = teams[slot % teams.length];
    roster.push({
      slot, isPlayer: false,
      name: names[nameI++ % names.length],
      team,
      number: 2 + Math.floor(rng() * 90),
    });
  }
  return roster;
}