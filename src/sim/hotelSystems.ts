// THE HOTEL — Living Simulation Director (Nov 29 Full Compiled Package, Sections 1–10 & Defects #1–#15):
//   - Cast: OUR sculpted anatomical characters WITH THE FABRIC (src/sim/hotelOldCast.ts — zero MakeHuman, zero blocks)
//   - Floor streaming: wakes & populates ONLY currentFloor ± 1 (both ascending AND descending)
//   - Defect #5: 4-beat rotary phone cycle always ticks cleanly to completion and never roots/traps player
//   - Defect #8: Populates living fabric-clad guests INSIDE their rooms matching real occupantCount, plus street drifters
//   - Defect #9: High-detail sculpted body bags (buildDetailedBodyBagGroup) + gun strictly put away while hands busy
//   - Defect #14: Real NPC stairwell locomotion (stepNpcStairTraversal) riding West/East stair treads up & down with zero slab clipping
//   - Sections 7–10: Random door states (locked/closed/open/left_open/broken), Knuckle-Knock + unskippable THE WAIT +
//     CLOSE THE DOOR BEHIND YOU + rare THE SNATCH rival-mob ambush, Manager Rule & Takeover, Full Disposal Ladder
//     (Drop / Street Window Pile / Dumpster + Maid discovery / Fire Pit + Street Drifter witness / South River + Karma timer /
//     Restricted Highway Sniper Perimeter), Police On-Foot + Interactive Interrogation ([E] Cooperate / [R] Refuse) +
//     Animated Arrest -> Room 101 Evidence Inspection -> Full Animated 3D Execution (Firing Squad OR 3-Man Defenestration + Face Shot).

import * as THREE from 'three';
import {
  HOTEL_FLOOR_H,
  type HotelMapData,
  type HotelRoomDescriptor,
} from '../lab/hotelMap';
import type { HotelHudSnapshot } from './demo2Mode';
import type { EnemyShooterSystemHandles } from './enemyShooters';
import {
  applyOldHotelHumanPose,
  createOldHotelHuman,
  type HotelCastPoseState,
  type HotelCastRole,
  type OldHotelHumanRig,
} from './hotelOldCast';
import {
  buildDetailedBodyBagGroup,
  HotelWorkRig,
  type HotelCarryKind,
  type HotelPhoneBeat,
  type HotelWorkStage,
} from './hotelWorkRig';
import { subtitleBus } from './subtitles';
import type { ZombieSystemHandles } from './zombieSystem';

const MAX_HOTEL_GUESTS = 11;
const MAX_HOTEL_STAFF = 4;
const MAX_HOTEL_POLICE = 2;
const MAX_HOTEL_DRIFTERS = 2;
const MAX_TOTAL_HOTEL_NPCS = 24;
const MAX_BODY_BAGS = 14;
const MAX_ACTIVE_ZOMBIES_HOTEL = 14;
const MAX_ACTIVE_SHOOTERS_HOTEL = 12;

// Lotty (Nov 30): the phone animation was WAY too slow at 4.2s — the whole
// pick-up/talk/hang-up cycle now plays in ~2.5 seconds.
export const PHONE_CYCLE_DURATION = 2.5;
export const KNOCK_WAIT_DURATION = 1.8;

type NpcBehaviorState =
  | 'idle'
  | 'room_idle'
  | 'seated'
  | 'patrol'
  | 'travel_to_room'
  | 'waiting_deal'
  | 'investigate_body'
  | 'knock_answer'
  | 'questioning'
  | 'witness_flee'
  | 'maid_check_dumpster'
  | 'drifter_report'
  | 'execution_actor'
  | 'depart'
  | 'dead';

export interface HotelStairMover {
  x: number;
  y: number;
  z: number;
  yaw: number;
  floor: number;
  stairCore?: 'west' | 'east';
  stairPhase?:
    | 'to_portal'
    | 'walkway_to_entry'
    | 'to_entry'
    | 'on_flight'
    | 'step_off_flight'
    | 'to_exit_portal';
  stairFlightFloor?: number;
  stairGoingUp?: boolean;
}

interface HotelNpc extends HotelStairMover {
  id: string;
  role: HotelCastRole;
  state: NpcBehaviorState;
  homeRoomNumber: string | null;
  homeX: number;
  homeZ: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  targetFloor: number;
  targetRoom: HotelRoomDescriptor | null;
  hp: number;
  alive: boolean;
  alertedWitness: boolean;
  reported: boolean;
  questioned: boolean;
  sawPlayerCrime: boolean;
  investigateTimer: number;
  questionTimer: number;
  idleTimer: number;
  departTimer?: number; // counts down the handoff beat before a contact walks away
  rig: OldHotelHumanRig;
  root: THREE.Group;
  rayBox: THREE.Box3;
}

interface LooseBagEntity {
  id: string;
  kind: 'body_bag' | 'cocaine_bag';
  active: boolean;
  hiddenInCloset: boolean;
  inDumpster: boolean;
  onStreetPile: boolean;
  carried: boolean;
  floor: number;
  x: number;
  y: number;
  z: number;
  group: THREE.Group;
  bodyVisual: THREE.Group;
  cokeVisual: THREE.Group;
}

interface ActivePhoneContract {
  kind: 'deal' | 'resupply';
  roomNumber: string;
  floor: number;
  baggiesNeeded: number;
  payoutCash: number;
  contactId: string;
  accepted: boolean;
  completed: boolean;
  knockedAndInvited: boolean;
  isSnatch: boolean;
  snatchTriggered: boolean;
}

export interface HotelCameraOverride {
  posX: number;
  posY: number;
  posZ: number;
  yaw: number;
  pitch: number;
  roll: number;
}

export interface HotelDirectorCallbacks {
  getZombies: () => ZombieSystemHandles;
  getEnemyShooters: () => EnemyShooterSystemHandles;
  onHealPlayer: (amount: number) => void;
  onDamagePlayer?: (amount: number) => void;
  onAddCigarettes: (packs: number) => void;
  onAdvanceLevel: (nextLevel: number) => void;
  onConciergeHeat?: () => void;
}

export interface HotelSoakCounts {
  npcs: number;
  guests: number;
  staff: number;
  police: number;
  activeBodyBags: number;
  totalBodyBagPool: number;
  zombies: number;
  shooters: number;
  awakeFloors: number;
  populatedFloors: number;
  roomsCount: number;
  level: number;
}

export interface HotelUpdateResult {
  hud: HotelHudSnapshot;
  elevatorDeltaY: number;
  inElevatorCab: boolean;
  elevatorCabFloorY: number;
  cameraOverride: HotelCameraOverride | null;
  lockPlayerControl: boolean;
}

export interface HotelDirectorHandles {
  root: THREE.Group;
  workRig: HotelWorkRig;
  update: (
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    playerYaw: number,
    playerSpeedMps: number,
    workActionHeld: boolean,
    playerWeaponDrawn?: boolean,
  ) => HotelUpdateResult;
  tryInteract: (playerPos: THREE.Vector3, playerYaw: number) => boolean;
  tryKnockDoor: (playerPos: THREE.Vector3, playerYaw: number) => boolean;
  tryDropCarried: (playerPos: THREE.Vector3) => boolean;
  tryPoliceRespond: (choice: 'cooperate' | 'refuse') => boolean;
  cycleElevatorFloor: (delta: number) => boolean;
  tryWorkPulse: () => boolean;
  tryWorkSkimSupplier: () => boolean;
  exitWorkMode: () => void;
  isWorkActive: () => boolean;
  isCarryingBody: () => boolean;
  isHandsBusy: () => boolean;
  isPhoneCycleActive: () => boolean;
  isPoliceInterrogating: () => boolean;
  isExecutionActive: () => boolean;
  getCarryKind: () => HotelCarryKind;
  isFloorAwake: (floorIdx: number) => boolean;
  isWorldYAwake: (y: number) => boolean;
  applyNpcDamage: (npcId: string, damage: number, attackerPos?: THREE.Vector3) => boolean;
  getNpcRayTargets: (
    origin: THREE.Vector3,
    radiusM: number,
  ) => Array<{ id: string; agentId: string; kind: 'npc'; bounds: THREE.Box3 }>;
  onPlayerFiredShot: (pos: THREE.Vector3) => void;
  triggerPhoneRingNow: () => void;
  getSnapshot: () => HotelHudSnapshot;
  getSoakCounts: () => HotelSoakCounts;
  dispose: () => void;
}

/**
 * Defect #14: Real NPC Stairwell Locomotion.
 * Moves any NPC cleanly between floors along the EXACT same West (x=-20.5) or East (x=+20.5)
 * stairwell cores that the player walks — stepping onto the corridor portal, entry landing,
 * continuous flight treads (z: +4.65 <-> -4.85), and sampling real tread heights via
 * `map.sampleFloorY(x, y, z)` so NPC feet ride every single step with ZERO slab clipping.
 * Returns `{ arrivedFloor, speed, pose }`.
 */
export function stepNpcStairTraversal(
  npc: HotelStairMover,
  targetFloor: number,
  speedMps: number,
  dt: number,
  map: HotelMapData,
): { arrivedFloor: boolean; speed: number; pose: HotelCastPoseState } {
  const goalFloor = THREE.MathUtils.clamp(Math.round(targetFloor), 0, map.storyCount);
  const curFloor = THREE.MathUtils.clamp(Math.round(npc.y / HOTEL_FLOOR_H), 0, map.storyCount);

  if (
    npc.stairPhase !== 'on_flight' &&
    npc.stairPhase !== 'step_off_flight' &&
    npc.stairPhase !== 'to_exit_portal' &&
    curFloor === goalFloor &&
    Math.abs(npc.y - goalFloor * HOTEL_FLOOR_H) < 0.24
  ) {
    // If still inside stairwell shaft (|x| > 17.4), exit through the corridor archway first
    if (Math.abs(npc.x) > 17.4) {
      const exitX = npc.x < 0 ? -16.8 : 16.8;
      const exitZ = 0;
      const dx = exitX - npc.x;
      const dz = exitZ - npc.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.25) {
        const step = Math.min(dist, speedMps * dt);
        npc.x += (dx / dist) * step;
        npc.z += (dz / dist) * step;
        npc.yaw = Math.atan2(dx, dz);
        npc.y = goalFloor * HOTEL_FLOOR_H;
        npc.floor = goalFloor;
        return { arrivedFloor: false, speed: speedMps, pose: 'walk' };
      }
    }
    npc.y = goalFloor * HOTEL_FLOOR_H;
    npc.floor = goalFloor;
    npc.stairPhase = undefined;
    npc.stairFlightFloor = undefined;
    npc.stairGoingUp = undefined;
    return { arrivedFloor: true, speed: 0, pose: 'idle' };
  }

  const goingUp =
    npc.stairPhase === 'on_flight' && npc.stairGoingUp !== undefined
      ? npc.stairGoingUp
      : goalFloor > curFloor;
  // Both West and East stair cores run continuously Floor 0 -> Roof; route around any blocked stairways if present.
  const flightFloor =
    npc.stairPhase === 'on_flight' && npc.stairFlightFloor !== undefined
      ? npc.stairFlightFloor
      : goingUp
        ? curFloor
        : Math.max(0, curFloor - 1);
  const blockedList =
    (map as unknown as { blockedStairways?: ReadonlyArray<{ side: string; floor: number }> })
      .blockedStairways ?? [];
  const westBlocked = blockedList.some(
    (b) => b.side === 'west' && b.floor === flightFloor,
  );
  const eastBlocked = blockedList.some(
    (b) => b.side === 'east' && b.floor === flightFloor,
  );

  if (!npc.stairCore) {
    npc.stairCore = npc.x <= 0 ? 'west' : 'east';
  }
  if (npc.stairPhase !== 'on_flight') {
    if (npc.stairCore === 'west' && westBlocked && !eastBlocked) {
      npc.stairCore = 'east';
      npc.stairPhase = 'to_portal';
    } else if (npc.stairCore === 'east' && eastBlocked && !westBlocked) {
      npc.stairCore = 'west';
      npc.stairPhase = 'to_portal';
    }
  }

  const coreSign = npc.stairCore === 'west' ? -1 : 1;
  const walkwayX = coreSign * 18.35;
  const flightX = coreSign * 20.5;
  // West/East flights ascend from South (z = +4.65) to North (z = -4.85)
  const entryZ = goingUp ? 4.65 : -4.85;
  const exitZ = goingUp ? -4.85 : 4.65;

  if (!npc.stairPhase) {
    npc.stairPhase = Math.abs(npc.x) < 17.6 ? 'to_portal' : 'walkway_to_entry';
  }

  const moveToward = (tx: number, tz: number, spd: number): boolean => {
    const dx = tx - npc.x;
    const dz = tz - npc.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= 0.22) {
      npc.x = tx;
      npc.z = tz;
      return true;
    }
    const step = Math.min(dist, spd * dt);
    npc.x += (dx / dist) * step;
    npc.z += (dz / dist) * step;
    npc.yaw = Math.atan2(dx, dz);
    return false;
  };

  if (npc.stairPhase === 'to_portal') {
    // Walk down central corridor (z ~ 0) to stairwell arch walkway
    const arrivedPortal = moveToward(walkwayX, 0, speedMps);
    npc.y = curFloor * HOTEL_FLOOR_H;
    npc.floor = curFloor;
    if (arrivedPortal) {
      npc.stairPhase = 'walkway_to_entry';
    }
    return { arrivedFloor: false, speed: speedMps, pose: 'walk' };
  }

  if (npc.stairPhase === 'walkway_to_entry') {
    // Walk flat along the inner stairwell landing walkway (x = ±18.35) to align with the flight entry Z
    const arrivedWalkway = moveToward(walkwayX, entryZ, speedMps * 0.96);
    npc.y = curFloor * HOTEL_FLOOR_H;
    npc.floor = curFloor;
    if (arrivedWalkway) {
      npc.stairPhase = 'to_entry';
    }
    return { arrivedFloor: false, speed: speedMps * 0.96, pose: 'walk' };
  }

  if (npc.stairPhase === 'to_entry') {
    // Step laterally from the inner walkway onto the stairwell flight entry landing
    const arrivedEntry = moveToward(flightX, entryZ, speedMps * 0.92);
    npc.y = curFloor * HOTEL_FLOOR_H;
    npc.floor = curFloor;
    if (arrivedEntry) {
      npc.stairGoingUp = goingUp;
      npc.stairFlightFloor = goingUp ? curFloor : Math.max(0, curFloor - 1);
      npc.stairPhase = 'on_flight';
    }
    return { arrivedFloor: false, speed: speedMps * 0.92, pose: 'walk' };
  }

  if (npc.stairPhase === 'on_flight') {
    // Walk steadily along the physical stair treads with locked flightFloor & direction!
    const stairSpd = speedMps * 0.85;
    const arrivedExit = moveToward(flightX, exitZ, stairSpd);
    // Compute exact flight progress along z in [3.6, -3.6] to guide vertical lookup cleanly
    const tFlight = THREE.MathUtils.clamp((3.6 - npc.z) / 7.2, 0, 1);
    const expectedY = (flightFloor + tFlight) * HOTEL_FLOOR_H;
    const sampledY = map.sampleFloorY(npc.x, expectedY + 0.24, npc.z);
    npc.y = Math.abs(sampledY - expectedY) <= 0.45 ? sampledY : expectedY;
    npc.floor = map.getFloorIndexAtY(npc.y);
    if (arrivedExit) {
      const nextFloorIdx = goingUp ? flightFloor + 1 : flightFloor;
      npc.y = nextFloorIdx * HOTEL_FLOOR_H;
      npc.floor = nextFloorIdx;
      npc.stairFlightFloor = undefined;
      npc.stairGoingUp = undefined;
      npc.stairPhase = 'step_off_flight';
    }
    return { arrivedFloor: false, speed: stairSpd, pose: 'stair_walk' };
  }

  if (npc.stairPhase === 'step_off_flight') {
    // Step laterally off the flight onto the flat inner landing walkway (never re-walking the flight!)
    const arrivedOff = moveToward(walkwayX, npc.z, speedMps * 0.94);
    npc.y = curFloor * HOTEL_FLOOR_H;
    npc.floor = curFloor;
    if (arrivedOff) {
      npc.stairPhase = curFloor === goalFloor ? 'to_exit_portal' : 'walkway_to_entry';
    }
    return { arrivedFloor: false, speed: speedMps * 0.94, pose: 'walk' };
  }

  // 'to_exit_portal': walk along inner landing walkway to z = 0, then step out into the corridor arch
  if (Math.abs(npc.z) > 0.28) {
    moveToward(walkwayX, 0, speedMps);
    npc.y = goalFloor * HOTEL_FLOOR_H;
    npc.floor = goalFloor;
    return { arrivedFloor: false, speed: speedMps, pose: 'walk' };
  }
  const arrivedCorridor = moveToward(coreSign * 16.8, 0, speedMps);
  npc.y = goalFloor * HOTEL_FLOOR_H;
  npc.floor = goalFloor;
  if (arrivedCorridor) {
    npc.stairPhase = undefined;
    npc.stairFlightFloor = undefined;
    npc.stairGoingUp = undefined;
    return { arrivedFloor: true, speed: speedMps, pose: 'walk' };
  }
  return { arrivedFloor: false, speed: speedMps, pose: 'walk' };
}

// Quiet procedural Soviet hotel audio (rotary phone bell, elevator brass bell, door knock, rattle, gunshot, clicks)
class QuietHotelAudio {
  private ctx: AudioContext | null = null;
  private lastRingMs = 0;

  private ensure(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      try {
        this.ctx = new AC();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public playPhoneRing(distanceM: number): void {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - this.lastRingMs < 2400) return;
    this.lastRingMs = now;
    const ctx = this.ensure();
    if (!ctx) return;
    const atten = Math.max(0.05, Math.min(0.22, 0.22 / (1 + distanceM * 0.08)));
    const t0 = ctx.currentTime;
    for (let burst = 0; burst < 6; burst++) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(burst % 2 === 0 ? 1180 : 1490, t0 + burst * 0.055);
      g.gain.setValueAtTime(0.0001, t0 + burst * 0.055);
      g.gain.exponentialRampToValueAtTime(atten, t0 + burst * 0.055 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + burst * 0.055 + 0.05);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t0 + burst * 0.055);
      osc.stop(t0 + burst * 0.055 + 0.055);
      osc.onended = () => {
        try {
          osc.disconnect();
          g.disconnect();
        } catch {
          // ignore
        }
      };
    }
  }

  public playElevatorBell(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(988, t0);
    g.gain.setValueAtTime(0.14, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.85);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + 0.88);
    osc.onended = () => {
      try {
        osc.disconnect();
        g.disconnect();
      } catch {
        // ignore
      }
    };
  }

  public playDoorKnock(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime;
    for (let k = 0; k < 3; k++) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(165 + k * 12, t0 + k * 0.14);
      osc.frequency.exponentialRampToValueAtTime(70, t0 + k * 0.14 + 0.055);
      g.gain.setValueAtTime(0.16, t0 + k * 0.14);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + k * 0.14 + 0.06);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t0 + k * 0.14);
      osc.stop(t0 + k * 0.14 + 0.065);
      osc.onended = () => {
        try {
          osc.disconnect();
          g.disconnect();
        } catch {
          // ignore
        }
      };
    }
  }

  public playHandleRattle(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime;
    for (let k = 0; k < 2; k++) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220 + k * 45, t0 + k * 0.08);
      osc.frequency.exponentialRampToValueAtTime(110, t0 + k * 0.08 + 0.05);
      g.gain.setValueAtTime(0.09, t0 + k * 0.08);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + k * 0.08 + 0.055);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t0 + k * 0.08);
      osc.stop(t0 + k * 0.08 + 0.06);
      osc.onended = () => {
        try {
          osc.disconnect();
          g.disconnect();
        } catch {
          // ignore
        }
      };
    }
  }

  public playSharpGunshot(vol = 0.28): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(280, t0);
    osc.frequency.exponentialRampToValueAtTime(42, t0 + 0.14);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.15);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + 0.16);
    osc.onended = () => {
      try {
        osc.disconnect();
        g.disconnect();
      } catch {
        // ignore
      }
    };
  }

  public playSoftClick(freq = 640, dur = 0.055, vol = 0.08): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(120, freq * 0.55), t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.01);
    osc.onended = () => {
      try {
        osc.disconnect();
        g.disconnect();
      } catch {
        // ignore
      }
    };
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

