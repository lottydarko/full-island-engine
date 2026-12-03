// Demo extra weapons — the kit side of the arsenal: 9mm tactical pistol,
// tactical katana sword, and utility flashlight. Mounted in the EXACT same
// (0, 0, 0) weaponPivot frame as PlayerKit (src/fps/playerKit.ts) so the kit
// hands (src/fps/hands.ts) grip EVERY weapon cleanly, with full pistol tritium
// sights + 4 animated rear slide backplate LEDs (updateLeds), kit ADS alignment,
// and dedicated pistol mag-drop/insert/slide-rack reload choreography.

import * as THREE from 'three';
import { buildPistol, type PistolRig } from '../fps/pistol';
import { buildFuturisticGun, type FuturisticShotgunRig } from '../fps/futuristicGun';
import { buildTacticalSword, type TacticalSwordRig } from '../fps/sword';
import {
  buildPlainFlashlight,
  createSoftFlashlightCookieTexture,
  type PlainFlashlightRig,
} from '../fps/flashlight';
import { buildRealisticHands, type RealisticHandsRig } from '../fps/hands';
import type { FpsRayTarget } from './fpsBridge';
import type { FpsWeaponViewHandles } from './fpsWeaponView';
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
import type { ZombieSystemHandles } from './zombieSystem';
import { arenaAudio } from './arenaAudio';
import {
  BLADE_PART_HYSTERESIS,
  BLADE_TOUCH_THRESHOLD,
  BULLET_SWING_BLOCK_RADIUS,
  closestSegmentSegment,
  createInitialRhythmState,
  createNeutralCutVariation,
  createSwordViewmodelKinematics,
  createSwingState,
  CUT_TIMINGS,
  evaluateSwordViewmodelKinematics,
  generateUniqueCutVariation,
  getNaturalFlowNextCut,
  getRallyTierSpec,
  type BladeContactKind,
  type CutLine,
  type CutVariation,
  type SegmentContactResult,
  type SharedRhythmState,
  type SwingState,
} from './swordMechanism';
import { swordAudio } from './swordAudio';
import {
  applyExecutionHandsPose,
  applyLensWipeHandsPose,
  buildShortCombatKnife,
  isFullExecutionMode,
  type MeleeAnimMode,
  type MeleeHandsAnimState,
  type ReloadCameraJolt,
  type ShortCombatKnifeRig,
  type VehicleHandsAnimMode,
  type VehicleHandsAnimState,
} from './fpsWeaponView';

export interface EnemyBladeTarget {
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
}

export interface SwordFeedbackEvent {
  kind: 'whoosh' | 'clash' | 'bind' | 'snatch' | 'flesh' | 'bullet_block';
  heavy?: boolean;
  dismember?: boolean;
  isStab?: boolean;
  deflected?: boolean;
  force01?: number;
  rollDir?: number;
  hitPoint?: THREE.Vector3;
  targetId?: string;
  killed?: boolean;
}

export interface DemoWeaponsHost {
  getCamera: () => THREE.PerspectiveCamera;
  getScene?: () => THREE.Scene;
  getFpsWeaponView: () => FpsWeaponViewHandles;
  getFpsRayTargets: (origin: THREE.Vector3, radiusM: number) => FpsRayTarget[];
  getZombies: () => ZombieSystemHandles;
  onHitTarget?: (
    agentId: string,
    damage: number,
    shooterPos: THREE.Vector3,
    hitPoint?: THREE.Vector3,
  ) => void;
  getExtraMeleeTargets?: () => Array<{ agentId: string; x: number; z: number }>;
  getEnemyBladeTargets?: (out: EnemyBladeTarget[]) => void;
  onEnemyBladeClash?: (
    agentId: string,
    kind: BladeContactKind,
    contactPoint: THREE.Vector3,
    force01: number,
  ) => void;
  onSwordSwingImpulse?: (dirX: number, dirZ: number, speed: number, dur: number) => void;
  onSwordFeedback?: (fx: SwordFeedbackEvent) => void;
}

export type DemoExtraWeaponId = 'futuristic' | 'pistol' | 'sword' | 'flashlight' | 'unarmed';

export type DemoExtraSoundEvent =
  | 'fire'
  | 'dry_fire'
  | 'pump'
  | 'reload_start'
  | 'reload_end'
  | 'swing'
  | 'blade_hit'
  | 'flashlight_on'
  | 'flashlight_off';

const PISTOL_DAMAGE = 34;
const PISTOL_MAG = 12;
const PISTOL_RATE = 8.5;
const PISTOL_RELOAD_SEC = 0.48;
const VX9_DAMAGE_PER_PELLET = 22;
const VX9_PELLETS = 8;
const VX9_MAG = 8;
const VX9_RATE = 1.95;
const VX9_PUMP_SEC = 0.28;
const VX9_RELOAD_SEC = 0.64;

interface SwordSparkParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  active: boolean;
}

const HIP_POS: Record<DemoExtraWeaponId, THREE.Vector3> = {
  futuristic: new THREE.Vector3(0.112, -0.102, -0.34),
  pistol: new THREE.Vector3(0.112, -0.102, -0.275),
  sword: new THREE.Vector3(0.145, -0.264, -0.28),
  flashlight: new THREE.Vector3(0.132, -0.096, -0.312),
  unarmed: new THREE.Vector3(0.0, -0.135, -0.24),
};

export interface DemoWeaponsState {
  extra: DemoExtraWeaponId | null;
  pistolAmmo: number;
  pistolMag: number;
  vx9Ammo: number;
  vx9Mag: number;
  reloading: boolean;
  flashlightOn: boolean;
  swinging: boolean;
}

export class DemoWeapons {
  private engine: DemoWeaponsHost;
  private pivot: THREE.Group | null = null;
  private hands: RealisticHandsRig | null = null;
  private pistol: PistolRig | null = null;
  private vx9: FuturisticShotgunRig | null = null;
  private sword: TacticalSwordRig | null = null;
  private torch: PlainFlashlightRig | null = null;
  private torchLight: THREE.SpotLight | null = null;
  private torchTarget: THREE.Object3D | null = null;
  private shortKnife: ShortCombatKnifeRig | null = null;

  private current: DemoExtraWeaponId | null = null;
  private attached = false;
  private firing = false;
  private padTriggerWas = false;
  private padReloadWas = false;
  private fireCooldown = 0;
  private pistolAmmo = PISTOL_MAG;
  private vx9Ammo = VX9_MAG;
  private reloadT = 0;
  private reloadDur = PISTOL_RELOAD_SEC;
  private pumpT = 0;
  private pumpSoundPlayed = false;
  private reloadPumpPlayed = false;
  private fireHeat = 0;
  private slidePos = 0;
  private flashTimer = 0;
  private swordSwing: SwingState = createSwingState();
  private swordSelectedLine: CutLine = 'HIGH_FOREHAND';
  private swordCutHistory: CutVariation[] = [];
  private swordRhythm: SharedRhythmState = createInitialRhythmState();
  private swordClashVariant = 0;
  private swordBladeBlood = 0;
  private swordContactShock01 = 0;
  private swordReSeatTimer = 0;
  private swordBindTension01 = 0;
  private swordRhythmPulse01 = 0;
  private swordMouseBiasX = 0.45;
  private swordMouseBiasY = 0.2;
  private swordBladesTouching = false;
  private swordBindSparkTimer = 0;
  private swordVm = createSwordViewmodelKinematics();
  private swordSmoothed = createSwordViewmodelKinematics();
  private swordDampInit = false;
  private swordFxGroup: THREE.Group | null = null;
  private swordFxParent: THREE.Object3D | null = null;
  private swordClashLight: THREE.PointLight | null = null;
  private swordClashLightIntensity = 0;
  private swordArcRibbon: THREE.Mesh | null = null;
  private swordArcMat: THREE.MeshBasicMaterial | null = null;
  private swordArcPositions = new Float32Array(7 * 2 * 3);
  private swordTrailHistory = Array.from({ length: 7 }, () => ({
    tip: new THREE.Vector3(),
    mid: new THREE.Vector3(),
  }));
  private swordSparks: SwordSparkParticle[] = [];
  private swordSparkCursor = 0;
  private swordSparkGeo: THREE.BoxGeometry | null = null;
  private swordSparkMat: THREE.MeshBasicMaterial | null = null;
  private prevSwordGuardWorld = new THREE.Vector3();
  private prevSwordTipWorld = new THREE.Vector3();
  private currSwordGuardWorld = new THREE.Vector3();
  private currSwordTipWorld = new THREE.Vector3();
  private swordAnchorsInit = false;
  private _bladeTargetsScratch: EnemyBladeTarget[] = [];
  private _segRes: SegmentContactResult = { dist: 999, s: 0.5, t: 0.5 };
  private _subPG = new THREE.Vector3();
  private _subPT = new THREE.Vector3();
  private _subBG = new THREE.Vector3();
  private _subBT = new THREE.Vector3();
  private _contactPt = new THREE.Vector3();
  private _sparkNormal = new THREE.Vector3();
  private _dirP = new THREE.Vector3();
  private _dirB = new THREE.Vector3();
  private _crossVec = new THREE.Vector3();
  private _hitPtScratch = new THREE.Vector3();
  private flashOn = true;
  private flashThumbPress = 0;
  private recoil = 0;
  private triggerPull = 0;
  private swapT = 1; // 0..1 draw-in progress
  private adsBlend = 0;
  private smokingLower = 0;
  private hijackPull = 0;
  private vehicleAnimMode: VehicleHandsAnimMode = 'none';
  private vehicleAnimProgress = 0;
  private meleeAnimMode: MeleeAnimMode = 'none';
  private meleeAnimProgress = 0;
  private meleeTargetCamValid = false;
  private meleeTargetCamPos = new THREE.Vector3();
  private meleeSlam01 = 0;
  private meleeVariant = 0;
  private meleePhaseVel = 0;
  private prevMeleeAnimMode: MeleeAnimMode = 'none';
  private execExitRedraw = 0;
  private damageMultiplier = 1.0;
  private parkour: Readonly<ParkourAnimState> = createDefaultParkourAnimState();
  private reloadStageMask = 0;
  private reloadShellCountPlayed = 0;
  private pendingJolt: ReloadCameraJolt = { pitch: 0, yaw: 0, roll: 0, trauma: 0 };
  private hasPendingJolt = false;
  private enabled = false;
  private inVehicleMode = false;
  private suppressReload = false;
  private forceHidden = false;
  private disposed = false;

  private lastDryFireAtMs = -Infinity;
  onSwitch: ((id: DemoExtraWeaponId) => void) | null = null;
  onReloadStart: (() => void) | null = null;
  onActionSound: ((kind: DemoExtraWeaponId) => void) | null = null;
  onSoundEvent: ((event: DemoExtraSoundEvent, id: DemoExtraWeaponId, comboStep?: number) => void) | null = null;

  private _ray = new THREE.Raycaster();
  private _hitPoint = new THREE.Vector3();
  private _bestHitPoint = new THREE.Vector3();
  private _tmpV = new THREE.Vector3();
  private _tmpV2 = new THREE.Vector3();
  private _tmpDir = new THREE.Vector3();
  private _tmpOffset = new THREE.Vector3();
  private _leftRestPos = new THREE.Vector3();
  private _leftRestQuat = new THREE.Quaternion();
  private _rightRestPos = new THREE.Vector3();
  private _rightRestQuat = new THREE.Quaternion();
  private _canonLeftPos = new THREE.Vector3();
  private _canonLeftQuat = new THREE.Quaternion();
  private _canonRightPos = new THREE.Vector3();
  private _canonRightQuat = new THREE.Quaternion();
  private _reloadMagQuat = new THREE.Quaternion();
  private _reloadOverhandQuat = new THREE.Quaternion();
  private _reloadShellQuat = new THREE.Quaternion();
  private _parkourPose = createEvaluatedLoadoutParkourPose();
  private _leftHandRotEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private _leftHandShiftQuat = new THREE.Quaternion();
  private _leftHandTargetQuat = new THREE.Quaternion();

  constructor(engine: DemoWeaponsHost) {
    this.engine = engine;
    window.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('keydown', this.handleKeyDown);
  }

  private handlePointerDown = (e: PointerEvent) => {
    if (e.button === 0) {
      this.firing = true;
    } else if (e.button === 1 && this.current === 'sword' && this.enabled && this.smokingLower <= 0.08) {
      this.triggerSwordAttack(true);
    }
  };
  private handlePointerUp = (e: PointerEvent) => {
    if (e.button === 0) this.firing = false;
  };
  private handleKeyDown = (e: KeyboardEvent) => {
    if (e.code === 'KeyR' && this.enabled && !this.suppressReload) this.startReload();
  };

  /** Updates directional cut stance from mouse look or right-stick look deltas (klinok). */
  notifySwordLookDelta(dx: number, dy: number) {
    if (this.current !== 'sword') return;
    if (Math.abs(dx) + Math.abs(dy) <= 1.5) return;
    this.swordMouseBiasX = THREE.MathUtils.clamp(
      this.swordMouseBiasX * 0.72 + THREE.MathUtils.clamp(dx * 0.06, -0.5, 0.5),
      -1,
      1,
    );
    this.swordMouseBiasY = THREE.MathUtils.clamp(
      this.swordMouseBiasY * 0.72 + THREE.MathUtils.clamp(-dy * 0.06, -0.5, 0.5),
      -1,
      1,
    );
    if (this.swordMouseBiasY < -0.38) {
      this.swordSelectedLine = 'LOW_CUT';
    } else if (this.swordMouseBiasX >= 0) {
      this.swordSelectedLine = 'HIGH_FOREHAND';
    } else {
      this.swordSelectedLine = 'HIGH_BACKHAND';
    }
  }

  /** Triggers a dedicated klinok THRUST (e.g. from MMB or KeyV/RS). */
  triggerSwordThrust(): boolean {
    if (this.current !== 'sword' || this.smokingLower > 0.08 || this.inVehicleMode || this.forceHidden) {
      return false;
    }
    this.triggerSwordAttack(true);
    return true;
  }

  /** True only while the sword is actively swinging/winding/binding (never in IDLE). */
  isSwordActivelySwinging(): boolean {
    if (this.current !== 'sword' || this.inVehicleMode || this.forceHidden) return false;
    const sw = this.swordSwing;
    const swT = sw.timer / Math.max(0.01, sw.phaseDuration);
    return (
      sw.phase === 'ACTIVE' ||
      sw.phase === 'BIND_SLIDE' ||
      (sw.phase === 'WINDUP' && swT >= 0.3) ||
      (sw.phase === 'FOLLOWTHROUGH' && swT <= 0.6)
    );
  }

