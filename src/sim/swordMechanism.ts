import * as THREE from 'three';

/**
 * Imported from lottydarko/klinok:
 * Directional fencing cut lines, swing state machine, rally tiers,
 * 4 French masterwork choreographies, anti-repeat CutVariation generator,
 * swept 3D segment-vs-segment steel collision math, and viewmodel kinematics.
 */

export type CutLine = 'HIGH_FOREHAND' | 'HIGH_BACKHAND' | 'LOW_CUT' | 'THRUST';

export type GuardLine = 'HIGH_LEFT' | 'HIGH_RIGHT' | 'LOW' | 'CENTER';

export type SwingPhase =
  | 'IDLE'
  | 'WINDUP'
  | 'ACTIVE'
  | 'BIND_SLIDE'
  | 'DEFLECT_OPEN'
  | 'FOLLOWTHROUGH'
  | 'RECOVERY'
  | 'STAGGERED'
  | 'HITCH_STUMBLE';

export type RhythmOwner = 'neutral' | 'bot' | 'player';

export type BotRhythmCue = 'STEADY' | 'LETOFF' | 'HITCH' | 'SNATCHED';

export type BladeContactKind = 'DEFLECT' | 'BIND_SLIDE' | 'BEAT_ASIDE';

export type RallyTier = 1 | 2 | 3 | 4;

export type ChoreoSequenceId =
  | 'TRIPLE_FLOURISH'
  | 'FEINT_THRUST'
  | 'PRESS_LETOFF'
  | 'MILL_CROSSING';

export const SNATCH_CHOREO_NAME = 'ПЕРЕХВАТ РИТМА · PRISE DE FER (Beat-Aside & Tempo Seizure)';

// Physical edge-to-edge steel collision tolerances (meters)
export const BLADE_TOUCH_THRESHOLD = 0.145;
export const BLADE_PART_HYSTERESIS = 0.22;
export const BULLET_SWING_BLOCK_RADIUS = 0.36;

export interface CutVariation {
  entryAngle: number;
  heightOffset: number;
  arcSpread: number;
  wristRoll: number;
  followCurl: number;
  depthReach: number;
  tempoSkew: number;
  signature: string;
}

export interface ChoreoBeat {
  cut: CutLine;
  hitch?: boolean;
  idealRange: number;
  beatFraction: number;
}

export interface ChoreoSequenceSpec {
  id: ChoreoSequenceId;
  nameRu: string;
  nameEn: string;
  endsWithLetoff: boolean;
  beats: readonly ChoreoBeat[];
}

export interface RallyTierSpec {
  tier: RallyTier;
  minTouches: number;
  nameRu: string;
  nameEn: string;
  beatPeriodSec: number;
  speedMul: number;
  flourishAmp: number;
  disengageAmp: number;
  blurThreshold01: number;
  blurMaxOpacity: number;
}

export const RALLY_TIERS: readonly RallyTierSpec[] = [
  {
    tier: 1,
    minTouches: 0,
    nameRu: 'I · АН ГАРД',
    nameEn: 'Classical French Measure',
    beatPeriodSec: 0.48,
    speedMul: 1.24,
    flourishAmp: 0.18,
    disengageAmp: 0.24,
    blurThreshold01: 0.78,
    blurMaxOpacity: 0.14,
  },
  {
    tier: 2,
    minTouches: 4,
    nameRu: 'II · СВЯЗКА',
    nameEn: 'Compound Dégagé & Envelopment',
    beatPeriodSec: 0.4,
    speedMul: 1.44,
    flourishAmp: 0.56,
    disengageAmp: 0.58,
    blurThreshold01: 0.7,
    blurMaxOpacity: 0.24,
  },
  {
    tier: 3,
    minTouches: 9,
    nameRu: 'III · МУЛИНЕ',
    nameEn: 'Moulinet Flourish & Volte',
    beatPeriodSec: 0.34,
    speedMul: 1.66,
    flourishAmp: 0.92,
    disengageAmp: 0.84,
    blurThreshold01: 0.64,
    blurMaxOpacity: 0.34,
  },
  {
    tier: 4,
    minTouches: 15,
    nameRu: 'IV · БУРЯ',
    nameEn: 'Desperate Grand Masterwork',
    beatPeriodSec: 0.29,
    speedMul: 1.92,
    flourishAmp: 1.22,
    disengageAmp: 1.12,
    blurThreshold01: 0.56,
    blurMaxOpacity: 0.44,
  },
] as const;

