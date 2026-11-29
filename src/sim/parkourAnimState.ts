// Shared zero-GC parkour & height-tiered traversal animation state mirrored
// into every armed/utility/unarmed viewmodel (fpsWeaponView.ts and demoWeapons.ts).
//
// MOVEMENT LAW (strictly enforced):
// 1. CONTACT — NO HANDS: Reaching a wall/ledge above slide height enters a ~200ms
//    wall-contact window (landing compression + knee bend, ZERO hands up).
// 2. WALL JUMP: Jumping inside the window launches off with velocity+height gain
//    and cancels climb completely.
// 3. LATE CLIMB: Arms ONLY come out AFTER the ~200ms window expires without jump.
//    - One-handed weapons (pistol, sword) & flashlight: weapon hand stays on grip;
//      free left hand does the climbing.
//    - Two-handed weapons (AK-74M, PP-41, KS-23, VX-9): controlled two-handed weapon
//      hoist per loadout set — never floating handless.
//    - Empty hand (unarmed): both hands free, fastest cleanest climb of the set.
// 4. SLIDE-OVERS UNTOUCHED: Hip-level objects (<= 1.10m) get slide/vault with
//    ZERO climbing animation and ZERO hands-up, ever.

import * as THREE from 'three';
import type { RealisticHandsRig } from '../fps/hands';
import type { ParkourState } from '../fps/playerKit';
import {
  LOADOUT_PARKOUR_SETS,
  type ParkourLoadoutId,
} from './loadoutParkourAnims';

export interface ParkourAnimState {
  loadoutId: ParkourLoadoutId;
  parkourState: ParkourState;
  isGrounded: boolean;
  isSprinting: boolean;
  isCrouching: boolean;
  isSliding: boolean;
  speedMps: number;
  verticalVel: number;
  wallSide: -1 | 0 | 1;
  wallRunProgress01: number;
  wallSlideSpeed01: number;
  /** 0..1 progress across post-window continuous late climb & mantle */
  ledgeClimbProgress01: number;
  lateClimbDurationSec: number;
  lateClimbSpeedScale: number;
  /** Continuous phase (radians) during armClimb rung steps */
  armClimbPhase: number;
  /** Continuous running/wall-run stride phase (radians) */
  stridePhase: number;
  /** 0..1 spike decaying after wall step / wall mount / wall run-up */
  wallContactPulse: number;
  /** 0..1 spike decaying after ground landing impact */
  landPulse: number;

  /** ~200ms Wall Contact Timing Window (NO hands up while active) */
  wallContactWindowActive: boolean;
  wallContactElapsedSec: number;
  wallContactWindowSec: number;
  wallContactCompression01: number;
  wallContactBlend: number;

  /** On-time Wall Jump animation state (cancels climb) */
  wallJumpActive: boolean;
  wallJumpBlend: number;
  wallJumpProgress01: number;

  /** Smoothed 0..1 blends */
  ledgeBlend: number;
  armClimbBlend: number;
  wallRunBlend: number;
  wallRunUpBlend: number;
  wallSlideBlend: number;
  slideBlend: number;
  airBlend: number;

  /** Live world-space LeftHandPivot & RightHandPivot transforms from controller */
  hasPkLeftHandPose: boolean;
  pkLeftHandWorldPos: THREE.Vector3;
  pkLeftHandWorldQuat: THREE.Quaternion;
  pkLeftElbowRot: THREE.Euler;

  hasPkRightHandPose: boolean;
  pkRightHandWorldPos: THREE.Vector3;
  pkRightHandWorldQuat: THREE.Quaternion;
  pkRightElbowRot: THREE.Euler;

  /** Hip-level fast slide-over traversal state (no hands up, ever) */
  vaultBlend: number;
  vaultProgress01: number;
  vaultIsSlideOver: boolean;
  vaultTopY: number;
  vaultContactX: number;
  vaultContactZ: number;
  vaultDirX: number;
  vaultDirZ: number;
  stepUpBlend: number;
  stepUpProgress01: number;
  jumpCharge01: number;
  climbVariant: number;
  hasPkStepUpHandPose: boolean;
}

