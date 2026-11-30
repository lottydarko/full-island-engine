// THE HOTEL — 1970s Soviet RED AND WHITE panel hotel procedural architecture.
// Upgraded for Consolidated Follow-Up (Nov 29):
//   - Level 1 = 100 rooms (Floor 0 Fancy Lobby + Floors 1..10 x 10 rooms + Roof; +2 floors per level)
//   - THE STAIRS ALWAYS WORK: West and East stair cores run continuously Floor 0 -> Roof (zero barricades)
//   - Open windows, exterior North ledges, scaffold bridges, and Annex Wing with enterable sniper nests
//     remain fully intact as the fast, exposed, unwatched alternate route
//   - WORKING ELEVATOR: vertical shaft Floor 0 <-> Top Room Floor, call buttons on every floor,
//     sliding cab & hoistway doors, smooth eased ride physics, audible arrival bell
//   - FANCY LOBBY: veined marble floor, 3 ornate brass-and-crystal chandeliers, crimson carpet runner,
//     potted palms, velvet lounge armchairs, marble-and-brass Concierge Altar under АДМИНИСТРАТОР
//   - 100 WORKING HINGED DOORS (closed | open | left_open | broken) with honest LOS & collision toggle
//   - RICH INTERIOR DETAIL & ALTITUDE CLASS: damp-stained Soviet wallpaper, wainscot trim, sconces,
//     framed constructivist prints, partitioned tiled bathrooms, weighted furniture, varied guest traces
//   - Floor streaming law: `floorGroups[f]` wakes ONLY `f - 1`, `f`, `f + 1`.

import * as THREE from 'three';
import { CollisionWorld, type ColliderBox3D } from '../sim/collisionWorld';
import type { FpsRayTarget } from '../sim/fpsBridge';
import type { CourseBox } from './courseData';

export const HOTEL_FLOOR_H = 3.6;
export const HOTEL_SLAB_T = 0.28;
export const HOTEL_WALL_T = 0.28;

// Main Hotel footprint: X in [-22, +22], Z in [-8.5, +8.5]
export const HOTEL_MIN_X = -22;
export const HOTEL_MAX_X = 22;
export const HOTEL_MIN_Z = -8.5;
export const HOTEL_MAX_Z = 8.5;
export const HOTEL_CORRIDOR_HALF_Z = 2.0; // Z in [-2.0, +2.0]
export const HOTEL_BAY_START_X = -17.5;
export const HOTEL_BAY_W = 7.0; // 5 bays => [-17.5, +17.5]
export const HOTEL_BAYS_PER_SIDE = 5; // 5 North + 5 South = 10 rooms per floor

// Exterior North Ledge: Z in [-10.4, -8.5]
export const HOTEL_LEDGE_MIN_Z = -10.4;

// Annex Wing under construction: X in [-17.5, +17.5], Z in [-23.5, -15.5]
export const ANNEX_MIN_X = -17.5;
export const ANNEX_MAX_X = 17.5;
export const ANNEX_MIN_Z = -23.5;
export const ANNEX_MAX_Z = -15.5;

// Elevator shaft embedded cleanly in South-East corner of East Stairwell core:
// X in [19.2, 21.8] (cx=20.5, w=2.6), Z in [5.8, 8.4] (cz=7.1, d=2.6), opening North at Z=5.8
export const ELEVATOR_CX = 20.5;
export const ELEVATOR_CZ = 7.1;
export const ELEVATOR_W = 2.52;
export const ELEVATOR_D = 2.52;
export const ELEVATOR_DOOR_Z = 5.84;

export type HotelDoorState = 'locked' | 'closed' | 'open' | 'left_open' | 'broken';
export type HotelAltitudeClass = 'low' | 'mid' | 'high';

export interface HotelRoomDescriptor {
  roomNumber: string; // e.g. '101'..'110', ..., '1001'..'1010'
  floor: number;
  side: 'north' | 'south';
  bayIndex: number; // 0..4
  altitudeClass: HotelAltitudeClass;
  isHomeRoom: boolean;
  isPenthouse: boolean;
  hasOpenWindow: boolean;
  occupantCount: number; // 0 (empty), 1 (single), 2 (couple), 3-4 (party)
  doorState: HotelDoorState;
  doorOpenFrac: number; // 0 = closed, 1 = fully swung open
  doorPivot: THREE.Group | null;
  center: { x: number; y: number; z: number };
  doorPos: { x: number; y: number; z: number };
  phonePos: { x: number; y: number; z: number };
  closetPos: { x: number; y: number; z: number; facingYaw: number };
  closetDoorPivot: THREE.Group | null;
  phoneLedMesh: THREE.Mesh | null;
  windowPos: { x: number; y: number; z: number } | null;
}

export interface HotelElevatorState {
  currentY: number;
  currentFloor: number;
  targetFloor: number;
  maxFloor: number;
  velocityY: number;
  doorOpenFrac: number; // 0 = closed, 1 = fully open
  phase: 'idle_open' | 'closing' | 'moving' | 'opening';
  dwellTimer: number;
  bellJustRang: boolean;
  cabGroup: THREE.Group;
  callPositionsByFloor: Array<{ x: number; y: number; z: number }>;
  cabCenter: { x: number; z: number };
}

export interface HotelSniperNest {
  id: string;
  floor: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  windowCenter: { x: number; y: number; z: number };
}

export interface HotelTrafficCar {
  group: THREE.Group;
  lane: 'south' | 'north' | 'west' | 'east';
  pos: number; // scalar coordinate along lane
  dir: 1 | -1;
  speed: number;
  x: number;
  z: number;
  yaw: number;
}

export interface HotelWalkWaypoint {
  label: string;
  floor: number;
  x: number;
  y: number;
  z: number;
  kind: 'room' | 'corridor' | 'stair' | 'window' | 'ledge' | 'bridge' | 'annex' | 'roof' | 'elevator';
}

export interface HotelMapData {
  level: number;
  storyCount: number; // Floors 0..(storyCount-1) + Roof at storyCount (Level 1 => 11 => 10 room floors = 100 rooms)
  roofY: number;
  root: THREE.Group;
  floorGroups: THREE.Group[];
  floorLights: THREE.PointLight[][];
  boxes: CourseBox[];
  collisionWorld: CollisionWorld;
  worldRayTargets: FpsRayTarget[];
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  spawnPos: THREE.Vector3;
  spawnYaw: number;
  homeRoom: HotelRoomDescriptor;
  workbenchPos: THREE.Vector3;
  homeCabinetPos: THREE.Vector3;
  conciergePos: THREE.Vector3;
  lobbyEntrancePos: THREE.Vector3;
  dumpsterPos: THREE.Vector3;
  firePitPos: THREE.Vector3;
  riverPos: THREE.Vector3;
  highwayBounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  highwaySentryPositions: Array<{ x: number; y: number; z: number; yaw: number }>;
  trafficCars: HotelTrafficCar[];
  roofExtractionPos: THREE.Vector3;
  roofBeaconLight: THREE.PointLight | null;
  redStarMesh: THREE.Mesh | null;
  rooms: HotelRoomDescriptor[];
  roomsByFloor: HotelRoomDescriptor[][];
  sniperNests: HotelSniperNest[];
  corridorSpawnsByFloor: Array<Array<{ x: number; y: number; z: number }>>;
  ledgeSpawnsByFloor: Array<Array<{ x: number; y: number; z: number }>>;
  annexSpawnsByFloor: Array<Array<{ x: number; y: number; z: number }>>;
  stairwellSpawnsByFloor: Array<{ west: { x: number; y: number; z: number }; east: { x: number; y: number; z: number } }>;
  walkRouteToRoof: HotelWalkWaypoint[];
  elevator: HotelElevatorState;
  activeFloor: number;
  awakeFloors: number[];
  setActiveFloor: (floorIdx: number) => number[];
  setRoomDoorState: (roomNumber: string, state: HotelDoorState) => boolean;
  updateDoors: (dt: number) => void;
  updateTraffic: (dt: number, elapsed: number) => void;
  commandElevatorToFloor: (floorIdx: number) => boolean;
  stepElevator: (dt: number) => { deltaY: number; bellRang: boolean; cabY: number; currentFloor: number };
  isPointInElevatorCab: (x: number, y: number, z: number) => boolean;
  getFloorIndexAtY: (y: number) => number;
  sampleFloorY: (x: number, curY: number, z: number) => number;
  dispose: () => void;
}

export function getHotelStoryCountForLevel(level: number): number {
  const lv = Math.max(1, Math.floor(level));
  // Section 2 Law: Level 1 = 100 rooms (Floor 0 Lobby + Floors 1..10 x 10 rooms = 100 rooms + Roof at 11)
  // Every level adds +2 stories up to 15 stories + Roof (140 rooms).
  return Math.min(15, 11 + (lv - 1) * 2);
}

interface HotelTextures {
  panelWhite: THREE.CanvasTexture | null;
  panelRed: THREE.CanvasTexture | null;
  rawConcrete: THREE.CanvasTexture | null;
  carpetRed: THREE.CanvasTexture | null;
  carpetLobby: THREE.CanvasTexture | null;
  lobbyMarble: THREE.CanvasTexture | null;
  wallpaperLow: THREE.CanvasTexture | null;
  wallpaperMid: THREE.CanvasTexture | null;
  wallpaperHigh: THREE.CanvasTexture | null;
  bathroomTile: THREE.CanvasTexture | null;
  roomCarpet: THREE.CanvasTexture | null;
  artPrintA: THREE.CanvasTexture | null;
  artPrintB: THREE.CanvasTexture | null;
  signHotel: THREE.CanvasTexture | null;
  signAdmin: THREE.CanvasTexture | null;
  signRoof: THREE.CanvasTexture | null;
  signElevator: THREE.CanvasTexture | null;
  dispose: () => void;
}

function makeCanvasTex(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX = 1,
  repeatY = 1,
  maxAnisotropy = 4,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

function createHotelTextures(maxAnisotropy: number): HotelTextures {
  const all: THREE.CanvasTexture[] = [];
  const keep = (t: THREE.CanvasTexture | null) => {
    if (t) all.push(t);
    return t;
  };

  // 1970s Soviet white precast concrete panel with dark expansion joints & cold weather streaks
  const panelWhite = keep(
    makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#e5e2dc';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 650; i++) {
        const x = (i * 53) % w;
        const y = (i * 97) % h;
        const v = 205 + ((i * 19) % 28);
        ctx.fillStyle = `rgba(${v - 25}, ${v - 26}, ${v - 28}, 0.25)`;
        ctx.fillRect(x, y, 2, 2);
      }
      ctx.fillStyle = 'rgba(70, 74, 80, 0.14)';
      for (let x = 16; x < w; x += 38) {
        ctx.fillRect(x, 0, 5, h * (0.35 + ((x * 7) % 50) / 100));
      }
      ctx.strokeStyle = '#6f7276';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, w - 4, h - 4);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.5);
      ctx.lineTo(w, h * 0.5);
      ctx.moveTo(w * 0.5, 0);
      ctx.lineTo(w * 0.5, h);
      ctx.stroke();
    }, 1, 1, maxAnisotropy),
  );

  // Soviet constructivist crimson red accent panels
  const panelRed = keep(
    makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#a81c1c';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(20, 4, 4, 0.16)';
      for (let i = 0; i < 420; i++) {
        ctx.fillRect((i * 41) % w, (i * 83) % h, 3, 2);
      }
      ctx.fillStyle = '#ebe7df';
      ctx.fillRect(0, 12, w, 6);
      ctx.fillRect(0, h - 18, w, 6);
      ctx.strokeStyle = '#5e1010';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, w - 4, h - 4);
    }, 1, 1, maxAnisotropy),
  );

  // Raw unfinished Annex construction concrete
  const rawConcrete = keep(
    makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#8b8d8e';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 800; i++) {
        const x = (i * 61) % w;
        const y = (i * 113) % h;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(40,42,45,0.22)' : 'rgba(180,182,184,0.16)';
        ctx.fillRect(x, y, 3, 3);
      }
      ctx.fillStyle = '#47494c';
      for (let y = 32; y < h; y += 64) {
        for (let x = 32; x < w; x += 64) {
          ctx.beginPath();
          ctx.arc(x, y, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }, 1, 1, maxAnisotropy),
  );

  // Corridor crimson runner carpet with white constructivist geometric border
  const carpetRed = keep(
    makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#79171a';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#dfd9cf';
      ctx.fillRect(0, 14, w, 10);
      ctx.fillRect(0, h - 24, w, 10);
      ctx.fillStyle = '#b99345';
      ctx.fillRect(0, 28, w, 4);
      ctx.fillRect(0, h - 32, w, 4);
      // Woven Soviet diamond motif
      ctx.fillStyle = '#581013';
      for (let x = 0; x < w; x += 32) {
        ctx.fillRect(x + 6, 44, 18, h - 88);
      }
      ctx.fillStyle = 'rgba(20, 8, 8, 0.14)';
      for (let i = 0; i < 320; i++) {
        ctx.fillRect((i * 47) % w, (i * 73) % h, 2, 2);
      }
    }, 6, 1, maxAnisotropy),
  );

  // Fancy Lobby crimson-and-gold woven runner
  const carpetLobby = keep(
    makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#821519';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#cfa44c';
      ctx.fillRect(10, 0, 12, h);
      ctx.fillRect(w - 22, 0, 12, h);
      ctx.fillStyle = '#efe9dc';
      ctx.fillRect(26, 0, 5, h);
      ctx.fillRect(w - 31, 0, 5, h);
      ctx.strokeStyle = '#a97b2c';
      ctx.lineWidth = 3;
      for (let y = 16; y < h; y += 64) {
        ctx.strokeRect(48, y, w - 96, 44);
      }
    }, 1, 3, maxAnisotropy),
  );

  // Fancy Lobby veined cream-and-gray Soviet marble tiles
  const lobbyMarble = keep(
    makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#dedad1';
      ctx.fillRect(0, 0, w, h);
      // Alternating subtle warm/cool checker squares
      ctx.fillStyle = '#d1ccc2';
      ctx.fillRect(0, 0, w * 0.5, h * 0.5);
      ctx.fillRect(w * 0.5, h * 0.5, w * 0.5, h * 0.5);
      // Soft diagonal marble veins
      ctx.strokeStyle = 'rgba(110, 108, 104, 0.22)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 14; i++) {
        ctx.beginPath();
        ctx.moveTo((i * 43) % w, 0);
        ctx.bezierCurveTo((i * 67) % w, h * 0.35, (i * 29) % w, h * 0.7, (i * 53) % w, h);
        ctx.stroke();
      }
      // Grout seams
      ctx.strokeStyle = '#8b877f';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, w - 2, h - 2);
      ctx.beginPath();
      ctx.moveTo(w * 0.5, 0);
      ctx.lineTo(w * 0.5, h);
      ctx.moveTo(0, h * 0.5);
      ctx.lineTo(w, h * 0.5);
      ctx.stroke();
    }, 10, 4, maxAnisotropy),
  );

  // Low-floor wallpaper: faded cream/olive Soviet floral vertical stripe + damp stains + wainscot
  const wallpaperLow = keep(
    makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#d5d0c3';
      ctx.fillRect(0, 0, w, h);
      // Vertical stripes
      ctx.fillStyle = '#c4bfae';
      for (let x = 0; x < w; x += 24) ctx.fillRect(x, 0, 10, h * 0.66);
      // Subtle damp water stains near ceiling/base
      const damp = ctx.createRadialGradient(70, 38, 6, 70, 38, 52);
      damp.addColorStop(0, 'rgba(92, 86, 68, 0.28)');
      damp.addColorStop(1, 'rgba(92, 86, 68, 0)');
      ctx.fillStyle = damp;
      ctx.fillRect(0, 0, w, h);
      // Painted utilitarian olive-gray wainscot lower third
      ctx.fillStyle = '#85887c';
      ctx.fillRect(0, h * 0.66, w, h * 0.34);
      // Chair rail & baseboard
      ctx.fillStyle = '#534538';
      ctx.fillRect(0, h * 0.65, w, 8);
      ctx.fillStyle = '#3a2d22';
      ctx.fillRect(0, h - 14, w, 14);
    }, 1, 1, maxAnisotropy),
  );

  // Mid-floor wallpaper: warm Soviet ochre-cream patterned wallpaper + walnut wood wainscot
  const wallpaperMid = keep(
    makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#ddd3be';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#cbb99b';
      for (let x = 0; x < w; x += 20) ctx.fillRect(x, 0, 7, h * 0.66);
      // Subtle geometric diamond dots
      ctx.fillStyle = 'rgba(138, 42, 36, 0.20)';
      for (let y = 18; y < h * 0.64; y += 30) {
        for (let x = 10; x < w; x += 20) {
          ctx.fillRect(x, y, 4, 4);
        }
      }
      // Walnut wood wainscot paneling
      ctx.fillStyle = '#5c3f2b';
      ctx.fillRect(0, h * 0.66, w, h * 0.34);
      ctx.strokeStyle = '#3d281a';
      ctx.lineWidth = 3;
      for (let x = 8; x < w; x += 64) {
        ctx.strokeRect(x, h * 0.70, 48, h * 0.22);
      }
      ctx.fillStyle = '#3d281a';
      ctx.fillRect(0, h * 0.65, w, 9);
      ctx.fillRect(0, h - 14, w, 14);
    }, 1, 1, maxAnisotropy),
  );

  // High/Penthouse wallpaper: cream & crimson damask paneling + brass molding strip
  const wallpaperHigh = keep(
    makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#e5ded1';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(155, 28, 28, 0.16)';
      for (let x = 0; x < w; x += 32) {
        ctx.fillRect(x, 0, 14, h * 0.65);
      }
      // Framed upper trim
      ctx.strokeStyle = '#991f1f';
      ctx.lineWidth = 3;
      ctx.strokeRect(12, 16, w - 24, h * 0.44);
      // Deep mahogany wainscot + brass chair rail
      ctx.fillStyle = '#47251d';
      ctx.fillRect(0, h * 0.65, w, h * 0.35);
      ctx.fillStyle = '#c8a048';
      ctx.fillRect(0, h * 0.64, w, 7);
      ctx.fillStyle = '#2c1712';
      ctx.fillRect(0, h - 14, w, 14);
    }, 1, 1, maxAnisotropy),
  );

  // Soviet bathroom ceramic tile (pale mint/white cracked squares)
  const bathroomTile = keep(
    makeCanvasTex(128, 128, (ctx, w, h) => {
      ctx.fillStyle = '#cfd8d4';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#8b9692';
      ctx.lineWidth = 2;
      for (let y = 0; y <= h; y += 24) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      for (let x = 0; x <= w; x += 24) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
    }, 2, 2, maxAnisotropy),
  );

  // Worn patterned Soviet room carpet
  const roomCarpet = keep(
    makeCanvasTex(128, 128, (ctx, w, h) => {
      ctx.fillStyle = '#6c302b';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#c5a56f';
      ctx.lineWidth = 4;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = '#4d201c';
      ctx.fillRect(22, 22, w - 44, h - 44);
      ctx.fillStyle = '#9e533e';
      ctx.fillRect(42, 42, w - 84, h - 84);
    }, 1, 1, maxAnisotropy),
  );

  // Constructivist framed wall prints for corridors
  const artPrintA = keep(
    makeCanvasTex(128, 160, (ctx, w, h) => {
      ctx.fillStyle = '#3b291e';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#eae4d7';
      ctx.fillRect(10, 10, w - 20, h - 20);
      ctx.fillStyle = '#b41f1f';
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.45, 32, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1e1d1c';
      ctx.fillRect(24, h * 0.68, w - 48, 14);
      ctx.fillRect(36, h * 0.78, w - 72, 8);
    }, 1, 1, maxAnisotropy),
  );

  const artPrintB = keep(
    makeCanvasTex(128, 160, (ctx, w, h) => {
      ctx.fillStyle = '#3b291e';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#e6dfd0';
      ctx.fillRect(10, 10, w - 20, h - 20);
      ctx.fillStyle = '#1d1c1b';
      ctx.beginPath();
      ctx.moveTo(22, h - 24);
      ctx.lineTo(w * 0.5, 24);
      ctx.lineTo(w - 22, h - 24);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#b41f1f';
      ctx.fillRect(20, h * 0.54, w - 40, 14);
    }, 1, 1, maxAnisotropy),
  );

  // Giant Constructivist Cyrillic Rooftop Signboard: ГОСТИНИЦА
  const signHotel = keep(
    makeCanvasTex(1024, 256, (ctx, w, h) => {
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#f3efe6';
      ctx.lineWidth = 14;
      ctx.strokeRect(14, 14, w - 28, h - 28);
      ctx.fillStyle = '#f3efe6';
      ctx.fillRect(28, 28, 36, 12);
      ctx.fillRect(w - 64, h - 40, 36, 12);
      ctx.fillStyle = '#f7f4ec';
      ctx.font = '900 132px "Arial Black", "Impact", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('ГОСТИНИЦА', w * 0.5, h * 0.53);
    }, 1, 1, maxAnisotropy),
  );

  // Lobby Concierge Desk Sign: АДМИНИСТРАТОР
  const signAdmin = keep(
    makeCanvasTex(512, 128, (ctx, w, h) => {
      ctx.fillStyle = '#a81c1c';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#ece7dd';
      ctx.lineWidth = 6;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = '#f5f2ea';
      ctx.font = '900 46px "Arial Black", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('АДМИНИСТРАТОР', w * 0.5, h * 0.54);
    }, 1, 1, maxAnisotropy),
  );

  // Roof access sign: ВЫХОД НА КРЫШУ
  const signRoof = keep(
    makeCanvasTex(512, 128, (ctx, w, h) => {
      ctx.fillStyle = '#ece7dd';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#b91c1c';
      ctx.lineWidth = 8;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = '#b91c1c';
      ctx.font = '900 42px "Arial Black", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('ВЫХОД НА КРЫШУ', w * 0.5, h * 0.54);
    }, 1, 1, maxAnisotropy),
  );

  // Elevator sign: ЛИФТ
  const signElevator = keep(
    makeCanvasTex(256, 96, (ctx, w, h) => {
      ctx.fillStyle = '#8e1818';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#d3ac54';
      ctx.lineWidth = 6;
      ctx.strokeRect(6, 6, w - 12, h - 12);
      ctx.fillStyle = '#f7f1e3';
      ctx.font = '900 48px "Arial Black", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('ЛИФТ', w * 0.5, h * 0.54);
    }, 1, 1, maxAnisotropy),
  );

  return {
    panelWhite,
    panelRed,
    rawConcrete,
    carpetRed,
    carpetLobby,
    lobbyMarble,
    wallpaperLow,
    wallpaperMid,
    wallpaperHigh,
    bathroomTile,
    roomCarpet,
    artPrintA,
    artPrintB,
    signHotel,
    signAdmin,
    signRoof,
    signElevator,
    dispose: () => {
      for (const t of all) t.dispose();
    },
  };
}