export function getRallyTierSpec(rallyTouches: number): RallyTierSpec {
  if (rallyTouches >= 15) return RALLY_TIERS[3];
  if (rallyTouches >= 9) return RALLY_TIERS[2];
  if (rallyTouches >= 4) return RALLY_TIERS[1];
  return RALLY_TIERS[0];
}

export function getNaturalFlowNextCut(prev: CutLine): CutLine {
  switch (prev) {
    case 'HIGH_FOREHAND':
      return 'HIGH_BACKHAND';
    case 'HIGH_BACKHAND':
      return 'LOW_CUT';
    case 'LOW_CUT':
      return 'THRUST';
    case 'THRUST':
      return 'HIGH_FOREHAND';
  }
}

export function getCounterLineForIncoming(incoming: CutLine, preferStab: boolean): CutLine {
  if (preferStab) return 'THRUST';
  switch (incoming) {
    case 'HIGH_FOREHAND':
      return 'HIGH_BACKHAND';
    case 'HIGH_BACKHAND':
      return 'HIGH_FOREHAND';
    case 'LOW_CUT':
      return 'LOW_CUT';
    case 'THRUST':
      return 'HIGH_FOREHAND';
  }
}

export const CHOREOGRAPHY_SEQUENCES: readonly ChoreoSequenceSpec[] = [
  {
    id: 'TRIPLE_FLOURISH',
    nameRu: 'БОЛЬШОЙ РОСЧЕРК',
    nameEn: 'Six-Beat Grand Moulinet Phrase (ends in Let-Off)',
    endsWithLetoff: true,
    beats: [
      { cut: 'HIGH_FOREHAND', idealRange: 1.72, beatFraction: 0.78 },
      { cut: 'HIGH_BACKHAND', idealRange: 1.68, beatFraction: 0.72 },
      { cut: 'LOW_CUT', idealRange: 1.66, beatFraction: 0.76 },
      { cut: 'THRUST', idealRange: 1.76, beatFraction: 0.74 },
      { cut: 'HIGH_BACKHAND', idealRange: 1.68, beatFraction: 0.74 },
      { cut: 'HIGH_FOREHAND', idealRange: 1.7, beatFraction: 0.82 },
    ],
  },
  {
    id: 'FEINT_THRUST',
    nameRu: 'СБОЙНЫЙ ВЫПАД',
    nameEn: 'Compound Press -> Moulinet -> Late Rhythm Hitch -> Lunge',
    endsWithLetoff: true,
    beats: [
      { cut: 'HIGH_FOREHAND', idealRange: 1.72, beatFraction: 0.76 },
      { cut: 'HIGH_BACKHAND', idealRange: 1.68, beatFraction: 0.7 },
      { cut: 'LOW_CUT', idealRange: 1.66, beatFraction: 0.74 },
      { cut: 'HIGH_FOREHAND', idealRange: 1.7, beatFraction: 0.72 },
      { cut: 'THRUST', idealRange: 1.78, beatFraction: 0.76 },
      { cut: 'HIGH_BACKHAND', hitch: true, idealRange: 1.72, beatFraction: 0.94 },
      { cut: 'THRUST', idealRange: 1.8, beatFraction: 0.8 },
    ],
  },
  {
    id: 'PRESS_LETOFF',
    nameRu: 'НАТИСК И ВЫДОХ',
    nameEn: 'Six-Beat Theatrical Press -> Breath Let-Off',
    endsWithLetoff: true,
    beats: [
      { cut: 'HIGH_BACKHAND', idealRange: 1.7, beatFraction: 0.76 },
      { cut: 'HIGH_FOREHAND', idealRange: 1.68, beatFraction: 0.7 },
      { cut: 'THRUST', idealRange: 1.76, beatFraction: 0.76 },
      { cut: 'LOW_CUT', idealRange: 1.66, beatFraction: 0.74 },
      { cut: 'HIGH_FOREHAND', idealRange: 1.68, beatFraction: 0.72 },
      { cut: 'HIGH_BACKHAND', idealRange: 1.7, beatFraction: 0.78 },
    ],
  },
  {
    id: 'MILL_CROSSING',
    nameRu: 'МЕЛЬНИЦА СО СБОЕМ',
    nameEn: 'Moulinet Wheel -> Low Sweep -> Forehand -> Backhand -> Hitch Thrust',
    endsWithLetoff: true,
    beats: [
      { cut: 'LOW_CUT', idealRange: 1.68, beatFraction: 0.74 },
      { cut: 'HIGH_FOREHAND', idealRange: 1.7, beatFraction: 0.7 },
      { cut: 'HIGH_BACKHAND', idealRange: 1.68, beatFraction: 0.7 },
      { cut: 'THRUST', idealRange: 1.76, beatFraction: 0.74 },
      { cut: 'LOW_CUT', idealRange: 1.68, beatFraction: 0.76 },
      { cut: 'THRUST', hitch: true, idealRange: 1.78, beatFraction: 0.94 },
    ],
  },
] as const;

