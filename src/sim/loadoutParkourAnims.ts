// Per-Loadout Parkour Animation Sets (ZERO shared/copied sets)
// Covers all 8 loadouts:
//   1. service_carbine   (retroSmg — AK-74M)          [two-handed]
//   2. full_auto_carbine (rustSmg  — PP-41 Drum)      [two-handed]
//   3. pump_shotgun      (rustShotgun — KS-23 Vostok) [two-handed]
//   4. futuristic        (VX-9 Combat Shotgun)        [two-handed]
//   5. pistol            (pistol9mm)                  [one-handed; free hand climbs]
//   6. sword             (Tactical Katana)            [one-handed; free hand climbs]
//   7. flashlight        (Utility Flashlight)         [live SpotLight sweeps w/ motion]
//   8. unarmed           (Empty Hand)                 [both hands free; fastest & cleanest]
//
// Zero per-frame heap allocations in evaluation functions.

import * as THREE from 'three';

export type ParkourLoadoutId =
  | 'service_carbine'
  | 'full_auto_carbine'
  | 'pump_shotgun'
  | 'futuristic'
  | 'pistol'
  | 'sword'
  | 'flashlight'
  | 'unarmed';

export const ALL_PARKOUR_LOADOUT_IDS: readonly ParkourLoadoutId[] = [
  'service_carbine',
  'full_auto_carbine',
  'pump_shotgun',
  'futuristic',
  'pistol',
  'sword',
  'flashlight',
  'unarmed',
] as const;

export type LoadoutHandMode = 'twoHanded' | 'oneHandedFreeClimb' | 'flashlightLive' | 'bothHandsFree';

export interface LoadoutParkourPoseSet {
  readonly id: ParkourLoadoutId;
  readonly label: string;
  readonly handMode: LoadoutHandMode;
  /** Multiplier applied to late-climb speed (unarmed is fastest = 1.24). */
  readonly climbSpeedMultiplier: number;
  /** Distinct weapon weight lag during vertical movement/landings. */
  readonly weightLag: number;

  // 1. WALL CONTACT (during ~200 ms window — NO hands up; pure surface compression)
  readonly contactPivotOffset: readonly [number, number, number];
  readonly contactPivotRot: readonly [number, number, number];
  readonly contactLeftHandShift: readonly [number, number, number];
  readonly contactElbowShift: readonly [number, number, number];

  // 2. WALL JUMP (triggered on-time inside ~200 ms window — cancels climb)
  readonly wallJumpDurationSec: number;
  readonly wallJumpPivotOffset: readonly [number, number, number];
  readonly wallJumpPivotRot: readonly [number, number, number];
  readonly wallJumpWhipPitch: number;
  readonly wallJumpWhipRoll: number;
  readonly wallJumpLeftHandPull: readonly [number, number, number];
  readonly wallJumpLeftElbowRot: readonly [number, number, number];

  // 3. LATE CLIMB (arms ONLY after window closes — distinct per loadout)
  readonly lateClimbPivotOffset: readonly [number, number, number];
  readonly lateClimbPivotRot: readonly [number, number, number];
  readonly lateClimbPullAmp: readonly [number, number, number];
  readonly lateClimbMantlePitch: number;
  readonly lateClimbMantleRoll: number;
  /** For two-handed weapons: distinct forend/brace shift keeping both hands on weapon */
  readonly lateClimbSupportShift: readonly [number, number, number];
  readonly lateClimbSupportRot: readonly [number, number, number];
  readonly lateClimbSupportElbow: readonly [number, number, number];
  /** For flashlight: live beam yaw/pitch sweeps through contact -> mantle -> landing */
  readonly beamSweepYaw: number;
  readonly beamSweepPitch: number;

  // 4. SLIDE / HIP-LEVEL VAULT (NO hands up, NO climb animation, EVER)
  readonly slidePivotOffset: readonly [number, number, number];
  readonly slidePivotRot: readonly [number, number, number];
  readonly slideVaultPivotOffset: readonly [number, number, number];
  readonly slideVaultPivotRot: readonly [number, number, number];
  readonly slideElbowTuck: readonly [number, number, number];
}

