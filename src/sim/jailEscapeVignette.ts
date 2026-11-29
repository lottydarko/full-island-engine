import * as THREE from 'three';
import {
  GunHandlingState,
  InteractionPoseAction,
} from './behaviorPoseLayers';
import type {
  VignetteActorFrame,
  VignetteBeatInfo,
  VignetteCastSpec,
  VignetteCueEvent,
  VignetteDefinition,
  VignetteVariant,
} from './behaviorVignettes';
import {
  JAIL_GUARDS,
  JAIL_LURES,
  JailGuardId,
  JailLureId,
  JailOutcomeKind,
  makeJailVariantId,
  parseJailVariantId,
  resolveJailOutcome,
} from './jailEscapeOutcomeMatrix';

export type PedPatrolState = 'patrol' | 'alert' | 'search' | 'returning';

export type JailInmateFpvAction =
  | 'idle'
  | 'retching_curled'
  | 'clutching_chest'
  | 'seizure_floor'
  | 'playing_dead'
  | 'flood_prep'
  | 'banging_door'
  | 'crazy_shadowbox'
  | 'snitch_hatch_lean'
  | 'small_ask'
  | 'smoke_prep'
  | 'hands_up'
  | 'silent_kill'
  | 'hard_fight'
  | 'drag_body'
  | 'sneak';

export interface JailEscapeStageFrame {
  lureId: JailLureId;
  guardId: JailGuardId;
  outcome: JailOutcomeKind;
  outcomeLabel: string;
  doorOpen: number;
  hatchOpen: number;
  exitDoorOpen: number;
  floodProgress: number;
  smokeProgress: number;
  guardPatrolState: PedPatrolState;
  patrolMidState: PedPatrolState;
  patrolExitState: PedPatrolState;
  inmateFpvAction: JailInmateFpvAction;
  inmateFpvProgress: number;
}

function clamp01(v: number): number {
  return THREE.MathUtils.clamp(v, 0, 1);
}

function seg(t: number, start: number, end: number): number {
  if (end <= start) return t >= end ? 1 : 0;
  return clamp01((t - start) / (end - start));
}

function smoothSeg(t: number, start: number, end: number): number {
  const x = seg(t, start, end);
  return x * x * (3 - 2 * x);
}

function yawBetween(ax: number, az: number, bx: number, bz: number): number {
  return Math.atan2(bx - ax, bz - az);
}

function lerpYaw(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * clamp01(t);
}

const ALL_JAIL_VARIANTS: VignetteVariant[] = JAIL_LURES.flatMap((lure) =>
  JAIL_GUARDS.map((guard) => {
    const read = resolveJailOutcome(lure.id, guard.id);
    return {
      id: makeJailVariantId(lure.id, guard.id),
      label: `${lure.shortLabel} × ${guard.shortLabel}`,
      summary: `${read.outcomeLabel}: ${read.summary}`,
    };
  })
);