export const CHOREO_BY_ID: Record<ChoreoSequenceId, ChoreoSequenceSpec> = {
  TRIPLE_FLOURISH: CHOREOGRAPHY_SEQUENCES[0],
  FEINT_THRUST: CHOREOGRAPHY_SEQUENCES[1],
  PRESS_LETOFF: CHOREOGRAPHY_SEQUENCES[2],
  MILL_CROSSING: CHOREOGRAPHY_SEQUENCES[3],
};

export interface CutTimingSpec {
  windup: number;
  active: number;
  followthrough: number;
  recovery: number;
  playerDamage: number;
  botDamage: number;
  reach: number;
  stepImpulse: number;
  dismemberChance: number;
}

export const CUT_TIMINGS: Record<CutLine, CutTimingSpec> = {
  HIGH_FOREHAND: {
    windup: 0.165,
    active: 0.115,
    followthrough: 0.105,
    recovery: 0.105,
    playerDamage: 108,
    botDamage: 18,
    reach: 2.65,
    stepImpulse: 6.4,
    dismemberChance: 0.72,
  },
  HIGH_BACKHAND: {
    windup: 0.16,
    active: 0.115,
    followthrough: 0.105,
    recovery: 0.1,
    playerDamage: 104,
    botDamage: 17,
    reach: 2.62,
    stepImpulse: 6.2,
    dismemberChance: 0.66,
  },
  LOW_CUT: {
    windup: 0.175,
    active: 0.12,
    followthrough: 0.11,
    recovery: 0.11,
    playerDamage: 98,
    botDamage: 16,
    reach: 2.58,
    stepImpulse: 6.0,
    dismemberChance: 0.62,
  },
  THRUST: {
    windup: 0.145,
    active: 0.105,
    followthrough: 0.095,
    recovery: 0.105,
    playerDamage: 128,
    botDamage: 21,
    reach: 2.88,
    stepImpulse: 7.8,
    dismemberChance: 0.26,
  },
};

export interface SharedRhythmState {
  owner: RhythmOwner;
  beatClock: number;
  beatPeriod: number;
  rallyTouches: number;
  reTouchCount: number;
  playerTempoTimer: number;
  snatchSurgeTimer: number;
  snatchesThisRound: number;
}

export function createInitialRhythmState(): SharedRhythmState {
  return {
    owner: 'neutral',
    beatClock: 0,
    beatPeriod: RALLY_TIERS[0].beatPeriodSec,
    rallyTouches: 0,
    reTouchCount: 0,
    playerTempoTimer: 0,
    snatchSurgeTimer: 0,
    snatchesThisRound: 0,
  };
}

export interface SwingState {
  line: CutLine;
  phase: SwingPhase;
  timer: number;
  phaseDuration: number;
  hitChecked: boolean;
  queuedCut: CutLine | null;
  chainedFromFlow: boolean;
  snatchPowered: boolean;
  isCounterAnswer: boolean;
  contactSide: number;
  cutVar: CutVariation;
}

export function createSwingState(): SwingState {
  return {
    line: 'HIGH_FOREHAND',
    phase: 'IDLE',
    timer: 0,
    phaseDuration: 0.1,
    hitChecked: false,
    queuedCut: null,
    chainedFromFlow: false,
    snatchPowered: false,
    isCounterAnswer: false,
    contactSide: 1,
    cutVar: createNeutralCutVariation(),
  };
}

export function createNeutralCutVariation(): CutVariation {
  return {
    entryAngle: 0,
    heightOffset: 0,
    arcSpread: 1.0,
    wristRoll: 0,
    followCurl: 0,
    depthReach: 0,
    tempoSkew: 1.0,
    signature: 'neutral',
  };
}

