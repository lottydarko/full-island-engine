// THE CITYSCAPE — compact 5-block night district for ?demo=2.
// Connected 4-height stack:
//   1. Underground tunnel circuit (Y = -5.2 m) with 2 ramps at North & South avenues
//   2. Street loop & cross avenues (Y = 0 m) around 5 city blocks
//   3. 6 enterable roofed interiors (Lobby, Supermarket, Garage, Safe House, Diner, Club)
//   4. 2-turn drivable Spiral Road wrapping Center Tower -> Mid Ledge (4.8 m) -> Rooftop Parking (9.6 m)
//   5. Mid-rise rooftops + 3 tall Skyscrapers (22.6 m - 25.0 m) ascended via skill parkour routes
// Chromebook 60 fps budget: InstancedMesh repeated props, <= 6 non-shadow PointLights, recycled textures.

import * as THREE from 'three';
import type { AcousticSpace } from '../sim/arenaAudio';
import { CollisionWorld } from '../sim/collisionWorld';
import type { FpsRayTarget } from '../sim/fpsBridge';
import type { CourseBox, WallMaterialKind, WallRunCourseSpec } from './courseData';
import { createCourseTextures } from './courseTextures';
import type { VehicleSpawnSlot } from './vehicleStreetMap';
import type { CourseBuildResult } from './WallRunCourse';

export const CITYSCAPE_BOUNDS = {
  minX: -54.2,
  maxX: 54.2,
  minZ: -46.2,
  maxZ: 46.2,
  floorY: -5.2,
  streetY: 0,
  ceilingY: 32.0,
} as const;

export interface CityscapeSurfaceSample {
  floorY: number;
  pitchRad: number;
  yawRad: number;
  onSpiral: boolean;
  onTunnelRamp: boolean;
  inUnderground: boolean;
}

export interface CityscapeInteriorZone {
  id: string;
  label: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  doorPos: { x: number; y: number; z: number };
  counterPos?: { x: number; y: number; z: number };
}

export interface CityscapeSniperPerch {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  isSkyscraper: boolean;
}

export interface CityscapeTrafficLane {
  id: string;
  y: number;
  points: ReadonlyArray<{ x: number; z: number }>;
  speedMps: number;
  underground: boolean;
}

export interface CityscapeNpcSlot {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  label: string;
}

export interface CityscapeVehicleSlot extends VehicleSpawnSlot {
  y: number;
  kind: 'parked' | 'enemy' | 'civilian' | 'snatch_van';
  patrolLaneId?: string;
}

export interface CityscapeMapResult {
  courseSpec: WallRunCourseSpec;
  courseScene: CourseBuildResult;
  collisionWorld: CollisionWorld;
  worldRayTargets: FpsRayTarget[];
  edgeSpawnPoints: ReadonlyArray<{ x: number; y: number; z: number }>;
  undergroundSpawnPoints: ReadonlyArray<{ x: number; y: number; z: number }>;
  shooterSpawnPoints: ReadonlyArray<{ x: number; y: number; z: number; faction: 'rival' | 'voronov' | 'korsakov' | 'sokolov' }>;
  sniperPerches: readonly CityscapeSniperPerch[];
  vehicleSlots: readonly CityscapeVehicleSlot[];
  trafficLanes: readonly CityscapeTrafficLane[];
  interiors: readonly CityscapeInteriorZone[];
  friendlyAssociatePos: { x: number; y: number; z: number; yaw: number };
  supermarketCounterPos: { x: number; y: number; z: number };
  trunkDropZones: ReadonlyArray<{ id: string; label: string; x: number; y: number; z: number; family: 'voronov' | 'korsakov' | 'sokolov' }>;
  dealerSpots: readonly CityscapeNpcSlot[];
  buyerSpots: readonly CityscapeNpcSlot[];
  undergroundDumpPoints: ReadonlyArray<{ x: number; y: number; z: number; yaw: number }>;
  vanSpawnPoints: ReadonlyArray<{ x: number; y: number; z: number; yaw: number; underground?: boolean }>;
  lootSpots: ReadonlyArray<{ x: number; y: number; z: number }>;
  skyscraperRoutes: ReadonlyArray<{ name: string; steps: ReadonlyArray<{ x: number; y: number; z: number }> }>;
  bounds: typeof CITYSCAPE_BOUNDS;
}

export const CITYSCAPE_INTERIORS: readonly CityscapeInteriorZone[] = [
  {
    id: 'lobby',
    label: 'ВЕСТИБЮЛЬ ЦЕНТРА',
    minX: -6.2,
    maxX: 6.2,
    minY: 0,
    maxY: 4.1,
    minZ: -6.2,
    maxZ: 6.2,
    doorPos: { x: 0, y: 0, z: 6.8 },
  },
  {
    id: 'supermarket',
    label: 'ПРОДУКТЫ 24',
    minX: -39.2,
    maxX: -23.8,
    minY: 0,
    maxY: 4.2,
    minZ: -12.2,
    maxZ: 0.2,
    doorPos: { x: -23.2, y: 0, z: -6.0 },
    counterPos: { x: -35.8, y: 0, z: -6.0 },
  },
  {
    id: 'garage',
    label: 'АВТОСЕРВИС',
    minX: 23.8,
    maxX: 39.2,
    minY: 0,
    maxY: 4.5,
    minZ: -12.2,
    maxZ: 1.8,
    doorPos: { x: 23.2, y: 0, z: -5.0 },
  },
  {
    id: 'safehouse',
    label: 'ШТАБ СВОИХ',
    minX: -39.2,
    maxX: -24.8,
    minY: 0,
    maxY: 4.1,
    minZ: 20.8,
    maxZ: 31.8,
    doorPos: { x: -24.2, y: 0, z: 26.0 },
  },
  {
    id: 'diner',
    label: 'СТОЛОВАЯ',
    minX: -39.2,
    maxX: -23.8,
    minY: 0,
    maxY: 4.0,
    minZ: 2.2,
    maxZ: 12.2,
    doorPos: { x: -23.2, y: 0, z: 7.2 },
  },
  {
    id: 'club',
    label: 'НОЧНОЙ КЛУБ',
    minX: 23.8,
    maxX: 39.2,
    minY: 0,
    maxY: 4.4,
    minZ: 20.8,
    maxZ: 32.2,
    doorPos: { x: 23.2, y: 0, z: 26.5 },
  },
];

export const CITYSCAPE_SNIPER_PERCHES: readonly CityscapeSniperPerch[] = [
  { id: 'sniper_warehouse_w', x: -31.5, y: 4.8, z: -24.5, yaw: 0.65, isSkyscraper: false },
  { id: 'sniper_club_e', x: 31.5, y: 5.0, z: 26.5, yaw: -2.4, isSkyscraper: false },
  { id: 'sniper_spiral_roof', x: 0, y: 9.6, z: -10.0, yaw: 0, isSkyscraper: false },
  { id: 'sniper_sky_nw', x: -33.5, y: 23.2, z: -26.5, yaw: 0.78, isSkyscraper: true },
  { id: 'sniper_sky_ne', x: 33.5, y: 25.0, z: -26.0, yaw: -0.78, isSkyscraper: true },
  { id: 'sniper_sky_sw', x: -33.0, y: 22.6, z: 27.0, yaw: 2.35, isSkyscraper: true },
];

// Spiral ramp geometry (Center Block X: -13.5..13.5, Z: -13.5..13.5 wrapping core X: -6.8..6.8, Z: -6.8..6.8)
interface RampZone {
  id: string;
  cx: number;
  cz: number;
  hx: number;
  hz: number;
  yStart: number;
  yEnd: number;
  axis: 'x' | 'z';
  dir: 1 | -1; // +1 means y rises toward +axis
  kind: 'tunnel' | 'spiral';
}