const sharedElevatorBellAudio = new QuietHotelAudio();

export function playWarehouseElevatorBell(): void {
  sharedElevatorBellAudio.playElevatorBell();
}

export function createHotelDirector(
  map: HotelMapData,
  callbacks: HotelDirectorCallbacks,
  initialCarryover?: { cash?: number; rawGrams?: number; baggies?: number; supplierDebt?: number },
): HotelDirectorHandles {
  const root = new THREE.Group();
  root.name = `HotelDirector_L${map.level}`;

  const workRig = new HotelWorkRig();
  const audio = new QuietHotelAudio();

  // Defect #9: Pooled HIGH-DETAIL sculpted vinyl body bags & burlap cocaine sacks (shared geometries, zero leaks!)
  const ownedBagGeos: THREE.BufferGeometry[] = [];
  const trackBagGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedBagGeos.push(g);
    return g;
  };
  const bodyVinylMat = new THREE.MeshPhysicalMaterial({
    color: 0x16191f,
    roughness: 0.36,
    metalness: 0.12,
    clearcoat: 0.25,
    clearcoatRoughness: 0.48,
  });
  const cokeBurlapMat = new THREE.MeshPhysicalMaterial({
    color: 0xd6cebf,
    roughness: 0.88,
    metalness: 0.02,
    sheen: 0.35,
    sheenRoughness: 0.82,
  });
  const bagBrassMat = new THREE.MeshStandardMaterial({ color: 0xc29b50, roughness: 0.32, metalness: 0.78 });
  const bagStrapMat = new THREE.MeshStandardMaterial({ color: 0x0d0f12, roughness: 0.78, metalness: 0.05 });

  const bodyProto = buildDetailedBodyBagGroup(bodyVinylMat, bagBrassMat, bagStrapMat, trackBagGeo, true).group;
  const cokeProto = buildDetailedBodyBagGroup(cokeBurlapMat, bagBrassMat, bagStrapMat, trackBagGeo, true).group;
  cokeProto.scale.set(0.62, 0.56, 0.72);

  const looseBags: LooseBagEntity[] = [];
  for (let i = 0; i < MAX_BODY_BAGS; i++) {
    const grp = new THREE.Group();
    grp.visible = false;
    const bodyVisual = bodyProto.clone();
    bodyVisual.rotation.z = Math.PI * 0.5;
    bodyVisual.position.y = 0.20;
    const cokeVisual = cokeProto.clone();
    cokeVisual.position.y = 0.30;
    cokeVisual.visible = false;
    grp.add(bodyVisual, cokeVisual);
    root.add(grp);
    looseBags.push({
      id: `bag_${i}`,
      kind: 'body_bag',
      active: false,
      hiddenInCloset: false,
      inDumpster: false,
      onStreetPile: false,
      carried: false,
      floor: 1,
      x: 0,
      y: 0,
      z: 0,
      group: grp,
      bodyVisual,
      cokeVisual,
    });
  }

  // Muzzle flash light for animated 3D executions
  const execFlashLight = new THREE.PointLight(0xffcc77, 0, 8, 2);
  root.add(execFlashLight);

  // Economy & Hands-On Work State
  let cash = initialCarryover?.cash ?? 180;
  let pendingCashToCount = 0;
  let supplierDebt = initialCarryover?.supplierDebt ?? 200;
  let rawGrams = initialCarryover?.rawGrams ?? 90;
  let separatedGrams = 0;
  let baggies = initialCarryover?.baggies ?? 2;
  let dealsCompleted = 0;
  const dealsTarget = Math.min(5, 1 + map.level);
  let bodiesHidden = 0;
  let bodiesInDumpster = 0;
  let bodiesBurned = 0;
  let bodiesThrownWindow = 0;
  let bodiesInRiver = 0;
  let riverKarmaTimer = -1;
  let cityHeat = 0;
  let bodyAttention = 0;
  let policeDispatched = false;
  let playerIdentifiedByFace = false;
  let workbenchStashed = false;

  // Manager Rule & Takeover progress
  let conciergeAlive = true;
  let hotelTakeoverKills = 0;
  const hotelTakeoverTotal = 6;
  let takeoverComplete = false;

  // Hands-on workbench state
  let workActive = false;
  let workStage: HotelWorkStage = 'none';
  let workProgress01 = 0;
  let workScaleBalance01 = 0.12;
  let workActionPulse01 = 0;
  let pendingSupplierCutForBatch = 0;
  let pendingProfitForBatch = 0;

  // Carry & zip state (over-the-shoulder trash-bag carry for body_bag & cocaine_bag; honest-hands drag_body!)
  let carriedBag: LooseBagEntity | null = null;
  let draggedNpc: HotelNpc | null = null;
  let bagZipTimer = 0;
  const BAG_ZIP_DURATION = 0.85;
  let pendingZipTarget: { source: 'zombie' | 'shooter' | 'npc'; id: string; x: number; y: number; z: number } | null = null;
  let closetDoorAnimRoom: HotelRoomDescriptor | null = null;
  let closetDoorAnimT = 0;

  // Phone 4-beat full-cycle state (Defect #5: guaranteed self-completing, never sticks!)
  let phoneRinging = false;
  let nextPhoneRingTimer = 7.5;
  let activeContract: ActivePhoneContract | null = null;
  let resupplyInFlight = false;
  let phoneCycleTimer = 0;
  let phoneCycleActive = false;

  // Supplier OUTSIDE meet (Lotty, Nov 30): he never enters the hotel and
  // never comes to your room. After the call he needs 10 seconds to get to
  // the front entrance, then waits 40 seconds for you to grab the sack —
  // miss the window and he walks away.
  const SUPPLIER_ETA_SECONDS = 10;
  const SUPPLIER_WINDOW_SECONDS = 40;
  let supplierEtaTimer = 0;
  let supplierWindowTimer = 0;
  let supplierNpc: HotelNpc | null = null;

  // Fast bag/money handoff animation timer (Lotty, Nov 30)
  const HANDOFF_DURATION = 0.8;
  let handoffTimer = 0;
  let handoffMode: 'give' | 'take' = 'give';

  // Deal Sequence: Knuckle-Knock + Unskippable THE WAIT (1.8s)
  let knockWaitTimer = 0;
  let pendingKnockRoom: HotelRoomDescriptor | null = null;

  // Police On-Foot Interrogation + Animated Arrest + Room 101 Inspection + Animated 3D Executions
  let policeInterrogationActive = false;
  let interrogatingOfficer: HotelNpc | null = null;
  let interrogationCooldown = 0;

  type ExecutionPhase =
    | 'none'
    | 'arrest_escort'
    | 'room_inspection'
    | 'exec_firing_squad'
    | 'exec_defenestration';
  let execPhase: ExecutionPhase = 'none';
  let execTimer = 0;
  let execShotsFired = false;
  let execLethalDone = false;
  let execOutcome: 'firing_squad' | 'defenestration' = 'firing_squad';
  const execActors: HotelNpc[] = [];
  const execCamOverride: HotelCameraOverride = { posX: 0, posY: 1.6, posZ: 0, yaw: 0, pitch: 0, roll: 0 };

  // Restricted Highway Sniper Perimeter cooldown
  let highwaySniperCooldown = 0;

  // Elevator selection state
  let selectedElevatorFloor = 0;
  let playerInElevatorCab = false;

  // Alert & witness state
  let witnessAlertTimer = 0;
  let conciergeAlertTimer = 0;
  let weaponSightCooldown = 0;
  let maidDumpsterTimer = 18;
  let bannerText: string | null = null;
  let bannerTimer = 0;

  // Floor streaming & lazy population (BOTH UP AND DOWN!)
  let currentFloor = 1;
  let awakeFloors = map.setActiveFloor(1);
  const populatedFloors = new Set<number>();

  // NPCs — 100% OUR sculpted fabric cast!
  const npcs: HotelNpc[] = [];
  let npcSeq = 1;
  const npcRayTargetsOut: Array<{ id: string; agentId: string; kind: 'npc'; bounds: THREE.Box3 }> = [];

  const showBanner = (text: string, sec = 2.8) => {
    bannerText = text;
    bannerTimer = sec;
  };

  const speakVoice = (
    bank: string,
    enText: string,
    _ruText?: string,
    channelOverride?: 'telecom' | 'natural',
  ) => {
    const played = subtitleBus.playCityscapeBank(bank, 'dealer', {
      customEn: enText,
      channelOverride,
      priority: true,
      volume: 0.78,
    });
    if (!played) {
      subtitleBus.showDirect(enText, 'dealer', 4.6);
    }
  };

  const spawnHotelNpc = (
    role: HotelCastRole,
    floor: number,
    x: number,
    y: number,
    z: number,
    yaw: number,
    seed: number,
    initialState?: NpcBehaviorState,
    homeRoomNumber: string | null = null,
  ): HotelNpc => {
    const id = `hotel_npc_${npcSeq++}`;
    const rig = createOldHotelHuman(role, seed);
    const npcRoot = new THREE.Group();
    npcRoot.name = id;
    npcRoot.position.set(x, y, z);
    npcRoot.rotation.set(0, yaw, 0);
    npcRoot.add(rig.root);
    root.add(npcRoot);

    const st: NpcBehaviorState =
      initialState ?? (role === 'concierge' ? 'idle' : 'patrol');

    const npc: HotelNpc = {
      id,
      role,
      state: st,
      floor,
      x,
      y,
      z,
      yaw,
      homeRoomNumber,
      homeX: x,
      homeZ: z,
      targetX: x,
      targetY: y,
      targetZ: z,
      targetFloor: floor,
      targetRoom: null,
      hp:
        role === 'police'
          ? 110
          : role === 'security' || role === 'concierge' || role === 'rival_mob'
            ? 90
            : 55,
      alive: true,
      alertedWitness: false,
      reported: false,
      questioned: false,
      sawPlayerCrime: false,
      investigateTimer: 0,
      questionTimer: 0,
      idleTimer: 1.5,
      rig,
      root: npcRoot,
      rayBox: new THREE.Box3(
        new THREE.Vector3(x - 0.35, y, z - 0.35),
        new THREE.Vector3(x + 0.35, y + 1.74, z + 0.35),
      ),
    };
    applyOldHotelHumanPose(
      npc.rig,
      st === 'seated' ? 'seated' : st === 'room_idle' ? 'room_idle' : 'idle',
      0,
      0,
    );
    npcs.push(npc);
    return npc;
  };

  // Spawn the Ground Floor Lobby Concierge / Manager behind the Concierge Altar desk
  spawnHotelNpc(
    'concierge',
    0,
    map.conciergePos.x,
    0,
    map.conciergePos.z,
    0,
    771 + map.level * 13,
    'idle',
  );

  const recycleDistantNpcs = (keepFloor: number) => {
    const pruneRole = (roles: HotelCastRole[], maxCount: number) => {
      let count = 0;
      for (let i = 0; i < npcs.length; i++) {
        if (roles.includes(npcs[i].role) && npcs[i].state !== 'execution_actor') count++;
      }
      while (count > maxCount) {
        let victimIdx = -1;
        let maxFloorDist = -1;
        for (let i = 0; i < npcs.length; i++) {
          const n = npcs[i];
          if (!roles.includes(n.role) || n === draggedNpc || n.state === 'execution_actor') continue;
          const fd = Math.abs(n.floor - keepFloor) + (n.alive ? 0 : 12);
          if (fd > maxFloorDist) {
            maxFloorDist = fd;
            victimIdx = i;
          }
        }
        if (victimIdx < 0) break;
        const dead = npcs[victimIdx];
        root.remove(dead.root);
        dead.rig.dispose();
        npcs.splice(victimIdx, 1);
        count--;
      }
    };
    pruneRole(['guest'], MAX_HOTEL_GUESTS);
    pruneRole(['security', 'maid'], MAX_HOTEL_STAFF);
    pruneRole(['drifter'], MAX_HOTEL_DRIFTERS);
    pruneRole(['buyer', 'supplier'], 2);

    // Hard global ceiling so total NPCs NEVER exceed MAX_TOTAL_HOTEL_NPCS (Chromebook & 15-min soak law)
    while (npcs.length > MAX_TOTAL_HOTEL_NPCS) {
      let victimIdx = -1;
      let maxScore = -1;
      for (let i = 0; i < npcs.length; i++) {
        const n = npcs[i];
        if (
          n === draggedNpc ||
          n.role === 'concierge' ||
          n.state === 'execution_actor' ||
          n.state === 'waiting_deal' ||
          n.state === 'travel_to_room' ||
          n.state === 'questioning'
        ) {
          continue;
        }
        const fd = Math.abs(n.floor - keepFloor) + (n.alive ? 0 : 16) + (n.role === 'guest' ? 4 : 0);
        if (fd > maxScore) {
          maxScore = fd;
          victimIdx = i;
        }
      }
      if (victimIdx < 0) break;
      const dead = npcs[victimIdx];
      root.remove(dead.root);
      dead.rig.dispose();
      npcs.splice(victimIdx, 1);
    }
  };

  const populateFloorOnArrival = (f: number) => {
    if (f < 0 || f > map.storyCount || populatedFloors.has(f)) return;
    populatedFloors.add(f);

    const zombies = callbacks.getZombies();
    const shooters = callbacks.getEnemyShooters();

    // Floor 0 Fancy Lobby + Exterior Streets (Dumpster & Fire Pit drifters!)
    if (f === 0) {
      spawnHotelNpc('guest', 0, 7.5, 0, 2.2, Math.PI, 1001 + map.level * 7, 'patrol');
      spawnHotelNpc('guest', 0, -7.8, 0, -1.5, 0.4, 1017 + map.level * 7, 'seated');
      // 2 patrolling street drifters near Dumpster & Fire Pit (Section 9)
      spawnHotelNpc(
        'drifter',
        0,
        map.firePitPos.x - 1.8,
        0,
        map.firePitPos.z - 2.6,
        0.5,
        8201 + map.level * 11,
        'patrol',
      );
      spawnHotelNpc(
        'drifter',
        0,
        map.dumpsterPos.x + 0.6,
        0,
        map.dumpsterPos.z + 4.4,
        -2.6,
        8219 + map.level * 11,
        'patrol',
      );
      recycleDistantNpcs(currentFloor);
      return;
    }

    // Roof: Final guards near Water Tower
    if (f === map.storyCount) {
      if (shooters.getAliveCount() < MAX_ACTIVE_SHOOTERS_HOTEL && shooters.agents.length < 15) {
        shooters.spawnShooterAt(-4.5, 3.2, {
          y: map.roofY,
          role: 'ground',
          faction: 'rival',
          hp: 85 + map.level * 15,
          facingYaw: 0,
        });
      }
      return;
    }

    const floorY = f * HOTEL_FLOOR_H;
    const corrSpawns = map.corridorSpawnsByFloor[f] ?? [];
    const annexSpawns = map.annexSpawnsByFloor[f] ?? [];
    const ledgeSpawns = map.ledgeSpawnsByFloor[f] ?? [];
    const stairSpawns = map.stairwellSpawnsByFloor[f];

    // 1. Staffed stairwells (Security on patrol or Maid working stairs/landings)
    if (stairSpawns) {
      const roll = (f * 5 + map.level * 3) % 4;
      if (roll === 0 || (f >= 7 && roll === 3)) {
        const sp = f % 2 === 0 ? stairSpawns.east : stairSpawns.west;
        spawnHotelNpc('security', f, sp.x, floorY, sp.z, 0, 5000 + f * 19 + map.level, 'patrol');
      } else if (roll === 1 || roll === 2) {
        const sp = f % 2 === 0 ? stairSpawns.west : stairSpawns.east;
        spawnHotelNpc('maid', f, sp.x, floorY, sp.z, Math.PI, 6000 + f * 23 + map.level, 'patrol');
      }
    }

    // 2. Defect #8: Populate living fabric-clad guests INSIDE their actual rooms matching occupantCount!
    const floorRooms = map.roomsByFloor[f] ?? [];
    const occupiedRooms = floorRooms.filter((r) => !r.isHomeRoom && r.occupantCount > 0);
    let roomGuestsSpawned = 0;
    for (let ri = 0; ri < occupiedRooms.length && roomGuestsSpawned < 4; ri++) {
      const rm = occupiedRooms[(ri * 2 + f) % occupiedRooms.length];
      const countInRoom = Math.min(2, rm.occupantCount);
      for (let oi = 0; oi < countInRoom && roomGuestsSpawned < 4; oi++) {
        const seated = oi === 0;
        // Seat near desk or stand comfortably in the center of their room
        const rx = seated ? rm.center.x - 1.15 : rm.center.x + 0.55;
        const rz = seated
          ? rm.center.z + (rm.side === 'north' ? -0.35 : 0.35)
          : rm.center.z + (rm.side === 'north' ? 0.45 : -0.45);
        const yaw = seated ? (rm.side === 'north' ? 0 : Math.PI) : Math.atan2(rm.doorPos.x - rx, rm.doorPos.z - rz);
        spawnHotelNpc(
          'guest',
          f,
          rx,
          floorY,
          rz,
          yaw,
          2500 + f * 41 + ri * 17 + oi * 7 + map.level * 9,
          seated ? 'seated' : 'room_idle',
          rm.roomNumber,
        );
        roomGuestsSpawned++;
      }
    }

    // Plus 1 corridor / ledge walker per floor so hallways feel alive
    if (occupiedRooms.length > 0) {
      const rm = occupiedRooms[(f * 3) % occupiedRooms.length];
      const onLedge = ledgeSpawns.length > 0 && f % 2 === 1;
      const gx = onLedge ? ledgeSpawns[0].x : rm.doorPos.x;
      const gz = onLedge ? ledgeSpawns[0].z : 0.45 * (f % 2 === 0 ? 1 : -1);
      spawnHotelNpc('guest', f, gx, floorY, gz, Math.PI * 0.5, 2000 + f * 31 + map.level * 9, 'patrol');
    }
    recycleDistantNpcs(currentFloor);

    // Prune distant dead corpses (floors beyond currentFloor ± 1) to stay strictly bounded for 15-min soak
    const pruneDistantDead = () => {
      while (zombies.agents.length >= 20 && zombies.removeCorpse) {
        const idx = zombies.agents.findIndex(
          (a) => (!a.alive || a.dying) && Math.abs(map.getFloorIndexAtY(a.y) - currentFloor) > 1,
        );
        if (idx < 0) break;
        zombies.removeCorpse(`zombie_${zombies.agents[idx].id}`);
      }
      while (shooters.agents.length >= 13) {
        const idx = shooters.agents.findIndex(
          (a) => (!a.alive || a.dying) && Math.abs(map.getFloorIndexAtY(a.y) - currentFloor) > 1,
        );
        if (idx < 0) break;
        shooters.removeCorpse(shooters.agents[idx].key);
      }
    };
    pruneDistantDead();

    // 3. Lotty (Nov 29, 12:14 + 13:32): NO ZOMBIES IN THE HOTEL — the threat is
    // human — and SHOOTOUTS ON EVERY LEVEL. The corridor points that used to
    // grow the dead now hold armed rivals: 1 shooter on floor 1, scaling to 3
    // on higher floors, inside the same bounded soak caps.
    const shootersDesired = f === 1 ? 1 : Math.min(3, 1 + Math.floor((f + map.level) / 3));
    for (let z = 0; z < shootersDesired; z++) {
      if (shooters.getAliveCount() >= MAX_ACTIVE_SHOOTERS_HOTEL || shooters.agents.length >= 15) break;
      const pt = corrSpawns[(z + f) % Math.max(1, corrSpawns.length)];
      if (!pt) continue;
      if (f === 1 && pt.x < -6) continue;
      shooters.spawnShooterAt(pt.x, pt.z, {
        y: floorY,
        role: 'ground',
        faction: 'rival',
        hp: 85 + map.level * 10,
        facingYaw: Math.PI * 0.5,
      });
    }

    // 4. One more ground shooter per floor — now on EVERY floor (was f >= 2),
    // so no populated level is a gun-free walk.
    if (f >= 1 && shooters.getAliveCount() < MAX_ACTIVE_SHOOTERS_HOTEL && shooters.agents.length < 15) {
      const sp = annexSpawns[0] ?? corrSpawns[corrSpawns.length - 1];
      if (sp) {
        shooters.spawnShooterAt(sp.x, sp.z, {
          y: floorY,
          role: 'ground',
          faction: 'rival',
          hp: 85 + map.level * 10,
          facingYaw: -Math.PI * 0.5,
        });
      }
    }

    // 5. Enterable, Killable Sniper inside the Annex Window Nest for this floor
    const nest = map.sniperNests.find((n) => n.floor === f);
    if (
      nest &&
      (f >= 2 || map.level >= 2) &&
      shooters.getAliveCount() < MAX_ACTIVE_SHOOTERS_HOTEL &&
      shooters.agents.length < 15
    ) {
      shooters.spawnShooterAt(nest.x, nest.z, {
        y: nest.y,
        role: 'sniper',
        faction: 'rival',
        hp: 75 + map.level * 10,
        facingYaw: nest.yaw,
      });
    }
  };

  // Wake Floor 0, 1, 2 initially so Lobby & Floor 1 are alive on spawn
  populateFloorOnArrival(0);
  populateFloorOnArrival(1);
  populateFloorOnArrival(2);

  const isFloorAwake = (f: number) => Math.abs(f - currentFloor) <= 1;
  const isWorldYAwake = (y: number) => isFloorAwake(map.getFloorIndexAtY(y));

  // Dispatch Police: Militsiya officers enter from Lobby & walk real stairs to question witnesses
  const dispatchPoliceToFloor = (targetFloor: number, countOverride = 2) => {
    const existingPolice = npcs.filter((n) => n.role === 'police' && n.alive && n.state !== 'execution_actor').length;
    const toSpawn = Math.min(MAX_HOTEL_POLICE - existingPolice, countOverride);
    if (toSpawn <= 0 && policeDispatched) return;
    policeDispatched = true;
    const targetRm = (map.roomsByFloor[targetFloor] ?? map.rooms)[0] ?? map.homeRoom;
    for (let p = 0; p < toSpawn; p++) {
      const cop = spawnHotelNpc(
        'police',
        0,
        map.lobbyEntrancePos.x + (p === 0 ? -0.9 : 0.9),
        0,
        map.lobbyEntrancePos.z - 1.2,
        Math.PI,
        9100 + npcSeq * 17 + p,
        'travel_to_room',
      );
      cop.targetRoom = targetRm;
      cop.targetFloor = targetFloor;
      cop.targetX = p === 0 ? -4.2 : 4.2;
      cop.targetY = targetFloor * HOTEL_FLOOR_H;
      cop.targetZ = 0;
    }
    showBanner(`МИЛИЦИЯ В ЗДАНИИ · ОБХОД ЭТАЖА ${targetFloor}`, 4.0);
    speakVoice(
      'R-HO',
      'Militsiya has entered the hotel. Officers are climbing the stairs and questioning guests.',
      'Милиция вошла в гостиницу. Идут по лестнице, опрашивают постояльцев.',
      'natural',
    );
  };

  // Spawn physical buyer or supplier runner entering from Lobby & climbing real stairs
  const spawnTravelingContact = (
    role: 'buyer' | 'supplier',
    targetRoom: HotelRoomDescriptor,
  ): HotelNpc => {
    for (let i = npcs.length - 1; i >= 0; i--) {
      if (npcs[i].role === role && (!npcs[i].alive || npcs[i].state === 'idle')) {
        root.remove(npcs[i].root);
        npcs[i].rig.dispose();
        npcs.splice(i, 1);
      }
    }
    const npc = spawnHotelNpc(
      role,
      0,
      map.lobbyEntrancePos.x,
      0,
      map.lobbyEntrancePos.z - 1.5,
      Math.PI,
      4100 + npcSeq * 29,
      'travel_to_room',
    );
    npc.targetRoom = targetRoom;
    npc.targetFloor = targetRoom.floor;
    // Buyer waits INSIDE the deal room (so knock + THE WAIT + close door works organically!)
    if (role === 'buyer') {
      npc.targetX = targetRoom.center.x;
      npc.targetY = targetRoom.center.y;
      npc.targetZ = targetRoom.center.z;
    } else {
      npc.targetX = targetRoom.doorPos.x;
      npc.targetY = targetRoom.doorPos.y;
      npc.targetZ = targetRoom.doorPos.z + (targetRoom.side === 'north' ? 1.15 : -1.15);
    }
    return npc;
  };

  // Lotty (Nov 30): the supplier meets you ONLY OUTSIDE, on the street in
  // front of the main entrance — he never enters the hotel, never climbs to
  // your room. He waits at the kerb until you come down and take the sack.
  const spawnSupplierOutside = (): HotelNpc => {
    for (let i = npcs.length - 1; i >= 0; i--) {
      if (
        npcs[i].role === 'supplier' &&
        (!npcs[i].alive || npcs[i].state === 'idle' || npcs[i].state === 'depart')
      ) {
        root.remove(npcs[i].root);
        npcs[i].rig.dispose();
        npcs.splice(i, 1);
      }
    }
    const npc = spawnHotelNpc(
      'supplier',
      0,
      map.lobbyEntrancePos.x + 1.6,
      0,
      map.lobbyEntrancePos.z + 3.4,
      Math.PI,
      4100 + npcSeq * 29,
      'waiting_deal',
    );
    npc.targetRoom = null;
    npc.targetFloor = 0;
    npc.targetX = npc.x;
    npc.targetZ = npc.z;
    return npc;
  };

  // NPC WALL RESOLUTION (Lotty, Nov 30: enemies and other people clipping
  // through hotel walls). Circle-vs-OBB push-out against the map's 3D
  // colliders, limited to boxes whose Y span overlaps the NPC's body and
  // that are tall enough to be walls — floor slabs and low ledges never
  // push. Open doors park their collider far below the world, so they never
  // block; closed and locked doors do. Uses CollisionWorld's own frame
  // convention (local = (dx·cos − dz·sin, dx·sin + dz·cos)).
  const resolveNpcWalls = (n: HotelNpc) => {
    const boxes = map.collisionWorld.boxes3D;
    const R = 0.32;
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (b.maxY - b.minY < 1.0) continue;
      if (b.maxY < n.y + 0.25 || b.minY > n.y + 1.55) continue;
      const dx = n.x - b.cx;
      const dz = n.z - b.cz;
      const reach = b.radius + R + 0.1;
      if (dx * dx + dz * dz > reach * reach) continue;
      const lx = dx * b.cos - dz * b.sin;
      const lz = dx * b.sin + dz * b.cos;
      const qx = THREE.MathUtils.clamp(lx, -b.hx, b.hx);
      const qz = THREE.MathUtils.clamp(lz, -b.hz, b.hz);
      let pushLX = 0;
      let pushLZ = 0;
      if (qx === lx && qz === lz) {
        // Center inside the box: exit along the smallest penetration axis.
        const penX = b.hx + R - Math.abs(lx);
        const penZ = b.hz + R - Math.abs(lz);
        if (penX < penZ) pushLX = lx >= 0 ? penX : -penX;
        else pushLZ = lz >= 0 ? penZ : -penZ;
      } else {
        const ddx = lx - qx;
        const ddz = lz - qz;
        const d2 = ddx * ddx + ddz * ddz;
        if (d2 >= R * R || d2 === 0) continue;
        const d = Math.sqrt(d2);
        pushLX = (ddx / d) * (R - d);
        pushLZ = (ddz / d) * (R - d);
      }
      n.x += pushLX * b.cos + pushLZ * b.sin;
      n.z += -pushLX * b.sin + pushLZ * b.cos;
    }
  };

  const triggerPhoneRingNow = () => {
    if (phoneRinging || activeContract) return;
    phoneRinging = true;
    const candidates = map.rooms.filter(
      (r) => !r.isHomeRoom && r.floor >= 1 && r.floor <= Math.min(map.storyCount - 1, currentFloor + 3),
    );
    const chosen =
      candidates[(dealsCompleted * 7 + map.level * 3 + Math.floor(Math.random() * 5)) % Math.max(1, candidates.length)] ??
      map.rooms[1];
    const needed = Math.min(4, 1 + Math.floor((dealsCompleted + map.level) / 2));
    // Section 8: ~25% of deals are THE SNATCH (rival mob trap inside room + floor firefight)
    const isSnatch = ((dealsCompleted + map.level) % 4) === 2;
    activeContract = {
      kind: 'deal',
      roomNumber: chosen.roomNumber,
      floor: chosen.floor,
      baggiesNeeded: needed,
      payoutCash: needed * (120 + map.level * 25),
      contactId: '',
      accepted: false,
      completed: false,
      knockedAndInvited: false,
      isSnatch,
      snatchTriggered: false,
    };
    showBanner(`ЗВОНИТ ТЕЛЕФОН В НОМЕРЕ ${map.homeRoom.roomNumber}`);
  };

  // --- HANDS-ON WORK STAGE PROGRESSION ---
  const chooseInitialWorkStage = (): HotelWorkStage => {
    if (workbenchStashed) return 'none';
    if (pendingCashToCount > 0) {
      if (supplierDebt > 0) {
        pendingSupplierCutForBatch = Math.min(pendingCashToCount, Math.ceil(pendingCashToCount * 0.55));
        pendingProfitForBatch = Math.max(0, pendingCashToCount - pendingSupplierCutForBatch);
        return 'count_supplier';
      }
      pendingSupplierCutForBatch = 0;
      pendingProfitForBatch = pendingCashToCount;
      return 'count_profit';
    }
    if (separatedGrams >= 10) return 'bag';
    if (rawGrams >= 10) return 'weigh';
    return 'none';
  };

  const enterWorkMode = () => {
    if (workbenchStashed) {
      showBanner('ИНСТРУМЕНТ СПРЯТАН В ТУМБЕ · ДОСТАНЬ СНАЧАЛА');
      return;
    }
    const stage = chooseInitialWorkStage();
    if (stage === 'none') {
      showBanner('НЕТ ТОВАРА ИЛИ ВЫРУЧКИ · ПОЗВОНИ ПОСТАВЩИКУ');
      return;
    }
    workActive = true;
    workStage = stage;
    workProgress01 = 0;
    workScaleBalance01 = 0.14;
    audio.playSoftClick(520, 0.06, 0.08);
  };

  const exitWorkMode = () => {
    workActive = false;
    workStage = 'none';
    workProgress01 = 0;
  };

  const advanceWorkStep = (amount01: number): boolean => {
    if (!workActive || workStage === 'none') return false;
    workActionPulse01 = 1.0;
    workProgress01 = Math.min(1, workProgress01 + amount01);

    if (workStage === 'weigh') {
      workScaleBalance01 = THREE.MathUtils.lerp(0.14, 0.50, workProgress01);
      audio.playSoftClick(780 + workProgress01 * 260, 0.04, 0.06);
      if (workProgress01 >= 1) {
        const take = Math.min(30, rawGrams);
        rawGrams -= take;
        separatedGrams += take;
        workProgress01 = 0;
        workScaleBalance01 = 0.14;
        workStage = 'bag';
        showBanner(`ОТВЕШЕНО ${take}г · УПАКУЙ В ПАКЕТЫ`);
      }
    } else if (workStage === 'bag') {
      audio.playSoftClick(420, 0.045, 0.06);
      if (workProgress01 >= 1) {
        const made = Math.max(1, Math.floor(separatedGrams / 10));
        separatedGrams = Math.max(0, separatedGrams - made * 10);
        baggies += made;
        workProgress01 = 0;
        showBanner(`УПАКОВАНО +${made} ПАК. (ВСЕГО ${baggies})`);
        if (rawGrams >= 10) {
          workStage = 'weigh';
        } else {
          exitWorkMode();
        }
      }
    } else if (workStage === 'count_supplier') {
      workRig.triggerBillFlip(true);
      audio.playSoftClick(940, 0.032, 0.07);
      if (workProgress01 >= 1) {
        const paid = Math.min(supplierDebt, pendingSupplierCutForBatch);
        supplierDebt = Math.max(0, supplierDebt - paid);
        pendingCashToCount = Math.max(0, pendingCashToCount - pendingSupplierCutForBatch);
        workProgress01 = 0;
        showBanner(`ДОЛЯ ПОСТАВЩИКА ОТЛОЖЕНА (-$${paid})`);
        if (pendingProfitForBatch > 0) {
          workStage = 'count_profit';
        } else {
          exitWorkMode();
        }
      }
    } else if (workStage === 'count_profit') {
      workRig.triggerBillFlip(false);
      audio.playSoftClick(1080, 0.032, 0.07);
      if (workProgress01 >= 1) {
        cash += pendingProfitForBatch;
        pendingCashToCount = 0;
        pendingProfitForBatch = 0;
        workProgress01 = 0;
        showBanner(`ВЫРУЧКА ПОДСЧИТАНА · КАССА $${cash}`);
        exitWorkMode();
      }
    }
    return true;
  };

  const tryWorkPulse = (): boolean => {
    if (!workActive) return false;
    return advanceWorkStep(0.28);
  };

  const tryWorkSkimSupplier = (): boolean => {
    if (!workActive || workStage !== 'count_supplier') return false;
    const skimmed = pendingSupplierCutForBatch;
    pendingSupplierCutForBatch = 0;
    pendingProfitForBatch += skimmed;
    supplierDebt += Math.round(skimmed * 0.5);
    workProgress01 = 0;
    workStage = 'count_profit';
    conciergeAlertTimer = Math.max(conciergeAlertTimer, 18);
    showBanner('ПОСТАВЩИК ОБМАНУТ · ОХРАНА НАСТОРОЖЕ');
    callbacks.onConciergeHeat?.();
    return true;
  };

  const spawnLooseBagAt = (
    kind: 'body_bag' | 'cocaine_bag',
    x: number,
    y: number,
    z: number,
    floor: number,
  ): LooseBagEntity => {
    let slot = looseBags.find((b) => !b.active);
    if (!slot) {
      slot = looseBags.find((b) => !b.carried) ?? looseBags[0];
    }
    slot.kind = kind;
    slot.active = true;
    slot.hiddenInCloset = false;
    slot.inDumpster = false;
    slot.onStreetPile = false;
    slot.carried = false;
    slot.floor = floor;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.bodyVisual.visible = kind === 'body_bag';
    slot.cokeVisual.visible = kind === 'cocaine_bag';
    slot.group.position.set(x, y, z);
    slot.group.rotation.y = (x * 1.7 + z * 2.3) % (Math.PI * 2);
    slot.group.visible = true;
    return slot;
  };

  // Drop carried bag or dragged body ANYWHERE
  const tryDropCarried = (playerPos: THREE.Vector3): boolean => {
    if (execPhase !== 'none') return false;
    if (carriedBag) {
      carriedBag.carried = false;
      carriedBag.x = playerPos.x;
      carriedBag.y = playerPos.y;
      carriedBag.z = playerPos.z;
      carriedBag.floor = map.getFloorIndexAtY(playerPos.y);
      carriedBag.group.position.set(playerPos.x, playerPos.y, playerPos.z);
      carriedBag.group.visible = true;
      const wasCoke = carriedBag.kind === 'cocaine_bag';
      carriedBag = null;
      audio.playSoftClick(210, 0.10, 0.09);
      showBanner(wasCoke ? 'МЕШОК С ТОВАРОМ ПОСТАВЛЕН НА ПОЛ' : 'МЕШОК С ТЕЛОМ БРОШЕН НА ПОЛ');
      return true;
    }
    if (draggedNpc) {
      draggedNpc.x = playerPos.x;
      draggedNpc.y = playerPos.y;
      draggedNpc.z = playerPos.z;
      draggedNpc.floor = map.getFloorIndexAtY(playerPos.y);
      draggedNpc.root.position.set(playerPos.x, playerPos.y, playerPos.z);
      applyOldHotelHumanPose(draggedNpc.rig, 'dead_floor', 0, 0);
      draggedNpc = null;
      audio.playSoftClick(190, 0.10, 0.09);
      showBanner('ТЕЛО ОСТАВЛЕНО НА ПОЛУ · МОГУТ НАЙТИ');
      return true;
    }
    return false;
  };

  // --- SECTION 8: KNUCKLE-KNOCK + UNSKIPPABLE THE WAIT (1.8s) ---
  const completeKnockWait = (rm: HotelRoomDescriptor) => {
    // Check if this is the active deal room
    const isDealRoom = Boolean(
      activeContract && activeContract.accepted && !activeContract.completed && activeContract.roomNumber === rm.roomNumber,
    );

    if (isDealRoom && activeContract) {
      map.setRoomDoorState(rm.roomNumber, 'open');
      activeContract.knockedAndInvited = true;
      showBanner(`НОМЕР ${rm.roomNumber} · «ЗАХОДИ. ЗАКРОЙ ДВЕРЬ ЗА СОБОЙ.»`, 3.6);
      speakVoice(
        'D1',
        'Come in quick. Close the door behind you.',
        'Заходи быстрее. Закрой дверь за собой.',
        'natural',
      );
      return;
    }

    if (rm.occupantCount === 0) {
      showBanner(`НОМЕР ${rm.roomNumber} · ТИШИНА ЗА ДВЕРЬЮ`);
      return;
    }

    // Regular occupied room: ONE occupant answers while remaining voices are muffled inside!
    map.setRoomDoorState(rm.roomNumber, 'open');
    const existingGuest = npcs.find(
      (n) => n.alive && n.homeRoomNumber === rm.roomNumber,
    );
    const answerZ = rm.doorPos.z + (rm.side === 'north' ? -0.95 : 0.95);
    const answerYaw = rm.side === 'north' ? 0 : Math.PI;
    let answerer = existingGuest;
    if (!answerer) {
      answerer = spawnHotelNpc(
        'guest',
        rm.floor,
        rm.doorPos.x,
        rm.floor * HOTEL_FLOOR_H,
        answerZ,
        answerYaw,
        7100 + Number(rm.roomNumber),
        'knock_answer',
        rm.roomNumber,
      );
    } else {
      answerer.x = rm.doorPos.x;
      answerer.z = answerZ;
      answerer.yaw = answerYaw;
      answerer.state = 'knock_answer';
    }
    answerer.idleTimer = 6.5;
    recycleDistantNpcs(currentFloor);

    if (rm.occupantCount === 1) {
      showBanner(`НОМЕР ${rm.roomNumber} · ОТКРЫЛ ПОСТОЯЛЕЦ (1)`);
      speakVoice('R-SH', 'Yes? What do you want?', 'Да? Что вам нужно?', 'natural');
    } else {
      showBanner(
        `НОМЕР ${rm.roomNumber} · ОТКРЫЛ ОДИН (ВНУТРИ СЛЫШНЫ ГОЛОСА: ${rm.occupantCount})`,
        3.4,
      );
      speakVoice(
        'R-SH',
        `Yes? Hold on — ${rm.occupantCount - 1} people talking in the back room.`,
        `Да? Подождите — в комнате ещё голоса.`,
        'natural',
      );
    }
  };

  const tryKnockDoor = (playerPos: THREE.Vector3, playerYaw: number): boolean => {
    if (workActive || phoneCycleActive || knockWaitTimer > 0 || execPhase !== 'none') return false;
    // Facing gate (Lotty, Nov 30): you knock the door you are FACING.
    const kfX = -Math.sin(playerYaw);
    const kfZ = -Math.cos(playerYaw);
    const floorRooms = map.roomsByFloor[currentFloor] ?? [];
    let closest: HotelRoomDescriptor | null = null;
    let bestD = 2.4;
    for (let i = 0; i < floorRooms.length; i++) {
      const rm = floorRooms[i];
      if (rm.doorState !== 'closed' && rm.doorState !== 'locked') continue;
      const d = Math.hypot(playerPos.x - rm.doorPos.x, playerPos.z - rm.doorPos.z);
      if (d >= bestD) continue;
      if (d >= 0.7) {
        const dot = ((rm.doorPos.x - playerPos.x) * kfX + (rm.doorPos.z - playerPos.z) * kfZ) / d;
        if (dot < 0.35) continue;
      }
      bestD = d;
      closest = rm;
    }
    if (!closest) return false;

    audio.playDoorKnock();
    pendingKnockRoom = closest;
    knockWaitTimer = KNOCK_WAIT_DURATION;
    showBanner(`СТУК В НОМЕР ${closest.roomNumber} · ОЖИДАНИЕ...`, 1.8);
    return true;
  };

  const triggerSnatchAmbush = (rm: HotelRoomDescriptor) => {
    if (!activeContract || activeContract.snatchTriggered) return;
    activeContract.snatchTriggered = true;
    const shooters = callbacks.getEnemyShooters();
    const fy = rm.floor * HOTEL_FLOOR_H;
    // 2 armed rival_mob ambushers inside/outside room + 2 rival ground shooters flooding floor!
    for (let k = 0; k < 2; k++) {
      const sx = rm.center.x + (k === 0 ? -1.4 : 1.4);
      const sz = rm.center.z + (rm.side === 'north' ? -1.0 : 1.0);
      shooters.spawnShooterAt(sx, sz, {
        y: fy,
        role: 'ground',
        faction: 'rival',
        hp: 85 + map.level * 12,
        facingYaw: rm.side === 'north' ? 0 : Math.PI,
      });
    }
    const corrSpawns = map.corridorSpawnsByFloor[rm.floor] ?? [];
    for (let c = 0; c < Math.min(2, corrSpawns.length); c++) {
      const pt = corrSpawns[c];
      shooters.spawnShooterAt(pt.x, pt.z, {
        y: fy,
        role: 'ground',
        faction: 'rival',
        hp: 80 + map.level * 12,
        facingYaw: 0,
      });
    }
    audio.playSharpGunshot(0.32);
    showBanner(`ЗАСАДА В НОМЕРЕ ${rm.roomNumber}! БАНДИТЫ ПЕРЕКРЫЛИ ЭТАЖ!`, 4.2);
    speakVoice(
      'R-HO',
      'It is a setup! Grab the bag and drop him!',
      'Это подстава! Вали его, этаж перекрыт!',
      'natural',
    );
    activeContract.completed = true;
    activeContract = null;
    nextPhoneRingTimer = 18;
  };

  // --- SECTION 10: POLICE INTERROGATION & ANIMATED ARREST / 3D EXECUTIONS ---
  const countRoom101Evidence = (): { dirty: boolean; reason: string } => {
    let bagsIn101 = 0;
    for (let i = 0; i < looseBags.length; i++) {
      const b = looseBags[i];
      if (
        b.active &&
        !b.hiddenInCloset &&
        !b.inDumpster &&
        b.floor === map.homeRoom.floor &&
        Math.hypot(b.x - map.homeRoom.center.x, b.z - map.homeRoom.center.z) < 4.2
      ) {
        bagsIn101++;
      }
    }
    if (bagsIn101 > 0) return { dirty: true, reason: 'МЕШКИ С ТЕЛАМИ В НОМЕРЕ 101' };
    if (!workbenchStashed && (rawGrams > 0 || separatedGrams > 0 || baggies > 0)) {
      return { dirty: true, reason: 'ВЕСЫ И ТОВАР НА СТОЛЕ В НОМЕРЕ 101' };
    }
    if (playerIdentifiedByFace) return { dirty: true, reason: 'ОПОЗНАН СВИДЕТЕЛЯМИ У КОСТРА' };
    return { dirty: false, reason: 'НОМЕР 101 ЧИСТ' };
  };

  const clearExecActors = () => {
    while (execActors.length > 0) {
      const a = execActors.pop()!;
      const idx = npcs.indexOf(a);
      if (idx >= 0) npcs.splice(idx, 1);
      root.remove(a.root);
      a.rig.dispose();
    }
    execFlashLight.intensity = 0;
  };

  const beginArrestSequence = (forceGuilty: boolean) => {
    policeInterrogationActive = false;
    interrogatingOfficer = null;
    exitWorkMode();
    if (carriedBag) {
      carriedBag.carried = false;
      carriedBag.group.visible = true;
      carriedBag = null;
    }
    execPhase = 'arrest_escort';
    execTimer = 0;
    execShotsFired = false;
    execLethalDone = false;
    execOutcome = (dealsCompleted + bodiesHidden + map.level) % 2 === 0 ? 'firing_squad' : 'defenestration';
    if (forceGuilty) playerIdentifiedByFace = true;

    clearExecActors();
    // Spawn 2 escort officers flanking Room 101 doorway
    const hr = map.homeRoom;
    const o1 = spawnHotelNpc('police', hr.floor, hr.center.x - 1.1, hr.center.y, hr.center.z + 1.6, Math.PI, 9801, 'execution_actor');
    const o2 = spawnHotelNpc('police', hr.floor, hr.center.x + 1.1, hr.center.y, hr.center.z + 1.6, Math.PI, 9802, 'execution_actor');
    execActors.push(o1, o2);
    map.setRoomDoorState(hr.roomNumber, 'open');

    showBanner('ЗАДЕРЖАНИЕ · КОНВОЙ В НОМЕР 101 НА ОБЫСК', 3.2);
    speakVoice(
      'R-HO',
      'Hands behind your back. We are inspecting Room 101 right now.',
      'Руки за спину. Идём в номер 101 на обыск.',
      'natural',
    );
  };

  const tryPoliceRespond = (choice: 'cooperate' | 'refuse'): boolean => {
    if (!policeInterrogationActive || execPhase !== 'none') return false;
    if (choice === 'refuse') {
      showBanner('СОПРОТИВЛЕНИЕ МИЛИЦИИ · ЗАДЕРЖАНИЕ!', 2.6);
      beginArrestSequence(true);
      return true;
    }
    // Cooperate: check if player is visibly incriminated (carrying body / identified / crime seen)
    const visiblyDirty =
      playerIdentifiedByFace ||
      carriedBag !== null ||
      draggedNpc !== null ||
      bodyAttention >= 40 ||
      npcs.some((n) => n.alive && n.sawPlayerCrime && n.questioned);
    if (!visiblyDirty) {
      policeInterrogationActive = false;
      interrogatingOfficer = null;
      interrogationCooldown = 25;
      showBanner('ДОКУМЕНТЫ ПРОВЕРЕНЫ · МИЛИЦИЯ ОТПУСТИЛА ВАС', 3.0);
      speakVoice('R-HO', 'Move along, citizen. Stay out of trouble.', 'Проходите, гражданин.', 'natural');
      return true;
    }
    beginArrestSequence(false);
    return true;
  };

  const cycleElevatorFloor = (delta: number): boolean => {
    if (!playerInElevatorCab || execPhase !== 'none') return false;
    selectedElevatorFloor = THREE.MathUtils.clamp(
      selectedElevatorFloor + Math.sign(delta),
      0,
      map.elevator.maxFloor,
    );
    map.commandElevatorToFloor(selectedElevatorFloor);
    audio.playSoftClick(740, 0.05, 0.08);
    showBanner(`ЛИФТ · ЭТАЖ ${selectedElevatorFloor === 0 ? 'ХОЛЛ (0)' : selectedElevatorFloor}`);
    return true;
  };

  // --- CONTEXT PROMPT & INTERACTION ([E / X]) ---
  let currentPrompt: string | null = null;
  type InteractAction =
    | { kind: 'police_cooperate' }
    | { kind: 'answer_phone'; room: HotelRoomDescriptor }
    | { kind: 'call_resupply'; room: HotelRoomDescriptor }
    | { kind: 'work_bench' }
    | { kind: 'toggle_home_cabinet' }
    | { kind: 'deposit_coke_bag' }
    | { kind: 'deliver_deal'; npc: HotelNpc; room: HotelRoomDescriptor | null }
    | { kind: 'collect_resupply'; npc: HotelNpc }
    | { kind: 'throw_out_window'; room: HotelRoomDescriptor }
    | { kind: 'dispose_dumpster' }
    | { kind: 'dispose_firepit' }
    | { kind: 'dispose_river' }
    | { kind: 'stash_body_closet'; room: HotelRoomDescriptor }
    | { kind: 'pickup_bag'; bag: LooseBagEntity }
    | { kind: 'bag_corpse'; source: 'zombie' | 'shooter' | 'npc'; id: string; x: number; y: number; z: number }
    | { kind: 'elevator_call'; floor: number }
    | { kind: 'elevator_ride' }
    | { kind: 'toggle_room_door'; room: HotelRoomDescriptor }
    | { kind: 'roof_advance' }
    | { kind: 'rest_bed' };

  let bestAction: InteractAction | null = null;

  const evaluateInteraction = (playerPos: THREE.Vector3, playerYaw: number) => {
    bestAction = null;
    currentPrompt = null;
    if (execPhase !== 'none') {
      currentPrompt = null;
      return;
    }
    if (policeInterrogationActive) {
      bestAction = { kind: 'police_cooperate' };
      currentPrompt = 'МИЛИЦИЯ · [E] ПОДЧИНИТЬСЯ (COOPERATE) · [R] ОТКАЗАТЬСЯ (REFUSE)';
      return;
    }
    if (phoneCycleActive) {
      currentPrompt = 'РАЗГОВОР ПО ТЕЛЕФОНУ...';
      return;
    }
    if (knockWaitTimer > 0) {
      currentPrompt = 'ОЖИДАНИЕ ЗА ДВЕРЬЮ...';
      return;
    }
    if (bagZipTimer > 0) {
      currentPrompt = 'УПАКОВКА ТЕЛА В МЕШОК...';
      return;
    }
    if (workActive) {
      currentPrompt =
        workStage === 'count_supplier'
          ? '[ЛКМ / E] ДОЛЯ ПОСТАВЩИКА · [F] УТАИТЬ · [TAB] ВЫЙТИ'
          : workStage === 'count_profit'
            ? '[ЛКМ / E] ПЕРЕСЧИТАТЬ ВЫРУЧКУ · [TAB] ВЫЙТИ'
            : workStage === 'weigh'
              ? '[ЛКМ / E] ОТВЕСИТЬ И РАЗДЕЛИТЬ · [TAB] ВЫЙТИ'
              : '[ЛКМ / E] РАСФАСОВАТЬ ПАКЕТЫ · [TAB] ВЫЙТИ';
      return;
    }

    const px = playerPos.x;
    const py = playerPos.y;
    const pz = playerPos.z;

    // FACING GATE (Lotty, Nov 30): "if u face door ur opening door when u
    // press action, if ur facing telephone then press action then u
    // interact with that — u must be facing item ur tryna interact with."
    // Every targeted action below only counts when its target sits inside
    // the player's forward cone — never something at their back.
    const fwdX = -Math.sin(playerYaw);
    const fwdZ = -Math.cos(playerYaw);
    const facing = (tx: number, tz: number, minDot = 0.5): boolean => {
      const dx = tx - px;
      const dz = tz - pz;
      const d = Math.hypot(dx, dz);
      if (d < 0.7) return true; // standing on top of it — no gate
      return (dx * fwdX + dz * fwdZ) / d >= minDot;
    };

    // 0. Inside working Elevator Cab -> ride up/down
    if (playerInElevatorCab) {
      bestAction = { kind: 'elevator_ride' };
      const nextF =
        map.elevator.currentFloor === 0
          ? map.elevator.maxFloor
          : map.elevator.currentFloor === map.elevator.maxFloor
            ? 0
            : Math.max(0, map.elevator.currentFloor - 1);
      currentPrompt = `[E / X] ЛИФТ НА ЭТАЖ ${nextF === 0 ? 'ХОЛЛ (0)' : nextF} · [↑/↓] ВЫБОР ЭТАЖА`;
      return;
    }

    // 1. Roof Extraction / Advance to Taller Hotel Level
    const distRoof = Math.hypot(px - map.roofExtractionPos.x, pz - map.roofExtractionPos.z);
    if (Math.abs(py - map.roofY) < 2.2 && distRoof < 3.0) {
      if (dealsCompleted >= dealsTarget || takeoverComplete) {
        bestAction = { kind: 'roof_advance' };
        currentPrompt = `[E / X] КРЫША · СЛЕДУЮЩИЙ УРОВЕНЬ (${map.level + 1})`;
        return;
      } else {
        currentPrompt = `ВОДОНАПОРНАЯ БАШНЯ · СДЕЛАЙ ЕЩЁ ${dealsTarget - dealsCompleted} СДЕЛКИ`;
      }
    }

    // 2. Carrying a Cocaine Bulk Sack -> set down on Home Room Workbench!
    if (carriedBag && carriedBag.kind === 'cocaine_bag') {
      if (
        currentFloor === map.homeRoom.floor &&
        Math.hypot(px - map.workbenchPos.x, pz - map.workbenchPos.z) < 2.3 &&
        facing(map.workbenchPos.x, map.workbenchPos.z)
      ) {
        bestAction = { kind: 'deposit_coke_bag' };
        currentPrompt = '[E / X] ВЫЛОЖИТЬ ТОВАР НА СТОЛ (+120г)';
        return;
      }
      currentPrompt = 'МЕШОК С ТОВАРОМ НА ПЛЕЧЕ · ОТНЕСИ НА СТОЛ В 101 · [G] БРОСИТЬ';
      return;
    }

    // 3. Carrying a Body Bag OR Dragging a Body -> Full Disposal Ladder!
    if ((carriedBag && carriedBag.kind === 'body_bag') || draggedNpc) {
      // 3a. Exterior Ground-Level Disposal: Dumpster, Fire Pit, South River
      if (currentFloor === 0) {
        if (Math.hypot(px - map.dumpsterPos.x, pz - map.dumpsterPos.z) < 3.2 && facing(map.dumpsterPos.x, map.dumpsterPos.z, 0.35)) {
          bestAction = { kind: 'dispose_dumpster' };
          currentPrompt = '[E / X] СПРЯТАТЬ ТЕЛО В МУСОРНЫЙ КОНТЕЙНЕР · [G] БРОСИТЬ';
          return;
        }
        if (Math.hypot(px - map.firePitPos.x, pz - map.firePitPos.z) < 3.2 && facing(map.firePitPos.x, map.firePitPos.z, 0.35)) {
          bestAction = { kind: 'dispose_firepit' };
          currentPrompt = '[E / X] СЖЕЧЬ ТЕЛО В КОСТРЕ (БЕЗ СЛЕДОВ) · [G] БРОСИТЬ';
          return;
        }
        if (Math.hypot(px - map.riverPos.x, pz - map.riverPos.z) < 4.5 && facing(map.riverPos.x, map.riverPos.z, 0.35)) {
          bestAction = { kind: 'dispose_river' };
          currentPrompt = '[E / X] СБРОСИТЬ ТЕЛО В РЕКУ · [G] БРОСИТЬ';
          return;
        }
      }

      const floorRooms = map.roomsByFloor[currentFloor] ?? [];
      // 3b. Open window throw (lands in visible street pile!)
      for (let i = 0; i < floorRooms.length; i++) {
        const rm = floorRooms[i];
        if (!rm.hasOpenWindow || !rm.windowPos) continue;
        if (Math.hypot(px - rm.windowPos.x, pz - rm.windowPos.z) < 2.35 && facing(rm.windowPos.x, rm.windowPos.z)) {
          bestAction = { kind: 'throw_out_window', room: rm };
          currentPrompt = `[E / X] ВЫБРОСИТЬ ТЕЛО В ОКНО (${rm.roomNumber}) · [G] БРОСИТЬ`;
          return;
        }
      }
      // 3c. Stash body bag into closet
      if (carriedBag && carriedBag.kind === 'body_bag') {
        for (let i = 0; i < floorRooms.length; i++) {
          const rm = floorRooms[i];
          const d = Math.hypot(px - rm.closetPos.x, pz - rm.closetPos.z);
          if (d < 2.15 && Math.abs(py - rm.closetPos.y) < 1.6 && facing(rm.closetPos.x, rm.closetPos.z)) {
            bestAction = { kind: 'stash_body_closet', room: rm };
            currentPrompt = `[E / X] СПРЯТАТЬ МЕШОК В ШКАФ (${rm.roomNumber})`;
            return;
          }
        }
      }
      currentPrompt = draggedNpc
        ? 'ТАЩИШЬ ТЕЛО · ОКНО / БАК / КОСТЁР / РЕКА · [G] БРОСИТЬ'
        : 'МЕШОК НА ПЛЕЧЕ · ШКАФ / ОКНО / КОНТЕЙНЕР / КОСТЁР / РЕКА · [G] БРОСИТЬ';
      return;
    }

    // 4. Call Elevator on current floor
    const callPos = map.elevator.callPositionsByFloor[currentFloor];
    if (callPos && Math.hypot(px - callPos.x, pz - callPos.z) < 2.35 && Math.abs(py - callPos.y) < 1.6 && facing(callPos.x, callPos.z, 0.35)) {
      bestAction = { kind: 'elevator_call', floor: currentFloor };
      const atHere = map.elevator.currentFloor === currentFloor && map.elevator.doorOpenFrac > 0.7;
      currentPrompt = atHere
        ? 'ЛИФТ ОТКРЫТ · ЗАЙДИ В КАБИНУ'
        : `[E / X] ВЫЗВАТЬ ЛИФТ (СЕЙЧАС НА ЭТАЖЕ ${map.elevator.currentFloor})`;
      return;
    }

    // 5. Deliver deal to arrived Buyer (enforcing CLOSE THE DOOR BEHIND YOU!) or collect Resupply
    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
      if (!n.alive || Math.abs(n.y - py) > 1.8) continue;
      if (Math.hypot(px - n.x, pz - n.z) > 2.75) continue;
      if (n.role === 'buyer' && activeContract && activeContract.accepted && !activeContract.completed) {
        if (!facing(n.x, n.z)) continue;
        const dealRoom = map.rooms.find((r) => r.roomNumber === activeContract!.roomNumber) ?? null;
        if (dealRoom && dealRoom.doorState !== 'closed') {
          currentPrompt = `ЗАКРОЙ ДВЕРЬ НОМЕРА ${dealRoom.roomNumber} ЗА СОБОЙ`;
          return;
        }
        bestAction = { kind: 'deliver_deal', npc: n, room: dealRoom };
        currentPrompt =
          baggies >= activeContract.baggiesNeeded
            ? `[E / X] ПЕРЕДАТЬ ${activeContract.baggiesNeeded} ПАК. (+$${activeContract.payoutCash})`
            : `НУЖНО ${activeContract.baggiesNeeded} ПАК. (У ТЕБЯ ${baggies}) · РАБОТАЙ В ${map.homeRoom.roomNumber}`;
        return;
      }
      if (n.role === 'supplier' && resupplyInFlight && supplierWindowTimer > 0 && n === supplierNpc) {
        if (!facing(n.x, n.z)) continue;
        bestAction = { kind: 'collect_resupply', npc: n };
        currentPrompt = `[E / X] ЗАБРАТЬ МЕШОК С ТОВАРОМ НА ПЛЕЧО (+120г) · ОСТАЛОСЬ ${Math.ceil(supplierWindowTimer)} СЕК`;
        return;
      }
    }

    // 6. Answer Ringing Room Phone
    if (phoneRinging) {
      const floorRooms = map.roomsByFloor[currentFloor] ?? [];
      for (let i = 0; i < floorRooms.length; i++) {
        const rm = floorRooms[i];
        if (Math.hypot(px - rm.phonePos.x, pz - rm.phonePos.z) < 2.2 && facing(rm.phonePos.x, rm.phonePos.z)) {
          bestAction = { kind: 'answer_phone', room: rm };
          currentPrompt = `[E / X] ПОДНЯТЬ ТРУБКУ (${rm.roomNumber})`;
          return;
        }
      }
    }

    // 7. Home Room 101: Resupply Phone, Workbench, and Stash Cabinet
    if (currentFloor === map.homeRoom.floor) {
      const distPhone = Math.hypot(px - map.homeRoom.phonePos.x, pz - map.homeRoom.phonePos.z);
      if (distPhone < 1.9 && !phoneRinging && !resupplyInFlight && facing(map.homeRoom.phonePos.x, map.homeRoom.phonePos.z)) {
        bestAction = { kind: 'call_resupply', room: map.homeRoom };
        currentPrompt = '[E / X] ТЕЛЕФОН · ЗАКАЗАТЬ ПОСТАВКУ ПОСТАВЩИКУ';
        return;
      }
      const distCab = Math.hypot(px - map.homeCabinetPos.x, pz - map.homeCabinetPos.z);
      if (distCab < 1.55 && facing(map.homeCabinetPos.x, map.homeCabinetPos.z)) {
        bestAction = { kind: 'toggle_home_cabinet' };
        currentPrompt = workbenchStashed
          ? '[E / X] ДОСТАТЬ ВЕСЫ И ТОВАР ИЗ ТУМБЫ'
          : '[E / X] СПРЯТАТЬ ВЕСЫ И ТОВАР В ТУМБУ';
        return;
      }
      const distBench = Math.hypot(px - map.workbenchPos.x, pz - map.workbenchPos.z);
      if (distBench < 2.2 && facing(map.workbenchPos.x, map.workbenchPos.z)) {
        bestAction = { kind: 'work_bench' };
        if (workbenchStashed) {
          currentPrompt = 'СТОЛ ЧИСТ · ВЕСЫ СПРЯТАНЫ В ТУМБЕ';
        } else if (pendingCashToCount > 0) {
          currentPrompt = `[E / X] СТОЛ · ПОДСЧИТАТЬ ВЫРУЧКУ ($${pendingCashToCount})`;
        } else if (separatedGrams >= 10) {
          currentPrompt = `[E / X] СТОЛ · РАСФАСОВАТЬ ПАКЕТЫ (${separatedGrams}г)`;
        } else if (rawGrams >= 10) {
          currentPrompt = `[E / X] СТОЛ · ОТВЕСИТЬ И РАЗДЕЛИТЬ (${rawGrams}г)`;
        } else {
          currentPrompt = 'СТОЛ · НЕТ ТОВАРА · ПОЗВОНИ ПОСТАВЩИКУ';
        }
        return;
      }
    }

    // 8. Pick up existing dropped body bag or cocaine bag (over the shoulder!)
    for (let i = 0; i < looseBags.length; i++) {
      const b = looseBags[i];
      if (!b.active || b.hiddenInCloset || b.inDumpster || b.carried) continue;
      if (Math.abs(b.y - py) < 1.6 && Math.hypot(px - b.x, pz - b.z) < 2.1 && facing(b.x, b.z)) {
        bestAction = { kind: 'pickup_bag', bag: b };
        currentPrompt =
          b.kind === 'cocaine_bag'
            ? '[E / X] ЗАКИНУТЬ МЕШОК С ТОВАРОМ НА ПЛЕЧО'
            : '[E / X] ЗАКИНУТЬ МЕШОК С ТЕЛОМ НА ПЛЕЧО';
        return;
      }
    }

    // 9. Bag a nearby dead corpse (zombie, shooter, or NPC!)
    const zombies = callbacks.getZombies();
    for (let i = 0; i < zombies.agents.length; i++) {
      const z = zombies.agents[i];
      if (z.alive || Math.abs(z.y - py) > 1.5) continue;
      if (Math.hypot(px - z.x, pz - z.z) < 2.2 && facing(z.x, z.z)) {
        bestAction = { kind: 'bag_corpse', source: 'zombie', id: `zombie_${z.id}`, x: z.x, y: z.y, z: z.z };
        currentPrompt = '[E / X] УПАКОВАТЬ ТЕЛО В МЕШОК';
        return;
      }
    }
    const shooters = callbacks.getEnemyShooters();
    for (let i = 0; i < shooters.agents.length; i++) {
      const s = shooters.agents[i];
      if (s.alive || Math.abs(s.y - py) > 1.5) continue;
      if (Math.hypot(px - s.x, pz - s.z) < 2.2 && facing(s.x, s.z)) {
        bestAction = { kind: 'bag_corpse', source: 'shooter', id: s.key, x: s.x, y: s.y, z: s.z };
        currentPrompt = '[E / X] УПАКОВАТЬ ТЕЛО В МЕШОК';
        return;
      }
    }
    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
      if (n.alive || Math.abs(n.y - py) > 1.5) continue;
      if (Math.hypot(px - n.x, pz - n.z) < 2.2 && facing(n.x, n.z)) {
        bestAction = { kind: 'bag_corpse', source: 'npc', id: n.id, x: n.x, y: n.y, z: n.z };
        currentPrompt = '[E / X] УПАКОВАТЬ ТЕЛО В МЕШОК';
        return;
      }
    }

    // 10. WORKING ROOM DOORS (locked / closed / open / left_open / broken)
    const floorRooms = map.roomsByFloor[currentFloor] ?? [];
    let bestDoor: HotelRoomDescriptor | null = null;
    let bestDoorDist = 2.1;
    for (let i = 0; i < floorRooms.length; i++) {
      const rm = floorRooms[i];
      const d = Math.hypot(px - rm.doorPos.x, pz - rm.doorPos.z);
      if (d < bestDoorDist && facing(rm.doorPos.x, rm.doorPos.z, 0.35)) {
        bestDoorDist = d;
        bestDoor = rm;
      }
    }
    if (bestDoor) {
      bestAction = { kind: 'toggle_room_door', room: bestDoor };
      const isDealDoor = Boolean(
        activeContract && activeContract.accepted && activeContract.roomNumber === bestDoor.roomNumber,
      );
      if (isDealDoor && !activeContract!.knockedAndInvited && bestDoor.doorState === 'closed') {
        currentPrompt = `[E / K] ПОСТУЧАТЬ В НОМЕР ${bestDoor.roomNumber} (СДЕЛКА)`;
      } else if (bestDoor.doorState === 'locked') {
        currentPrompt = `[E / X] ПРОВЕРИТЬ РУЧКУ ${bestDoor.roomNumber} · [K] ПОСТУЧАТЬ`;
      } else if (bestDoor.doorState === 'closed') {
        currentPrompt = `[E / X] ОТКРЫТЬ ДВЕРЬ ${bestDoor.roomNumber} · [K] ПОСТУЧАТЬ`;
      } else {
        currentPrompt = `[E / X] ЗАКРЫТЬ ДВЕРЬ ${bestDoor.roomNumber}`;
      }
      return;
    }

    // 11. Rest at Home Room bed
    if (
      currentFloor === map.homeRoom.floor &&
      Math.hypot(px - (map.homeRoom.center.x + 1.5), pz - (map.homeRoom.center.z - 1.0)) < 2.0
    ) {
      bestAction = { kind: 'rest_bed' };
      currentPrompt = '[E / X] ПЕРЕВЕСТИ ДУХ (+ЗДОРОВЬЕ)';
    }
  };

  const startPhoneCallCycle = () => {
    phoneCycleActive = true;
    phoneCycleTimer = 0;
  };

  const disposeCarriedBodyCleanly = () => {
    if (carriedBag) {
      carriedBag.carried = false;
      carriedBag.active = false;
      carriedBag.group.visible = false;
      carriedBag = null;
    } else if (draggedNpc) {
      const idx = npcs.indexOf(draggedNpc);
      if (idx >= 0) {
        root.remove(draggedNpc.root);
        draggedNpc.rig.dispose();
        npcs.splice(idx, 1);
      }
      draggedNpc = null;
    }
  };

  const tryInteract = (playerPos: THREE.Vector3, playerYaw: number): boolean => {
    if (execPhase !== 'none') return false;
    if (policeInterrogationActive) return tryPoliceRespond('cooperate');
    if (workActive) return tryWorkPulse();
    if (phoneCycleActive || bagZipTimer > 0 || knockWaitTimer > 0 || handoffTimer > 0) return false;
    evaluateInteraction(playerPos, playerYaw);
    if (!bestAction) return false;

    const act = bestAction;
    if (act.kind === 'police_cooperate') {
      return tryPoliceRespond('cooperate');
    }

    if (act.kind === 'elevator_call') {
      map.commandElevatorToFloor(act.floor);
      selectedElevatorFloor = act.floor;
      audio.playSoftClick(740, 0.05, 0.08);
      showBanner(`ЛИФТ ВЫЗВАН НА ЭТАЖ ${act.floor === 0 ? 'ХОЛЛ (0)' : act.floor}`);
      return true;
    }

    if (act.kind === 'elevator_ride') {
      const curF = map.elevator.currentFloor;
      const targetF =
        curF === 0 ? map.elevator.maxFloor : curF === map.elevator.maxFloor ? 0 : Math.max(0, curF - 1);
      selectedElevatorFloor = targetF;
      map.commandElevatorToFloor(targetF);
      audio.playSoftClick(740, 0.05, 0.08);
      showBanner(`ЛИФТ ИДЁТ НА ЭТАЖ ${targetF === 0 ? 'ХОЛЛ (0)' : targetF}`);
      return true;
    }

    if (act.kind === 'toggle_room_door') {
      const isDealDoor = Boolean(
        activeContract && activeContract.accepted && activeContract.roomNumber === act.room.roomNumber,
      );
      if (isDealDoor && !activeContract!.knockedAndInvited && act.room.doorState === 'closed') {
        return tryKnockDoor(playerPos, playerYaw);
      }
      if (act.room.doorState === 'locked') {
        audio.playHandleRattle();
        showBanner(`НОМЕР ${act.room.roomNumber} · ДВЕРЬ ЗАПЕРТА (РУЧКА ДЁРНУЛАСЬ)`);
        return true;
      }
      const nextState = act.room.doorState === 'closed' ? 'open' : 'closed';
      map.setRoomDoorState(act.room.roomNumber, nextState);
      audio.playSoftClick(nextState === 'open' ? 320 : 250, 0.08, 0.09);
      return true;
    }

    if (act.kind === 'answer_phone' && activeContract) {
      phoneRinging = false;
      activeContract.accepted = true;
      startPhoneCallCycle();
      const targetRm = map.rooms.find((r) => r.roomNumber === activeContract!.roomNumber) ?? map.rooms[1];
      // Ensure deal room door starts closed so Knock + THE WAIT + Close Door sequence plays!
      map.setRoomDoorState(targetRm.roomNumber, 'closed');
      const buyer = spawnTravelingContact('buyer', targetRm);
      activeContract.contactId = buyer.id;
      audio.playSoftClick(480, 0.08, 0.09);

      speakVoice(
        'D1',
        `Room ${activeContract.roomNumber}, Floor ${activeContract.floor}. ${activeContract.baggiesNeeded} baggies. Knock when you get there.`,
        `Номер ${activeContract.roomNumber}, этаж ${activeContract.floor}. ${activeContract.baggiesNeeded} пакета. Постучи, как придёшь.`,
        'telecom',
      );
      showBanner(`СДЕЛКА · НОМЕР ${activeContract.roomNumber} (${activeContract.baggiesNeeded} ПАК.)`);
      return true;
    }

    if (act.kind === 'call_resupply') {
      // Lotty (Nov 30): the supplier meets you ONLY OUTSIDE. The call starts
      // a 10-second ETA — he appears at the front entrance, waits 40
      // seconds for you to come down and grab the sack, then walks away.
      resupplyInFlight = true;
      startPhoneCallCycle();
      supplierEtaTimer = SUPPLIER_ETA_SECONDS;
      supplierWindowTimer = 0;
      supplierNpc = null;
      audio.playSoftClick(560, 0.07, 0.08);
      speakVoice(
        'C1',
        `Ten seconds. Front entrance, OUTSIDE. Quick hands, no talk — and separate my share first when you count.`,
        `Десять секунд. Главный вход, СНАРУЖИ. Быстрые руки, без разговоров — и сначала отложи мою долю.`,
        'telecom',
      );
      showBanner('ПОСТАВКА ЗАКАЗАНА · ПОСТАВЩИК БУДЕТ У ВХОДА ЧЕРЕЗ 10 СЕК');
      return true;
    }

    if (act.kind === 'toggle_home_cabinet') {
      workbenchStashed = !workbenchStashed;
      audio.playSoftClick(340, 0.08, 0.08);
      showBanner(workbenchStashed ? 'ТОВАР И ВЕСЫ СПРЯТАНЫ В ТУМБУ' : 'ТОВАР И ВЕСЫ ВЫЛОЖЕНЫ НА СТОЛ');
      return true;
    }

    if (act.kind === 'work_bench') {
      enterWorkMode();
      return true;
    }

    if (act.kind === 'deposit_coke_bag' && carriedBag && carriedBag.kind === 'cocaine_bag') {
      carriedBag.carried = false;
      carriedBag.active = false;
      carriedBag.group.visible = false;
      carriedBag = null;
      rawGrams += 120;
      supplierDebt += 220;
      callbacks.onAddCigarettes(1);
      audio.playSoftClick(620, 0.09, 0.09);
      showBanner('ТОВАР ВЫЛОЖЕН (+120г) · ДОЛГ ПОСТАВЩИКУ +$220');
      return true;
    }

    if (act.kind === 'deliver_deal' && activeContract) {
      if (baggies < activeContract.baggiesNeeded) {
        showBanner(`НУЖНО ${activeContract.baggiesNeeded} ПАК. · РАСФАСУЙ В НОМЕРЕ ${map.homeRoom.roomNumber}`);
        return true;
      }
      baggies -= activeContract.baggiesNeeded;
      pendingCashToCount += activeContract.payoutCash;
      dealsCompleted++;
      activeContract.completed = true;
      // Lotty (Nov 30): the bag/money handoff plays in your hands — fast —
      // then the buyer WALKS AWAY: he opens the door himself, goes down the
      // stairs and out of the hotel. Nobody lingers after a transaction.
      handoffTimer = HANDOFF_DURATION;
      handoffMode = 'give';
      act.npc.state = 'depart';
      act.npc.departTimer = HANDOFF_DURATION;
      act.npc.targetRoom = null;
      const dealRoomDone = map.rooms.find((r) => r.roomNumber === activeContract!.roomNumber) ?? null;
      if (dealRoomDone && dealRoomDone.doorState === 'closed') {
        map.setRoomDoorState(dealRoomDone.roomNumber, 'open');
      }
      audio.playSoftClick(880, 0.07, 0.09);
      speakVoice(
        'D3',
        `Clean weight. Here is $${activeContract.payoutCash}. Count it in your room.`,
        `Чистый вес. Вот $${activeContract.payoutCash}. Пересчитай у себя.`,
        'natural',
      );
      showBanner(`СДЕЛКА ЗАКРЫТА · +$${activeContract.payoutCash} К ПОДСЧЁТУ`);
      activeContract = null;
      nextPhoneRingTimer = 16;
      return true;
    }

    if (act.kind === 'collect_resupply') {
      resupplyInFlight = false;
      supplierWindowTimer = 0;
      if (supplierNpc === act.npc) supplierNpc = null;
      // Lotty (Nov 30): fast handoff animation, then the supplier walks
      // away down the street — the transaction is over when the sack is.
      handoffTimer = HANDOFF_DURATION;
      handoffMode = 'take';
      act.npc.state = 'depart';
      act.npc.departTimer = HANDOFF_DURATION;
      act.npc.targetRoom = null;
      const sack = spawnLooseBagAt('cocaine_bag', playerPos.x, playerPos.y, playerPos.z, currentFloor);
      carriedBag = sack;
      sack.carried = true;
      sack.group.visible = false;
      audio.playSoftClick(580, 0.10, 0.09);
      speakVoice(
        'C2',
        '120 grams raw in the sack. Boss takes his share first.',
        '120 грамм в мешке. Долю босса откладывай первой.',
        'natural',
      );
      showBanner('МЕШОК С ТОВАРОМ НА ПЛЕЧЕ · ОТНЕСИ НА СТОЛ В 101');
      return true;
    }

    if (act.kind === 'bag_corpse') {
      pendingZipTarget = { source: act.source, id: act.id, x: act.x, y: act.y, z: act.z };
      bagZipTimer = BAG_ZIP_DURATION;
      audio.playSoftClick(260, 0.18, 0.10);
      return true;
    }

    if (act.kind === 'pickup_bag') {
      carriedBag = act.bag;
      act.bag.carried = true;
      act.bag.group.visible = false;
      audio.playSoftClick(280, 0.10, 0.09);
      return true;
    }

    // Section 9: Open Window Throw -> Visible Street Pile illuminated by passing cars!
    if (act.kind === 'throw_out_window') {
      const streetX = act.room.center.x + (bodiesThrownWindow % 3 - 1) * 0.65;
      const streetZ = -11.9 - (bodiesThrownWindow % 2) * 0.7;
      if (carriedBag) {
        carriedBag.carried = false;
        carriedBag.onStreetPile = true;
        carriedBag.floor = 0;
        carriedBag.x = streetX;
        carriedBag.y = 0;
        carriedBag.z = streetZ;
        carriedBag.group.position.set(streetX, 0, streetZ);
        carriedBag.group.visible = true;
        carriedBag = null;
      } else {
        disposeCarriedBodyCleanly();
        const pileBag = spawnLooseBagAt('body_bag', streetX, 0, streetZ, 0);
        pileBag.onStreetPile = true;
      }
      bodiesThrownWindow++;
      bodiesHidden++;
      cityHeat = Math.min(100, cityHeat + 18);
      bodyAttention += 22;
      audio.playSoftClick(170, 0.22, 0.12);
      showBanner(`ТЕЛО СБРОШЕНО НА УЛИЦУ (${act.room.roomNumber}) · МАШИНЫ ВИДЯТ КУЧУ`, 3.6);
      speakVoice(
        'R-HO',
        'Evening bulletin: another body landed on the street outside the Red Hotel.',
        'Вечерние новости: на улице под гостиницей снова нашли тело.',
        'telecom',
      );
      return true;
    }

    // Section 9: Dumpster hiding spot (true hiding spot; maid later discovers & tells Manager!)
    if (act.kind === 'dispose_dumpster') {
      disposeCarriedBodyCleanly();
      bodiesInDumpster++;
      bodiesHidden++;
      audio.playSoftClick(240, 0.14, 0.10);
      showBanner('ТЕЛО СПРЯТАНО В МУСОРНЫЙ КОНТЕЙНЕР (ГОРНИЧНАЯ МОЖЕТ ПРОВЕРИТЬ)', 3.4);
      return true;
    }

    // Section 9: Fire Pit beside Dumpster -> burns to ash (permanent!), unless street drifter witnesses!
    if (act.kind === 'dispose_firepit') {
      disposeCarriedBodyCleanly();
      bodiesBurned++;
      bodiesHidden++;
      audio.playSoftClick(150, 0.25, 0.12);
      let drifterSaw = false;
      for (let i = 0; i < npcs.length; i++) {
        const n = npcs[i];
        if (!n.alive || n.role !== 'drifter') continue;
        const d = Math.hypot(n.x - map.firePitPos.x, n.z - map.firePitPos.z);
        if (
          d < 16 &&
          map.collisionWorld.hasLineOfSight3D(n.x, n.y + 1.5, n.z, map.firePitPos.x, 1.1, map.firePitPos.z)
        ) {
          drifterSaw = true;
          n.sawPlayerCrime = true;
          n.alertedWitness = true;
          n.state = 'drifter_report';
        }
      }
      if (drifterSaw) {
        witnessAlertTimer = 18;
        showBanner('ТЕЛО СОЖЖЕНО · НО БРОДЯГА УВИДЕЛ ТВОЁ ЛИЦО И БЕЖИТ В МИЛИЦИЮ!', 4.2);
      } else {
        showBanner('ТЕЛО СОЖЖЕНО ДОТЛА В КОСТРЕ · УЛИК НЕ ОСТАЛОСЬ', 3.4);
      }
      return true;
    }

    // Section 9: South River -> longest karma timer (~90s), then heavy Police surveillance
    if (act.kind === 'dispose_river') {
      disposeCarriedBodyCleanly();
      bodiesInRiver++;
      bodiesHidden++;
      if (riverKarmaTimer < 0) riverKarmaTimer = 90;
      audio.playSoftClick(190, 0.24, 0.11);
      showBanner('ТЕЛО УШЛО ПОД ВОДУ · РЕКА ХРАНИТ ТАЙНУ НЕ ВЕЧНО', 3.4);
      return true;
    }

    if (act.kind === 'stash_body_closet' && carriedBag) {
      carriedBag.carried = false;
      carriedBag.hiddenInCloset = true;
      carriedBag.active = false;
      carriedBag.group.visible = false;
      carriedBag = null;
      bodiesHidden++;
      closetDoorAnimRoom = act.room;
      closetDoorAnimT = 1.0;
      audio.playSoftClick(310, 0.12, 0.10);
      showBanner(`МЕШОК СПРЯТАН В ШКАФ (${act.room.roomNumber})`);
      return true;
    }

    if (act.kind === 'roof_advance') {
      showBanner(`УРОВЕНЬ ${map.level + 1} · ГОСТИНИЦА ВЫШЕ`);
      callbacks.onAdvanceLevel(map.level + 1);
      return true;
    }

    if (act.kind === 'rest_bed') {
      callbacks.onHealPlayer(35);
      audio.playSoftClick(380, 0.09, 0.06);
      showBanner('ОТДЫХ В СВОЁМ НОМЕРЕ (+35 HP)');
      return true;
    }

    return false;
  };

  // --- NPC DAMAGE & WALL-ATTENUATED GUNFIRE REACTIONS ---
  const applyNpcDamage = (npcId: string, damage: number, attackerPos?: THREE.Vector3): boolean => {
    const npc = npcs.find((n) => n.id === npcId);
    if (!npc || !npc.alive || npc.state === 'execution_actor') return false;
    npc.hp -= damage;
    if (npc.hp <= 0) {
      npc.hp = 0;
      npc.alive = false;
      npc.state = 'dead';
      applyOldHotelHumanPose(npc.rig, 'dead_floor', 0, 0);
      bodyAttention += 18;
      if (npc === interrogatingOfficer) {
        policeInterrogationActive = false;
        interrogatingOfficer = null;
      }
      if (npc.role === 'concierge') {
        conciergeAlive = false;
        conciergeAlertTimer = 0;
        hotelTakeoverKills++;
        showBanner('АДМИНИСТРАТОР УСТРАНЁН · ХОЛЛ БЕЗ НАДЗОРА');
      } else if (npc.role === 'security' || npc.role === 'maid' || npc.role === 'police') {
        hotelTakeoverKills++;
      }
      if (!conciergeAlive && hotelTakeoverKills >= hotelTakeoverTotal && !takeoverComplete) {
        takeoverComplete = true;
        showBanner('ГОСТИНИЦА ПОД ТВОИМ КОНТРОЛЕМ · МОЖНО ПОДНИМАТЬСЯ НА КРЫШУ', 4.5);
      } else if (npc.alertedWitness) {
        showBanner('СВИДЕТЕЛЬ УСТРАНЁН · УПАКУЙ ИЛИ УНИЧТОЖЬ ТЕЛО');
      }
      return true;
    } else if (npc.role === 'guest' || npc.role === 'maid') {
      npc.alertedWitness = true;
      npc.sawPlayerCrime = true;
      npc.state = 'witness_flee';
      npc.targetFloor = 0;
      witnessAlertTimer = 14;
      if (attackerPos) {
        npc.yaw = Math.atan2(npc.x - attackerPos.x, npc.z - attackerPos.z);
      }
    } else if (npc.role === 'drifter') {
      npc.alertedWitness = true;
      npc.sawPlayerCrime = true;
      npc.state = 'drifter_report';
      witnessAlertTimer = 14;
    } else if (npc.role === 'concierge' || npc.role === 'security' || npc.role === 'police') {
      conciergeAlertTimer = 25;
      callbacks.onConciergeHeat?.();
    }
    return true;
  };

  const onPlayerFiredShot = (pos: THREE.Vector3) => {
    const shotFloor = map.getFloorIndexAtY(pos.y);
    const floorRooms = map.roomsByFloor[shotFloor] ?? [];
    let roomsStirred = 0;
    for (let i = 0; i < floorRooms.length; i++) {
      const rm = floorRooms[i];
      if (rm.isHomeRoom || rm.occupantCount <= 0) continue;
      const dist = Math.hypot(rm.center.x - pos.x, rm.center.z - pos.z);
      const clearLos = map.collisionWorld.hasLineOfSight3D(rm.center.x, rm.center.y + 1.4, rm.center.z, pos.x, pos.y + 1.4, pos.z);
      const hearDist = clearLos ? 20 : 10.5;
      if (dist <= hearDist) {
        roomsStirred++;
        if (rm.doorState === 'open' || rm.doorState === 'left_open') {
          map.setRoomDoorState(rm.roomNumber, 'closed');
        }
      }
    }
    if (roomsStirred > 0) {
      showBanner(`ВЫСТРЕЛ · В СОСЕДНИХ НОМЕРАХ СТИХЛИ ГОЛОСА (${roomsStirred})`, 2.4);
    }

    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
      if (!n.alive || n.state === 'execution_actor' || Math.abs(n.floor - shotFloor) > 1) continue;
      const dist = Math.hypot(n.x - pos.x, n.z - pos.z);
      if (dist > 18) continue;
      const sees = map.collisionWorld.hasLineOfSight3D(n.x, n.y + 1.5, n.z, pos.x, pos.y + 1.4, pos.z);
      if (sees || dist < 7.5) {
        n.sawPlayerCrime = true;
        if (n.role === 'concierge' || n.role === 'security') {
          conciergeAlertTimer = 24;
          showBanner(n.role === 'concierge' ? 'АДМИНИСТРАТОР ВЫЗВАЛ МИЛИЦИЮ!' : 'ОХРАНА НА ЭТАЖЕ ПОДНЯЛА ТРЕВОГУ!');
          callbacks.onConciergeHeat?.();
          if (conciergeAlive && bodyAttention > 20) dispatchPoliceToFloor(shotFloor);
        } else if ((n.role === 'guest' || n.role === 'maid') && !n.alertedWitness) {
          n.alertedWitness = true;
          n.state = 'witness_flee';
          n.targetFloor = 0;
          witnessAlertTimer = 15;
          speakVoice('R-SH', 'Gunshots! Run downstairs to the Manager!', 'Выстрелы! Бежим вниз к администратору!', 'natural');
        }
      }
    }
  };

  const getNpcRayTargets = (origin: THREE.Vector3, radiusM: number) => {
    npcRayTargetsOut.length = 0;
    const r2 = radiusM * radiusM;
    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
      if (!n.alive || n.state === 'execution_actor' || !isFloorAwake(n.floor)) continue;
      const dx = n.x - origin.x;
      const dz = n.z - origin.z;
      if (dx * dx + dz * dz > r2) continue;
      npcRayTargetsOut.push({
        id: n.id,
        agentId: n.id,
        kind: 'npc',
        bounds: n.rayBox,
      });
    }
    return npcRayTargetsOut;
  };

  const getCarryKind = (): HotelCarryKind => {
    if (carriedBag) return carriedBag.kind;
    if (draggedNpc) return 'drag_body';
    return 'none';
  };

  const isHandsBusy = (): boolean =>
    workActive ||
    carriedBag !== null ||
    draggedNpc !== null ||
    phoneCycleActive ||
    bagZipTimer > 0 ||
    knockWaitTimer > 0 ||
    handoffTimer > 0 ||
    execPhase !== 'none';

  // --- MAIN PER-FRAME UPDATE ---
  let lastSnapshot: HotelHudSnapshot = {
    level: map.level,
    totalFloors: map.storyCount,
    currentFloor: 1,
    awakeFloors: [0, 1, 2],
    homeRoomLabel: map.homeRoom.roomNumber,
    inHomeRoom: true,
    cash,
    supplierDebt,
    rawGrams,
    separatedGrams,
    baggies,
    dealsCompleted,
    dealsTarget,
    phoneRinging: false,
    activeContractLabel: null,
    carryingBody: false,
    bodiesHidden: 0,
    witnessAlert: false,
    conciergeAlert: false,
    workActive: false,
    workStage: 'none',
    workStageLabel: null,
    workProgress01: 0,
    workScaleBalance01: 0.5,
    workPrompt: null,
    roofReady: false,
    promptLabel: null,
    statusBanner: null,
    elevatorFloor: 0,
    inElevator: false,
    carryKind: 'none',
    policeActive: false,
    cityHeat: 0,
    policeInterrogationActive: false,
    executionActive: false,
    takeoverLabel: null,
  };

  const updateExecutionCinematics = (dt: number, elapsed: number): HotelCameraOverride | null => {
    if (execPhase === 'none') return null;
    execTimer += dt;
    const hr = map.homeRoom;

    if (execPhase === 'arrest_escort') {
      const u = THREE.MathUtils.clamp(execTimer / 2.4, 0, 1);
      // Camera escorted through Room 101 doorway into room center
      execCamOverride.posX = THREE.MathUtils.lerp(hr.doorPos.x, hr.center.x, u);
      execCamOverride.posY = hr.center.y + 1.56 + Math.sin(elapsed * 9.5) * 0.035;
      execCamOverride.posZ = THREE.MathUtils.lerp(hr.doorPos.z + 1.8, hr.center.z + 0.6, u);
      execCamOverride.yaw = Math.PI;
      execCamOverride.pitch = -0.14;
      execCamOverride.roll = Math.sin(elapsed * 4.8) * 0.04;
      for (let i = 0; i < execActors.length; i++) {
        const a = execActors[i];
        a.x = execCamOverride.posX + (i === 0 ? -0.95 : 0.95);
        a.y = hr.center.y;
        a.z = execCamOverride.posZ + 0.45;
        a.yaw = Math.PI;
        a.root.position.set(a.x, a.y, a.z);
        a.root.rotation.set(0, a.yaw, 0);
        applyOldHotelHumanPose(a.rig, 'walk', elapsed, 1.8);
      }
      if (u >= 1) {
        execPhase = 'room_inspection';
        execTimer = 0;
        showBanner('ОБЫСК НОМЕРА 101...', 2.6);
      }
      return execCamOverride;
    }

    if (execPhase === 'room_inspection') {
      const u = THREE.MathUtils.clamp(execTimer / 2.6, 0, 1);
      execCamOverride.posX = hr.center.x + 0.6;
      execCamOverride.posY = hr.center.y + 1.48;
      execCamOverride.posZ = hr.center.z + 0.7;
      execCamOverride.yaw = Math.atan2(map.workbenchPos.x - execCamOverride.posX, map.workbenchPos.z - execCamOverride.posZ);
      execCamOverride.pitch = -0.18;
      execCamOverride.roll = 0;
      if (execActors[0]) {
        const a = execActors[0];
        a.x = THREE.MathUtils.lerp(hr.center.x - 0.9, map.workbenchPos.x + 0.5, Math.min(1, u * 1.4));
        a.z = THREE.MathUtils.lerp(hr.center.z + 0.8, map.workbenchPos.z + 0.4, Math.min(1, u * 1.4));
        a.root.position.set(a.x, hr.center.y, a.z);
        applyOldHotelHumanPose(a.rig, u > 0.5 ? 'investigate_body' : 'walk', elapsed, u > 0.5 ? 0 : 1.4);
      }
      if (u >= 1) {
        const verdict = countRoom101Evidence();
        if (!verdict.dirty) {
          clearExecActors();
          execPhase = 'none';
          interrogationCooldown = 30;
          showBanner('НОМЕР 101 ЧИСТ · ВАС ОТПУСТИЛИ', 3.6);
          speakVoice('R-HO', 'Room is clean. You are lucky tonight.', 'В номере чисто. Сегодня тебе повезло.', 'natural');
          return null;
        }
        showBanner(`ВИНОВЕН · ${verdict.reason}`, 3.8);
        execTimer = 0;
        execShotsFired = false;
        if (execOutcome === 'firing_squad') {
          execPhase = 'exec_firing_squad';
          clearExecActors();
          // 3 armed officers lined up facing player in Room 101!
          for (let k = -1; k <= 1; k++) {
            const shooter = spawnHotelNpc(
              'police',
              hr.floor,
              hr.center.x + k * 0.95,
              hr.center.y,
              hr.center.z - 1.55,
              0,
              9900 + k,
              'execution_actor',
            );
            execActors.push(shooter);
          }
          speakVoice('R-HO', 'Found it. Line up. Fire on command.', 'Нашли. К стене. Огонь по команде.', 'natural');
        } else {
          execPhase = 'exec_defenestration';
          clearExecActors();
          // 3 men on Floor 3 open window + 1 waiting man on North street below!
          const dropFloor = Math.min(3, map.storyCount - 1);
          const dropY = dropFloor * HOTEL_FLOOR_H;
          const dropRm =
            (map.roomsByFloor[dropFloor] ?? []).find((r) => r.hasOpenWindow && r.windowPos) ?? map.rooms[0];
          const wx = dropRm.windowPos?.x ?? -12.0;
          const wz = dropRm.windowPos?.z ?? -8.2;
          for (let k = -1; k <= 1; k++) {
            const grabber = spawnHotelNpc(
              'police',
              dropFloor,
              wx + k * 0.8,
              dropY,
              wz + 1.25,
              Math.PI,
              9920 + k,
              'execution_actor',
            );
            execActors.push(grabber);
          }
          const finisher = spawnHotelNpc(
            'police',
            0,
            wx,
            0,
            wz - 4.2,
            0,
            9935,
            'execution_actor',
          );
          execActors.push(finisher);
          speakVoice('R-HO', 'Take him to the third floor window. Throw him out.', 'Тащите к окну на третьем. Сбрасывайте.', 'natural');
        }
      }
      return execCamOverride;
    }

    if (execPhase === 'exec_firing_squad') {
      // Outcome A: 3 armed men aim at camera inside Room 101 -> synchronized volley -> camera falls to floor!
      execCamOverride.posX = hr.center.x;
      execCamOverride.posZ = hr.center.z + 1.35;
      const fallen = execTimer > 1.7;
      const fallU = THREE.MathUtils.clamp((execTimer - 1.7) / 0.55, 0, 1);
      execCamOverride.posY = THREE.MathUtils.lerp(hr.center.y + 1.52, hr.center.y + 0.24, fallU * fallU);
      execCamOverride.yaw = Math.PI;
      execCamOverride.pitch = THREE.MathUtils.lerp(0.02, 0.42, fallU);
      execCamOverride.roll = THREE.MathUtils.lerp(0, 1.28, fallU);

      for (let i = 0; i < execActors.length; i++) {
        applyOldHotelHumanPose(execActors[i].rig, 'aim_weapon', elapsed, 0);
      }
      if (!execShotsFired && execTimer >= 1.65) {
        execShotsFired = true;
        audio.playSharpGunshot(0.36);
        execFlashLight.position.set(hr.center.x, hr.center.y + 1.45, hr.center.z - 0.9);
        execFlashLight.intensity = 18;
      }
      execFlashLight.intensity = Math.max(0, execFlashLight.intensity - dt * 95);

      if (fallen && !execLethalDone && execTimer >= 2.8) {
        execLethalDone = true;
        clearExecActors();
        execPhase = 'none';
        callbacks.onDamagePlayer?.(999);
        return null;
      }
      return execCamOverride;
    }

    if (execPhase === 'exec_defenestration') {
      // Outcome B: 3 men heave camera out open upper window -> 3D tumbling drop -> waiting man shoots you in the face at bottom!
      const dropFloor = Math.min(3, map.storyCount - 1);
      const dropY = dropFloor * HOTEL_FLOOR_H;
      const dropRm =
        (map.roomsByFloor[dropFloor] ?? []).find((r) => r.hasOpenWindow && r.windowPos) ?? map.rooms[0];
      const wx = dropRm.windowPos?.x ?? -12.0;
      const wz = dropRm.windowPos?.z ?? -8.2;

      if (execTimer < 1.3) {
        // 3 men grabbing & heaving player toward open North window
        const u = execTimer / 1.3;
        execCamOverride.posX = wx + Math.sin(elapsed * 16) * 0.08;
        execCamOverride.posY = dropY + 1.55 + Math.sin(u * Math.PI) * 0.25;
        execCamOverride.posZ = THREE.MathUtils.lerp(wz + 1.5, wz - 0.35, u);
        execCamOverride.yaw = Math.PI + Math.sin(u * Math.PI) * 0.35;
        execCamOverride.pitch = THREE.MathUtils.lerp(0.05, -0.55, u);
        execCamOverride.roll = Math.sin(elapsed * 12) * 0.16;
        for (let i = 0; i < 3 && i < execActors.length; i++) {
          applyOldHotelHumanPose(execActors[i].rig, 'grab_throw', elapsed, 0);
        }
      } else if (execTimer < 2.65) {
        // Real 3D tumbling drop down the concrete facade to the wet street!
        const u = THREE.MathUtils.clamp((execTimer - 1.3) / 1.35, 0, 1);
        const yFall = THREE.MathUtils.lerp(dropY + 1.4, 0.28, u * u);
        execCamOverride.posX = wx;
        execCamOverride.posY = yFall;
        execCamOverride.posZ = THREE.MathUtils.lerp(wz - 0.35, wz - 3.0, u);
        execCamOverride.yaw = Math.PI + u * 2.2;
        execCamOverride.pitch = THREE.MathUtils.lerp(-0.55, 1.15, u);
        execCamOverride.roll = u * 1.45;
      } else {
        // Lying on wet asphalt looking straight up as the waiting man steps over & shoots you in the face!
        const u = THREE.MathUtils.clamp((execTimer - 2.65) / 1.45, 0, 1);
        execCamOverride.posX = wx;
        execCamOverride.posY = 0.26;
        execCamOverride.posZ = wz - 3.0;
        execCamOverride.yaw = 0;
        execCamOverride.pitch = 1.18;
        execCamOverride.roll = 0.22;
        const finisher = execActors[3];
        if (finisher) {
          finisher.x = wx;
          finisher.y = 0;
          finisher.z = THREE.MathUtils.lerp(wz - 4.4, wz - 3.45, Math.min(1, u * 1.6));
          finisher.yaw = 0;
          finisher.root.position.set(finisher.x, 0, finisher.z);
          finisher.root.rotation.set(0, 0, 0);
          applyOldHotelHumanPose(finisher.rig, u > 0.45 ? 'aim_weapon' : 'walk', elapsed, u > 0.45 ? 0 : 1.5);
        }
        if (!execShotsFired && execTimer >= 3.65) {
          execShotsFired = true;
          audio.playSharpGunshot(0.4);
          execFlashLight.position.set(wx, 0.85, wz - 3.15);
          execFlashLight.intensity = 22;
        }
        execFlashLight.intensity = Math.max(0, execFlashLight.intensity - dt * 110);
        if (!execLethalDone && execTimer >= 4.25) {
          execLethalDone = true;
          clearExecActors();
          execPhase = 'none';
          callbacks.onDamagePlayer?.(999);
          return null;
        }
      }
      return execCamOverride;
    }

    return execCamOverride;
  };

  const update = (
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    playerYaw: number,
    playerSpeedMps: number,
    workActionHeld: boolean,
    playerWeaponDrawn = false,
  ): HotelUpdateResult => {
    const clampedDt = Math.min(dt, 0.05);

    // 0. Step Working Doors, Elevator Cab, and Animated 4-Sided Street Traffic
    map.updateDoors(clampedDt);
    map.updateTraffic(clampedDt, elapsed);
    const elevStep = map.stepElevator(clampedDt);
    playerInElevatorCab = map.isPointInElevatorCab(playerPos.x, playerPos.y, playerPos.z);
    if (elevStep.bellRang) {
      audio.playElevatorBell();
      for (let i = 0; i < npcs.length; i++) {
        const n = npcs[i];
        if (!n.alive || n.floor !== elevStep.currentFloor) continue;
        const dist = Math.hypot(n.x - map.elevator.cabCenter.x, n.z - map.elevator.cabCenter.z);
        if (dist < 14) {
          n.yaw = Math.atan2(map.elevator.cabCenter.x - n.x, map.elevator.cabCenter.z - n.z);
        }
      }
    }

    // 0b. Animated Arrest / Room 101 Inspection / Full 3D Execution override
    const camOverride = updateExecutionCinematics(clampedDt, elapsed);

    // 1. Floor Streaming: wake & populate currentFloor - 1, currentFloor, AND currentFloor + 1!
    const nextFloor = map.getFloorIndexAtY(playerPos.y);
    if (nextFloor !== currentFloor) {
      currentFloor = nextFloor;
      awakeFloors = map.setActiveFloor(currentFloor);
      if (currentFloor - 1 >= 0) populateFloorOnArrival(currentFloor - 1);
      populateFloorOnArrival(currentFloor);
      if (currentFloor + 1 <= map.storyCount) populateFloorOnArrival(currentFloor + 1);
    }

    if (bannerTimer > 0) {
      bannerTimer = Math.max(0, bannerTimer - clampedDt);
      if (bannerTimer === 0) bannerText = null;
    }
    if (witnessAlertTimer > 0) witnessAlertTimer = Math.max(0, witnessAlertTimer - clampedDt);
    if (conciergeAlertTimer > 0) conciergeAlertTimer = Math.max(0, conciergeAlertTimer - clampedDt);
    if (weaponSightCooldown > 0) weaponSightCooldown = Math.max(0, weaponSightCooldown - clampedDt);
    if (interrogationCooldown > 0) interrogationCooldown = Math.max(0, interrogationCooldown - clampedDt);
    if (highwaySniperCooldown > 0) highwaySniperCooldown = Math.max(0, highwaySniperCooldown - clampedDt);

    // 1b. Section 9: Restricted Highway Perimeter -> Police snipers shoot on sight (zero warning!)
    if (execPhase === 'none') {
      const hb = map.highwayBounds;
      if (
        playerPos.x < hb.minX ||
        playerPos.x > hb.maxX ||
        playerPos.z < hb.minZ ||
        playerPos.z > hb.maxZ
      ) {
        if (highwaySniperCooldown <= 0) {
          highwaySniperCooldown = 1.15;
          audio.playSharpGunshot(0.35);
          showBanner('ЗАПРЕТНАЯ ЗОНА ТРАССЫ · СНАЙПЕР ГАИ ОТКРЫЛ ОГОНЬ!', 2.5);
          callbacks.onDamagePlayer?.(55);
        }
      }
    }

    // 1c. Section 9: South River Karma Timer -> surfaces & triggers heavy Police surveillance
    if (riverKarmaTimer > 0) {
      riverKarmaTimer = Math.max(0, riverKarmaTimer - clampedDt);
      if (riverKarmaTimer === 0) {
        riverKarmaTimer = -1;
        cityHeat = Math.min(100, cityHeat + 35);
        showBanner('РЕКА ВЫНЕСЛА ТЕЛО · УСИЛЕННОЕ НАБЛЮДЕНИЕ МИЛИЦИИ!', 4.2);
        dispatchPoliceToFloor(1, 3);
      }
    }

    // 1d. Section 9: Dumpster maid discovery check
    if (bodiesInDumpster > 0 && conciergeAlive) {
      maidDumpsterTimer -= clampedDt;
      if (maidDumpsterTimer <= 0) {
        maidDumpsterTimer = 40;
        bodiesInDumpster = 0;
        bodyAttention += 35;
        conciergeAlertTimer = 25;
        showBanner('ГОРНИЧНАЯ НАШЛА ТЕЛО В МУСОРНОМ БАКЕ И СООБЩИЛА АДМИНИСТРАТОРУ!', 4.2);
        dispatchPoliceToFloor(0, 2);
      }
    }

    // 1e. Section 8: Check if player entered a SNATCH ambush room!
    if (
      activeContract &&
      activeContract.accepted &&
      activeContract.isSnatch &&
      activeContract.knockedAndInvited &&
      !activeContract.snatchTriggered
    ) {
      const rm = map.rooms.find((r) => r.roomNumber === activeContract!.roomNumber);
      if (rm && currentFloor === rm.floor && Math.hypot(playerPos.x - rm.center.x, playerPos.z - rm.center.z) < 2.6) {
        triggerSnatchAmbush(rm);
      }
    }

    // 2. Body-Bag Zip-Up completion
    if (bagZipTimer > 0) {
      bagZipTimer = Math.max(0, bagZipTimer - clampedDt);
      if (bagZipTimer === 0 && pendingZipTarget) {
        const tgt = pendingZipTarget;
        pendingZipTarget = null;
        if (tgt.source === 'zombie') {
          callbacks.getZombies().removeCorpse?.(tgt.id);
        } else if (tgt.source === 'shooter') {
          callbacks.getEnemyShooters().removeCorpse(tgt.id);
        } else {
          const idx = npcs.findIndex((n) => n.id === tgt.id);
          if (idx >= 0) {
            root.remove(npcs[idx].root);
            npcs[idx].rig.dispose();
            npcs.splice(idx, 1);
          }
        }
        const bag = spawnLooseBagAt('body_bag', tgt.x, tgt.y, tgt.z, map.getFloorIndexAtY(tgt.y));
        carriedBag = bag;
        bag.carried = true;
        bag.group.visible = false;
        showBanner('МЕШОК НА ПЛЕЧЕ · ШКАФ / ОКНО / БАК / КОСТЁР / РЕКА · [G] БРОСИТЬ');
      }
    }

    // 2b. Unskippable Knuckle-Knock + THE WAIT completion
    let knockProgress01 = 0;
    if (knockWaitTimer > 0) {
      knockWaitTimer = Math.max(0, knockWaitTimer - clampedDt);
      knockProgress01 = THREE.MathUtils.clamp(1 - knockWaitTimer / KNOCK_WAIT_DURATION, 0, 1);
      if (knockWaitTimer === 0 && pendingKnockRoom) {
        const rm = pendingKnockRoom;
        pendingKnockRoom = null;
        completeKnockWait(rm);
      }
    }

    // 2c. Supplier OUTSIDE meet timers (Lotty, Nov 30): 10s ETA to the
    // front entrance, then a 40s window to grab the sack before he leaves.
    if (handoffTimer > 0) handoffTimer = Math.max(0, handoffTimer - clampedDt);
    if (supplierEtaTimer > 0) {
      supplierEtaTimer -= clampedDt;
      if (supplierEtaTimer <= 0) {
        supplierEtaTimer = 0;
        supplierNpc = spawnSupplierOutside();
        supplierWindowTimer = SUPPLIER_WINDOW_SECONDS;
        showBanner('ПОСТАВЩИК У ВХОДА · 40 СЕК ЧТОБЫ ЗАБРАТЬ МЕШОК', 3.4);
        speakVoice(
          'C1B',
          'I am outside. Forty seconds. Move.',
          'Я снаружи. Сорок секунд. Двигайся.',
          'telecom',
        );
      }
    } else if (supplierWindowTimer > 0) {
      supplierWindowTimer -= clampedDt;
      if (supplierWindowTimer <= 0) {
        supplierWindowTimer = 0;
        if (supplierNpc && supplierNpc.alive && supplierNpc.state !== 'depart') {
          supplierNpc.state = 'depart';
          supplierNpc.departTimer = 0;
          showBanner('ПОСТАВЩИК УШЁЛ · ОКНО ЗАКРЫТО · ПОЗВОНИ ЕЩЁ РАЗ', 3.2);
        }
        if (supplierNpc && !supplierNpc.alive) supplierNpc = null;
        resupplyInFlight = false;
      }
    }
    if (supplierNpc && !supplierNpc.alive) {
      // He got killed at the kerb — the deal is off, the window is gone.
      supplierNpc = null;
      supplierWindowTimer = 0;
      supplierEtaTimer = 0;
      resupplyInFlight = false;
    }

    // 3. Defect #5: Full 4-Beat Phone Cycle Timer (ALWAYS completes cleanly, never sticks!)
    let phoneBeat: HotelPhoneBeat = 'none';
    let phoneProgress01 = 0;
    if (phoneCycleActive) {
      phoneCycleTimer += clampedDt;
      phoneProgress01 = THREE.MathUtils.clamp(phoneCycleTimer / PHONE_CYCLE_DURATION, 0, 1);
      if (phoneProgress01 < 0.18) phoneBeat = 'grip';
      else if (phoneProgress01 < 0.38) phoneBeat = 'lift_to_ear';
      else if (phoneProgress01 < 0.82) phoneBeat = 'talk';
      else phoneBeat = 'hangup_release';
      if (phoneCycleTimer >= PHONE_CYCLE_DURATION) {
        phoneCycleActive = false;
        phoneCycleTimer = 0;
        phoneBeat = 'none';
        phoneProgress01 = 0;
        audio.playSoftClick(420, 0.06, 0.08);
      }
    }

    // 4. Working Room Phones: periodic quiet Soviet bell rings
    if (!phoneRinging && !activeContract && dealsCompleted < dealsTarget && execPhase === 'none') {
      nextPhoneRingTimer -= clampedDt;
      if (nextPhoneRingTimer <= 0) {
        triggerPhoneRingNow();
      }
    }
    if (phoneRinging) {
      const distHomePhone = Math.hypot(
        playerPos.x - map.homeRoom.phonePos.x,
        playerPos.y - map.homeRoom.phonePos.y,
        playerPos.z - map.homeRoom.phonePos.z,
      );
      audio.playPhoneRing(distHomePhone);
    }
    if (map.homeRoom.phoneLedMesh) {
      const ledMat = map.homeRoom.phoneLedMesh.material as THREE.MeshBasicMaterial;
      const blink = phoneRinging && Math.sin(elapsed * 10) > 0;
      ledMat.color.setHex(blink ? 0xef4444 : 0x3f1212);
    }

    // 5. Closet Door Swing animation
    if (closetDoorAnimRoom && closetDoorAnimRoom.closetDoorPivot) {
      closetDoorAnimT = Math.max(0, closetDoorAnimT - clampedDt * 1.4);
      closetDoorAnimRoom.closetDoorPivot.rotation.y = Math.sin(closetDoorAnimT * Math.PI) * 1.35;
      if (closetDoorAnimT === 0) closetDoorAnimRoom = null;
    }

    // 6. Dragged dead body positioning
    if (draggedNpc) {
      const fwdX = -Math.sin(playerYaw);
      const fwdZ = -Math.cos(playerYaw);
      draggedNpc.x = playerPos.x + fwdX * 0.95;
      draggedNpc.y = playerPos.y;
      draggedNpc.z = playerPos.z + fwdZ * 0.95;
      draggedNpc.floor = currentFloor;
      draggedNpc.root.visible = true;
      draggedNpc.root.position.set(draggedNpc.x, draggedNpc.y, draggedNpc.z);
      draggedNpc.root.rotation.set(0, playerYaw + Math.PI, 0);
      applyOldHotelHumanPose(draggedNpc.rig, 'dragged_by_wrists', elapsed, playerSpeedMps);
    }

    // 7. Hands-On Work & Hands Engine Foreground Rig Animation
    workActionPulse01 = Math.max(0, workActionPulse01 - clampedDt * 3.8);
    if (workActive && workActionHeld) {
      advanceWorkStep(clampedDt * 0.48);
    }
    workRig.update(clampedDt, elapsed, {
      workActive: workActive && execPhase === 'none',
      stage: workStage,
      progress01: workProgress01,
      scaleBalance01: workScaleBalance01,
      actionPulse01: workActionPulse01,
      rawGrams,
      separatedGrams,
      baggiesCount: baggies,
      carryKind: execPhase === 'none' ? getCarryKind() : 'none',
      bagZipProgress01: bagZipTimer > 0 ? 1 - bagZipTimer / BAG_ZIP_DURATION : 0,
      phoneBeat,
      phoneProgress01,
      knockProgress01,
      handoffProgress01: handoffTimer > 0 ? 1 - handoffTimer / HANDOFF_DURATION : 0,
      handoffMode,
      walkSpeed01: THREE.MathUtils.clamp(playerSpeedMps / 6.0, 0, 1),
    });

    // 8. Check left-out bodies & street piles accumulating attention -> Police Questioning
    let exposedBodyFloor = -1;
    for (let i = 0; i < looseBags.length; i++) {
      const b = looseBags[i];
      if (b.active && b.kind === 'body_bag' && !b.hiddenInCloset && !b.inDumpster && !b.carried) {
        bodyAttention += clampedDt * (b.onStreetPile ? 3.4 : 2.4);
        exposedBodyFloor = b.floor;
      }
    }
    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
      if (!n.alive && n !== draggedNpc) {
        bodyAttention += clampedDt * 3.2;
        exposedBodyFloor = n.floor;
      }
    }
    if (bodyAttention >= 45 && !policeDispatched && exposedBodyFloor >= 0 && conciergeAlive) {
      dispatchPoliceToFloor(exposedBodyFloor);
    }

    // 9. Update Hotel NPCs (OUR fabric cast with real stair traversal!)
    const carryingSuspicious = (carriedBag !== null && carriedBag.kind === 'body_bag') || draggedNpc !== null;
    const weaponVisibleToNpcs = playerWeaponDrawn && !isHandsBusy();

    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
      if (n === draggedNpc || n.state === 'execution_actor') continue;
      const awake =
        isFloorAwake(n.floor) ||
        n.role === 'buyer' ||
        n.role === 'supplier' ||
        n.role === 'police' ||
        n.state === 'witness_flee';
      n.root.visible = awake;
      if (!awake) continue;
      if (!n.alive) {
        applyOldHotelHumanPose(n.rig, 'dead_floor', elapsed, 0);
        continue;
      }

      let speed = 0;
      let pose: HotelCastPoseState = 'idle';

      // DEPART (Lotty, Nov 30): after ANY transaction the other party walks
      // away — the handoff beat plays first (he stands and faces you), then
      // stairs down, then out of the hotel and gone from the world.
      if (n.state === 'depart') {
        if ((n.departTimer ?? 0) > 0) {
          n.departTimer = (n.departTimer ?? 0) - clampedDt;
          n.yaw = Math.atan2(playerPos.x - n.x, playerPos.z - n.z);
          pose = 'idle';
        } else if (n.floor > 0) {
          const st = stepNpcStairTraversal(n, 0, 2.6, clampedDt, map);
          speed = st.speed;
          pose = st.pose;
        } else {
          const exitX = n.role === 'supplier' ? 10.5 : map.lobbyEntrancePos.x;
          const exitZ = n.role === 'supplier' ? 17.5 : map.lobbyEntrancePos.z + 2.6;
          const dx = exitX - n.x;
          const dz = exitZ - n.z;
          const d = Math.hypot(dx, dz);
          if (d > 0.7) {
            n.x += (dx / d) * 2.6 * clampedDt;
            n.z += (dz / d) * 2.6 * clampedDt;
            n.yaw = Math.atan2(dx, dz);
            speed = 2.6;
            pose = 'walk';
          } else {
            root.remove(n.root);
            n.rig.dispose();
            if (supplierNpc === n) supplierNpc = null;
            npcs.splice(i, 1);
            i--;
            continue;
          }
        }
        resolveNpcWalls(n);
        n.root.position.set(n.x, n.y, n.z);
        n.root.rotation.set(0, n.yaw, 0);
        n.rayBox.min.set(n.x - 0.36, n.y, n.z - 0.36);
        n.rayBox.max.set(n.x + 0.36, n.y + 1.76, n.z + 0.36);
        applyOldHotelHumanPose(n.rig, pose, elapsed, speed);
        continue;
      }

      if (n.role === 'concierge') {
        const dx = playerPos.x - n.x;
        const dz = playerPos.z - n.z;
        const dist = Math.hypot(dx, dz);
        if (currentFloor === 0 && dist < 16.5) {
          const seesPlayer = map.collisionWorld.hasLineOfSight3D(
            n.x,
            n.y + 1.55,
            n.z,
            playerPos.x,
            playerPos.y + 1.4,
            playerPos.z,
          );
          if (seesPlayer) {
            n.yaw = Math.atan2(dx, dz);
            if (carryingSuspicious && conciergeAlertTimer <= 0) {
              conciergeAlertTimer = 25;
              n.sawPlayerCrime = true;
              showBanner('АДМИНИСТРАТОР УВИДЕЛ ТЕЛО В ХОЛЛЕ!');
              speakVoice('R-HO', 'Security to the lobby! He is carrying a body!', 'Охрана в холл! Он тащит тело!', 'natural');
              callbacks.onConciergeHeat?.();
              dispatchPoliceToFloor(0);
            } else if (weaponVisibleToNpcs && weaponSightCooldown <= 0 && dist < 13) {
              weaponSightCooldown = 14;
              conciergeAlertTimer = Math.max(conciergeAlertTimer, 12);
              n.sawPlayerCrime = true;
              showBanner('АДМИНИСТРАТОР: «ГРАЖДАНИН, УБЕРИТЕ ОРУЖИЕ!»');
              speakVoice(
                'R-HO',
                'Excuse me, citizen — put that weapon away inside the hotel!',
                'Гражданин, уберите оружие в здании гостиницы!',
                'natural',
              );
              const f1Rooms = map.roomsByFloor[1] ?? [];
              for (let r = 0; r < f1Rooms.length; r++) {
                if (!f1Rooms[r].isHomeRoom && f1Rooms[r].doorState === 'open') {
                  map.setRoomDoorState(f1Rooms[r].roomNumber, 'closed');
                }
              }
            }
          }
        }
      } else if (n.state === 'travel_to_room' && n.targetRoom) {
        // Defect #14: Real NPC Stairwell Locomotion (no floating through slabs!)
        const moveSpd = n.role === 'police' ? 2.4 : 2.6;
        const goalFloor = n.targetRoom.floor;
        const stStep = stepNpcStairTraversal(n, goalFloor, moveSpd, clampedDt, map);
        if (!stStep.arrivedFloor) {
          speed = stStep.speed;
          pose = stStep.pose;
        } else {
          const dx = n.targetX - n.x;
          const dz = n.targetZ - n.z;
          const d = Math.hypot(dx, dz);
          if (d > 0.55) {
            n.x += (dx / d) * moveSpd * clampedDt;
            n.z += (dz / d) * moveSpd * clampedDt;
            n.yaw = Math.atan2(dx, dz);
            speed = moveSpd;
            pose = 'walk';
          } else if (n.role === 'police') {
            n.state = 'questioning';
            n.questionTimer = 5.0;
            pose = 'questioning';
          } else {
            n.state = 'waiting_deal';
            showBanner(
              n.role === 'supplier'
                ? `КУРЬЕР ПРИБЫЛ К НОМЕРУ ${n.targetRoom.roomNumber}`
                : `ПОКУПАТЕЛЬ В НОМЕРЕ ${n.targetRoom.roomNumber} · ПОСТУЧИ`,
            );
          }
        }
      } else if (n.state === 'questioning') {
        pose = 'questioning';
        n.questionTimer -= clampedDt;

        // Check if Police officer confronts player on-foot (Section 10!)
        if (
          n.role === 'police' &&
          execPhase === 'none' &&
          !policeInterrogationActive &&
          interrogationCooldown <= 0 &&
          n.floor === currentFloor
        ) {
          const dP = Math.hypot(playerPos.x - n.x, playerPos.z - n.z);
          if (
            dP < 3.6 &&
            map.collisionWorld.hasLineOfSight3D(n.x, n.y + 1.5, n.z, playerPos.x, playerPos.y + 1.4, playerPos.z)
          ) {
            policeInterrogationActive = true;
            interrogatingOfficer = n;
            n.yaw = Math.atan2(playerPos.x - n.x, playerPos.z - n.z);
            showBanner('МИЛИЦИЯ · СТОЙ! ПРЕДЪЯВИ ДОКУМЕНТЫ ([E] ПОДЧИНИТЬСЯ / [R] ОТКАЗАТЬСЯ)', 4.5);
            speakVoice('R-HO', 'Stop right there, citizen. Cooperate or face arrest.', 'Стоять, гражданин! Подчинитесь проверке.', 'natural');
          }
        }

        // Question nearby witnesses on this floor
        for (let w = 0; w < npcs.length; w++) {
          const wit = npcs[w];
          if (!wit.alive || wit.role === 'police' || wit.floor !== n.floor || wit.questioned) continue;
          if (Math.hypot(wit.x - n.x, wit.z - n.z) < 6.5) {
            n.yaw = Math.atan2(wit.x - n.x, wit.z - n.z);
            wit.yaw = Math.atan2(n.x - wit.x, n.z - wit.z);
            if (n.questionTimer <= 0) {
              wit.questioned = true;
              n.questionTimer = 5.0;
              if (wit.sawPlayerCrime) {
                conciergeAlertTimer = 30;
                cityHeat = Math.min(100, cityHeat + 20);
                playerIdentifiedByFace = true;
                showBanner('СВИДЕТЕЛЬ ОПОЗНАЛ ТЕБЯ МИЛИЦИИ!', 3.6);
                callbacks.onConciergeHeat?.();
              } else {
                showBanner(`МИЛИЦИЯ ОПРАШИВАЕТ ПОСТОЯЛЬЦЕВ (ЭТАЖ ${n.floor})`, 2.4);
              }
            }
            break;
          }
        }
        if (n.questionTimer <= -2.0 && !policeInterrogationActive) {
          n.questionTimer = 4.5;
          n.targetX = THREE.MathUtils.clamp(n.x + (n.x > 0 ? -7.0 : 7.0), -14, 14);
          n.state = 'patrol';
        }
      } else if (n.state === 'investigate_body') {
        const dx = n.targetX - n.x;
        const dz = n.targetZ - n.z;
        const d = Math.hypot(dx, dz);
        if (d > 1.05) {
          const spd = 1.45;
          n.x += (dx / d) * spd * clampedDt;
          n.z += (dz / d) * spd * clampedDt;
          n.yaw = Math.atan2(dx, dz);
          speed = spd;
          pose = 'walk';
        } else {
          pose = 'investigate_body';
          n.investigateTimer -= clampedDt;
          if (n.investigateTimer <= 0) {
            n.alertedWitness = true;
            n.sawPlayerCrime = true;
            n.state = 'witness_flee';
            n.targetFloor = 0;
            witnessAlertTimer = 16;
            bodyAttention += 25;
            showBanner('ПОСТОЯЛЕЦ НАШЁЛ ТЕЛО И БЕЖИТ ВНИЗ К АДМИНИСТРАТОРУ!', 3.0);
            speakVoice('R-SH', 'My god, someone is dead here! Run to the lobby!', 'Боже, здесь труп! Вниз к администратору!', 'natural');
          }
        }
      } else if (n.state === 'knock_answer') {
        pose = 'knock_answer';
        n.yaw = Math.atan2(playerPos.x - n.x, playerPos.z - n.z);
        n.idleTimer -= clampedDt;
        if (weaponVisibleToNpcs || carryingSuspicious) {
          n.alertedWitness = true;
          n.sawPlayerCrime = true;
          n.state = 'witness_flee';
          n.targetFloor = 0;
          witnessAlertTimer = 14;
          showBanner('ПОСТОЯЛЕЦ УВИДЕЛ ОРУЖИЕ В ДВЕРЯХ И БЕЖИТ ВНИЗ!');
        } else if (n.idleTimer <= 0) {
          n.state = 'room_idle';
        }
      } else if (n.state === 'witness_flee') {
        // Section 8 + Defect #14: Fleeing witness runs DOWNSTAIRS via real stairs to the Lobby Manager!
        const fleeSpd = 3.2;
        if (n.floor > 0) {
          const st = stepNpcStairTraversal(n, 0, fleeSpd, clampedDt, map);
          speed = st.speed;
          pose = st.pose === 'stair_walk' ? 'stair_walk' : 'flee';
        } else {
          const dx = map.conciergePos.x - n.x;
          const dz = map.conciergePos.z + 2.0 - n.z;
          const d = Math.hypot(dx, dz);
          if (d > 1.8) {
            n.x += (dx / d) * fleeSpd * clampedDt;
            n.z += (dz / d) * fleeSpd * clampedDt;
            n.yaw = Math.atan2(dx, dz);
            speed = fleeSpd;
            pose = 'flee';
          } else if (!n.reported) {
            n.reported = true;
            if (conciergeAlive) {
              conciergeAlertTimer = 25;
              bodyAttention += 25;
              showBanner('СВИДЕТЕЛЬ ДОБЕЖАЛ ДО АДМИНИСТРАТОРА · ВЫЗВАНА МИЛИЦИЯ');
              callbacks.onConciergeHeat?.();
              dispatchPoliceToFloor(currentFloor);
            } else {
              showBanner('СВИДЕТЕЛЬ В ХОЛЛЕ · НО АДМИНИСТРАТОР УЖЕ МЁРТВ');
            }
          }
        }
      } else if (n.state === 'drifter_report') {
        // Section 9: Street drifter who witnessed Fire Pit sprints away toward Highway sentry!
        const tx = -38;
        const tz = -18;
        const dx = tx - n.x;
        const dz = tz - n.z;
        const d = Math.hypot(dx, dz);
        if (d > 2.0) {
          const spd = 3.6;
          n.x += (dx / d) * spd * clampedDt;
          n.z += (dz / d) * spd * clampedDt;
          n.yaw = Math.atan2(dx, dz);
          speed = spd;
          pose = 'flee';
        } else if (!n.reported) {
          n.reported = true;
          playerIdentifiedByFace = true;
          cityHeat = Math.min(100, cityHeat + 30);
          showBanner('БРОДЯГА СДАЛ ТВОЁ ЛИЦО МИЛИЦИИ!', 3.8);
          dispatchPoliceToFloor(currentFloor, 2);
        }
      } else if (n.state === 'seated' || n.state === 'room_idle') {
        // Defect #8: Living guests inside their rooms! React if player enters with weapon/body!
        pose = n.state === 'seated' ? 'seated' : 'room_idle';
        if (n.floor === currentFloor) {
          const distP = Math.hypot(playerPos.x - n.x, playerPos.z - n.z);
          if (
            distP < 6.5 &&
            (weaponVisibleToNpcs || carryingSuspicious) &&
            map.collisionWorld.hasLineOfSight3D(n.x, n.y + 1.35, n.z, playerPos.x, playerPos.y + 1.35, playerPos.z)
          ) {
            n.alertedWitness = true;
            n.sawPlayerCrime = true;
            n.state = 'witness_flee';
            n.targetFloor = 0;
            witnessAlertTimer = 14;
            showBanner('ЖИЛЕЦ В НОМЕРЕ УВИДЕЛ ОРУЖИЕ И БЕЖИТ ВНИЗ!');
          }
        }
      } else if (
        n.role === 'guest' ||
        n.role === 'maid' ||
        n.role === 'security' ||
        n.role === 'police' ||
        n.role === 'drifter'
      ) {
        // Patrol corridor / stairwell landings / exterior streets + Honest 3D LOS checks!
        n.idleTimer -= clampedDt;
        if (n.idleTimer <= 0) {
          n.idleTimer = 3.5 + (n.floor % 3) * 1.2;
          if (n.role === 'drifter') {
            n.targetX = map.firePitPos.x + (n.targetX < map.firePitPos.x ? 2.5 : -2.5);
            n.targetZ = map.firePitPos.z + (n.targetZ < map.firePitPos.z ? 6.5 : -3.5);
          } else if (n.role === 'security' || n.role === 'maid') {
            n.targetX = n.homeX;
            n.targetZ = THREE.MathUtils.clamp(n.homeZ + (n.targetZ > 0 ? -4.5 : 4.5), -5.0, 5.0);
          } else {
            n.targetX = THREE.MathUtils.clamp(n.homeX + (n.targetX > n.homeX ? -4.5 : 4.5), -15.5, 15.5);
            n.targetZ = n.homeZ;
          }
        }
        const dx = n.targetX - n.x;
        const dz = n.targetZ - n.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.35) {
          const walkSpd = n.role === 'security' || n.role === 'police' ? 1.45 : 1.15;
          n.x += (dx / d) * walkSpd * clampedDt;
          n.z += (dz / d) * walkSpd * clampedDt;
          n.yaw = Math.atan2(dx, dz);
          speed = walkSpd;
          pose = 'walk';
        }

        // Police patrol can initiate on-foot interrogation if walking up to player
        if (
          n.role === 'police' &&
          execPhase === 'none' &&
          !policeInterrogationActive &&
          interrogationCooldown <= 0 &&
          n.floor === currentFloor &&
          Math.hypot(playerPos.x - n.x, playerPos.z - n.z) < 3.4 &&
          map.collisionWorld.hasLineOfSight3D(n.x, n.y + 1.5, n.z, playerPos.x, playerPos.y + 1.4, playerPos.z)
        ) {
          policeInterrogationActive = true;
          interrogatingOfficer = n;
          n.state = 'questioning';
          n.yaw = Math.atan2(playerPos.x - n.x, playerPos.z - n.z);
          showBanner('МИЛИЦИЯ · СТОЙ! ПРЕДЪЯВИ ДОКУМЕНТЫ ([E] ПОДЧИНИТЬСЯ / [R] ОТКАЗАТЬСЯ)', 4.5);
        }

        // Honest 3D LOS check against player carrying body OR drawn weapon!
        if (n.floor === currentFloor) {
          const distP = Math.hypot(playerPos.x - n.x, playerPos.z - n.z);
          if (distP < 14) {
            const seesP = map.collisionWorld.hasLineOfSight3D(
              n.x,
              n.y + 1.5,
              n.z,
              playerPos.x,
              playerPos.y + 1.35,
              playerPos.z,
            );
            if (seesP) {
              if (carryingSuspicious) {
                n.alertedWitness = true;
                n.sawPlayerCrime = true;
                n.state = n.role === 'drifter' ? 'drifter_report' : 'witness_flee';
                n.targetFloor = 0;
                witnessAlertTimer = 15;
                showBanner(
                  n.role === 'security'
                    ? 'ОХРАНА НА ЛЕСТНИЦЕ УВИДЕЛА ТЕЛО!'
                    : 'СВИДЕТЕЛЬ УВИДЕЛ ТЕЛО И БЕЖИТ ВНИЗ!',
                );
              } else if (weaponVisibleToNpcs && weaponSightCooldown <= 0 && distP < 11) {
                weaponSightCooldown = 12;
                n.sawPlayerCrime = true;
                if (n.role === 'security' || n.role === 'police') {
                  conciergeAlertTimer = 20;
                  showBanner('ОХРАНА: «СТОЙ! БРОСЬ ОРУЖИЕ!»');
                  callbacks.onConciergeHeat?.();
                } else {
                  n.alertedWitness = true;
                  n.state = n.role === 'drifter' ? 'drifter_report' : 'witness_flee';
                  n.targetFloor = 0;
                  witnessAlertTimer = 12;
                  showBanner('ПОСТОЯЛЕЦ УВИДЕЛ ОРУЖИЕ И БЕЖИТ ВНИЗ!');
                }
              }
            }
          }
        }

        // Honest 3D LOS check for dropped bodies -> 3.0s INVESTIGATE BEAT!
        if (n.state === 'patrol' || n.state === 'idle') {
          let spottedX = 0;
          let spottedZ = 0;
          let foundBody = false;
          for (let b = 0; b < looseBags.length; b++) {
            const bag = looseBags[b];
            if (
              !bag.active ||
              bag.kind !== 'body_bag' ||
              bag.hiddenInCloset ||
              bag.inDumpster ||
              bag.carried ||
              bag.floor !== n.floor
            ) {
              continue;
            }
            if (
              Math.hypot(bag.x - n.x, bag.z - n.z) < 12 &&
              map.collisionWorld.hasLineOfSight3D(n.x, n.y + 1.5, n.z, bag.x, bag.y + 0.35, bag.z)
            ) {
              spottedX = bag.x;
              spottedZ = bag.z;
              foundBody = true;
              break;
            }
          }
          if (!foundBody) {
            for (let k = 0; k < npcs.length; k++) {
              const dead = npcs[k];
              if (dead.alive || dead === draggedNpc || dead.floor !== n.floor) continue;
              if (
                Math.hypot(dead.x - n.x, dead.z - n.z) < 12 &&
                map.collisionWorld.hasLineOfSight3D(n.x, n.y + 1.5, n.z, dead.x, dead.y + 0.3, dead.z)
              ) {
                spottedX = dead.x;
                spottedZ = dead.z;
                foundBody = true;
                break;
              }
            }
          }
          if (foundBody) {
            n.state = 'investigate_body';
            n.targetX = spottedX;
            n.targetZ = spottedZ;
            n.investigateTimer = 3.0;
            showBanner('КТО-ТО ПОДОШЁЛ ОСМОТРЕТЬ ТЕЛО...', 2.2);
          }
        }
      }

      // Apply transform, raycast bounds & organic weighted procedural fabric animation!
      // Wall resolution first (Lotty, Nov 30): nobody clips through walls.
      if (n !== draggedNpc) resolveNpcWalls(n);
      n.root.position.set(n.x, n.y, n.z);
      n.root.rotation.set(0, n.yaw, 0);
      n.rayBox.min.set(n.x - 0.36, n.y, n.z - 0.36);
      n.rayBox.max.set(n.x + 0.36, n.y + 1.76, n.z + 0.36);
      applyOldHotelHumanPose(n.rig, pose, elapsed, speed);
    }

    // 10. Rotate rooftop Red Star & pulse beacon light
    if (map.redStarMesh) {
      map.redStarMesh.rotation.y = elapsed * 0.45;
    }
    if (map.roofBeaconLight && isFloorAwake(map.storyCount)) {
      map.roofBeaconLight.intensity = 2.0 + Math.sin(elapsed * 3.2) * 0.85;
    }

    // 11. Evaluate context prompt & publish clean Numbers-Guide HUD snapshot (ZERO waypoints/pins!)
    evaluateInteraction(playerPos, playerYaw);

    const inHomeRoom =
      currentFloor === map.homeRoom.floor &&
      Math.hypot(playerPos.x - map.homeRoom.center.x, playerPos.z - map.homeRoom.center.z) < 4.0;

    const workStageLabel =
      workStage === 'weigh'
        ? 'ОТВЕШИВАНИЕ И РАЗДЕЛЕНИЕ'
        : workStage === 'bag'
          ? 'ФАСОВКА ПО ПАКЕТАМ'
          : workStage === 'count_supplier'
            ? 'ДОЛЯ ПОСТАВЩИКА (СНАЧАЛА)'
            : workStage === 'count_profit'
              ? 'ТВОЯ ВЫРУЧКА'
              : null;

    // Numbers Guide: Room number & floor ONLY (no floating 3D pins or compass arrows)
    const activeContractLabel = activeContract
      ? activeContract.accepted
        ? `НОМЕР ${activeContract.roomNumber} · ЭТ.${activeContract.floor} · ${activeContract.baggiesNeeded} ПАК. ($${activeContract.payoutCash})`
        : `ЗВОНИТ ТЕЛЕФОН (${map.homeRoom.roomNumber})`
      : resupplyInFlight
        ? `КУРЬЕР ИДЁТ К ${map.homeRoom.roomNumber}`
        : null;

    const takeoverLabel = takeoverComplete
      ? 'ЗАХВАТ ЗАВЕРШЁН'
      : !conciergeAlive
        ? `ЗАХВАТ ${Math.min(hotelTakeoverKills, hotelTakeoverTotal)}/${hotelTakeoverTotal}`
        : null;

    lastSnapshot = {
      level: map.level,
      totalFloors: map.storyCount,
      currentFloor,
      awakeFloors,
      homeRoomLabel: map.homeRoom.roomNumber,
      inHomeRoom,
      cash,
      supplierDebt,
      rawGrams,
      separatedGrams,
      baggies,
      dealsCompleted,
      dealsTarget,
      phoneRinging,
      activeContractLabel,
      carryingBody: carriedBag !== null || draggedNpc !== null,
      bodiesHidden,
      witnessAlert: witnessAlertTimer > 0,
      conciergeAlert: conciergeAlertTimer > 0,
      workActive,
      workStage,
      workStageLabel,
      workProgress01,
      workScaleBalance01,
      workPrompt: workActive ? currentPrompt : null,
      roofReady: dealsCompleted >= dealsTarget || takeoverComplete,
      promptLabel: workActive ? null : currentPrompt,
      statusBanner: bannerText,
      elevatorFloor: map.elevator.currentFloor,
      inElevator: playerInElevatorCab,
      carryKind: getCarryKind(),
      policeActive: policeDispatched,
      cityHeat,
      policeInterrogationActive,
      executionActive: execPhase !== 'none',
      takeoverLabel,
    };

    return {
      hud: lastSnapshot,
      elevatorDeltaY: playerInElevatorCab && execPhase === 'none' ? elevStep.deltaY : 0,
      inElevatorCab: playerInElevatorCab,
      elevatorCabFloorY: elevStep.cabY,
      cameraOverride: camOverride,
      // Lotty (Nov 29 playtest): the phone animation GRABS the player in a fixed
      // position — you stand at the telephone for the whole call, so the desk and
      // telephone stay planted instead of travelling with your arms. The 4-beat
      // cycle timer lives in this director and always completes, so the lock
      // always releases (defect #5's never-sticks guarantee still holds).
      lockPlayerControl:
        workActive ||
        execPhase !== 'none' ||
        policeInterrogationActive ||
        phoneCycleActive ||
        handoffTimer > 0,
    };
  };

  const getSoakCounts = (): HotelSoakCounts => {
    let activeBags = 0;
    for (let i = 0; i < looseBags.length; i++) {
      if (looseBags[i].active) activeBags++;
    }
    let guests = 0;
    let staff = 0;
    let police = 0;
    for (let i = 0; i < npcs.length; i++) {
      const r = npcs[i].role;
      if (r === 'guest' || r === 'drifter') guests++;
      else if (r === 'maid' || r === 'security' || r === 'concierge') staff++;
      else if (r === 'police') police++;
    }
    return {
      npcs: npcs.length,
      guests,
      staff,
      police,
      activeBodyBags: activeBags,
      totalBodyBagPool: looseBags.length,
      zombies: callbacks.getZombies().agents.length,
      shooters: callbacks.getEnemyShooters().agents.length,
      awakeFloors: awakeFloors.length,
      populatedFloors: populatedFloors.size,
      roomsCount: map.rooms.length,
      level: map.level,
    };
  };

  const dispose = () => {
    clearExecActors();
    workRig.dispose();
    audio.dispose();
    for (let i = 0; i < ownedBagGeos.length; i++) ownedBagGeos[i].dispose();
    bodyVinylMat.dispose();
    cokeBurlapMat.dispose();
    bagBrassMat.dispose();
    bagStrapMat.dispose();
    for (let i = 0; i < npcs.length; i++) {
      npcs[i].rig.dispose();
    }
    npcs.length = 0;
    root.clear();
  };

  return {
    root,
    workRig,
    update,
    tryInteract,
    tryKnockDoor,
    tryDropCarried,
    tryPoliceRespond,
    cycleElevatorFloor,
    tryWorkPulse,
    tryWorkSkimSupplier,
    exitWorkMode,
    isWorkActive: () => workActive,
    isCarryingBody: () => carriedBag !== null || draggedNpc !== null,
    isHandsBusy,
    isPhoneCycleActive: () => phoneCycleActive,
    isPoliceInterrogating: () => policeInterrogationActive,
    isExecutionActive: () => execPhase !== 'none',
    getCarryKind,
    isFloorAwake,
    isWorldYAwake,
    applyNpcDamage,
    getNpcRayTargets,
    onPlayerFiredShot,
    triggerPhoneRingNow,
    getSnapshot: () => lastSnapshot,
    getSoakCounts,
    dispose,
  };
}