function buildInmateLurePose(
  lureId: JailLureId,
  t: number
): {
  x: number;
  z: number;
  yaw: number;
  walk: number;
  interaction: InteractionPoseAction;
  prog: number;
  fpvAction: JailInmateFpvAction;
  fpvProg: number;
  floodProgress: number;
  smokeProgress: number;
} {
  // Cell floor area: x in [-2.2, 0.55], z in [-1.6, 1.6]; door at x = 0.6, z = 0
  if (lureId === 'fake_illness') {
    const u = seg(t, 0, 3.8);
    return {
      x: -0.78,
      z: 0.12,
      yaw: Math.PI * 0.48,
      walk: 0,
      interaction: 'retching_curled',
      prog: u,
      fpvAction: 'retching_curled',
      fpvProg: u,
      floodProgress: 0,
      smokeProgress: 0,
    };
  }
  if (lureId === 'chest_play') {
    const u = seg(t, 0, 3.6);
    return {
      x: -0.72,
      z: -0.08,
      yaw: Math.PI * 0.5,
      walk: 0,
      interaction: 'clutching_chest',
      prog: u,
      fpvAction: 'clutching_chest',
      fpvProg: u,
      floodProgress: 0,
      smokeProgress: 0,
    };
  }
  if (lureId === 'seizure') {
    const u = seg(t, 0, 3.8);
    return {
      x: -0.82,
      z: 0.05,
      yaw: Math.PI * 0.55,
      walk: 0,
      interaction: 'seizure_floor',
      prog: u,
      fpvAction: 'seizure_floor',
      fpvProg: u,
      floodProgress: 0,
      smokeProgress: 0,
    };
  }
  if (lureId === 'playing_dead') {
    return {
      x: -0.88,
      z: 0.02,
      yaw: Math.PI * 0.5,
      walk: 0,
      interaction: 'playing_dead',
      prog: 1,
      fpvAction: 'playing_dead',
      fpvProg: seg(t, 0, 4.0),
      floodProgress: 0,
      smokeProgress: 0,
    };
  }
  if (lureId === 'flood_cell') {
    const moveT = smoothSeg(t, 0.3, 1.8);
    const x = THREE.MathUtils.lerp(-1.45, -0.32, moveT);
    const z = THREE.MathUtils.lerp(-0.92, -0.1, moveT);
    return {
      x,
      z,
      yaw: yawBetween(x, z, 0.6, 0),
      walk: t >= 0.3 && t < 1.8 ? 0.95 : 0,
      interaction: t < 1.8 ? 'scavenge_kneel' : 'point',
      prog: seg(t, 0, 3.5),
      fpvAction: 'flood_prep',
      fpvProg: seg(t, 0, 3.5),
      floodProgress: smoothSeg(t, 0.4, 4.2),
      smokeProgress: 0,
    };
  }
  if (lureId === 'noise_play') {
    const walkT = smoothSeg(t, 0, 0.9);
    const x = THREE.MathUtils.lerp(-0.55, 0.14, walkT);
    return {
      x,
      z: 0.0,
      yaw: Math.PI * 0.5,
      walk: t < 0.9 ? 1.15 : 0,
      interaction: t >= 0.9 ? 'banging_door' : 'none',
      prog: seg(t, 0.9, 4.2),
      fpvAction: t >= 0.9 ? 'banging_door' : 'idle',
      fpvProg: seg(t, 0.9, 4.2),
      floodProgress: 0,
      smokeProgress: 0,
    };
  }
  if (lureId === 'crazy_act') {
    const swayX = -0.65 + Math.sin(t * 2.4) * 0.25;
    const swayZ = -0.1 + Math.cos(t * 1.9) * 0.24;
    return {
      x: swayX,
      z: swayZ,
      yaw: -Math.PI * 0.35 + Math.sin(t * 3.1) * 0.45,
      walk: 0.9,
      interaction: 'crazy_shadowbox',
      prog: seg(t, 0, 4.0),
      fpvAction: 'crazy_shadowbox',
      fpvProg: seg(t, 0, 4.0),
      floodProgress: 0,
      smokeProgress: 0,
    };
  }
  if (lureId === 'snitch_play') {
    const walkT = smoothSeg(t, 0, 1.0);
    const x = THREE.MathUtils.lerp(-0.55, 0.18, walkT);
    return {
      x,
      z: -0.02,
      yaw: Math.PI * 0.5,
      walk: t < 1.0 ? 0.9 : 0,
      interaction: t >= 1.0 ? 'snitch_hatch_lean' : 'none',
      prog: seg(t, 1.0, 4.0),
      fpvAction: t >= 1.0 ? 'snitch_hatch_lean' : 'idle',
      fpvProg: seg(t, 1.0, 4.0),
      floodProgress: 0,
      smokeProgress: 0,
    };
  }
  if (lureId === 'small_ask') {
    const walkT = smoothSeg(t, 0, 1.0);
    const x = THREE.MathUtils.lerp(-0.55, 0.14, walkT);
    return {
      x,
      z: 0.04,
      yaw: Math.PI * 0.5,
      walk: t < 1.0 ? 0.9 : 0,
      interaction: t >= 1.0 ? 'beckon' : 'none',
      prog: seg(t, 1.0, 3.8),
      fpvAction: t >= 1.0 ? 'small_ask' : 'idle',
      fpvProg: seg(t, 1.0, 3.8),
      floodProgress: 0,
      smokeProgress: 0,
    };
  }

  // 'smoke'
  const backT = smoothSeg(t, 0.5, 2.2);
  const x = THREE.MathUtils.lerp(-1.55, -0.52, backT);
  const z = THREE.MathUtils.lerp(0.95, 0.12, backT);
  return {
    x,
    z,
    yaw: yawBetween(x, z, 0.6, 0),
    walk: t >= 0.5 && t < 2.2 ? 1.15 : 0,
    interaction: t < 0.9 ? 'scavenge_kneel' : 'hands_up',
    prog: seg(t, 0, 3.6),
    fpvAction: t < 0.9 ? 'smoke_prep' : 'idle',
    fpvProg: seg(t, 0, 3.6),
    floodProgress: 0,
    smokeProgress: smoothSeg(t, 0.3, 3.2),
  };
}

