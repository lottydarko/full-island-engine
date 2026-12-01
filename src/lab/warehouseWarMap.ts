import * as THREE from 'three';
import { CollisionWorld, type ColliderBox3D } from '../sim/collisionWorld';
import type { FpsRayTarget } from '../sim/fpsBridge';
import type { ShooterBehavior, ShooterFaction } from '../sim/enemyShooters';
import type { CourseBox, WallMaterialKind, WallRunCourseSpec } from './courseData';
import { createCourseTextures } from './courseTextures';
import type { CourseBuildResult } from './WallRunCourse';

// ---------------------------------------------------------------------------
// THE WAREHOUSE — Multi-Floor Industrial Warehouse (Lotty's Studio Brief, Nov 30, 2026)
// Standalone map separate from legacy warehouseMap.ts.
// Features:
// - 3 sequential floors loaded dynamically behind closed freight elevator doors:
//   Floor 1: Warehouse — 3-Way War (zombies + floor shooters + balcony shooters)
//   Floor 2: Sorting Deck — Shooters (tactical shooter squads + balcony holders)
//   Floor 3: Crane Bay — Juggernaut Freakazoid Zombie boss arena
// - Interconnected rooms (Loading Bay, Main Storage Hall, West Packing Room,
//   East Dispatch Room) with freight doorways, runnable side walls, pallet
//   shelving racks, vaultable/mountable crates, steel platforms, safety railings,
//   and a higher balcony (Y = 4.2 m) running above with shooters posted.
// - Freight elevator at the North wall: sole vertical exit, doors physically
//   locked (red alarm beacon + solid collider) while any floor enemy is alive;
//   opens smoothly (green beacon) once all enemies on the floor are dead.
// - Chromebook 60 fps discipline: shared geometries/materials, instanced railings
//   and shelving uprights, capped lights, zero per-frame allocations.
// ---------------------------------------------------------------------------

export type WarehouseWarFloorNumber = 1 | 2 | 3;

export const WAREHOUSE_WAR = {
  width: 56, // X: -28 .. +28
  depth: 44, // Z: -22 .. +22
  ceilingY: 10.6,
  balconyY: 4.2,
  platformY: 2.1,
  elevatorX: 0,
  elevatorDoorZ: -17.6,
  elevatorCabMinZ: -21.8,
  elevatorCabMaxZ: -17.8,
  elevatorCabHalfW: 2.05,
  spawnX: 0,
  spawnZ: 17.6,
  spawnYawRad: 0, // facing -Z into the main hall toward crates, balcony & elevator
  elevatorArrivalX: 0,
  elevatorArrivalZ: -19.6,
  elevatorArrivalYawRad: Math.PI, // facing +Z out of the elevator into the new floor
} as const;

export const WAREHOUSE_WAR_BOUNDS = {
  minX: -(WAREHOUSE_WAR.width / 2 - 1.1),
  maxX: WAREHOUSE_WAR.width / 2 - 1.1,
  minZ: -(WAREHOUSE_WAR.depth / 2 - 0.6),
  maxZ: WAREHOUSE_WAR.depth / 2 - 1.1,
  floorY: 0,
  ceilingY: WAREHOUSE_WAR.ceilingY,
} as const;

/**
 * DARK ZONES (Lotty, Nov 30, 2026): parts of the warehouse are genuinely
 * DARK — the side rooms' lights are out (dead tubes, room light cut to a
 * spill) while the main hall stays lit. A lit cigarette's EMBER is a tell
 * inside these zones only: careful / high-accuracy shooters can perceive
 * the glow and gain target knowledge on a smoking player (see
 * enemyShooters' ember hook). In lit zones the ember means nothing.
 * One side room per floor is dark, alternating so no floor plays the same:
 * F1 west packing room, F2 east dispatch room, F3 west packing room.
 */
export interface WarehouseDarkZone {
  floor: WarehouseWarFloorNumber;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export const WAREHOUSE_DARK_ZONES: readonly WarehouseDarkZone[] = [
  { floor: 1, minX: -27.2, maxX: -15.0, minZ: -17.0, maxZ: 15.0 },
  { floor: 2, minX: 15.0, maxX: 27.2, minZ: -17.0, maxZ: 15.0 },
  { floor: 3, minX: -27.2, maxX: -15.0, minZ: -17.0, maxZ: 15.0 },
];

export function warehouseDarkZoneAt(floor: WarehouseWarFloorNumber, x: number, z: number): boolean {
  for (const zn of WAREHOUSE_DARK_ZONES) {
    if (zn.floor === floor && x >= zn.minX && x <= zn.maxX && z >= zn.minZ && z <= zn.maxZ) return true;
  }
  return false;
}

export interface WarehouseWarShooterSpawn {
  x: number;
  y: number;
  z: number;
  yaw: number;
  balcony: boolean;
  behavior: ShooterBehavior;
  faction: ShooterFaction;
  weaponId: 'service_carbine' | 'full_auto_carbine';
  hp: number;
}

export interface WarehouseWarZombieSpawn {
  x: number;
  y: number;
  z: number;
  yaw: number;
  isSprinter: boolean;
  hp: number;
}

export interface WarehouseWarElevatorRig {
  cabGroup: THREE.Group;
  leftDoorMesh: THREE.Mesh;
  rightDoorMesh: THREE.Mesh;
  beaconMat: THREE.MeshStandardMaterial;
  beaconLight: THREE.PointLight;
  cabLight: THREE.PointLight;
  doorClosedLeftX: number;
  doorClosedRightX: number;
  doorSlideDist: number;
  setDoorOpen01: (open01: number) => void;
  setUnlockedVisual: (unlocked: boolean) => void;
  setDoorColliderSolid: (solid: boolean) => void;
  setCabLightOn: (on: boolean) => void;
  isPlayerInCab: (x: number, y: number, z: number) => boolean;
  isPlayerNearDoor: (x: number, y: number, z: number) => boolean;
}

export interface WarehouseWarMapResult {
  floorNumber: WarehouseWarFloorNumber;
  horrorMode: boolean;
  floorTitle: string;
  floorSubtitle: string;
  courseSpec: WallRunCourseSpec;
  courseScene: CourseBuildResult;
  collisionWorld: CollisionWorld;
  worldRayTargets: FpsRayTarget[];
  coverPoints: ReadonlyArray<{ x: number; y: number; z: number }>;
  coverBoxes: ReadonlyArray<CourseBox>;
  bounds: typeof WAREHOUSE_WAR_BOUNDS;
  sampleFloorY: (x: number, curY: number, z: number) => number;
  elevator: WarehouseWarElevatorRig;
  zombieSpawns: ReadonlyArray<WarehouseWarZombieSpawn>;
  shooterSpawns: ReadonlyArray<WarehouseWarShooterSpawn>;
  juggernautSpawn: { x: number; y: number; z: number; yaw: number } | null;
  edgeSpawnPoints: ReadonlyArray<{ x: number; y: number; z: number }>;
  mountTestCrate: { x: number; y: number; z: number; height: number };
  wallRunWall: { x: number; zStart: number; zEnd: number; side: 'left' | 'right' };
}

function makeCourseBox(
  id: string,
  cx: number,
  cy: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  opts: {
    runnable?: boolean;
    climbable?: boolean;
    material?: WallMaterialKind;
    mountBandY?: number;
    zoneLabel?: string;
  } = {},
): CourseBox {
  return {
    id,
    center: new THREE.Vector3(cx, cy, cz),
    halfExtents: new THREE.Vector3(w * 0.5, h * 0.5, d * 0.5),
    yawRad: 0,
    pitchRad: 0,
    runnable: opts.runnable ?? false,
    climbable: opts.climbable ?? false,
    materialKind: opts.material ?? 'concrete',
    mountBandY: opts.mountBandY,
    zoneLabel: opts.zoneLabel,
    cosYaw: 1,
    sinYaw: 0,
    cosPitch: 1,
    sinPitch: 0,
  };
}

function createCrateTexture(maxAniso: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#6f5839';
  ctx.fillRect(0, 0, 256, 256);

  // Horizontal wooden slats
  for (let y = 0; y < 256; y += 32) {
    ctx.fillStyle = y % 64 === 0 ? '#775e3d' : '#654f33';
    ctx.fillRect(0, y, 256, 30);
    ctx.fillStyle = '#2c2114';
    ctx.fillRect(0, y + 30, 256, 2);
  }

  // Wood grain streaks
  for (let i = 0; i < 420; i++) {
    const x = (i * 73) % 256;
    const y = (i * 41) % 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(30,20,10,0.14)' : 'rgba(155,130,90,0.09)';
    ctx.fillRect(x, y, 24 + (i % 28), 2);
  }

  // Perimeter wooden framing + diagonal brace
  ctx.strokeStyle = '#4a3822';
  ctx.lineWidth = 18;
  ctx.strokeRect(9, 9, 238, 238);
  ctx.beginPath();
  ctx.moveTo(18, 18);
  ctx.lineTo(238, 238);
  ctx.lineWidth = 14;
  ctx.stroke();

  // Subtle industrial cargo stencil (no brand names)
  ctx.fillStyle = 'rgba(22, 20, 18, 0.55)';
  ctx.fillRect(36, 40, 74, 14);
  ctx.fillRect(36, 62, 48, 8);
  ctx.fillStyle = 'rgba(160, 145, 115, 0.35)';
  ctx.fillRect(190, 198, 28, 18);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, maxAniso);
  tex.needsUpdate = true;
  return tex;
}