function cutVariationDistance(a: CutVariation, b: CutVariation): number {
  const da = (a.entryAngle - b.entryAngle) / 0.46;
  const dh = (a.heightOffset - b.heightOffset) / 0.14;
  const ds = (a.arcSpread - b.arcSpread) / 0.34;
  const dw = (a.wristRoll - b.wristRoll) / 0.56;
  const df = (a.followCurl - b.followCurl) / 0.4;
  return Math.sqrt(da * da + dh * dh + ds * ds + dw * dw + df * df);
}

let _cutNonce = 0;

/**
 * Anti-repeat CutVariation generator ("never swipe the same way twice"):
 * evaluates up to 9 candidates against the last 4 swipes in `history`.
 */
export function generateUniqueCutVariation(
  line: CutLine,
  distMeters: number,
  beatPhase01: number,
  rallyTouches: number,
  history: CutVariation[],
): CutVariation {
  const closeFactor = Math.max(-1, Math.min(1, (2.05 - distMeters) * 1.1));
  const beatWave = Math.sin(beatPhase01 * Math.PI * 2);
  const beatCos = Math.cos(beatPhase01 * Math.PI * 2);

  let best: CutVariation | null = null;
  let bestMinDist = -1;

  for (let attempt = 0; attempt < 9; attempt++) {
    _cutNonce++;
    const phi1 = ((_cutNonce * 0.61803398875 + Math.random() * 0.37) % 1) * 2 - 1;
    const phi2 = ((_cutNonce * 0.38196601125 + Math.random() * 0.41) % 1) * 2 - 1;
    const phi3 = ((_cutNonce * 0.7548776662 + Math.random() * 0.43) % 1) * 2 - 1;
    const phi4 = ((_cutNonce * 0.5698402909 + Math.random() * 0.39) % 1) * 2 - 1;

    const lineTiltScale = line === 'THRUST' ? 0.58 : 1.0;
    const entryAngle = (phi1 * 0.44 + beatWave * 0.14) * lineTiltScale;
    const heightOffset = phi2 * 0.13 + beatCos * 0.04;
    const arcSpread = Math.max(
      0.78,
      Math.min(1.26, 1.0 + phi3 * 0.22 - closeFactor * 0.08 + Math.min(0.08, rallyTouches * 0.008)),
    );
    const wristRoll = phi4 * 0.54 + beatWave * 0.16;
    const followCurl = (phi2 * 0.55 - phi1 * 0.45) * 0.42;
    const depthReach = closeFactor * -0.055 + phi3 * 0.075;
    const tempoSkew = Math.max(0.88, Math.min(1.13, 1.0 + phi4 * 0.11));

    const sig = [
      line,
      Math.round(entryAngle * 20),
      Math.round(heightOffset * 50),
      Math.round(arcSpread * 20),
      Math.round(wristRoll * 16),
      Math.round(followCurl * 20),
    ].join(':');

    const candidate: CutVariation = {
      entryAngle,
      heightOffset,
      arcSpread,
      wristRoll,
      followCurl,
      depthReach,
      tempoSkew,
      signature: sig,
    };

    if (history.length === 0) {
      best = candidate;
      break;
    }

    let minDist = Infinity;
    const checkCount = Math.min(4, history.length);
    for (let i = 0; i < checkCount; i++) {
      const prev = history[history.length - 1 - i];
      const d = cutVariationDistance(candidate, prev) * (i === 0 ? 0.85 : 1.0 + i * 0.18);
      if (candidate.signature === prev.signature) {
        minDist = 0;
        break;
      }
      if (d < minDist) minDist = d;
    }

    if (minDist > bestMinDist) {
      bestMinDist = minDist;
      best = candidate;
    }
    if (minDist >= 1.15) break;
  }

  const chosen = best!;
  history.push(chosen);
  if (history.length > 6) history.shift();
  return chosen;
}

export interface SegmentContactResult {
  dist: number;
  s: number;
  t: number;
}

/**
 * Exact 3D line-segment vs line-segment shortest distance, parametric contact ratios,
 * and world-space contact midpoint (zero allocations).
 */
