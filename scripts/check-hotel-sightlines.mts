// Automated Honest Sightlines & Sniper Beam Occlusion Checker for THE HOTEL:
// Verifies the named defect from the previous build is completely eliminated:
//   1. Interior room partition walls block 3D LOS & rays.
//   2. Solid corridor walls beside doorways block 3D LOS & rays.
//   3. Concrete floor/ceiling slabs block vertical LOS between floors.
//   4. Annex sniper nests CANNOT see or shine sniper beams through solid Hotel facade walls
//      into closed rooms (raycast3D MUST terminate strictly before target!).
//   5. Annex sniper nests DO have honest open LOS through open Annex windows to a player
//      standing exposed on the North exterior facade ledge.
//   6. Open room doorways DO allow honest LOS from corridor into room.

import { buildHotelMap, HOTEL_FLOOR_H } from '../src/lab/hotelMap';

const map = buildHotelMap(1, 1);
const cw = map.collisionWorld;

interface RayTestCase {
  label: string;
  x0: number;
  y0: number;
  z0: number;
  x1: number;
  y1: number;
  z1: number;
  expectClear: boolean;
}

const cases: RayTestCase[] = [];

// 1. Room-to-room partition wall checks on every residential floor (1..storyCount-1)
for (let f = 1; f < map.storyCount; f++) {
  const floorRooms = map.roomsByFloor[f];
  const north = floorRooms.filter((r) => r.side === 'north');
  const south = floorRooms.filter((r) => r.side === 'south');
  for (let b = 0; b < north.length - 1; b++) {
    const a = north[b];
    const n = north[b + 1];
    cases.push({
      label: `F${f} partition ${a.roomNumber} -> ${n.roomNumber}`,
      x0: a.center.x,
      y0: a.center.y + 1.5,
      z0: a.center.z,
      x1: n.center.x,
      y1: n.center.y + 1.5,
      z1: n.center.z,
      expectClear: false,
    });
  }
  for (let b = 0; b < south.length - 1; b++) {
    const a = south[b];
    const n = south[b + 1];
    cases.push({
      label: `F${f} partition ${a.roomNumber} -> ${n.roomNumber}`,
      x0: a.center.x,
      y0: a.center.y + 1.5,
      z0: a.center.z,
      x1: n.center.x,
      y1: n.center.y + 1.5,
      z1: n.center.z,
      expectClear: false,
    });
  }
  // 2. Solid corridor wall beside doorway (offset 2.2m east of doorway center)
  for (const r of floorRooms) {
    const solidX = r.center.x + 2.2;
    cases.push({
      label: `F${f} corridor solid wall -> room ${r.roomNumber}`,
      x0: solidX,
      y0: r.center.y + 1.5,
      z0: 0.0,
      x1: solidX,
      y1: r.center.y + 1.5,
      z1: r.center.z,
      expectClear: false,
    });
    // 6a. Working door LOS check: closed/locked door blocks corridor -> room, open door passes!
    const expectInitiallyClear = r.doorState !== 'closed' && r.doorState !== 'locked';
    cases.push({
      label: `F${f} initial door (${r.doorState}) corridor -> room ${r.roomNumber}`,
      x0: r.doorPos.x,
      y0: r.doorPos.y + 1.45,
      z0: 0.0,
      x1: r.doorPos.x,
      y1: r.center.y + 1.45,
      z1: r.center.z,
      expectClear: expectInitiallyClear,
    });
  }
}

// 3. Floor-to-floor vertical slab checks (all residential rooms & corridor center)
for (let f = 0; f < map.storyCount - 1; f++) {
  const y0 = f * HOTEL_FLOOR_H + 1.5;
  const y1 = (f + 1) * HOTEL_FLOOR_H + 1.5;
  for (const cx of [-14, -7, 0, 7, 14]) {
    cases.push({
      label: `Slab F${f} -> F${f + 1} at x=${cx}`,
      x0: cx,
      y0,
      z0: 0,
      x1: cx,
      y1,
      z1: 0,
      expectClear: false,
    });
  }
}

