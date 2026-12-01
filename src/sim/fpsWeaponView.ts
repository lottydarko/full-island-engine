import * as THREE from 'three';
import { FPS_EYE_HEIGHT_M, FpsBridgeHooks, FpsRayTarget, TrainFrame } from './fpsBridge';
import {
  createSharedWeaponMesh,
  fireSharedWeapon,
  getSharedWeaponSpec,
  SHARED_WEAPON_IDS,
  SHARED_WEAPON_SPECS,
  SharedWeaponFxPool,
  type SharedWeaponId,
  type SharedWeaponSpec,
} from './sharedWeapon';
import { CollisionWorld } from './collisionWorld';
import { buildRealisticHands, type RealisticHandsRig } from '../fps/hands';
import {
  buildRetroSovietSmg,
  buildRusticRussianShotgun,
  buildRusticRussianSmg,
  type RetroWeaponRig,
} from '../fps/russianWeapons';
import {
  applyFreeHandParkourClimb,
  createDefaultParkourAnimState,
  lockRightHandOnGrip,
  type ParkourAnimState,
} from './parkourAnimState';
import {
  createEvaluatedLoadoutParkourPose,
  evaluateLoadoutParkourPose,
  LOADOUT_PARKOUR_SETS,
} from './loadoutParkourAnims';

import { arenaAudio } from './arenaAudio';

export type SharedWeaponSoundEvent =
  | 'fire'
  | 'dry_fire'
  | 'pump'
  | 'reload_start'
  | 'reload_end';

export interface ReloadCameraJolt {
  pitch: number;
  yaw: number;
  roll: number;
  trauma: number;
}

export type MeleeAnimMode =
  | 'none'
  | 'pistol_whip'
  | 'carbine_butt'
  | 'auto_sweep'
  | 'shotgun_pump_strike'
  | 'vx9_smash'
  | 'flashlight_bash'
  | 'weapon_thrust'
  | 'knife_chest'
  | 'knife_overhead'
  | 'knife_underhand'
  | 'knife_slash'
  | 'unarmed_shove'
  | 'stealth_choke'
  | 'head_bash'
  | 'head_stomp'
  | 'grab_hold'
  | 'grab_air'
  | 'choke_lift'
  | 'choke_drive'
  | 'choke_wall'
  | 'choke_twist'
  | 'knife_skull_flurry'
  | 'punch_flurry'
  | 'corpse_throw'
  | 'air_stomp_dive'
  | 'walker_maul'
  | 'lens_wipe';

export interface MeleeHandsAnimState {
  mode: MeleeAnimMode;
  progress01: number;
  targetCamX?: number;
  targetCamY?: number;
  targetCamZ?: number;
  slam01?: number;
  variant?: number;
  phaseVel01?: number;
}

export function isFullExecutionMode(mode: MeleeAnimMode): boolean {
  return (
    mode === 'head_bash' ||
    mode === 'head_stomp' ||
    mode === 'grab_hold' ||
    mode === 'grab_air' ||
    mode === 'choke_lift' ||
    mode === 'choke_drive' ||
    mode === 'choke_wall' ||
    mode === 'choke_twist' ||
    mode === 'knife_skull_flurry' ||
    mode === 'punch_flurry' ||
    mode === 'corpse_throw' ||
    mode === 'air_stomp_dive' ||
    mode === 'walker_maul'
  );
}

const _hbForward = new THREE.Vector3(0.06, -0.34, -0.94).normalize();
const _hbXRaw = new THREE.Vector3(-0.98, 0.08, -0.18);
const _hbX = _hbXRaw.clone().addScaledVector(_hbForward, -_hbXRaw.dot(_hbForward)).normalize();
const _hbY = new THREE.Vector3().crossVectors(_hbForward, _hbX).normalize();
const _hbBasis = new THREE.Matrix4().makeBasis(_hbX, _hbY, _hbForward);
const HEAD_BASH_GRAB_QUAT = new THREE.Quaternion().setFromRotationMatrix(_hbBasis);
const HEAD_BASH_PALM_OFF = new THREE.Vector3(0.0, -0.052, 0.072).applyQuaternion(HEAD_BASH_GRAB_QUAT);

const _thForwardL = new THREE.Vector3(0.24, 0.08, -0.96).normalize();
const _thXRawL = new THREE.Vector3(-0.92, -0.25, -0.28);
const _thXL = _thXRawL.clone().addScaledVector(_thForwardL, -_thXRawL.dot(_thForwardL)).normalize();
const _thYL = new THREE.Vector3().crossVectors(_thForwardL, _thXL).normalize();
const THROAT_GRAB_QUAT_L = new THREE.Quaternion().setFromRotationMatrix(
  new THREE.Matrix4().makeBasis(_thXL, _thYL, _thForwardL),
);

const _thForwardR = new THREE.Vector3(-0.24, 0.08, -0.96).normalize();
const _thXRawR = new THREE.Vector3(-0.92, 0.25, 0.28);
const _thXR = _thXRawR.clone().addScaledVector(_thForwardR, -_thXRawR.dot(_thForwardR)).normalize();
const _thYR = new THREE.Vector3().crossVectors(_thForwardR, _thXR).normalize();
const THROAT_GRAB_QUAT_R = new THREE.Quaternion().setFromRotationMatrix(
  new THREE.Matrix4().makeBasis(_thXR, _thYR, _thForwardR),
);

const _execEuler = new THREE.Euler();
const _execQuatA = new THREE.Quaternion();
const _execQuatB = new THREE.Quaternion();
const _wipePalmOffset = new THREE.Vector3();

function setCameraSpaceLeftPalm(
  hands: RealisticHandsRig,
  camX: number,
  camY: number,
  camZ: number,
  pivotPos: THREE.Vector3,
  grabQuat: THREE.Quaternion,
  leftRestPos: THREE.Vector3,
  leftRestQuat: THREE.Quaternion,
  blend: number,
  tmpVec: THREE.Vector3,
) {
  _wipePalmOffset.set(0.0, -0.052, 0.072).applyQuaternion(grabQuat);
  tmpVec.set(
    camX - _wipePalmOffset.x - pivotPos.x,
    camY - _wipePalmOffset.y - pivotPos.y,
    camZ - _wipePalmOffset.z - pivotPos.z,
  );
  hands.leftHandGroup.position.copy(leftRestPos).lerp(tmpVec, blend);
  hands.leftHandGroup.quaternion.copy(leftRestQuat).slerp(grabQuat, blend);
}

export function applyHeadBashHandsPose(
  hands: RealisticHandsRig,
  mode: 'head_bash' | 'head_stomp',
  u: number,
  pivotPos: THREE.Vector3,
  leftRestPos: THREE.Vector3,
  leftRestQuat: THREE.Quaternion,
  rightRestPos: THREE.Vector3,
  rightRestQuat: THREE.Quaternion,
  canonRightQuat: THREE.Quaternion,
  targetCamPos: THREE.Vector3 | null,
  slam01: number,
  tmpVec: THREE.Vector3,
): void {
  if (mode === 'head_bash') {
    const reach = THREE.MathUtils.smoothstep(u, 0, 0.06);
    // Other hand is completely put away & hidden out of frame.
    hands.rightHandGroup.visible = false;
    hands.rightHandGroup.position.copy(rightRestPos).lerp(tmpVec.set(0.42, -0.72, 0.34), reach);
    hands.rightHandGroup.quaternion.copy(rightRestQuat).slerp(canonRightQuat, reach);
    hands.setRightElbowPose(-0.36 * reach, -0.32 * reach, 0.48 * reach);

    // Bigger violent range of motion: skull-seated grip with natural pitch rock & live elbow flexion.
    const pitchRock = (slam01 - 0.5) * 0.32;
    _execEuler.set(pitchRock, 0, -0.06 * slam01);
    _execQuatA.setFromEuler(_execEuler);
    _execQuatB.multiplyQuaternions(HEAD_BASH_GRAB_QUAT, _execQuatA);

    if (targetCamPos) {
      const gx = THREE.MathUtils.clamp(targetCamPos.x, -0.26, 0.26);
      const gy = THREE.MathUtils.clamp(targetCamPos.y + 0.066, -0.46, 0.08);
      const gz = THREE.MathUtils.clamp(targetCamPos.z + 0.008, -0.62, -0.18);
      _wipePalmOffset.set(0.0, -0.052, 0.072).applyQuaternion(_execQuatB);
      tmpVec.set(
        gx - _wipePalmOffset.x - pivotPos.x,
        gy - _wipePalmOffset.y - pivotPos.y,
        gz - _wipePalmOffset.z - pivotPos.z,
      );
    } else {
      const liftOffset = (1 - slam01) * 0.16;
      tmpVec.set(-0.02, 0.05 + liftOffset - 0.19 * slam01, -0.15 - 0.06 * slam01);
    }
    hands.leftHandGroup.position.copy(leftRestPos).lerp(tmpVec, reach);
    hands.leftHandGroup.quaternion.copy(leftRestQuat).slerp(_execQuatB, reach);
    // Realistic bent alive elbow: clearly flexed on windup (-0.84) and driving cleanly (-0.38) without locking straight!
    const elbowBend = -0.38 - 0.46 * (1 - slam01);
    hands.setLeftElbowPose(elbowBend * reach, 0.18 * reach, (-0.28 - 0.10 * slam01) * reach);
    hands.setHeadBashGripPose(reach, slam01);
  } else {
    const brace = 1 - THREE.MathUtils.smoothstep(u, 0.70, 1);
    const kickImpact = u > 0.25 ? Math.sin(Math.min(1, (u - 0.25) / 0.35) * Math.PI) : 0;
    hands.rightHandGroup.visible = false;
    hands.rightHandGroup.position.copy(rightRestPos).lerp(tmpVec.set(0.42, -0.72, 0.34), brace);
    hands.rightHandGroup.quaternion.copy(rightRestQuat).slerp(canonRightQuat, brace);
    hands.setRightElbowPose(-0.36 * brace, -0.32 * brace, 0.48 * brace);

    hands.leftHandGroup.position
      .copy(leftRestPos)
      .lerp(tmpVec.set(-0.20, -0.26 - 0.05 * kickImpact, -0.02), brace);
    hands.leftHandGroup.quaternion.copy(leftRestQuat).slerp(HEAD_BASH_GRAB_QUAT, brace * 0.35);
    hands.setLeftElbowPose(-0.34 * brace, 0.14 * brace, -0.24 * brace);
    hands.setPickupHandPose(0.55 * brace, 0.25 * brace);
  }
}

export function applyLensWipeHandsPose(
  hands: RealisticHandsRig,
  u: number,
  pivotPos: THREE.Vector3,
  leftRestPos: THREE.Vector3,
  leftRestQuat: THREE.Quaternion,
  tmpVec: THREE.Vector3,
): void {
  const reach = Math.sin(Math.PI * Math.min(1, u * 1.06));
  const sweepT = u * u * (3 - 2 * u);
  // Camera-space wipe right across the center of the lens so user clearly sees glove & forearm drag blood away!
  const camX = THREE.MathUtils.lerp(-0.23, 0.23, sweepT);
  const camY = -0.025 + Math.sin(u * Math.PI) * 0.032;
  const camZ = -0.215;
  _execEuler.set(-1.38 * reach, (0.28 - 0.42 * sweepT) * reach, (-0.52 + 0.56 * sweepT) * reach);
  _execQuatA.setFromEuler(_execEuler);
  _execQuatB.multiplyQuaternions(leftRestQuat, _execQuatA);
  tmpVec.set(camX - pivotPos.x, camY - pivotPos.y, camZ - pivotPos.z);
  hands.leftHandGroup.position.copy(leftRestPos).lerp(tmpVec, reach);
  hands.leftHandGroup.quaternion.copy(leftRestQuat).slerp(_execQuatB, reach);
  hands.setLeftElbowPose(-0.62 * reach, (0.36 - 0.22 * sweepT) * reach, -0.34 * reach);
  hands.setPickupHandPose(0.88 * reach, 0.02);
}