const RAMP_ZONES: readonly RampZone[] = [
  // Two tunnel ramps connecting Street (Y = 0) to Underground (Y = -5.2)
  { id: 'ramp_tunnel_n', cx: 0, cz: -33.0, hx: 4.0, hz: 10.0, yStart: -5.2, yEnd: 0, axis: 'z', dir: -1, kind: 'tunnel' },
  { id: 'ramp_tunnel_s', cx: 0, cz: 33.0, hx: 4.0, hz: 10.0, yStart: -5.2, yEnd: 0, axis: 'z', dir: 1, kind: 'tunnel' },

  // Turn 1 of Spiral Road (0 -> 4.8 m): South -> East -> North -> West
  { id: 'spiral_1_s', cx: 0, cz: 10.2, hx: 9.5, hz: 2.9, yStart: 0.0, yEnd: 1.2, axis: 'x', dir: 1, kind: 'spiral' },
  { id: 'spiral_1_e', cx: 10.2, cz: 0, hx: 2.9, hz: 9.5, yStart: 1.2, yEnd: 2.4, axis: 'z', dir: -1, kind: 'spiral' },
  { id: 'spiral_1_n', cx: 0, cz: -10.2, hx: 9.5, hz: 2.9, yStart: 2.4, yEnd: 3.6, axis: 'x', dir: -1, kind: 'spiral' },
  { id: 'spiral_1_w', cx: -10.2, cz: 0, hx: 2.9, hz: 9.5, yStart: 3.6, yEnd: 4.8, axis: 'z', dir: 1, kind: 'spiral' },

  // Turn 2 of Spiral Road (4.8 -> 9.6 m Rooftop Parking): South -> East -> North -> West
  { id: 'spiral_2_s', cx: 0, cz: 10.2, hx: 9.5, hz: 2.9, yStart: 4.8, yEnd: 6.0, axis: 'x', dir: 1, kind: 'spiral' },
  { id: 'spiral_2_e', cx: 10.2, cz: 0, hx: 2.9, hz: 9.5, yStart: 6.0, yEnd: 7.2, axis: 'z', dir: -1, kind: 'spiral' },
  { id: 'spiral_2_n', cx: 0, cz: -10.2, hx: 9.5, hz: 2.9, yStart: 7.2, yEnd: 8.4, axis: 'x', dir: -1, kind: 'spiral' },
  { id: 'spiral_2_w', cx: -10.2, cz: 0, hx: 2.9, hz: 9.5, yStart: 8.4, yEnd: 9.6, axis: 'z', dir: 1, kind: 'spiral' },
];

interface FlatDeckZone {
  cx: number;
  cz: number;
  hx: number;
  hz: number;
  y: number;
  spiral?: boolean;
}

const FLAT_DECKS: readonly FlatDeckZone[] = [
  // Underground floor Y = -5.2
  { cx: 0, cz: 0, hx: 56, hz: 48, y: -5.2 },
  // Street Y = 0 (with openings only over the two tunnel pits X: -4..+4, Z: -43..-23 and Z: +23..+43)
  { cx: -30, cz: 0, hx: 26, hz: 48, y: 0 },
  { cx: 30, cz: 0, hx: 26, hz: 48, y: 0 },
  { cx: 0, cz: -45.5, hx: 4, hz: 2.5, y: 0 },
  { cx: 0, cz: 45.5, hx: 4, hz: 2.5, y: 0 },
  { cx: 0, cz: 0, hx: 4, hz: 23, y: 0 },
  // Spiral Corner Landings (Turn 1)
  { cx: 10.2, cz: 10.2, hx: 3.1, hz: 3.1, y: 1.2, spiral: true },
  { cx: 10.2, cz: -10.2, hx: 3.1, hz: 3.1, y: 2.4, spiral: true },
  { cx: -10.2, cz: -10.2, hx: 3.1, hz: 3.1, y: 3.6, spiral: true },
  { cx: -10.2, cz: 10.2, hx: 3.1, hz: 3.1, y: 4.8, spiral: true },
  // Spiral Corner Landings (Turn 2)
  { cx: 10.2, cz: 10.2, hx: 3.1, hz: 3.1, y: 6.0, spiral: true },
  { cx: 10.2, cz: -10.2, hx: 3.1, hz: 3.1, y: 7.2, spiral: true },
  { cx: -10.2, cz: -10.2, hx: 3.1, hz: 3.1, y: 8.4, spiral: true },
  // Rooftop Parking Deck at Y = 9.6 m (leaves sp_2_w ramp Z=-7.2..+7.2 open overhead!)
  { cx: 2.95, cz: 0, hx: 10.15, hz: 13.1, y: 9.6, spiral: true },
  { cx: -10.15, cz: 10.15, hx: 2.95, hz: 2.95, y: 9.6, spiral: true },
];

export function isInsideInterior(x: number, y: number, z: number): CityscapeInteriorZone | null {
  for (let i = 0; i < CITYSCAPE_INTERIORS.length; i++) {
    const z0 = CITYSCAPE_INTERIORS[i];
    if (
      x >= z0.minX &&
      x <= z0.maxX &&
      y >= z0.minY - 0.3 &&
      y <= z0.maxY &&
      z >= z0.minZ &&
      z <= z0.maxZ
    ) {
      return z0;
    }
  }
  return null;
}

export function classifyCityscapeSpace(x: number, y: number, z: number): AcousticSpace {
  if (y < -1.3) return 'underground';
  if (isInsideInterior(x, y, z)) return 'interior';
  if (y >= 4.3) return 'rooftop';
  return 'street';
}

export function sampleCityscapeSurface(
  x: number,
  curY: number,
  z: number,
  out?: CityscapeSurfaceSample,
): CityscapeSurfaceSample {
  const res = out ?? {
    floorY: 0,
    pitchRad: 0,
    yawRad: 0,
    onSpiral: false,
    onTunnelRamp: false,
    inUnderground: false,
  };

  let bestY = -100;
  let bestPitch = 0;
  let bestYaw = 0;
  let bestSpiral = false;
  let bestTunnelRamp = false;

  const maxReachY = curY + 1.45;

  // Check flat decks below maxReachY
  for (let i = 0; i < FLAT_DECKS.length; i++) {
    const d = FLAT_DECKS[i];
    if (d.y > maxReachY) continue;
    if (Math.abs(x - d.cx) <= d.hx && Math.abs(z - d.cz) <= d.hz) {
      // Do not falsely snap to street Y = 0 if directly inside tunnel pit portal
      if (d.y > bestY) {
        bestY = d.y;
        bestPitch = 0;
        bestYaw = 0;
        bestSpiral = Boolean(d.spiral);
        bestTunnelRamp = false;
      }
    }
  }

  // Check sloped ramps (tunnel ramps + spiral legs)
  for (let i = 0; i < RAMP_ZONES.length; i++) {
    const r = RAMP_ZONES[i];
    if (Math.abs(x - r.cx) > r.hx || Math.abs(z - r.cz) > r.hz) continue;
    const u =
      r.axis === 'z'
        ? ((z - (r.cz - r.dir * r.hz)) / (r.dir * 2 * r.hz))
        : ((x - (r.cx - r.dir * r.hx)) / (r.dir * 2 * r.hx));
    const t = THREE.MathUtils.clamp(u, 0, 1);
    const ry = THREE.MathUtils.lerp(r.yStart, r.yEnd, t);
    if (ry <= maxReachY && ry > bestY - 0.15) {
      const span = r.axis === 'z' ? r.hz * 2 : r.hx * 2;
      const slope = Math.atan2(r.yEnd - r.yStart, span);
      bestY = ry;
      bestPitch = slope;
      bestYaw = r.axis === 'z' ? (r.dir > 0 ? 0 : Math.PI) : r.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      bestSpiral = r.kind === 'spiral';
      bestTunnelRamp = r.kind === 'tunnel';
    }
  }

  if (bestY < -50) bestY = curY < -2.2 ? -5.2 : 0;

  res.floorY = bestY;
  res.pitchRad = bestPitch;
  res.yawRad = bestYaw;
  res.onSpiral = bestSpiral;
  res.onTunnelRamp = bestTunnelRamp;
  res.inUnderground = bestY < -1.3;
  return res;
}

function makeBox(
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
    yawRad?: number;
    pitchRad?: number;
  } = {},
): CourseBox {
  const yawRad = opts.yawRad ?? 0;
  const pitchRad = opts.pitchRad ?? 0;
  return {
    id,
    center: new THREE.Vector3(cx, cy, cz),
    halfExtents: new THREE.Vector3(w * 0.5, h * 0.5, d * 0.5),
    yawRad,
    pitchRad,
    runnable: opts.runnable ?? false,
    climbable: opts.climbable ?? false,
    materialKind: opts.material ?? 'concrete',
    mountBandY: opts.mountBandY,
    zoneLabel: opts.zoneLabel,
    cosYaw: Math.cos(yawRad),
    sinYaw: Math.sin(yawRad),
    cosPitch: Math.cos(pitchRad),
    sinPitch: Math.sin(pitchRad),
  };
}

/**
 * Create a CourseBox ramp whose top surface meets y0 at the start edge and y1 at the end edge
 * along travel direction (dx, dz). Verified exact match with wallRunPhysics.ts & WallRunCourse.ts.
 */
