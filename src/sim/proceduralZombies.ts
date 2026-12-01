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
  type ExecutionVictimPoseMode,
  type ExecutionVictimStateOpts,
  type ForeignCorpseProjectile,
  type MeleeHitKind,
  type WalkerMaulStateOpts,
  type ZombieAgent,
  type ZombiePlayerContext,
  type ZombieSpawnOptions,
  type ZombieSystemHandles,
  type ZombieSystemOptions,
  type ZombieZoneKind,
} from './zombieSystem';
import { createPersistentGoreDecals, type GoreSplatterMethod } from './goreDecals';

// Anatomical segment lengths (meters, standing total ~1.74 m — exact match to skin rig)
const THIGH_L = SKIN_THIGH_L;
const SHIN_L = SKIN_SHIN_L;
const BOOT_H = SKIN_BOOT_H;
const HIP_HALF_W = SKIN_HIP_HALF_W;
const STAND_HIP_Y = SKIN_STAND_HIP_Y; // 0.87 m exact
const CORPSE_REST_Y = 0.114; // half torso thickness + flush floor rest

const AGENT_RADIUS = 0.42;
const MAX_CORPSES = 18;
const BLOOD_BURST_POOL_SIZE = 76;

interface ProceduralZombieAgent extends ZombieAgent {
  limbs: ZombieLimbRig;
  bodyScale: number;
  isJuggernaut: boolean;
  stompStepAccum: number;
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
  // 8-channel spring-damped ragdoll state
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
  // Muse gore pass: tracked living velocity (momentum at death), running
  // spurts, hit-location fidelity, knockdown chain, edge tumbles, head state
  velX: number;
  velZ: number;
  speedNow: number;
  spurtTimer: number;
  spurtCooldown: number;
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
  ragCollided: boolean;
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
  bloodPoolRadius: number;
  bloodPoolTarget: number;
  // FREAKISH PASS (Nov 30, 2026): spawn-time misshapen deform. Animation only
  // ever writes pivot ROTATIONS, so spawn-time pivot scales/positions persist
  // for the agent's whole life — that is the deform lever. legLen feeds the
  // analytic pelvis-height math so lengthened legs stay floor-exact.
  legLenL: number;
  legLenR: number;
  lollMul: number;
  spineTwist: number;
  // Shadow Walker class state (isolated from regular zombies)
  isShadowWalker: boolean;
  walkerStanceLock: 'stand' | 'walk' | 'crawl' | null;
  walkerHeadYaw: number;
  walkerHeadSpinRate: number;
  walkerHeadLollBase: number;
  walkerArmLenL: number;
  walkerArmLenR: number;
  walkerCrawl01: number;
  walkerCrawlMode: boolean;
  walkerCrawlTimer: number;
  walkerKillPitch: number;
  walkerReverted: boolean;
  walkerDeathSplatterDone: boolean;
  walkerBloodDripTimer: number;
  // 1L Anti-Spam Guard/Witness + 1M Implanted-Blade Torture Combos & Mauling
  guardT: number;
  guard01: number;
  grabWitnessT: number;
  grabWitnessCount: number;
  walkerComboIdx: number;
  walkerLastCombo: number;
  walkerMaulActive: boolean;
  walkerMaulPhase: 'overpower' | 'choke' | 'pound' | 'blade_torture' | 'withdraw';
  walkerMaulTime: number;
  walkerMaulVariant: number;
  walkerMaulBeat01: number;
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
  // FREAKISH PASS: the (THIGH+SHIN+BOOT) chain is multiplied by the agent's
  // per-leg spawn length factor — the hip pivot's Y scale stretches the whole
  // chain by exactly this factor, so feet stay floor-exact on freakish legs.
  const downL =
    (THIGH_L * Math.cos(lHipX) +
      SHIN_L * Math.cos(lHipX + lKneeX) +
      BOOT_H) *
      ag.legLenL +
    HIP_HALF_W * Math.sin(pelvisZ);
  const downR =
    (THIGH_L * Math.cos(rHipX) +
      SHIN_L * Math.cos(rHipX + rKneeX) +
      BOOT_H) *
      ag.legLenR -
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
    ag.spineTwist +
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
    Math.sin(elapsed * 1.85 + ag.id * 1.3) * 0.11 * ag.lollMul +
    ag.flinchPitch * 1.25 * stagger01;
  const headZ =
    lollSlow * 0.25 * ag.lollMul +
    lollDrift * 0.17 * ag.lollMul +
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

  // 1L GUARD / BLOCK REFLEX: arms cross high to bat off repeated grabs
  if (ag.guard01 > 0.01) {
    const g = ag.guard01;
    L.leftShoulderPivot.rotation.x = THREE.MathUtils.lerp(L.leftShoulderPivot.rotation.x, -1.72, g);
    L.leftShoulderPivot.rotation.z = THREE.MathUtils.lerp(L.leftShoulderPivot.rotation.z, -0.45, g);
    L.leftElbowPivot.rotation.x = THREE.MathUtils.lerp(L.leftElbowPivot.rotation.x, -1.88, g);
    L.rightShoulderPivot.rotation.x = THREE.MathUtils.lerp(L.rightShoulderPivot.rotation.x, -1.68, g);
    L.rightShoulderPivot.rotation.z = THREE.MathUtils.lerp(L.rightShoulderPivot.rotation.z, 0.45, g);
    L.rightElbowPivot.rotation.x = THREE.MathUtils.lerp(L.rightElbowPivot.rotation.x, -1.85, g);
  }

  // Articulated flowing coat tails, jacket flaps, & tattered neck scarf
  // — responds dynamically to sprint speed, leg stride, stagger whip, and ambient air drift
  const moveFactor = sprinter ? 1.0 : 0.48;
  const clothWave = Math.sin(rawPh - 0.55);
  const clothFlutter = Math.sin(elapsed * (sprinter ? 8.2 : 4.2) + ag.id * 1.7);
  const clothWhip = stagger01 * 0.45 + (attacking ? 0.28 : 0);

  L.coatBackPivot.rotation.set(
    -0.22 - moveFactor * 0.46 - Math.abs(s) * 0.24 - clothWhip * 0.45 + clothFlutter * 0.08,
    0,
    -pelvisZ * 1.35 + clothWave * 0.14 + clothFlutter * 0.06,
  );
  L.coatLeftPivot.rotation.set(
    -0.08 - moveFactor * 0.24 - Math.max(0, -s) * 0.34,
    0,
    -0.16 - moveFactor * 0.18 - Math.abs(clothWave) * 0.14 - clothWhip * 0.25 + clothFlutter * 0.07,
  );
  L.coatRightPivot.rotation.set(
    -0.08 - moveFactor * 0.24 - Math.max(0, s) * 0.34,
    0,
    0.16 + moveFactor * 0.18 + Math.abs(clothWave) * 0.14 + clothWhip * 0.25 - clothFlutter * 0.07,
  );
  L.coatFrontLeftPivot.rotation.set(
    -0.12 - Math.max(0, -s) * 0.32 - clothWhip * 0.2,
    0,
    -0.12 - moveFactor * 0.20 + clothFlutter * 0.08,
  );
  L.coatFrontRightPivot.rotation.set(
    -0.12 - Math.max(0, s) * 0.32 - clothWhip * 0.2,
    0,
    0.12 + moveFactor * 0.20 - clothFlutter * 0.08,
  );
  L.scarfPivot.rotation.set(
    -0.32 - moveFactor * 0.62 - clothWhip * 0.55 + Math.sin(elapsed * 6.5 + ag.id) * 0.14,
    Math.sin(elapsed * 4.1 + ag.id * 2.1) * 0.16,
    clothWave * 0.24 + clothFlutter * 0.12,
  );

  // Root strictly locked to floor plane (never lifted)
  ag.root.position.set(ag.x, ag.y, ag.z);
  ag.root.rotation.set(0, ag.yaw, 0);
}

// Pre-allocated scratch math for Shadow Walker all-fours floor-contact solver (zero GC)
const _swEuler = new THREE.Euler();
const _swPelvisQ = new THREE.Quaternion();
const _swSpineQ = new THREE.Quaternion();
const _swLimbQ = new THREE.Quaternion();
const _swJointQ = new THREE.Quaternion();
const _swTempQ = new THREE.Quaternion();
const _swV0 = new THREE.Vector3();
const _swV1 = new THREE.Vector3();
const _swV2 = new THREE.Vector3();
const _swSpinePos = new THREE.Vector3();

function setShadowWalkerBlack(ag: ProceduralZombieAgent, black: boolean) {
  const wd = ag.limbs.walker;
  if (!wd) return;
  for (let i = 0; i < wd.matSwaps.length; i++) {
    const sw = wd.matSwaps[i];
    sw.mesh.material = black ? sw.blackMat : sw.humanMat;
    sw.mesh.receiveShadow = !black;
  }
  for (let i = 0; i < wd.implantedBlades.length; i++) {
    wd.implantedBlades[i].visible = black;
  }
  wd.eyeGroup.visible = black;
  wd.leftEye.visible = black;
  wd.rightEye.visible = black;
  wd.eyeGlow.visible = black;
}

/**
 * Animates the Shadow Walker class:
 * - Constant antsy, restless two-segment finger fidgeting (even when perfectly still)
 * - Heavy lolling head revolving continuously 360+ degrees like a lighthouse
 * - Upright stillness/stalking with arms hanging past thighs, or splayed all-fours
 *   human spider-crawl with exact floor-grounded hands and boots.
 */
