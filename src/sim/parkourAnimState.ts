// Shared zero-GC parkour & height-tiered traversal animation state mirrored
// directly from PlayerKit (src/fps/playerKit.ts) and wallRunPhysics.ts into
// every armed weapon viewmodel (fpsWeaponView.ts and demoWeapons.ts).
//
// CLIMB HAND LAW (Fix #1):
// - Above-shoulder climbs (> 1.45 m) read PlayerKit's OWN live LeftHandPivot
//   world position, world quaternion, and leftElbowPivot rotation and transform
//   them into the active weaponPivot's local space — exact same target points,
//   exact same orientations (palm DOWN/AWAY on ledge, back of hand to player,
//   forearm entering from bottom-left), ZERO invented/mirrored Euler poses!
// - Waist-height vaults (0.50–1.10 m) use the exact same PlayerKit hand basis
//   (+Z = fingers forward, +Y = knuckles up, -Y = palm down) for a quick, light
//   hood-brush palm plant while keeping the weapon in hand and ready.
// - Chest-height step-ups (1.10–1.45 m) keep BOTH hands on the weapon (fast
//   athletic hop & leg-up scramble — no two-hand pull).
// - Right (weapon) hand ALWAYS stays locked on the weapon's grip through every
//   climb, vault, step-up, wall-run, and wall-slide — the gun NEVER floats handless.

import * as THREE from 'three';
import type { RealisticHandsRig } from '../fps/hands';
import type { ParkourState } from '../fps/playerKit';

export interface ParkourAnimState {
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
  /** 0..1 progress across PlayerKit's 1.08 s 4-beat ledge climb & mantle */
  ledgeClimbProgress01: number;
  /** Continuous phase (radians) during armClimb rung steps */
  armClimbPhase: number;
  /** Continuous running/wall-run stride phase (radians) */
  stridePhase: number;
  /** 0..1 spike decaying after wall step / wall mount / wall run-up */
  wallContactPulse: number;
  /** 0..1 spike decaying after ground landing impact */
  landPulse: number;
  /** Smoothed 0..1 blends matching PlayerKit's animation blends */
  ledgeBlend: number;
  armClimbBlend: number;
  wallRunBlend: number;
  wallRunUpBlend: number;
  wallSlideBlend: number;
  slideBlend: number;
  airBlend: number;

  /** Live world-space left-hand transform copied directly from PlayerKit's LeftHandPivot */
  hasPkLeftHandPose: boolean;
  pkLeftHandWorldPos: THREE.Vector3;
  pkLeftHandWorldQuat: THREE.Quaternion;
  pkLeftElbowRot: THREE.Euler;

  /** Height-tiered fast traversal state (waist vault & chest step-up) */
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
}

export function createDefaultParkourAnimState(): ParkourAnimState {
  return {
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
    armClimbPhase: 0,
    stridePhase: 0,
    wallContactPulse: 0,
    landPulse: 0,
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
  };
}

// Reusable scratch objects (zero per-frame allocations)
const _invPivotMat = new THREE.Matrix4();
const _invPivotQuat = new THREE.Quaternion();
const _localPos = new THREE.Vector3();
const _localQuat = new THREE.Quaternion();
const _restPos = new THREE.Vector3();
const _restQuat = new THREE.Quaternion();
const _rightRestPos = new THREE.Vector3();
const _rightRestQuat = new THREE.Quaternion();
const _worldPos = new THREE.Vector3();
const _worldFwd = new THREE.Vector3();
const _worldUp = new THREE.Vector3();
const _basisX = new THREE.Vector3();
const _basisY = new THREE.Vector3();
const _basisZ = new THREE.Vector3();
const _basisMat = new THREE.Matrix4();
const _worldQuat = new THREE.Quaternion();

/**
 * Guarantees the right (weapon) hand NEVER leaves the weapon's grip during
 * climb, vault, step-up, wall-run, or wall-slide.
 */
export function lockRightHandOnGrip(hands: RealisticHandsRig): void {
  hands.getRightHandRestPose(_rightRestPos, _rightRestQuat);
  hands.rightHandGroup.position.copy(_rightRestPos);
  hands.rightHandGroup.quaternion.copy(_rightRestQuat);
  hands.resetRightElbowPose(0);
}

/**
 * Exact PlayerKit basis conversion (src/fps/playerKit.ts:3473-3491):
 *   +Z_local = fingers forward
 *   +Y_local = knuckles / back of hand (palm = -Y_local)
 *   +X_local = worldUpHint x worldFwd
 */
