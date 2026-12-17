// Probe: are the overpass-api.de mirror hostnames (lz4/z) alive? Monza sanity query.
const CASES = [
  'https://lz4.overpass-api.de/api/interpreter',
  'https://z.overpass-api.de/api/interpreter',
  'https://overpass-api.de/api/interpreter',
];
const q = '[out:json][timeout:60];way["highway"="raceway"](45.57,9.23,45.66,9.33);out tags center;';

(async () => {
  for (const ep of CASES) {
    try {
      const res = await fetch(ep, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'monoposto-racing-game/1.0 (personal hobby project)' },
        body: 'data=' + encodeURIComponent(q),
      });
      const text = await res.text();
      let line = `=== ${ep} -> HTTP ${res.status}`;
      if (text.trimStart().startsWith('{')) {
        const d = JSON.parse(text);
        line += `, elements: ${d.elements.length}`;
      } else {
        line += ', ' + text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 90);
      }
      console.log(line);
    } catch (e) { console.log(`=== ${ep} -> ERROR ${e.message}`); }
    await new Promise(r => setTimeout(r, 2000));
  }
})();