function animateLivingShadowWalker(ag: ProceduralZombieAgent, dt: number, elapsed: number) {
  const L = ag.limbs;
  const wd = L.walker;
  if (!wd) {
    animateLivingZombie(ag, dt, elapsed);
    return;
  }

  // 1M WALKER MAULING POSE: Shadow Walker straddles & mauls pinned supine player
  if (ag.walkerMaulActive) {
    ag.walkerCrawl01 = 0;
    ag.walkerCrawlMode = false;
    const mt = ag.walkerMaulTime;
    const beat = ag.walkerMaulBeat01;
    const phase = ag.walkerMaulPhase;
    const avgLegLen = (ag.legLenL + ag.legLenR) * 0.5;
    const crouchY = STAND_HIP_Y * avgLegLen * (phase === 'withdraw' ? THREE.MathUtils.lerp(0.62, 0.96, Math.min(1, mt / 0.6)) : 0.60);

    L.pelvisPivot.position.set(0, crouchY, 0);
    const hipBend = phase === 'withdraw' ? THREE.MathUtils.lerp(-0.92, -0.15, Math.min(1, mt / 0.6)) : -0.92;
    const kneeBend = phase === 'withdraw' ? THREE.MathUtils.lerp(1.48, 0.25, Math.min(1, mt / 0.6)) : 1.48;
    L.leftHipPivot.rotation.set(hipBend, 0, -0.34);
    L.leftKneePivot.rotation.set(kneeBend, 0, 0);
    L.leftAnklePivot.rotation.set(-(hipBend + kneeBend) * 0.65, 0, 0);
    L.rightHipPivot.rotation.set(hipBend, 0, 0.34);
    L.rightKneePivot.rotation.set(kneeBend, 0, 0);
    L.rightAnklePivot.rotation.set(-(hipBend + kneeBend) * 0.65, 0, 0);

    let spX = 0.56;
    let spY = 0;
    let spZ = 0;
    let shXL = -1.35;
    let shXR = -1.35;
    let shZL = -0.24;
    let shZR = 0.24;
    let elbXL = -0.85;
    let elbXR = -0.85;

    if (phase === 'overpower') {
      const p = Math.min(1, mt / 0.45);
      spX = THREE.MathUtils.lerp(0.28, 0.66, p);
      shXL = THREE.MathUtils.lerp(-2.1, -1.38, p);
      shXR = THREE.MathUtils.lerp(-2.1, -1.38, p);
      elbXL = -0.45;
      elbXR = -0.45;
    } else if (phase === 'choke') {
      const tremble = Math.sin(mt * 26) * 0.08;
      spX = 0.64 + Math.sin(mt * 9) * 0.04;
      shXL = -1.56 + tremble;
      shXR = -1.56 - tremble;
      shZL = -0.12;
      shZR = 0.12;
      elbXL = -1.12;
      elbXR = -1.12;
    } else if (phase === 'pound') {
      const slam = beat;
      spX = 0.42 + slam * 0.36;
      spY = (ag.walkerMaulVariant % 2 === 0 ? 1 : -1) * (1 - slam) * 0.18;
      shXL = THREE.MathUtils.lerp(-2.48, -0.78, slam);
      shXR = THREE.MathUtils.lerp(-2.42, -0.82, slam);
      shZL = -0.26;
      shZR = 0.26;
      elbXL = THREE.MathUtils.lerp(-1.25, -0.35, slam);
      elbXR = THREE.MathUtils.lerp(-1.25, -0.35, slam);
    } else if (phase === 'blade_torture') {
      const v = ag.walkerMaulVariant % 3;
      const slash = Math.sin(mt * 14);
      spX = 0.58 + beat * 0.22;
      spY = slash * 0.22;
      if (v === 0) {
        // Scissor forearm-blade cross rakes across chest & face
        shXL = -1.48 + beat * 0.45;
        shXR = -1.48 + beat * 0.45;
        shZL = THREE.MathUtils.lerp(-0.72, 0.36, beat);
        shZR = THREE.MathUtils.lerp(0.72, -0.36, beat);
        elbXL = -0.58;
        elbXR = -0.58;
      } else if (v === 1) {
        // Rapid alternating blade punctures
        shXL = -1.25 + slash * 0.55;
        shXR = -1.25 - slash * 0.55;
        shZL = -0.18;
        shZR = 0.18;
        elbXL = -0.52 - Math.max(0, -slash) * 0.85;
        elbXR = -0.52 - Math.max(0, slash) * 0.85;
      } else {
        // Close lingering blade scrape with pinned left forearm
        shXL = -1.48;
        shZL = -0.14;
        elbXL = -1.05;
        shXR = THREE.MathUtils.lerp(-2.25, -0.95, beat);
        shZR = THREE.MathUtils.lerp(0.55, -0.22, beat);
        elbXR = -0.45;
      }
    } else {
      // withdraw
      const w = Math.min(1, mt / 0.6);
      spX = THREE.MathUtils.lerp(0.54, ag.hunchBase * 0.72, w);
      shXL = THREE.MathUtils.lerp(-1.25, 0.05, w);
      shXR = THREE.MathUtils.lerp(-1.25, -0.04, w);
      shZL = THREE.MathUtils.lerp(-0.22, -0.16, w);
      shZR = THREE.MathUtils.lerp(0.22, 0.16, w);
      elbXL = THREE.MathUtils.lerp(-0.75, -0.22, w);
      elbXR = THREE.MathUtils.lerp(-0.75, -0.26, w);
    }

    L.pelvisPivot.rotation.set(0.26, 0, spZ * 0.25);
    L.spinePivot.rotation.set(spX, spY, spZ);
    ag.walkerHeadYaw += dt * ag.walkerHeadSpinRate * 0.35;
    L.headPivot.rotation.set(0.48, Math.sin(ag.walkerHeadYaw) * 0.28, Math.sin(mt * 3.1) * 0.14);
    L.leftShoulderPivot.rotation.set(shXL, 0.08, shZL);
    L.leftElbowPivot.rotation.set(elbXL, 0, 0.08);
    L.rightShoulderPivot.rotation.set(shXR, -0.08, shZR);
    L.rightElbowPivot.rotation.set(elbXR, 0, -0.08);
    L.contactShadow.scale.set(1.05, 1.05, 1);
    L.contactShadow.position.set(0, 0.003, 0);
    ag.root.position.set(ag.x, ag.y, ag.z);
    ag.root.rotation.set(0, ag.yaw, 0);
    return;
  }

  const attacking = ag.attackState === 'windup' || ag.attackState === 'active';
  const targetCrawl =
    ag.walkerStanceLock === 'crawl'
      ? 1
      : ag.walkerStanceLock === 'stand' || ag.walkerStanceLock === 'walk'
        ? 0
        : ag.walkerCrawlMode && !attacking
          ? 1
          : 0;
  const crawlApproachStep = 3.2 * dt;
  if (ag.walkerCrawl01 < targetCrawl) {
    ag.walkerCrawl01 = Math.min(targetCrawl, ag.walkerCrawl01 + crawlApproachStep);
  } else if (ag.walkerCrawl01 > targetCrawl) {
    ag.walkerCrawl01 = Math.max(targetCrawl, ag.walkerCrawl01 - crawlApproachStep);
  }
  const c01 = ag.walkerCrawl01;

  // Determine upright motion blend: 0 = patient eerie stillness, 1 = stalking walk
  const moveBlend =
    ag.walkerStanceLock === 'stand'
      ? 0
      : ag.walkerStanceLock === 'walk'
        ? 1
        : THREE.MathUtils.clamp(ag.speedNow / 0.95, 0, 1);

  // Gait phase advances fast during spider-crawl, slowly during upright stalk
  const strideHz = THREE.MathUtils.lerp(1.05 * moveBlend, 3.1, c01);
  ag.gaitPhase += dt * strideHz * Math.PI * 2 * ag.gaitRate;
  const ph = ag.gaitPhase;
  const s = Math.sin(ph);
  const c = Math.cos(ph);

  // --- 1. CONTINUOUS ANTSY FINGERS (NEVER REST, EVEN IN PERFECT STILLNESS) ---
  const animateHandFingers = (hand: typeof wd.leftHand, handSide: -1 | 1) => {
    const wristJitter = Math.sin(elapsed * 3.4 + handSide * 1.7 + ag.id) * 0.08;
    hand.handPivot.rotation.set(
      -0.30 + wristJitter - c01 * 0.45,
      Math.sin(elapsed * 2.1 + handSide + ag.id) * 0.14,
      handSide * 0.06 + Math.cos(elapsed * 2.6 + ag.id) * 0.08,
    );
    const t = elapsed + ag.id * 1.37;
    for (let i = 0; i < hand.fingers.length; i++) {
      const f = hand.fingers[i];
      const seed = f.phase;
      f.proxPivot.rotation.set(
        -0.38 + Math.sin(t * 6.3 + seed * 2.7) * 0.24 + Math.sin(t * 10.7 + seed) * 0.13,
        0,
        f.baseSplayZ + Math.sin(t * 3.9 + seed * 1.3) * 0.09,
      );
      f.distPivot.rotation.set(
        -0.55 + Math.sin(t * 7.9 + seed * 3.9) * 0.34 + Math.sin(t * 13.1 + seed * 0.7) * 0.15,
        0,
        0,
      );
    }
  };
  animateHandFingers(wd.leftHand, -1);
  animateHandFingers(wd.rightHand, 1);

  // --- 2. CONTINUOUSLY REVOLVING, HEAVY LOLLING HEAD (LIGHTHOUSE SWEEP) ---
  ag.walkerHeadYaw += dt * ag.walkerHeadSpinRate;
  const headFlick = Math.sin(elapsed * 6.8 + ag.id) * 0.025;

  // --- 3. UPRIGHT STILLNESS / STALKING POSE (c01 = 0) ---
  const staggerDur = ag.staggerDuration > 0.01 ? ag.staggerDuration : 0.24;
  const stagger01 =
    ag.staggerTimer > 0 ? Math.pow(Math.min(1, ag.staggerTimer / staggerDur), 0.72) : 0;
  const kneeBuckle = ag.pelvisDip * stagger01;

  const standHipX_L = -s * 0.34 * moveBlend - (1 - moveBlend) * 0.05 - kneeBuckle * 0.45;
  const standHipX_R = s * 0.34 * moveBlend + (1 - moveBlend) * 0.06 - kneeBuckle * 0.45;
  const standKnee_L =
    0.10 + Math.max(0, c) * 0.52 * moveBlend + (1 - moveBlend) * 0.06 + kneeBuckle;
  const standKnee_R =
    0.10 + Math.max(0, -c) * 0.52 * moveBlend + (1 - moveBlend) * 0.02 + kneeBuckle;
  const standHipZ_L = -0.035 - (1 - moveBlend) * 0.025;
  const standHipZ_R = 0.035 + (1 - moveBlend) * 0.025;

  const standPelvisZ = s * 0.065 * moveBlend + ag.limpSide * 0.055;
  const standPelvisY = c * 0.07 * moveBlend + ag.limpSide * 0.04;
  const standPelvisX = 0.04 + ag.flinchPitch * 0.25 * stagger01;

  const standSpineX =
    ag.hunchBase * 0.72 +
    (attacking ? 0.28 : 0) +
    Math.abs(c) * 0.05 * moveBlend +
    ag.flinchPitch * stagger01;
  const standSpineY =
    -standPelvisY * 0.6 + ag.spineTwist * 0.45 + Math.sin(elapsed * 1.1 + ag.id) * 0.05 + ag.flinchYaw * stagger01;
  const standSpineZ =
    -standPelvisZ * 0.8 + ag.spineTwist + Math.sin(elapsed * 1.5 + ag.id) * 0.045;

  // Arms hang TOO LONG past thighs/knees (not raised zombie-style), counteracting spine tilt so both clear the legs
  let standShX_L = 0.05 + s * 0.18 * moveBlend + Math.sin(elapsed * 1.2 + ag.id) * 0.04 + L.armAsymL * 0.35;
  let standShX_R = -0.04 - s * 0.18 * moveBlend + Math.cos(elapsed * 1.05 + ag.id) * 0.04 + L.armAsymR * 0.35;
  let standShZ_L = -standSpineZ * 0.85 - 0.16 - Math.sin(elapsed * 1.4 + ag.id) * 0.025;
  let standShZ_R = -standSpineZ * 0.85 + 0.16 + Math.cos(elapsed * 1.3 + ag.id) * 0.025;
  let standElbX_L = -0.22 - Math.max(0, -s) * 0.18 * moveBlend - Math.sin(elapsed * 2.1 + ag.id) * 0.05;
  let standElbX_R = -0.26 - Math.max(0, s) * 0.18 * moveBlend - Math.cos(elapsed * 1.9 + ag.id) * 0.05;

  if (attacking) {
    // 1M IMPLANTED-BLADE CLOSE COMBAT COMBOS: 4 varied slash/cleave/thrust patterns, never a single loop
    const combo = ag.walkerComboIdx & 3;
    if (ag.attackState === 'windup') {
      const wu = Math.min(1, ag.attackTimer / 0.34);
      if (combo === 0) {
        // Scissor cross-slash windup: arms pulled wide outside ribs
        standShX_L = THREE.MathUtils.lerp(standShX_L, -1.42, wu);
        standShX_R = THREE.MathUtils.lerp(standShX_R, -1.48, wu);
        standShZ_L = -0.82 * wu;
        standShZ_R = 0.82 * wu;
        standElbX_L = -1.15 * wu;
        standElbX_R = -1.15 * wu;
      } else if (combo === 1) {
        // Asymmetric overhead forearm-blade cleave
        standShX_L = THREE.MathUtils.lerp(standShX_L, -0.42, wu);
        standShX_R = THREE.MathUtils.lerp(standShX_R, -2.72, wu);
        standShZ_L = -0.35 * wu;
        standShZ_R = 0.22 * wu;
        standElbX_L = -0.65 * wu;
        standElbX_R = -0.95 * wu;
      } else if (combo === 2) {
        // Double coiled rib/throat puncture
        standShX_L = THREE.MathUtils.lerp(standShX_L, 0.38, wu);
        standShX_R = THREE.MathUtils.lerp(standShX_R, 0.42, wu);
        standShZ_L = -0.22 * wu;
        standShZ_R = 0.22 * wu;
        standElbX_L = -1.85 * wu;
        standElbX_R = -1.85 * wu;
      } else {
        // Staggered rapid combo windup (left high, right low blade hook)
        standShX_L = THREE.MathUtils.lerp(standShX_L, -2.35, wu);
        standShX_R = THREE.MathUtils.lerp(standShX_R, -0.55, wu);
        standShZ_L = -0.28 * wu;
        standShZ_R = 0.48 * wu;
        standElbX_L = -1.05 * wu;
        standElbX_R = -1.45 * wu;
      }
    } else {
      const au = Math.min(1, ag.attackTimer / 0.28);
      if (combo === 0) {
        // Scissor cross across torso/face
        const sweep = THREE.MathUtils.lerp(-1.45, -1.18, au);
        standShX_L = sweep;
        standShX_R = sweep - 0.14;
        standShZ_L = THREE.MathUtils.lerp(-0.82, 0.48, Math.min(1, au * 1.55));
        standShZ_R = THREE.MathUtils.lerp(0.82, -0.48, Math.min(1, au * 1.55));
        standElbX_L = -0.38;
        standElbX_R = -0.34;
      } else if (combo === 1) {
        // Right downward cleave followed by left upward gut-rip
        standShX_R = THREE.MathUtils.lerp(-2.72, -0.28, Math.min(1, au * 1.6));
        standShX_L = THREE.MathUtils.lerp(-0.42, -2.15, Math.min(1, Math.max(0, au - 0.22) * 1.75));
        standShZ_L = -0.18;
        standShZ_R = 0.14;
        standElbX_L = -0.42;
        standElbX_R = -0.22;
      } else if (combo === 2) {
        // Snap piercing twin blade lunge forward
        const thrust = THREE.MathUtils.lerp(0.40, -1.62, Math.min(1, au * 1.85));
        standShX_L = thrust;
        standShX_R = thrust - 0.08;
        standShZ_L = -0.12;
        standShZ_R = 0.12;
        standElbX_L = THREE.MathUtils.lerp(-1.85, -0.12, Math.min(1, au * 1.9));
        standElbX_R = THREE.MathUtils.lerp(-1.85, -0.12, Math.min(1, au * 1.9));
      } else {
        // Double rapid alternating blade punctures
        const pL = Math.sin(au * Math.PI * 2.2);
        standShX_L = -1.35 + pL * 0.65;
        standShX_R = -1.35 - pL * 0.65;
        standShZ_L = -0.16;
        standShZ_R = 0.16;
        standElbX_L = -0.48 - Math.max(0, -pL) * 0.9;
        standElbX_R = -0.48 - Math.max(0, pL) * 0.9;
      }
    }
  } else if (ag.guard01 > 0.01) {
    const g = ag.guard01;
    standShX_L = THREE.MathUtils.lerp(standShX_L, -1.68, g);
    standShX_R = THREE.MathUtils.lerp(standShX_R, -1.65, g);
    standShZ_L = THREE.MathUtils.lerp(standShZ_L, -0.42, g);
    standShZ_R = THREE.MathUtils.lerp(standShZ_R, 0.42, g);
    standElbX_L = THREE.MathUtils.lerp(standElbX_L, -1.78, g);
    standElbX_R = THREE.MathUtils.lerp(standElbX_R, -1.78, g);
  } else if (stagger01 > 0.12) {
    standShX_L -= stagger01 * 0.55;
    standShX_R -= stagger01 * 0.45;
  }

  // --- 4. ALL-FOURS HUMAN SPIDER-CRAWL POSE (c01 = 1) ---
  // Starved human dropped onto all fours, limbs splayed wide, diagonal scuttle
  const crawlPelvisX = 1.34 + Math.sin(ph * 2) * 0.04;
  const crawlPelvisY = s * 0.14;
  const crawlPelvisZ = c * 0.11;

  const crawlSpineX = 0.08 + Math.sin(ph * 2) * 0.05;
  const crawlSpineY = -s * 0.20 + ag.spineTwist * 0.35;
  const crawlSpineZ = ag.spineTwist * 0.55 - c * 0.08;

  // Splayed spider legs (knees cocked high & wide, shins reaching down to floor alongside hands)
  const legLiftL = Math.max(0, c);
  const legLiftR = Math.max(0, -c);
  const crawlHipX_L = -2.40 - s * 0.34 - legLiftL * 0.22;
  const crawlHipX_R = -2.40 + s * 0.34 - legLiftR * 0.22;
  const crawlHipZ_L = -0.68 - Math.max(0, -s) * 0.10;
  const crawlHipZ_R = 0.68 + Math.max(0, s) * 0.10;
  const crawlKnee_L = 1.28 + legLiftL * 0.32;
  const crawlKnee_R = 1.28 + legLiftR * 0.32;

  // Splayed spider arms (diagonal opposite to legs: L arm syncs with R leg)
  const armLiftL = Math.max(0, -c);
  const armLiftR = Math.max(0, c);
  const crawlShX_L = -2.36 + s * 0.38 - armLiftL * 0.22;
  const crawlShX_R = -2.36 - s * 0.38 - armLiftR * 0.22;
  const crawlShZ_L = -0.64 - armLiftL * 0.10;
  const crawlShZ_R = 0.64 + armLiftR * 0.10;
  const crawlElbX_L = 0.66 + armLiftL * 0.24;
  const crawlElbX_R = 0.66 + armLiftR * 0.24;

  // --- 5. BLEND UPRIGHT <-> SPIDER-CRAWL ---
  const lHipX = THREE.MathUtils.lerp(standHipX_L, crawlHipX_L, c01);
  const rHipX = THREE.MathUtils.lerp(standHipX_R, crawlHipX_R, c01);
  const lHipZ = THREE.MathUtils.lerp(standHipZ_L, crawlHipZ_L, c01);
  const rHipZ = THREE.MathUtils.lerp(standHipZ_R, crawlHipZ_R, c01);
  const lKneeX = THREE.MathUtils.lerp(standKnee_L, crawlKnee_L, c01);
  const rKneeX = THREE.MathUtils.lerp(standKnee_R, crawlKnee_R, c01);
  const lAnkleX = THREE.MathUtils.lerp(-(standHipX_L + standKnee_L) * 0.92, 0.68, c01);
  const rAnkleX = THREE.MathUtils.lerp(-(standHipX_R + standKnee_R) * 0.92, 0.68, c01);

  L.leftHipPivot.rotation.set(lHipX, 0, lHipZ);
  L.leftKneePivot.rotation.set(lKneeX, 0, 0);
  L.leftAnklePivot.rotation.set(lAnkleX, 0, 0);

  L.rightHipPivot.rotation.set(rHipX, 0, rHipZ);
  L.rightKneePivot.rotation.set(rKneeX, 0, 0);
  L.rightAnklePivot.rotation.set(rAnkleX, 0, 0);

  const pelvisX = THREE.MathUtils.lerp(standPelvisX, crawlPelvisX, c01);
  const pelvisYTwist = THREE.MathUtils.lerp(standPelvisY, crawlPelvisY, c01);
  const pelvisZ = THREE.MathUtils.lerp(standPelvisZ, crawlPelvisZ, c01);
  L.pelvisPivot.rotation.set(pelvisX, pelvisYTwist, pelvisZ);

  const spineX = THREE.MathUtils.lerp(standSpineX, crawlSpineX, c01);
  const spineY = THREE.MathUtils.lerp(standSpineY, crawlSpineY, c01);
  const spineZ = THREE.MathUtils.lerp(standSpineZ, crawlSpineZ, c01);
  L.spinePivot.rotation.set(spineX, spineY, spineZ);

  // Head: lolls heavy and turns continuously 360+ degrees; counter-pitches during crawl
  const standHeadX =
    -spineX * 0.24 +
    0.20 +
    Math.cos(ag.walkerHeadYaw) * 0.14 +
    ag.flinchPitch * 1.15 * stagger01;
  const crawlHeadX = -1.24 + Math.cos(ag.walkerHeadYaw) * 0.10;
  const headX = THREE.MathUtils.lerp(standHeadX, crawlHeadX, c01);
  const headZ =
    ag.walkerHeadLollBase * (1 - c01 * 0.35) +
    Math.sin(elapsed * 1.35 + ag.id) * 0.13;
  L.headPivot.rotation.set(headX, ag.walkerHeadYaw + headFlick, headZ);

  L.leftShoulderPivot.rotation.set(
    THREE.MathUtils.lerp(standShX_L, crawlShX_L, c01),
    0.05,
    THREE.MathUtils.lerp(standShZ_L, crawlShZ_L, c01),
  );
  L.leftElbowPivot.rotation.set(
    THREE.MathUtils.lerp(standElbX_L, crawlElbX_L, c01),
    0,
    THREE.MathUtils.lerp(0.10, -0.18, c01),
  );

  L.rightShoulderPivot.rotation.set(
    THREE.MathUtils.lerp(standShX_R, crawlShX_R, c01),
    -0.05,
    THREE.MathUtils.lerp(standShZ_R, crawlShZ_R, c01),
  );
  L.rightElbowPivot.rotation.set(
    THREE.MathUtils.lerp(standElbX_R, crawlElbX_R, c01),
    0,
    THREE.MathUtils.lerp(-0.10, 0.18, c01),
  );

  // --- 6. EXACT FLOOR-CONTACT PELVIS HEIGHT (UPRIGHT & CRAWL) ---
  const downL =
    (THIGH_L * Math.cos(standHipX_L) +
      SHIN_L * Math.cos(standHipX_L + standKnee_L) +
      BOOT_H) *
      ag.legLenL +
    HIP_HALF_W * Math.sin(standPelvisZ);
  const downR =
    (THIGH_L * Math.cos(standHipX_R) +
      SHIN_L * Math.cos(standHipX_R + standKnee_R) +
      BOOT_H) *
      ag.legLenR -
    HIP_HALF_W * Math.sin(standPelvisZ);
  const standGroundY = Math.max(downL, downR);

  let finalPelvisY = standGroundY;
  if (c01 > 0.005) {
    // Solve exact lowest limb point in pelvis space so all-fours contacts sit flush on floor
    _swPelvisQ.setFromEuler(L.pelvisPivot.rotation);
    _swSpineQ.setFromEuler(L.spinePivot.rotation);
    _swSpineQ.premultiply(_swPelvisQ);
    _swSpinePos.copy(L.spinePivot.position).applyQuaternion(_swPelvisQ);

    let minY = 0;
    // Check both feet
    const checkLeg = (hipP: THREE.Group, kneeP: THREE.Group, ankleP: THREE.Group, legLen: number) => {
      _swV0.copy(hipP.position).applyQuaternion(_swPelvisQ);
      _swLimbQ.setFromEuler(_swEuler.set(hipP.rotation.x, hipP.rotation.y, hipP.rotation.z)).premultiply(_swPelvisQ);
      _swV1.set(0, -THIGH_L * legLen, 0).applyQuaternion(_swLimbQ).add(_swV0);
      _swJointQ.setFromEuler(_swEuler.set(kneeP.rotation.x, kneeP.rotation.y, kneeP.rotation.z)).premultiply(_swLimbQ);
      _swV2.set(0, -SHIN_L * legLen, 0).applyQuaternion(_swJointQ).add(_swV1);
      _swTempQ.setFromEuler(_swEuler.set(ankleP.rotation.x, ankleP.rotation.y, ankleP.rotation.z)).premultiply(_swJointQ);
      _swV0.set(0, -BOOT_H * legLen, 0.042).applyQuaternion(_swTempQ).add(_swV2);
      if (_swV0.y < minY) minY = _swV0.y;
    };
    checkLeg(L.leftHipPivot, L.leftKneePivot, L.leftAnklePivot, ag.legLenL);
    checkLeg(L.rightHipPivot, L.rightKneePivot, L.rightAnklePivot, ag.legLenR);

    // Check both hands
    const checkArm = (shP: THREE.Group, elbP: THREE.Group, armLen: number) => {
      _swV0.copy(shP.position).applyQuaternion(_swSpineQ).add(_swSpinePos);
      _swLimbQ.setFromEuler(_swEuler.set(shP.rotation.x, shP.rotation.y, shP.rotation.z)).premultiply(_swSpineQ);
      _swV1.set(0, -0.292 * armLen, 0).applyQuaternion(_swLimbQ).add(_swV0);
      _swJointQ.setFromEuler(_swEuler.set(elbP.rotation.x, elbP.rotation.y, elbP.rotation.z)).premultiply(_swLimbQ);
      _swV2.set(0, -0.29 * armLen - 0.065, 0.01).applyQuaternion(_swJointQ).add(_swV1);
      if (_swV2.y < minY) minY = _swV2.y;
    };
    checkArm(L.leftShoulderPivot, L.leftElbowPivot, ag.walkerArmLenL);
    checkArm(L.rightShoulderPivot, L.rightElbowPivot, ag.walkerArmLenR);

    const crawlGroundY = Math.max(0.24, -minY);
    finalPelvisY = THREE.MathUtils.lerp(standGroundY, crawlGroundY, c01);
  }

  L.pelvisPivot.position.set(0, finalPelvisY, 0);
  L.contactShadow.scale.set(
    THREE.MathUtils.lerp(0.88, 1.35, c01),
    THREE.MathUtils.lerp(0.88, 1.55, c01),
    1,
  );
  L.contactShadow.position.set(0, 0.003, THREE.MathUtils.lerp(0, 0.25, c01));

  ag.root.position.set(ag.x, ag.y, ag.z);
  ag.root.rotation.set(0, ag.yaw, 0);
}

