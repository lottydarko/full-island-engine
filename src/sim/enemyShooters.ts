// Articulated armed enemy shooters & rooftop snipers for ?demo=2.
// Supports ground shooters (faction/turf guards + rival gunmen) AND rooftop snipers
// enforcing the Anti-Climb & 3D Cover Law (never shoots through walls/roofs/cars).
// Zero per-frame heap allocations in update().

import * as THREE from 'three';
import { arenaAudio } from './arenaAudio';
import type { CollisionWorld } from './collisionWorld';
import {
  createEnemyCarbineVisual,
  disposeEnemyCarbineVisual,
  MuzzleFlashLightPool,
  triggerEnemyCarbineFlash,
  updateEnemyCarbineVisual,
  type EnemyCarbineVisual,
} from './enemyWeapons';
import type { FpsRayTarget } from './fpsBridge';
import { fireSharedWeapon, type SharedWeaponFxPool } from './sharedWeapon';
import type {
  ExecutionVictimPoseMode,
  ExecutionVictimStateOpts,
  ForeignCorpseProjectile,
  MeleeHitKind,
} from './zombieSystem';
import { createPersistentGoreDecals, type GoreSplatterMethod } from './goreDecals';

export type ShooterRole = 'ground' | 'sniper' | 'guard';
export type ShooterFaction = 'rival' | 'voronov' | 'korsakov' | 'sokolov' | 'friendly';
/**
 * Wave role variety (Lotty, Nov 30, 2026): 'standard' = existing behavior;
 * 'holder' keeps range, 'flanker' works the sides, 'rusher' charges with a
 * knife (no gun). Only the warehouse/summit waves pass non-standard roles.
 */
export type ShooterBehavior = 'standard' | 'holder' | 'flanker' | 'rusher' | 'bomber';

/**
 * FLOOR 2 SPECTRUM (Lotty, Nov 30, 2026): every Sorting Deck shooter is
 * rolled individually on these axes — no two alike. All values 0..1.
 * bravery: closes distance / holds nerve · aggression: fire pace & advance
 * pressure · carefulness: cover discipline, short bursts, long pauses ·
 * accuracy: spread & target lead · ammo: magazine depth & reload speed ·
 * style: 0 = sprayer (long climbing bursts) → 1 = disciplined marksman.
 */
export interface ShooterSpectrum {
  bravery: number;
  aggression: number;
  carefulness: number;
  accuracy: number;
  ammo: number;
  style: number;
}

/**
 * TERRORIST CLASS (Lotty, Nov 30, 2026) — a rare minority inside the waves:
 * 'sprayer' = the spectrum's extreme end as a named class (postal: bravery /
 * aggression pinned max, carefulness zero, no cover instinct, no nerve-break
 * ever, deep ammo). 'bomber' = C4 vest, runs straight at the player, pulls
 * the cord in reach — and detonates wherever he dies.
 */
export type ShooterTerrorClass = 'none' | 'sprayer' | 'bomber';

export interface EnemyShooterZombieTarget {
  key: string;
  x: number;
  y: number;
  z: number;
  rayTarget: FpsRayTarget;
  isJuggernaut?: boolean;
}

export interface EnemyShooterUpdateCtx {
  playerPos: THREE.Vector3;
  playerEyeY?: number;
  playerStance?: 'stand' | 'crouch' | 'crawl';
  playerVelXZ?: { x: number; z: number };
  playerExposedOnWall?: boolean;
  playerInInterior?: boolean;
  inVehicle: boolean;
  vehicleBounds?: THREE.Box3 | null;
  vehicleRayId?: string | null;
  extraRayTargets?: readonly FpsRayTarget[];
  /** Living zombies exposed as hostile targets during three-way faction war. */
  zombieTargets?: readonly EnemyShooterZombieTarget[];
  /** Shifting war stance: 'three_way_war' fights zombies + player; 'team_up_player' focuses player. */
  warMode?: 'three_way_war' | 'team_up_player';
  /** Keep elevated balcony shooters anchored near their post (homeY >= holdPostYMin). */
  holdPostYMin?: number;
  getFloorY?: (x: number, curY: number, z: number) => number;
  isFactionHostile?: (faction: ShooterFaction) => boolean;
  sniperPerches?: ReadonlyArray<{ x: number; y: number; z: number; yaw?: number }>;
  /** Cover stance points (ends of cover-height boxes) for skilled shooter AI. */
  coverPoints?: ReadonlyArray<{ x: number; y: number; z: number }>;
  /** Disable teleport relocation so enterable sniper nests can be cleared on foot. */
  disableSniperRelocate?: boolean;
  /** Optional floor-streaming gate: agents returning false sleep (paused AI, hidden). */
  isAgentAwake?: (ag: EnemyShooterAgent) => boolean;
  onPlayerHit?: (damage: number, sourceFaction: ShooterFaction, role: ShooterRole) => void;
  /** Optional sword/melee bullet interception check; returns true if the bullet was sliced/deflected. */
  onTryInterceptBullet?: (origin: THREE.Vector3, hitPoint: THREE.Vector3) => boolean;
  onVehicleHit?: (carKey: string, damage: number, hitPoint?: THREE.Vector3) => void;
  onZombieHit?: (
    zombieKey: string,
    damage: number,
    shooterPos: THREE.Vector3,
    hitPoint?: THREE.Vector3,
  ) => void;
  /** Cross-system corpse bowling: flying corpses from the OTHER enemy system (e.g. zombies). */
  foreignCorpses?: readonly ForeignCorpseProjectile[];
  /** Fired once per foreign corpse that bowls a living shooter down. */
  onForeignCorpseHit?: (corpseKey: string) => void;
  /** Bomber blast vs a zombie: damage routed through the zombie system, plus
   *  a blast reaction strength (0 = none · ~0.35 = face-clutch flinch ·
   *  >0.55 = knockdown strength) applied if the zombie survives. */
  onBlastZombie?: (
    zombieKey: string,
    damage: number,
    blastPos: THREE.Vector3,
    hitPoint?: THREE.Vector3,
    reaction01?: number,
  ) => void;
  /** Bomber blast presentation for the player: biggest camera punch + rumble
   *  the host has. power01 is the distance falloff at the player's position. */
  onExplosionFx?: (x: number, y: number, z: number, power01: number) => void;
  /** EMBER TELL: true while the player is smoking inside a warehouse DARK
   *  ZONE (host computes it: smoke state + dark-zone test). Careful /
   *  high-accuracy spectrum shooters perceive the ember glow — see the
   *  perception hook in the update loop. Lit zones never set this. */
  playerEmberVisible?: boolean;
  /** HORROR LIGHT RISK: true while the player's flashlight is active in the dark. */
  playerFlashlightVisible?: boolean;
  /** Optional horror darkness sight ceiling (meters) when player is unlit in darkness. */
  darkSightMaxM?: number;
  /** 1L HOLDS ARE EXPOSURE: true while player is locked inside a held execution. */
  playerExecutingHold?: boolean;
}

export interface EnemyShooterAgent {
  id: number;
  key: string;
  role: ShooterRole;
  faction: ShooterFaction;
  x: number;
  y: number;
  z: number;
  homeX: number;
  homeY: number;
  homeZ: number;
  yaw: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  dying: boolean;
  deathProgress: number;
  fallDir: -1 | 1;
  fallRoll: number;
  staggerTimer: number;
  staggerDuration: number;
  stunTimer: number;
  knockbackVx: number;
  knockbackVz: number;
  reactionKind: MeleeHitKind | null;
  pelvisDip: number;
  flinchPitch: number;
  flinchYaw: number;
  weaponId: 'service_carbine' | 'full_auto_carbine';
  aimRamp: number;
  sniperLockSec: number;
  sniperCooldown: number;
  relocateCooldown: number;
  burstLeft: number;
  burstCooldown: number;
  fireCooldown: number;
  strafeSign: -1 | 1;
  strafeTimer: number;
  gaitPhase: number;
  // --- Mini-game expansion (Nov 30, 2026): roles, skill, cover AI, ragdoll ---
  behavior: ShooterBehavior;
  skilled: boolean;
  // --- Floor 2 spectrum + terrorist class (Nov 30, 2026) ---
  /** Rolled per-agent spectrum; null = legacy shooter (all spectrum wiring off). */
  spec: ShooterSpectrum | null;
  /** Wave this agent belongs to (-1 = not a wave agent). Drives ace nerve. */
  waveId: number;
  /** The wave's ace: near-max spectrum; his life/death moves his mates' nerve. */
  isAce: boolean;
  terrorClass: ShooterTerrorClass;
  /** Magazine system (spectrum agents only; magSize 0 = endless legacy mag). */
  magSize: number;
  magLeft: number;
  reloadT: number;
  shotsInBurst: number;
  /** Face-protect reflex envelope (blast survivors): timer + 0..1 blend. */
  shieldT: number;
  shield01: number;
  /** Seconds of ember contact remaining (dark-zone cigarette tell). */
  emberContactT: number;
  /** Elevator bell search target seeded on arrival in horror mode. */
  bellTargetX: number;
  bellTargetZ: number;
  bellTargetT: number;
  /** Bomber cord-pull state: countdown while pulling + pose blend. */
  cordPullT: number;
  cordPull01: number;
  detonated: boolean;
  pendingDetonate: boolean;
  /** Per-agent cloned jacket material (graphics punch-up) — disposed with the agent. */
  jacketMatOwned: THREE.Material | null;
  /** 0 none · 1 moving to cover · 2 ducked at cover · 3 peeking/firing */
  coverState: 0 | 1 | 2 | 3;
  coverPointIdx: number;
  coverTimer: number;
  coverBaseX: number;
  coverBaseZ: number;
  coverDuck: number;
  peeksLeft: number;
  flankSign: -1 | 1;
  flankStuckT: number;
  flankWpDist: number;
  noLosT: number;
  lungeCd: number;
  lungeWind: number;
  knifeVisual: THREE.Group | null;
  knifePrevGuard: THREE.Vector3 | null;
  knifePrevTip: THREE.Vector3 | null;
  knifeCurrGuard: THREE.Vector3 | null;
  knifeCurrTip: THREE.Vector3 | null;
  // Procedural ragdoll settle (layered over the canned fall)
  ragInit: boolean;
  ragSettled: boolean;
  ragT: number;
  ragImpX: number;
  ragImpZ: number;
  ragImpStr: number;
  ragSlideVx: number;
  ragSlideVz: number;
  ragCur: Float32Array;
  ragTgt: Float32Array;
  ragVel: Float32Array;
  // Muse gore pass: tracked velocity/momentum, hit-location, knockdown
  // chain, edge tumbles, detached-head state (mirrors proceduralZombies)
  prevX: number;
  prevZ: number;
  velX: number;
  velZ: number;
  speedNow: number;
  hitZone: 'head' | 'chest' | 'body' | 'limb';
  hitFromFront: boolean;
  knockdownT: number;
  knockdownMax: number;
  knockdownDir: -1 | 1;
  knockdownRoll: number;
  bashLift01: number;
  buckle01: number;
  buckleTimer: number;
  buckleSide: -1 | 1;
  // 1K Survivor's Concede + 1L Anti-Spam Guard/Witness
  concedePhase: 'none' | 'getup' | 'head_rub' | 'limp' | 'look_back' | 'done';
  concedeTimer: number;
  concedeHeadShake: number;
  concedeExitX: number;
  concedeExitZ: number;
  concedeContagionUsed: boolean;
  guardT: number;
  guard01: number;
  grabWitnessT: number;
  grabWitnessCount: number;
  execMode: ExecutionVictimPoseMode;
  execStruggle01: number;
  execHeadDmg01: number;
  execLiftY: number;
  execImpact01: number;
  execTime: number;
  ragAirThrown: boolean;
  ragThrownVy: number;
  ragFallVy: number;
  ragTumbleZ: number;
  ragChainHits: number;
  headHitCd: number;
  headBlown: boolean;
  headDetached: boolean;
  headVx: number;
  headVy: number;
  headVz: number;
  headRx: number;
  headRz: number;
  recentHitImpX: number;
  recentHitImpZ: number;
  recentHitImpAccum: number;
  closeDmgAccum: number;
  closeHeadDmgAccum: number;
  severedLimbsMask: number;
  bodyScale: number;
  bloodPoolRadius: number;
  alerted: boolean;
  root: THREE.Group;
  pelvisPivot: THREE.Group;
  spinePivot: THREE.Group;
  headPivot: THREE.Group;
  leftHipPivot: THREE.Group;
  leftKneePivot: THREE.Group;
  rightHipPivot: THREE.Group;
  rightKneePivot: THREE.Group;
  leftShoulderPivot: THREE.Group;
  leftElbowPivot: THREE.Group;
  rightShoulderPivot: THREE.Group;
  rightElbowPivot: THREE.Group;
  coatBackPivot: THREE.Group;
  coatLeftPivot: THREE.Group;
  coatRightPivot: THREE.Group;
  scarfPivot: THREE.Group;
  gunVisual: EnemyCarbineVisual;
  sniperLaser: THREE.Mesh | null;
  sniperGlint: THREE.Mesh | null;
  bloodPool: THREE.Mesh;
  rayBox: THREE.Box3;
  rayTarget: FpsRayTarget;
}

export interface EnemyShooterSpawnOpts {
  y?: number;
  hp?: number;
  weaponId?: 'service_carbine' | 'full_auto_carbine';
  facingYaw?: number;
  role?: ShooterRole;
  faction?: ShooterFaction;
  stunSec?: number;
  /** Wave role variety + skill tuning (warehouse/summit waves only). */
  behavior?: ShooterBehavior;
  skilled?: boolean;
  /** Floor 2 spectrum roll (warehouse Sorting Deck waves only). */
  spectrum?: ShooterSpectrum;
  waveId?: number;
  isAce?: boolean;
  terrorClass?: ShooterTerrorClass;
}

export interface EnemyShooterSystemHandles {
  root: THREE.Group;
  agents: EnemyShooterAgent[];
  spawnShooterAt: (
    x: number,
    z: number,
    opts?: EnemyShooterSpawnOpts,
  ) => EnemyShooterAgent | null;
  update: (dt: number, elapsed: number, ctx: EnemyShooterUpdateCtx) => void;
  getRayTargets: (origin: THREE.Vector3, radiusM: number) => FpsRayTarget[];
  getMeleeTargets: (
    out: Array<{ id: string; x: number; y: number; z: number; yaw: number; alerted: boolean }>,
  ) => void;
  applyDamage: (
    agentKey: string,
    damage: number,
    shooterPos?: THREE.Vector3,
    hitPoint?: THREE.Vector3,
  ) => boolean;
  applyMeleeHit: (
    agentKey: string,
    damage: number,
    kind: MeleeHitKind,
    knockbackVelX: number,
    knockbackVelZ: number,
    shooterPos?: THREE.Vector3,
  ) => boolean;
  getMeleeTargetStatus: (agentKey: string) => {
    downed: boolean;
    staggered: boolean;
    headY: number;
    bodyScale: number;
    isJuggernaut?: boolean;
    isShadowWalker?: boolean;
    witnessedGrabs?: number;
    conceding?: boolean;
  } | null;
  pinDownedTarget: (agentKey: string, durationSec: number, bashLift01?: number) => void;
  getMeleeTargetHeadPos: (agentKey: string, out: THREE.Vector3) => boolean;
  setExecutionState: (agentKey: string, opts: ExecutionVictimStateOpts) => void;
  openEnemyHead: (agentKey: string, dirX: number, dirZ: number, shooterPos?: THREE.Vector3) => void;
  throwCorpse: (
    agentKey: string,
    dirX: number,
    dirZ: number,
    horizSpeed: number,
    vertSpeed: number,
    isFling?: boolean,
  ) => boolean;
  /** 1K: Roll and trigger Survivor's Concede when a shooter survives a released-early head bash. */
  triggerBashConcede: (agentKey: string, exitX: number, exitZ: number) => boolean;
  /** 1L: Trigger defensive guard/shrug-off + step-back when an anti-spam rejected grab lands. */
  triggerMeleeGuard: (agentKey: string, fromX: number, fromZ: number, stepBackM?: number) => boolean;
  /** 1L: Notify nearby shooters that the player attempted a grab so they learn/brace. */
  registerGrabAttempt: (playerX: number, playerZ: number) => void;
  spawnMethodSplatter: (
    method: GoreSplatterMethod,
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirZ: number,
    damage: number,
    rangeM: number,
    sideBias?: number,
  ) => number;
  getAliveCount: (role?: ShooterRole) => number;
  getSniperExposure01: () => number;
  spawnSniperWave: (
    perches: ReadonlyArray<{ x: number; y: number; z: number; yaw?: number }>,
    count: number,
    playerPos?: THREE.Vector3,
  ) => number;
  removeCorpse: (agentKey: string) => boolean;
  clearAll: () => void;
  /** Cross-system corpse bowling: publish this system's flying corpses into `out`. */
  collectFlyingCorpses: (out: ForeignCorpseProjectile[]) => void;
  /** Cross-system corpse bowling: one of this system's corpses bowled a foreign victim down. */
  registerCorpseChainHit: (corpseKey: string) => void;
  /** Seed a floor-wide search/last-known point (e.g. elevator arrival bell in horror mode). */
  seedSearchTarget: (x: number, z: number, durationSec?: number) => void;
  /** Publishes live world-space blade segments of charging knife rushers for sword parries. */
  getKnifeBladeTargets: (
    out: Array<{
      agentId: string;
      x: number;
      y: number;
      z: number;
      engaged: boolean;
      vulnerable: boolean;
      prevGuard: THREE.Vector3;
      prevTip: THREE.Vector3;
      currGuard: THREE.Vector3;
      currTip: THREE.Vector3;
    }>,
  ) => void;
  /** Applies parry/bind/beat-aside stagger and knockback when player steel clashes a rusher's blade. */
  onKnifeBladeClash: (
    agentKey: string,
    kind: 'DEFLECT' | 'BIND_SLIDE' | 'BEAT_ASIDE',
    contactPoint: THREE.Vector3,
    force01: number,
  ) => void;
  dispose: () => void;
}

interface BloodDrop {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  active: boolean;
}

const SHOOTER_RADIUS = 0.42;
const THIGH_L = 0.41;
const SHIN_L = 0.40;
const BOOT_H = 0.08;
const STAND_HIP_Y = THIGH_L + SHIN_L + BOOT_H;
const MAX_CORPSES = 18;
const SNIPER_LOCK_TIME_SEC = 1.65;

const FACTION_JACKET_HEX: Record<ShooterFaction, number> = {
  rival: 0x3b1b1e,    // dark crimson leather
  voronov: 0x1e2836,  // cold navy slate
  korsakov: 0x2f2b22, // charcoal-tan wool
  sokolov: 0x222c26,  // deep olive-slate
  friendly: 0x1e3828, // muted pine
};

function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

