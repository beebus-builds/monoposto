// Scratch: iterate hand-drawn control points for circuits missing from OSM.
// Prints the raw polygon perimeter (smooth+resample lands ~2-4% under this).
const LAYOUTS = {
  // Albert Park GP Circuit — long start straight, tight T1 complex, lake-side
  // sweepers west, chicane, final right onto the straight. Target ~5.3 km.
  albertpark: [
    [-1050, 150], [-200, 80], [420, 50], [900, 170],
    [1180, 470], [1020, 800], [640, 990], [150, 1040],
    [-330, 980], [-540, 820], [-720, 880], [-900, 720],
    [-1120, 560], [-1230, 340],
  ],
};

for (const [id, pts] of Object.entries(LAYOUTS)) {
  let per = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, z1] = pts[i];
    const [x2, z2] = pts[(i + 1) % pts.length];
    per += Math.hypot(x2 - x1, z2 - z1);
  }
  const xs = pts.map(p => p[0]), zs = pts.map(p => p[1]);
  console.log(`${id}: perimeter ~${Math.round(per)} m, bbox ${Math.round(Math.max(...xs) - Math.min(...xs))} x ${Math.round(Math.max(...zs) - Math.min(...zs))} m`);
}