function createFivePointStarGeometry(outerR: number, innerR: number, depth: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / 5 + Math.PI / 2;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 1,
  });
  geo.center();
  return geo;
}

function createRoomPlaqueTexture(label: string, isHome: boolean, isPenthouse: boolean): THREE.CanvasTexture | null {
  return makeCanvasTex(
    128,
    64,
    (ctx, w, h) => {
      ctx.fillStyle = isHome ? '#b91c1c' : isPenthouse ? '#3a1a18' : '#e8e3d9';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = isHome ? '#f4efe6' : isPenthouse ? '#cfa44c' : '#a81c1c';
      ctx.lineWidth = 5;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.fillStyle = isHome || isPenthouse ? '#f7f4ec' : '#1f1c1b';
      ctx.font = '900 30px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, w * 0.5, h * 0.54);
    },
    1,
    1,
    2,
  );
}

/** Deterministic per-room occupant count: 0 (empty), 1 (single), 2 (couple), or 3-4 (party). */
function rollRoomOccupantCount(floor: number, bay: number, isNorth: boolean, isHomeRoom: boolean, level: number): number {
  if (isHomeRoom) return 0;
  const h = ((floor * 31 + bay * 17 + (isNorth ? 5 : 13) + level * 7) % 10 + 10) % 10;
  if (h <= 1) return 0; // 20% empty
  if (h <= 4) return 1; // 30% single
  if (h <= 7) return 2; // 30% couple
  return h === 8 ? 3 : 4; // 20% party (3-4)
}

interface DynamicDoorBinding {
  room: HotelRoomDescriptor;
  courseBox: CourseBox;
  collider3D: ColliderBox3D;
  rayTarget: FpsRayTarget;
  closedCenterY: number;
  closedHalfY: number;
  openSign: number; // +1 or -1 hinge swing into room
}

interface HoistDoorBinding {
  floor: number;
  leftLeaf: THREE.Mesh;
  rightLeaf: THREE.Mesh;
  barrierCourseBox: CourseBox;
  barrierCol3D: ColliderBox3D;
  barrierRayTarget: FpsRayTarget;
  closedY: number;
  halfY: number;
}

/**
 * Builds the complete 1970s Soviet RED & WHITE Hotel (100 rooms on Level 1),
 * working West & East stairways, working Elevator, Fancy Lobby, Annex Wing + Roof.
 * Safe to run in both browser WebGL and headless Node (`tsx`) verification checkers.
 */