export function applyExecutionHandsPose(
  hands: RealisticHandsRig,
  mode: MeleeAnimMode,
  u: number,
  variant: number,
  slam01: number,
  pivotPos: THREE.Vector3,
  leftRestPos: THREE.Vector3,
  leftRestQuat: THREE.Quaternion,
  rightRestPos: THREE.Vector3,
  rightRestQuat: THREE.Quaternion,
  canonLeftPos: THREE.Vector3,
  canonLeftQuat: THREE.Quaternion,
  canonRightPos: THREE.Vector3,
  canonRightQuat: THREE.Quaternion,
  targetCamPos: THREE.Vector3 | null,
  tmpVec: THREE.Vector3,
): void {
  if (mode === 'head_bash' || mode === 'head_stomp') {
    applyHeadBashHandsPose(
      hands,
      mode,
      u,
      pivotPos,
      leftRestPos,
      leftRestQuat,
      rightRestPos,
      rightRestQuat,
      canonRightQuat,
      targetCamPos,
      slam01,
      tmpVec,
    );
    return;
  }

  const tx = targetCamPos ? THREE.MathUtils.clamp(targetCamPos.x, -0.24, 0.24) : 0;
  const ty = targetCamPos ? THREE.MathUtils.clamp(targetCamPos.y, -0.36, 0.14) : -0.04;
  const tz = targetCamPos ? THREE.MathUtils.clamp(targetCamPos.z, -0.62, -0.22) : -0.34;

  if (mode === 'grab_hold') {
    const reach = THREE.MathUtils.smoothstep(u, 0, 0.14);
    hands.rightHandGroup.visible = false;
    setCameraSpaceLeftPalm(hands, tx, ty - 0.04, tz + 0.02, pivotPos, THROAT_GRAB_QUAT_L, leftRestPos, leftRestQuat, reach, tmpVec);
    hands.setLeftElbowPose(-0.56 * reach, 0.18 * reach, -0.24 * reach);
    hands.setThroatGripPose('left', reach, 0.35);
  } else if (mode === 'grab_air') {
    // Tier 3 whiff past ~1.8 m hard cap: reach out fast, close empty fingers, pull back fast.
    hands.rightHandGroup.visible = false;
    const extend = u < 0.38 ? THREE.MathUtils.smoothstep(u, 0, 0.38) : 1 - THREE.MathUtils.smoothstep(u, 0.56, 1.0);
    const snap = u >= 0.30 && u <= 0.68 ? Math.sin(((u - 0.30) / 0.38) * Math.PI) : 0;
    setCameraSpaceLeftPalm(hands, -0.02, -0.04, -0.22 - 0.24 * extend, pivotPos, THROAT_GRAB_QUAT_L, leftRestPos, leftRestQuat, extend, tmpVec);
    hands.setLeftElbowPose((-0.26 - 0.34 * extend) * extend, 0.10, -0.18);
    hands.setPickupHandPose(extend * (1 - snap * 0.75), snap * 0.96);
  } else if (mode === 'choke_lift') {
    const reach = THREE.MathUtils.smoothstep(u, 0, 0.08);
    const struggle = Math.max(0, 1 - u * 1.15);
    const shake = Math.sin(u * 42) * 0.012 * struggle;
    hands.rightHandGroup.visible = false;
    setCameraSpaceLeftPalm(hands, tx + shake, ty - 0.06 + 0.04 * Math.min(1, u * 3), tz + 0.02, pivotPos, THROAT_GRAB_QUAT_L, leftRestPos, leftRestQuat, reach, tmpVec);
    hands.setLeftElbowPose(-0.48 - 0.18 * Math.sin(u * 20) * struggle, 0.16, -0.22);
    hands.setThroatGripPose('left', reach, 0.45 + 0.45 * Math.sin(u * 24) * struggle);
  } else if (mode === 'choke_drive' || mode === 'choke_wall' || mode === 'choke_twist') {
    const reach = THREE.MathUtils.smoothstep(u, 0, 0.08);
    const struggle = Math.max(0, 1 - u * 1.15);
    const jitter = Math.sin(u * 38) * 0.010 * struggle;
    const twistRoll = mode === 'choke_twist' ? Math.sin(u * 22) * 0.28 * (0.4 + 0.6 * struggle) : 0;
    hands.rightHandGroup.visible = true;
    _execEuler.set(mode === 'choke_drive' ? -0.18 : 0.05, 0, twistRoll);
    _execQuatA.setFromEuler(_execEuler);
    _execQuatB.multiplyQuaternions(THROAT_GRAB_QUAT_L, _execQuatA);
    setCameraSpaceLeftPalm(hands, tx - 0.052 + jitter, ty - 0.06, tz + 0.02, pivotPos, _execQuatB, leftRestPos, leftRestQuat, reach, tmpVec);

    _execQuatB.multiplyQuaternions(THROAT_GRAB_QUAT_R, _execQuatA);
    tmpVec.set(tx + 0.052 + jitter - pivotPos.x, ty - 0.06 - pivotPos.y, tz + 0.02 - pivotPos.z);
    hands.rightHandGroup.position.copy(rightRestPos).lerp(tmpVec, reach);
    hands.rightHandGroup.quaternion.copy(rightRestQuat).slerp(_execQuatB, reach);
    hands.setLeftElbowPose(-0.56 * reach, 0.22 * reach, -0.34 * reach);
    hands.setRightElbowPose(-0.56 * reach, -0.22 * reach, 0.34 * reach);
    hands.setThroatGripPose('both', reach, 0.55 + 0.4 * struggle);
  } else if (mode === 'knife_skull_flurry') {
    // 1G: Left hand braces skull in full-contact wrap grip; right hand plunges rapid violent knife stabs!
    const reach = THREE.MathUtils.smoothstep(u, 0, 0.06);
    hands.rightHandGroup.visible = true;
    setCameraSpaceLeftPalm(hands, tx - 0.02, ty + 0.068, tz + 0.01, pivotPos, HEAD_BASH_GRAB_QUAT, leftRestPos, leftRestQuat, reach, tmpVec);
    hands.setLeftElbowPose(-0.52 * reach, 0.16 * reach, -0.24 * reach);
    hands.setHeadBashGripPose(reach, 0.85);

    const stabUpY = ty + 0.20 + ((variant % 3) - 1) * 0.025;
    const stabUpX = tx + 0.15 + ((variant % 2 === 0 ? 1 : -1) * 0.03);
    const stabDownX = tx + 0.02 + ((variant % 3) - 1) * 0.018;
    const stabDownY = ty + 0.065;
    const stabDownZ = tz + 0.015;
    const cx = THREE.MathUtils.lerp(stabUpX, stabDownX, slam01);
    const cy = THREE.MathUtils.lerp(stabUpY, stabDownY, slam01);
    const cz = THREE.MathUtils.lerp(tz + 0.09, stabDownZ, slam01);
    tmpVec.set(cx - pivotPos.x, cy - pivotPos.y, cz - pivotPos.z);
    hands.rightHandGroup.position.copy(rightRestPos).lerp(tmpVec, reach);
    _execEuler.set((-0.75 - 0.58 * slam01) * reach, ((variant % 3) - 1) * 0.18, (-0.18 - 0.22 * slam01) * reach);
    _execQuatA.setFromEuler(_execEuler);
    _execQuatB.multiplyQuaternions(canonRightQuat, _execQuatA);
    hands.rightHandGroup.quaternion.copy(rightRestQuat).slerp(_execQuatB, reach);
    hands.setRightElbowPose((-0.42 - 0.45 * (1 - slam01)) * reach, -0.22 * reach, 0.34 * reach);
    hands.setFistPose('right', reach);
  } else if (mode === 'punch_flurry') {
    // 1I: Fast, loud, violent alternating hooks/crosses into victim head
    const reach = THREE.MathUtils.smoothstep(u, 0, 0.06);
    const isRight = variant % 2 === 1;
    const ext = slam01;
    hands.rightHandGroup.visible = true;
    const lPunch = isRight ? 0.12 : ext;
    const rPunch = isRight ? ext : 0.12;
    const lTarget = tmpVec.set(
      THREE.MathUtils.lerp(-0.18, tx - 0.02, lPunch) - pivotPos.x,
      THREE.MathUtils.lerp(-0.16, ty + 0.02, lPunch) - pivotPos.y,
      THREE.MathUtils.lerp(-0.18, tz - 0.06, lPunch) - pivotPos.z,
    );
    hands.leftHandGroup.position.copy(leftRestPos).lerp(lTarget, reach);
    _execEuler.set(-0.35 * lPunch, 0.22 * lPunch, -0.45 * lPunch);
    _execQuatA.setFromEuler(_execEuler);
    _execQuatB.multiplyQuaternions(canonLeftQuat, _execQuatA);
    hands.leftHandGroup.quaternion.copy(leftRestQuat).slerp(_execQuatB, reach);
    hands.setLeftElbowPose(-0.46 * (1 - 0.5 * lPunch), 0.18, -0.28);

    const rTargetX = THREE.MathUtils.lerp(0.18, tx + 0.02, rPunch) - pivotPos.x;
    const rTargetY = THREE.MathUtils.lerp(-0.16, ty + 0.02, rPunch) - pivotPos.y;
    const rTargetZ = THREE.MathUtils.lerp(-0.18, tz - 0.06, rPunch) - pivotPos.z;
    tmpVec.set(rTargetX, rTargetY, rTargetZ);
    hands.rightHandGroup.position.copy(rightRestPos).lerp(tmpVec, reach);
    _execEuler.set(-0.35 * rPunch, -0.22 * rPunch, 0.45 * rPunch);
    _execQuatA.setFromEuler(_execEuler);
    _execQuatB.multiplyQuaternions(canonRightQuat, _execQuatA);
    hands.rightHandGroup.quaternion.copy(rightRestQuat).slerp(_execQuatB, reach);
    hands.setRightElbowPose(-0.46 * (1 - 0.5 * rPunch), -0.18, 0.28);
    hands.setFistPose('both', reach);
  } else if (mode === 'corpse_throw') {
    const shove = u < 0.35 ? -THREE.MathUtils.smoothstep(u, 0, 0.35) * 0.35 : THREE.MathUtils.smoothstep(u, 0.35, 0.85);
    const sideDir = variant !== 0 ? Math.sign(variant) * 0.20 * shove : 0;
    hands.rightHandGroup.visible = true;
    tmpVec.set(canonLeftPos.x - 0.04 + sideDir, canonLeftPos.y + 0.08 * shove, canonLeftPos.z - 0.28 * shove);
    hands.leftHandGroup.position.copy(leftRestPos).lerp(tmpVec, 0.92);
    tmpVec.set(canonRightPos.x + 0.04 + sideDir, canonRightPos.y + 0.08 * shove, canonRightPos.z - 0.28 * shove);
    hands.rightHandGroup.position.copy(rightRestPos).lerp(tmpVec, 0.92);
    hands.setLeftElbowPose(-0.45 + 0.28 * shove, 0.14, -0.22);
    hands.setRightElbowPose(-0.45 + 0.28 * shove, -0.14, 0.22);
    hands.setPickupHandPose(0.95, shove > 0.2 ? 0.1 : 0.85);
  } else if (mode === 'air_stomp_dive') {
    const tuck = Math.min(1, u * 3);
    hands.rightHandGroup.visible = true;
    hands.leftHandGroup.position.copy(leftRestPos).lerp(tmpVec.set(canonLeftPos.x - 0.10, canonLeftPos.y - 0.12, canonLeftPos.z + 0.04), tuck);
    hands.rightHandGroup.position.copy(rightRestPos).lerp(tmpVec.set(canonRightPos.x + 0.10, canonRightPos.y - 0.12, canonRightPos.z + 0.04), tuck);
    hands.setLeftElbowPose(-0.55 * tuck, 0.15, -0.35);
    hands.setRightElbowPose(-0.55 * tuck, -0.15, 0.35);
    hands.setFistPose('both', tuck * 0.85);
  } else if (mode === 'walker_maul') {
    // 1M: Pinned supine defensive hands bracing/flinching against straddling Shadow Walker
    const brace = THREE.MathUtils.smoothstep(u, 0, 0.10);
    const flinch = Math.sin(u * 28) * 0.018 * (0.4 + 0.6 * slam01);
    const recoil = slam01 * 0.065;
    hands.rightHandGroup.visible = true;
    tmpVec.set(
      canonLeftPos.x - 0.05 + flinch - recoil * 0.4,
      canonLeftPos.y + 0.14 - recoil * 0.8,
      canonLeftPos.z - 0.12 + recoil * 0.6,
    );
    hands.leftHandGroup.position.copy(leftRestPos).lerp(tmpVec, brace);
    _execEuler.set(0.32 + slam01 * 0.24, 0.35, -0.52);
    _execQuatA.setFromEuler(_execEuler);
    _execQuatB.multiplyQuaternions(canonLeftQuat, _execQuatA);
    hands.leftHandGroup.quaternion.copy(leftRestQuat).slerp(_execQuatB, brace);

    tmpVec.set(
      canonRightPos.x + 0.05 - flinch + recoil * 0.4,
      canonRightPos.y + 0.14 - recoil * 0.8,
      canonRightPos.z - 0.12 + recoil * 0.6,
    );
    hands.rightHandGroup.position.copy(rightRestPos).lerp(tmpVec, brace);
    _execEuler.set(0.32 + slam01 * 0.24, -0.35, 0.52);
    _execQuatA.setFromEuler(_execEuler);
    _execQuatB.multiplyQuaternions(canonRightQuat, _execQuatA);
    hands.rightHandGroup.quaternion.copy(rightRestQuat).slerp(_execQuatB, brace);

    hands.setLeftElbowPose(-0.72 - 0.25 * slam01, 0.22, -0.38);
    hands.setRightElbowPose(-0.72 - 0.25 * slam01, -0.22, 0.38);
    hands.setPickupHandPose(0.85 * brace, 0.25 + 0.45 * slam01);
  }
}

export interface ShortCombatKnifeRig {
  root: THREE.Group;
  dispose: () => void;
}

/** Compact ~0.24m tactical combat knife (polymer grip + steel crossguard + 13cm clip-point blade — never a long blade/katana). */
export function buildShortCombatKnife(): ShortCombatKnifeRig {
  const root = new THREE.Group();
  root.name = 'ShortCombatKnife';
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const handleMat = new THREE.MeshStandardMaterial({
    color: 0x16191e,
    roughness: 0.78,
    metalness: 0.12,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x3b424c,
    roughness: 0.34,
    metalness: 0.86,
  });
  const edgeMat = new THREE.MeshStandardMaterial({
    color: 0x9aa4b0,
    roughness: 0.22,
    metalness: 0.92,
  });
  mats.push(handleMat, steelMat, edgeMat);

  // Textured rubberized handle sitting cleanly inside leftPalmSocket (-0.05..+0.05 along +Y)
  const gripGeo = new THREE.BoxGeometry(0.018, 0.104, 0.025);
  geos.push(gripGeo);
  const grip = new THREE.Mesh(gripGeo, handleMat);
  grip.position.set(0, 0, 0);
  root.add(grip);

  // Ribbed tang rings
  const ribGeo = new THREE.BoxGeometry(0.020, 0.008, 0.027);
  geos.push(ribGeo);
  for (let i = -2; i <= 2; i++) {
    const rib = new THREE.Mesh(ribGeo, handleMat);
    rib.position.set(0, i * 0.017, 0);
    root.add(rib);
  }

  // Pommel cap
  const pommelGeo = new THREE.BoxGeometry(0.019, 0.014, 0.028);
  geos.push(pommelGeo);
  const pommel = new THREE.Mesh(pommelGeo, steelMat);
  pommel.position.set(0, -0.056, 0);
  root.add(pommel);

  // Compact crossguard
  const guardGeo = new THREE.BoxGeometry(0.022, 0.010, 0.044);
  geos.push(guardGeo);
  const guard = new THREE.Mesh(guardGeo, steelMat);
  guard.position.set(0, 0.054, 0.002);
  root.add(guard);

  // Short 13cm blade body + keen edge bevel
  const bladeGeo = new THREE.BoxGeometry(0.0042, 0.108, 0.022);
  geos.push(bladeGeo);
  const blade = new THREE.Mesh(bladeGeo, steelMat);
  blade.position.set(0, 0.112, 0);
  root.add(blade);

  const edgeGeo = new THREE.BoxGeometry(0.0022, 0.112, 0.006);
  geos.push(edgeGeo);
  const edge = new THREE.Mesh(edgeGeo, edgeMat);
  edge.position.set(0, 0.112, 0.011);
  root.add(edge);

  // Tapered clip-point tip (total knife length ~0.24m)
  const tipGeo = new THREE.ConeGeometry(0.012, 0.036, 4);
  geos.push(tipGeo);
  const tip = new THREE.Mesh(tipGeo, edgeMat);
  tip.scale.set(0.24, 1.0, 0.92);
  tip.position.set(0, 0.180, -0.002);
  root.add(tip);

  return {
    root,
    dispose: () => {
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
    },
  };
}