  /**
   * Amendment 3 Bullet-Cut Law (imported from klinok):
   * Actively swinging the sword intercepts incoming enemy bullets at ANY distance
   * with molten sparks, metallic shear audio, haptics, and zero damage.
   */
  tryInterceptIncomingBullet(origin: THREE.Vector3, hitPoint: THREE.Vector3): boolean {
    if (!this.isSwordActivelySwinging() || !this.sword) return false;
    const camera = this.engine.getCamera();
    camera.updateMatrixWorld(true);
    this.sword.guardAnchor.getWorldPosition(this.currSwordGuardWorld);
    this.sword.tipAnchor.getWorldPosition(this.currSwordTipWorld);
    if (!this.swordAnchorsInit) {
      this.prevSwordGuardWorld.copy(this.currSwordGuardWorld);
      this.prevSwordTipWorld.copy(this.currSwordTipWorld);
    }

    let bestDist = 999;
    let bestBladeS = 0.5;
    let bestSubU = 1.0;
    for (let step = 1; step <= 4; step++) {
      const u = step * 0.25;
      this._subPG.lerpVectors(this.prevSwordGuardWorld, this.currSwordGuardWorld, u);
      this._subPT.lerpVectors(this.prevSwordTipWorld, this.currSwordTipWorld, u);
      closestSegmentSegment(this._subPG, this._subPT, origin, hitPoint, this._tmpOffset, this._segRes);
      if (this._segRes.dist < bestDist) {
        bestDist = this._segRes.dist;
        bestBladeS = this._segRes.s;
        bestSubU = u;
        this._contactPt.copy(this._tmpOffset);
      }
    }

    let intercepted = bestDist <= BULLET_SWING_BLOCK_RADIUS;
    if (!intercepted) {
      const camPos = camera.getWorldPosition(this._tmpV);
      const camFwd = camera.getWorldDirection(this._tmpV2);
      closestSegmentSegment(
        this.currSwordGuardWorld,
        this.currSwordTipWorld,
        origin,
        hitPoint,
        this._tmpOffset,
        this._segRes,
      );
      const toCX = this._tmpOffset.x - camPos.x;
      const toCY = this._tmpOffset.y - camPos.y;
      const toCZ = this._tmpOffset.z - camPos.z;
      const fwdProj = toCX * camFwd.x + toCY * camFwd.y + toCZ * camFwd.z;
      const perpSq = Math.max(0, toCX * toCX + toCY * toCY + toCZ * toCZ - fwdProj * fwdProj);
      if (fwdProj >= 0.16 && fwdProj <= 1.65 && perpSq <= 0.85 * 0.85) {
        bestBladeS = this._segRes.s;
        bestSubU = 1.0;
        this._contactPt.lerpVectors(this.currSwordGuardWorld, this.currSwordTipWorld, bestBladeS);
        intercepted = true;
      }
    }

    if (!intercepted) return false;

    this._subPG.lerpVectors(this.prevSwordGuardWorld, this.currSwordGuardWorld, bestSubU);
    this._subPT.lerpVectors(this.prevSwordTipWorld, this.currSwordTipWorld, bestSubU);
    this._dirB.subVectors(this._subPT, this._subPG).normalize();
    this._dirP.subVectors(hitPoint, origin).normalize();
    const cosCross = Math.abs(this._dirP.dot(this._dirB));
    const deflected = cosCross >= 0.36;

    this.ensureSwordFxAttached();
    if (this.swordClashLight) {
      this.swordClashLight.position.copy(this._contactPt);
      this.swordClashLightIntensity = 9.0;
    }
    this._sparkNormal
      .copy(this._dirP)
      .multiplyScalar(-0.45)
      .add(this._tmpOffset.set(0, 0.72, 0))
      .normalize();
    this.spawnSwordSparks(this._contactPt, this._sparkNormal, deflected ? 52 : 64);

    swordAudio.playBulletSlice(deflected);
    this.swordContactShock01 = 0.85;
    this.swordReSeatTimer = 0.24;
    this.engine.onSwordFeedback?.({
      kind: 'bullet_block',
      deflected,
      hitPoint: this._contactPt,
    });
    return true;
  }

  setEnabled(on: boolean) {
    this.enabled = on;
    if (!on) this.firing = false;
  }

  setSuppressReload(suppress: boolean) {
    this.suppressReload = suppress;
  }

  /** Strictly hide weapon & hands (Defect #9: body bag / cocaine bag carry, phone, workbench). */
  setForceHidden(hidden: boolean) {
    this.forceHidden = hidden;
    if (hidden) {
      this.firing = false;
      if (this.pivot) this.pivot.visible = false;
      if (this.vx9) this.vx9.root.visible = false;
      if (this.pistol) this.pistol.root.visible = false;
      if (this.sword) this.sword.root.visible = false;
      if (this.torch) this.torch.root.visible = false;
      if (this.torchLight) this.torchLight.intensity = 0;
    }
  }

  setAdsBlend(ads01: number) {
    this.adsBlend = THREE.MathUtils.clamp(ads01, 0, 1);
  }

  setSmokingLower(lower01: number) {
    this.smokingLower = THREE.MathUtils.clamp(lower01, 0, 1);
  }

  setHijackPull(pull01: number) {
    this.hijackPull = THREE.MathUtils.clamp(pull01, 0, 1);
  }

  setVehicleAnimState(st: VehicleHandsAnimState) {
    this.vehicleAnimMode = st.mode;
    this.vehicleAnimProgress = THREE.MathUtils.clamp(st.progress01, 0, 1);
  }

  setInVehicleMode(inCar: boolean) {
    this.inVehicleMode = inCar;
  }

  setMeleeAnimState(st: MeleeHandsAnimState) {
    const wasExec = isFullExecutionMode(this.prevMeleeAnimMode);
    this.meleeAnimMode = st.mode;
    this.meleeAnimProgress = THREE.MathUtils.clamp(st.progress01, 0, 1);
    if (st.targetCamX !== undefined && st.targetCamY !== undefined && st.targetCamZ !== undefined) {
      this.meleeTargetCamValid = true;
      this.meleeTargetCamPos.set(st.targetCamX, st.targetCamY, st.targetCamZ);
    } else {
      this.meleeTargetCamValid = false;
    }
    this.meleeSlam01 = st.slam01 !== undefined ? THREE.MathUtils.clamp(st.slam01, 0, 1) : 0;
    this.meleeVariant = st.variant ?? 0;
    this.meleePhaseVel = st.phaseVel01 ?? 0;
    if (wasExec && !isFullExecutionMode(st.mode) && this.hands) {
      this.hands.rightHandGroup.visible = true;
      this.hands.leftHandGroup.position.copy(this._leftRestPos);
      this.hands.leftHandGroup.quaternion.copy(this._leftRestQuat);
      this.hands.rightHandGroup.position.copy(this._rightRestPos);
      this.hands.rightHandGroup.quaternion.copy(this._rightRestQuat);
      this.hands.resetLeftElbowPose(0);
      this.hands.resetRightElbowPose(0);
      this.hands.setPickupHandPose(0, 0);
      this.hands.setLeftHandReloadPose(0, 0);
      if (this.shortKnife) {
        if (this.shortKnife.root.parent !== this.hands.leftPalmSocket) {
          this.hands.leftPalmSocket.add(this.shortKnife.root);
        }
        this.shortKnife.root.visible = false;
      }
      this.execExitRedraw = 1.0;
    }
    this.prevMeleeAnimMode = st.mode;
  }

  setDamageMultiplier(mult: number) {
    this.damageMultiplier = Math.max(0.5, mult);
  }

  setParkourState(state: Readonly<ParkourAnimState>) {
    this.parkour = state;
  }

  private pushReloadJolt(pitch: number, yaw: number, roll: number, trauma: number) {
    this.pendingJolt.pitch += pitch;
    this.pendingJolt.yaw += yaw;
    this.pendingJolt.roll += roll;
    this.pendingJolt.trauma = Math.min(1, this.pendingJolt.trauma + trauma);
    this.hasPendingJolt = true;
  }

  consumeReloadJolt(out: ReloadCameraJolt): boolean {
    if (!this.hasPendingJolt) return false;
    out.pitch = this.pendingJolt.pitch;
    out.yaw = this.pendingJolt.yaw;
    out.roll = this.pendingJolt.roll;
    out.trauma = this.pendingJolt.trauma;
    this.pendingJolt.pitch = 0;
    this.pendingJolt.yaw = 0;
    this.pendingJolt.roll = 0;
    this.pendingJolt.trauma = 0;
    this.hasPendingJolt = false;
    return true;
  }

  getReloadCameraTilt(out: { pitch: number; roll: number }): void {
    if (this.reloadT <= 0 || this.reloadDur <= 0) {
      out.pitch = 0;
      out.roll = 0;
      return;
    }
    const p = THREE.MathUtils.clamp(1 - this.reloadT / this.reloadDur, 0, 1);
    const env = Math.sin(p * Math.PI);
    if (this.current === 'futuristic') {
      // Heavy tube-fed cant left then slam right during rack
      const rackPhase = p > 0.74 ? Math.sin(((p - 0.74) / 0.26) * Math.PI) : 0;
      out.roll = -0.044 * env + 0.036 * rackPhase;
      out.pitch = -0.022 * env + 0.018 * rackPhase;
    } else if (this.current === 'pistol') {
      const rackPhase = p > 0.62 ? Math.sin(((p - 0.62) / 0.38) * Math.PI) : 0;
      out.roll = -0.038 * env + 0.028 * rackPhase;
      out.pitch = -0.018 * env + 0.014 * rackPhase;
    } else {
      out.pitch = 0;
      out.roll = 0;
    }
  }

  getSightLineY(): number {
    if (this.current === 'futuristic') {
      return this.vx9?.sightLineY ?? 0.0685;
    }
    return this.pistol?.sightLineY ?? 0.0264;
  }

  private ensureBuilt() {
    if (this.pivot) return;
    const camera = this.engine.getCamera();
    this.pivot = new THREE.Group();
    this.pivot.name = 'DemoWeaponsPivot';
    this.pivot.visible = false;

    this.hands = buildRealisticHands('medium', 4);
    this.hands.setStance('smg');
    this.hands.getLeftHandRestPose(this._canonLeftPos, this._canonLeftQuat);
    this.hands.getRightHandRestPose(this._canonRightPos, this._canonRightQuat);
    this.hands.getReloadHandQuat('magGrip', this._reloadMagQuat);
    this.hands.getReloadHandQuat('overhandPinch', this._reloadOverhandQuat);
    this.hands.getReloadHandQuat('shellFeed', this._reloadShellQuat);
    this.shortKnife = buildShortCombatKnife();
    this.shortKnife.root.visible = false;
    this.hands.leftPalmSocket.add(this.shortKnife.root);
    this.pivot.add(this.hands.root);

    this.vx9 = buildFuturisticGun(4);
    this.vx9.root.visible = false;
    this.vx9.setMuzzleFlash(0);
    this.vx9.setFlashlightOn(false);
    this.pivot.add(this.vx9.root);

    this.pistol = buildPistol(4);
    this.pistol.root.visible = false;
    this.pistol.setMuzzleFlash(0);
    this.pistol.setFlashlightOn(false);
    this.pivot.add(this.pistol.root);

    this.sword = buildTacticalSword(4);
    this.sword.root.visible = false;
    this.pivot.add(this.sword.root);

    this.torch = buildPlainFlashlight(4);
    this.torch.root.visible = false;
    this.pivot.add(this.torch.root);

    // Flashlight beam riding the lens in pivot local space (-Z forward)
    this.torchLight = new THREE.SpotLight(0xfff4de, 0, 44, 0.56, 0.65, 0.75);
    this.torchLight.castShadow = false;
    this.torchTarget = new THREE.Object3D();
    this.torchLight.target = this.torchTarget;
    this.pivot.add(this.torchLight);
    this.pivot.add(this.torchTarget);
    const cookie = createSoftFlashlightCookieTexture();
    (this.torchLight as unknown as { map: THREE.Texture }).map = cookie;

    camera.add(this.pivot);
    this.attached = true;
    this.ensureSwordFxAttached();
  }

