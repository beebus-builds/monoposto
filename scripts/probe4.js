// Probe: sanity-check osm.ch with Monza, then hunt for Albert Park raceway tagging.
const CASES = [
  { label: 'monza bbox (sanity)', q: '[out:json][timeout:60];way["highway"="raceway"](45.57,9.23,45.66,9.33);out tags center;' },
  { label: 'albertpark wide bbox', q: '[out:json][timeout:60];way["highway"="raceway"](-37.91,144.90,-37.79,145.03);out tags center;' },
  { label: 'global name~albert raceway', q: '[out:json][timeout:90];way["highway"="raceway"]["name"~"albert",i];out tags center;' },
];

(async () => {
  for (const ep of ['https://overpass.osm.ch/api/interpreter']) {
    for (const c of CASES) {
      try {
        const res = await fetch(ep, {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'monoposto-racing-game/1.0 (personal hobby project)' },
          body: 'data=' + encodeURIComponent(c.q),
        });
        const text = await res.text();
        console.log('===', c.label, '-> HTTP', res.status);
        if (text.trimStart().startsWith('{')) {
          const d = JSON.parse(text);
          console.log('  elements:', d.elements.length);
          for (const e of d.elements.slice(0, 12)) {
            const t = e.tags || {};
            const c2 = e.center ? `@${e.center.lat},${e.center.lon}` : '';
            console.log('  ', e.id, JSON.stringify(t.name || ''), t.type || '', c2);
          }
        } else {
          console.log('  ' + text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 200));
        }
      } catch (e) { console.log('===', c.label, '-> ERROR', e.message); }
      await new Promise(r => setTimeout(r, 3000));
    }
  }
})();