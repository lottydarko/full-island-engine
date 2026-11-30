// Procedural grounded zombie system for the enclosed-room demo.
// Built 100% from scratch in code using shared primitive geometries and shared
// street-clothes PBR materials — zero imported GLB/FBX meshes, zero MakeHuman,
// zero fetched assets, zero voice audio, zero glowing/faceless heads.
//
// Grounding invariant:
// - Every agent's root sits strictly on y = floorY (0.0) at all times.
// - During shambling/sprinting/lunging, pelvis height is computed analytically
//   from the current leg joint angles so the stance boot sole stays flush at
//   y = floorY + 0.000 on every frame (no floating, no floor sinking).
// - On death, the body tips cleanly down onto the floor plane and rests flat at
//   CORPSE_REST_Y = 0.112 m (half torso depth = 0.11 m) with a growing dark
//   maroon blood pool flush at y = floorY + 0.006.

import * as THREE from 'three';
import type { CollisionWorld } from './collisionWorld';
import type { FpsRayTarget } from './fpsBridge';
import {
  buildZombieVisualRig,
  createZombieSkinAssets,
  SKIN_BOOT_H,
  SKIN_HIP_HALF_W,
  SKIN_SHIN_L,
  SKIN_STAND_HIP_Y,
  SKIN_THIGH_L,
  type ZombieLimbRig,
} from './proceduralZombieSkin';
import {
  ZOMBIE_STATES,
  type MeleeHitKind,
  type ZombieAgent,
  type ZombiePlayerContext,
  type ZombieSpawnOptions,
  type ZombieSystemHandles,
  type ZombieSystemOptions,
  type ZombieZoneKind,
} from './zombieSystem';

// Anatomical segment lengths (meters, standing total ~1.74 m — exact match to skin rig)
const THIGH_L = SKIN_THIGH_L;
const SHIN_L = SKIN_SHIN_L;
const BOOT_H = SKIN_BOOT_H;
const HIP_HALF_W = SKIN_HIP_HALF_W;
const STAND_HIP_Y = SKIN_STAND_HIP_Y; // 0.87 m exact
const CORPSE_REST_Y = 0.114; // half torso thickness + flush floor rest

const AGENT_RADIUS = 0.42;
const MAX_CORPSES = 18;
const BLOOD_BURST_POOL_SIZE = 48;

interface ProceduralZombieAgent extends ZombieAgent {
  limbs: ZombieLimbRig;
  bodyScale: number;
  gaitPhase: number;
  gaitRate: number;
  limpSide: -1 | 1;
  hunchBase: number;
  armReachOffset: number;
  staggerTimer: number;
  staggerDuration: number;
  knockbackVx: number;
  knockbackVz: number;
  reactionKind: MeleeHitKind | null;
  pelvisDip: number;
  flinchPitch: number;
  flinchYaw: number;
  flinchArmSide: -1 | 1;
  fallDir: -1 | 1;
  fallRoll: number;
  deathProgress: number;
  bloodPoolRadius: number;
  bloodPoolTarget: number;
  // Player-location attraction & search memory
  lastKnownX: number;
  lastKnownZ: number;
  searchTargetX: number;
  searchTargetZ: number;
  hasLOS: boolean;
  searchTimer: number;
  searchSweepDir: -1 | 1;
  stuckTimer: number;
  avoidSign: -1 | 1;
  lastPosX: number;
  lastPosZ: number;
  // Pre-allocated raycast bounds (zero per-frame GC)
  rayBox: THREE.Box3;
  rayTarget: FpsRayTarget;
}

interface BloodDroplet {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  active: boolean;
}

function makePrng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Updates limb rotations and computes the EXACT pelvis Y so the stance boot
 * sole rests flush on y = floorY + 0.000 on every walking/sprinting/attacking frame.
 * Posture changes (head loll, uneven limp timing, out-of-sync arms, hunched spine)
 * all stay strictly above the ankles.
 */