  private ensureSwordFxAttached() {
    if (this.swordFxGroup && this.swordFxParent) return;
    const camera = this.engine.getCamera();
    const scene = this.engine.getScene?.() ?? camera.parent;
    if (!scene) return;
    if (!this.swordFxGroup) {
      const fx = new THREE.Group();
      fx.name = 'KlinokSwordFx';
      this.swordFxGroup = fx;

      this.swordClashLight = new THREE.PointLight(0xffcf78, 0, 8.0, 2);
      fx.add(this.swordClashLight);

      // Peak-velocity-only world-space blade arc ribbon (7-sample quad strip)
      const ribbonGeo = new THREE.BufferGeometry();
      ribbonGeo.setAttribute('position', new THREE.BufferAttribute(this.swordArcPositions, 3));
      const idx: number[] = [];
      for (let i = 0; i < this.swordTrailHistory.length - 1; i++) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        idx.push(a, b, c, b, d, c);
      }
      ribbonGeo.setIndex(idx);
      this.swordArcMat = new THREE.MeshBasicMaterial({
        color: 0xe6f2ff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.swordArcRibbon = new THREE.Mesh(ribbonGeo, this.swordArcMat);
      this.swordArcRibbon.frustumCulled = false;
      this.swordArcRibbon.visible = false;
      fx.add(this.swordArcRibbon);

      // Pooled additive golden steel spark streaks (48 particles, zero per-frame alloc)
      this.swordSparkGeo = new THREE.BoxGeometry(0.014, 0.014, 0.11);
      this.swordSparkMat = new THREE.MeshBasicMaterial({
        color: 0xffd27a,
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
      });
      for (let i = 0; i < 48; i++) {
        const m = new THREE.Mesh(this.swordSparkGeo, this.swordSparkMat);
        m.visible = false;
        fx.add(m);
        this.swordSparks.push({
          mesh: m,
          vel: new THREE.Vector3(),
          life: 0,
          maxLife: 0.35,
          active: false,
        });
      }
    }
    scene.add(this.swordFxGroup);
    this.swordFxParent = scene;
  }

  private spawnSwordSparks(origin: THREE.Vector3, normal: THREE.Vector3, count: number) {
    this.ensureSwordFxAttached();
    if (this.swordSparks.length === 0) return;
    const clamped = Math.min(count, this.swordSparks.length);
    for (let i = 0; i < clamped; i++) {
      const s = this.swordSparks[this.swordSparkCursor];
      this.swordSparkCursor = (this.swordSparkCursor + 1) % this.swordSparks.length;
      s.active = true;
      s.life = 0;
      s.maxLife = 0.14 + Math.random() * 0.2;
      s.mesh.visible = true;
      s.mesh.position.copy(origin);
      s.mesh.scale.set(1, 1, 0.8 + Math.random() * 1.1);
      const speed = 3.2 + Math.random() * 7.5;
      s.vel.set(
        normal.x * 2.2 + (Math.random() - 0.5) * 4.5,
        normal.y * 1.6 + 1.2 + Math.random() * 3.5,
        normal.z * 2.2 + (Math.random() - 0.5) * 4.5,
      ).normalize().multiplyScalar(speed);
      this._tmpV.copy(origin).add(s.vel);
      s.mesh.lookAt(this._tmpV);
    }
  }

  private updateSwordFx(dt: number) {
    if (this.swordClashLight) {
      if (this.swordClashLightIntensity > 0.02) {
        this.swordClashLightIntensity *= Math.exp(-10.5 * dt);
        this.swordClashLight.intensity = this.swordClashLightIntensity;
      } else {
        this.swordClashLightIntensity = 0;
        this.swordClashLight.intensity = 0;
      }
    }
    for (let i = 0; i < this.swordSparks.length; i++) {
      const s = this.swordSparks[i];
      if (!s.active) continue;
      s.life += dt;
      if (s.life >= s.maxLife) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      s.vel.y -= 14 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      if (s.mesh.position.y < 0.015 && s.vel.y < 0) {
        s.mesh.position.y = 0.015;
        s.vel.y *= -0.45;
      }
      this._tmpV.copy(s.mesh.position).add(s.vel);
      s.mesh.lookAt(this._tmpV);
      const f = 1 - s.life / s.maxLife;
      s.mesh.scale.z = 0.35 + f * 1.1;
    }
  }

  private applyHandRestPose() {
    if (!this.hands || !this.current) return;
    this.hands.getLeftHandRestPose(this._leftRestPos, this._leftRestQuat);
    this.hands.getRightHandRestPose(this._rightRestPos, this._rightRestQuat);
    this.hands.leftHandGroup.position.copy(this._leftRestPos);
    this.hands.leftHandGroup.quaternion.copy(this._leftRestQuat);
    this.hands.rightHandGroup.position.copy(this._rightRestPos);
    this.hands.rightHandGroup.quaternion.copy(this._rightRestQuat);
    this.hands.resetLeftElbowPose(0);
    this.hands.resetRightElbowPose(0);
    this.hands.setLeftHandReloadPose(0, 0);
  }

  private resetPistolParts() {
    if (this.pistol) {
      this.pistol.magazineGroup.position.set(0, 0, 0);
      this.pistol.magazineGroup.rotation.set(0, 0, 0);
      this.pistol.setSlideOffset(0);
      this.pistol.setMuzzleFlash(0);
      this.pistol.setTriggerPull(0);
    }
    if (this.vx9) {
      this.vx9.setSlideOffset(0);
      this.vx9.setPumpOffset(0);
      this.vx9.setMuzzleFlash(0);
      this.vx9.setTriggerPull(0);
      this.vx9.shellInsertMesh.visible = false;
    }
  }

  /** Equip an extra weapon (holsters the shared view). */
  equip(id: DemoExtraWeaponId) {
    this.ensureBuilt();
    const view = this.engine.getFpsWeaponView();
    if (view.isDrawn()) view.holsterImmediate();
    this.current = id;
    this.swapT = 0;
    this.swordSwing.phase = 'IDLE';
    this.swordSwing.timer = 0;
    this.swordSwing.queuedCut = null;
    this.swordSwing.hitChecked = false;
    this.swordAnchorsInit = false;
    this.swordDampInit = false;
    this.swordBladesTouching = false;
    this.reloadT = 0;
    this.pumpT = 0;
    this.pumpSoundPlayed = false;
    this.reloadPumpPlayed = false;
    this.slidePos = 0;
    this.flashTimer = 0;
    this.fireHeat = 0;
    this.resetPistolParts();
    if (this.pivot) this.pivot.visible = true;
    if (this.vx9) {
      this.vx9.root.visible = id === 'futuristic';
      if (id === 'futuristic') {
        this.vx9.updateLeds(this.vx9Ammo, VX9_MAG, false, performance.now() / 1000);
      }
    }
    if (this.pistol) {
      this.pistol.root.visible = id === 'pistol';
      if (id === 'pistol') {
        this.pistol.updateLeds?.(this.pistolAmmo, PISTOL_MAG, false, performance.now() / 1000);
      }
    }
    if (this.sword) {
      this.sword.root.visible = id === 'sword';
      this.sword.root.position.set(0, 0, 0);
      this.sword.root.rotation.set(0, 0, 0);
      this.sword.setSlashTrail(0);
      this.sword.setBloodOnBlade(this.swordBladeBlood);
    }
    if (this.torch) {
      this.torch.root.visible = id === 'flashlight';
      this.torch.setOn(id === 'flashlight' && this.flashOn);
    }
    if (this.torchLight) {
      this.torchLight.intensity = id === 'flashlight' && this.flashOn ? 18 : 0;
    }
    const stance =
      id === 'futuristic'
        ? 'shotgun'
        : id === 'pistol'
          ? 'pistol'
          : id === 'sword'
            ? 'sword'
            : id === 'flashlight'
              ? 'flashlight'
              : 'unarmed';
    this.hands?.setStance(stance);
    this.applyHandRestPose();
    this.onSwitch?.(id);
  }

  /** Holster the extra layer (a shared slot takes over). */
  holster() {
    this.current = null;
    this.reloadT = 0;
    this.pumpT = 0;
    this.swordSwing.phase = 'IDLE';
    this.swordSwing.timer = 0;
    this.swordSwing.queuedCut = null;
    this.swordAnchorsInit = false;
    this.swordDampInit = false;
    this.swordBladesTouching = false;
    if (this.swordArcRibbon) this.swordArcRibbon.visible = false;
    this.flashTimer = 0;
    this.resetPistolParts();
    if (this.pivot) this.pivot.visible = false;
    if (this.torchLight) this.torchLight.intensity = 0;
    this.firing = false;
  }

  get isEquipped(): boolean {
    return this.current !== null;
  }

  get currentId(): DemoExtraWeaponId | null {
    return this.current;
  }

  getState(): DemoWeaponsState {
    return {
      extra: this.current,
      pistolAmmo: this.pistolAmmo,
      pistolMag: PISTOL_MAG,
      vx9Ammo: this.vx9Ammo,
      vx9Mag: VX9_MAG,
      reloading: this.reloadT > 0,
      flashlightOn: this.flashOn,
      swinging: this.current === 'sword' && this.swordSwing.phase !== 'IDLE',
    };
  }

  startReload() {
    if (this.reloadT > 0 || this.smokingLower > 0.08) return;
    if (this.current === 'pistol' && this.pistolAmmo < PISTOL_MAG) {
      this.reloadDur = PISTOL_RELOAD_SEC;
      this.reloadT = PISTOL_RELOAD_SEC;
      this.reloadStageMask = 0;
      this.reloadShellCountPlayed = 0;
      this.onReloadStart?.();
      this.onSoundEvent?.('reload_start', 'pistol');
    } else if (this.current === 'futuristic' && this.vx9Ammo < VX9_MAG) {
      this.reloadDur = VX9_RELOAD_SEC;
      this.reloadT = VX9_RELOAD_SEC;
      this.reloadPumpPlayed = false;
      this.reloadStageMask = 0;
      this.reloadShellCountPlayed = 0;
      this.pumpT = 0;
      this.pumpSoundPlayed = false;
      this.onReloadStart?.();
      this.onSoundEvent?.('reload_start', 'futuristic');
    }
  }

  private fireVx9() {
    if (!this.vx9 || this.vx9Ammo <= 0) {
      if (this.vx9Ammo <= 0) {
        const now = performance.now();
        if (now - this.lastDryFireAtMs > 260) {
          this.lastDryFireAtMs = now;
          this.onSoundEvent?.('dry_fire', 'futuristic');
        }
        this.startReload();
      }
      return;
    }
    this.vx9Ammo--;
    this.fireCooldown = 1 / VX9_RATE;
    this.recoil = 1.25;
    this.triggerPull = 1;
    this.slidePos = 0.068;
    this.flashTimer = 0.088;
    this.pumpT = VX9_PUMP_SEC;
    this.pumpSoundPlayed = false;
    this.fireHeat = Math.min(1, this.fireHeat + 0.82);
    this.vx9.setSlideOffset(this.slidePos);
    this.vx9.setMuzzleFlash(1);
    this.vx9.setTriggerPull(1);
    this.onActionSound?.('futuristic');
    this.onSoundEvent?.('fire', 'futuristic');

    const camera = this.engine.getCamera();
    const origin = camera.getWorldPosition(this._tmpV);
    const fwd = camera.getWorldDirection(this._tmpV2);
    const targets = this.engine.getFpsRayTargets(origin, 42);
    const zombies = this.engine.getZombies();

    for (let p = 0; p < VX9_PELLETS; p++) {
      const a = (p / VX9_PELLETS) * Math.PI * 2;
      const spread = 0.042 * THREE.MathUtils.lerp(1.0, 0.48, this.adsBlend);
      this._tmpDir
        .copy(fwd)
        .addScaledVector(camera.matrixWorld.elements[0] ? this._tmpDir.set(1, 0, 0) : this._tmpDir, 0);
      // Simple orthonormal jitter around camera forward
      const jitterX = (Math.cos(a) * 0.7 + (Math.random() - 0.5) * 0.6) * spread;
      const jitterY = (Math.sin(a) * 0.7 + (Math.random() - 0.5) * 0.6) * spread;
      this._tmpDir.set(fwd.x + jitterX, fwd.y + jitterY, fwd.z - jitterX * 0.25).normalize();
      this._ray.set(origin, this._tmpDir);
      this._ray.far = 42;
      let bestDist = Infinity;
      let bestAgentId: string | null = null;
      for (const t of targets) {
        const hit = this._ray.ray.intersectBox(t.bounds, this._hitPoint);
        if (!hit) continue;
        const d = this._hitPoint.distanceTo(origin);
        if (d < bestDist) {
          bestDist = d;
          bestAgentId = t.kind === 'npc' ? (t.agentId ?? null) : null;
          this._bestHitPoint.copy(this._hitPoint);
        }
      }
      if (bestAgentId) {
        const dmg = Math.round(VX9_DAMAGE_PER_PELLET * this.damageMultiplier);
        if (this.engine.onHitTarget) {
          this.engine.onHitTarget(bestAgentId, dmg, origin, this._bestHitPoint);
        } else if (bestAgentId.startsWith('zombie_')) {
          zombies.applyDamage(bestAgentId, dmg, origin, this._bestHitPoint);
        }
      }
    }

    if (this.vx9Ammo === 0) this.startReload();
  }

  private firePistol() {
    if (!this.pistol || this.pistolAmmo <= 0) {
      if (this.pistolAmmo <= 0) {
        const now = performance.now();
        if (now - this.lastDryFireAtMs > 260) {
          this.lastDryFireAtMs = now;
          this.onSoundEvent?.('dry_fire', 'pistol');
        }
        this.startReload();
      }
      return;
    }
    this.pistolAmmo--;
    this.fireCooldown = 1 / PISTOL_RATE;
    this.recoil = 1;
    this.triggerPull = 1;
    this.slidePos = 0.068;
    this.flashTimer = 0.06;
    this.pistol.setSlideOffset(this.slidePos);
    this.pistol.setMuzzleFlash(1);
    this.pistol.setTriggerPull(1);
    this.onActionSound?.('pistol');
    this.onSoundEvent?.('fire', 'pistol');

    const camera = this.engine.getCamera();
    const origin = camera.getWorldPosition(this._tmpV);
    const dir = camera.getWorldDirection(this._tmpV2);
    this._ray.set(origin, dir);
    this._ray.far = 64;
    const targets = this.engine.getFpsRayTargets(origin, 64);
    let bestDist = Infinity;
    let bestAgentId: string | null = null;
    for (const t of targets) {
      const hit = this._ray.ray.intersectBox(t.bounds, this._hitPoint);
      if (!hit) continue;
      const d = this._hitPoint.distanceTo(origin);
      if (d < bestDist) {
        bestDist = d;
        bestAgentId = t.kind === 'npc' ? (t.agentId ?? null) : null;
        this._bestHitPoint.copy(this._hitPoint);
      }
    }
    if (bestAgentId) {
      const dmg = Math.round(PISTOL_DAMAGE * this.damageMultiplier);
      if (this.engine.onHitTarget) {
        this.engine.onHitTarget(bestAgentId, dmg, origin, this._bestHitPoint);
      } else if (bestAgentId.startsWith('zombie_')) {
        const zombies = this.engine.getZombies();
        zombies.applyDamage(bestAgentId, dmg, origin, this._bestHitPoint);
      }
    }
    if (this.pistolAmmo === 0) this.startReload();
  }

  private findNearestSwordTargetDist(): number {
    const camPos = this.engine.getCamera().getWorldPosition(this._tmpV);
    let bestSq = 6.25; // 2.5m default cap
    const zombies = this.engine.getZombies();
    for (let i = 0; i < zombies.agents.length; i++) {
      const ag = zombies.agents[i];
      if (!ag.alive || ag.dying) continue;
      const dx = ag.x - camPos.x;
      const dz = ag.z - camPos.z;
      const sq = dx * dx + dz * dz;
      if (sq < bestSq) bestSq = sq;
    }
    const extra = this.engine.getExtraMeleeTargets?.();
    if (extra) {
      for (let i = 0; i < extra.length; i++) {
        const et = extra[i];
        const dx = et.x - camPos.x;
        const dz = et.z - camPos.z;
        const sq = dx * dx + dz * dz;
        if (sq < bestSq) bestSq = sq;
      }
    }
    return Math.sqrt(bestSq);
  }

  private getEffectiveSwordTempoMul(): number {
    const tierSpec = getRallyTierSpec(this.swordRhythm.rallyTouches);
    const snatchBoost = this.swordRhythm.owner === 'player' ? 1.16 : 1.0;
    return tierSpec.speedMul * snatchBoost;
  }

  private triggerSwordAttack(isThrust: boolean) {
    if (this.smokingLower > 0.08 || this.inVehicleMode || this.forceHidden) return;
    const sw = this.swordSwing;
    if (sw.phase === 'STAGGERED') return;

    this._bladeTargetsScratch.length = 0;
    this.engine.getEnemyBladeTargets?.(this._bladeTargetsScratch);
    const camPos = this.engine.getCamera().getWorldPosition(this._tmpV);
    let enemyAttacking = false;
    let enemyVulnerable = false;
    for (let i = 0; i < this._bladeTargetsScratch.length; i++) {
      const bt = this._bladeTargetsScratch[i];
      const d = Math.hypot(bt.x - camPos.x, bt.z - camPos.z);
      if (d <= 3.4) {
        if (bt.engaged) enemyAttacking = true;
        if (bt.vulnerable) enemyVulnerable = true;
      }
    }

    const chosenLine: CutLine = isThrust ? 'THRUST' : this.swordSelectedLine;
    if (enemyVulnerable && this.swordRhythm.owner !== 'player') {
      this.swordRhythm.owner = 'player';
      this.swordRhythm.playerTempoTimer = 1.75;
      this.swordRhythm.snatchSurgeTimer = 0.58;
      this.swordRhythm.snatchesThisRound++;
      swordAudio.playRhythmSnatchSting();
      this.engine.onSwordFeedback?.({ kind: 'snatch' });
      this.beginSwordSwing(chosenLine, true, true, false);
      return;
    }

    if (
      sw.phase === 'ACTIVE' ||
      sw.phase === 'BIND_SLIDE' ||
      sw.phase === 'FOLLOWTHROUGH' ||
      sw.phase === 'RECOVERY' ||
      sw.phase === 'DEFLECT_OPEN'
    ) {
      const pT = sw.timer / Math.max(0.01, sw.phaseDuration);
      if (
        enemyAttacking &&
        (sw.phase === 'RECOVERY' ||
          sw.phase === 'FOLLOWTHROUGH' ||
          (sw.phase === 'DEFLECT_OPEN' && pT >= 0.3) ||
          (sw.phase === 'BIND_SLIDE' && pT >= 0.42))
      ) {
        this.beginSwordSwing(chosenLine, true, this.swordRhythm.owner === 'player', true);
      } else {
        sw.queuedCut =
          chosenLine === sw.line && !isThrust ? getNaturalFlowNextCut(sw.line) : chosenLine;
      }
      return;
    }

    if (sw.phase === 'IDLE') {
      this.beginSwordSwing(
        chosenLine,
        false,
        this.swordRhythm.owner === 'player',
        enemyAttacking,
      );
    }
  }

  private beginSwordSwing(
    line: CutLine,
    chainedFromFlow: boolean,
    snatchPowered: boolean,
    isCounterAnswer: boolean,
  ) {
    const sw = this.swordSwing;
    const spec = CUT_TIMINGS[line];
    const tempoMul = this.getEffectiveSwordTempoMul();
    sw.line = line;
    sw.phase = 'WINDUP';
    sw.timer = 0;

    const dist = this.findNearestSwordTargetDist();
    const beatPhase01 = this.swordRhythm.beatClock / Math.max(0.1, this.swordRhythm.beatPeriod);
    sw.cutVar = generateUniqueCutVariation(
      line,
      dist,
      beatPhase01,
      this.swordRhythm.rallyTouches,
      this.swordCutHistory,
    );

    const speedBoost = snatchPowered
      ? 0.66
      : isCounterAnswer
        ? 0.42
        : chainedFromFlow
          ? 0.72
          : 0.92;
    sw.phaseDuration = ((spec.windup * speedBoost) / tempoMul) * sw.cutVar.tempoSkew;
    sw.hitChecked = false;
    sw.queuedCut = null;
    sw.chainedFromFlow = chainedFromFlow;
    sw.snatchPowered = snatchPowered;
    sw.isCounterAnswer = isCounterAnswer;

    const fwd = this.engine.getCamera().getWorldDirection(this._tmpV2);
    const fl = Math.hypot(fwd.x, fwd.z);
    if (fl > 1e-4) {
      const stepSpeed = Math.min(7.4, spec.stepImpulse * (snatchPowered ? 0.95 : 0.72));
      this.engine.onSwordSwingImpulse?.(fwd.x / fl, fwd.z / fl, stepSpeed, 0.13);
    }
  }

  private updateSwordSwing(dt: number) {
    const sw = this.swordSwing;
    if (sw.phase === 'IDLE') return;

    sw.timer += dt;
    const spec = CUT_TIMINGS[sw.line];
    const tempoMul = this.getEffectiveSwordTempoMul();

    if (sw.phase === 'WINDUP') {
      if (sw.timer >= sw.phaseDuration) {
        sw.phase = 'ACTIVE';
        sw.timer = 0;
        sw.phaseDuration = spec.active / tempoMul;
        sw.hitChecked = false;

        const fwd = this.engine.getCamera().getWorldDirection(this._tmpV2);
        const fl = Math.hypot(fwd.x, fwd.z);
        if (fl > 1e-4) {
          const surge = Math.min(6.8, spec.stepImpulse * (sw.snatchPowered ? 0.85 : 0.62));
          this.engine.onSwordSwingImpulse?.(fwd.x / fl, fwd.z / fl, surge, 0.11);
        }

        const isStab = sw.line === 'THRUST';
        swordAudio.playSwordWhoosh(
          !isStab,
          (sw.line === 'LOW_CUT' ? 0.94 : 1.18) * Math.min(1.5, tempoMul),
        );
        this.engine.onSwordFeedback?.({
          kind: 'whoosh',
          heavy: !isStab,
          isStab,
        });
      }
    } else if (sw.phase === 'ACTIVE') {
      const t = sw.timer / Math.max(0.01, sw.phaseDuration);
      if (!sw.hitChecked && t >= 0.45) {
        sw.hitChecked = true;
        this.applySwordHit();
      }
      if (sw.timer >= sw.phaseDuration) {
        sw.phase = 'FOLLOWTHROUGH';
        sw.timer = 0;
        sw.phaseDuration = spec.followthrough / tempoMul;
      }
    } else if (sw.phase === 'BIND_SLIDE') {
      if (sw.timer >= sw.phaseDuration) {
        if (sw.queuedCut) {
          this.beginSwordSwing(sw.queuedCut, true, this.swordRhythm.owner === 'player', false);
          return;
        }
        sw.phase = 'RECOVERY';
        sw.timer = 0;
        sw.phaseDuration = 0.085 / tempoMul;
      }
    } else if (
      sw.phase === 'DEFLECT_OPEN' ||
      sw.phase === 'HITCH_STUMBLE' ||
      sw.phase === 'STAGGERED'
    ) {
      if (sw.timer >= sw.phaseDuration) {
        sw.phase = 'IDLE';
        sw.timer = 0;
      }
    } else if (sw.phase === 'FOLLOWTHROUGH') {
      if (sw.queuedCut && sw.timer >= sw.phaseDuration * 0.56) {
        this.beginSwordSwing(sw.queuedCut, true, this.swordRhythm.owner === 'player', false);
        return;
      }
      if (sw.timer >= sw.phaseDuration) {
        sw.phase = 'RECOVERY';
        sw.timer = 0;
        sw.phaseDuration = spec.recovery / tempoMul;
      }
    } else if (sw.phase === 'RECOVERY') {
      if (sw.queuedCut) {
        this.beginSwordSwing(sw.queuedCut, true, this.swordRhythm.owner === 'player', false);
        return;
      }
      if (sw.timer >= sw.phaseDuration) {
        sw.phase = 'IDLE';
        sw.timer = 0;
      }
    }
  }

  private resolveSwordBladeClash(
    targetId: string,
    contactPoint: THREE.Vector3,
    sPlayer: number,
    tEnemy: number,
    relSpeed: number,
    enemyVulnerable: boolean,
  ) {
    const sw = this.swordSwing;
    const force01 = THREE.MathUtils.clamp(relSpeed / 13.5, 0.48, 1.0);
    this.swordClashVariant = (this.swordClashVariant + 1) % 5;

    let kind: BladeContactKind;
    if (enemyVulnerable && (sw.phase === 'ACTIVE' || sw.phase === 'WINDUP')) {
      kind = 'BEAT_ASIDE';
    } else if (this.swordClashVariant === 4) {
      kind = 'DEFLECT';
    } else {
      kind = 'BIND_SLIDE';
    }

    this.swordRhythm.rallyTouches++;
    if (this.swordRhythm.rallyTouches > 1) {
      this.swordRhythm.reTouchCount++;
    }
    const tierSpec = getRallyTierSpec(this.swordRhythm.rallyTouches);
    this.swordRhythm.beatPeriod = tierSpec.beatPeriodSec;

    this.ensureSwordFxAttached();
    if (this.swordClashLight) {
      this.swordClashLight.position.copy(contactPoint);
      this.swordClashLightIntensity = kind === 'BEAT_ASIDE' ? 8.2 : 5.4 + force01 * 3.0;
    }
    const fwd = this.engine.getCamera().getWorldDirection(this._tmpV2);
    this._sparkNormal.set(-fwd.x * 0.25, 0.72, -fwd.z * 0.25).normalize();
    this.spawnSwordSparks(
      contactPoint,
      this._sparkNormal,
      kind === 'BEAT_ASIDE' ? 54 : Math.round(30 + force01 * 24),
    );

    this.swordContactShock01 = Math.min(1, 0.68 + force01 * 0.32);
    this.swordReSeatTimer = 0.24;
    swordAudio.playSteelClash(force01, (sPlayer + tEnemy) * 0.5, kind === 'BEAT_ASIDE');
    if (kind === 'BIND_SLIDE') {
      swordAudio.playSteelBindSlide(force01);
    }

    sw.hitChecked = true;
    const side = sw.line === 'HIGH_BACKHAND' ? -1 : 1;
    sw.contactSide = side;

    if (kind === 'BEAT_ASIDE') {
      this.swordRhythm.owner = 'player';
      this.swordRhythm.playerTempoTimer = 1.65;
      this.swordRhythm.snatchSurgeTimer = 0.56;
      this.swordRhythm.snatchesThisRound++;
      sw.phase = 'DEFLECT_OPEN';
      sw.timer = 0;
      sw.phaseDuration = 0.15;
      swordAudio.playRhythmSnatchSting();
      this.engine.onSwordFeedback?.({
        kind: 'snatch',
        force01,
        hitPoint: contactPoint,
        targetId,
      });
    } else if (kind === 'BIND_SLIDE') {
      this.swordBindTension01 = 1.0;
      sw.phase = 'BIND_SLIDE';
      sw.timer = 0;
      sw.phaseDuration =
        this.swordClashVariant === 1 ? 0.22 : this.swordClashVariant === 3 ? 0.19 : 0.2;
      this.engine.onSwordFeedback?.({
        kind: 'bind',
        force01,
        rollDir: side,
        hitPoint: contactPoint,
        targetId,
      });
    } else {
      sw.phase = 'DEFLECT_OPEN';
      sw.timer = 0;
      sw.phaseDuration = 0.15;
      this.engine.onSwordFeedback?.({
        kind: 'clash',
        force01,
        rollDir: -side,
        hitPoint: contactPoint,
        targetId,
      });
    }

    this.engine.onEnemyBladeClash?.(targetId, kind, contactPoint, force01);
  }

  private updateSwordBladeCollision(dt: number) {
    if (!this.sword) return;
    this.sword.guardAnchor.getWorldPosition(this.currSwordGuardWorld);
    this.sword.tipAnchor.getWorldPosition(this.currSwordTipWorld);

    if (!this.swordAnchorsInit) {
      this.prevSwordGuardWorld.copy(this.currSwordGuardWorld);
      this.prevSwordTipWorld.copy(this.currSwordTipWorld);
      this.swordAnchorsInit = true;
      return;
    }

    if (!this.engine.getEnemyBladeTargets) {
      this.swordBladesTouching = false;
      return;
    }

    this._bladeTargetsScratch.length = 0;
    this.engine.getEnemyBladeTargets(this._bladeTargetsScratch);
    if (this._bladeTargetsScratch.length === 0) {
      this.swordBladesTouching = false;
      return;
    }

    let bestDist = 999;
    let bestS = 0.5;
    let bestT = 0.5;
    let bestTarget: EnemyBladeTarget | null = null;

    for (let i = 0; i < this._bladeTargetsScratch.length; i++) {
      const bt = this._bladeTargetsScratch[i];
      for (let step = 1; step <= 4; step++) {
        const u = step * 0.25;
        this._subPG.lerpVectors(this.prevSwordGuardWorld, this.currSwordGuardWorld, u);
        this._subPT.lerpVectors(this.prevSwordTipWorld, this.currSwordTipWorld, u);
        this._subBG.lerpVectors(bt.prevGuard, bt.currGuard, u);
        this._subBT.lerpVectors(bt.prevTip, bt.currTip, u);
        closestSegmentSegment(
          this._subPG,
          this._subPT,
          this._subBG,
          this._subBT,
          this._tmpOffset,
          this._segRes,
        );
        if (this._segRes.dist < bestDist) {
          bestDist = this._segRes.dist;
          bestS = this._segRes.s;
          bestT = this._segRes.t;
          bestTarget = bt;
          this._contactPt.copy(this._tmpOffset);
        }
      }
    }

    if (!bestTarget) {
      this.swordBladesTouching = false;
      return;
    }

    if (this.swordBladesTouching) {
      if (bestDist > BLADE_PART_HYSTERESIS) {
        this.swordBladesTouching = false;
        this.swordBindSparkTimer = 0;
      } else {
        this.swordBindSparkTimer += dt;
        this.swordBindTension01 = Math.min(1, this.swordBindTension01 + dt * 5.2);
        this.ensureSwordFxAttached();
        if (this.swordClashLight) {
          this.swordClashLight.position.copy(this._contactPt);
          this.swordClashLightIntensity = Math.max(
            this.swordClashLightIntensity,
            3.2 + Math.random() * 1.1,
          );
        }
        if (this.swordBindSparkTimer >= 0.025) {
          this.swordBindSparkTimer = 0;
          this._sparkNormal
            .set((Math.random() - 0.5) * 0.6, 0.75, (Math.random() - 0.5) * 0.6)
            .normalize();
          this.spawnSwordSparks(this._contactPt, this._sparkNormal, 8);
        }
      }
      return;
    }

    if (bestDist <= BLADE_TOUCH_THRESHOLD) {
      const sw = this.swordSwing;
      const playerEngaged =
        sw.phase === 'ACTIVE' || sw.phase === 'WINDUP' || sw.phase === 'BIND_SLIDE';
      if ((playerEngaged && bestTarget.engaged) || (playerEngaged && bestTarget.vulnerable)) {
        this.swordBladesTouching = true;
        this.swordBindSparkTimer = 0;
        const invDt = 1 / Math.max(0.004, dt);
        const pPrev = this._tmpV.lerpVectors(
          this.prevSwordGuardWorld,
          this.prevSwordTipWorld,
          bestS,
        );
        const pCurr = this._tmpV2.lerpVectors(
          this.currSwordGuardWorld,
          this.currSwordTipWorld,
          bestS,
        );
        const relSpeed = pCurr.distanceTo(pPrev) * invDt;
        this.resolveSwordBladeClash(
          bestTarget.agentId,
          this._contactPt,
          bestS,
          bestT,
          Math.max(relSpeed, 6.2),
          bestTarget.vulnerable,
        );
      }
    }
  }

  private applySwordHit() {
    const camera = this.engine.getCamera();
    const camPos = camera.getWorldPosition(this._tmpV);
    const fwd = camera.getWorldDirection(this._tmpV2);
    const zombies = this.engine.getZombies();
    const sw = this.swordSwing;
    const spec = CUT_TIMINGS[sw.line];
    const isStab = sw.line === 'THRUST';
    const snatchMul = sw.snatchPowered || this.swordRhythm.owner === 'player' ? 1.38 : 1.0;
    const dmg = Math.round(spec.playerDamage * snatchMul * this.damageMultiplier);
    const reach = spec.reach;

    let landed = false;
    let killedAny = false;
    let bestHitX = camPos.x + fwd.x * 1.4;
    let bestHitY = camPos.y - 0.15;
    let bestHitZ = camPos.z + fwd.z * 1.4;
    let hitTargetId: string | undefined;

    const applyHit = (id: string, hx: number, hy: number, hz: number) => {
      this._hitPtScratch.set(hx, hy, hz);
      if (this.engine.onHitTarget) {
        this.engine.onHitTarget(id, dmg, camPos, this._hitPtScratch);
      } else if (id.startsWith('zombie_')) {
        zombies.applyDamage(id, dmg, camPos, this._hitPtScratch);
      }
      bestHitX = hx;
      bestHitY = hy;
      bestHitZ = hz;
      hitTargetId = id;
    };

    for (const ag of zombies.agents) {
      if (!ag.alive || ag.dying) continue;
      const dx = ag.x - camPos.x;
      const dz = ag.z - camPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > reach || dist < 0.001) continue;
      const dot = (dx / dist) * fwd.x + (dz / dist) * fwd.z;
      if (dot < 0.3) continue;
      const willKill = ag.hp - dmg <= 0;
      const cutY =
        sw.line === 'LOW_CUT'
          ? ag.y + 0.92
          : sw.line === 'THRUST'
            ? ag.y + 1.24
            : ag.y + 1.42;
      applyHit(`zombie_${ag.id}`, ag.x, cutY, ag.z);
      landed = true;
      if (willKill) killedAny = true;
    }

    const extraTargets = this.engine.getExtraMeleeTargets?.();
    if (extraTargets) {
      for (let i = 0; i < extraTargets.length; i++) {
        const et = extraTargets[i];
        const dx = et.x - camPos.x;
        const dz = et.z - camPos.z;
        const dist = Math.hypot(dx, dz);
        if (dist > reach + 0.55 || dist < 0.001) continue;
        const dot = (dx / dist) * fwd.x + (dz / dist) * fwd.z;
        if (dot < 0.25) continue;
        applyHit(et.agentId, et.x, camPos.y - 0.12, et.z);
        landed = true;
      }
    }

    if (landed) {
      this.swordRhythm.rallyTouches = 0;
      this.swordBladeBlood = Math.min(0.85, this.swordBladeBlood + (isStab ? 0.34 : 0.42));
      this.sword?.setBloodOnBlade(this.swordBladeBlood);
      const dismember = killedAny || Math.random() < spec.dismemberChance;
      swordAudio.playFleshCut(dismember, isStab);
      this._hitPtScratch.set(bestHitX, bestHitY, bestHitZ);
      this.engine.onSwordFeedback?.({
        kind: 'flesh',
        isStab,
        dismember,
        hitPoint: this._hitPtScratch,
        targetId: hitTargetId,
        killed: killedAny,
      });
    }
  }

