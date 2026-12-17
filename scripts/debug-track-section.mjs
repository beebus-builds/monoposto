import { buildTrack } from '../public/src/tracks/trackData.js';
const CONTROL = [
  [0, 0], [220, -15], [400, 25], [470, 130], [430, 250], [300, 310],
  [170, 285], [90, 330], [-10, 370], [-140, 345], [-225, 255], [-240, 130], [-170, 35],
];
const track = buildTrack({ id: 'test', points: CONTROL.map(([x, z]) => [x, z]) });
console.log('idx  pos            κ(raw)     κ(smooth)  lineOff  vProfile  tangent');
for (let i = 195; i <= 265; i += 5) {
  const p = track.points[i], t = track.tangents[i];
  console.log(
    `${String(i).padStart(3)}  (${p.x.toFixed(0).padStart(5)},${p.z.toFixed(0).padStart(5)})  ` +
    `${track.curvature[i].toFixed(4).padStart(8)}  ${track.curvatureSmooth[i].toFixed(4).padStart(8)}  ` +
    `${track.lineOffset[i].toFixed(2).padStart(6)}  ${track.speedProfile[i].toFixed(1).padStart(6)}  ` +
    `(${t.x.toFixed(2)},${t.z.toFixed(2)}) hdg=${Math.atan2(t.x, t.z).toFixed(2)}`
  );
}
// radius at the tightest point of this section
let kMax = 0, kAt = 0;
for (let i = 200; i <= 260; i++) {
  if (Math.abs(track.curvatureSmooth[i]) > Math.abs(kMax)) { kMax = track.curvatureSmooth[i]; kAt = i; }
}
console.log(`\ntightest in 200-260: idx ${kAt} κ=${kMax.toFixed(4)} R=${(1 / Math.abs(kMax)).toFixed(0)}m vProfile=${track.speedProfile[kAt].toFixed(1)} m/s`);