export const LOADOUT_PARKOUR_SETS: Readonly<Record<ParkourLoadoutId, LoadoutParkourPoseSet>> = {
  service_carbine: {
    id: 'service_carbine',
    label: 'AK-74M Service Carbine (Two-Handed)',
    handMode: 'twoHanded',
    climbSpeedMultiplier: 0.98,
    weightLag: 1.04,
    contactPivotOffset: [0.018, -0.024, 0.014],
    contactPivotRot: [-0.075, 0.055, -0.11],
    contactLeftHandShift: [0.004, -0.008, 0.012],
    contactElbowShift: [0.08, 0.04, 0.05],
    wallJumpDurationSec: 0.42,
    wallJumpPivotOffset: [0.032, 0.026, -0.024],
    wallJumpPivotRot: [0.16, 0.12, -0.24],
    wallJumpWhipPitch: -0.14,
    wallJumpWhipRoll: 0.19,
    wallJumpLeftHandPull: [-0.006, 0.012, 0.018],
    wallJumpLeftElbowRot: [0.14, -0.08, 0.16],
    lateClimbPivotOffset: [0.068, -0.052, 0.036],
    lateClimbPivotRot: [0.34, 0.36, -0.44],
    lateClimbPullAmp: [-0.022, -0.034, 0.024],
    lateClimbMantlePitch: -0.28,
    lateClimbMantleRoll: 0.24,
    lateClimbSupportShift: [-0.012, 0.018, 0.038],
    lateClimbSupportRot: [0.18, 0.22, -0.14],
    lateClimbSupportElbow: [0.32, 0.26, 0.18],
    beamSweepYaw: 0,
    beamSweepPitch: 0,
    slidePivotOffset: [0.022, -0.022, -0.012],
    slidePivotRot: [-0.04, 0.06, -0.23],
    slideVaultPivotOffset: [0.042, -0.026, 0.014],
    slideVaultPivotRot: [-0.065, 0.14, -0.27],
    slideElbowTuck: [0.12, 0.08, 0.09],
  },

  full_auto_carbine: {
    id: 'full_auto_carbine',
    label: 'PP-41 Drum SMG (Two-Handed)',
    handMode: 'twoHanded',
    climbSpeedMultiplier: 1.01,
    weightLag: 1.12,
    contactPivotOffset: [0.026, -0.030, 0.018],
    contactPivotRot: [-0.052, -0.065, -0.16],
    contactLeftHandShift: [-0.006, -0.012, 0.016],
    contactElbowShift: [0.11, -0.05, 0.07],
    wallJumpDurationSec: 0.40,
    wallJumpPivotOffset: [-0.028, 0.030, -0.018],
    wallJumpPivotRot: [0.19, -0.15, 0.21],
    wallJumpWhipPitch: -0.18,
    wallJumpWhipRoll: -0.23,
    wallJumpLeftHandPull: [0.008, 0.015, 0.022],
    wallJumpLeftElbowRot: [0.18, 0.11, -0.14],
    lateClimbPivotOffset: [0.094, -0.064, 0.042],
    lateClimbPivotRot: [0.22, -0.28, -0.56],
    lateClimbPullAmp: [-0.018, -0.042, 0.030],
    lateClimbMantlePitch: -0.22,
    lateClimbMantleRoll: -0.29,
    lateClimbSupportShift: [0.014, 0.012, 0.052],
    lateClimbSupportRot: [0.24, -0.18, 0.22],
    lateClimbSupportElbow: [0.38, -0.22, 0.24],
    beamSweepYaw: 0,
    beamSweepPitch: 0,
    slidePivotOffset: [-0.018, -0.028, -0.016],
    slidePivotRot: [-0.06, -0.11, -0.31],
    slideVaultPivotOffset: [0.054, -0.022, 0.020],
    slideVaultPivotRot: [-0.088, -0.16, -0.34],
    slideElbowTuck: [0.16, -0.09, 0.13],
  },

  pump_shotgun: {
    id: 'pump_shotgun',
    label: 'KS-23 Vostok Pump Shotgun (Two-Handed)',
    handMode: 'twoHanded',
    climbSpeedMultiplier: 0.91,
    weightLag: 1.35,
    contactPivotOffset: [0.030, -0.038, 0.024],
    contactPivotRot: [-0.095, 0.082, -0.19],
    contactLeftHandShift: [0.0, -0.014, 0.020],
    contactElbowShift: [0.14, 0.06, 0.09],
    wallJumpDurationSec: 0.46,
    wallJumpPivotOffset: [0.046, 0.020, 0.026],
    wallJumpPivotRot: [0.24, 0.18, -0.29],
    wallJumpWhipPitch: -0.21,
    wallJumpWhipRoll: 0.26,
    wallJumpLeftHandPull: [0.0, 0.008, 0.034],
    wallJumpLeftElbowRot: [0.22, -0.12, 0.20],
    lateClimbPivotOffset: [0.108, -0.074, 0.048],
    lateClimbPivotRot: [0.42, -0.34, -0.38],
    lateClimbPullAmp: [-0.028, -0.048, 0.036],
    lateClimbMantlePitch: -0.34,
    lateClimbMantleRoll: 0.31,
    lateClimbSupportShift: [0.006, 0.022, 0.064],
    lateClimbSupportRot: [0.14, 0.12, -0.20],
    lateClimbSupportElbow: [0.42, 0.20, 0.28],
    beamSweepYaw: 0,
    beamSweepPitch: 0,
    slidePivotOffset: [0.028, -0.032, 0.012],
    slidePivotRot: [-0.075, 0.095, -0.36],
    slideVaultPivotOffset: [0.062, -0.030, 0.024],
    slideVaultPivotRot: [-0.105, 0.20, -0.38],
    slideElbowTuck: [0.19, 0.11, 0.15],
  },

  futuristic: {
    id: 'futuristic',
    label: 'VX-9 Heavy Combat Shotgun (Two-Handed)',
    handMode: 'twoHanded',
    climbSpeedMultiplier: 0.93,
    weightLag: 1.26,
    contactPivotOffset: [-0.012, -0.034, 0.020],
    contactPivotRot: [-0.11, -0.04, 0.12],
    contactLeftHandShift: [-0.010, -0.010, 0.018],
    contactElbowShift: [0.12, -0.07, 0.10],
    wallJumpDurationSec: 0.44,
    wallJumpPivotOffset: [-0.034, 0.034, 0.016],
    wallJumpPivotRot: [0.22, -0.22, 0.28],
    wallJumpWhipPitch: -0.17,
    wallJumpWhipRoll: -0.28,
    wallJumpLeftHandPull: [-0.010, 0.016, 0.028],
    wallJumpLeftElbowRot: [0.20, 0.14, -0.18],
    lateClimbPivotOffset: [0.056, -0.058, 0.054],
    lateClimbPivotRot: [0.48, 0.28, 0.26],
    lateClimbPullAmp: [0.020, -0.040, 0.032],
    lateClimbMantlePitch: -0.36,
    lateClimbMantleRoll: -0.24,
    lateClimbSupportShift: [-0.018, 0.026, 0.058],
    lateClimbSupportRot: [0.26, -0.24, 0.16],
    lateClimbSupportElbow: [0.46, -0.26, 0.22],
    beamSweepYaw: 0,
    beamSweepPitch: 0,
    slidePivotOffset: [-0.024, -0.026, -0.018],
    slidePivotRot: [-0.09, -0.14, 0.24],
    slideVaultPivotOffset: [0.034, -0.034, -0.016],
    slideVaultPivotRot: [-0.12, -0.19, 0.29],
    slideElbowTuck: [0.17, -0.12, 0.14],
  },

  pistol: {
    id: 'pistol',
    label: '9mm Tactical Pistol (One-Handed + Free Climb Hand)',
    handMode: 'oneHandedFreeClimb',
    climbSpeedMultiplier: 1.08,
    weightLag: 0.85,
    contactPivotOffset: [0.014, -0.020, 0.012],
    contactPivotRot: [-0.06, 0.04, -0.10],
    contactLeftHandShift: [0.0, -0.008, 0.008],
    contactElbowShift: [0.06, 0.04, 0.04],
    wallJumpDurationSec: 0.36,
    wallJumpPivotOffset: [0.048, 0.028, -0.026],
    wallJumpPivotRot: [0.14, 0.18, -0.28],
    wallJumpWhipPitch: -0.12,
    wallJumpWhipRoll: 0.24,
    wallJumpLeftHandPull: [-0.026, 0.038, 0.020],
    wallJumpLeftElbowRot: [0.28, -0.16, 0.22],
    lateClimbPivotOffset: [0.084, -0.044, 0.022],
    lateClimbPivotRot: [0.20, 0.18, -0.18],
    lateClimbPullAmp: [0.012, -0.020, 0.014],
    lateClimbMantlePitch: -0.18,
    lateClimbMantleRoll: 0.16,
    lateClimbSupportShift: [0, 0, 0],
    lateClimbSupportRot: [0, 0, 0],
    lateClimbSupportElbow: [0, 0, 0],
    beamSweepYaw: 0,
    beamSweepPitch: 0,
    slidePivotOffset: [0.026, -0.022, -0.010],
    slidePivotRot: [-0.03, 0.08, -0.24],
    slideVaultPivotOffset: [0.044, -0.018, -0.014],
    slideVaultPivotRot: [-0.055, 0.12, -0.19],
    slideElbowTuck: [0.10, 0.06, 0.08],
  },

  sword: {
    id: 'sword',
    label: 'Tactical Katana (One-Handed Retention + Free Climb Hand)',
    handMode: 'oneHandedFreeClimb',
    climbSpeedMultiplier: 1.07,
    weightLag: 0.92,
    contactPivotOffset: [0.024, -0.028, 0.018],
    contactPivotRot: [-0.08, -0.12, 0.18],
    contactLeftHandShift: [-0.014, -0.010, 0.014],
    contactElbowShift: [0.10, 0.06, 0.06],
    wallJumpDurationSec: 0.38,
    wallJumpPivotOffset: [0.060, 0.036, -0.032],
    wallJumpPivotRot: [-0.22, -0.28, 0.36],
    wallJumpWhipPitch: 0.18,
    wallJumpWhipRoll: -0.30,
    wallJumpLeftHandPull: [-0.032, 0.042, 0.016],
    wallJumpLeftElbowRot: [0.32, 0.18, 0.24],
    lateClimbPivotOffset: [0.092, -0.050, 0.028],
    lateClimbPivotRot: [-0.22, -0.26, -0.28],
    lateClimbPullAmp: [0.016, -0.024, 0.012],
    lateClimbMantlePitch: 0.20,
    lateClimbMantleRoll: -0.22,
    lateClimbSupportShift: [0, 0, 0],
    lateClimbSupportRot: [0, 0, 0],
    lateClimbSupportElbow: [0, 0, 0],
    beamSweepYaw: 0,
    beamSweepPitch: 0,
    slidePivotOffset: [0.032, -0.024, 0.012],
    slidePivotRot: [-0.14, -0.18, 0.32],
    slideVaultPivotOffset: [0.052, -0.022, -0.018],
    slideVaultPivotRot: [-0.16, -0.22, 0.24],
    slideElbowTuck: [0.14, -0.10, 0.12],
  },

  flashlight: {
    id: 'flashlight',
    label: 'Utility Flashlight (Live Beam + Free Climb Hand)',
    handMode: 'flashlightLive',
    climbSpeedMultiplier: 1.10,
    weightLag: 0.88,
    contactPivotOffset: [0.016, -0.018, 0.008],
    contactPivotRot: [0.085, 0.045, -0.08],
    contactLeftHandShift: [-0.010, -0.010, 0.008],
    contactElbowShift: [0.08, 0.04, 0.05],
    wallJumpDurationSec: 0.37,
    wallJumpPivotOffset: [0.038, 0.032, -0.024],
    wallJumpPivotRot: [-0.20, 0.24, -0.18],
    wallJumpWhipPitch: 0.24,
    wallJumpWhipRoll: 0.20,
    wallJumpLeftHandPull: [-0.028, 0.040, 0.018],
    wallJumpLeftElbowRot: [0.24, -0.12, 0.18],
    lateClimbPivotOffset: [0.072, -0.020, 0.014],
    lateClimbPivotRot: [0.18, 0.14, -0.12],
    lateClimbPullAmp: [0.010, -0.018, 0.010],
    lateClimbMantlePitch: -0.34,
    lateClimbMantleRoll: 0.14,
    lateClimbSupportShift: [0, 0, 0],
    lateClimbSupportRot: [0, 0, 0],
    lateClimbSupportElbow: [0, 0, 0],
    beamSweepYaw: 0.34,
    beamSweepPitch: 0.38,
    slidePivotOffset: [0.020, -0.020, -0.016],
    slidePivotRot: [-0.12, 0.16, -0.20],
    slideVaultPivotOffset: [0.038, -0.016, -0.020],
    slideVaultPivotRot: [-0.16, 0.22, -0.16],
    slideElbowTuck: [0.11, 0.08, 0.07],
  },

  unarmed: {
    id: 'unarmed',
    label: 'Empty Hand (Both Hands Free — Fastest Cleanest Climb)',
    handMode: 'bothHandsFree',
    climbSpeedMultiplier: 1.24,
    weightLag: 0.72,
    contactPivotOffset: [0.0, -0.026, 0.016],
    contactPivotRot: [-0.06, 0.0, 0.0],
    contactLeftHandShift: [-0.016, -0.018, 0.016],
    contactElbowShift: [0.12, 0.08, 0.08],
    wallJumpDurationSec: 0.34,
    wallJumpPivotOffset: [0.0, 0.032, -0.022],
    wallJumpPivotRot: [0.18, 0.0, 0.12],
    wallJumpWhipPitch: -0.16,
    wallJumpWhipRoll: 0.16,
    wallJumpLeftHandPull: [-0.036, 0.048, -0.016],
    wallJumpLeftElbowRot: [0.34, -0.18, 0.26],
    lateClimbPivotOffset: [0.0, 0.0, 0.0],
    lateClimbPivotRot: [0.0, 0.0, 0.0],
    lateClimbPullAmp: [0.0, -0.014, 0.0],
    lateClimbMantlePitch: -0.06,
    lateClimbMantleRoll: 0.0,
    lateClimbSupportShift: [0, 0, 0],
    lateClimbSupportRot: [0, 0, 0],
    lateClimbSupportElbow: [0, 0, 0],
    beamSweepYaw: 0,
    beamSweepPitch: 0,
    slidePivotOffset: [0.0, -0.030, -0.018],
    slidePivotRot: [-0.08, 0.0, -0.18],
    slideVaultPivotOffset: [0.0, -0.024, -0.022],
    slideVaultPivotRot: [-0.10, 0.0, -0.14],
    slideElbowTuck: [0.16, 0.12, 0.10],
  },
};