  private toggleFlashlight() {
    if (this.smokingLower > 0.08) return;
    this.flashOn = !this.flashOn;
    this.flashThumbPress = 1;
    this.torch?.setOn(this.flashOn);
    this.torch?.setSwitchPress(1);
    if (this.torchLight) this.torchLight.intensity = this.flashOn ? 18 : 0;
    this.onActionSound?.('flashlight');
    this.onSoundEvent?.(this.flashOn ? 'flashlight_on' : 'flashlight_off', 'flashlight');
  }

  update(dt: number, elapsed: number, walkSpeedKmh: number) {
    if (this.disposed || !this.current || !this.pivot) return;

    if (this.forceHidden) {
      this.pivot.visible = false;
      if (this.vx9) this.vx9.root.visible = false;
      if (this.pistol) this.pistol.root.visible = false;
      if (this.sword) this.sword.root.visible = false;
      if (this.torch) this.torch.root.visible = false;
      if (this.torchLight) this.torchLight.intensity = 0;
      this.firing = false;
      return;
    }

    const allowInCarHands =
      this.vehicleAnimMode === 'sniff' && this.vehicleAnimProgress > 0.01;
    if (this.inVehicleMode) {
      this.pivot.visible = allowInCarHands;
      if (this.vx9) this.vx9.root.visible = false;
      if (this.pistol) this.pistol.root.visible = false;
      if (this.sword) this.sword.root.visible = false;
      if (this.torch) this.torch.root.visible = false;
      if (this.torchLight) this.torchLight.intensity = 0;
      if (!allowInCarHands) return;
    } else {
      this.pivot.visible = true;
      if (this.vx9) this.vx9.root.visible = this.current === 'futuristic';
      if (this.pistol) this.pistol.root.visible = this.current === 'pistol';
      if (this.sword) this.sword.root.visible = this.current === 'sword';
      if (this.torch) this.torch.root.visible = this.current === 'flashlight';
      if (this.torchLight) {
        this.torchLight.intensity = this.current === 'flashlight' && this.flashOn ? 18 : 0;
      }
    }

    const pads = typeof navigator !== 'undefined' ? navigator.getGamepads?.() : null;
    let pad: Gamepad | null = null;
    if (pads) {
      for (const p of pads) {
        if (p && p.connected) {
          pad = p;
          break;
        }
      }
    }
    const rtDown = pad ? (pad.buttons[7]?.value ?? 0) > 0.35 : false;
    // X (button 2) reloads; RB (button 5) is reserved exclusively for smoking cigarettes
    const xReloadDown =
      this.enabled && !this.suppressReload && pad ? (pad.buttons[2]?.pressed ?? false) : false;
    if (xReloadDown && !this.padReloadWas) this.startReload();
    this.padReloadWas = xReloadDown;

    if (this.enabled && this.smokingLower <= 0.08) {
      if (this.current === 'futuristic') {
        this.fireCooldown -= dt;
        if ((this.firing || rtDown) && this.fireCooldown <= 0 && this.reloadT <= 0 && this.pumpT <= 0) {
          this.fireVx9();
        }
      } else if (this.current === 'pistol') {
        this.fireCooldown -= dt;
        if ((this.firing || rtDown) && this.fireCooldown <= 0 && this.reloadT <= 0) {
          this.firePistol();
        }
      } else if (this.current === 'sword') {
        if ((this.firing || rtDown) && !this.padTriggerWas) this.triggerSwordAttack(false);
      } else if (this.current === 'flashlight') {
        if ((this.firing || rtDown) && !this.padTriggerWas) this.toggleFlashlight();
      }
    }
    this.padTriggerWas = rtDown || this.firing;

    this.swapT = Math.min(1, this.swapT + dt / 0.22);
    const drawEase = 1 - Math.pow(1 - this.swapT, 3);
    const isUnarmed = this.current === 'unarmed';
    const adsSmooth = isUnarmed ? 0 : this.adsBlend * this.adsBlend * (3 - 2 * this.adsBlend);
    const swayMult = THREE.MathUtils.lerp(1.0, 0.24, adsSmooth);
    const speedNorm = Math.min(1, Math.abs(walkSpeedKmh) / 20);
    const bobT = elapsed * (4.4 + speedNorm * 3.8);
    const bobX = Math.sin(bobT) * 0.0042 * (0.35 + speedNorm) * swayMult;
    const bobY = -Math.abs(Math.cos(bobT)) * 0.0036 * (0.35 + speedNorm) * swayMult;
    const breathY = Math.sin(elapsed * 1.8) * 0.0024 * (1 - adsSmooth * 0.72);

    this.recoil = THREE.MathUtils.damp(this.recoil, 0, this.current === 'futuristic' ? 9.5 : 13.0, dt);
    this.triggerPull = Math.max(0, this.triggerPull - dt * 6.5);
    this.fireHeat = Math.max(0, this.fireHeat - dt * 0.55);
    if (this.flashTimer > 0) this.flashTimer = Math.max(0, this.flashTimer - dt);
    if (this.pumpT > 0) this.pumpT = Math.max(0, this.pumpT - dt);
    if (this.flashThumbPress > 0) {
      this.flashThumbPress = Math.max(0, this.flashThumbPress - dt * 5.0);
      this.torch?.setSwitchPress(this.flashThumbPress);
      this.hands?.setFlashlightThumbPress(this.flashThumbPress);
    }

    if (this.reloadT <= 0) {
      this.slidePos = THREE.MathUtils.damp(this.slidePos, 0, 26, dt);
    }

    this.swordContactShock01 = Math.max(0, this.swordContactShock01 - dt * 4.5);
    this.swordBindTension01 = Math.max(0, this.swordBindTension01 - dt * 3.2);
    this.swordRhythmPulse01 = Math.max(0, this.swordRhythmPulse01 - dt * 3.8);
    this.swordReSeatTimer = Math.max(0, this.swordReSeatTimer - dt);
    this.swordBladeBlood = Math.max(0, this.swordBladeBlood - dt * 0.025);
    this.swordRhythm.beatClock += dt;
    if (this.swordRhythm.beatClock >= this.swordRhythm.beatPeriod) {
      this.swordRhythm.beatClock -= this.swordRhythm.beatPeriod;
      this.swordRhythmPulse01 = 1.0;
    }
    if (this.swordRhythm.snatchSurgeTimer > 0) {
      this.swordRhythm.snatchSurgeTimer = Math.max(0, this.swordRhythm.snatchSurgeTimer - dt);
    }
    if (this.swordRhythm.owner === 'player') {
      this.swordRhythm.playerTempoTimer -= dt;
      if (this.swordRhythm.playerTempoTimer <= 0) {
        this.swordRhythm.owner = 'neutral';
      }
    }
    this.updateSwordFx(dt);

    // -----------------------------------------------------------------------
    // VX-9 FUTURISTIC SHOTGUN PUMP + SHELL RELOAD + HEAT + LEDs
    // -----------------------------------------------------------------------
    let reloadPosX = 0;
    let reloadPosY = 0;
    let reloadRotX = 0;
    let reloadRotZ = 0;
    let pumpStroke = 0;
    let pumpTilt = 0;

    if (this.current === 'futuristic' && this.vx9 && this.hands) {
      const isReloading = this.reloadT > 0;
      if (!isReloading && this.pumpT > 0) {
        const u = 1 - this.pumpT / VX9_PUMP_SEC;
        if (u > 0.14 && u < 0.54) {
          if (!this.pumpSoundPlayed) {
            this.pumpSoundPlayed = true;
            this.onSoundEvent?.('pump', 'futuristic');
          }
          pumpStroke = Math.sin(((u - 0.14) / 0.4) * Math.PI);
          pumpTilt = pumpStroke;
        }
        this.vx9.setPumpOffset(pumpStroke);
        this.hands.leftHandGroup.position
          .copy(this._leftRestPos)
          .add(this._tmpOffset.set(0, 0, pumpStroke * 0.095));
        this.hands.leftHandGroup.quaternion.copy(this._leftRestQuat);
      } else if (isReloading) {
        this.reloadT -= dt;
        const p = THREE.MathUtils.clamp(1 - Math.max(0, this.reloadT) / this.reloadDur, 0, 1);
        const bell = Math.sin(p * Math.PI);
        if (p < 0.74) {
          const feedPhase = p / 0.74;
          const shellCount = 3;
          const shellIdx = Math.min(shellCount - 1, Math.floor(feedPhase * shellCount));
          const shellCycle = (feedPhase * shellCount) % 1;
          const feedPush = shellCycle < 0.42
            ? Math.pow(shellCycle / 0.42, 0.55)
            : Math.pow(1 - (shellCycle - 0.42) / 0.58, 1.8);
          const cant = Math.min(1, feedPhase * 6.5) * Math.min(1, (1 - feedPhase) * 7.5);
          const impactKick = shellCycle > 0.38 && shellCycle < 0.68
            ? Math.sin(((shellCycle - 0.38) / 0.30) * Math.PI)
            : 0;
          if (shellIdx + 1 > this.reloadShellCountPlayed && shellCycle > 0.36) {
            this.reloadShellCountPlayed = shellIdx + 1;
            arenaAudio.play('shell_stab');
            this.pushReloadJolt(-0.011, 0.008, -1.1, 0.08);
          }

          reloadPosX = -0.036 * cant + impactKick * 0.008;
          reloadPosY = -0.042 * cant + impactKick * 0.024;
          reloadRotX = 0.30 * cant + impactKick * 0.095;
          reloadRotZ = -0.66 * cant - impactKick * 0.085;
          this.vx9.shellInsertMesh.visible = shellCycle > 0.04 && shellCycle < 0.88;
          this.vx9.shellInsertMesh.position.set(0, -0.105 + feedPush * 0.082, -0.075);
          this.hands.leftHandGroup.position
            .copy(this._leftRestPos)
            .add(this._tmpOffset.set(0.022 * cant, -0.082 * cant + feedPush * 0.076, 0.142 * cant));
          this.hands.leftHandGroup.quaternion
            .copy(this._leftRestQuat)
            .slerp(this._reloadShellQuat, cant);
          this.hands.setLeftHandReloadPose(0.68 * (1 - feedPush * 0.45), 0);
          this.vx9.setPumpOffset(0);
        } else {
          if (!this.reloadPumpPlayed) {
            this.reloadPumpPlayed = true;
            this.onSoundEvent?.('pump', 'futuristic');
            arenaAudio.play('bolt_slam');
            this.pushReloadJolt(0.028, -0.014, 1.9, 0.22);
          }
          this.vx9.shellInsertMesh.visible = false;
          const rackP = (p - 0.74) / 0.26;
          pumpStroke = rackP < 0.45 ? Math.pow(rackP / 0.45, 0.6) : 1 - Math.pow((rackP - 0.45) / 0.55, 2.2);
          pumpTilt = pumpStroke * 1.18;
          const slamShudder = rackP > 0.72 ? Math.sin((rackP - 0.72) * 95) * (1 - rackP) * 0.06 : 0;
          reloadPosY = -0.026 * bell - pumpStroke * 0.018;
          reloadRotX = -0.095 * pumpStroke + slamShudder;
          reloadRotZ = -0.24 * pumpStroke + slamShudder * 1.4;
          this.vx9.setPumpOffset(pumpStroke);
          this.hands.leftHandGroup.position
            .copy(this._leftRestPos)
            .add(this._tmpOffset.set(0, 0, pumpStroke * 0.108));
          this.hands.leftHandGroup.quaternion.copy(this._leftRestQuat);
          this.hands.setLeftHandReloadPose(0.18, pumpStroke);
        }

        if (this.reloadT <= 0) {
          this.reloadT = 0;
          this.vx9Ammo = VX9_MAG;
          this.vx9.shellInsertMesh.visible = false;
          this.vx9.setPumpOffset(0);
          this.hands.leftHandGroup.position.copy(this._leftRestPos);
          this.hands.leftHandGroup.quaternion.copy(this._leftRestQuat);
          this.hands.setLeftHandReloadPose(0, 0);
          this.onSoundEvent?.('reload_end', 'futuristic');
        }
      } else {
        this.vx9.setPumpOffset(0);
        this.vx9.shellInsertMesh.visible = false;
        this.hands.setLeftHandReloadPose(0, 0);
      }

      this.vx9.setSlideOffset(this.slidePos);
      this.vx9.setTriggerPull(this.triggerPull);
      this.vx9.setFireGlow(this.fireHeat);
      this.vx9.setMuzzleFlash(this.flashTimer > 0 ? Math.min(1, this.flashTimer / 0.088) : 0);
      this.vx9.updateLeds(this.vx9Ammo, VX9_MAG, this.reloadT > 0, elapsed);
    }

    // -----------------------------------------------------------------------
    // PISTOL VIOLENT GRIT RELOAD + TRITIUM / 4-LED BACKPLATE ANIMATION
    // -----------------------------------------------------------------------
    if (this.current === 'pistol' && this.pistol && this.hands) {
      const isReloading = this.reloadT > 0;
      if (isReloading) {
        this.reloadT -= dt;
        const p = THREE.MathUtils.clamp(1 - Math.max(0, this.reloadT) / PISTOL_RELOAD_SEC, 0, 1);
        const bell = Math.sin(p * Math.PI);
        reloadPosY = -bell * 0.048;
        reloadRotX = bell * 0.30;
        reloadRotZ = -bell * 0.62;

        if (p < 0.25) {
          const t = p / 0.25;
          if ((this.reloadStageMask & 1) === 0 && t > 0.16) {
            this.reloadStageMask |= 1;
            arenaAudio.play('mag_rip');
            this.pushReloadJolt(-0.015, 0.014, -1.6, 0.12);
          }
          const snap = Math.pow(t, 0.68);
          const whip = Math.sin(t * Math.PI);
          this.pistol.magazineGroup.position.set(0, -0.18 * snap, 0.062 * snap);
          reloadRotZ -= whip * 0.22;
          this.hands.leftHandGroup.position
            .copy(this._leftRestPos)
            .add(this._tmpOffset.set(-0.022, -0.115 * snap, 0.042));
          this.hands.leftHandGroup.quaternion
            .copy(this._leftRestQuat)
            .slerp(this._reloadMagQuat, Math.min(1, t * 2.8));
          this.hands.setLeftHandReloadPose(Math.min(1, t * 1.6), 0);
          this.slidePos = 0.062;
        } else if (p < 0.62) {
          const t = (p - 0.25) / 0.37;
          const ease = 1 - Math.pow(1 - t, 3.8);
          if ((this.reloadStageMask & 2) === 0 && t > 0.74) {
            this.reloadStageMask |= 2;
            arenaAudio.play('mag_slam');
            this.pushReloadJolt(0.024, -0.010, 1.8, 0.18);
          }
          const slap = t > 0.74 ? Math.sin(((t - 0.74) / 0.26) * Math.PI) : 0;
          const shake = t > 0.78 ? Math.sin((t - 0.78) * 110) * (1 - t) * 0.06 : 0;
          this.pistol.magazineGroup.position.set(0, -0.18 * (1 - ease), 0.062 * (1 - ease));
          reloadPosY += slap * 0.026;
          reloadRotX += slap * 0.085 + shake;
          reloadRotZ += slap * 0.14 + shake;
          this.hands.leftHandGroup.position
            .copy(this._leftRestPos)
            .add(this._tmpOffset.set(-0.022, -0.115 * (1 - ease) + slap * 0.018, 0.042));
          this.hands.leftHandGroup.quaternion
            .copy(this._leftRestQuat)
            .slerp(this._reloadMagQuat, 1 - Math.max(0, (t - 0.78) * 4.5));
          this.hands.setLeftHandReloadPose(0.9 * (1 - ease * 0.4), 0);
          this.slidePos = 0.062;
        } else {
          this.pistol.magazineGroup.position.set(0, 0, 0);
          const rt = (p - 0.62) / 0.38;
          if ((this.reloadStageMask & 4) === 0 && rt > 0.14) {
            this.reloadStageMask |= 4;
            arenaAudio.play('bolt_slam');
            this.pushReloadJolt(0.022, 0.016, -2.0, 0.18);
          }
          const rack = rt < 0.44 ? Math.pow(rt / 0.44, 0.58) : 1 - Math.pow((rt - 0.44) / 0.56, 2.5);
          this.slidePos = rack * 0.076;
          reloadRotX -= 0.075 * rack;
          reloadRotZ -= 0.16 * rack;
          this.hands.leftHandGroup.position
            .copy(this._leftRestPos)
            // RELOAD ARM FIX (Nov 30, 2026): slide-rack peak halved and
            // tucked — the support arm stays low under the slide instead of
            // rising into the lens with its cut end showing.
            .add(this._tmpOffset.set(0.0, 0.026 * rack, 0.048 * rack));
          this.hands.leftHandGroup.quaternion
            .copy(this._leftRestQuat)
            .slerp(this._reloadOverhandQuat, rack);
          this.hands.setLeftHandReloadPose(0.28, rack);
        }

        if (this.reloadT <= 0) {
          this.reloadT = 0;
          this.pistolAmmo = PISTOL_MAG;
          this.slidePos = 0;
          this.pistol.magazineGroup.position.set(0, 0, 0);
          this.hands.leftHandGroup.position.copy(this._leftRestPos);
          this.hands.leftHandGroup.quaternion.copy(this._leftRestQuat);
          this.hands.setLeftHandReloadPose(0, 0);
          this.onSoundEvent?.('reload_end', 'pistol');
        }
      }

      this.pistol.setSlideOffset(this.slidePos);
      this.pistol.setTriggerPull(this.triggerPull);
      this.pistol.setMuzzleFlash(this.flashTimer > 0 ? Math.min(1, this.flashTimer / 0.06) : 0);
      this.pistol.updateLeds?.(this.pistolAmmo, PISTOL_MAG, this.reloadT > 0, elapsed);
    }

    // -----------------------------------------------------------------------
    // SWORD FENCING KINEMATICS (imported from klinok)
    // -----------------------------------------------------------------------
    let swordPosX = 0;
    let swordPosY = 0;
    let swordPosZ = 0;
    let swordRotX = 0;
    let swordRotY = 0;
    let swordRotZ = 0;

    if (this.sword && this.current === 'sword') {
      this.updateSwordSwing(dt);
      const adsSmoothSword = this.adsBlend * this.adsBlend * (3 - 2 * this.adsBlend);
      evaluateSwordViewmodelKinematics(
        this.swordSwing,
        this.swordSelectedLine,
        this.swordRhythm,
        this.swordClashVariant,
        elapsed,
        this.swordRhythmPulse01,
        adsSmoothSword,
        this.swordVm,
      );
      const sw = this.swordSwing;
      const tierSpec = getRallyTierSpec(this.swordRhythm.rallyTouches);
      const isSwift =
        sw.phase === 'ACTIVE' || sw.phase === 'BIND_SLIDE' || sw.phase === 'DEFLECT_OPEN';
      const dampRate = (isSwift ? 56 : 44) + (tierSpec.tier - 1) * 11;
      const k = this.swordDampInit ? 1 - Math.exp(-dampRate * dt) : 1;
      this.swordDampInit = true;
      const sm = this.swordSmoothed;
      sm.shX = THREE.MathUtils.lerp(sm.shX, this.swordVm.shX, k);
      sm.shY = THREE.MathUtils.lerp(sm.shY, this.swordVm.shY, k);
      sm.shZ = THREE.MathUtils.lerp(sm.shZ, this.swordVm.shZ, k);
      sm.shRotX = THREE.MathUtils.lerp(sm.shRotX, this.swordVm.shRotX, k);
      sm.shRotY = THREE.MathUtils.lerp(sm.shRotY, this.swordVm.shRotY, k);
      sm.shRotZ = THREE.MathUtils.lerp(sm.shRotZ, this.swordVm.shRotZ, k);
      sm.wpRotX = THREE.MathUtils.lerp(sm.wpRotX, this.swordVm.wpRotX, k);
      sm.wpRotY = THREE.MathUtils.lerp(sm.wpRotY, this.swordVm.wpRotY, k);
      sm.wpRotZ = THREE.MathUtils.lerp(sm.wpRotZ, this.swordVm.wpRotZ, k);
      sm.peakSpeed01 = this.swordVm.peakSpeed01;
      sm.phaseT = this.swordVm.phaseT;

      const baseX = THREE.MathUtils.lerp(HIP_POS.sword.x, 0, adsSmoothSword);
      const baseY = THREE.MathUtils.lerp(HIP_POS.sword.y, -0.185, adsSmoothSword);
      const baseZ = THREE.MathUtils.lerp(HIP_POS.sword.z, -0.24, adsSmoothSword);
      swordPosX = sm.shX - baseX;
      swordPosY = sm.shY - baseY;
      swordPosZ = sm.shZ - baseZ;
      swordRotX = sm.shRotX + sm.wpRotX * 0.42;
      swordRotY = sm.shRotY + sm.wpRotY * 0.42;
      swordRotZ = sm.shRotZ + sm.wpRotZ * 0.52;
      this.sword.setBloodOnBlade(this.swordBladeBlood);
    } else if (this.swordArcRibbon) {
      this.swordArcRibbon.visible = false;
    }

    // -----------------------------------------------------------------------
    // PIVOT POSITION & ROTATION (PER-LOADOUT PARKOUR ANIMATION SET)
    // -----------------------------------------------------------------------
    const pk = this.parkour;
    const loadoutSet = LOADOUT_PARKOUR_SETS[this.current];
    const isVx9 = this.current === 'futuristic';
    const isPistol = this.current === 'pistol';
    const isSword = this.current === 'sword';
    const isFlashlight = this.current === 'flashlight';
    const wallParkourBlend = Math.max(pk.wallRunBlend, pk.wallSlideBlend);
    const climbBlend = pk.wallContactWindowActive
      ? 0
      : Math.max(pk.ledgeBlend, pk.armClimbBlend);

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
      this._parkourPose,
    );