export function closestSegmentSegment(
  p1: THREE.Vector3,
  q1: THREE.Vector3,
  p2: THREE.Vector3,
  q2: THREE.Vector3,
  outContact: THREE.Vector3,
  outRes: SegmentContactResult,
): SegmentContactResult {
  const d1x = q1.x - p1.x;
  const d1y = q1.y - p1.y;
  const d1z = q1.z - p1.z;
  const d2x = q2.x - p2.x;
  const d2y = q2.y - p2.y;
  const d2z = q2.z - p2.z;
  const rx = p1.x - p2.x;
  const ry = p1.y - p2.y;
  const rz = p1.z - p2.z;

  const a = d1x * d1x + d1y * d1y + d1z * d1z;
  const e = d2x * d2x + d2y * d2y + d2z * d2z;
  const f = d2x * rx + d2y * ry + d2z * rz;

  let s = 0;
  let t = 0;

  if (a <= 1e-6 && e <= 1e-6) {
    outContact.copy(p1).lerp(p2, 0.5);
    outRes.dist = p1.distanceTo(p2);
    outRes.s = 0.5;
    outRes.t = 0.5;
    return outRes;
  }
  if (a <= 1e-6) {
    t = THREE.MathUtils.clamp(f / e, 0, 1);
  } else {
    const c = d1x * rx + d1y * ry + d1z * rz;
    if (e <= 1e-6) {
      s = THREE.MathUtils.clamp(-c / a, 0, 1);
    } else {
      const b = d1x * d2x + d1y * d2y + d1z * d2z;
      const denom = a * e - b * b;
      if (denom > 1e-6) {
        s = THREE.MathUtils.clamp((b * f - c * e) / denom, 0, 1);
      }
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = THREE.MathUtils.clamp(-c / a, 0, 1);
      } else if (t > 1) {
        t = 1;
        s = THREE.MathUtils.clamp((b - c) / a, 0, 1);
      }
    }
  }

  const c1x = p1.x + d1x * s;
  const c1y = p1.y + d1y * s;
  const c1z = p1.z + d1z * s;
  const c2x = p2.x + d2x * t;
  const c2y = p2.y + d2y * t;
  const c2z = p2.z + d2z * t;

  outContact.set((c1x + c2x) * 0.5, (c1y + c2y) * 0.5, (c1z + c2z) * 0.5);
  outRes.dist = Math.hypot(c1x - c2x, c1y - c2y, c1z - c2z);
  outRes.s = s;
  outRes.t = t;
  return outRes;
}

export interface SwordViewmodelKinematics {
  shX: number;
  shY: number;
  shZ: number;
  shRotX: number;
  shRotY: number;
  shRotZ: number;
  wpRotX: number;
  wpRotY: number;
  wpRotZ: number;
  peakSpeed01: number;
  phaseT: number;
}

export function createSwordViewmodelKinematics(): SwordViewmodelKinematics {
  return {
    shX: 0,
    shY: 0,
    shZ: 0,
    shRotX: 0,
    shRotY: 0,
    shRotZ: 0,
    wpRotX: 0,
    wpRotY: 0,
    wpRotZ: 0,
    peakSpeed01: 0,
    phaseT: 0,
  };
}

/**
 * Evaluates klinok's procedural first-person fencing viewmodel kinematics
 * (En Garde, 4 directional cuts with CutVariation, 4 corps-a-corps BIND_SLIDE
 * choreographies, DEFLECT_OPEN Volte, and STAGGERED) into `out`.
 */