function animateLivingZombie(ag: ProceduralZombieAgent, dt: number, elapsed: number) {
  const L = ag.limbs;
  const sprinter = ag.isSprinter;
  const attacking = ag.attackState === 'windup' || ag.attackState === 'active';

  // Advance gait phase smoothly with a slight uneven limp warp (one foot drags/lingers slightly)
  const strideHz = sprinter ? 2.45 : 1.32;
  ag.gaitPhase += dt * strideHz * Math.PI * 2 * ag.gaitRate;
  const rawPh = ag.gaitPhase;
  const limpWarp = sprinter ? 0.08 : 0.24 * ag.limpSide;
  const ph = rawPh + limpWarp * Math.sin(rawPh);
  const s = Math.sin(ph);
  const c = Math.cos(ph);

  // Asymmetric lurching limp on shamblers; gaunt frantic drive on sprinters
  const limpBias = sprinter ? 0.05 : 0.16 * ag.limpSide;
  const strideAmp = sprinter ? 0.62 : 0.39;

  // Hit stagger kickback & blow-specific buckling (keeps boots flush on floor!)
  const staggerDur = ag.staggerDuration > 0.01 ? ag.staggerDuration : 0.24;
  const stagger01 =
    ag.staggerTimer > 0 ? Math.pow(Math.min(1, ag.staggerTimer / staggerDur), 0.72) : 0;
  const rk = ag.reactionKind;
  const kneeBuckle = ag.pelvisDip * stagger01;

  // Thigh swing around +X (negative = leg forward toward +Z, positive = leg back toward -Z)
  const lHipX = -s * strideAmp - limpBias * 0.48 - kneeBuckle * 0.48;
  const rHipX = s * strideAmp + limpBias * 0.48 - kneeBuckle * 0.48;

  // Knee bends backward (+X) on swing phase & buckles on heavy head/overhead hits
  const lSwing = Math.max(0, c);
  const rSwing = Math.max(0, -c);
  const kneeBendAmp = sprinter ? 0.88 : 0.56;
  const lKneeX = 0.09 + lSwing * kneeBendAmp + (ag.limpSide < 0 ? 0.14 : 0) + kneeBuckle;
  const rKneeX = 0.09 + rSwing * kneeBendAmp + (ag.limpSide > 0 ? 0.14 : 0) + kneeBuckle;

  L.leftHipPivot.rotation.set(lHipX, 0, -0.025);
  L.leftKneePivot.rotation.set(lKneeX, 0, 0);
  // Counter-rotate ankle so the boot sole stays horizontal and plants flat on the floor
  L.leftAnklePivot.rotation.set(-(lHipX + lKneeX) * 0.92, 0, 0);

  L.rightHipPivot.rotation.set(rHipX, 0, 0.025);
  L.rightKneePivot.rotation.set(rKneeX, 0, 0);
  L.rightAnklePivot.rotation.set(-(rHipX + rKneeX) * 0.92, 0, 0);

  // Pelvis roll & yaw twist during shambling lurch
  const pelvisZ = s * (sprinter ? 0.055 : 0.095) + limpBias * 0.28;
  const pelvisYTwist = c * (sprinter ? 0.12 : 0.10);

  // EXACT foot-contact pelvis height calculation:
  // Vertical distance from hip joint down to flat boot sole for each leg:
  const downL =
    THIGH_L * Math.cos(lHipX) +
    SHIN_L * Math.cos(lHipX + lKneeX) +
    BOOT_H +
    HIP_HALF_W * Math.sin(pelvisZ);
  const downR =
    THIGH_L * Math.cos(rHipX) +
    SHIN_L * Math.cos(rHipX + rKneeX) +
    BOOT_H -
    HIP_HALF_W * Math.sin(pelvisZ);

  // Plant the lower (stance) boot sole at EXACTLY y = 0.000 in rig space
  L.pelvisPivot.position.set(0, Math.max(downL, downR), 0);
  L.pelvisPivot.rotation.set(0, pelvisYTwist, pelvisZ);

  // Hunched forward-leaning posture: shamblers stooped, sprinters deeper predatory hunch
  const baseHunch = sprinter ? 0.46 : ag.hunchBase;
  let attackLean = 0;
  let attackTwist = 0;
  if (ag.attackState === 'windup') {
    const wu = Math.min(1, ag.attackTimer / 0.34);
    attackLean = -0.26 * wu; // rear back clearly before striking
    attackTwist = -0.28 * wu;
  } else if (ag.attackState === 'active') {
    const au = Math.min(1, ag.attackTimer / 0.28);
    const snap = Math.sin(au * Math.PI);
    attackLean = 0.46 * snap + 0.14; // explosive forward lunge into strike
    attackTwist = 0.38 * snap;
  } else if (ag.attackState === 'recover') {
    const ru = 1 - Math.min(1, ag.attackTimer / 0.42);
    attackLean = 0.14 * ru;
    attackTwist = 0.12 * ru;
  }

  const headSideRoll =
    rk === 'head_left'
      ? -0.54 * stagger01
      : rk === 'head_right'
        ? 0.54 * stagger01
        : rk === 'slash'
          ? 0.28 * Math.sign(ag.flinchYaw || 1) * stagger01
          : 0;
  const spineX =
    baseHunch +
    attackLean +
    Math.abs(c) * 0.085 +
    ag.flinchPitch * stagger01;
  const spineZ =
    -pelvisZ * 1.24 +
    ag.limpSide * 0.085 +
    Math.sin(elapsed * 1.9 + ag.id * 1.1) * 0.085 +
    headSideRoll * 0.36;
  const spineY =
    -pelvisYTwist * 0.85 +
    attackTwist +
    Math.sin(rawPh * 0.5 + ag.id) * 0.085 +
    ag.flinchYaw * stagger01;
  L.spinePivot.rotation.set(spineX, spineY, spineZ);

  // Dead-weight head loll + blow-specific head snap
  const lollSlow = Math.sin(elapsed * 1.15 + ag.id * 1.9);
  const lollDrift = Math.sin(elapsed * 0.62 + ag.id * 3.1);
  const headX =
    -spineX * 0.34 +
    0.09 +
    Math.sin(elapsed * 1.85 + ag.id * 1.3) * 0.11 +
    ag.flinchPitch * 1.25 * stagger01;
  const headZ =
    lollSlow * 0.25 +
    lollDrift * 0.17 +
    ag.limpSide * 0.14 +
    s * 0.06 +
    headSideRoll;
  const headY =
    Math.sin(elapsed * 0.98 + ag.id * 0.7) * 0.21 +
    Math.cos(elapsed * 1.65 + ag.id * 1.4) * 0.08 -
    ag.flinchYaw * (rk === 'head_left' || rk === 'head_right' ? 1.25 : 0.85) * stagger01;
  L.headPivot.rotation.set(headX, headY, headZ);

  // Arms: blow-specific skull/sternum/throat clutching when reeling from melee, otherwise shambling reach
  if (stagger01 > 0.18 && (rk === 'head_left' || rk === 'head_right' || rk === 'overhead')) {
    // Reel back clutching skull/temples
    const clutch = stagger01;
    L.leftShoulderPivot.rotation.set(-1.95 * clutch, 0.36 * clutch, -0.34 * clutch);
    L.leftElbowPivot.rotation.set(-1.35 * clutch, 0, 0.25);
    L.rightShoulderPivot.rotation.set(-1.85 * clutch, -0.36 * clutch, 0.34 * clutch);
    L.rightElbowPivot.rotation.set(-1.30 * clutch, 0, -0.25);
  } else if (stagger01 > 0.18 && (rk === 'chest_stab' || rk === 'underhand')) {
    // Fold forward clutching chest/gut
    const fold = stagger01;
    L.leftShoulderPivot.rotation.set(-0.98 * fold, 0.56 * fold, 0.18 * fold);
    L.leftElbowPivot.rotation.set(-1.22 * fold, 0, 0.28);
    L.rightShoulderPivot.rotation.set(-1.04 * fold, -0.56 * fold, -0.18 * fold);
    L.rightElbowPivot.rotation.set(-1.18 * fold, 0, -0.28);
  } else if (attacking) {
    if (ag.attackState === 'windup') {
      const wu = Math.min(1, ag.attackTimer / 0.34);
      const raise = THREE.MathUtils.lerp(-1.25, -2.55, wu);
      L.leftShoulderPivot.rotation.set(raise, 0.22 * wu, -0.34 * wu);
      L.leftElbowPivot.rotation.set(-0.85 * wu, 0, 0.16);
      L.rightShoulderPivot.rotation.set(raise - 0.12, -0.22 * wu, 0.34 * wu);
      L.rightElbowPivot.rotation.set(-0.92 * wu, 0, -0.16);
    } else {
      const au = Math.min(1, ag.attackTimer / 0.28);
      const swipe = THREE.MathUtils.lerp(-2.55, -0.45, Math.min(1, au * 1.65));
      L.leftShoulderPivot.rotation.set(swipe, -0.18 + au * 0.36, -0.18);
      L.leftElbowPivot.rotation.set(-0.32, 0, 0.10);
      L.rightShoulderPivot.rotation.set(swipe - 0.14, 0.18 - au * 0.36, 0.18);
      L.rightElbowPivot.rotation.set(-0.34, 0, -0.10);
    }
  } else {
    const dragL = L.dragArmSide === -1 ? 0.38 : 0;
    const dragR = L.dragArmSide === 1 ? 0.38 : 0;
    const reachBaseL = (sprinter ? -1.06 : -1.02) + L.armAsymL + dragL;
    const reachBaseR = (sprinter ? -1.18 : -1.16) + L.armAsymR + dragR;
    const armBobL =
      Math.sin(rawPh * 0.94 + ag.armReachOffset) * (sprinter ? 0.38 : 0.22) +
      Math.sin(elapsed * 1.35 + ag.id) * 0.08;
    const armBobR =
      Math.sin(rawPh * 1.07 + 2.35 + ag.armReachOffset * 0.6) * (sprinter ? 0.38 : 0.24) +
      Math.cos(elapsed * 1.15 + ag.id * 1.7) * 0.09;
    const flinchLiftL = stagger01 * (ag.flinchArmSide < 0 ? -0.58 : 0.26);
    const flinchLiftR = stagger01 * (ag.flinchArmSide > 0 ? -0.58 : 0.26);

    L.leftShoulderPivot.rotation.set(
      reachBaseL + armBobL + flinchLiftL,
      0.09 + Math.sin(elapsed * 1.9 + ag.id) * 0.09,
      -0.11 - Math.abs(s) * 0.06 - stagger01 * (ag.flinchArmSide < 0 ? 0.32 : 0),
    );
    L.leftElbowPivot.rotation.set(
      -0.46 + dragL * 0.45 - Math.max(0, -armBobL) * 0.38 - Math.sin(rawPh - 0.5) * 0.08,
      0,
      0.14,
    );

    L.rightShoulderPivot.rotation.set(
      reachBaseR + armBobR + flinchLiftR,
      -0.09 - Math.sin(elapsed * 1.55 + ag.id * 1.4) * 0.09,
      0.13 + Math.abs(s) * 0.06 + stagger01 * (ag.flinchArmSide > 0 ? 0.32 : 0),
    );
    L.rightElbowPivot.rotation.set(
      -0.54 + dragR * 0.45 - Math.max(0, -armBobR) * 0.42 - Math.cos(rawPh - 0.8) * 0.09,
      0,
      -0.14,
    );
  }

  // Root strictly locked to floor plane (never lifted)
  ag.root.position.set(ag.x, ag.y, ag.z);
  ag.root.rotation.set(0, ag.yaw, 0);
}