    const hip = HIP_POS[this.current];
    const adsX = 0;
    const adsY = isSword
      ? -0.185
      : isFlashlight
        ? -0.055
        : isVx9
          ? -(this.vx9?.sightLineY ?? 0.0685)
          : isPistol
            ? -(this.pistol?.sightLineY ?? 0.0264)
            : hip.y;
    const adsZ = isVx9 ? -0.25 : isPistol ? -0.22 : -0.24;

    const holsterDrop = (1 - drawEase) * 0.16 + this.smokingLower * 0.34;
    const recoilDamp = THREE.MathUtils.lerp(1.0, 0.58, adsSmooth);
    const swordGuardRoll = 0;

    // Per-loadout jump / airborne & landing inertia
    const weightLag = loadoutSet.weightLag;
    const velNorm = THREE.MathUtils.clamp(pk.verticalVel / 10.5, -1, 1);
    const airMask = pk.airBlend * (1 - adsSmooth * 0.72);
    const jumpPosY =
      (-velNorm * 0.024 * weightLag - pk.landPulse * 0.038 * weightLag) * (1 - adsSmooth * 0.7);
    const jumpPosZ = -Math.max(0, velNorm) * 0.016 * airMask;
    const jumpRotX = isFlashlight
      ? (-0.16 * airMask + velNorm * 0.10 * airMask - pk.landPulse * 0.09)
      : (velNorm * 0.14 * airMask - pk.landPulse * 0.11 * (1 - adsSmooth * 0.65));
    const jumpRotZ = isSword
      ? 0.24 * airMask
      : isPistol
        ? 0.15 * airMask
        : isVx9
          ? -0.10 * airMask
          : 0.06 * airMask;