export interface EvaluatedLoadoutParkourPose {
  pivotPosX: number;
  pivotPosY: number;
  pivotPosZ: number;
  pivotRotX: number;
  pivotRotY: number;
  pivotRotZ: number;
  leftHandShiftX: number;
  leftHandShiftY: number;
  leftHandShiftZ: number;
  leftHandRotX: number;
  leftHandRotY: number;
  leftHandRotZ: number;
  leftElbowRotX: number;
  leftElbowRotY: number;
  leftElbowRotZ: number;
  rightElbowRotX: number;
  rightElbowRotY: number;
  rightElbowRotZ: number;
  beamYawOffset: number;
  beamPitchOffset: number;
}

export function createEvaluatedLoadoutParkourPose(): EvaluatedLoadoutParkourPose {
  return {
    pivotPosX: 0,
    pivotPosY: 0,
    pivotPosZ: 0,
    pivotRotX: 0,
    pivotRotY: 0,
    pivotRotZ: 0,
    leftHandShiftX: 0,
    leftHandShiftY: 0,
    leftHandShiftZ: 0,
    leftHandRotX: 0,
    leftHandRotY: 0,
    leftHandRotZ: 0,
    leftElbowRotX: 0,
    leftElbowRotY: 0,
    leftElbowRotZ: 0,
    rightElbowRotX: 0,
    rightElbowRotY: 0,
    rightElbowRotZ: 0,
    beamYawOffset: 0,
    beamPitchOffset: 0,
  };
}