export function buildEnemyShooterSystem(
  collisionWorld: CollisionWorld,
  fxPool: SharedWeaponFxPool,
  seed = 90421,
  bounds?: { minX: number; maxX: number; minZ: number; maxZ: number },
): EnemyShooterSystemHandles {
  let s = seed >>> 0;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  const root = new THREE.Group();
  root.name = 'EnemyShooterSystem';

  const goreDecals = createPersistentGoreDecals(
    root,
    collisionWorld,
    (wx, wy, wz) => (floorSamplerCache ? floorSamplerCache(wx, wy, wz) : 0),
    rand,
  );

  const lightPool = new MuzzleFlashLightPool(4);
  root.add(lightPool.root);

  const makeAnatLathe = (pts: Array<[number, number]>, segs: number, sx = 1, sz = 1) => {
    const g = new THREE.LatheGeometry(
      pts.map(([r, y]) => new THREE.Vector2(Math.max(0.001, r), y)),
      segs,
    );
    if (sx !== 1 || sz !== 1) g.scale(sx, 1, sz);
    g.computeVertexNormals();
    return g;
  };

  const bootGeo = new THREE.CapsuleGeometry(0.052, 0.125, 4, 8);
  bootGeo.rotateX(Math.PI * 0.5);
  bootGeo.scale(1.0, 0.72, 1.0);

  const gogglesGeo = new THREE.CapsuleGeometry(0.026, 0.105, 4, 8);
  gogglesGeo.rotateZ(Math.PI * 0.5);

  // GRAPHICS PUNCH-UP (Lotty, Nov 30, 2026): lathe radial segments raised
  // (10→14, head 12→16) so silhouettes shade round under the warehouse
  // lights instead of reading faceted/flat. Shared geos — one-time cost.
  const geos = {
    pelvis: makeAnatLathe(
      [
        [0.135, -0.08],
        [0.162, 0.0],
        [0.148, 0.08],
      ],
      14,
      1.0,
      0.68,
    ),
    torso: makeAnatLathe(
      [
        [0.145, -0.22],
        [0.165, -0.04],
        [0.195, 0.12],
        [0.175, 0.21],
        [0.082, 0.23],
      ],
      14,
      1.0,
      0.64,
    ),
    rigVest: makeAnatLathe(
      [
        [0.168, -0.15],
        [0.192, 0.02],
        [0.188, 0.15],
      ],
      14,
      1.0,
      0.68,
    ),
    thigh: new THREE.CylinderGeometry(0.082, 0.068, THIGH_L, 10),
    shin: new THREE.CylinderGeometry(0.066, 0.054, SHIN_L, 10),
    boot: bootGeo,
    upperArm: new THREE.CylinderGeometry(0.055, 0.048, 0.28, 10),
    forearm: new THREE.CylinderGeometry(0.046, 0.038, 0.25, 10),
    head: makeAnatLathe(
      [
        [0.022, -0.11],
        [0.072, -0.06],
        [0.095, 0.0],
        [0.092, 0.065],
        [0.058, 0.105],
        [0.012, 0.115],
      ],
      16,
      0.95,
      1.04,
    ),
    helmet: new THREE.SphereGeometry(0.128, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56),
    goggles: gogglesGeo,
    bloodPool: new THREE.CircleGeometry(1, 16),
    bloodDrop: new THREE.SphereGeometry(0.028, 6, 5),
    sniperLaser: new THREE.CylinderGeometry(0.012, 0.012, 1, 5),
    sniperGlint: new THREE.OctahedronGeometry(0.085, 0),
    // Flowing trenchcoat tails & tactical neck scarf (top-hinged at y = 0, hangs down)
    coatTailBack: (() => {
      const g = new THREE.PlaneGeometry(0.36, 0.56, 4, 6);
      const p = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const y = p.getY(i);
        const v = (0.28 - y) / 0.56;
        const flare = 1 + v * 0.36;
        const archZ = -Math.cos((x / 0.18) * Math.PI * 0.42) * 0.035 - v * v * 0.052;
        p.setXYZ(i, x * flare, y - 0.28, archZ);
      }
      g.computeVertexNormals();
      return g;
    })(),
    coatTailSide: (() => {
      const g = new THREE.PlaneGeometry(0.24, 0.52, 3, 5);
      const p = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const y = p.getY(i);
        const v = (0.26 - y) / 0.52;
        const flare = 1 + v * 0.30;
        const billow = Math.sin(v * Math.PI * 0.85) * 0.026 + v * v * 0.032;
        p.setXYZ(i, x * flare, y - 0.26, billow);
      }
      g.computeVertexNormals();
      return g;
    })(),
    scarfTail: (() => {
      const g = new THREE.PlaneGeometry(0.09, 0.38, 2, 5);
      const p = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const y = p.getY(i);
        const v = (0.19 - y) / 0.38;
        const waveZ = Math.sin(v * Math.PI * 1.4) * 0.024 - v * 0.036;
        p.setXYZ(i, x * (1 - v * 0.16), y - 0.19, waveZ);
      }
      g.computeVertexNormals();
      return g;
    })(),
  };
  geos.bloodPool.rotateX(-Math.PI * 0.5);
  geos.sniperLaser.rotateX(Math.PI * 0.5);
  geos.sniperLaser.translate(0, 0, 0.5);

  // TEXTURE PUNCH-UP (Lotty, Nov 30): enemy cloth was flat color — a
  // procedural woven-fabric noise now drives bump + roughness variation on
  // every coat/pants/vest/skin material, so the shooters catch light like
  // real cloth instead of reading as smooth plastic.
  const fabricNoise = ((): THREE.CanvasTexture | null => {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#dcdcdc';
    ctx.fillRect(0, 0, 256, 256);
    // Heavy woven grit + dark crease folds + mud/grime blotches
    for (let i = 0; i < 4800; i++) {
      const g = 138 + Math.floor(Math.random() * 112);
      ctx.fillStyle = `rgb(${g},${g},${g})`;
      ctx.fillRect(Math.floor(Math.random() * 256), Math.floor(Math.random() * 256), 2, 1);
    }
    for (let i = 0; i < 28; i++) {
      const gx = Math.random() * 256;
      const gy = Math.random() * 256;
      const gr = 14 + Math.random() * 36;
      const grad = ctx.createRadialGradient(gx, gy, 2, gx, gy, gr);
      grad.addColorStop(0, 'rgba(38,34,30,0.48)');
      grad.addColorStop(1, 'rgba(38,34,30,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);
    }
    for (let y = 0; y < 256; y += 4) {
      ctx.fillStyle = 'rgba(30,30,32,0.28)';
      ctx.fillRect(0, y, 256, 1.5);
    }
    // Stitched vertical seams + horizontal pocket/hem shadow lines
    ctx.fillStyle = 'rgba(20,20,22,0.44)';
    ctx.fillRect(36, 0, 3, 256);
    ctx.fillRect(216, 0, 3, 256);
    ctx.fillRect(0, 124, 256, 4);
    ctx.fillRect(0, 226, 256, 6);
    const botAo = ctx.createLinearGradient(0, 165, 0, 256);
    botAo.addColorStop(0, 'rgba(0,0,0,0)');
    botAo.addColorStop(1, 'rgba(18,16,14,0.58)');
    ctx.fillStyle = botAo;
    ctx.fillRect(0, 165, 256, 91);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2, 2);
    t.needsUpdate = true;
    return t;
  })();

  const skinGrimeTex = (() => {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#e6e0da';
    ctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 18; i++) {
      const gx = Math.random() * 128;
      const gy = Math.random() * 128;
      const gr = 8 + Math.random() * 20;
      const grad = ctx.createRadialGradient(gx, gy, 1, gx, gy, gr);
      grad.addColorStop(0, 'rgba(72,48,38,0.42)');
      grad.addColorStop(1, 'rgba(72,48,38,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);
    }
    // Lower jaw / brow shadow gradient for face crunch
    const jawAo = ctx.createLinearGradient(0, 76, 0, 128);
    jawAo.addColorStop(0, 'rgba(0,0,0,0)');
    jawAo.addColorStop(1, 'rgba(32,20,16,0.52)');
    ctx.fillStyle = jawAo;
    ctx.fillRect(0, 76, 128, 52);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.needsUpdate = true;
    return t;
  })();

  const makeCoatMat = (hex: number) =>
    new THREE.MeshPhysicalMaterial({
      color: hex,
      map: fabricNoise,
      roughness: 0.88,
      metalness: 0.05,
      sheen: 0.16,
      sheenRoughness: 0.88,
      sheenColor: new THREE.Color(hex).lerp(new THREE.Color(0xffffff), 0.18),
      bumpMap: fabricNoise,
      bumpScale: 0.026,
      roughnessMap: fabricNoise,
      envMapIntensity: 0.35,
      side: THREE.DoubleSide,
    });

  const jacketMats: Record<ShooterFaction, THREE.MeshPhysicalMaterial> = {
    rival: makeCoatMat(FACTION_JACKET_HEX.rival),
    voronov: makeCoatMat(FACTION_JACKET_HEX.voronov),
    korsakov: makeCoatMat(FACTION_JACKET_HEX.korsakov),
    sokolov: makeCoatMat(FACTION_JACKET_HEX.sokolov),
    friendly: makeCoatMat(FACTION_JACKET_HEX.friendly),
  };

  // Per-agent variation pool (graphics punch-up): three skin tones, two
  // helmet finishes, two vest wears — picked per spawn so a wave never reads
  // as clones of one man. All shared materials; zero extra draw calls.
  const skinMats = [0xc29478, 0xa87858, 0x7b5239].map(
    (hex) =>
      new THREE.MeshStandardMaterial({
        color: hex,
        map: skinGrimeTex,
        roughness: 0.74,
        metalness: 0.02,
        bumpMap: skinGrimeTex,
        bumpScale: 0.012,
        envMapIntensity: 0.32,
      }),
  );
  const helmetMats = [
    new THREE.MeshStandardMaterial({ color: 0x222830, map: fabricNoise, roughness: 0.44, metalness: 0.38, bumpMap: fabricNoise, bumpScale: 0.012 }),
    new THREE.MeshStandardMaterial({ color: 0x343a42, map: fabricNoise, roughness: 0.32, metalness: 0.56, bumpMap: fabricNoise, bumpScale: 0.014 }),
  ];

  const mats = {
    vest: new THREE.MeshPhysicalMaterial({ color: 0x15191e, map: fabricNoise, roughness: 0.80, metalness: 0.16, sheen: 0.12, bumpMap: fabricNoise, bumpScale: 0.022, roughnessMap: fabricNoise, envMapIntensity: 0.32 }),
    vestWorn: new THREE.MeshPhysicalMaterial({ color: 0x262b31, map: fabricNoise, roughness: 0.86, metalness: 0.10, sheen: 0.10, bumpMap: fabricNoise, bumpScale: 0.024, roughnessMap: fabricNoise, envMapIntensity: 0.30 }),
    sniperCloak: makeCoatMat(0x13171d),
    pants: makeCoatMat(0x1a1e24),
    boot: new THREE.MeshStandardMaterial({ color: 0x0d0f12, map: fabricNoise, roughness: 0.48, metalness: 0.22, bumpMap: fabricNoise, bumpScale: 0.010 }),
    skin: skinMats[0],
    helmet: helmetMats[0],
    goggles: new THREE.MeshStandardMaterial({
      color: 0x101318,
      emissive: new THREE.Color(0x2a0808),
      emissiveIntensity: 0.35,
      roughness: 0.22,
      metalness: 0.55,
    }),
    bloodPool: new THREE.MeshStandardMaterial({
      // Glossy wet dark-maroon pooled blood (never bright arcade red)
      color: 0x2a0307,
      roughness: 0.11,
      metalness: 0.12,
      envMapIntensity: 0.85,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
    }),
    bloodDrop: new THREE.MeshStandardMaterial({
      color: 0x45050b,
      roughness: 0.14,
      metalness: 0.10,
      envMapIntensity: 0.75,
    }),
    sniperLaser: new THREE.MeshBasicMaterial({
      color: 0xff1e24,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    }),
    sniperGlint: new THREE.MeshBasicMaterial({
      color: 0xff3b30,
      transparent: true,
      opacity: 0.9,
    }),
  };

  // Rusher knife (shared, built once): a plain fighting knife from the same
  // weapon family language — dark grip, bright flat blade. Built from
  // tapered cylinders only (this file obeys the NO MORE BLOCKS law).
  const knifeBladeGeo = new THREE.CylinderGeometry(0.004, 0.034, 0.34, 4);
  knifeBladeGeo.scale(1, 1, 0.26);
  knifeBladeGeo.translate(0, -0.22, 0);
  const knifeGripGeo = new THREE.CylinderGeometry(0.024, 0.027, 0.13, 8);
  knifeGripGeo.translate(0, -0.03, 0);
  const knifeBladeMat = new THREE.MeshStandardMaterial({
    color: 0xb9c1c9,
    roughness: 0.28,
    metalness: 0.85,
  });
  const knifeGripMat = new THREE.MeshStandardMaterial({
    color: 0x1c1a17,
    roughness: 0.8,
    metalness: 0.1,
  });
  const makeKnifeVisual = (): THREE.Group => {
    const g = new THREE.Group();
    const blade = new THREE.Mesh(knifeBladeGeo, knifeBladeMat);
    blade.castShadow = true;
    const grip = new THREE.Mesh(knifeGripGeo, knifeGripMat);
    grip.castShadow = true;
    g.add(blade);
    g.add(grip);
    return g;
  };

  // ==================== C4 VEST DETAIL (bomber class) ====================
  // The vest must READ at distance: three tan charge blocks strapped across
  // the chest, webbing straps over the shoulders, red wiring running to a
  // waist detonator box, a hanging pull cord with a grip ring, and a
  // blinking armed LED. Built once, shared by every bomber (rare class).
  const c4BlockGeo = new THREE.BoxGeometry(0.098, 0.15, 0.052);
  const c4StrapGeo = new THREE.BoxGeometry(0.05, 0.34, 0.014);
  const c4WaistStrapGeo = new THREE.BoxGeometry(0.35, 0.045, 0.016);
  const c4DetBoxGeo = new THREE.BoxGeometry(0.075, 0.095, 0.042);
  const c4WireGeo = new THREE.CylinderGeometry(0.006, 0.006, 0.21, 5);
  const c4CordGeo = new THREE.CylinderGeometry(0.005, 0.005, 0.15, 5);
  const c4RingGeo = new THREE.TorusGeometry(0.021, 0.006, 6, 12);
  const c4LedGeo = new THREE.SphereGeometry(0.013, 8, 6);
  const c4Mats = {
    block: new THREE.MeshStandardMaterial({ color: 0x77694a, roughness: 0.82, metalness: 0.04, bumpMap: fabricNoise, bumpScale: 0.004 }),
    blockAlt: new THREE.MeshStandardMaterial({ color: 0x6b5b3e, roughness: 0.86, metalness: 0.04, bumpMap: fabricNoise, bumpScale: 0.004 }),
    strap: new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.9, metalness: 0.02 }),
    wire: new THREE.MeshStandardMaterial({ color: 0x7d1414, emissive: new THREE.Color(0x2a0303), roughness: 0.55, metalness: 0.1 }),
    detBox: new THREE.MeshStandardMaterial({ color: 0x1d2126, roughness: 0.5, metalness: 0.35 }),
    led: new THREE.MeshStandardMaterial({
      color: 0xff2a20,
      emissive: new THREE.Color(0xff1a10),
      emissiveIntensity: 2.4,
      roughness: 0.3,
    }),
  };
  const makeC4VestVisual = (): THREE.Group => {
    const g = new THREE.Group();
    // Charge blocks across the chest
    for (let i = -1; i <= 1; i++) {
      const block = new THREE.Mesh(c4BlockGeo, i === 0 ? c4Mats.blockAlt : c4Mats.block);
      block.position.set(i * 0.108, 0.02, 0.028);
      g.add(block);
    }
    // Shoulder straps
    for (const side of [-1, 1]) {
      const strap = new THREE.Mesh(c4StrapGeo, c4Mats.strap);
      strap.position.set(side * 0.115, 0.13, 0.012);
      strap.rotation.x = 0.38;
      g.add(strap);
    }
    // Waist strap + detonator box (his right hip)
    const waist = new THREE.Mesh(c4WaistStrapGeo, c4Mats.strap);
    waist.position.set(0, -0.13, 0.02);
    g.add(waist);
    const det = new THREE.Mesh(c4DetBoxGeo, c4Mats.detBox);
    det.position.set(0.145, -0.1, 0.03);
    g.add(det);
    // Wiring: center block down to the detonator box
    const wire = new THREE.Mesh(c4WireGeo, c4Mats.wire);
    wire.position.set(0.075, -0.045, 0.045);
    wire.rotation.z = 0.62;
    g.add(wire);
    const wire2 = new THREE.Mesh(c4WireGeo, c4Mats.wire);
    wire2.position.set(-0.06, -0.05, 0.045);
    wire2.rotation.z = -0.35;
    wire2.scale.y = 0.7;
    g.add(wire2);
    // Pull cord hanging off the detonator, grip ring at the end — this is
    // the cord his hand goes to in the pull animation.
    const cord = new THREE.Mesh(c4CordGeo, c4Mats.wire);
    cord.position.set(0.175, -0.19, 0.035);
    cord.rotation.z = 0.12;
    g.add(cord);
    const ring = new THREE.Mesh(c4RingGeo, c4Mats.detBox);
    ring.position.set(0.185, -0.275, 0.035);
    g.add(ring);
    // Armed LED on the center block
    const led = new THREE.Mesh(c4LedGeo, c4Mats.led);
    led.position.set(0.045, 0.085, 0.06);
    g.add(led);
    return g;
  };

  // ==================== DETAILED EXPLOSION (pooled) ====================
  // CORE BLAST LAW (Lotty, Nov 30, 2026): everything scales off DISTANCE
  // from the blast and the POWER of the C4 — a chest charge is a
  // room-clearing event at its core, not a firecracker. One falloff curve
  // drives damage, knockback, debris, near-head passes, camera and rumble.
  const BLAST = {
    coreR: 3.2, // lethal core: agents take 240, player takes 120
    heavyR: 7.5, // damage falls 240→25 (agents) / 120→30 (player) across core→heavy
    shieldR: 11.0, // survivors inside this flinch + face-protect (no damage)
    agentCoreDmg: 240,
    agentEdgeDmg: 25,
    playerCoreDmg: 120,
    playerEdgeDmg: 30,
    knockdownR: 5.4, // surviving agents inside this get bowled down
  } as const;
  const blastFalloff = (d: number, core: number, edge: number): number => {
    if (d <= BLAST.coreR) return core;
    if (d >= BLAST.heavyR) return 0;
    const t = (d - BLAST.coreR) / (BLAST.heavyR - BLAST.coreR);
    return core + (edge - core) * t;
  };
  /** Face-protect reflex total duration: ~0.18 s snap up, hold, drop. */
  const SHIELD_DUR_SEC = 0.62;
  /** Debris gravity — a touch hot vs 9.8 so chunks arc snappily. */
  const DEBRIS_GRAVITY = 12.5;

  interface DebrisChunk {
    mesh: THREE.Mesh;
    vx: number;
    vy: number;
    vz: number;
    rx: number;
    rz: number;
    active: boolean;
    settleT: number;
    floorY: number;
    nearHead: boolean;
    whooshed: boolean;
    hitDone: boolean;
  }

  const explosionRoot = new THREE.Group();
  explosionRoot.name = 'ExplosionFxPool';
  root.add(explosionRoot);

  const fireballMat = new THREE.MeshBasicMaterial({
    color: 0xff9a3d,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const fireballCoreMat = new THREE.MeshBasicMaterial({
    color: 0xffe9b0,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const fireball = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), fireballMat);
  const fireballCore = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), fireballCoreMat);
  fireball.visible = false;
  fireballCore.visible = false;
  explosionRoot.add(fireball, fireballCore);

  const shockMat = new THREE.MeshBasicMaterial({
    color: 0xffd9a0,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const shockRing = new THREE.Mesh(new THREE.RingGeometry(0.86, 1.0, 40), shockMat);
  shockRing.rotation.x = -Math.PI * 0.5;
  shockRing.visible = false;
  explosionRoot.add(shockRing);

  const blastLight = new THREE.PointLight(0xff8a3c, 0, 20, 1.7);
  explosionRoot.add(blastLight);

  const smokeMat = new THREE.MeshStandardMaterial({
    color: 0x23262a,
    roughness: 1,
    metalness: 0,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const smokePuffs: Array<{ mesh: THREE.Mesh; vx: number; vy: number; vz: number; seed: number }> = [];
  for (let i = 0; i < 5; i++) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), smokeMat.clone());
    m.visible = false;
    explosionRoot.add(m);
    smokePuffs.push({ mesh: m, vx: 0, vy: 0, vz: 0, seed: i * 1.37 });
  }

  const scorchMat = new THREE.MeshBasicMaterial({
    color: 0x060505,
    transparent: true,
    opacity: 0.6,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const scorchGeo = new THREE.CircleGeometry(1, 20);
  scorchGeo.rotateX(-Math.PI * 0.5);
  const scorchPool: Array<{ mesh: THREE.Mesh; t: number }> = [];
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(scorchGeo, scorchMat);
    m.visible = false;
    explosionRoot.add(m);
    scorchPool.push({ mesh: m, t: 0 });
  }
  let scorchCursor = 0;

  // Debris: real flying chunks (concrete / wood / metal) with trajectories,
  // floor & wall bounces, settling as rubble. Small pool, Chromebook-safe.
  const debrisMats = [
    new THREE.MeshStandardMaterial({ color: 0x5a5e63, roughness: 0.9, metalness: 0.05 }),
    new THREE.MeshStandardMaterial({ color: 0x6f5839, roughness: 0.85, metalness: 0.02 }),
    new THREE.MeshStandardMaterial({ color: 0x2c3138, roughness: 0.5, metalness: 0.55 }),
  ];
  const debrisGeos = [
    new THREE.BoxGeometry(0.13, 0.09, 0.11),
    new THREE.TetrahedronGeometry(0.11),
    new THREE.BoxGeometry(0.2, 0.05, 0.08),
  ];
  const goreChunkMat = new THREE.MeshStandardMaterial({
    color: 0x45080a,
    roughness: 0.24,
    metalness: 0.08,
  });
  const severedArmGeo = new THREE.CylinderGeometry(0.042, 0.032, 0.32, 8);
  const severedLegGeo = new THREE.CylinderGeometry(0.058, 0.044, 0.44, 8);
  const severedLimbPool: DebrisChunk[] = [];
  for (let i = 0; i < 20; i++) {
    const mesh = new THREE.Mesh(i % 2 === 0 ? severedArmGeo : severedLegGeo, goreChunkMat);
    mesh.castShadow = true;
    mesh.visible = false;
    explosionRoot.add(mesh);
    severedLimbPool.push({
      mesh,
      vx: 0, vy: 0, vz: 0, rx: 0, rz: 0,
      active: false, settleT: 0, floorY: 0,
      nearHead: false, whooshed: false, hitDone: false,
    });
  }
  let severedLimbCursor = 0;
  const launchSeveredLimb = (
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirZ: number,
    impStr: number,
    floorY: number,
    isLeg: boolean,
  ) => {
    const c = severedLimbPool[severedLimbCursor];
    severedLimbCursor = (severedLimbCursor + 1) % severedLimbPool.length;
    c.mesh.geometry = isLeg ? severedLegGeo : severedArmGeo;
    c.mesh.position.set(x, y, z);
    const spd = 2.2 + impStr * 1.45 + rand() * 1.6;
    c.vx = dirX * spd + (rand() - 0.5) * 1.8;
    c.vy = 2.1 + rand() * 1.9;
    c.vz = dirZ * spd + (rand() - 0.5) * 1.8;
    c.rx = (rand() - 0.5) * 11;
    c.rz = (rand() - 0.5) * 11;
    c.floorY = floorY;
    c.nearHead = false;
    c.whooshed = false;
    c.hitDone = false;
    c.settleT = 0;
    c.active = true;
    c.mesh.visible = true;
  };
  const debrisPool: DebrisChunk[] = [];
  for (let i = 0; i < 16; i++) {
    const mesh = new THREE.Mesh(debrisGeos[i % 3], debrisMats[i % 3]);
    mesh.castShadow = false;
    mesh.visible = false;
    explosionRoot.add(mesh);
    debrisPool.push({
      mesh,
      vx: 0, vy: 0, vz: 0, rx: 0, rz: 0,
      active: false, settleT: 0, floorY: 0,
      nearHead: false, whooshed: false, hitDone: false,
    });
  }
  let debrisCursor = 0;

  // Active blast presentation state (bombers are rare — one visual at a
  // time; a chained second blast simply restarts the envelope).
  const blastFx = { t: -1, x: 0, y: 0, z: 0, floorY: 0, smokeT: -1 };
  let whooshesThisBlast = 0;

  // Cover claims for the skilled cover AI: coverPointIdx -> agent id.
  const coverClaims = new Map<number, number>();
  const releaseCoverClaim = (ag: EnemyShooterAgent) => {
    if (ag.coverPointIdx >= 0 && coverClaims.get(ag.coverPointIdx) === ag.id) {
      coverClaims.delete(ag.coverPointIdx);
    }
    ag.coverPointIdx = -1;
    ag.coverState = 0;
    ag.coverDuck = 0;
  };

  /** Claim the best free cover point: nearest (far=false) or farthest from
   *  the player (far=true, for pressured holders). Same-floor points only. */
  const tryClaimCover = (
    ag: EnemyShooterAgent,
    points: ReadonlyArray<{ x: number; y: number; z: number }>,
    px: number,
    pz: number,
    far: boolean,
  ): boolean => {
    let best = -1;
    let bestScore = far ? -Infinity : Infinity;
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      if (Math.abs(p.y - ag.y) > 1.3) continue;
      const claim = coverClaims.get(i);
      if (claim !== undefined && claim !== ag.id) continue;
      const dA = Math.hypot(p.x - ag.x, p.z - ag.z);
      if (dA > 18) continue;
      const dP = Math.hypot(p.x - px, p.z - pz);
      const score = far ? dP - dA * 0.25 : dA;
      if (far ? score > bestScore : score < bestScore) {
        bestScore = score;
        best = i;
      }
    }
    if (best < 0) return false;
    releaseCoverClaim(ag);
    coverClaims.set(best, ag.id);
    ag.coverPointIdx = best;
    ag.coverState = 1;
    ag.coverTimer = 4.5;
    ag.burstLeft = 0;
    return true;
  };

  /** End a cover peek: step back behind the box; release after last peek. */
  const endPeek = (ag: EnemyShooterAgent) => {
    ag.x = ag.coverBaseX;
    ag.z = ag.coverBaseZ;
    ag.peeksLeft--;
    if (ag.peeksLeft <= 0) {
      releaseCoverClaim(ag);
    } else {
      ag.coverState = 2;
      ag.coverTimer = 0.45 + rand() * 0.6;
    }
  };

  const bloodGroup = new THREE.Group();
  root.add(bloodGroup);
  const droplets: BloodDrop[] = [];
  let dropCursor = 0;
  for (let i = 0; i < 72; i++) {
    const mesh = new THREE.Mesh(geos.bloodDrop, mats.bloodDrop);
    mesh.visible = false;
    bloodGroup.add(mesh);
    droplets.push({ mesh, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.35, active: false });
  }

  // Muse gore pass: proximity blood scaling (same law as proceduralZombies) —
  // full boost at <= 1.5 m from the shooter, tapering to none past 7.5 m.
  function bloodProximity(
    fromPos: THREE.Vector3 | undefined,
    wx: number,
    wz: number,
  ): { countMul: number; sizeMul: number } {
    if (!fromPos) return { countMul: 1, sizeMul: 1 };
    const dist = Math.hypot(wx - fromPos.x, wz - fromPos.z);
    const prox01 = THREE.MathUtils.clamp(1 - (dist - 1.5) / 6, 0, 1);
    return { countMul: 1 + 0.9 * prox01, sizeMul: 1 + 0.45 * prox01 };
  }

  function spawnBloodBurst(
    wx: number,
    wy: number,
    wz: number,
    count: number,
    fromPos?: THREE.Vector3,
    sizeMul = 1,
    mistShare = 0.56,
    spreadMul = 1.0,
  ) {
    let dirX = 0;
    let dirZ = 0;
    if (fromPos) {
      const dx = wx - fromPos.x;
      const dz = wz - fromPos.z;
      const len = Math.hypot(dx, dz) || 1;
      dirX = dx / len;
      dirZ = dz / len;
    }
    for (let i = 0; i < count; i++) {
      const d = droplets[dropCursor];
      dropCursor = (dropCursor + 1) % droplets.length;
      d.active = true;
      d.life = 0;
      const isMist = rand() < mistShare;
      d.maxLife = isMist ? 0.18 + rand() * 0.16 : 0.34 + rand() * 0.28;
      d.mesh.position.set(
        wx + (rand() - 0.5) * 0.16,
        wy + (rand() - 0.5) * 0.22,
        wz + (rand() - 0.5) * 0.16,
      );
      const spd = isMist ? 1.5 + rand() * 2.1 : 3.2 + rand() * 3.8;
      d.vx = dirX * spd + (rand() - 0.5) * (isMist ? 2.1 : 1.1) * spreadMul;
      d.vy = (isMist ? 0.32 : 0.44) + rand() * (isMist ? 1.35 : 1.65);
      d.vz = dirZ * spd + (rand() - 0.5) * (isMist ? 2.1 : 1.1) * spreadMul;
      const s = (isMist ? 0.18 + rand() * 0.18 : 0.42 + rand() * 0.42) * sizeMul;
      d.mesh.scale.set(s * 0.60, s * 0.60, s * (isMist ? 1.25 : 2.5));
      d.mesh.lookAt(
        d.mesh.position.x + d.vx,
        d.mesh.position.y + d.vy,
        d.mesh.position.z + d.vz,
      );
      d.mesh.visible = true;
    }
  }

  const agents: EnemyShooterAgent[] = [];
  const agentsByKey = new Map<string, EnemyShooterAgent>();
  const rayTargetsOut: FpsRayTarget[] = [];
  const shotRayTargets: FpsRayTarget[] = [];
  const playerRayTarget: FpsRayTarget = {
    id: '__player__',
    agentId: '__player__',
    kind: 'npc',
    bounds: new THREE.Box3(),
  };

  const _muzzleWorld = new THREE.Vector3();
  const _aimTarget = new THREE.Vector3();
  const _shotDir = new THREE.Vector3();
  const _rayCheck = new THREE.Ray();
  const _boxHit = new THREE.Vector3();
  const _shooterPosScratch = new THREE.Vector3();

  let nextId = 1;
  let maxSniperExposure01 = 0;

  function clampInside(x: number, z: number): { x: number; z: number } {
    if (!bounds) return { x, z };
    return {
      x: THREE.MathUtils.clamp(x, bounds.minX, bounds.maxX),
      z: THREE.MathUtils.clamp(z, bounds.minZ, bounds.maxZ),
    };
  }

  /** Release everything an agent owns beyond the shared kit. */
  function disposeAgentVisuals(ag: EnemyShooterAgent) {
    disposeEnemyCarbineVisual(ag.gunVisual);
    if (ag.jacketMatOwned) {
      ag.jacketMatOwned.dispose();
      ag.jacketMatOwned = null;
    }
  }

  function pruneCorpses() {
    let deadCount = 0;
    let firstDead = -1;
    for (let i = 0; i < agents.length; i++) {
      if (!agents[i].alive) {
        deadCount++;
        if (firstDead === -1) firstDead = i;
      }
    }
    while (deadCount > MAX_CORPSES && firstDead >= 0) {
      const dead = agents[firstDead];
      root.remove(dead.root);
      if (dead.headDetached) root.remove(dead.headPivot);
      if (dead.sniperLaser) root.remove(dead.sniperLaser);
      disposeAgentVisuals(dead);
      agentsByKey.delete(dead.key);
      agents.splice(firstDead, 1);
      deadCount--;
      firstDead = agents.findIndex((a) => !a.alive);
    }
  }

  function mkMesh(geo: THREE.BufferGeometry, mat: THREE.Material, shadow = true): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = shadow;
    m.receiveShadow = true;
    return m;
  }

  function poseLivingShooter(ag: EnemyShooterAgent, moveSpeed: number, elapsed: number) {
    const stunned = ag.stunTimer > 0;
    const stride = moveSpeed > 0.2 ? Math.sin(ag.gaitPhase) : 0;
    const swing = moveSpeed > 0.2 ? Math.cos(ag.gaitPhase) : 0;
    const legAmp = moveSpeed > 0.2 ? 0.42 : 0.02;

    const staggerDur = ag.staggerDuration > 0.01 ? ag.staggerDuration : 0.22;
    const stagger01 =
      ag.staggerTimer > 0 ? Math.pow(Math.min(1, ag.staggerTimer / staggerDur), 0.72) : 0;
    const rk = ag.reactionKind;
    const kneeBuckle = ag.pelvisDip * stagger01;

    const lHipX = (stunned ? -0.32 : -stride * legAmp) - kneeBuckle * 0.45;
    const rHipX = (stunned ? -0.22 : stride * legAmp) - kneeBuckle * 0.45;
    const lKneeX = (stunned ? 0.62 : 0.10 + Math.max(0, swing) * 0.46) + kneeBuckle;
    const rKneeX = (stunned ? 0.54 : 0.10 + Math.max(0, -swing) * 0.46) + kneeBuckle;

    ag.leftHipPivot.rotation.set(lHipX, 0, -0.02);
    ag.leftKneePivot.rotation.set(lKneeX, 0, 0);
    ag.rightHipPivot.rotation.set(rHipX, 0, 0.02);
    ag.rightKneePivot.rotation.set(rKneeX, 0, 0);

    const downL = THIGH_L * Math.cos(lHipX) + SHIN_L * Math.cos(lHipX + lKneeX) + BOOT_H;
    const downR = THIGH_L * Math.cos(rHipX) + SHIN_L * Math.cos(rHipX + rKneeX) + BOOT_H;
    ag.pelvisPivot.position.set(0, stunned ? Math.max(downL, downR) * 0.72 : Math.max(downL, downR), 0);
    ag.pelvisPivot.rotation.set(stunned ? 0.36 : 0, 0, stride * 0.03);

    const headRoll =
      rk === 'head_left'
        ? -0.48 * stagger01
        : rk === 'head_right'
          ? 0.48 * stagger01
          : rk === 'slash'
            ? 0.24 * stagger01
            : 0;
    const aimRaise = ag.aimRamp;
    ag.spinePivot.rotation.set(
      (stunned ? 0.42 : 0.08) + ag.flinchPitch * stagger01,
      Math.sin(elapsed * 0.8 + ag.id) * 0.03 + ag.flinchYaw * stagger01,
      headRoll * 0.35,
    );
    ag.headPivot.rotation.set(
      (stunned ? -0.25 : -0.04) + ag.flinchPitch * 1.2 * stagger01,
      -ag.flinchYaw * (rk === 'head_left' || rk === 'head_right' ? 1.15 : 0.7) * stagger01,
      headRoll,
    );

    const recoilTilt = ag.gunVisual.ledFirePulse * 0.16;
    if (stagger01 > 0.2 && (rk === 'head_left' || rk === 'head_right' || rk === 'overhead')) {
      ag.rightShoulderPivot.rotation.set(-1.65 * stagger01, -0.22, 0.24);
      ag.leftShoulderPivot.rotation.set(-1.72 * stagger01, 0.28, -0.24);
    } else if (stagger01 > 0.2 && (rk === 'chest_stab' || rk === 'underhand')) {
      ag.rightShoulderPivot.rotation.set(-0.92 * stagger01, -0.48, -0.14);
      ag.leftShoulderPivot.rotation.set(-0.96 * stagger01, 0.48, 0.14);
    } else {
      ag.rightShoulderPivot.rotation.set(
        (stunned ? -0.25 : THREE.MathUtils.lerp(-0.52, -1.28, aimRaise)) + recoilTilt - stagger01 * 0.25,
        -0.14,
        0.06,
      );
      ag.leftShoulderPivot.rotation.set(
        (stunned ? -0.3 : THREE.MathUtils.lerp(-0.62, -1.22, aimRaise)) + recoilTilt - stagger01 * 0.20,
        0.34,
        -0.12,
      );
    }

    // COVER DUCK (skilled AI): crouch behind the cover box — pelvis drops,
    // knees fold, spine hunches. Eased by the AI (ag.coverDuck 0..1).
    if (ag.coverDuck > 0.01) {
      const duck = ag.coverDuck;
      ag.pelvisPivot.position.y -= 0.37 * duck;
      ag.leftKneePivot.rotation.x += 0.58 * duck;
      ag.rightKneePivot.rotation.x += 0.58 * duck;
      ag.leftHipPivot.rotation.x -= 0.34 * duck;
      ag.rightHipPivot.rotation.x -= 0.34 * duck;
      ag.spinePivot.rotation.x += 0.30 * duck;
      ag.headPivot.rotation.x -= 0.18 * duck;
    }

    // KNIFE RUSHER: blade arm carried high, pumps while charging; rears
    // back hard during the lunge wind-up.
    if (ag.behavior === 'rusher') {
      if (ag.lungeWind > 0) {
        ag.rightShoulderPivot.rotation.set(-2.5, -0.12, 0.18);
        ag.spinePivot.rotation.x -= 0.12;
      } else {
        ag.rightShoulderPivot.rotation.set(-1.04 + stride * 0.28, -0.08, 0.1);
      }
      ag.leftShoulderPivot.rotation.set(stride * 0.55 - 0.12, 0.1, -0.08);
    }

    // Keep elbows folded naturally into rifle / knife grip while alive
    ag.leftElbowPivot.rotation.set(-0.85, 0, 0);
    ag.rightElbowPivot.rotation.set(ag.behavior === 'rusher' ? -0.45 : -0.85, 0, 0);

    // 1L GUARD / BLOCK REFLEX: forearms cross up in front of head/throat, carbine canted high
    if (ag.guard01 > 0.01) {
      const g = ag.guard01;
      const mixG = (cur: number, target: number) => cur + (target - cur) * g;
      ag.leftShoulderPivot.rotation.set(
        mixG(ag.leftShoulderPivot.rotation.x, -1.68),
        mixG(ag.leftShoulderPivot.rotation.y, 0.56),
        mixG(ag.leftShoulderPivot.rotation.z, -0.48),
      );
      ag.leftElbowPivot.rotation.x = mixG(ag.leftElbowPivot.rotation.x, -2.05);
      ag.rightShoulderPivot.rotation.set(
        mixG(ag.rightShoulderPivot.rotation.x, -1.42),
        mixG(ag.rightShoulderPivot.rotation.y, -0.42),
        mixG(ag.rightShoulderPivot.rotation.z, 0.36),
      );
      ag.rightElbowPivot.rotation.x = mixG(ag.rightElbowPivot.rotation.x, -1.75);
      ag.spinePivot.rotation.x -= 0.14 * g;
      ag.headPivot.rotation.x += 0.14 * g;
    }

    // 1K CONCEDE POSES: slow heavy rise, one-hand head rub looking at player, weapon lowered limp, exit look-back shake
    if (ag.concedePhase !== 'none' && ag.concedePhase !== 'done') {
      if (ag.concedePhase === 'getup') {
        const up01 = THREE.MathUtils.clamp(ag.concedeTimer / 1.25, 0, 1);
        const s = up01 * up01 * (3 - 2 * up01);
        const crouch = 1 - s;
        ag.pelvisPivot.position.y = THREE.MathUtils.lerp(0.26, STAND_HIP_Y, s);
        ag.pelvisPivot.rotation.set(0.45 * crouch, 0, -0.18 * crouch);
        ag.leftHipPivot.rotation.x = -0.95 * crouch;
        ag.leftKneePivot.rotation.x = 1.65 * crouch;
        ag.rightHipPivot.rotation.x = -0.45 * crouch;
        ag.rightKneePivot.rotation.x = 1.20 * crouch;
        ag.spinePivot.rotation.set(0.48 * crouch + 0.12, 0, 0.08 * crouch);
        ag.headPivot.rotation.set(0.22 * crouch, 0, 0);
        ag.leftShoulderPivot.rotation.set(-0.22, 0.14, 0.20);
        ag.leftElbowPivot.rotation.x = -0.35;
        ag.rightShoulderPivot.rotation.set(-0.72 * s - 0.35 * crouch, -0.16, 0.12);
        ag.rightElbowPivot.rotation.x = -1.15 * s - 0.55 * crouch;
      } else if (ag.concedePhase === 'head_rub') {
        const rubOsc = Math.sin(elapsed * 5.2 + ag.id) * 0.12;
        ag.spinePivot.rotation.set(0.14, 0, 0.05);
        ag.headPivot.rotation.set(0.12 + rubOsc * 0.25, 0, -0.12 + rubOsc * 0.35);
        // Right hand up rubbing forehead/temple in defeat
        ag.rightShoulderPivot.rotation.set(-2.15 + rubOsc * 0.28, -0.28, -0.24);
        ag.rightElbowPivot.rotation.x = -2.18 + rubOsc * 0.18;
        // Weapon lowered respectfully at left side
        ag.leftShoulderPivot.rotation.set(-0.18, 0.12, 0.18);
        ag.leftElbowPivot.rotation.x = -0.32;
      } else if (ag.concedePhase === 'limp') {
        const limpCycle = Math.sin(ag.gaitPhase);
        const hitch = Math.max(0, -limpCycle);
        ag.pelvisPivot.position.y -= 0.09 * hitch;
        ag.pelvisPivot.rotation.set(0.08, 0, 0.11 * hitch);
        ag.leftHipPivot.rotation.x = -limpCycle * 0.36;
        ag.leftKneePivot.rotation.x = 0.18 + Math.max(0, limpCycle) * 0.44;
        ag.rightHipPivot.rotation.x = limpCycle * 0.16 - 0.12;
        ag.rightKneePivot.rotation.x = 0.26 + hitch * 0.30;
        ag.spinePivot.rotation.set(0.18 + 0.06 * hitch, 0, -0.12 * hitch);
        ag.headPivot.rotation.set(0.24, 0, 0.08 * hitch);
        ag.rightShoulderPivot.rotation.set(-0.16 + limpCycle * 0.10, -0.10, 0.12);
        ag.rightElbowPivot.rotation.x = -0.28;
        ag.leftShoulderPivot.rotation.set(-0.14 - limpCycle * 0.08, 0.12, -0.14);
        ag.leftElbowPivot.rotation.x = -0.30;
      } else if (ag.concedePhase === 'look_back') {
        const shake = Math.sin(ag.concedeHeadShake * 3.1) * 0.30;
        ag.spinePivot.rotation.set(0.14, 0, 0);
        ag.headPivot.rotation.set(0.06, shake, -0.04 + shake * 0.22);
        ag.rightShoulderPivot.rotation.set(-0.14, -0.10, 0.10);
        ag.rightElbowPivot.rotation.x = -0.25;
        ag.leftShoulderPivot.rotation.set(-0.12, 0.10, -0.12);
        ag.leftElbowPivot.rotation.x = -0.28;
      }
    }

    // FACE-PROTECT REFLEX (blast survivors): the shield arm flies up in
    // ~0.18 s (ag.shield01 envelope), holds a beat, drops. The pose depends
    // on the weapon in his hands: a one-handed fighter (knife) shields
    // with his free hand beside his face, weapon hand untouched; a
    // two-handed long gun is tucked down by the gun hand while the support
    // forearm crosses the face.
    if (ag.shield01 > 0.01) {
      const s = ag.shield01;
      const mix = (cur: number, target: number) => cur + (target - cur) * s;
      if (ag.behavior === 'rusher') {
        ag.leftShoulderPivot.rotation.set(
          mix(ag.leftShoulderPivot.rotation.x, -2.02),
          mix(ag.leftShoulderPivot.rotation.y, 0.28),
          mix(ag.leftShoulderPivot.rotation.z, -0.32),
        );
        ag.leftElbowPivot.rotation.x = mix(ag.leftElbowPivot.rotation.x, -0.38);
      } else {
        ag.leftShoulderPivot.rotation.set(
          mix(ag.leftShoulderPivot.rotation.x, -1.52),
          mix(ag.leftShoulderPivot.rotation.y, 0.62),
          mix(ag.leftShoulderPivot.rotation.z, -0.52),
        );
        ag.leftElbowPivot.rotation.x = mix(ag.leftElbowPivot.rotation.x, -2.28);
        ag.rightShoulderPivot.rotation.x = mix(ag.rightShoulderPivot.rotation.x, -0.6);
        ag.rightShoulderPivot.rotation.z = mix(ag.rightShoulderPivot.rotation.z, 0.3);
      }
      ag.headPivot.rotation.x -= 0.14 * s;
    }

    // BOMBER CORD PULL: gun hand comes off the (absent) weapon to the
    // center of his chest and yanks down — the readable tell.
    if (ag.cordPull01 > 0.01) {
      const s = ag.cordPull01;
      const mix = (cur: number, target: number) => cur + (target - cur) * s;
      ag.rightShoulderPivot.rotation.set(
        mix(ag.rightShoulderPivot.rotation.x, -0.88),
        mix(ag.rightShoulderPivot.rotation.y, -0.5),
        mix(ag.rightShoulderPivot.rotation.z, 0.32),
      );
      ag.rightElbowPivot.rotation.x = mix(ag.rightElbowPivot.rotation.x, -1.95);
      ag.spinePivot.rotation.x += 0.16 * s;
      ag.headPivot.rotation.x += 0.2 * s;
    }

    // Flowing trenchcoat tails & scarf — billow behind stride/charge, flare on hit stagger & muzzle kick
    const spd01 = THREE.MathUtils.clamp(moveSpeed / 4.2, 0, 1.35);
    const flutter = Math.sin(elapsed * (4.5 + spd01 * 5.0) + ag.id * 1.9);
    const whip = stagger01 * 0.55 + recoilTilt * 0.9;
    const duckTuck = ag.coverDuck * 0.35;
    ag.coatBackPivot.rotation.set(
      -0.20 - spd01 * 0.54 - Math.abs(stride) * 0.24 - whip * 0.45 - duckTuck + flutter * 0.08,
      0,
      stride * 0.16 + flutter * 0.07,
    );
    ag.coatLeftPivot.rotation.set(
      -0.06 - spd01 * 0.22 - Math.max(0, -stride) * 0.30,
      0,
      -0.18 - spd01 * 0.22 - whip * 0.26 - duckTuck * 0.4 + flutter * 0.07,
    );
    ag.coatRightPivot.rotation.set(
      -0.06 - spd01 * 0.22 - Math.max(0, stride) * 0.30,
      0,
      0.18 + spd01 * 0.22 + whip * 0.26 + duckTuck * 0.4 - flutter * 0.07,
    );
    ag.scarfPivot.rotation.set(
      -0.30 - spd01 * 0.68 - whip * 0.5 + Math.sin(elapsed * 6.8 + ag.id) * 0.15,
      Math.sin(elapsed * 4.2 + ag.id * 2.3) * 0.18,
      stride * 0.22 + flutter * 0.12,
    );

    ag.root.position.set(ag.x, ag.y, ag.z);
    ag.root.rotation.set(0, ag.yaw, 0);
  }

  function poseDyingShooter(ag: EnemyShooterAgent, dt: number) {
    // RAGDOLL INIT (once, on first dying frame): seed the settle springs
    // from the killing blow's impulse. Channels: 0/2 hip swing, 1/3 knee
    // fold, 4/5 arm flop, 6 spine twist, 7 head loll. Perf cap: if many
    // bodies are already settling, this one snaps straight to its rest pose.
    if (ag.deathProgress < 0.92) {
      ag.rayBox.min.set(ag.x - 0.45, ag.y, ag.z - 0.45);
      ag.rayBox.max.set(ag.x + 0.45, ag.y + 1.05 * ag.bodyScale, ag.z + 0.45);
    }

    if (!ag.ragInit) {
      ag.ragInit = true;
      let settling = 0;
      for (let i = 0; i < agents.length; i++) {
        const o = agents[i];
        if (o !== ag && o.dying && o.ragInit && !o.ragSettled) settling++;
      }
      const str = ag.ragImpStr;
      // Muse gore pass + Deliverable 3B: shooters inherit cumulative shot impulse.
      ag.ragSlideVx = ag.ragImpX * (1.5 + str * 1.65);
      ag.ragSlideVz = ag.ragImpZ * (1.5 + str * 1.65);
      ag.ragTgt[0] = (rand() - 0.5) * 0.85;
      ag.ragTgt[1] = 0.2 + rand() * 1.0;
      ag.ragTgt[2] = (rand() - 0.5) * 0.85;
      ag.ragTgt[3] = 0.15 + rand() * 1.05;
      ag.ragTgt[4] = (0.3 + rand() * 1.0) * (rand() < 0.5 ? -1 : 1);
      ag.ragTgt[5] = (0.3 + rand() * 1.0) * (rand() < 0.5 ? -1 : 1);
      ag.ragTgt[6] = (rand() - 0.5) * 0.85;
      ag.ragTgt[7] = 0.15 + rand() * 0.6;
      for (let c = 0; c < 8; c++) {
        ag.ragVel[c] = (rand() - 0.5) * (2.0 + str * 2.9);
        ag.ragCur[c] = 0;
      }
      if (ag.buckle01 > 0.15) {
        ag.ragCur[0] = -0.72 * ag.buckle01;
        ag.ragCur[1] = 1.45 * ag.buckle01;
        ag.ragCur[2] = 0.45 * ag.buckle01;
        ag.ragCur[3] = 1.25 * ag.buckle01;
      }
      // HIT-LOCATION FIDELITY: fold from the struck channel (same law as zombies)
      if (ag.hitZone === 'head') {
        ag.ragVel[7] += (ag.hitFromFront ? 1 : -1) * (2.4 + str * 1.6);
        ag.ragVel[6] += (rand() - 0.5) * 1.2;
      } else if (ag.hitZone === 'chest') {
        ag.ragVel[6] += (rand() < 0.5 ? -1 : 1) * (1.4 + str * 0.7);
        ag.ragVel[4] += (rand() - 0.5) * 1.4;
        ag.ragVel[5] += (rand() - 0.5) * 1.4;
      } else if (ag.hitZone === 'limb') {
        ag.ragVel[0] += (rand() - 0.5) * 2.2;
        ag.ragVel[1] += 1.6 + rand() * 1.2;
        ag.ragVel[2] += (rand() - 0.5) * 2.2;
        ag.ragVel[3] += 1.6 + rand() * 1.2;
      }
      if (settling >= 10) {
        ag.ragT = 2.4;
        for (let c = 0; c < 8; c++) ag.ragCur[c] = ag.ragTgt[c];
      }
    }

    ag.deathProgress = Math.min(1, ag.deathProgress + dt / 0.56);
    const u = ag.deathProgress;
    const fall01 = u < 0.85 ? (u / 0.85) ** 2 : 1.0 - Math.sin(((u - 0.85) / 0.15) * Math.PI) * 0.025;
    const curPitch = ag.fallDir * (Math.PI * 0.5) * fall01;
    const cosP = Math.max(0, Math.cos(curPitch));
    const pelvisY = 0.115 + (STAND_HIP_Y - 0.115) * cosP;

    // Body slides along the killing impulse while it falls — resolved against
    // real geometry: striking a crate/wall/railing kills the slide into THAT
    // surface and picks up tumble (specific collision, not a generic fall).
    if (u < 1 && (Math.abs(ag.ragSlideVx) > 0.02 || Math.abs(ag.ragSlideVz) > 0.02)) {
      const sc = clampInside(ag.x + ag.ragSlideVx * dt, ag.z + ag.ragSlideVz * dt);
      const res = collisionWorld.resolveCircleAtY(sc.x, ag.y, sc.z, SHOOTER_RADIUS, 1.74);
      const fin = clampInside(res.x, res.z);
      ag.x = fin.x;
      ag.z = fin.z;
      if (res.hit) {
        ag.ragSlideVx *= 0.3;
        ag.ragSlideVz *= 0.3;
        ag.ragTumbleZ += (rand() - 0.5) * 0.55;
        ag.ragVel[6] += (rand() - 0.5) * 1.6;
      }
      const damp = Math.exp(-3.4 * dt);
      ag.ragSlideVx *= damp;
      ag.ragSlideVz *= damp;
    }

    ag.pelvisPivot.position.set(0, pelvisY, ag.fallDir * 0.14 * Math.sin(Math.abs(curPitch)));
    ag.pelvisPivot.rotation.set(curPitch, 0, ag.fallRoll * 0.20 * fall01);
    ag.spinePivot.rotation.set(0, 0, ag.fallRoll * 0.08 * fall01);
    if (!ag.headDetached) {
      ag.headPivot.rotation.set(0, ag.fallRoll * 0.35 * fall01, 0);
    }
    ag.leftHipPivot.rotation.set(0, 0, -0.10 * fall01);
    ag.leftKneePivot.rotation.set(0.14 * fall01, 0, 0);
    ag.rightHipPivot.rotation.set(0, 0, 0.12 * fall01);
    ag.rightKneePivot.rotation.set(0.18 * fall01, 0, 0);
    ag.leftShoulderPivot.rotation.set(0, 0, (-0.54 - ag.fallRoll * 0.2) * fall01);
    ag.rightShoulderPivot.rotation.set(0, 0, (0.56 + ag.fallRoll * 0.2) * fall01);
    ag.leftElbowPivot.rotation.set(THREE.MathUtils.lerp(-0.85, -0.22, fall01), 0, 0);
    ag.rightElbowPivot.rotation.set(THREE.MathUtils.lerp(-0.85, -0.18, fall01), 0, 0);

    // RAGDOLL SETTLE (active from mid-fall onward so limbs, elbows, head, & coat flop naturally!)
    // Muse gore pass: damping 6.4 -> 5.2 (floppier), settle 1.8 -> 2.2 s.
    if (u >= 0.5 && !ag.ragSettled) {
      ag.ragT += dt;
      const stiff = 28;
      const dampC = 5.2;
      for (let c = 0; c < 8; c++) {
        const acc = (ag.ragTgt[c] - ag.ragCur[c]) * stiff - ag.ragVel[c] * dampC;
        ag.ragVel[c] += acc * dt;
        ag.ragCur[c] += ag.ragVel[c] * dt;
      }
      const bounce =
        u >= 0.85 ? Math.exp(-2.8 * Math.max(0, ag.ragT - 0.2)) * Math.sin(ag.ragT * 17) * 0.032 : 0;
      ag.pelvisPivot.position.y = pelvisY + Math.abs(bounce);
      ag.leftHipPivot.rotation.set(ag.ragCur[0], 0, -0.12);
      ag.leftKneePivot.rotation.set(Math.max(0.05, 0.14 + ag.ragCur[1]), 0, 0);
      ag.rightHipPivot.rotation.set(ag.ragCur[2], 0, 0.14);
      ag.rightKneePivot.rotation.set(Math.max(0.05, 0.18 + ag.ragCur[3]), 0, 0);
      ag.leftShoulderPivot.rotation.set(ag.ragCur[4] * 0.45, 0, -0.54 - ag.fallRoll * 0.2 + ag.ragCur[4] * 0.72);
      ag.rightShoulderPivot.rotation.set(ag.ragCur[5] * 0.45, 0, 0.56 + ag.fallRoll * 0.2 + ag.ragCur[5] * 0.72);
      ag.leftElbowPivot.rotation.set(-0.18 - Math.abs(ag.ragCur[4]) * 0.55, 0, 0.14 * fall01);
      ag.rightElbowPivot.rotation.set(-0.18 - Math.abs(ag.ragCur[5]) * 0.55, 0, -0.14 * fall01);
      ag.spinePivot.rotation.set(0, ag.ragCur[6] * 0.78, ag.fallRoll * 0.12);
      if (!ag.headDetached) {
        ag.headPivot.rotation.set(ag.ragCur[7] * 0.6, ag.fallRoll * 0.4 + ag.ragCur[7] * 0.5, ag.ragCur[7] * 0.35);
      }
      if (ag.ragT > 2.2) ag.ragSettled = true;
    }

    // Flowing trenchcoat tails & scarf billow upward during collapse, then drape over floor
    const midBillow = Math.sin(Math.min(1, u) * Math.PI) * 1.05;
    const drapeSign = ag.fallDir > 0 ? 1 : -1;
    ag.coatBackPivot.rotation.set(-0.24 - midBillow * 0.92 + drapeSign * 0.20 * fall01, 0, ag.ragCur[6] * 0.38);
    ag.coatLeftPivot.rotation.set(-0.14 * fall01, 0, -0.36 * fall01 - midBillow * 0.68);
    ag.coatRightPivot.rotation.set(-0.14 * fall01, 0, 0.36 * fall01 + midBillow * 0.68);
    ag.scarfPivot.rotation.set(-0.48 - midBillow * 1.15 + drapeSign * 0.26 * fall01, ag.ragCur[7] * 0.4, ag.ragCur[6] * 0.5);

    if (u > 0.42 && ag.bloodPoolRadius >= 0) {
      ag.bloodPool.visible = true;
      ag.bloodPool.position.set(0, 0.006, ag.fallDir * 0.38 * ag.bodyScale);
      // The pool keeps spreading under a settled body (realism pass)
      const poolTarget = u >= 1 ? 0.98 : 0.72;
      ag.bloodPoolRadius = THREE.MathUtils.lerp(ag.bloodPoolRadius, poolTarget, 1 - Math.exp(-1.4 * dt));
      ag.bloodPool.scale.setScalar(ag.bloodPoolRadius);
    }
    ag.root.position.set(ag.x, ag.y, ag.z);
    // Tumble roll earned from wall strikes + edge drops (set by the update loop)
    ag.root.rotation.set(0, ag.yaw, THREE.MathUtils.clamp(ag.ragTumbleZ, -1.1, 1.1) * fall01);
  }

  /**
   * Knockdown pose for a LIVING shooter bowled over by a flying body: fast
   * fall to the floor plane, a beat down, then a rise as knockdownT runs out.
   * Applied after poseLivingShooter while knockdownT > 0.
   */
  function poseShooterKnockdown(ag: EnemyShooterAgent) {
    const total = Math.max(0.2, ag.knockdownMax);
    const elapsedKd = total - ag.knockdownT;
    const smooth = (t: number) => {
      const c = THREE.MathUtils.clamp(t, 0, 1);
      return c * c * (3 - 2 * c);
    };
    const down01 = smooth(elapsedKd / 0.22) * (ag.knockdownT < 0.55 ? smooth(ag.knockdownT / 0.55) : 1);
    if (down01 <= 0.001) return;
    const lift = THREE.MathUtils.clamp(ag.bashLift01, 0, 1) * down01;
    const pitch = ag.knockdownDir * (Math.PI * 0.5 - 0.42 * lift) * down01;
    const cosP = Math.max(0, Math.cos(pitch));
    ag.pelvisPivot.position.set(
      0,
      0.115 + (STAND_HIP_Y - 0.115) * cosP,
      ag.knockdownDir * 0.14 * Math.sin(Math.abs(pitch)),
    );
    ag.pelvisPivot.rotation.set(pitch, 0, ag.knockdownRoll * down01 * (1 - lift * 0.85));
    ag.headPivot.rotation.set(
      0.32 * down01 * (1 - lift) - 0.14 * lift,
      0,
      ag.knockdownRoll * 0.45 * down01 * (1 - lift),
    );
    ag.leftHipPivot.rotation.x = 0.45 * down01;
    ag.leftKneePivot.rotation.x = 0.55 * down01;
    ag.rightHipPivot.rotation.x = -0.3 * down01;
    ag.rightKneePivot.rotation.x = 0.7 * down01;
  }

  function poseShooterBuckle(ag: EnemyShooterAgent) {
    const b = THREE.MathUtils.clamp(ag.buckle01, 0, 1);
    if (b <= 0.01) return;
    const s = ag.buckleSide;
    ag.pelvisPivot.position.y -= 0.36 * b * ag.bodyScale;
    ag.spinePivot.rotation.x += 0.34 * b;
    ag.spinePivot.rotation.z += s * 0.14 * b;
    ag.headPivot.rotation.x += 0.16 * b;
    if (s < 0) {
      ag.leftHipPivot.rotation.x = THREE.MathUtils.lerp(ag.leftHipPivot.rotation.x, -0.84, b);
      ag.leftKneePivot.rotation.x = THREE.MathUtils.lerp(ag.leftKneePivot.rotation.x, 1.50, b);
      ag.rightHipPivot.rotation.x = THREE.MathUtils.lerp(ag.rightHipPivot.rotation.x, 0.50, b);
      ag.rightKneePivot.rotation.x = THREE.MathUtils.lerp(ag.rightKneePivot.rotation.x, 1.20, b);
    } else {
      ag.rightHipPivot.rotation.x = THREE.MathUtils.lerp(ag.rightHipPivot.rotation.x, -0.84, b);
      ag.rightKneePivot.rotation.x = THREE.MathUtils.lerp(ag.rightKneePivot.rotation.x, 1.50, b);
      ag.leftHipPivot.rotation.x = THREE.MathUtils.lerp(ag.leftHipPivot.rotation.x, 0.50, b);
      ag.leftKneePivot.rotation.x = THREE.MathUtils.lerp(ag.leftKneePivot.rotation.x, 1.20, b);
    }
    ag.leftShoulderPivot.rotation.x -= 0.42 * b;
    ag.rightShoulderPivot.rotation.x -= 0.32 * b;
  }

  function poseShooterExecution(ag: EnemyShooterAgent) {
    const t = ag.execTime;
    const stg = THREE.MathUtils.clamp(ag.execStruggle01, 0, 1);
    const limp = 1 - stg;
    const pulse = THREE.MathUtils.clamp(ag.execImpact01, 0, 1);
    if (
      ag.execMode === 'choke_lift' ||
      ag.execMode === 'choke_drive' ||
      ag.execMode === 'choke_wall' ||
      ag.execMode === 'choke_twist'
    ) {
      const kickA = Math.sin(t * 24) * 0.52 * stg;
      const kickB = Math.cos(t * 21) * 0.46 * stg;
      const claw = Math.sin(t * 28) * 0.32 * stg;
      if (ag.execMode === 'choke_lift') {
        ag.pelvisPivot.position.y = STAND_HIP_Y + ag.execLiftY * 0.22;
        ag.leftHipPivot.rotation.x = -0.35 + kickA;
        ag.leftKneePivot.rotation.x = 0.55 + Math.abs(kickA) * 0.6;
        ag.rightHipPivot.rotation.x = -0.25 + kickB;
        ag.rightKneePivot.rotation.x = 0.65 + Math.abs(kickB) * 0.5;
      } else if (ag.execMode === 'choke_drive') {
        ag.pelvisPivot.position.y = STAND_HIP_Y * 0.56 - 0.14 * limp;
        ag.leftHipPivot.rotation.x = -0.82;
        ag.leftKneePivot.rotation.x = 1.52;
        ag.rightHipPivot.rotation.x = 0.42;
        ag.rightKneePivot.rotation.x = 1.38;
      } else {
        ag.pelvisPivot.position.y = STAND_HIP_Y - 0.08 * limp;
        ag.leftHipPivot.rotation.x = kickA * 0.45;
        ag.leftKneePivot.rotation.x = 0.28 + Math.abs(kickA) * 0.35;
        ag.rightHipPivot.rotation.x = kickB * 0.45;
        ag.rightKneePivot.rotation.x = 0.24 + Math.abs(kickB) * 0.35;
      }
      const twist =
        ag.execMode === 'choke_twist' ? Math.sin(t * 14) * 0.48 * (0.4 + 0.6 * stg) : claw * 0.4;
      ag.spinePivot.rotation.set(-0.20 * stg + 0.26 * limp, twist, Math.sin(t * 17) * 0.12 * stg);
      ag.headPivot.rotation.set(
        -0.28 * stg + 0.42 * limp + Math.sin(t * 19) * 0.10 * stg,
        Math.cos(t * 11) * 0.16 * stg,
        Math.sin(t * 15) * 0.14 * stg,
      );
      ag.leftShoulderPivot.rotation.set(-1.32 * stg + 0.25 * limp + claw, 0.25 * stg, 0.42 * stg);
      ag.leftElbowPivot.rotation.x = -1.45 * stg - 0.25 * limp;
      ag.rightShoulderPivot.rotation.set(-1.26 * stg + 0.25 * limp - claw, -0.25 * stg, -0.42 * stg);
      ag.rightElbowPivot.rotation.x = -1.40 * stg - 0.25 * limp;
    } else if (ag.execMode === 'knife_flurry' || ag.execMode === 'punch_flurry') {
      ag.pelvisPivot.position.y = STAND_HIP_Y * (ag.execMode === 'knife_flurry' ? 0.56 : 0.88);
      ag.leftHipPivot.rotation.x = ag.execMode === 'knife_flurry' ? -0.82 : -0.18;
      ag.leftKneePivot.rotation.x = ag.execMode === 'knife_flurry' ? 1.50 : 0.42;
      ag.rightHipPivot.rotation.x = ag.execMode === 'knife_flurry' ? 0.42 : 0.18;
      ag.rightKneePivot.rotation.x = ag.execMode === 'knife_flurry' ? 1.38 : 0.36;
      const headDmg = THREE.MathUtils.clamp(ag.execHeadDmg01, 0, 1);
      ag.spinePivot.rotation.set(0.28 + pulse * 0.22, Math.sin(t * 18) * 0.14 * pulse, 0);
      ag.headPivot.rotation.set(-0.38 * pulse + 0.28 * headDmg, Math.sin(t * 23) * 0.24 * pulse, Math.cos(t * 19) * 0.20 * pulse);
      ag.leftShoulderPivot.rotation.set(-0.78 + Math.sin(t * 22) * 0.25 * stg, 0.18, 0.25);
      ag.rightShoulderPivot.rotation.set(-0.72 - Math.cos(t * 22) * 0.25 * stg, -0.18, -0.25);
    } else {
      ag.pelvisPivot.position.y = STAND_HIP_Y * 0.94;
      ag.spinePivot.rotation.set(0.14, 0, Math.sin(t * 14) * 0.08 * stg);
      ag.headPivot.rotation.set(0.12, 0, Math.sin(t * 12) * 0.08 * stg);
      ag.leftShoulderPivot.rotation.set(-0.92 + Math.sin(t * 18) * 0.18 * stg, 0.22, 0.28);
      ag.rightShoulderPivot.rotation.set(-0.88 + Math.cos(t * 18) * 0.18 * stg, -0.22, -0.28);
    }
  }

  const spawnShooterAt = (
    rawX: number,
    rawZ: number,
    opts?: EnemyShooterSpawnOpts,
  ): EnemyShooterAgent | null => {
    const c0 = clampInside(rawX, rawZ);
    const spawnY = opts?.y ?? 0;
    const role: ShooterRole = opts?.role ?? 'ground';
    const behavior: ShooterBehavior = opts?.behavior ?? 'standard';
    const skilled = opts?.skilled ?? false;
    const faction: ShooterFaction = opts?.faction ?? 'rival';
    const res =
      role === 'sniper'
        ? { x: c0.x, z: c0.z }
        : collisionWorld.resolveCircleAtY(c0.x, spawnY, c0.z, SHOOTER_RADIUS + 0.08, 1.74);
    const c1 = clampInside(res.x, res.z);
    const id = nextId++;
    const key = `shooter_${id}`;
    const hp = opts?.hp ?? (role === 'sniper' ? 70 : 95);
    const weaponId = opts?.weaponId ?? (role === 'sniper' ? 'service_carbine' : rand() < 0.45 ? 'full_auto_carbine' : 'service_carbine');
    const yaw = opts?.facingYaw ?? rand() * Math.PI * 2;
    const bodyScale = 0.96 + rand() * 0.08;

    const agentRoot = new THREE.Group();
    agentRoot.name = `EnemyShooter_${role}_${id}`;
    agentRoot.position.set(c1.x, spawnY, c1.z);
    agentRoot.rotation.set(0, yaw, 0);

    const rig = new THREE.Group();
    rig.scale.setScalar(bodyScale);
    agentRoot.add(rig);

    const pelvisPivot = new THREE.Group();
    pelvisPivot.position.set(0, STAND_HIP_Y, 0);
    rig.add(pelvisPivot);

    const pelvisMesh = mkMesh(geos.pelvis, mats.pants);
    pelvisPivot.add(pelvisMesh);

    const buildLeg = (side: -1 | 1) => {
      const hipPivot = new THREE.Group();
      hipPivot.position.set(side * 0.095, -0.04, 0);
      pelvisPivot.add(hipPivot);
      const thigh = mkMesh(geos.thigh, mats.pants);
      thigh.position.set(0, -THIGH_L * 0.5, 0);
      hipPivot.add(thigh);
      const kneePivot = new THREE.Group();
      kneePivot.position.set(0, -THIGH_L, 0);
      hipPivot.add(kneePivot);
      const shin = mkMesh(geos.shin, mats.pants);
      shin.position.set(0, -SHIN_L * 0.5, 0);
      kneePivot.add(shin);
      const boot = mkMesh(geos.boot, mats.boot);
      boot.position.set(0, -SHIN_L - BOOT_H * 0.5, 0.04);
      kneePivot.add(boot);
      return { hipPivot, kneePivot };
    };
    const lLeg = buildLeg(-1);
    const rLeg = buildLeg(1);

    const spinePivot = new THREE.Group();
    spinePivot.position.set(0, 0.07, 0);
    pelvisPivot.add(spinePivot);

    // GRAPHICS PUNCH-UP: per-agent variation — cloned jacket with jittered
    // tone/roughness (ground shooters), random skin tone, helmet finish and
    // vest wear, so no two men in a wave shade identically.
    let jacketMatOwned: THREE.Material | null = null;
    let jacketMat: THREE.Material;
    if (role === 'sniper') {
      jacketMat = mats.sniperCloak;
    } else {
      const clone = jacketMats[faction].clone();
      clone.color.offsetHSL(0, (rand() - 0.5) * 0.04, (rand() - 0.5) * 0.07);
      clone.roughness = THREE.MathUtils.clamp(clone.roughness + (rand() - 0.5) * 0.14, 0.6, 0.95);
      jacketMatOwned = clone;
      jacketMat = clone;
    }
    const skinMat = skinMats[Math.floor(rand() * skinMats.length)];
    const helmetMat = helmetMats[Math.floor(rand() * helmetMats.length)];
    const vestMat = rand() < 0.5 ? mats.vest : mats.vestWorn;
    const torso = mkMesh(geos.torso, jacketMat);
    torso.position.set(0, 0.24, 0);
    spinePivot.add(torso);
    const vest = mkMesh(geos.rigVest, vestMat);
    vest.position.set(0, 0.26, 0.01);
    spinePivot.add(vest);

    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.50, 0.02);
    spinePivot.add(headPivot);
    const head = mkMesh(geos.head, skinMat);
    head.position.set(0, 0.11, 0);
    headPivot.add(head);
    const helmet = mkMesh(geos.helmet, helmetMat);
    helmet.position.set(0, 0.15, -0.01);
    headPivot.add(helmet);
    const goggles = mkMesh(geos.goggles, mats.goggles, false);
    goggles.position.set(0, 0.13, 0.095);
    headPivot.add(goggles);

    // Flowing trenchcoat tails & tactical neck scarf (billow with movement & ragdoll collapse!)
    const coatBackPivot = new THREE.Group();
    coatBackPivot.position.set(0, 0.08, -0.10);
    spinePivot.add(coatBackPivot);
    const coatBackMesh = mkMesh(geos.coatTailBack, jacketMat, false);
    coatBackPivot.add(coatBackMesh);

    const coatLeftPivot = new THREE.Group();
    coatLeftPivot.position.set(-0.155, 0.08, -0.01);
    spinePivot.add(coatLeftPivot);
    const coatLeftMesh = mkMesh(geos.coatTailSide, jacketMat, false);
    coatLeftMesh.rotation.y = -Math.PI * 0.5;
    coatLeftPivot.add(coatLeftMesh);

    const coatRightPivot = new THREE.Group();
    coatRightPivot.position.set(0.155, 0.08, -0.01);
    spinePivot.add(coatRightPivot);
    const coatRightMesh = mkMesh(geos.coatTailSide, jacketMat, false);
    coatRightMesh.rotation.y = Math.PI * 0.5;
    coatRightPivot.add(coatRightMesh);

    const scarfPivot = new THREE.Group();
    scarfPivot.position.set(0.055, 0.47, -0.07);
    spinePivot.add(scarfPivot);
    const scarfMesh = mkMesh(geos.scarfTail, role === 'sniper' ? mats.sniperCloak : mats.vest, false);
    scarfPivot.add(scarfMesh);

    const leftShoulderPivot = new THREE.Group();
    leftShoulderPivot.position.set(-0.21, 0.42, 0.02);
    spinePivot.add(leftShoulderPivot);
    const lUpper = mkMesh(geos.upperArm, jacketMat);
    lUpper.position.set(0, -0.14, 0);
    leftShoulderPivot.add(lUpper);
    const leftElbowPivot = new THREE.Group();
    leftElbowPivot.position.set(0, -0.26, 0);
    leftElbowPivot.rotation.x = -0.85;
    leftShoulderPivot.add(leftElbowPivot);
    const lFore = mkMesh(geos.forearm, jacketMat);
    lFore.position.set(0, -0.125, 0);
    leftElbowPivot.add(lFore);

    const rightShoulderPivot = new THREE.Group();
    rightShoulderPivot.position.set(0.21, 0.42, 0.02);
    spinePivot.add(rightShoulderPivot);
    const rUpper = mkMesh(geos.upperArm, jacketMat);
    rUpper.position.set(0, -0.14, 0);
    rightShoulderPivot.add(rUpper);
    const rightElbowPivot = new THREE.Group();
    rightElbowPivot.position.set(0, -0.26, 0);
    rightElbowPivot.rotation.x = -0.85;
    rightShoulderPivot.add(rightElbowPivot);
    const rFore = mkMesh(geos.forearm, jacketMat);
    rFore.position.set(0, -0.125, 0);
    rightElbowPivot.add(rFore);

    const gunVisual = createEnemyCarbineVisual(role === 'sniper' ? 1.18 : 0.95, weaponId);
    gunVisual.root.position.set(-0.08, -0.22, role === 'sniper' ? 0.16 : 0.08);
    gunVisual.root.rotation.set(2.11, 0.06, 0);
    rightElbowPivot.add(gunVisual.root);

    // Knife rushers carry NO gun — blade in the gun hand instead.
    let knifeVisual: THREE.Group | null = null;
    if (behavior === 'rusher') {
      gunVisual.root.visible = false;
      knifeVisual = makeKnifeVisual();
      knifeVisual.position.set(-0.04, -0.22, 0.02);
      knifeVisual.rotation.set(1.65, 0, 0);
      rightElbowPivot.add(knifeVisual);
    }

    // BOMBER: no gun either — the C4 vest IS the weapon, worn over the rig
    // vest on the chest where it reads at distance.
    if (behavior === 'bomber') {
      gunVisual.root.visible = false;
      const c4Vest = makeC4VestVisual();
      c4Vest.position.set(0, 0.26, 0.135);
      spinePivot.add(c4Vest);
    }

    let sniperLaser: THREE.Mesh | null = null;
    let sniperGlint: THREE.Mesh | null = null;
    if (role === 'sniper') {
      sniperLaser = new THREE.Mesh(geos.sniperLaser, mats.sniperLaser);
      sniperLaser.visible = false;
      root.add(sniperLaser);
      sniperGlint = new THREE.Mesh(geos.sniperGlint, mats.sniperGlint);
      sniperGlint.position.set(-0.08, -0.18, 0.30);
      sniperGlint.visible = false;
      rightElbowPivot.add(sniperGlint);
    }

    const bloodPool = new THREE.Mesh(geos.bloodPool, mats.bloodPool);
    bloodPool.position.set(0, 0.006, 0);
    bloodPool.scale.setScalar(0.05);
    bloodPool.visible = false;
    agentRoot.add(bloodPool);

    root.add(agentRoot);

    const rayBox = new THREE.Box3();
    const rayTarget: FpsRayTarget = {
      id: key,
      agentId: key,
      kind: 'npc',
      bounds: rayBox,
    };

    // Spectrum magazine: depth rolled off the AMMO axis (deep carriers
    // reload rarely; light carriers run dry fast). Legacy shooters keep
    // magSize 0 = no magazine system at all.
    const specOpt = opts?.spectrum ?? null;
    const terrorOpt: ShooterTerrorClass = opts?.terrorClass ?? 'none';
    let magSize = 0;
    if (specOpt && behavior !== 'bomber') {
      magSize =
        terrorOpt === 'sprayer'
          ? 48
          : Math.round(
              THREE.MathUtils.lerp(
                weaponId === 'full_auto_carbine' ? 14 : 10,
                weaponId === 'full_auto_carbine' ? 44 : 30,
                specOpt.ammo,
              ),
            );
    }

    const ag: EnemyShooterAgent = {
      id,
      key,
      role,
      faction,
      x: c1.x,
      y: spawnY,
      z: c1.z,
      homeX: c1.x,
      homeY: spawnY,
      homeZ: c1.z,
      yaw,
      hp,
      maxHp: hp,
      alive: true,
      dying: false,
      deathProgress: 0,
      fallDir: rand() < 0.6 ? -1 : 1,
      fallRoll: (rand() - 0.5) * 1.2,
      staggerTimer: 0,
      staggerDuration: 0.22,
      stunTimer: opts?.stunSec ?? 0,
      knockbackVx: 0,
      knockbackVz: 0,
      reactionKind: null,
      pelvisDip: 0,
      flinchPitch: 0,
      flinchYaw: 0,
      weaponId,
      aimRamp: 0.2,
      sniperLockSec: 0,
      sniperCooldown: 0.5 + rand() * 0.5,
      relocateCooldown: 0,
      burstLeft: 0,
      burstCooldown: skilled ? 0.25 + rand() * 0.3 : 0.7 + rand() * 0.7,
      fireCooldown: 0,
      strafeSign: rand() < 0.5 ? -1 : 1,
      strafeTimer: 1.5 + rand() * 1.8,
      gaitPhase: rand() * Math.PI * 2,
      behavior,
      skilled,
      spec: specOpt,
      waveId: opts?.waveId ?? -1,
      isAce: opts?.isAce ?? false,
      terrorClass: terrorOpt,
      magSize,
      magLeft: magSize,
      reloadT: 0,
      shotsInBurst: 0,
      shieldT: 0,
      shield01: 0,
      emberContactT: 0,
      bellTargetX: 0,
      bellTargetZ: 0,
      bellTargetT: 0,
      cordPullT: 0,
      cordPull01: 0,
      detonated: false,
      pendingDetonate: false,
      jacketMatOwned,
      coverState: 0,
      coverPointIdx: -1,
      coverTimer: 0,
      coverBaseX: 0,
      coverBaseZ: 0,
      coverDuck: 0,
      peeksLeft: 0,
      flankSign: rand() < 0.5 ? -1 : 1,
      flankStuckT: 0,
      flankWpDist: 0,
      noLosT: 0,
      lungeCd: 0,
      lungeWind: 0,
      knifeVisual,
      knifePrevGuard: knifeVisual ? new THREE.Vector3() : null,
      knifePrevTip: knifeVisual ? new THREE.Vector3() : null,
      knifeCurrGuard: knifeVisual ? new THREE.Vector3() : null,
      knifeCurrTip: knifeVisual ? new THREE.Vector3() : null,
      ragInit: false,
      ragSettled: false,
      ragT: 0,
      ragImpX: 0,
      ragImpZ: 0,
      ragImpStr: 0.7,
      ragSlideVx: 0,
      ragSlideVz: 0,
      ragCur: new Float32Array(8),
      ragTgt: new Float32Array(8),
      ragVel: new Float32Array(8),
      prevX: c1.x,
      prevZ: c1.z,
      velX: 0,
      velZ: 0,
      speedNow: 0,
      hitZone: 'body',
      hitFromFront: true,
      knockdownT: 0,
      knockdownMax: 1,
      knockdownDir: -1,
      knockdownRoll: 0,
      bashLift01: 0,
      buckle01: 0,
      buckleTimer: 0,
      buckleSide: rand() < 0.5 ? -1 : 1,
      concedePhase: 'none',
      concedeTimer: 0,
      concedeHeadShake: 0,
      concedeExitX: c1.x,
      concedeExitZ: c1.z,
      concedeContagionUsed: false,
      guardT: 0,
      guard01: 0,
      grabWitnessT: 0,
      grabWitnessCount: 0,
      execMode: 'none',
      execStruggle01: 0,
      execHeadDmg01: 0,
      execLiftY: 0,
      execImpact01: 0,
      execTime: 0,
      ragAirThrown: false,
      ragThrownVy: 0,
      ragFallVy: 0,
      ragTumbleZ: 0,
      ragChainHits: 0,
      headHitCd: 0,
      headBlown: false,
      headDetached: false,
      headVx: 0,
      headVy: 0,
      headVz: 0,
      headRx: 0,
      headRz: 0,
      recentHitImpX: 0,
      recentHitImpZ: 0,
      recentHitImpAccum: 0,
      closeDmgAccum: 0,
      closeHeadDmgAccum: 0,
      severedLimbsMask: 0,
      bodyScale,
      bloodPoolRadius: 0.06,
      alerted: faction === 'rival' || role === 'sniper',
      root: agentRoot,
      pelvisPivot,
      spinePivot,
      headPivot,
      leftHipPivot: lLeg.hipPivot,
      leftKneePivot: lLeg.kneePivot,
      rightHipPivot: rLeg.hipPivot,
      rightKneePivot: rLeg.kneePivot,
      leftShoulderPivot,
      leftElbowPivot,
      rightShoulderPivot,
      rightElbowPivot,
      coatBackPivot,
      coatLeftPivot,
      coatRightPivot,
      scarfPivot,
      gunVisual,
      sniperLaser,
      sniperGlint,
      bloodPool,
      rayBox,
      rayTarget,
    };

    poseLivingShooter(ag, 0, 0);
    rayBox.min.set(ag.x - 0.38, ag.y, ag.z - 0.38);
    rayBox.max.set(ag.x + 0.38, ag.y + 1.78 * bodyScale, ag.z + 0.38);
    agents.push(ag);
    agentsByKey.set(key, ag);
    pruneCorpses();
    return ag;
  };

  /** Exact Cover Law check: ray vs world 3D geometry AND extraRayTargets / vehicle box */
  function isSniperRayOccludedByExtraTargets(
    ox: number,
    oy: number,
    oz: number,
    tx: number,
    ty: number,
    tz: number,
    playerDist: number,
    extraTargets?: readonly FpsRayTarget[],
  ): boolean {
    if (!extraTargets || extraTargets.length === 0) return false;
    _shotDir.set(tx - ox, ty - oy, tz - oz).normalize();
    _rayCheck.origin.set(ox, oy, oz);
    _rayCheck.direction.copy(_shotDir);
    for (let i = 0; i < extraTargets.length; i++) {
      const t = extraTargets[i];
      if (t.kind !== 'world') continue;
      const hit = _rayCheck.intersectBox(t.bounds, _boxHit);
      if (!hit) continue;
      const hd = hit.distanceTo(_rayCheck.origin);
      if (hd > 0.35 && hd < playerDist - 0.25) return true;
    }
    return false;
  }

  // Last floor sampler seen in an update ctx — dying bodies use it to fall
  // to the floor below when they slide off an edge (gravity, not snapping).
  let floorSamplerCache: ((x: number, curY: number, z: number) => number) | null = null;

  // ==================== SPECTRUM NERVE (ace life/death) ====================
  // Per-frame wave tables, rebuilt at the top of update(). While his wave's
  // ace lives, a shooter fights bolder; when the ace drops, the survivors'
  // nerve breaks — bravery/aggression scale down through the SAME rolled
  // parameters (no separate behavior mode). Aces and terrorist classes are
  // exempt: the ace has no one to rally to, and the terrorist has no nerve.
  const waveAliveCount = new Map<number, number>();
  const waveAceAlive = new Map<number, boolean>();
  const waveHasAce = new Set<number>();

  const nerveMul = (ag: EnemyShooterAgent, kind: 'bravery' | 'aggression'): number => {
    if (!ag.spec || ag.isAce || ag.terrorClass !== 'none' || ag.waveId < 0) return 1;
    if (!waveHasAce.has(ag.waveId)) return 1;
    const aceUp = waveAceAlive.get(ag.waveId) === true;
    return kind === 'bravery' ? (aceUp ? 1.22 : 0.52) : aceUp ? 1.15 : 0.68;
  };
  const effBravery = (ag: EnemyShooterAgent): number =>
    THREE.MathUtils.clamp((ag.spec?.bravery ?? 0.5) * nerveMul(ag, 'bravery'), 0, 1);
  const effAggression = (ag: EnemyShooterAgent): number =>
    THREE.MathUtils.clamp((ag.spec?.aggression ?? 0.5) * nerveMul(ag, 'aggression'), 0, 1);

  /** Begin a magazine reload: duration off the AMMO axis (+ sprayer tax),
   *  audible mag-rip inside 22 m, and careful / shaken shooters dive for
   *  cover to do it. */
  const startReload = (ag: EnemyShooterAgent, ctx: EnemyShooterUpdateCtx) => {
    if (ag.magSize <= 0 || ag.reloadT > 0 || !ag.spec) return;
    ag.reloadT =
      THREE.MathUtils.lerp(2.7, 1.6, ag.spec.ammo) + (ag.spec.style < 0.35 ? 0.55 : 0);
    ag.burstLeft = 0;
    const dP = Math.hypot(ctx.playerPos.x - ag.x, ctx.playerPos.z - ag.z);
    if (dP < 22) arenaAudio.play('mag_rip', dP);
    if (
      ag.terrorClass !== 'sprayer' &&
      (ag.spec.carefulness > 0.55 || effBravery(ag) < 0.4) &&
      ctx.coverPoints &&
      ag.coverState === 0
    ) {
      tryClaimCover(ag, ctx.coverPoints, ctx.playerPos.x, ctx.playerPos.z, effBravery(ag) < 0.35);
    }
  };

  const _blastPos = new THREE.Vector3();
  const _blastHit = new THREE.Vector3();
  const _blastFrom = new THREE.Vector3();

  /** Ignite the pooled explosion presentation at a point. */
  const spawnExplosionFx = (x: number, y: number, z: number, floorY: number) => {
    blastFx.t = 0;
    blastFx.smokeT = 0;
    blastFx.x = x;
    blastFx.y = y;
    blastFx.z = z;
    blastFx.floorY = floorY;
    whooshesThisBlast = 0;
    fireball.position.set(x, y, z);
    fireballCore.position.set(x, y, z);
    fireball.visible = true;
    fireballCore.visible = true;
    shockRing.position.set(x, floorY + 0.06, z);
    shockRing.visible = true;
    blastLight.position.set(x, y + 0.4, z);
    blastLight.intensity = 110;
    for (let i = 0; i < smokePuffs.length; i++) {
      const p = smokePuffs[i];
      const a = p.seed * 2.4;
      p.mesh.position.set(x + Math.cos(a) * 0.5, y + 0.2 + (i % 3) * 0.3, z + Math.sin(a) * 0.5);
      p.vx = Math.cos(a) * (0.5 + (i % 3) * 0.3);
      p.vy = 1.1 + (i % 4) * 0.35;
      p.vz = Math.sin(a) * (0.5 + (i % 3) * 0.3);
      p.mesh.visible = true;
    }
    const sc = scorchPool[scorchCursor];
    scorchCursor = (scorchCursor + 1) % scorchPool.length;
    sc.mesh.position.set(x, floorY + 0.025, z);
    sc.mesh.scale.setScalar(BLAST.coreR * 0.85);
    sc.t = 25;
    sc.mesh.visible = true;
  };

  /** Launch one pooled debris chunk. */
  const launchDebris = (
    x: number, y: number, z: number,
    vx: number, vy: number, vz: number,
    floorY: number, nearHead: boolean,
  ) => {
    const c = debrisPool[debrisCursor];
    debrisCursor = (debrisCursor + 1) % debrisPool.length;
    c.mesh.position.set(x, y, z);
    c.vx = vx;
    c.vy = vy;
    c.vz = vz;
    c.rx = (rand() - 0.5) * 9;
    c.rz = (rand() - 0.5) * 9;
    c.floorY = floorY;
    c.nearHead = nearHead;
    c.whooshed = false;
    c.hitDone = false;
    c.settleT = 0;
    c.active = true;
    c.mesh.visible = true;
  };

  /**
   * DETONATION — the bomber's C4 goes off where he stands. One distance
   * falloff from a genuinely powerful core drives everything: agent damage
   * (his own side included), zombie damage, player damage, knockdowns,
   * face-protect flinches, debris and the player's camera/rumble.
   */
  const detonateBomber = (ag: EnemyShooterAgent, ctx: EnemyShooterUpdateCtx) => {
    if (ag.detonated) return;
    ag.detonated = true;
    ag.pendingDetonate = false;
    const bx = ag.x;
    const bz = ag.z;
    const by = ag.y + 1.05;
    const floorY = ctx.getFloorY ? ctx.getFloorY(bx, ag.y, bz) : ag.y;
    _blastPos.set(bx, by, bz);

    // The bomber himself: if still alive (cord-pull detonation), the charge
    // kills him and throws the body forward off the blast center.
    if (ag.alive && !ag.dying) {
      _blastFrom.set(bx - Math.sin(ag.yaw) * 1.2, by, bz - Math.cos(ag.yaw) * 1.2);
      applyDamage(ag.key, 9999, _blastFrom, _blastPos);
    }

    // ---- PLAYER: damage + the biggest presentation the host has ----
    const pdx = ctx.playerPos.x - bx;
    const pdz = ctx.playerPos.z - bz;
    const pd = Math.hypot(pdx, pdz);
    arenaAudio.play('bomb_explode', pd);
    spawnExplosionFx(bx, by, bz, floorY);
    const pEyeY = ctx.playerEyeY ?? ctx.playerPos.y + 1.56;
    const losPlayer = collisionWorld.hasLineOfSight3D(bx, by, bz, ctx.playerPos.x, pEyeY, ctx.playerPos.z);
    if (pd <= BLAST.heavyR) {
      let dmg = blastFalloff(pd, BLAST.playerCoreDmg, BLAST.playerEdgeDmg);
      if (!losPlayer) dmg *= 0.3;
      if (dmg >= 1) ctx.onPlayerHit?.(Math.round(dmg), ag.faction, ag.role);
    }
    if (pd <= 15) {
      const power01 = THREE.MathUtils.clamp(1.12 - pd / 13, 0, 1) * (losPlayer ? 1 : 0.55);
      if (power01 > 0.02) ctx.onExplosionFx?.(bx, by, bz, power01);
    }

    // ---- SHOOTERS (every side — the blast does not check faction) ----
    const snapshot = agents.slice();
    for (let i = 0; i < snapshot.length; i++) {
      const o = snapshot[i];
      if (o === ag || !o.alive || o.dying) continue;
      const dx = o.x - bx;
      const dz = o.z - bz;
      const d = Math.hypot(dx, dz);
      if (d > BLAST.shieldR) continue;
      const chestY = o.y + 1.1 * o.bodyScale;
      const los = d <= BLAST.coreR * 0.7 || collisionWorld.hasLineOfSight3D(bx, by, bz, o.x, chestY, o.z);
      if (!los && d > BLAST.heavyR) continue;
      if (d <= BLAST.heavyR) {
        let dmg = blastFalloff(d, BLAST.agentCoreDmg, BLAST.agentEdgeDmg);
        if (!los) dmg *= 0.25;
        _blastHit.set(o.x, chestY, o.z);
        const wasAlive = o.alive && !o.dying;
        applyDamage(o.key, Math.round(dmg), _blastPos, _blastHit);
        if (wasAlive && o.alive && !o.dying) {
          // Survivor of the edge: thrown + bowled or braced, and his hands
          // come up to his face (sprayer class never flinches — no nerve).
          const dl = d || 1;
          const kb = THREE.MathUtils.lerp(8.5, 2.2, Math.min(1, d / BLAST.heavyR));
          o.knockbackVx += (dx / dl) * kb;
          o.knockbackVz += (dz / dl) * kb;
          if (d <= BLAST.knockdownR && los) {
            o.knockdownT = o.knockdownMax = 1.15 + rand() * 0.6;
            const fwdDot = (dx / dl) * Math.sin(o.yaw) + (dz / dl) * Math.cos(o.yaw);
            o.knockdownDir = fwdDot >= 0 ? 1 : -1;
            o.knockdownRoll = (rand() - 0.5) * 0.9;
          }
          if (o.terrorClass !== 'sprayer') {
            o.shieldT = SHIELD_DUR_SEC;
            o.staggerTimer = Math.max(o.staggerTimer, 0.3);
            o.burstLeft = 0;
          }
        }
      } else if (o.terrorClass !== 'sprayer') {
        // Shield band: no damage — the flinch alone (reflex face-protect).
        o.shieldT = SHIELD_DUR_SEC;
        o.staggerTimer = Math.max(o.staggerTimer, 0.35);
        o.burstLeft = 0;
      }
    }

    // ---- ZOMBIES (routed through the engine into the zombie system) ----
    if (ctx.zombieTargets && ctx.onBlastZombie) {
      for (let i = 0; i < ctx.zombieTargets.length; i++) {
        const zt = ctx.zombieTargets[i];
        const dx = zt.x - bx;
        const dz = zt.z - bz;
        const d = Math.hypot(dx, dz);
        if (d > BLAST.shieldR) continue;
        const los =
          d <= BLAST.coreR * 0.7 ||
          collisionWorld.hasLineOfSight3D(bx, by, bz, zt.x, zt.y + 1.0, zt.z);
        if (!los && d > BLAST.heavyR) continue;
        let dmg = 0;
        if (d <= BLAST.heavyR) {
          dmg = blastFalloff(d, BLAST.agentCoreDmg, BLAST.agentEdgeDmg);
          if (!los) dmg *= 0.25;
        }
        const reaction01 =
          dmg > 0 && d <= BLAST.knockdownR && los
            ? THREE.MathUtils.clamp(1.15 - d / BLAST.knockdownR, 0.35, 1)
            : 0.35;
        _blastHit.set(zt.x, zt.y + 1.0, zt.z);
        ctx.onBlastZombie(zt.key, Math.round(dmg), _blastPos, _blastHit, reaction01);
      }
    }

    // ---- DEBRIS: general chunks + near-head routed passes ----
    const generalCount = 11;
    for (let i = 0; i < generalCount; i++) {
      const a = rand() * Math.PI * 2;
      const spd = 3.5 + rand() * 7.5;
      launchDebris(
        bx, by, bz,
        Math.cos(a) * spd,
        2.5 + rand() * 5.5,
        Math.sin(a) * spd,
        floorY,
        false,
      );
    }
    // Near-head passes scale with proximity (Lotty's calibration): close =
    // often and plentiful, mid = occasional, far = essentially none.
    let nearCount = 0;
    if (pd <= 6) nearCount = 4;
    else if (pd <= 11 && rand() < 0.55) nearCount = 2;
    if (nearCount > 0) {
      const headY = pEyeY + 0.08;
      for (let i = 0; i < nearCount; i++) {
        // Aim at a point BESIDE the head (0.3–0.6 m off) — a near miss,
        // not a hit: the chunk streaks past the camera with a whoosh.
        const side = rand() < 0.5 ? -1 : 1;
        const perpX = (-pdz / (pd || 1)) * side;
        const perpZ = (pdx / (pd || 1)) * side;
        const off = 0.3 + rand() * 0.3;
        const tx = ctx.playerPos.x + perpX * off;
        const tz = ctx.playerPos.z + perpZ * off;
        const ty = headY + (rand() - 0.5) * 0.25;
        const flightT = THREE.MathUtils.clamp(pd / 15, 0.3, 0.7);
        launchDebris(
          bx, by, bz,
          (tx - bx) / flightT,
          (ty - by) / flightT + 0.5 * DEBRIS_GRAVITY * flightT,
          (tz - bz) / flightT,
          floorY,
          true,
        );
      }
    }
  };

  /** Advance the pooled explosion presentation + debris physics. */
  const updateExplosionFx = (dt: number, ctx: EnemyShooterUpdateCtx) => {
    // Fireball + shockwave envelope (~0.5 s)
    if (blastFx.t >= 0) {
      blastFx.t += dt;
      const t = blastFx.t;
      if (t >= 0.55) {
        blastFx.t = -1;
        fireball.visible = false;
        fireballCore.visible = false;
        shockRing.visible = false;
        blastLight.intensity = 0;
      } else {
        const grow = Math.min(1, t / 0.3);
        const fade = 1 - Math.max(0, (t - 0.18) / 0.37);
        fireball.scale.setScalar(0.5 + grow * BLAST.coreR * 1.05);
        fireballMat.opacity = 0.85 * fade;
        fireballCore.scale.setScalar(0.3 + grow * BLAST.coreR * 0.55);
        fireballCoreMat.opacity = 0.95 * fade;
        shockRing.scale.setScalar(0.5 + (t / 0.5) * BLAST.heavyR);
        shockMat.opacity = 0.5 * (1 - t / 0.55);
        blastLight.intensity = 110 * Math.max(0, 1 - t / 0.42);
      }
    }
    // Lingering smoke (2.5–4 s)
    if (blastFx.smokeT >= 0) {
      blastFx.smokeT += dt;
      const t = blastFx.smokeT;
      if (t >= 3.6) {
        blastFx.smokeT = -1;
        for (const p of smokePuffs) p.mesh.visible = false;
      } else {
        const fadeIn = Math.min(1, t / 0.3);
        const fadeOut = 1 - Math.max(0, (t - 2.2) / 1.4);
        for (const p of smokePuffs) {
          p.mesh.position.x += p.vx * dt;
          p.mesh.position.y += p.vy * dt;
          p.mesh.position.z += p.vz * dt;
          p.vy *= 1 - dt * 0.25;
          p.mesh.scale.setScalar(0.8 + t * 0.85);
          (p.mesh.material as THREE.MeshStandardMaterial).opacity = 0.42 * fadeIn * fadeOut;
        }
      }
    }
    // Scorch marks persist, then recycle
    for (const sc of scorchPool) {
      if (!sc.mesh.visible) continue;
      sc.t -= dt;
      if (sc.t <= 0) sc.mesh.visible = false;
    }
    // Debris physics: gravity, floor bounce, wall push-out, settle as rubble
    const headX = ctx.playerPos.x;
    const headZ = ctx.playerPos.z;
    const headY = (ctx.playerEyeY ?? ctx.playerPos.y + 1.56) + 0.08;
    for (let i = 0; i < debrisPool.length; i++) {
      const c = debrisPool[i];
      if (!c.active) continue;
      const p = c.mesh.position;
      const speed2 = c.vx * c.vx + c.vy * c.vy + c.vz * c.vz;
      if (speed2 < 0.5 && p.y <= c.floorY + 0.09) {
        // Settled rubble: rest a while, then recycle
        c.settleT += dt;
        if (c.settleT > 6) {
          c.active = false;
          c.mesh.visible = false;
        }
        continue;
      }
      c.vy -= DEBRIS_GRAVITY * dt;
      p.x += c.vx * dt;
      p.y += c.vy * dt;
      p.z += c.vz * dt;
      if (p.y < c.floorY + 0.05) {
        p.y = c.floorY + 0.05;
        c.vy = Math.abs(c.vy) > 1.2 ? -c.vy * 0.38 : 0;
        c.vx *= 0.68;
        c.vz *= 0.68;
        c.rx *= 0.55;
        c.rz *= 0.55;
      }
      const res = collisionWorld.resolveCircleAtY(p.x, c.floorY, p.z, 0.12, 1.1);
      if (res.x !== p.x || res.z !== p.z) {
        p.x = res.x;
        p.z = res.z;
        c.vx *= -0.32;
        c.vz *= -0.32;
      }
      c.mesh.rotation.x += c.rx * dt;
      c.mesh.rotation.z += c.rz * dt;
      // Near-head whoosh: once per routed chunk as it streaks past
      if (c.nearHead && !c.whooshed && whooshesThisBlast < 3) {
        const dx = p.x - headX;
        const dy = p.y - headY;
        const dz = p.z - headZ;
        if (dx * dx + dy * dy + dz * dz < 0.81) {
          c.whooshed = true;
          whooshesThisBlast++;
          arenaAudio.playGunshot('sword_swing', 1);
        }
      }
      // Light debris hits (fast chunks only): stagger-grade, not lethal
      if (!c.hitDone && speed2 > 11) {
        const dx = p.x - headX;
        const dz = p.z - headZ;
        if (dx * dx + dz * dz < 0.3 && Math.abs(p.y - (headY - 0.55)) < 0.95) {
          c.hitDone = true;
          ctx.onPlayerHit?.(5, 'rival', 'ground');
          c.vx *= 0.3;
          c.vz *= 0.3;
        } else {
          for (let j = 0; j < agents.length; j++) {
            const o = agents[j];
            if (!o.alive || o.dying) continue;
            const ax = p.x - o.x;
            const az = p.z - o.z;
            if (ax * ax + az * az < 0.2 && Math.abs(p.y - (o.y + 1.05)) < 0.85) {
              c.hitDone = true;
              _blastHit.set(p.x, p.y, p.z);
              _blastPos.set(p.x - c.vx, p.y, p.z - c.vz);
              applyDamage(o.key, 6, _blastPos, _blastHit);
              c.vx *= 0.3;
              c.vz *= 0.3;
              break;
            }
          }
          if (!c.hitDone && ctx.zombieTargets && ctx.onZombieHit) {
            for (let j = 0; j < ctx.zombieTargets.length; j++) {
              const zt = ctx.zombieTargets[j];
              const ax = p.x - zt.x;
              const az = p.z - zt.z;
              if (ax * ax + az * az < 0.2 && Math.abs(p.y - (zt.y + 1.0)) < 0.85) {
                c.hitDone = true;
                _blastPos.set(p.x, p.y, p.z);
                ctx.onZombieHit(zt.key, 6, _blastPos);
                c.vx *= 0.3;
                c.vz *= 0.3;
                break;
              }
            }
          }
        }
      }
    }
    // Severed limb chunks: exact C4 debris-chunk physics (gravity, floor bounce,
    // wall deflection, settle as battlefield gore before pool recycle).
    for (let i = 0; i < severedLimbPool.length; i++) {
      const c = severedLimbPool[i];
      if (!c.active) continue;
      const p = c.mesh.position;
      const speed2 = c.vx * c.vx + c.vy * c.vy + c.vz * c.vz;
      if (speed2 < 0.45 && p.y <= c.floorY + 0.08) {
        c.settleT += dt;
        if (c.settleT > 10) {
          c.active = false;
          c.mesh.visible = false;
        }
        continue;
      }
      const floorHere = floorSamplerCache ? floorSamplerCache(p.x, p.y, p.z) : c.floorY;
      c.floorY = floorHere;
      c.vy -= DEBRIS_GRAVITY * dt;
      p.x += c.vx * dt;
      p.y += c.vy * dt;
      p.z += c.vz * dt;
      if (p.y < floorHere + 0.05) {
        p.y = floorHere + 0.05;
        c.vy = Math.abs(c.vy) > 1.2 ? -c.vy * 0.36 : 0;
        c.vx *= 0.65;
        c.vz *= 0.65;
        c.rx *= 0.52;
        c.rz *= 0.52;
      }
      const res = collisionWorld.resolveCircleAtY(p.x, floorHere, p.z, 0.11, 1.1);
      if (res.x !== p.x || res.z !== p.z) {
        p.x = res.x;
        p.z = res.z;
        c.vx *= -0.32;
        c.vz *= -0.32;
      }
      c.mesh.rotation.x += c.rx * dt;
      c.mesh.rotation.z += c.rz * dt;
    }
    goreDecals.update(dt);
  };

  const update = (dt: number, elapsed: number, ctx: EnemyShooterUpdateCtx) => {
    if (ctx.getFloorY) floorSamplerCache = ctx.getFloorY;
    lightPool.update(dt);
    maxSniperExposure01 = 0;

    for (let i = 0; i < droplets.length; i++) {
      const d = droplets[i];
      if (!d.active) continue;
      d.life += dt;
      if (d.life >= d.maxLife) {
        d.active = false;
        d.mesh.visible = false;
        continue;
      }
      const dFloor = ctx.getFloorY ? ctx.getFloorY(d.mesh.position.x, d.mesh.position.y, d.mesh.position.z) : 0;
      d.vy -= 9.8 * dt;
      d.mesh.position.x += d.vx * dt;
      d.mesh.position.y = Math.max(dFloor + 0.015, d.mesh.position.y + d.vy * dt);
      d.mesh.position.z += d.vz * dt;
    }

    const px = ctx.playerPos.x;
    const py = ctx.playerPos.y;
    const pz = ctx.playerPos.z;
    const pvx = ctx.playerVelXZ?.x ?? 0;
    const pvz = ctx.playerVelXZ?.z ?? 0;
    const stance = ctx.playerStance ?? 'stand';
    const playerHeadTop =
      stance === 'crawl' ? 0.56 : stance === 'crouch' ? 1.18 : 1.72;
    const actualEyeY = ctx.inVehicle
      ? py + 0.95
      : ctx.playerEyeY ?? py + (stance === 'crawl' ? 0.44 : stance === 'crouch' ? 1.02 : 1.56);

    shotRayTargets.length = 0;
    if (ctx.inVehicle && ctx.vehicleBounds && ctx.vehicleRayId) {
      playerRayTarget.id = ctx.vehicleRayId;
      playerRayTarget.agentId = ctx.vehicleRayId;
      playerRayTarget.bounds.copy(ctx.vehicleBounds);
      shotRayTargets.push(playerRayTarget);
    } else {
      playerRayTarget.id = '__player__';
      playerRayTarget.agentId = '__player__';
      playerRayTarget.bounds.min.set(px - 0.42, py, pz - 0.42);
      playerRayTarget.bounds.max.set(px + 0.42, py + playerHeadTop, pz + 0.42);
      shotRayTargets.push(playerRayTarget);
    }
    if (ctx.extraRayTargets) {
      for (let i = 0; i < ctx.extraRayTargets.length; i++) {
        const t = ctx.extraRayTargets[i];
        if (t.id !== playerRayTarget.id) shotRayTargets.push(t);
      }
    }
    const factionWarActive =
      ctx.warMode === 'three_way_war' && Boolean(ctx.zombieTargets && ctx.zombieTargets.length > 0);
    if (factionWarActive && ctx.zombieTargets) {
      for (let i = 0; i < ctx.zombieTargets.length; i++) {
        shotRayTargets.push(ctx.zombieTargets[i].rayTarget);
      }
    }

    // FLOOR 2 SPECTRUM: rebuild the per-wave nerve tables (ace life/death +
    // living strength) once per frame; bomber LEDs blink while any exist.
    waveAliveCount.clear();
    waveAceAlive.clear();
    waveHasAce.clear();
    let anyBomber = false;
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      if (a.behavior === 'bomber' && a.alive) anyBomber = true;
      if (a.waveId < 0) continue;
      if (a.isAce) {
        waveHasAce.add(a.waveId);
        if (a.alive && !a.dying) waveAceAlive.set(a.waveId, true);
      }
      if (a.alive && !a.dying) {
        waveAliveCount.set(a.waveId, (waveAliveCount.get(a.waveId) ?? 0) + 1);
      }
    }
    if (anyBomber) {
      c4Mats.led.emissiveIntensity = elapsed % 1.15 < 0.6 ? 2.4 : 0.2;
    }

    // CROSS-SYSTEM BODY COLLISION CHAIN: flying ZOMBIE corpses fed in by the
    // engine bowl LIVING shooters down — identical values to the same-system
    // chain. The victim GETS BACK UP: knockdown is not death.
    if (ctx.foreignCorpses && ctx.foreignCorpses.length > 0) {
      for (let c = 0; c < ctx.foreignCorpses.length; c++) {
        const fc = ctx.foreignCorpses[c];
        const spd = Math.hypot(fc.vx, fc.vz);
        if (spd <= 2.0) continue;
        const sdx = fc.vx / spd;
        const sdz = fc.vz / spd;
        for (let j = 0; j < agents.length; j++) {
          const o = agents[j];
          if (!o.alive || o.dying || o.knockdownT > 0) continue;
          if (Math.abs(o.y - fc.y) > 1.6) continue;
          const ddx = o.x - fc.x;
          const ddz = o.z - fc.z;
          if (ddx * ddx + ddz * ddz > 0.72) continue;
          o.knockdownT = o.knockdownMax = 1.15 + rand() * 0.6;
          const fwdDot = sdx * Math.sin(o.yaw) + sdz * Math.cos(o.yaw);
          o.knockdownDir = fwdDot >= 0 ? 1 : -1;
          o.knockdownRoll = (rand() - 0.5) * 0.9;
          o.knockbackVx += sdx * spd * 0.35;
          o.knockbackVz += sdz * spd * 0.35;
          o.staggerTimer = Math.max(o.staggerTimer, 0.3);
          ctx.onForeignCorpseHit?.(fc.key);
          break;
        }
      }
    }

    for (let i = 0; i < agents.length; i++) {
      const ag = agents[i];
      if (ctx.isAgentAwake && !ctx.isAgentAwake(ag)) {
        ag.root.visible = false;
        if (ag.sniperLaser) ag.sniperLaser.visible = false;
        if (ag.sniperGlint) ag.sniperGlint.visible = false;
        continue;
      }
      ag.root.visible = true;

      if (!ag.alive || ag.dying) {
        if (ag.sniperLaser) ag.sniperLaser.visible = false;
        if (ag.sniperGlint) ag.sniperGlint.visible = false;
        if (ag.ragAirThrown) {
          const nextX = ag.x + ag.ragSlideVx * dt;
          const nextZ = ag.z + ag.ragSlideVz * dt;
          const cl = clampInside(nextX, nextZ);
          const col = collisionWorld.resolveCircleAtY(cl.x, ag.y + 0.25, cl.z, SHOOTER_RADIUS, 1.4);
          if (col.hit) {
            const impactSpd = Math.hypot(ag.ragSlideVx, ag.ragSlideVz);
            if (impactSpd > 3.2) {
              const sIdx = ag.ragSlideVx / impactSpd;
              const sIdz = ag.ragSlideVz / impactSpd;
              goreDecals.spawnMethodSplatter({
                method: 'riddled',
                x: col.x,
                y: ag.y,
                z: col.z,
                dirX: sIdx,
                dirZ: sIdz,
                damage: 85,
                rangeM: 1.5,
              });
              spawnBloodBurst(col.x, ag.y + 0.65, col.z, 26);
              ag.bloodPoolRadius = Math.max(ag.bloodPoolRadius, 0.95);
            }
            ag.ragSlideVx *= -0.28;
            ag.ragSlideVz *= -0.28;
            ag.ragTumbleZ += (rand() - 0.5) * 1.3;
          }
          const fin = clampInside(col.x, col.z);
          ag.x = fin.x;
          ag.z = fin.z;
          ag.ragThrownVy -= 11.8 * dt;
          ag.y += ag.ragThrownVy * dt;
          ag.ragTumbleZ += dt * 3.6 * ag.fallDir;
          const floorHere = floorSamplerCache ? floorSamplerCache(ag.x, ag.y + 0.35, ag.z) : 0;
          if (ag.y <= floorHere) {
            ag.y = floorHere;
            if (Math.abs(ag.ragThrownVy) > 3.0) {
              goreDecals.spawnMethodSplatter({
                method: 'stomp',
                x: ag.x,
                y: ag.y,
                z: ag.z,
                dirX: ag.ragImpX,
                dirZ: ag.ragImpZ,
                damage: 70,
                rangeM: 2.0,
              });
              ag.ragThrownVy = -ag.ragThrownVy * 0.26;
              ag.ragSlideVx *= 0.62;
              ag.ragSlideVz *= 0.62;
            } else {
              ag.ragThrownVy = 0;
              ag.ragAirThrown = false;
            }
          }
        } else if (floorSamplerCache) {
          const floorHere = floorSamplerCache(ag.x, ag.y, ag.z);
          if (floorHere < ag.y - 0.02) {
            ag.ragFallVy = Math.max(-9, ag.ragFallVy - 9.8 * dt);
            ag.y += ag.ragFallVy * dt;
            ag.ragTumbleZ += dt * 2.0 * ag.fallDir;
            if (ag.y <= floorHere) {
              ag.y = floorHere;
              ag.ragFallVy = 0;
              ag.ragTumbleZ *= 0.4;
            }
          } else {
            ag.y = floorHere;
            ag.ragFallVy = 0;
            ag.ragTumbleZ *= Math.exp(-3 * dt);
          }
        }
        poseDyingShooter(ag, dt);

        // RARE decapitation flight: detached head is ballistic (system space)
        if (ag.headBlown && !ag.headDetached) {
          ag.headDetached = true;
          root.attach(ag.headPivot);
          ag.headVx = ag.ragImpX * (1.1 + ag.ragImpStr * 0.8);
          ag.headVz = ag.ragImpZ * (1.1 + ag.ragImpStr * 0.8);
          ag.headVy = 1.5 + ag.ragImpStr * 0.6;
          ag.headRx = (rand() - 0.5) * 9;
          ag.headRz = (rand() - 0.5) * 9;
        }
        if (ag.headDetached) {
          const hp = ag.headPivot;
          ag.headVy -= 9.8 * dt;
          hp.position.x += ag.headVx * dt;
          hp.position.y += ag.headVy * dt;
          hp.position.z += ag.headVz * dt;
          const hFloor =
            (floorSamplerCache ? floorSamplerCache(hp.position.x, hp.position.y, hp.position.z) : 0) + 0.09;
          if (hp.position.y <= hFloor) {
            hp.position.y = hFloor;
            if (Math.abs(ag.headVy) > 1.3) {
              ag.headVy = -ag.headVy * 0.35;
              ag.headVx *= 0.6;
              ag.headVz *= 0.6;
            } else {
              ag.headVy = 0;
              const hd = Math.exp(-6 * dt);
              ag.headVx *= hd;
              ag.headVz *= hd;
              ag.headRx *= Math.exp(-4 * dt);
              ag.headRz *= Math.exp(-4 * dt);
            }
          }
          hp.rotation.x += ag.headRx * dt;
          hp.rotation.z += ag.headRz * dt;
        }

        // HEAD vs GEOMETRY (same analytic fall-arc probe as the zombies):
        // a head that meets a ledge/corner/box snaps and bleeds if struck hard.
        if (!ag.headDetached && !ag.ragSettled && ag.deathProgress > 0.12) {
          if (ag.headHitCd > 0) ag.headHitCd -= dt;
          const u2 = ag.deathProgress;
          const fall01 = u2 < 0.85 ? (u2 / 0.85) * (u2 / 0.85) : 1;
          const pitch = ag.fallDir * (Math.PI * 0.5) * fall01;
          const cosP = Math.cos(pitch);
          const sinP = Math.sin(pitch);
          const headH = 1.42 * ag.bodyScale;
          const pelvisY = 0.115 + (STAND_HIP_Y - 0.115) * Math.max(0, cosP);
          const lz = ag.fallDir * 0.14 * Math.sin(Math.abs(pitch)) + headH * sinP;
          const hx = ag.x + lz * Math.sin(ag.yaw);
          const hz = ag.z + lz * Math.cos(ag.yaw);
          const hy = ag.y + pelvisY + headH * cosP;
          const hres = collisionWorld.resolveCircleAtY(hx, hy - 0.18, hz, 0.15, 0.36);
          if (hres.hit && ag.headHitCd <= 0) {
            ag.headHitCd = 0.3;
            const slideSpd = Math.hypot(ag.ragSlideVx, ag.ragSlideVz);
            ag.ragVel[7] += (ag.ragVel[7] >= 0 ? 1 : -1) * 1.9;
            ag.ragSlideVx *= 0.35;
            ag.ragSlideVz *= 0.35;
            ag.ragTumbleZ += (rand() - 0.5) * 0.5;
            if (slideSpd > 2.2) spawnBloodBurst(hx, hy, hz, 6);
          }
        }

        // BODY COLLISION CHAIN: flying shooter corpses bowl LIVING shooters
        // down the same way — and the living ones get back up.
        if (ag.ragChainHits < 3) {
          const spd = Math.hypot(ag.ragSlideVx, ag.ragSlideVz);
          if (spd > 2.0) {
            const sdx = ag.ragSlideVx / spd;
            const sdz = ag.ragSlideVz / spd;
            for (let j = 0; j < agents.length; j++) {
              const o = agents[j];
              if (o === ag || !o.alive || o.dying || o.knockdownT > 0) continue;
              if (Math.abs(o.y - ag.y) > 1.6) continue;
              const ddx = o.x - ag.x;
              const ddz = o.z - ag.z;
              if (ddx * ddx + ddz * ddz > 0.72) continue;
              o.knockdownT = o.knockdownMax = 1.15 + rand() * 0.6;
              const fwdDot = sdx * Math.sin(o.yaw) + sdz * Math.cos(o.yaw);
              o.knockdownDir = fwdDot >= 0 ? 1 : -1;
              o.knockdownRoll = (rand() - 0.5) * 0.9;
              o.knockbackVx += sdx * spd * 0.35;
              o.knockbackVz += sdz * spd * 0.35;
              o.staggerTimer = Math.max(o.staggerTimer, 0.3);
              ag.ragSlideVx *= 0.55;
              ag.ragSlideVz *= 0.55;
              ag.ragChainHits++;
              break;
            }
          }
        }
        updateEnemyCarbineVisual(ag.gunVisual, dt, elapsed, 0, ag.id);
        continue;
      }

      // Track true velocity — the momentum a killing shot inherits
      if (dt > 0.0001) {
        ag.velX = (ag.x - ag.prevX) / dt;
        ag.velZ = (ag.z - ag.prevZ) / dt;
        ag.speedNow = Math.hypot(ag.velX, ag.velZ);
      }
      ag.prevX = ag.x;
      ag.prevZ = ag.z;

      if (ag.staggerTimer > 0) {
        ag.staggerTimer = Math.max(0, ag.staggerTimer - dt);
        if (ag.staggerTimer === 0) {
          ag.reactionKind = null;
          ag.pelvisDip = 0;
        }
      }

      if (Math.abs(ag.knockbackVx) > 0.04 || Math.abs(ag.knockbackVz) > 0.04) {
        const kCand = clampInside(ag.x + ag.knockbackVx * dt, ag.z + ag.knockbackVz * dt);
        const kCol = collisionWorld.resolveCircleAtY(kCand.x, ag.y, kCand.z, SHOOTER_RADIUS, 1.74);
        const kFinal = clampInside(kCol.x, kCol.z);
        ag.x = kFinal.x;
        ag.z = kFinal.z;
        const kDamp = Math.exp(-8.8 * dt);
        ag.knockbackVx *= kDamp;
        ag.knockbackVz *= kDamp;
      } else {
        ag.knockbackVx = 0;
        ag.knockbackVz = 0;
      }

      if (ag.recentHitImpAccum > 0) {
        const impDecay = Math.exp(-2.2 * dt);
        ag.recentHitImpX *= impDecay;
        ag.recentHitImpZ *= impDecay;
        ag.recentHitImpAccum *= impDecay;
        if (ag.recentHitImpAccum < 0.02) {
          ag.recentHitImpX = 0;
          ag.recentHitImpZ = 0;
          ag.recentHitImpAccum = 0;
        }
      }
      if (ag.closeDmgAccum > 0 || ag.closeHeadDmgAccum > 0) {
        const cDecay = Math.exp(-1.1 * dt);
        ag.closeDmgAccum *= cDecay;
        ag.closeHeadDmgAccum *= cDecay;
      }

      // SPECTRUM TICKS: face-protect reflex envelope (fast snap up ~0.18 s —
      // a reflex, not a pose), magazine reload countdown, cord-pose decay.
      if (ag.shieldT > 0) {
        ag.shieldT = Math.max(0, ag.shieldT - dt);
        const e = SHIELD_DUR_SEC - ag.shieldT;
        ag.shield01 = e < 0.18 ? e / 0.18 : ag.shieldT < 0.26 ? ag.shieldT / 0.26 : 1;
      } else {
        ag.shield01 = 0;
      }
      if (ag.reloadT > 0) {
        ag.reloadT -= dt;
        if (ag.reloadT <= 0) {
          ag.reloadT = 0;
          ag.magLeft = ag.magSize;
          const dP = Math.hypot(px - ag.x, pz - ag.z);
          if (dP < 22) arenaAudio.play('bolt_slam', dP);
        }
      }
      if (ag.behavior !== 'bomber' && ag.cordPull01 > 0) {
        ag.cordPull01 = Math.max(0, ag.cordPull01 - dt / 0.2);
      }

      if (ag.stunTimer > 0) {
        ag.stunTimer = Math.max(0, ag.stunTimer - dt);
        poseLivingShooter(ag, 0, elapsed);
        updateEnemyCarbineVisual(ag.gunVisual, dt, elapsed, 0.05, ag.id);
        ag.rayBox.min.set(ag.x - 0.38, ag.y, ag.z - 0.38);
        ag.rayBox.max.set(ag.x + 0.38, ag.y + 1.45 * ag.bodyScale, ag.z + 0.38);
        continue;
      }

      // KNOCKDOWN (bowled over by a flying body): down, a beat, back up —
      // parallel to the stun branch; he cannot act while down.
      if (ag.knockdownT > 0) {
        ag.knockdownT = Math.max(0, ag.knockdownT - dt);
        ag.bashLift01 *= Math.exp(-12 * dt);
        if (ag.bashLift01 < 0.005) ag.bashLift01 = 0;
        poseLivingShooter(ag, 0, elapsed);
        poseShooterKnockdown(ag);
        updateEnemyCarbineVisual(ag.gunVisual, dt, elapsed, 0.05, ag.id);
        ag.rayBox.min.set(ag.x - 0.38, ag.y, ag.z - 0.38);
        ag.rayBox.max.set(ag.x + 0.38, ag.y + 1.45 * ag.bodyScale, ag.z + 0.38);
        continue;
      }
      if (ag.bashLift01 > 0) ag.bashLift01 = 0;
      if (ag.buckleTimer > 0) {
        ag.buckleTimer = Math.max(0, ag.buckleTimer - dt);
        ag.buckle01 = Math.min(1, ag.buckle01 + dt * 9.5);
      } else if (ag.buckle01 > 0) {
        ag.buckle01 = Math.max(0, ag.buckle01 - dt * 2.2);
      }
      if (ag.guardT > 0) {
        ag.guardT = Math.max(0, ag.guardT - dt);
        ag.guard01 = Math.min(1, ag.guard01 + dt * 11.0);
      } else if (ag.guard01 > 0) {
        ag.guard01 = Math.max(0, ag.guard01 - dt * 5.0);
      }
      if (ag.grabWitnessT > 0) {
        ag.grabWitnessT = Math.max(0, ag.grabWitnessT - dt);
        if (ag.grabWitnessT <= 0) ag.grabWitnessCount = 0;
      }

      if (ag.execImpact01 > 0) ag.execImpact01 = Math.max(0, ag.execImpact01 - dt * 6.5);
      if (ag.execMode !== 'none') {
        ag.execTime += dt;
        poseLivingShooter(ag, 0, elapsed);
        poseShooterExecution(ag);
        updateEnemyCarbineVisual(ag.gunVisual, dt, elapsed, 0.05, ag.id);
        ag.rayBox.min.set(ag.x - 0.38, ag.y, ag.z - 0.38);
        ag.rayBox.max.set(ag.x + 0.38, ag.y + 1.55 * ag.bodyScale, ag.z + 0.38);
        continue;
      }

      // 1K THE SURVIVOR'S CONCEDE: slow rise -> head rub + direct look at player ->
      // limp toward nearest exit (small max-1 contagion check on mates) -> look-back head shake -> exit.
      if (ag.concedePhase !== 'none') {
        ag.concedeTimer += dt;
        let moveSpdC = 0;
        if (ag.concedePhase === 'getup') {
          if (ag.concedeTimer >= 1.25) {
            ag.concedePhase = 'head_rub';
            ag.concedeTimer = 0;
          }
        } else if (ag.concedePhase === 'head_rub') {
          const toPlayerYaw = Math.atan2(px - ag.x, pz - ag.z);
          const yd = normalizeAngle(toPlayerYaw - ag.yaw);
          ag.yaw = normalizeAngle(ag.yaw + THREE.MathUtils.clamp(yd, -4.5 * dt, 4.5 * dt));
          if (ag.concedeTimer >= 1.45) {
            ag.concedePhase = 'limp';
            ag.concedeTimer = 0;
          }
        } else if (ag.concedePhase === 'limp') {
          const ex = ag.concedeExitX - ag.x;
          const ez = ag.concedeExitZ - ag.z;
          const eDist = Math.hypot(ex, ez);
          if (eDist < 1.55 || ag.concedeTimer >= 9.5) {
            ag.concedePhase = 'look_back';
            ag.concedeTimer = 0;
            ag.concedeHeadShake = 0;
          } else {
            const desYaw = Math.atan2(ex, ez);
            const yd = normalizeAngle(desYaw - ag.yaw);
            ag.yaw = normalizeAngle(ag.yaw + THREE.MathUtils.clamp(yd, -4.2 * dt, 4.2 * dt));
            moveSpdC = 1.38;
            const stepX = ag.x + (ex / eDist) * moveSpdC * dt;
            const stepZ = ag.z + (ez / eDist) * moveSpdC * dt;
            const col = collisionWorld.resolveCircleAtY(stepX, ag.y, stepZ, SHOOTER_RADIUS, 1.74);
            const cl = clampInside(col.x, col.z);
            ag.x = cl.x;
            ag.z = cl.z;
            if (ctx.getFloorY) ag.y = ctx.getFloorY(ag.x, ag.y, ag.z);
            ag.gaitPhase += dt * moveSpdC * 2.75;

            // CONCEDE CONTAGION: at most ONE nearby non-ace squadmate lowers gun and leaves with him
            if (!ag.concedeContagionUsed) {
              for (let m = 0; m < agents.length; m++) {
                const mate = agents[m];
                if (
                  mate === ag ||
                  !mate.alive ||
                  mate.dying ||
                  mate.concedePhase !== 'none' ||
                  mate.isAce ||
                  mate.behavior === 'bomber' ||
                  mate.role === 'sniper' ||
                  mate.knockdownT > 0 ||
                  mate.execMode !== 'none'
                ) {
                  continue;
                }
                const dm = Math.hypot(mate.x - ag.x, mate.z - ag.z);
                if (dm < 3.1 && Math.abs(mate.y - ag.y) < 1.5) {
                  ag.concedeContagionUsed = true;
                  if (rand() < 0.22) {
                    mate.concedeContagionUsed = true;
                    mate.concedePhase = 'limp';
                    mate.concedeTimer = 0;
                    mate.concedeExitX = ag.concedeExitX;
                    mate.concedeExitZ = ag.concedeExitZ;
                    mate.burstLeft = 0;
                    mate.aimRamp = 0;
                    releaseCoverClaim(mate);
                  }
                  break;
                }
              }
            }
          }
        } else if (ag.concedePhase === 'look_back') {
          const backYaw = Math.atan2(px - ag.x, pz - ag.z);
          const yd = normalizeAngle(backYaw - ag.yaw);
          ag.yaw = normalizeAngle(ag.yaw + THREE.MathUtils.clamp(yd, -4.0 * dt, 4.0 * dt));
          ag.concedeHeadShake += dt;
          if (ag.concedeTimer >= 1.4) {
            ag.concedePhase = 'done';
            ag.root.visible = false;
          }
        }
        if (ag.concedePhase === 'done') {
          ag.root.visible = false;
          continue;
        }
        poseLivingShooter(ag, moveSpdC, elapsed);
        updateEnemyCarbineVisual(ag.gunVisual, dt, elapsed, 0.02, ag.id);
        ag.rayBox.min.set(ag.x - 0.38, ag.y, ag.z - 0.38);
        ag.rayBox.max.set(ag.x + 0.38, ag.y + 1.65 * ag.bodyScale, ag.z + 0.38);
        continue;
      }

      const hostile = ctx.isFactionHostile
        ? ctx.isFactionHostile(ag.faction)
        : ag.faction !== 'friendly';

      const dxP = px - ag.x;
      const dyP = actualEyeY - (ag.y + 1.48);
      const dzP = pz - ag.z;
      const distXZP = Math.hypot(dxP, dzP) || 0.001;
      const dist3DP = Math.hypot(distXZP, dyP) || 0.001;

      const eyeY = ag.y + 1.52;
      const sightRangeCap =
        ag.role === 'sniper'
          ? 105
          : ctx.darkSightMaxM !== undefined
            ? ctx.darkSightMaxM
            : 36;
      const hasPlayerLOS =
        hostile &&
        dist3DP < sightRangeCap &&
        collisionWorld.hasLineOfSight3D(ag.x, eyeY, ag.z, px, actualEyeY, pz) &&
        !isSniperRayOccludedByExtraTargets(
          ag.x,
          eyeY,
          ag.z,
          px,
          actualEyeY,
          pz,
          dist3DP,
          ctx.extraRayTargets,
        );

      // EMBER TELL + FLASHLIGHT RISK (D3): careful / accurate shooters perceive
      // smoking ember within 17m, and in horror mode flashlight-on with LOS gives
      // hostiles the same contact lock and aim-ramp bonus.
      const shooterHasEmberEyes = ag.spec
        ? ag.spec.carefulness > 0.55 || ag.spec.accuracy > 0.65
        : ctx.darkSightMaxM !== undefined && ag.skilled;
      if (
        ctx.playerEmberVisible &&
        hostile &&
        shooterHasEmberEyes &&
        distXZP < 17 &&
        Math.abs(py - ag.y) < 3.6
      ) {
        ag.emberContactT = 1.2;
      } else if (
        ctx.playerFlashlightVisible &&
        hostile &&
        hasPlayerLOS &&
        distXZP < 24 &&
        Math.abs(py - ag.y) < 3.8
      ) {
        ag.emberContactT = 1.2;
      }

      // UNIQUE WAR MECHANICS: During three_way_war, ground/balcony shooters evaluate
      // nearby visible zombies as live hostile targets alongside the player.
      let tgtX = px;
      let tgtY = actualEyeY;
      let tgtFeetY = py;
      let tgtZ = pz;
      let tgtIsZombie = false;
      let tgtZombieKey: string | null = null;
      let has3DLOS = hasPlayerLOS;

      if (factionWarActive && ag.role !== 'sniper' && ctx.zombieTargets) {
        let bestZ: EnemyShooterZombieTarget | null = null;
        let bestZDist = Infinity;
        let bestZHasLos = false;
        const onBalcony = ctx.holdPostYMin !== undefined && ag.homeY >= ctx.holdPostYMin;
        for (let zi = 0; zi < ctx.zombieTargets.length; zi++) {
          const zt = ctx.zombieTargets[zi];
          // Knife rushers stay on same floor; gunmen & balcony shooters engage across elevations
          if (ag.behavior === 'rusher' && Math.abs(zt.y - ag.y) > 2.2) continue;
          const zdx = zt.x - ag.x;
          const zdz = zt.z - ag.z;
          const zdXZ = Math.hypot(zdx, zdz);
          if (zdXZ > 34) continue;
          const zAimY = zt.y + (zt.isJuggernaut ? 1.85 : 1.18);
          const zLos = collisionWorld.hasLineOfSight3D(ag.x, eyeY, ag.z, zt.x, zAimY, zt.z);
          if (zLos) {
            if (!bestZHasLos || zdXZ < bestZDist) {
              bestZHasLos = true;
              bestZDist = zdXZ;
              bestZ = zt;
            }
          } else if (!bestZHasLos && !onBalcony && zdXZ < bestZDist && Math.abs(zt.y - ag.y) <= 2.2) {
            bestZDist = zdXZ;
            bestZ = zt;
          }
        }
        // Prefer zombie target if it has LOS and is closer than player (or within 16m, or player occluded)
        // 1L HOLDS ARE EXPOSURE: when player is locked in an execution hold with clear LOS, prioritize taking free shots at him!
        const holdFocusPlayer = Boolean(ctx.playerExecutingHold && hasPlayerLOS);
        const pickZombie =
          !holdFocusPlayer &&
          bestZ !== null &&
          (bestZHasLos
            ? !hasPlayerLOS || bestZDist < distXZP + 4.0 || bestZDist < 12.0
            : !hasPlayerLOS && bestZDist < distXZP);
        if (pickZombie && bestZ) {
          tgtIsZombie = true;
          tgtZombieKey = bestZ.key;
          tgtX = bestZ.x;
          tgtFeetY = bestZ.y;
          tgtY = bestZ.y + (bestZ.isJuggernaut ? 1.85 : 1.18);
          tgtZ = bestZ.z;
          has3DLOS = bestZHasLos;
        }
      }

      if (ag.bellTargetT > 0) {
        ag.bellTargetT = Math.max(0, ag.bellTargetT - dt);
        if (!has3DLOS && !tgtIsZombie) {
          tgtX = ag.bellTargetX;
          tgtZ = ag.bellTargetZ;
          tgtFeetY = ag.y;
          tgtY = ag.y + 1.48;
        }
      }

      const dx = tgtX - ag.x;
      const dy = tgtY - (ag.y + 1.48);
      const dz = tgtZ - ag.z;
      const distXZ = Math.hypot(dx, dz) || 0.001;
      const dist3D = Math.hypot(distXZ, dy) || 0.001;
      const toPlayerX = dx / distXZ;
      const toPlayerZ = dz / distXZ;
      const targetY = tgtY;

      const desiredYaw = Math.atan2(dx, dz);
      const yawDiff = normalizeAngle(desiredYaw - ag.yaw);
      const yawRate = ag.role === 'sniper' ? 4.2 : 6.5;
      ag.yaw = normalizeAngle(ag.yaw + THREE.MathUtils.clamp(yawDiff, -yawRate * dt, yawRate * dt));

      // ==================== SNIPER ANTI-CLIMB LAW + PERCH RELOCATION ====================
      if (ag.role === 'sniper') {
        if (ag.sniperCooldown > 0) ag.sniperCooldown = Math.max(0, ag.sniperCooldown - dt);
        if (ag.relocateCooldown > 0) ag.relocateCooldown = Math.max(0, ag.relocateCooldown - dt);

        // Item 17: If player closes within <18m XZ & <6m Y, sniper abandons perch and relocates
        // (Disabled in THE HOTEL so annex window sniper nests are enterable and killable!)
        if (
          !ctx.disableSniperRelocate &&
          ctx.sniperPerches &&
          ctx.sniperPerches.length > 1 &&
          ag.relocateCooldown <= 0 &&
          distXZ < 18 &&
          Math.abs(py - ag.y) < 6
        ) {
          let bestPerch: { x: number; y: number; z: number; yaw?: number } | null = null;
          let bestPerchDist = 24;
          for (let p = 0; p < ctx.sniperPerches.length; p++) {
            const perch = ctx.sniperPerches[p];
            const dp = Math.hypot(perch.x - px, perch.z - pz);
            const fromSelf = Math.hypot(perch.x - ag.x, perch.z - ag.z);
            if (dp > bestPerchDist && fromSelf > 12) {
              bestPerchDist = dp;
              bestPerch = perch;
            }
          }
          if (bestPerch) {
            ag.x = bestPerch.x;
            ag.y = bestPerch.y;
            ag.z = bestPerch.z;
            ag.homeX = bestPerch.x;
            ag.homeY = bestPerch.y;
            ag.homeZ = bestPerch.z;
            ag.sniperLockSec = 0;
            ag.relocateCooldown = 9.0;
            ag.root.position.set(ag.x, ag.y, ag.z);
            if (ag.sniperLaser) ag.sniperLaser.visible = false;
            if (ag.sniperGlint) ag.sniperGlint.visible = false;
            ag.rayBox.min.set(ag.x - 0.38, ag.y, ag.z - 0.38);
            ag.rayBox.max.set(ag.x + 0.38, ag.y + 1.78 * ag.bodyScale, ag.z + 0.38);
            continue;
          }
        }

        // Compute lateral dodge speed perpendicular to sniper sightline
        const perpX = -toPlayerZ;
        const perpZ = toPlayerX;
        const lateralSpeed = Math.abs(pvx * perpX + pvz * perpZ);

        ag.root.updateMatrixWorld(true);
        ag.gunVisual.muzzleAnchor.getWorldPosition(_muzzleWorld);
        _aimTarget.set(px, targetY, pz);

        // HONEST SIGHTLINE LAW: verify BOTH eye ray AND muzzle ray against solid 3D walls/slabs
        const muzzleHit = collisionWorld.raycast3D(
          _muzzleWorld.x,
          _muzzleWorld.y,
          _muzzleWorld.z,
          px,
          targetY,
          pz,
        );
        const muzzleDistToTarget = _muzzleWorld.distanceTo(_aimTarget);
        const muzzleClear =
          !muzzleHit.hit &&
          !isSniperRayOccludedByExtraTargets(
            _muzzleWorld.x,
            _muzzleWorld.y,
            _muzzleWorld.z,
            px,
            targetY,
            pz,
            muzzleDistToTarget,
            ctx.extraRayTargets,
          );

        const exposedAndClear = has3DLOS && muzzleClear && !ctx.playerInInterior && hostile;
        if (exposedAndClear && ag.staggerTimer <= 0.04) {
          ag.aimRamp = Math.min(1, ag.aimRamp + dt * 2.5);
          // Wall-climbing/running exposed builds sniper lock faster; crouching/crawling/dodging spoils lock!
          const climbPenalty = ctx.playerExposedOnWall ? 1.48 : 1.0;
          const stanceLockScale = stance === 'crawl' ? 0.32 : stance === 'crouch' ? 0.62 : 1.0;
          const evadeSlow = lateralSpeed > 7.2 ? 0.32 : lateralSpeed > 4.2 ? 0.68 : 1.0;
          ag.sniperLockSec = Math.min(
            SNIPER_LOCK_TIME_SEC + 0.1,
            ag.sniperLockSec + dt * climbPenalty * stanceLockScale * evadeSlow,
          );
          if (lateralSpeed > 10.5) {
            // Violent wall-jump/fast car dodge breaks fine lock slightly
            ag.sniperLockSec = Math.max(0, ag.sniperLockSec - dt * 1.15);
          }
        } else {
          // Cover immediately resets/spoils sniper aim lock
          ag.aimRamp = Math.max(0.15, ag.aimRamp - dt * 2.0);
          ag.sniperLockSec = Math.max(0, ag.sniperLockSec - dt * 2.4);
        }

        const lock01 = THREE.MathUtils.clamp(ag.sniperLockSec / SNIPER_LOCK_TIME_SEC, 0, 1);
        if (lock01 > maxSniperExposure01) maxSniperExposure01 = lock01;

        if (ag.sniperGlint) {
          ag.sniperGlint.visible = exposedAndClear && lock01 > 0.08;
          const sc = 0.65 + lock01 * 1.45;
          ag.sniperGlint.scale.setScalar(sc);
        }
        if (ag.sniperLaser) {
          // Laser beam NEVER penetrates walls: only visible when strictly unoccluded, clamped to wall hit
          if (exposedAndClear && lock01 > 0.14) {
            ag.sniperLaser.visible = true;
            ag.sniperLaser.position.copy(_muzzleWorld);
            ag.sniperLaser.lookAt(_aimTarget);
            const beamLen = muzzleHit.hit ? Math.min(muzzleDistToTarget, muzzleHit.dist) : muzzleDistToTarget;
            ag.sniperLaser.scale.set(0.7 + lock01 * 1.1, 0.7 + lock01 * 1.1, Math.max(0.05, beamLen));
          } else {
            ag.sniperLaser.visible = false;
          }
        }

        // Fire accurate heavy rifle round once lock reaches full threshold!
        if (exposedAndClear && ag.sniperLockSec >= SNIPER_LOCK_TIME_SEC && ag.sniperCooldown <= 0) {
          ag.sniperLockSec = SNIPER_LOCK_TIME_SEC * 0.35; // brief re-acquire pause after firing
          ag.sniperCooldown = 1.85 + rand() * 0.65;
          _aimTarget.set(px, targetY, pz);
          _shotDir.subVectors(_aimTarget, _muzzleWorld).normalize();

          triggerEnemyCarbineFlash(ag.gunVisual, lightPool, _muzzleWorld);
          arenaAudio.playGunshot('sniper_crack', 2);
          arenaAudio.playGunshot('sniper', dist3D);

          const res = fireSharedWeapon({
            origin: _muzzleWorld,
            muzzleWorld: _muzzleWorld,
            dir: _shotDir,
            shooterKind: 'shooter',
            shooterId: ag.key,
            spreadRad: lateralSpeed > 6.5 ? 0.036 : 0.009,
            rayTargets: shotRayTargets,
            collisionWorld,
            fxPool,
            districtId: 'DEMO',
            listenerPos: ctx.playerPos,
            weaponId: 'service_carbine',
            flatFloorY: ag.y,
          });

          if (res.hit && res.agentId === '__player__' && !ctx.playerInInterior) {
            // Double-check strict 3D Cover Law before applying hit
            if (collisionWorld.hasLineOfSight3D(_muzzleWorld.x, _muzzleWorld.y, _muzzleWorld.z, px, targetY, pz)) {
              if (!ctx.onTryInterceptBullet?.(_muzzleWorld, res.point)) {
                ctx.onPlayerHit?.(36, ag.faction, 'sniper');
              }
            }
          } else if (res.hit && res.agentId && res.agentId.startsWith('car_')) {
            // Car hull absorbs sniper bullet!
            ctx.onVehicleHit?.(res.agentId, 44, res.point);
          }
        }

        poseLivingShooter(ag, 0, elapsed);
        updateEnemyCarbineVisual(ag.gunVisual, dt, elapsed, exposedAndClear ? Math.max(0.35, lock01) : 0.1, ag.id);
        ag.rayBox.min.set(ag.x - 0.38, ag.y, ag.z - 0.38);
        ag.rayBox.max.set(ag.x + 0.38, ag.y + 1.78 * ag.bodyScale, ag.z + 0.38);
        continue;
      }

      // ==================== GROUND SHOOTER / FAMILY GUARD ====================
      ag.strafeTimer -= dt;
      if (ag.strafeTimer <= 0) {
        ag.strafeTimer = 1.6 + rand() * 1.8;
        ag.strafeSign = ag.strafeSign === 1 ? -1 : 1;
      }

      let moveX = 0;
      let moveZ = 0;
      let moveSpeed = 0;
      const vertDist = Math.abs(tgtFeetY - ag.y);
      const isBalconyPost = ctx.holdPostYMin !== undefined && ag.homeY >= ctx.holdPostYMin;
      const darkUnlitGate =
        ctx.darkSightMaxM !== undefined &&
        !ctx.playerFlashlightVisible &&
        !ctx.playerEmberVisible &&
        ag.emberContactT <= 0 &&
        ag.bellTargetT <= 0;
      const engagedDistCap = darkUnlitGate ? Math.min(28, ctx.darkSightMaxM!) : 28;
      const engaged =
        hostile &&
        (has3DLOS ||
          ag.bellTargetT > 0 ||
          (distXZ < engagedDistCap && (isBalconyPost || vertDist < 3.6)));

      if (has3DLOS) ag.noLosT = 0;
      else ag.noLosT += dt;
      ag.emberContactT = Math.max(0, ag.emberContactT - dt);
      if (ag.emberContactT > 0) ag.noLosT = 0;
      ag.coverDuck +=
        ((ag.coverState === 2 ? 1 : ag.coverState === 3 ? 0.15 : 0) - ag.coverDuck) *
        Math.min(1, dt * 10);

      // ============ ROLE / SKILL BEHAVIORS (warehouse + summit waves) ============
      // Shooter skill sets the pace: rushers charge, holders keep range,
      // flankers work the sides, and skilled gunmen fight from cover —
      // snap to a box end, duck, lean out to fire, duck back, reposition.
      let behaviorDrove = false;
      if (isBalconyPost) {
        // Balcony shooters stay posted along their elevated platform overlooking the hall
        behaviorDrove = true;
        const hdx = ag.homeX - ag.x;
        const hdz = ag.homeZ - ag.z;
        const homeDist = Math.hypot(hdx, hdz);
        if (homeDist > 1.85) {
          moveX = hdx;
          moveZ = hdz;
          moveSpeed = 1.9;
        } else if (engaged && ag.staggerTimer <= 0.02) {
          // Subtle lateral post strafe along balcony rail without stepping off edge
          moveX = -toPlayerZ * ag.strafeSign;
          moveZ = toPlayerX * ag.strafeSign;
          moveSpeed = 0.85;
        }
      } else if (ag.behavior === 'bomber') {
        // BOMBER: runs straight at the PLAYER — never zombies, never cover,
        // never a gun. In reach he pulls the cord: a visible 0.55 s beat
        // (hand to chest) that is the player's window — break 3.4 m and the
        // pull aborts; he resumes the chase and tries again.
        behaviorDrove = true;
        const distPlayer = Math.hypot(px - ag.x, pz - ag.z);
        const vertPlayer = Math.abs(py - ag.y);
        if (ag.cordPullT > 0) {
          ag.cordPull01 = Math.min(1, ag.cordPull01 + dt / 0.12);
          ag.cordPullT -= dt;
          if (distPlayer > 3.4) {
            ag.cordPullT = 0;
            ag.cordPull01 = 0;
          } else if (ag.cordPullT <= 0) {
            ag.pendingDetonate = true;
            ag.cordPullT = 0;
          }
        } else if (
          hostile &&
          distPlayer <= 2.3 &&
          vertPlayer < 2.2 &&
          ag.staggerTimer <= 0.02
        ) {
          ag.cordPullT = 0.55;
          ag.cordPull01 = 0;
        } else if (hostile && distPlayer < 42 && vertPlayer < 3.6) {
          moveX = px - ag.x;
          moveZ = pz - ag.z;
          moveSpeed = 4.6;
        }
      } else if (ag.behavior === 'rusher') {
        behaviorDrove = true;
        if (ag.lungeCd > 0) ag.lungeCd -= dt;
        if (ag.lungeWind > 0) {
          ag.lungeWind -= dt;
          if (ag.lungeWind <= 0) {
            if (distXZ <= 2.35 && vertDist < 2.2) {
              if (tgtIsZombie && tgtZombieKey) {
                _shooterPosScratch.set(ag.x, ag.y + 1.1, ag.z);
                ctx.onZombieHit?.(tgtZombieKey, 24, _shooterPosScratch);
              } else {
                ctx.onPlayerHit?.(13, ag.faction, ag.role);
              }
            }
            ag.lungeCd = 0.95;
          }
        } else if (hostile && distXZ < 36 && vertDist < 3.4) {
          if (distXZ > 1.55) {
            moveX = toPlayerX;
            moveZ = toPlayerZ;
            moveSpeed = 4.55;
          } else if (ag.lungeCd <= 0 && ag.staggerTimer <= 0.02) {
            ag.lungeWind = 0.2;
          }
        }
      } else if (ag.skilled && ctx.coverPoints && ag.coverState !== 0) {
        behaviorDrove = true;
        const cp = ctx.coverPoints[ag.coverPointIdx];
        if (ag.coverState === 1) {
          if (!cp) {
            releaseCoverClaim(ag);
          } else {
            ag.coverTimer -= dt;
            const dxC = cp.x - ag.x;
            const dzC = cp.z - ag.z;
            const dC = Math.hypot(dxC, dzC);
            if (dC < 0.55 || ag.coverTimer <= 0) {
              ag.x = cp.x;
              ag.z = cp.z;
              ag.coverBaseX = cp.x;
              ag.coverBaseZ = cp.z;
              ag.coverState = 2;
              // SPECTRUM: careful shooters stay ducked longer between peeks
              ag.coverTimer =
                (0.5 + rand() * 0.55) * (ag.spec ? 0.7 + ag.spec.carefulness * 1.15 : 1);
              ag.peeksLeft = 2 + Math.floor(rand() * 2);
            } else {
              moveX = dxC / (dC || 1);
              moveZ = dzC / (dC || 1);
              moveSpeed = 3.9;
            }
          }
        } else if (ag.coverState === 2) {
          ag.coverTimer -= dt;
          if (ag.coverTimer <= 0) {
            // Lean out around the corner: step sideways past the box edge
            const perpX = -toPlayerZ * ag.strafeSign;
            const perpZ = toPlayerX * ag.strafeSign;
            const cand = collisionWorld.resolveCircleAtY(
              ag.coverBaseX + perpX * 0.66,
              ag.y,
              ag.coverBaseZ + perpZ * 0.66,
              SHOOTER_RADIUS,
              1.74,
            );
            const cl = clampInside(cand.x, cand.z);
            ag.x = cl.x;
            ag.z = cl.z;
            ag.coverState = 3;
            // SPECTRUM: careful shooters expose themselves for less time —
            // head/gun over the box, fire the short burst, gone.
            ag.coverTimer = 2.4 * (ag.spec ? 1.18 - ag.spec.carefulness * 0.6 : 1);
            ag.burstCooldown = Math.min(ag.burstCooldown, 0.12);
          }
        } else if (ag.coverState === 3) {
          ag.coverTimer -= dt;
          if (ag.coverTimer <= 0) endPeek(ag);
        }
      } else if (ag.behavior === 'holder' && engaged && ag.staggerTimer <= 0.02) {
        behaviorDrove = true;
        if (distXZ < 8 && ag.skilled && ctx.coverPoints && ag.coverState === 0) {
          tryClaimCover(ag, ctx.coverPoints, px, pz, true);
        }
        if (distXZ < 12) {
          moveX = -toPlayerX * 0.85 + -toPlayerZ * ag.strafeSign * 0.45;
          moveZ = -toPlayerZ * 0.85 + toPlayerX * ag.strafeSign * 0.45;
          moveSpeed = 3.4;
        } else if (distXZ > 27) {
          moveX = toPlayerX;
          moveZ = toPlayerZ;
          moveSpeed = 3.3;
        } else {
          moveX = -toPlayerZ * ag.strafeSign;
          moveZ = toPlayerX * ag.strafeSign;
          moveSpeed = 1.7;
        }
      } else if (ag.behavior === 'flanker' && engaged && ag.staggerTimer <= 0.02) {
        const bearing = Math.atan2(ag.x - px, ag.z - pz);
        const wpX = px + Math.sin(bearing + ag.flankSign * 1.05) * 11;
        const wpZ = pz + Math.cos(bearing + ag.flankSign * 1.05) * 11;
        const dWp = Math.hypot(wpX - ag.x, wpZ - ag.z);
        if (Math.abs(dWp - ag.flankWpDist) < 0.02) ag.flankStuckT += dt;
        else ag.flankStuckT = 0;
        ag.flankWpDist = dWp;
        if (ag.flankStuckT > 1.4) {
          ag.flankSign = ag.flankSign === 1 ? -1 : 1;
          ag.flankStuckT = 0;
        }
        if (distXZ > 9.5 && dWp > 1.6) {
          behaviorDrove = true;
          moveX = wpX - ag.x;
          moveZ = wpZ - ag.z;
          moveSpeed = 3.7;
        }
      }

      if (!behaviorDrove && engaged && ag.staggerTimer <= 0.02) {
        // SPECTRUM movement: bravery sets how close he'll work (brave men
        // advance across open ground and fight at 4 m; shaken men keep
        // 10 m+ and stop pushing entirely when their wave has thinned out).
        const specMove = ag.spec !== null;
        const eBrave = specMove ? effBravery(ag) : 0.5;
        const advanceDist = specMove ? THREE.MathUtils.lerp(19.0, 14.0, eBrave) : 16.5;
        const retreatDist = specMove ? THREE.MathUtils.lerp(10.5, 4.2, eBrave) : 7.2;
        const waveThinned =
          specMove &&
          ag.waveId >= 0 &&
          (waveAliveCount.get(ag.waveId) ?? 99) <= 3 &&
          eBrave < 0.45;
        const pushAllowed = !waveThinned || ag.noLosT > 2.5;
        if ((!has3DLOS || distXZ > advanceDist) && pushAllowed) {
          moveX = toPlayerX;
          moveZ = toPlayerZ;
          moveSpeed = specMove ? 3.2 * (0.88 + effAggression(ag) * 0.4) : 3.2;
        } else if (distXZ < retreatDist) {
          moveX = -toPlayerX * 0.7 + -toPlayerZ * ag.strafeSign * 0.7;
          moveZ = -toPlayerZ * 0.7 + toPlayerX * ag.strafeSign * 0.7;
          moveSpeed = 2.5;
        } else {
          moveX = -toPlayerZ * ag.strafeSign;
          moveZ = toPlayerX * ag.strafeSign;
          moveSpeed = 2.1;
        }
      } else if (!hostile && ag.role === 'guard') {
        // Guards patrol calmly around home post when neutral
        const hdx = ag.homeX - ag.x;
        const hdz = ag.homeZ - ag.z;
        if (Math.hypot(hdx, hdz) > 1.2) {
          moveX = hdx;
          moveZ = hdz;
          moveSpeed = 1.5;
        }
      }

      if (ag.buckle01 > 0.01) moveSpeed *= 1 - 0.80 * ag.buckle01;
      if (moveSpeed > 0.05) {
        const len = Math.hypot(moveX, moveZ) || 1;
        let stepX = ag.x + (moveX / len) * moveSpeed * dt;
        let stepZ = ag.z + (moveZ / len) * moveSpeed * dt;
        if (isBalconyPost) {
          // Keep balcony shooters safely anchored to their elevated platform post
          const offX = stepX - ag.homeX;
          const offZ = stepZ - ag.homeZ;
          const offLen = Math.hypot(offX, offZ);
          if (offLen > 1.95) {
            stepX = ag.homeX + (offX / offLen) * 1.95;
            stepZ = ag.homeZ + (offZ / offLen) * 1.95;
          }
        }
        const col = collisionWorld.resolveCircleAtY(stepX, ag.y, stepZ, SHOOTER_RADIUS, 1.74);
        const cl = clampInside(col.x, col.z);
        if (isBalconyPost && ctx.getFloorY) {
          const nextFloorY = ctx.getFloorY(cl.x, ag.y, cl.z);
          if (Math.abs(nextFloorY - ag.homeY) < 0.65) {
            ag.x = cl.x;
            ag.z = cl.z;
            ag.y = nextFloorY;
          }
        } else {
          ag.x = cl.x;
          ag.z = cl.z;
          if (ctx.getFloorY) {
            ag.y = ctx.getFloorY(ag.x, ag.y, ag.z);
          }
        }
        ag.gaitPhase += dt * moveSpeed * 3.1;
      }

      const canShoot =
        hostile &&
        has3DLOS &&
        dist3D < 32 &&
        ag.staggerTimer <= 0.04 &&
        ag.behavior !== 'rusher' &&
        ag.behavior !== 'bomber' &&
        ag.reloadT <= 0 &&
        ag.shield01 < 0.6 &&
        ag.guard01 < 0.35 &&
        ag.coverState !== 1 &&
        ag.coverState !== 2;
      const deliberateHoldTarget = Boolean(ctx.playerExecutingHold && !tgtIsZombie && has3DLOS);
      if (canShoot) {
        // Skilled shooters acquire fast — reaction time is the pace lever.
        // SPECTRUM: accuracy + aggression quicken acquisition further.
        // EMBER: a shooter holding ember contact is already looking at the
        // glow — his aim ramps 60% faster the moment true LOS opens.
        // 1L EXPOSURE: stationary executing player gets focused deliberately fast.
        const aimRateBase = ag.spec
          ? (ag.skilled ? 4.0 : 2.2) * (0.75 + ag.spec.accuracy * 0.5 + effAggression(ag) * 0.25)
          : ag.skilled
            ? 4.0
            : 2.2;
        const aimRate =
          aimRateBase *
          (ag.emberContactT > 0 ? 1.6 : 1) *
          (deliberateHoldTarget ? 2.25 : 1);
        ag.aimRamp = Math.min(1, ag.aimRamp + dt * aimRate);
      } else {
        ag.aimRamp = Math.max(0.15, ag.aimRamp - dt * 1.8);
        ag.burstLeft = 0;
      }

      if (ag.burstLeft > 0 && canShoot) {
        ag.fireCooldown -= dt;
        if (ag.fireCooldown <= 0) {
          ag.burstLeft--;
          ag.magLeft = Math.max(0, ag.magLeft - 1);
          ag.shotsInBurst++;
          // SPECTRUM: aggression tightens the intra-burst cadence
          const cadenceMul = ag.spec ? 1.12 - effAggression(ag) * 0.3 : 1;
          ag.fireCooldown = (ag.weaponId === 'full_auto_carbine' ? 0.11 : 0.16) * cadenceMul;

          ag.root.updateMatrixWorld(true);
          ag.gunVisual.muzzleAnchor.getWorldPosition(_muzzleWorld);
          _aimTarget.set(tgtX, targetY, tgtZ);
          if (ag.skilled && !tgtIsZombie) {
            // Lead the player's movement a little — skilled, not aimbot:
            // honest LOS still gates every shot above. SPECTRUM: the lead
            // is only as good as the man's accuracy.
            const leadT =
              Math.min(0.5, dist3D / 55) * 0.75 * (ag.spec ? 0.4 + ag.spec.accuracy * 0.8 : 1);
            _aimTarget.x += pvx * leadT;
            _aimTarget.z += pvz * leadT;
          }
          _shotDir.subVectors(_aimTarget, _muzzleWorld).normalize();

          triggerEnemyCarbineFlash(ag.gunVisual, lightPool, _muzzleWorld);
          arenaAudio.playGunshot(
            ag.weaponId === 'full_auto_carbine' ? 'enemy_full_auto' : 'enemy_carbine',
            dist3D,
          );

          // SPECTRUM SPREAD LAW: accuracy sets the base cone; a sprayer's
          // muzzle CLIMBS visibly as the burst runs; firing on the move
          // costs accuracy (the brave pay for advancing under fire).
          let spreadRad = ag.skilled ? 0.021 : 0.052;
          if (ag.spec) {
            spreadRad = THREE.MathUtils.lerp(0.058, 0.0135, ag.spec.accuracy);
            spreadRad *= 1 + (1 - ag.spec.style) * ag.shotsInBurst * 0.16;
            spreadRad *= 1 + Math.min(5, moveSpeed) * 0.09;
          }
          if (deliberateHoldTarget) spreadRad *= 0.72;

          const res = fireSharedWeapon({
            origin: _muzzleWorld,
            muzzleWorld: _muzzleWorld,
            dir: _shotDir,
            shooterKind: 'shooter',
            shooterId: ag.key,
            spreadRad,
            rayTargets: shotRayTargets,
            collisionWorld,
            fxPool,
            districtId: 'DEMO',
            listenerPos: ctx.playerPos,
            weaponId: ag.weaponId,
            flatFloorY: ag.y,
          });

          if (res.hit && res.agentId === '__player__') {
            if (collisionWorld.hasLineOfSight3D(_muzzleWorld.x, _muzzleWorld.y, _muzzleWorld.z, px, actualEyeY, pz)) {
              if (!ctx.onTryInterceptBullet?.(_muzzleWorld, res.point)) {
                ctx.onPlayerHit?.(6, ag.faction, ag.role);
              }
            }
          } else if (res.hit && res.agentId && res.agentId.startsWith('zombie_')) {
            _shooterPosScratch.set(ag.x, ag.y + 1.4, ag.z);
            ctx.onZombieHit?.(res.agentId, 16, _shooterPosScratch, res.point);
          } else if (res.hit && res.agentId && res.agentId.startsWith('car_')) {
            ctx.onVehicleHit?.(res.agentId, 11, res.point);
          }

          if (ag.burstLeft === 0) {
            ag.shotsInBurst = 0;
            if (ag.spec) {
              // SPECTRUM PAUSE LAW: carefulness stretches the pause AND
              // makes it metronomic (a countable rhythm you can time);
              // aggression shortens it. Running dry ends the burst in a
              // reload instead of a pause.
              const mean = ag.skilled ? 0.75 : 1.7;
              const jitter = rand() * 0.35 * (1 - ag.spec.carefulness * 0.7);
              ag.burstCooldown =
                mean * (1 + ag.spec.carefulness * 0.85) * (1 - effAggression(ag) * 0.22) + jitter;
            } else {
              // Disciplined bursts for skilled shooters: shorter reset
              ag.burstCooldown = ag.skilled ? 0.55 + rand() * 0.4 : 1.25 + rand() * 0.95;
            }
            if (ag.magSize > 0 && ag.magLeft <= 0) {
              startReload(ag, ctx);
            }
            if (ag.coverState === 3) {
              endPeek(ag);
            } else if (
              !isBalconyPost &&
              ag.skilled &&
              ag.coverState === 0 &&
              ctx.coverPoints &&
              ctx.coverPoints.length > 0
            ) {
              // Fight from cover: break off and snap to a box end.
              // SPECTRUM: the urge to relocate is carefulness itself —
              // the sprayer class NEVER does this (no cover instinct),
              // and shaken men relocate AWAY from the player.
              const coverProb = ag.spec
                ? ag.terrorClass === 'sprayer'
                  ? 0
                  : 0.15 + ag.spec.carefulness * 0.7
                : 0.7;
              if (rand() < coverProb) {
                tryClaimCover(ag, ctx.coverPoints, tgtX, tgtZ, ag.spec ? effBravery(ag) < 0.35 : false);
              }
            }
          }
        }
      } else if (canShoot && ag.aimRamp >= 0.95) {
        ag.burstCooldown -= dt * (deliberateHoldTarget ? 2.4 : 1);
        if (ag.burstCooldown <= 0) {
          if (ag.magSize > 0 && ag.magLeft <= 0) {
            startReload(ag, ctx);
          } else {
            // SPECTRUM BURST LAW: style stretches the burst (sprayer =
            // long climbing rips), carefulness trims it to short aimed
            // pops; a magazine in its last quarter audibly shortens
            // bursts as the man runs dry.
            let burstLen = ag.skilled
              ? ag.weaponId === 'full_auto_carbine'
                ? 5
                : 4
              : ag.weaponId === 'full_auto_carbine'
                ? 4
                : 3;
            if (ag.spec) {
              const styleAdj = ag.spec.style < 0.35 ? 3 : ag.spec.style < 0.6 ? 1 : ag.spec.style > 0.8 ? -1 : 0;
              const careAdj = ag.spec.carefulness > 0.7 ? -1 : 0;
              burstLen = THREE.MathUtils.clamp(burstLen + styleAdj + careAdj, 2, 11);
              if (ag.magSize > 0 && ag.magLeft <= Math.ceil(ag.magSize * 0.25)) {
                burstLen = Math.min(burstLen, Math.max(1, ag.magLeft));
              }
              if (ag.magSize > 0) burstLen = Math.min(burstLen, ag.magLeft);
            }
            ag.burstLeft = burstLen;
            ag.shotsInBurst = 0;
            ag.fireCooldown = 0;
          }
        }
      }

      poseLivingShooter(ag, moveSpeed, elapsed);
      if (ag.buckle01 > 0.01) poseShooterBuckle(ag);
      updateEnemyCarbineVisual(
        ag.gunVisual,
        dt,
        elapsed,
        canShoot ? ag.aimRamp : 0.12,
        ag.id,
      );
      ag.rayBox.min.set(ag.x - 0.38, ag.y, ag.z - 0.38);
      ag.rayBox.max.set(ag.x + 0.38, ag.y + 1.78 * ag.bodyScale, ag.z + 0.38);
    }

    // BOMBER DETONATIONS — deferred to after the agent loop so blast
    // damage (which can prune corpses) never mutates the array mid-loop.
    // A blast that kills another bomber queues HIS charge for this same
    // pass: chain detonations, one frame apart at most.
    for (let i = 0; i < agents.length; i++) {
      const b = agents[i];
      if (!b) break; // corpse pruning inside a detonation may shrink the array
      if (b.pendingDetonate && !b.detonated) {
        detonateBomber(b, ctx);
      }
    }
    updateExplosionFx(dt, ctx);
  };

  const trySeverShooterLimb = (
    ag: EnemyShooterAgent,
    preferredMask: number,
    dirX: number,
    dirZ: number,
    impStr: number,
    shooterPos?: THREE.Vector3,
  ): boolean => {
    const order = [
      preferredMask,
      preferredMask === 1 ? 2 : preferredMask === 2 ? 1 : preferredMask === 4 ? 8 : 4,
      1, 2, 4, 8,
    ];
    let bit = 0;
    for (let i = 0; i < order.length; i++) {
      const candidate = order[i];
      if (candidate && (ag.severedLimbsMask & candidate) === 0) {
        bit = candidate;
        break;
      }
    }
    if (bit === 0) return false;
    ag.severedLimbsMask |= bit;
    const isLeg = bit === 4 || bit === 8;
    const sideSign = bit === 1 || bit === 4 ? 1 : -1;
    if (bit === 1) ag.leftElbowPivot.visible = false;
    else if (bit === 2) ag.rightElbowPivot.visible = false;
    else if (bit === 4) ag.leftKneePivot.visible = false;
    else ag.rightKneePivot.visible = false;

    const sideOff = sideSign * 0.22 * ag.bodyScale;
    const sx = ag.x + Math.cos(ag.yaw) * sideOff;
    const sz = ag.z - Math.sin(ag.yaw) * sideOff;
    const fallFactor = ag.dying ? Math.max(0.22, 1 - ag.deathProgress * 0.85) : 1;
    const sy = ag.y + (isLeg ? 0.56 : 1.08) * ag.bodyScale * fallFactor;
    const floorHere = floorSamplerCache ? floorSamplerCache(sx, sy, sz) : ag.y;
    launchSeveredLimb(sx, sy, sz, dirX, dirZ, impStr, floorHere, isLeg);
    const proxN = bloodProximity(shooterPos, sx, sz);
    spawnBloodBurst(sx, sy, sz, Math.round(18 * proxN.countMul), shooterPos, proxN.sizeMul);
    return true;
  };

  const getRayTargets = (origin: THREE.Vector3, radiusM: number): FpsRayTarget[] => {
    rayTargetsOut.length = 0;
    const r2 = radiusM * radiusM;
    for (let i = 0; i < agents.length; i++) {
      const ag = agents[i];
      if (ag.concedePhase === 'done') continue;
      if (!ag.alive && (!ag.dying || ag.deathProgress >= 0.92)) continue;
      const dx = ag.x - origin.x;
      const dz = ag.z - origin.z;
      if (dx * dx + dz * dz > r2) continue;
      rayTargetsOut.push(ag.rayTarget);
    }
    return rayTargetsOut;
  };

  const getMeleeTargets = (
    out: Array<{ id: string; x: number; y: number; z: number; yaw: number; alerted: boolean }>,
  ) => {
    for (let i = 0; i < agents.length; i++) {
      const ag = agents[i];
      if (!ag.alive || ag.dying || ag.concedePhase === 'done') continue;
      out.push({
        id: ag.key,
        x: ag.x,
        y: ag.y + 1.0,
        z: ag.z,
        yaw: ag.yaw,
        alerted: ag.alerted,
      });
    }
  };

  const applyDamage = (
    agentKey: string,
    damage: number,
    shooterPos?: THREE.Vector3,
    hitPoint?: THREE.Vector3,
  ): boolean => {
    const ag = agentsByKey.get(agentKey);
    if (!ag) return false;

    const bx = hitPoint ? hitPoint.x : ag.x;
    const by = hitPoint ? hitPoint.y : ag.y + 1.15 * ag.bodyScale;
    const bz = hitPoint ? hitPoint.z : ag.z;
    const dist = shooterPos ? Math.hypot(ag.x - shooterPos.x, ag.z - shooterPos.z) : 99;
    let shotDirX = -Math.sin(ag.yaw);
    let shotDirZ = -Math.cos(ag.yaw);
    if (shooterPos) {
      const ix = ag.x - shooterPos.x;
      const iz = ag.z - shooterPos.z;
      const il = Math.hypot(ix, iz) || 1;
      shotDirX = ix / il;
      shotDirZ = iz / il;
    }

    let preferredLimbBit = 1;
    let hitZoneNow: 'head' | 'chest' | 'body' | 'limb' = 'body';
    if (hitPoint) {
      const s = Math.max(0.5, ag.bodyScale);
      const relH = (hitPoint.y - ag.y) / s;
      const cosY = Math.cos(ag.yaw);
      const sinY = Math.sin(ag.yaw);
      const localX = (hitPoint.x - ag.x) * cosY - (hitPoint.z - ag.z) * sinY;
      const isArmHit = Math.abs(localX) >= 0.115 * s && relH >= 0.84 && relH < 1.34;
      if (relH >= 1.36) hitZoneNow = 'head';
      else if (isArmHit || relH < 0.84) hitZoneNow = 'limb';
      else if (relH >= 1.0) hitZoneNow = 'chest';
      else hitZoneNow = 'body';
      if (relH < 0.84) preferredLimbBit = localX >= 0 ? 4 : 8;
      else preferredLimbBit = localX >= 0 ? 1 : 2;
    }

    // Deliverable 3A/3B: Shooting a falling/ragdolling body stacks cumulative
    // impulse so close-range riddling sends the corpse sliding ~1-2 m & can sever limbs.
    if (!ag.alive || ag.dying) {
      if (ag.deathProgress >= 0.95) return false;
      const addImp = THREE.MathUtils.clamp(damage / 42, 0.28, 1.45) * (dist <= 4.5 ? 1.25 : 0.85);
      ag.ragSlideVx += shotDirX * addImp * 1.45;
      ag.ragSlideVz += shotDirZ * addImp * 1.45;
      const slideSpd = Math.hypot(ag.ragSlideVx, ag.ragSlideVz);
      if (slideSpd > 6.4) {
        const sScale = 6.4 / slideSpd;
        ag.ragSlideVx *= sScale;
        ag.ragSlideVz *= sScale;
      }
      ag.ragSettled = false;
      ag.ragT = Math.min(ag.ragT, 1.35);
      ag.ragVel[6] += (rand() - 0.5) * (1.8 + addImp * 1.1);
      ag.ragTumbleZ += (rand() - 0.5) * 0.45;
      const proxDead = bloodProximity(shooterPos, bx, bz);
      spawnBloodBurst(bx, by, bz, Math.round(14 * proxDead.countMul), shooterPos, proxDead.sizeMul);
      if (dist <= 5.5) {
        ag.closeDmgAccum += damage;
        if (hitZoneNow === 'head') ag.closeHeadDmgAccum += damage;
        if (!ag.headBlown && (hitZoneNow === 'head' || ag.closeHeadDmgAccum >= 46)) {
          ag.headBlown = true;
          spawnBloodBurst(ag.x, ag.y + 0.55 * ag.bodyScale, ag.z, Math.round(16 * proxDead.countMul), shooterPos, proxDead.sizeMul);
        } else if (damage >= 34 || ag.closeDmgAccum >= 42) {
          if (trySeverShooterLimb(ag, preferredLimbBit, shotDirX, shotDirZ, 1.25 + addImp, shooterPos)) {
            ag.closeDmgAccum = Math.max(0, ag.closeDmgAccum - 42);
          }
        }
      }
      return false;
    }

    ag.hp -= damage;
    ag.hitZone = hitZoneNow;
    ag.staggerTimer = 0.22;
    ag.staggerDuration = 0.22;
    ag.reactionKind = null;
    ag.pelvisDip = 0;
    ag.alerted = true;
    ag.sniperLockSec = Math.max(0, ag.sniperLockSec - 0.9); // flinch spoils sniper lock!
    let hitFromFront = true;
    if (shooterPos) {
      const toSx = shooterPos.x - ag.x;
      const toSz = shooterPos.z - ag.z;
      hitFromFront = toSx * Math.sin(ag.yaw) + toSz * Math.cos(ag.yaw) >= 0;
    }
    ag.hitFromFront = hitFromFront;
    ag.flinchPitch = hitFromFront ? -0.45 : 0.40;
    ag.flinchYaw = (rand() < 0.5 ? -1 : 1) * 0.32;

    // Deliverable 3B: Accumulate rapid shot momentum while alive so riddling sends the kill flying.
    const hitImp = THREE.MathUtils.clamp(damage / 44, 0.25, 1.35) * (dist <= 4.5 ? 1.2 : 0.85);
    ag.recentHitImpX = ag.recentHitImpX * 0.65 + shotDirX * hitImp;
    ag.recentHitImpZ = ag.recentHitImpZ * 0.65 + shotDirZ * hitImp;
    ag.recentHitImpAccum = Math.min(2.4, ag.recentHitImpAccum + hitImp * 0.72);
    if (hitImp >= 0.45 || ag.recentHitImpAccum >= 0.95) {
      const kPush = THREE.MathUtils.clamp(hitImp * 1.15, 0.4, 2.8);
      ag.knockbackVx += shotDirX * kPush;
      ag.knockbackVz += shotDirZ * kPush;
    }
    if (dist <= 5.5) {
      const closeScale = dist <= 3.0 ? 1.25 : 0.92;
      ag.closeDmgAccum += damage * closeScale;
      if (hitZoneNow === 'head') ag.closeHeadDmgAccum += damage * closeScale;
    }

    if (ag.hp > 0 && ag.execMode === 'none') {
      const isBuckleHit = hitZoneNow === 'limb' || damage >= 26 || ag.closeDmgAccum >= 34;
      if (isBuckleHit) {
        ag.buckleTimer = Math.max(ag.buckleTimer, hitZoneNow === 'limb' ? 1.35 : 0.95);
        ag.buckle01 = Math.max(ag.buckle01, hitZoneNow === 'limb' ? 0.65 : 0.42);
        if (hitPoint) {
          const cosY = Math.cos(ag.yaw);
          const sinY = Math.sin(ag.yaw);
          const lx = (hitPoint.x - ag.x) * cosY - (hitPoint.z - ag.z) * sinY;
          ag.buckleSide = lx >= 0 ? 1 : -1;
        }
      }
    }

    const prox = bloodProximity(shooterPos, bx, bz);
    let killRoll: ReturnType<typeof goreDecals.spawnMethodSplatter> | null = null;
    if (ag.hp <= 0) {
      const killMethod: GoreSplatterMethod =
        hitZoneNow === 'head'
          ? 'headshot'
          : ag.severedLimbsMask > 0
            ? 'dismember'
            : ag.closeDmgAccum >= 48
              ? 'riddled'
              : 'shot';
      killRoll = goreDecals.spawnMethodSplatter({
        method: killMethod,
        x: ag.x,
        y: ag.y,
        z: ag.z,
        dirX: shotDirX,
        dirZ: shotDirZ,
        damage,
        rangeM: dist,
      });
    }
    spawnBloodBurst(
      bx,
      by,
      bz,
      killRoll ? killRoll.burstCount : Math.round(11 * prox.countMul),
      shooterPos,
      killRoll ? killRoll.sizeMul : prox.sizeMul,
      killRoll ? killRoll.mistShare : 0.58,
      killRoll ? killRoll.spreadRad : 1.0,
    );

    if (ag.hp <= 0) {
      ag.hp = 0;
      ag.alive = false;
      ag.dying = true;
      ag.execMode = 'none';
      ag.deathProgress = 0;
      ag.fallDir = hitFromFront ? -1 : 1;
      releaseCoverClaim(ag);
      // BOMBER LAW: however he dies, the charge goes off where he stands.
      if (ag.behavior === 'bomber' && !ag.detonated) ag.pendingDetonate = true;
      if (shooterPos) {
        const combX = shotDirX * THREE.MathUtils.clamp(damage / 46, 0.55, 1.55) + ag.recentHitImpX * 0.62;
        const combZ = shotDirZ * THREE.MathUtils.clamp(damage / 46, 0.55, 1.55) + ag.recentHitImpZ * 0.62;
        const combLen = Math.hypot(combX, combZ) || 1;
        ag.ragImpX = combX / combLen;
        ag.ragImpZ = combZ / combLen;
        ag.ragImpStr = THREE.MathUtils.clamp(damage / 46 + ag.recentHitImpAccum * 0.65, 0.65, 2.35);
      } else {
        ag.ragImpX = -Math.sin(ag.yaw);
        ag.ragImpZ = -Math.cos(ag.yaw);
        ag.ragImpStr = 0.7;
      }
      const momBoost = 1 + THREE.MathUtils.clamp(ag.speedNow, 0, 5.5) * 0.16;
      ag.ragImpStr = Math.min(3.1, ag.ragImpStr * momBoost);

      // Deliverable 3A: Point-blank / heavy / close-riddled head or limb dismemberment.
      if (shooterPos) {
        const canHeadBlow =
          (ag.hitZone === 'head' && damage >= 45 && dist <= 3.2) ||
          (ag.closeHeadDmgAccum >= 46 && dist <= 5.0);
        if (canHeadBlow) {
          ag.headBlown = true;
          const fY = floorSamplerCache ? floorSamplerCache(ag.x, ag.y, ag.z) : 0;
          launchSeveredLimb(ag.x, ag.y + 1.48 * ag.bodyScale, ag.z, ag.ragImpX, ag.ragImpZ, ag.ragImpStr * 0.9, fY, false);
          goreDecals.spawnMethodSplatter({
            method: 'headshot',
            x: ag.x,
            y: ag.y,
            z: ag.z,
            dirX: ag.ragImpX,
            dirZ: ag.ragImpZ,
            damage,
            rangeM: dist,
          });
          const proxN = bloodProximity(shooterPos, ag.x, ag.z);
          spawnBloodBurst(
            ag.x,
            ag.y + 1.48 * ag.bodyScale,
            ag.z,
            Math.round(22 * proxN.countMul),
            shooterPos,
            proxN.sizeMul,
            0.52,
            1.4,
          );
        } else if (
          (ag.hitZone === 'limb' && (damage >= 42 || ag.closeDmgAccum >= 48)) ||
          (ag.closeDmgAccum >= 64 && dist <= 4.4)
        ) {
          goreDecals.spawnMethodSplatter({
            method: 'dismember',
            x: ag.x,
            y: ag.y,
            z: ag.z,
            dirX: ag.ragImpX,
            dirZ: ag.ragImpZ,
            damage,
            rangeM: dist,
          });
          trySeverShooterLimb(ag, preferredLimbBit, ag.ragImpX, ag.ragImpZ, ag.ragImpStr, shooterPos);
        }
      }
      if (ag.sniperLaser) ag.sniperLaser.visible = false;
      if (ag.sniperGlint) ag.sniperGlint.visible = false;
      pruneCorpses();
      return true;
    }
    return true;
  };

  const applyMeleeHit = (
    agentKey: string,
    damage: number,
    kind: MeleeHitKind,
    knockbackVelX: number,
    knockbackVelZ: number,
    shooterPos?: THREE.Vector3,
  ): boolean => {
    const ag = agentsByKey.get(agentKey);
    if (!ag || !ag.alive || ag.dying) return false;

    if (kind === 'stealth_choke') {
      ag.hp = 0;
      ag.alive = false;
      ag.dying = true;
      ag.deathProgress = 0;
      ag.fallDir = -1;
      ag.bloodPoolRadius = -1; // quiet non-bleeding choke collapse
      ag.knockbackVx = 0;
      ag.knockbackVz = 0;
      releaseCoverClaim(ag);
      // Even a quiet kill sets a bomber's charge off (BOMBER LAW).
      if (ag.behavior === 'bomber' && !ag.detonated) ag.pendingDetonate = true;
      ag.ragImpX = -Math.sin(ag.yaw);
      ag.ragImpZ = -Math.cos(ag.yaw);
      ag.ragImpStr = 0.15; // quiet slump — barely any throw
      if (ag.sniperLaser) ag.sniperLaser.visible = false;
      if (ag.sniperGlint) ag.sniperGlint.visible = false;
      return true;
    }

    ag.hp -= damage;
    ag.reactionKind = kind;
    ag.knockbackVx = knockbackVelX;
    ag.knockbackVz = knockbackVelZ;
    ag.alerted = true;
    ag.burstLeft = 0;
    ag.sniperLockSec = Math.max(0, ag.sniperLockSec - 1.3);
    // BASH (blunt kinds): a real stun — breaks aim, breaks a rusher's
    // charge mid-stride, and takes him out of his cover peek.
    const isBladeHit =
      kind === 'chest_stab' || kind === 'overhead' || kind === 'underhand' || kind === 'slash';
    if (!isBladeHit) {
      ag.stunTimer = Math.max(ag.stunTimer, 0.95);
      ag.lungeWind = 0;
      ag.aimRamp = 0.15;
      if (ag.coverState === 3) endPeek(ag);
    }

    if (kind === 'head_left' || kind === 'head_right') {
      ag.staggerDuration = 0.95;
      ag.staggerTimer = 0.95;
      ag.pelvisDip = 0.42;
      ag.flinchPitch = -0.34;
      ag.flinchYaw = kind === 'head_left' ? -0.82 : 0.82;
    } else if (kind === 'chest_stab') {
      ag.staggerDuration = 0.40;
      ag.staggerTimer = 0.40;
      ag.pelvisDip = 0.24;
      ag.flinchPitch = 0.62;
      ag.flinchYaw = 0.14;
    } else if (kind === 'overhead') {
      ag.staggerDuration = 0.85;
      ag.staggerTimer = 0.85;
      ag.pelvisDip = 0.54;
      ag.flinchPitch = 0.52;
      ag.flinchYaw = 0.12;
    } else if (kind === 'underhand') {
      ag.staggerDuration = 0.38;
      ag.staggerTimer = 0.38;
      ag.pelvisDip = 0.16;
      ag.flinchPitch = -0.66;
      ag.flinchYaw = -0.18;
    } else if (kind === 'slash') {
      ag.staggerDuration = 0.36;
      ag.staggerTimer = 0.36;
      ag.pelvisDip = 0.20;
      ag.flinchPitch = -0.18;
      ag.flinchYaw = 0.72;
    } else {
      ag.staggerDuration = 0.90;
      ag.staggerTimer = 0.90;
      ag.pelvisDip = 0.22;
      ag.flinchPitch = -0.42;
      ag.flinchYaw = 0.22;
    }

    // Melee kinds name the struck area — feed the hit-location system
    ag.hitZone =
      kind === 'head_left' || kind === 'head_right' || kind === 'overhead'
        ? 'head'
        : kind === 'chest_stab'
          ? 'chest'
          : 'body';
    ag.hitFromFront = true;

    const hitHeight =
      kind === 'head_left' || kind === 'head_right' || kind === 'overhead'
        ? ag.y + 1.54 * ag.bodyScale
        : ag.y + 1.12 * ag.bodyScale;
    const isBlade =
      kind === 'chest_stab' || kind === 'overhead' || kind === 'underhand' || kind === 'slash';
    // Bash impacts bleed heavier than bullet hits (realism pass), proximity-scaled
    const proxM = bloodProximity(shooterPos, ag.x, ag.z);
    spawnBloodBurst(
      ag.x,
      hitHeight,
      ag.z,
      Math.round((isBlade ? (ag.hp <= 0 ? 20 : 12) : ag.hp <= 0 ? 14 : 8) * proxM.countMul),
      shooterPos,
      proxM.sizeMul,
    );

    if (ag.hp <= 0) {
      ag.hp = 0;
      ag.alive = false;
      ag.dying = true;
      ag.deathProgress = 0;
      ag.fallDir = kind === 'chest_stab' || kind === 'overhead' ? 1 : -1;
      releaseCoverClaim(ag);
      if (ag.behavior === 'bomber' && !ag.detonated) ag.pendingDetonate = true;
      // Ragdoll impulse from the blow: a bash throws the body MUCH harder
      // than a bullet — that's the severity Lotty asked to see.
      const kbLen = Math.hypot(knockbackVelX, knockbackVelZ);
      if (kbLen > 0.01) {
        ag.ragImpX = knockbackVelX / kbLen;
        ag.ragImpZ = knockbackVelZ / kbLen;
      } else {
        ag.ragImpX = -Math.sin(ag.yaw);
        ag.ragImpZ = -Math.cos(ag.yaw);
      }
      // Base severity stays Lotty's (blade 1.5 / bash 2.3); the victim's own
      // momentum scales it like bullet kills — earned, capped at 2.6.
      const momBoostM = 1 + THREE.MathUtils.clamp(ag.speedNow, 0, 5.5) * 0.16;
      ag.ragImpStr = Math.min(2.6, (isBlade ? 1.5 : 2.3) * momBoostM);
      if (ag.sniperLaser) ag.sniperLaser.visible = false;
      if (ag.sniperGlint) ag.sniperGlint.visible = false;
      pruneCorpses();
      return true;
    }
    return true;
  };

  const getMeleeTargetStatus = (agentKey: string) => {
    const ag = agentsByKey.get(agentKey);
    if (!ag || !ag.alive || ag.dying || ag.concedePhase === 'done') return null;
    const isLow = ag.knockdownT > 0;
    return {
      downed: isLow,
      staggered: ag.staggerTimer > 0 || ag.stunTimer > 0 || ag.buckle01 > 0.15,
      headY: isLow ? ag.y + 0.34 * ag.bodyScale : ag.y + 1.54 * ag.bodyScale,
      bodyScale: ag.bodyScale,
      isJuggernaut: false,
      isShadowWalker: false,
      witnessedGrabs: ag.grabWitnessCount,
      conceding: ag.concedePhase !== 'none',
    };
  };

  const setExecutionState = (agentKey: string, opts: ExecutionVictimStateOpts) => {
    const ag = agentsByKey.get(agentKey);
    if (!ag || !ag.alive || ag.dying) return;
    if (ag.execMode !== opts.mode) ag.execTime = 0;
    ag.execMode = opts.mode;
    if (opts.mode === 'none') {
      ag.execStruggle01 = 0;
      ag.execLiftY = 0;
      return;
    }
    ag.burstLeft = 0;
    ag.lungeWind = 0;
    ag.aimRamp = 0;
    if (ag.coverState !== 0) releaseCoverClaim(ag);
    if (opts.worldX !== undefined && opts.worldZ !== undefined) {
      const cl = clampInside(opts.worldX, opts.worldZ);
      ag.x = cl.x;
      ag.z = cl.z;
    }
    if (opts.worldY !== undefined) ag.y = opts.worldY;
    if (opts.facingYaw !== undefined) ag.yaw = opts.facingYaw;
    if (opts.liftY !== undefined) ag.execLiftY = opts.liftY;
    if (opts.struggle01 !== undefined) ag.execStruggle01 = THREE.MathUtils.clamp(opts.struggle01, 0, 1);
    if (opts.headDmg01 !== undefined) ag.execHeadDmg01 = THREE.MathUtils.clamp(opts.headDmg01, 0, 1);
    if (opts.impactPulse01 !== undefined) ag.execImpact01 = Math.max(ag.execImpact01, opts.impactPulse01);
    if (opts.timeSec !== undefined) ag.execTime = opts.timeSec;
    ag.staggerTimer = Math.max(ag.staggerTimer, 0.35);
    ag.root.position.set(ag.x, ag.y, ag.z);
    ag.root.rotation.set(0, ag.yaw, 0);
  };

  const openEnemyHead = (
    agentKey: string,
    dirX: number,
    dirZ: number,
    shooterPos?: THREE.Vector3,
  ) => {
    const ag = agentsByKey.get(agentKey);
    if (!ag || ag.headBlown) return;
    ag.headBlown = true;
    const hy = ag.alive ? ag.y + 1.35 * ag.bodyScale : ag.y + 0.35 * ag.bodyScale;
    const fY = floorSamplerCache ? floorSamplerCache(ag.x, ag.y, ag.z) : 0;
    for (let k = 0; k < 2; k++) {
      launchSeveredLimb(ag.x, hy, ag.z, dirX + (rand() - 0.5) * 0.7, dirZ + (rand() - 0.5) * 0.7, 1.5, fY, false);
    }
    const proxN = bloodProximity(shooterPos, ag.x, ag.z);
    spawnBloodBurst(ag.x, hy, ag.z, Math.round(28 * proxN.countMul), shooterPos, proxN.sizeMul * 1.15, 0.48, 1.6);
  };

  const throwCorpse = (
    agentKey: string,
    dirX: number,
    dirZ: number,
    horizSpeed: number,
    vertSpeed: number,
    _isFling = false,
  ): boolean => {
    const ag = agentsByKey.get(agentKey);
    if (!ag) return false;
    if (ag.alive && !ag.dying) {
      ag.hp = 0;
      ag.alive = false;
      ag.dying = true;
      ag.deathProgress = 0;
      releaseCoverClaim(ag);
      if (ag.sniperLaser) ag.sniperLaser.visible = false;
      if (ag.sniperGlint) ag.sniperGlint.visible = false;
      if (ag.behavior === 'bomber' && !ag.detonated) ag.pendingDetonate = true;
      pruneCorpses();
    }
    ag.execMode = 'none';
    ag.knockdownT = 0;
    const dLen = Math.hypot(dirX, dirZ) || 1;
    const nx = dirX / dLen;
    const nz = dirZ / dLen;
    const fwdDot = nx * Math.sin(ag.yaw) + nz * Math.cos(ag.yaw);
    ag.fallDir = fwdDot >= 0 ? 1 : -1;
    ag.ragImpX = nx;
    ag.ragImpZ = nz;
    ag.ragImpStr = Math.max(2.6, horizSpeed / 3.6);
    ag.ragSlideVx = nx * horizSpeed;
    ag.ragSlideVz = nz * horizSpeed;
    ag.ragThrownVy = vertSpeed;
    ag.ragAirThrown = true;
    ag.ragSettled = false;
    ag.ragChainHits = 0;
    ag.ragT = 0;
    ag.deathProgress = Math.max(0.42, ag.deathProgress);
    ag.ragInit = true;
    ag.ragTumbleZ += (rand() < 0.5 ? -1 : 1) * 0.65;
    spawnBloodBurst(ag.x, ag.y + 0.6, ag.z, 12);
    return true;
  };

  const spawnMethodSplatter = (
    method: GoreSplatterMethod,
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirZ: number,
    damage: number,
    rangeM: number,
    sideBias?: number,
  ): number => {
    const roll = goreDecals.spawnMethodSplatter({
      method,
      x,
      y,
      z,
      dirX,
      dirZ,
      damage,
      rangeM,
      sideBias,
    });
    spawnBloodBurst(
      x,
      y + roll.wallHeightBiasY * 0.55,
      z,
      roll.burstCount,
      new THREE.Vector3(x - dirX * 1.1, y, z - dirZ * 1.1),
      roll.sizeMul,
      roll.mistShare,
      roll.spreadRad,
    );
    return roll.camSplatter;
  };

  const pinDownedTarget = (agentKey: string, durationSec: number, bashLift01?: number) => {
    const ag = agentsByKey.get(agentKey);
    if (!ag || !ag.alive || ag.dying) return;
    if (ag.knockdownT <= 0) {
      ag.knockdownDir = -1;
      ag.knockdownRoll = 0;
    }
    ag.knockdownMax = Math.max(ag.knockdownMax, durationSec, 0.8);
    ag.knockdownT = Math.max(ag.knockdownT, durationSec);
    if (bashLift01 !== undefined) {
      ag.bashLift01 = THREE.MathUtils.clamp(bashLift01, 0, 1);
    }
    ag.staggerTimer = Math.max(ag.staggerTimer, 0.35);
    ag.burstLeft = 0;
    ag.lungeWind = 0;
    ag.aimRamp = 0;
    if (ag.coverState !== 0) releaseCoverClaim(ag);
  };

  const getMeleeTargetHeadPos = (agentKey: string, out: THREE.Vector3): boolean => {
    const ag = agentsByKey.get(agentKey);
    if (!ag || !ag.alive || ag.dying) return false;
    ag.root.updateMatrixWorld(true);
    out.set(0, 0.11, 0);
    ag.headPivot.localToWorld(out);
    return true;
  };

  const removeCorpse = (agentKey: string): boolean => {
    const ag = agentsByKey.get(agentKey);
    if (!ag || ag.alive) return false;
    const idx = agents.indexOf(ag);
    if (idx >= 0) agents.splice(idx, 1);
    agentsByKey.delete(agentKey);
    root.remove(ag.root);
    if (ag.headDetached) root.remove(ag.headPivot);
    if (ag.sniperLaser) root.remove(ag.sniperLaser);
    disposeAgentVisuals(ag);
    return true;
  };

  let bashSurvivorsTotal = 0;
  let bashSurvivorsConceded = 0;

  const triggerBashConcede = (agentKey: string, exitX: number, exitZ: number): boolean => {
    const ag = agentsByKey.get(agentKey);
    if (!ag || !ag.alive || ag.dying || ag.concedePhase !== 'none') return false;
    // Balanced 3-out-of-5 population rate across survivors, gently nudged by spectrum bravery
    bashSurvivorsTotal++;
    const targetConceded = Math.round(bashSurvivorsTotal * 0.6);
    const deficit = targetConceded - bashSurvivorsConceded;
    let p = 0.6 + deficit * 0.28;
    if (ag.isAce) p -= 0.25;
    else if (ag.spec) p += (0.5 - ag.spec.bravery) * 0.28;
    if (ag.terrorClass === 'sprayer' || ag.behavior === 'bomber') p -= 0.22;
    p = THREE.MathUtils.clamp(p, 0.12, 0.94);
    if (rand() >= p) {
      return false;
    }
    bashSurvivorsConceded++;
    ag.concedePhase = 'getup';
    ag.concedeTimer = 0;
    ag.concedeHeadShake = 0;
    ag.concedeExitX = exitX;
    ag.concedeExitZ = exitZ;
    ag.concedeContagionUsed = false;
    ag.knockdownT = 0;
    ag.bashLift01 = 0;
    ag.execMode = 'none';
    ag.burstLeft = 0;
    ag.aimRamp = 0;
    ag.cordPullT = 0;
    ag.cordPull01 = 0;
    releaseCoverClaim(ag);
    return true;
  };

  const triggerMeleeGuard = (
    agentKey: string,
    fromX: number,
    fromZ: number,
    stepBackM = 0.85,
  ): boolean => {
    const ag = agentsByKey.get(agentKey);
    if (!ag || !ag.alive || ag.dying || ag.concedePhase !== 'none') return false;
    ag.guardT = Math.max(ag.guardT, 0.72);
    ag.guard01 = Math.max(ag.guard01, 0.65);
    ag.alerted = true;
    const dx = ag.x - fromX;
    const dz = ag.z - fromZ;
    const dl = Math.hypot(dx, dz) || 1;
    ag.yaw = Math.atan2(-dx / dl, -dz / dl);
    if (stepBackM > 0.05 && ag.role !== 'sniper') {
      const impulse = stepBackM * 5.8;
      ag.knockbackVx += (dx / dl) * impulse;
      ag.knockbackVz += (dz / dl) * impulse;
    }
    return true;
  };

  const registerGrabAttempt = (playerX: number, playerZ: number) => {
    for (let i = 0; i < agents.length; i++) {
      const ag = agents[i];
      if (!ag.alive || ag.dying || ag.concedePhase !== 'none') continue;
      if (Math.hypot(ag.x - playerX, ag.z - playerZ) <= 9.0) {
        ag.grabWitnessCount = Math.min(8, ag.grabWitnessCount + 1);
        ag.grabWitnessT = 12.0;
      }
    }
  };

  const getAliveCount = (role?: ShooterRole) => {
    let n = 0;
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      if (a.alive && !a.dying && a.concedePhase === 'none' && (!role || a.role === role)) n++;
    }
    return n;
  };

  // Cross-system corpse bowling: publish this system's FLYING corpses so the
  // OTHER system's chain can bowl its living agents down, and register hits
  // landed on foreign victims — same slowdown (x0.55) and shared chain-hit
  // budget (max 3 per corpse) as the same-system chain.
  const foreignCorpsePool: ForeignCorpseProjectile[] = [];
  const collectFlyingCorpses = (out: ForeignCorpseProjectile[]) => {
    let slot = 0;
    for (let i = 0; i < agents.length; i++) {
      const ag = agents[i];
      if (ag.alive && !ag.dying) continue;
      if (ag.ragChainHits >= 3) continue;
      const vx = ag.ragSlideVx;
      const vz = ag.ragSlideVz;
      if (vx * vx + vz * vz <= 4.0) continue;
      let rec = foreignCorpsePool[slot];
      if (!rec) {
        rec = { key: '', x: 0, y: 0, z: 0, vx: 0, vz: 0 };
        foreignCorpsePool[slot] = rec;
      }
      slot++;
      rec.key = ag.key;
      rec.x = ag.x;
      rec.y = ag.y;
      rec.z = ag.z;
      rec.vx = vx;
      rec.vz = vz;
      out.push(rec);
    }
  };

  const registerCorpseChainHit = (corpseKey: string) => {
    const ag = agentsByKey.get(corpseKey);
    if (!ag) return;
    ag.ragSlideVx *= 0.55;
    ag.ragSlideVz *= 0.55;
    ag.ragChainHits++;
  };

  const clearAll = () => {
    for (let i = 0; i < agents.length; i++) {
      root.remove(agents[i].root);
      if (agents[i].headDetached) root.remove(agents[i].headPivot);
      if (agents[i].sniperLaser) root.remove(agents[i].sniperLaser!);
      disposeAgentVisuals(agents[i]);
    }
    agents.length = 0;
    agentsByKey.clear();
    coverClaims.clear();
    for (let i = 0; i < droplets.length; i++) {
      droplets[i].active = false;
      droplets[i].mesh.visible = false;
    }
    for (let i = 0; i < severedLimbPool.length; i++) {
      severedLimbPool[i].active = false;
      severedLimbPool[i].mesh.visible = false;
    }
    goreDecals.clear();
  };

  const dispose = () => {
    clearAll();
    goreDecals.dispose();
    lightPool.dispose();
    Object.values(geos).forEach((g) => g.dispose());
    Object.values(mats).forEach((m) => m.dispose());
    Object.values(jacketMats).forEach((m) => m.dispose());
    skinMats.forEach((m) => m.dispose());
    helmetMats.forEach((m) => m.dispose());
    knifeBladeGeo.dispose();
    knifeGripGeo.dispose();
    knifeBladeMat.dispose();
    knifeGripMat.dispose();
    // C4 vest kit + explosion pool
    c4BlockGeo.dispose();
    c4StrapGeo.dispose();
    c4WaistStrapGeo.dispose();
    c4DetBoxGeo.dispose();
    c4WireGeo.dispose();
    c4CordGeo.dispose();
    c4RingGeo.dispose();
    c4LedGeo.dispose();
    Object.values(c4Mats).forEach((m) => m.dispose());
    fireball.geometry.dispose();
    fireballCore.geometry.dispose();
    shockRing.geometry.dispose();
    scorchGeo.dispose();
    debrisGeos.forEach((g) => g.dispose());
    debrisMats.forEach((m) => m.dispose());
    smokePuffs.forEach((p) => {
      p.mesh.geometry.dispose();
      (p.mesh.material as THREE.Material).dispose();
    });
    fireballMat.dispose();
    fireballCoreMat.dispose();
    shockMat.dispose();
    scorchMat.dispose();
    smokeMat.dispose();
    severedArmGeo.dispose();
    severedLegGeo.dispose();
    goreChunkMat.dispose();
    if (fabricNoise) fabricNoise.dispose();
    if (skinGrimeTex) skinGrimeTex.dispose();
    root.clear();
  };

  const spawnSniperWave = (
    perches: ReadonlyArray<{ x: number; y: number; z: number; yaw?: number }>,
    count: number,
    playerPos?: THREE.Vector3,
  ): number => {
    if (!perches.length || count <= 0) return 0;
    const candidates = perches.filter(
      (p) => !playerPos || Math.hypot(p.x - playerPos.x, p.z - playerPos.z) > 22,
    );
    const pool = candidates.length > 0 ? candidates : perches;
    let spawned = 0;
    const startIdx = Math.floor(rand() * pool.length);
    for (let i = 0; i < count; i++) {
      const perch = pool[(startIdx + i * 2) % pool.length];
      let occupied = false;
      for (let a = 0; a < agents.length; a++) {
        const ag = agents[a];
        if (ag.alive && ag.role === 'sniper' && Math.hypot(ag.x - perch.x, ag.z - perch.z) < 4) {
          occupied = true;
          break;
        }
      }
      if (occupied) continue;
      const agent = spawnShooterAt(perch.x, perch.z, {
        y: perch.y,
        role: 'sniper',
        faction: 'rival',
        hp: 115,
        facingYaw: perch.yaw ?? 0,
      });
      if (agent) spawned++;
    }
    return spawned;
  };

  const seedSearchTarget = (x: number, z: number, durationSec = 6.0) => {
    for (let i = 0; i < agents.length; i++) {
      const ag = agents[i];
      if (!ag.alive || ag.dying) continue;
      ag.alerted = true;
      ag.bellTargetX = x;
      ag.bellTargetZ = z;
      ag.bellTargetT = durationSec;
      ag.noLosT = 0;
      ag.yaw = Math.atan2(x - ag.x, z - ag.z);
    }
  };

  const _knifeGuardLocal = new THREE.Vector3(0, -0.09, 0);
  const _knifeTipLocal = new THREE.Vector3(0, -0.39, 0);

  const getKnifeBladeTargets: EnemyShooterSystemHandles['getKnifeBladeTargets'] = (out) => {
    for (let i = 0; i < agents.length; i++) {
      const ag = agents[i];
      if (
        !ag.alive ||
        ag.dying ||
        ag.behavior !== 'rusher' ||
        !ag.knifeVisual ||
        !ag.knifeCurrGuard ||
        !ag.knifeCurrTip ||
        !ag.knifePrevGuard ||
        !ag.knifePrevTip
      ) {
        continue;
      }
      ag.root.updateMatrixWorld(true);
      const firstInit =
        ag.knifeCurrGuard.lengthSq() === 0 && ag.knifeCurrTip.lengthSq() === 0;
      ag.knifeCurrGuard.copy(_knifeGuardLocal);
      ag.knifeVisual.localToWorld(ag.knifeCurrGuard);
      ag.knifeCurrTip.copy(_knifeTipLocal);
      ag.knifeVisual.localToWorld(ag.knifeCurrTip);
      if (firstInit) {
        ag.knifePrevGuard.copy(ag.knifeCurrGuard);
        ag.knifePrevTip.copy(ag.knifeCurrTip);
      }
      const engaged = ag.lungeWind > 0 || (ag.lungeCd <= 0.15 && ag.staggerTimer <= 0.02);
      const vulnerable = ag.staggerTimer > 0.05 || ag.lungeCd > 0.35;
      out.push({
        agentId: ag.key,
        x: ag.x,
        y: ag.y,
        z: ag.z,
        engaged,
        vulnerable,
        prevGuard: ag.knifePrevGuard,
        prevTip: ag.knifePrevTip,
        currGuard: ag.knifeCurrGuard,
        currTip: ag.knifeCurrTip,
      });
      ag.knifePrevGuard.copy(ag.knifeCurrGuard);
      ag.knifePrevTip.copy(ag.knifeCurrTip);
    }
  };

  const onKnifeBladeClash: EnemyShooterSystemHandles['onKnifeBladeClash'] = (
    agentKey,
    kind,
    contactPoint,
    force01,
  ) => {
    const ag = agents.find((a) => a.key === agentKey);
    if (!ag || !ag.alive || ag.dying) return;
    ag.lungeWind = 0;
    ag.lungeCd = kind === 'BEAT_ASIDE' ? 1.15 : 0.78;
    const stag = kind === 'BEAT_ASIDE' ? 0.88 : kind === 'DEFLECT' ? 0.56 : 0.42;
    ag.staggerTimer = Math.max(ag.staggerTimer, stag);
    ag.staggerDuration = Math.max(ag.staggerDuration, stag);
    ag.pelvisDip = Math.max(ag.pelvisDip, 0.24);
    ag.flinchPitch = -0.26;
    ag.flinchYaw = kind === 'BEAT_ASIDE' ? -0.85 : 0.65;
    const dx = ag.x - contactPoint.x;
    const dz = ag.z - contactPoint.z;
    const d = Math.hypot(dx, dz) || 1;
    const push = (kind === 'BEAT_ASIDE' ? 4.4 : 2.8) * (0.7 + force01 * 0.5);
    ag.knockbackVx = (dx / d) * push;
    ag.knockbackVz = (dz / d) * push;
  };

  return {
    root,
    agents,
    spawnShooterAt,
    update,
    getRayTargets,
    getMeleeTargets,
    applyDamage,
    applyMeleeHit,
    getMeleeTargetStatus,
    pinDownedTarget,
    getMeleeTargetHeadPos,
    setExecutionState,
    openEnemyHead,
    throwCorpse,
    triggerBashConcede,
    triggerMeleeGuard,
    registerGrabAttempt,
    spawnMethodSplatter,
    getAliveCount: (role?: ShooterRole) => getAliveCount(role),
    getSniperExposure01: () => maxSniperExposure01,
    spawnSniperWave,
    removeCorpse,
    clearAll,
    collectFlyingCorpses,
    registerCorpseChainHit,
    seedSearchTarget,
    getKnifeBladeTargets,
    onKnifeBladeClash,
    dispose,
  };
}