function convertWorldHandToPivotLocal(
  worldPos: THREE.Vector3,
  worldFwd: THREE.Vector3,
  worldUpHint: THREE.Vector3,
  invPivotMat: THREE.Matrix4,
  invPivotQuat: THREE.Quaternion,
  outLocalPos: THREE.Vector3,
  outLocalQuat: THREE.Quaternion,
): void {
  outLocalPos.copy(worldPos).applyMatrix4(invPivotMat);
  _basisZ.copy(worldFwd).normalize();
  _basisX.crossVectors(worldUpHint, _basisZ);
  if (_basisX.lengthSq() < 1e-6) _basisX.set(1, 0, 0);
  _basisX.normalize();
  _basisY.crossVectors(_basisZ, _basisX).normalize();
  _basisMat.makeBasis(_basisX, _basisY, _basisZ);
  _worldQuat.setFromRotationMatrix(_basisMat);
  outLocalQuat.multiplyQuaternions(invPivotQuat, _worldQuat);
}

/**
 * Drives the FREE LEFT HAND on:
 *  1. Above-shoulder climbs (`ledgeHang`, `ledgeClimb`, `armClimb`, `wallRunUp`)
 *     by mirroring PlayerKit's OWN exact live `LeftHandPivot` world position &
 *     quaternion + `leftElbowPivot.rotation` into `weaponPivot` local space!
 *  2. Waist-height vaults / hood slides (`vaultBlend > 0.02`) with a quick, light
 *     flat-palm hood brush using the exact same PlayerKit hand basis.
 *
 * Caller MUST set `weaponPivot.position` / `weaponPivot.rotation` and call
 * `weaponPivot.updateMatrixWorld(true)` BEFORE invoking this function.
 *
 * Returns true if the free left hand is actively overridden this frame.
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

  const isLedge =
    pk.parkourState === 'ledgeHang' ||
    pk.parkourState === 'ledgeClimb' ||
    pk.ledgeBlend > 0.03;
  const isArmClimb = pk.parkourState === 'armClimb' || pk.armClimbBlend > 0.03;
  const isRunUp = pk.parkourState === 'wallRunUp' || pk.wallRunUpBlend > 0.05;
  const isVault = pk.vaultBlend > 0.02;

  if (!isLedge && !isArmClimb && !isRunUp && !isVault) {
    return false;
  }

  hands.getLeftHandRestPose(_restPos, _restQuat);
  _invPivotMat.copy(weaponPivot.matrixWorld).invert();
  weaponPivot.getWorldQuaternion(_invPivotQuat).invert();

  // -------------------------------------------------------------------------
  // 1. ABOVE-SHOULDER FULL CLIMB / ARM-CLIMB / WALL RUN-UP
  //    Mirror PlayerKit's EXACT world-locked LeftHandPivot & leftElbowPivot!
  // -------------------------------------------------------------------------
  if ((isLedge || isArmClimb || isRunUp) && pk.hasPkLeftHandPose) {
    const rawBlend = isLedge
      ? pk.ledgeBlend
      : isArmClimb
        ? pk.armClimbBlend
        : pk.wallRunUpBlend;
    const b = THREE.MathUtils.clamp(rawBlend, 0, 1);

    // Convert PlayerKit's live LeftHandPivot world transform into THIS weaponPivot's local space
    _localPos.copy(pk.pkLeftHandWorldPos).applyMatrix4(_invPivotMat);
    _localQuat.multiplyQuaternions(_invPivotQuat, pk.pkLeftHandWorldQuat);

    // During final push-off beat of ledge climb (0.86..1.00), smoothly return left hand to weapon grip
    let effectiveBlend = b;
    if (isLedge && pk.parkourState === 'ledgeClimb' && pk.ledgeClimbProgress01 > 0.86) {
      const retT = THREE.MathUtils.smoothstep(pk.ledgeClimbProgress01, 0.86, 1.0);
      effectiveBlend = b * (1 - retT);
    }

    hands.leftHandGroup.position.lerpVectors(_restPos, _localPos, effectiveBlend);
    hands.leftHandGroup.quaternion.slerpQuaternions(_restQuat, _localQuat, effectiveBlend);

    // Mirror PlayerKit's exact leftElbowPivot bend so forearm enters naturally from bottom-left
    if (effectiveBlend > 0.02) {
      hands.setLeftElbowPose(
        pk.pkLeftElbowRot.x * effectiveBlend,
        pk.pkLeftElbowRot.y * effectiveBlend,
        pk.pkLeftElbowRot.z * effectiveBlend,
      );
    } else {
      hands.resetLeftElbowPose(dt);
    }

    // Match PlayerKit's exact finger curl/flat-palm beats (curled over lip -> flat palm mantle)
    if (isLedge) {
      const isHang = pk.parkourState === 'ledgeHang';
      const u = isHang ? 0 : THREE.MathUtils.clamp(pk.ledgeClimbProgress01, 0, 1);
      let reachOpen = 0.28;
      let gripGrab = 0.92;
      if (!isHang) {
        if (u < 0.24) {
          const t = THREE.MathUtils.smoothstep(u, 0, 0.24);
          reachOpen = THREE.MathUtils.lerp(0.95, 0.28, t);
          gripGrab = THREE.MathUtils.lerp(0.20, 0.92, t);
        } else if (u < 0.52) {
          const openT = THREE.MathUtils.smoothstep(u, 0.36, 0.52);
          reachOpen = THREE.MathUtils.lerp(0.28, 0.90, openT);
          gripGrab = THREE.MathUtils.lerp(0.92, 0.05, openT);
        } else {
          // Flat palm planted on top of ledge for lockout mantle press
          reachOpen = 0.92;
          gripGrab = 0.04;
        }
      }
      hands.setPickupHandPose(reachOpen * effectiveBlend, gripGrab * effectiveBlend);
    } else if (isArmClimb) {
      const cyc = ((pk.armClimbPhase / (Math.PI * 2)) % 1 + 1) % 1;
      const grabbing = cyc >= 0.42 ? 1 : 0;
      hands.setPickupHandPose((1 - grabbing * 0.72) * effectiveBlend, grabbing * 0.92 * effectiveBlend);
    } else {
      // Wall run-up: open fingers brushing vertical face
      hands.setPickupHandPose(0.88 * effectiveBlend, 0.10 * effectiveBlend);
    }

    // ALWAYS lock right hand firmly on weapon grip!
    lockRightHandOnGrip(hands);
    return true;
  }

  // -------------------------------------------------------------------------
  // 2. WAIST-HEIGHT VAULT / CAR-HOOD SLIDE-OVER (0.50–1.10 m)
  //    Quick, light flat-palm brush across the top of the block (palm DOWN,
  //    fingers splayed forward, forearm entering from bottom-left), returning
  //    snappily to weapon support grip as player slides off the far side.
  // -------------------------------------------------------------------------
  if (isVault) {
    const u = THREE.MathUtils.clamp(pk.vaultProgress01, 0, 1);
    // Quick reach-plant-release bell: hits hood top fast at u = 0.16, brushes across to u = 0.66, snaps back by 0.95
    const plantBell =
      u < 0.18
        ? THREE.MathUtils.smoothstep(u, 0, 0.18)
        : u < 0.66
          ? 1.0
          : 1.0 - THREE.MathUtils.smoothstep(u, 0.66, 0.96);
    const b = THREE.MathUtils.clamp(pk.vaultBlend * plantBell, 0, 1);

    if (b > 0.01) {
      // Left-side lateral vector perpendicular to vault travel direction
      const rightX = -pk.vaultDirZ;
      const rightZ = pk.vaultDirX;
      const acrossDist = THREE.MathUtils.lerp(0.08, 0.56, THREE.MathUtils.clamp(u / 0.72, 0, 1));
      const latOffset = -0.24; // cleanly left of center, never in screen center

      _worldPos.set(
        pk.vaultContactX + pk.vaultDirX * acrossDist + rightX * latOffset,
        pk.vaultTopY + 0.045,
        pk.vaultContactZ + pk.vaultDirZ * acrossDist + rightZ * latOffset,
      );
      // Fingers point forward along travel direction & slightly inward; palm faces straight DOWN (-Y_local)
      _worldFwd.set(
        pk.vaultDirX * 0.94 + rightX * 0.18,
        -0.14 - u * 0.12,
        pk.vaultDirZ * 0.94 + rightZ * 0.18,
      );
      _worldUp.set(rightX * -0.10, 1.0, rightZ * -0.10);

      convertWorldHandToPivotLocal(
        _worldPos,
        _worldFwd,
        _worldUp,
        _invPivotMat,
        _invPivotQuat,
        _localPos,
        _localQuat,
      );

      hands.leftHandGroup.position.lerpVectors(_restPos, _localPos, b);
      hands.leftHandGroup.quaternion.slerpQuaternions(_restQuat, _localQuat, b);
      hands.setPickupHandPose(0.92 * b, 0.04 * b); // flat open palm brushing the top surface
      // Forearm bends smoothly from bottom-left edge of frame
      hands.setLeftElbowPose((0.18 + u * 0.24) * b, 0.22 * b, 0.06 * b);
      lockRightHandOnGrip(hands);
      return true;
    }
  }

  return false;
}
