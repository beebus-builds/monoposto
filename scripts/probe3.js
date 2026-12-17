// Probe: do Suzuka and Monaco have raceway ways in OSM? (patient retries)
const CASES = [
  { id: 'suzuka', q: '[out:json][timeout:60];way["highway"="raceway"](34.80,136.49,34.89,136.59);out tags center;' },
  { id: 'monaco', q: '[out:json][timeout:60];way["highway"="raceway"](43.72,7.41,43.75,7.44);out tags center;' },
];
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function query(q) {
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const res = await fetch('https://overpass-api.de/api/interpreter', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'monoposto-racing-game/1.0 (personal hobby project)' },
        body: 'data=' + encodeURIComponent(q),
      });
      const text = await res.text();
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return JSON.parse(text);
    } catch (e) {
      const wait = Math.min(45000, 5000 * 2 ** attempt);
      console.log(`    (retry in ${Math.round(wait / 1000)}s: ${e.message.slice(0, 50)})`);
      await sleep(wait);
    }
  }
  throw new Error('exhausted');
}

(async () => {
  for (const c of CASES) {
    try {
      const d = await query(c.q);
      console.log(`=== ${c.id}: ${d.elements.length} raceway ways`);
      const named = d.elements.filter(e => e.tags?.name);
      for (const e of named.slice(0, 8)) console.log('  named:', e.id, JSON.stringify(e.tags.name));
      if (!named.length) console.log('  (all unnamed)');
    } catch (e) { console.log(`=== ${c.id}: ERROR ${e.message}`); }
    await sleep(4000);
  }
})();