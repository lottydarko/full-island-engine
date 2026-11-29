// Automated Walkability Checker for THE HOTEL:
// Verifies:
//  1. Hotel grows taller each level (level 1 -> 2 -> 3).
//  2. Every residential floor has exactly 10 rooms (5 North + 5 South).
//  3. Spawn room (101) -> Roof Water Tower is continuously walkable with NO loading
//     screen, NO void drops, step risers <= 0.27m, and clear standing headroom >= 1.70m,
//     weaving through open windows, exterior ledges, scaffold bridges, and the Annex Wing.
//  4. Floor 1 -> Floor 0 Lobby via West Stairwell is continuously walkable.
//  5. Every Annex Sniper Nest is enterable on foot from its Annex floor.

import { buildHotelMap, HOTEL_FLOOR_H } from '../src/lab/hotelMap';
import type { CourseBox } from '../src/lab/courseData';

const PLAYER_RADIUS = 0.28;
const PLAYER_HEADROOM = 1.7;
const MAX_STEP_RISER = 0.27;

function hasSolidHeadroomCollision(
  boxes: CourseBox[],
  x: number,
  footY: number,
  z: number,
): CourseBox | null {
  // Check cylinder [footY + 0.30 .. footY + PLAYER_HEADROOM] against all solid CourseBoxes
  const bodyMinY = footY + 0.3;
  const bodyMaxY = footY + PLAYER_HEADROOM;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    const bMinY = b.center.y - b.halfExtents.y;
    const bMaxY = b.center.y + b.halfExtents.y;
    if (bodyMaxY <= bMinY + 0.02 || bodyMinY >= bMaxY - 0.02) continue;

    // Ignore rotated stair/ramp decorative boxes if any (hotel boxes are axis-aligned)
    const dx = Math.abs(x - b.center.x);
    const dz = Math.abs(z - b.center.z);
    if (dx < b.halfExtents.x + PLAYER_RADIUS && dz < b.halfExtents.z + PLAYER_RADIUS) {
      return b;
    }
  }
  return null;
}

function findSupportingFloorY(boxes: CourseBox[], x: number, curY: number, z: number): number | null {
  let bestY: number | null = null;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    const topY = b.center.y + b.halfExtents.y;
    const dx = Math.abs(x - b.center.x);
    const dz = Math.abs(z - b.center.z);
    if (dx <= b.halfExtents.x + PLAYER_RADIUS && dz <= b.halfExtents.z + PLAYER_RADIUS) {
      const delta = topY - curY;
      // Allow stepping up <= MAX_STEP_RISER + 0.04 or stepping down <= 0.65m;
      // pick the HIGHEST reachable surface (real player climbs onto step treads, not floor below).
      if (delta <= MAX_STEP_RISER + 0.04 && delta >= -0.65) {
        if (bestY === null || topY > bestY) {
          bestY = topY;
        }
      }
    }
  }
  return bestY;
}