function createElevatorDoorTexture(maxAniso: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#3c434a';
  ctx.fillRect(0, 0, 256, 256);

  // Corrugated vertical steel ribs
  for (let x = 0; x < 256; x += 16) {
    ctx.fillStyle = x % 32 === 0 ? '#49515a' : '#31373d';
    ctx.fillRect(x, 0, 12, 256);
    ctx.fillStyle = '#20252a';
    ctx.fillRect(x + 12, 0, 4, 256);
  }

  // Bottom yellow-black hazard stripe band
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 208, 256, 36);
  ctx.clip();
  ctx.fillStyle = '#9c7c22';
  ctx.fillRect(0, 208, 256, 36);
  ctx.fillStyle = '#181a1d';
  for (let x = -40; x < 300; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 244);
    ctx.lineTo(x + 16, 244);
    ctx.lineTo(x + 36, 208);
    ctx.lineTo(x + 20, 208);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Grime & scratches
  ctx.fillStyle = 'rgba(12,14,16,0.34)';
  ctx.fillRect(0, 0, 256, 22);
  ctx.fillRect(0, 244, 256, 12);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, maxAniso);
  tex.needsUpdate = true;
  return tex;
}

function createFloorSignTexture(floorNumber: WarehouseWarFloorNumber): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#15191e';
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = '#6c7782';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 504, 120);

  ctx.fillStyle = '#c49d35';
  ctx.fillRect(14, 14, 18, 100);

  ctx.fillStyle = '#dde3e8';
  ctx.font = 'bold 42px monospace';
  ctx.fillText(`FREIGHT LIFT · F0${floorNumber}`, 52, 62);
  ctx.fillStyle = '#8b98a5';
  ctx.font = 'bold 24px monospace';
  const sub =
    floorNumber === 1
      ? 'CLEAR SECTOR TO UNLOCK DOORS'
      : floorNumber === 2
        ? 'SORTING DECK · CLEAR TO ASCEND'
        : 'CRANE BAY · CONTAINMENT LOCK';
  ctx.fillText(sub, 52, 100);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function buildWarehouseWarMap(
  floorNumber: WarehouseWarFloorNumber,
  maxAnisotropy: number,
  spawnAtElevator = false,
  horror = false,
): WarehouseWarMapResult {
  const { width, depth, ceilingY, balconyY, platformY } = WAREHOUSE_WAR;
  const halfW = width * 0.5;
  const halfD = depth * 0.5;
  const wallT = 1.0;

  const boxes: CourseBox[] = [];
  const coverBoxes: CourseBox[] = [];
  const coverPoints: Array<{ x: number; y: number; z: number }> = [];
  const zombieSpawns: WarehouseWarZombieSpawn[] = [];
  const shooterSpawns: WarehouseWarShooterSpawn[] = [];

  const add = (b: CourseBox, cover = false) => {
    boxes.push(b);
    if (cover) coverBoxes.push(b);
    return b;
  };

  const addCoverEnds = (cx: number, cz: number, w: number, d: number, y = 0) => {
    if (w >= d) {
      coverPoints.push({ x: cx - w * 0.5 - 0.6, y, z: cz });
      coverPoints.push({ x: cx + w * 0.5 + 0.6, y, z: cz });
    } else {
      coverPoints.push({ x: cx, y, z: cz - d * 0.5 - 0.6 });
      coverPoints.push({ x: cx, y, z: cz + d * 0.5 + 0.6 });
    }
  };

  // ==================== FLOOR & CEILING SHELL ====================
  add(
    makeCourseBox('ww_floor', 0, -0.5, 0, width + wallT * 2, 1.0, depth + wallT * 2, {
      material: 'concrete',
      zoneLabel: `FLOOR ${floorNumber}`,
    }),
  );
  // Roof ceiling slab so the building is a real enclosed industrial warehouse
  add(
    makeCourseBox('ww_ceiling', 0, ceilingY + 0.4, 0, width + wallT * 2, 0.8, depth + wallT * 2, {
      material: 'steel',
      zoneLabel: 'WAREHOUSE ROOF',
    }),
  );

  // Outer Perimeter Walls (runnable side walls for wall-running, NOT climbable — no Spider-Man scaling!)
  add(
    makeCourseBox('ww_wall_north', 0, ceilingY * 0.5, -(halfD + wallT * 0.5), width + wallT * 2, ceilingY, wallT, {
      runnable: false,
      material: 'brick',
      zoneLabel: 'NORTH WALL',
    }),
  );
  add(
    makeCourseBox('ww_wall_south', 0, ceilingY * 0.5, halfD + wallT * 0.5, width + wallT * 2, ceilingY, wallT, {
      runnable: true,
      material: 'brick',
      zoneLabel: 'SOUTH WALL',
    }),
  );
  add(
    makeCourseBox('ww_wall_west', -(halfW + wallT * 0.5), ceilingY * 0.5, 0, wallT, ceilingY, depth + wallT * 2, {
      runnable: true,
      material: 'concrete',
      zoneLabel: 'WEST WALL',
    }),
  );
  add(
    makeCourseBox('ww_wall_east', halfW + wallT * 0.5, ceilingY * 0.5, 0, wallT, ceilingY, depth + wallT * 2, {
      runnable: true,
      material: 'concrete',
      zoneLabel: 'EAST WALL',
    }),
  );

  // ==================== FREIGHT ELEVATOR SHAFT (NORTH CENTER) ====================
  // Interior cab: X in [-2.05, +2.05], Z in [-21.8, -17.6], door height 3.05 m.
  const elevLeftWall = add(
    makeCourseBox('ww_elev_wall_l', -2.4, 1.9, -19.8, 0.65, 3.8, 4.4, {
      material: 'steel',
      zoneLabel: 'ELEVATOR SHAFT',
    }),
  );
  const elevRightWall = add(
    makeCourseBox('ww_elev_wall_r', 2.4, 1.9, -19.8, 0.65, 3.8, 4.4, {
      material: 'steel',
      zoneLabel: 'ELEVATOR SHAFT',
    }),
  );
  // Header beam above elevator doors (from Y = 3.05 to balconyY = 4.2)
  add(
    makeCourseBox('ww_elev_header', 0, 3.55, -17.75, 5.4, 1.0, 0.55, {
      material: 'steel',
      zoneLabel: 'ELEVATOR HEADER',
    }),
  );
  // Dynamic elevator door blocker box (moved down to Y = -50 when doors open!)
  const elevDoorBox = add(
    makeCourseBox('ww_elev_door_blocker', 0, 1.52, WAREHOUSE_WAR.elevatorDoorZ, 4.15, 3.04, 0.36, {
      material: 'steel',
      zoneLabel: 'ELEVATOR DOORS',
    }),
  );
  void elevLeftWall;
  void elevRightWall;

  // ==================== INTERCONNECTED ROOMS (PARTITIONS WITH WIDE FREIGHT ARCHWAYS) ====================
  // West Partition at X = -14.2 separates West Packing Room from Main Storage Hall.
  // Two wide freight openings: Z in [-10.5..-5.5] (5m) and Z in [3.5..9.0] (5.5m).
  // Wall segments rise to balconyY (4.2m) and act as clean runnable side-wall lanes!
  add(
    makeCourseBox('ww_room_w_north', -14.2, balconyY * 0.5, -16.25, 0.65, balconyY, 11.5, {
      runnable: true,
      material: 'brick',
      zoneLabel: 'WEST PACKING PARTITION',
    }),
  );
  add(
    makeCourseBox('ww_room_w_mid', -14.2, balconyY * 0.5, -1.0, 0.65, balconyY, 9.0, {
      runnable: true,
      material: 'concrete',
      zoneLabel: 'WEST PACKING WALL',
    }),
  );
  add(
    makeCourseBox('ww_room_w_south', -14.2, balconyY * 0.5, 13.5, 0.65, balconyY, 9.0, {
      runnable: true,
      material: 'brick',
      zoneLabel: 'LOADING BAY PARTITION',
    }),
  );

  // East Partition at X = +14.2 separates East Dispatch Room from Main Storage Hall.
  // Two wide freight openings: Z in [-10.5..-5.5] (5m) and Z in [3.5..9.0] (5.5m).
  add(
    makeCourseBox('ww_room_e_north', 14.2, balconyY * 0.5, -16.25, 0.65, balconyY, 11.5, {
      runnable: true,
      material: 'brick',
      zoneLabel: 'EAST DISPATCH PARTITION',
    }),
  );
  add(
    makeCourseBox('ww_room_e_mid', 14.2, balconyY * 0.5, -1.0, 0.65, balconyY, 9.0, {
      runnable: true,
      material: 'concrete',
      zoneLabel: 'EAST DISPATCH WALL',
    }),
  );
  add(
    makeCourseBox('ww_room_e_south', 14.2, balconyY * 0.5, 13.5, 0.65, balconyY, 9.0, {
      runnable: true,
      material: 'brick',
      zoneLabel: 'DISPATCH PARTITION',
    }),
  );

  // South Entry Loading-Bay partial divider walls framing the entry threshold (Z = +12.6)
  // Wide central opening X in [-6.5..+6.5] so you immediately see the hall, balcony & elevator!
  add(
    makeCourseBox('ww_entry_div_w', -10.3, 1.9, 12.6, 7.2, 3.8, 0.55, {
      runnable: true,
      material: 'concrete',
      zoneLabel: 'LOADING BAY WALL',
    }),
  );
  add(
    makeCourseBox('ww_entry_div_e', 10.3, 1.9, 12.6, 7.2, 3.8, 0.55, {
      runnable: true,
      material: 'concrete',
      zoneLabel: 'LOADING BAY WALL',
    }),
  );

  // ==================== HIGHER BALCONY RUNNING ABOVE (Y = 4.2 m) ====================
  // U-shaped steel industrial balcony running prominently across the North overlook
  // (above the elevator entrance) and wrapping forward along BOTH West and East sides
  // of the Main Storage Hall! Shooters are posted directly up here firing down.
  const balThick = 0.42;
  // North Balcony deck: X -14.2..+14.2, Z -21.8..-13.0 (depth 8.8 m)
  add(
    makeCourseBox('ww_balcony_north', 0, balconyY - balThick * 0.5, -17.4, 28.4, balThick, 8.8, {
      material: 'steel',
      zoneLabel: 'UPPER BALCONY NORTH',
    }),
  );
  // West Upper Balcony walkway: X -14.2..-10.6 (width 3.6 m), Z -13.0..+6.0 (length 19 m)
  add(
    makeCourseBox('ww_balcony_west', -12.4, balconyY - balThick * 0.5, -3.5, 3.6, balThick, 19.0, {
      material: 'steel',
      zoneLabel: 'UPPER BALCONY WEST',
    }),
  );
  // East Upper Balcony walkway: X +10.6..+14.2 (width 3.6 m), Z -13.0..+6.0 (length 19 m)
  add(
    makeCourseBox('ww_balcony_east', 12.4, balconyY - balThick * 0.5, -3.5, 3.6, balThick, 19.0, {
      material: 'steel',
      zoneLabel: 'UPPER BALCONY EAST',
    }),
  );

  // Balcony low cover crates (waist-high 0.92m so posted shooters clearly remain visible above them)
  const balconyCrates: Array<[number, number, number, number]> = [
    [-8.0, -14.2, 1.9, 1.1],
    [0.0, -14.1, 2.2, 1.0],
    [8.0, -14.2, 1.9, 1.1],
    [-12.0, -7.2, 1.1, 1.8],
    [-12.0, 1.6, 1.1, 1.8],
    [12.0, -7.2, 1.1, 1.8],
    [12.0, 1.6, 1.1, 1.8],
  ];
  balconyCrates.forEach(([cx, cz, w, d], i) => {
    add(
      makeCourseBox(`ww_bal_crate_${i}`, cx, balconyY + 0.45, cz, w, 0.9, d, {
        climbable: true,
        material: 'concrete',
        zoneLabel: 'BALCONY CRATE',
      }),
    );
  });

  // Balcony support steel I-beam columns (clean vertical posts down to Y = 0)
  const columnCoords: Array<[number, number]> = [
    [-10.8, -13.2],
    [-4.6, -13.2],
    [4.6, -13.2],
    [10.8, -13.2],
    [-10.8, -4.5],
    [-10.8, 5.4],
    [10.8, -4.5],
    [10.8, 5.4],
  ];
  columnCoords.forEach(([cx, cz], i) => {
    add(
      makeCourseBox(`ww_column_${i}`, cx, (balconyY - balThick) * 0.5, cz, 0.48, balconyY - balThick, 0.48, {
        material: 'steel',
        zoneLabel: 'STEEL COLUMN',
      }),
    );
  });

  // ==================== ELEVATED PLATFORMS & ACCESS STAIRS (Y = 2.1 m -> 4.2 m) ====================
  // West Mid Platform inside West Packing Room + stepped steel climb up to West Balcony
  add(
    makeCourseBox('ww_plat_west_mid', -21.0, platformY - 0.12, 2.0, 6.2, 0.24, 7.0, {
      climbable: true,
      material: 'steel',
      zoneLabel: 'WEST PLATFORM',
    }),
  );
  // Stepped cargo/stair approach to West Platform & Balcony
  add(
    makeCourseBox('ww_step_w1', -21.0, 0.52, 7.0, 3.2, 1.04, 2.2, {
      climbable: true,
      material: 'steel',
      zoneLabel: 'PLATFORM STEP',
    }),
  );
  add(
    makeCourseBox('ww_step_w2', -16.8, 1.55, 2.0, 2.4, 3.1, 3.2, {
      climbable: true,
      material: 'steel',
      zoneLabel: 'BALCONY ACCESS',
    }),
  );

  // East Mid Platform inside East Dispatch Room + stepped approach to East Balcony
  add(
    makeCourseBox('ww_plat_east_mid', 21.0, platformY - 0.12, 2.0, 6.2, 0.24, 7.0, {
      climbable: true,
      material: 'steel',
      zoneLabel: 'EAST PLATFORM',
    }),
  );
  add(
    makeCourseBox('ww_step_e1', 21.0, 0.52, 7.0, 3.2, 1.04, 2.2, {
      climbable: true,
      material: 'steel',
      zoneLabel: 'PLATFORM STEP',
    }),
  );
  add(
    makeCourseBox('ww_step_e2', 16.8, 1.55, 2.0, 2.4, 3.1, 3.2, {
      climbable: true,
      material: 'steel',
      zoneLabel: 'BALCONY ACCESS',
    }),
  );

  // ==================== FLOOR-SPECIFIC SHELVING, CRATES & ENEMY LAYOUTS ====================
  // Visual shelving racks metadata (for rich multi-tier industrial rack rendering)
  const shelfRackSpecs: Array<{ cx: number; cz: number; w: number; h: number; d: number }> = [];
  // Visual railing spans: [x1, z1, x2, z2, baseY]
  const railingSpans: Array<[number, number, number, number, number]> = [
    // North Balcony front railing overlooking the Central Storage Hall
    [-10.6, -13.15, 10.6, -13.15, balconyY],
    // West Balcony inner edge railing overlooking the Central Storage Hall
    [-10.65, -13.15, -10.65, 5.85, balconyY],
    [-14.1, 5.85, -10.65, 5.85, balconyY],
    // East Balcony inner edge railing overlooking the Central Storage Hall
    [10.65, -13.15, 10.65, 5.85, balconyY],
    [10.65, 5.85, 14.1, 5.85, balconyY],
    // West & East Mid-Platform railings
    [-24.0, -1.4, -18.0, -1.4, platformY],
    [-24.0, -1.4, -24.0, 5.4, platformY],
    [18.0, -1.4, 24.0, -1.4, platformY],
    [24.0, -1.4, 24.0, 5.4, platformY],
  ];

  // Dedicated mount-test crate positioned prominently in front-left of spawn (height 1.32 m)
  const mountTestCrate = { x: -3.6, y: 0, z: 10.2, height: 1.32 };

  const addCrate = (id: string, cx: number, cz: number, w: number, h: number, d: number, isCover = true) => {
    add(
      makeCourseBox(id, cx, h * 0.5, cz, w, h, d, {
        climbable: h <= 2.1,
        material: 'concrete',
        zoneLabel: 'CARGO CRATE',
      }),
      isCover && h >= 0.9 && h <= 1.85,
    );
    if (isCover && h >= 0.9 && h <= 1.85) {
      addCoverEnds(cx, cz, w, d, 0);
    }
  };

  const addShelfRack = (id: string, cx: number, cz: number, w: number, h: number, d: number) => {
    add(
      makeCourseBox(id, cx, h * 0.5, cz, w, h, d, {
        climbable: h <= 2.1,
        material: 'steel',
        zoneLabel: 'PALLET RACK',
      }),
      true,
    );
    addCoverEnds(cx, cz, w, d, 0);
    shelfRackSpecs.push({ cx, cz, w, h, d });
  };

  // Mountable foreground crate (present on all 3 floors right near the hall entry)
  addCrate('ww_crate_mount_hero', mountTestCrate.x, mountTestCrate.z, 2.2, mountTestCrate.height, 1.8, true);

  let floorTitle = '';
  let floorSubtitle = '';
  let juggernautSpawn: { x: number; y: number; z: number; yaw: number } | null = null;

  if (floorNumber === 1) {
    floorTitle = 'FLOOR 01 · THE WAREHOUSE';
    floorSubtitle = 'THREE-WAY WAR · ZOMBIES vs SHOOTERS';

    // Central Storage Hall shelving aisles + vaultable/mountable cover crates
    addShelfRack('ww_f1_shelf_c1', -6.8, -1.5, 1.5, 2.85, 6.2);
    addShelfRack('ww_f1_shelf_c2', 6.8, -1.5, 1.5, 2.85, 6.2);
    addShelfRack('ww_f1_shelf_n1', -6.8, -9.8, 1.5, 2.85, 4.4);
    addShelfRack('ww_f1_shelf_n2', 6.8, -9.8, 1.5, 2.85, 4.4);

    // Jumpable & hide-behind cargo crates in Main Hall
    addCrate('ww_f1_crate_1', 3.4, 9.6, 2.4, 1.08, 1.5);
    addCrate('ww_f1_crate_2', -1.2, 4.4, 2.8, 1.15, 1.6);
    addCrate('ww_f1_crate_3', 2.6, 0.8, 1.8, 1.45, 1.8);
    addCrate('ww_f1_crate_4', -2.8, -4.5, 2.2, 1.12, 1.5);
    addCrate('ww_f1_crate_5', 1.8, -7.8, 2.4, 1.38, 1.6);
    addCrate('ww_f1_crate_6', -2.2, -11.4, 1.9, 1.05, 1.4);

    // West Packing Room shelving + packing crates
    addShelfRack('ww_f1_shelf_w1', -24.5, -12.0, 1.6, 3.1, 8.0);
    addShelfRack('ww_f1_shelf_w2', -19.2, -13.0, 1.6, 2.85, 5.4);
    addCrate('ww_f1_crate_w1', -19.8, -5.0, 2.4, 1.15, 1.6);
    addCrate('ww_f1_crate_w2', -24.2, 11.5, 2.6, 1.35, 1.8);

    // East Dispatch Room shelving + crates
    addShelfRack('ww_f1_shelf_e1', 24.5, -12.0, 1.6, 3.1, 8.0);
    addShelfRack('ww_f1_shelf_e2', 19.2, -13.0, 1.6, 2.85, 5.4);
    addCrate('ww_f1_crate_e1', 19.8, -5.0, 2.4, 1.15, 1.6);
    addCrate('ww_f1_crate_e2', 24.2, 11.5, 2.6, 1.35, 1.8);

    // ---- FLOOR 1 ENEMIES: BALCONY SHOOTERS + FLOOR SHOOTERS + ZOMBIE HORDE ----
    // 5 Balcony Shooters posted visibly on the higher balcony (Y = 4.2 m)
    shooterSpawns.push(
      { x: -7.2, y: balconyY, z: -14.8, yaw: 0, balcony: true, behavior: 'holder', faction: 'voronov', weaponId: 'service_carbine', hp: 85 },
      { x: 0.0, y: balconyY, z: -15.0, yaw: 0, balcony: true, behavior: 'holder', faction: 'voronov', weaponId: 'full_auto_carbine', hp: 90 },
      { x: 7.2, y: balconyY, z: -14.8, yaw: 0, balcony: true, behavior: 'holder', faction: 'korsakov', weaponId: 'service_carbine', hp: 85 },
      { x: -12.2, y: balconyY, z: -4.2, yaw: Math.PI * 0.48, balcony: true, behavior: 'holder', faction: 'rival', weaponId: 'service_carbine', hp: 80 },
      { x: 12.2, y: balconyY, z: -4.2, yaw: -Math.PI * 0.48, balcony: true, behavior: 'holder', faction: 'rival', weaponId: 'service_carbine', hp: 80 },
    );

    // 5 Floor Shooters across Central Hall, West Packing Room & East Dispatch Room
    // Positioned so they immediately engage both zombies AND the player in a 3-way firefight!
    shooterSpawns.push(
      { x: 3.8, y: 0, z: -3.2, yaw: -0.9, balcony: false, behavior: 'standard', faction: 'voronov', weaponId: 'full_auto_carbine', hp: 95 },
      { x: -4.2, y: 0, z: -8.6, yaw: 0.4, balcony: false, behavior: 'flanker', faction: 'korsakov', weaponId: 'service_carbine', hp: 90 },
      { x: 4.4, y: 0, z: -11.5, yaw: -0.3, balcony: false, behavior: 'holder', faction: 'rival', weaponId: 'service_carbine', hp: 95 },
      { x: -19.5, y: 0, z: -8.2, yaw: 1.2, balcony: false, behavior: 'flanker', faction: 'voronov', weaponId: 'full_auto_carbine', hp: 90 },
      { x: 19.5, y: 0, z: -8.2, yaw: -1.2, balcony: false, behavior: 'standard', faction: 'korsakov', weaponId: 'service_carbine', hp: 90 },
    );

    // 12 Zombies (horde pouring through the aisles, clashing head-on with shooters & player)
    const f1Zombies: Array<[number, number, boolean]> = [
      [-1.5, -1.8, false],
      [1.2, -3.5, true],
      [-4.6, 2.2, false],
      [4.8, 3.0, false],
      [0.2, -6.2, true],
      [-3.5, -12.0, false],
      [3.2, -9.8, false],
      [-18.0, -2.5, true],
      [-21.5, -9.2, false],
      [18.0, -2.5, true],
      [21.5, -9.2, false],
      [-0.5, 1.8, false],
    ];
    for (const [zx, zz, sprinter] of f1Zombies) {
      zombieSpawns.push({
        x: zx,
        y: 0,
        z: zz,
        yaw: Math.atan2(-zx, -zz),
        isSprinter: sprinter,
        hp: sprinter ? 75 : 95,
      });
    }
  } else if (floorNumber === 2) {
    floorTitle = 'FLOOR 02 · SORTING DECK';
    floorSubtitle = 'HOSTILE SHOOTERS · TACTICAL SQUADS';

    // Reconfigured Floor 2: crosswise sorting aisles + dense crate fortifications
    addShelfRack('ww_f2_shelf_1', -5.5, 3.0, 5.2, 2.7, 1.4);
    addShelfRack('ww_f2_shelf_2', 5.5, 3.0, 5.2, 2.7, 1.4);
    addShelfRack('ww_f2_shelf_3', 0.0, -5.5, 8.4, 2.7, 1.5);
    addShelfRack('ww_f2_shelf_w', -22.0, -8.5, 1.6, 3.0, 9.0);
    addShelfRack('ww_f2_shelf_e', 22.0, -8.5, 1.6, 3.0, 9.0);

    addCrate('ww_f2_crate_1', 3.4, 9.2, 2.5, 1.15, 1.5);
    addCrate('ww_f2_crate_2', -7.2, -2.2, 2.0, 1.25, 2.0);
    addCrate('ww_f2_crate_3', 7.2, -2.2, 2.0, 1.25, 2.0);
    addCrate('ww_f2_crate_4', -4.8, -11.2, 2.4, 1.18, 1.6);
    addCrate('ww_f2_crate_5', 4.8, -11.2, 2.4, 1.18, 1.6);
    addCrate('ww_f2_crate_6', -18.5, -13.5, 2.6, 1.3, 1.8);
    addCrate('ww_f2_crate_7', 18.5, -13.5, 2.6, 1.3, 1.8);

    // Floor 2 Enemies: SHOOTERS ONLY (balcony holders, flankers, cover gunmen, knife rushers)
    shooterSpawns.push(
      // Balcony shooters
      { x: -6.8, y: balconyY, z: -14.8, yaw: 0, balcony: true, behavior: 'holder', faction: 'voronov', weaponId: 'service_carbine', hp: 95 },
      { x: 0.0, y: balconyY, z: -15.0, yaw: 0, balcony: true, behavior: 'holder', faction: 'rival', weaponId: 'full_auto_carbine', hp: 100 },
      { x: 6.8, y: balconyY, z: -14.8, yaw: 0, balcony: true, behavior: 'holder', faction: 'voronov', weaponId: 'service_carbine', hp: 95 },
      { x: -12.2, y: balconyY, z: -1.8, yaw: Math.PI * 0.5, balcony: true, behavior: 'holder', faction: 'korsakov', weaponId: 'full_auto_carbine', hp: 90 },
      { x: 12.2, y: balconyY, z: -1.8, yaw: -Math.PI * 0.5, balcony: true, behavior: 'holder', faction: 'korsakov', weaponId: 'full_auto_carbine', hp: 90 },
      // Floor tactical squad
      { x: -4.2, y: 0, z: -1.2, yaw: 0, balcony: false, behavior: 'flanker', faction: 'rival', weaponId: 'full_auto_carbine', hp: 100 },
      { x: 4.2, y: 0, z: -1.2, yaw: 0, balcony: false, behavior: 'flanker', faction: 'rival', weaponId: 'service_carbine', hp: 100 },
      { x: 0.0, y: 0, z: -9.5, yaw: 0, balcony: false, behavior: 'holder', faction: 'voronov', weaponId: 'full_auto_carbine', hp: 105 },
      { x: -18.8, y: 0, z: -4.0, yaw: 1.1, balcony: false, behavior: 'standard', faction: 'korsakov', weaponId: 'service_carbine', hp: 95 },
      { x: 18.8, y: 0, z: -4.0, yaw: -1.1, balcony: false, behavior: 'standard', faction: 'korsakov', weaponId: 'service_carbine', hp: 95 },
      { x: -6.2, y: 0, z: 6.8, yaw: 0, balcony: false, behavior: 'rusher', faction: 'rival', weaponId: 'service_carbine', hp: 85 },
      { x: 6.2, y: 0, z: 6.8, yaw: 0, balcony: false, behavior: 'rusher', faction: 'rival', weaponId: 'service_carbine', hp: 85 },
    );
  } else {
    floorTitle = 'FLOOR 03 · CRANE BAY';
    floorSubtitle = 'BOSS CONTAINMENT · JUGGERNAUT FREAKAZOID';

    // Floor 3: Open heavy freight bay for high-mobility boss kiting with sturdy cover crates
    addCrate('ww_f3_crate_1', -7.2, 4.5, 2.4, 1.35, 2.2);
    addCrate('ww_f3_crate_2', 7.2, 4.5, 2.4, 1.35, 2.2);
    addCrate('ww_f3_crate_3', -7.4, -7.8, 2.6, 1.5, 2.2);
    addCrate('ww_f3_crate_4', 7.4, -7.8, 2.6, 1.5, 2.2);
    addShelfRack('ww_f3_shelf_w', -23.5, -6.5, 1.8, 3.2, 10.0);
    addShelfRack('ww_f3_shelf_e', 23.5, -6.5, 1.8, 3.2, 10.0);

    // Boss Spawn: Oversized Juggernaut Freakazoid Zombie dead-center in the Crane Bay!
    juggernautSpawn = { x: 0, y: 0, z: -2.0, yaw: 0 };
  }

  // ==================== BUILD COLLISION WORLD + WORLD RAY TARGETS ====================
  const collisionWorld = new CollisionWorld();
  const worldRayTargets: FpsRayTarget[] = [];
  let elevDoorCollider: ColliderBox3D | null = null;

  for (const b of boxes) {
    const w = b.halfExtents.x * 2;
    const h = b.halfExtents.y * 2;
    const d = b.halfExtents.z * 2;
    if (b.id !== 'ww_floor' && b.id !== 'ww_ceiling') {
      collisionWorld.addBox3D(b.center.x, b.center.y, b.center.z, w, h, d, 0, true);
      if (b.id === 'ww_elev_door_blocker') {
        elevDoorCollider = collisionWorld.boxes3D[collisionWorld.boxes3D.length - 1];
      }
    }
    worldRayTargets.push({
      id: b.id,
      kind: 'world',
      bounds: new THREE.Box3(
        new THREE.Vector3(b.center.x - b.halfExtents.x, b.center.y - b.halfExtents.y, b.center.z - b.halfExtents.z),
        new THREE.Vector3(b.center.x + b.halfExtents.x, b.center.y + b.halfExtents.y, b.center.z + b.halfExtents.z),
      ),
    });
  }

  const elevDoorRayTarget = worldRayTargets.find((t) => t.id === 'ww_elev_door_blocker') ?? null;

  // Height sampler for grounded enemies & balcony shooters
  const sampleFloorY = (x: number, curY: number, z: number): number => {
    let best = 0;
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (b.id === 'ww_floor' || b.id === 'ww_ceiling' || b.id === 'ww_elev_door_blocker') continue;
      if (Math.abs(x - b.center.x) > b.halfExtents.x + 0.15) continue;
      if (Math.abs(z - b.center.z) > b.halfExtents.z + 0.15) continue;
      const top = b.center.y + b.halfExtents.y;
      if (top <= curY + 0.65 && top > best) best = top;
    }
    return best;
  };

  // ==================== RENDERING (DESATURATED COLD INDUSTRIAL HORROR) ====================
  const group = new THREE.Group();
  group.name = `WarehouseWarFloor${floorNumber}`;
  const hitMeshes: THREE.Object3D[] = [];
  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];
  const disposableTex: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMats.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    disposableTex.push(t);
    return t;
  };

  const textures = createCourseTextures(maxAnisotropy);
  const cloneTex = (base: THREE.CanvasTexture, rx: number, ry: number) => {
    const t = base.clone();
    t.needsUpdate = true;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    t.anisotropy = Math.min(4, maxAnisotropy);
    return trackTex(t);
  };

  const crateTex = createCrateTexture(maxAnisotropy);
  if (crateTex) trackTex(crateTex);
  const elevDoorTex = createElevatorDoorTexture(maxAnisotropy);
  if (elevDoorTex) trackTex(elevDoorTex);
  const floorSignTex = createFloorSignTexture(floorNumber);
  if (floorSignTex) trackTex(floorSignTex);

  // Cold wet industrial palette (red strictly reserved for blood & elevator lock alarm!)
  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: floorNumber === 3 ? 0x3b4046 : 0x454b52,
      map: cloneTex(textures.concreteMap, 12, 10),
      roughnessMap: cloneTex(textures.concreteRoughness, 12, 10),
      roughness: 0.72,
      metalness: 0.14,
    }),
  );
  const wallBrickMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: floorNumber === 2 ? 0x4d4a49 : 0x48474b,
      map: cloneTex(textures.brickMap, 9, 3),
      roughnessMap: cloneTex(textures.brickRoughness, 9, 3),
      roughness: 0.9,
      metalness: 0.05,
    }),
  );
  const wallConcreteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4b5158,
      map: cloneTex(textures.concreteMap, 8, 3),
      roughnessMap: cloneTex(textures.concreteRoughness, 8, 3),
      roughness: 0.88,
      metalness: 0.08,
    }),
  );
  const steelDeckMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3a434d,
      map: cloneTex(textures.steelMap, 6, 3),
      roughnessMap: cloneTex(textures.steelRoughness, 6, 3),
      roughness: 0.62,
      metalness: 0.56,
    }),
  );
  const steelDarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x242a31,
      roughness: 0.58,
      metalness: 0.68,
    }),
  );
  const railMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7a6a32, // muted weathered industrial safety yellow-ochre
      roughness: 0.56,
      metalness: 0.45,
    }),
  );
  const crateMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x9c8668,
      map: crateTex,
      roughness: 0.84,
      metalness: 0.08,
    }),
  );
  const shelfFrameMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2c3e4f, // industrial slate-blue warehouse rack upright steel
      roughness: 0.55,
      metalness: 0.62,
    }),
  );
  const shelfBeamMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8f5b28, // muted industrial rack crossbeam rust-orange
      roughness: 0.64,
      metalness: 0.42,
    }),
  );
  const ceilingMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1c2128,
      roughness: 0.88,
      metalness: 0.35,
    }),
  );

  // Render collision boxes (skip shelf boxes & door blocker since they get detailed visuals below)
  for (const b of boxes) {
    if (b.id.includes('_shelf_') || b.id === 'ww_elev_door_blocker') continue;
    const w = b.halfExtents.x * 2;
    const h = b.halfExtents.y * 2;
    const d = b.halfExtents.z * 2;
    let mat: THREE.Material = wallConcreteMat;
    if (b.id === 'ww_floor') mat = floorMat;
    else if (b.id === 'ww_ceiling') mat = ceilingMat;
    else if (b.id.includes('_crate_')) mat = crateMat;
    else if (
      b.id.startsWith('ww_balcony_') ||
      b.id.startsWith('ww_plat_') ||
      b.id.startsWith('ww_step_') ||
      b.id.startsWith('ww_elev_')
    ) {
      mat = steelDeckMat;
    } else if (b.id.startsWith('ww_column_')) {
      mat = steelDarkMat;
    } else if (b.materialKind === 'brick') {
      mat = wallBrickMat;
    }
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    mesh.position.copy(b.center);
    mesh.receiveShadow = true;
    mesh.castShadow = b.id !== 'ww_floor' && b.id !== 'ww_ceiling';
    mesh.name = b.id;
    group.add(mesh);
    hitMeshes.push(mesh);
  }

  // ==================== DETAILED INDUSTRIAL PALLET SHELVING RACKS ====================
  const unitBoxGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  for (const rack of shelfRackSpecs) {
    const rackGroup = new THREE.Group();
    rackGroup.position.set(rack.cx, 0, rack.cz);
    const alongZ = rack.d >= rack.w;
    const len = alongZ ? rack.d : rack.w;
    const dep = alongZ ? rack.w : rack.d;
    const bays = Math.max(2, Math.round(len / 2.2));
    const postCount = bays + 1;

    // Vertical corner uprights
    for (let i = 0; i < postCount; i++) {
      const t = -len * 0.5 + (len * i) / bays;
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(unitBoxGeo, shelfFrameMat);
        post.scale.set(0.11, rack.h, 0.11);
        post.position.set(alongZ ? side * (dep * 0.45) : t, rack.h * 0.5, alongZ ? t : side * (dep * 0.45));
        post.castShadow = true;
        post.receiveShadow = true;
        rackGroup.add(post);
      }
    }

    // 3 Horizontal shelf tiers + cargo pallet boxes on each tier
    const tierYs = [0.22, rack.h * 0.46, rack.h * 0.86];
    for (let ti = 0; ti < tierYs.length; ti++) {
      const ty = tierYs[ti];
      const beam = new THREE.Mesh(unitBoxGeo, shelfBeamMat);
      beam.scale.set(rack.w * 0.96, 0.1, rack.d * 0.96);
      beam.position.set(0, ty, 0);
      beam.receiveShadow = true;
      rackGroup.add(beam);

      // Cargo boxes sitting on lower and middle tiers
      if (ti < 2) {
        for (let bIdx = 0; bIdx < bays; bIdx++) {
          const t = -len * 0.5 + (len * (bIdx + 0.5)) / bays;
          const bw = alongZ ? dep * 0.78 : (len / bays) * 0.76;
          const bd = alongZ ? (len / bays) * 0.76 : dep * 0.78;
          const bh = 0.72 + ((bIdx + ti) % 2) * 0.22;
          const cargo = new THREE.Mesh(unitBoxGeo, crateMat);
          cargo.scale.set(bw, bh, bd);
          cargo.position.set(alongZ ? 0 : t, ty + 0.05 + bh * 0.5, alongZ ? t : 0);
          cargo.castShadow = true;
          cargo.receiveShadow = true;
          rackGroup.add(cargo);
          hitMeshes.push(cargo);
        }
      }
    }
    group.add(rackGroup);
  }

  // ==================== SAFETY RAILINGS ON BALCONIES & PLATFORMS ====================
  // Built cleanly using shared unitBoxGeo (top rail @ +1.02m, mid rail @ +0.54m, vertical balusters)
  const railMatrices: THREE.Matrix4[] = [];
  const tmpM = new THREE.Matrix4();
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3();

  for (const [x1, z1, x2, z2, baseY] of railingSpans) {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.2) continue;
    const angle = Math.atan2(dx, dz);
    tmpQuat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle);
    const mx = (x1 + x2) * 0.5;
    const mz = (z1 + z2) * 0.5;

    // Top handrail
    tmpPos.set(mx, baseY + 1.02, mz);
    tmpScale.set(0.065, 0.065, len);
    railMatrices.push(tmpM.compose(tmpPos, tmpQuat, tmpScale).clone());

    // Mid horizontal bar
    tmpPos.set(mx, baseY + 0.54, mz);
    tmpScale.set(0.045, 0.045, len);
    railMatrices.push(tmpM.compose(tmpPos, tmpQuat, tmpScale).clone());

    // Toe kickplate
    tmpPos.set(mx, baseY + 0.08, mz);
    tmpScale.set(0.04, 0.14, len);
    railMatrices.push(tmpM.compose(tmpPos, tmpQuat, tmpScale).clone());

    // Vertical stanchion posts every ~1.9m
    const posts = Math.max(2, Math.ceil(len / 1.9) + 1);
    for (let p = 0; p < posts; p++) {
      const f = p / (posts - 1);
      tmpPos.set(x1 + dx * f, baseY + 0.52, z1 + dz * f);
      tmpScale.set(0.055, 1.04, 0.055);
      railMatrices.push(tmpM.compose(tmpPos, tmpQuat, tmpScale).clone());
    }
  }

  const railingInst = new THREE.InstancedMesh(unitBoxGeo, railMat, railMatrices.length);
  for (let i = 0; i < railMatrices.length; i++) {
    railingInst.setMatrixAt(i, railMatrices[i]);
  }
  railingInst.instanceMatrix.needsUpdate = true;
  railingInst.castShadow = true;
  railingInst.receiveShadow = true;
  group.add(railingInst);

  // ==================== OVERHEAD ROOF TRUSSES & CRANE BEAMS ====================
  const trussZPositions = [-16, -9, -2, 5, 12, 18];
  const trussInst = new THREE.InstancedMesh(unitBoxGeo, steelDarkMat, trussZPositions.length);
  for (let i = 0; i < trussZPositions.length; i++) {
    tmpPos.set(0, ceilingY - 0.45, trussZPositions[i]);
    tmpQuat.identity();
    tmpScale.set(width, 0.48, 0.36);
    trussInst.setMatrixAt(i, tmpM.compose(tmpPos, tmpQuat, tmpScale));
  }
  trussInst.instanceMatrix.needsUpdate = true;
  group.add(trussInst);

  // Overhead yellow industrial gantry crane beam (extra iconic on Floor 3 Crane Bay!)
  const craneBeam = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(28.5, 0.72, 1.0)),
    railMat,
  );
  craneBeam.position.set(0, ceilingY - 1.35, floorNumber === 3 ? -2.0 : -6.5);
  group.add(craneBeam);

  // ==================== WET FLOOR OIL / WATER PATCHES ====================
  const puddleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x161c22,
      roughness: 0.14,
      metalness: 0.28,
      transparent: true,
      opacity: 0.62,
    }),
  );
  const puddles: Array<[number, number, number, number]> = [
    [-4.5, 6.2, 5.4, 3.8],
    [5.2, -5.8, 6.2, 4.2],
    [0.0, -13.5, 4.6, 3.2],
    [-20.0, -3.5, 5.0, 4.4],
    [20.0, -3.5, 5.0, 4.4],
  ];
  for (const [px, pz, pw, pd] of puddles) {
    const p = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(pw, pd)), puddleMat);
    p.rotation.x = -Math.PI * 0.5;
    p.position.set(px, 0.012, pz);
    p.receiveShadow = true;
    group.add(p);
  }

  // ==================== FREIGHT ELEVATOR VISUALS & ANIMATED DOORS ====================
  const cabGroup = new THREE.Group();
  cabGroup.name = 'WarehouseFreightElevatorCab';
  group.add(cabGroup);

  // Elevator interior back steel wall & floor plate
  const cabBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.15, 3.1, 0.18)), steelDeckMat);
  cabBack.position.set(0, 1.55, -21.75);
  cabBack.receiveShadow = true;
  cabGroup.add(cabBack);

  const cabFloor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.15, 0.08, 4.2)), steelDarkMat);
  cabFloor.position.set(0, 0.04, -19.7);
  cabFloor.receiveShadow = true;
  cabGroup.add(cabFloor);

  // Elevator call button panel inside right wall
  const panelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1a2026,
      emissive: new THREE.Color(0x3a7052),
      emissiveIntensity: 0.85,
      roughness: 0.4,
    }),
  );
  const callPanel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.12, 0.52, 0.34)), panelMat);
  callPanel.position.set(2.02, 1.38, -18.5);
  cabGroup.add(callPanel);

  // Sliding double steel freight doors
  const doorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7b858f,
      map: elevDoorTex,
      roughness: 0.54,
      metalness: 0.58,
    }),
  );
  const doorGeo = trackGeo(new THREE.BoxGeometry(2.02, 3.04, 0.18));
  const doorClosedLeftX = -1.01;
  const doorClosedRightX = 1.01;
  const doorSlideDist = 1.85;

  const leftDoorMesh = new THREE.Mesh(doorGeo, doorMat);
  leftDoorMesh.position.set(doorClosedLeftX, 1.52, WAREHOUSE_WAR.elevatorDoorZ);
  leftDoorMesh.castShadow = true;
  leftDoorMesh.receiveShadow = true;
  leftDoorMesh.name = 'ww_elev_door_left';
  group.add(leftDoorMesh);
  hitMeshes.push(leftDoorMesh);

  const rightDoorMesh = new THREE.Mesh(doorGeo, doorMat);
  rightDoorMesh.position.set(doorClosedRightX, 1.52, WAREHOUSE_WAR.elevatorDoorZ);
  rightDoorMesh.castShadow = true;
  rightDoorMesh.receiveShadow = true;
  rightDoorMesh.name = 'ww_elev_door_right';
  group.add(rightDoorMesh);
  hitMeshes.push(rightDoorMesh);

  // Floor sign plaque above elevator doors
  if (floorSignTex) {
    const signMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: floorSignTex,
        emissive: new THREE.Color(0x28323c),
        emissiveMap: floorSignTex,
        emissiveIntensity: 0.55,
        roughness: 0.45,
      }),
    );
    const signMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(3.8, 0.86)), signMat);
    signMesh.position.set(0, 3.55, WAREHOUSE_WAR.elevatorDoorZ + 0.32);
    group.add(signMesh);
  }

  // Overhead Elevator Status Beacon (RED = LOCKED while enemies alive, GREEN = OPEN when clear!)
  const beaconMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xff2222,
      emissive: new THREE.Color(0xd91c1c),
      emissiveIntensity: 3.2,
      roughness: 0.22,
    }),
  );
  const beaconHousing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.62, 0.22, 0.28)), steelDarkMat);
  beaconHousing.position.set(0, 3.16, WAREHOUSE_WAR.elevatorDoorZ + 0.22);
  group.add(beaconHousing);
  const beaconLens = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.14, 0.18, 12)), beaconMat);
  beaconLens.rotation.x = Math.PI * 0.5;
  beaconLens.position.set(0, 3.16, WAREHOUSE_WAR.elevatorDoorZ + 0.36);
  group.add(beaconLens);

  const beaconLight = new THREE.PointLight(0xe52424, 18, 14, 1.6);
  beaconLight.position.set(0, 3.1, WAREHOUSE_WAR.elevatorDoorZ + 1.1);
  group.add(beaconLight);

  // Warm industrial cab interior ceiling light (spills out dramatically when doors slide open!)
  const cabLampMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf4e3c2,
      emissive: new THREE.Color(0xffd28e),
      emissiveIntensity: 2.2,
      roughness: 0.3,
    }),
  );
  const cabLamp = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.4, 0.08, 0.4)), cabLampMat);
  cabLamp.position.set(0, 3.04, -19.7);
  cabGroup.add(cabLamp);

  const cabLight = new THREE.PointLight(0xffd394, horror ? 0 : 24, 14, 1.5);
  cabLight.position.set(0, 2.75, -19.7);
  cabGroup.add(cabLight);
  if (horror) {
    cabLampMat.emissiveIntensity = 0;
  }

  // ==================== MOTIVATED INDUSTRIAL LIGHTING (COLD FLUORESCENTS + FLICKER) ====================
  const lampHousingGeo = trackGeo(new THREE.BoxGeometry(3.2, 0.14, 0.52));
  const lampTubeGeo = trackGeo(new THREE.BoxGeometry(2.9, 0.06, 0.24));
  const coldTubeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd8e8f2,
      emissive: new THREE.Color(0xbad6eb),
      emissiveIntensity: 2.1,
      roughness: 0.25,
    }),
  );
  const flickerTubeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd0e2ee,
      emissive: new THREE.Color(0xaecce2),
      emissiveIntensity: 1.9,
      roughness: 0.25,
    }),
  );

  // DARK ZONE side for this floor (see WAREHOUSE_DARK_ZONES): that side
  // room's tube is DEAD (no emissive) and its room light below is cut to a
  // spill — the pocket reads dark against the lit hall. In horror mode, EVERY
  // ceiling tube across every room on every floor is dead and only the elevator
  // lobby remains a lit pocket.
  const darkSideSign = floorNumber === 2 ? 1 : -1;
  const deadTubeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2e3438,
      emissive: new THREE.Color(0x000000),
      emissiveIntensity: 0,
      roughness: 0.6,
    }),
  );

  const fixtures: Array<[number, number, number, boolean]> = [
    [0, ceilingY - 0.9, 10, false],
    [0, ceilingY - 0.9, -2, false],
    [0, ceilingY - 0.9, -13.5, false],
    [-20, ceilingY - 0.9, -4, false],
    [20, ceilingY - 0.9, -4, true],
    [-12.2, balconyY + 3.4, -4, false],
    [12.2, balconyY + 3.4, -4, false],
  ];
  for (const [lx, ly, lz, flick] of fixtures) {
    const housing = new THREE.Mesh(lampHousingGeo, steelDarkMat);
    housing.position.set(lx, ly, lz);
    group.add(housing);
    const inDarkZone = horror || (Math.sign(lx) === darkSideSign && Math.abs(lx) >= 19);
    const tube = new THREE.Mesh(
      lampTubeGeo,
      inDarkZone ? deadTubeMat : flick ? flickerTubeMat : coldTubeMat,
    );
    tube.position.set(lx, ly - 0.09, lz);
    group.add(tube);
  }

  // Motivated point lights (capped count for 60 fps on Chromebook-class hardware)
  const mainBayLightA = new THREE.PointLight(0xc4dcf0, horror ? 3.5 : 82, 46, 1.45);
  mainBayLightA.position.set(0, 8.8, 7.5);
  group.add(mainBayLightA);

  // In horror mode, keep only a tight motivated elevator-lobby pocket lit; all rooms stay dark
  const mainBayLightB = horror
    ? new THREE.PointLight(0xb2cbe0, 14, 10.5, 1.65)
    : new THREE.PointLight(0xbed6eb, 86, 46, 1.45);
  mainBayLightB.position.set(0, horror ? 4.0 : 8.8, horror ? WAREHOUSE_WAR.elevatorDoorZ + 1.9 : -8.5);
  group.add(mainBayLightB);

  // Balcony illumination so posted shooters on the upper platform read crisply from the hall
  const balconyWashLight = new THREE.PointLight(0xd9c7a6, horror ? 2.5 : 56, 36, 1.5);
  balconyWashLight.position.set(0, 7.6, -15.2);
  group.add(balconyWashLight);

  // Dark-zone floors: the dark side's room light drops to a faint spill
  // (48/46 → 6) so the pocket is genuinely low light; in horror mode BOTH
  // side rooms match dark-zone darkness floor-wide.
  const eastBaseIntensity = horror ? 4 : floorNumber === 2 ? 6 : 46;
  const westRoomLight = new THREE.PointLight(
    0xb2cbe0,
    horror ? 4 : floorNumber === 2 ? 48 : 6,
    32,
    1.55,
  );
  westRoomLight.position.set(-20.5, 7.4, -4.0);
  group.add(westRoomLight);

  const eastFlickerLight = new THREE.PointLight(0xb4cde2, eastBaseIntensity, 32, 1.55);
  eastFlickerLight.position.set(20.5, 7.4, -4.0);
  group.add(eastFlickerLight);

  // ==================== ELEVATOR RIG CONTROLLER ====================
  let doorSolidState = true;
  const setDoorColliderSolid = (solid: boolean) => {
    if (doorSolidState === solid) return;
    doorSolidState = solid;
    const y = solid ? 1.52 : -50;
    elevDoorBox.center.y = y;
    if (elevDoorCollider) {
      elevDoorCollider.cy = y;
      elevDoorCollider.minY = y - 1.52;
      elevDoorCollider.maxY = y + 1.52;
    }
    if (elevDoorRayTarget) {
      elevDoorRayTarget.bounds.min.y = y - 1.52;
      elevDoorRayTarget.bounds.max.y = y + 1.52;
    }
  };

  const setDoorOpen01 = (open01: number) => {
    const t = THREE.MathUtils.clamp(open01, 0, 1);
    leftDoorMesh.position.x = doorClosedLeftX - doorSlideDist * t;
    rightDoorMesh.position.x = doorClosedRightX + doorSlideDist * t;
    setDoorColliderSolid(t < 0.45);
  };

  const setUnlockedVisual = (unlocked: boolean) => {
    if (unlocked) {
      beaconMat.color.setHex(0x2be072);
      beaconMat.emissive.setHex(0x16b856);
      beaconMat.emissiveIntensity = 3.0;
      beaconLight.color.setHex(0x28e06f);
      beaconLight.intensity = 22;
    } else {
      beaconMat.color.setHex(0xff2222);
      beaconMat.emissive.setHex(0xd91c1c);
      beaconMat.emissiveIntensity = 3.2;
      beaconLight.color.setHex(0xe52424);
      beaconLight.intensity = 18;
    }
  };

  const setCabLightOn = (on: boolean) => {
    cabLight.intensity = on ? 24 : 0;
    cabLampMat.emissiveIntensity = on ? 2.2 : 0;
  };

  const elevator: WarehouseWarElevatorRig = {
    cabGroup,
    leftDoorMesh,
    rightDoorMesh,
    beaconMat,
    beaconLight,
    cabLight,
    doorClosedLeftX,
    doorClosedRightX,
    doorSlideDist,
    setDoorOpen01,
    setUnlockedVisual,
    setDoorColliderSolid,
    setCabLightOn,
    isPlayerInCab: (x, y, z) =>
      Math.abs(x - WAREHOUSE_WAR.elevatorX) <= WAREHOUSE_WAR.elevatorCabHalfW &&
      z >= WAREHOUSE_WAR.elevatorCabMinZ - 0.3 &&
      z <= WAREHOUSE_WAR.elevatorDoorZ - 0.15 &&
      y < 2.5,
    isPlayerNearDoor: (x, y, z) =>
      Math.abs(x - WAREHOUSE_WAR.elevatorX) <= 3.0 &&
      z >= WAREHOUSE_WAR.elevatorCabMinZ - 0.3 &&
      z <= WAREHOUSE_WAR.elevatorDoorZ + 3.2 &&
      y < 2.5,
  };

  // ==================== COURSE SPEC & SCENE RESULT ====================
  const startPos = spawnAtElevator
    ? new THREE.Vector3(WAREHOUSE_WAR.elevatorArrivalX, 0, WAREHOUSE_WAR.elevatorArrivalZ)
    : new THREE.Vector3(WAREHOUSE_WAR.spawnX, 0, WAREHOUSE_WAR.spawnZ);
  const startYaw = spawnAtElevator ? WAREHOUSE_WAR.elevatorArrivalYawRad : WAREHOUSE_WAR.spawnYawRad;

  const courseSpec: WallRunCourseSpec = {
    boxes,
    targets: [],
    checkpoints: [
      {
        id: `ww_f${floorNumber}_start`,
        label: floorTitle,
        position: startPos.clone(),
        yawRad: startYaw,
      },
    ],
    spawnPosition: startPos,
    spawnYawRad: startYaw,
    fallRespawnY: -8,
  };

  const courseScene: CourseBuildResult = {
    group,
    hitMeshes,
    targetMeshes: new Map(),
    flashTargetHit: () => {},
    update: (_dt: number, elapsed: number) => {
      if (horror) {
        flickerTubeMat.emissiveIntensity = 0;
        eastFlickerLight.intensity = eastBaseIntensity;
        return;
      }
      const wave = Math.sin(elapsed * 21.0) * Math.sin(elapsed * 6.7) * Math.sin(elapsed * 1.4);
      const dip = wave > 0.72 ? 0.25 : 1.0;
      flickerTubeMat.emissiveIntensity = 1.9 * dip;
      eastFlickerLight.intensity = eastBaseIntensity * dip;
    },
    dispose: () => {
      for (const g of disposableGeos) g.dispose();
      for (const m of disposableMats) m.dispose();
      for (const t of disposableTex) t.dispose();
      textures.dispose();
    },
  };

  const edgeSpawnPoints: Array<{ x: number; y: number; z: number }> = [
    { x: -20, y: 0, z: -10 },
    { x: 20, y: 0, z: -10 },
    { x: -19, y: 0, z: 8 },
    { x: 19, y: 0, z: 8 },
    { x: -6, y: 0, z: -11 },
    { x: 6, y: 0, z: -11 },
  ];

  return {
    floorNumber,
    horrorMode: horror,
    floorTitle,
    floorSubtitle,
    courseSpec,
    courseScene,
    collisionWorld,
    worldRayTargets,
    coverPoints,
    coverBoxes,
    bounds: WAREHOUSE_WAR_BOUNDS,
    sampleFloorY,
    elevator,
    zombieSpawns,
    shooterSpawns,
    juggernautSpawn,
    edgeSpawnPoints,
    mountTestCrate,
    wallRunWall: { x: -14.2, zStart: 9.2, zEnd: 17.5, side: 'left' },
  };
}
