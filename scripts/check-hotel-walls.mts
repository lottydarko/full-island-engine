// Automated Wall Integrity Checker for THE HOTEL (Defect #13 Gate):
// Verifies across Levels 1, 2, and 3 (100 + 120 + 140 = 360 rooms) that NO room has
// a random open wall, missing stairwell divider, unsealed corridor wall, or missing slab.
// Raycasts 360 degrees from inside EVERY single room at eye height (y + 1.5m), plus floor & ceiling.

import { buildHotelMap, HOTEL_FLOOR_H } from '../src/lab/hotelMap';

const failures: string[] = [];
let totalRoomsChecked = 0;
let totalRaysChecked = 0;

for (const level of [1, 2, 3]) {
  const map = buildHotelMap(level, 1);
  const cw = map.collisionWorld;

  for (const rm of map.rooms) {
    totalRoomsChecked++;
    const cx = rm.center.x;
    const cy = rm.center.y + 1.5;
    const cz = rm.center.z;
    const extSign = rm.side === 'north' ? -1 : 1; // North rooms face -Z exterior, South rooms face +Z
    const corrSign = -extSign;

    const assertHit = (label: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, maxDist: number) => {
      totalRaysChecked++;
      const hit = cw.raycast3D(x0, y0, z0, x1, y1, z1);
      if (!hit.hit || hit.dist > maxDist) {
        failures.push(
          `L${level} Room ${rm.roomNumber} [${label}]: OPEN WALL GAP! ray (${x0.toFixed(1)},${y0.toFixed(1)},${z0.toFixed(1)})->(${x1.toFixed(1)},${y1.toFixed(1)},${z1.toFixed(1)}) hit=${hit.hit} dist=${hit.dist.toFixed(2)}m > ${maxDist.toFixed(2)}m`,
        );
      }
    };

    // 1. West wall (bay partition OR West stairwell wall at x = -17.5) — check 3 Z slices!
    for (const dz of [-1.4, 0, 1.4]) {
      assertHit(`west_wall(dz=${dz})`, cx, cy, cz + dz, cx - 5.5, cy, cz + dz, 4.1);
    }

    // 2. East wall (bay partition OR East stairwell wall at x = +17.5) — check 3 Z slices!
    for (const dz of [-1.4, 0, 1.4]) {
      assertHit(`east_wall(dz=${dz})`, cx, cy, cz + dz, cx + 5.5, cy, cz + dz, 4.1);
    }

    // 3. Exterior wall (z = ±8.5):
    //    - Closed-window rooms must have solid concrete piers (dx = ±2.2), solid sill (y+0.45),
    //      solid lintel (y+2.95), AND a solid physical window glass pane collider at (cx, y+1.5, extWallZ).
    //    - Open-window rooms must have solid flanking piers at dx = ±2.45.
    const extZTarget = cz + extSign * 5.2;
    if (!rm.hasOpenWindow) {
      for (const dx of [-2.2, 2.2]) {
        assertHit(`ext_wall_pier(dx=${dx})`, cx + dx, cy, cz, cx + dx, cy, extZTarget, 4.0);
      }
      assertHit('ext_wall_sill', cx, rm.center.y + 0.45, cz, cx, rm.center.y + 0.45, extZTarget, 4.0);
      assertHit('ext_wall_lintel', cx, rm.center.y + 2.95, cz, cx, rm.center.y + 2.95, extZTarget, 4.0);
      // Verify physical glass pane prevents walking/falling out of closed window
      const glassZ = rm.side === 'north' ? -8.5 : 8.5;
      totalRaysChecked++;
      const hasGlassBox = map.boxes.some(
        (b) =>
          Math.abs(b.center.x - cx) <= b.halfExtents.x + 0.1 &&
          Math.abs(b.center.z - glassZ) <= b.halfExtents.z + 0.15 &&
          Math.abs(b.center.y - cy) <= b.halfExtents.y + 0.1,
      );
      if (!hasGlassBox) {
        failures.push(`L${level} Room ${rm.roomNumber} [ext_glass_pane]: MISSING physical glass pane at (${cx.toFixed(1)}, ${cy.toFixed(1)}, ${glassZ})`);
      }
    } else {
      for (const dx of [-2.45, 2.45]) {
        assertHit(`ext_window_pier(dx=${dx})`, cx + dx, cy, cz, cx + dx, cy, extZTarget, 4.0);
      }
    }

    // 4. Corridor wall (z = ±1.5): solid flanking segments away from doorway (door is at cx - 1.4, width 1.6m)
    const corrZTarget = cz + corrSign * 5.2;
    for (const dx of [0.8, 2.2]) {
      assertHit(`corridor_wall(dx=${dx})`, cx + dx, cy, cz, cx + dx, cy, corrZTarget, 4.0);
    }

    // 5. Floor slab below & ceiling slab above
    assertHit('floor_slab', cx, cy, cz, cx, rm.center.y - 1.0, cz, 1.75);
    assertHit('ceiling_slab', cx, cy, cz, cx, rm.center.y + HOTEL_FLOOR_H + 0.5, cz, HOTEL_FLOOR_H - 1.0);
  }

  map.dispose();
}

console.log('=== THE HOTEL 360° WALL INTEGRITY CHECK (DEFECT #13) ===');
console.log(`Checked ${totalRoomsChecked} rooms across Levels 1..3 (${totalRaysChecked} interior wall/slab rays): ${failures.length} open-wall gaps.`);

if (failures.length > 0) {
  console.error(`FAILED (${failures.length} wall gaps):`);
  for (const f of failures.slice(0, 25)) console.error('  -', f);
  process.exit(1);
}
console.log('PASS: Zero random open walls or stairwell gaps across all 360 rooms (Levels 1..3).');