function verifyLevel(level: number): {
  storyCount: number;
  roofY: number;
  samplesChecked: number;
  maxRiser: number;
  sniperNests: number;
  failures: string[];
} {
  const map = buildHotelMap(level, 1);
  const failures: string[] = [];

  // 1. Verify 10 rooms per residential floor (Level 1 = 100 rooms)
  for (let f = 1; f < map.storyCount; f++) {
    const rooms = map.roomsByFloor[f] ?? [];
    if (rooms.length !== 10) {
      failures.push(`Level ${level} floor ${f} expected 10 rooms, got ${rooms.length}`);
    }
  }
  if (level === 1 && map.rooms.length !== 100) {
    failures.push(`Level 1 expected 100 total rooms, got ${map.rooms.length}`);
  }

  // Open working room doors on residential floors before walking room-through-window route
  // (doors start closed by default and swing open when interacted with via [E]).
  for (const rm of map.rooms) {
    if (rm.isHomeRoom || rm.hasOpenWindow) {
      map.setRoomDoorState(rm.roomNumber, 'open');
    }
  }

  // 2. Verify Floor Streaming Law: only currentFloor ± 1 awake
  for (let f = 0; f <= map.storyCount; f++) {
    const awake = map.setActiveFloor(f);
    if (awake.length > 3) {
      failures.push(`Level ${level} active floor ${f} woke ${awake.length} floors (max 3)`);
    }
    for (const af of awake) {
      if (Math.abs(af - f) > 1) {
        failures.push(`Level ${level} active floor ${f} woke distant floor ${af}`);
      }
    }
  }

  // 3. Walk the entire Spawn Room 101 -> Roof Water Tower route
  const route = map.walkRouteToRoof;
  if (route.length < 10) {
    failures.push(`Level ${level} walkRouteToRoof too short (${route.length} waypoints)`);
  }

  let curY = route[0].y;
  let samplesChecked = 0;
  let maxRiser = 0;

  for (let i = 0; i < route.length - 1; i++) {
    const a = route[i];
    const b = route[i + 1];
    const dist = Math.hypot(b.x - a.x, b.z - a.z);
    const steps = Math.max(2, Math.ceil(dist / 0.18));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const px = a.x + (b.x - a.x) * t;
      const pz = a.z + (b.z - a.z) * t;
      const expectedY = a.y + (b.y - a.y) * t;
      const supportY = findSupportingFloorY(map.boxes, px, curY, pz);
      if (supportY === null) {
        failures.push(
          `Level ${level} VOID DROP on segment "${a.label}" -> "${b.label}" at (${px.toFixed(2)}, ${curY.toFixed(2)}, ${pz.toFixed(2)})`,
        );
        break;
      }
      const riser = supportY - curY;
      if (riser > maxRiser) maxRiser = riser;
      if (riser > MAX_STEP_RISER + 0.01) {
        failures.push(
          `Level ${level} STEP TOO HIGH (${riser.toFixed(3)}m) on "${a.label}" -> "${b.label}" at (${px.toFixed(2)}, ${pz.toFixed(2)})`,
        );
      }
      curY = supportY;

      const hit = hasSolidHeadroomCollision(map.boxes, px, curY, pz);
      if (hit) {
        failures.push(
          `Level ${level} BLOCKED HEADROOM by "${hit.id}" on "${a.label}" -> "${b.label}" at (${px.toFixed(2)}, ${curY.toFixed(2)}, ${pz.toFixed(2)})`,
        );
        break;
      }

      if (Math.abs(curY - expectedY) > 1.35) {
        failures.push(
          `Level ${level} ELEVATION DIVERGENCE (${curY.toFixed(2)} vs expected ${expectedY.toFixed(2)}) on "${a.label}" -> "${b.label}"`,
        );
        break;
      }
      samplesChecked++;
    }
  }

  // Verify route actually reached roofY
  if (Math.abs(curY - map.roofY) > 0.35) {
    failures.push(`Level ${level} ended at y=${curY.toFixed(2)} instead of roofY=${map.roofY.toFixed(2)}`);
  }

  // 4. Verify Floor 1 Corridor -> Floor 0 Lobby down West Stairwell
  const lobbyDescent = [
    { x: -16.5, y: HOTEL_FLOOR_H, z: 0.0, label: 'F1 Corridor West' },
    { x: -18.35, y: HOTEL_FLOOR_H, z: 0.0, label: 'F1 West Stair Walkway' },
    { x: -18.35, y: HOTEL_FLOOR_H, z: -4.8, label: 'F1 West North Landing' },
    { x: -20.5, y: HOTEL_FLOOR_H, z: -4.8, label: 'F1 West Top Step' },
    { x: -20.5, y: 0.0, z: 4.8, label: 'F0 West Bottom Step' },
    { x: -18.35, y: 0.0, z: 4.8, label: 'F0 West South Landing' },
    { x: -18.35, y: 0.0, z: 0.0, label: 'F0 West Lobby Doorway' },
    { x: 0.0, y: 0.0, z: 0.0, label: 'F0 Lobby Center' },
  ];
  let lobbyY = HOTEL_FLOOR_H;
  for (let i = 0; i < lobbyDescent.length - 1; i++) {
    const a = lobbyDescent[i];
    const b = lobbyDescent[i + 1];
    const dist = Math.hypot(b.x - a.x, b.z - a.z);
    const steps = Math.max(2, Math.ceil(dist / 0.18));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const px = a.x + (b.x - a.x) * t;
      const pz = a.z + (b.z - a.z) * t;
      const sup = findSupportingFloorY(map.boxes, px, lobbyY, pz);
      if (sup === null) {
        failures.push(`Level ${level} LOBBY DESCENT VOID at "${a.label}" -> "${b.label}" (${px.toFixed(2)}, ${pz.toFixed(2)})`);
        break;
      }
      lobbyY = sup;
      const hit = hasSolidHeadroomCollision(map.boxes, px, lobbyY, pz);
      if (hit) {
        failures.push(`Level ${level} LOBBY DESCENT BLOCKED by "${hit.id}" at (${px.toFixed(2)}, ${lobbyY.toFixed(2)}, ${pz.toFixed(2)})`);
        break;
      }
    }
  }
  if (Math.abs(lobbyY - 0) > 0.25) {
    failures.push(`Level ${level} lobby descent ended at y=${lobbyY.toFixed(2)}, expected 0`);
  }

  // 5. Verify every Annex sniper nest has valid floor + headroom (enterable & killable!)
  for (const nest of map.sniperNests) {
    const sup = findSupportingFloorY(map.boxes, nest.x, nest.y, nest.z);
    if (sup === null || Math.abs(sup - nest.y) > 0.25) {
      failures.push(`Level ${level} sniper nest ${nest.id} lacks walkable floor`);
    }
    const hit = hasSolidHeadroomCollision(map.boxes, nest.x, nest.y, nest.z);
    if (hit) {
      failures.push(`Level ${level} sniper nest ${nest.id} blocked by ${hit.id}`);
    }
  }

  const out = {
    storyCount: map.storyCount,
    roofY: map.roofY,
    samplesChecked,
    maxRiser,
    sniperNests: map.sniperNests.length,
    failures,
  };
  map.dispose();
  return out;
}