// 4 & 5. Annex Sniper Nests -> Solid Hotel Room (MUST BE BLOCKED) vs Exposed Exterior Ledge (MUST BE CLEAR)
for (const nest of map.sniperNests) {
  const eyeY = nest.y + 1.48;
  // Find rooms on the same floor without open windows directly aligned with nest (e.g., bay 0 or bay 4 interior behind solid facade)
  const sameFloorRooms = map.roomsByFloor[nest.floor] ?? [];
  for (const r of sameFloorRooms) {
    if (r.side === 'north' && !r.hasOpenWindow) {
      // Aim inside the closed room behind the solid North exterior concrete wall
      cases.push({
        label: `Sniper ${nest.id} -> closed room ${r.roomNumber} behind solid wall`,
        x0: nest.x,
        y0: eyeY,
        z0: nest.z,
        x1: r.center.x,
        y1: r.center.y + 1.5,
        z1: r.center.z,
        expectClear: false,
      });
    }
    if (r.side === 'south') {
      // Aim across the entire hotel through multiple walls into South rooms
      cases.push({
        label: `Sniper ${nest.id} -> South room ${r.roomNumber}`,
        x0: nest.x,
        y0: eyeY,
        z0: nest.z,
        x1: r.center.x,
        y1: r.center.y + 1.5,
        z1: r.center.z,
        expectClear: false,
      });
    }
  }

  // Honest open sightline: Sniper nest through its open Annex window to player exposed on North exterior ledge
  cases.push({
    label: `Sniper ${nest.id} -> exposed North exterior ledge`,
    x0: nest.x,
    y0: eyeY,
    z0: nest.z,
    x1: nest.x,
    y1: nest.y + 1.5,
    z1: -9.5,
    expectClear: true,
  });
}

let passed = 0;
const failures: string[] = [];
for (const tc of cases) {
  const clear = cw.hasLineOfSight3D(tc.x0, tc.y0, tc.z0, tc.x1, tc.y1, tc.z1);
  const hit = cw.raycast3D(tc.x0, tc.y0, tc.z0, tc.x1, tc.y1, tc.z1);
  const segLen = Math.hypot(tc.x1 - tc.x0, tc.y1 - tc.y0, tc.z1 - tc.z0);
  if (clear !== tc.expectClear) {
    failures.push(
      `[LOS MISMATCH] ${tc.label}: got clear=${clear}, expected=${tc.expectClear} (rayHit=${hit.hit ? `@${hit.dist.toFixed(2)}m/${segLen.toFixed(2)}m` : 'none'})`,
    );
  } else if (!tc.expectClear && (!hit.hit || hit.dist >= segLen)) {
    failures.push(
      `[BEAM CLAMP FAIL] ${tc.label}: blocked LOS but raycast3D did not clamp before target`,
    );
  } else {
    passed++;
  }
}

// 7. Toggle all closed room doors OPEN and verify honest corridor -> room LOS now clears!
let openedDoorChecks = 0;
for (const r of map.rooms) {
  if (r.doorState === 'closed') {
    map.setRoomDoorState(r.roomNumber, 'open');
    openedDoorChecks++;
    const clearAfterOpen = cw.hasLineOfSight3D(
      r.doorPos.x,
      r.doorPos.y + 1.45,
      0.0,
      r.doorPos.x,
      r.center.y + 1.45,
      r.center.z,
    );
    if (!clearAfterOpen) {
      failures.push(`[DOOR OPEN LOS FAIL] room ${r.roomNumber} still blocked after opening door`);
    } else {
      passed++;
    }
  }
}

map.dispose();

console.log('=== THE HOTEL HONEST SIGHTLINES CHECK ===');
console.log(
  `Tested ${cases.length + openedDoorChecks} 3D sightlines, doors & sniper beams (${openedDoorChecks} closed->open door toggles): ${passed} passed, ${failures.length} failed.`,
);
if (failures.length > 0) {
  for (const f of failures.slice(0, 25)) console.error('  -', f);
  process.exit(1);
}
console.log('PASS: Every solid wall, closed door, ceiling, and floor slab blocks sightlines and sniper beams honestly.');