export function createDefaultParkourAnimState(): ParkourAnimState {
  return {
    loadoutId: 'service_carbine',
    parkourState: 'ground',
    isGrounded: true,
    isSprinting: false,
    isCrouching: false,
    isSliding: false,
    speedMps: 0,
    verticalVel: 0,
    wallSide: 0,
    wallRunProgress01: 0,
    wallSlideSpeed01: 0,
    ledgeClimbProgress01: 0,
    lateClimbDurationSec: 0.72,
    lateClimbSpeedScale: 1.0,
    armClimbPhase: 0,
    stridePhase: 0,
    wallContactPulse: 0,
    landPulse: 0,

    wallContactWindowActive: false,
    wallContactElapsedSec: 0,
    wallContactWindowSec: 0.2,
    wallContactCompression01: 0,
    wallContactBlend: 0,

    wallJumpActive: false,
    wallJumpBlend: 0,
    wallJumpProgress01: 0,

    ledgeBlend: 0,
    armClimbBlend: 0,
    wallRunBlend: 0,
    wallRunUpBlend: 0,
    wallSlideBlend: 0,
    slideBlend: 0,
    airBlend: 0,

    hasPkLeftHandPose: false,
    pkLeftHandWorldPos: new THREE.Vector3(),
    pkLeftHandWorldQuat: new THREE.Quaternion(),
    pkLeftElbowRot: new THREE.Euler(),

    hasPkRightHandPose: false,
    pkRightHandWorldPos: new THREE.Vector3(),
    pkRightHandWorldQuat: new THREE.Quaternion(),
    pkRightElbowRot: new THREE.Euler(),

    vaultBlend: 0,
    vaultProgress01: 0,
    vaultIsSlideOver: false,
    vaultTopY: 0,
    vaultContactX: 0,
    vaultContactZ: 0,
    vaultDirX: 0,
    vaultDirZ: -1,
    stepUpBlend: 0,
    stepUpProgress01: 0,
    jumpCharge01: 0,
    climbVariant: 0,
    hasPkStepUpHandPose: false,
  };
}

// Reusable scratch objects (zero per-frame allocations)
const _invPivotMat = new THREE.Matrix4();
const _invPivotQuat = new THREE.Quaternion();
const _localPos = new THREE.Vector3();
const _localQuat = new THREE.Quaternion();
const _localRightPos = new THREE.Vector3();
const _localRightQuat = new THREE.Quaternion();
const _restPos = new THREE.Vector3();
const _restQuat = new THREE.Quaternion();
const _rightRestPos = new THREE.Vector3();
const _rightRestQuat = new THREE.Quaternion();

/**
 * Guarantees the right (weapon) hand NEVER leaves the weapon's grip during
 * climb, vault, wall-jump, wall-run, or wall-slide.
 */
export function lockRightHandOnGrip(hands: RealisticHandsRig): void {
  hands.getRightHandRestPose(_rightRestPos, _rightRestQuat);
  hands.rightHandGroup.position.copy(_rightRestPos);
  hands.rightHandGroup.quaternion.copy(_rightRestQuat);
  hands.resetRightElbowPose(0);
}

/**
 * Drives the climbing / platform-support hand(s) ONLY when post-window Late Climb
 * or platform traversal (step-up / vault) is active!
 *  - NEVER activates during the ~200 ms wall-contact window (NO HANDS during contact).
 *  - ALL weapon & utility loadouts (pistol, rifles, shotguns, sword, flashlight):
 *    weapon hand stays firmly locked on grip; free LEFT hand reaches fast onto the
 *    ledge / wall / platform to pull and support!
 *  - Unarmed (empty hand): both left and right hands reach & climb cleanly.
 *
 * Caller MUST update camera & weaponPivot world matrices BEFORE calling.
 */
