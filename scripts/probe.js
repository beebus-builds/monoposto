// One-off diagnostic: what does Overpass actually return?
const q = '[out:json][timeout:60];way["highway"="raceway"]["name"~"albert park",i](-37.884,144.933,-37.814,145.003);out geom;';

(async () => {
  const eps = [
    'https://overpass.kumi.systems/api/interpreter',
    'https://overpass-api.de/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
  ];
  for (const ep of eps) {
    try {
      const res = await fetch(ep, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'monoposto-racing-game/1.0' },
        body: 'data=' + encodeURIComponent(q),
      });
      const t = await res.text();
      console.log(`\n=== ${ep} → HTTP ${res.status}, ${t.length} chars`);
      console.log(t.slice(0, 300).replace(/\n/g, ' '));
    } catch (e) {
      console.log(`\n=== ${ep} → ERROR ${e.message}`);
    }
  }
})();