export function evaluateSwordViewmodelKinematics(
  sw: Readonly<SwingState>,
  selectedCutLine: CutLine,
  rhythm: Readonly<SharedRhythmState>,
  clashVariant: number,
  elapsed: number,
  rhythmPulse01: number,
  adsSmooth: number,
  out: SwordViewmodelKinematics,
): void {
  const tierSpec = getRallyTierSpec(rhythm.rallyTouches);
  const tier = tierSpec.tier;
  const phaseT = THREE.MathUtils.clamp(sw.timer / Math.max(0.01, sw.phaseDuration), 0, 1);
  out.phaseT = phaseT;

  const snatch01 = THREE.MathUtils.clamp(rhythm.snatchSurgeTimer / 0.58, 0, 1);
  let shX = 0.14;
  let shY = -0.18;
  let shZ = -0.44 - snatch01 * 0.06;
  let shRotX = -0.52;
  let shRotY = -0.12;
  let shRotZ = -0.08;
  let wpRotX = 0;
  let wpRotY = 0;
  let wpRotZ = 0;
  let peakSpeed01 = 0;

  if (sw.phase === 'BIND_SLIDE') {
    const slideDir = sw.contactSide >= 0 ? 1 : -1;
    const grind = Math.sin(elapsed * 58) * 0.014;
    if (clashVariant === 1) {
      // ENVELOPMENT SPIN (360° circular envelopment)
      const spinAng = phaseT * Math.PI * 2;
      shX = Math.cos(spinAng) * 0.16 * slideDir + grind;
      shY = -0.1 + Math.sin(spinAng) * 0.12;
      shZ = -0.52 + Math.sin(phaseT * Math.PI) * 0.09;
      shRotX = -0.68 - Math.sin(phaseT * Math.PI) * 0.28;
      shRotY = Math.sin(spinAng) * 0.45 * slideDir;
      shRotZ = -0.45 * slideDir + Math.sin(spinAng) * 0.72;
      wpRotZ = Math.sin(spinAng) * 0.58 * slideDir;
      peakSpeed01 = Math.sin(phaseT * Math.PI) * 0.85;
    } else if (clashVariant === 2) {
      // HIGH CROWN PARRY (St. George overhead lock)
      shX = THREE.MathUtils.lerp(-0.08 * slideDir, 0.16 * slideDir, phaseT) + grind;
      shY = THREE.MathUtils.lerp(0.06, -0.06, phaseT);
      shZ = -0.48 + Math.sin(phaseT * Math.PI) * 0.08;
      shRotX = -0.32 + Math.sin(phaseT * Math.PI) * 0.2;
      shRotY = THREE.MathUtils.lerp(0.28 * slideDir, -0.36 * slideDir, phaseT);
      shRotZ = THREE.MathUtils.lerp(-1.12 * slideDir, -0.42 * slideDir, phaseT);
      wpRotZ = -0.52 * slideDir;
    } else if (clashVariant === 3) {
      // GLISSADE SLIDE (forward edge slide down forte)
      const thrustSlide = Math.sin(phaseT * Math.PI * 0.85);
      shX = THREE.MathUtils.lerp(0.14 * slideDir, -0.06 * slideDir, phaseT) + grind;
      shY = THREE.MathUtils.lerp(-0.14, -0.08, phaseT);
      shZ = -0.46 - thrustSlide * 0.26;
      shRotX = -0.94 - thrustSlide * 0.36;
      shRotY = THREE.MathUtils.lerp(-0.24 * slideDir, 0.22 * slideDir, phaseT);
      shRotZ = THREE.MathUtils.lerp(0.46 * slideDir, -0.32 * slideDir, phaseT);
      wpRotX = -0.28 * thrustSlide;
      wpRotZ = -0.24 * slideDir;
    } else {
      // CROSS-LOCK GRIND
      shX = THREE.MathUtils.lerp(-0.16 * slideDir, 0.22 * slideDir, phaseT) + grind;
      shY = THREE.MathUtils.lerp(-0.06, -0.17, phaseT);
      shZ = -0.50 + Math.sin(phaseT * Math.PI) * 0.08;
      shRotX = -0.58 + Math.sin(phaseT * Math.PI) * 0.26;
      shRotY = THREE.MathUtils.lerp(0.48 * slideDir, -0.42 * slideDir, phaseT);
      shRotZ = THREE.MathUtils.lerp(-0.84 * slideDir, 0.64 * slideDir, phaseT);
      wpRotZ = -0.48 * slideDir + Math.sin(phaseT * Math.PI) * 0.26 * slideDir;
    }
  } else if (sw.phase === 'DEFLECT_OPEN') {
    const beat = Math.sin(phaseT * Math.PI);
    const dir = sw.contactSide >= 0 ? 1 : -1;
    const volteWhip = clashVariant === 4 ? Math.sin(phaseT * Math.PI * 2) * 0.44 : 0;
    shX = 0.06 + 0.3 * dir * beat;
    shY = -0.11 + 0.11 * beat;
    shZ = -0.48 - 0.18 * beat;
    shRotX = -0.78 - 0.34 * beat;
    shRotY = -0.72 * dir * beat;
    shRotZ = 0.78 * dir * beat + volteWhip;
    wpRotZ = 0.44 * dir * beat + volteWhip * 0.5;
    peakSpeed01 = beat * 0.92;
  } else if (sw.phase === 'STAGGERED' || sw.phase === 'HITCH_STUMBLE') {
    const st = 1 - phaseT;
    shX = 0.28 * st + 0.12;
    shY = -0.16;
    shZ = -0.36;
    shRotX = -0.42;
    shRotY = -0.62 * st;
    shRotZ = -0.78 * st;
  } else if (sw.phase !== 'IDLE') {
    const cv = sw.cutVar;
    const easeCut =
      phaseT < 0.34
        ? Math.pow(phaseT / 0.34, 2.2) * 0.38
        : 0.38 + (1 - Math.pow((1 - phaseT) / 0.66, 3.2)) * 0.62;
    let arcS = 0;
    if (sw.phase === 'WINDUP') {
      arcS = -Math.sin(phaseT * Math.PI * 0.5) * 1.2;
    } else if (sw.phase === 'ACTIVE') {
      arcS = THREE.MathUtils.lerp(-1.2, 1.18, easeCut);
      peakSpeed01 = Math.pow(Math.sin(phaseT * Math.PI), 0.6);
    } else if (sw.phase === 'FOLLOWTHROUGH') {
      arcS = 1.18 + (1 - (1 - phaseT) * (1 - phaseT)) * (0.36 + cv.followCurl * 0.14);
      peakSpeed01 = (1 - phaseT) * 0.56;
    } else {
      arcS = THREE.MathUtils.lerp(1.54 + cv.followCurl * 0.14, 0, phaseT * phaseT);
    }

    const u = (arcS + 1.2) / 2.38;
    const spread = cv.arcSpread;
    const degage =
      sw.phase === 'WINDUP' ? Math.sin(phaseT * Math.PI) * tierSpec.disengageAmp * 0.24 : 0;
    const moulinet =
      sw.phase === 'WINDUP' ? Math.sin(phaseT * Math.PI * 2) * tierSpec.flourishAmp * 0.68 : 0;
    const followLift =
      sw.phase === 'FOLLOWTHROUGH' || sw.phase === 'RECOVERY'
        ? cv.followCurl * 0.16 * Math.sin(THREE.MathUtils.clamp(u - 0.7, 0, 1) * Math.PI)
        : 0;

    if (sw.line === 'HIGH_FOREHAND') {
      shX = THREE.MathUtils.lerp(0.46 * spread, -0.46 * spread, u);
      shY = THREE.MathUtils.lerp(0.06, -0.28, u) + cv.heightOffset - degage + followLift;
      shZ = -0.44 - Math.sin(THREE.MathUtils.clamp(u, 0, 1) * Math.PI) * (0.36 + cv.depthReach);
      shRotX = THREE.MathUtils.lerp(-0.2, -1.42, u) + cv.entryAngle * 0.45;
      shRotY = THREE.MathUtils.lerp(-1.02 * spread, 1.22 * spread, u);
      shRotZ = THREE.MathUtils.lerp(-0.86, 1.42, u) + cv.entryAngle + moulinet;
      wpRotX = THREE.MathUtils.lerp(0.28, -0.62, u) + cv.followCurl * 0.18;
      wpRotZ = cv.wristRoll + moulinet * 0.52;
    } else if (sw.line === 'HIGH_BACKHAND') {
      shX = THREE.MathUtils.lerp(-0.46 * spread, 0.46 * spread, u);
      shY = THREE.MathUtils.lerp(0.04, -0.26, u) + cv.heightOffset - degage + followLift;
      shZ = -0.44 - Math.sin(THREE.MathUtils.clamp(u, 0, 1) * Math.PI) * (0.36 + cv.depthReach);
      shRotX = THREE.MathUtils.lerp(-0.22, -1.4, u) - cv.entryAngle * 0.4;
      shRotY = THREE.MathUtils.lerp(1.04 * spread, -1.22 * spread, u);
      shRotZ = THREE.MathUtils.lerp(0.88, -1.42, u) - cv.entryAngle - moulinet;
      wpRotX = THREE.MathUtils.lerp(0.28, -0.6, u) + cv.followCurl * 0.18;
      wpRotZ = cv.wristRoll - moulinet * 0.52;
    } else if (sw.line === 'LOW_CUT') {
      shX = THREE.MathUtils.lerp(0.48 * spread, -0.48 * spread, u);
      shY = THREE.MathUtils.lerp(-0.3, -0.08, u) + cv.heightOffset * 0.85 + followLift;
      shZ = -0.42 - Math.sin(THREE.MathUtils.clamp(u, 0, 1) * Math.PI) * (0.34 + cv.depthReach);
      shRotX = THREE.MathUtils.lerp(-0.5, -0.98, u) + cv.entryAngle * 0.35;
      shRotY = THREE.MathUtils.lerp(-1.08 * spread, 1.28 * spread, u);
      shRotZ = THREE.MathUtils.lerp(-1.3, 1.38, u) + cv.entryAngle * 0.9 + moulinet * 0.56;
      wpRotX = THREE.MathUtils.lerp(0.14, -0.56, u);
      wpRotZ = cv.wristRoll;
    } else {
      // THRUST (French Fente with spiral pronation)
      const lunge = THREE.MathUtils.clamp(u, 0, 1.28);
      shX = THREE.MathUtils.lerp(0.18, -0.03, lunge) + cv.entryAngle * 0.12 + degage * 0.3;
      shY = THREE.MathUtils.lerp(-0.2, -0.07, lunge) + cv.heightOffset * 0.85;
      shZ = THREE.MathUtils.lerp(-0.28, -0.84 - cv.depthReach * 0.95, lunge);
      shRotX = THREE.MathUtils.lerp(-0.88, -1.56, lunge);
      shRotY = THREE.MathUtils.lerp(-0.14, 0.05, lunge) + cv.entryAngle * 0.18;
      shRotZ = THREE.MathUtils.lerp(-0.2, 0.1, lunge) + cv.wristRoll * 0.9 + moulinet * 0.34;
      wpRotX = THREE.MathUtils.lerp(0.12, -0.32, lunge);
      wpRotZ = cv.wristRoll * 0.7;
    }
  } else {
    // Living En Garde: directional crossing line, tightened into guard when RMB/LT held
    const enGardePulse =
      Math.sin(elapsed * (2.6 + tier * 0.35)) * 0.008 + rhythmPulse01 * 0.012;
    const snatchDrive = rhythm.owner === 'player' ? -0.05 : 0;
    if (selectedCutLine === 'HIGH_FOREHAND') {
      shX = THREE.MathUtils.lerp(0.15, 0.03, adsSmooth);
      shY = THREE.MathUtils.lerp(-0.22, -0.15, adsSmooth) + enGardePulse;
      shZ = THREE.MathUtils.lerp(-0.34, -0.44, adsSmooth) + snatchDrive;
      shRotX = THREE.MathUtils.lerp(-0.56, -0.82, adsSmooth);
      shRotY = THREE.MathUtils.lerp(-0.1, -0.06, adsSmooth);
      shRotZ = THREE.MathUtils.lerp(-0.12, 0.38, adsSmooth);
    } else if (selectedCutLine === 'HIGH_BACKHAND') {
      shX = THREE.MathUtils.lerp(-0.08, -0.02, adsSmooth);
      shY = THREE.MathUtils.lerp(-0.21, -0.15, adsSmooth) + enGardePulse;
      shZ = THREE.MathUtils.lerp(-0.34, -0.44, adsSmooth) + snatchDrive;
      shRotX = THREE.MathUtils.lerp(-0.56, -0.82, adsSmooth);
      shRotY = THREE.MathUtils.lerp(0.2, 0.12, adsSmooth);
      shRotZ = THREE.MathUtils.lerp(0.22, -0.34, adsSmooth);
    } else {
      shX = THREE.MathUtils.lerp(0.14, 0.02, adsSmooth);
      shY = THREE.MathUtils.lerp(-0.26, -0.2, adsSmooth) + enGardePulse;
      shZ = THREE.MathUtils.lerp(-0.33, -0.42, adsSmooth) + snatchDrive;
      shRotX = THREE.MathUtils.lerp(-0.68, -0.96, adsSmooth);
      shRotY = -0.16;
      shRotZ = THREE.MathUtils.lerp(-0.32, 0.24, adsSmooth);
    }
  }

  out.shX = shX;
  out.shY = shY;
  out.shZ = shZ;
  out.shRotX = shRotX;
  out.shRotY = shRotY;
  out.shRotZ = shRotZ;
  out.wpRotX = wpRotX;
  out.wpRotY = wpRotY;
  out.wpRotZ = wpRotZ;
  out.peakSpeed01 = peakSpeed01;
}