const r1 = verifyLevel(1);
const r2 = verifyLevel(2);
const r3 = verifyLevel(3);

const allFailures: string[] = [...r1.failures, ...r2.failures, ...r3.failures];
if (!(r2.storyCount > r1.storyCount && r3.storyCount > r2.storyCount)) {
  allFailures.push(
    `Hotel did not grow taller each level: L1=${r1.storyCount}, L2=${r2.storyCount}, L3=${r3.storyCount}`,
  );
}

console.log('=== THE HOTEL WALKABILITY CHECK ===');
console.log(
  `Level 1: ${r1.storyCount} stories (roof ${r1.roofY.toFixed(1)}m), ${r1.samplesChecked} path samples, maxRiser=${r1.maxRiser.toFixed(3)}m, nests=${r1.sniperNests}`,
);
console.log(
  `Level 2: ${r2.storyCount} stories (roof ${r2.roofY.toFixed(1)}m), ${r2.samplesChecked} path samples, maxRiser=${r2.maxRiser.toFixed(3)}m, nests=${r2.sniperNests}`,
);
console.log(
  `Level 3: ${r3.storyCount} stories (roof ${r3.roofY.toFixed(1)}m), ${r3.samplesChecked} path samples, maxRiser=${r3.maxRiser.toFixed(3)}m, nests=${r3.sniperNests}`,
);

if (allFailures.length > 0) {
  console.error(`FAILED (${allFailures.length} issues):`);
  for (const f of allFailures.slice(0, 25)) console.error('  -', f);
  process.exit(1);
}
console.log('PASS: Spawn Room 101 -> Roof Water Tower & Floor 1 -> Lobby continuously walkable across levels 1..3.');