    // Wall-run / wall-slide lateral posture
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

    // Unarmed climb keeps camera-frame pivot steady so both world-locked climbing hands stay aligned
    const unarmedClimbSuppression = isUnarmed ? 1 - Math.min(1, climbBlend) : 1;
    const vMode =
      this.vehicleAnimMode !== 'none'
        ? this.vehicleAnimMode
        : this.hijackPull > 0.02
          ? 'usurp'
          : 'none';
    const vProg = this.vehicleAnimMode !== 'none' ? this.vehicleAnimProgress : this.hijackPull;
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
          : hp * -0.36;

    const isMeleeActive = this.meleeAnimMode !== 'none' && this.meleeAnimProgress > 0.001;
    const isKnifeMode =
      isMeleeActive &&
      (this.meleeAnimMode === 'knife_chest' ||
        this.meleeAnimMode === 'knife_overhead' ||
        this.meleeAnimMode === 'knife_underhand' ||
        this.meleeAnimMode === 'knife_slash');

    let meleePosX = 0;
    let meleePosY = 0;
    let meleePosZ = 0;
    let meleeRotX = 0;
    let meleeRotY = 0;
    let meleeRotZ = 0;
    let meleeDrive = 0;
    if (isMeleeActive) {
      const u = this.meleeAnimProgress;
      const snap =
        u < 0.44
          ? Math.sin((u / 0.44) * Math.PI * 0.5)
          : Math.cos(((u - 0.44) / 0.56) * Math.PI * 0.5);
      meleeDrive = snap * snap * (3 - 2 * snap);
      const wind = u < 0.18 ? Math.sin((u / 0.18) * Math.PI) : 0;

      if (this.meleeAnimMode === 'pistol_whip') {
        // STRICTLY ONE-HANDED whip across skull/temple (right hand drives, left pulls clear)
        meleePosX = wind * 0.095 - meleeDrive * 0.19;
        meleePosY = 0.068 * meleeDrive;
        meleePosZ = -meleeDrive * 0.21;
        meleeRotX = 0.14 * meleeDrive;
        meleeRotY = -wind * 0.35 + meleeDrive * 1.12;
        meleeRotZ = -wind * 0.28 + meleeDrive * 1.24;
      } else if (this.meleeAnimMode === 'flashlight_bash') {
        // STRICTLY ONE-HANDED heavy billet-aluminum bezel hammer into skull
        meleePosX = wind * 0.065 - meleeDrive * 0.13;
        meleePosY = 0.14 * wind - 0.09 * meleeDrive;
        meleePosZ = -meleeDrive * 0.22;
        meleeRotX = 0.42 * wind - 0.85 * meleeDrive;
        meleeRotY = meleeDrive * 0.36;
        meleeRotZ = 0.62 * meleeDrive;
      } else if (this.meleeAnimMode === 'vx9_smash') {
        // Heavy VX-9 bullpup smash across head height (TWO-HANDED lock)
        meleePosX = wind * 0.06 - meleeDrive * 0.16;
        meleePosY = 0.055 * meleeDrive;
        meleePosZ = -meleeDrive * 0.20;
        meleeRotX = 0.22 * meleeDrive;
        meleeRotY = -wind * 0.26 + meleeDrive * 0.92;
        meleeRotZ = 0.66 * meleeDrive;
      } else if (this.meleeAnimMode === 'weapon_thrust') {
        // Forward chest thrust (TWO-HANDED on VX-9, or sword thrust)
        meleePosX = -0.048 * meleeDrive;
        meleePosY = (isSword ? 0.08 : 0.015) * meleeDrive;
        meleePosZ = 0.04 * wind - 0.28 * meleeDrive;
        meleeRotX = (isSword ? -0.45 : -0.05) * meleeDrive;
        meleeRotY = 0.12 * meleeDrive;
        meleeRotZ = 0.32 * meleeDrive;
      } else if (isKnifeMode) {
        // Tuck right-hand weapon/tool clear while free left hand drives short knife
        meleePosX = (isUnarmed ? 0.0 : 0.085) * meleeDrive;
        meleePosY = (isUnarmed ? -0.02 : -0.065) * meleeDrive;
        meleePosZ = (isUnarmed ? 0.0 : 0.045) * meleeDrive;
        meleeRotX = (isUnarmed ? 0.0 : -0.18) * meleeDrive;
        meleeRotZ = (isUnarmed ? 0.0 : -0.24) * meleeDrive;
      } else if (this.meleeAnimMode === 'unarmed_shove') {
        // Twin-palm chest shove forward
        meleePosY = 0.05 * meleeDrive;
        meleePosZ = -0.18 * meleeDrive;
      } else if (this.meleeAnimMode === 'stealth_choke') {
        // Lower pistol/torch/tool completely and lunge twin hands around neck
        meleePosX = isUnarmed ? 0 : 0.14 * meleeDrive;
        meleePosY = (isUnarmed ? 0.06 : -0.22) * meleeDrive;
        meleePosZ = (isUnarmed ? -0.16 : 0.06) * meleeDrive;
        meleeRotX = isUnarmed ? 0 : -0.52 * meleeDrive;
      } else if (isFullExecutionMode(this.meleeAnimMode)) {
        const isStomp = this.meleeAnimMode === 'head_stomp';
        const isThrow = this.meleeAnimMode === 'corpse_throw';
        const env =
          isStomp || isThrow || this.meleeAnimMode === 'grab_air'
            ? 1 - THREE.MathUtils.smoothstep(u, 0.72, 1)
            : THREE.MathUtils.smoothstep(u, 0, 0.06);
        meleePosX = -hip.x * env;
        meleePosY = (-0.102 - hip.y) * env - 0.02 * env;
        meleePosZ = (-0.31 - hip.z) * env + 0.04 * env;
        const activeTool =
          this.current === 'futuristic'
            ? this.vx9?.root
            : this.current === 'pistol'
              ? this.pistol?.root
              : this.current === 'sword'
                ? this.sword?.root
                : this.current === 'flashlight'
                  ? this.torch?.root
                  : null;
        if (activeTool) {
          activeTool.position.set(0.24 * env, -0.82 * env, 0.30 * env);
          activeTool.rotation.set(-0.55 * env, 0, 0.34 * env);
        }
      } else if (this.meleeAnimMode === 'lens_wipe') {
        const env = Math.sin(Math.PI * Math.min(1, u * 1.05));
        const activeTool =
          this.current === 'futuristic'
            ? this.vx9?.root
            : this.current === 'pistol'
              ? this.pistol?.root
              : this.current === 'sword'
                ? this.sword?.root
                : this.current === 'flashlight'
                  ? this.torch?.root
                  : null;
        if (activeTool) {
          activeTool.position.set(0.14 * env, -0.38 * env, 0.14 * env);
          activeTool.rotation.set(-0.34 * env, 0, 0.22 * env);
        }
        meleePosY = isUnarmed ? 0 : -0.06 * env;
      }
    }
    if (this.execExitRedraw > 0) {
      this.execExitRedraw = Math.max(0, this.execExitRedraw - dt / 0.14);
      meleePosY -= this.execExitRedraw * 0.22;
      meleeRotX -= this.execExitRedraw * 0.28;
    }
    if (!isMeleeActive || (!isFullExecutionMode(this.meleeAnimMode) && this.meleeAnimMode !== 'lens_wipe')) {
      if (this.vx9) {
        this.vx9.root.position.set(0, 0, 0);
        this.vx9.root.rotation.set(0, 0, 0);
      }
      if (this.pistol) {
        this.pistol.root.position.set(0, 0, 0);
        this.pistol.root.rotation.set(0, 0, 0);
      }
      if (this.sword) {
        this.sword.root.position.set(0, 0, 0);
        this.sword.root.rotation.set(0, 0, 0);
      }
      if (this.torch) {
        this.torch.root.position.set(0, 0, 0);
        this.torch.root.rotation.set(0, 0, 0);
      }
    }