/**
 * Animates spring-damped ragdoll collapse directly ONTO the floor plane (y = 0) with zero hovering.
 * Killing-shot impulse slides the body as it drops; 8 independent damped springs flop limbs,
 * torso twist, head snap, and flowing coat panels into a natural grounded rest pose.
 */
function animateDyingZombie(
  ag: ProceduralZombieAgent,
  dt: number,
  rand: () => number,
  clampInside: (x: number, z: number) => { x: number; z: number },
  activeSettlingCount: number,
) {
  const L = ag.limbs;

  if (!ag.ragInit) {
    ag.ragInit = true;
    const str = Math.max(0.35, ag.ragImpStr);
    ag.ragSlideVx = ag.ragImpX * (1.5 + str * 1.65);
    ag.ragSlideVz = ag.ragImpZ * (1.5 + str * 1.65);
    // Channels: 0/2 hip swing, 1/3 knee fold, 4/5 arm splay, 6 spine twist, 7 head snap
    // Muse gore pass: amplitudes widened a bit; initial velocities up a bit.
    ag.ragTgt[0] = (rand() - 0.5) * 0.92;
    ag.ragTgt[1] = 0.18 + rand() * 1.05;
    ag.ragTgt[2] = (rand() - 0.5) * 0.92;
    ag.ragTgt[3] = 0.16 + rand() * 1.05;
    ag.ragTgt[4] = (0.35 + rand() * 1.1) * (rand() < 0.5 ? -1 : 1);
    ag.ragTgt[5] = (0.35 + rand() * 1.1) * (rand() < 0.5 ? -1 : 1);
    ag.ragTgt[6] = (rand() - 0.5) * 0.95;
    ag.ragTgt[7] = (rand() - 0.5) * 0.95;
    for (let c = 0; c < 8; c++) {
      ag.ragVel[c] = (rand() - 0.5) * (2.4 + str * 3.3);
      ag.ragCur[c] = 0;
    }
    if (ag.buckle01 > 0.15 && !ag.isShadowWalker) {
      // Collapse begins through already-buckled knees
      ag.ragCur[0] = -0.72 * ag.buckle01;
      ag.ragCur[1] = 1.45 * ag.buckle01;
      ag.ragCur[2] = 0.45 * ag.buckle01;
      ag.ragCur[3] = 1.25 * ag.buckle01;
    }
    // HIT-LOCATION FIDELITY: the body folds from where the bullet landed —
    // the struck channel gets the violent initial velocity, not a uniform flop.
    if (ag.hitZone === 'head') {
      // Violent head snap along the shot (head stays ON — decapitation is the
      // rare point-blank exception handled at death, not here)
      ag.ragVel[7] += (ag.hitFromFront ? 1 : -1) * (2.4 + str * 1.6);
      ag.ragVel[6] += (rand() - 0.5) * 1.2;
    } else if (ag.hitZone === 'chest') {
      ag.ragVel[6] += (rand() < 0.5 ? -1 : 1) * (1.4 + str * 0.7);
      ag.ragVel[4] += (rand() - 0.5) * 1.4;
      ag.ragVel[5] += (rand() - 0.5) * 1.4;
    } else if (ag.hitZone === 'limb') {
      // Shot through the legs: the legs buckle first, the fall trips forward
      ag.ragVel[0] += (rand() - 0.5) * 2.2;
      ag.ragVel[1] += 1.6 + rand() * 1.2;
      ag.ragVel[2] += (rand() - 0.5) * 2.2;
      ag.ragVel[3] += 1.6 + rand() * 1.2;
    }
    if (activeSettlingCount >= 10) {
      ag.ragT = 2.6;
      for (let c = 0; c < 8; c++) ag.ragCur[c] = ag.ragTgt[c];
    }
  }

  ag.deathProgress = Math.min(1, ag.deathProgress + dt / 0.54);
  const u = ag.deathProgress;

  // Gravity-accelerated fall curve with subtle damped settle at impact
  let fall01: number;
  if (u < 0.82) {
    const t = u / 0.82;
    fall01 = t * t;
  } else {
    const t = (u - 0.82) / 0.18;
    fall01 = 1.0 - Math.sin(t * Math.PI) * 0.032 * (1 - t);
  }

  // Integrate lethal impulse slide across floor with viscous friction.
  // SPECIFIC COLLISION: the clamp wrapper resolves against real geometry
  // (crates/walls/railings) and flags ragCollided — a body that strikes a
  // surface stops/deflects against THAT surface and picks up tumble instead
  // of ghosting through or generic-falling.
  ag.ragCollided = false;
  if (!ag.ragSettled && (Math.abs(ag.ragSlideVx) > 0.02 || Math.abs(ag.ragSlideVz) > 0.02)) {
    const clamped = clampInside(ag.x + ag.ragSlideVx * dt, ag.z + ag.ragSlideVz * dt);
    ag.x = clamped.x;
    ag.z = clamped.z;
    if (ag.ragCollided) {
      ag.ragSlideVx *= 0.3;
      ag.ragSlideVz *= 0.3;
      ag.ragTumbleZ += (rand() - 0.5) * 0.55;
      ag.ragVel[6] += (rand() - 0.5) * 1.6;
    }
    const damp = Math.exp((u < 0.85 ? -2.8 : -6.2) * dt);
    ag.ragSlideVx *= damp;
    ag.ragSlideVz *= damp;
  }

  // Start spring integration during the second half of the fall so limbs visibly flail on impact!
  // Muse gore pass: damping 6.2 -> 5.0 (floppier, longer flop), settle 1.85 -> 2.3 s.
  if (u >= 0.45 && !ag.ragSettled) {
    ag.ragT += dt;
    const stiff = 26;
    const dampC = 5.0;
    for (let c = 0; c < 8; c++) {
      const acc = (ag.ragTgt[c] - ag.ragCur[c]) * stiff - ag.ragVel[c] * dampC;
      ag.ragVel[c] += acc * dt;
      ag.ragCur[c] += ag.ragVel[c] * dt;
    }
    if (ag.ragT > 2.3) ag.ragSettled = true;
  }

  const targetPitch = ag.fallDir * (Math.PI * 0.5);
  const startPitch = ag.isShadowWalker ? ag.walkerKillPitch : 0;
  const curPitch = THREE.MathUtils.lerp(startPitch, targetPitch, fall01);
  const cosP = Math.max(0, Math.cos(curPitch));

  const bounce =
    u >= 0.82 && !ag.ragSettled
      ? Math.abs(Math.exp(-3.2 * Math.max(0, ag.ragT - 0.25)) * Math.sin(ag.ragT * 17) * 0.032)
      : 0;
  const avgLegLen = (ag.legLenL + ag.legLenR) * 0.5;
  const pelvisY = CORPSE_REST_Y + (STAND_HIP_Y * avgLegLen - CORPSE_REST_Y) * cosP + bounce;
  const pelvisZShift = ag.fallDir * 0.16 * Math.sin(Math.abs(curPitch));

  L.pelvisPivot.position.set(0, pelvisY, pelvisZShift);
  L.pelvisPivot.rotation.set(curPitch, ag.ragCur[6] * 0.28, ag.fallRoll * 0.24 * fall01);

  L.spinePivot.rotation.set(
    THREE.MathUtils.lerp(ag.hunchBase, 0.04, fall01),
    ag.ragCur[6] * 0.65,
    ag.fallRoll * 0.12 * fall01,
  );
  // A blown-off head is ballistic in the update loop — the corpse pose must
  // not keep posing it (it is no longer parented to the spine).
  if (!ag.headDetached) {
    L.headPivot.rotation.set(
      THREE.MathUtils.lerp(0.08, 0.12 + ag.ragCur[7] * 0.42, fall01),
      ag.fallRoll * 0.42 * fall01 + ag.ragCur[7] * 0.65,
      ag.ragCur[7] * 0.35,
    );
  }

  // Spring-damped leg sprawl
  L.leftHipPivot.rotation.set(ag.ragCur[0] * 0.65, 0, (-0.12 - Math.abs(ag.fallRoll) * 0.09) * fall01);
  L.leftKneePivot.rotation.set(Math.max(0.05, 0.14 * fall01 + ag.ragCur[1] * 0.72), 0, 0);
  const flatAnkle = ag.fallDir > 0 ? 1.48 : 0.0;
  L.leftAnklePivot.rotation.set(flatAnkle * fall01, 0, 0);

  L.rightHipPivot.rotation.set(ag.ragCur[2] * 0.65, 0, (0.14 + Math.abs(ag.fallRoll) * 0.09) * fall01);
  L.rightKneePivot.rotation.set(Math.max(0.05, 0.18 * fall01 + ag.ragCur[3] * 0.72), 0, 0);
  L.rightAnklePivot.rotation.set(flatAnkle * fall01, 0, 0);

  // Spring-damped arms & elbows flopping naturally across the floor
  L.leftShoulderPivot.rotation.set(
    ag.ragCur[4] * 0.48,
    0,
    (-0.56 - ag.fallRoll * 0.22) * fall01 + ag.ragCur[4] * 0.62,
  );
  L.leftElbowPivot.rotation.set(
    -0.24 - Math.abs(ag.ragCur[4]) * 0.45,
    0,
    (0.18 + Math.abs(ag.fallRoll) * 0.16) * fall01,
  );
  L.rightShoulderPivot.rotation.set(
    ag.ragCur[5] * 0.48,
    0,
    (0.60 + ag.fallRoll * 0.22) * fall01 + ag.ragCur[5] * 0.62,
  );
  L.rightElbowPivot.rotation.set(
    -0.24 - Math.abs(ag.ragCur[5]) * 0.45,
    0,
    (-0.16 - Math.abs(ag.fallRoll) * 0.16) * fall01,
  );

  // Flowing clothes billow violently during fall then drape flat over the floor on settle!
  const midBillow = Math.sin(Math.min(1, u) * Math.PI) * 0.95;
  const drapeSign = ag.fallDir > 0 ? 1 : -1;
  L.coatBackPivot.rotation.set(-0.25 - midBillow * 0.85 + drapeSign * 0.18 * fall01, 0, ag.ragCur[6] * 0.35);
  L.coatLeftPivot.rotation.set(-0.15 * fall01, 0, -0.34 * fall01 - midBillow * 0.65);
  L.coatRightPivot.rotation.set(-0.15 * fall01, 0, 0.34 * fall01 + midBillow * 0.65);
  L.coatFrontLeftPivot.rotation.set(-0.18 * fall01 - midBillow * 0.45, 0, -0.26 * fall01);
  L.coatFrontRightPivot.rotation.set(-0.18 * fall01 - midBillow * 0.45, 0, 0.26 * fall01);
  L.scarfPivot.rotation.set(-0.45 - midBillow * 1.1 + drapeSign * 0.25 * fall01, ag.ragCur[7] * 0.4, ag.ragCur[6] * 0.5);

  // Growing persistent wet glossy dark maroon blood pool flush on floor under torso
  // Shadow Walker death law: NO blood pool until after revert + beat!
  const poolAllowed = !ag.isShadowWalker || ag.walkerDeathSplatterDone;
  if (poolAllowed && u > 0.38 && ag.bloodPoolTarget > 0.02) {
    L.bloodPool.visible = true;
    L.bloodPool.position.set(0, 0.006, ag.fallDir * 0.42 * ag.bodyScale);
    const rate = ag.isShadowWalker ? 3.2 : 1.45;
    ag.bloodPoolRadius = THREE.MathUtils.lerp(
      ag.bloodPoolRadius,
      ag.bloodPoolTarget * (u >= 1 ? 1.28 : 0.88),
      1 - Math.exp(-rate * dt),
    );
    L.bloodPool.scale.setScalar(ag.bloodPoolRadius);
  }

  L.contactShadow.position.set(0, 0.003, ag.fallDir * 0.35 * ag.bodyScale);
  L.contactShadow.scale.set(1.15, 1.9, 1);

  ag.root.position.set(ag.x, ag.y, ag.z);
  // Tumble roll: earned from wall strikes + edge drops (set by the update loop)
  ag.root.rotation.set(0, ag.yaw, THREE.MathUtils.clamp(ag.ragTumbleZ, -1.1, 1.1) * fall01);
}

