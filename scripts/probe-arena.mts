import { getTerrainHeight, getSurfaceAt, getDistrictAt } from '../src/sim/mapData';
const HALF = 65, STEP = 5;
interface Cand { cx: number; cz: number; range: number; road: number; district: string }
const results: Cand[] = [];
for (let cx = -800; cx <= 2500; cx += 10) {
  for (let cz = -700; cz <= 800; cz += 10) {
    let min = Infinity, max = -Infinity, road = 0, bad = false;
    for (let x = cx - HALF; x <= cx + HALF && !bad; x += STEP) {
      for (let z = cz - HALF; z <= cz + HALF; z += STEP) {
        const h = getTerrainHeight(x, z);
        if (h < -0.3) { bad = true; break; }
        if (h < min) min = h;
        if (h > max) max = h;
        const s = getSurfaceAt(x, z);
        if (s === 'asphalt' || s === 'puddle') road++;
      }
    }
    if (!bad && max - min <= 0.4) results.push({ cx, cz, range: +(max - min).toFixed(2), road, district: getDistrictAt(cx, cz) });
  }
}
results.sort((a, b) => a.road - b.road || a.range - b.range);
for (const r of results.slice(0, 20)) console.log(`c=(${r.cx},${r.cz}) range=${r.range} roadCells=${r.road} ${r.district}`);
console.log('flat patches:', results.length);