export const THE_JAIL_ESCAPE: VignetteDefinition = {
  id: 'the_jail_escape',
  title: 'The Jail Escape',
  subtitle:
    'First-person cell escape: play 1 of 10 lures, read 1 of 8 guards on shift, kill/drag & sneak past corridor patrols',
  durationSec: 19.5,
  durationForVariant: (variantId) => {
    const { lureId, guardId } = parseJailVariantId(variantId);
    const { outcome } = resolveJailOutcome(lureId, guardId);
    return outcome === 'opens_alone' || outcome === 'enters_fighting' ? 19.5 : 11.5;
  },
  instigationNote:
    'BEHAVIOR MATRIX (10 Lures × 8 Guards) · Shift Change rotates guard mid-attempt · Silent kill extends Van Snatch two-point control',
  defaultVariantId: makeJailVariantId('fake_illness', 'soft'),
  variants: ALL_JAIL_VARIANTS,
  cast: (variantId) => {
    const { lureId, guardId } = parseJailVariantId(variantId);
    const guardSpec = JAIL_GUARDS.find((g) => g.id === guardId) ?? JAIL_GUARDS[0];
    const read = resolveJailOutcome(lureId, guardId);

    const specs: VignetteCastSpec[] = [
      {
        id: 'inmate',
        label: 'Inmate (Player)',
        role: 'Cell 3 · First-Person Subject',
        npcClass: 'civilian',
        archetype: 'civilian',
        variantIdx: 0,
        outfit: 'hoodie_parka',
        coatColorHex: '#4f5661',
        weaponKind: 'none',
      },
      {
        id: 'guard',
        label: guardSpec.label,
        role: `Shift Guard · ${read.outcomeLabel}`,
        npcClass: guardSpec.npcClass,
        archetype: guardSpec.id === 'bully' ? 'mob' : 'police',
        variantIdx: guardSpec.variantIdx,
        outfit: guardSpec.outfit,
        coatColorHex: guardSpec.coatColorHex,
        weaponKind: guardSpec.id === 'bully' ? 'none' : 'pistol',
      },
      {
        id: 'patrol_mid',
        label: 'Corridor Patrol A',
        role: 'Mid-Hall Anchor (Patrol/Search)',
        npcClass: 'police_officer',
        archetype: 'police',
        variantIdx: 11,
        outfit: 'transit_security',
        coatColorHex: '#253344',
        weaponKind: 'pistol',
      },
      {
        id: 'patrol_exit',
        label: 'Exit Gate Guard',
        role: 'East Door Anchor (Patrol)',
        npcClass: 'police_officer',
        archetype: 'police',
        variantIdx: 17,
        outfit: 'soviet_soldier',
        coatColorHex: '#202c3a',
        weaponKind: 'pistol',
      },
    ];

    if (read.outcome === 'opens_with_backup') {
      specs.push({
        id: 'backup',
        label: 'Backup Officer',
        role: 'Two-Man Entry Cover',
        npcClass: 'police_officer',
        archetype: 'police',
        variantIdx: 13,
        outfit: 'soviet_soldier',
        coatColorHex: '#1f2936',
        weaponKind: 'pistol',
      });
    }

    return specs;
  },
  cues: (variantId) => {
    const { lureId, guardId } = parseJailVariantId(variantId);
    const read = resolveJailOutcome(lureId, guardId);
    if (read.outcome === 'enters_fighting') {
      return [
        { id: 'bully_swing', timeSec: 5.1, kind: 'shove_impact', actorId: 'guard', targetId: 'inmate' },
        { id: 'inmate_counter_1', timeSec: 6.15, kind: 'shove_impact', actorId: 'inmate', targetId: 'guard' },
        { id: 'inmate_counter_blood', timeSec: 6.55, kind: 'blood_hit', actorId: 'guard', targetId: 'inmate' },
      ] as VignetteCueEvent[];
    }
    return [];
  },
  evaluate: (variantId, t) => {
    const { lureId, guardId } = parseJailVariantId(variantId);
    const lureSpec = JAIL_LURES.find((l) => l.id === lureId) ?? JAIL_LURES[0];
    const guardSpec = JAIL_GUARDS.find((g) => g.id === guardId) ?? JAIL_GUARDS[0];
    const read = resolveJailOutcome(lureId, guardId);

    // Base inmate lure pose during [0 .. 4.35]
    const baseLure = buildInmateLurePose(lureId, t);

    let inmX = baseLure.x;
    let inmZ = baseLure.z;
    let inmYaw = baseLure.yaw;
    let inmWalk = baseLure.walk;
    let inmInt: InteractionPoseAction = baseLure.interaction;
    let inmIntProg = baseLure.prog;
    let inmGun: GunHandlingState = 'unarmed';
    let inmLookTarget: string | undefined = t > 2.2 ? 'guard' : undefined;
    let fpvAction: JailInmateFpvAction = baseLure.fpvAction;
    let fpvProg = baseLure.fpvProg;

    // Guard starts on patrol anchored outside Cell 3 (x = 1.65..2.85, z = 0)
    const patrolSway = Math.sin(t * 1.15) * 0.45;
    let gX = 2.05 + patrolSway;
    let gZ = 0.08;
    let gYaw = Math.cos(t * 1.15) >= 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    let gWalk = 0.72;
    let gGun: GunHandlingState = guardId === 'bully' ? 'unarmed' : 'holstered';
    let gGunProg = 0;
    let gInt: InteractionPoseAction = 'none';
    let gIntProg = 0;
    let gLookTarget: string | undefined;
    let gBloodPool = 0;
    let gPatrolState: PedPatrolState = 'patrol';

    // Stage props
    let doorOpen = 0;
    let hatchOpen = 0;
    let exitDoorOpen = 0;
    const floodProgress = baseLure.floodProgress;
    const smokeProgress = baseLure.smokeProgress;

    // Backup officer (only spawned in opens_with_backup)
    let bakX = 6.2;
    let bakZ = -0.32;
    let bakYaw = -Math.PI * 0.5;
    let bakWalk = 0;
    let bakGun: GunHandlingState = 'holstered';
    let bakGunProg = 0;
    let bakHidden = read.outcome !== 'opens_with_backup';

    // Corridor remaining patrols (ride patrol / search / returning states cleanly)
    const pMidCycle = (t * 0.55) % (Math.PI * 2);
    const pMidPatrolState: PedPatrolState =
      Math.sin(pMidCycle) > 0.45 ? 'search' : Math.sin(pMidCycle) < -0.35 ? 'returning' : 'patrol';
    const pMidX = 5.15 + Math.sin(t * 0.48) * 1.15;
    const pMidZ = pMidPatrolState === 'search' ? 0.55 : -0.35;
    const pMidYaw = pMidPatrolState === 'search' ? 0 : Math.cos(t * 0.48) > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    const pMidWalk = pMidPatrolState === 'search' ? 0 : 0.75;

    const pExitCycle = ((t + 2.4) * 0.42) % (Math.PI * 2);
    const pExitPatrolState: PedPatrolState =
      Math.cos(pExitCycle) > 0.3 ? 'patrol' : 'returning';
    const pExitX = 8.95;
    const pExitZ = Math.sin(t * 0.62) * 0.78;
    const pExitYaw = Math.cos(t * 0.62) >= 0 ? 0 : Math.PI;
    const pExitWalk = 0.62;

    let beat: VignetteBeatInfo = {
      name: `01 · Lure Played (${lureSpec.label})`,
      description: `${lureSpec.description} ${guardSpec.label} patrols outside Cell 3.`,
      speaker: lureSpec.inmateLine ? 'Inmate (You)' : undefined,
      line: lureSpec.inmateLine || undefined,
    };

    // Guard Alert -> Approach Cell Door [1.6 .. 3.4]
    if (t >= 1.5 && t < 3.1) {
      const appU = smoothSeg(t, 1.5, 3.0);
      const startX = 2.05 + Math.sin(1.5 * 1.15) * 0.45;
      if (read.guardBoltsOnNoise && t >= 2.35) {
        gPatrolState = 'alert';
        const boltU = smoothSeg(t, 2.35, 3.1);
        gX = THREE.MathUtils.lerp(1.45, 3.4, boltU);
        gZ = 0.1;
        gYaw = Math.PI * 0.5;
        gWalk = 2.35;
        gInt = 'radio_call';
        gIntProg = seg(t, 2.35, 3.1);
      } else {
        gPatrolState = 'alert';
        gX = THREE.MathUtils.lerp(startX, 1.08, appU);
        gZ = THREE.MathUtils.lerp(0.08, 0.0, appU);
        gYaw = yawBetween(gX, gZ, 0.6, 0);
        gWalk = appU < 0.96 ? (read.fastSloppyEntry ? 1.85 : 1.15) : 0;
        gLookTarget = 'inmate';
      }
      beat = {
        name: '02 · Guard Alerted (Patrol → Alert)',
        description: read.guardBoltsOnNoise
          ? `${guardSpec.label} hears violent noise at the steel door, jumps back, and hits his radio.`
          : `${guardSpec.label} breaks corridor patrol anchor and turns onto Cell 3.`,
      };
    }

    // Search / Hatch Check [3.1 .. 4.7]
    if (t >= 3.1) {
      if (read.outcome === 'ignored') {
        gPatrolState = read.guardBoltsOnNoise ? 'alert' : 'returning';
        if (read.guardBoltsOnNoise) {
          const fleeU = smoothSeg(t, 3.1, 6.4);
          gX = THREE.MathUtils.lerp(3.4, 7.6, fleeU);
          gZ = -0.15;
          gYaw = Math.PI * 0.5;
          gWalk = fleeU < 0.96 ? 2.1 : 0;
          gInt = 'radio_call';
          gIntProg = seg(t, 3.1, 6.4);
        } else {
          const retU = smoothSeg(t, 3.1, 5.4);
          gX = THREE.MathUtils.lerp(1.08, 2.8 + Math.sin(t * 0.9) * 0.45, retU);
          gZ = 0.18;
          gYaw = t < 3.9 ? lerpYaw(-Math.PI * 0.5, Math.PI * 0.5, seg(t, 3.1, 3.8)) : Math.PI * 0.5;
          gWalk = retU < 0.95 ? 0.85 : 0.65;
          if (read.usesRadio && t < 5.6) {
            gInt = 'radio_call';
            gIntProg = seg(t, 3.1, 5.2);
          }
          if (t >= 6.0) gPatrolState = 'patrol';
        }
        beat = {
          name: '03 · Outcome: Ignored (Door Stays Locked)',
          description: `${read.summary} Try another lure or call Shift Change.`,
          speaker: read.hatchDialogue ? guardSpec.label : undefined,
          line: read.hatchDialogue || undefined,
        };
      } else if (read.outcome === 'hatch_only') {
        gPatrolState = t < 8.4 ? 'search' : t < 10.2 ? 'returning' : 'patrol';
        if (t < 8.4) {
          gX = 1.02;
          gZ = 0.0;
          gYaw = -Math.PI * 0.5;
          gWalk = 0;
          hatchOpen = t < 3.6 ? smoothSeg(t, 3.1, 3.6) : t > 7.8 ? 1 - smoothSeg(t, 7.8, 8.4) : 1;
          gInt = read.usesRadio && t >= 6.1 ? 'radio_call' : 'hatch_peer';
          gIntProg = seg(t, 3.3, 8.0);
          gLookTarget = 'inmate';
        } else {
          const retU = smoothSeg(t, 8.4, 10.6);
          gX = THREE.MathUtils.lerp(1.02, 2.35, retU);
          gZ = 0.12;
          gYaw = lerpYaw(-Math.PI * 0.5, Math.PI * 0.5, seg(t, 8.4, 9.2));
          gWalk = retU < 0.95 ? 0.88 : 0;
          hatchOpen = 0;
        }
        beat = {
          name: t < 8.4 ? '03 · Outcome: Hatch Check Only' : '04 · Guard Returns to Patrol',
          description: `${read.summary}`,
          speaker: t < 8.2 && read.hatchDialogue ? guardSpec.label : undefined,
          line: t < 8.2 && read.hatchDialogue ? read.hatchDialogue : undefined,
        };
      } else if (read.outcome === 'opens_with_backup') {
        gPatrolState = 'search';
        gX = 1.04;
        gZ = 0.34;
        gYaw = yawBetween(gX, gZ, inmX, inmZ);
        gWalk = 0;
        gLookTarget = 'inmate';

        // Hatch -> radio -> backup arrives from east -> both unlock and open door
        if (t < 5.6) {
          hatchOpen = smoothSeg(t, 3.1, 3.6);
          gInt = t < 4.2 ? 'hatch_peer' : 'radio_call';
          gIntProg = seg(t, 3.2, 5.6);
          bakHidden = false;
          const bU = smoothSeg(t, 4.1, 6.2);
          bakX = THREE.MathUtils.lerp(6.8, 1.38, bU);
          bakZ = -0.36;
          bakYaw = -Math.PI * 0.5;
          bakWalk = bU < 0.96 ? 1.55 : 0;
          bakGun = t > 5.0 ? 'draw' : 'holstered';
          bakGunProg = seg(t, 5.0, 5.6);
        } else if (t < 7.1) {
          hatchOpen = 1 - smoothSeg(t, 5.6, 6.1);
          doorOpen = smoothSeg(t, 6.1, 7.0);
          bakHidden = false;
          const bU = smoothSeg(t, 4.1, 6.2);
          bakX = THREE.MathUtils.lerp(6.8, 1.38, bU);
          bakZ = -0.36;
          bakYaw = yawBetween(bakX, bakZ, inmX, inmZ);
          bakWalk = bU < 0.96 ? 1.45 : 0;
          bakGun = 'aim';
          gGun = t < 6.4 ? 'draw' : 'aim';
          gGunProg = seg(t, 5.8, 6.4);
          // Inmate aborts and puts hands up!
          inmInt = 'hands_up';
          fpvAction = 'hands_up';
          fpvProg = seg(t, 6.2, 7.1);
        } else {
          hatchOpen = 0;
          doorOpen = 1;
          bakHidden = false;
          const stepIn = smoothSeg(t, 7.1, 8.3);
          gX = THREE.MathUtils.lerp(1.04, 0.32, stepIn);
          gZ = 0.42;
          gYaw = yawBetween(gX, gZ, inmX, inmZ);
          gWalk = stepIn < 0.95 ? 0.95 : 0;
          gGun = 'aim';

          bakX = THREE.MathUtils.lerp(1.38, 0.58, stepIn);
          bakZ = -0.36;
          bakYaw = yawBetween(bakX, bakZ, inmX, inmZ);
          bakWalk = stepIn < 0.95 ? 0.95 : 0;
          bakGun = 'aim';

          inmInt = 'hands_up';
          inmX = THREE.MathUtils.lerp(baseLure.x, -1.05, smoothSeg(t, 7.1, 8.2));
          inmZ = 0.0;
          inmYaw = Math.PI * 0.5;
          fpvAction = 'hands_up';
          fpvProg = 1;
        }

        beat = {
          name:
            t < 6.1
              ? '03 · Hatch → Radio Backup'
              : '04 · Outcome: Opens With Backup (Abort · Hands Up)',
          description: `${read.summary}`,
          speaker: t < 6.1 ? (read.hatchDialogue ? guardSpec.label : undefined) : guardSpec.label,
          line: t < 6.1 ? read.hatchDialogue || undefined : read.entryDialogue || undefined,
        };
      } else if (read.outcome === 'opens_alone') {
        // Phase A: Hatch / Radio (optional) [3.1 .. 4.35]
        // Phase B: Unlock & solo entry + optional kneel [4.35 .. 6.2]
        // Phase C: Van-Snatch-style two-point silent kill (slowed down, gone quiet) [6.2 .. 8.3]
        // Phase D: Drag body clear out of doorway into cell corner [8.3 .. 10.6]
        // Phase E: Crouch sneak corridor by corridor past patrol_mid and patrol_exit out exit door [10.6 .. 19.5]
        if (t < 4.35) {
          gPatrolState = 'search';
          gX = 1.02;
          gZ = 0.0;
          gYaw = -Math.PI * 0.5;
          gWalk = 0;
          if (read.usesHatchFirst) {
            hatchOpen = smoothSeg(t, 3.1, 3.6);
            gInt = read.usesRadio && t > 3.7 ? 'radio_call' : 'hatch_peer';
            gIntProg = seg(t, 3.1, 4.35);
          } else {
            hatchOpen = smoothSeg(t, 3.1, 3.55);
            gInt = 'hatch_peer';
            gIntProg = seg(t, 3.1, 4.2);
          }
          beat = {
            name: '03 · Hatch Check (Solo Shift)',
            description: `${guardSpec.label} peers into Cell 3 alone and reaches for the bolt.`,
            speaker: read.hatchDialogue ? guardSpec.label : undefined,
            line: read.hatchDialogue || undefined,
          };
        } else if (t < 6.2) {
          gPatrolState = 'search';
          hatchOpen = 1 - smoothSeg(t, 4.35, 4.75);
          doorOpen = smoothSeg(t, 4.45, 5.25);
          const enterU = smoothSeg(t, 4.85, 5.95);
          gX = THREE.MathUtils.lerp(1.02, -0.1, enterU);
          gZ = THREE.MathUtils.lerp(0.0, 0.14, enterU);
          gYaw = yawBetween(gX, gZ, inmX, inmZ);
          gWalk = enterU < 0.96 ? (read.fastSloppyEntry ? 1.85 : 1.05) : 0;
          gLookTarget = 'inmate';
          if (read.guardKneels && t >= 5.65) {
            gInt = 'kneel_inspect';
            gIntProg = seg(t, 5.65, 6.2);
          }
          beat = {
            name: '04 · Opens Alone (Kill Window)',
            description: read.guardKneels
              ? `${guardSpec.label} unlocks solo, steps inside, and kneels beside you — clean silent kill window.`
              : `${guardSpec.label} steps inside alone with his guard down — silent kill window open.`,
            speaker: read.entryDialogue ? guardSpec.label : undefined,
            line: read.entryDialogue || undefined,
          };
        } else if (t < 8.3) {
          // Two-point control silent kill (extends Van Snatch grab spacing ~0.72m, slowed down and quiet)
          doorOpen = 1;
          gPatrolState = 'search';
          const closeU = smoothSeg(t, 6.2, 6.72);
          const dropU = smoothSeg(t, 7.45, 8.25);
          inmX = THREE.MathUtils.lerp(baseLure.x, -0.58, closeU);
          inmZ = THREE.MathUtils.lerp(baseLure.z, 0.14, closeU);
          inmYaw = yawBetween(inmX, inmZ, -0.02, 0.14);
          inmWalk = closeU < 0.95 ? 1.35 : 0;
          inmInt = 'kidnap_carry'; // two-point neck/shoulder hold
          inmIntProg = seg(t, 6.35, 8.1);
          fpvAction = 'silent_kill';
          fpvProg = seg(t, 6.2, 8.3);

          gX = inmX + 0.62;
          gZ = inmZ + 0.04;
          gYaw = dropU < 0.4 ? lerpYaw(-Math.PI * 0.5, Math.PI * 0.5, seg(t, 6.4, 7.1)) : Math.PI * 0.5;
          gWalk = 0;
          gInt = t < 7.45 ? 'kidnap_struggle' : 'downed';
          gIntProg = seg(t, 6.45, 8.2);
          gLookTarget = undefined;

          beat = {
            name: '05 · Silent Kill (Two-Point Control, Quiet)',
            description:
              'Extending the Van Snatch two-point grip slowed down and gone quiet — no gunfire, no hallway alert.',
          };
        } else if (t < 10.6) {
          // Drag body out of doorway threshold into back cell corner (-1.55, -0.95)
          doorOpen = 1;
          gPatrolState = 'returning';
          const dragU = smoothSeg(t, 8.3, 10.45);
          gX = THREE.MathUtils.lerp(0.04, -1.48, dragU);
          gZ = THREE.MathUtils.lerp(0.18, -0.92, dragU);
          gYaw = yawBetween(gX, gZ, inmX, inmZ);
          gWalk = 0;
          gInt = 'downed';

          inmX = gX + 0.64;
          inmZ = gZ + 0.42;
          inmYaw = yawBetween(inmX, inmZ, gX, gZ);
          inmWalk = dragU < 0.95 ? 0.92 : 0;
          inmInt = 'drag_body';
          inmIntProg = dragU;
          fpvAction = 'drag_body';
          fpvProg = dragU;
          inmLookTarget = 'guard';

          beat = {
            name: '06 · Body Drag (Clear Threshold)',
            description:
              'Haul the guard out of the open doorway line-of-sight so corridor patrols don’t spot him immediately.',
          };
        } else {
          // Corridor-by-corridor crouched sneak past patrol_mid and patrol_exit out exit door (x = 10.8)
          doorOpen = 1;
          gPatrolState = 'returning';
          gX = -1.48;
          gZ = -0.92;
          gYaw = 0.8;
          gWalk = 0;
          gInt = 'downed';

          const sneakU = seg(t, 10.6, 19.2);
          // Waypoints: (-0.84,-0.5) -> doorway (0.7,0) -> alcove 1 (3.85, -1.15) -> mid slip (5.2, -1.05) -> alcove 2 (7.45, 1.05) -> exit door (10.75, 0) -> (12.0, 0)
          if (sneakU < 0.16) {
            const k = smoothSeg(sneakU, 0, 0.16);
            inmX = THREE.MathUtils.lerp(-0.84, 0.72, k);
            inmZ = THREE.MathUtils.lerp(-0.5, -0.1, k);
            inmYaw = yawBetween(-0.84, -0.5, 0.72, -0.1);
          } else if (sneakU < 0.40) {
            const k = smoothSeg(sneakU, 0.16, 0.40);
            inmX = THREE.MathUtils.lerp(0.72, 3.85, k);
            inmZ = THREE.MathUtils.lerp(-0.1, -1.12, k);
            inmYaw = yawBetween(0.72, -0.1, 3.85, -1.12);
          } else if (sneakU < 0.62) {
            const k = smoothSeg(sneakU, 0.40, 0.62);
            inmX = THREE.MathUtils.lerp(3.85, 6.95, k);
            inmZ = THREE.MathUtils.lerp(-1.12, 0.98, k);
            inmYaw = yawBetween(3.85, -1.12, 6.95, 0.98);
          } else if (sneakU < 0.85) {
            const k = smoothSeg(sneakU, 0.62, 0.85);
            inmX = THREE.MathUtils.lerp(6.95, 10.45, k);
            inmZ = THREE.MathUtils.lerp(0.98, 0.08, k);
            inmYaw = yawBetween(6.95, 0.98, 10.45, 0.08);
          } else {
            const k = smoothSeg(sneakU, 0.85, 1.0);
            inmX = THREE.MathUtils.lerp(10.45, 12.1, k);
            inmZ = THREE.MathUtils.lerp(0.08, 0.0, k);
            inmYaw = Math.PI * 0.5;
          }
          exitDoorOpen = smoothSeg(t, 17.3, 18.2);
          inmWalk = sneakU < 0.98 ? 1.15 : 0;
          inmInt = 'cover_crouch';
          inmIntProg = sneakU;
          fpvAction = 'sneak';
          fpvProg = sneakU;
          inmLookTarget = sneakU < 0.55 ? 'patrol_mid' : 'patrol_exit';

          beat = {
            name:
              t < 17.3
                ? '07 · The Sneak (Corridor Patrols)'
                : '08 · Exit Door Breached (Escaped)',
            description:
              t < 17.3
                ? `Crouching corridor-by-corridor past Patrol A (${pMidPatrolState}) and Exit Guard (${pExitPatrolState}) toward the exit door.`
                : 'Slipped past the exit guard’s patrol sweep and pushed out through the cell-block exit door.',
          };
        }
      } else {
        // 'enters_fighting' — THE BULLY enters as a FIGHT, not a victim -> hard kill -> drag -> sneak
        if (t < 4.3) {
          gPatrolState = 'alert';
          gX = 1.02;
          gZ = 0.0;
          gYaw = -Math.PI * 0.5;
          gWalk = 0;
          hatchOpen = smoothSeg(t, 3.1, 3.55);
          gInt = 'hatch_peer';
          gIntProg = seg(t, 3.1, 4.2);
          beat = {
            name: '03 · Bully Hits the Latch',
            description: `${guardSpec.label} snaps the hatch open with hostility — no caution, coming in to fight.`,
            speaker: read.hatchDialogue ? guardSpec.label : undefined,
            line: read.hatchDialogue || undefined,
          };
        } else if (t < 5.4) {
          gPatrolState = 'search';
          hatchOpen = 0;
          doorOpen = smoothSeg(t, 4.3, 4.75);
          const stormU = smoothSeg(t, 4.5, 5.25);
          gX = THREE.MathUtils.lerp(1.02, -0.15, stormU);
          gZ = 0.04;
          gYaw = yawBetween(gX, gZ, inmX, inmZ);
          gWalk = stormU < 0.92 ? 2.1 : 0;
          gInt = t >= 4.95 ? 'brawl_punch' : 'block';
          gIntProg = seg(t, 4.95, 5.4);

          inmX = THREE.MathUtils.lerp(baseLure.x, -0.82, smoothSeg(t, 4.5, 5.1));
          inmZ = 0.02;
          inmYaw = Math.PI * 0.5;
          inmInt = 'block';
          fpvAction = 'hard_fight';
          fpvProg = seg(t, 4.8, 7.6);

          beat = {
            name: '04 · Enters Fighting (Not a Victim!)',
            description:
              'Bully kicks the door open and swings heavy punches immediately — hard close-quarters brawl.',
            speaker: read.entryDialogue ? guardSpec.label : undefined,
            line: read.entryDialogue || undefined,
          };
        } else if (t < 7.6) {
          doorOpen = 1;
          gPatrolState = 'search';
          inmX = THREE.MathUtils.lerp(-0.82, -0.58, smoothSeg(t, 5.4, 6.4));
          inmZ = 0.02;
          inmYaw = Math.PI * 0.5;
          inmInt = t < 6.75 ? 'fight_back' : 'brawl_punch';
          inmIntProg = seg(t, 5.4, 7.1);
          fpvAction = 'hard_fight';
          fpvProg = seg(t, 4.8, 7.6);

          gX = inmX + 0.68;
          gZ = 0.05;
          gYaw = -Math.PI * 0.5;
          gInt = t < 6.1 ? 'brawl_punch' : t < 6.7 ? 'shoved_recoil' : 'downed';
          gIntProg = seg(t, 6.1, 7.3);
          gBloodPool = smoothSeg(t, 6.55, 14.5);

          beat = {
            name: '05 · Hard Kill (Brawl Takedown)',
            description:
              'Slip the Bully’s heavy right, drive a counter into the jaw, and put him down hard inside the cell.',
          };
        } else if (t < 10.4) {
          doorOpen = 1;
          gPatrolState = 'returning';
          const dragU = smoothSeg(t, 7.6, 10.2);
          gX = THREE.MathUtils.lerp(0.1, -1.48, dragU);
          gZ = THREE.MathUtils.lerp(0.05, -0.92, dragU);
          gYaw = yawBetween(gX, gZ, inmX, inmZ);
          gInt = 'downed';
          gBloodPool = smoothSeg(t, 6.55, 14.5);

          inmX = gX + 0.64;
          inmZ = gZ + 0.42;
          inmYaw = yawBetween(inmX, inmZ, gX, gZ);
          inmWalk = dragU < 0.95 ? 0.95 : 0;
          inmInt = 'drag_body';
          inmIntProg = dragU;
          fpvAction = 'drag_body';
          fpvProg = dragU;
          inmLookTarget = 'guard';

          beat = {
            name: '06 · Body Drag (After Hard Fight)',
            description:
              'Drag the downed Bully out of the doorway blood streak before stepping into the corridor.',
          };
        } else {
          doorOpen = 1;
          gPatrolState = 'returning';
          gX = -1.48;
          gZ = -0.92;
          gYaw = 0.8;
          gInt = 'downed';
          gBloodPool = 1;

          const sneakU = seg(t, 10.4, 19.2);
          if (sneakU < 0.16) {
            const k = smoothSeg(sneakU, 0, 0.16);
            inmX = THREE.MathUtils.lerp(-0.84, 0.72, k);
            inmZ = THREE.MathUtils.lerp(-0.5, -0.1, k);
            inmYaw = yawBetween(-0.84, -0.5, 0.72, -0.1);
          } else if (sneakU < 0.40) {
            const k = smoothSeg(sneakU, 0.16, 0.40);
            inmX = THREE.MathUtils.lerp(0.72, 3.85, k);
            inmZ = THREE.MathUtils.lerp(-0.1, -1.12, k);
            inmYaw = yawBetween(0.72, -0.1, 3.85, -1.12);
          } else if (sneakU < 0.62) {
            const k = smoothSeg(sneakU, 0.40, 0.62);
            inmX = THREE.MathUtils.lerp(3.85, 6.95, k);
            inmZ = THREE.MathUtils.lerp(-1.12, 0.98, k);
            inmYaw = yawBetween(3.85, -1.12, 6.95, 0.98);
          } else if (sneakU < 0.85) {
            const k = smoothSeg(sneakU, 0.62, 0.85);
            inmX = THREE.MathUtils.lerp(6.95, 10.45, k);
            inmZ = THREE.MathUtils.lerp(0.98, 0.08, k);
            inmYaw = yawBetween(6.95, 0.98, 10.45, 0.08);
          } else {
            const k = smoothSeg(sneakU, 0.85, 1.0);
            inmX = THREE.MathUtils.lerp(10.45, 12.1, k);
            inmZ = THREE.MathUtils.lerp(0.08, 0.0, k);
            inmYaw = Math.PI * 0.5;
          }
          exitDoorOpen = smoothSeg(t, 17.3, 18.2);
          inmWalk = sneakU < 0.98 ? 1.15 : 0;
          inmInt = 'cover_crouch';
          inmIntProg = sneakU;
          fpvAction = 'sneak';
          fpvProg = sneakU;
          inmLookTarget = sneakU < 0.55 ? 'patrol_mid' : 'patrol_exit';

          beat = {
            name:
              t < 17.3
                ? '07 · The Sneak (Corridor Patrols)'
                : '08 · Exit Door Breached (Escaped)',
            description:
              t < 17.3
                ? `Bully is down in the cell; crouching past Patrol A (${pMidPatrolState}) and Exit Guard (${pExitPatrolState}).`
                : 'Cleared the east exit door past both corridor patrols.',
          };
        }
      }
    }

    const actors: VignetteActorFrame[] = [
      {
        castId: 'inmate',
        x: inmX,
        z: inmZ,
        yaw: inmYaw,
        walkSpeed: inmWalk,
        gunState: inmGun,
        gunStateProgress: 0,
        interaction: inmInt,
        interactionProgress: inmIntProg,
        lookTargetId: inmLookTarget,
      },
      {
        castId: 'guard',
        x: gX,
        z: gZ,
        yaw: gYaw,
        walkSpeed: gWalk,
        gunState: gGun,
        gunStateProgress: gGunProg,
        interaction: gInt,
        interactionProgress: gIntProg,
        lookTargetId: gLookTarget,
        bloodPoolProgress: gBloodPool,
      },
      {
        castId: 'patrol_mid',
        x: pMidX,
        z: pMidZ,
        yaw: pMidYaw,
        walkSpeed: pMidWalk,
        gunState: 'holstered',
        gunStateProgress: 0,
        interaction: pMidPatrolState === 'search' ? 'hatch_peer' : 'none',
        interactionProgress: pMidPatrolState === 'search' ? 0.5 : 0,
      },
      {
        castId: 'patrol_exit',
        x: pExitX,
        z: pExitZ,
        yaw: pExitYaw,
        walkSpeed: pExitWalk,
        gunState: 'holstered',
        gunStateProgress: 0,
        interaction: 'none',
        interactionProgress: 0,
      },
    ];

    if (read.outcome === 'opens_with_backup') {
      actors.push({
        castId: 'backup',
        x: bakX,
        z: bakZ,
        yaw: bakYaw,
        walkSpeed: bakWalk,
        gunState: bakGun,
        gunStateProgress: bakGunProg,
        interaction: 'none',
        interactionProgress: 0,
        lookTargetId: 'inmate',
        hidden: bakHidden,
      });
    }

    beat.jailStage = {
      lureId,
      guardId,
      outcome: read.outcome,
      outcomeLabel: read.outcomeLabel,
      doorOpen,
      hatchOpen,
      exitDoorOpen,
      floodProgress,
      smokeProgress,
      guardPatrolState: gPatrolState,
      patrolMidState: pMidPatrolState,
      patrolExitState: pExitPatrolState,
      inmateFpvAction: fpvAction,
      inmateFpvProgress: fpvProg,
    };

    return {
      actors,
      beat,
    };
  },
};