/**
 * Knockdown pose for a LIVING zombie bowled over by a flying body: a fast
 * fall to the floor plane (same math family as the death fall), a beat on
 * the ground, then a rise back to the living pose as knockdownT runs out.
 * Applied AFTER animateLivingZombie each frame while knockdownT > 0.
 */
function poseZombieKnockdown(ag: ProceduralZombieAgent) {
  const L = ag.limbs;
  const total = Math.max(0.2, ag.knockdownMax);
  const elapsedKd = total - ag.knockdownT;
  const smooth = (t: number) => {
    const c = THREE.MathUtils.clamp(t, 0, 1);
    return c * c * (3 - 2 * c);
  };
  const fall01 = smooth(elapsedKd / 0.22);
  const rise01 = ag.knockdownT < 0.55 ? smooth(ag.knockdownT / 0.55) : 1;
  const down01 = fall01 * rise01;
  if (down01 <= 0.001) return;

  const lift = THREE.MathUtils.clamp(ag.bashLift01, 0, 1) * down01;
  const pitch = ag.knockdownDir * (Math.PI * 0.5 - 0.42 * lift) * down01;
  const cosP = Math.max(0, Math.cos(pitch));
  const avgLegLen = (ag.legLenL + ag.legLenR) * 0.5;
  L.pelvisPivot.position.set(
    0,
    CORPSE_REST_Y + (STAND_HIP_Y * avgLegLen - CORPSE_REST_Y) * cosP,
    ag.knockdownDir * 0.16 * Math.sin(Math.abs(pitch)),
  );
  L.pelvisPivot.rotation.set(pitch, 0, ag.knockdownRoll * down01 * (1 - lift * 0.85));
  L.spinePivot.rotation.x *= 1 - down01 * 0.7;
  L.headPivot.rotation.set(
    0.32 * down01 * (1 - lift) - 0.14 * lift,
    0,
    ag.knockdownRoll * 0.45 * down01 * (1 - lift),
  );
  L.leftHipPivot.rotation.x = 0.45 * down01;
  L.leftKneePivot.rotation.x = 0.55 * down01;
  L.rightHipPivot.rotation.x = -0.3 * down01;
  L.rightKneePivot.rotation.x = 0.7 * down01;
  L.leftShoulderPivot.rotation.z = (-0.56 - 0.4) * down01 + L.leftShoulderPivot.rotation.z * (1 - down01);
  L.rightShoulderPivot.rotation.z = (0.6 + 0.4) * down01 + L.rightShoulderPivot.rotation.z * (1 - down01);
}

/** Living knee-buckle pose under gunfire: knees fold toward floor & torso hunches,
 *  leaving the agent able to recover if gunfire pauses or crumple straight down on death. */
function poseZombieBuckle(ag: ProceduralZombieAgent) {
  const b = THREE.MathUtils.clamp(ag.buckle01, 0, 1);
  if (b <= 0.01) return;
  const L = ag.limbs;
  const s = ag.buckleSide;
  L.pelvisPivot.position.y -= 0.36 * b * ag.bodyScale;
  L.spinePivot.rotation.x += 0.36 * b;
  L.spinePivot.rotation.z += s * 0.14 * b;
  L.headPivot.rotation.x += 0.16 * b;
  if (s < 0) {
    L.leftHipPivot.rotation.x = THREE.MathUtils.lerp(L.leftHipPivot.rotation.x, -0.86, b);
    L.leftKneePivot.rotation.x = THREE.MathUtils.lerp(L.leftKneePivot.rotation.x, 1.54, b);
    L.rightHipPivot.rotation.x = THREE.MathUtils.lerp(L.rightHipPivot.rotation.x, 0.52, b);
    L.rightKneePivot.rotation.x = THREE.MathUtils.lerp(L.rightKneePivot.rotation.x, 1.24, b);
  } else {
    L.rightHipPivot.rotation.x = THREE.MathUtils.lerp(L.rightHipPivot.rotation.x, -0.86, b);
    L.rightKneePivot.rotation.x = THREE.MathUtils.lerp(L.rightKneePivot.rotation.x, 1.54, b);
    L.leftHipPivot.rotation.x = THREE.MathUtils.lerp(L.leftHipPivot.rotation.x, 0.52, b);
    L.leftKneePivot.rotation.x = THREE.MathUtils.lerp(L.leftKneePivot.rotation.x, 1.24, b);
  }
  L.leftShoulderPivot.rotation.x -= 0.45 * b;
  L.rightShoulderPivot.rotation.x -= 0.35 * b;
}

/** Execution victim pose layer: driven struggles (clawing wrists, scrabbling legs) that fade to
 *  limpness over the choke, progressive head snaps under stabs/punches, and Shadow Walker spin. */
function poseZombieExecution(ag: ProceduralZombieAgent, dt: number) {
  const L = ag.limbs;
  const t = ag.execTime;
  const stg = THREE.MathUtils.clamp(ag.execStruggle01, 0, 1);
  const limp = 1 - stg;
  const pulse = THREE.MathUtils.clamp(ag.execImpact01, 0, 1);

  if (ag.isShadowWalker) {
    ag.walkerHeadYaw += dt * ag.walkerHeadSpinRate * 3.4;
  }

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
      L.pelvisPivot.position.y = STAND_HIP_Y + ag.execLiftY * 0.22;
      L.leftHipPivot.rotation.x = -0.35 + kickA;
      L.leftKneePivot.rotation.x = 0.55 + Math.abs(kickA) * 0.6;
      L.rightHipPivot.rotation.x = -0.25 + kickB;
      L.rightKneePivot.rotation.x = 0.65 + Math.abs(kickB) * 0.5;
    } else if (ag.execMode === 'choke_drive') {
      L.pelvisPivot.position.y = STAND_HIP_Y * 0.56 - 0.14 * limp;
      L.leftHipPivot.rotation.x = -0.82;
      L.leftKneePivot.rotation.x = 1.52;
      L.rightHipPivot.rotation.x = 0.42;
      L.rightKneePivot.rotation.x = 1.38;
    } else {
      L.pelvisPivot.position.y = STAND_HIP_Y - 0.08 * limp;
      L.leftHipPivot.rotation.x = kickA * 0.45;
      L.leftKneePivot.rotation.x = 0.28 + Math.abs(kickA) * 0.35;
      L.rightHipPivot.rotation.x = kickB * 0.45;
      L.rightKneePivot.rotation.x = 0.24 + Math.abs(kickB) * 0.35;
    }
    const twist =
      ag.execMode === 'choke_twist' ? Math.sin(t * 14) * 0.48 * (0.4 + 0.6 * stg) : claw * 0.4;
    L.spinePivot.rotation.set(-0.20 * stg + 0.26 * limp, twist, Math.sin(t * 17) * 0.12 * stg);
    L.headPivot.rotation.set(
      -0.28 * stg + 0.42 * limp + Math.sin(t * 19) * 0.10 * stg,
      ag.isShadowWalker ? ag.walkerHeadYaw : Math.cos(t * 11) * 0.16 * stg,
      Math.sin(t * 15) * 0.14 * stg,
    );
    // Arms claw desperately upward at player's choking hands then drop slack
    L.leftShoulderPivot.rotation.set(-1.32 * stg + 0.25 * limp + claw, 0.25 * stg, 0.42 * stg);
    L.leftElbowPivot.rotation.x = -1.45 * stg - 0.25 * limp;
    L.rightShoulderPivot.rotation.set(-1.26 * stg + 0.25 * limp - claw, -0.25 * stg, -0.42 * stg);
    L.rightElbowPivot.rotation.x = -1.40 * stg - 0.25 * limp;
  } else if (ag.execMode === 'knife_flurry' || ag.execMode === 'punch_flurry') {
    L.pelvisPivot.position.y = STAND_HIP_Y * (ag.execMode === 'knife_flurry' ? 0.56 : 0.88);
    L.leftHipPivot.rotation.x = ag.execMode === 'knife_flurry' ? -0.82 : -0.18;
    L.leftKneePivot.rotation.x = ag.execMode === 'knife_flurry' ? 1.50 : 0.42;
    L.rightHipPivot.rotation.x = ag.execMode === 'knife_flurry' ? 0.42 : 0.18;
    L.rightKneePivot.rotation.x = ag.execMode === 'knife_flurry' ? 1.38 : 0.36;
    const headDmg = THREE.MathUtils.clamp(ag.execHeadDmg01, 0, 1);
    L.spinePivot.rotation.set(0.28 + pulse * 0.22, Math.sin(t * 18) * 0.14 * pulse, (randCheck(t) - 0.5) * 0.16 * pulse);
    L.headPivot.rotation.set(
      -0.38 * pulse + 0.28 * headDmg,
      ag.isShadowWalker ? ag.walkerHeadYaw : Math.sin(t * 23) * 0.24 * pulse,
      Math.cos(t * 19) * 0.20 * pulse,
    );
    L.leftShoulderPivot.rotation.set(-0.78 + Math.sin(t * 22) * 0.25 * stg, 0.18, 0.25);
    L.rightShoulderPivot.rotation.set(-0.72 - Math.cos(t * 22) * 0.25 * stg, -0.18, -0.25);
  } else {
    // 'grab' hold: braced upright, stunned, arms fluttering
    L.pelvisPivot.position.y = STAND_HIP_Y * 0.94;
    L.spinePivot.rotation.set(0.14, 0, Math.sin(t * 14) * 0.08 * stg);
    L.headPivot.rotation.set(0.12, ag.isShadowWalker ? ag.walkerHeadYaw : 0, Math.sin(t * 12) * 0.08 * stg);
    L.leftShoulderPivot.rotation.set(-0.92 + Math.sin(t * 18) * 0.18 * stg, 0.22, 0.28);
    L.rightShoulderPivot.rotation.set(-0.88 + Math.cos(t * 18) * 0.18 * stg, -0.22, -0.28);
  }
}