/**
 * Animates collapse directly ONTO the floor plane (y = 0) with zero hovering.
 * At deathProgress = 1: pelvis lies at CORPSE_REST_Y = 0.112 m, rotated ±90 deg,
 * torso/head/limbs resting flat on the concrete floor, blood pool expanding beneath.
 */
function animateDyingZombie(ag: ProceduralZombieAgent, dt: number) {
  const L = ag.limbs;
  ag.deathProgress = Math.min(1, ag.deathProgress + dt / 0.62);
  const u = ag.deathProgress;

  // Gravity-accelerated fall curve with subtle damped settle at impact (u = 0.84..1.0)
  let fall01: number;
  if (u < 0.84) {
    const t = u / 0.84;
    fall01 = t * t;
  } else {
    const t = (u - 0.84) / 0.16;
    // Tiny damped 2% floor impact settle, never lifts off floor
    fall01 = 1.0 - Math.sin(t * Math.PI) * 0.025 * (1 - t);
  }

  const targetPitch = ag.fallDir * (Math.PI * 0.5);
  const curPitch = targetPitch * fall01;
  const cosP = Math.max(0, Math.cos(curPitch));

  // Rigid-body grounded hip height: drops from STAND_HIP_Y (0.87) to CORPSE_REST_Y (0.118)
  const pelvisY = CORPSE_REST_Y + (STAND_HIP_Y - CORPSE_REST_Y) * cosP;
  const pelvisZShift = ag.fallDir * 0.16 * Math.sin(Math.abs(curPitch));

  L.pelvisPivot.position.set(0, pelvisY, pelvisZShift);
  L.pelvisPivot.rotation.set(curPitch, 0, ag.fallRoll * 0.22 * fall01);

  // Flatten spine & head onto floor with corpse twist variation
  L.spinePivot.rotation.set(
    THREE.MathUtils.lerp(ag.hunchBase, 0.0, fall01),
    0,
    ag.fallRoll * 0.08 * fall01,
  );
  L.headPivot.rotation.set(
    THREE.MathUtils.lerp(0.08, 0.0, fall01),
    ag.fallRoll * 0.38 * fall01,
    0,
  );

  // Legs relax with natural randomized knee bend settle on the floor
  const kneeSettleL = (0.10 + Math.max(0, ag.fallRoll) * 0.26) * fall01;
  const kneeSettleR = (0.10 + Math.max(0, -ag.fallRoll) * 0.26) * fall01;
  L.leftHipPivot.rotation.set(
    THREE.MathUtils.lerp(L.leftHipPivot.rotation.x, -kneeSettleL * 0.45, Math.min(1, dt * 12)),
    0,
    (-0.11 - Math.abs(ag.fallRoll) * 0.08) * fall01,
  );
  L.leftKneePivot.rotation.set(
    THREE.MathUtils.lerp(L.leftKneePivot.rotation.x, kneeSettleL, Math.min(1, dt * 12)),
    0,
    0,
  );
  // Rotate boots flat against the floor so toes/heels never poke below y = 0
  const flatAnkle = ag.fallDir > 0 ? 1.48 : 0.0;
  L.leftAnklePivot.rotation.set(flatAnkle * fall01, 0, 0);

  L.rightHipPivot.rotation.set(
    THREE.MathUtils.lerp(L.rightHipPivot.rotation.x, -kneeSettleR * 0.45, Math.min(1, dt * 12)),
    0,
    (0.13 + Math.abs(ag.fallRoll) * 0.08) * fall01,
  );
  L.rightKneePivot.rotation.set(
    THREE.MathUtils.lerp(L.rightKneePivot.rotation.x, kneeSettleR, Math.min(1, dt * 12)),
    0,
    0,
  );
  L.rightAnklePivot.rotation.set(flatAnkle * fall01, 0, 0);

  // Arms splay outward horizontally flat along the floor plane with per-corpse asymmetry
  L.leftShoulderPivot.rotation.set(0, 0, (-0.52 - ag.fallRoll * 0.22) * fall01);
  L.leftElbowPivot.rotation.set(0, 0, (0.16 + Math.abs(ag.fallRoll) * 0.14) * fall01);
  L.rightShoulderPivot.rotation.set(0, 0, (0.58 + ag.fallRoll * 0.22) * fall01);
  L.rightElbowPivot.rotation.set(0, 0, (-0.14 - Math.abs(ag.fallRoll) * 0.14) * fall01);

  // Growing persistent dark maroon blood pool flush on floor under torso
  if (u > 0.45 && ag.bloodPoolTarget > 0.02) {
    L.bloodPool.visible = true;
    L.bloodPool.position.set(0, 0.006, ag.fallDir * 0.42 * ag.bodyScale);
    ag.bloodPoolRadius = THREE.MathUtils.lerp(
      ag.bloodPoolRadius,
      ag.bloodPoolTarget,
      1 - Math.exp(-1.2 * dt),
    );
    L.bloodPool.scale.setScalar(ag.bloodPoolRadius);
  }

  // Contact shadow widens slightly under fallen body
  L.contactShadow.position.set(0, 0.003, ag.fallDir * 0.35 * ag.bodyScale);
  L.contactShadow.scale.set(1.1, 1.85, 1);

  // Root NEVER moves off floorY
  ag.root.position.set(ag.x, ag.y, ag.z);
  ag.root.rotation.set(0, ag.yaw, 0);
}