export interface FpsWeaponViewCallbacks {
  getRayTargets: (origin: THREE.Vector3, radiusM: number) => FpsRayTarget[];
  collisionWorld: CollisionWorld;
  fxPool: SharedWeaponFxPool;
  onHitNpc: (
    agentId: string,
    damage: number,
    shooterPos: THREE.Vector3,
    hitPoint?: THREE.Vector3,
  ) => void;
  onPlayShotSound: (weaponId?: SharedWeaponId) => void;
  /** Real kit audio events routed straight to src/fps/fpsAudio.ts via soundEvents.ts */
  onSoundEvent?: (event: SharedWeaponSoundEvent, weaponId: SharedWeaponId) => void;
  /** When true, mount real kit weapon rigs (src/fps/russianWeapons.ts) held by kit hands (src/fps/hands.ts). */
  useKitHands?: boolean;
  maxAnisotropy?: number;
  /** When true, external 6-slot director owns Digit1-6 switching. */
  disableDirectKeybinds?: boolean;
  /** Flat floor Y override for standalone room. */
  flatFloorY?: number;
  /** District tag override so standalone room never queries island map districts. */
  districtTagOverride?: string;
}

export type VehicleHandsAnimMode =
  | 'none'
  | 'usurp'
  | 'break_in'
  | 'throw'
  | 'bag_skim'
  | 'snatch_struggle'
  | 'sniff'
  | 'trunk_load'
  | 'trunk_unload'
  | 'carry_parcel';

export interface VehicleHandsAnimState {
  mode: VehicleHandsAnimMode;
  progress01: number;
}

export interface FpsWeaponViewHandles {
  hooks: FpsBridgeHooks;
  isDrawn: () => boolean;
  isActive: () => boolean;
  toggleDraw: () => boolean;
  holsterImmediate: () => void;
  selectWeapon: (weaponId: SharedWeaponId) => SharedWeaponId;
  getWeaponId: () => SharedWeaponId;
  getWeaponSpec: () => SharedWeaponSpec;
  getSightLineY: () => number;
  getAmmoState: () => { ammoInMag: number; magazineSize: number; reloading: boolean };
  setAdsBlend: (ads01: number) => void;
  setSmokingLower: (lower01: number) => void;
  setHijackPull: (pull01: number) => void;
  setVehicleAnimState: (state: VehicleHandsAnimState) => void;
  setInVehicleMode: (inCar: boolean) => void;
  setMeleeAnimState: (state: MeleeHandsAnimState) => void;
  /** Bloody gloves/jacket (item 11): spike the shared bloodiness parameter 0..1 */
  addHandBlood: (amount: number) => void;
  setDamageMultiplier: (mult: number) => void;
  setParkourState: (state: Readonly<ParkourAnimState>) => void;
  setMutedRealism: (enabled: boolean) => void;
  consumeReloadJolt: (out: ReloadCameraJolt) => boolean;
  getReloadCameraTilt: (out: { pitch: number; roll: number }) => void;
  triggerFire: () => boolean;
  triggerReload: () => void;
  update: (
    dt: number,
    elapsed: number,
    camera: THREE.PerspectiveCamera,
    walkSpeedKmh: number,
  ) => void;
  dispose: () => void;
}

interface WeaponSlotView {
  id: SharedWeaponId;
  mesh: THREE.Group;
  kitRig: RetroWeaponRig | null;
  muzzleObj: THREE.Object3D;
  pumpForend: THREE.Object3D | null;
  pumpForendRestZ: number;
}

/**
 * First-person weapons viewmodel + shared arsenal firing controller
 * (1 = Service Carbine / AK-74M, 2 = Full-Auto Carbine / PP-41 Drum, 3 = Pump Shotgun / KS-23 Vostok).
 * When useKitHands is true, uses the real kit weapon rigs from src/fps/russianWeapons.ts
 * held by src/fps/hands.ts at exact PlayerKit hip/ADS coordinates with per-weapon reload choreography.
 */