function makeRampBox(
  id: string,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  width: number,
  thickness = 0.48,
  material: WallMaterialKind = 'concrete',
): CourseBox {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const horizLen = Math.hypot(dx, dz);
  const ux = dx / horizLen;
  const uz = dz / horizLen;
  const yawRad = Math.atan2(ux, uz);
  const slopeAngle = Math.atan2(y1 - y0, horizLen);
  const pitchRad = -slopeAngle;
  const cosS = Math.cos(slopeAngle);
  const hy = thickness * 0.5;
  const hz = horizLen / (2 * cosS);
  const cx = (x0 + x1) * 0.5;
  const cz = (z0 + z1) * 0.5;
  const cy = (y0 + y1) * 0.5 - hy / cosS;

  return {
    id,
    center: new THREE.Vector3(cx, cy, cz),
    halfExtents: new THREE.Vector3(width * 0.5, hy, hz),
    yawRad,
    pitchRad,
    runnable: false,
    climbable: false,
    materialKind: material,
    cosYaw: Math.cos(yawRad),
    sinYaw: Math.sin(yawRad),
    cosPitch: Math.cos(pitchRad),
    sinPitch: Math.sin(pitchRad),
  };
}

function makeBillboardTexture(title: string, bgHex: string, accentHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 4;
  ctx.strokeRect(6, 6, 244, 116);
  ctx.fillStyle = accentHex;
  ctx.fillRect(14, 16, 228, 6);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 28px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 128, 70);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeAsphaltRoadTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#141920';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 650; i++) {
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.22)';
    ctx.fillRect((i * 73) % 256, (i * 139) % 256, 2, 2);
  }
  // Subtle dashed lane divider
  ctx.fillStyle = 'rgba(214, 180, 96, 0.34)';
  ctx.fillRect(124, 16, 8, 46);
  ctx.fillRect(124, 144, 8, 46);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 12);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildCityscapeMap(maxAnisotropy: number): CityscapeMapResult {
  const boxes: CourseBox[] = [];
  const collisionWorld = new CollisionWorld();

  // Helper to push CourseBox + optional 3D collision & LOS block
  const addSolid = (
    box: CourseBox,
    opts: { addTo2DCol?: boolean; addTo3DCol?: boolean; blocksLos?: boolean } = {},
  ) => {
    boxes.push(box);
    const w = box.halfExtents.x * 2;
    const h = box.halfExtents.y * 2;
    const d = box.halfExtents.z * 2;
    if (opts.addTo3DCol !== false && box.pitchRad === 0) {
      collisionWorld.addBox3D(
        box.center.x,
        box.center.y,
        box.center.z,
        w,
        h,
        d,
        box.yawRad,
        opts.blocksLos ?? true,
      );
    }
    if (opts.addTo2DCol && box.pitchRad === 0) {
      collisionWorld.addBox(box.center.x, box.center.z, w, d, box.yawRad);
    }
  };

  // =========================================================================
  // 1. UNDERGROUND LEVEL (Y = -5.2m, Ceiling at Y = -0.6m) & 2 TUNNEL RAMPS
  // =========================================================================
  addSolid(makeBox('ug_floor', 0, -5.8, 0, 114, 1.2, 98, { material: 'concrete', zoneLabel: 'ПОДЗЕМКА' }), {
    addTo3DCol: false,
  });

  // Underground structural ceiling tiles (leave openings cleanly over North & South tunnel pits!)
  addSolid(makeBox('ug_ceil_w', -30, -0.5, 0, 52, 1.0, 96, { material: 'concrete' }), { blocksLos: true });
  addSolid(makeBox('ug_ceil_e', 30, -0.5, 0, 52, 1.0, 96, { material: 'concrete' }), { blocksLos: true });
  addSolid(makeBox('ug_ceil_c_mid', 0, -0.5, 0, 8, 1.0, 46, { material: 'concrete' }), { blocksLos: true });
  addSolid(makeBox('ug_ceil_c_n', 0, -0.5, -45.5, 8, 1.0, 5, { material: 'concrete' }), { blocksLos: true });
  addSolid(makeBox('ug_ceil_c_s', 0, -0.5, 45.5, 8, 1.0, 5, { material: 'concrete' }), { blocksLos: true });

  // Underground inner vault dividers (forming a real 2-lane closed tunnel loop around X: ±24, Z: ±18)
  const ugDividerSpecs: Array<[string, number, number, number, number]> = [
    ['ug_block_nw', -20, -14, 18, 14],
    ['ug_block_ne', 20, -14, 18, 14],
    ['ug_block_sw', -20, 14, 18, 14],
    ['ug_block_se', 20, 14, 18, 14],
  ];
  for (const [id, x, z, w, d] of ugDividerSpecs) {
    addSolid(makeBox(id, x, -3.1, z, w, 4.2, d, { material: 'concrete', runnable: true }), { blocksLos: true });
  }

  // Tunnel Ramp Slabs (North: Z=-23 @ Y=-5.2 -> Z=-43 @ Y=0; South: Z=+23 @ Y=-5.2 -> Z=+43 @ Y=0)
  boxes.push(makeRampBox('ramp_tunnel_north', 0, -5.2, -23, 0, 0, -43, 8.0, 0.55, 'concrete'));
  boxes.push(makeRampBox('ramp_tunnel_south', 0, -5.2, 23, 0, 0, 43, 8.0, 0.55, 'concrete'));

  // Concrete side retaining curbs along the two tunnel openings on street Y=0 so cars never drop sideways into pit
  for (const sideX of [-4.45, 4.45]) {
    addSolid(makeBox(`pit_curb_n_${sideX > 0 ? 'e' : 'w'}`, sideX, 0.42, -32.8, 0.9, 0.84, 19.6, { material: 'concrete' }), { blocksLos: false });
    addSolid(makeBox(`pit_curb_s_${sideX > 0 ? 'e' : 'w'}`, sideX, 0.42, 32.8, 0.9, 0.84, 19.6, { material: 'concrete' }), { blocksLos: false });
  }

  // Hard Perimeter Boundary Walls (Street + Underground)
  addSolid(makeBox('bound_n', 0, 2.5, -48.8, 116, 17, 1.6, { runnable: true, material: 'concrete', mountBandY: 1.85 }), { addTo2DCol: true });
  addSolid(makeBox('bound_s', 0, 2.5, 48.8, 116, 17, 1.6, { runnable: true, material: 'concrete', mountBandY: 1.85 }), { addTo2DCol: true });
  addSolid(makeBox('bound_w', -56.8, 2.5, 0, 1.6, 17, 98, { runnable: true, material: 'brick', mountBandY: 1.85 }), { addTo2DCol: true });
  addSolid(makeBox('bound_e', 56.8, 2.5, 0, 1.6, 17, 98, { runnable: true, material: 'brick', mountBandY: 1.85 }), { addTo2DCol: true });

  // =========================================================================
  // 2. ENTERABLE ROOFED INTERIORS (6 BUILDINGS) + MID-RISE ROOFTOPS
  // =========================================================================
  // Helper builds hollow walled building with front door + back door + roof slab
  const buildInteriorShell = (opts: {
    id: string;
    cx: number;
    cz: number;
    w: number;
    d: number;
    h: number;
    wallMat: WallMaterialKind;
    doorNorth?: boolean;
    doorSouth?: boolean;
    doorWest?: boolean;
    doorEast?: boolean;
    wallT?: number;
  }) => {
    const t = opts.wallT ?? 0.65;
    const hw = opts.w * 0.5;
    const hd = opts.d * 0.5;
    const doorW = 2.8;
    const doorH = 2.65;

    const addSegmentedWall = (
      tag: string,
      wx: number,
      wz: number,
      spanLen: number,
      alongX: boolean,
      hasDoor: boolean,
    ) => {
      if (!hasDoor) {
        addSolid(
          makeBox(`${opts.id}_${tag}`, wx, opts.h * 0.5, wz, alongX ? spanLen : t, opts.h, alongX ? t : spanLen, {
            material: opts.wallMat,
            runnable: spanLen >= 5,
            mountBandY: 1.85,
          }),
        );
        return;
      }
      const sideLen = Math.max(0.8, (spanLen - doorW) * 0.5);
      const offset = doorW * 0.5 + sideLen * 0.5;
      addSolid(
        makeBox(
          `${opts.id}_${tag}_a`,
          alongX ? wx - offset : wx,
          opts.h * 0.5,
          alongX ? wz : wz - offset,
          alongX ? sideLen : t,
          opts.h,
          alongX ? t : sideLen,
          { material: opts.wallMat },
        ),
      );
      addSolid(
        makeBox(
          `${opts.id}_${tag}_b`,
          alongX ? wx + offset : wx,
          opts.h * 0.5,
          alongX ? wz : wz + offset,
          alongX ? sideLen : t,
          opts.h,
          alongX ? t : sideLen,
          { material: opts.wallMat },
        ),
      );
      // Lintel over doorway
      const lintelH = Math.max(0.5, opts.h - doorH);
      addSolid(
        makeBox(
          `${opts.id}_${tag}_lintel`,
          wx,
          doorH + lintelH * 0.5,
          wz,
          alongX ? doorW : t,
          lintelH,
          alongX ? t : doorW,
          { material: opts.wallMat },
        ),
      );
    };

    addSegmentedWall('wn', opts.cx, opts.cz - hd + t * 0.5, opts.w, true, Boolean(opts.doorNorth));
    addSegmentedWall('ws', opts.cx, opts.cz + hd - t * 0.5, opts.w, true, Boolean(opts.doorSouth));
    addSegmentedWall('ww', opts.cx - hw + t * 0.5, opts.cz, opts.d - t * 2, false, Boolean(opts.doorWest));
    addSegmentedWall('we', opts.cx + hw - t * 0.5, opts.cz, opts.d - t * 2, false, Boolean(opts.doorEast));

    // Roof slab (blocks sniper/shooter LOS vertically!)
    addSolid(
      makeBox(`${opts.id}_roof`, opts.cx, opts.h + 0.3, opts.cz, opts.w + 0.4, 0.6, opts.d + 0.4, {
        material: 'concrete',
      }),
    );
  };

  // (A) CENTRAL LOBBY (inside Spiral Core X: -6.5..6.5, Z: -6.5..6.5) — North & South doors!
  buildInteriorShell({
    id: 'lobby',
    cx: 0,
    cz: 0,
    w: 13.0,
    d: 13.0,
    h: 4.3,
    wallMat: 'glass',
    doorNorth: true,
    doorSouth: true,
  });
  // Lobby pillars & reception desk cover
  addSolid(makeBox('lobby_desk', 0, 0.52, -1.8, 3.6, 1.04, 1.1, { material: 'concrete' }));
  addSolid(makeBox('lobby_pillar_w', -3.6, 2.15, 2.2, 0.85, 4.3, 0.85, { material: 'concrete' }));
  addSolid(makeBox('lobby_pillar_e', 3.6, 2.15, 2.2, 0.85, 4.3, 0.85, { material: 'concrete' }));

  // =========================================================================
  // 3. 2-TURN DRIVABLE SPIRAL ROAD -> ROOFTOP PARKING (Y = 9.6m)
  // =========================================================================
  // Turn 1: Y = 0 -> 4.8 m; Turn 2: Y = 4.8 -> 9.6 m
  boxes.push(makeRampBox('sp_1_s', -7.2, 0.0, 10.2, 7.2, 1.2, 10.2, 5.6, 0.38, 'steel'));
  boxes.push(makeRampBox('sp_1_e', 10.2, 1.2, 7.2, 10.2, 2.4, -7.2, 5.6, 0.38, 'steel'));
  boxes.push(makeRampBox('sp_1_n', 7.2, 2.4, -10.2, -7.2, 3.6, -10.2, 5.6, 0.38, 'steel'));
  boxes.push(makeRampBox('sp_1_w', -10.2, 3.6, -7.2, -10.2, 4.8, 7.2, 5.6, 0.38, 'steel'));

  boxes.push(makeRampBox('sp_2_s', -7.2, 4.8, 10.2, 7.2, 6.0, 10.2, 5.6, 0.38, 'steel'));
  boxes.push(makeRampBox('sp_2_e', 10.2, 6.0, 7.2, 10.2, 7.2, -7.2, 5.6, 0.38, 'steel'));
  boxes.push(makeRampBox('sp_2_n', 7.2, 7.2, -10.2, -7.2, 8.4, -10.2, 5.6, 0.38, 'steel'));
  boxes.push(makeRampBox('sp_2_w', -10.2, 8.4, -7.2, -10.2, 9.6, 7.2, 5.6, 0.38, 'steel'));

  // Spiral corner flat landings (both turns)
  addSolid(makeBox('sp1_c_se', 10.2, 1.01, 10.2, 6.0, 0.38, 6.0, { material: 'concrete' }));
  addSolid(makeBox('sp1_c_ne', 10.2, 2.21, -10.2, 6.0, 0.38, 6.0, { material: 'concrete' }));
  addSolid(makeBox('sp1_c_nw', -10.2, 3.41, -10.2, 6.0, 0.38, 6.0, { material: 'concrete' }));
  addSolid(makeBox('sp1_c_sw', -10.2, 4.61, 10.2, 6.0, 0.38, 6.0, { material: 'concrete' }));

  addSolid(makeBox('sp2_c_se', 10.2, 5.81, 10.2, 6.0, 0.38, 6.0, { material: 'concrete' }));
  addSolid(makeBox('sp2_c_ne', 10.2, 7.01, -10.2, 6.0, 0.38, 6.0, { material: 'concrete' }));
  addSolid(makeBox('sp2_c_nw', -10.2, 8.21, -10.2, 6.0, 0.38, 6.0, { material: 'concrete' }));

  // Rooftop Parking Deck at Y = 9.6 m (leaves West arrival ramp sp_2_w open overhead until Z=+7.2)
  addSolid(makeBox('spiral_rooftop_parking', 2.95, 9.35, 0, 20.3, 0.5, 26.2, { material: 'concrete', zoneLabel: 'ПАРКОВКА НА КРЫШЕ' }));
  addSolid(makeBox('spiral_rooftop_apron', -10.15, 9.35, 10.15, 5.9, 0.5, 5.9, { material: 'concrete', zoneLabel: 'ПАРКОВКА НА КРЫШЕ' }));
  // Partial guardrails (gaps on edges — falling off is possible and your fault!)
  addSolid(makeBox('roof_rail_n', 2.0, 10.0, -12.9, 18.0, 0.8, 0.4, { material: 'steel' }));
  addSolid(makeBox('roof_rail_e', 12.9, 10.0, 0, 0.4, 0.8, 16.0, { material: 'steel' }));
  addSolid(makeBox('roof_rail_s', 2.5, 10.0, 12.9, 15.0, 0.8, 0.4, { material: 'steel' }));

  // =========================================================================
  // (B) SUPERMARKET (West-Mid Block North half: X: -39.5..-23.5, Z: -12.5..+0.5)
  // =========================================================================
  buildInteriorShell({
    id: 'supermarket',
    cx: -31.5,
    cz: -6.0,
    w: 16.0,
    d: 13.0,
    h: 4.3,
    wallMat: 'brick',
    doorEast: true,
    doorWest: true, // back exit into alley!
  });
  // Supermarket checkout counter + grocery aisles cover
  addSolid(makeBox('super_counter', -35.8, 0.52, -6.0, 1.4, 1.04, 4.4, { material: 'concrete' }));
  addSolid(makeBox('super_aisle_1', -30.5, 0.85, -8.5, 4.8, 1.7, 0.9, { material: 'steel' }));
  addSolid(makeBox('super_aisle_2', -30.5, 0.85, -3.5, 4.8, 1.7, 0.9, { material: 'steel' }));

  // (C) CORNER DINER (West-Mid South half: X: -39.5..-23.5, Z: +2..+12.5)
  buildInteriorShell({
    id: 'diner',
    cx: -31.5,
    cz: 7.2,
    w: 16.0,
    d: 10.4,
    h: 4.1,
    wallMat: 'glass',
    doorEast: true,
    doorSouth: true,
  });
  addSolid(makeBox('diner_counter', -35.2, 0.5, 7.2, 1.2, 1.0, 4.0, { material: 'concrete' }));
  addSolid(makeBox('diner_booth_1', -29.0, 0.45, 5.2, 2.2, 0.9, 1.2, { material: 'concrete' }));

  // (D) AUTO REPAIR GARAGE (East-Mid Block: X: +23.5..+39.5, Z: -12.5..+2)
  buildInteriorShell({
    id: 'garage',
    cx: 31.5,
    cz: -5.2,
    w: 16.0,
    d: 14.4,
    h: 4.6,
    wallMat: 'steel',
    doorWest: true,
    doorNorth: true, // Drive-through / back exit!
  });
  addSolid(makeBox('garage_lift_1', 33.5, 0.48, -7.8, 4.2, 0.96, 1.5, { material: 'steel' }));
  addSolid(makeBox('garage_bench', 36.8, 0.52, -2.0, 1.4, 1.04, 4.2, { material: 'steel' }));

  // (E) FRIENDLY SAFE HOUSE HQ (SW Block East half: X: -39.5..-24.5, Z: +20.5..+32)
  buildInteriorShell({
    id: 'safehouse',
    cx: -32.0,
    cz: 26.2,
    w: 15.0,
    d: 11.4,
    h: 4.2,
    wallMat: 'brick',
    doorEast: true,
    doorNorth: true,
  });
  addSolid(makeBox('safehouse_table', -33.2, 0.48, 25.0, 2.8, 0.96, 1.4, { material: 'concrete' }));

  // (F) BACK-ALLEY NIGHT CLUB (SE Block: X: +23.5..+39.5, Z: +20.5..+32.5)
  buildInteriorShell({
    id: 'club',
    cx: 31.5,
    cz: 26.5,
    w: 16.0,
    d: 12.0,
    h: 4.4,
    wallMat: 'brick',
    doorWest: true,
    doorNorth: true,
  });
  addSolid(makeBox('club_bar', 34.5, 0.54, 26.5, 1.3, 1.08, 5.2, { material: 'concrete' }));

  // Climbable Fire-Escape / Utility Buildings (Mid-rise rooftops you can climb OR jump onto)
  // NW Warehouse (X: -31.5, Z: -24.5, roof Y = 4.8 m)
  addSolid(makeBox('warehouse_nw', -31.5, 2.4, -24.5, 14.0, 4.8, 10.0, { material: 'brick', runnable: true, mountBandY: 1.85 }), { addTo2DCol: false });
  addSolid(makeBox('warehouse_ladder', -24.1, 2.4, -24.5, 0.9, 4.8, 2.6, { material: 'steel', climbable: true }));
  // East-Mid Roof Annex (X: +31.5, Z: +8.0, roof Y = 4.4 m)
  addSolid(makeBox('annex_e', 31.5, 2.2, 8.0, 14.0, 4.4, 8.5, { material: 'concrete', runnable: true, mountBandY: 1.85 }));
  addSolid(makeBox('annex_ladder', 24.1, 2.2, 8.0, 0.9, 4.4, 2.4, { material: 'steel', climbable: true }));

  // Street cover props (waist Jersey barriers & low-clearance crawl overhangs)
  addSolid(makeBox('street_bar_nw', -21.0, 0.44, -18.5, 3.6, 0.88, 0.75, { material: 'concrete' }), { blocksLos: false });
  addSolid(makeBox('street_bar_ne', 21.0, 0.44, -18.5, 3.6, 0.88, 0.75, { material: 'concrete' }), { blocksLos: false });
  addSolid(makeBox('street_bar_sw', -21.0, 0.44, 18.5, 3.6, 0.88, 0.75, { material: 'concrete' }), { blocksLos: false });
  addSolid(makeBox('street_bar_se', 21.0, 0.44, 18.5, 3.6, 0.88, 0.75, { material: 'concrete' }), { blocksLos: false });

  // Low-clearance crawlways (bottom Y = 0.78 m -> stand 1.78 m & crouch 1.15 m blocked, crawl 0.56 m passes cleanly & blocks overhead sniper LOS)
  const addCrawlOverhang = (id: string, cx: number, cz: number) => {
    addSolid(makeBox(`${id}_deck`, cx, 1.68, cz, 4.8, 1.8, 3.4, { material: 'steel' }), { blocksLos: true });
    addSolid(makeBox(`${id}_post_l`, cx - 2.2, 0.39, cz, 0.4, 0.78, 3.4, { material: 'steel' }), { blocksLos: true });
    addSolid(makeBox(`${id}_post_r`, cx + 2.2, 0.39, cz, 0.4, 0.78, 3.4, { material: 'steel' }), { blocksLos: true });
  };
  addCrawlOverhang('crawl_nw', -20.5, -27.0);
  addCrawlOverhang('crawl_ne', 20.5, -27.0);
  addCrawlOverhang('crawl_sw', -20.5, 27.0);
  addCrawlOverhang('crawl_se', 20.5, 27.0);

  // =========================================================================
  // 4. THREE TALL SKYSCRAPERS (22.6 - 25.0m) WITH PURE SKILL PARKOUR ROUTES
  //    Main vertical skyscraper cores are NON-CLIMBABLE (runnable: false, climbable: false)
  //    so you MUST execute the platforming/wall-run route to reach Sniper perches 4..6!
  // =========================================================================
  const skyscraperRoutes: Array<{ name: string; steps: Array<{ x: number; y: number; z: number }> }> = [];

  // --- SKYSCRAPER 1: NW TOWER (core X:-33.5, Z:-26.5, top Y=23.2m) ---
  addSolid(makeBox('sky_nw_core', -33.5, 14.0, -26.5, 8.5, 18.4, 8.5, { material: 'glass', runnable: false, climbable: false }), { addTo2DCol: false });
  const nwSteps: Array<[string, number, number, number, number, number, number, WallMaterialKind, boolean, boolean]> = [
    ['nw_step_1_canopy', -26.0, 6.8, -14.0, 4.5, 0.5, 4.2, 'steel', false, false],
    ['nw_step_2_fire', -28.0, 9.2, -19.5, 4.2, 0.5, 3.8, 'steel', false, false],
    ['nw_step_3_wallrun', -29.2, 11.4, -22.2, 0.8, 4.0, 8.5, 'concrete', true, false], // runnable wall!
    ['nw_step_4_scaf', -27.5, 13.0, -27.0, 3.8, 0.5, 4.2, 'steel', false, false],
    ['nw_step_5_hvac', -31.0, 15.6, -32.2, 4.2, 0.6, 3.8, 'concrete', false, false],
    ['nw_step_6_catwalk', -38.8, 18.2, -29.5, 3.6, 0.5, 5.2, 'steel', false, false],
    ['nw_step_7_balcony', -38.8, 20.8, -23.0, 3.8, 0.5, 4.2, 'concrete', false, false],
  ];
  for (const [id, x, topY, z, w, h, d, mat, run, clmb] of nwSteps) {
    addSolid(makeBox(id, x, topY - h * 0.5, z, w, h, d, { material: mat, runnable: run, climbable: clmb, mountBandY: run ? topY - 1.5 : undefined }));
  }
  skyscraperRoutes.push({
    name: 'NW Skyscraper',
    steps: [
      { x: -31.5, y: 4.8, z: -24.5 },
      { x: -26.0, y: 6.8, z: -14.0 },
      { x: -28.0, y: 9.2, z: -19.5 },
      { x: -27.5, y: 13.0, z: -27.0 },
      { x: -31.0, y: 15.6, z: -32.2 },
      { x: -38.8, y: 18.2, z: -29.5 },
      { x: -38.8, y: 20.8, z: -23.0 },
      { x: -33.5, y: 23.2, z: -26.5 },
    ],
  });

  // --- SKYSCRAPER 2: NE TOWER (core X:+33.5, Z:-26.0, top Y=25.0m) ---
  addSolid(makeBox('sky_ne_core', 33.5, 12.5, -26.0, 9.0, 25.0, 9.0, { material: 'glass', runnable: false, climbable: false }), { addTo2DCol: true });
  const neSteps: Array<[string, number, number, number, number, number, number, WallMaterialKind, boolean, boolean]> = [
    ['ne_step_1_bay', 27.5, 7.0, -15.5, 4.4, 0.5, 4.2, 'steel', false, false],
    ['ne_step_2_bridge', 27.5, 9.6, -21.5, 4.0, 0.5, 4.4, 'steel', false, false],
    ['ne_step_3_balcony', 27.5, 12.2, -28.0, 4.0, 0.5, 4.4, 'concrete', false, false],
    ['ne_step_4_wallrun', 33.5, 14.8, -31.2, 9.0, 4.2, 0.8, 'concrete', true, false],
    ['ne_step_5_scaf', 39.2, 16.8, -28.5, 3.6, 0.5, 4.4, 'steel', false, false],
    ['ne_step_6_bill', 39.2, 19.4, -22.2, 3.6, 0.5, 4.4, 'steel', false, false],
    ['ne_step_7_ladder', 38.4, 22.8, -25.8, 0.9, 4.6, 2.6, 'steel', false, true], // climbable final utility rack!
  ];
  for (const [id, x, topY, z, w, h, d, mat, run, clmb] of neSteps) {
    addSolid(makeBox(id, x, topY - h * 0.5, z, w, h, d, { material: mat, runnable: run, climbable: clmb, mountBandY: run ? topY - 1.5 : undefined }));
  }
  skyscraperRoutes.push({
    name: 'NE Skyscraper',
    steps: [
      { x: 31.5, y: 4.9, z: -5.2 },
      { x: 27.5, y: 7.0, z: -15.5 },
      { x: 27.5, y: 9.6, z: -21.5 },
      { x: 27.5, y: 12.2, z: -28.0 },
      { x: 39.2, y: 16.8, z: -28.5 },
      { x: 39.2, y: 19.4, z: -22.2 },
      { x: 33.5, y: 25.0, z: -26.0 },
    ],
  });

  // --- SKYSCRAPER 3: SW TOWER (core X:-33.0, Z:+27.0, top Y=22.6m) ---
  addSolid(makeBox('sky_sw_core', -33.0, 13.5, 27.0, 8.6, 18.2, 8.6, { material: 'brick', runnable: false, climbable: false }), { addTo2DCol: false });
  const swSteps: Array<[string, number, number, number, number, number, number, WallMaterialKind, boolean, boolean]> = [
    ['sw_step_1_awning', -27.2, 6.9, 15.5, 4.4, 0.5, 4.2, 'steel', false, false],
    ['sw_step_2_ledge', -27.2, 9.5, 22.0, 4.2, 0.5, 4.4, 'concrete', false, false],
    ['sw_step_3_wallrun', -28.2, 12.0, 27.0, 0.8, 4.2, 8.2, 'brick', true, false],
    ['sw_step_4_ac', -27.5, 14.4, 32.5, 4.0, 0.6, 4.0, 'steel', false, false],
    ['sw_step_5_crane', -34.0, 17.2, 32.5, 5.2, 0.5, 3.8, 'steel', false, false],
    ['sw_step_6_upper', -38.8, 19.9, 27.5, 3.8, 0.5, 4.6, 'concrete', false, false],
  ];
  for (const [id, x, topY, z, w, h, d, mat, run, clmb] of swSteps) {
    addSolid(makeBox(id, x, topY - h * 0.5, z, w, h, d, { material: mat, runnable: run, climbable: clmb, mountBandY: run ? topY - 1.5 : undefined }));
  }
  skyscraperRoutes.push({
    name: 'SW Skyscraper',
    steps: [
      { x: -32.0, y: 4.5, z: 26.2 },
      { x: -27.2, y: 6.9, z: 15.5 },
      { x: -27.2, y: 9.5, z: 22.0 },
      { x: -27.5, y: 14.4, z: 32.5 },
      { x: -34.0, y: 17.2, z: 32.5 },
      { x: -38.8, y: 19.9, z: 27.5 },
      { x: -33.0, y: 22.6, z: 27.0 },
    ],
  });

  // =========================================================================
  // 5. BUILD SCENE MESHES + INSTANCED PROPS + BUDGETED POINT LIGHTS (<= 6)
  // =========================================================================
  const group = new THREE.Group();
  group.name = 'CityscapeDistrict';
  const tex = createCourseTextures(maxAnisotropy);
  const roadTex = makeAsphaltRoadTexture();
  roadTex.anisotropy = maxAnisotropy;

  const disposables: Array<{ dispose: () => void }> = [tex, roadTex];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => { disposables.push(g); return g; };
  const trackMat = <T extends THREE.Material>(m: T): T => { disposables.push(m); return m; };

  const asphaltMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0x262d38,
    map: roadTex,
    roughness: 0.42, // wet dark night asphalt sheen
    metalness: 0.14,
  }));
  const concreteMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0x6c7480,
    map: tex.concreteMap,
    normalMap: tex.concreteNormal,
    roughnessMap: tex.concreteRoughness,
    roughness: 0.88,
    metalness: 0.08,
  }));
  const brickMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0x6f554f,
    map: tex.brickMap,
    normalMap: tex.brickNormal,
    roughnessMap: tex.brickRoughness,
    roughness: 0.92,
    metalness: 0.05,
  }));
  const glassMat = trackMat(new THREE.MeshPhysicalMaterial({
    color: 0x3b5875,
    map: tex.glassMap,
    roughness: 0.18,
    metalness: 0.35,
    transparent: true,
    opacity: 0.84,
    clearcoat: 0.85,
  }));
  const steelMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0x525e6e,
    map: tex.steelMap,
    roughnessMap: tex.steelRoughness,
    roughness: 0.52,
    metalness: 0.65,
  }));
  const climbMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0x7aa2c4,
    map: tex.climbMap,
    normalMap: tex.climbNormal,
    roughnessMap: tex.climbRoughness,
    roughness: 0.6,
    metalness: 0.45,
  }));
  const stripeMat = trackMat(new THREE.MeshStandardMaterial({
    map: tex.mountStripeMap,
    emissive: 0xd97706,
    emissiveIntensity: 0.28,
    roughness: 0.5,
  }));
  const sodiumGlowMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xf59e0b,
    emissiveIntensity: 2.1,
    roughness: 0.25,
  }));
  const alarmRedMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xdc2626,
    emissiveIntensity: 2.3,
    roughness: 0.22,
  }));

  // Visual street markings & road asphalt are rendered directly by ug_ceil_* street slabs (top flush at Y=0)
  const hitMeshes: THREE.Object3D[] = [];

  // Render every CourseBox & track rungs
  const rungTransforms: Array<{ x: number; y: number; z: number; rotY: number; len: number }> = [];
  for (let i = 0; i < boxes.length; i++) {
    const box = boxes[i];
    const w = box.halfExtents.x * 2;
    const h = box.halfExtents.y * 2;
    const d = box.halfExtents.z * 2;
    const mat =
      box.id.startsWith('ug_ceil_') || box.id.startsWith('ug_floor') || box.id.startsWith('ramp_tunnel')
        ? asphaltMat
        : box.climbable ? climbMat
          : box.materialKind === 'glass' ? glassMat
            : box.materialKind === 'brick' ? brickMat
              : box.materialKind === 'steel' ? steelMat
                : concreteMat;
    const geo = trackGeo(new THREE.BoxGeometry(w, h, d));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(box.center);
    mesh.rotation.order = 'YXZ';
    mesh.rotation.y = box.yawRad;
    mesh.rotation.x = box.pitchRad;
    mesh.castShadow = box.center.y > 0.2 && box.materialKind !== 'glass';
    mesh.receiveShadow = true;
    mesh.name = box.id;
    group.add(mesh);
    hitMeshes.push(mesh);

    if (box.runnable && box.mountBandY !== undefined) {
      const bandGeo = trackGeo(new THREE.BoxGeometry(w + 0.05, 0.3, Math.max(0.4, d - 0.8)));
      const band = new THREE.Mesh(bandGeo, stripeMat);
      band.position.set(0, box.mountBandY - box.center.y, 0);
      mesh.add(band);
    }
    if (box.climbable) {
      const isXBroad = d >= w;
      const spanLen = isXBroad ? d - 0.4 : w - 0.4;
      const offsetFace = (isXBroad ? w : d) * 0.5 + 0.04;
      for (let ry = -h * 0.5 + 0.7; ry <= h * 0.5 - 0.5; ry += 0.62) {
        for (const fSign of [-1, 1]) {
          const lx = isXBroad ? fSign * offsetFace : 0;
          const lz = isXBroad ? 0 : fSign * offsetFace;
          rungTransforms.push({
            x: box.center.x + lx * box.cosYaw + lz * box.sinYaw,
            y: box.center.y + ry,
            z: box.center.z - lx * box.sinYaw + lz * box.cosYaw,
            rotY: box.yawRad + (isXBroad ? Math.PI * 0.5 : 0),
            len: spanLen,
          });
        }
      }
    }
  }

  // Instanced climbable steel rungs
  if (rungTransforms.length > 0) {
    const rungGeo = trackGeo(new THREE.BoxGeometry(1, 0.055, 0.065));
    const rungInst = new THREE.InstancedMesh(rungGeo, steelMat, rungTransforms.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < rungTransforms.length; i++) {
      const rt = rungTransforms[i];
      dummy.position.set(rt.x, rt.y, rt.z);
      dummy.rotation.set(0, rt.rotY, 0);
      dummy.scale.set(rt.len, 1, 1);
      dummy.updateMatrix();
      rungInst.setMatrixAt(i, dummy.matrix);
    }
    rungInst.instanceMatrix.needsUpdate = true;
    rungInst.computeBoundingSphere();
    group.add(rungInst);
  }

  // Neutral zero-branding procedural building signs (no artist names/logos!)
  const signs: Array<[string, string, string, number, number, number, number]> = [
    ['ПРОДУКТЫ 24', '#162822', '#4ade80', -23.3, 3.4, -6.0, Math.PI * 0.5],
    ['АВТОСЕРВИС', '#1d2430', '#fbbf24', 23.3, 3.6, -5.2, -Math.PI * 0.5],
    ['СТОЛОВАЯ', '#291e1a', '#f59e0b', -23.3, 3.3, 7.2, Math.PI * 0.5],
    ['НОЧНОЙ КЛУБ', '#241423', '#e879f9', 23.3, 3.5, 26.5, -Math.PI * 0.5],
    ['ВЕСТИБЮЛЬ', '#15202b', '#60a5fa', 0, 3.5, 6.7, 0],
    ['ШТАБ', '#132a1c', '#22c55e', -24.3, 3.4, 26.2, Math.PI * 0.5],
  ];
  for (const [label, bg, acc, sx, sy, sz, rotY] of signs) {
    const sTex = makeBillboardTexture(label, bg, acc);
    disposables.push(sTex);
    const sMat = trackMat(new THREE.MeshBasicMaterial({ map: sTex }));
    const sGeo = trackGeo(new THREE.PlaneGeometry(3.8, 1.35));
    const sMesh = new THREE.Mesh(sGeo, sMat);
    sMesh.position.set(sx, sy, sz);
    sMesh.rotation.y = rotY;
    group.add(sMesh);
  }

  // Instanced Streetlight Poles + Lantern Heads (16 poles around avenues)
  const poleCoords: Array<[number, number]> = [
    [-41, -34], [-18, -34], [18, -34], [41, -34],
    [-41, 34], [-18, 34], [18, 34], [41, 34],
    [-41, -13], [-41, 13], [41, -13], [41, 13],
    [-19, -15], [19, -15], [-19, 15], [19, 15],
  ];
  const poleGeo = trackGeo(new THREE.CylinderGeometry(0.09, 0.12, 6.2, 6));
  const lampGeo = trackGeo(new THREE.BoxGeometry(0.95, 0.14, 0.36));
  const poleInst = new THREE.InstancedMesh(poleGeo, steelMat, poleCoords.length);
  const lampInst = new THREE.InstancedMesh(lampGeo, sodiumGlowMat, poleCoords.length);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < poleCoords.length; i++) {
    const [px, pz] = poleCoords[i];
    dummy.position.set(px, 3.1, pz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(i, dummy.matrix);
    dummy.position.set(px, 6.25, pz);
    dummy.updateMatrix();
    lampInst.setMatrixAt(i, dummy.matrix);
  }
  poleInst.instanceMatrix.needsUpdate = true;
  lampInst.instanceMatrix.needsUpdate = true;
  poleInst.computeBoundingSphere();
  lampInst.computeBoundingSphere();
  group.add(poleInst, lampInst);

  // Instanced Underground Sodium Light Strips (16 strips along tunnel loop)
  const ugLights: Array<[number, number]> = [
    [0, -18], [0, 0], [0, 18],
    [-31, -24], [-31, 0], [-31, 24],
    [31, -24], [31, 0], [31, 24],
    [-16, -26], [16, -26], [-16, 26], [16, 26],
  ];
  const ugStripGeo = trackGeo(new THREE.BoxGeometry(1.8, 0.12, 0.45));
  const ugStripInst = new THREE.InstancedMesh(ugStripGeo, sodiumGlowMat, ugLights.length);
  for (let i = 0; i < ugLights.length; i++) {
    dummy.position.set(ugLights[i][0], -1.08, ugLights[i][1]);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    ugStripInst.setMatrixAt(i, dummy.matrix);
  }
  ugStripInst.instanceMatrix.needsUpdate = true;
  ugStripInst.computeBoundingSphere();
  group.add(ugStripInst);

  // Red roof/alarm beacons at sniper perches & tunnel portals
  const beaconGeo = trackGeo(new THREE.SphereGeometry(0.18, 8, 6));
  const alarmPositions: Array<[number, number, number]> = [
    [0, 10.6, -12.8],
    [-33.5, 23.6, -26.5],
    [33.5, 25.4, -26.0],
    [-33.0, 23.0, 27.0],
    [0, 0.9, -42.5],
    [0, 0.9, 42.5],
  ];
  const alarmInst = new THREE.InstancedMesh(beaconGeo, alarmRedMat, alarmPositions.length);
  for (let i = 0; i < alarmPositions.length; i++) {
    dummy.position.set(alarmPositions[i][0], alarmPositions[i][1], alarmPositions[i][2]);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    alarmInst.setMatrixAt(i, dummy.matrix);
  }
  alarmInst.instanceMatrix.needsUpdate = true;
  alarmInst.computeBoundingSphere();
  group.add(alarmInst);

  // Strictly 6 budgeted PointLights (NO castShadow on PointLights for 60 fps Chromebook performance)
  const ptLights: Array<[number, number, number, number, number, number]> = [
    [0xfde68a, 14, 24, -31.5, 3.6, -6.0],   // Supermarket warm interior
    [0x4ade80, 11, 18, -32.0, 3.4, 26.2],   // Safe House friendly green glow
    [0x93c5fd, 13, 24, 0, 3.7, 0],          // Central Lobby cool interior
    [0xf59e0b, 16, 28, 0, -1.8, -22.0],     // Underground North sodium
    [0xf59e0b, 16, 28, 0, -1.8, 22.0],      // Underground South sodium
    [0xfdba74, 14, 24, 31.5, 3.8, -5.2],    // Auto Repair Garage sodium
  ];
  for (const [col, intensity, dist, lx, ly, lz] of ptLights) {
    const pl = new THREE.PointLight(col, intensity, dist, 1.5);
    pl.position.set(lx, ly, lz);
    group.add(pl);
  }

  // Floating green faction beacon emblem above Friendly Associate inside Safe House (-28.5, 2.35, 26.2)
  const factionMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x22c55e, wireframe: false }));
  const factionDiamond = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.28, 0)), factionMat);
  factionDiamond.position.set(-28.5, 2.55, 26.2);
  group.add(factionDiamond);

  // Build wall-run CourseSpec + worldRayTargets
  const wallBoxMap = new Map<string, CourseBox>();
  for (const b of boxes) wallBoxMap.set(b.id, b);

  const worldRayTargets: FpsRayTarget[] = boxes
    .filter((b) => b.center.y > -5.5 && b.halfExtents.y < 14)
    .map((b) => {
      const c = Math.abs(b.cosYaw);
      const s = Math.abs(b.sinYaw);
      const ex = b.halfExtents.x * c + b.halfExtents.z * s;
      const ez = b.halfExtents.x * s + b.halfExtents.z * c;
      const ey = b.pitchRad === 0 ? b.halfExtents.y : b.halfExtents.y + Math.abs(b.sinPitch) * b.halfExtents.z;
      return {
        id: b.id,
        agentId: `world:${b.id}`,
        kind: 'world' as const,
        bounds: new THREE.Box3(
          new THREE.Vector3(b.center.x - ex, b.center.y - ey, b.center.z - ez),
          new THREE.Vector3(b.center.x + ex, b.center.y + ey, b.center.z + ez),
        ),
      };
    });

  const courseSpec: WallRunCourseSpec = {
    spawnPosition: new THREE.Vector3(-18.0, 0, 38.0), // Facing North on West Cross Ave
    spawnYawRad: 0,
    fallRespawnY: -12.0,
    boxes,
    targets: [],
    checkpoints: [
      { id: 'cp_street', label: 'УЛИЦА', position: new THREE.Vector3(-18.0, 0, 38.0), yawRad: 0 },
      { id: 'cp_spiral', label: 'СПИРАЛЬ', position: new THREE.Vector3(0, 9.6, 5.0), yawRad: 0 },
      { id: 'cp_underground', label: 'ПОДЗЕМКА', position: new THREE.Vector3(-28.0, -5.2, 0), yawRad: 0 },
    ],
  };

  const courseScene: CourseBuildResult = {
    group,
    hitMeshes,
    targetMeshes: new Map(),
    flashTargetHit: () => {},
    update: (_dt: number, elapsed: number) => {
      factionDiamond.rotation.y = elapsed * 1.9;
      factionDiamond.position.y = 2.55 + Math.sin(elapsed * 2.8) * 0.14;
    },
    dispose: () => {
      for (const d of disposables) d.dispose();
      group.clear();
    },
  };

  // =========================================================================
  // 6. GAMEPLAY SPAWN ROSTERS (VEHICLES, TRAFFIC LANES, ZOMBIES, SNIPERS, ECONOMY)
  // =========================================================================
  const trafficLanes: CityscapeTrafficLane[] = [
    {
      id: 'street_outer_ccw',
      y: 0,
      speedMps: 9.5,
      underground: false,
      points: [
        { x: -46, z: 38.5 },
        { x: 46, z: 38.5 },
        { x: 46, z: -38.5 },
        { x: -46, z: -38.5 },
      ],
    },
    {
      id: 'street_inner_loop',
      y: 0,
      speedMps: 8.2,
      underground: false,
      points: [
        { x: -18, z: 16.5 },
        { x: 18, z: 16.5 },
        { x: 18, z: -16.5 },
        { x: -18, z: -16.5 },
      ],
    },
    {
      id: 'underground_loop',
      y: -5.2,
      speedMps: 8.6,
      underground: true,
      points: [
        { x: -33, z: 24 },
        { x: 33, z: 24 },
        { x: 33, z: -24 },
        { x: -33, z: -24 },
      ],
    },
  ];

  const vehicleSlots: CityscapeVehicleSlot[] = [
    // Parked / break-in cars along curbs & Rooftop Parking
    { archetype: 'coupe', paintHex: '#9f1239', x: -15.2, y: 0, z: 34.5, yaw: 0, occupied: false, kind: 'parked' },
    { archetype: 'sedan', paintHex: '#334155', x: -25.5, y: 0, z: 16.5, yaw: Math.PI * 0.5, occupied: false, kind: 'parked' },
    { archetype: 'suv', paintHex: '#1e293b', x: 18.0, y: 0, z: 35.0, yaw: Math.PI, occupied: false, kind: 'parked' },
    { archetype: 'pickup', paintHex: '#3f6212', x: 39.0, y: 0, z: -15.5, yaw: -Math.PI * 0.5, occupied: false, kind: 'parked' },
    { archetype: 'coupe', paintHex: '#ca8a04', x: 3.5, y: 9.6, z: 3.5, yaw: Math.PI * 0.75, occupied: false, kind: 'parked' }, // Rooftop parking muscle car!
    // Slow occupied enemy / turf cars (usurpable with [Y] when <= 4.5 m/s)
    { archetype: 'patrol', paintHex: '#111827', x: -18.0, y: 0, z: -8.0, yaw: 0, occupied: true, kind: 'enemy', patrolLaneId: 'street_inner_loop' },
    { archetype: 'suv', paintHex: '#374151', x: 46.0, y: 0, z: 12.0, yaw: Math.PI, occupied: true, kind: 'enemy', patrolLaneId: 'street_outer_ccw' },
    // Ambient civilian traffic (street + 2 underground)
    { archetype: 'taxi', paintHex: '#eab308', x: -46.0, y: 0, z: -18.0, yaw: Math.PI, occupied: true, kind: 'civilian', patrolLaneId: 'street_outer_ccw' },
    { archetype: 'sedan', paintHex: '#64748b', x: 12.0, y: 0, z: -38.5, yaw: -Math.PI * 0.5, occupied: true, kind: 'civilian', patrolLaneId: 'street_outer_ccw' },
    { archetype: 'sedan', paintHex: '#475569', x: -33.0, y: -5.2, z: -12.0, yaw: Math.PI, occupied: true, kind: 'civilian', patrolLaneId: 'underground_loop' },
    { archetype: 'taxi', paintHex: '#ca8a04', x: 33.0, y: -5.2, z: 10.0, yaw: 0, occupied: true, kind: 'civilian', patrolLaneId: 'underground_loop' },
    // The unmarked Bratva Snatch Van
    { archetype: 'van', paintHex: '#16191e', x: 46.0, y: 0, z: -36.0, yaw: -Math.PI * 0.5, occupied: true, kind: 'snatch_van' },
  ];

  const edgeSpawnPoints = [
    { x: -18, y: 0, z: -38 }, { x: 18, y: 0, z: -38 },
    { x: -46, y: 0, z: -16 }, { x: -46, y: 0, z: 16 },
    { x: 46, y: 0, z: -16 }, { x: 46, y: 0, z: 16 },
    { x: -18, y: 0, z: 16 }, { x: 18, y: 0, z: 16 },
    { x: -18, y: 0, z: -16 }, { x: 18, y: 0, z: -16 },
  ];

  const undergroundSpawnPoints = [
    { x: -33, y: -5.2, z: 0 },
    { x: 33, y: -5.2, z: 0 },
    { x: 0, y: -5.2, z: -14 },
    { x: 0, y: -5.2, z: 14 },
  ];

  const shooterSpawnPoints: CityscapeMapResult['shooterSpawnPoints'] = [
    { x: -20, y: 0, z: -18, faction: 'voronov' },
    { x: 20, y: 0, z: -18, faction: 'korsakov' },
    { x: 20, y: 0, z: 18, faction: 'sokolov' },
    { x: 26, y: -5.2, z: 0, faction: 'rival' }, // Underground shooter nest!
  ];

  const trunkDropZones: CityscapeMapResult['trunkDropZones'] = [
    { id: 'drop_voronov', label: 'ВОРОНОВЫ (СЕВЕР)', x: -19.5, y: 0, z: -35.5, family: 'voronov' },
    { id: 'drop_korsakov', label: 'КОРСАКОВЫ (ГАРАЖ)', x: 20.5, y: 0, z: -6.0, family: 'korsakov' },
    { id: 'drop_sokolov', label: 'СОКОЛОВЫ (КЛУБ)', x: 20.5, y: 0, z: 26.5, family: 'sokolov' },
  ];

  const dealerSpots: CityscapeNpcSlot[] = [
    { id: 'dealer_w', x: -44.0, y: 0, z: -16.0, yaw: 1.5, label: 'СКУПЩИК (ЗАПАД)' },
    { id: 'dealer_ug', x: -34.0, y: -5.2, z: -24.0, yaw: 0.4, label: 'ДИЛЕР (ПОДЗЕМКА)' },
  ];

  const buyerSpots: CityscapeNpcSlot[] = [
    { id: 'buyer_1', x: -14.5, y: 0, z: 20.5, yaw: 0, label: 'ПОКУПАТЕЛЬ' },
    { id: 'buyer_2', x: 14.5, y: 0, z: -20.5, yaw: 3.1, label: 'ПОКУПАТЕЛЬ' },
    { id: 'buyer_3', x: 43.0, y: 0, z: 15.0, yaw: -1.5, label: 'ПОКУПАТЕЛЬ' },
  ];

  const undergroundDumpPoints = [
    { x: -33.0, y: -5.2, z: 0.0, yaw: 0 },
    { x: 33.0, y: -5.2, z: 0.0, yaw: Math.PI },
  ];

  const vanSpawnPoints = [
    { x: 46.0, y: 0, z: -38.5, yaw: -Math.PI * 0.5, underground: false },
    { x: -46.0, y: 0, z: -38.5, yaw: Math.PI * 0.5, underground: false },
    { x: 46.0, y: 0, z: 38.5, yaw: -Math.PI * 0.5, underground: false },
    { x: -33.0, y: -5.2, z: -24.0, yaw: 0, underground: true },
  ];

  const lootSpots = [
    { x: -31.5, y: 4.8, z: -24.5 },
    { x: 0, y: 9.6, z: 0 },
    { x: -33.5, y: 23.2, z: -26.5 },
    { x: 33.5, y: 25.0, z: -26.0 },
    { x: -33.0, y: 22.6, z: 27.0 },
    { x: 0, y: -5.2, z: 0 },
  ];

  return {
    courseSpec,
    courseScene,
    collisionWorld,
    worldRayTargets,
    edgeSpawnPoints,
    undergroundSpawnPoints,
    shooterSpawnPoints,
    sniperPerches: CITYSCAPE_SNIPER_PERCHES,
    vehicleSlots,
    trafficLanes,
    interiors: CITYSCAPE_INTERIORS,
    friendlyAssociatePos: { x: -28.5, y: 0, z: 26.2, yaw: -Math.PI * 0.5 },
    supermarketCounterPos: { x: -34.2, y: 0, z: -6.0 },
    trunkDropZones,
    dealerSpots,
    buyerSpots,
    undergroundDumpPoints,
    vanSpawnPoints,
    lootSpots,
    skyscraperRoutes,
    bounds: CITYSCAPE_BOUNDS,
  };
}