/**
 * Evaluates a loadout's unique procedural parkour pose offsets across:
 *  - Wall-contact impact compression (inside 200ms window — NO hands up)
 *  - On-time wall jump (cancels climb)
 *  - Late climb (ONLY after window closes)
 *  - Ground slide & hip-level waist vault (NO hands up, NO climb anim)
 * Zero heap allocations; mutates `out` in place.
 */
export function evaluateLoadoutParkourPose(
  set: LoadoutParkourPoseSet,
  params: {
    wallContactCompression01: number;
    wallContactBlend: number;
    wallJumpBlend: number;
    wallJumpProgress01: number;
    wallSide: -1 | 0 | 1;
    lateClimbBlend: number;
    lateClimbProgress01: number;
    armClimbBlend: number;
    armClimbPhase: number;
    slideBlend: number;
    vaultBlend: number;
    vaultProgress01: number;
    stepUpBlend?: number;
    stepUpProgress01?: number;
    jumpCharge01?: number;
    climbVariant?: number;
    adsSmooth: number;
  },
  out: EvaluatedLoadoutParkourPose,
): void {
  const adsDamp = 1 - params.adsSmooth * 0.72;
  const sideSign = params.wallSide === 0 ? 1 : params.wallSide;

  // 1. Contact compression inside 200 ms window (no hands up; weapon gripped tight)
  const cMask = params.wallContactBlend * (0.25 + 0.75 * params.wallContactCompression01) * adsDamp;

  // 2. Wall jump whip & recovery bell
  const wju = THREE.MathUtils.clamp(params.wallJumpProgress01, 0, 1);
  const wjBell = Math.sin(wju * Math.PI);
  const wjSnap = wju < 0.35 ? Math.sin((wju / 0.35) * Math.PI * 0.5) : 1 - THREE.MathUtils.smoothstep(wju, 0.35, 1.0);
  const wjMask = params.wallJumpBlend * adsDamp;

  // 3. Late climb (ONLY active after 200ms window closes) + 3-style organic variation
  const climbBlend = Math.max(params.lateClimbBlend, params.armClimbBlend);
  const cu = THREE.MathUtils.clamp(params.lateClimbProgress01, 0, 1);
  const climbPullWave =
    params.lateClimbBlend > 0.02
      ? Math.sin(cu * Math.PI)
      : params.armClimbBlend > 0.02
        ? Math.sin(params.armClimbPhase) * 0.45
        : 0;
  const mantleBeat = params.lateClimbBlend > 0.02 ? THREE.MathUtils.smoothstep(cu, 0.48, 0.85) * (1 - THREE.MathUtils.smoothstep(cu, 0.85, 1.0)) : 0;
  const varIdx = ((params.climbVariant ?? 0) % 3 + 3) % 3;
  const varRollSign = varIdx === 1 ? -1 : varIdx === 2 ? 1.25 : 0.4;
  const varPitchShift = varIdx === 1 ? -0.10 : varIdx === 2 ? 0.09 : 0;

  // 4. Slide, Hip-level slide-over vault, Quick one-handed chest step-up, & Bend-jump coil
  const slideMask = params.slideBlend * (1 - params.adsSmooth * 0.75);
  const vu = THREE.MathUtils.clamp(params.vaultProgress01, 0, 1);
  const vaultArc = Math.sin(vu * Math.PI);
  const vaultMask = params.vaultBlend * (1 - params.adsSmooth * 0.55);

  const su = THREE.MathUtils.clamp(params.stepUpProgress01 ?? 0, 0, 1);
  const stepArc = Math.sin(su * Math.PI);
  const stepMask = (params.stepUpBlend ?? 0) * stepArc * (1 - params.adsSmooth * 0.65);
  const twoHandStepShift = set.handMode === 'twoHanded' ? 1.0 : 0.45;
  const charge01 = THREE.MathUtils.clamp(params.jumpCharge01 ?? 0, 0, 1) * (1 - params.adsSmooth * 0.6);

  out.pivotPosX =
    set.contactPivotOffset[0] * cMask * sideSign +
    set.wallJumpPivotOffset[0] * wjBell * wjMask * sideSign +
    (set.lateClimbPivotOffset[0] + set.lateClimbPullAmp[0] * climbPullWave + 0.016 * varRollSign * climbPullWave) * climbBlend +
    set.slidePivotOffset[0] * slideMask +
    set.slideVaultPivotOffset[0] * vaultArc * vaultMask +
    (0.045 + 0.012 * varRollSign) * twoHandStepShift * stepMask;

  out.pivotPosY =
    set.contactPivotOffset[1] * cMask +
    set.wallJumpPivotOffset[1] * wjSnap * wjMask +
    (set.lateClimbPivotOffset[1] + set.lateClimbPullAmp[1] * climbPullWave) * climbBlend +
    set.slidePivotOffset[1] * slideMask +
    set.slideVaultPivotOffset[1] * vaultArc * vaultMask -
    0.036 * stepMask -
    0.032 * charge01;

  out.pivotPosZ =
    set.contactPivotOffset[2] * cMask +
    set.wallJumpPivotOffset[2] * wjBell * wjMask +
    (set.lateClimbPivotOffset[2] + set.lateClimbPullAmp[2] * climbPullWave) * climbBlend +
    set.slidePivotOffset[2] * slideMask +
    set.slideVaultPivotOffset[2] * vaultArc * vaultMask +
    0.024 * stepMask +
    0.022 * charge01;

  out.pivotRotX =
    set.contactPivotRot[0] * cMask +
    (set.wallJumpPivotRot[0] * wjSnap + set.wallJumpWhipPitch * Math.sin(wju * Math.PI * 2) * 0.45) * wjMask +
    (set.lateClimbPivotRot[0] * (1 - mantleBeat * 0.35) + (set.lateClimbMantlePitch + varPitchShift) * mantleBeat) * climbBlend +
    set.slidePivotRot[0] * slideMask +
    set.slideVaultPivotRot[0] * vaultArc * vaultMask -
    (0.16 - varPitchShift * 0.4) * stepMask -
    0.095 * charge01;

  out.pivotRotY =
    set.contactPivotRot[1] * cMask * sideSign +
    set.wallJumpPivotRot[1] * wjBell * wjMask * sideSign +
    (set.lateClimbPivotRot[1] + 0.09 * varRollSign * climbPullWave) * climbBlend +
    set.slidePivotRot[1] * slideMask +
    set.slideVaultPivotRot[1] * vaultArc * vaultMask -
    (0.11 + 0.05 * varRollSign) * twoHandStepShift * stepMask;

  out.pivotRotZ =
    set.contactPivotRot[2] * cMask * sideSign +
    (set.wallJumpPivotRot[2] * wjSnap + set.wallJumpWhipRoll * wjBell * 0.5) * wjMask * sideSign +
    (set.lateClimbPivotRot[2] + (set.lateClimbMantleRoll + 0.12 * varRollSign) * mantleBeat) * climbBlend +
    set.slidePivotRot[2] * slideMask +
    set.slideVaultPivotRot[2] * vaultArc * vaultMask -
    (0.28 + 0.08 * varRollSign) * twoHandStepShift * stepMask -
    0.06 * charge01;

  // Hand & Elbow offsets: left hand frees up to climb/support during late climb, step-up, & vault;
  // contact brace & wall-jump keep both hands cleanly tucked.
  const twoHandClimb = 0;
  out.leftHandShiftX =
    set.contactLeftHandShift[0] * cMask +
    set.wallJumpLeftHandPull[0] * wjBell * wjMask +
    set.lateClimbSupportShift[0] * twoHandClimb;
  out.leftHandShiftY =
    set.contactLeftHandShift[1] * cMask +
    set.wallJumpLeftHandPull[1] * wjBell * wjMask +
    set.lateClimbSupportShift[1] * twoHandClimb;
  out.leftHandShiftZ =
    set.contactLeftHandShift[2] * cMask +
    set.wallJumpLeftHandPull[2] * wjBell * wjMask +
    set.lateClimbSupportShift[2] * twoHandClimb;

  out.leftHandRotX = set.lateClimbSupportRot[0] * twoHandClimb;
  out.leftHandRotY = set.lateClimbSupportRot[1] * twoHandClimb;
  out.leftHandRotZ = set.lateClimbSupportRot[2] * twoHandClimb;

  out.leftElbowRotX =
    set.contactElbowShift[0] * cMask +
    set.wallJumpLeftElbowRot[0] * wjBell * wjMask +
    set.lateClimbSupportElbow[0] * twoHandClimb +
    set.slideElbowTuck[0] * Math.max(slideMask, vaultArc * vaultMask);
  out.leftElbowRotY =
    set.contactElbowShift[1] * cMask +
    set.wallJumpLeftElbowRot[1] * wjBell * wjMask +
    set.lateClimbSupportElbow[1] * twoHandClimb +
    set.slideElbowTuck[1] * Math.max(slideMask, vaultArc * vaultMask);
  out.leftElbowRotZ =
    set.contactElbowShift[2] * cMask +
    set.wallJumpLeftElbowRot[2] * wjBell * wjMask +
    set.lateClimbSupportElbow[2] * twoHandClimb +
    set.slideElbowTuck[2] * Math.max(slideMask, vaultArc * vaultMask);

  // Subtle right elbow pump synced cleanly across all motions
  out.rightElbowRotX =
    (0.08 * cMask + 0.14 * wjSnap * wjMask + 0.18 * climbPullWave * climbBlend + 0.09 * vaultArc * vaultMask);
  out.rightElbowRotY = (-0.06 * cMask - 0.12 * wjBell * wjMask * sideSign + 0.10 * climbBlend);
  out.rightElbowRotZ = (0.05 * cMask + 0.10 * wjBell * wjMask + 0.12 * slideMask);

  // Flashlight live beam sweep across wall contact -> jump -> climb -> slide
  out.beamYawOffset =
    set.beamSweepYaw *
    (0.25 * cMask * -sideSign +
      0.75 * wjBell * wjMask * -sideSign +
      Math.sin(cu * Math.PI * 1.3) * climbBlend -
      0.35 * vaultArc * vaultMask);
  out.beamPitchOffset =
    set.beamSweepPitch *
    (-0.22 * cMask +
      0.55 * wjSnap * wjMask +
      (Math.sin(cu * Math.PI) * 0.72 - mantleBeat * 0.65) * climbBlend -
      0.28 * slideMask);
}