export function applyFreeHandParkourClimb(
  hands: RealisticHandsRig,
  weaponPivot: THREE.Object3D,
  pk: Readonly<ParkourAnimState>,
  dt: number,
  _elapsed: number,
  isBusyWithReloadOrSwing: boolean,
): boolean {
  if (isBusyWithReloadOrSwing) return false;

  // Rule 1: Strictly ZERO hands up during the ~200ms wall-contact window!
  if (pk.wallContactWindowActive || pk.wallJumpActive) {
    return false;
  }

  const loadoutSet = LOADOUT_PARKOUR_SETS[pk.loadoutId];
  const isLedge = pk.parkourState === 'ledgeClimb' || pk.ledgeBlend > 0.03;
  const isArmClimb = pk.parkourState === 'armClimb' || pk.armClimbBlend > 0.03;
  const isPlatformSupport =
    (pk.stepUpBlend > 0.03 || pk.vaultBlend > 0.03) &&
    pk.hasPkStepUpHandPose &&
    !isLedge &&
    !isArmClimb;

  // Arms come out ONLY for post-window late climb OR fast platform support (never wallContactWindow/wallRun!)
  if (!isLedge && !isArmClimb && !isPlatformSupport) {
    return false;
  }
  if (!pk.hasPkLeftHandPose) {
    return false;
  }

  hands.getLeftHandRestPose(_restPos, _restQuat);
  _invPivotMat.copy(weaponPivot.matrixWorld).invert();
  weaponPivot.getWorldQuaternion(_invPivotQuat).invert();

  const rawBlend = isPlatformSupport
    ? Math.max(pk.stepUpBlend, pk.vaultBlend)
    : isLedge
      ? pk.ledgeBlend
      : pk.armClimbBlend;
  const b = THREE.MathUtils.clamp(rawBlend, 0, 1);

  _localPos.copy(pk.pkLeftHandWorldPos).applyMatrix4(_invPivotMat);
  _localQuat.multiplyQuaternions(_invPivotQuat, pk.pkLeftHandWorldQuat);

  let effectiveBlend = b;
  const platProg = pk.stepUpBlend >= pk.vaultBlend ? pk.stepUpProgress01 : pk.vaultProgress01;
  if (isPlatformSupport) {
    const su = THREE.MathUtils.clamp(platProg, 0, 1);
    const snapIn = THREE.MathUtils.smoothstep(su, 0, 0.14);
    const snapOut = 1 - THREE.MathUtils.smoothstep(su, 0.72, 1.0);
    effectiveBlend = b * snapIn * snapOut;
  } else if (isLedge && pk.parkourState === 'ledgeClimb') {
    const u = THREE.MathUtils.clamp(pk.ledgeClimbProgress01, 0, 1);
    const snapIn = THREE.MathUtils.smoothstep(u, 0, 0.11);
    const retOut = u > 0.86 ? 1 - THREE.MathUtils.smoothstep(u, 0.86, 1.0) : 1;
    effectiveBlend = b * snapIn * retOut;
  }

  hands.leftHandGroup.position.lerpVectors(_restPos, _localPos, effectiveBlend);
  hands.leftHandGroup.quaternion.slerpQuaternions(_restQuat, _localQuat, effectiveBlend);

  if (effectiveBlend > 0.02) {
    const varElbowBias = pk.climbVariant === 1 ? -0.14 : pk.climbVariant === 2 ? 0.12 : 0;
    hands.setLeftElbowPose(
      (pk.pkLeftElbowRot.x + varElbowBias * 0.6) * effectiveBlend,
      pk.pkLeftElbowRot.y * effectiveBlend,
      (pk.pkLeftElbowRot.z + varElbowBias) * effectiveBlend,
    );
  } else {
    hands.resetLeftElbowPose(dt);
  }

  if (isPlatformSupport) {
    const su = THREE.MathUtils.clamp(platProg, 0, 1);
    const open = su < 0.18
      ? THREE.MathUtils.lerp(0.95, 0.72, THREE.MathUtils.smoothstep(su, 0, 0.18))
      : THREE.MathUtils.lerp(0.72, 0.88, THREE.MathUtils.smoothstep(su, 0.72, 1.0));
    const press = Math.sin(su * Math.PI) * 0.48;
    hands.setPickupHandPose(open * effectiveBlend, press * effectiveBlend);
  } else if (isLedge) {
    const u = THREE.MathUtils.clamp(pk.ledgeClimbProgress01, 0, 1);
    let reachOpen = 0.25;
    let gripGrab = 0.94;
    if (u < 0.16) {
      const t = THREE.MathUtils.smoothstep(u, 0, 0.16);
      reachOpen = THREE.MathUtils.lerp(0.95, 0.25, t);
      gripGrab = THREE.MathUtils.lerp(0.22, 0.94, t);
    } else if (u < 0.46) {
      const openT = THREE.MathUtils.smoothstep(u, 0.30, 0.46);
      reachOpen = THREE.MathUtils.lerp(0.25, 0.90, openT);
      gripGrab = THREE.MathUtils.lerp(0.94, 0.06, openT);
    } else {
      reachOpen = 0.92;
      gripGrab = 0.05;
    }
    hands.setPickupHandPose(reachOpen * effectiveBlend, gripGrab * effectiveBlend);
  } else {
    const cyc = ((pk.armClimbPhase / (Math.PI * 2)) % 1 + 1) % 1;
    const grabbing = cyc >= 0.36 ? 1 : 0;
    hands.setPickupHandPose((1 - grabbing * 0.74) * effectiveBlend, grabbing * 0.94 * effectiveBlend);
  }

  // Empty hand (`bothHandsFree`): drive RIGHT hand too for wall climbs (not needed for 1H platform support)
  if (loadoutSet.handMode === 'bothHandsFree' && !isPlatformSupport && pk.hasPkRightHandPose) {
    hands.getRightHandRestPose(_rightRestPos, _rightRestQuat);
    _localRightPos.copy(pk.pkRightHandWorldPos).applyMatrix4(_invPivotMat);
    _localRightQuat.multiplyQuaternions(_invPivotQuat, pk.pkRightHandWorldQuat);
    hands.rightHandGroup.position.lerpVectors(_rightRestPos, _localRightPos, effectiveBlend);
    hands.rightHandGroup.quaternion.slerpQuaternions(_rightRestQuat, _localRightQuat, effectiveBlend);
    if (effectiveBlend > 0.02) {
      hands.setRightElbowPose(
        pk.pkRightElbowRot.x * effectiveBlend,
        pk.pkRightElbowRot.y * effectiveBlend,
        pk.pkRightElbowRot.z * effectiveBlend,
      );
    } else {
      hands.resetRightElbowPose(dt);
    }
  } else {
    // Every weapon & utility loadout keeps weapon hand locked firmly on grip!
    lockRightHandOnGrip(hands);
  }

  return true;
}