function randCheck(t: number): number {
  return 0.5 + 0.5 * Math.sin(t * 47.3);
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

  const goreDecals = createPersistentGoreDecals(root, collisionWorld, sampleFloorY, rand);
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

  // Muse gore pass: proximity blood scaling — the closer the shooter, the
  // more droplets and the bigger they read. Full boost at <= 1.5 m, tapering
  // to none past 7.5 m. "A little more up close", exaggerated a bit.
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
      const d = droplets[dropletCursor];
      dropletCursor = (dropletCursor + 1) % droplets.length;
      d.active = true;
      d.life = 0;
      // Two realistic populations: fine mist (many small fast puffs) + heavy arcing drops
      const isFineMist = rand() < mistShare;
      d.maxLife = isFineMist ? 0.18 + rand() * 0.16 : 0.34 + rand() * 0.28;
      d.mesh.position.set(
        wx + (rand() - 0.5) * 0.20,
        wy + (rand() - 0.5) * 0.24,
        wz + (rand() - 0.5) * 0.20,
      );
      const spd = isFineMist ? 1.5 + rand() * 2.2 : 3.2 + rand() * 3.8;
      d.vx = dirX * spd + (rand() - 0.5) * (isFineMist ? 2.2 : 1.15) * spreadMul;
      d.vy = (isFineMist ? 0.30 : 0.45) + rand() * (isFineMist ? 1.35 : 1.65);
      d.vz = dirZ * spd + (rand() - 0.5) * (isFineMist ? 2.2 : 1.15) * spreadMul;
      const zs = (isFineMist ? 0.18 + rand() * 0.18 : 0.44 + rand() * 0.44) * sizeMul;
      d.mesh.scale.set(zs * 0.62, zs * 0.62, zs * (isFineMist ? 1.2 : 2.5));
      d.mesh.lookAt(
        d.mesh.position.x + d.vx,
        d.mesh.position.y + d.vy,
        d.mesh.position.z + d.vz,
      );
      d.mesh.visible = true;
    }
  }

  const goreChunkMat = new THREE.MeshStandardMaterial({
    color: 0x45080a,
    roughness: 0.24,
    metalness: 0.08,
  });
  const severedArmGeo = new THREE.CylinderGeometry(0.042, 0.032, 0.32, 8);
  const severedLegGeo = new THREE.CylinderGeometry(0.058, 0.044, 0.44, 8);
  const severedLimbPool: Array<{
    mesh: THREE.Mesh;
    vx: number;
    vy: number;
    vz: number;
    rx: number;
    rz: number;
    floorY: number;
    settleT: number;
    active: boolean;
  }> = [];
  for (let i = 0; i < 20; i++) {
    const mesh = new THREE.Mesh(i % 2 === 0 ? severedArmGeo : severedLegGeo, goreChunkMat);
    mesh.castShadow = true;
    mesh.visible = false;
    bloodPoolGroup.add(mesh);
    severedLimbPool.push({
      mesh,
      vx: 0,
      vy: 0,
      vz: 0,
      rx: 0,
      rz: 0,
      floorY: 0,
      settleT: 0,
      active: false,
    });
  }
  let severedLimbCursor = 0;
  function launchSeveredLimb(
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirZ: number,
    impStr: number,
    floorY: number,
    isLeg: boolean,
  ) {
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
    c.settleT = 0;
    c.active = true;
    c.mesh.visible = true;
  }

  function trySeverZombieLimb(
    ag: ProceduralZombieAgent,
    preferredMask: number,
    dirX: number,
    dirZ: number,
    impStr: number,
    shooterPos?: THREE.Vector3,
  ): boolean {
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
    if (bit === 1) ag.limbs.leftElbowPivot.visible = false;
    else if (bit === 2) ag.limbs.rightElbowPivot.visible = false;
    else if (bit === 4) ag.limbs.leftKneePivot.visible = false;
    else ag.limbs.rightKneePivot.visible = false;

    const sideOff = sideSign * 0.22 * ag.bodyScale;
    const sx = ag.x + Math.cos(ag.yaw) * sideOff;
    const sz = ag.z - Math.sin(ag.yaw) * sideOff;
    const fallFactor = ag.dying ? Math.max(0.22, 1 - ag.deathProgress * 0.85) : 1;
    const sy = ag.y + (isLeg ? 0.56 : 1.08) * ag.bodyScale * fallFactor;
    const floorHere = sampleFloorY(sx, sy, sz);
    launchSeveredLimb(sx, sy, sz, dirX, dirZ, impStr, floorHere, isLeg);
    const proxN = bloodProximity(shooterPos, sx, sz);
    spawnBloodBurst(sx, sy, sz, Math.round(18 * proxN.countMul), shooterPos, proxN.sizeMul);
    return true;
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
      // A detached head was re-parented to the system root — take it too
      if (dead.headDetached) root.remove(dead.limbs.headPivot);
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
    const isShadowWalker = Boolean(opts?.isShadowWalker);
    const isJuggernaut = isShadowWalker ? false : Boolean(opts?.isJuggernaut);
    const hp = opts?.hp ?? (isJuggernaut ? 1150 : isShadowWalker ? 95 : 80);
    const isSprinter = isJuggernaut || isShadowWalker ? false : (opts?.isSprinter ?? false);
    const yaw = opts?.facingYaw ?? rand() * Math.PI * 2;

    const agentRoot = new THREE.Group();
    agentRoot.name = isShadowWalker
      ? `ShadowWalker_${id}`
      : isJuggernaut
        ? `JuggernautZombie_${id}`
        : `ProceduralZombie_${id}`;
    agentRoot.position.set(x, y, z);
    agentRoot.rotation.set(0, yaw, 0);

    const variantIndex = isJuggernaut ? 3 : (id - 1) % assets.variantCount;
    const limbs = buildZombieVisualRig(
      assets,
      rand,
      castShadow,
      isSprinter || isShadowWalker,
      variantIndex,
      isShadowWalker,
    );
    const bodyScale = isJuggernaut
      ? 1.72
      : isShadowWalker
        ? 1.03 + rand() * 0.09
        : 0.94 + rand() * 0.13;
    // Juggernaut freakazoid: towering broad-shouldered hulk built from the exact existing zombie rig
    if (isJuggernaut) {
      limbs.rig.scale.set(bodyScale * 1.24, bodyScale * 1.04, bodyScale * 1.20);
      limbs.contactShadow.scale.setScalar(1.95);
    } else if (isShadowWalker) {
      limbs.rig.scale.set(bodyScale * 0.96, bodyScale * 1.04, bodyScale * 0.96);
    } else if (isSprinter) {
      limbs.rig.scale.set(bodyScale * 0.90, bodyScale * 1.03, bodyScale * 0.92);
    } else {
      limbs.rig.scale.setScalar(bodyScale);
    }

    // FREAKISH PASS (Lotty, Nov 30, 2026): zombies read too blocky/clean —
    // make them SKINNY and MISSHAPEN on the existing rig. Starved thin limbs
    // stretched too long, asymmetric leg/arm lengths, a pinched starved
    // torso, one shoulder dropped lower than its pair, a constant twisted
    // spine and a heavier dead-weight head loll.
    let legLenL = 1;
    let legLenR = 1;
    let lollMul = 1;
    let spineTwist = 0;
    let walkerArmLenL = 1;
    let walkerArmLenR = 1;
    if (isShadowWalker && limbs.walker) {
      const thinLeg = 0.55 + rand() * 0.10;
      legLenL = 1.14 + rand() * 0.10;
      legLenR = legLenL + (rand() - 0.5) * 0.08;
      const thinArm = 0.50 + rand() * 0.10;
      walkerArmLenL = 1.24 + rand() * 0.12;
      walkerArmLenR = walkerArmLenL + (rand() - 0.5) * 0.10;
      limbs.leftHipPivot.scale.set(thinLeg, legLenL, thinLeg);
      limbs.rightHipPivot.scale.set(thinLeg, legLenR, thinLeg);

      // Stretch arm meshes & elbow/hand pivot offsets directly so articulated fingers keep crisp 1:1 scale
      const wd = limbs.walker;
      wd.leftUpperArmMesh.scale.set(thinArm, walkerArmLenL, thinArm);
      wd.leftUpperArmMesh.position.y = -0.148 * walkerArmLenL;
      limbs.leftElbowPivot.position.y = -0.292 * walkerArmLenL;
      wd.leftForearmMesh.scale.set(thinArm * 0.90, walkerArmLenL, thinArm * 0.90);
      wd.leftForearmMesh.position.y = -0.132 * walkerArmLenL;
      wd.leftHand.handPivot.position.set(0, -0.318 * walkerArmLenL, 0.014);

      wd.rightUpperArmMesh.scale.set(thinArm, walkerArmLenR, thinArm);
      wd.rightUpperArmMesh.position.y = -0.148 * walkerArmLenR;
      limbs.rightElbowPivot.position.y = -0.292 * walkerArmLenR;
      wd.rightForearmMesh.scale.set(thinArm * 0.90, walkerArmLenR, thinArm * 0.90);
      wd.rightForearmMesh.position.y = -0.132 * walkerArmLenR;
      wd.rightHand.handPivot.position.set(0, -0.318 * walkerArmLenR, 0.014);

      // Pinched starved ribcage + asymmetric dropped shoulder + wet-rope spine twist
      const torsoThinX = 0.72 + rand() * 0.06;
      const torsoThinZ = 0.78 + rand() * 0.08;
      limbs.spinePivot.scale.set(torsoThinX, 1.0, torsoThinZ);
      const dropLeft = rand() < 0.5;
      const dropPivot = dropLeft ? limbs.leftShoulderPivot : limbs.rightShoulderPivot;
      const highPivot = dropLeft ? limbs.rightShoulderPivot : limbs.leftShoulderPivot;
      const dropAmt = 0.02 + rand() * 0.03;
      dropPivot.position.y -= dropAmt;
      dropPivot.position.z += 0.014;
      highPivot.position.y += 0.012;
      wd.collarMesh.rotation.z = (dropLeft ? -1 : 1) * 0.14;

      lollMul = 1.65 + rand() * 0.10;
      spineTwist = (rand() < 0.5 ? -1 : 1) * (0.14 + rand() * 0.03);
    } else if (!isJuggernaut) {
      const thinLeg = 0.66 + rand() * 0.14;
      legLenL = 1.05 + rand() * 0.09;
      legLenR = legLenL + (rand() - 0.5) * 0.07;
      const thinArm = 0.62 + rand() * 0.14;
      const armLenL = 1.1 + rand() * 0.12;
      const armLenR = armLenL + (rand() - 0.5) * 0.08;
      limbs.leftHipPivot.scale.set(thinLeg, legLenL, thinLeg);
      limbs.rightHipPivot.scale.set(thinLeg, legLenR, thinLeg);
      limbs.leftShoulderPivot.scale.set(thinArm, armLenL, thinArm);
      limbs.rightShoulderPivot.scale.set(thinArm, armLenR, thinArm);
      const torsoThinX = 0.82 + rand() * 0.08;
      const torsoThinZ = 0.86 + rand() * 0.08;
      limbs.spinePivot.scale.set(torsoThinX, 1, torsoThinZ);
      if (rand() < 0.8) {
        const dropSide = rand() < 0.5 ? limbs.leftShoulderPivot : limbs.rightShoulderPivot;
        dropSide.position.y -= 0.02 + rand() * 0.03;
      }
      lollMul = 1.25 + rand() * 0.45;
      spineTwist = (rand() - 0.5) * 0.28;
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

    const walkerStanceLock = isShadowWalker ? (opts?.walkerStance ?? null) : null;
    const walkerStartCrawl = walkerStanceLock === 'crawl';

    const ag: ProceduralZombieAgent = {
      id,
      key,
      faceId: isShadowWalker ? 'shadow_walker' : isJuggernaut ? 'juggernaut' : 'procedural',
      fabricId: isShadowWalker ? 'shadow_walker' : isJuggernaut ? 'juggernaut' : 'street',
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
      isCrawler: walkerStartCrawl,
      isJuggernaut,
      isShadowWalker,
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
      stompStepAccum: 0,
      gaitPhase: rand() * Math.PI * 2,
      gaitRate: isJuggernaut ? 0.88 : isShadowWalker ? 1.0 : 0.92 + rand() * 0.18,
      limpSide: rand() < 0.5 ? -1 : 1,
      hunchBase: isJuggernaut ? 0.36 : isShadowWalker ? 0.46 + rand() * 0.10 : 0.3 + rand() * 0.16,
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
      velX: 0,
      velZ: 0,
      speedNow: 0,
      spurtTimer: 0,
      spurtCooldown: 2 + rand() * 5,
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
      ragCollided: false,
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
      bloodPoolRadius: 0.08,
      bloodPoolTarget: isShadowWalker ? 0.60 + rand() * 0.22 : 0.64 + rand() * 0.30,
      legLenL,
      legLenR,
      lollMul,
      spineTwist,
      walkerStanceLock,
      walkerHeadYaw: (rand() - 0.5) * 0.6,
      walkerHeadSpinRate: (rand() < 0.5 ? -1 : 1) * (0.50 + rand() * 0.10),
      walkerHeadLollBase: (rand() < 0.5 ? -1 : 1) * (0.34 + rand() * 0.18),
      walkerArmLenL,
      walkerArmLenR,
      walkerCrawl01: walkerStartCrawl ? 1 : 0,
      walkerCrawlMode: walkerStartCrawl,
      walkerCrawlTimer: 1.8 + rand() * 2.4,
      walkerKillPitch: 0,
      walkerReverted: false,
      walkerDeathSplatterDone: false,
      walkerBloodDripTimer: 0,
      guardT: 0,
      guard01: 0,
      grabWitnessT: 0,
      grabWitnessCount: 0,
      walkerComboIdx: Math.floor(rand() * 4),
      walkerLastCombo: -1,
      walkerMaulActive: false,
      walkerMaulPhase: 'overpower',
      walkerMaulTime: 0,
      walkerMaulVariant: 0,
      walkerMaulBeat01: 0,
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
    if (isShadowWalker) {
      animateLivingShadowWalker(ag, 0.001, 0);
    } else {
      animateLivingZombie(ag, 0.001, 0);
    }
    updateAgentRayBox(ag);

    agents.push(ag);
    agentsByKey.set(key, ag);
    pruneExcessCorpses();
    return ag;
  };

  function updateAgentRayBox(ag: ProceduralZombieAgent) {
    const halfW = (ag.isJuggernaut ? 0.50 : ag.isShadowWalker ? 0.34 : 0.36) * ag.bodyScale;
    const standH = ag.isJuggernaut ? 1.84 : 1.78;
    const h =
      (ag.isShadowWalker ? (ag.walkerCrawl01 > 0.5 ? 0.95 : 1.78) : standH) * ag.bodyScale;
    ag.rayBox.min.set(ag.x - halfW, ag.y, ag.z - halfW);
    ag.rayBox.max.set(ag.x + halfW, ag.y + h, ag.z + halfW);
  }

  const _atkPosScratch = new THREE.Vector3();

  const update = (dt: number, elapsed: number, playerCtx?: ZombiePlayerContext) => {
    const px = playerCtx?.pos.x ?? 0;
    const py = playerCtx?.pos.y ?? 0;
    const pz = playerCtx?.pos.z ?? 0;
    const warMode = playerCtx?.warMode ?? 'team_up_player';
    const hostileTargets = warMode === 'three_way_war' ? playerCtx?.hostileTargets : undefined;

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

    // 1a. Update pooled severed limb chunks (C4 debris-chunk physics)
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
      const floorHere = sampleFloorY(p.x, p.y, p.z);
      c.floorY = floorHere;
      c.vy -= 12.5 * dt;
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

    // 1b. CROSS-SYSTEM BODY COLLISION CHAIN: flying SHOOTER corpses fed in
    // by the engine bowl LIVING zombies down — identical values to the
    // same-system chain. The victim GETS BACK UP: knockdown is not death.
    // The juggernaut is boss-class and is never bowled by a corpse.
    const foreignCorpses = playerCtx?.foreignCorpses;
    if (foreignCorpses && foreignCorpses.length > 0) {
      for (let c = 0; c < foreignCorpses.length; c++) {
        const fc = foreignCorpses[c];
        const spd = Math.hypot(fc.vx, fc.vz);
        if (spd <= 2.0) continue;
        const sdx = fc.vx / spd;
        const sdz = fc.vz / spd;
        for (let j = 0; j < agents.length; j++) {
          const o = agents[j];
          if (!o.alive || o.dying || o.isJuggernaut || o.knockdownT > 0) continue;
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
          playerCtx?.onForeignCorpseHit?.(fc.key);
          break;
        }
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
        ag.deathTimer += dt;
        // SHADOW WALKER DEATH LAW (A8 exact order):
        // 1. At death + 0.30 s: restore every material saved in A4 (fingers included) and hide eyeGroup
        // 2. At death + 0.45 s: fire spawnBloodBurst (count ~26) at torso height and set bloodPoolTarget >= 1.0
        // Revert ALWAYS precedes splatter — never simultaneous.
        if (ag.isShadowWalker) {
          if (!ag.walkerReverted && ag.deathTimer >= 0.30) {
            ag.walkerReverted = true;
            setShadowWalkerBlack(ag, false);
          }
          if (!ag.walkerDeathSplatterDone && ag.deathTimer >= 0.45) {
            ag.walkerDeathSplatterDone = true;
            const bx = ag.x + ag.fallDir * 0.38 * Math.sin(ag.yaw);
            const bz = ag.z + ag.fallDir * 0.38 * Math.cos(ag.yaw);
            spawnBloodBurst(bx, ag.y + 0.36 * ag.bodyScale, bz, 26);
            ag.bloodPoolTarget = Math.max(ag.bloodPoolTarget, 1.0);
          }
        }

        // GRAVITY (Muse gore pass + 1J Ledges/Fling): thrown bodies fly & drop
        // cleanly off balconies/ledges/shafts with wall gore & bounce.
        if (ag.ragAirThrown) {
          const nextX = ag.x + ag.ragSlideVx * dt;
          const nextZ = ag.z + ag.ragSlideVz * dt;
          const clamped = clampInsideRoom(nextX, nextZ);
          const col = collisionWorld.resolveCircleAtY(clamped.x, ag.y + 0.25, clamped.z, AGENT_RADIUS, 1.4);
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
              ag.bloodPoolTarget = Math.max(ag.bloodPoolTarget, 1.05);
            }
            ag.ragSlideVx *= -0.28;
            ag.ragSlideVz *= -0.28;
            ag.ragTumbleZ += (rand() - 0.5) * 1.3;
          }
          const fin = clampInsideRoom(col.x, col.z);
          ag.x = fin.x;
          ag.z = fin.z;
          ag.ragThrownVy -= 11.8 * dt;
          ag.y += ag.ragThrownVy * dt;
          ag.ragTumbleZ += dt * 3.6 * ag.fallDir;
          const floorHere = sampleFloorY(ag.x, ag.y + 0.35, ag.z);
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
        } else {
          const floorHere = sampleFloorY(ag.x, ag.y, ag.z);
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
        let settlingCount = 0;
        if (!ag.ragInit) {
          for (let j = 0; j < agents.length; j++) {
            const o = agents[j];
            if (o !== ag && o.dying && o.ragInit && !o.ragSettled) settlingCount++;
          }
        }
        // Collision-resolving clamp for the ragdoll slide: bodies stop/deflect
        // against crates, walls and railings (the wrapper flags ragCollided).
        const ragClamp = (cx: number, cz: number) => {
          const room = clampInsideRoom(cx, cz);
          const res = collisionWorld.resolveCircleAtY(room.x, ag.y, room.z, AGENT_RADIUS, 1.72);
          if (res.hit) ag.ragCollided = true;
          const fin = clampInsideRoom(res.x, res.z);
          return fin;
        };
        animateDyingZombie(ag, dt, rand, ragClamp, settlingCount);
        if (ag.deathProgress < 0.92) {
          ag.rayBox.min.set(ag.x - 0.45, ag.y, ag.z - 0.45);
          ag.rayBox.max.set(ag.x + 0.45, ag.y + 1.05 * ag.bodyScale, ag.z + 0.45);
        }

        // RARE decapitation flight: the detached head is ballistic, bounces
        // once off the floor, and spins down. (Head world pos = system space.)
        if (ag.headBlown && !ag.headDetached) {
          ag.headDetached = true;
          root.attach(ag.limbs.headPivot);
          ag.headVx = ag.ragImpX * (1.1 + ag.ragImpStr * 0.8);
          ag.headVz = ag.ragImpZ * (1.1 + ag.ragImpStr * 0.8);
          ag.headVy = 1.5 + ag.ragImpStr * 0.6;
          ag.headRx = (rand() - 0.5) * 9;
          ag.headRz = (rand() - 0.5) * 9;
        }
        if (ag.headDetached) {
          const hp = ag.limbs.headPivot;
          ag.headVy -= 9.8 * dt;
          hp.position.x += ag.headVx * dt;
          hp.position.y += ag.headVy * dt;
          hp.position.z += ag.headVz * dt;
          const hFloor = sampleFloorY(hp.position.x, hp.position.y, hp.position.z) + 0.09;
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

        // HEAD vs GEOMETRY: the falling head is included in collision — when
        // its arc meets a ledge, corner or box it snaps, the slide dies into
        // that surface, and a hard strike bleeds. (Head position is the
        // analytic fall-arc approximation the pose itself uses.)
        if (!ag.headDetached && !ag.ragSettled && ag.deathProgress > 0.12) {
          if (ag.headHitCd > 0) ag.headHitCd -= dt;
          const u2 = ag.deathProgress;
          const fall01 = u2 < 0.82 ? (u2 / 0.82) * (u2 / 0.82) : 1;
          const pitch = ag.fallDir * (Math.PI * 0.5) * fall01;
          const cosP = Math.cos(pitch);
          const sinP = Math.sin(pitch);
          const headH = 1.42 * ag.bodyScale;
          const avgLegLen = (ag.legLenL + ag.legLenR) * 0.5;
          const pelvisY = CORPSE_REST_Y + (STAND_HIP_Y * avgLegLen - CORPSE_REST_Y) * Math.max(0, cosP);
          const lz = ag.fallDir * 0.16 * Math.sin(Math.abs(pitch)) + headH * sinP;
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

        // BODY COLLISION CHAIN: a body still flying (its speed was EARNED from
        // gun power x victim momentum — no arbitrary launch) knocks a LIVING
        // zombie down. The victim GETS BACK UP: knockdown is not death.
        if (ag.ragChainHits < 3) {
          const spd = Math.hypot(ag.ragSlideVx, ag.ragSlideVz);
          if (spd > 2.0) {
            const sdx = ag.ragSlideVx / spd;
            const sdz = ag.ragSlideVz / spd;
            for (let j = 0; j < agents.length; j++) {
              const o = agents[j];
              if (o === ag || !o.alive || o.dying || o.isJuggernaut || o.knockdownT > 0) continue;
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
        continue;
      }

      if (ag.staggerTimer > 0) {
        ag.staggerTimer = Math.max(0, ag.staggerTimer - dt);
        if (ag.staggerTimer === 0) {
          ag.reactionKind = null;
          ag.pelvisDip = 0;
        }
      }

      // Knockdown (from a flying body): counts down to getting back up
      if (ag.knockdownT > 0) {
        ag.knockdownT = Math.max(0, ag.knockdownT - dt);
      }
      if (ag.bashLift01 > 0) {
        ag.bashLift01 *= Math.exp(-12 * dt);
        if (ag.bashLift01 < 0.005) ag.bashLift01 = 0;
      }
      if (ag.buckleTimer > 0) {
        ag.buckleTimer = Math.max(0, ag.buckleTimer - dt);
        ag.buckle01 = Math.min(1, ag.buckle01 + dt * 9.5);
      } else if (ag.buckle01 > 0) {
        ag.buckle01 = Math.max(0, ag.buckle01 - dt * 2.2);
      }
      if (ag.execImpact01 > 0) {
        ag.execImpact01 = Math.max(0, ag.execImpact01 - dt * 6.5);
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
      if (ag.execMode !== 'none') {
        ag.execTime += dt;
      }
      if (ag.walkerMaulActive) {
        ag.velX = 0;
        ag.velZ = 0;
        ag.speedNow = 0;
        continue;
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

      // Unique War Mechanics: evaluate player vs hostile faction targets (e.g., shooters)
      let tgtX = px;
      let tgtY = py;
      let tgtZ = pz;
      let tgtIsHostile = false;
      let tgtHostileKey = '';

      const rawDistP = Math.hypot(px - ag.x, pz - ag.z);
      const rawVertP = Math.abs(py - ag.y);
      // Slight elevation penalty so floor zombies fight floor shooters instead of staring under a balcony
      let bestScore = rawDistP + (rawVertP > 2.0 ? 12.0 : 0);

      if (hostileTargets && hostileTargets.length > 0 && !ag.isJuggernaut) {
        for (let h = 0; h < hostileTargets.length; h++) {
          const ht = hostileTargets[h];
          const hv = Math.abs(ht.y - ag.y);
          if (hv > 2.2) continue;
          const hd = Math.hypot(ht.x - ag.x, ht.z - ag.z);
          // Faction war preference: engage reachable shooters actively when close or nearer than player
          const hScore = hd * 0.84;
          if (hScore < bestScore && hd < 28) {
            bestScore = hScore;
            tgtX = ht.x;
            tgtY = ht.y;
            tgtZ = ht.z;
            tgtIsHostile = true;
            tgtHostileKey = ht.key;
          }
        }
      }

      const dxP = tgtX - ag.x;
      const dzP = tgtZ - ag.z;
      const distP = Math.hypot(dxP, dzP);
      const vertDistP = Math.abs(tgtY - ag.y);

      // --- HONEST SIGHTLINE LAW: solid walls/floors ALWAYS block zombie sight ---
      const eyeH = ag.isJuggernaut ? 2.4 : 1.45;
      const sightRangeOk =
        tgtIsHostile ||
        playerCtx?.darkSightMaxM === undefined ||
        distP <= playerCtx.darkSightMaxM;
      const hasDirectLOS =
        sightRangeOk &&
        vertDistP < (ag.isJuggernaut ? 3.4 : 2.8) &&
        collisionWorld.hasLineOfSight3D(ag.x, ag.y + eyeH, ag.z, tgtX, tgtY + 1.45, tgtZ);

      let goalX: number;
      let goalZ: number;

      if (hasDirectLOS) {
        ag.hasLOS = true;
        ag.lastKnownX = tgtX;
        ag.lastKnownZ = tgtZ;
        ag.searchTimer = 0;
        goalX = tgtX;
        goalZ = tgtZ;
      } else {
        ag.hasLOS = false;
        const dxLK = ag.lastKnownX - ag.x;
        const dzLK = ag.lastKnownZ - ag.z;
        const distLK = Math.hypot(dxLK, dzLK);

        if (distLK > 1.25 && ag.searchTimer <= 0) {
          goalX = ag.lastKnownX;
          goalZ = ag.lastKnownZ;
        } else {
          ag.searchTimer += dt;
          const distSearch = Math.hypot(ag.searchTargetX - ag.x, ag.searchTargetZ - ag.z);
          if (ag.searchTimer === dt || distSearch < 1.1 || ag.searchTimer > 2.2) {
            if (ag.searchTimer > 2.2) {
              if (sightRangeOk) {
                ag.lastKnownX = tgtX;
                ag.lastKnownZ = tgtZ;
              }
              ag.searchTimer = 0.01;
              ag.searchSweepDir = ag.searchSweepDir === 1 ? -1 : 1;
            }
            const toTargetAngle = Math.atan2(dxP, dzP);
            const flankAngle = toTargetAngle + ag.searchSweepDir * 0.78;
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
      const STRIKE_TRIGGER_DIST = ag.isJuggernaut ? 2.55 : 1.72;
      const STRIKE_LAND_DIST = ag.isJuggernaut ? 3.05 : 2.05;
      const STRIKE_STOP_DIST = ag.isJuggernaut ? 1.85 : 1.28;
      const ZOMBIE_STRIKE_DAMAGE = ag.isJuggernaut ? 34 : 14;
      const inStrikeReach =
        ag.knockdownT <= 0 &&
        ag.guardT <= 0 &&
        !ag.walkerMaulActive &&
        distP <= STRIKE_TRIGGER_DIST &&
        vertDistP < (ag.isJuggernaut ? 2.0 : 1.35) &&
        hasDirectLOS;
      if (ag.attackState === 'none') {
        if (inStrikeReach) {
          ag.attackState = 'windup';
          ag.attackTimer = 0;
          ag.swingDealt = false;
          if (ag.isShadowWalker) {
            let nextCombo = Math.floor(rand() * 4);
            if (nextCombo === ag.walkerLastCombo) {
              nextCombo = (nextCombo + 1 + Math.floor(rand() * 3)) & 3;
            }
            ag.walkerLastCombo = nextCombo;
            ag.walkerComboIdx = nextCombo;
          }
        }
      } else {
        ag.attackTimer += dt;
        const windDur = ag.isJuggernaut ? 0.42 : 0.34;
        if (ag.attackState === 'windup' && ag.attackTimer >= windDur) {
          ag.attackState = 'active';
          ag.attackTimer = 0;
        } else if (ag.attackState === 'active') {
          if (!ag.swingDealt && ag.attackTimer >= 0.10) {
            ag.swingDealt = true;
            if (distP <= STRIKE_LAND_DIST && vertDistP < (ag.isJuggernaut ? 2.2 : 1.45)) {
              if (tgtIsHostile && tgtHostileKey) {
                _atkPosScratch.set(ag.x, ag.y + 1.2, ag.z);
                playerCtx?.onHostileTargetHit?.(tgtHostileKey, ZOMBIE_STRIKE_DAMAGE * 1.45, _atkPosScratch);
              } else {
                playerCtx?.onPlayerHit?.(ZOMBIE_STRIKE_DAMAGE);
              }
            }
            if (ag.isJuggernaut) {
              playerCtx?.onJuggernautStomp?.(ag.x, ag.y, ag.z, 1.0);
            }
          }
          if (ag.attackTimer >= 0.28) {
            ag.attackState = 'recover';
            ag.attackTimer = 0;
          }
        } else if (ag.attackState === 'recover' && ag.attackTimer >= (ag.isJuggernaut ? 0.52 : 0.42)) {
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
      const turnRate = ag.isJuggernaut ? 4.4 : ag.isSprinter ? 8.5 : 6.0;
      ag.yaw = normalizeAngle(ag.yaw + THREE.MathUtils.clamp(yawDiff, -turnRate * dt, turnRate * dt));

      // Shadow Walker crawl target (A6): deterministic LOS + distance rule
      if (ag.isShadowWalker) {
        if (ag.walkerStanceLock === 'crawl') {
          ag.walkerCrawlMode = true;
        } else if (ag.walkerStanceLock === 'stand' || ag.walkerStanceLock === 'walk') {
          ag.walkerCrawlMode = false;
        } else {
          ag.walkerCrawlMode =
            hasDirectLOS &&
            ag.attackState === 'none' &&
            ag.knockdownT <= 0 &&
            distP > 2.0 &&
            distP < 10.0;
        }
        ag.isCrawler = ag.walkerCrawlMode;
      }

      const jugCharge = ag.isJuggernaut && hasDirectLOS && distP < 12 ? 1.26 : 1.0;
      const walkerUprightSpeed = 2.2;
      const baseSpeed = ag.isShadowWalker
        ? ag.walkerStanceLock === 'stand'
          ? 0
          : ag.walkerCrawl01 > 0.5
            ? walkerUprightSpeed * 1.35
            : walkerUprightSpeed
        : ag.isJuggernaut
          ? 3.25 * jugCharge
          : ag.isSprinter
            ? 4.35
            : 2.15;
      const attackSlow =
        ag.attackState === 'none'
          ? 1.0
          : ag.attackState === 'active'
            ? (ag.isJuggernaut ? 0.45 : 0.28)
            : 0.0;
      const staggerSlow = ag.staggerTimer > 0 ? (ag.isJuggernaut ? 0.72 : 0.28) : 1.0;
      // RUNNING SPURTS (Muse gore pass): occasional short bursts while closing
      // in — modest frequency — so momentum kills have real speed to work with.
      if (ag.spurtCooldown > 0) ag.spurtCooldown -= dt;
      if (ag.spurtTimer > 0) {
        ag.spurtTimer -= dt;
      } else if (
        !ag.isJuggernaut &&
        !ag.isShadowWalker &&
        ag.knockdownT <= 0 &&
        ag.attackState === 'none' &&
        hasDirectLOS &&
        distP > 6 &&
        ag.spurtCooldown <= 0 &&
        rand() < dt / 6
      ) {
        ag.spurtTimer = 0.7 + rand() * 0.5;
        ag.spurtCooldown = 5 + rand() * 5;
      }
      const spurtMul = ag.spurtTimer > 0 ? (ag.isSprinter ? 1.22 : 1.5) : 1.0;
      const buckleSlow = 1 - 0.80 * ag.buckle01;
      const moveSpeed =
        ag.execMode !== 'none' || ag.knockdownT > 0
          ? 0
          : baseSpeed * attackSlow * staggerSlow * spurtMul * buckleSlow;

      const shouldAdvance =
        moveSpeed > 0.01 &&
        (!hasDirectLOS || distP > STRIKE_STOP_DIST) &&
        gDist > 0.55;
      if (shouldAdvance && ag.isJuggernaut) {
        ag.stompStepAccum += moveSpeed * dt;
        if (ag.stompStepAccum >= 2.1) {
          ag.stompStepAccum -= 2.1;
          playerCtx?.onJuggernautStomp?.(ag.x, ag.y, ag.z, 0.45);
        }
      }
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
      // Track true velocity — this is the momentum a killing shot inherits
      if (dt > 0.0001) {
        ag.velX = (ag.x - ag.lastPosX) / dt;
        ag.velZ = (ag.z - ag.lastPosZ) / dt;
        ag.speedNow = Math.hypot(ag.velX, ag.velZ);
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
      if (!ag.alive || ag.dying || ag.walkerMaulActive || ag.execMode !== 'none') continue;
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
      if (!ag.walkerMaulActive) {
        const col = collisionWorld.resolveCircleAtY(ag.x, ag.y, ag.z, AGENT_RADIUS, 1.72);
        const clamped = clampInsideRoom(col.x, col.z);
        ag.x = clamped.x;
        ag.z = clamped.z;
        ag.y = sampleFloorY(ag.x, ag.y, ag.z);
      }
      // Wounded Shadow Walker leaves its red behind on the floor via existing burst droplets (A7)
      if (ag.isShadowWalker && ag.hp < ag.maxHp && ag.speedNow > 0.2) {
        ag.walkerBloodDripTimer -= dt;
        if (ag.walkerBloodDripTimer <= 0) {
          ag.walkerBloodDripTimer = 0.22 + rand() * 0.14;
          spawnBloodBurst(ag.x, ag.y + 0.35 * ag.bodyScale, ag.z, 2);
        }
      }

      if (ag.isShadowWalker) {
        animateLivingShadowWalker(ag, dt, elapsed);
      } else {
        animateLivingZombie(ag, dt, elapsed);
      }
      // Living knee-buckle reaction under fire (recoverable if fire stops)
      if (ag.buckle01 > 0.01 && ag.knockdownT <= 0 && ag.execMode === 'none') {
        poseZombieBuckle(ag);
      }
      // Execution victim override pose (choke struggle, stab/punch flinch, or floor bash pin)
      if (ag.execMode !== 'none' && ag.execMode !== 'bash') {
        poseZombieExecution(ag, dt);
      }
      // Knocked down by a flying body / floor bash: fall, lie a beat, lift/slam
      if (ag.knockdownT > 0 && (ag.execMode === 'none' || ag.execMode === 'bash')) {
        poseZombieKnockdown(ag);
      }
      updateAgentRayBox(ag);
    }
  };

  const getRayTargets = (origin: THREE.Vector3, radiusM: number): FpsRayTarget[] => {
    rayTargetsOut.length = 0;
    const r2 = radiusM * radiusM;
    for (let i = 0; i < agents.length; i++) {
      const ag = agents[i];
      if (!ag.alive && (!ag.dying || ag.deathProgress >= 0.92)) continue;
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
    if (!ag) return false;

    const burstX = hitPoint ? hitPoint.x : ag.x;
    const burstY = hitPoint ? hitPoint.y : ag.y + 1.15 * ag.bodyScale;
    const burstZ = hitPoint ? hitPoint.z : ag.z;
    const dist = shooterPos ? Math.hypot(ag.x - shooterPos.x, ag.z - shooterPos.z) : 99;
    let shotDirX = -Math.sin(ag.yaw);
    let shotDirZ = -Math.cos(ag.yaw);
    if (shooterPos) {
      const ix = ag.x - shooterPos.x;
      const iz = ag.z - shooterPos.z;
      const ilen = Math.hypot(ix, iz) || 1;
      shotDirX = ix / ilen;
      shotDirZ = iz / ilen;
    }

    let preferredLimbBit = 1;
    let hitZoneNow: 'head' | 'chest' | 'body' | 'limb' = 'body';
    if (hitPoint) {
      const s = Math.max(0.5, ag.bodyScale);
      const relH = (hitPoint.y - ag.y) / s;
      const cosY = Math.cos(ag.yaw);
      const sinY = Math.sin(ag.yaw);
      const localX = (hitPoint.x - ag.x) * cosY - (hitPoint.z - ag.z) * sinY;
      if (ag.isShadowWalker && ag.walkerCrawl01 > 0.5) {
        hitZoneNow = relH >= 0.40 ? 'head' : relH >= 0.26 ? 'chest' : relH >= 0.15 ? 'body' : 'limb';
      } else {
        const isArmHit = Math.abs(localX) >= 0.115 * s && relH >= 0.84 && relH < 1.34;
        if (relH >= 1.36) hitZoneNow = 'head';
        else if (isArmHit || relH < 0.84) hitZoneNow = 'limb';
        else if (relH >= 1.0) hitZoneNow = 'chest';
        else hitZoneNow = 'body';
      }
      if (relH < 0.84) preferredLimbBit = localX >= 0 ? 4 : 8;
      else preferredLimbBit = localX >= 0 ? 1 : 2;
    }

    // Deliverable 3A/3B: Shooting a dying ragdolling zombie stacks shot impulse and can sever limbs.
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
      const proxDead = bloodProximity(shooterPos, burstX, burstZ);
      spawnBloodBurst(burstX, burstY, burstZ, Math.round(14 * proxDead.countMul), shooterPos, proxDead.sizeMul);
      if (dist <= 5.5 && !ag.isJuggernaut && !ag.isShadowWalker) {
        ag.closeDmgAccum += damage;
        if (hitZoneNow === 'head') ag.closeHeadDmgAccum += damage;
        if (!ag.headBlown && (hitZoneNow === 'head' || ag.closeHeadDmgAccum >= 46)) {
          ag.headBlown = true;
          spawnBloodBurst(ag.x, ag.y + 0.55 * ag.bodyScale, ag.z, Math.round(16 * proxDead.countMul), shooterPos, proxDead.sizeMul);
        } else if (damage >= 34 || ag.closeDmgAccum >= 42) {
          if (trySeverZombieLimb(ag, preferredLimbBit, shotDirX, shotDirZ, 1.25 + addImp, shooterPos)) {
            ag.closeDmgAccum = Math.max(0, ag.closeDmgAccum - 42);
          }
        }
      }
      return false;
    }

    ag.hp -= damage;
    ag.hitZone = hitZoneNow;
    const jugRes = ag.isJuggernaut ? 0.35 : 1.0;
    ag.staggerTimer = 0.24 * jugRes;
    ag.staggerDuration = 0.24 * jugRes;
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
    ag.hitFromFront = hitFromFront;
    ag.flinchPitch = (hitFromFront ? -0.44 : 0.40) * jugRes;
    ag.flinchYaw = (rand() < 0.5 ? -1 : 1) * (0.28 + rand() * 0.22) * jugRes;
    ag.flinchArmSide = ag.flinchYaw >= 0 ? -1 : 1;

    // Deliverable 3B: Accumulate rapid close-range hit impulse so riddling launches the kill.
    const hitImp = THREE.MathUtils.clamp(damage / 44, 0.25, 1.35) * (dist <= 4.5 ? 1.2 : 0.85);
    ag.recentHitImpX = ag.recentHitImpX * 0.65 + shotDirX * hitImp;
    ag.recentHitImpZ = ag.recentHitImpZ * 0.65 + shotDirZ * hitImp;
    ag.recentHitImpAccum = Math.min(2.4, ag.recentHitImpAccum + hitImp * 0.72);
    if (!ag.isJuggernaut && (hitImp >= 0.45 || ag.recentHitImpAccum >= 0.95)) {
      const kPush = THREE.MathUtils.clamp(hitImp * 1.15, 0.4, 2.8);
      ag.knockbackVx += shotDirX * kPush;
      ag.knockbackVz += shotDirZ * kPush;
    }
    if (dist <= 5.5) {
      const closeScale = dist <= 3.0 ? 1.25 : 0.92;
      ag.closeDmgAccum += damage * closeScale;
      if (hitZoneNow === 'head') ag.closeHeadDmgAccum += damage * closeScale;
    }

    // Living knee-buckle reaction under fire: leg hits buckle immediately, heavy chest/body
    // shots or sustained close fire drops them onto one knee (recoverable if fire stops).
    if (!ag.isJuggernaut && ag.hp > 0 && ag.execMode === 'none') {
      const isBuckleHit =
        hitZoneNow === 'limb' || damage >= 26 || ag.closeDmgAccum >= 34;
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

    // Reveal & place persistent blood/wound decal on chest or back torso
    const wd = ag.limbs.woundDecal;
    const torsoZ = ag.isShadowWalker ? 0.084 : ag.isSprinter ? 0.104 : 0.118;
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

    // Dark maroon wet blood particle burst at impact point (proximity-scaled)
    // Shadow Walker death law: non-lethal hits bleed immediately, but on the
    // killing hit the death splatter waits for the beat after reverting to human!
    const prox = bloodProximity(shooterPos, burstX, burstZ);
    let killRoll: ReturnType<typeof goreDecals.spawnMethodSplatter> | null = null;
    if (ag.hp <= 0 && !ag.isShadowWalker) {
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
    if (!(ag.isShadowWalker && ag.hp <= 0)) {
      spawnBloodBurst(
        burstX,
        burstY,
        burstZ,
        killRoll ? killRoll.burstCount : Math.round(10 * prox.countMul),
        shooterPos,
        killRoll ? killRoll.sizeMul : prox.sizeMul,
        killRoll ? killRoll.mistShare : 0.58,
        killRoll ? killRoll.spreadRad : 1.0,
      );
    }

    if (ag.hp <= 0) {
      ag.hp = 0;
      ag.alive = false;
      ag.dying = true;
      ag.execMode = 'none';
      ag.walkerMaulActive = false;
      ag.deathTimer = 0;
      ag.deathProgress = 0;
      ag.state = ZOMBIE_STATES.DEATH;
      ag.attackState = 'none';
      ag.walkerMaulActive = false;
      if (ag.isShadowWalker && ag.limbs.walker) {
        ag.walkerKillPitch = ag.limbs.pelvisPivot.rotation.x;
        ag.walkerReverted = false;
        ag.walkerDeathSplatterDone = false;
      }
      if (shooterPos) {
        ag.fallDir = ag.isShadowWalker && ag.walkerCrawl01 > 0.3 ? 1 : hitFromFront ? -1 : 1;
        const combX = shotDirX * THREE.MathUtils.clamp(damage / 46, 0.55, 1.55) + ag.recentHitImpX * 0.62;
        const combZ = shotDirZ * THREE.MathUtils.clamp(damage / 46, 0.55, 1.55) + ag.recentHitImpZ * 0.62;
        const combLen = Math.hypot(combX, combZ) || 1;
        ag.ragImpX = combX / combLen;
        ag.ragImpZ = combZ / combLen;
        ag.ragImpStr = THREE.MathUtils.clamp(damage / 46 + ag.recentHitImpAccum * 0.65, 0.65, 2.35);
      } else {
        ag.fallDir = ag.isShadowWalker && ag.walkerCrawl01 > 0.3 ? 1 : -1;
        ag.ragImpX = -Math.sin(ag.yaw);
        ag.ragImpZ = -Math.cos(ag.yaw);
        ag.ragImpStr = 0.65;
      }
      const momBoost = 1 + THREE.MathUtils.clamp(ag.speedNow, 0, 5.5) * 0.16;
      ag.ragImpStr = Math.min(3.1, ag.ragImpStr * momBoost);

      // Deliverable 3A: Point-blank / heavy / close-riddled head or limb dismemberment.
      if (shooterPos && !ag.isJuggernaut && !ag.isShadowWalker) {
      const canHeadBlow =
          (ag.hitZone === 'head' && damage >= 45 && dist <= 3.2) ||
          (ag.closeHeadDmgAccum >= 46 && dist <= 5.0);
        if (canHeadBlow) {
          ag.headBlown = true;
          const fY = sampleFloorY(ag.x, ag.y, ag.z);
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
          trySeverZombieLimb(ag, preferredLimbBit, ag.ragImpX, ag.ragImpZ, ag.ragImpStr, shooterPos);
        }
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
      if (ag.isShadowWalker && ag.limbs.walker) {
        ag.walkerKillPitch = ag.limbs.pelvisPivot.rotation.x;
        ag.walkerReverted = false;
        ag.walkerDeathSplatterDone = false;
      } else {
        ag.bloodPoolTarget = 0;
      }
      ag.knockbackVx = 0;
      ag.knockbackVz = 0;
      return true;
    }

    ag.hp -= damage;
    ag.reactionKind = kind;
    const kbScale = ag.isJuggernaut ? 0.22 : 1.0;
    ag.knockbackVx = knockbackVelX * kbScale;
    ag.knockbackVz = knockbackVelZ * kbScale;
    if (!ag.isJuggernaut) {
      ag.attackState = 'none';
      ag.attackTimer = 0;
    }

    if (shooterPos) {
      ag.lastKnownX = shooterPos.x;
      ag.lastKnownZ = shooterPos.z;
      ag.hasLOS = true;
    }

    if (kind === 'head_left' || kind === 'head_right') {
      ag.staggerDuration = 0.95;
      ag.staggerTimer = 0.95;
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
      ag.staggerDuration = 0.85;
      ag.staggerTimer = 0.85;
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
      ag.staggerDuration = 0.90;
      ag.staggerTimer = 0.90;
      ag.pelvisDip = 0.22;
      ag.flinchPitch = -0.42;
      ag.flinchYaw = 0.22;
      ag.flinchArmSide = 1;
    }

    // Melee kinds name the struck area directly — same hit-location fidelity
    ag.hitZone =
      kind === 'head_left' || kind === 'head_right' || kind === 'overhead'
        ? 'head'
        : kind === 'chest_stab'
          ? 'chest'
          : 'body';

    const hitHeight =
      kind === 'head_left' || kind === 'head_right' || kind === 'overhead'
        ? ag.y + 1.54 * ag.bodyScale
        : ag.y + 1.12 * ag.bodyScale;
    const isBlade =
      kind === 'chest_stab' || kind === 'overhead' || kind === 'underhand' || kind === 'slash';
    const proxM = bloodProximity(shooterPos, ag.x, ag.z);
    if (!(ag.isShadowWalker && ag.hp <= 0)) {
      spawnBloodBurst(
        ag.x,
        hitHeight,
        ag.z,
        Math.round((isBlade ? (ag.hp <= 0 ? 14 : 9) : 5) * proxM.countMul),
        shooterPos,
        proxM.sizeMul,
      );
    }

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
      ag.walkerMaulActive = false;
      if (ag.isShadowWalker && ag.limbs.walker) {
        ag.walkerKillPitch = ag.limbs.pelvisPivot.rotation.x;
        ag.walkerReverted = false;
        ag.walkerDeathSplatterDone = false;
      }
      ag.fallDir =
        ag.isShadowWalker && ag.walkerCrawl01 > 0.3
          ? 1
          : kind === 'chest_stab' || kind === 'overhead'
            ? 1
            : -1;
      // Melee throw: direction from the blow itself, strength by kind, times
      // the same earned momentum term as bullet kills
      const kbLen = Math.hypot(knockbackVelX, knockbackVelZ);
      if (kbLen > 0.01) {
        ag.ragImpX = knockbackVelX / kbLen;
        ag.ragImpZ = knockbackVelZ / kbLen;
      } else {
        ag.ragImpX = -Math.sin(ag.yaw);
        ag.ragImpZ = -Math.cos(ag.yaw);
      }
      const momBoostM = 1 + THREE.MathUtils.clamp(ag.speedNow, 0, 5.5) * 0.16;
      ag.ragImpStr = Math.min(2.6, (isBlade ? 1.2 : 1.8) * momBoostM);
      pruneExcessCorpses();
      return true;
    }
    return true;
  };

  const getMeleeTargetStatus = (agentKey: string) => {
    const ag = agentsByKey.get(agentKey);
    if (!ag || !ag.alive || ag.dying) return null;
    const isLow = ag.knockdownT > 0 || (ag.isShadowWalker && ag.walkerCrawl01 > 0.4) || ag.isCrawler;
    const headY =
      ag.knockdownT > 0
        ? ag.y + 0.34 * ag.bodyScale
        : ag.isShadowWalker && ag.walkerCrawl01 > 0.4
          ? ag.y + 0.38 * ag.bodyScale
          : ag.y + 1.54 * ag.bodyScale;
    return {
      downed: isLow,
      staggered: ag.staggerTimer > 0 || ag.buckle01 > 0.15,
      headY,
      bodyScale: ag.bodyScale,
      isJuggernaut: ag.isJuggernaut,
      isShadowWalker: ag.isShadowWalker,
      witnessedGrabs: ag.grabWitnessCount,
    };
  };

  const setExecutionState = (agentKey: string, opts: ExecutionVictimStateOpts) => {
    const ag = agentsByKey.get(agentKey);
    if (!ag || !ag.alive || ag.dying) return;
    if (ag.execMode !== opts.mode) {
      ag.execTime = 0;
    }
    ag.execMode = opts.mode;
    if (opts.mode === 'none') {
      ag.execStruggle01 = 0;
      ag.execLiftY = 0;
      return;
    }
    ag.attackState = 'none';
    ag.attackTimer = 0;
    if (opts.worldX !== undefined && opts.worldZ !== undefined) {
      const c = clampInsideRoom(opts.worldX, opts.worldZ);
      ag.x = c.x;
      ag.z = c.z;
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
    if (!ag || ag.isShadowWalker || ag.isJuggernaut || ag.headBlown) return;
    ag.headBlown = true;
    const hy = ag.alive ? ag.y + 1.35 * ag.bodyScale : ag.y + 0.35 * ag.bodyScale;
    const fY = sampleFloorY(ag.x, ag.y, ag.z);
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
      ag.state = ZOMBIE_STATES.DEATH;
      ag.deathTimer = 0;
      pruneExcessCorpses();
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
    if (!ag || !ag.alive || ag.dying || ag.isJuggernaut) return;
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
    ag.attackState = 'none';
    ag.attackTimer = 0;
  };

  const getMeleeTargetHeadPos = (agentKey: string, out: THREE.Vector3): boolean => {
    const ag = agentsByKey.get(agentKey);
    if (!ag || !ag.alive || ag.dying) return false;
    ag.root.updateMatrixWorld(true);
    out.set(0, 0.115, 0);
    ag.limbs.headPivot.localToWorld(out);
    return true;
  };

  const removeCorpse = (agentKey: string): boolean => {
    const ag = agentsByKey.get(agentKey);
    if (!ag || ag.alive) return false;
    const idx = agents.indexOf(ag);
    if (idx >= 0) agents.splice(idx, 1);
    agentsByKey.delete(agentKey);
    root.remove(ag.root);
    if (ag.headDetached) root.remove(ag.limbs.headPivot);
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

  // Cross-system corpse bowling: publish this system's FLYING corpses so the
  // OTHER system's chain can bowl its living agents down, and register hits
  // landed on foreign victims — same slowdown (x0.55) and shared chain-hit
  // budget (max 3 per corpse) as the same-system chain.
  const foreignCorpsePool: ForeignCorpseProjectile[] = [];
  const collectFlyingCorpses = (out: ForeignCorpseProjectile[]) => {
    let slot = 0;
    agentsByKey.forEach((ag, key) => {
      if (ag.alive && !ag.dying) return;
      if (ag.ragChainHits >= 3) return;
      const vx = ag.ragSlideVx;
      const vz = ag.ragSlideVz;
      if (vx * vx + vz * vz <= 4.0) return;
      let rec = foreignCorpsePool[slot];
      if (!rec) {
        rec = { key: '', x: 0, y: 0, z: 0, vx: 0, vz: 0 };
        foreignCorpsePool[slot] = rec;
      }
      slot++;
      rec.key = key;
      rec.x = ag.x;
      rec.y = ag.y;
      rec.z = ag.z;
      rec.vx = vx;
      rec.vz = vz;
      out.push(rec);
    });
  };

  /**
   * BOMBER BLAST REACTION: a surviving zombie is thrown by the wave and —
   * through the rig's EXISTING flinch channels (the same arm-clutch pose a
   * head hit produces) — clutches an arm up across its face. Strong blasts
   * knock it down outright (same values as the corpse chain). The
   * juggernaut does not react: too big to flinch, never knocked down.
   */
  const applyBlastReaction = (agentKey: string, dirX: number, dirZ: number, power01: number) => {
    const ag = agentsByKey.get(agentKey);
    if (!ag || !ag.alive || ag.dying || ag.isJuggernaut) return;
    const p = THREE.MathUtils.clamp(power01, 0, 1);
    const kb = 2.5 + 5.5 * p;
    ag.knockbackVx += dirX * kb;
    ag.knockbackVz += dirZ * kb;
    if (p > 0.55) {
      ag.knockdownT = ag.knockdownMax = 1.15 + rand() * 0.6;
      const fwdDot = dirX * Math.sin(ag.yaw) + dirZ * Math.cos(ag.yaw);
      ag.knockdownDir = fwdDot >= 0 ? 1 : -1;
      ag.knockdownRoll = (rand() - 0.5) * 0.9;
      ag.staggerTimer = Math.max(ag.staggerTimer, 0.3);
    } else {
      // Face clutch: stagger + head-reaction arm lift, blast side leading
      ag.staggerTimer = Math.max(ag.staggerTimer, 0.5);
      ag.staggerDuration = 0.5;
      const sideX = dirX * Math.cos(ag.yaw) - dirZ * Math.sin(ag.yaw);
      ag.flinchArmSide = sideX >= 0 ? 1 : -1;
      ag.reactionKind = ag.flinchArmSide < 0 ? 'head_left' : 'head_right';
      ag.flinchPitch = 0.34;
      ag.flinchYaw = 0.18 * ag.flinchArmSide;
      ag.pelvisDip = Math.max(ag.pelvisDip, 0.2);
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
      if (agents[i].headDetached) root.remove(agents[i].limbs.headPivot);
    }
    agents.length = 0;
    agentsByKey.clear();
    rayTargetsOut.length = 0;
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
    severedArmGeo.dispose();
    severedLegGeo.dispose();
    goreChunkMat.dispose();
    root.clear();
    assets.dispose();
  };

  const seedSearchTarget = (x: number, z: number) => {
    for (let i = 0; i < agents.length; i++) {
      const ag = agents[i];
      if (!ag.alive || ag.dying) continue;
      ag.alerted = true;
      ag.lastKnownX = x;
      ag.lastKnownZ = z;
      ag.searchTimer = 0;
      ag.yaw = Math.atan2(x - ag.x, z - ag.z);
    }
  };

  const triggerMeleeGuard = (
    agentKey: string,
    fromX: number,
    fromZ: number,
    stepBackM = 0.85,
  ): boolean => {
    const ag = agentsByKey.get(agentKey);
    if (!ag || !ag.alive || ag.dying || ag.isJuggernaut || ag.walkerMaulActive) return false;
    ag.guardT = Math.max(ag.guardT, 0.72);
    ag.guard01 = Math.max(ag.guard01, 0.65);
    ag.attackState = 'none';
    ag.attackTimer = 0;
    const dx = ag.x - fromX;
    const dz = ag.z - fromZ;
    const dl = Math.hypot(dx, dz) || 1;
    ag.yaw = Math.atan2(-dx / dl, -dz / dl);
    if (stepBackM > 0.05) {
      const impulse = stepBackM * 5.8;
      ag.knockbackVx += (dx / dl) * impulse;
      ag.knockbackVz += (dz / dl) * impulse;
    }
    return true;
  };

  const registerGrabAttempt = (playerX: number, playerZ: number) => {
    for (let i = 0; i < agents.length; i++) {
      const ag = agents[i];
      if (!ag.alive || ag.dying) continue;
      if (Math.hypot(ag.x - playerX, ag.z - playerZ) <= 9.0) {
        ag.grabWitnessCount = Math.min(8, ag.grabWitnessCount + 1);
        ag.grabWitnessT = 12.0;
      }
    }
  };

  const setWalkerMaulState = (agentKey: string, opts: WalkerMaulStateOpts) => {
    const ag = agentsByKey.get(agentKey);
    if (!ag) return;
    ag.walkerMaulActive = opts.active && ag.alive && !ag.dying;
    if (!ag.walkerMaulActive) return;
    ag.walkerMaulPhase = opts.subPhase;
    ag.walkerMaulTime = opts.phaseTime;
    ag.walkerMaulVariant = opts.comboVariant;
    ag.walkerMaulBeat01 = THREE.MathUtils.clamp(opts.beatPulse01, 0, 1);
    ag.attackState = 'none';
    ag.attackTimer = 0;
    ag.knockdownT = 0;
    ag.execMode = 'none';
    ag.walkerCrawlMode = false;
    ag.walkerCrawl01 = 0;
    const c = clampInsideRoom(opts.worldX, opts.worldZ);
    ag.x = c.x;
    ag.z = c.z;
    ag.y = opts.worldY;
    ag.yaw = opts.facingYaw;
    ag.root.position.set(ag.x, ag.y, ag.z);
    ag.root.rotation.set(0, ag.yaw, 0);
  };

  const findClosestWalkerAttacker = (
    playerX: number,
    playerY: number,
    playerZ: number,
    maxDistM: number,
  ): { key: string; dist: number; isAttacking: boolean } | null => {
    let best: { key: string; dist: number; isAttacking: boolean } | null = null;
    let bestD = Infinity;
    for (let i = 0; i < agents.length; i++) {
      const ag = agents[i];
      if (!ag.alive || ag.dying || !ag.isShadowWalker) continue;
      if (ag.knockdownT > 0 || ag.execMode !== 'none' || ag.guardT > 0) continue;
      if (Math.abs(ag.y - playerY) > 1.55) continue;
      const dist = Math.hypot(ag.x - playerX, ag.z - playerZ);
      if (dist > maxDistM) continue;
      if (dist < bestD) {
        bestD = dist;
        best = {
          key: ag.key ?? `zombie_${ag.id}`,
          dist,
          isAttacking: ag.attackState === 'windup' || ag.attackState === 'active',
        };
      }
    }
    return best;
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
    getMeleeTargetStatus,
    pinDownedTarget,
    getMeleeTargetHeadPos,
    setExecutionState,
    openEnemyHead,
    throwCorpse,
    triggerMeleeGuard,
    registerGrabAttempt,
    setWalkerMaulState,
    findClosestWalkerAttacker,
    spawnMethodSplatter,
    removeCorpse,
    clearAll,
    seedSearchTarget,
    collectFlyingCorpses,
    registerCorpseChainHit,
    applyBlastReaction,
    getSummary,
    dispose,
  };
}