export function buildHotelMap(level = 1, maxAnisotropy = 4): HotelMapData {
  const storyCount = getHotelStoryCountForLevel(level);
  const roofY = storyCount * HOTEL_FLOOR_H;

  const root = new THREE.Group();
  root.name = `Hotel_Level_${level}`;

  const shellGroup = new THREE.Group();
  shellGroup.name = 'HotelShell';
  root.add(shellGroup);

  const floorGroups: THREE.Group[] = [];
  const floorLights: THREE.PointLight[][] = [];
  for (let f = 0; f <= storyCount; f++) {
    const fg = new THREE.Group();
    fg.name = f === storyCount ? 'HotelRoof' : `HotelFloor_${f}`;
    root.add(fg);
    floorGroups.push(fg);
    floorLights.push([]);
  }

  const textures = createHotelTextures(maxAnisotropy);
  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const ownedTex: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    ownedMats.push(m);
    return m;
  };

  const unitBox = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const unitCyl = trackGeo(new THREE.CylinderGeometry(0.5, 0.5, 1, 12));

  // Pooled sculpted non-block architectural & furniture geometries (Defects #3, #7, #11, #12)
  const flutedColGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.36, HOTEL_FLOOR_H - 0.5, 14));
  const colCapGeo = trackGeo(new THREE.CylinderGeometry(0.46, 0.34, 0.28, 14));
  const colBaseGeo = trackGeo(new THREE.CylinderGeometry(0.38, 0.48, 0.30, 14));
  const chandelierRingBig = trackGeo(new THREE.TorusGeometry(0.76, 0.036, 8, 22));
  chandelierRingBig.rotateX(Math.PI * 0.5);
  const chandelierRingSmall = trackGeo(new THREE.TorusGeometry(0.44, 0.028, 8, 18));
  chandelierRingSmall.rotateX(Math.PI * 0.5);
  const crystalPendantGeo = trackGeo(new THREE.OctahedronGeometry(0.075, 0));
  crystalPendantGeo.scale(0.85, 1.85, 0.85);
  const urnGeo = trackGeo(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.24, 0.0),
        new THREE.Vector2(0.20, 0.12),
        new THREE.Vector2(0.34, 0.38),
        new THREE.Vector2(0.30, 0.60),
        new THREE.Vector2(0.36, 0.68),
      ],
      12,
    ),
  );
  const palmFrondGeo = trackGeo(new THREE.CapsuleGeometry(0.08, 0.72, 4, 7));
  palmFrondGeo.rotateZ(Math.PI * 0.5);
  palmFrondGeo.scale(1.0, 0.25, 1.35);
  const lampBaseGeo = trackGeo(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.085, 0.0),
        new THREE.Vector2(0.075, 0.04),
        new THREE.Vector2(0.032, 0.14),
        new THREE.Vector2(0.048, 0.24),
        new THREE.Vector2(0.022, 0.34),
      ],
      10,
    ),
  );
  const lampShadeGeo = trackGeo(new THREE.CylinderGeometry(0.09, 0.16, 0.18, 12, 1, true));
  const pillowGeo = trackGeo(new THREE.CapsuleGeometry(0.075, 0.24, 4, 8));
  pillowGeo.rotateZ(Math.PI * 0.5);
  pillowGeo.scale(1.0, 0.62, 1.18);
  const turnedLegGeo = trackGeo(new THREE.CylinderGeometry(0.028, 0.018, 0.42, 7));
  const basinGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.17, 0.18, 12));
  basinGeo.scale(0.95, 1.0, 1.25);
  const tubGeo = trackGeo(new THREE.CapsuleGeometry(0.29, 0.78, 5, 10));
  tubGeo.rotateZ(Math.PI * 0.5);
  tubGeo.scale(1.0, 0.85, 1.0);
  const rotaryPhoneBaseGeo = trackGeo(new THREE.CylinderGeometry(0.095, 0.125, 0.09, 10));
  const rotaryHandsetGeo = trackGeo(new THREE.CapsuleGeometry(0.022, 0.19, 4, 8));
  rotaryHandsetGeo.rotateZ(Math.PI * 0.5);
  const brassKnobGeo = trackGeo(new THREE.SphereGeometry(0.028, 8, 6));
  const balusterGeo = trackGeo(new THREE.CylinderGeometry(0.020, 0.026, 0.92, 7));
  const handrailGeo = trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 1, 8));
  handrailGeo.rotateX(Math.PI * 0.5);
  const wheelGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.22, 12));
  wheelGeo.rotateZ(Math.PI * 0.5);
  const headlightConeGeo = trackGeo(new THREE.ConeGeometry(1.4, 8.5, 10, 1, true));
  headlightConeGeo.rotateX(-Math.PI * 0.5);
  headlightConeGeo.translate(0, 0, 4.25);

  // RED & WHITE 1970s Soviet Materials + Rich Interior Class Materials
  const matWhitePanel = trackMat(new THREE.MeshStandardMaterial({ color: 0xe6e2da, map: textures.panelWhite ?? null, bumpMap: textures.panelWhite ?? null, bumpScale: 0.004, roughness: 0.84, metalness: 0.04 }));
  const matWallLow = trackMat(new THREE.MeshStandardMaterial({ color: 0xd9d4c8, map: textures.wallpaperLow ?? null, bumpMap: textures.wallpaperLow ?? null, bumpScale: 0.005, roughness: 0.90, metalness: 0.02 }));
  const matWallMid = trackMat(new THREE.MeshStandardMaterial({ color: 0xe2d8c5, map: textures.wallpaperMid ?? null, bumpMap: textures.wallpaperMid ?? null, bumpScale: 0.005, roughness: 0.86, metalness: 0.03 }));
  const matWallHigh = trackMat(new THREE.MeshStandardMaterial({ color: 0xe8e0d2, map: textures.wallpaperHigh ?? null, bumpMap: textures.wallpaperHigh ?? null, bumpScale: 0.005, roughness: 0.80, metalness: 0.05 }));
  const matBathroomTile = trackMat(new THREE.MeshStandardMaterial({ color: 0xd9e1dd, map: textures.bathroomTile ?? null, bumpMap: textures.bathroomTile ?? null, bumpScale: 0.003, roughness: 0.45, metalness: 0.05 }));
  const matRoomCarpet = trackMat(new THREE.MeshStandardMaterial({ color: 0x8d453b, map: textures.roomCarpet ?? null, bumpMap: textures.roomCarpet ?? null, bumpScale: 0.008, roughness: 0.92 }));
  const matArtA = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, map: textures.artPrintA ?? null, roughness: 0.6 }));
  const matArtB = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, map: textures.artPrintB ?? null, roughness: 0.6 }));
  const matRedBand = trackMat(new THREE.MeshStandardMaterial({ color: 0xb51f1f, map: textures.panelRed ?? null, bumpMap: textures.panelRed ?? null, bumpScale: 0.004, roughness: 0.62, metalness: 0.08 }));
  const matRedSteel = trackMat(new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.55, metalness: 0.42 }));
  const matBrass = trackMat(new THREE.MeshStandardMaterial({ color: 0xd1a74e, roughness: 0.28, metalness: 0.82 }));
  const matCrystal = trackMat(new THREE.MeshStandardMaterial({ color: 0xfff6dc, emissive: 0xffd790, emissiveIntensity: 0.9, roughness: 0.16, metalness: 0.1 }));
  const matVelvetRed = trackMat(new THREE.MeshPhysicalMaterial({ color: 0x7c1518, roughness: 0.90, metalness: 0.02, sheen: 0.72, sheenRoughness: 0.68 }));
  const matPalmLeaf = trackMat(new THREE.MeshStandardMaterial({ color: 0x2d5034, roughness: 0.84, metalness: 0.02 }));
  const matRawConcrete = trackMat(new THREE.MeshStandardMaterial({ color: 0x8f9294, map: textures.rawConcrete ?? null, bumpMap: textures.rawConcrete ?? null, bumpScale: 0.010, roughness: 0.92, metalness: 0.04 }));
  const matDarkConcrete = trackMat(new THREE.MeshStandardMaterial({ color: 0x45494e, roughness: 0.94, metalness: 0.05 }));
  const matAsphalt = trackMat(new THREE.MeshStandardMaterial({ color: 0x25282c, roughness: 0.86, metalness: 0.08 }));
  const matRoadStripe = trackMat(new THREE.MeshStandardMaterial({ color: 0xd8cfc0, roughness: 0.85 }));
  const matRiverWater = trackMat(new THREE.MeshPhysicalMaterial({ color: 0x101c24, roughness: 0.14, metalness: 0.22, clearcoat: 0.85, clearcoatRoughness: 0.12 }));
  const matDumpsterSteel = trackMat(new THREE.MeshStandardMaterial({ color: 0x2a3b2c, roughness: 0.78, metalness: 0.35 }));
  const matFireGlow = trackMat(new THREE.MeshBasicMaterial({ color: 0xff6b1a }));
  const matEmberGlow = trackMat(new THREE.MeshBasicMaterial({ color: 0xd9260f }));
  const matHeadlightBeam = trackMat(new THREE.MeshBasicMaterial({ color: 0xffeec2, transparent: true, opacity: 0.14, depthWrite: false, side: THREE.DoubleSide }));
  const matTaillight = trackMat(new THREE.MeshBasicMaterial({ color: 0xe61c1c }));
  const matLobbyMarble = trackMat(new THREE.MeshStandardMaterial({ color: 0xe5e1d8, map: textures.lobbyMarble ?? null, bumpMap: textures.lobbyMarble ?? null, bumpScale: 0.002, roughness: 0.30, metalness: 0.12 }));
  const matCarpetRed = trackMat(new THREE.MeshStandardMaterial({ color: 0x8a1c1e, map: textures.carpetRed ?? null, bumpMap: textures.carpetRed ?? null, bumpScale: 0.008, roughness: 0.92 }));
  const matCarpetLobby = trackMat(new THREE.MeshStandardMaterial({ color: 0x8e191d, map: textures.carpetLobby ?? null, bumpMap: textures.carpetLobby ?? null, bumpScale: 0.008, roughness: 0.88 }));
  const matWoodDark = trackMat(new THREE.MeshStandardMaterial({ color: 0x4d3424, roughness: 0.72, metalness: 0.05 }));
  const matWoodLight = trackMat(new THREE.MeshStandardMaterial({ color: 0x8c6848, roughness: 0.80, metalness: 0.03 }));
  const matDoorWood = trackMat(new THREE.MeshStandardMaterial({ color: 0x5d3926, roughness: 0.68, metalness: 0.05 }));
  const matPorcelain = trackMat(new THREE.MeshStandardMaterial({ color: 0xeef1ee, roughness: 0.22, metalness: 0.08 }));
  const matMirror = trackMat(new THREE.MeshStandardMaterial({ color: 0x99acb8, roughness: 0.08, metalness: 0.88 }));
  const matWindowGlass = trackMat(new THREE.MeshStandardMaterial({ color: 0x263544, roughness: 0.2, metalness: 0.5, transparent: true, opacity: 0.55 }));
  const matPhoneBlack = trackMat(new THREE.MeshStandardMaterial({ color: 0x1b1c1e, roughness: 0.30, metalness: 0.25 }));
  const matBedWhite = trackMat(new THREE.MeshStandardMaterial({ color: 0xdcd7cf, roughness: 0.9 }));
  const matBedBlanket = trackMat(new THREE.MeshPhysicalMaterial({ color: 0x8f1d1d, roughness: 0.88, sheen: 0.55 }));
  const matCurtain = trackMat(new THREE.MeshPhysicalMaterial({ color: 0x732325, roughness: 0.90, sheen: 0.62 }));
  const matBottleGreen = trackMat(new THREE.MeshStandardMaterial({ color: 0x2d5434, roughness: 0.25, metalness: 0.15 }));
  const matRedStar = trackMat(new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0xb91c1c, emissiveIntensity: 1.55, roughness: 0.28, metalness: 0.2 }));
  const matFluorTube = trackMat(new THREE.MeshBasicMaterial({ color: 0xf4f0e4 }));
  const matSconceGlow = trackMat(new THREE.MeshBasicMaterial({ color: 0xffdfad }));
  const matLampShade = trackMat(new THREE.MeshStandardMaterial({ color: 0xf0dfbd, emissive: 0xffc97a, emissiveIntensity: 0.55, roughness: 0.82, side: THREE.DoubleSide }));
  const matSignHotel = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, map: textures.signHotel ?? null, emissive: 0x5c1111, emissiveIntensity: 0.55, roughness: 0.45 }));
  const matSignAdmin = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, map: textures.signAdmin ?? null, emissive: 0x450d0d, emissiveIntensity: 0.35, roughness: 0.5 }));
  const matSignRoof = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, map: textures.signRoof ?? null, roughness: 0.5 }));
  const matSignElevator = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, map: textures.signElevator ?? null, roughness: 0.45 }));

  const boxes: CourseBox[] = [];
  const collisionWorld = new CollisionWorld();
  const worldRayTargets: FpsRayTarget[] = [];
  let boxIdSeq = 0;

  interface SolidOpts {
    parent?: THREE.Group;
    mat?: THREE.Material;
    blocksLos?: boolean;
    climbable?: boolean;
    wallRunnable?: boolean;
    castShadow?: boolean;
    receiveShadow?: boolean;
    visualOnly?: boolean;
    idPrefix?: string;
  }

  interface SolidHandle {
    mesh: THREE.Mesh;
    courseBox: CourseBox | null;
    collider3D: ColliderBox3D | null;
    rayTarget: FpsRayTarget | null;
  }

  const addSolidBoxFull = (
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    opts: SolidOpts = {},
  ): SolidHandle => {
    const mesh = new THREE.Mesh(unitBox, opts.mat ?? matWhitePanel);
    mesh.position.set(cx, cy, cz);
    mesh.scale.set(sx, sy, sz);
    mesh.castShadow = opts.castShadow ?? false;
    mesh.receiveShadow = opts.receiveShadow ?? true;
    (opts.parent ?? shellGroup).add(mesh);

    if (opts.visualOnly) {
      return { mesh, courseBox: null, collider3D: null, rayTarget: null };
    }

    const id = `${opts.idPrefix ?? 'hb'}_${boxIdSeq++}`;
    const minX = cx - sx * 0.5;
    const maxX = cx + sx * 0.5;
    const minY = cy - sy * 0.5;
    const maxY = cy + sy * 0.5;
    const minZ = cz - sz * 0.5;
    const maxZ = cz + sz * 0.5;

    const courseBox: CourseBox = {
      id,
      center: new THREE.Vector3(cx, cy, cz),
      halfExtents: new THREE.Vector3(sx * 0.5, sy * 0.5, sz * 0.5),
      yawRad: 0,
      pitchRad: 0,
      runnable: opts.wallRunnable ?? false,
      climbable: opts.climbable ?? false,
      materialKind: 'concrete',
      cosYaw: 1,
      sinYaw: 0,
      cosPitch: 1,
      sinPitch: 0,
    };
    boxes.push(courseBox);

    collisionWorld.addBox3D(cx, cy, cz, sx, sy, sz, 0, opts.blocksLos ?? true);
    const collider3D = collisionWorld.boxes3D[collisionWorld.boxes3D.length - 1];

    const rayTarget: FpsRayTarget = {
      id,
      kind: 'world',
      bounds: new THREE.Box3(new THREE.Vector3(minX, minY, minZ), new THREE.Vector3(maxX, maxY, maxZ)),
    };
    worldRayTargets.push(rayTarget);

    return { mesh, courseBox, collider3D, rayTarget };
  };

  const addSolidBox = (
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    opts: SolidOpts = {},
  ): THREE.Mesh => addSolidBoxFull(cx, cy, cz, sx, sy, sz, opts).mesh;

  const addWallAlongX = (
    xStart: number,
    xEnd: number,
    z: number,
    baseY: number,
    height: number,
    thickness: number,
    mat: THREE.Material,
    parent: THREE.Group,
    opening?: { cx: number; width: number; sillH: number; topH: number; glassPane?: boolean },
    wallRunnable = true,
  ) => {
    if (!opening) {
      const w = xEnd - xStart;
      if (w > 0.05) {
        addSolidBox((xStart + xEnd) * 0.5, baseY + height * 0.5, z, w, height, thickness, {
          parent,
          mat,
          blocksLos: true,
          wallRunnable,
        });
      }
      return;
    }
    const oMin = opening.cx - opening.width * 0.5;
    const oMax = opening.cx + opening.width * 0.5;
    if (oMin - xStart > 0.05) {
      const lw = oMin - xStart;
      addSolidBox(xStart + lw * 0.5, baseY + height * 0.5, z, lw, height, thickness, {
        parent,
        mat,
        blocksLos: true,
        wallRunnable,
      });
    }
    if (xEnd - oMax > 0.05) {
      const rw = xEnd - oMax;
      addSolidBox(oMax + rw * 0.5, baseY + height * 0.5, z, rw, height, thickness, {
        parent,
        mat,
        blocksLos: true,
        wallRunnable,
      });
    }
    if (opening.sillH > 0.04) {
      addSolidBox(opening.cx, baseY + opening.sillH * 0.5, z, opening.width, opening.sillH, thickness, {
        parent,
        mat,
        blocksLos: true,
        climbable: true,
      });
    }
    const lintelH = height - opening.topH;
    if (lintelH > 0.04) {
      addSolidBox(opening.cx, baseY + opening.topH + lintelH * 0.5, z, opening.width, lintelH, thickness, {
        parent,
        mat,
        blocksLos: true,
      });
    }
    if (opening.glassPane) {
      addSolidBox(opening.cx, baseY + (opening.sillH + opening.topH) * 0.5, z, opening.width, opening.topH - opening.sillH, 0.08, {
        parent,
        mat: matWindowGlass,
        blocksLos: false,
      });
    }
  };

  /**
   * Builds a spacious, grand 1970s Soviet hotel 18-step staircase (0.20 m rise x 0.40 m tread)
   * with crimson carpet runner, brass stair-nosing rods, and mahogany-and-brass handrail & balusters
   * along the open stairwell side (Defects #1 & #3).
   */
  const addWalkableStairFlight = (
    cx: number,
    widthX: number,
    baseY: number,
    zStart: number,
    zDir: 1 | -1,
    parent: THREE.Group,
    mat: THREE.Material,
    idPrefix: string,
  ) => {
    const steps = 18;
    const riser = HOTEL_FLOOR_H / steps; // 0.20 m exact
    const tread = 0.40; // 7.2 m total run
    const innerEdgeX = cx < 0 ? cx + widthX * 0.5 - 0.08 : cx - widthX * 0.5 + 0.08;
    for (let s = 0; s < steps; s++) {
      const topY = baseY + (s + 1) * riser;
      const stepH = riser * 1.45;
      const cy = topY - stepH * 0.5;
      const cz = zStart + zDir * (s * tread + tread * 0.5);
      addSolidBox(cx, cy, cz, widthX, stepH, tread + 0.05, {
        parent,
        mat,
        blocksLos: false,
        idPrefix: `${idPrefix}_s${s}`,
      });
      // Crimson carpet runner + brass nosing rod on every grand stair tread
      const runner = new THREE.Mesh(unitBox, matCarpetRed);
      runner.position.set(cx, topY + 0.008, cz);
      runner.scale.set(widthX * 0.62, 0.016, tread + 0.02);
      parent.add(runner);
      const nosing = new THREE.Mesh(unitCyl, matBrass);
      nosing.rotation.z = Math.PI * 0.5;
      nosing.position.set(cx, topY + 0.012, cz - zDir * (tread * 0.48));
      nosing.scale.set(0.024, widthX * 0.66, 0.024);
      parent.add(nosing);
      // Turned brass balusters every 3 steps along open stairwell side
      if (s % 3 === 0 || s === steps - 1) {
        const bal = new THREE.Mesh(balusterGeo, matBrass);
        bal.position.set(innerEdgeX, topY + 0.46, cz);
        parent.add(bal);
      }
    }
    // Continuous sloped mahogany-and-brass handrail along open inner edge
    const runLen = steps * tread;
    const slopeLen = Math.hypot(runLen, HOTEL_FLOOR_H);
    const slopePitch = Math.atan2(HOTEL_FLOOR_H, runLen) * (zDir === -1 ? 1 : -1);
    const rail = new THREE.Mesh(handrailGeo, matWoodDark);
    rail.scale.set(1, 1, slopeLen + 0.25);
    rail.position.set(innerEdgeX, baseY + HOTEL_FLOOR_H * 0.5 + 0.94, zStart + zDir * (runLen * 0.5));
    rail.rotation.x = slopePitch;
    parent.add(rail);
  };

  // =========================================================================
  // 1. COURTYARD, 4-SIDED STREETS, TRAFFIC, DUMPSTER, FIRE PIT, RIVER & HIGHWAY
  // =========================================================================
  // Broad city ground plinth covering Hotel, Annex, all 4 surrounding streets, Dumpster, Fire Pit & River quay
  addSolidBox(0, -0.3, -2, 108, 0.6, 98, {
    parent: shellGroup,
    mat: matDarkConcrete,
    blocksLos: true,
    idPrefix: 'ground',
  });

  // 4-SIDED STREETS surrounding THE HOTEL (wet dark Soviet asphalt + lane markings + sidewalks!)
  // South Avenue (z = 19.5..27.5), North Service Rd (z = -30.5..-37.5), West St (x = -30.5..-37.5), East St (x = 30.5..37.5)
  addSolidBox(0, 0.015, 23.5, 86, 0.03, 8.4, { parent: shellGroup, mat: matAsphalt, visualOnly: true });
  addSolidBox(0, 0.015, -34.0, 86, 0.03, 7.6, { parent: shellGroup, mat: matAsphalt, visualOnly: true });
  addSolidBox(-34.0, 0.015, -5.2, 7.6, 0.03, 66.0, { parent: shellGroup, mat: matAsphalt, visualOnly: true });
  addSolidBox(34.0, 0.015, -5.2, 7.6, 0.03, 66.0, { parent: shellGroup, mat: matAsphalt, visualOnly: true });
  // Dashed centerlines on South & North roads
  for (let rx = -34; rx <= 34; rx += 5.5) {
    addSolidBox(rx, 0.032, 23.5, 2.4, 0.01, 0.16, { parent: shellGroup, mat: matRoadStripe, visualOnly: true });
    addSolidBox(rx, 0.032, -34.0, 2.4, 0.01, 0.16, { parent: shellGroup, mat: matRoadStripe, visualOnly: true });
  }
  for (let rz = -28; rz <= 18; rz += 5.5) {
    addSolidBox(-34.0, 0.032, rz, 0.16, 0.01, 2.4, { parent: shellGroup, mat: matRoadStripe, visualOnly: true });
    addSolidBox(34.0, 0.032, rz, 0.16, 0.01, 2.4, { parent: shellGroup, mat: matRoadStripe, visualOnly: true });
  }

  // Soviet gooseneck streetlamps around the 4 streets
  for (const [lx, lz] of [
    [-20, 18.8], [0, 18.8], [20, 18.8],
    [-20, -29.6], [20, -29.6],
    [-29.6, 4], [-29.6, -16],
    [29.6, 4], [29.6, -16],
  ]) {
    const pole = new THREE.Mesh(unitCyl, matDarkConcrete);
    pole.position.set(lx, 2.9, lz);
    pole.scale.set(0.14, 5.8, 0.14);
    shellGroup.add(pole);
    const bulb = new THREE.Mesh(brassKnobGeo, matSconceGlow);
    bulb.scale.setScalar(5.5);
    bulb.position.set(lx, 5.8, lz);
    shellGroup.add(bulb);
  }

  // THE DUMPSTER (behind Hotel on West service alley — true hiding spot; maid can discover it!)
  const dumpsterPos = new THREE.Vector3(-25.5, 0, -4.5);
  addSolidBox(dumpsterPos.x, 0.72, dumpsterPos.z, 1.85, 1.44, 2.65, {
    parent: shellGroup,
    mat: matDumpsterSteel,
    blocksLos: true,
    idPrefix: 'hotel_dumpster',
  });
  // Sloped steel lid + iron bumper rails
  const dumpLid = new THREE.Mesh(unitBox, matDarkConcrete);
  dumpLid.position.set(dumpsterPos.x, 1.50, dumpsterPos.z);
  dumpLid.rotation.z = 0.08;
  dumpLid.scale.set(1.94, 0.10, 2.74);
  shellGroup.add(dumpLid);

  // THE FIRE / BURN PIT (right beside the Dumpster — burns bags completely to ash; drifter witness!)
  const firePitPos = new THREE.Vector3(-25.5, 0, -9.2);
  const pitRim = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.92, 0.22, 8, 16)),
    matRawConcrete,
  );
  pitRim.rotation.x = Math.PI * 0.5;
  pitRim.position.set(firePitPos.x, 0.22, firePitPos.z);
  shellGroup.add(pitRim);
  const emberBed = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.80, 0.85, 0.18, 12)), matEmberGlow);
  emberBed.position.set(firePitPos.x, 0.14, firePitPos.z);
  shellGroup.add(emberBed);
  const flameConeA = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.46, 1.15, 8)), matFireGlow);
  flameConeA.position.set(firePitPos.x, 0.72, firePitPos.z);
  shellGroup.add(flameConeA);
  const flameConeB = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.32, 0.85, 7)), matSconceGlow);
  flameConeB.position.set(firePitPos.x + 0.16, 0.58, firePitPos.z - 0.12);
  shellGroup.add(flameConeB);
  const firePitLight = new THREE.PointLight(0xff6b22, 2.2, 16, 1.6);
  firePitLight.position.set(firePitPos.x, 1.45, firePitPos.z);
  shellGroup.add(firePitLight);

  // THE RIVER EMBANKMENT (South of South Avenue — longest karma timer, heavy police surveillance!)
  const riverPos = new THREE.Vector3(0, 0, 32.8);
  // Stone quay ledge + iron mooring bollards
  addSolidBox(0, 0.35, 34.4, 88, 0.70, 0.85, { parent: shellGroup, mat: matRawConcrete, blocksLos: false, idPrefix: 'river_quay' });
  for (let bx = -32; bx <= 32; bx += 8) {
    const bollard = new THREE.Mesh(unitCyl, matDarkConcrete);
    bollard.position.set(bx, 0.85, 34.4);
    bollard.scale.set(0.24, 0.45, 0.24);
    shellGroup.add(bollard);
  }
  // Dark glistening river surface
  addSolidBox(0, -0.25, 42.5, 112, 0.2, 16.0, { parent: shellGroup, mat: matRiverWater, visualOnly: true });

  // RESTRICTED HIGHWAY PERIMETER (guarded by Police snipers who shoot on sight with zero warning!)
  const highwayBounds = { minX: -40.5, maxX: 40.5, minZ: -39.5, maxZ: 34.0 };
  const highwaySentryPositions = [
    { x: -43.5, y: 0, z: 10.0, yaw: Math.PI * 0.5 },
    { x: 43.5, y: 0, z: 10.0, yaw: -Math.PI * 0.5 },
    { x: -16.0, y: 0, z: -42.5, yaw: 0 },
    { x: 16.0, y: 0, z: -42.5, yaw: 0 },
  ];
  for (const hs of highwaySentryPositions) {
    // Red-and-white Soviet highway checkpoint post
    addSolidBox(hs.x, 1.2, hs.z, 2.2, 2.4, 2.2, { parent: shellGroup, mat: matWhitePanel, blocksLos: true });
    addSolidBox(hs.x, 2.55, hs.z, 2.4, 0.32, 2.4, { parent: shellGroup, mat: matRedBand, visualOnly: true });
  }
  // Outer highway Jersey barriers keeping player inside playable world
  addSolidBox(-47, 1.4, -2, 0.8, 2.8, 92, { parent: shellGroup, mat: matRawConcrete, blocksLos: true });
  addSolidBox(47, 1.4, -2, 0.8, 2.8, 92, { parent: shellGroup, mat: matRawConcrete, blocksLos: true });
  addSolidBox(0, 1.4, -46, 94, 2.8, 0.8, { parent: shellGroup, mat: matRawConcrete, blocksLos: true });
  addSolidBox(0, 1.4, 34.8, 94, 1.6, 0.6, { parent: shellGroup, mat: matRawConcrete, blocksLos: false });

  // ANIMATED 1970s SOVIET TRAFFIC CARS WITH SWEEPING HEADLIGHTS ON ALL 4 STREETS
  const trafficCars: HotelTrafficCar[] = [];
  const carColors = [0x6e2323, 0x36454f, 0xc7bea9, 0x2b3b2e, 0x423831, 0x3b495c];
  const carBodyGeo = trackGeo(new THREE.CapsuleGeometry(0.68, 2.6, 5, 10));
  carBodyGeo.rotateX(Math.PI * 0.5);
  carBodyGeo.scale(1.25, 0.68, 1.0);
  const carCabinGeo = trackGeo(new THREE.CapsuleGeometry(0.56, 1.25, 5, 10));
  carCabinGeo.rotateX(Math.PI * 0.5);
  carCabinGeo.scale(1.18, 0.70, 1.0);

  const spawnTrafficCar = (lane: HotelTrafficCar['lane'], pos: number, dir: 1 | -1, speed: number, colorHex: number) => {
    const cg = new THREE.Group();
    const paintMat = trackMat(new THREE.MeshPhysicalMaterial({ color: colorHex, roughness: 0.38, metalness: 0.25, clearcoat: 0.45 }));
    const body = new THREE.Mesh(carBodyGeo, paintMat);
    body.position.set(0, 0.66, 0);
    const cabin = new THREE.Mesh(carCabinGeo, paintMat);
    cabin.position.set(0, 1.18, -0.15);
    cg.add(body, cabin);
    for (const [wx, wz] of [[-0.84, 1.15], [0.84, 1.15], [-0.84, -1.15], [0.84, -1.15]]) {
      const w = new THREE.Mesh(wheelGeo, matPhoneBlack);
      w.position.set(wx, 0.32, wz);
      cg.add(w);
    }
    // Bright headlights + projected forward sweeping light cones!
    for (const hx of [-0.56, 0.56]) {
      const hl = new THREE.Mesh(brassKnobGeo, matSconceGlow);
      hl.scale.setScalar(3.6);
      hl.position.set(hx, 0.68, 1.88);
      const cone = new THREE.Mesh(headlightConeGeo, matHeadlightBeam);
      cone.position.set(hx, 0.62, 1.92);
      const tl = new THREE.Mesh(brassKnobGeo, matTaillight);
      tl.scale.setScalar(3.0);
      tl.position.set(hx, 0.68, -1.88);
      cg.add(hl, cone, tl);
    }
    shellGroup.add(cg);
    trafficCars.push({ group: cg, lane, pos, dir, speed, x: 0, z: 0, yaw: 0 });
  };

  spawnTrafficCar('south', -28, 1, 9.5, carColors[0]);
  spawnTrafficCar('south', 22, -1, 10.2, carColors[1]);
  spawnTrafficCar('north', -18, 1, 8.8, carColors[2]);
  spawnTrafficCar('north', 25, -1, 9.2, carColors[3]);
  spawnTrafficCar('west', -16, 1, 8.6, carColors[4]);
  spawnTrafficCar('east', 12, -1, 9.4, carColors[5]);

  // Fancy Lobby veined marble floor inside hotel footprint (y = 0)
  addSolidBox(0, -0.02, 0, 44, 0.06, 17, {
    parent: shellGroup,
    mat: matLobbyMarble,
    visualOnly: true,
  });

  // Plush crimson-and-gold lobby carpet runner from South entrance to Concierge Altar
  addSolidBox(0, 0.015, 2.0, 4.0, 0.03, 12.6, {
    parent: shellGroup,
    mat: matCarpetLobby,
    visualOnly: true,
  });

  // Low decorative courtyard hedges/curbs with WIDE open walkways out to all 4 streets, Dumpster & Fire Pit!
  addSolidBox(-14.5, 0.55, 16.5, 15.0, 1.1, 0.42, { parent: shellGroup, mat: matWhitePanel, blocksLos: false });
  addSolidBox(14.5, 0.55, 16.5, 15.0, 1.1, 0.42, { parent: shellGroup, mat: matWhitePanel, blocksLos: false });
  addSolidBox(29.0, 0.55, -16.0, 0.42, 1.1, 18.0, { parent: shellGroup, mat: matWhitePanel, blocksLos: false });
  addSolidBox(0, 0.55, -28.5, 36.0, 1.1, 0.42, { parent: shellGroup, mat: matWhitePanel, blocksLos: false });

  // =========================================================================
  // 2. DATA STRUCTURES FOR ROOMS, DOORS, ELEVATOR, SNIPER NESTS & WAYPOINTS
  // =========================================================================
  const rooms: HotelRoomDescriptor[] = [];
  const roomsByFloor: HotelRoomDescriptor[][] = Array.from({ length: storyCount }, () => []);
  const doorBindings = new Map<string, DynamicDoorBinding>();
  const hoistDoorsByFloor: HoistDoorBinding[] = [];
  const elevatorCallPositionsByFloor: Array<{ x: number; y: number; z: number }> = [];
  const sniperNests: HotelSniperNest[] = [];
  const corridorSpawnsByFloor: Array<Array<{ x: number; y: number; z: number }>> = Array.from({ length: storyCount + 1 }, () => []);
  const ledgeSpawnsByFloor: Array<Array<{ x: number; y: number; z: number }>> = Array.from({ length: storyCount + 1 }, () => []);
  const annexSpawnsByFloor: Array<Array<{ x: number; y: number; z: number }>> = Array.from({ length: storyCount + 1 }, () => []);
  const stairwellSpawnsByFloor: Array<{ west: { x: number; y: number; z: number }; east: { x: number; y: number; z: number } }> = [];
  const walkRouteToRoof: HotelWalkWaypoint[] = [];

  // Section 2 Law: THE STAIRS ALWAYS WORK! Both West and East stair cores run Floor 0 -> Roof cleanly.
  // Annex detours & open windows remain intact as the fast, exposed, unwatched alternate choice!
  const isAnnexDetourUp = (f: number): boolean => f > 0 && f % 2 === 1 && f < storyCount - 1;

  // =========================================================================
  // 3. BUILD FLOOR 0 (FANCY GRAND LOBBY + CONCIERGE ALTAR + BREEZEWAY + STAIRS)
  // =========================================================================
  const lobbyGroup = floorGroups[0];

  // Exterior perimeter walls of Lobby (Floor 0)
  addWallAlongX(HOTEL_MIN_X, HOTEL_MAX_X, HOTEL_MAX_Z, 0, HOTEL_FLOOR_H, HOTEL_WALL_T, matWhitePanel, shellGroup, {
    cx: 0,
    width: 6.4,
    sillH: 0,
    topH: 3.0,
  });
  addWallAlongX(HOTEL_MIN_X, HOTEL_MAX_X, HOTEL_MIN_Z, 0, HOTEL_FLOOR_H, HOTEL_WALL_T, matWhitePanel, shellGroup, {
    cx: 0,
    width: 6.0,
    sillH: 0,
    topH: 2.9,
  });
  addSolidBox(HOTEL_MIN_X, HOTEL_FLOOR_H * 0.5, 0, HOTEL_WALL_T, HOTEL_FLOOR_H, 17, { parent: shellGroup, mat: matWhitePanel, blocksLos: true, wallRunnable: true });
  addSolidBox(HOTEL_MAX_X, HOTEL_FLOOR_H * 0.5, 0, HOTEL_WALL_T, HOTEL_FLOOR_H, 17, { parent: shellGroup, mat: matWhitePanel, blocksLos: true, wallRunnable: true });

  // Exterior crimson constructivist belt stripe
  addSolidBox(0, HOTEL_FLOOR_H - 0.22, HOTEL_MAX_Z + 0.16, 44.4, 0.42, 0.12, { parent: shellGroup, mat: matRedBand, visualOnly: true });
  addSolidBox(0, HOTEL_FLOOR_H - 0.22, HOTEL_MIN_Z - 0.16, 44.4, 0.42, 0.12, { parent: shellGroup, mat: matRedBand, visualOnly: true });

  // Lobby fluted crimson marble columns with sculpted brass bases & capitals (Defect #11 & #12)
  for (const cx of [-9.5, -4.6, 4.6, 9.5]) {
    for (const cz of [-4.0, 3.8]) {
      const colMesh = new THREE.Mesh(flutedColGeo, matRedBand);
      colMesh.position.set(cx, HOTEL_FLOOR_H * 0.5, cz);
      lobbyGroup.add(colMesh);
      const colBase = new THREE.Mesh(colBaseGeo, matBrass);
      colBase.position.set(cx, 0.15, cz);
      lobbyGroup.add(colBase);
      const colCap = new THREE.Mesh(colCapGeo, matBrass);
      colCap.position.set(cx, HOTEL_FLOOR_H - 0.30, cz);
      lobbyGroup.add(colCap);
      // Invisible solid collider for column
      const colBox = addSolidBoxFull(cx, HOTEL_FLOOR_H * 0.5, cz, 0.68, HOTEL_FLOOR_H, 0.68, { parent: lobbyGroup, mat: matRedBand, blocksLos: true });
      colBox.mesh.visible = false;
    }
  }

  // Coffered ceiling beams + 3 ORNATE MULTI-TIER BRASS-AND-CRYSTAL CHANDELIERS
  for (const beamX of [-9.5, 0, 9.5]) {
    addSolidBox(beamX, HOTEL_FLOOR_H - 0.28, 0, 0.35, 0.24, 16.4, { parent: lobbyGroup, mat: matWoodDark, visualOnly: true });
  }
  for (const chX of [-6.5, 0, 6.5]) {
    const chZ = chX === 0 ? 1.5 : -0.8;
    const stem = new THREE.Mesh(unitCyl, matBrass);
    stem.position.set(chX, HOTEL_FLOOR_H - 0.65, chZ);
    stem.scale.set(0.06, 0.72, 0.06);
    const rBig = new THREE.Mesh(chandelierRingBig, matBrass);
    rBig.position.set(chX, HOTEL_FLOOR_H - 0.92, chZ);
    const rSmall = new THREE.Mesh(chandelierRingSmall, matBrass);
    rSmall.position.set(chX, HOTEL_FLOOR_H - 1.12, chZ);
    lobbyGroup.add(stem, rBig, rSmall);
    for (let k = 0; k < 6; k++) {
      const ang = (k * Math.PI * 2) / 6;
      const pend = new THREE.Mesh(crystalPendantGeo, matCrystal);
      pend.position.set(chX + Math.cos(ang) * 0.74, HOTEL_FLOOR_H - 0.98, chZ + Math.sin(ang) * 0.74);
      lobbyGroup.add(pend);
    }
  }

  // Potted lobby palms in turned brass urns with arched capsule fronds
  for (const [px, pz] of [[-3.1, 6.8], [3.1, 6.8], [-12.2, -5.8], [12.4, 5.4]]) {
    const urn = new THREE.Mesh(urnGeo, matBrass);
    urn.position.set(px, 0, pz);
    lobbyGroup.add(urn);
    const trunk = new THREE.Mesh(unitCyl, matWoodDark);
    trunk.position.set(px, 0.96, pz);
    trunk.scale.set(0.12, 0.85, 0.12);
    lobbyGroup.add(trunk);
    for (let lf = 0; lf < 6; lf++) {
      const ang = (lf * Math.PI * 2) / 6 + 0.25;
      const frond = new THREE.Mesh(palmFrondGeo, matPalmLeaf);
      frond.position.set(px + Math.cos(ang) * 0.42, 1.44 + (lf % 2) * 0.12, pz + Math.sin(ang) * 0.42);
      frond.rotation.set(0, -ang, -0.34);
      lobbyGroup.add(frond);
    }
  }

  // CONCIERGE ALTAR DESK (marble + mahogany + brass trim + turned desk lamp, commanding sightline!)
  const conciergePos = new THREE.Vector3(-4.2, 0, -5.6);
  addSolidBox(-4.2, 0.52, -4.35, 5.4, 1.04, 0.78, { parent: lobbyGroup, mat: matWoodDark, blocksLos: false });
  addSolidBox(-4.2, 1.08, -4.35, 5.6, 0.10, 0.92, { parent: lobbyGroup, mat: matLobbyMarble, visualOnly: true });
  addSolidBox(-4.2, 0.94, -3.94, 5.4, 0.07, 0.06, { parent: lobbyGroup, mat: matBrass, visualOnly: true });
  // Brass service bell + ledger + turned brass banker lamp
  const serviceBell = new THREE.Mesh(brassKnobGeo, matBrass);
  serviceBell.scale.set(3.2, 2.2, 3.2);
  serviceBell.position.set(-2.9, 1.15, -4.25);
  lobbyGroup.add(serviceBell);
  addSolidBox(-4.4, 1.16, -4.32, 0.52, 0.05, 0.36, { parent: lobbyGroup, mat: matVelvetRed, visualOnly: true });
  const cLampBase = new THREE.Mesh(lampBaseGeo, matBrass);
  cLampBase.position.set(-5.6, 1.13, -4.32);
  const cLampShade = new THREE.Mesh(lampShadeGeo, matLampShade);
  cLampShade.position.set(-5.6, 1.50, -4.32);
  lobbyGroup.add(cLampBase, cLampShade);
  // Key-pigeonhole mahogany wall behind Concierge with brass key hooks + АДМИНИСТРАТОР plaque
  addSolidBox(-4.2, 1.65, -7.25, 5.0, 2.3, 0.26, { parent: lobbyGroup, mat: matWoodDark, blocksLos: true });
  for (let row = 0; row < 3; row++) {
    addSolidBox(-4.2, 1.15 + row * 0.42, -7.10, 4.4, 0.04, 0.06, { parent: lobbyGroup, mat: matBrass, visualOnly: true });
  }
  addSolidBox(-4.2, 2.98, -7.15, 3.8, 0.72, 0.08, { parent: lobbyGroup, mat: matSignAdmin, visualOnly: true });

  // Modeled tufted velvet lounge armchairs & turned-leg coffee table (South-East Lobby lounge)
  for (const az of [2.6, 4.4, 6.2]) {
    const cushion = new THREE.Mesh(pillowGeo, matVelvetRed);
    cushion.scale.set(2.4, 2.8, 2.6);
    cushion.position.set(9.4, 0.44, az);
    const backCush = new THREE.Mesh(pillowGeo, matVelvetRed);
    backCush.scale.set(2.3, 3.6, 1.0);
    backCush.rotation.y = Math.PI * 0.5;
    backCush.position.set(9.92, 0.76, az);
    lobbyGroup.add(cushion, backCush);
    for (const [lx, lz] of [[-0.4, -0.38], [0.4, -0.38], [-0.4, 0.38], [0.4, 0.38]]) {
      const leg = new THREE.Mesh(turnedLegGeo, matWoodDark);
      leg.position.set(9.4 + lx, 0.20, az + lz);
      lobbyGroup.add(leg);
    }
    const chairCol = addSolidBoxFull(9.4, 0.38, az, 1.15, 0.76, 1.05, { parent: lobbyGroup, mat: matVelvetRed, blocksLos: false });
    chairCol.mesh.visible = false;
  }
  addSolidBox(7.2, 0.48, 4.4, 0.96, 0.07, 2.2, { parent: lobbyGroup, mat: matWoodDark, blocksLos: false });
  addSolidBox(7.2, 0.52, 4.4, 0.98, 0.03, 2.24, { parent: lobbyGroup, mat: matBrass, visualOnly: true });
  for (const [lx, lz] of [[-0.40, -0.95], [0.40, -0.95], [-0.40, 0.95], [0.40, 0.95]]) {
    const leg = new THREE.Mesh(turnedLegGeo, matWoodDark);
    leg.position.set(7.2 + lx, 0.22, 4.4 + lz);
    lobbyGroup.add(leg);
  }

  // Turned brass velvet-rope stanchions flanking carpet runner
  for (const sz of [1.2, 4.4]) {
    for (const sx of [-2.3, 2.3]) {
      const post = new THREE.Mesh(balusterGeo, matBrass);
      post.position.set(sx, 0.46, sz);
      const finial = new THREE.Mesh(brassKnobGeo, matBrass);
      finial.scale.setScalar(1.8);
      finial.position.set(sx, 0.94, sz);
      lobbyGroup.add(post, finial);
    }
  }

  // Ground-level concrete breezeway joining Main Hotel to Annex Wing under construction
  addSolidBox(-3.4, HOTEL_FLOOR_H * 0.5, -12.0, 0.28, HOTEL_FLOOR_H, 7.0, { parent: shellGroup, mat: matRawConcrete, blocksLos: true, wallRunnable: true });
  addSolidBox(3.4, HOTEL_FLOOR_H * 0.5, -12.0, 0.28, HOTEL_FLOOR_H, 7.0, { parent: shellGroup, mat: matRawConcrete, blocksLos: true, wallRunnable: true });
  addSolidBox(0, HOTEL_FLOOR_H - HOTEL_SLAB_T * 0.5, -12.0, 7.2, HOTEL_SLAB_T, 7.0, { parent: shellGroup, mat: matRawConcrete, blocksLos: true });

  // Floor 0 West Stairwell (OPEN -> climbs Floor 0 to Floor 1)
  addSolidBox(-17.5, HOTEL_FLOOR_H * 0.5, -5.15, HOTEL_WALL_T, HOTEL_FLOOR_H, 6.7, { parent: lobbyGroup, mat: matWallHigh, blocksLos: true });
  addWalkableStairFlight(-20.5, 2.6, 0, 3.6, -1, lobbyGroup, matRawConcrete, 'stair_w0');

  // Floor 0 East Stairwell (ALSO ALWAYS OPEN -> climbs Floor 0 to Floor 1! Zero barricades!)
  addSolidBox(17.5, HOTEL_FLOOR_H * 0.5, -5.15, HOTEL_WALL_T, HOTEL_FLOOR_H, 6.7, { parent: lobbyGroup, mat: matWallHigh, blocksLos: true });
  addWalkableStairFlight(20.5, 2.6, 0, 3.6, -1, lobbyGroup, matRawConcrete, 'stair_e0');

  stairwellSpawnsByFloor.push({
    west: { x: -18.4, y: 0, z: 4.5 },
    east: { x: 18.4, y: 0, z: 4.5 },
  });

  // Floor 0 Elevator hoistway frame & doors (South-East corner at x=20.5, z=5.8..8.4)
  const buildHoistwayFloor = (f: number, fy: number, parentGroup: THREE.Group) => {
    // Hoistway left/right walls enclosing shaft (west wall at x=19.2, east wall is HOTEL_MAX_X=22, south is HOTEL_MAX_Z=8.5)
    addSolidBox(19.16, fy + HOTEL_FLOOR_H * 0.5, ELEVATOR_CZ, 0.16, HOTEL_FLOOR_H, 2.68, {
      parent: shellGroup,
      mat: matRedBand,
      blocksLos: true,
      idPrefix: `elevator_shaft_w_f${f}`,
    });
    // North header lintel above elevator doorway (z = 5.80)
    addSolidBox(ELEVATOR_CX, fy + 3.05, ELEVATOR_DOOR_Z - 0.04, 2.68, 1.10, 0.18, {
      parent: shellGroup,
      mat: matRedBand,
      blocksLos: true,
      idPrefix: `elevator_lintel_f${f}`,
    });
    // ЛИФТ brass-framed sign above door
    addSolidBox(ELEVATOR_CX, fy + 2.86, ELEVATOR_DOOR_Z - 0.16, 1.15, 0.36, 0.06, {
      parent: parentGroup,
      mat: matSignElevator,
      visualOnly: true,
    });
    // Brass call button panel on West jamb
    addSolidBox(19.04, fy + 1.28, ELEVATOR_DOOR_Z - 0.12, 0.14, 0.32, 0.06, {
      parent: parentGroup,
      mat: matBrass,
      visualOnly: true,
    });
    addSolidBox(19.04, fy + 1.28, ELEVATOR_DOOR_Z - 0.16, 0.05, 0.05, 0.03, {
      parent: parentGroup,
      mat: matSconceGlow,
      visualOnly: true,
    });

    // Sliding visual hoistway door leaves
    const leftLeaf = new THREE.Mesh(unitBox, matBrass);
    leftLeaf.position.set(ELEVATOR_CX - 0.58, fy + 1.25, ELEVATOR_DOOR_Z - 0.02);
    leftLeaf.scale.set(1.16, 2.48, 0.07);
    parentGroup.add(leftLeaf);

    const rightLeaf = new THREE.Mesh(unitBox, matBrass);
    rightLeaf.position.set(ELEVATOR_CX + 0.58, fy + 1.25, ELEVATOR_DOOR_Z - 0.02);
    rightLeaf.scale.set(1.16, 2.48, 0.07);
    parentGroup.add(rightLeaf);

    // Dynamic safety barrier collider across hoistway doorway (solid when cab is NOT open at this floor!)
    const closedY = fy + 1.25;
    const halfY = 1.24;
    const barrier = addSolidBoxFull(ELEVATOR_CX, closedY, ELEVATOR_DOOR_Z - 0.02, 2.38, halfY * 2, 0.12, {
      parent: shellGroup,
      mat: matBrass,
      blocksLos: true,
      idPrefix: `elevator_hoist_f${f}`,
    });
    barrier.mesh.visible = false; // leaves handle visuals

    hoistDoorsByFloor.push({
      floor: f,
      leftLeaf,
      rightLeaf,
      barrierCourseBox: barrier.courseBox!,
      barrierCol3D: barrier.collider3D!,
      barrierRayTarget: barrier.rayTarget!,
      closedY,
      halfY,
    });

    elevatorCallPositionsByFloor.push({ x: 19.6, y: fy, z: 5.15 });
  };

  buildHoistwayFloor(0, 0, lobbyGroup);

  // Lobby motivated warm chandelier lights (3 warm pools for Fancy Lobby)
  for (const [lx, lz] of [[-5.0, -2.5], [0, 2.2], [6.5, -1.2]]) {
    const ll = new THREE.PointLight(0xffebd0, 2.25, 19, 1.55);
    ll.position.set(lx, 2.95, lz);
    lobbyGroup.add(ll);
    floorLights[0].push(ll);
  }

  corridorSpawnsByFloor[0].push(
    { x: 6.5, y: 0, z: 1.5 },
    { x: -11.5, y: 0, z: 2.2 },
    { x: 11.5, y: 0, z: -2.5 },
    { x: 0, y: 0, z: -11.8 },
  );

  // =========================================================================
  // 4. BUILD HOTEL FLOORS 1 .. (storyCount - 1) — 10 ROOMS/FLOOR (100 ON LV1)
  // =========================================================================
  let homeRoomDesc: HotelRoomDescriptor | null = null;
  let workbenchPos = new THREE.Vector3(-14.0, HOTEL_FLOOR_H, -6.2);
  let homeCabinetPos = new THREE.Vector3(-16.2, HOTEL_FLOOR_H, -5.8);

  for (let f = 1; f < storyCount; f++) {
    const floorY = f * HOTEL_FLOOR_H;
    const fg = floorGroups[f];
    const detourAnnex = isAnnexDetourUp(f);
    const annexEntryFromBelow = f >= 2 && isAnnexDetourUp(f - 1);
    const altitudeClass: HotelAltitudeClass =
      f >= storyCount - 3 ? 'high' : f >= 4 ? 'mid' : 'low';
    const isPenthouseFloor = f === storyCount - 1;
    const wallMat =
      altitudeClass === 'high' ? matWallHigh : altitudeClass === 'mid' ? matWallMid : matWallLow;

    // -----------------------------------------------------------------------
    // 4A. FLOOR SLABS (UNOBSTRUCTED WEST & EAST STAIRWELLS + ELEVATOR SHAFT)
    // -----------------------------------------------------------------------
    // Central main slab covering all 10 rooms + corridor: x in [-17.5, +17.5], z in [-8.5, +8.5]
    addSolidBox(0, floorY - HOTEL_SLAB_T * 0.5, 0, 35.0, HOTEL_SLAB_T, 17.0, {
      parent: shellGroup,
      mat: matRawConcrete,
      blocksLos: true,
      idPrefix: `slab_main_f${f}`,
    });

    // West stairwell slab ALWAYS open for continuous Floor 0 -> Roof West staircase!
    addSolidBox(-18.35, floorY - HOTEL_SLAB_T * 0.5, 0, 1.7, HOTEL_SLAB_T, 17.0, {
      parent: shellGroup,
      mat: matRawConcrete,
      blocksLos: true,
      idPrefix: `slab_wwalk_f${f}`,
    });
    addSolidBox(-20.6, floorY - HOTEL_SLAB_T * 0.5, -6.05, 2.8, HOTEL_SLAB_T, 4.9, {
      parent: shellGroup,
      mat: matRawConcrete,
      blocksLos: true,
      idPrefix: `slab_wn_f${f}`,
    });
    addSolidBox(-20.6, floorY - HOTEL_SLAB_T * 0.5, 6.05, 2.8, HOTEL_SLAB_T, 4.9, {
      parent: shellGroup,
      mat: matRawConcrete,
      blocksLos: true,
      idPrefix: `slab_ws_f${f}`,
    });

    // East stairwell slab ALWAYS open for continuous Floor 0 -> Roof East staircase,
    // WITH South-East Elevator Shaft opening carved cleanly at z in [5.8, 8.5], x in [19.2, 22.0]!
    addSolidBox(18.35, floorY - HOTEL_SLAB_T * 0.5, 0, 1.7, HOTEL_SLAB_T, 17.0, {
      parent: shellGroup,
      mat: matRawConcrete,
      blocksLos: true,
      idPrefix: `slab_ewalk_f${f}`,
    });
    addSolidBox(20.6, floorY - HOTEL_SLAB_T * 0.5, -6.05, 2.8, HOTEL_SLAB_T, 4.9, {
      parent: shellGroup,
      mat: matRawConcrete,
      blocksLos: true,
      idPrefix: `slab_en_f${f}`,
    });
    // East South landing between stair bottom (z=3.6) and elevator doorway (z=5.8)
    addSolidBox(20.6, floorY - HOTEL_SLAB_T * 0.5, 4.70, 2.8, HOTEL_SLAB_T, 2.20, {
      parent: shellGroup,
      mat: matRawConcrete,
      blocksLos: true,
      idPrefix: `slab_es_f${f}`,
    });

    // Elevator hoistway frame & sliding doors on this floor
    buildHoistwayFloor(f, floorY, fg);

    // Crimson hallway runner carpet along central corridor
    addSolidBox(0, floorY + 0.014, 0, 34.8, 0.028, 2.35, {
      parent: fg,
      mat: isPenthouseFloor ? matCarpetLobby : matCarpetRed,
      visualOnly: true,
    });

    // Corridor interior architectural trim: brass/wood ceiling cornice & wall sconces + framed prints!
    const trimMat = altitudeClass === 'high' ? matBrass : matWoodDark;
    addSolidBox(0, floorY + HOTEL_FLOOR_H - 0.16, -HOTEL_CORRIDOR_HALF_Z + 0.18, 35.0, 0.12, 0.08, { parent: fg, mat: trimMat, visualOnly: true });
    addSolidBox(0, floorY + HOTEL_FLOOR_H - 0.16, HOTEL_CORRIDOR_HALF_Z - 0.18, 35.0, 0.12, 0.08, { parent: fg, mat: trimMat, visualOnly: true });
    for (let sx = -14.0; sx <= 14.0; sx += 7.0) {
      // Warm brass-and-glass corridor sconces on North & South walls
      for (const sSide of [-1, 1]) {
        const wz = sSide * (HOTEL_CORRIDOR_HALF_Z - 0.18);
        addSolidBox(sx + 1.9, floorY + 2.15, wz, 0.14, 0.24, 0.08, { parent: fg, mat: matBrass, visualOnly: true });
        addSolidBox(sx + 1.9, floorY + 2.28, wz - sSide * 0.05, 0.12, 0.18, 0.10, { parent: fg, mat: matSconceGlow, visualOnly: true });
      }
      // Framed constructivist prints between room doors
      addSolidBox(sx + 0.7, floorY + 1.72, -HOTEL_CORRIDOR_HALF_Z + 0.16, 0.68, 0.86, 0.04, {
        parent: fg,
        mat: (Math.round(sx) + f) % 2 === 0 ? matArtA : matArtB,
        visualOnly: true,
      });
      addSolidBox(sx + 0.7, floorY + 1.72, HOTEL_CORRIDOR_HALF_Z - 0.16, 0.68, 0.86, 0.04, {
        parent: fg,
        mat: (Math.round(sx) + f) % 2 === 0 ? matArtB : matArtA,
        visualOnly: true,
      });
    }

    // Penthouse extra corridor chandelier on top room floor
    if (isPenthouseFloor) {
      for (const px of [-7, 0, 7]) {
        addSolidBox(px, floorY + HOTEL_FLOOR_H - 0.55, 0, 0.9, 0.08, 0.9, { parent: fg, mat: matBrass, visualOnly: true });
        addSolidBox(px, floorY + HOTEL_FLOOR_H - 0.65, 0, 0.35, 0.16, 0.35, { parent: fg, mat: matCrystal, visualOnly: true });
      }
    }

    // -----------------------------------------------------------------------
    // 4B. EXTERIOR FACADE WALLS (RED & WHITE Soviet precast panels + ledges)
    // -----------------------------------------------------------------------
    addSolidBox(HOTEL_MIN_X, floorY + HOTEL_FLOOR_H * 0.5, 0, HOTEL_WALL_T, HOTEL_FLOOR_H, 17, { parent: shellGroup, mat: matWhitePanel, blocksLos: true, wallRunnable: true });
    addSolidBox(HOTEL_MAX_X, floorY + HOTEL_FLOOR_H * 0.5, 0, HOTEL_WALL_T, HOTEL_FLOOR_H, 17, { parent: shellGroup, mat: matWhitePanel, blocksLos: true, wallRunnable: true });
    addSolidBox(HOTEL_MIN_X - 0.16, floorY + HOTEL_FLOOR_H * 0.5, 0, 0.08, HOTEL_FLOOR_H, 3.2, { parent: shellGroup, mat: matRedBand, visualOnly: true });
    addSolidBox(HOTEL_MAX_X + 0.16, floorY + HOTEL_FLOOR_H * 0.5, 0, 0.08, HOTEL_FLOOR_H, 3.2, { parent: shellGroup, mat: matRedBand, visualOnly: true });

    if (f % 2 === 1) {
      addSolidBox(0, floorY + HOTEL_FLOOR_H - 0.18, HOTEL_MAX_Z + 0.16, 44.4, 0.36, 0.1, { parent: shellGroup, mat: matRedBand, visualOnly: true });
      addSolidBox(0, floorY + HOTEL_FLOOR_H - 0.18, HOTEL_MIN_Z - 0.16, 44.4, 0.36, 0.1, { parent: shellGroup, mat: matRedBand, visualOnly: true });
    }

    // Exterior North Ledge / Balcony slab on every floor (inhabited exterior route!)
    addSolidBox(0, floorY - HOTEL_SLAB_T * 0.5, -9.45, 35.4, HOTEL_SLAB_T, 2.0, {
      parent: shellGroup,
      mat: matWhitePanel,
      blocksLos: true,
      idPrefix: `ledge_n_f${f}`,
    });
    addSolidBox(-13.5, floorY + 0.45, HOTEL_LEDGE_MIN_Z + 0.1, 7.6, 0.9, 0.18, { parent: shellGroup, mat: matRedBand, blocksLos: false });
    addSolidBox(0.0, floorY + 0.45, HOTEL_LEDGE_MIN_Z + 0.1, 9.6, 0.9, 0.18, { parent: shellGroup, mat: matWhitePanel, blocksLos: false });
    addSolidBox(13.5, floorY + 0.45, HOTEL_LEDGE_MIN_Z + 0.1, 7.6, 0.9, 0.18, { parent: shellGroup, mat: matRedBand, blocksLos: false });
    addSolidBox(-14.6, floorY + 0.35, -9.75, 0.9, 0.7, 0.7, { parent: fg, mat: matWoodLight, blocksLos: false });

    // DEFECT #13 FIX: Continuous 100% SEALED stairwell dividing walls along x = ±17.5!
    // Covers z = [-8.5, -1.5] (sealing rooms x01 & x09 completely!) and z = [+1.5, +8.5] (sealing x02 & x10!).
    // Only the framed 3.0m central corridor archway (z in [-1.5, +1.5]) opens into the grand stairwells.
    for (const wx of [-17.5, 17.5]) {
      addSolidBox(wx, floorY + HOTEL_FLOOR_H * 0.5, -5.0, HOTEL_WALL_T, HOTEL_FLOOR_H, 7.0, { parent: fg, mat: wallMat, blocksLos: true, idPrefix: `stair_div_n_f${f}` });
      addSolidBox(wx, floorY + HOTEL_FLOOR_H * 0.5, 5.0, HOTEL_WALL_T, HOTEL_FLOOR_H, 7.0, { parent: fg, mat: wallMat, blocksLos: true, idPrefix: `stair_div_s_f${f}` });
      // Framed brass-and-mahogany stairwell entrance arch at z in [-1.5, +1.5]
      addSolidBox(wx, floorY + HOTEL_FLOOR_H - 0.45, 0, HOTEL_WALL_T + 0.04, 0.90, 3.0, { parent: fg, mat: matWoodDark, blocksLos: true });
    }

    // Stairwell exterior North/South caps
    addSolidBox(-19.75, floorY + HOTEL_FLOOR_H * 0.5, HOTEL_MIN_Z, 4.5, HOTEL_FLOOR_H, HOTEL_WALL_T, { parent: shellGroup, mat: matWhitePanel, blocksLos: true });
    addSolidBox(-19.75, floorY + HOTEL_FLOOR_H * 0.5, HOTEL_MAX_Z, 4.5, HOTEL_FLOOR_H, HOTEL_WALL_T, { parent: shellGroup, mat: matWhitePanel, blocksLos: true });
    addSolidBox(19.75, floorY + HOTEL_FLOOR_H * 0.5, HOTEL_MIN_Z, 4.5, HOTEL_FLOOR_H, HOTEL_WALL_T, { parent: shellGroup, mat: matWhitePanel, blocksLos: true });
    addSolidBox(19.75, floorY + HOTEL_FLOOR_H * 0.5, HOTEL_MAX_Z, 4.5, HOTEL_FLOOR_H, HOTEL_WALL_T, { parent: shellGroup, mat: matWhitePanel, blocksLos: true });

    // -----------------------------------------------------------------------
    // 4C. CONTINUOUS OPEN STAIRWELL FLIGHTS (BOTH WEST AND EAST ALWAYS WORK!)
    // -----------------------------------------------------------------------
    addWalkableStairFlight(-20.5, 2.6, floorY, 3.6, -1, fg, matRawConcrete, `stair_w${f}`);
    addWalkableStairFlight(20.5, 2.6, floorY, 3.6, -1, fg, matRawConcrete, `stair_e${f}`);
    if (f === storyCount - 1) {
      addSolidBox(-20.5, floorY + 2.6, 5.8, 2.4, 0.55, 0.08, { parent: fg, mat: matSignRoof, visualOnly: true });
      addSolidBox(20.5, floorY + 2.6, 4.6, 2.2, 0.50, 0.08, { parent: fg, mat: matSignRoof, visualOnly: true });
    }

    stairwellSpawnsByFloor.push({
      west: { x: -18.4, y: floorY, z: 4.5 },
      east: { x: 18.4, y: floorY, z: 4.5 },
    });

    // -----------------------------------------------------------------------
    // 4D. 10 ROOMS PER FLOOR (100 WORKING DOORS, BATHROOMS, TRACES, CLOSETS, PHONES)
    // -----------------------------------------------------------------------
    for (let bay = 0; bay < HOTEL_BAYS_PER_SIDE; bay++) {
      const bayMinX = HOTEL_BAY_START_X + bay * HOTEL_BAY_W;
      const bayMaxX = bayMinX + HOTEL_BAY_W;
      const bayCx = (bayMinX + bayMaxX) * 0.5;

      if (bay > 0) {
        addSolidBox(bayMinX, floorY + HOTEL_FLOOR_H * 0.5, -5.25, HOTEL_WALL_T, HOTEL_FLOOR_H, 6.5, { parent: fg, mat: wallMat, blocksLos: true });
        addSolidBox(bayMinX, floorY + HOTEL_FLOOR_H * 0.5, 5.25, HOTEL_WALL_T, HOTEL_FLOOR_H, 6.5, { parent: fg, mat: wallMat, blocksLos: true });
      }

      for (const side of ['north', 'south'] as const) {
        const isNorth = side === 'north';
        const roomIdxOnFloor = bay * 2 + (isNorth ? 1 : 2); // 1..10
        const roomNumber = `${f}${String(roomIdxOnFloor).padStart(2, '0')}`;
        const isHomeRoom = f === 1 && bay === 0 && isNorth; // Room 101 is Home!
        const isPenthouse = isPenthouseFloor && bay === 2 && isNorth; // Top center Penthouse Suite!
        // Open exterior windows on Bay 1 & Bay 3 North on EVERY room floor (fast, exposed exterior choice & window body disposal!)
        const hasOpenWindow = isNorth && (bay === 1 || bay === 3);

        const corrWallZ = isNorth ? -HOTEL_CORRIDOR_HALF_Z : HOTEL_CORRIDOR_HALF_Z;
        const extWallZ = isNorth ? HOTEL_MIN_Z : HOTEL_MAX_Z;
        const roomCenterZ = isNorth ? -5.25 : 5.25;
        const doorCx = bayCx - 1.4;
        const occupantCount = rollRoomOccupantCount(f, bay, isNorth, isHomeRoom, level);

        // Corridor-facing wall with 1.55m x 2.45m doorway
        addWallAlongX(bayMinX, bayMaxX, corrWallZ, floorY, HOTEL_FLOOR_H, HOTEL_WALL_T, wallMat, fg, {
          cx: doorCx,
          width: 1.55,
          sillH: 0,
          topH: 2.45,
        });

        // Door frame jambs, header & brass threshold strip (eliminates bare corridor look!)
        const frameMat = altitudeClass === 'high' ? matBrass : matWoodDark;
        addSolidBox(doorCx - 0.80, floorY + 1.24, corrWallZ, 0.08, 2.48, 0.34, { parent: fg, mat: frameMat, visualOnly: true });
        addSolidBox(doorCx + 0.80, floorY + 1.24, corrWallZ, 0.08, 2.48, 0.34, { parent: fg, mat: frameMat, visualOnly: true });
        addSolidBox(doorCx, floorY + 2.48, corrWallZ, 1.68, 0.09, 0.34, { parent: fg, mat: frameMat, visualOnly: true });
        addSolidBox(doorCx, floorY + 0.015, corrWallZ, 1.54, 0.03, 0.30, { parent: fg, mat: matBrass, visualOnly: true });

        // WORKING HINGED 3D ROOM DOOR (100 doors on Level 1!)
        const doorPivot = new THREE.Group();
        const hingeX = doorCx - 0.74;
        doorPivot.position.set(hingeX, floorY, corrWallZ);
        const doorLeafMesh = new THREE.Mesh(unitBox, isHomeRoom ? matRedBand : matDoorWood);
        doorLeafMesh.position.set(0.74, 1.21, 0);
        doorLeafMesh.scale.set(1.48, 2.40, 0.07);
        doorPivot.add(doorLeafMesh);
        // Brass door handle (both corridor & interior sides)
        const handleMesh = new THREE.Mesh(unitBox, matBrass);
        handleMesh.position.set(1.30, 1.04, 0);
        handleMesh.scale.set(0.14, 0.05, 0.16);
        doorPivot.add(handleMesh);
        fg.add(doorPivot);

        // Dynamic door collider & RANDOM DOOR STATES (locked | closed | open | left_open)
        const doorHash = ((f * 23 + bay * 11 + (isNorth ? 3 : 7) + level * 5) % 20 + 20) % 20;
        const isWalkabilityPassage = isHomeRoom || (bay === 1 && isNorth && (f === 1 || f === 2));
        const initialDoorState: HotelDoorState = isHomeRoom
          ? 'open'
          : isWalkabilityPassage
            ? 'left_open'
            : doorHash < 7
              ? 'locked'
              : doorHash < 16
                ? 'closed'
                : doorHash < 18
                  ? 'open'
                  : 'left_open';
        const initialOpenFrac = initialDoorState === 'closed' || initialDoorState === 'locked' ? 0 : 1;
        const openSign = isNorth ? 1 : -1; // swings inward into room
        doorPivot.rotation.y = openSign * initialOpenFrac * 1.62;

        const closedY = floorY + 1.21;
        const halfY = 1.20;
        const doorSolid = addSolidBoxFull(doorCx, closedY, corrWallZ, 1.48, halfY * 2, 0.10, {
          parent: shellGroup,
          mat: matDoorWood,
          blocksLos: true,
          idPrefix: `room_door_${roomNumber}`,
        });
        doorSolid.mesh.visible = false; // doorPivot handles visuals

        // Room number plaque beside doorway
        const plaqueTex = createRoomPlaqueTexture(roomNumber, isHomeRoom, isPenthouse);
        if (plaqueTex) ownedTex.push(plaqueTex);
        const plaqueMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, map: plaqueTex ?? null, roughness: 0.45 }));
        const plaqueMesh = new THREE.Mesh(unitBox, plaqueMat);
        plaqueMesh.position.set(doorCx + 1.15, floorY + 1.82, corrWallZ + (isNorth ? 0.16 : -0.16));
        plaqueMesh.scale.set(0.46, 0.22, 0.03);
        fg.add(plaqueMesh);

        // Exterior window wall
        if (hasOpenWindow) {
          addWallAlongX(bayMinX, bayMaxX, extWallZ, floorY, HOTEL_FLOOR_H, HOTEL_WALL_T, matWhitePanel, shellGroup, {
            cx: bayCx,
            width: 2.1,
            sillH: 0.22,
            topH: 2.65,
          });
          addSolidBox(bayCx - 1.08, floorY + 1.44, extWallZ, 0.1, 2.45, 0.34, { parent: fg, mat: matRedBand, visualOnly: true });
          addSolidBox(bayCx + 1.08, floorY + 1.44, extWallZ, 0.1, 2.45, 0.34, { parent: fg, mat: matRedBand, visualOnly: true });
        } else {
          addWallAlongX(bayMinX, bayMaxX, extWallZ, floorY, HOTEL_FLOOR_H, HOTEL_WALL_T, matWhitePanel, shellGroup, {
            cx: bayCx,
            width: 1.8,
            sillH: 0.92,
            topH: 2.48,
            glassPane: true,
          });
        }

        // Draped Soviet fabric curtains flanking exterior window
        const curtL = new THREE.Mesh(unitCyl, matCurtain);
        curtL.position.set(bayCx - 1.24, floorY + 1.65, extWallZ + (isNorth ? 0.24 : -0.24));
        curtL.scale.set(0.32, 2.15, 0.16);
        const curtR = new THREE.Mesh(unitCyl, matCurtain);
        curtR.position.set(bayCx + 1.24, floorY + 1.65, extWallZ + (isNorth ? 0.24 : -0.24));
        curtR.scale.set(0.32, 2.15, 0.16);
        fg.add(curtL, curtR);

        // Worn patterned Soviet room carpet
        addSolidBox(bayCx, floorY + 0.012, roomCenterZ, 3.8, 0.024, 3.2, {
          parent: fg,
          mat: isPenthouse ? matCarpetLobby : matRoomCarpet,
          visualOnly: true,
        });

        // PARTITIONED TILED BATHROOM (sculpted curved porcelain sink, brass faucet, curved tub!)
        const bathX = bayMaxX - 1.12;
        const bathZ = isNorth ? -3.22 : 3.22;
        addSolidBox(bathX, floorY + 0.016, bathZ, 1.85, 0.032, 1.95, { parent: fg, mat: matBathroomTile, visualOnly: true });
        addSolidBox(bathX - 0.94, floorY + 1.15, bathZ, 0.12, 2.30, 1.72, { parent: fg, mat: matBathroomTile, blocksLos: true });
        const sinkMesh = new THREE.Mesh(basinGeo, matPorcelain);
        sinkMesh.position.set(bayMaxX - 0.44, floorY + 0.82, bathZ);
        const sinkPed = new THREE.Mesh(unitCyl, matPorcelain);
        sinkPed.position.set(bayMaxX - 0.44, floorY + 0.40, bathZ);
        sinkPed.scale.set(0.16, 0.78, 0.16);
        const faucet = new THREE.Mesh(brassKnobGeo, matBrass);
        faucet.position.set(bayMaxX - 0.30, floorY + 0.95, bathZ);
        fg.add(sinkMesh, sinkPed, faucet);
        addSolidBox(bayMaxX - 0.20, floorY + 1.48, bathZ, 0.04, 0.68, 0.52, { parent: fg, mat: matMirror, visualOnly: true });
        const tubMesh = new THREE.Mesh(tubGeo, matPorcelain);
        tubMesh.position.set(bathX - 0.08, floorY + 0.28, bathZ + (isNorth ? 0.58 : -0.58));
        fg.add(tubMesh);

        // ROOM FURNISHINGS (Defects #7, #11, #12 — logical walkable layout, modeled non-block pieces!)
        const bedX = bayCx + 1.72;
        const bedZ = isNorth ? -6.55 : 6.55;
        const deskX = bayCx - 1.95;
        const deskZ = isNorth ? -6.95 : 6.95;
        const closetX = bayMinX + 0.58;
        const closetZ = isNorth ? -4.75 : 4.75;
        const closetYaw = Math.PI * 0.5;

        // Modeled Bed: turned legs, paneled headboard, mattress, draped wool blanket, twin rounded pillows
        addSolidBox(bedX, floorY + 0.30, bedZ, 1.38, 0.22, 2.04, { parent: fg, mat: matWoodDark, blocksLos: false });
        for (const [lx, lz] of [[-0.62, -0.94], [0.62, -0.94], [-0.62, 0.94], [0.62, 0.94]]) {
          const bLeg = new THREE.Mesh(turnedLegGeo, matWoodDark);
          bLeg.scale.set(1.2, 0.65, 1.2);
          bLeg.position.set(bedX + lx, floorY + 0.12, bedZ + lz);
          fg.add(bLeg);
        }
        addSolidBox(bedX, floorY + 0.64, bedZ + (isNorth ? -0.98 : 0.98), 1.42, 0.78, 0.09, { parent: fg, mat: matWoodDark, visualOnly: true });
        addSolidBox(bedX, floorY + 0.48, bedZ, 1.30, 0.16, 1.94, { parent: fg, mat: matBedWhite, visualOnly: true });
        addSolidBox(bedX, floorY + 0.52, bedZ + (isNorth ? 0.26 : -0.26), 1.33, 0.13, 1.28, { parent: fg, mat: isPenthouse ? matVelvetRed : matBedBlanket, visualOnly: true });
        for (const pxOff of [-0.30, 0.30]) {
          const pMesh = new THREE.Mesh(pillowGeo, matBedWhite);
          pMesh.position.set(bedX + pxOff, floorY + 0.61, bedZ + (isNorth ? -0.68 : 0.68));
          fg.add(pMesh);
        }

        // Modeled Desk / Home Workbench: desktop + 4 turned walnut legs + turned-brass shaded lamp
        const deskW = isHomeRoom ? 2.15 : 1.38;
        addSolidBox(deskX, floorY + 0.80, deskZ, deskW, 0.08, 0.82, { parent: fg, mat: matWoodDark, blocksLos: false });
        const deskCol = addSolidBoxFull(deskX, floorY + 0.40, deskZ, deskW - 0.06, 0.78, 0.76, { parent: fg, mat: matWoodDark, blocksLos: false });
        deskCol.mesh.visible = false;
        for (const [lx, lz] of [[-deskW * 0.44, -0.34], [deskW * 0.44, -0.34], [-deskW * 0.44, 0.34], [deskW * 0.44, 0.34]]) {
          const dLeg = new THREE.Mesh(turnedLegGeo, matWoodDark);
          dLeg.scale.set(1.1, 1.85, 1.1);
          dLeg.position.set(deskX + lx, floorY + 0.39, deskZ + lz);
          fg.add(dLeg);
        }
        const rLampBase = new THREE.Mesh(lampBaseGeo, matBrass);
        rLampBase.position.set(deskX - 0.45, floorY + 0.84, deskZ);
        const rLampShade = new THREE.Mesh(lampShadeGeo, matLampShade);
        rLampShade.position.set(deskX - 0.45, floorY + 1.22, deskZ);
        fg.add(rLampBase, rLampShade);

        if (isHomeRoom) {
          workbenchPos = new THREE.Vector3(deskX, floorY, deskZ + 1.15);
          // Workbench props: brick, brass scale base, cash stacks
          const brickProp = new THREE.Mesh(pillowGeo, matBedWhite);
          brickProp.scale.set(0.7, 0.9, 0.7);
          brickProp.position.set(deskX - 0.42, floorY + 0.89, deskZ);
          const scaleProp = new THREE.Mesh(rotaryPhoneBaseGeo, matRedSteel);
          scaleProp.position.set(deskX + 0.06, floorY + 0.89, deskZ);
          fg.add(brickProp, scaleProp);
          addSolidBox(deskX + 0.48, floorY + 0.87, deskZ + 0.08, 0.26, 0.05, 0.16, { parent: fg, mat: matRedBand, visualOnly: true });
          // Home Room Stash Cabinet beside workbench
          homeCabinetPos = new THREE.Vector3(deskX - 1.35, floorY, deskZ + 0.55);
          addSolidBox(deskX - 1.48, floorY + 0.55, deskZ + 0.25, 0.68, 1.10, 0.68, { parent: fg, mat: matWoodDark, blocksLos: false });
          addSolidBox(deskX - 1.48, floorY + 1.12, deskZ + 0.25, 0.72, 0.06, 0.72, { parent: fg, mat: matBrass, visualOnly: true });
          const cabKnob = new THREE.Mesh(brassKnobGeo, matBrass);
          cabKnob.position.set(deskX - 1.48, floorY + 0.72, deskZ + 0.61);
          fg.add(cabKnob);
        } else {
          const traceSeed = f * 13 + bay * 7 + (isNorth ? 1 : 3);
          if (traceSeed % 2 === 0) {
            const suitcase = new THREE.Mesh(pillowGeo, matWoodLight);
            suitcase.scale.set(1.4, 2.2, 0.9);
            suitcase.position.set(bedX - 1.05, floorY + 0.22, bedZ + (isNorth ? 0.55 : -0.55));
            fg.add(suitcase);
          }
          if (traceSeed % 3 !== 0) {
            const btl = new THREE.Mesh(unitCyl, matBottleGreen);
            btl.position.set(deskX + 0.05, floorY + 0.98, deskZ + 0.06);
            btl.scale.set(0.075, 0.28, 0.075);
            fg.add(btl);
          }
          // Turned-leg wooden room chair (seat + 4 legs + backrest) tucked cleanly near desk
          const chZ = deskZ + (isNorth ? 0.68 : -0.68);
          addSolidBox(deskX, floorY + 0.44, chZ, 0.44, 0.05, 0.44, { parent: fg, mat: matWoodLight, visualOnly: true });
          addSolidBox(deskX, floorY + 0.72, chZ + (isNorth ? 0.19 : -0.19), 0.42, 0.52, 0.05, { parent: fg, mat: matWoodLight, visualOnly: true });
          for (const [lx, lz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) {
            const cLeg = new THREE.Mesh(turnedLegGeo, matWoodDark);
            cLeg.position.set(deskX + lx, floorY + 0.21, chZ + lz);
            fg.add(cLeg);
          }
        }

        // WORKING SCULPTED SOVIET ROTARY ROOM PHONE on desk
        const phoneX = deskX + (isHomeRoom ? 0.72 : 0.28);
        const phoneZ = deskZ - (isNorth ? -0.18 : 0.18);
        const pBase = new THREE.Mesh(rotaryPhoneBaseGeo, matPhoneBlack);
        pBase.position.set(phoneX, floorY + 0.885, phoneZ);
        const pHandset = new THREE.Mesh(rotaryHandsetGeo, matPhoneBlack);
        pHandset.position.set(phoneX, floorY + 0.955, phoneZ);
        fg.add(pBase, pHandset);
        const ledMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x3f1212 }));
        const phoneLedMesh = new THREE.Mesh(brassKnobGeo, ledMat);
        phoneLedMesh.position.set(phoneX, floorY + 0.93, phoneZ + (isNorth ? 0.10 : -0.10));
        fg.add(phoneLedMesh);

        // INTERACTABLE ROOM CLOSET / WARDROBE with cornice trim & brass handles
        addSolidBox(closetX, floorY + 1.05, closetZ, 0.78, 2.1, 1.32, { parent: fg, mat: matWoodDark, blocksLos: true });
        addSolidBox(closetX + 0.04, floorY + 2.13, closetZ, 0.86, 0.08, 1.40, { parent: fg, mat: matWoodDark, visualOnly: true });
        const closetDoorPivot = new THREE.Group();
        closetDoorPivot.position.set(closetX + 0.40, floorY + 1.05, closetZ - 0.62);
        const closetLeaf = new THREE.Mesh(unitBox, matWoodLight);
        closetLeaf.position.set(0, 0, 0.62);
        closetLeaf.scale.set(0.05, 1.98, 1.22);
        const closetKnob = new THREE.Mesh(brassKnobGeo, matBrass);
        closetKnob.position.set(0.05, 0.04, 1.08);
        closetDoorPivot.add(closetLeaf, closetKnob);
        fg.add(closetDoorPivot);

        const roomDesc: HotelRoomDescriptor = {
          roomNumber,
          floor: f,
          side,
          bayIndex: bay,
          altitudeClass,
          isHomeRoom,
          isPenthouse,
          hasOpenWindow,
          occupantCount,
          doorState: initialDoorState,
          doorOpenFrac: initialOpenFrac,
          doorPivot,
          center: { x: bayCx, y: floorY, z: roomCenterZ },
          doorPos: { x: doorCx, y: floorY, z: corrWallZ },
          phonePos: { x: phoneX, y: floorY, z: phoneZ },
          closetPos: { x: closetX + 0.85, y: floorY, z: closetZ, facingYaw: closetYaw },
          closetDoorPivot,
          phoneLedMesh,
          windowPos: hasOpenWindow ? { x: bayCx, y: floorY, z: extWallZ } : null,
        };
        rooms.push(roomDesc);
        roomsByFloor[f].push(roomDesc);
        if (isHomeRoom) homeRoomDesc = roomDesc;

        const binding: DynamicDoorBinding = {
          room: roomDesc,
          courseBox: doorSolid.courseBox!,
          collider3D: doorSolid.collider3D!,
          rayTarget: doorSolid.rayTarget!,
          closedCenterY: closedY,
          closedHalfY: halfY,
          openSign,
        };
        doorBindings.set(roomNumber, binding);
        if (initialDoorState !== 'closed' && initialDoorState !== 'locked') {
          binding.courseBox.center.y = -200;
          binding.collider3D.cy = -200;
          binding.collider3D.minY = -201;
          binding.collider3D.maxY = -199;
          binding.collider3D.blocksLos = false;
          binding.rayTarget.bounds.min.y = -201;
          binding.rayTarget.bounds.max.y = -199;
        }
      }
    }

    // -----------------------------------------------------------------------
    // 4E. CORRIDOR FLUORESCENT FIXTURES & MOTIVATED FLOOR LIGHTS (2 per floor)
    // -----------------------------------------------------------------------
    for (const lx of [-10.5, 0, 10.5]) {
      addSolidBox(lx, floorY + HOTEL_FLOOR_H - 0.34, 0, 1.5, 0.08, 0.24, { parent: fg, mat: matFluorTube, visualOnly: true });
    }
    const lightTint = altitudeClass === 'high' ? 0xfff0d4 : altitudeClass === 'mid' ? 0xf5ecd8 : 0xe8eff5;
    const fLightW = new THREE.PointLight(lightTint, 1.65, 19, 1.65);
    fLightW.position.set(-9.5, floorY + HOTEL_FLOOR_H - 0.55, 0);
    fg.add(fLightW);
    floorLights[f].push(fLightW);

    const fLightE = new THREE.PointLight(lightTint, 1.65, 19, 1.65);
    fLightE.position.set(9.5, floorY + HOTEL_FLOOR_H - 0.55, 0);
    fg.add(fLightE);
    floorLights[f].push(fLightE);

    // -----------------------------------------------------------------------
    // 4F. ANNEX WING UNDER CONSTRUCTION + SCAFFOLD BRIDGES + SNIPER NESTS
    // -----------------------------------------------------------------------
    const annexStairFromBelow = f >= 2 && isAnnexDetourUp(f - 1);
    if (annexStairFromBelow) {
      addSolidBox(6.25, floorY - HOTEL_SLAB_T * 0.5, -19.5, 22.5, HOTEL_SLAB_T, 8.0, { parent: shellGroup, mat: matRawConcrete, blocksLos: true, idPrefix: `annex_slab_e_f${f}` });
      addSolidBox(-14.95, floorY - HOTEL_SLAB_T * 0.5, -19.5, 5.1, HOTEL_SLAB_T, 8.0, { parent: shellGroup, mat: matRawConcrete, blocksLos: true, idPrefix: `annex_slab_w_f${f}` });
      addSolidBox(-8.7, floorY - HOTEL_SLAB_T * 0.5, -17.25, 7.4, HOTEL_SLAB_T, 3.5, { parent: shellGroup, mat: matRawConcrete, blocksLos: true, idPrefix: `annex_slab_s_f${f}` });
      addSolidBox(-8.7, floorY - HOTEL_SLAB_T * 0.5, -22.75, 7.4, HOTEL_SLAB_T, 1.5, { parent: shellGroup, mat: matRawConcrete, blocksLos: true, idPrefix: `annex_slab_n_f${f}` });
    } else {
      addSolidBox(0, floorY - HOTEL_SLAB_T * 0.5, -19.5, 35.0, HOTEL_SLAB_T, 8.0, { parent: shellGroup, mat: matRawConcrete, blocksLos: true, idPrefix: `annex_slab_f${f}` });
    }

    for (let cx = ANNEX_MIN_X + 0.4; cx <= ANNEX_MAX_X; cx += 7.0) {
      addSolidBox(cx, floorY + HOTEL_FLOOR_H * 0.5, ANNEX_MIN_Z + 0.3, 0.5, HOTEL_FLOOR_H, 0.5, { parent: shellGroup, mat: matRedSteel, blocksLos: true });
      addSolidBox(cx, floorY + HOTEL_FLOOR_H * 0.5, ANNEX_MAX_Z - 0.3, 0.5, HOTEL_FLOOR_H, 0.5, { parent: shellGroup, mat: matRedSteel, blocksLos: true });
    }

    if (annexEntryFromBelow) {
      addWallAlongX(ANNEX_MIN_X, 0, ANNEX_MAX_Z, floorY, HOTEL_FLOOR_H, HOTEL_WALL_T, matRawConcrete, shellGroup, { cx: -7.0, width: 3.6, sillH: 0, topH: 2.85 });
    } else {
      addWallAlongX(ANNEX_MIN_X, 0, ANNEX_MAX_Z, floorY, HOTEL_FLOOR_H, HOTEL_WALL_T, matRawConcrete, shellGroup, { cx: -3.5, width: 2.6, sillH: 0.95, topH: 2.6 });
    }

    if (detourAnnex) {
      addWallAlongX(0, ANNEX_MAX_X, ANNEX_MAX_Z, floorY, HOTEL_FLOOR_H, HOTEL_WALL_T, matRawConcrete, shellGroup, { cx: 7.0, width: 3.6, sillH: 0, topH: 2.85 });
    } else {
      addWallAlongX(0, ANNEX_MAX_X, ANNEX_MAX_Z, floorY, HOTEL_FLOOR_H, HOTEL_WALL_T, matRawConcrete, shellGroup, { cx: 3.5, width: 2.6, sillH: 0.95, topH: 2.6 });
    }

    addSolidBox(0, floorY + 1.1, ANNEX_MIN_Z, 35.0, 2.2, HOTEL_WALL_T, { parent: shellGroup, mat: matRawConcrete, blocksLos: true });
    addSolidBox(ANNEX_MIN_X, floorY + HOTEL_FLOOR_H * 0.5, -19.5, HOTEL_WALL_T, HOTEL_FLOOR_H, 8.0, { parent: shellGroup, mat: matRawConcrete, blocksLos: true });
    addSolidBox(ANNEX_MAX_X, floorY + HOTEL_FLOOR_H * 0.5, -19.5, HOTEL_WALL_T, HOTEL_FLOOR_H, 8.0, { parent: shellGroup, mat: matRawConcrete, blocksLos: true });

    const nestX = detourAnnex ? -3.5 : 3.5;
    sniperNests.push({
      id: `annex_nest_f${f}`,
      floor: f,
      x: nestX,
      y: floorY,
      z: ANNEX_MAX_Z - 1.35,
      yaw: 0,
      windowCenter: { x: nestX, y: floorY + 1.65, z: ANNEX_MAX_Z },
    });
    addSolidBox(nestX + 1.6, floorY + 0.45, ANNEX_MAX_Z - 1.2, 0.9, 0.9, 0.9, { parent: fg, mat: matRawConcrete, blocksLos: true });

    if (detourAnnex) {
      addSolidBox(7.0, floorY - 0.14, -12.95, 3.4, 0.28, 5.4, { parent: shellGroup, mat: matWoodLight, blocksLos: false, idPrefix: `bridge_e_f${f}` });
      addSolidBox(5.35, floorY + 0.52, -12.95, 0.12, 1.04, 5.4, { parent: shellGroup, mat: matRedSteel, blocksLos: false });
      addSolidBox(8.65, floorY + 0.52, -12.95, 0.12, 1.04, 5.4, { parent: shellGroup, mat: matRedSteel, blocksLos: false });

      const annexSteps = 18;
      const riser = HOTEL_FLOOR_H / annexSteps;
      const treadX = 0.40;
      for (let s = 0; s < annexSteps; s++) {
        const topY = floorY + (s + 1) * riser;
        const stepH = riser * 1.45;
        const sx = -5.2 - (s * treadX + treadX * 0.5);
        addSolidBox(sx, topY - stepH * 0.5, -20.5, treadX + 0.05, stepH, 2.8, {
          parent: shellGroup,
          mat: matRawConcrete,
          blocksLos: false,
          idPrefix: `annex_stair_f${f}_s${s}`,
        });
      }
      addSolidBox(-8.8, floorY + HOTEL_FLOOR_H * 0.5, -19.0, 7.2, 0.14, 0.12, { parent: shellGroup, mat: matRedSteel, visualOnly: true });
    }

    if (annexEntryFromBelow) {
      addSolidBox(-7.0, floorY - 0.14, -12.95, 3.4, 0.28, 5.4, { parent: shellGroup, mat: matWoodLight, blocksLos: false, idPrefix: `bridge_w_f${f}` });
      addSolidBox(-8.65, floorY + 0.52, -12.95, 0.12, 1.04, 5.4, { parent: shellGroup, mat: matRedSteel, blocksLos: false });
      addSolidBox(-5.35, floorY + 0.52, -12.95, 0.12, 1.04, 5.4, { parent: shellGroup, mat: matRedSteel, blocksLos: false });
    }

    corridorSpawnsByFloor[f].push(
      { x: -11.0, y: floorY, z: 0 },
      { x: -3.5, y: floorY, z: 0 },
      { x: 4.5, y: floorY, z: 0 },
      { x: 12.5, y: floorY, z: 0 },
    );
    ledgeSpawnsByFloor[f].push(
      { x: -1.0, y: floorY, z: -9.4 },
      { x: 7.0, y: floorY, z: -9.4 },
    );
    annexSpawnsByFloor[f].push(
      { x: 2.0, y: floorY, z: -19.5 },
      { x: -9.0, y: floorY, z: -17.5 },
    );
  }

  // =========================================================================
  // 5. WORKING ELEVATOR CAB (FLOOR 0 <-> TOP ROOM FLOOR)
  // =========================================================================
  const elevatorMaxFloor = storyCount - 1;
  const cabGroup = new THREE.Group();
  cabGroup.name = 'HotelElevatorCab';
  cabGroup.position.set(ELEVATOR_CX, 0, ELEVATOR_CZ);
  shellGroup.add(cabGroup);

  // Cab visual interior (crimson wood paneling, brass handrails, ceiling light, sliding cab doors)
  const cabFloorVis = new THREE.Mesh(unitBox, matCarpetLobby);
  cabFloorVis.position.set(0, -0.06, 0);
  cabFloorVis.scale.set(ELEVATOR_W, 0.12, ELEVATOR_D);
  cabGroup.add(cabFloorVis);

  const cabCeilingVis = new THREE.Mesh(unitBox, matWoodDark);
  cabCeilingVis.position.set(0, 2.66, 0);
  cabCeilingVis.scale.set(ELEVATOR_W, 0.14, ELEVATOR_D);
  cabGroup.add(cabCeilingVis);

  const cabLightVis = new THREE.Mesh(unitBox, matSconceGlow);
  cabLightVis.position.set(0, 2.58, 0);
  cabLightVis.scale.set(0.85, 0.04, 0.85);
  cabGroup.add(cabLightVis);

  // Back, West, East interior cab panels + brass handrails
  const cabBack = new THREE.Mesh(unitBox, matRedBand);
  cabBack.position.set(0, 1.30, ELEVATOR_D * 0.5 - 0.06);
  cabBack.scale.set(ELEVATOR_W, 2.60, 0.08);
  cabGroup.add(cabBack);

  const cabLeft = new THREE.Mesh(unitBox, matWoodDark);
  cabLeft.position.set(-ELEVATOR_W * 0.5 + 0.06, 1.30, 0);
  cabLeft.scale.set(0.08, 2.60, ELEVATOR_D);
  cabGroup.add(cabLeft);

  const cabRight = new THREE.Mesh(unitBox, matWoodDark);
  cabRight.position.set(ELEVATOR_W * 0.5 - 0.06, 1.30, 0);
  cabRight.scale.set(0.08, 2.60, ELEVATOR_D);
  cabGroup.add(cabRight);

  const cabRail = new THREE.Mesh(unitBox, matBrass);
  cabRail.position.set(0, 0.96, ELEVATOR_D * 0.5 - 0.14);
  cabRail.scale.set(ELEVATOR_W - 0.35, 0.06, 0.06);
  cabGroup.add(cabRail);

  const cabDoorL = new THREE.Mesh(unitBox, matBrass);
  cabDoorL.position.set(-0.56, 1.24, -ELEVATOR_D * 0.5 + 0.06);
  cabDoorL.scale.set(1.12, 2.46, 0.05);
  cabGroup.add(cabDoorL);

  const cabDoorR = new THREE.Mesh(unitBox, matBrass);
  cabDoorR.position.set(0.56, 1.24, -ELEVATOR_D * 0.5 + 0.06);
  cabDoorR.scale.set(1.12, 2.46, 0.05);
  cabGroup.add(cabDoorR);

  // Moving physics floor slab for the elevator cab (mutated in-place by stepElevator!)
  const cabFloorHalfY = 0.14;
  const cabFloorSolid = addSolidBoxFull(ELEVATOR_CX, -cabFloorHalfY, ELEVATOR_CZ, ELEVATOR_W, cabFloorHalfY * 2, ELEVATOR_D, {
    parent: shellGroup,
    mat: matDarkConcrete,
    blocksLos: true,
    idPrefix: 'elevator_cab_floor',
  });
  cabFloorSolid.mesh.visible = false;

  const elevatorState: HotelElevatorState = {
    currentY: 0,
    currentFloor: 0,
    targetFloor: 0,
    maxFloor: elevatorMaxFloor,
    velocityY: 0,
    doorOpenFrac: 1,
    phase: 'idle_open',
    dwellTimer: 0,
    bellJustRang: false,
    cabGroup,
    callPositionsByFloor: elevatorCallPositionsByFloor,
    cabCenter: { x: ELEVATOR_CX, z: ELEVATOR_CZ },
  };

  const syncElevatorColliders = () => {
    const cy = elevatorState.currentY - cabFloorHalfY;
    cabGroup.position.y = elevatorState.currentY;
    if (cabFloorSolid.courseBox) {
      cabFloorSolid.courseBox.center.y = cy;
    }
    if (cabFloorSolid.collider3D) {
      cabFloorSolid.collider3D.cy = cy;
      cabFloorSolid.collider3D.minY = cy - cabFloorHalfY;
      cabFloorSolid.collider3D.maxY = cy + cabFloorHalfY;
    }
    if (cabFloorSolid.rayTarget) {
      cabFloorSolid.rayTarget.bounds.min.y = cy - cabFloorHalfY;
      cabFloorSolid.rayTarget.bounds.max.y = cy + cabFloorHalfY;
    }

    // Slide cab doors
    const openOffset = elevatorState.doorOpenFrac * 0.96;
    cabDoorL.position.x = -0.56 - openOffset;
    cabDoorR.position.x = 0.56 + openOffset;

    // Slide hoistway doors & toggle shaft safety barriers per floor
    for (let i = 0; i < hoistDoorsByFloor.length; i++) {
      const h = hoistDoorsByFloor[i];
      const cabAtThisFloor =
        Math.abs(elevatorState.currentY - h.floor * HOTEL_FLOOR_H) < 0.08 &&
        elevatorState.doorOpenFrac > 0.55;
      const slide = cabAtThisFloor ? elevatorState.doorOpenFrac * 0.98 : 0;
      h.leftLeaf.position.x = ELEVATOR_CX - 0.58 - slide;
      h.rightLeaf.position.x = ELEVATOR_CX + 0.58 + slide;

      if (cabAtThisFloor) {
        h.barrierCourseBox.center.y = -250;
        h.barrierCol3D.cy = -250;
        h.barrierCol3D.minY = -251;
        h.barrierCol3D.maxY = -249;
        h.barrierCol3D.blocksLos = false;
        h.barrierRayTarget.bounds.min.y = -251;
        h.barrierRayTarget.bounds.max.y = -249;
      } else {
        h.barrierCourseBox.center.y = h.closedY;
        h.barrierCol3D.cy = h.closedY;
        h.barrierCol3D.minY = h.closedY - h.halfY;
        h.barrierCol3D.maxY = h.closedY + h.halfY;
        h.barrierCol3D.blocksLos = true;
        h.barrierRayTarget.bounds.min.y = h.closedY - h.halfY;
        h.barrierRayTarget.bounds.max.y = h.closedY + h.halfY;
      }
    }
  };
  syncElevatorColliders();

  // =========================================================================
  // 6. ROOF (y = roofY): WATER TOWER + ГОСТИНИЦА SIGN + 3D RED STAR
  // =========================================================================
  const roofGroup = floorGroups[storyCount];

  addSolidBox(0, roofY - HOTEL_SLAB_T * 0.5, 0, 35.0, HOTEL_SLAB_T, 17.0, { parent: shellGroup, mat: matDarkConcrete, blocksLos: true, idPrefix: 'roof_main' });

  // Both West and East stairs open cleanly onto Roof!
  addSolidBox(-18.35, roofY - HOTEL_SLAB_T * 0.5, 0, 1.7, HOTEL_SLAB_T, 17.0, { parent: shellGroup, mat: matDarkConcrete, blocksLos: true });
  addSolidBox(-20.6, roofY - HOTEL_SLAB_T * 0.5, -6.05, 2.8, HOTEL_SLAB_T, 4.9, { parent: shellGroup, mat: matDarkConcrete, blocksLos: true });
  addSolidBox(-20.6, roofY - HOTEL_SLAB_T * 0.5, 6.05, 2.8, HOTEL_SLAB_T, 4.9, { parent: shellGroup, mat: matDarkConcrete, blocksLos: true });

  addSolidBox(18.35, roofY - HOTEL_SLAB_T * 0.5, 0, 1.7, HOTEL_SLAB_T, 17.0, { parent: shellGroup, mat: matDarkConcrete, blocksLos: true });
  addSolidBox(20.6, roofY - HOTEL_SLAB_T * 0.5, -6.05, 2.8, HOTEL_SLAB_T, 4.9, { parent: shellGroup, mat: matDarkConcrete, blocksLos: true });
  addSolidBox(20.6, roofY - HOTEL_SLAB_T * 0.5, 6.05, 2.8, HOTEL_SLAB_T, 4.9, { parent: shellGroup, mat: matDarkConcrete, blocksLos: true });

  // Elevator penthouse machine room cap on Roof South-East corner
  addSolidBox(ELEVATOR_CX, roofY + 1.35, ELEVATOR_CZ, 2.8, 2.7, 2.8, { parent: shellGroup, mat: matRedBand, blocksLos: true });

  // Roof crimson-and-white perimeter parapet
  addSolidBox(0, roofY + 0.55, HOTEL_MAX_Z, 44.2, 1.1, 0.35, { parent: shellGroup, mat: matWhitePanel, blocksLos: true });
  addSolidBox(0, roofY + 0.55, HOTEL_MIN_Z, 44.2, 1.1, 0.35, { parent: shellGroup, mat: matWhitePanel, blocksLos: true });
  addSolidBox(HOTEL_MIN_X, roofY + 0.55, 0, 0.35, 1.1, 17.0, { parent: shellGroup, mat: matRedBand, blocksLos: true });
  addSolidBox(HOTEL_MAX_X, roofY + 0.55, 0, 0.35, 1.1, 17.0, { parent: shellGroup, mat: matRedBand, blocksLos: true });

  // GIANT CONSTRUCTIVIST CYRILLIC ROOFTOP SIGNBOARD: ГОСТИНИЦА
  for (const sx of [-11.5, -4.0, 4.0, 11.5]) {
    addSolidBox(sx, roofY + 2.4, HOTEL_MAX_Z - 0.6, 0.32, 4.8, 0.32, { parent: shellGroup, mat: matRedSteel, blocksLos: false });
  }
  addSolidBox(0, roofY + 4.4, HOTEL_MAX_Z - 0.4, 24.0, 3.6, 0.36, { parent: shellGroup, mat: matSignHotel, blocksLos: true, idPrefix: 'sign_gostinitsa' });

  // ILLUMINATED 3D SOVIET RED STAR ON THE ROOF
  addSolidBox(0, roofY + 7.2, HOTEL_MAX_Z - 0.4, 0.24, 2.4, 0.24, { parent: shellGroup, mat: matRedSteel, visualOnly: true });
  const starGeo = trackGeo(createFivePointStarGeometry(1.75, 0.72, 0.32));
  const redStarMesh = new THREE.Mesh(starGeo, matRedStar);
  redStarMesh.position.set(0, roofY + 9.2, HOTEL_MAX_Z - 0.4);
  shellGroup.add(redStarMesh);

  // SOVIET ROOFTOP WATER TOWER
  const wtX = -8.5;
  const wtZ = -2.2;
  for (const [ox, oz] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) {
    addSolidBox(wtX + ox, roofY + 2.1, wtZ + oz, 0.34, 4.2, 0.34, { parent: shellGroup, mat: matRedSteel, blocksLos: true });
  }
  addSolidBox(wtX, roofY + 4.25, wtZ, 4.8, 0.26, 4.8, { parent: shellGroup, mat: matRawConcrete, blocksLos: true });
  const tankMesh = new THREE.Mesh(unitCyl, matWhitePanel);
  tankMesh.position.set(wtX, roofY + 6.4, wtZ);
  tankMesh.scale.set(4.1, 4.1, 4.1);
  shellGroup.add(tankMesh);
  const tankBand = new THREE.Mesh(unitCyl, matRedBand);
  tankBand.position.set(wtX, roofY + 6.5, wtZ);
  tankBand.scale.set(4.2, 0.85, 4.2);
  shellGroup.add(tankBand);
  const tankConeGeo = trackGeo(new THREE.ConeGeometry(2.35, 1.55, 12));
  const tankRoof = new THREE.Mesh(tankConeGeo, matRedSteel);
  tankRoof.position.set(wtX, roofY + 9.2, wtZ);
  shellGroup.add(tankRoof);

  // Roof extraction beacon beside Water Tower
  const roofExtractionPos = new THREE.Vector3(-2.5, roofY, -1.5);
  addSolidBox(roofExtractionPos.x, roofY + 0.08, roofExtractionPos.z, 2.8, 0.16, 2.8, { parent: roofGroup, mat: matRedBand, visualOnly: true });
  const roofBeaconLight = new THREE.PointLight(0xdc2626, 2.6, 22, 1.5);
  roofBeaconLight.position.set(roofExtractionPos.x, roofY + 2.4, roofExtractionPos.z);
  roofGroup.add(roofBeaconLight);
  floorLights[storyCount].push(roofBeaconLight);

  // =========================================================================
  // 7. WALKABILITY ROUTE (HOME ROOM 101 -> ROOF, EXERCISING BOTH STAIRS & ANNEX)
  // =========================================================================
  const homeRoom = homeRoomDesc ?? rooms[0];
  const spawnPos = new THREE.Vector3(homeRoom.center.x, homeRoom.center.y, homeRoom.center.z + 0.6);
  const spawnYaw = Math.PI;

  walkRouteToRoof.push(
    { label: 'Home Room 101 Spawn', floor: 1, x: spawnPos.x, y: HOTEL_FLOOR_H, z: spawnPos.z, kind: 'room' },
    { label: 'Room 101 Doorway', floor: 1, x: homeRoom.doorPos.x, y: HOTEL_FLOOR_H, z: homeRoom.doorPos.z, kind: 'room' },
    { label: 'Floor 1 Corridor West', floor: 1, x: homeRoom.doorPos.x, y: HOTEL_FLOOR_H, z: 0, kind: 'corridor' },
  );

  // Climb every floor cleanly via working West/East stairs, PLUS verify Floor 1->2 Annex window/ledge route!
  for (let f = 1; f < storyCount; f++) {
    const fy = f * HOTEL_FLOOR_H;
    const nextFy = (f + 1) * HOTEL_FLOOR_H;
    if (f === 1 && isAnnexDetourUp(1)) {
      // Exercise the optional open-window -> exterior ledge -> scaffold bridge -> Annex stairs route on Floor 1->2
      const bay1Cx = HOTEL_BAY_START_X + 1 * HOTEL_BAY_W + HOTEL_BAY_W * 0.5;
      const doorCx = bay1Cx - 1.4;
      walkRouteToRoof.push(
        { label: `Floor 1 Corridor -> Room 103`, floor: 1, x: doorCx, y: fy, z: 0, kind: 'corridor' },
        { label: `Room 103 Doorway`, floor: 1, x: doorCx, y: fy, z: -2.0, kind: 'room' },
        { label: `Room 103 Interior`, floor: 1, x: bay1Cx, y: fy, z: -5.2, kind: 'room' },
        { label: `Room 103 Open Window`, floor: 1, x: bay1Cx, y: fy + 0.22, z: -8.5, kind: 'window' },
        { label: `Floor 1 North Ledge West`, floor: 1, x: bay1Cx, y: fy, z: -9.45, kind: 'ledge' },
        { label: `Floor 1 North Ledge East`, floor: 1, x: 7.0, y: fy, z: -9.45, kind: 'ledge' },
        { label: `Floor 1 East Scaffold Bridge`, floor: 1, x: 7.0, y: fy, z: -13.0, kind: 'bridge' },
        { label: `Annex Floor 1 Entry`, floor: 1, x: 7.0, y: fy, z: -17.5, kind: 'annex' },
        { label: `Annex Floor 1 Stair Foot`, floor: 1, x: -4.2, y: fy, z: -20.5, kind: 'annex' },
        { label: `Annex Floor 1 Stair Mid`, floor: 1, x: -8.8, y: fy + 1.8, z: -20.5, kind: 'stair' },
        { label: `Annex Floor 2 Stair Top`, floor: 2, x: -13.6, y: nextFy, z: -20.5, kind: 'annex' },
        { label: `Annex Floor 2 West Landing`, floor: 2, x: -13.6, y: nextFy, z: -17.3, kind: 'annex' },
        { label: `Annex Floor 2 Exit`, floor: 2, x: -7.0, y: nextFy, z: -17.3, kind: 'annex' },
        { label: `Floor 2 West Scaffold Bridge`, floor: 2, x: -7.0, y: nextFy, z: -13.0, kind: 'bridge' },
        { label: `Floor 2 North Ledge`, floor: 2, x: bay1Cx, y: nextFy, z: -9.45, kind: 'ledge' },
        { label: `Room 203 Open Window`, floor: 2, x: bay1Cx, y: nextFy + 0.22, z: -8.5, kind: 'window' },
        { label: `Room 203 Interior`, floor: 2, x: bay1Cx, y: nextFy, z: -5.2, kind: 'room' },
        { label: `Room 203 Doorway`, floor: 2, x: doorCx, y: nextFy, z: -2.0, kind: 'room' },
        { label: `Floor 2 Corridor`, floor: 2, x: doorCx, y: nextFy, z: 0, kind: 'corridor' },
      );
    } else if (f % 2 === 0) {
      // Climb East working stairwell
      walkRouteToRoof.push(
        { label: `Floor ${f} East Corridor`, floor: f, x: 16.5, y: fy, z: 0, kind: 'corridor' },
        { label: `Floor ${f} East Stair Walkway`, floor: f, x: 18.35, y: fy, z: 0, kind: 'stair' },
        { label: `Floor ${f} East Stair Landing South`, floor: f, x: 18.35, y: fy, z: 4.5, kind: 'stair' },
        { label: `Floor ${f} East Stair Foot`, floor: f, x: 20.5, y: fy, z: 4.5, kind: 'stair' },
        { label: `Floor ${f} East Stair Mid`, floor: f, x: 20.5, y: fy + 1.8, z: 0, kind: 'stair' },
        { label: `Floor ${f + 1} East Stair Top`, floor: f + 1, x: 20.5, y: nextFy, z: -4.8, kind: 'stair' },
        { label: `Floor ${f + 1} East Stair Walkway North`, floor: f + 1, x: 18.35, y: nextFy, z: -4.8, kind: 'stair' },
      );
      if (f + 1 < storyCount) {
        walkRouteToRoof.push(
          { label: `Floor ${f + 1} East Stair Walkway`, floor: f + 1, x: 18.35, y: nextFy, z: 0, kind: 'stair' },
          { label: `Floor ${f + 1} East Corridor`, floor: f + 1, x: 16.5, y: nextFy, z: 0, kind: 'corridor' },
        );
      }
    } else {
      // Climb West working stairwell
      walkRouteToRoof.push(
        { label: `Floor ${f} West Corridor`, floor: f, x: -16.5, y: fy, z: 0, kind: 'corridor' },
        { label: `Floor ${f} West Stair Walkway`, floor: f, x: -18.35, y: fy, z: 0, kind: 'stair' },
        { label: `Floor ${f} West Stair Landing South`, floor: f, x: -18.35, y: fy, z: 4.8, kind: 'stair' },
        { label: `Floor ${f} West Stair Foot`, floor: f, x: -20.5, y: fy, z: 4.8, kind: 'stair' },
        { label: `Floor ${f} West Stair Mid`, floor: f, x: -20.5, y: fy + 1.8, z: 0, kind: 'stair' },
        { label: `Floor ${f + 1} West Stair Top`, floor: f + 1, x: -20.5, y: nextFy, z: -4.8, kind: 'stair' },
        { label: `Floor ${f + 1} West Stair Walkway North`, floor: f + 1, x: -18.35, y: nextFy, z: -4.8, kind: 'stair' },
      );
      if (f + 1 < storyCount) {
        walkRouteToRoof.push(
          { label: `Floor ${f + 1} West Stair Walkway`, floor: f + 1, x: -18.35, y: nextFy, z: 0, kind: 'stair' },
          { label: `Floor ${f + 1} West Corridor`, floor: f + 1, x: -16.5, y: nextFy, z: 0, kind: 'corridor' },
        );
      }
    }
  }
  walkRouteToRoof.push({
    label: 'Roof Water Tower & Extraction',
    floor: storyCount,
    x: roofExtractionPos.x,
    y: roofY,
    z: roofExtractionPos.z,
    kind: 'roof',
  });

  // =========================================================================
  // 8. DOOR CONTROLLER, ELEVATOR CONTROLLER & FLOOR STREAMING
  // =========================================================================
  const setRoomDoorState = (roomNumber: string, state: HotelDoorState): boolean => {
    const b = doorBindings.get(roomNumber);
    if (!b) return false;
    b.room.doorState = state;
    const isClosed = state === 'closed' || state === 'locked';
    if (isClosed) {
      b.courseBox.center.y = b.closedCenterY;
      b.collider3D.cy = b.closedCenterY;
      b.collider3D.minY = b.closedCenterY - b.closedHalfY;
      b.collider3D.maxY = b.closedCenterY + b.closedHalfY;
      b.collider3D.blocksLos = true;
      b.rayTarget.bounds.min.y = b.closedCenterY - b.closedHalfY;
      b.rayTarget.bounds.max.y = b.closedCenterY + b.closedHalfY;
    } else {
      b.courseBox.center.y = -200;
      b.collider3D.cy = -200;
      b.collider3D.minY = -201;
      b.collider3D.maxY = -199;
      b.collider3D.blocksLos = false;
      b.rayTarget.bounds.min.y = -201;
      b.rayTarget.bounds.max.y = -199;
    }
    return true;
  };

  const updateDoors = (dt: number) => {
    const clampedDt = Math.min(0.05, Math.max(0, dt));
    for (const b of doorBindings.values()) {
      const target =
        b.room.doorState === 'closed' || b.room.doorState === 'locked'
          ? 0
          : b.room.doorState === 'broken'
            ? 1.15
            : b.room.doorState === 'left_open'
              ? 0.72
              : 1.0;
      const diff = target - b.room.doorOpenFrac;
      if (Math.abs(diff) > 0.002) {
        b.room.doorOpenFrac += diff * Math.min(1, clampedDt * 8.5);
        if (b.room.doorPivot) {
          b.room.doorPivot.rotation.y = b.openSign * b.room.doorOpenFrac * 1.56;
          if (b.room.doorState === 'broken') {
            b.room.doorPivot.rotation.z = b.openSign * 0.14;
          } else {
            b.room.doorPivot.rotation.z = 0;
          }
        }
      }
    }
  };

  const updateTraffic = (dt: number, elapsed: number) => {
    const cdt = Math.min(0.05, Math.max(0, dt));
    // Flicker burn pit flames organically
    flameConeA.scale.set(1 + Math.sin(elapsed * 13) * 0.08, 1 + Math.sin(elapsed * 17) * 0.16, 1 + Math.cos(elapsed * 11) * 0.08);
    flameConeB.scale.set(1 + Math.cos(elapsed * 15) * 0.1, 1 + Math.sin(elapsed * 21) * 0.20, 1);
    firePitLight.intensity = 2.0 + Math.sin(elapsed * 14) * 0.45;

    for (let i = 0; i < trafficCars.length; i++) {
      const car = trafficCars[i];
      car.pos += car.dir * car.speed * cdt;
      if (car.lane === 'south' || car.lane === 'north') {
        if (car.pos > 40) car.pos = -40;
        if (car.pos < -40) car.pos = 40;
        car.x = car.pos;
        car.z = car.lane === 'south'
          ? (car.dir > 0 ? 25.2 : 21.8)
          : (car.dir > 0 ? -32.4 : -35.6);
        car.yaw = car.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      } else {
        if (car.pos > 28) car.pos = -36;
        if (car.pos < -36) car.pos = 28;
        car.z = car.pos;
        car.x = car.lane === 'west'
          ? (car.dir > 0 ? -35.6 : -32.4)
          : (car.dir > 0 ? 32.4 : 35.6);
        car.yaw = car.dir > 0 ? 0 : Math.PI;
      }
      car.group.position.set(car.x, 0, car.z);
      car.group.rotation.y = car.yaw;
    }
  };
  updateTraffic(0, 0);

  const commandElevatorToFloor = (floorIdx: number): boolean => {
    const clamped = THREE.MathUtils.clamp(Math.round(floorIdx), 0, elevatorMaxFloor);
    elevatorState.targetFloor = clamped;
    if (
      clamped === elevatorState.currentFloor &&
      Math.abs(elevatorState.currentY - clamped * HOTEL_FLOOR_H) < 0.05
    ) {
      if (elevatorState.phase !== 'idle_open') {
        elevatorState.phase = 'opening';
      }
      return true;
    }
    if (elevatorState.phase === 'idle_open' || elevatorState.phase === 'opening') {
      elevatorState.phase = 'closing';
    }
    return true;
  };

  const stepElevator = (dt: number) => {
    const clampedDt = Math.min(0.05, Math.max(0, dt));
    const prevY = elevatorState.currentY;
    elevatorState.bellJustRang = false;

    if (elevatorState.phase === 'closing') {
      elevatorState.doorOpenFrac = Math.max(0, elevatorState.doorOpenFrac - clampedDt * 2.2);
      if (elevatorState.doorOpenFrac <= 0.001) {
        elevatorState.doorOpenFrac = 0;
        elevatorState.phase = 'moving';
      }
    } else if (elevatorState.phase === 'moving') {
      const targetY = elevatorState.targetFloor * HOTEL_FLOOR_H;
      const dist = targetY - elevatorState.currentY;
      const dir = Math.sign(dist);
      const absDist = Math.abs(dist);
      if (absDist <= 0.025) {
        elevatorState.currentY = targetY;
        elevatorState.velocityY = 0;
        elevatorState.currentFloor = elevatorState.targetFloor;
        elevatorState.phase = 'opening';
        elevatorState.bellJustRang = true;
      } else {
        // Smooth organic eased elevator speed (accel + cruise 4.2 m/s + gentle brake near landing)
        const desiredSpeed = Math.min(4.2, Math.max(0.75, absDist * 2.2)) * dir;
        elevatorState.velocityY += (desiredSpeed - elevatorState.velocityY) * Math.min(1, clampedDt * 6.5);
        const step = elevatorState.velocityY * clampedDt;
        if (Math.abs(step) >= absDist) {
          elevatorState.currentY = targetY;
        } else {
          elevatorState.currentY += step;
        }
        elevatorState.currentFloor = THREE.MathUtils.clamp(
          Math.round(elevatorState.currentY / HOTEL_FLOOR_H),
          0,
          elevatorMaxFloor,
        );
      }
    } else if (elevatorState.phase === 'opening') {
      elevatorState.doorOpenFrac = Math.min(1, elevatorState.doorOpenFrac + clampedDt * 2.1);
      if (elevatorState.doorOpenFrac >= 0.999) {
        elevatorState.doorOpenFrac = 1;
        elevatorState.phase = 'idle_open';
        elevatorState.dwellTimer = 4.0;
      }
    } else {
      elevatorState.velocityY = 0;
      if (elevatorState.dwellTimer > 0) {
        elevatorState.dwellTimer = Math.max(0, elevatorState.dwellTimer - clampedDt);
      }
    }

    syncElevatorColliders();
    return {
      deltaY: elevatorState.currentY - prevY,
      bellRang: elevatorState.bellJustRang,
      cabY: elevatorState.currentY,
      currentFloor: elevatorState.currentFloor,
    };
  };

  const isPointInElevatorCab = (x: number, y: number, z: number): boolean => {
    return (
      Math.abs(x - ELEVATOR_CX) <= ELEVATOR_W * 0.5 - 0.12 &&
      Math.abs(z - ELEVATOR_CZ) <= ELEVATOR_D * 0.5 - 0.12 &&
      Math.abs(y - elevatorState.currentY) <= 1.25
    );
  };

  let activeFloor = 1;
  let awakeFloors: number[] = [0, 1, 2];

  const getFloorIndexAtY = (y: number): number => {
    return THREE.MathUtils.clamp(Math.floor((y + 0.55) / HOTEL_FLOOR_H), 0, storyCount);
  };

  const setActiveFloor = (floorIdx: number): number[] => {
    const clamped = THREE.MathUtils.clamp(Math.round(floorIdx), 0, storyCount);
    activeFloor = clamped;
    const nextAwake: number[] = [];
    for (let f = 0; f <= storyCount; f++) {
      const awake = Math.abs(f - clamped) <= 1;
      floorGroups[f].visible = awake;
      const lights = floorLights[f];
      for (let i = 0; i < lights.length; i++) {
        lights[i].visible = awake;
      }
      if (awake) nextAwake.push(f);
    }
    awakeFloors = nextAwake;
    return awakeFloors;
  };

  setActiveFloor(1);

  const sampleFloorY = (x: number, curY: number, z: number): number => {
    let bestY = 0;
    const maxStepUp = curY + 0.85;
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (Math.abs(x - b.center.x) > b.halfExtents.x || Math.abs(z - b.center.z) > b.halfExtents.z) {
        continue;
      }
      const topY = b.center.y + b.halfExtents.y;
      if (topY <= maxStepUp && topY > bestY) {
        bestY = topY;
      }
    }
    return bestY;
  };

  const dispose = () => {
    textures.dispose();
    for (const t of ownedTex) t.dispose();
    for (const g of ownedGeos) g.dispose();
    for (const m of ownedMats) m.dispose();
    root.clear();
  };

  return {
    level,
    storyCount,
    roofY,
    root,
    floorGroups,
    floorLights,
    boxes,
    collisionWorld,
    worldRayTargets,
    bounds: { minX: -46.0, maxX: 46.0, minZ: -45.0, maxZ: 34.2 },
    spawnPos,
    spawnYaw,
    homeRoom,
    workbenchPos,
    homeCabinetPos,
    conciergePos,
    lobbyEntrancePos: new THREE.Vector3(0, 0, 11.2),
    dumpsterPos,
    firePitPos,
    riverPos,
    highwayBounds,
    highwaySentryPositions,
    trafficCars,
    roofExtractionPos,
    roofBeaconLight,
    redStarMesh,
    rooms,
    roomsByFloor,
    sniperNests,
    corridorSpawnsByFloor,
    ledgeSpawnsByFloor,
    annexSpawnsByFloor,
    stairwellSpawnsByFloor,
    walkRouteToRoof,
    elevator: elevatorState,
    get activeFloor() {
      return activeFloor;
    },
    get awakeFloors() {
      return awakeFloors;
    },
    setActiveFloor,
    setRoomDoorState,
    updateDoors,
    updateTraffic,
    commandElevatorToFloor,
    stepElevator,
    isPointInElevatorCab,
    getFloorIndexAtY,
    sampleFloorY,
    dispose,
  };
}