    this.pivot.position.set(
      THREE.MathUtils.lerp(hip.x, adsX, adsSmooth) +
        (bobX +
          reloadPosX -
          pumpTilt * 0.010 +
          swordPosX +
          wallPivotX +
          hijackCantX +
          meleePosX +
          this._parkourPose.pivotPosX) *
          unarmedClimbSuppression,
      THREE.MathUtils.lerp(hip.y, adsY, adsSmooth) +
        (bobY +
          breathY -
          holsterDrop +
          reloadPosY -
          pumpTilt * 0.008 +
          swordPosY +
          jumpPosY +
          wallPivotY +
          hijackCantY +
          meleePosY +
          this._parkourPose.pivotPosY) *
          unarmedClimbSuppression,
      THREE.MathUtils.lerp(hip.z, adsZ, adsSmooth) +
        (this.recoil * 0.032 * recoilDamp +
          pumpStroke * 0.012 +
          swordPosZ +
          jumpPosZ +
          wallPivotZ +
          meleePosZ +
          this._parkourPose.pivotPosZ) *
          unarmedClimbSuppression,
    );
    this.pivot.rotation.order = 'YXZ';
    this.pivot.rotation.set(
      (-0.38 * (1 - drawEase) -
        this.smokingLower * 0.62 +
        this.recoil * (isVx9 ? 0.115 : 0.075) * recoilDamp +
        reloadRotX +
        pumpTilt * 0.055 +
        swordRotX +
        jumpRotX +
        meleeRotX +
        this._parkourPose.pivotRotX) *
        unarmedClimbSuppression,
      (swordRotY - pumpTilt * 0.03 + meleeRotY + this._parkourPose.pivotRotY) * unarmedClimbSuppression,
      (reloadRotZ +
        pumpTilt * 0.12 +
        swordRotZ +
        swordGuardRoll +
        jumpRotZ +
        hijackCantRotZ +
        meleeRotZ +
        this._parkourPose.pivotRotZ) *
        unarmedClimbSuppression,
    );

    const camera = this.engine.getCamera();
    camera.updateMatrixWorld(true);
    this.pivot.updateMatrixWorld(true);

    if (isSword && this.sword && !isMeleeActive) {
      this.sword.tipAnchor.getWorldPosition(this._tmpV);
      this.sword.midAnchor.getWorldPosition(this._tmpV2);
      const tierSpec = getRallyTierSpec(this.swordRhythm.rallyTouches);
      const peakSpeed01 = this.swordSmoothed.peakSpeed01;
      const whisperBlur =
        peakSpeed01 > tierSpec.blurThreshold01
          ? ((peakSpeed01 - tierSpec.blurThreshold01) / (1 - tierSpec.blurThreshold01)) *
            tierSpec.blurMaxOpacity
          : 0;
      this.sword.setSlashTrail(whisperBlur * 1.35);

      for (let i = this.swordTrailHistory.length - 1; i > 0; i--) {
        this.swordTrailHistory[i].tip.copy(this.swordTrailHistory[i - 1].tip);
        this.swordTrailHistory[i].mid.copy(this.swordTrailHistory[i - 1].mid);
      }
      this.swordTrailHistory[0].tip.copy(this._tmpV);
      this.swordTrailHistory[0].mid.copy(this._tmpV2);

      if (this.swordArcRibbon && this.swordArcMat) {
        if (whisperBlur > 0.015) {
          this.ensureSwordFxAttached();
          this.swordArcRibbon.visible = true;
          this.swordArcMat.opacity = whisperBlur;
          const pos = this.swordArcPositions;
          for (let i = 0; i < this.swordTrailHistory.length; i++) {
            const h = this.swordTrailHistory[i];
            const base = i * 6;
            pos[base] = h.tip.x;
            pos[base + 1] = h.tip.y;
            pos[base + 2] = h.tip.z;
            pos[base + 3] = h.mid.x;
            pos[base + 4] = h.mid.y;
            pos[base + 5] = h.mid.z;
          }
          (this.swordArcRibbon.geometry.attributes.position as THREE.BufferAttribute).needsUpdate =
            true;
        } else {
          this.swordArcRibbon.visible = false;
          this.swordArcMat.opacity = 0;
        }
      }

      this.updateSwordBladeCollision(dt);
      this.prevSwordGuardWorld.copy(this.currSwordGuardWorld);
      this.prevSwordTipWorld.copy(this.currSwordTipWorld);
    }

    // Flashlight beam remains LIVE and sweeps organically with contact -> jump -> climb -> slide
    if (this.torch && this.torchLight && this.torchTarget && isFlashlight) {
      this.torch.lensAnchor.getWorldPosition(this._tmpV);
      this.pivot.worldToLocal(this._tmpV);
      this.torchLight.position.copy(this._tmpV);
      const beamDist = 14;
      const sweepYaw = this._parkourPose.beamYawOffset;
      const sweepPitch = this._parkourPose.beamPitchOffset;
      this.torchTarget.position.set(
        this._tmpV.x + Math.sin(sweepYaw) * beamDist,
        this._tmpV.y + Math.sin(sweepPitch) * beamDist,
        this._tmpV.z - Math.cos(sweepYaw) * beamDist,
      );
      this.torchLight.angle = THREE.MathUtils.lerp(0.56, 0.34, adsSmooth);
      this.torchLight.intensity = this.flashOn ? THREE.MathUtils.lerp(18, 28, adsSmooth) : 0;
    }

    const combatBusy =
      this.reloadT > 0 ||
      (isSword && this.swordSwing.phase !== 'IDLE') ||
      this.pumpT > 0 ||
      isMeleeActive;
    const climbBusy =
      climbBlend > 0.03 ||
      pk.stepUpBlend > 0.04 ||
      pk.vaultBlend > 0.02 ||
      pk.wallContactBlend > 0.05 ||
      vActive;
    this.hands?.updateAliveMotion(
      dt,
      elapsed,
      this.recoil,
      isUnarmed ? 0 : this.adsBlend,
      combatBusy || climbBusy,
      this.triggerPull,
      Math.min(
        2.8,
        speedNorm +
          pk.slideBlend +
          wallParkourBlend +
          climbBlend +
          pk.stepUpBlend +
          pk.vaultBlend +
          pk.wallContactBlend +
          pk.wallJumpBlend +
          (isMeleeActive && isFullExecutionMode(this.meleeAnimMode)
            ? Math.max(0.8, this.meleePhaseVel * 2.2)
            : 0),
      ),
    );
    if (this.hands && isMeleeActive && isFullExecutionMode(this.meleeAnimMode)) {
      this.hands.updateSleeveWindOnly(
        dt,
        elapsed,
        1.4 + this.meleePhaseVel * 1.6,
        (this.meleeSlam01 - 0.5) * 2.0,
      );
    }
    this.hands?.setTriggerFingerCurl(isUnarmed || isFlashlight ? 0 : this.triggerPull);

    if (this.shortKnife) {
      const showRightSkullKnife = isMeleeActive && this.meleeAnimMode === 'knife_skull_flurry';
      this.shortKnife.root.visible = isKnifeMode || showRightSkullKnife;
      if (this.hands) {
        if (showRightSkullKnife) {
          if (this.shortKnife.root.parent !== this.hands.rightHandGroup) {
            this.hands.rightHandGroup.add(this.shortKnife.root);
          }
          this.shortKnife.root.position.set(-0.015, -0.042, 0.068);
          this.shortKnife.root.rotation.set(Math.PI * 0.94, 0, -0.18);
        } else {
          if (this.shortKnife.root.parent !== this.hands.leftPalmSocket) {
            this.hands.leftPalmSocket.add(this.shortKnife.root);
          }
          this.shortKnife.root.rotation.set(0, 0, 0);
          this.shortKnife.root.position.set(0, 0, 0);
          if (this.meleeAnimMode === 'knife_overhead') {
            this.shortKnife.root.rotation.x = Math.PI;
          }
        }
      }
    }