export function buildProceduralZombieSystem(
  collisionWorld: CollisionWorld,
  seed: number,
  options?: ZombieSystemOptions,
): ZombieSystemHandles {
  const rand = makePrng(seed);
  const flatFloorY = options?.flatFloorY ?? 0;
  const getFloorY = options?.getFloorY;
  const sampleFloorY = (x: number, curY: number, z: number) =>
    getFloorY ? getFloorY(x, curY, z) : flatFloorY;
  const castShadow = options?.castShadow ?? true;
  const roomBounds = options?.roomBounds;

  const root = new THREE.Group();
  root.name = 'ProceduralZombieSystem';

  const assets = createZombieSkinAssets();
  const agents: ProceduralZombieAgent[] = [];
  const agentsByKey = new Map<string, ProceduralZombieAgent>();
  const rayTargetsOut: FpsRayTarget[] = [];

  // Pooled dark maroon blood hit droplets (zero per-frame allocations)
  const bloodPoolGroup = new THREE.Group();
  bloodPoolGroup.name = 'ZombieBloodBursts';
  root.add(bloodPoolGroup);
  const droplets: BloodDroplet[] = [];
  let dropletCursor = 0;
  for (let i = 0; i < BLOOD_BURST_POOL_SIZE; i++) {
    const mesh = new THREE.Mesh(assets.geos.bloodDrop, assets.bloodDropMat);
    mesh.visible = false;
    bloodPoolGroup.add(mesh);
    droplets.push({ mesh, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.4, active: false });
  }

  function spawnBloodBurst(wx: number, wy: number, wz: number, count: number, fromPos?: THREE.Vector3) {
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
      const d = droplets[dropletCursor];
      dropletCursor = (dropletCursor + 1) % droplets.length;
      d.active = true;
      d.life = 0;
      d.maxLife = 0.28 + rand() * 0.28;
      d.mesh.position.set(
        wx + (rand() - 0.5) * 0.22,
        wy + (rand() - 0.5) * 0.28,
        wz + (rand() - 0.5) * 0.22,
      );
      // Realism pass: directional spatter along the shot, low fountain,
      // finer droplets stretched along their velocity
      d.vx = dirX * (2.4 + rand() * 2.6) + (rand() - 0.5) * 1.0;
      d.vy = 0.15 + rand() * 1.0;
      d.vz = dirZ * (2.4 + rand() * 2.6) + (rand() - 0.5) * 1.0;
      const zs = 0.36 + rand() * 0.36;
      d.mesh.scale.set(zs * 0.62, zs * 0.62, zs * 1.9);
      d.mesh.lookAt(
        d.mesh.position.x + d.vx,
        d.mesh.position.y + d.vy,
        d.mesh.position.z + d.vz,
      );
      d.mesh.visible = true;
    }
  }

  function clampInsideRoom(x: number, z: number): { x: number; z: number } {
    if (!roomBounds) return { x, z };
    return {
      x: THREE.MathUtils.clamp(x, roomBounds.minX, roomBounds.maxX),
      z: THREE.MathUtils.clamp(z, roomBounds.minZ, roomBounds.maxZ),
    };
  }

  function pruneExcessCorpses() {
    let corpseCount = 0;
    let oldestDeadIdx = -1;
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      if (!a.alive) {
        corpseCount++;
        if (oldestDeadIdx === -1) oldestDeadIdx = i;
      }
    }
    while (corpseCount > MAX_CORPSES && oldestDeadIdx >= 0) {
      const dead = agents[oldestDeadIdx];
      root.remove(dead.root);
      agentsByKey.delete(`zombie_${dead.id}`);
      agents.splice(oldestDeadIdx, 1);
      corpseCount--;
      oldestDeadIdx = agents.findIndex((a) => !a.alive);
    }
  }

  let nextId = 1;

  const spawnAgentAt = (
    rawX: number,
    rawZ: number,
    opts?: ZombieSpawnOptions,
  ): ZombieAgent | null => {
    const clamped0 = clampInsideRoom(rawX, rawZ);
    const spawnY = opts?.y ?? sampleFloorY(clamped0.x, flatFloorY, clamped0.z);
    const resolved = collisionWorld.resolveCircleAtY(
      clamped0.x,
      spawnY,
      clamped0.z,
      AGENT_RADIUS + 0.08,
      1.72,
    );
    const clamped1 = clampInsideRoom(resolved.x, resolved.z);
    const x = clamped1.x;
    const z = clamped1.z;
    const y = opts?.y ?? sampleFloorY(x, spawnY, z);

    const id = nextId++;
    const hp = opts?.hp ?? 80;
    const isSprinter = opts?.isSprinter ?? false;
    const yaw = opts?.facingYaw ?? rand() * Math.PI * 2;

    const agentRoot = new THREE.Group();
    agentRoot.name = `ProceduralZombie_${id}`;
    agentRoot.position.set(x, y, z);
    agentRoot.rotation.set(0, yaw, 0);

    const variantIndex = (id - 1) % assets.variantCount;
    const limbs = buildZombieVisualRig(assets, rand, castShadow, isSprinter, variantIndex);
    const bodyScale = 0.94 + rand() * 0.13;
    // Sprinters have a leaner gaunt silhouette while keeping feet flush at y = 0
    if (isSprinter) {
      limbs.rig.scale.set(bodyScale * 0.90, bodyScale * 1.03, bodyScale * 0.92);
    } else {
      limbs.rig.scale.setScalar(bodyScale);
    }
    agentRoot.add(limbs.contactShadow);
    agentRoot.add(limbs.bloodPool);
    agentRoot.add(limbs.rig);
    root.add(agentRoot);

    const rayBox = new THREE.Box3();
    const key = `zombie_${id}`;
    const rayTarget: FpsRayTarget = {
      id: key,
      agentId: key,
      kind: 'npc',
      bounds: rayBox,
    };

    const ag: ProceduralZombieAgent = {
      id,
      faceId: 'procedural',
      fabricId: 'street',
      voiceSeed: id,
      zone: 'outbreak',
      districtId: 'DEMO',
      x,
      y,
      z,
      homeX: x,
      homeZ: z,
      yaw,
      state: isSprinter ? ZOMBIE_STATES.RUN : ZOMBIE_STATES.WALK,
      clipKey: isSprinter ? 'run' : 'walk',
      hp,
      maxHp: hp,
      alive: true,
      dying: false,
      deathTimer: 0,
      isSprinter,
      isCrawler: false,
      detectRadius: opts?.detectRadius ?? 90,
      suspicion: 1,
      loseSightTimer: 0,
      alertBannerTimer: 0,
      lungeBoost: 0,
      alerted: opts?.alerted ?? true,
      attackState: 'none',
      attackTimer: 0,
      swingDealt: false,
      wanderAngle: yaw,
      wanderTimer: 0,
      dormant: false,
      lowHpPlayed: false,
      spotCooldown: 0,
      root: agentRoot,
      mixer: null,
      actions: {},
      activeAction: null,
      limbs,
      bodyScale,
      gaitPhase: rand() * Math.PI * 2,
      gaitRate: 0.92 + rand() * 0.18,
      limpSide: rand() < 0.5 ? -1 : 1,
      hunchBase: 0.24 + rand() * 0.15,
      armReachOffset: rand() * Math.PI * 2,
      staggerTimer: 0,
      staggerDuration: 0.24,
      knockbackVx: 0,
      knockbackVz: 0,
      reactionKind: null,
      pelvisDip: 0,
      flinchPitch: 0,
      flinchYaw: 0,
      flinchArmSide: rand() < 0.5 ? -1 : 1,
      fallDir: rand() < 0.62 ? -1 : 1,
      fallRoll: (rand() - 0.5) * 1.4,
      deathProgress: 0,
      bloodPoolRadius: 0.08,
      bloodPoolTarget: 0.58 + rand() * 0.28,
      lastKnownX: x + Math.sin(yaw) * 6,
      lastKnownZ: z + Math.cos(yaw) * 6,
      searchTargetX: x,
      searchTargetZ: z,
      hasLOS: true,
      searchTimer: 0,
      searchSweepDir: rand() < 0.5 ? -1 : 1,
      stuckTimer: 0,
      avoidSign: rand() < 0.5 ? -1 : 1,
      lastPosX: x,
      lastPosZ: z,
      rayBox,
      rayTarget,
    };

    // Pose immediately on spawn so frame 0 has grounded feet (zero T-pose or hover)
    animateLivingZombie(ag, 0.001, 0);
    updateAgentRayBox(ag);

    agents.push(ag);
    agentsByKey.set(key, ag);
    pruneExcessCorpses();
    return ag;
  };

  function updateAgentRayBox(ag: ProceduralZombieAgent) {
    const halfW = 0.36 * ag.bodyScale;
    const h = 1.78 * ag.bodyScale;
    ag.rayBox.min.set(ag.x - halfW, ag.y, ag.z - halfW);
    ag.rayBox.max.set(ag.x + halfW, ag.y + h, ag.z + halfW);
  }

  const update = (dt: number, elapsed: number, playerCtx?: ZombiePlayerContext) => {
    const px = playerCtx?.pos.x ?? 0;
    const py = playerCtx?.pos.y ?? 0;
    const pz = playerCtx?.pos.z ?? 0;

    // 1. Update blood burst droplets
    for (let i = 0; i < droplets.length; i++) {
      const d = droplets[i];
      if (!d.active) continue;
      d.life += dt;
      if (d.life >= d.maxLife) {
        d.active = false;
        d.mesh.visible = false;
        continue;
      }
      const dropFloor = sampleFloorY(d.mesh.position.x, d.mesh.position.y, d.mesh.position.z);
      d.vy -= 9.8 * dt;
      d.mesh.position.x += d.vx * dt;
      d.mesh.position.y = Math.max(dropFloor + 0.015, d.mesh.position.y + d.vy * dt);
      d.mesh.position.z += d.vz * dt;
      if (d.mesh.position.y <= dropFloor + 0.02) {
        d.vx *= 0.4;
        d.vz *= 0.4;
      }
    }

    // 2. Update every zombie agent
    for (let i = 0; i < agents.length; i++) {
      const ag = agents[i];

      // Floor-streaming sleep gate: distant floors sleep (zero AI cost, hidden mesh)
      if (playerCtx?.isAgentAwake && !playerCtx.isAgentAwake(ag)) {
        ag.root.visible = false;
        continue;
      }
      ag.root.visible = true;

      if (!ag.alive || ag.dying) {
        ag.y = sampleFloorY(ag.x, ag.y, ag.z);
        animateDyingZombie(ag, dt);
        continue;
      }

      if (ag.staggerTimer > 0) {
        ag.staggerTimer = Math.max(0, ag.staggerTimer - dt);
        if (ag.staggerTimer === 0) {
          ag.reactionKind = null;
          ag.pelvisDip = 0;
        }
      }

      // Proportional knockback velocity integration with room/wall collision clamping
      if (Math.abs(ag.knockbackVx) > 0.04 || Math.abs(ag.knockbackVz) > 0.04) {
        const kCand = clampInsideRoom(ag.x + ag.knockbackVx * dt, ag.z + ag.knockbackVz * dt);
        const kCol = collisionWorld.resolveCircleAtY(kCand.x, ag.y, kCand.z, AGENT_RADIUS, 1.72);
        const kFinal = clampInsideRoom(kCol.x, kCol.z);
        ag.x = kFinal.x;
        ag.z = kFinal.z;
        const kDamp = Math.exp(-8.8 * dt);
        ag.knockbackVx *= kDamp;
        ag.knockbackVz *= kDamp;
      } else {
        ag.knockbackVx = 0;
        ag.knockbackVz = 0;
      }

      const dxP = px - ag.x;
      const dzP = pz - ag.z;
      const distP = Math.hypot(dxP, dzP);
      // Player position is reported at feet height
      const playerFeetY = py;
      const vertDistP = Math.abs(playerFeetY - ag.y);

      // --- HONEST SIGHTLINE LAW: solid walls/floors ALWAYS block zombie sight ---
      const hasDirectLOS =
        vertDistP < 2.8 &&
        collisionWorld.hasLineOfSight3D(ag.x, ag.y + 1.45, ag.z, px, py + 1.45, pz);

      let goalX: number;
      let goalZ: number;

      if (hasDirectLOS) {
        ag.hasLOS = true;
        ag.lastKnownX = px;
        ag.lastKnownZ = pz;
        ag.searchTimer = 0;
        goalX = px;
        goalZ = pz;
      } else {
        ag.hasLOS = false;
        const dxLK = ag.lastKnownX - ag.x;
        const dzLK = ag.lastKnownZ - ag.z;
        const distLK = Math.hypot(dxLK, dzLK);

        if (distLK > 1.25 && ag.searchTimer <= 0) {
          // Move straight to player's last known position
          goalX = ag.lastKnownX;
          goalZ = ag.lastKnownZ;
        } else {
          // Reached last known position: actively search outward & flank cover toward player
          ag.searchTimer += dt;
          const distSearch = Math.hypot(ag.searchTargetX - ag.x, ag.searchTargetZ - ag.z);
          if (ag.searchTimer === dt || distSearch < 1.1 || ag.searchTimer > 2.2) {
            // Re-lock scent periodically so zombies never wander aimlessly in a corner
            if (ag.searchTimer > 2.2) {
              ag.lastKnownX = px;
              ag.lastKnownZ = pz;
              ag.searchTimer = 0.01;
              ag.searchSweepDir = ag.searchSweepDir === 1 ? -1 : 1;
            }
            const toPlayerAngle = Math.atan2(dxP, dzP);
            const flankAngle = toPlayerAngle + ag.searchSweepDir * 0.78;
            const stepDist = 4.2;
            const cand = clampInsideRoom(
              ag.x + Math.sin(flankAngle) * stepDist,
              ag.z + Math.cos(flankAngle) * stepDist,
            );
            const res = collisionWorld.resolveCircleAtY(cand.x, ag.y, cand.z, AGENT_RADIUS + 0.15, 1.72);
            ag.searchTargetX = res.x;
            ag.searchTargetZ = res.z;
          }
          goalX = ag.searchTargetX;
          goalZ = ag.searchTargetZ;
        }
      }

      // --- MELEE ATTACK STATE MACHINE ---
      const STRIKE_TRIGGER_DIST = 1.72;
      const STRIKE_LAND_DIST = 2.05;
      const STRIKE_STOP_DIST = 1.28;
      const ZOMBIE_STRIKE_DAMAGE = 14;
      const inStrikeReach = distP <= STRIKE_TRIGGER_DIST && vertDistP < 1.35 && hasDirectLOS;
      if (ag.attackState === 'none') {
        if (inStrikeReach) {
          ag.attackState = 'windup';
          ag.attackTimer = 0;
          ag.swingDealt = false;
        }
      } else {
        ag.attackTimer += dt;
        if (ag.attackState === 'windup' && ag.attackTimer >= 0.34) {
          ag.attackState = 'active';
          ag.attackTimer = 0;
        } else if (ag.attackState === 'active') {
          if (!ag.swingDealt && ag.attackTimer >= 0.10) {
            ag.swingDealt = true;
            if (distP <= STRIKE_LAND_DIST && vertDistP < 1.45) {
              playerCtx?.onPlayerHit?.(ZOMBIE_STRIKE_DAMAGE);
            }
          }
          if (ag.attackTimer >= 0.28) {
            ag.attackState = 'recover';
            ag.attackTimer = 0;
          }
        } else if (ag.attackState === 'recover' && ag.attackTimer >= 0.42) {
          ag.attackState = 'none';
          ag.attackTimer = 0;
        }
      }

      // --- MOVEMENT & OBSTACLE STEERING ---
      const gdx = goalX - ag.x;
      const gdz = goalZ - ag.z;
      const gDist = Math.hypot(gdx, gdz);

      const desiredYaw =
        distP <= STRIKE_TRIGGER_DIST + 0.35 && hasDirectLOS
          ? Math.atan2(dxP, dzP)
          : gDist > 0.05
            ? Math.atan2(gdx, gdz)
            : Math.atan2(dxP, dzP);
      const yawDiff = normalizeAngle(desiredYaw - ag.yaw);
      const turnRate = ag.isSprinter ? 8.5 : 6.0;
      ag.yaw = normalizeAngle(ag.yaw + THREE.MathUtils.clamp(yawDiff, -turnRate * dt, turnRate * dt));

      const baseSpeed = ag.isSprinter ? 4.35 : 2.15;
      const attackSlow =
        ag.attackState === 'none'
          ? 1.0
          : ag.attackState === 'active'
            ? 0.28
            : 0.0;
      const staggerSlow = ag.staggerTimer > 0 ? 0.28 : 1.0;
      const moveSpeed = baseSpeed * attackSlow * staggerSlow;

      const shouldAdvance =
        moveSpeed > 0.01 &&
        (!hasDirectLOS || distP > STRIKE_STOP_DIST) &&
        gDist > 0.55;
      if (shouldAdvance) {
        const dirX = gDist > 0.001 ? gdx / gDist : Math.sin(ag.yaw);
        const dirZ = gDist > 0.001 ? gdz / gDist : Math.cos(ag.yaw);

        const stepX = ag.x + dirX * moveSpeed * dt;
        const stepZ = ag.z + dirZ * moveSpeed * dt;
        const col = collisionWorld.resolveCircleAtY(stepX, ag.y, stepZ, AGENT_RADIUS, 1.72);

        if (col.hit) {
          const tx1 = -col.nz;
          const tz1 = col.nx;
          const dot1 = tx1 * dirX + tz1 * dirZ;
          const sign = Math.abs(dot1) > 0.12 ? (dot1 >= 0 ? 1 : -1) : ag.avoidSign;
          const slideX = col.x + tx1 * sign * moveSpeed * 0.78 * dt;
          const slideZ = col.z + tz1 * sign * moveSpeed * 0.78 * dt;
          const col2 = collisionWorld.resolveCircleAtY(slideX, ag.y, slideZ, AGENT_RADIUS, 1.72);
          ag.x = col2.x;
          ag.z = col2.z;
        } else {
          ag.x = col.x;
          ag.z = col.z;
        }
      }

      const movedSq = (ag.x - ag.lastPosX) ** 2 + (ag.z - ag.lastPosZ) ** 2;
      if (movedSq < 0.0004 && ag.attackState === 'none' && distP > STRIKE_STOP_DIST + 0.15) {
        ag.stuckTimer += dt;
        if (ag.stuckTimer > 0.55) {
          ag.avoidSign = ag.avoidSign === 1 ? -1 : 1;
          ag.searchSweepDir = ag.searchSweepDir === 1 ? -1 : 1;
          ag.stuckTimer = 0;
        }
      } else {
        ag.stuckTimer = 0;
      }
      ag.lastPosX = ag.x;
      ag.lastPosZ = ag.z;

      const clamped = clampInsideRoom(ag.x, ag.z);
      ag.x = clamped.x;
      ag.z = clamped.z;
      ag.y = sampleFloorY(ag.x, ag.y, ag.z);
      ag.state =
        ag.attackState === 'windup' || ag.attackState === 'active'
          ? ZOMBIE_STATES.ATTACK
          : ag.isSprinter
            ? ZOMBIE_STATES.RUN
            : ZOMBIE_STATES.WALK;
    }

    // 3. Lightweight horde separation (same vertical layer only)
    const minSep = AGENT_RADIUS * 1.95;
    const minSepSq = minSep * minSep;
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      if (!a.alive || a.dying) continue;
      for (let j = i + 1; j < agents.length; j++) {
        const b = agents[j];
        if (!b.alive || b.dying) continue;
        if (Math.abs(a.y - b.y) > 1.8) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d2 = dx * dx + dz * dz;
        if (d2 >= minSepSq || d2 < 1e-6) continue;
        const d = Math.sqrt(d2);
        const push = (minSep - d) * 0.45;
        const nx = dx / d;
        const nz = dz / d;
        a.x -= nx * push;
        a.z -= nz * push;
        b.x += nx * push;
        b.z += nz * push;
      }
    }

    // 4. Hard player-body collision pushout (same elevation layer only)
    const MIN_PLAYER_DIST = 1.14;
    const playerFeetYGlobal = py;
    for (let i = 0; i < agents.length; i++) {
      const ag = agents[i];
      if (!ag.alive || ag.dying) continue;
      if (Math.abs(playerFeetYGlobal - ag.y) >= 1.35) continue;
      const dx = ag.x - px;
      const dz = ag.z - pz;
      const dist = Math.hypot(dx, dz);
      if (dist < MIN_PLAYER_DIST) {
        const nx = dist > 1e-4 ? dx / dist : Math.sin(ag.yaw + Math.PI);
        const nz = dist > 1e-4 ? dz / dist : Math.cos(ag.yaw + Math.PI);
        const pushed = clampInsideRoom(px + nx * MIN_PLAYER_DIST, pz + nz * MIN_PLAYER_DIST);
        const res = collisionWorld.resolveCircleAtY(pushed.x, ag.y, pushed.z, AGENT_RADIUS, 1.72);
        ag.x = res.x;
        ag.z = res.z;
      }
    }

    // Re-clamp & animate living agents after separation so feet remain strictly grounded on floor
    for (let i = 0; i < agents.length; i++) {
      const ag = agents[i];
      if (!ag.alive || ag.dying) continue;
      const col = collisionWorld.resolveCircleAtY(ag.x, ag.y, ag.z, AGENT_RADIUS, 1.72);
      const clamped = clampInsideRoom(col.x, col.z);
      ag.x = clamped.x;
      ag.z = clamped.z;
      ag.y = sampleFloorY(ag.x, ag.y, ag.z);
      animateLivingZombie(ag, dt, elapsed);
      updateAgentRayBox(ag);
    }
  };

  const getRayTargets = (origin: THREE.Vector3, radiusM: number): FpsRayTarget[] => {
    rayTargetsOut.length = 0;
    const r2 = radiusM * radiusM;
    for (let i = 0; i < agents.length; i++) {
      const ag = agents[i];
      if (!ag.alive || ag.dying) continue;
      const dx = ag.x - origin.x;
      const dz = ag.z - origin.z;
      if (dx * dx + dz * dz > r2) continue;
      rayTargetsOut.push(ag.rayTarget);
    }
    return rayTargetsOut;
  };

  const applyDamage = (
    agentKey: string,
    damage: number,
    shooterPos?: THREE.Vector3,
    hitPoint?: THREE.Vector3,
  ): boolean => {
    const ag = agentsByKey.get(agentKey);
    if (!ag || !ag.alive || ag.dying) return false;

    ag.hp -= damage;
    ag.staggerTimer = 0.24;
    ag.staggerDuration = 0.24;
    ag.reactionKind = null;
    ag.pelvisDip = 0;

    // Trigger torso/head snap & arm jerk away from incoming shot
    let hitFromFront = true;
    if (shooterPos) {
      ag.lastKnownX = shooterPos.x;
      ag.lastKnownZ = shooterPos.z;
      ag.hasLOS = true;
      const toShooterX = shooterPos.x - ag.x;
      const toShooterZ = shooterPos.z - ag.z;
      const fwdX = Math.sin(ag.yaw);
      const fwdZ = Math.cos(ag.yaw);
      hitFromFront = toShooterX * fwdX + toShooterZ * fwdZ >= 0;
    }
    ag.flinchPitch = hitFromFront ? -0.44 : 0.40;
    ag.flinchYaw = (rand() < 0.5 ? -1 : 1) * (0.28 + rand() * 0.22);
    ag.flinchArmSide = ag.flinchYaw >= 0 ? -1 : 1;

    // Reveal & place persistent blood/wound decal on chest or back torso
    const wd = ag.limbs.woundDecal;
    const torsoZ = ag.isSprinter ? 0.104 : 0.118;
    let woundX = (rand() - 0.5) * 0.14;
    let woundY = 0.24 + rand() * 0.16;
    if (hitPoint) {
      const dx = hitPoint.x - ag.x;
      const dz = hitPoint.z - ag.z;
      const cosY = Math.cos(ag.yaw);
      const sinY = Math.sin(ag.yaw);
      const localX = dx * cosY - dz * sinY;
      woundX = THREE.MathUtils.clamp(localX, -0.09, 0.09);
      woundY = THREE.MathUtils.clamp(
        (hitPoint.y - ag.y) / Math.max(0.5, ag.bodyScale) - 0.92,
        0.12,
        0.44,
      );
    }
    wd.position.set(woundX, woundY, hitFromFront ? torsoZ : -torsoZ);
    wd.rotation.set(0, hitFromFront ? 0 : Math.PI, rand() * Math.PI * 2);
    wd.scale.setScalar(0.85 + rand() * 0.45);
    wd.visible = true;

    // Dark maroon blood particle burst at impact point
    const burstX = hitPoint ? hitPoint.x : ag.x;
    const burstY = hitPoint ? hitPoint.y : ag.y + 1.15 * ag.bodyScale;
    const burstZ = hitPoint ? hitPoint.z : ag.z;
    spawnBloodBurst(burstX, burstY, burstZ, ag.hp <= 0 ? 12 : 7, shooterPos);

    if (ag.hp <= 0) {
      ag.hp = 0;
      ag.alive = false;
      ag.dying = true;
      ag.deathTimer = 0;
      ag.deathProgress = 0;
      ag.state = ZOMBIE_STATES.DEATH;
      ag.attackState = 'none';
      if (shooterPos) {
        ag.fallDir = hitFromFront ? -1 : 1;
      }
      pruneExcessCorpses();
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
      ag.deathTimer = 0;
      ag.deathProgress = 0;
      ag.state = ZOMBIE_STATES.DEATH;
      ag.attackState = 'none';
      ag.fallDir = -1;
      ag.bloodPoolTarget = 0;
      ag.knockbackVx = 0;
      ag.knockbackVz = 0;
      return true;
    }

    ag.hp -= damage;
    ag.reactionKind = kind;
    ag.knockbackVx = knockbackVelX;
    ag.knockbackVz = knockbackVelZ;
    ag.attackState = 'none';
    ag.attackTimer = 0;

    if (shooterPos) {
      ag.lastKnownX = shooterPos.x;
      ag.lastKnownZ = shooterPos.z;
      ag.hasLOS = true;
    }

    if (kind === 'head_left' || kind === 'head_right') {
      ag.staggerDuration = 0.48;
      ag.staggerTimer = 0.48;
      ag.pelvisDip = 0.42;
      ag.flinchPitch = -0.34;
      ag.flinchYaw = kind === 'head_left' ? -0.82 : 0.82;
      ag.flinchArmSide = kind === 'head_left' ? -1 : 1;
    } else if (kind === 'chest_stab') {
      ag.staggerDuration = 0.40;
      ag.staggerTimer = 0.40;
      ag.pelvisDip = 0.24;
      ag.flinchPitch = 0.62; // folds forward clutching chest
      ag.flinchYaw = 0.14;
      ag.flinchArmSide = 1;
    } else if (kind === 'overhead') {
      ag.staggerDuration = 0.46;
      ag.staggerTimer = 0.46;
      ag.pelvisDip = 0.56;
      ag.flinchPitch = 0.54;
      ag.flinchYaw = 0.12;
      ag.flinchArmSide = -1;
    } else if (kind === 'underhand') {
      ag.staggerDuration = 0.38;
      ag.staggerTimer = 0.38;
      ag.pelvisDip = 0.16;
      ag.flinchPitch = -0.66; // violent chin-up/chest-up snap
      ag.flinchYaw = -0.18;
      ag.flinchArmSide = 1;
    } else if (kind === 'slash') {
      ag.staggerDuration = 0.36;
      ag.staggerTimer = 0.36;
      ag.pelvisDip = 0.20;
      ag.flinchPitch = -0.18;
      ag.flinchYaw = 0.72;
      ag.flinchArmSide = -1;
    } else {
      ag.staggerDuration = 0.34;
      ag.staggerTimer = 0.34;
      ag.pelvisDip = 0.22;
      ag.flinchPitch = -0.42;
      ag.flinchYaw = 0.22;
      ag.flinchArmSide = 1;
    }

    const hitHeight =
      kind === 'head_left' || kind === 'head_right' || kind === 'overhead'
        ? ag.y + 1.54 * ag.bodyScale
        : ag.y + 1.12 * ag.bodyScale;
    const isBlade =
      kind === 'chest_stab' || kind === 'overhead' || kind === 'underhand' || kind === 'slash';
    spawnBloodBurst(ag.x, hitHeight, ag.z, isBlade ? (ag.hp <= 0 ? 14 : 9) : 5, shooterPos);

    if (isBlade) {
      const wd = ag.limbs.woundDecal;
      wd.position.set(
        kind === 'slash' ? 0.04 : 0,
        kind === 'overhead' ? 0.38 : 0.26,
        ag.isSprinter ? 0.104 : 0.118,
      );
      wd.rotation.set(0, 0, kind === 'slash' ? 0.8 : 0);
      wd.scale.setScalar(1.0);
      wd.visible = true;
    }

    if (ag.hp <= 0) {
      ag.hp = 0;
      ag.alive = false;
      ag.dying = true;
      ag.deathTimer = 0;
      ag.deathProgress = 0;
      ag.state = ZOMBIE_STATES.DEATH;
      ag.attackState = 'none';
      ag.fallDir = kind === 'chest_stab' || kind === 'overhead' ? 1 : -1;
      pruneExcessCorpses();
      return true;
    }
    return true;
  };

  const removeCorpse = (agentKey: string): boolean => {
    const ag = agentsByKey.get(agentKey);
    if (!ag || ag.alive) return false;
    const idx = agents.indexOf(ag);
    if (idx >= 0) agents.splice(idx, 1);
    agentsByKey.delete(agentKey);
    root.remove(ag.root);
    return true;
  };

  const getSummary = () => {
    let alive = 0;
    for (let i = 0; i < agents.length; i++) {
      if (agents[i].alive && !agents[i].dying) alive++;
    }
    const byZone: Record<ZombieZoneKind, number> = {
      forest: 0,
      ghetto: 0,
      city: 0,
      outbreak: alive,
    };
    return {
      ready: true,
      total: agents.length,
      alive,
      byZone,
      activeOutbreakDistrict: 'DEMO',
    };
  };

  const dispose = () => {
    agents.length = 0;
    agentsByKey.clear();
    rayTargetsOut.length = 0;
    root.clear();
    assets.dispose();
  };

  return {
    root,
    agents,
    isReady: () => true,
    whenReady: () => Promise.resolve(),
    spawnAgentAt,
    update,
    getRayTargets,
    applyDamage,
    applyMeleeHit,
    removeCorpse,
    getSummary,
    dispose,
  };
}
