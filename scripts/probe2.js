// Probe: list all raceway ways (any name) in bboxes of problem circuits
const CASES = [
  { id: 'albertpark', bb: '-37.884,144.933,-37.814,145.003' },
  { id: 'suzuka', bb: '34.80,136.49,34.89,136.59' },
  { id: 'miami', bb: '25.92,-80.28,25.99,-80.20' },
  { id: 'monaco', bb: '43.72,7.41,43.75,7.44' },
];

(async () => {
  for (const c of CASES) {
    const q = `[out:json][timeout:60];way["highway"="raceway"](${c.bb});out tags center;`;
    try {
      const res = await fetch('https://overpass-api.de/api/interpreter', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'monoposto-racing-game/1.0' },
        body: 'data=' + encodeURIComponent(q),
      });
      const d = await res.json();
      console.log(`\n=== ${c.id}: ${d.elements.length} raceway ways`);
      for (const e of d.elements.slice(0, 12)) {
        console.log(`  ${e.id}  name=${JSON.stringify(e.tags?.name || '')}  type=${e.tags?.type || ''}  oneway=${e.tags?.oneway || ''}  access=${e.tags?.access || ''}`);
      }
    } catch (e) {
      console.log(`\n=== ${c.id}: ERROR ${e.message}`);
    }
    await new Promise(r => setTimeout(r, 3000));
  }
})();