export function createFpsWeaponView(
  camera: THREE.PerspectiveCamera,
  callbacks: FpsWeaponViewCallbacks,
): FpsWeaponViewHandles {
  const viewRoot = new THREE.Group();
  viewRoot.name = 'FpsWeaponViewRoot';
  viewRoot.visible = false;
  camera.add(viewRoot);

  const weaponPivot = new THREE.Group();
  viewRoot.add(weaponPivot);

  const useKitHands = callbacks.useKitHands === true;
  const maxAniso = callbacks.maxAnisotropy ?? 4;
  let inVehicleMode = false;

  const slots: Record<SharedWeaponId, WeaponSlotView> = {} as Record<
    SharedWeaponId,
    WeaponSlotView
  >;
  const ammoByWeapon: Record<SharedWeaponId, number> = {
    service_carbine: SHARED_WEAPON_SPECS.service_carbine.magazineSize,
    full_auto_carbine: SHARED_WEAPON_SPECS.full_auto_carbine.magazineSize,
    pump_shotgun: SHARED_WEAPON_SPECS.pump_shotgun.magazineSize,
  };

  if (useKitHands) {
    // Real kit weapons from src/fps/russianWeapons.ts mounted at (0, 0, 0) inside weaponPivot,
    // matching PlayerKit's exact coordinate frame (-Z forward, grip at origin) so hands lock cleanly!
    const kitBuilders: Record<SharedWeaponId, () => RetroWeaponRig> = {
      service_carbine: () => buildRetroSovietSmg(maxAniso),
      full_auto_carbine: () => buildRusticRussianSmg(maxAniso),
      pump_shotgun: () => buildRusticRussianShotgun(maxAniso),
    };
    for (const id of SHARED_WEAPON_IDS) {
      const kitRig = kitBuilders[id]();
      kitRig.root.visible = id === 'service_carbine';
      kitRig.setMuzzleFlash(0);
      kitRig.setFlashlightOn(false);
      weaponPivot.add(kitRig.root);
      slots[id] = {
        id,
        mesh: kitRig.root,
        kitRig,
        muzzleObj: kitRig.muzzleTip,
        pumpForend: kitRig.pumpGroup ?? null,
        pumpForendRestZ: 0,
      };
    }
  } else {
    weaponPivot.position.set(0.21, -0.20, -0.42);
    for (const id of SHARED_WEAPON_IDS) {
      const mesh = createSharedWeaponMesh(0.86, id);
      mesh.rotation.y = Math.PI;
      mesh.visible = id === 'service_carbine';
      weaponPivot.add(mesh);

      const muzzleObj = mesh.getObjectByName('MuzzleAnchor') ?? mesh;
      const pumpForend = mesh.getObjectByName('PumpForend') ?? null;
      slots[id] = {
        id,
        mesh,
        kitRig: null,
        muzzleObj,
        pumpForend,
        pumpForendRestZ: pumpForend ? pumpForend.position.z : 0.31,
      };
    }
  }

  let kitHands: RealisticHandsRig | null = null;
  let shortKnife: ShortCombatKnifeRig | null = null;
  let leftArm: THREE.Group | null = null;
  const _kitLeftRestPos = new THREE.Vector3();
  const _kitLeftRestQuat = new THREE.Quaternion();
  const _kitRightRestPos = new THREE.Vector3();
  const _kitRightRestQuat = new THREE.Quaternion();
  const _reloadMagQuat = new THREE.Quaternion();
  const _reloadOverhandQuat = new THREE.Quaternion();
  const _reloadShellQuat = new THREE.Quaternion();
  const _tmpOffset = new THREE.Vector3();

  if (useKitHands) {
    kitHands = buildRealisticHands('medium', maxAniso);
    kitHands.setStance('smg');
    kitHands.getLeftHandRestPose(_kitLeftRestPos, _kitLeftRestQuat);
    kitHands.getRightHandRestPose(_kitRightRestPos, _kitRightRestQuat);
    kitHands.getReloadHandQuat('magGrip', _reloadMagQuat);
    kitHands.getReloadHandQuat('overhandPinch', _reloadOverhandQuat);
    kitHands.getReloadHandQuat('shellFeed', _reloadShellQuat);
    kitHands.leftHandGroup.position.copy(_kitLeftRestPos);
    kitHands.leftHandGroup.quaternion.copy(_kitLeftRestQuat);
    kitHands.rightHandGroup.position.copy(_kitRightRestPos);
    kitHands.rightHandGroup.quaternion.copy(_kitRightRestQuat);
    shortKnife = buildShortCombatKnife();
    shortKnife.root.visible = false;
    kitHands.leftPalmSocket.add(shortKnife.root);
    // Mounted at (0, 0, 0) in weaponPivot — exact same frame as all kit weapons!
    weaponPivot.add(kitHands.root);
  } else {
    const sleeveMat = new THREE.MeshStandardMaterial({
      color: '#1e242d',
      emissive: '#0c1118',
      emissiveIntensity: 0.35,
      roughness: 0.72,
      metalness: 0.1,
    });
    const gloveMat = new THREE.MeshStandardMaterial({
      color: '#161b22',
      emissive: '#0a0f16',
      emissiveIntensity: 0.3,
      roughness: 0.52,
      metalness: 0.16,
    });
    const knuckleMat = new THREE.MeshStandardMaterial({
      color: '#2d343e',
      emissive: '#0f1620',
      emissiveIntensity: 0.25,
      roughness: 0.4,
      metalness: 0.32,
    });

    const rightArm = new THREE.Group();
    const rForearm = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.044, 0.34, 10), sleeveMat);
    rForearm.rotation.x = Math.PI * 0.46;
    rForearm.rotation.z = -0.16;
    rForearm.position.set(0.045, -0.095, 0.18);
    rightArm.add(rForearm);
    const rPalm = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.068, 0.062), gloveMat);
    rPalm.position.set(0.004, -0.038, 0.012);
    rPalm.rotation.x = 0.24;
    rightArm.add(rPalm);
    const rKnuckle = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.018, 0.022), knuckleMat);
    rKnuckle.position.set(0.004, -0.014, -0.012);
    rightArm.add(rKnuckle);
    weaponPivot.add(rightArm);

    leftArm = new THREE.Group();
    const lForearm = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.043, 0.38, 10), sleeveMat);
    lForearm.rotation.x = Math.PI * 0.41;
    lForearm.rotation.z = 0.42;
    lForearm.rotation.y = 0.36;
    lForearm.position.set(-0.145, -0.105, -0.035);
    leftArm.add(lForearm);
    const lPalm = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.052, 0.072), gloveMat);
    lPalm.position.set(-0.012, -0.012, -0.235);
    lPalm.rotation.z = 0.28;
    leftArm.add(lPalm);
    const lKnuckle = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.016, 0.024), knuckleMat);
    lKnuckle.position.set(-0.024, -0.028, -0.235);
    leftArm.add(lKnuckle);
    weaponPivot.add(leftArm);
  }

  // State
  let currentWeaponId: SharedWeaponId = 'service_carbine';
  let active = false;
  let mode: 'driving' | 'onFoot' | 'train' = 'driving';
  let drawn = true;
  let drawFrac = 0;
  let adsBlend = 0;
  let smokingLower = 0;
  let hijackPull = 0;
  let vehicleAnimMode: VehicleHandsAnimMode = 'none';
  let vehicleAnimProgress = 0;
  let meleeAnimMode: MeleeAnimMode = 'none';
  let meleeAnimProgress = 0;
  let meleeTargetCamValid = false;
  const meleeTargetCamPos = new THREE.Vector3();
  let meleeSlam01 = 0;
  let meleeVariant = 0;
  let meleePhaseVel = 0;
  let prevMeleeAnimMode: MeleeAnimMode = 'none';
  let execExitRedraw = 0;

  // BLOODY GLOVES + JACKET (Muse pass, item 11): ONE bloodiness parameter
  // (0..1) drives the shared hand-rig materials — skin + glove leather at
  // full share, jacket sleeves at a lighter share (0.55). Spikes on events
  // (head bash, point-blank kills), decays over ~16 s back to clean. Tint is
  // a color lerp toward dark blood + a roughness drop (wet sheen); original
  // values are captured once and restored exactly as blood01 reaches 0.
  let handBlood01 = 0;
  const BLOOD_TINT = new THREE.Color(0x4d0803);
  const bloodMats: Array<{
    mat: THREE.MeshPhysicalMaterial;
    color: THREE.Color;
    rough: number;
    share: number;
  }> = [];
  let bloodMatsReady = false;
  const ensureBloodMats = () => {
    if (bloodMatsReady || !kitHands) return;
    bloodMatsReady = true;
    const reg = (mat: THREE.MeshPhysicalMaterial | undefined, share: number) => {
      if (mat) bloodMats.push({ mat, color: mat.color.clone(), rough: mat.roughness, share });
    };
    reg(kitHands.skinMat, 1.0);
    reg(kitHands.leatherMat, 0.85);
    reg(kitHands.sleeveMat, 0.55);
  };
  const updateHandBlood = (dt: number) => {
    if (handBlood01 <= 0 && bloodMats.length === 0) return;
    ensureBloodMats();
    if (handBlood01 > 0) {
      handBlood01 = Math.max(0, handBlood01 - dt / 16);
    }
    for (let i = 0; i < bloodMats.length; i++) {
      const b = bloodMats[i];
      const t = THREE.MathUtils.clamp(handBlood01 * b.share, 0, 1);
      b.mat.color.copy(b.color).lerp(BLOOD_TINT, t * 0.62);
      b.mat.roughness = Math.max(0.18, b.rough - t * 0.3);
    }
  };
  let damageMultiplier = 1.0;
  let parkourState: Readonly<ParkourAnimState> = createDefaultParkourAnimState();
  let recoilKick = 0;
  let triggerPull = 0;
  let slidePos = 0;
  let flashTimer = 0;
  let fireHeat = 0;
  let fireCooldown = 0;
  let pumpTimer = 0;
  let pumpSoundPlayed = false;
  let reloadPumpPlayed = false;
  let reloadStageMask = 0;
  let reloadShellCountPlayed = 0;
  const pendingJolt: ReloadCameraJolt = { pitch: 0, yaw: 0, roll: 0, trauma: 0 };
  let hasPendingJolt = false;
  let lastShotAtMs = -Infinity;
  let lastDryFireAtMs = -Infinity;
  let reloadTimer = 0;
  let swayPhase = 0;
  let trainSpeedMps = 0;
  let trainYawRate = 0;
  let trainSeated = false;

  const pushReloadJolt = (pitch: number, yaw: number, roll: number, trauma: number) => {
    pendingJolt.pitch += pitch;
    pendingJolt.yaw += yaw;
    pendingJolt.roll += roll;
    pendingJolt.trauma = Math.min(1, pendingJolt.trauma + trauma);
    hasPendingJolt = true;
  };

  const _rayDir = new THREE.Vector3();
  const _muzzleWorld = new THREE.Vector3();
  const _parkourPose = createEvaluatedLoadoutParkourPose();
  const _leftHandRotEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  const _leftHandShiftQuat = new THREE.Quaternion();
  const _leftHandTargetQuat = new THREE.Quaternion();

  const resetWeaponMechanicalParts = (slot: WeaponSlotView) => {
    if (slot.kitRig) {
      slot.kitRig.magazineGroup.position.set(0, 0, 0);
      slot.kitRig.magazineGroup.rotation.set(0, 0, 0);
      slot.kitRig.setSlideOffset(0);
      slot.kitRig.setPumpOffset?.(0);
      slot.kitRig.setMuzzleFlash(0);
      if (slot.kitRig.shellInsertMesh) {
        slot.kitRig.shellInsertMesh.visible = false;
        slot.kitRig.shellInsertMesh.position.set(0, -0.026, -0.075);
      }
    } else if (slot.pumpForend) {
      slot.pumpForend.position.z = slot.pumpForendRestZ;
    }
  };

  const syncKitHandStance = (wid: SharedWeaponId) => {
    if (!kitHands) return;
    kitHands.setStance(wid === 'pump_shotgun' ? 'shotgun' : 'smg');
    kitHands.getLeftHandRestPose(_kitLeftRestPos, _kitLeftRestQuat);
    kitHands.getRightHandRestPose(_kitRightRestPos, _kitRightRestQuat);
    kitHands.leftHandGroup.position.copy(_kitLeftRestPos);
    kitHands.leftHandGroup.quaternion.copy(_kitLeftRestQuat);
    kitHands.rightHandGroup.position.copy(_kitRightRestPos);
    kitHands.rightHandGroup.quaternion.copy(_kitRightRestQuat);
    kitHands.resetLeftElbowPose(0);
    kitHands.resetRightElbowPose(0);
    kitHands.setLeftHandReloadPose(0, 0);
  };

  const selectWeapon = (weaponId: SharedWeaponId): SharedWeaponId => {
    if (!slots[weaponId]) return currentWeaponId;
    if (weaponId === currentWeaponId) return currentWeaponId;

    const prevSlot = slots[currentWeaponId];
    resetWeaponMechanicalParts(prevSlot);
    prevSlot.mesh.visible = false;

    currentWeaponId = weaponId;
    slots[currentWeaponId].mesh.visible = true;
    resetWeaponMechanicalParts(slots[currentWeaponId]);
    syncKitHandStance(currentWeaponId);
    reloadTimer = 0;
    pumpTimer = 0;
    pumpSoundPlayed = false;
    reloadPumpPlayed = false;
    slidePos = 0;
    flashTimer = 0;
    fireHeat = 0;
    fireCooldown = 0.14;
    recoilKick = 0;
    drawn = true;
    drawFrac = Math.min(drawFrac, 0.12);
    return currentWeaponId;
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (!active || callbacks.disableDirectKeybinds) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.key === '1') selectWeapon('service_carbine');
    else if (e.key === '2') selectWeapon('full_auto_carbine');
    else if (e.key === '3') selectWeapon('pump_shotgun');
  };
  if (typeof window !== 'undefined' && !callbacks.disableDirectKeybinds) {
    window.addEventListener('keydown', onKeyDown);
  }

  const hooks: FpsBridgeHooks = {
    onEnterOnFoot: (_spawnPos: THREE.Vector3, _yaw: number) => {
      mode = 'onFoot';
      active = true;
      drawn = true;
      drawFrac = 0.15;
      trainSpeedMps = 0;
      trainYawRate = 0;
      trainSeated = false;
      viewRoot.visible = true;
      void FPS_EYE_HEIGHT_M;
    },
    onEnterTrain: (frame: TrainFrame) => {
      mode = 'train';
      active = true;
      drawn = true;
      drawFrac = 0.15;
      trainSpeedMps = frame.velocity.length();
      trainYawRate = frame.yawDeltaPerSec;
      trainSeated = frame.seated;
      viewRoot.visible = true;
    },
    updateTrainFrame: (frame: TrainFrame) => {
      if (mode !== 'train') return;
      trainSpeedMps = frame.velocity.length();
      trainYawRate = frame.yawDeltaPerSec;
      trainSeated = frame.seated;
    },
    onEnterVehicle: () => {
      mode = 'driving';
      active = false;
      drawFrac = 0;
      recoilKick = 0;
      pumpTimer = 0;
      viewRoot.visible = false;
    },
    getRayTargets: callbacks.getRayTargets,
  };

  const toggleDraw = (): boolean => {
    if (!active) return false;
    drawn = !drawn;
    return drawn;
  };

  const holsterImmediate = () => {
    drawn = false;
    drawFrac = 0;
    recoilKick = 0;
    pumpTimer = 0;
    reloadTimer = 0;
    flashTimer = 0;
    resetWeaponMechanicalParts(slots[currentWeaponId]);
    viewRoot.visible = false;
  };

  const triggerReload = () => {
    const spec = getSharedWeaponSpec(currentWeaponId);
    if (!active || !drawn || reloadTimer > 0 || smokingLower > 0.08) return;
    if (ammoByWeapon[currentWeaponId] >= spec.magazineSize) return;
    reloadTimer = spec.reloadSec;
    reloadPumpPlayed = false;
    reloadStageMask = 0;
    reloadShellCountPlayed = 0;
    pumpTimer = 0;
    pumpSoundPlayed = false;
    callbacks.onSoundEvent?.('reload_start', currentWeaponId);
  };

  const triggerFire = (): boolean => {
    const spec = getSharedWeaponSpec(currentWeaponId);
    if (
      !active ||
      !drawn ||
      drawFrac < 0.72 ||
      reloadTimer > 0 ||
      fireCooldown > 0 ||
      smokingLower > 0.08
    ) {
      return false;
    }
    const nowMs = performance.now();
    if (nowMs - lastShotAtMs < 1000 / spec.fireRateHz) {
      return false;
    }
    if (ammoByWeapon[currentWeaponId] <= 0) {
      if (nowMs - lastDryFireAtMs > 260) {
        lastDryFireAtMs = nowMs;
        callbacks.onSoundEvent?.('dry_fire', currentWeaponId);
      }
      triggerReload();
      return false;
    }

    ammoByWeapon[currentWeaponId]--;
    lastShotAtMs = nowMs;
    fireCooldown = 1 / spec.fireRateHz;
    triggerPull = 1;
    slidePos = 0.068;

    const adsRecoilDamp = THREE.MathUtils.lerp(1.0, 0.58, adsBlend);
    if (currentWeaponId === 'pump_shotgun') {
      recoilKick = Math.min(1.45, recoilKick + 1.25 * adsRecoilDamp);
      pumpTimer = spec.pumpCycleSec;
      pumpSoundPlayed = false;
      flashTimer = 0.092;
      fireHeat = Math.min(1, fireHeat + 0.78);
    } else if (currentWeaponId === 'full_auto_carbine') {
      recoilKick = Math.min(0.95, recoilKick + 0.44 * adsRecoilDamp);
      flashTimer = 0.056;
      fireHeat = Math.min(1, fireHeat + 0.24);
    } else {
      recoilKick = Math.min(1.0, recoilKick + 0.65 * adsRecoilDamp);
      flashTimer = 0.056;
      fireHeat = Math.min(1, fireHeat + 0.26);
    }

    const activeSlot = slots[currentWeaponId];
    camera.getWorldDirection(_rayDir);
    activeSlot.muzzleObj.getWorldPosition(_muzzleWorld);
    if (
      !Number.isFinite(_muzzleWorld.x + _muzzleWorld.y + _muzzleWorld.z) ||
      _muzzleWorld.distanceToSquared(camera.position) > 9
    ) {
      _muzzleWorld.copy(camera.position).addScaledVector(_rayDir, 0.45);
      _muzzleWorld.y -= 0.12;
    }

    const targets = hooks.getRayTargets(camera.position, spec.rangeM);
    const distTag = callbacks.districtTagOverride ?? 'DEMO';
    const spreadRad = spec.playerSpreadRad * THREE.MathUtils.lerp(1.0, 0.38, adsBlend);

    const hit = fireSharedWeapon({
      origin: camera.position.clone(),
      muzzleWorld: _muzzleWorld.clone(),
      dir: _rayDir,
      shooterKind: 'player',
      shooterId: 'player',
      spreadRad,
      rayTargets: targets,
      collisionWorld: callbacks.collisionWorld,
      fxPool: callbacks.fxPool,
      districtId: distTag,
      onSound: () => callbacks.onPlayShotSound(currentWeaponId),
      listenerPos: camera.position,
      weaponId: currentWeaponId,
      flatFloorY: callbacks.flatFloorY,
    });

    if (hit.hits && hit.hits.length > 0) {
      for (let i = 0; i < hit.hits.length; i++) {
        const ph = hit.hits[i];
        if (ph.kind === 'npc' && ph.agentId) {
          callbacks.onHitNpc(
            ph.agentId,
            Math.round(ph.damage * damageMultiplier),
            camera.position,
            ph.point,
          );
        }
      }
    } else if (hit.hit && hit.kind === 'npc' && hit.agentId) {
      callbacks.onHitNpc(
        hit.agentId,
        Math.round(hit.damage * damageMultiplier),
        camera.position,
        hit.point,
      );
    }

    if (ammoByWeapon[currentWeaponId] <= 0) {
      reloadTimer = spec.reloadSec;
      reloadPumpPlayed = false;
      reloadStageMask = 0;
      reloadShellCountPlayed = 0;
      pumpTimer = 0;
      pumpSoundPlayed = false;
      callbacks.onSoundEvent?.('reload_start', currentWeaponId);
    }
    return true;
  };

  const update = (
    dt: number,
    elapsed: number,
    _camera: THREE.PerspectiveCamera,
    walkSpeedKmh: number,
  ) => {
    if (!active) {
      viewRoot.visible = false;
      return;
    }

    const spec = getSharedWeaponSpec(currentWeaponId);
    const activeSlot = slots[currentWeaponId];
    const kitRig = activeSlot.kitRig;

    fireCooldown = Math.max(0, fireCooldown - dt);
    if (pumpTimer > 0) {
      pumpTimer = Math.max(0, pumpTimer - dt);
    }
    if (reloadTimer > 0) {
      reloadTimer = Math.max(0, reloadTimer - dt);
      if (reloadTimer === 0) {
        ammoByWeapon[currentWeaponId] = spec.magazineSize;
        reloadPumpPlayed = false;
        resetWeaponMechanicalParts(activeSlot);
        callbacks.onSoundEvent?.('reload_end', currentWeaponId);
        if (kitHands) {
          kitHands.leftHandGroup.position.copy(_kitLeftRestPos);
          kitHands.leftHandGroup.quaternion.copy(_kitLeftRestQuat);
          kitHands.setLeftHandReloadPose(0, 0);
        }
      }
    }

    triggerPull = Math.max(0, triggerPull - dt * 7.5);
    fireHeat = Math.max(0, fireHeat - dt * 0.6);
    if (flashTimer > 0) {
      flashTimer = Math.max(0, flashTimer - dt);
    }
    if (reloadTimer <= 0) {
      slidePos = THREE.MathUtils.damp(slidePos, 0, 26, dt);
    }

    const targetDraw = drawn ? 1.0 : 0.0;
    const drawRate = drawn ? 6.5 : 8.0;
    drawFrac = THREE.MathUtils.damp(drawFrac, targetDraw, drawRate, dt);
    recoilKick = THREE.MathUtils.damp(
      recoilKick,
      0,
      currentWeaponId === 'pump_shotgun' ? 9.5 : 14.0,
      dt,
    );

    const allowInCarHands =
      vehicleAnimMode === 'sniff' && vehicleAnimProgress > 0.01;
    viewRoot.visible = inVehicleMode ? allowInCarHands : drawFrac > 0.02;
    for (const key of SHARED_WEAPON_IDS) {
      slots[key].mesh.visible = !inVehicleMode && key === currentWeaponId;
    }
    if (!viewRoot.visible) return;

    const walkNorm = mode === 'onFoot' ? Math.min(1, walkSpeedKmh / 18) : 0;
    const trainNorm = mode === 'train' ? Math.min(1, trainSpeedMps / 22) : 0;
    swayPhase += dt * (2.2 + walkNorm * 8.5 + trainNorm * 3.8);

    const adsSmooth = adsBlend * adsBlend * (3 - 2 * adsBlend);
    const swayMult = THREE.MathUtils.lerp(1.0, 0.24, adsSmooth);
    const bobX = Math.cos(swayPhase * 0.5) * (0.002 + walkNorm * 0.011) * swayMult;
    const bobY = Math.abs(Math.sin(swayPhase)) * -(0.002 + walkNorm * 0.012) * swayMult;
    const trainSwayX =
      mode === 'train'
        ? THREE.MathUtils.clamp(-trainYawRate * 0.04, -0.025, 0.025) +
          Math.sin(elapsed * 4.2) * 0.003 * trainNorm
        : 0;

    const isReloading = reloadTimer > 0;
    const reloadU = isReloading ? 1 - reloadTimer / spec.reloadSec : 0;

    let reloadPosX = 0;
    let reloadPosY = 0;
    let reloadPosZ = 0;
    let reloadRotX = 0;
    let reloadRotY = 0;
    let reloadRotZ = 0;
    let pumpStroke = 0;
    let pumpTilt = 0;

    // -----------------------------------------------------------------------
    // PER-WEAPON RELOAD & PUMP CHOREOGRAPHY (unique to each kit weapon!)
    // -----------------------------------------------------------------------
    if (useKitHands && kitRig && kitHands) {
      if (currentWeaponId === 'pump_shotgun') {
        if (!isReloading && pumpTimer > 0 && spec.pumpCycleSec > 0) {
          const u = 1.0 - pumpTimer / spec.pumpCycleSec;
          if (u > 0.14 && u < 0.54) {
            if (!pumpSoundPlayed) {
              pumpSoundPlayed = true;
              callbacks.onSoundEvent?.('pump', 'pump_shotgun');
            }
            const p = (u - 0.14) / 0.4;
            pumpStroke = Math.sin(p * Math.PI);
            pumpTilt = pumpStroke;
          }
          kitRig.setPumpOffset?.(pumpStroke);
          kitHands.leftHandGroup.position
            .copy(_kitLeftRestPos)
            .add(_tmpOffset.set(0, 0, pumpStroke * 0.095));
          kitHands.leftHandGroup.quaternion.copy(_kitLeftRestQuat);
        } else if (isReloading) {
          // KS-23 Vostok VIOLENT GRIT RELOAD: hard receiver cant -> 3 brutal tube stabs -> explosive rack slam
          const bell = Math.sin(reloadU * Math.PI);
          if (reloadU < 0.74) {
            const feedPhase = reloadU / 0.74;
            const shellCount = 3;
            const shellIdx = Math.min(shellCount - 1, Math.floor(feedPhase * shellCount));
            const shellCycle = (feedPhase * shellCount) % 1;
            // Asymmetric snap-in curve (fast stab, hard lock rebound)
            const feedPush = shellCycle < 0.42
              ? Math.pow(shellCycle / 0.42, 0.55)
              : Math.pow(1 - (shellCycle - 0.42) / 0.58, 1.8);
            const cant = Math.min(1, feedPhase * 6.5) * Math.min(1, (1 - feedPhase) * 7.5);
            const impactKick = shellCycle > 0.38 && shellCycle < 0.68
              ? Math.sin(((shellCycle - 0.38) / 0.30) * Math.PI)
              : 0;
            if (shellIdx + 1 > reloadShellCountPlayed && shellCycle > 0.36) {
              reloadShellCountPlayed = shellIdx + 1;
              arenaAudio.play('shell_stab');
              pushReloadJolt(-0.011, 0.008, -1.1, 0.08);
            }

            reloadPosX = -0.036 * cant + impactKick * 0.008;
            reloadPosY = -0.042 * cant + impactKick * 0.024;
            reloadRotX = 0.30 * cant + impactKick * 0.095;
            reloadRotZ = -0.66 * cant - impactKick * 0.085;

            if (kitRig.shellInsertMesh) {
              kitRig.shellInsertMesh.visible = shellCycle > 0.04 && shellCycle < 0.88;
              kitRig.shellInsertMesh.position.set(0, -0.105 + feedPush * 0.082, -0.075);
            }
            kitHands.leftHandGroup.position
              .copy(_kitLeftRestPos)
              .add(_tmpOffset.set(0.022 * cant, -0.082 * cant + feedPush * 0.076, 0.142 * cant));
            kitHands.leftHandGroup.quaternion
              .copy(_kitLeftRestQuat)
              .slerp(_reloadShellQuat, cant);
            kitHands.setLeftHandReloadPose(0.68 * (1 - feedPush * 0.45), 0);
            kitRig.setPumpOffset?.(0);
          } else {
            // Brutal final pump rack + hard chamber slam
            if (!reloadPumpPlayed) {
              reloadPumpPlayed = true;
              callbacks.onSoundEvent?.('pump', 'pump_shotgun');
              arenaAudio.play('bolt_slam');
              pushReloadJolt(0.028, -0.014, 1.9, 0.22);
            }
            if (kitRig.shellInsertMesh) kitRig.shellInsertMesh.visible = false;
            const rackP = (reloadU - 0.74) / 0.26;
            pumpStroke = rackP < 0.45 ? Math.pow(rackP / 0.45, 0.6) : 1 - Math.pow((rackP - 0.45) / 0.55, 2.2);
            pumpTilt = pumpStroke * 1.18;
            const slamShudder = rackP > 0.72 ? Math.sin((rackP - 0.72) * 95) * (1 - rackP) * 0.06 : 0;
            reloadPosY = -0.026 * bell - pumpStroke * 0.018;
            reloadPosZ = pumpStroke * 0.028;
            reloadRotX = -0.095 * pumpStroke + slamShudder;
            reloadRotZ = -0.24 * pumpStroke + slamShudder * 1.4;
            kitRig.setPumpOffset?.(pumpStroke);
            kitHands.leftHandGroup.position
              .copy(_kitLeftRestPos)
              .add(_tmpOffset.set(0, 0, pumpStroke * 0.108));
            kitHands.leftHandGroup.quaternion.copy(_kitLeftRestQuat);
            kitHands.setLeftHandReloadPose(0.18, pumpStroke);
          }
        } else {
          kitRig.setPumpOffset?.(0);
          if (kitRig.shellInsertMesh) kitRig.shellInsertMesh.visible = false;
          kitHands.setLeftHandReloadPose(0, 0);
        }
      } else if (currentWeaponId === 'full_auto_carbine') {
        // PP-41 Drum SMG VIOLENT GRIT RELOAD: hard twist rip -> upward palm-heel drum slam -> aggressive bolt snap
        if (isReloading) {
          const bell = Math.sin(reloadU * Math.PI);
          reloadPosY = -bell * 0.058;
          reloadRotX = bell * 0.29;
          reloadRotZ = -bell * 0.52;

          if (reloadU < 0.30) {
            const t = reloadU / 0.30;
            if ((reloadStageMask & 1) === 0 && t > 0.18) {
              reloadStageMask |= 1;
              arenaAudio.play('mag_rip');
              pushReloadJolt(-0.016, 0.015, -1.6, 0.12);
            }
            const snap = Math.pow(t, 0.72);
            const ripWhip = Math.sin(t * Math.PI);
            kitRig.magazineGroup.position.set(0, -0.25 * snap, 0.024 * snap);
            kitRig.magazineGroup.rotation.set(0.14 * snap, 0, ripWhip * 0.12);
            reloadRotZ -= ripWhip * 0.20;
            reloadPosY -= ripWhip * 0.018;
            kitHands.leftHandGroup.position
              .copy(_kitLeftRestPos)
              .add(_tmpOffset.set(0.015, -0.175 * snap, 0.062));
            kitHands.leftHandGroup.quaternion
              .copy(_kitLeftRestQuat)
              .slerp(_reloadMagQuat, Math.min(1, t * 2.8));
            kitHands.setLeftHandReloadPose(Math.min(1, t * 1.6), 0);
            slidePos = 0;
          } else if (reloadU < 0.68) {
            const t = (reloadU - 0.30) / 0.38;
            const ease = 1 - Math.pow(1 - t, 3.6);
            if ((reloadStageMask & 2) === 0 && t > 0.78) {
              reloadStageMask |= 2;
              arenaAudio.play('mag_slam');
              pushReloadJolt(0.028, -0.012, 1.8, 0.22);
            }
            const seatSlam = t > 0.76 ? Math.sin(((t - 0.76) / 0.24) * Math.PI) : 0;
            const rattle = t > 0.80 ? Math.sin((t - 0.80) * 110) * (1 - t) * 0.08 : 0;
            kitRig.magazineGroup.position.set(0, -0.25 * (1 - ease), 0.024 * (1 - ease));
            kitRig.magazineGroup.rotation.set(0.14 * (1 - ease), 0, 0);
            reloadPosY += seatSlam * 0.036;
            reloadRotX += seatSlam * 0.11 + rattle;
            reloadRotZ += seatSlam * 0.14 + rattle * 1.2;
            kitHands.leftHandGroup.position
              .copy(_kitLeftRestPos)
              .add(_tmpOffset.set(0.015, -0.175 * (1 - ease) + seatSlam * 0.022, 0.062));
            kitHands.leftHandGroup.quaternion
              .copy(_kitLeftRestQuat)
              .slerp(_reloadMagQuat, 1 - Math.max(0, (t - 0.78) * 4.5));
            kitHands.setLeftHandReloadPose(0.95 * (1 - ease * 0.45), 0);
            slidePos = 0;
          } else {
            kitRig.magazineGroup.position.set(0, 0, 0);
            kitRig.magazineGroup.rotation.set(0, 0, 0);
            const rt = (reloadU - 0.68) / 0.32;
            if ((reloadStageMask & 4) === 0 && rt > 0.16) {
              reloadStageMask |= 4;
              arenaAudio.play('bolt_slam');
              pushReloadJolt(0.022, 0.018, -2.1, 0.20);
            }
            const rack = rt < 0.46 ? Math.pow(rt / 0.46, 0.6) : 1 - Math.pow((rt - 0.46) / 0.54, 2.4);
            const boltRebound = rt > 0.70 ? Math.sin((rt - 0.70) * 90) * (1 - rt) * 0.07 : 0;
            slidePos = rack * 0.076;
            reloadRotZ -= rack * 0.26 + boltRebound;
            reloadRotX -= rack * 0.08;
            reloadPosZ += rack * 0.024;
            kitHands.leftHandGroup.position
              .copy(_kitLeftRestPos)
              // RELOAD ARM FIX (Nov 30, 2026): the overhand rack used to throw
              // the support hand +0.065 up / +0.095 toward the camera — the
              // raised arm filled the frame and its cut end showed. Peak is
              // now ~55% lower and tucked inward (+X toward the gun/camera
              // line) so the arm stays low over the receiver.
              .add(_tmpOffset.set(0.030 * rack, 0.030 * rack, 0.072 * rack));
            kitHands.leftHandGroup.quaternion
              .copy(_kitLeftRestQuat)
              .slerp(_reloadOverhandQuat, rack);
            kitHands.setLeftHandReloadPose(0.28, rack);
          }
        } else {
          kitRig.magazineGroup.position.set(0, 0, 0);
          kitRig.magazineGroup.rotation.set(0, 0, 0);
          kitHands.setLeftHandReloadPose(0, 0);
        }
      } else {
        // AK-74M Service Carbine VIOLENT GRIT RELOAD: fierce mag-rip whip -> hard rock-and-lock slam -> brutal overhand bolt slap
        if (isReloading) {
          const bell = Math.sin(reloadU * Math.PI);
          reloadPosY = -bell * 0.050;
          reloadRotX = bell * 0.27;
          reloadRotZ = -bell * 0.58;

          if (reloadU < 0.27) {
            const t = reloadU / 0.27;
            if ((reloadStageMask & 1) === 0 && t > 0.16) {
              reloadStageMask |= 1;
              arenaAudio.play('mag_rip');
              pushReloadJolt(-0.018, 0.014, -1.7, 0.13);
            }
            const snap = Math.pow(t, 0.68);
            const whip = Math.sin(t * Math.PI);
            kitRig.magazineGroup.position.set(0, -0.19 * snap, -0.065 * snap);
            kitRig.magazineGroup.rotation.set(-0.56 * snap, 0, whip * 0.14);
            reloadRotZ -= whip * 0.22;
            reloadPosX -= whip * 0.015;
            kitHands.leftHandGroup.position
              .copy(_kitLeftRestPos)
              .add(_tmpOffset.set(-0.022, -0.135 * snap, 0.042));
            kitHands.leftHandGroup.quaternion
              .copy(_kitLeftRestQuat)
              .slerp(_reloadMagQuat, Math.min(1, t * 2.9));
            kitHands.setLeftHandReloadPose(Math.min(1, t * 1.6), 0);
            slidePos = 0;
          } else if (reloadU < 0.64) {
            const t = (reloadU - 0.27) / 0.37;
            const ease = 1 - Math.pow(1 - t, 3.8);
            if ((reloadStageMask & 2) === 0 && t > 0.74) {
              reloadStageMask |= 2;
              arenaAudio.play('mag_slam');
              pushReloadJolt(0.026, -0.012, 1.9, 0.20);
            }
            const lockSlam = t > 0.72 ? Math.sin(((t - 0.72) / 0.28) * Math.PI) : 0;
            const shake = t > 0.76 ? Math.sin((t - 0.76) * 115) * (1 - t) * 0.07 : 0;
            kitRig.magazineGroup.position.set(0, -0.19 * (1 - ease), -0.065 * (1 - ease));
            kitRig.magazineGroup.rotation.set(-0.48 * (1 - ease), 0, 0);
            reloadPosY += lockSlam * 0.030;
            reloadRotX += lockSlam * 0.095 + shake;
            reloadRotZ += lockSlam * 0.16 + shake * 1.1;
            kitHands.leftHandGroup.position
              .copy(_kitLeftRestPos)
              .add(_tmpOffset.set(-0.022, -0.135 * (1 - ease) + lockSlam * 0.02, 0.042));
            kitHands.leftHandGroup.quaternion
              .copy(_kitLeftRestQuat)
              .slerp(_reloadMagQuat, 1 - Math.max(0, (t - 0.78) * 4.5));
            kitHands.setLeftHandReloadPose(0.92 * (1 - ease * 0.35), 0);
            slidePos = 0;
          } else {
            kitRig.magazineGroup.position.set(0, 0, 0);
            kitRig.magazineGroup.rotation.set(0, 0, 0);
            const rt = (reloadU - 0.64) / 0.36;
            if ((reloadStageMask & 4) === 0 && rt > 0.15) {
              reloadStageMask |= 4;
              arenaAudio.play('bolt_slam');
              pushReloadJolt(0.024, 0.020, -2.3, 0.22);
            }
            const rack = rt < 0.44 ? Math.pow(rt / 0.44, 0.58) : 1 - Math.pow((rt - 0.44) / 0.56, 2.5);
            const snapKick = rt > 0.66 ? Math.sin((rt - 0.66) * 98) * (1 - rt) * 0.07 : 0;
            slidePos = rack * 0.076;
            reloadRotY = 0.15 * rack;
            reloadRotX -= 0.08 * rack + snapKick;
            reloadRotZ -= 0.18 * rack + snapKick * 1.2;
            reloadPosZ += 0.026 * rack;
            kitHands.leftHandGroup.position
              .copy(_kitLeftRestPos)
              // RELOAD ARM FIX (Nov 30, 2026): same law as the carbine — rack
              // peak cut from +0.062 up / +0.105 toward camera to a low
              // inward tuck so the support arm never climbs into the frame.
              .add(_tmpOffset.set(0.042 * rack, 0.028 * rack, 0.078 * rack));
            kitHands.leftHandGroup.quaternion
              .copy(_kitLeftRestQuat)
              .slerp(_reloadOverhandQuat, rack);
            kitHands.setLeftHandReloadPose(0.28, rack);
          }
        } else {
          kitRig.magazineGroup.position.set(0, 0, 0);
          kitRig.magazineGroup.rotation.set(0, 0, 0);
          kitHands.setLeftHandReloadPose(0, 0);
        }
      }

      // Drive kit weapon mechanical animations + rear 4-LED telemetry panel!
      kitRig.setSlideOffset(slidePos);
      kitRig.setTriggerPull(triggerPull);
      kitRig.setFireGlow(fireHeat);
      kitRig.setMuzzleFlash(
        flashTimer > 0
          ? Math.min(1, flashTimer / (currentWeaponId === 'pump_shotgun' ? 0.092 : 0.056))
          : 0,
      );
      kitRig.updateLeds(ammoByWeapon[currentWeaponId], spec.magazineSize, isReloading, elapsed);

      const pk = parkourState;
      const loadoutSet = LOADOUT_PARKOUR_SETS[currentWeaponId];
      const isShotgun = currentWeaponId === 'pump_shotgun';
      const wallParkourBlend = Math.max(pk.wallRunBlend, pk.wallSlideBlend);
      const climbBlend = pk.wallContactWindowActive
        ? 0
        : Math.max(pk.ledgeBlend, pk.armClimbBlend);
      const isMeleeActive = meleeAnimMode !== 'none' && meleeAnimProgress > 0.001;
      const combatBusy = isReloading || pumpTimer > 0 || isMeleeActive;

      // Evaluate this specific weapon's unique parkour pose set (zero shared copies!)
      evaluateLoadoutParkourPose(
        loadoutSet,
        {
          wallContactCompression01: pk.wallContactCompression01,
          wallContactBlend: pk.wallContactBlend,
          wallJumpBlend: pk.wallJumpBlend,
          wallJumpProgress01: pk.wallJumpProgress01,
          wallSide: pk.wallSide,
          lateClimbBlend: pk.ledgeBlend,
          lateClimbProgress01: pk.ledgeClimbProgress01,
          armClimbBlend: pk.armClimbBlend,
          armClimbPhase: pk.armClimbPhase,
          slideBlend: pk.slideBlend,
          vaultBlend: pk.vaultBlend,
          vaultProgress01: pk.vaultProgress01,
          stepUpBlend: pk.stepUpBlend,
          stepUpProgress01: pk.stepUpProgress01,
          jumpCharge01: pk.jumpCharge01,
          climbVariant: pk.climbVariant,
          adsSmooth,
        },
        _parkourPose,
      );

      // Exact PlayerKit hip & ADS coordinates + per-weapon parkour & tiered traversal kinematics
      const hipX = 0.112;
      const hipY = -0.102;
      const hipZ = isShotgun ? -0.34 : -0.31;
      const adsX = 0;
      const adsY = -kitRig.sightLineY;
      const adsZ = isShotgun ? -0.25 : -0.24;

      const holsterDrop = (1 - drawFrac) * 0.28 + smokingLower * 0.34;
      const recoilPitch =
        (isShotgun ? recoilKick * 0.125 : recoilKick * 0.072) *
        THREE.MathUtils.lerp(1.0, 0.55, adsSmooth);
      const recoilBack =
        (isShotgun ? recoilKick * 0.062 : recoilKick * 0.042) *
        THREE.MathUtils.lerp(1.0, 0.65, adsSmooth);
      const breathY = Math.sin(elapsed * 1.8) * 0.0024 * (1 - adsSmooth * 0.72);

      // Per-weapon jump/airborne weight lag
      const weightLag = loadoutSet.weightLag;
      const velNorm = THREE.MathUtils.clamp(pk.verticalVel / 10.5, -1, 1);
      const airMask = pk.airBlend * (1 - adsSmooth * 0.75);
      const jumpPosY =
        (-velNorm * 0.026 * weightLag - pk.landPulse * 0.044 * weightLag) * (1 - adsSmooth * 0.7);
      const jumpPosZ = -Math.max(0, velNorm) * 0.018 * airMask;
      const jumpRotX =
        velNorm * (isShotgun ? 0.15 : 0.12) * airMask -
        pk.landPulse * 0.12 * (1 - adsSmooth * 0.65);
      const jumpRotZ =
        (currentWeaponId === 'pump_shotgun'
          ? -0.10
          : currentWeaponId === 'full_auto_carbine'
            ? -0.07
            : 0.08) * airMask;

      // Exact PlayerKit wall-run & wall-slide lateral posture
      const wallPivotX =
        (pk.wallSlideBlend * (pk.wallSide === 1 ? -0.042 : pk.wallSide === -1 ? 0.022 : 0) +
          pk.wallRunBlend * (pk.wallSide === 1 ? -0.024 : pk.wallSide === -1 ? 0.016 : 0)) *
        (1 - adsSmooth);
      const wallPivotY =
        wallParkourBlend *
        (-0.014 * pk.wallSlideBlend - Math.abs(Math.sin(pk.stridePhase)) * 0.011 * pk.wallRunBlend) *
        weightLag *
        (1 - adsSmooth);
      const wallPivotZ = -0.016 * pk.wallSlideBlend * (1 - adsSmooth);

      const vMode = vehicleAnimMode !== 'none' ? vehicleAnimMode : hijackPull > 0.02 ? 'usurp' : 'none';
      const vProg = vehicleAnimMode !== 'none' ? vehicleAnimProgress : hijackPull;
      const vActive = vMode !== 'none' && vProg > 0.01;
      const hp = vMode === 'usurp' || vMode === 'throw' ? vProg : 0;
      const hijackCantX =
        vMode === 'snatch_struggle'
          ? Math.sin(elapsed * 22) * 0.028
          : vMode === 'bag_skim'
            ? 0.045
            : vMode === 'break_in'
              ? 0.042
              : hp * 0.055;
      const hijackCantY =
        vMode === 'snatch_struggle'
          ? Math.cos(elapsed * 18) * 0.02
          : vMode === 'bag_skim'
            ? -0.055
            : hp * -0.04;
      const hijackCantRotZ =
        vMode === 'snatch_struggle'
          ? Math.sin(elapsed * 19) * 0.22
          : vMode === 'bag_skim'
            ? -0.28
            : hp * -0.38;

      // Per-loadout melee & short-knife pivot pose (zero wind-up lag, weighty ease-in/out impact at u ≈ 0.44)
      let meleePosX = 0;
      let meleePosY = 0;
      let meleePosZ = 0;
      let meleeRotX = 0;
      let meleeRotY = 0;
      let meleeRotZ = 0;
      if (isMeleeActive) {
        const u = meleeAnimProgress;
        // Fast punchy strike curve peaking at u = 0.44 then controlled rebound
        const snap =
          u < 0.44
            ? Math.sin((u / 0.44) * Math.PI * 0.5)
            : Math.cos(((u - 0.44) / 0.56) * Math.PI * 0.5);
        const drive = snap * snap * (3 - 2 * snap);
        const wind = u < 0.18 ? Math.sin((u / 0.18) * Math.PI) : 0;

        if (meleeAnimMode === 'carbine_butt') {
          // AK-74M crisp cross-body stock/butt hook at head height (TWO-HANDED)
          meleePosX = wind * 0.055 - drive * 0.14;
          meleePosY = 0.055 * drive;
          meleePosZ = -drive * 0.18;
          meleeRotX = 0.14 * drive;
          meleeRotY = -wind * 0.24 + drive * 0.88;
          meleeRotZ = -wind * 0.18 + drive * 0.56;
        } else if (meleeAnimMode === 'auto_sweep') {
          // PP-41 heavier drum-weighted barrel/stock sweep across skull (TWO-HANDED)
          meleePosX = -wind * 0.075 + drive * 0.02 - drive * 0.18;
          meleePosY = 0.042 * drive;
          meleePosZ = -drive * 0.16;
          meleeRotX = -0.10 * drive;
          meleeRotY = -wind * 0.34 + drive * 1.05;
          meleeRotZ = 0.72 * drive;
        } else if (meleeAnimMode === 'shotgun_pump_strike') {
          // KS-23 Vostok heavy pump-end rising smash into jaw/head (TWO-HANDED)
          meleePosX = -0.075 * drive;
          meleePosY = -0.045 * wind + 0.095 * drive;
          meleePosZ = 0.03 * wind - 0.23 * drive;
          meleeRotX = -0.22 * wind + 0.36 * drive;
          meleeRotY = 0.42 * drive;
          meleeRotZ = 0.44 * drive;
        } else if (meleeAnimMode === 'weapon_thrust') {
          // Braced forward chest/throat muzzle thrust (TWO-HANDED)
          meleePosX = -0.042 * drive;
          meleePosY = 0.014 * drive;
          meleePosZ = 0.045 * wind - 0.26 * drive;
          meleeRotX = -0.04 * drive;
          meleeRotY = 0.10 * drive;
          meleeRotZ = 0.34 * drive;
        } else if (
          meleeAnimMode === 'knife_chest' ||
          meleeAnimMode === 'knife_overhead' ||
          meleeAnimMode === 'knife_underhand' ||
          meleeAnimMode === 'knife_slash'
        ) {
          // Tuck long gun safely under right arm while free left hand drives short combat knife
          meleePosX = 0.082 * drive;
          meleePosY = -0.064 * drive;
          meleePosZ = 0.048 * drive;
          meleeRotX = -0.18 * drive;
          meleeRotZ = -0.24 * drive;
        } else if (meleeAnimMode === 'stealth_choke') {
          // Drop gun clear of line-of-sight as twin hands reach round neck quietly
          meleePosX = 0.14 * drive;
          meleePosY = -0.24 * drive;
          meleePosZ = 0.06 * drive;
          meleeRotX = -0.52 * drive;
        } else if (isFullExecutionMode(meleeAnimMode)) {
          const isStomp = meleeAnimMode === 'head_stomp';
          const isThrow = meleeAnimMode === 'corpse_throw';
          const env = isStomp || isThrow || meleeAnimMode === 'grab_air'
            ? 1 - THREE.MathUtils.smoothstep(u, 0.72, 1)
            : THREE.MathUtils.smoothstep(u, 0, 0.06);
          meleePosX = -hipX * env;
          meleePosY = (-0.102 - hipY) * env - 0.02 * env;
          meleePosZ = (-0.31 - hipZ) * env + 0.04 * env;
          activeSlot.mesh.position.set(0.24 * env, -0.82 * env, 0.30 * env);
          activeSlot.mesh.rotation.set(-0.55 * env, 0, 0.34 * env);
        } else if (meleeAnimMode === 'lens_wipe') {
          // LENS WIPE (1E): Keep weaponPivot level so the camera-space hand swipe stays cleanly in center frame!
          const env = Math.sin(Math.PI * Math.min(1, u * 1.05));
          activeSlot.mesh.position.set(0.14 * env, -0.38 * env, 0.14 * env);
          activeSlot.mesh.rotation.set(-0.34 * env, 0, 0.22 * env);
          meleePosY = -0.06 * env;
        } else {
          activeSlot.mesh.position.set(0, 0, 0);
          activeSlot.mesh.rotation.set(0, 0, 0);
        }
      } else {
        activeSlot.mesh.position.set(0, 0, 0);
        activeSlot.mesh.rotation.set(0, 0, 0);
      }

      if (execExitRedraw > 0) {
        execExitRedraw = Math.max(0, execExitRedraw - dt / 0.14);
        meleePosY -= execExitRedraw * 0.22;
        meleeRotX -= execExitRedraw * 0.28;
      }

      weaponPivot.position.set(
        THREE.MathUtils.lerp(hipX, adsX, adsSmooth) +
          bobX +
          reloadPosX -
          pumpTilt * 0.010 +
          wallPivotX +
          hijackCantX +
          meleePosX +
          _parkourPose.pivotPosX,
        THREE.MathUtils.lerp(hipY, adsY, adsSmooth) +
          bobY +
          breathY -
          holsterDrop +
          reloadPosY +
          recoilKick * 0.010 -
          pumpTilt * 0.008 +
          jumpPosY +
          wallPivotY +
          hijackCantY +
          meleePosY +
          _parkourPose.pivotPosY,
        THREE.MathUtils.lerp(hipZ, adsZ, adsSmooth) +
          recoilBack +
          reloadPosZ +
          pumpStroke * 0.012 +
          jumpPosZ +
          wallPivotZ +
          meleePosZ +
          _parkourPose.pivotPosZ,
      );
      weaponPivot.rotation.order = 'YXZ';
      weaponPivot.rotation.set(
        recoilPitch -
          (1 - drawFrac) * 0.48 -
          smokingLower * 0.62 +
          reloadRotX +
          pumpTilt * 0.055 +
          jumpRotX +
          meleeRotX +
          _parkourPose.pivotRotX,
        reloadRotY - pumpTilt * 0.03 + meleeRotY + _parkourPose.pivotRotY,
        -recoilKick * 0.028 * (1 - adsSmooth * 0.6) -
          (1 - drawFrac) * 0.20 +
          reloadRotZ +
          pumpTilt * 0.12 +
          jumpRotZ +
          hijackCantRotZ +
          meleeRotZ +
          _parkourPose.pivotRotZ,
      );

      _camera.updateMatrixWorld(true);
      weaponPivot.updateMatrixWorld(true);

      kitHands.setTriggerFingerCurl(triggerPull);
      updateHandBlood(dt);
      kitHands.updateAliveMotion(
        dt,
        elapsed,
        Math.min(1, recoilKick),
        adsBlend,
        combatBusy ||
          climbBlend > 0.03 ||
          pk.stepUpBlend > 0.04 ||
          pk.vaultBlend > 0.02 ||
          pk.wallContactBlend > 0.05 ||
          vActive,
        triggerPull,
        Math.min(
          2.8,
          walkNorm +
            pk.slideBlend +
            wallParkourBlend +
            climbBlend +
            pk.stepUpBlend +
            pk.vaultBlend +
            pk.wallContactBlend +
            pk.wallJumpBlend +
            (isMeleeActive && isFullExecutionMode(meleeAnimMode) ? Math.max(0.8, meleePhaseVel * 2.2) : 0),
        ),
      );
      if (isMeleeActive && isFullExecutionMode(meleeAnimMode)) {
        kitHands.updateSleeveWindOnly(
          dt,
          elapsed,
          1.4 + meleePhaseVel * 1.6,
          (meleeSlam01 - 0.5) * 2.0,
        );
      }

      const isKnifeMode =
        isMeleeActive &&
        (meleeAnimMode === 'knife_chest' ||
          meleeAnimMode === 'knife_overhead' ||
          meleeAnimMode === 'knife_underhand' ||
          meleeAnimMode === 'knife_slash' ||
          meleeAnimMode === 'knife_skull_flurry');
      if (shortKnife) {
        shortKnife.root.visible = isKnifeMode;
        if (isMeleeActive && meleeAnimMode === 'knife_skull_flurry') {
          if (shortKnife.root.parent !== kitHands.rightHandGroup) {
            kitHands.rightHandGroup.add(shortKnife.root);
          }
          shortKnife.root.position.set(-0.015, -0.042, 0.068);
          shortKnife.root.rotation.set(Math.PI * 0.94, 0, -0.18);
        } else {
          if (shortKnife.root.parent !== kitHands.leftPalmSocket) {
            kitHands.leftPalmSocket.add(shortKnife.root);
          }
          shortKnife.root.rotation.set(0, 0, 0);
          shortKnife.root.position.set(0, 0, 0);
          if (meleeAnimMode === 'knife_overhead') {
            shortKnife.root.rotation.x = Math.PI;
          }
        }
      }

      if (vActive) {
        if (vMode === 'snatch_struggle') {
          const shove = Math.sin(elapsed * 20) * 0.5 + 0.5;
          const thrash = Math.cos(elapsed * 14);
          kitHands.leftHandGroup.position
            .copy(_kitLeftRestPos)
            .add(_tmpOffset.set(-0.08 + thrash * 0.07, 0.04 + shove * 0.05, -0.26 - shove * 0.11));
          kitHands.leftHandGroup.quaternion
            .copy(_kitLeftRestQuat)
            .slerp(_reloadOverhandQuat, 0.72);
          kitHands.setPickupHandPose(0.55, 0.85);
          kitHands.setLeftElbowPose(-0.42, -0.18 * thrash, -0.45);
          if (!inVehicleMode) lockRightHandOnGrip(kitHands);
        } else if (vMode === 'sniff') {
          const lift = Math.sin(vProg * Math.PI);
          const inhaleBob = Math.sin(vProg * Math.PI * 3) * 0.012;
          kitHands.leftHandGroup.position
            .copy(_kitLeftRestPos)
            .add(_tmpOffset.set(0.08 * lift, 0.19 * lift + inhaleBob, 0.11 * lift));
          kitHands.leftHandGroup.quaternion.copy(_kitLeftRestQuat).slerp(_reloadOverhandQuat, lift * 0.9);
          kitHands.setPickupHandPose(0.45 * lift, 0.85 * lift);
          kitHands.setLeftElbowPose(-0.58 * lift, 0.28 * lift, -0.22 * lift);
          if (!inVehicleMode) lockRightHandOnGrip(kitHands);
        } else if (vMode === 'trunk_load' || vMode === 'trunk_unload') {
          const reach = Math.sin(vProg * Math.PI);
          const sign = vMode === 'trunk_load' ? 1 : -1;
          kitHands.leftHandGroup.position
            .copy(_kitLeftRestPos)
            .add(_tmpOffset.set(-0.04, -0.04 + 0.06 * sign * reach, -0.24 * reach));
          kitHands.leftHandGroup.quaternion.copy(_kitLeftRestQuat).slerp(_reloadMagQuat, reach * 0.78);
          kitHands.setPickupHandPose(0.75 * reach, 0.85 * reach);
          kitHands.setLeftElbowPose(-0.42 * reach, -0.12, -0.30 * reach);
          if (!inVehicleMode) lockRightHandOnGrip(kitHands);
        } else if (vMode === 'carry_parcel') {
          const walkSw = Math.sin(elapsed * 5.2) * 0.014 * Math.min(1, walkNorm + 0.2);
          kitHands.leftHandGroup.position
            .copy(_kitLeftRestPos)
            .add(_tmpOffset.set(0.05, -0.06 + walkSw, -0.16));
          kitHands.leftHandGroup.quaternion.copy(_kitLeftRestQuat).slerp(_reloadMagQuat, 0.55);
          kitHands.setPickupHandPose(0.5, 0.85);
          kitHands.setLeftElbowPose(-0.34, 0.16, -0.22);
          if (!inVehicleMode) lockRightHandOnGrip(kitHands);
        } else if (vMode === 'break_in') {
          const pry = Math.sin(vProg * Math.PI * 6) * 0.035;
          kitHands.leftHandGroup.position
            .copy(_kitLeftRestPos)
            .add(_tmpOffset.set(-0.10, -0.02 + pry, -0.22));
          kitHands.leftHandGroup.quaternion.copy(_kitLeftRestQuat).slerp(_reloadMagQuat, 0.65);
          kitHands.setPickupHandPose(0.35, 0.9);
          kitHands.setLeftElbowPose(-0.35, -0.18, -0.32);
          lockRightHandOnGrip(kitHands);
        } else if (vMode === 'bag_skim') {
          const dip = Math.sin(vProg * Math.PI * 3);
          kitHands.leftHandGroup.position
            .copy(_kitLeftRestPos)
            .add(_tmpOffset.set(0.02, -0.11 + dip * 0.04, -0.16));
          kitHands.leftHandGroup.quaternion.copy(_kitLeftRestQuat).slerp(_reloadMagQuat, 0.82);
          kitHands.setPickupHandPose(0.8, 0.45);
          kitHands.setLeftElbowPose(-0.28, 0.14, -0.22);
          lockRightHandOnGrip(kitHands);
        } else {
          // 'usurp' / 'throw': grab door & yank/fling driver onto street!
          const reachT = vProg < 0.45 ? THREE.MathUtils.smoothstep(vProg, 0, 0.45) : 1;
          const yankT = vProg > 0.45 ? THREE.MathUtils.smoothstep(vProg, 0.45, 1.0) : 0;
          const throwSweep = vMode === 'throw' ? yankT * 0.18 : 0;
          const fwdZ = THREE.MathUtils.lerp(0, -0.34, reachT) + yankT * 0.24;
          const grabX = -0.14 * reachT - yankT * 0.12 - throwSweep;
          const grabY = 0.04 * reachT - yankT * 0.08;
          kitHands.leftHandGroup.position.copy(_kitLeftRestPos).add(_tmpOffset.set(grabX, grabY, fwdZ));
          kitHands.leftHandGroup.quaternion.copy(_kitLeftRestQuat).slerp(_reloadMagQuat, reachT * 0.85);
          kitHands.setPickupHandPose(reachT * (1 - yankT * 0.7), yankT > 0.05 ? 0.95 : 0.25);
          kitHands.setLeftElbowPose(-0.48 * reachT, -0.25 * reachT, -0.38 * reachT);
          lockRightHandOnGrip(kitHands);
        }
        return;
      }

      if (isMeleeActive) {
        const u = meleeAnimProgress;
        const strike =
          u < 0.44
            ? Math.sin((u / 0.44) * Math.PI * 0.5)
            : Math.cos(((u - 0.44) / 0.56) * Math.PI * 0.5);
        const drive = strike * strike * (3 - 2 * strike);
        if (isKnifeMode) {
          if (meleeAnimMode === 'knife_chest') {
            kitHands.leftHandGroup.position
              .copy(_kitLeftRestPos)
              .add(_tmpOffset.set(0.06 * drive, 0.03 * drive, -0.29 * drive));
            _leftHandRotEuler.set(-0.62 * drive, -0.18 * drive, -0.15 * drive);
            kitHands.setLeftElbowPose(-0.45 * drive, 0.12 * drive, -0.28 * drive);
          } else if (meleeAnimMode === 'knife_overhead') {
            const lift = u < 0.26 ? Math.sin((u / 0.26) * Math.PI) : 0;
            kitHands.leftHandGroup.position
              .copy(_kitLeftRestPos)
              .add(_tmpOffset.set(0.05 * drive, 0.17 * lift - 0.08 * drive, -0.22 * drive));
            _leftHandRotEuler.set(0.45 * lift - 1.15 * drive, 0, -0.24 * drive);
            kitHands.setLeftElbowPose(-0.52 * drive, 0.16 * drive, -0.36 * drive);
          } else if (meleeAnimMode === 'knife_underhand') {
            const dip = u < 0.24 ? Math.sin((u / 0.24) * Math.PI) : 0;
            kitHands.leftHandGroup.position
              .copy(_kitLeftRestPos)
              .add(_tmpOffset.set(0.04 * drive, -0.12 * dip + 0.13 * drive, -0.26 * drive));
            _leftHandRotEuler.set(0.68 * drive, -0.10 * drive, 0.22 * drive);
            kitHands.setLeftElbowPose(-0.38 * drive, 0.10 * drive, -0.20 * drive);
          } else {
            // 'knife_slash': cross-body left-to-right arc
            const sweep = THREE.MathUtils.lerp(-0.14, 0.22, Math.min(1, u * 1.45)) * drive;
            kitHands.leftHandGroup.position
              .copy(_kitLeftRestPos)
              .add(_tmpOffset.set(sweep, 0.04 * drive, -0.21 * drive));
            _leftHandRotEuler.set(-0.28 * drive, -0.85 * drive, -0.95 * drive);
            kitHands.setLeftElbowPose(-0.42 * drive, 0.26 * drive, -0.45 * drive);
          }
          _leftHandShiftQuat.setFromEuler(_leftHandRotEuler);
          kitHands.leftHandGroup.quaternion.multiplyQuaternions(_kitLeftRestQuat, _leftHandShiftQuat);
          kitHands.setPickupHandPose(0, 0.94);
          lockRightHandOnGrip(kitHands);
        } else if (meleeAnimMode === 'stealth_choke') {
          // Twin-hand quiet choke grip behind enemy neck
          const clampPulse = 0.85 + Math.sin(u * Math.PI * 5) * 0.15;
          kitHands.leftHandGroup.position
            .copy(_kitLeftRestPos)
            .add(_tmpOffset.set(0.03 * drive, 0.14 * drive, -0.32 * drive));
          kitHands.leftHandGroup.quaternion
            .copy(_kitLeftRestQuat)
            .slerp(_reloadOverhandQuat, 0.82 * drive);
          kitHands.setPickupHandPose(0.15, clampPulse * drive);
          kitHands.setLeftElbowPose(-0.48 * drive, 0.20 * drive, -0.35 * drive);
          kitHands.rightHandGroup.position
            .copy(_kitRightRestPos)
            .add(_tmpOffset.set(-0.08 * drive, 0.14 * drive, -0.30 * drive));
          kitHands.rightHandGroup.quaternion.copy(_kitRightRestQuat);
          kitHands.setRightElbowPose(-0.48 * drive, -0.20 * drive, 0.35 * drive);
        } else if (isFullExecutionMode(meleeAnimMode)) {
          applyExecutionHandsPose(
            kitHands,
            meleeAnimMode,
            u,
            meleeVariant,
            meleeSlam01,
            weaponPivot.position,
            _kitLeftRestPos,
            _kitLeftRestQuat,
            _kitRightRestPos,
            _kitRightRestQuat,
            _kitLeftRestPos,
            _kitLeftRestQuat,
            _kitRightRestPos,
            _kitRightRestQuat,
            meleeTargetCamValid ? meleeTargetCamPos : null,
            _tmpOffset,
          );
        } else if (meleeAnimMode === 'lens_wipe') {
          kitHands.rightHandGroup.visible = true;
          applyLensWipeHandsPose(
            kitHands,
            u,
            weaponPivot.position,
            _kitLeftRestPos,
            _kitLeftRestQuat,
            _tmpOffset,
          );
          lockRightHandOnGrip(kitHands);
        } else {
          // TWO-HANDED long-gun strikes (carbine_butt, auto_sweep, shotgun_pump_strike, weapon_thrust):
          kitHands.rightHandGroup.visible = true;
          kitHands.leftHandGroup.position.copy(_kitLeftRestPos);
          kitHands.leftHandGroup.quaternion.copy(_kitLeftRestQuat);
          kitHands.resetLeftElbowPose(0);
          kitHands.setLeftHandReloadPose(0, 0);
          kitHands.setPickupHandPose(0, 0);
          lockRightHandOnGrip(kitHands);
        }
        return;
      }
      kitHands.rightHandGroup.visible = true;

      // Two-handed weapons keep BOTH hands firmly gripping/bracing the weapon during wall climb,
      // while allowing quick one-handed chest step-up support on left hand.
      if (!combatBusy) {
        const freeHandHandled = applyFreeHandParkourClimb(
          kitHands,
          weaponPivot,
          pk,
          dt,
          elapsed,
          false,
        );
        if (!freeHandHandled) {
          const alpha = 1 - Math.exp(-16 * dt);
          _tmpOffset.set(
            _kitLeftRestPos.x + _parkourPose.leftHandShiftX,
            _kitLeftRestPos.y + _parkourPose.leftHandShiftY,
            _kitLeftRestPos.z + _parkourPose.leftHandShiftZ,
          );
          _leftHandRotEuler.set(
            _parkourPose.leftHandRotX,
            _parkourPose.leftHandRotY,
            _parkourPose.leftHandRotZ,
          );
          _leftHandShiftQuat.setFromEuler(_leftHandRotEuler);
          _leftHandTargetQuat.multiplyQuaternions(_kitLeftRestQuat, _leftHandShiftQuat);

          kitHands.leftHandGroup.position.lerp(_tmpOffset, alpha);
          kitHands.leftHandGroup.quaternion.slerp(_leftHandTargetQuat, alpha);
          kitHands.setLeftElbowPose(
            _parkourPose.leftElbowRotX,
            _parkourPose.leftElbowRotY,
            _parkourPose.leftElbowRotZ,
          );
          kitHands.setRightElbowPose(
            _parkourPose.rightElbowRotX,
            _parkourPose.rightElbowRotY,
            _parkourPose.rightElbowRotZ,
          );
          kitHands.setPickupHandPose(0, 0);
          kitHands.rightHandGroup.position.copy(_kitRightRestPos);
          kitHands.rightHandGroup.quaternion.copy(_kitRightRestQuat);
        }
      } else {
        lockRightHandOnGrip(kitHands);
      }
      return;
    }

    // Legacy non-kit path (untouched for main game)
    const reloadDip = isReloading ? Math.sin(reloadU * Math.PI) * 0.12 : 0;
    const holsterDrop = (1 - drawFrac) * 0.34 + smokingLower * 0.34;
    const seatedOffsetY = trainSeated ? -0.015 : 0;

    if (currentWeaponId === 'pump_shotgun') {
      if (pumpTimer > 0 && spec.pumpCycleSec > 0) {
        const u = 1.0 - pumpTimer / spec.pumpCycleSec;
        if (u > 0.16 && u < 0.78) {
          const p = (u - 0.16) / 0.62;
          pumpStroke = Math.sin(p * Math.PI);
          pumpTilt = pumpStroke;
        }
      } else if (isReloading && reloadU > 0.78 && reloadU < 0.96) {
        const p = (reloadU - 0.78) / 0.18;
        pumpStroke = Math.sin(p * Math.PI);
        pumpTilt = pumpStroke * 0.8;
      }
      if (activeSlot.pumpForend) {
        activeSlot.pumpForend.position.z = activeSlot.pumpForendRestZ - pumpStroke * 0.098;
      }
      if (leftArm) {
        leftArm.position.set(0, -0.008, -0.022 + pumpStroke * 0.084);
      }
    } else if (leftArm) {
      leftArm.position.set(0, 0, 0);
    }

    const recoilPitch =
      currentWeaponId === 'pump_shotgun' ? recoilKick * 0.145 : recoilKick * 0.085;
    const recoilBack =
      currentWeaponId === 'pump_shotgun' ? recoilKick * 0.072 : recoilKick * 0.048;

    weaponPivot.position.set(
      0.205 + bobX + trainSwayX - pumpTilt * 0.012,
      -0.195 +
        bobY -
        holsterDrop -
        reloadDip +
        seatedOffsetY +
        recoilKick * 0.014 -
        pumpTilt * 0.01,
      -0.41 + recoilBack + pumpStroke * 0.014,
    );
    weaponPivot.rotation.set(
      recoilPitch - (1 - drawFrac) * 0.58 - reloadDip * 1.4 + pumpTilt * 0.065,
      trainSwayX * 0.65 - pumpTilt * 0.04,
      -recoilKick * 0.035 - (1 - drawFrac) * 0.24 + pumpTilt * 0.16,
    );
  };

  return {
    hooks,
    isDrawn: () => drawn && active,
    isActive: () => active,
    toggleDraw,
    holsterImmediate,
    selectWeapon,
    getWeaponId: () => currentWeaponId,
    getWeaponSpec: () => getSharedWeaponSpec(currentWeaponId),
    getSightLineY: () => slots[currentWeaponId].kitRig?.sightLineY ?? 0.0685,
    getAmmoState: () => ({
      ammoInMag: ammoByWeapon[currentWeaponId],
      magazineSize: getSharedWeaponSpec(currentWeaponId).magazineSize,
      reloading: reloadTimer > 0,
    }),
    setAdsBlend: (ads01: number) => {
      adsBlend = THREE.MathUtils.clamp(ads01, 0, 1);
    },
    setSmokingLower: (lower01: number) => {
      smokingLower = THREE.MathUtils.clamp(lower01, 0, 1);
    },
    setHijackPull: (pull01: number) => {
      hijackPull = THREE.MathUtils.clamp(pull01, 0, 1);
    },
    setVehicleAnimState: (st: VehicleHandsAnimState) => {
      vehicleAnimMode = st.mode;
      vehicleAnimProgress = THREE.MathUtils.clamp(st.progress01, 0, 1);
    },
    setInVehicleMode: (inCar: boolean) => {
      inVehicleMode = inCar;
    },
    setMeleeAnimState: (st: MeleeHandsAnimState) => {
      const wasExec = isFullExecutionMode(prevMeleeAnimMode);
      meleeAnimMode = st.mode;
      meleeAnimProgress = THREE.MathUtils.clamp(st.progress01, 0, 1);
      if (st.targetCamX !== undefined && st.targetCamY !== undefined && st.targetCamZ !== undefined) {
        meleeTargetCamValid = true;
        meleeTargetCamPos.set(st.targetCamX, st.targetCamY, st.targetCamZ);
      } else {
        meleeTargetCamValid = false;
      }
      meleeSlam01 = st.slam01 !== undefined ? THREE.MathUtils.clamp(st.slam01, 0, 1) : 0;
      meleeVariant = st.variant ?? 0;
      meleePhaseVel = st.phaseVel01 ?? 0;
      // 1E STRAY LIMB EXIT FIX: when leaving any execution mode back to normal,
      // immediately snap-restore both hands, elbows, fingers, right-hand visibility,
      // and knife parent while smoothing weapon redraw so no arm/elbow lags in frame!
      if (wasExec && !isFullExecutionMode(st.mode) && kitHands) {
        kitHands.rightHandGroup.visible = true;
        kitHands.leftHandGroup.position.copy(_kitLeftRestPos);
        kitHands.leftHandGroup.quaternion.copy(_kitLeftRestQuat);
        kitHands.rightHandGroup.position.copy(_kitRightRestPos);
        kitHands.rightHandGroup.quaternion.copy(_kitRightRestQuat);
        kitHands.resetLeftElbowPose(0);
        kitHands.resetRightElbowPose(0);
        kitHands.setPickupHandPose(0, 0);
        kitHands.setLeftHandReloadPose(0, 0);
        if (shortKnife) {
          if (shortKnife.root.parent !== kitHands.leftPalmSocket) {
            kitHands.leftPalmSocket.add(shortKnife.root);
          }
          shortKnife.root.visible = false;
        }
        execExitRedraw = 1.0;
      }
      prevMeleeAnimMode = st.mode;
    },
    addHandBlood: (amount: number) => {
      handBlood01 = Math.min(1, handBlood01 + Math.max(0, amount));
    },
    setDamageMultiplier: (mult: number) => {
      damageMultiplier = Math.max(0.5, mult);
    },
    setParkourState: (state: Readonly<ParkourAnimState>) => {
      parkourState = state;
    },
    setMutedRealism: (enabled: boolean) => {
      // Mute overly bright neon-green accents on retro kit weapons for grounded 1970s Hotel visuals
      // without editing frozen src/fps/ sources.
      const hsl = { h: 0, s: 0, l: 0 };
      const applyToRoot = (rootObj: THREE.Object3D) => {
        rootObj.traverse((node) => {
          if (!(node instanceof THREE.Mesh)) return;
          const mats = Array.isArray(node.material) ? node.material : [node.material];
          for (const m of mats) {
            if (!(m instanceof THREE.MeshStandardMaterial)) continue;
            const ud = m.userData as {
              __origColor?: number;
              __origEmissive?: number;
              __origEmissiveInt?: number;
            };
            if (ud.__origColor === undefined) {
              ud.__origColor = m.color.getHex();
              ud.__origEmissive = m.emissive.getHex();
              ud.__origEmissiveInt = m.emissiveIntensity;
            }
            const origColor = ud.__origColor;
            const origEmissive = ud.__origEmissive ?? 0;
            const origEmissiveInt = ud.__origEmissiveInt ?? 1;
            if (enabled) {
              m.color.setHex(origColor);
              m.color.getHSL(hsl);
              // Tone down bright green/cyan plastic or glowing accents into dark blued steel / muted olive
              if (hsl.h > 0.22 && hsl.h < 0.48 && hsl.s > 0.35 && hsl.l > 0.26) {
                m.color.setHSL(hsl.h, Math.min(hsl.s, 0.14), Math.min(hsl.l, 0.22));
              }
              m.emissive.setHex(origEmissive);
              m.emissive.getHSL(hsl);
              if (hsl.h > 0.20 && hsl.h < 0.50 && hsl.s > 0.30) {
                m.emissive.setHex(0x14181c);
                m.emissiveIntensity = Math.min(origEmissiveInt, 0.12);
              }
            } else {
              m.color.setHex(origColor);
              m.emissive.setHex(origEmissive);
              m.emissiveIntensity = origEmissiveInt;
            }
          }
        });
      };
      for (const id of SHARED_WEAPON_IDS) {
        applyToRoot(slots[id].mesh);
      }
    },
    consumeReloadJolt: (out: ReloadCameraJolt) => {
      if (!hasPendingJolt) return false;
      out.pitch = pendingJolt.pitch;
      out.yaw = pendingJolt.yaw;
      out.roll = pendingJolt.roll;
      out.trauma = pendingJolt.trauma;
      pendingJolt.pitch = 0;
      pendingJolt.yaw = 0;
      pendingJolt.roll = 0;
      pendingJolt.trauma = 0;
      hasPendingJolt = false;
      return true;
    },
    getReloadCameraTilt: (out: { pitch: number; roll: number }) => {
      if (reloadTimer <= 0) {
        out.pitch = 0;
        out.roll = 0;
        return;
      }
      const spec = getSharedWeaponSpec(currentWeaponId);
      const u = THREE.MathUtils.clamp(1 - reloadTimer / Math.max(0.01, spec.reloadSec), 0, 1);
      const env = Math.sin(u * Math.PI);
      if (currentWeaponId === 'pump_shotgun') {
        const rackPhase = u > 0.74 ? Math.sin(((u - 0.74) / 0.26) * Math.PI) : 0;
        out.roll = -0.048 * env + 0.040 * rackPhase;
        out.pitch = -0.026 * env + 0.022 * rackPhase;
      } else if (currentWeaponId === 'full_auto_carbine') {
        const boltPhase = u > 0.68 ? Math.sin(((u - 0.68) / 0.32) * Math.PI) : 0;
        out.roll = -0.042 * env + 0.032 * boltPhase;
        out.pitch = -0.022 * env + 0.018 * boltPhase;
      } else {
        const boltPhase = u > 0.64 ? Math.sin(((u - 0.64) / 0.36) * Math.PI) : 0;
        out.roll = -0.040 * env + 0.034 * boltPhase;
        out.pitch = -0.020 * env + 0.016 * boltPhase;
      }
    },
    triggerFire,
    triggerReload,
    update,
    dispose: () => {
      if (typeof window !== 'undefined' && !callbacks.disableDirectKeybinds) {
        window.removeEventListener('keydown', onKeyDown);
      }
      for (const id of SHARED_WEAPON_IDS) {
        slots[id].kitRig?.dispose();
      }
      shortKnife?.dispose();
      kitHands?.dispose();
      camera.remove(viewRoot);
    },
  };
}
