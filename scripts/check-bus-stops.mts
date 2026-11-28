// Checker: no bus stop shelter may sit on a road surface.
// Bug it catches (Lotty, Nov 28, 2026): 10 of the 18 BUS_STOPS were placed
// on the asphalt — two of them dead on a road centerline — despite the data
// header claiming "zero road obstruction". The Reinstach Prison Gate stop
// (bs_8) stood in the middle of an intersection and blocked traffic.
//
// For every stop this asserts, against the real ROADS network:
//   1. the shelter center is at least 1.6 m clear of every road ribbon edge;
//   2. every corner of the shelter footprint (the 5.2 x 1.9 m collider the
//      traffic system registers) is at least 0.3 m clear of the asphalt.
// Run: npm run check:bus   (uses tsx to read the live map data)
import { BUS_STOPS, ROADS } from '../src/sim/mapData';

function ptSegDist(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const L2 = dx * dx + dz * dz;
  let t = L2 === 0 ? 0 : ((px - ax) * dx + (pz - az) * dz) / L2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

function edgeClearance(x: number, z: number): number {
  let best = Infinity;
  for (const r of ROADS) {
    for (let i = 0; i < r.points.length - 1; i++) {
      const d =
        ptSegDist(x, z, r.points[i].x, r.points[i].z, r.points[i + 1].x, r.points[i + 1].z) -
        r.width / 2;
      if (d < best) best = d;
    }
  }
  return best;
}

let failures = 0;
for (const bs of BUS_STOPS) {
  const center = edgeClearance(bs.x, bs.z);
  let corner = Infinity;
  for (const [lx, lz] of [
    [-2.6, -0.95],
    [2.6, -0.95],
    [-2.6, 0.95],
    [2.6, 0.95],
  ] as const) {
    const wx = bs.x + lx * Math.cos(bs.rotY) + lz * Math.sin(bs.rotY);
    const wz = bs.z - lx * Math.sin(bs.rotY) + lz * Math.cos(bs.rotY);
    corner = Math.min(corner, edgeClearance(wx, wz));
  }
  const ok = center >= 1.6 && corner >= 0.3;
  if (!ok) failures++;
  console.log(
    `${ok ? 'PASS' : 'FAIL'} ${bs.id} ${bs.name} — center ${center.toFixed(1)}m, corners ${corner.toFixed(1)}m`
  );
}

if (failures > 0) {
  console.error(`\n${failures} bus stop(s) on the road surface.`);
  process.exit(1);
}
console.log(`\nAll ${BUS_STOPS.length} bus stops are clear of the road surface.`);