    if (this.hands && vActive) {
      if (vMode === 'snatch_struggle') {
        const shove = Math.sin(elapsed * 20) * 0.5 + 0.5;
        const thrash = Math.cos(elapsed * 14);
        this.hands.leftHandGroup.position
          .copy(this._leftRestPos)
          .add(this._tmpOffset.set(-0.08 + thrash * 0.07, 0.04 + shove * 0.05, -0.26 - shove * 0.11));
        this.hands.leftHandGroup.quaternion
          .copy(this._leftRestQuat)
          .slerp(this._reloadOverhandQuat, 0.72);
        this.hands.setPickupHandPose(0.55, 0.85);
        this.hands.setLeftElbowPose(-0.42, -0.18 * thrash, -0.45);
        if (!isUnarmed && !this.inVehicleMode) lockRightHandOnGrip(this.hands);
      } else if (vMode === 'sniff') {
        const lift = Math.sin(vProg * Math.PI);
        const inhaleBob = Math.sin(vProg * Math.PI * 3) * 0.012;
        this.hands.leftHandGroup.position
          .copy(this._leftRestPos)
          .add(this._tmpOffset.set(0.08 * lift, 0.19 * lift + inhaleBob, 0.11 * lift));
        this.hands.leftHandGroup.quaternion.copy(this._leftRestQuat).slerp(this._reloadOverhandQuat, lift * 0.9);
        this.hands.setPickupHandPose(0.45 * lift, 0.85 * lift);
        this.hands.setLeftElbowPose(-0.58 * lift, 0.28 * lift, -0.22 * lift);
        if (!isUnarmed && !this.inVehicleMode) lockRightHandOnGrip(this.hands);
      } else if (vMode === 'trunk_load' || vMode === 'trunk_unload') {
        const reach = Math.sin(vProg * Math.PI);
        const sign = vMode === 'trunk_load' ? 1 : -1;
        this.hands.leftHandGroup.position
          .copy(this._leftRestPos)
          .add(this._tmpOffset.set(-0.04, -0.04 + 0.06 * sign * reach, -0.24 * reach));
        this.hands.leftHandGroup.quaternion.copy(this._leftRestQuat).slerp(this._reloadMagQuat, reach * 0.78);
        this.hands.setPickupHandPose(0.75 * reach, 0.85 * reach);
        this.hands.setLeftElbowPose(-0.42 * reach, -0.12, -0.30 * reach);
        if (!isUnarmed && !this.inVehicleMode) lockRightHandOnGrip(this.hands);
      } else if (vMode === 'carry_parcel') {
        const walkSw = Math.sin(elapsed * 5.2) * 0.014 * Math.min(1, speedNorm + 0.2);
        this.hands.leftHandGroup.position
          .copy(this._leftRestPos)
          .add(this._tmpOffset.set(0.05, -0.06 + walkSw, -0.16));
        this.hands.leftHandGroup.quaternion.copy(this._leftRestQuat).slerp(this._reloadMagQuat, 0.55);
        this.hands.setPickupHandPose(0.5, 0.85);
        this.hands.setLeftElbowPose(-0.34, 0.16, -0.22);
        if (!isUnarmed && !this.inVehicleMode) lockRightHandOnGrip(this.hands);
      } else if (vMode === 'break_in') {
        const pry = Math.sin(vProg * Math.PI * 6) * 0.035;
        this.hands.leftHandGroup.position
          .copy(this._leftRestPos)
          .add(this._tmpOffset.set(-0.10, -0.02 + pry, -0.22));
        this.hands.leftHandGroup.quaternion.copy(this._leftRestQuat).slerp(this._reloadMagQuat, 0.65);
        this.hands.setPickupHandPose(0.35, 0.9);
        this.hands.setLeftElbowPose(-0.35, -0.18, -0.32);
        if (!isUnarmed) lockRightHandOnGrip(this.hands);
      } else if (vMode === 'bag_skim') {
        const dip = Math.sin(vProg * Math.PI * 3);
        this.hands.leftHandGroup.position
          .copy(this._leftRestPos)
          .add(this._tmpOffset.set(0.02, -0.11 + dip * 0.04, -0.16));
        this.hands.leftHandGroup.quaternion.copy(this._leftRestQuat).slerp(this._reloadMagQuat, 0.82);
        this.hands.setPickupHandPose(0.8, 0.45);
        this.hands.setLeftElbowPose(-0.28, 0.14, -0.22);
        if (!isUnarmed) lockRightHandOnGrip(this.hands);
      } else {
        const reachT = vProg < 0.45 ? THREE.MathUtils.smoothstep(vProg, 0, 0.45) : 1;
        const yankT = vProg > 0.45 ? THREE.MathUtils.smoothstep(vProg, 0.45, 1.0) : 0;
        const throwSweep = vMode === 'throw' ? yankT * 0.18 : 0;
        const fwdZ = THREE.MathUtils.lerp(0, -0.34, reachT) + yankT * 0.24;
        const grabX = -0.14 * reachT - yankT * 0.12 - throwSweep;
        const grabY = 0.04 * reachT - yankT * 0.08;
        this.hands.leftHandGroup.position.copy(this._leftRestPos).add(this._tmpOffset.set(grabX, grabY, fwdZ));
        this.hands.leftHandGroup.quaternion.copy(this._leftRestQuat).slerp(this._reloadMagQuat, reachT * 0.85);
        this.hands.setPickupHandPose(reachT * (1 - yankT * 0.7), yankT > 0.05 ? 0.95 : 0.25);
        this.hands.setLeftElbowPose(-0.48 * reachT, -0.25 * reachT, -0.38 * reachT);
        if (!isUnarmed) lockRightHandOnGrip(this.hands);
      }
    } else if (this.hands && isMeleeActive) {
      const u = this.meleeAnimProgress;
      const drive = meleeDrive;
      if (isKnifeMode) {
        if (this.meleeAnimMode === 'knife_chest') {
          this.hands.leftHandGroup.position
            .copy(this._leftRestPos)
            .add(this._tmpOffset.set(0.06 * drive, 0.03 * drive, -0.29 * drive));
          this._leftHandRotEuler.set(-0.62 * drive, -0.18 * drive, -0.15 * drive);
          this.hands.setLeftElbowPose(-0.45 * drive, 0.12 * drive, -0.28 * drive);
        } else if (this.meleeAnimMode === 'knife_overhead') {
          const lift = u < 0.26 ? Math.sin((u / 0.26) * Math.PI) : 0;
          this.hands.leftHandGroup.position
            .copy(this._leftRestPos)
            .add(this._tmpOffset.set(0.05 * drive, 0.17 * lift - 0.08 * drive, -0.22 * drive));
          this._leftHandRotEuler.set(0.45 * lift - 1.15 * drive, 0, -0.24 * drive);
          this.hands.setLeftElbowPose(-0.52 * drive, 0.16 * drive, -0.36 * drive);
        } else if (this.meleeAnimMode === 'knife_underhand') {
          const dip = u < 0.24 ? Math.sin((u / 0.24) * Math.PI) : 0;
          this.hands.leftHandGroup.position
            .copy(this._leftRestPos)
            .add(this._tmpOffset.set(0.04 * drive, -0.12 * dip + 0.13 * drive, -0.26 * drive));
          this._leftHandRotEuler.set(0.68 * drive, -0.10 * drive, 0.22 * drive);
          this.hands.setLeftElbowPose(-0.38 * drive, 0.10 * drive, -0.20 * drive);
        } else {
          const sweep = THREE.MathUtils.lerp(-0.14, 0.22, Math.min(1, u * 1.45)) * drive;
          this.hands.leftHandGroup.position
            .copy(this._leftRestPos)
            .add(this._tmpOffset.set(sweep, 0.04 * drive, -0.21 * drive));
          this._leftHandRotEuler.set(-0.28 * drive, -0.85 * drive, -0.95 * drive);
          this.hands.setLeftElbowPose(-0.42 * drive, 0.26 * drive, -0.45 * drive);
        }
        this._leftHandShiftQuat.setFromEuler(this._leftHandRotEuler);
        this.hands.leftHandGroup.quaternion.multiplyQuaternions(
          this._leftRestQuat,
          this._leftHandShiftQuat,
        );
        this.hands.setPickupHandPose(0, 0.94);
        if (!isUnarmed) lockRightHandOnGrip(this.hands);
      } else if (this.meleeAnimMode === 'stealth_choke') {
        const clampPulse = 0.85 + Math.sin(u * Math.PI * 5) * 0.15;
        this.hands.leftHandGroup.position
          .copy(this._leftRestPos)
          .add(this._tmpOffset.set(0.03 * drive, 0.14 * drive, -0.32 * drive));
        this.hands.leftHandGroup.quaternion
          .copy(this._leftRestQuat)
          .slerp(this._reloadOverhandQuat, 0.82 * drive);
        this.hands.setPickupHandPose(0.15, clampPulse * drive);
        this.hands.setLeftElbowPose(-0.48 * drive, 0.20 * drive, -0.35 * drive);
        this.hands.rightHandGroup.position
          .copy(this._rightRestPos)
          .add(this._tmpOffset.set(-0.08 * drive, 0.14 * drive, -0.30 * drive));
        this.hands.rightHandGroup.quaternion.copy(this._rightRestQuat);
        this.hands.setRightElbowPose(-0.48 * drive, -0.20 * drive, 0.35 * drive);
      } else if (this.meleeAnimMode === 'pistol_whip' || this.meleeAnimMode === 'flashlight_bash') {
        // ONE-HANDED strike law: right hand strikes with pistol/flashlight while left hand pulls back for balance!
        this.hands.leftHandGroup.position
          .copy(this._leftRestPos)
          .add(this._tmpOffset.set(-0.16 * drive, -0.07 * drive, 0.11 * drive));
        this.hands.leftHandGroup.quaternion.copy(this._leftRestQuat);
        this.hands.setLeftElbowPose(0.18 * drive, -0.15 * drive, -0.25 * drive);
        this.hands.setPickupHandPose(0.25 * drive, 0);
        lockRightHandOnGrip(this.hands);
      } else if (this.meleeAnimMode === 'unarmed_shove') {
        this.hands.leftHandGroup.position
          .copy(this._leftRestPos)
          .add(this._tmpOffset.set(0.06 * drive, 0.10 * drive, -0.28 * drive));
        this.hands.leftHandGroup.quaternion.copy(this._leftRestQuat);
        this.hands.setLeftElbowPose(-0.42 * drive, 0.14 * drive, -0.20 * drive);
        this.hands.setPickupHandPose(0.85 * drive, 0);
        this.hands.rightHandGroup.position
          .copy(this._rightRestPos)
          .add(this._tmpOffset.set(-0.06 * drive, 0.10 * drive, -0.28 * drive));
        this.hands.rightHandGroup.quaternion.copy(this._rightRestQuat);
        this.hands.setRightElbowPose(-0.42 * drive, -0.14 * drive, 0.20 * drive);
      } else if (isFullExecutionMode(this.meleeAnimMode)) {
        applyExecutionHandsPose(
          this.hands,
          this.meleeAnimMode,
          u,
          this.meleeVariant,
          this.meleeSlam01,
          this.pivot.position,
          this._leftRestPos,
          this._leftRestQuat,
          this._rightRestPos,
          this._rightRestQuat,
          this._canonLeftPos,
          this._canonLeftQuat,
          this._canonRightPos,
          this._canonRightQuat,
          this.meleeTargetCamValid ? this.meleeTargetCamPos : null,
          this._tmpOffset,
        );
      } else if (this.meleeAnimMode === 'lens_wipe') {
        this.hands.rightHandGroup.visible = true;
        applyLensWipeHandsPose(
          this.hands,
          u,
          this.pivot.position,
          this._leftRestPos,
          this._leftRestQuat,
          this._tmpOffset,
        );
        if (!isUnarmed) lockRightHandOnGrip(this.hands);
      } else {
        this.hands.rightHandGroup.visible = true;
        // TWO-HANDED long-gun melee (vx9_smash, weapon_thrust): BOTH hands remain locked on the weapon!
        this.hands.leftHandGroup.position.copy(this._leftRestPos);
        this.hands.leftHandGroup.quaternion.copy(this._leftRestQuat);
        this.hands.resetLeftElbowPose(0);
        this.hands.setLeftHandReloadPose(0, 0);
        this.hands.setPickupHandPose(0, 0);
        lockRightHandOnGrip(this.hands);
      }
    } else if (this.hands && !combatBusy) {
      this.hands.rightHandGroup.visible = true;
      const climbHandled = applyFreeHandParkourClimb(
        this.hands,
        this.pivot,
        pk,
        dt,
        elapsed,
        false,
      );
      if (!climbHandled) {
        const alpha = 1 - Math.exp(-16 * dt);
        this._tmpOffset.set(
          this._leftRestPos.x + this._parkourPose.leftHandShiftX,
          this._leftRestPos.y + this._parkourPose.leftHandShiftY,
          this._leftRestPos.z + this._parkourPose.leftHandShiftZ,
        );
        this._leftHandRotEuler.set(
          this._parkourPose.leftHandRotX,
          this._parkourPose.leftHandRotY,
          this._parkourPose.leftHandRotZ,
        );
        this._leftHandShiftQuat.setFromEuler(this._leftHandRotEuler);
        this._leftHandTargetQuat.multiplyQuaternions(this._leftRestQuat, this._leftHandShiftQuat);

        this.hands.leftHandGroup.position.lerp(this._tmpOffset, alpha);
        this.hands.leftHandGroup.quaternion.slerp(this._leftHandTargetQuat, alpha);
        this.hands.setLeftElbowPose(
          this._parkourPose.leftElbowRotX,
          this._parkourPose.leftElbowRotY,
          this._parkourPose.leftElbowRotZ,
        );
        this.hands.setPickupHandPose(0, 0);

        if (isUnarmed) {
          this.hands.rightHandGroup.position.lerp(this._rightRestPos, alpha);
          this.hands.rightHandGroup.quaternion.slerp(this._rightRestQuat, alpha);
          this.hands.setRightElbowPose(
            this._parkourPose.rightElbowRotX,
            this._parkourPose.rightElbowRotY,
            this._parkourPose.rightElbowRotZ,
          );
        } else {
          lockRightHandOnGrip(this.hands);
          if (isVx9) {
            this.hands.setRightElbowPose(
              this._parkourPose.rightElbowRotX,
              this._parkourPose.rightElbowRotY,
              this._parkourPose.rightElbowRotZ,
            );
          }
        }
      }
    } else if (this.hands) {
      lockRightHandOnGrip(this.hands);
    }

    if (this.hands && isSword && !vActive && !isMeleeActive && !climbBusy) {
      const sw = this.swordSwing;
      const isSwinging = sw.phase !== 'IDLE';
      const isActiveCut =
        sw.phase === 'ACTIVE' || sw.phase === 'BIND_SLIDE' || sw.phase === 'DEFLECT_OPEN';
      const gripTight01 = isActiveCut
        ? 0.96
        : isSwinging
          ? 0.72
          : THREE.MathUtils.lerp(0.32, 0.78, adsSmooth);
      const thumbBrace01 =
        sw.line === 'THRUST' && (sw.phase === 'WINDUP' || sw.phase === 'ACTIVE') ? 1.0 : 0;
      const leaveCounterweight01 =
        sw.line === 'THRUST' && (sw.phase === 'ACTIVE' || sw.phase === 'FOLLOWTHROUGH')
          ? Math.sin(this.swordSmoothed.phaseT * Math.PI)
          : sw.phase === 'DEFLECT_OPEN'
            ? Math.sin(this.swordSmoothed.phaseT * Math.PI) * 0.75
            : 0;
      this.hands.setSwordActionPose({
        gripTight01,
        reSeat01: this.swordReSeatTimer > 0 ? Math.min(1, this.swordReSeatTimer / 0.24) : 0,
        thumbBrace01,
        contactShock01: this.swordContactShock01,
        leaveCounterweight01,
        elapsed,
      });
    }
  }

  dispose() {
    this.disposed = true;
    window.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('keydown', this.handleKeyDown);
    if (this.attached && this.pivot) {
      this.engine.getCamera().remove(this.pivot);
    }
    if (this.swordFxGroup && this.swordFxParent) {
      this.swordFxParent.remove(this.swordFxGroup);
    }
    this.swordArcRibbon?.geometry.dispose();
    this.swordArcMat?.dispose();
    this.swordSparkGeo?.dispose();
    this.swordSparkMat?.dispose();
    this.shortKnife?.dispose();
    this.vx9?.dispose();
    this.pistol?.dispose();
    this.sword?.dispose();
    this.torch?.dispose();
    this.hands?.dispose();
    this.pivot = null;
  }
}
