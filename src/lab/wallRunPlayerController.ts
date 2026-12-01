// Custom WallRunPlayerController enforcing the Movement Law without touching
// src/fps/playerKit.ts (src/fps/ remains 100% byte-untouched).
//
// Movement Law enforced in strict order:
//   1. CONTACT — NO HANDS: Reaching a wall or climbable ledge (> 1.10 m) enters
//      a ~200 ms contact window with camera compression & knees bending — ZERO hands up.
//   2. THE WINDOW — TIMING SKILL: Jumping inside the ~200 ms window fires an
//      augmented WALL JUMP (more velocity than arrival + height gain vs normal jump)
//      as a function of incoming speed + trajectory, and CANCELS the climb entirely.
//   3. THE LATE CLIMB — ARMS ONLY AFTER WINDOW CLOSES: Once the 200 ms window passes
//      without jump, arms come out in one continuous climb whose speed scales with
//      remaining momentum (speed + trajectory into wall + projected height).
//   4. SLIDE-OVERS UNTOUCHED: Hip-level objects (<= 1.10 m) get the slide/vault
//      with ZERO climbing animation and ZERO hands-up, ever.

import * as THREE from 'three';
import { createFirstPersonLegs, type FirstPersonLegsRig } from '../fps/legs';
import {
  DEFAULT_PLAYER_CONFIG,
  mergePlayerConfig,
  type PlayerKitConfig,
} from '../fps/playerConfig';
import {
  WEAPON_LABELS,
  type ParkourState,
  type PlayerInputSource,
  type PlayerKitOptions,
  type PlayerKitState,
  type PlayerSoundEventListener,
  type PlayerSoundEventName,
  type PlayerSoundEventPayload,
  type PlayerWeaponId,
} from '../fps/playerKit';
import type { CourseBox, WallMaterialKind, WallRunCourseSpec } from './courseData';
import {
  detectLedgeGrabCandidate,
  getActiveTraversalState,
  integrateAndResolveCourseCollision,
  isHeadroomClear,
  TRAVERSAL_THRESHOLDS,
  type ClimbCandidate,
  type LedgeCandidate,
} from './wallRunPhysics';
import { LOADOUT_PARKOUR_SETS, type ParkourLoadoutId } from '../sim/loadoutParkourAnims';

export const WALL_CONTACT_WINDOW_SEC = 0.2;
export const MAX_GROUND_JUMP_CHARGE_SEC = 0.26;
export const MAX_GROUND_JUMP_BOOST_MULT = 1.5;

export interface WallJumpTelemetryStats {
  count: number;
  incomingSpeed: number;
  launchSpeed: number;
  launchUpVel: number;
  normalJumpUpVel: number;
  trajectoryDot: number;
  timingQuality01: number;
  windowElapsedSec: number;
  climbCancelled: boolean;
  startY: number;
  peakY: number;
}

export interface LateClimbTelemetryStats {
  count: number;
  incomingSpeed: number;
  trajectoryDot: number;
  projectedHeightScore: number;
  momentumScore: number;
  durationSec: number;
  speedScale: number;
  loadoutId: ParkourLoadoutId;
  armsWaitMs: number;
  completed: boolean;
}

export interface WallRunParkourExtensionState {
  loadoutId: ParkourLoadoutId;
  wallContactWindowActive: boolean;
  wallContactElapsedSec: number;
  wallContactWindowSec: number;
  wallContactCompression01: number;
  wallContactBlend: number;
  wallJumpActive: boolean;
  wallJumpBlend: number;
  wallJumpProgress01: number;
  ledgeClimbProgress01: number;
  lateClimbDurationSec: number;
  lateClimbSpeedScale: number;
  armClimbPhase: number;
  climbVariant: number;
  jumpCharge01: number;
  isCrawling: boolean;
  stance: 'stand' | 'crouch' | 'crawl';
  hasStepUpHandPose: boolean;
  hasClimbHandPoses: boolean;
  leftHandWorldPos: THREE.Vector3;
  leftHandWorldQuat: THREE.Quaternion;
  leftElbowRot: THREE.Euler;
  rightHandWorldPos: THREE.Vector3;
  rightHandWorldQuat: THREE.Quaternion;
  rightElbowRot: THREE.Euler;
  lastWallJump: WallJumpTelemetryStats | null;
  lastLateClimb: LateClimbTelemetryStats | null;
}

// Pre-allocated zero-GC scratch helpers
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _vecD = new THREE.Vector3();
const _vecE = new THREE.Vector3();
const _vecF = new THREE.Vector3();
const _vecG = new THREE.Vector3();
const _matB = new THREE.Matrix4();
const _quatD = new THREE.Quaternion();

export class WallRunPlayerController {
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private domElement: HTMLElement;
  private config: PlayerKitConfig;
  private courseSpec: WallRunCourseSpec;
  private boxes: readonly CourseBox[];
  private onWallSlideParticle?: (
    x: number,
    y: number,
    z: number,
    nx: number,
    nz: number,
    material: WallMaterialKind,
  ) => void;

  private soundListeners = new Set<PlayerSoundEventListener>();
  private onStateChange?: (state: PlayerKitState) => void;
  private lastInputSource: PlayerInputSource = 'kbm';

  private legs: FirstPersonLegsRig;
  private vmKeyLight: THREE.PointLight;
  private vmRimLight: THREE.PointLight;
  private activeWeaponId: PlayerWeaponId;
  private activeLoadoutId: ParkourLoadoutId = 'service_carbine';

  // Transform & locomotion state
  private feetPos = new THREE.Vector3();
  private playerPos = new THREE.Vector3();
  private moveVel = new THREE.Vector3();
  private verticalVel = 0;
  private yaw = 0;
  private pitch = 0;
  private prevYaw = 0;
  private prevPitch = 0;
  private legsYaw = 0;
  private playerEyeHeight: number;
  private isGrounded = true;
  private isCrouching = false;
  private isCrawling = false;
  private isSliding = false;
  private crouchHoldTime = 0;
  private crouchEnteredHoldCrawl = false;
  private crawlPendingPopUp = false;
  private meleeCommitTimer = 0;
  private meleeCommitVelX = 0;
  private meleeCommitVelZ = 0;
  private slideTimer = 0;
  private slideCooldown = 0;
  private slideSpeed = 0;
  private slideDir = new THREE.Vector3(0, 0, -1);
  private slideLeanSign: -1 | 1 = 1;
  private airFallTimer = 0;
  private airSprintActive = false;
  private airPeakY = 0;
  private preLandJumpBufferTimer = 0;
  private wallRunChainEligible = false;
  private wallRunChainTimer = 0;
  private wallRunJumpChargeHolding = false;
  private wallRunUpTimer = 0;
  private wallRunUpTargetTopY = 0;
  private wallRunUpBoxId = '';
  private jumpDoubleTapTimer = 0;
  private gravPullActive = false;
  private gravPullHoldTime = 0;
  private gravPullTapTimer = 0;
  private gravPullUsedInAir = false;

  // Ground & wall-run jump bend-down charge (hold A/Space to bend & power jump)
  private jumpChargeHolding = false;
  private jumpChargeTime = 0;
  private jumpCharge01 = 0;
  private jumpChargeFromSlide = false;
  private jumpChargeSrc: PlayerInputSource = 'kbm';
  private jumpLoadTimer = -1;
  private jumpLoadFromSlide = false;
  private jumpLoadSrc: PlayerInputSource = 'kbm';
  private jumpLoadBlend = 0;
  private jumpLoadCamDip = 0;
  private jumpLoadCamPitch = 0;
  private landDipY = 0;
  private externalControlDisabled = false;
  private execMuteLook = false;
  private execLegsHidden = false;
  private coverHideTarget01 = 0;
  private coverHideBlend = 0;
  private coverPeekRollTarget = 0;
  private coverPeekRoll = 0;
  private fireShakeSign = 1;

  // Wall Contact Timing Window (~200 ms, NO hands up)
  private wallContactWindowActive = false;
  private wallContactTimer = 0;
  private wallContactBlend = 0;
  private wallContactCompression01 = 0;
  private contactFaceId = '';
  private contactBoxId = '';
  private contactBoxTop = 0;
  private contactBoxBot = 0;
  private contactNormalX = 0;
  private contactNormalZ = 1;
  private contactTangentX = 1;
  private contactTangentZ = 0;
  private contactX = 0;
  private contactZ = 0;
  private contactMaterial: WallMaterialKind = 'concrete';
  private contactIsRunnable = false;
  private contactIsClimbable = false;
  private contactIncomingSpeed = 0;
  private contactVerticalVel = 0;
  private contactTrajectoryDot = 1;
  private contactLedge: LedgeCandidate | null = null;
  private contactClimb: ClimbCandidate | null = null;

  // Wall Jump state (triggered inside 200 ms window — cancels climb)
  private wallJumpAnimActive = false;
  private wallJumpAnimTimer = 0;
  private wallJumpAnimDuration = 0.40;
  private wallJumpBlend = 0;
  private wallJumpApexTracking = false;
  private wallJumpStartY = 0;
  private wallJumpPeakY = 0;
  private lastWallJumpStats: WallJumpTelemetryStats | null = null;
  private wallJumpCount = 0;

  // Late Climb / WallRun / WallSlide state (arms ONLY after 200 ms window passes)
  private wallMode: 'none' | 'wallRun' | 'wallRunUp' | 'wallSlide' = 'none';
  private wallFaceId = '';
  private wallNormalX = 0;
  private wallNormalZ = 1;
  private wallTangentX = 1;
  private wallTangentZ = 0;
  private wallMaterial: WallMaterialKind | null = null;
  private wallSide: -1 | 0 | 1 = 0;
  private wallRunTimer = 0;
  private wallSlideTimer = 0;
  private wallRunSpeed = 0;
  private wallStepAccum = 0;
  private wallParticleAccum = 0;
  private wallPullAwayTimer = 0;
  private wallSlideHeldCrouchEntry = false;
  private lastDismountFaceId = '';
  private sameWallCooldown = 0;

  private ledgeState: 'none' | 'climb' | 'armClimb' = 'none';
  private ledgeClimbTimer = 0;
  private ledgeClimbDuration = 0.68;
  private lateClimbSpeedScale = 1.0;
  private ledgeCooldown = 0;
  private ledgeStartPos = new THREE.Vector3();
  private ledgeStandPos = new THREE.Vector3();
  private ledgeNormalX = 0;
  private ledgeNormalZ = 1;
  private ledgeContactX = 0;
  private ledgeContactZ = 0;
  private ledgeBoxTop = 0;
  private lastLateClimbStats: LateClimbTelemetryStats | null = null;
  private lateClimbCount = 0;

  // Arm climb on tall monoliths (cover_wall_w/e)
  private activeClimbCandidate: ClimbCandidate | null = null;
  private armClimbBoxId = '';
  private armClimbFaceId = '';
  private armClimbLastFaceId = '';
  private armClimbSameFaceCooldown = 0;
  private armClimbCooldown = 0;
  private armClimbTangentX = 1;
  private armClimbTangentZ = 0;
  private armClimbContactX = 0;
  private armClimbContactZ = 0;
  private armClimbBoxBot = 0;
  private armClimbBaseStep = 0;
  private armClimbStep = 0;
  private armClimbRate = 3.45;
  private climbVariant = 0;
  private armClimbEntryErrY = 0;
  private armClimbPhase = 0;
  private armClimbTime = 0;
  private armClimbCamDip = 0;
  private armClimbCamRoll = 0;
  private armClimbCamPitch = 0;

  // Smooth blends & camera dynamics
  private slideBlend = 0;
  private crouchBlend = 0;
  private wallRunBlend = 0;
  private wallRunUpBlend = 0;
  private wallSlideBlend = 0;
  private ledgeBlend = 0;
  private armClimbBlend = 0;
  private sprintBlend = 0;
  private walkPhase = 0;
  private footstepAccum = 0;

  private wallCamRoll = 0;
  private strafeCamRoll = 0;
  private cameraPitchKick = 0;
  private cameraPitchKickVel = 0;
  private cameraRollKick = 0;
  private cameraRollKickVel = 0;
  private cameraYawKick = 0;
  private cameraTrauma = 0;
  private dynamicFovBonus = 0;
  private shotFovKick = 0;
  private blurVelX = 0;
  private blurVelY = 0;
  private activeCheckpointIndex = 0;
  private elapsed = 0;
  private disposed = false;

  // Input state
  private keysDown = new Set<string>();
  private jumpWasDown = false;
  private crouchWasDown = false;
  private gpJump = false;
  private gpCrouch = false;
  private gpSprintLatched = false;
  private gpSprintWas = false;
  private gpSprintIdleTimer = 0;
  // Defect #4: Single-use A-button / Space mount press token (0.22s window, consumed on first mount;
  // holding A NEVER chains consecutive hurdles — each hurdle earns its own fresh press!).
  private mountPressBufferTimer = 0;
  // Defect #15: First-person stair camera step-by-step rise/settle animation state
  private stairCamY = 0;
  private stairCamPitch = 0;
  private stairCamRoll = 0;
  private stairStepSign = 1;
  private stairCameraHoldTimer = 0;
  private mouseDeltaX = 0;
  private mouseDeltaY = 0;
  private pointerLocked = false;
  private gamepadConnected = false;

  // World-space climb hand outputs (strictly populated ONLY during post-window climb)
  private extState: WallRunParkourExtensionState = {
    loadoutId: 'service_carbine',
    wallContactWindowActive: false,
    wallContactElapsedSec: 0,
    wallContactWindowSec: WALL_CONTACT_WINDOW_SEC,
    wallContactCompression01: 0,
    wallContactBlend: 0,
    wallJumpActive: false,
    wallJumpBlend: 0,
    wallJumpProgress01: 0,
    ledgeClimbProgress01: 0,
    lateClimbDurationSec: 0.68,
    lateClimbSpeedScale: 1.0,
    armClimbPhase: 0,
    climbVariant: 0,
    jumpCharge01: 0,
    isCrawling: false,
    stance: 'stand',
    hasStepUpHandPose: false,
    hasClimbHandPoses: false,
    leftHandWorldPos: new THREE.Vector3(),
    leftHandWorldQuat: new THREE.Quaternion(),
    leftElbowRot: new THREE.Euler(),
    rightHandWorldPos: new THREE.Vector3(),
    rightHandWorldQuat: new THREE.Quaternion(),
    rightElbowRot: new THREE.Euler(),
    lastWallJump: null,
    lastLateClimb: null,
  };

  private stateOut: PlayerKitState;

  constructor(options: PlayerKitOptions) {
    this.scene = options.scene;
    this.camera = options.camera;
    this.domElement = options.domElement;
    this.config = mergePlayerConfig(options.config);
    this.courseSpec = options.courseSpec;
    this.boxes = options.courseSpec.boxes;
    this.onWallSlideParticle = options.onWallSlideParticle;
    this.onStateChange = options.onStateChange;
    if (options.onSoundEvent) {
      this.soundListeners.add(options.onSoundEvent);
    }

    this.activeWeaponId = options.initialWeapon ?? 'retroSmg';
    this.playerEyeHeight = this.config.movement.standEyeHeight;

    this.legs = createFirstPersonLegs(options.maxAnisotropy ?? 4);
    this.scene.add(this.legs.root);

    this.feetPos.copy(this.courseSpec.spawnPosition);
    this.yaw = this.courseSpec.spawnYawRad;
    this.legsYaw = this.yaw;
    this.prevYaw = this.yaw;
    this.prevPitch = this.pitch;
    this.playerPos.set(
      this.feetPos.x,
      this.feetPos.y + this.playerEyeHeight,
      this.feetPos.z,
    );
    this.camera.position.copy(this.playerPos);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.set(this.pitch, this.yaw, 0);
    this.camera.fov = this.config.camera.hipFov;
    this.camera.updateProjectionMatrix();
    if (!this.camera.parent) {
      this.scene.add(this.camera);
    }

    this.vmKeyLight = new THREE.PointLight(0xfff4e4, 0.78, 1.4, 2);
    this.vmKeyLight.position.set(-0.26, 0.24, -0.06);
    this.camera.add(this.vmKeyLight);

    this.vmRimLight = new THREE.PointLight(0xcbe0ff, 0.56, 1.4, 2);
    this.vmRimLight.position.set(0.3, 0.16, -0.34);
    this.camera.add(this.vmRimLight);

    this.stateOut = {
      weaponId: this.activeWeaponId,
      weaponLabel: WEAPON_LABELS[this.activeWeaponId],
      ammo: 0,
      maxAmmo: 0,
      isAds: false,
      adsBlend: 0,
      isReloading: false,
      isSprinting: false,
      isCrouching: false,
      isSliding: false,
      isGrounded: true,
      isPointerLocked: false,
      flashlightOn: false,
      parkourState: 'ground',
      wallRunTimer: 0,
      wallRunMaxSec: this.config.wallRun.maxDurationSec,
      wallSide: 0,
      wallMaterial: null,
      wallSlideTimer: 0,
      canPowerBounce: false,
      lastBounceUpVel: 0,
      speedMps: 0,
      gamepadConnected: false,
      checkpointLabel: this.courseSpec.checkpoints[0]?.label ?? '',
      position: this.feetPos.clone(),
      yaw: this.yaw,
      pitch: this.pitch,
      cameraMotionX: 0,
      cameraMotionY: 0,
      speedBlur: 0,
      flashIntensity: 0,
    };

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('mousemove', this.onMouseMove);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
  }

  private onKeyDown = (e: KeyboardEvent) => {
    this.keysDown.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keysDown.delete(e.code);
  };

  private onBlur = () => {
    this.keysDown.clear();
  };

  private onMouseMove = (e: MouseEvent) => {
    if (!this.pointerLocked) return;
    this.mouseDeltaX += e.movementX;
    this.mouseDeltaY += e.movementY;
  };

  private onPointerLockChange = () => {
    this.pointerLocked = document.pointerLockElement === this.domElement;
  };

  private isKeyHeld(codes: readonly string[]): boolean {
    for (let i = 0; i < codes.length; i++) {
      if (this.keysDown.has(codes[i])) return true;
    }
    return false;
  }

  private emitSoundEvent(
    event: PlayerSoundEventName,
    source: PlayerInputSource,
    intensity = 1.0,
  ) {
    if (this.soundListeners.size === 0) return;
    const payload: PlayerSoundEventPayload = {
      event,
      weaponId: this.activeWeaponId,
      source,
      intensity,
    };
    this.soundListeners.forEach((fn) => fn(payload));
  }

  public setLoadoutId(loadoutId: ParkourLoadoutId): void {
    this.activeLoadoutId = loadoutId;
    this.extState.loadoutId = loadoutId;
  }

  public getLoadoutId(): ParkourLoadoutId {
    return this.activeLoadoutId;
  }

  /** Test helper to place player cleanly at a specific spot & yaw with zero residual momentum. */
  public setPoseForVerification(x: number, y: number, z: number, yawRad: number, pitchRad = 0): void {
    this.feetPos.set(x, y, z);
    this.moveVel.set(0, 0, 0);
    this.verticalVel = 0;
    this.yaw = yawRad;
    this.pitch = pitchRad;
    this.legsYaw = yawRad;
    this.isGrounded = true;
    this.isCrouching = false;
    this.isCrawling = false;
    this.isSliding = false;
    this.crouchHoldTime = 0;
    this.crouchEnteredHoldCrawl = false;
    this.meleeCommitTimer = 0;
    this.wallContactWindowActive = false;
    this.wallContactTimer = 0;
    this.wallContactCompression01 = 0;
    this.wallContactBlend = 0;
    this.wallJumpAnimActive = false;
    this.wallJumpAnimTimer = 0;
    this.wallJumpBlend = 0;
    this.wallJumpApexTracking = false;
    this.wallMode = 'none';
    this.ledgeState = 'none';
    this.sameWallCooldown = 0;
    this.ledgeCooldown = 0;
    this.armClimbCooldown = 0;
    this.armClimbSameFaceCooldown = 0;
    this.jumpChargeHolding = false;
    this.wallRunJumpChargeHolding = false;
    this.jumpChargeTime = 0;
    this.jumpCharge01 = 0;
    this.jumpLoadTimer = -1;
    this.jumpLoadBlend = 0;
    this.jumpLoadCamDip = 0;
    this.jumpLoadCamPitch = 0;
    this.mountPressBufferTimer = 0;
    this.preLandJumpBufferTimer = 0;
    this.airPeakY = this.feetPos.y;
    this.wallRunChainEligible = false;
    this.wallRunChainTimer = 0;
    this.wallRunUpTimer = 0;
    this.wallRunUpTargetTopY = 0;
    this.wallRunUpBoxId = '';
    this.jumpDoubleTapTimer = 0;
    this.gravPullActive = false;
    this.gravPullHoldTime = 0;
    this.gravPullTapTimer = 0;
    this.gravPullUsedInAir = false;
    this.stairCamY = 0;
    this.stairCamPitch = 0;
    this.stairCamRoll = 0;
    this.stairCameraHoldTimer = 0;
    this.slideBlend = 0;
    this.crouchBlend = 0;
    this.wallRunBlend = 0;
    this.wallRunUpBlend = 0;
    this.wallSlideBlend = 0;
    this.ledgeBlend = 0;
    this.armClimbBlend = 0;
    this.sprintBlend = 0;
    this.extState.jumpCharge01 = 0;
    this.extState.hasStepUpHandPose = false;
    this.extState.hasClimbHandPoses = false;
    this.extState.wallContactWindowActive = false;
    this.extState.wallJumpActive = false;
  }

  /** Toggle or latch gamepad sprint ON (used by RS click when not meleeing, and LS click). */
  public toggleGamepadSprintLatch(): boolean {
    this.gpSprintLatched = !this.gpSprintLatched;
    this.gpSprintIdleTimer = 0;
    if (this.gpSprintLatched) {
      this.airSprintActive = true;
    }
    return this.gpSprintLatched;
  }

  public setExternalControlDisabled(disabled: boolean): void {
    this.externalControlDisabled = disabled;
    this.legs.root.visible = !disabled && !this.execLegsHidden;
    if (disabled) {
      this.jumpChargeHolding = false;
      this.jumpChargeTime = 0;
      this.jumpCharge01 = 0;
      this.jumpLoadTimer = -1;
      this.moveVel.set(0, 0, 0);
      this.verticalVel = 0;
      this.mouseDeltaX = 0;
      this.mouseDeltaY = 0;
    }
  }

  public setExecutionLegsHidden(hidden: boolean): void {
    this.execLegsHidden = hidden;
    this.legs.root.visible = !hidden && !this.externalControlDisabled;
  }

  public setExecutionLookMuted(muted: boolean): void {
    this.execMuteLook = muted;
  }

  public triggerGravityStompDive(pullDt = 0.016): void {
    const dtSafe = Math.min(Math.max(pullDt, 0.004), 0.05);
    this.verticalVel = Math.min(this.verticalVel, -10.5) - 26 * dtSafe;
    this.moveVel.multiplyScalar(0.84);
    this.isSliding = false;
    this.slideSpeed = 0;
  }

  public plantStompLanding(): void {
    this.moveVel.set(0, 0, 0);
    this.isSliding = false;
    this.slideSpeed = 0;
    this.slideTimer = 0;
    this.meleeCommitTimer = 0;
  }

  public teleportPose(x: number, feetY: number, z: number, yawRad: number, pitchRad?: number): void {
    this.setPoseForVerification(x, feetY, z, yawRad, pitchRad ?? this.pitch);
  }

  /** Smoothly shifts the player vertically with a moving platform (e.g. Hotel elevator cab). */
  public applyExternalVerticalShift(dy: number, clampFloorY?: number): void {
    if (!Number.isFinite(dy)) return;
    this.feetPos.y += dy;
    if (clampFloorY !== undefined && Number.isFinite(clampFloorY)) {
      this.feetPos.y = clampFloorY;
    }
    this.verticalVel = 0;
    this.isGrounded = true;
    this.airFallTimer = 0;
  }

  public setCourseSpec(courseSpec: WallRunCourseSpec): void {
    this.courseSpec = courseSpec;
    this.boxes = courseSpec.boxes;
    this.activeCheckpointIndex = 0;
    this.setPoseForVerification(
      courseSpec.spawnPosition.x,
      courseSpec.spawnPosition.y,
      courseSpec.spawnPosition.z,
      courseSpec.spawnYawRad,
      0,
    );
  }

  public addCameraJolt(pitchKick: number, yawKick: number, rollKickVel: number, trauma: number): void {
    this.cameraPitchKick = THREE.MathUtils.clamp(this.cameraPitchKick + pitchKick, -0.09, 0.28);
    this.cameraYawKick = THREE.MathUtils.clamp(this.cameraYawKick + yawKick, -0.14, 0.14);
    this.cameraRollKickVel += rollKickVel;
    this.cameraTrauma = Math.min(1, this.cameraTrauma + trauma);
  }

  /**
   * Dramatic, violent firing camera recoil & trauma shake per weapon class.
   * Tightens slightly when aiming down sights so follow-up shots remain readable.
   */
  public applyWeaponFireShake(weaponId: string, adsBlend: number): void {
    this.fireShakeSign = -this.fireShakeSign;
    const adsScale = THREE.MathUtils.lerp(1.0, 0.54, THREE.MathUtils.clamp(adsBlend, 0, 1));
    const jitter = (Math.random() - 0.5) * 2;
    let pitchKick = 0.016;
    let yawKick = 0.007;
    let rollVel = 0.85;
    let trauma = 0.12;
    let fovKick = 0.52;

    // Muse game-feel pass: trauma (the jitter layer) is tuned DOWN ~35% per
    // class — the punch lives in pitchKick/rollVel below, which are UNCHANGED.
    if (weaponId === 'rustShotgun') {
      pitchKick = 0.044;
      yawKick = 0.016;
      rollVel = 1.75;
      trauma = 0.23;
      fovKick = 1.35;
    } else if (weaponId === 'rustSmg' || weaponId === 'retroSmg') {
      pitchKick = 0.019;
      yawKick = 0.009;
      rollVel = 1.05;
      trauma = 0.14;
      fovKick = 0.58;
    } else if (weaponId === 'futuristic') {
      pitchKick = 0.016;
      yawKick = 0.0075;
      rollVel = 0.92;
      trauma = 0.12;
      fovKick = 0.52;
    } else if (weaponId === 'pistol9mm') {
      pitchKick = 0.025;
      yawKick = 0.0105;
      rollVel = 1.18;
      trauma = 0.16;
      fovKick = 0.72;
    }

    this.cameraPitchKick = THREE.MathUtils.clamp(
      this.cameraPitchKick + pitchKick * adsScale * (0.95 + Math.random() * 0.10),
      -0.04,
      0.082,
    );
    this.cameraPitchKickVel += pitchKick * 5.8 * adsScale;
    this.cameraYawKick = THREE.MathUtils.clamp(
      this.cameraYawKick + (this.fireShakeSign * 0.65 + jitter * 0.28) * yawKick * adsScale,
      -0.036,
      0.036,
    );
    this.cameraRollKickVel += (this.fireShakeSign * 0.75 + jitter * 0.22) * rollVel * adsScale;
    this.cameraTrauma = Math.min(0.4, this.cameraTrauma + trauma * adsScale);
    this.shotFovKick = Math.min(1.9, this.shotFovKick + fovKick * adsScale);
  }

  /** Smoothly lowers eye stance & tilts camera while hiding/peeking behind cover (no teleport). */
  public setCoverHidePose(hide01: number, peekRollRad: number): void {
    this.coverHideTarget01 = THREE.MathUtils.clamp(hide01, 0, 1);
    this.coverPeekRollTarget = THREE.MathUtils.clamp(peekRollRad, -0.22, 0.22);
  }

  /** Smoothly turns player yaw toward targetYaw along the shortest arc (for parallel-wall cover POV & corner peek). */
  public guideYawToward(targetYaw: number, lambda: number, dt: number): void {
    if (!Number.isFinite(targetYaw)) return;
    const safeDt = Math.max(1 / 240, Math.min(0.05, dt));
    let diff = targetYaw - this.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const alpha = 1 - Math.exp(-lambda * safeDt);
    this.yaw += diff * alpha;
  }

  /** Smoothly guides feet position toward a cover hide or corner-peek point without snapping yaw/pitch. */
  public nudgeFeetToward(targetX: number, targetZ: number, lambda: number, dt: number): void {
    if (!Number.isFinite(targetX) || !Number.isFinite(targetZ)) return;
    const safeDt = Math.max(1 / 240, Math.min(0.05, dt));
    const nextX = THREE.MathUtils.damp(this.feetPos.x, targetX, lambda, safeDt);
    const nextZ = THREE.MathUtils.damp(this.feetPos.z, targetZ, lambda, safeDt);
    const prevX = this.feetPos.x;
    const prevY = this.feetPos.y;
    const prevZ = this.feetPos.z;
    const wr = this.config.wallRun;
    const capsuleH = this.isCrawling ? 0.56 : this.isCrouching ? 1.15 : 1.78;
    _vecC.set((nextX - prevX) / safeDt, 0, (nextZ - prevZ) / safeDt);
    integrateAndResolveCourseCollision(
      this.feetPos,
      _vecC,
      safeDt,
      wr.playerRadiusM,
      capsuleH,
      0,
      this.boxes,
      0,
      this.isGrounded,
      false,
    );
    if (!Number.isFinite(this.feetPos.x) || !Number.isFinite(this.feetPos.z)) {
      this.feetPos.x = prevX;
      this.feetPos.z = prevZ;
    }
    this.feetPos.y = prevY;
  }

  public getConfig(): PlayerKitConfig {
    return this.config;
  }

  public getStance(): 'stand' | 'crouch' | 'crawl' {
    return this.isCrawling ? 'crawl' : this.isCrouching ? 'crouch' : 'stand';
  }

  public triggerMeleeCommitStep(dirX: number, dirZ: number, stepSpeedMps = 5.4, durationSec = 0.14): void {
    const len = Math.hypot(dirX, dirZ);
    if (len < 1e-4) return;
    this.meleeCommitVelX = (dirX / len) * stepSpeedMps;
    this.meleeCommitVelZ = (dirZ / len) * stepSpeedMps;
    this.meleeCommitTimer = durationSec;
  }

  public getState(): PlayerKitState {
    return this.stateOut;
  }

  public getParkourExtensionState(): Readonly<WallRunParkourExtensionState> {
    return this.extState;
  }

  public requestPointerLock(): void {
    if (document.pointerLockElement !== this.domElement) {
      void this.domElement.requestPointerLock?.();
    }
  }

  public switchWeapon(id: PlayerWeaponId, _source: PlayerInputSource = 'kbm'): void {
    this.activeWeaponId = id;
    this.stateOut.weaponId = id;
    this.stateOut.weaponLabel = WEAPON_LABELS[id];
  }

  public respawnAtCheckpoint(index?: number): void {
    const cps = this.courseSpec.checkpoints;
    const idx =
      index !== undefined
        ? THREE.MathUtils.clamp(index, 0, Math.max(0, cps.length - 1))
        : this.activeCheckpointIndex;
    const cp = cps[idx];
    if (cp) {
      this.setPoseForVerification(cp.position.x, cp.position.y, cp.position.z, cp.yawRad, 0);
    } else {
      this.setPoseForVerification(
        this.courseSpec.spawnPosition.x,
        this.courseSpec.spawnPosition.y,
        this.courseSpec.spawnPosition.z,
        this.courseSpec.spawnYawRad,
        0,
      );
    }
  }

  private exitWallMode(reason: 'dismount' | 'slideStop'): void {
    if (reason === 'dismount' && this.wallFaceId) {
      this.lastDismountFaceId = this.wallFaceId;
      this.sameWallCooldown = this.config.wallRun.sameWallCooldownSec;
    }
    this.wallMode = 'none';
    this.wallSide = 0;
    this.wallMaterial = null;
    this.wallRunTimer = 0;
    this.wallSlideTimer = 0;
    this.wallPullAwayTimer = 0;
  }

  private beginWallContactWindow(params: {
    faceId: string;
    boxId: string;
    boxTop: number;
    boxBot: number;
    normalX: number;
    normalZ: number;
    contactX: number;
    contactZ: number;
    material: WallMaterialKind;
    isRunnable: boolean;
    isClimbable: boolean;
    incomingSpeed: number;
    incomingDirX: number;
    incomingDirZ: number;
    ledge: LedgeCandidate | null;
    climb: ClimbCandidate | null;
    src: PlayerInputSource;
  }): void {
    this.wallContactWindowActive = true;
    this.wallContactTimer = 0;
    this.wallContactCompression01 = 0;
    this.contactFaceId = params.faceId;
    this.contactBoxId = params.boxId;
    this.contactBoxTop = params.boxTop;
    this.contactBoxBot = params.boxBot;
    this.contactNormalX = params.normalX;
    this.contactNormalZ = params.normalZ;
    this.contactX = params.contactX;
    this.contactZ = params.contactZ;
    this.contactMaterial = params.material;
    this.contactIsRunnable = params.isRunnable;
    this.contactIsClimbable = params.isClimbable;
    this.contactIncomingSpeed = params.incomingSpeed;
    this.contactVerticalVel = this.verticalVel;
    this.contactLedge = params.ledge;
    this.contactClimb = params.climb;

    // Trajectory cleanliness: perpendicular straight-in = 1.0, glancing oblique = lower
    const rawIntoDot = -(params.incomingDirX * params.normalX + params.incomingDirZ * params.normalZ);
    this.contactTrajectoryDot = THREE.MathUtils.clamp(rawIntoDot, 0.12, 1.0);

    // Choose tangent aligned with forward/incoming direction for pure wall-run body lean
    const tAx = -params.normalZ;
    const tAz = params.normalX;
    const alignA = params.incomingDirX * tAx + params.incomingDirZ * tAz;
    const useA = Math.abs(alignA) > 0.08 ? alignA >= 0 : (_vecA.x * tAx + _vecA.z * tAz) >= 0;
    this.contactTangentX = useA ? tAx : -tAx;
    this.contactTangentZ = useA ? tAz : -tAz;

    const rightDot = params.normalX * _vecB.x + params.normalZ * _vecB.z;
    this.wallSide = rightDot >= 0 ? -1 : 1;
    this.wallMaterial = params.material;

    // Ensure no climb state or arms appear during contact window
    this.ledgeState = 'none';
    this.wallMode = 'none';
    this.isSliding = false;
    this.isCrouching = false;
    this.isGrounded = false;
    this.airFallTimer = 0;

    // Arrest steep downward fall at contact so body catches surface for the 200 ms leverage window
    this.verticalVel = THREE.MathUtils.clamp(this.verticalVel * 0.45, -0.55, 4.2);

    this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.14);
    this.emitSoundEvent('wall_mount', params.src, 0.88);
  }

  private executeWindowWallJump(src: PlayerInputSource): void {
    const mv = this.config.movement;
    const wr = this.config.wallRun;
    const u = THREE.MathUtils.clamp(this.wallContactTimer / WALL_CONTACT_WINDOW_SEC, 0, 1);

    // Peak precision right at deepest compression frame (u = 0.5 -> 100 ms)
    const timingQuality = 0.58 + 0.42 * Math.sin(Math.PI * u);
    const trajQuality = 0.35 + 0.65 * this.contactTrajectoryDot;
    const speedNorm = THREE.MathUtils.clamp(this.contactIncomingSpeed / mv.sprintSpeed, 0.25, 1.35);

    // Velocity boost strictly > arrival speed, monotonically scaling with incoming speed & trajectory
    const launchSpeed = Math.max(
      mv.walkSpeed * 1.36,
      this.contactIncomingSpeed * (1.24 + 0.20 * trajQuality + 0.14 * timingQuality),
    );
    // Upward velocity strictly > normal ground jump (mv.jumpVelocity), gaining clear extra height
    const launchUpVel =
      mv.jumpVelocity * (1.18 + 0.20 * speedNorm * trajQuality + 0.10 * timingQuality);

    // Launch outward away from wall + forward/tangent carry
    let lx =
      this.contactNormalX * 0.72 +
      _vecA.x * 0.34 +
      this.contactTangentX * (0.28 * (1 - this.contactTrajectoryDot * 0.5));
    let lz =
      this.contactNormalZ * 0.72 +
      _vecA.z * 0.34 +
      this.contactTangentZ * (0.28 * (1 - this.contactTrajectoryDot * 0.5));
    // Guarantee clean separation away from the wall face
    const outDot = lx * this.contactNormalX + lz * this.contactNormalZ;
    if (outDot < 0.55) {
      lx += this.contactNormalX * (0.55 - outDot);
      lz += this.contactNormalZ * (0.55 - outDot);
    }
    const len = Math.hypot(lx, lz) || 1;
    lx /= len;
    lz /= len;

    this.moveVel.x = lx * launchSpeed;
    this.moveVel.z = lz * launchSpeed;
    this.verticalVel = launchUpVel;
    this.isGrounded = false;
    this.airFallTimer = 0;
    this.airSprintActive = true;

    // Cancel climb completely and lock out re-engaging this same wall face
    const pressElapsedSec = this.wallContactTimer;
    this.wallContactWindowActive = false;
    this.wallContactTimer = 0;
    this.wallContactCompression01 = 0;
    this.ledgeState = 'none';
    this.wallMode = 'none';
    this.lastDismountFaceId = this.contactFaceId;
    this.sameWallCooldown = 0.72;
    this.ledgeCooldown = 0.45;
    this.armClimbLastFaceId = this.contactFaceId;
    this.armClimbSameFaceCooldown = 0.72;

    // Trigger per-loadout wall-jump animation & apex tracking
    const set = LOADOUT_PARKOUR_SETS[this.activeLoadoutId];
    this.wallJumpAnimActive = true;
    this.wallJumpAnimTimer = 0;
    this.wallJumpAnimDuration = set.wallJumpDurationSec;
    this.wallJumpApexTracking = true;
    this.wallJumpStartY = this.feetPos.y;
    this.wallJumpPeakY = this.feetPos.y;
    this.wallJumpCount += 1;
    this.lastWallJumpStats = {
      count: this.wallJumpCount,
      incomingSpeed: this.contactIncomingSpeed,
      launchSpeed,
      launchUpVel,
      normalJumpUpVel: mv.jumpVelocity,
      trajectoryDot: this.contactTrajectoryDot,
      timingQuality01: timingQuality,
      windowElapsedSec: pressElapsedSec,
      climbCancelled: true,
      startY: this.wallJumpStartY,
      peakY: this.wallJumpPeakY,
    };

    // Release knee-bend compression into explosive launch camera kick
    this.wallSide = 0;
    this.jumpLoadBlend = 0;
    this.jumpLoadCamDip = 0;
    this.jumpLoadCamPitch = 0;
    this.cameraPitchKick += 0.032;
    this.cameraRollKickVel += (Math.random() < 0.5 ? -1 : 1) * 1.6;
    this.shotFovKick = Math.min(5.2, this.shotFovKick + 2.8);
    this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.18);
    void wr;
    this.emitSoundEvent('wall_leap', src, 1.0);
  }

  private transitionWindowToLateClimb(src: PlayerInputSource): void {
    const mv = this.config.movement;
    const wr = this.config.wallRun;
    const set = LOADOUT_PARKOUR_SETS[this.activeLoadoutId];

    // Window has strictly closed (>= 200 ms elapsed without jump)
    const armsWaitMs = Math.round(this.wallContactTimer * 1000);
    this.wallContactWindowActive = false;
    this.wallContactTimer = 0;
    this.wallContactCompression01 = 0;

    // Re-check top ledge (strictly capped to realistic mountable height <= 2.35m — no Spider-Man wall scaling!)
    let ledge = this.contactLedge;
    if (!ledge) {
      ledge = detectLedgeGrabCandidate(
        this.feetPos,
        -this.contactNormalX,
        -this.contactNormalZ,
        wr.playerRadiusM,
        1.78,
        this.boxes,
        {
          minRelLedgeHeightM: TRAVERSAL_THRESHOLDS.waistMaxM,
          maxRelLedgeHeightM: 2.35,
          minEdgeDeltaY: 0.16,
          maxReachHoriz: wr.playerRadiusM + 0.72,
        },
      );
    }

    // Momentum score from remaining speed + trajectory into wall + projected height
    const curHoriz = Math.hypot(this.moveVel.x, this.moveVel.z);
    const remSpeed = Math.max(curHoriz, this.contactIncomingSpeed * 0.82);
    const speedScore = THREE.MathUtils.clamp(remSpeed / mv.sprintSpeed, 0, 1.25);
    const trajScore = THREE.MathUtils.clamp(this.contactTrajectoryDot, 0, 1);

    const targetTopY = ledge?.ledgeY ?? this.contactBoxTop;
    const climbSpanY = Math.max(0.6, targetTopY - this.feetPos.y);
    const upwardV = Math.max(0, this.contactVerticalVel);
    const projRiseM = (upwardV * upwardV) / (2 * mv.gravity);
    const projHeightScore = THREE.MathUtils.clamp(
      (projRiseM + Math.max(0, this.feetPos.y) * 0.45) / Math.max(0.85, climbSpanY),
      0,
      1,
    );

    const momentumScore = THREE.MathUtils.clamp(
      0.56 * speedScore + 0.26 * trajScore + 0.18 * projHeightScore,
      0,
      1.25,
    );

    if (ledge) {
      // Continuous 1-motion late climb directly into 'climb' (NO hang stop!)
      // Fast well-angled arrival climbs quick & smooth; slow scrabble climbs noticeably slower;
      // empty hand ('unarmed') is fastest (climbSpeedMultiplier = 1.24).
      const baseDur = THREE.MathUtils.lerp(
        0.42,
        0.19,
        THREE.MathUtils.clamp(momentumScore, 0, 1.1) / 1.1,
      );
      const climbDuration = THREE.MathUtils.clamp(
        baseDur / set.climbSpeedMultiplier,
        0.18,
        0.45,
      );
      this.climbVariant = (this.climbVariant + 1) % 3;
      this.ledgeState = 'climb';
      this.ledgeClimbTimer = 0;
      this.ledgeClimbDuration = climbDuration;
      this.lateClimbSpeedScale = 0.45 / climbDuration;
      this.ledgeStartPos.copy(this.feetPos);
      this.ledgeStandPos.copy(ledge.standFeetPos);
      this.ledgeNormalX = ledge.normalX;
      this.ledgeNormalZ = ledge.normalZ;
      this.ledgeContactX = ledge.contactX;
      this.ledgeContactZ = ledge.contactZ;
      this.ledgeBoxTop = ledge.ledgeY;
      this.moveVel.set(0, 0, 0);
      this.verticalVel = 0;
      this.airFallTimer = 0;

      // Softly align yaw toward ledge if glancing sharply away
      const inwardYaw = Math.atan2(ledge.normalX, ledge.normalZ);
      let yDiff = inwardYaw - this.yaw;
      while (yDiff > Math.PI) yDiff -= Math.PI * 2;
      while (yDiff < -Math.PI) yDiff += Math.PI * 2;
      if (Math.abs(yDiff) > 0.55) {
        this.yaw += yDiff * 0.50;
      }

      this.lateClimbCount += 1;
      this.lastLateClimbStats = {
        count: this.lateClimbCount,
        incomingSpeed: remSpeed,
        trajectoryDot: trajScore,
        projectedHeightScore: projHeightScore,
        momentumScore,
        durationSec: climbDuration,
        speedScale: this.lateClimbSpeedScale,
        loadoutId: this.activeLoadoutId,
        armsWaitMs,
        completed: false,
      };

      this.cameraPitchKick += 0.022;
      this.cameraRollKickVel += 0.45;
      this.emitSoundEvent('ledge_climb', src, 1.0);
      return;
    }

    // Lotty playtest fix: NO Spider-Man free vertical wall scaling (armClimb disabled).
    // Runnable walls transition cleanly into lateral side wall-run; non-runnable tall faces dismount.
    if (this.contactIsRunnable) {
      this.wallMode = 'wallRun';
      this.wallFaceId = this.contactFaceId;
      this.wallNormalX = this.contactNormalX;
      this.wallNormalZ = this.contactNormalZ;
      this.wallTangentX = this.contactTangentX;
      this.wallTangentZ = this.contactTangentZ;
      this.wallMaterial = this.contactMaterial;
      const rightDot = this.contactNormalX * _vecB.x + this.contactNormalZ * _vecB.z;
      this.wallSide = rightDot >= 0 ? -1 : 1;
      this.wallRunTimer = 0;
      this.wallSlideTimer = 0;
      this.wallStepAccum = 0;
      this.wallRunSpeed = THREE.MathUtils.clamp(
        Math.max(wr.minRunSpeed, remSpeed * wr.mountSpeedBoost),
        wr.minRunSpeed,
        wr.maxRunSpeed,
      );
      this.verticalVel = Math.max(this.verticalVel * 0.3, wr.mountUpCarry);
      this.cameraRollKickVel += this.wallSide * 1.4;
      this.emitSoundEvent('wall_step', src, 0.9);
    } else {
      // Tall unrunnable wall with no reachable top ledge: brief lockout (cannot scale vertically)
      this.lastDismountFaceId = this.contactFaceId;
      this.sameWallCooldown = 0.25;
    }
  }

  /**
   * Direct side wall-run check for Sprint + A (Lotty playtest fix):
   * Finds the nearest runnable wall face beside the player so holding sprint
   * and pressing A once immediately launches a lateral side wall-run instead of
   * climbing vertically or getting stuck in ground jump charge. Zero allocations.
   */
  private tryStartDirectSideWallRun(
    src: PlayerInputSource,
    speedHint: number,
  ): boolean {
    const wr = this.config.wallRun;
    const r = wr.playerRadiusM;
    const maxDist = r + wr.mountReachM + 0.34;
    const px = this.feetPos.x;
    const py = this.feetPos.y;
    const pz = this.feetPos.z;

    let bestDist = maxDist;
    let found = false;
    let bestFaceId = '';
    let bestNx = 0;
    let bestNz = 0;
    let bestMat: WallMaterialKind = 'concrete';

    for (let i = 0; i < this.boxes.length; i++) {
      const box = this.boxes[i];
      if (!box.runnable) continue;
      const minY = box.center.y - box.halfExtents.y;
      const maxY = box.center.y + box.halfExtents.y;
      // Wall must be taller than chest height and overlap player torso
      if (maxY < py + 1.35 || minY > py + 1.55) continue;

      const minX = box.center.x - box.halfExtents.x;
      const maxX = box.center.x + box.halfExtents.x;
      const minZ = box.center.z - box.halfExtents.z;
      const maxZ = box.center.z + box.halfExtents.z;

      const cx = Math.max(minX, Math.min(px, maxX));
      const cz = Math.max(minZ, Math.min(pz, maxZ));
      const dx = px - cx;
      const dz = pz - cz;
      const dist = Math.hypot(dx, dz);
      if (dist > bestDist || dist < 1e-4) continue;

      let nx = 0;
      let nz = 0;
      if (Math.abs(dx) >= Math.abs(dz)) {
        nx = dx >= 0 ? 1 : -1;
      } else {
        nz = dz >= 0 ? 1 : -1;
      }

      const faceId = `${box.id}:${nx}:${nz}`;
      if (faceId === this.lastDismountFaceId && this.sameWallCooldown > 0) continue;

      // Side wall-run requires glancing/parallel orientation (not dead-center face-first into wall)
      const intoDot = -(_vecA.x * nx + _vecA.z * nz);
      if (intoDot > 0.84) continue;

      // Also ensure the player has room along the wall tangent
      bestDist = dist;
      bestFaceId = faceId;
      bestNx = nx;
      bestNz = nz;
      bestMat = box.materialKind;
      found = true;
    }

    if (!found) return false;

    const tAx = -bestNz;
    const tAz = bestNx;
    const alignA = tAx * _vecA.x + tAz * _vecA.z;
    const tanX = alignA >= 0 ? tAx : -tAx;
    const tanZ = alignA >= 0 ? tAz : -tAz;

    // Pop slightly off ground if launching straight from a ground sprint
    if (this.isGrounded) {
      this.feetPos.y += 0.14;
    }
    this.isGrounded = false;
    this.isSliding = false;
    this.isCrouching = false;
    this.isCrawling = false;
    this.ledgeState = 'none';
    this.wallContactWindowActive = false;
    this.wallContactTimer = 0;
    this.wallContactCompression01 = 0;
    this.jumpChargeHolding = false;
    this.jumpChargeTime = 0;
    this.jumpCharge01 = 0;
    this.mountPressBufferTimer = 0;

    this.wallMode = 'wallRun';
    this.wallFaceId = bestFaceId;
    this.wallNormalX = bestNx;
    this.wallNormalZ = bestNz;
    this.wallTangentX = tanX;
    this.wallTangentZ = tanZ;
    this.wallMaterial = bestMat;
    const rightDot = bestNx * _vecB.x + bestNz * _vecB.z;
    this.wallSide = rightDot >= 0 ? -1 : 1;
    this.wallRunTimer = 0;
    this.wallSlideTimer = 0;
    this.wallStepAccum = 0;
    this.wallRunChainEligible = false;
    this.wallRunChainTimer = 0;
    this.wallRunJumpChargeHolding = false;
    this.gravPullActive = false;
    this.gravPullHoldTime = 0;
    this.gravPullTapTimer = 0;
    this.wallRunSpeed = THREE.MathUtils.clamp(
      Math.max(wr.minRunSpeed, speedHint * wr.mountSpeedBoost),
      wr.minRunSpeed,
      wr.maxRunSpeed,
    );
    this.verticalVel = Math.max(this.verticalVel * 0.3, wr.mountUpCarry);
    this.airFallTimer = 0;
    this.airSprintActive = true;
    this.cameraRollKickVel += this.wallSide * 1.45;
    this.shotFovKick = Math.min(5.2, this.shotFovKick + 2.2);
    this.emitSoundEvent('wall_mount', src, 0.92);
    return true;
  }

  /**
   * Double-click A short-wall run-up & mount (Lotty playtest):
   * Lets the player run straight up a medium wall just taller than them (1.45m..4.55m)
   * and automatically transition into the existing free-hand mount animation at the top lip.
   * Strictly rejects tall outer/monolith walls (> 4.55m) — NO Spider-Man wall scaling!
   */
  private tryStartDoubleTapWallRunUp(src: PlayerInputSource): boolean {
    const wr = this.config.wallRun;
    const r = wr.playerRadiusM;
    const maxDist = r + 0.78;
    const px = this.feetPos.x;
    const py = this.feetPos.y;
    const pz = this.feetPos.z;

    let bestDist = maxDist;
    let found = false;
    let bestBoxId = '';
    let bestFaceId = '';
    let bestNx = 0;
    let bestNz = 0;
    let bestTopY = 0;
    let bestMat: WallMaterialKind = 'concrete';

    for (let i = 0; i < this.boxes.length; i++) {
      const box = this.boxes[i];
      if (!box.climbable && !box.runnable) continue;
      if (box.pitchRad !== 0) continue;
      const maxY = box.center.y + box.halfExtents.y;
      const relTop = maxY - py;
      // Short/medium wall just taller than player up to balcony height (strictly NOT 10m+ perimeter walls!)
      if (relTop < 1.45 || relTop > 4.55) continue;

      const minX = box.center.x - box.halfExtents.x;
      const maxX = box.center.x + box.halfExtents.x;
      const minZ = box.center.z - box.halfExtents.z;
      const maxZ = box.center.z + box.halfExtents.z;
      const cx = Math.max(minX, Math.min(px, maxX));
      const cz = Math.max(minZ, Math.min(pz, maxZ));
      const dx = px - cx;
      const dz = pz - cz;
      const dist = Math.hypot(dx, dz);
      if (dist > bestDist || dist < 1e-4) continue;

      let nx = 0;
      let nz = 0;
      if (Math.abs(dx) >= Math.abs(dz)) {
        nx = dx >= 0 ? 1 : -1;
      } else {
        nz = dz >= 0 ? 1 : -1;
      }
      // Must be facing reasonably into the wall
      const intoDot = -(_vecA.x * nx + _vecA.z * nz);
      if (intoDot < 0.42) continue;

      // Ensure clear headroom above the wall top so player can mount onto it
      const standX = cx - nx * (r + 0.32);
      const standZ = cz - nz * (r + 0.32);
      if (!isHeadroomClear(standX, maxY + 0.04, standZ, r * 0.85, 1.65, this.boxes)) {
        continue;
      }

      bestDist = dist;
      bestBoxId = box.id;
      bestFaceId = `${box.id}:${nx}:${nz}`;
      bestNx = nx;
      bestNz = nz;
      bestTopY = maxY;
      bestMat = box.materialKind;
      found = true;
    }

    if (!found) return false;

    if (this.isGrounded) {
      this.feetPos.y += 0.14;
    }
    this.isGrounded = false;
    this.isSliding = false;
    this.isCrouching = false;
    this.isCrawling = false;
    this.ledgeState = 'none';
    this.wallContactWindowActive = false;
    this.jumpChargeHolding = false;
    this.wallRunJumpChargeHolding = false;
    this.jumpChargeTime = 0;
    this.jumpCharge01 = 0;
    this.gravPullActive = false;
    this.gravPullHoldTime = 0;
    this.gravPullTapTimer = 0;
    this.mountPressBufferTimer = 0;
    this.jumpDoubleTapTimer = 0;

    this.wallMode = 'wallRunUp';
    this.wallFaceId = bestFaceId;
    this.wallNormalX = bestNx;
    this.wallNormalZ = bestNz;
    this.wallTangentX = -bestNz;
    this.wallTangentZ = bestNx;
    this.wallMaterial = bestMat;
    this.wallSide = 0;
    this.wallRunUpTimer = 0;
    this.wallRunUpTargetTopY = bestTopY;
    this.wallRunUpBoxId = bestBoxId;
    this.wallStepAccum = 0;
    this.verticalVel = THREE.MathUtils.clamp(6.8 + (bestTopY - py) * 0.42, 6.8, 8.6);
    this.moveVel.set(-bestNx * 1.4, 0, -bestNz * 1.4);
    this.airFallTimer = 0;
    this.cameraPitchKick += 0.055;
    this.shotFovKick = Math.min(5.2, this.shotFovKick + 1.8);
    this.emitSoundEvent('wall_run_up', src, 0.96);
    return true;
  }

  /**
   * Direct ledge mount onto reachable crate/platform/balcony edge (<= 2.35m),
   * immediately engaging the existing free-hand mount animation without wall scaling.
   */
  private startDirectLedgeMount(
    ledge: LedgeCandidate,
    remSpeed: number,
    src: PlayerInputSource,
  ): void {
    const mv = this.config.movement;
    const set = LOADOUT_PARKOUR_SETS[this.activeLoadoutId];
    const speedScore = THREE.MathUtils.clamp(remSpeed / mv.sprintSpeed, 0, 1.15);
    const baseDur = THREE.MathUtils.lerp(0.42, 0.24, speedScore / 1.15);
    const climbDuration = THREE.MathUtils.clamp(
      baseDur / set.climbSpeedMultiplier,
      0.22,
      0.44,
    );

    this.climbVariant = (this.climbVariant + 1) % 3;
    this.wallMode = 'none';
    this.wallContactWindowActive = false;
    this.wallContactTimer = 0;
    this.wallContactCompression01 = 0;
    this.jumpChargeHolding = false;
    this.jumpChargeTime = 0;
    this.jumpCharge01 = 0;
    this.isGrounded = false;
    this.isSliding = false;
    this.isCrouching = false;
    this.isCrawling = false;
    this.ledgeState = 'climb';
    this.ledgeClimbTimer = 0;
    this.ledgeClimbDuration = climbDuration;
    this.lateClimbSpeedScale = 0.45 / climbDuration;
    this.ledgeStartPos.copy(this.feetPos);
    this.ledgeStandPos.copy(ledge.standFeetPos);
    this.ledgeNormalX = ledge.normalX;
    this.ledgeNormalZ = ledge.normalZ;
    this.ledgeContactX = ledge.contactX;
    this.ledgeContactZ = ledge.contactZ;
    this.ledgeBoxTop = ledge.ledgeY;
    this.moveVel.set(0, 0, 0);
    this.verticalVel = 0;
    this.airFallTimer = 0;

    const inwardYaw = Math.atan2(ledge.normalX, ledge.normalZ);
    let yDiff = inwardYaw - this.yaw;
    while (yDiff > Math.PI) yDiff -= Math.PI * 2;
    while (yDiff < -Math.PI) yDiff += Math.PI * 2;
    if (Math.abs(yDiff) > 0.55) {
      this.yaw += yDiff * 0.45;
    }

    this.lateClimbCount += 1;
    this.lastLateClimbStats = {
      count: this.lateClimbCount,
      incomingSpeed: remSpeed,
      trajectoryDot: 1,
      projectedHeightScore: 1,
      momentumScore: speedScore,
      durationSec: climbDuration,
      speedScale: this.lateClimbSpeedScale,
      loadoutId: this.activeLoadoutId,
      armsWaitMs: 0,
      completed: false,
    };

    this.cameraPitchKick += 0.022;
    this.cameraRollKickVel += 0.45;
    this.emitSoundEvent('ledge_climb', src, 1.0);
  }

  public update(rawDt: number): void {
    if (this.disposed) return;
    const dt = THREE.MathUtils.clamp(rawDt, 0.001, 0.05);
    this.elapsed += dt;
    if (this.externalControlDisabled) {
      this.mouseDeltaX = 0;
      this.mouseDeltaY = 0;
      return;
    }

    const kb = this.config.keybinds;
    const mv = this.config.movement;
    const sl = this.config.slide;
    const wr = this.config.wallRun;
    const gpCfg = this.config.gamepad;

    // -----------------------------------------------------------------------
    // 0. INPUT POLLING (KEYBOARD + MOUSE + GAMEPAD)
    // -----------------------------------------------------------------------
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
    this.gamepadConnected = pad !== null;

    let moveFwd = (this.isKeyHeld(kb.forward) ? 1 : 0) - (this.isKeyHeld(kb.backward) ? 1 : 0);
    let moveRight = (this.isKeyHeld(kb.right) ? 1 : 0) - (this.isKeyHeld(kb.left) ? 1 : 0);
    let shiftHeld = this.isKeyHeld(kb.sprint);
    const jumpKeyHeld = this.isKeyHeld(kb.jump);
    const crouchKeyHeld = this.isKeyHeld(kb.crouch);

    this.gpJump = false;
    this.gpCrouch = false;
    if (pad) {
      const lx = pad.axes[0] ?? 0;
      const ly = pad.axes[1] ?? 0;
      if (Math.abs(lx) > gpCfg.leftDeadzone) {
        moveRight += THREE.MathUtils.clamp(lx, -1, 1);
      }
      if (Math.abs(ly) > gpCfg.leftDeadzone) {
        moveFwd -= THREE.MathUtils.clamp(ly, -1, 1);
      }
      const rx = pad.axes[2] ?? 0;
      const ry = pad.axes[3] ?? 0;
      if (!this.execMuteLook) {
        if (Math.abs(rx) > gpCfg.rightDeadzone) {
          this.yaw -= rx * this.config.camera.gamepadLookSpeedHip * dt;
        }
        if (Math.abs(ry) > gpCfg.rightDeadzone) {
          this.pitch = THREE.MathUtils.clamp(
            this.pitch - ry * this.config.camera.gamepadLookSpeedHip * 0.85 * dt,
            this.config.camera.pitchMin,
            this.config.camera.pitchMax,
          );
        }
      }
      this.gpJump = pad.buttons[gpCfg.jumpButton]?.pressed ?? false;
      this.gpCrouch = pad.buttons[gpCfg.crouchSlideButton]?.pressed ?? false;
      const sprintPress = pad.buttons[gpCfg.sprintButton]?.pressed ?? false;
      if (sprintPress && !this.gpSprintWas) {
        // Click LS to toggle/latch sprint ON so player never has to hold it down
        this.gpSprintLatched = !this.gpSprintLatched;
        this.gpSprintIdleTimer = 0;
      }
      this.gpSprintWas = sprintPress;
      const padMoveMag = Math.hypot(moveFwd, moveRight);
      // Only clear sprint latch if player truly stops moving on the ground for > 0.32s
      // (never drop latch mid-air, during a wall-run jump, or during quick turns!)
      if (this.gpSprintLatched) {
        if (this.isGrounded && padMoveMag < 0.12 && this.wallMode === 'none') {
          this.gpSprintIdleTimer += dt;
          if (this.gpSprintIdleTimer >= 0.32) {
            this.gpSprintLatched = false;
            this.gpSprintIdleTimer = 0;
          }
        } else {
          this.gpSprintIdleTimer = 0;
        }
        if (this.gpSprintLatched) shiftHeld = true;
      }
    } else {
      this.gpSprintLatched = false;
      this.gpSprintWas = false;
      this.gpSprintIdleTimer = 0;
    }

    moveFwd = THREE.MathUtils.clamp(moveFwd, -1, 1);
    moveRight = THREE.MathUtils.clamp(moveRight, -1, 1);

    // Mouse look
    if (this.pointerLocked && !this.execMuteLook) {
      this.yaw -= this.mouseDeltaX * this.config.camera.mouseSensitivityHip;
      this.pitch = THREE.MathUtils.clamp(
        this.pitch - this.mouseDeltaY * this.config.camera.mouseSensitivityHip,
        this.config.camera.pitchMin,
        this.config.camera.pitchMax,
      );
    }

    const jumpHeld = jumpKeyHeld || this.gpJump;
    const crouchHeld = crouchKeyHeld || this.gpCrouch;
    const jumpJustPressed = jumpHeld && !this.jumpWasDown;
    const crouchJustPressed = crouchHeld && !this.crouchWasDown;
    const crouchJustReleased = !crouchHeld && this.crouchWasDown;
    this.jumpWasDown = jumpHeld;
    this.crouchWasDown = crouchHeld;

    // Track double-click A/Space window (0.36s) for short-wall vertical run-up + mount
    const isDoubleTapJump = jumpJustPressed && this.jumpDoubleTapTimer > 0;
    if (jumpJustPressed) {
      this.jumpDoubleTapTimer = isDoubleTapJump ? 0 : 0.36;
      this.mountPressBufferTimer = 0.24;
      // Forgiving 0.32s pre-landing buffer for drop-landing consecutive momentum jump!
      if (!this.isGrounded && this.wallMode === 'none' && this.ledgeState === 'none') {
        this.preLandJumpBufferTimer = 0.32;
      }
    } else {
      if (this.jumpDoubleTapTimer > 0) {
        this.jumpDoubleTapTimer = Math.max(0, this.jumpDoubleTapTimer - dt);
      }
      if (this.mountPressBufferTimer > 0) {
        this.mountPressBufferTimer = Math.max(0, this.mountPressBufferTimer - dt);
      }
      if (this.preLandJumpBufferTimer > 0) {
        this.preLandJumpBufferTimer = Math.max(0, this.preLandJumpBufferTimer - dt);
      }
    }

    if (this.wallRunChainTimer > 0) {
      this.wallRunChainTimer = Math.max(0, this.wallRunChainTimer - dt);
      if (this.wallRunChainTimer === 0) this.wallRunChainEligible = false;
    }

    const moveSource: PlayerInputSource =
      this.gpJump || this.gpCrouch || this.gpSprintLatched ? 'gamepad' : 'kbm';
    this.lastInputSource = moveSource;

    // Horizontal forward (_vecA) & right (_vecB) unit vectors from yaw
    _vecA.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).normalize();
    _vecB.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).normalize();

    if (this.slideCooldown > 0) this.slideCooldown = Math.max(0, this.slideCooldown - dt);
    if (this.sameWallCooldown > 0) this.sameWallCooldown = Math.max(0, this.sameWallCooldown - dt);
    if (this.ledgeCooldown > 0) this.ledgeCooldown = Math.max(0, this.ledgeCooldown - dt);
    if (this.armClimbCooldown > 0) this.armClimbCooldown = Math.max(0, this.armClimbCooldown - dt);
    if (this.armClimbSameFaceCooldown > 0) {
      this.armClimbSameFaceCooldown = Math.max(0, this.armClimbSameFaceCooldown - dt);
    }

    const horizSpeed = Math.hypot(this.moveVel.x, this.moveVel.z);
    const wantsMoveSprint =
      (shiftHeld || this.gpSprintLatched) && (moveFwd > 0.08 || Math.abs(moveRight) > 0.12);
    if (wantsMoveSprint && (this.isCrawling || this.isCrouching) && !this.isSliding) {
      // Sprint pulls player back upright if overhead allows
      if (isHeadroomClear(this.feetPos.x, this.feetPos.y, this.feetPos.z, wr.playerRadiusM, 1.76, this.boxes)) {
        this.isCrawling = false;
        this.isCrouching = false;
      } else if (isHeadroomClear(this.feetPos.x, this.feetPos.y, this.feetPos.z, wr.playerRadiusM, 1.14, this.boxes)) {
        this.isCrawling = false;
        this.isCrouching = true;
      }
    }

    const isSprinting =
      wantsMoveSprint &&
      !this.isCrouching &&
      !this.isCrawling &&
      !this.isSliding;

    if (this.isGrounded) {
      this.airSprintActive = isSprinting || this.gpSprintLatched || shiftHeld;
    } else if (!shiftHeld && !this.gpSprintLatched && !this.wallRunChainEligible && moveFwd <= 0.1) {
      this.airSprintActive = false;
    }

    const startGroundSlide = (entrySpeed: number, src: PlayerInputSource) => {
      this.isSliding = true;
      this.isCrouching = true;
      this.slideTimer = 0;
      if (entrySpeed > 0.4) {
        this.slideDir.set(this.moveVel.x / entrySpeed, 0, this.moveVel.z / entrySpeed);
        this.slideDir.addScaledVector(_vecA, 0.25).normalize();
      } else {
        this.slideDir.copy(_vecA);
      }
      this.slideSpeed = THREE.MathUtils.clamp(
        Math.max(entrySpeed * sl.boostMultiplier, sl.minBoostSpeed),
        sl.minBoostSpeed * 0.88,
        sl.maxSpeed,
      );
      this.slideLeanSign = moveRight > 0.15 ? 1 : -1;
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.22);
      this.emitSoundEvent('slide', src, 1.0);
    };

    // -----------------------------------------------------------------------
    // 1. WINDOW LAW DECISION: CONTACT JUMP vs GROUND SLIDE vs NORMAL JUMP
    // -----------------------------------------------------------------------
    if (
      !this.wallContactWindowActive &&
      this.wallMode === 'none' &&
      this.ledgeState === 'none' &&
      crouchJustPressed &&
      this.isGrounded &&
      !this.isSliding &&
      this.slideCooldown <= 0 &&
      (shiftHeld || horizSpeed >= mv.walkSpeed * 1.06) &&
      horizSpeed >= sl.minEntrySpeed
    ) {
      startGroundSlide(horizSpeed, moveSource);
    }

    const executeGroundJumpLaunch = (
      fromSlide: boolean,
      src: PlayerInputSource,
      chargeBoostMult = 1.0,
    ) => {
      const cappedMult = THREE.MathUtils.clamp(chargeBoostMult, 1.0, MAX_GROUND_JUMP_BOOST_MULT);
      const lateralSign = Math.abs(moveRight) > 0.35 && !fromSlide ? Math.sign(moveRight) : 0;
      const springSprint = isSprinting || this.sprintBlend > 0.3 || this.gpSprintLatched;
      if (fromSlide) {
        this.isSliding = false;
        this.isCrouching = false;
        this.slideCooldown = sl.cooldown;
        const hopSpeed = THREE.MathUtils.clamp(
          this.slideSpeed * sl.hopSpeedRetention + 1.0 + (cappedMult - 1.0) * 2.2,
          mv.sprintSpeed * 1.18,
          sl.maxSpeed * 1.12,
        );
        this.moveVel.x = this.slideDir.x * hopSpeed;
        this.moveVel.z = this.slideDir.z * hopSpeed;
      } else {
        if ((springSprint || cappedMult > 1.08) && Math.abs(moveFwd) + Math.abs(moveRight) > 0.1) {
          _vecC.set(0, 0, 0).addScaledVector(_vecA, moveFwd).addScaledVector(_vecB, moveRight);
          if (_vecC.lengthSq() > 0.001) {
            _vecC.normalize();
            const lunge = (springSprint ? 2.2 : 0.7) + (cappedMult - 1.0) * 2.8;
            this.moveVel.x += _vecC.x * lunge;
            this.moveVel.z += _vecC.z * lunge;
          }
        }
        if (lateralSign !== 0) {
          this.moveVel.x += _vecB.x * lateralSign * 2.8;
          this.moveVel.z += _vecB.z * lateralSign * 2.8;
        }
      }
      if (fromSlide || springSprint || lateralSign !== 0 || cappedMult > 1.15) {
        this.airSprintActive = true;
      }
      this.isGrounded = false;
      this.airFallTimer = 0;
      this.jumpLoadTimer = -1;
      this.jumpChargeHolding = false;
      this.jumpChargeTime = 0;
      this.jumpCharge01 = 0;
      const baseJumpVel = fromSlide
        ? sl.hopJumpVelocity
        : lateralSign !== 0
          ? mv.jumpVelocity * 1.06
          : mv.jumpVelocity;
      this.verticalVel = baseJumpVel * cappedMult;
      this.cameraPitchKick += (fromSlide ? 0.022 : 0.026) + (cappedMult - 1.0) * 0.035;
      if (lateralSign !== 0) {
        this.cameraRollKickVel -= lateralSign * 1.2;
      }
      this.shotFovKick = Math.min(5.2, this.shotFovKick + 2.1 + (cappedMult - 1.0) * 2.4);
      if (cappedMult > 1.18) {
        this.cameraTrauma = Math.min(1, this.cameraTrauma + (cappedMult - 1.0) * 0.28);
      }
      this.emitSoundEvent('jump', src, Math.min(1.3, (fromSlide ? 1.0 : 0.9) * cappedMult));
    };

    const executeWallRunLeap = (src: PlayerInputSource, chargeBoostMult = 1.0) => {
      const cappedMult = THREE.MathUtils.clamp(chargeBoostMult, 1.0, 1.48);
      const boostSpeed =
        Math.max(this.wallRunSpeed, mv.sprintSpeed) + wr.leapForwardBoost * cappedMult;
      this.moveVel.x =
        this.wallTangentX * boostSpeed + this.wallNormalX * wr.leapOutwardSpeed * (0.9 + 0.15 * cappedMult);
      this.moveVel.z =
        this.wallTangentZ * boostSpeed + this.wallNormalZ * wr.leapOutwardSpeed * (0.9 + 0.15 * cappedMult);
      this.verticalVel = wr.leapUpVelocity * cappedMult;
      this.airFallTimer = 0;
      this.airSprintActive = true;
      this.airPeakY = Math.max(this.airPeakY, this.feetPos.y);
      // Enable zero-press chaining onto the next wall-run!
      this.wallRunChainEligible = true;
      this.wallRunChainTimer = 2.4;
      this.isGrounded = false;
      this.wallRunJumpChargeHolding = false;
      this.jumpChargeHolding = false;
      this.jumpChargeTime = 0;
      this.jumpCharge01 = 0;
      this.cameraPitchKick += 0.024 + (cappedMult - 1.0) * 0.032;
      this.cameraRollKickVel -= this.wallSide * (2.1 + (cappedMult - 1.0) * 1.1);
      this.shotFovKick = Math.min(5.2, this.shotFovKick + 1.8 + (cappedMult - 1.0) * 2.2);
      this.exitWallMode('dismount');
      this.emitSoundEvent('wall_leap', src, Math.min(1.25, cappedMult));
    };

    if (jumpJustPressed) {
      if (this.wallContactWindowActive) {
        // ON-TIME JUMP INSIDE ~200ms WINDOW -> POWERED WALL JUMP (CANCELS CLIMB!)
        this.executeWindowWallJump(moveSource);
        this.wallRunChainEligible = true;
        this.wallRunChainTimer = 2.4;
      } else if (this.wallMode === 'wallRun') {
        // Hold A/Space during wall-run to power-up leap (tap launches immediately on release!)
        this.wallRunJumpChargeHolding = true;
        this.jumpChargeTime = 0;
        this.jumpCharge01 = 0;
        this.jumpChargeSrc = moveSource;
      } else if (this.wallMode === 'wallSlide') {
        const downSpeed = Math.max(0, -this.verticalVel);
        const bounceUp = wr.slideBounceUpBase + downSpeed * wr.slideBounceDownConversion;
        const launchFwd = Math.max(this.wallRunSpeed, wr.slideBounceForwardSpeed);
        this.moveVel.x = this.wallTangentX * launchFwd + this.wallNormalX * wr.slideBounceOutwardSpeed;
        this.moveVel.z = this.wallTangentZ * launchFwd + this.wallNormalZ * wr.slideBounceOutwardSpeed;
        this.verticalVel = bounceUp;
        this.airFallTimer = 0;
        this.airSprintActive = true;
        this.wallRunChainEligible = true;
        this.wallRunChainTimer = 2.4;
        this.isGrounded = false;
        this.exitWallMode('slideStop');
        this.emitSoundEvent('slide_bounce_jump', moveSource, 1.0);
      } else if (this.ledgeState === 'armClimb') {
        // Jump off tall monolith climb
        const kickSpeed = wr.runUpKickBackSpeed + 2.8;
        this.moveVel.set(
          this.ledgeNormalX * kickSpeed + _vecA.x * 2.2,
          0,
          this.ledgeNormalZ * kickSpeed + _vecA.z * 2.2,
        );
        this.verticalVel = wr.leapUpVelocity * 1.08;
        this.airFallTimer = 0;
        this.isGrounded = false;
        this.ledgeState = 'none';
        this.armClimbLastFaceId = this.armClimbFaceId;
        this.armClimbSameFaceCooldown = 0.45;
        this.armClimbCooldown = 0.20;
        this.emitSoundEvent('wall_leap', moveSource, 1.0);
      } else if (this.ledgeState === 'none' && !this.isSliding) {
        // Double-click A facing a short/medium wall (1.45m..4.55m) -> run up & auto-mount its lip!
        const startedWallRunUp =
          isDoubleTapJump && this.tryStartDoubleTapWallRunUp(moveSource);

        // Single A + sprint alongside runnable wall -> direct lateral SIDE WALL-RUN (never climbs vertically!)
        const sprintIntentNow =
          shiftHeld || isSprinting || this.airSprintActive || this.gpSprintLatched;
        const startedSideWallRun =
          !startedWallRunUp &&
          sprintIntentNow &&
          this.tryStartDirectSideWallRun(moveSource, Math.max(horizSpeed, mv.sprintSpeed * 0.88));
        if (!startedWallRunUp && !startedSideWallRun && this.isGrounded) {
          // Begin bending knees & charging superhero jump while A/Space is held; release launches!
          this.jumpChargeHolding = true;
          this.jumpChargeTime = 0;
          this.jumpCharge01 = 0;
          this.jumpChargeFromSlide = this.isSliding;
          this.jumpChargeSrc = moveSource;
        }
      }
    }

    // Power-up jump charge while wall-running (release launches boosted wall-run leap!)
    if (this.wallRunJumpChargeHolding) {
      if (this.wallMode !== 'wallRun') {
        this.wallRunJumpChargeHolding = false;
        this.jumpChargeTime = 0;
        this.jumpCharge01 = 0;
      } else if (jumpHeld && this.wallRunTimer < wr.maxDurationSec - 0.04) {
        this.jumpChargeTime = Math.min(MAX_GROUND_JUMP_CHARGE_SEC, this.jumpChargeTime + dt);
        const rawFrac = THREE.MathUtils.clamp(
          this.jumpChargeTime / MAX_GROUND_JUMP_CHARGE_SEC,
          0,
          1,
        );
        this.jumpCharge01 = THREE.MathUtils.clamp(1 - Math.pow(1 - rawFrac, 2.2), 0, 1);
      } else {
        const boostMult = 1 + 0.48 * this.jumpCharge01;
        executeWallRunLeap(this.jumpChargeSrc, boostMult);
      }
    } else if (this.jumpChargeHolding) {
      if (this.wallContactWindowActive || this.wallMode !== 'none' || this.ledgeState !== 'none') {
        this.jumpChargeHolding = false;
        this.jumpChargeTime = 0;
        this.jumpCharge01 = 0;
      } else if (!this.isGrounded) {
        const boostMult = Math.min(
          MAX_GROUND_JUMP_BOOST_MULT,
          1 + (MAX_GROUND_JUMP_BOOST_MULT - 1) * this.jumpCharge01,
        );
        executeGroundJumpLaunch(this.jumpChargeFromSlide, this.jumpChargeSrc, boostMult);
      } else if (jumpHeld) {
        this.jumpChargeTime = Math.min(MAX_GROUND_JUMP_CHARGE_SEC, this.jumpChargeTime + dt);
        const rawFrac = THREE.MathUtils.clamp(
          this.jumpChargeTime / MAX_GROUND_JUMP_CHARGE_SEC,
          0,
          1,
        );
        // Snappy superhero bend-jump ramp to full height in 0.26s
        this.jumpCharge01 = THREE.MathUtils.clamp(1 - Math.pow(1 - rawFrac, 2.2), 0, 1);
      } else {
        // Released A / Space: launch proportional to hold duration up to hard max boost cap
        const boostMult = Math.min(
          MAX_GROUND_JUMP_BOOST_MULT,
          1 + (MAX_GROUND_JUMP_BOOST_MULT - 1) * this.jumpCharge01,
        );
        executeGroundJumpLaunch(this.jumpChargeFromSlide, this.jumpChargeSrc, boostMult);
      }
    } else {
      this.jumpCharge01 = THREE.MathUtils.damp(this.jumpCharge01, 0, 18, dt);
    }

    // Track wall-jump animation & apex height
    if (this.wallJumpAnimActive) {
      this.wallJumpAnimTimer += dt;
      if (this.wallJumpAnimTimer >= this.wallJumpAnimDuration) {
        this.wallJumpAnimActive = false;
      }
    }
    if (this.wallJumpApexTracking) {
      if (this.feetPos.y > this.wallJumpPeakY) {
        this.wallJumpPeakY = this.feetPos.y;
        if (this.lastWallJumpStats) {
          this.lastWallJumpStats.peakY = this.wallJumpPeakY;
        }
      }
      if (this.isGrounded || this.ledgeState !== 'none') {
        this.wallJumpApexTracking = false;
      }
    }

    // -----------------------------------------------------------------------
    // 2. ACTIVE STATE INTEGRATION (CONTACT WINDOW / LATE CLIMB / WALL / GROUND)
    // -----------------------------------------------------------------------
    if (this.wallContactWindowActive) {
      // STRICTLY NO ARMS DURING THE ~200 ms CONTACT WINDOW
      this.wallContactTimer += dt;
      this.isGrounded = false;
      const uWin = THREE.MathUtils.clamp(this.wallContactTimer / WALL_CONTACT_WINDOW_SEC, 0, 1);
      // Deepest compression frame centered squarely inside the 200 ms window (at u = 0.5 -> 100 ms)
      this.wallContactCompression01 = Math.sin(Math.PI * uWin);

      // Gentle pure wall-run glide along the wall surface while knees load the leverage point
      const tanAlign = this.moveVel.x * this.contactTangentX + this.moveVel.z * this.contactTangentZ;
      const rideSpeed = Math.max(0, Math.abs(tanAlign), this.contactIncomingSpeed * 0.42 * (1 - this.contactTrajectoryDot * 0.65));
      this.moveVel.x = this.contactTangentX * rideSpeed - this.contactNormalX * 1.4;
      this.moveVel.z = this.contactTangentZ * rideSpeed - this.contactNormalZ * 1.4;
      this.verticalVel = THREE.MathUtils.damp(this.verticalVel, 0.35, 9.5, dt);

      if (crouchJustPressed) {
        // Explicit crouch aborts contact cleanly without climbing
        this.wallContactWindowActive = false;
        this.wallContactTimer = 0;
        this.wallContactCompression01 = 0;
        this.lastDismountFaceId = this.contactFaceId;
        this.sameWallCooldown = 0.35;
        this.moveVel.x = this.contactNormalX * 2.2;
        this.moveVel.z = this.contactNormalZ * 2.2;
      } else if (this.wallContactTimer >= WALL_CONTACT_WINDOW_SEC) {
        // WINDOW EXPIRED WITH NO JUMP -> TRANSITION INTO POST-WINDOW LATE CLIMB (OR WALL RUN)
        this.transitionWindowToLateClimb(moveSource);
      }
    } else if (this.ledgeState === 'climb') {
      // ONE CONTINUOUS POST-WINDOW CLIMB & MANTLE (momentum-scaled duration)
      this.ledgeClimbTimer += dt;
      this.isGrounded = false;
      this.isCrouching = false;
      this.isSliding = false;
      this.verticalVel = 0;
      this.moveVel.set(0, 0, 0);

      if (this.pitch > 0.02) {
        this.pitch = THREE.MathUtils.damp(this.pitch, 0.02, 7.5, dt);
      }

      const u = THREE.MathUtils.clamp(this.ledgeClimbTimer / this.ledgeClimbDuration, 0, 1);
      const fullClimbScale = THREE.MathUtils.clamp(
        (this.ledgeStandPos.y - this.ledgeStartPos.y - 0.35) / 1.05,
        0,
        1,
      );
      const loadDip =
        Math.sin(THREE.MathUtils.clamp(u / 0.24, 0, 1) * Math.PI) * -0.022 * fullClimbScale;
      const pullRise = THREE.MathUtils.smoothstep(u, 0.16, 0.56) * 0.56;
      const mantlePressRise = THREE.MathUtils.smoothstep(u, 0.56, 0.88) * 0.44;
      const riseU = pullRise + mantlePressRise;
      const stepU = THREE.MathUtils.smoothstep(u, 0.58, 0.96);

      this.feetPos.x = THREE.MathUtils.lerp(this.ledgeStartPos.x, this.ledgeStandPos.x, stepU);
      this.feetPos.z = THREE.MathUtils.lerp(this.ledgeStartPos.z, this.ledgeStandPos.z, stepU);
      this.feetPos.y = THREE.MathUtils.lerp(this.ledgeStartPos.y, this.ledgeStandPos.y, riseU) + loadDip;

      if (u >= 1) {
        this.feetPos.copy(this.ledgeStandPos);
        this.isGrounded = true;
        this.verticalVel = 0;
        this.airFallTimer = 0;
        this.moveVel.set(0, 0, 0);
        this.landDipY = -0.045;
        this.ledgeState = 'none';
        this.ledgeCooldown = 0.28;
        if (this.lastLateClimbStats) {
          this.lastLateClimbStats.completed = true;
        }
        this.emitSoundEvent('land', moveSource, 0.45);
      }
    } else if (this.ledgeState === 'armClimb') {
      // Tall monolith hand-over-hand climb (speed driven by momentum-scaled armClimbRate)
      this.isGrounded = false;
      this.isCrouching = false;
      this.isSliding = false;
      this.verticalVel = 0;
      this.moveVel.set(0, 0, 0);
      this.armClimbTime += dt;
      this.armClimbEntryErrY = THREE.MathUtils.damp(this.armClimbEntryErrY, 0, 14, dt);

      const RUNG_STEP = 0.62;
      const EYE_TO_HOLD = 1.52;
      const rungYAt = (k: number) =>
        Math.min(this.ledgeBoxTop - 0.015, this.armClimbBoxBot + 0.75 + Math.max(0, k) * RUNG_STEP);

      const tanAlign = this.armClimbTangentX * _vecB.x + this.armClimbTangentZ * _vecB.z;
      const tanSign = tanAlign >= 0 ? 1 : -1;
      const latDelta = moveRight * tanSign * 2.55 * dt;
      this.feetPos.x += this.armClimbTangentX * latDelta;
      this.feetPos.z += this.armClimbTangentZ * latDelta;

      // Continuous climb forward at momentum-scaled armClimbRate unless player actively backs off
      const climbInput = moveFwd < -0.1 ? moveFwd : Math.max(0.75, moveFwd);
      const prevFloor = Math.floor(this.armClimbStep);
      this.armClimbStep += climbInput * this.armClimbRate * dt;
      const minStep = -this.armClimbBaseStep - 0.18;
      if (this.armClimbStep < minStep) this.armClimbStep = minStep;
      const newFloor = Math.floor(this.armClimbStep);
      if (newFloor !== prevFloor) {
        this.cameraPitchKick += (climbInput > 0 ? -1 : 1) * 0.008;
        this.emitSoundEvent('arm_climb_rung', moveSource, 0.85);
      }

      const stepAbs = this.armClimbBaseStep + this.armClimbStep;
      const stepIdx = Math.floor(stepAbs);
      const frac = stepAbs - stepIdx;
      const pullSide: -1 | 1 = ((stepIdx % 2) + 2) % 2 === 0 ? 1 : -1;

      const loadBell =
        frac < 0.18
          ? Math.sin((frac / 0.18) * Math.PI)
          : frac > 0.84
            ? Math.sin(((1 - frac) / 0.16) * Math.PI) * 0.25
            : 0;
      const pullFrac =
        frac <= 0.18 ? 0 : frac >= 0.86 ? 1 : THREE.MathUtils.smoothstep(frac, 0.18, 0.86);

      const startFeetY = rungYAt(stepIdx + 1) - EYE_TO_HOLD;
      const endFeetY = rungYAt(stepIdx + 2) - EYE_TO_HOLD;
      const maxClimbFeetY = this.ledgeBoxTop - 1.62;
      this.feetPos.y = Math.min(
        maxClimbFeetY,
        THREE.MathUtils.lerp(startFeetY, endFeetY, pullFrac) + this.armClimbEntryErrY,
      );

      this.armClimbPhase = (this.armClimbStep + pullFrac * 0.05) * Math.PI;
      const loadMotionScale = Math.min(1, this.armClimbTime * 5);
      this.armClimbCamDip = THREE.MathUtils.damp(
        this.armClimbCamDip,
        -0.028 * loadBell * loadMotionScale,
        18,
        dt,
      );
      this.armClimbCamRoll = THREE.MathUtils.damp(
        this.armClimbCamRoll,
        -pullSide * (0.032 * loadBell + 0.012 * Math.sin(pullFrac * Math.PI)) * loadMotionScale,
        16,
        dt,
      );
      this.armClimbCamPitch = THREE.MathUtils.damp(
        this.armClimbCamPitch,
        0.092 - 0.030 * loadBell,
        12,
        dt,
      );

      // Keep feet locked cleanly flush against monolith face
      for (let i = 0; i < this.boxes.length; i++) {
        const matchedBox = this.boxes[i];
        if (matchedBox.id !== this.armClimbBoxId) continue;
        const dx = this.feetPos.x - matchedBox.center.x;
        const dz = this.feetPos.z - matchedBox.center.z;
        let lx = dx * matchedBox.cosYaw - dz * matchedBox.sinYaw;
        let lz = dx * matchedBox.sinYaw + dz * matchedBox.cosYaw;
        const hx = matchedBox.halfExtents.x;
        const hz = matchedBox.halfExtents.z;
        const lnX = this.ledgeNormalX * matchedBox.cosYaw - this.ledgeNormalZ * matchedBox.sinYaw;
        const lnZ = this.ledgeNormalX * matchedBox.sinYaw + this.ledgeNormalZ * matchedBox.cosYaw;
        if (Math.abs(lnX) >= Math.abs(lnZ)) {
          lx = (lnX >= 0 ? 1 : -1) * hx;
          lz = THREE.MathUtils.clamp(lz, -hz + 0.34, hz - 0.34);
        } else {
          lz = (lnZ >= 0 ? 1 : -1) * hz;
          lx = THREE.MathUtils.clamp(lx, -hx + 0.34, hx - 0.34);
        }
        const cx = matchedBox.center.x + lx * matchedBox.cosYaw + lz * matchedBox.sinYaw;
        const cz = matchedBox.center.z - lx * matchedBox.sinYaw + lz * matchedBox.cosYaw;
        this.armClimbContactX = cx;
        this.armClimbContactZ = cz;
        this.ledgeContactX = cx;
        this.ledgeContactZ = cz;
        this.feetPos.x = cx + this.ledgeNormalX * (wr.playerRadiusM + 0.05);
        this.feetPos.z = cz + this.ledgeNormalZ * (wr.playerRadiusM + 0.05);
        break;
      }

      if (this.feetPos.y >= this.ledgeBoxTop - 1.68 && moveFwd >= -0.05) {
        const topLedge = detectLedgeGrabCandidate(
          this.feetPos,
          -this.ledgeNormalX,
          -this.ledgeNormalZ,
          wr.playerRadiusM,
          1.78,
          this.boxes,
          { minRelLedgeHeightM: TRAVERSAL_THRESHOLDS.waistMaxM, minEdgeDeltaY: 0.15 },
        );
        if (topLedge) {
          this.climbVariant = (this.climbVariant + 1) % 3;
          this.ledgeState = 'climb';
          const set = LOADOUT_PARKOUR_SETS[this.activeLoadoutId];
          this.ledgeClimbDuration = THREE.MathUtils.clamp(0.36 / set.climbSpeedMultiplier, 0.24, 0.48);
          this.ledgeClimbTimer = this.ledgeClimbDuration * 0.24;
          this.ledgeStartPos.copy(this.feetPos);
          this.ledgeStandPos.copy(topLedge.standFeetPos);
          this.ledgeContactX = topLedge.contactX;
          this.ledgeContactZ = topLedge.contactZ;
          this.ledgeBoxTop = topLedge.ledgeY;
          this.armClimbCamRoll = 0;
          this.armClimbCamDip = 0;
          this.armClimbCamPitch = 0;
          this.emitSoundEvent('ledge_climb', moveSource, 1.0);
        }
      } else if (crouchJustPressed || (this.feetPos.y <= this.armClimbBoxBot + 0.05 && moveFwd < -0.1)) {
        this.ledgeState = 'none';
        this.armClimbCamRoll = 0;
        this.armClimbCamDip = 0;
        this.armClimbCamPitch = 0;
        this.armClimbCooldown = 0.28;
        this.armClimbLastFaceId = this.armClimbFaceId;
        this.armClimbSameFaceCooldown = 0.35;
        this.feetPos.x += this.ledgeNormalX * 0.22;
        this.feetPos.z += this.ledgeNormalZ * 0.22;
        this.moveVel.set(this.ledgeNormalX * 1.6, 0, this.ledgeNormalZ * 1.6);
        this.verticalVel = -1.2;
        this.emitSoundEvent('ledge_drop', moveSource, 0.75);
      }
    } else if (this.wallMode === 'wallRunUp') {
      // Double-click A short-wall vertical run-up: scrambles up cleanly and auto-mounts the top lip!
      this.wallRunUpTimer += dt;
      this.verticalVel -= mv.gravity * 0.62 * dt;
      this.moveVel.x = -this.wallNormalX * 1.35;
      this.moveVel.z = -this.wallNormalZ * 1.35;
      this.wallStepAccum += Math.max(0, this.verticalVel) * dt;
      if (this.wallStepAccum >= 0.85) {
        this.wallStepAccum -= 0.85;
        this.emitSoundEvent('wall_step', moveSource, 0.92);
      }
      const distToTop = this.wallRunUpTargetTopY - this.feetPos.y;
      if (distToTop <= 2.25) {
        const topLedge = detectLedgeGrabCandidate(
          this.feetPos,
          -this.wallNormalX,
          -this.wallNormalZ,
          wr.playerRadiusM,
          1.78,
          this.boxes,
          {
            minRelLedgeHeightM: 0.4,
            maxRelLedgeHeightM: 2.38,
            minEdgeDeltaY: 0.2,
            maxReachHoriz: wr.playerRadiusM + 0.85,
          },
        );
        if (topLedge) {
          this.startDirectLedgeMount(topLedge, Math.max(4.5, Math.abs(this.verticalVel)), moveSource);
        } else if (this.verticalVel <= 0.1 || this.wallRunUpTimer > 0.65) {
          this.exitWallMode('dismount');
        }
      } else if (this.verticalVel <= 0.0 || this.wallRunUpTimer > 0.65 || crouchJustPressed) {
        this.exitWallMode('dismount');
      }
    } else if (this.wallMode === 'wallRun') {
      this.wallRunTimer += dt;
      this.wallRunSpeed = Math.max(4.8, this.wallRunSpeed - wr.speedDecayPerSec * dt);
      const frac = THREE.MathUtils.clamp(this.wallRunTimer / wr.maxDurationSec, 0, 1);
      this.verticalVel -= wr.wallGravity * (0.65 + frac * 1.05) * dt;
      this.moveVel.x = this.wallTangentX * this.wallRunSpeed - this.wallNormalX * 1.4;
      this.moveVel.z = this.wallTangentZ * this.wallRunSpeed - this.wallNormalZ * 1.4;

      this.wallStepAccum += this.wallRunSpeed * dt;
      if (this.wallStepAccum >= 1.85) {
        this.wallStepAccum -= 1.85;
        this.emitSoundEvent('wall_step', moveSource, 0.9);
      }

      if (this.wallRunTimer >= wr.maxDurationSec || crouchJustPressed) {
        this.wallRunJumpChargeHolding = false;
        this.wallMode = 'wallSlide';
        this.wallSlideTimer = 0;
        this.wallSlideHeldCrouchEntry = crouchHeld;
        this.emitSoundEvent('wall_slide_start', moveSource, 0.45);
      }
    } else if (this.wallMode === 'wallSlide') {
      this.wallSlideTimer += dt;
      this.wallRunSpeed = THREE.MathUtils.damp(this.wallRunSpeed, 0.5, wr.slideTangentDrag, dt);
      this.verticalVel = Math.max(-wr.slideTerminalSpeed, this.verticalVel - wr.slideGravity * dt);
      this.moveVel.x = this.wallTangentX * this.wallRunSpeed - this.wallNormalX * 1.1;
      this.moveVel.z = this.wallTangentZ * this.wallRunSpeed - this.wallNormalZ * 1.1;

      this.wallParticleAccum += dt;
      if (this.wallParticleAccum >= 0.065 && this.wallMaterial) {
        this.wallParticleAccum = 0;
        this.onWallSlideParticle?.(
          this.feetPos.x - this.wallNormalX * (wr.playerRadiusM * 0.85),
          this.feetPos.y + 0.65,
          this.feetPos.z - this.wallNormalZ * (wr.playerRadiusM * 0.85),
          this.wallNormalX,
          this.wallNormalZ,
          this.wallMaterial,
        );
      }

      if (!crouchHeld) this.wallSlideHeldCrouchEntry = false;
      const wishAway =
        (moveFwd * _vecA.x + moveRight * _vecB.x) * this.wallNormalX +
        (moveFwd * _vecA.z + moveRight * _vecB.z) * this.wallNormalZ;
      this.wallPullAwayTimer = wishAway > 0.55 ? this.wallPullAwayTimer + dt : 0;
      if ((crouchJustPressed && !this.wallSlideHeldCrouchEntry) || this.wallPullAwayTimer > 0.14) {
        this.moveVel.x += this.wallNormalX * 3.4;
        this.moveVel.z += this.wallNormalZ * 3.4;
        this.exitWallMode('slideStop');
      }
    } else if (this.isSliding) {
      this.slideTimer += dt;
      _vecC.copy(_vecA).multiplyScalar(0.78).addScaledVector(_vecB, moveRight * 0.68);
      if (_vecC.lengthSq() > 0.001) {
        _vecC.normalize();
        this.slideDir.lerp(_vecC, 1 - Math.exp(-sl.steerRate * 1.3 * dt)).normalize();
      }
      this.slideSpeed =
        this.slideTimer < sl.surgeDuration
          ? THREE.MathUtils.damp(this.slideSpeed, sl.surgeHoldSpeed, 4.8, dt)
          : THREE.MathUtils.damp(this.slideSpeed, 1.85, sl.drag * 0.92, dt);
      this.moveVel.x = this.slideDir.x * this.slideSpeed;
      this.moveVel.z = this.slideDir.z * this.slideSpeed;
      const releasedEarly = !crouchHeld && this.slideTimer >= sl.minCommitTime;
      if (this.slideTimer >= sl.duration || this.slideSpeed <= sl.minEndSpeed || releasedEarly) {
        this.isSliding = false;
        this.slideCooldown = sl.cooldown;
        this.isCrouching = true;
        this.isCrawling = false;
      }
    } else {
      // STANCE LAW:
      //  - Tap B once -> crouch toggle (tap again to stand, respecting overhead ceiling)
      //  - Hold B while NOT sprinting -> go prone and crawl; release or sprint pops back up
      if (this.isGrounded) {
        if (crouchJustPressed) {
          this.crouchHoldTime = 0;
          this.crouchEnteredHoldCrawl = false;
          this.crawlPendingPopUp = false;
        }
        if (crouchHeld && !shiftHeld) {
          this.crouchHoldTime += dt;
          if (this.crouchHoldTime >= 0.28 && !this.isCrawling) {
            this.isCrawling = true;
            this.isCrouching = true;
            this.crouchEnteredHoldCrawl = true;
            this.crawlPendingPopUp = false;
          }
        }
        if (crouchJustReleased) {
          if (this.crouchEnteredHoldCrawl || this.isCrawling) {
            if (isHeadroomClear(this.feetPos.x, this.feetPos.y, this.feetPos.z, wr.playerRadiusM, 1.76, this.boxes)) {
              this.isCrawling = false;
              this.isCrouching = false;
              this.crawlPendingPopUp = false;
            } else if (isHeadroomClear(this.feetPos.x, this.feetPos.y, this.feetPos.z, wr.playerRadiusM, 1.14, this.boxes)) {
              this.isCrawling = false;
              this.isCrouching = true;
              this.crawlPendingPopUp = false;
            } else {
              this.crawlPendingPopUp = true;
            }
          } else {
            if (this.isCrouching) {
              if (isHeadroomClear(this.feetPos.x, this.feetPos.y, this.feetPos.z, wr.playerRadiusM, 1.76, this.boxes)) {
                this.isCrouching = false;
              }
            } else {
              this.isCrouching = true;
            }
          }
          this.crouchHoldTime = 0;
          this.crouchEnteredHoldCrawl = false;
        } else if (this.crawlPendingPopUp && !crouchHeld) {
          if (isHeadroomClear(this.feetPos.x, this.feetPos.y, this.feetPos.z, wr.playerRadiusM, 1.76, this.boxes)) {
            this.isCrawling = false;
            this.isCrouching = false;
            this.crawlPendingPopUp = false;
          }
        }
      }

      // Honest speed ladder: sprint > run > crouch-walk > crawl
      const crawlSpeed = mv.crouchSpeed * 0.52;
      const maxSpeed = this.isCrawling
        ? crawlSpeed
        : this.isCrouching
          ? mv.crouchSpeed
          : isSprinting
            ? mv.sprintSpeed
            : mv.walkSpeed;
      const hasInput = Math.abs(moveFwd) > 0.01 || Math.abs(moveRight) > 0.01;
      if (this.isGrounded) {
        _vecC.set(0, 0, 0);
        if (hasInput) {
          _vecC.addScaledVector(_vecA, moveFwd).addScaledVector(_vecB, moveRight);
          if (_vecC.lengthSq() > 1) _vecC.normalize();
          const curHoriz = Math.hypot(this.moveVel.x, this.moveVel.z);
          const wishDot =
            curHoriz > 0.6 ? (this.moveVel.x * _vecC.x + this.moveVel.z * _vecC.z) / curHoriz : 1;
          const carrySpeed =
            curHoriz > maxSpeed * 0.96 && wishDot > -0.2
              ? THREE.MathUtils.lerp(maxSpeed, curHoriz * Math.exp(-0.85 * dt), 0.72)
              : maxSpeed;
          _vecC.multiplyScalar(carrySpeed);
          const turnCarveBoost = wishDot < 0.7 ? 1.24 : 1.0;
          const accel = mv.groundAccel * turnCarveBoost;
          this.moveVel.x = THREE.MathUtils.damp(this.moveVel.x, _vecC.x, accel, dt);
          this.moveVel.z = THREE.MathUtils.damp(this.moveVel.z, _vecC.z, accel, dt);
        } else {
          this.moveVel.x = THREE.MathUtils.damp(this.moveVel.x, 0, mv.groundDecel * 0.9, dt);
          this.moveVel.z = THREE.MathUtils.damp(this.moveVel.z, 0, mv.groundDecel * 0.9, dt);
        }
        if (this.meleeCommitTimer > 0) {
          this.meleeCommitTimer = Math.max(0, this.meleeCommitTimer - dt);
          this.moveVel.x = this.meleeCommitVelX;
          this.moveVel.z = this.meleeCommitVelZ;
        }
      } else if (hasInput) {
        _vecC.set(0, 0, 0).addScaledVector(_vecA, moveFwd).addScaledVector(_vecB, moveRight);
        if (_vecC.lengthSq() > 1) _vecC.normalize();
        const curSpeed = Math.hypot(this.moveVel.x, this.moveVel.z);
        const alignDot =
          curSpeed > 0.5 ? (this.moveVel.x * _vecC.x + this.moveVel.z * _vecC.z) / curSpeed : 0;
        const targetAirSpeed =
          curSpeed > maxSpeed && alignDot > -0.35
            ? Math.max(maxSpeed, curSpeed * Math.exp(-mv.airDrag * 0.85 * dt))
            : maxSpeed;
        _vecC.multiplyScalar(targetAirSpeed);
        this.moveVel.x = THREE.MathUtils.damp(this.moveVel.x, _vecC.x, mv.airAccel * 1.18, dt);
        this.moveVel.z = THREE.MathUtils.damp(this.moveVel.z, _vecC.z, mv.airAccel * 1.18, dt);
      } else {
        this.moveVel.x = THREE.MathUtils.damp(this.moveVel.x, 0, mv.airDrag * 0.9, dt);
        this.moveVel.z = THREE.MathUtils.damp(this.moveVel.z, 0, mv.airDrag * 0.9, dt);
      }
    }

    // -----------------------------------------------------------------------
    // 3. INTEGRATE COLLISION + HIP-LEVEL SLIDE-OVERS + WALL CONTACT ENTRY
    // -----------------------------------------------------------------------
    const prevX = this.feetPos.x;
    const prevZ = this.feetPos.z;
    const prevGrounded = this.isGrounded;

    const preMoveVelX = this.moveVel.x;
    const preMoveVelZ = this.moveVel.z;
    const preHorizSpeed = Math.hypot(preMoveVelX, preMoveVelZ);
    const approachDirX = preHorizSpeed > 0.25 ? preMoveVelX / preHorizSpeed : _vecA.x;
    const approachDirZ = preHorizSpeed > 0.25 ? preMoveVelZ / preHorizSpeed : _vecA.z;

    if (this.ledgeState === 'none') {
      if (this.wallMode === 'none' && !this.wallContactWindowActive && !this.isGrounded) {
        // Track highest airborne elevation for drop-landing momentum bounce jump
        if (this.feetPos.y > this.airPeakY) {
          this.airPeakY = this.feetPos.y;
        }

        // AIR GRAVITY PULL (Tap or Hold B / Crouch while airborne):
        //  - Tap B: crisp light downward gravity kick to pull you back down
        //  - Hold B: ramps stronger downward pull the longer you hold until release/landing!
        if (crouchJustPressed) {
          this.verticalVel = Math.min(this.verticalVel - 2.9, -3.2);
          this.gravPullTapTimer = 0.24;
          this.gravPullUsedInAir = true;
          this.cameraPitchKick -= 0.014;
        }
        if (crouchHeld) {
          this.gravPullActive = true;
          this.gravPullHoldTime += dt;
          this.gravPullUsedInAir = true;
        } else {
          this.gravPullActive = false;
          this.gravPullHoldTime = 0;
        }
        if (this.gravPullTapTimer > 0) {
          this.gravPullTapTimer = Math.max(0, this.gravPullTapTimer - dt);
        }

        if (this.verticalVel > 0.85) {
          this.airFallTimer = 0;
          this.verticalVel -= mv.gravity * dt;
        } else if (this.verticalVel >= -0.85) {
          this.airFallTimer += dt * 0.35;
          this.verticalVel -= mv.gravity * 0.72 * dt;
        } else {
          this.airFallTimer += dt;
          const expMult = Math.min(
            mv.fallGravityMaxMult,
            Math.exp(mv.fallGravityExpRate * this.airFallTimer),
          );
          this.verticalVel -= mv.gravity * expMult * dt;
        }

        if (this.gravPullActive) {
          const extraPull = 16.0 + Math.min(64.0, this.gravPullHoldTime * 84.0);
          this.verticalVel = Math.max(-28.0, this.verticalVel - extraPull * dt);
          this.shotFovKick = Math.min(5.2, this.shotFovKick + dt * 4.2);
        } else if (this.gravPullTapTimer > 0) {
          this.verticalVel = Math.max(-24.0, this.verticalVel - 12.5 * dt);
        }
      } else {
        this.airFallTimer = 0;
        this.gravPullActive = false;
        this.gravPullHoldTime = 0;
        this.gravPullTapTimer = 0;
      }

      const prevFallVel = this.verticalVel;
      this.moveVel.y = this.verticalVel;
      const capsuleH = this.isCrawling ? 0.56 : this.isCrouching ? 1.15 : 1.78;
      // Section 1 Traversal Law:
      //  <= 0.50m knee step-up | 0.50-1.10m waist vault | 1.10-1.45m chest step-up scramble (no 2-hand pull, no contact window)
      //  > 1.45m ONLY gets full climb / wall-contact window!
      const allowMountNow = this.mountPressBufferTimer > 0;
      const col = integrateAndResolveCourseCollision(
        this.feetPos,
        this.moveVel,
        dt,
        wr.playerRadiusM,
        capsuleH,
        wr.mountReachM,
        this.boxes,
        TRAVERSAL_THRESHOLDS.chestMaxM,
        this.isGrounded,
        allowMountNow,
      );
      if (col.consumedMountPress) {
        // Consume the A-button press so consecutive hurdles require their own fresh A press!
        this.mountPressBufferTimer = 0;
      }
      // Defect #15: First-person stair camera — step-by-step rise/settle pulse on every stair tread!
      if (col.onStairs && Math.abs(col.stairStepDeltaY) > 0.04) {
        const up = col.stairStepDeltaY > 0;
        this.stairStepSign = -this.stairStepSign;
        // Feel the knee lifting onto the next tread going up, and the drop-and-catch settling going down!
        this.stairCamY = THREE.MathUtils.clamp(
          this.stairCamY + (up ? -0.068 : 0.062),
          -0.11,
          0.11,
        );
        this.stairCamPitch = THREE.MathUtils.clamp(
          this.stairCamPitch + (up ? 0.018 : -0.022),
          -0.045,
          0.045,
        );
        this.stairCamRoll = THREE.MathUtils.clamp(
          this.stairCamRoll + this.stairStepSign * (up ? 0.014 : 0.017),
          -0.032,
          0.032,
        );
        this.stairCameraHoldTimer = 0.24;
      } else if (this.stairCameraHoldTimer > 0) {
        this.stairCameraHoldTimer = Math.max(0, this.stairCameraHoldTimer - dt);
      }

      this.verticalVel = this.moveVel.y;
      this.moveVel.y = 0;
      this.activeClimbCandidate = col.climbCandidate;
      const trav = getActiveTraversalState();
      if (trav.justStarted) {
        this.climbVariant = (this.climbVariant + 1) % 3;
        this.mountPressBufferTimer = 0;
      }

      const launchingWallRun =
        (this.wallMode === 'wallRun' && this.wallRunTimer < 0.18) ||
        (this.wallMode === 'wallRunUp' && this.wallRunUpTimer < 0.16);
      if (col.grounded && !this.wallContactWindowActive && !launchingWallRun) {
        let didDropBounceJump = false;
        if (!prevGrounded) {
          const dropHeight = Math.max(0, this.airPeakY - this.feetPos.y);
          const fallSpeed = Math.abs(prevFallVel);
          const impact = Math.min(1, Math.max(0, (fallSpeed - 2.0) / 11.2));
          const heavyImpact = impact * (0.65 + 0.55 * impact);
          if (this.wallMode !== 'none') {
            this.exitWallMode('slideStop');
          }

          // CONSECUTIVE DROP-LANDING MOMENTUM JUMP (forgiving 0.32s pre-land A window):
          // If dropping from a higher starting point onto a lower object/floor and pressing A
          // right before impact, launch immediately carrying & boosting full momentum!
          if (this.preLandJumpBufferTimer > 0 && dropHeight >= 0.30) {
            this.preLandJumpBufferTimer = 0;
            this.mountPressBufferTimer = 0;
            this.gravPullActive = false;
            this.gravPullHoldTime = 0;
            this.gravPullTapTimer = 0;
            this.gravPullUsedInAir = false;
            this.isCrouching = false;
            this.isCrawling = false;
            this.isSliding = false;
            this.isGrounded = false;
            const dropBonus = Math.min(3.2, dropHeight * 0.72);
            const carriedSpeed = THREE.MathUtils.clamp(
              Math.max(preHorizSpeed, mv.sprintSpeed * 0.98) + dropBonus,
              mv.sprintSpeed,
              sl.maxSpeed * 1.18,
            );
            _vecC.set(0, 0, 0).addScaledVector(_vecA, moveFwd).addScaledVector(_vecB, moveRight);
            let dirX = approachDirX;
            let dirZ = approachDirZ;
            if (_vecC.lengthSq() > 0.04) {
              _vecC.normalize();
              dirX = _vecC.x;
              dirZ = _vecC.z;
            }
            this.moveVel.x = dirX * carriedSpeed;
            this.moveVel.z = dirZ * carriedSpeed;
            const bounceMult = 1.10 + Math.min(0.24, dropHeight * 0.055);
            this.verticalVel = mv.jumpVelocity * bounceMult;
            this.airPeakY = this.feetPos.y;
            this.airSprintActive = true;
            this.airFallTimer = 0;
            this.cameraPitchKick += 0.036;
            this.shotFovKick = Math.min(5.2, this.shotFovKick + 2.8);
            this.emitSoundEvent('slide_bounce_jump', moveSource, 1.05);
            didDropBounceJump = true;
          } else {
            this.landDipY = -0.155 * Math.min(1.15, heavyImpact);
            this.cameraTrauma = Math.min(0.68, this.cameraTrauma + 0.44 * heavyImpact);
            this.cameraPitchKick -= 0.026 * heavyImpact;
            this.emitSoundEvent('land', moveSource, Math.min(1, heavyImpact));
            const landSpeed = Math.max(Math.hypot(this.moveVel.x, this.moveVel.z), preHorizSpeed * 0.92);
            const sprintHeldOnLand = shiftHeld || this.gpSprintLatched || this.airSprintActive;

            // Gravity-pull / sprint landing rule:
            //  - Holding B + sprinting (RS/LS/Shift) on landing -> immediate fast SLIDE!
            //  - Let go of B before landing -> stay upright and keep RUNNING or WALKING cleanly!
            if (
              crouchHeld &&
              (sprintHeldOnLand || landSpeed >= mv.walkSpeed * 1.05) &&
              this.slideCooldown <= 0
            ) {
              startGroundSlide(Math.max(landSpeed, mv.sprintSpeed * 1.08), moveSource);
            } else if (!crouchHeld) {
              this.isCrouching = false;
              this.isCrawling = false;
              if (sprintHeldOnLand && (moveFwd > 0.08 || Math.abs(moveRight) > 0.12)) {
                const keepSpd = Math.max(landSpeed, mv.sprintSpeed * 0.96);
                this.moveVel.x = approachDirX * keepSpd;
                this.moveVel.z = approachDirZ * keepSpd;
              }
            }
            this.gravPullActive = false;
            this.gravPullHoldTime = 0;
            this.gravPullTapTimer = 0;
            this.gravPullUsedInAir = false;
            this.wallRunChainEligible = false;
            this.wallRunChainTimer = 0;
            this.airPeakY = this.feetPos.y;
          }
        }
        if (!didDropBounceJump) {
          this.isGrounded = true;
          this.verticalVel = 0;
          this.airFallTimer = 0;
          this.airPeakY = this.feetPos.y;
        }
      } else {
        if (prevGrounded) {
          this.airPeakY = this.feetPos.y;
        }
        this.isGrounded = false;
      }

      if (this.feetPos.y < this.courseSpec.fallRespawnY) {
        this.respawnAtCheckpoint();
      }

      // INSTANT AIR-SPRINT WALL-RUN + ZERO-PRESS WALL-RUN CHAINING:
      // As long as the player is in the air and sprinting (or chaining off a previous wall-run),
      // automatically engage a lateral side wall-run on runnable walls with ZERO extra A press!
      const airSprintIntent =
        shiftHeld || isSprinting || this.airSprintActive || this.gpSprintLatched;
      if (
        !this.isGrounded &&
        (airSprintIntent || (this.wallRunChainEligible && this.wallRunChainTimer > 0)) &&
        !crouchHeld &&
        !this.wallContactWindowActive &&
        this.wallMode === 'none' &&
        this.ledgeState === 'none' &&
        !this.isSliding &&
        trav.tier === 'none'
      ) {
        this.tryStartDirectSideWallRun(
          moveSource,
          Math.max(preHorizSpeed, horizSpeed, mv.sprintSpeed * 0.92),
        );
      }

      // Check Side Wall-Run vs Reachable Ledge Mount ONLY on a fresh A/Space press:
      //  - Side wall-run (sprint + A alongside runnable wall) runs LATERALLY, NEVER climbs vertically!
      //  - Ledge mount is strictly capped to realistic reachable ledges (<= 2.35m) — NO Spider-Man wall scaling!
      if (
        this.mountPressBufferTimer > 0 &&
        !this.wallContactWindowActive &&
        this.wallMode === 'none' &&
        this.ledgeState === 'none' &&
        !this.isSliding &&
        trav.tier === 'none'
      ) {
        const sprintIntent = shiftHeld || isSprinting || this.airSprintActive || this.gpSprintLatched;

        // 1) If sprinting alongside a runnable wall, prioritize lateral SIDE WALL-RUN first
        const engagedSideRun =
          sprintIntent &&
          this.tryStartDirectSideWallRun(
            moveSource,
            Math.max(preHorizSpeed, horizSpeed, mv.sprintSpeed * 0.85),
          );

        if (!engagedSideRun) {
          // 2) Reachable ledge mount (1.45m .. 2.35m above feet ONLY — cannot scale tall walls!)
          const ledge =
            this.ledgeCooldown <= 0
              ? detectLedgeGrabCandidate(
                  this.feetPos,
                  approachDirX,
                  approachDirZ,
                  wr.playerRadiusM,
                  1.78,
                  this.boxes,
                  {
                    minRelLedgeHeightM: TRAVERSAL_THRESHOLDS.chestMaxM,
                    maxRelLedgeHeightM: 2.35,
                    minEdgeDeltaY: 0.45,
                    maxReachHoriz: wr.playerRadiusM + 0.62,
                  },
                )
              : null;

          if (ledge) {
            const faceId = `${ledge.boxId}:${Math.round(ledge.normalX)}:${Math.round(ledge.normalZ)}`;
            const sameBlocked = faceId === this.lastDismountFaceId && this.sameWallCooldown > 0;
            const intoDot = -(approachDirX * ledge.normalX + approachDirZ * ledge.normalZ);
            const facingDot = -(_vecA.x * ledge.normalX + _vecA.z * ledge.normalZ);
            const wantsMount =
              (!this.isGrounded && (intoDot > 0.16 || facingDot > 0.30)) ||
              (this.isGrounded && facingDot > 0.35 && (moveFwd > 0.1 || preHorizSpeed >= 0.35));

            if (!sameBlocked && wantsMount) {
              this.mountPressBufferTimer = 0;
              this.startDirectLedgeMount(
                ledge,
                Math.max(preHorizSpeed, horizSpeed, 2.0),
                moveSource,
              );
            }
          } else if (col.wallCandidate && !this.isGrounded) {
            // 3) Mid-air runnable wall contact -> lateral wall-run (never vertical armClimb!)
            const wc = col.wallCandidate;
            const faceId = wc.faceId;
            const sameBlocked = faceId === this.lastDismountFaceId && this.sameWallCooldown > 0;
            const relHeight = wc.boxTop - this.feetPos.y;
            if (!sameBlocked && relHeight > TRAVERSAL_THRESHOLDS.chestMaxM && preHorizSpeed >= 2.2) {
              this.mountPressBufferTimer = 0;
              this.tryStartDirectSideWallRun(moveSource, Math.max(preHorizSpeed, horizSpeed, wr.minRunSpeed));
            }
          }
        }
      } else if (this.wallMode === 'wallRun' || this.wallMode === 'wallSlide') {
        // While side wall-running, do NOT convert into climbing up the same wall face!
        // Only mount a DIFFERENT reachable ledge ahead if the player is looking squarely at it.
        const activeWallBoxId = this.wallFaceId.split(':')[0];
        const wallLedge =
          this.ledgeCooldown <= 0 && this.wallRunTimer > 0.18
            ? detectLedgeGrabCandidate(
                this.feetPos,
                _vecA.x,
                _vecA.z,
                wr.playerRadiusM,
                1.78,
                this.boxes,
                {
                  minRelLedgeHeightM: TRAVERSAL_THRESHOLDS.chestMaxM,
                  maxRelLedgeHeightM: 2.25,
                  minEdgeDeltaY: 0.35,
                  maxReachHoriz: wr.playerRadiusM + 0.56,
                },
              )
            : null;
        if (
          wallLedge &&
          wallLedge.boxId !== activeWallBoxId &&
          -(_vecA.x * wallLedge.normalX + _vecA.z * wallLedge.normalZ) > 0.65
        ) {
          this.exitWallMode('dismount');
          this.startDirectLedgeMount(
            wallLedge,
            Math.max(preHorizSpeed, horizSpeed, 3.0),
            moveSource,
          );
        } else {
          const wc = col.wallCandidate;
          if (!wc) {
            this.moveVel.x = this.wallTangentX * this.wallRunSpeed;
            this.moveVel.z = this.wallTangentZ * this.wallRunSpeed;
            this.exitWallMode('dismount');
          } else {
            this.wallNormalX = wc.normalX;
            this.wallNormalZ = wc.normalZ;
            this.wallMaterial = wc.materialKind;
            const tAx = -wc.normalZ;
            const tAz = wc.normalX;
            const alignA = tAx * this.wallTangentX + tAz * this.wallTangentZ;
            this.wallTangentX = alignA >= 0 ? tAx : -tAx;
            this.wallTangentZ = alignA >= 0 ? tAz : -tAz;
            const rightDot = wc.normalX * _vecB.x + wc.normalZ * _vecB.z;
            this.wallSide = rightDot >= 0 ? -1 : 1;
          }
        }
      }
    }

    // Ground footsteps
    const frameDist = Math.hypot(this.feetPos.x - prevX, this.feetPos.z - prevZ);
    if (
      this.isGrounded &&
      !this.isSliding &&
      this.wallMode === 'none' &&
      !this.wallContactWindowActive &&
      frameDist > 0.001
    ) {
      const stride = isSprinting ? mv.footstepDistanceSprint : mv.footstepDistanceWalk;
      this.footstepAccum += frameDist;
      if (this.footstepAccum >= stride) {
        this.footstepAccum -= stride;
        this.emitSoundEvent(
          'footstep',
          moveSource,
          isSprinting ? 1.0 : this.isCrouching ? 0.35 : 0.68,
        );
      }
    } else if (!this.isGrounded || this.isSliding) {
      this.footstepAccum = 0;
    }

    // -----------------------------------------------------------------------
    // 4. EYE HEIGHT, LANDING/CONTACT COMPRESSION & BLENDS
    // -----------------------------------------------------------------------
    const travNow = getActiveTraversalState();
    let targetEyeHeight = this.isSliding
      ? mv.slideEyeHeight
      : this.isCrawling
        ? 0.44
        : this.isCrouching
          ? mv.crouchEyeHeight
          : mv.standEyeHeight;
    this.extState.isCrawling = this.isCrawling;
    this.extState.stance = this.isCrawling ? 'crawl' : this.isCrouching ? 'crouch' : 'stand';
    if (travNow.tier === 'vault') {
      targetEyeHeight = THREE.MathUtils.lerp(
        mv.standEyeHeight,
        mv.slideEyeHeight + 0.08,
        Math.sin(travNow.progress01 * Math.PI),
      );
    } else if (this.ledgeState === 'climb') {
      const cu = THREE.MathUtils.clamp(this.ledgeClimbTimer / this.ledgeClimbDuration, 0, 1);
      const crouchIn = THREE.MathUtils.smoothstep(cu, 0.22, 0.58);
      const standOut = THREE.MathUtils.smoothstep(cu, 0.72, 1.0);
      targetEyeHeight = THREE.MathUtils.lerp(targetEyeHeight, 0.84, crouchIn * (1 - standOut));
    }
    if (this.ledgeState !== 'armClimb') {
      this.armClimbCamDip = THREE.MathUtils.damp(this.armClimbCamDip, 0, 14, dt);
      this.armClimbCamRoll = THREE.MathUtils.damp(this.armClimbCamRoll, 0, 14, dt);
      this.armClimbCamPitch = THREE.MathUtils.damp(this.armClimbCamPitch, 0, 14, dt);
    }
    this.coverHideBlend = THREE.MathUtils.damp(this.coverHideBlend, this.coverHideTarget01, 11.5, dt);
    this.coverPeekRoll = THREE.MathUtils.damp(this.coverPeekRoll, this.coverPeekRollTarget, 12.0, dt);
    if (this.coverHideBlend > 0.005) {
      targetEyeHeight = THREE.MathUtils.lerp(
        targetEyeHeight,
        Math.min(targetEyeHeight, mv.crouchEyeHeight * 0.88),
        this.coverHideBlend,
      );
    }
    this.playerEyeHeight = THREE.MathUtils.damp(
      this.playerEyeHeight,
      targetEyeHeight,
      this.ledgeState === 'climb' ? 14.5 : this.isSliding ? 15.5 : 10.5,
      dt,
    );

    // Bend-down jump charge OR Wall-Contact Landing Impact Compression
    const groundChargeActive = this.jumpChargeHolding && this.isGrounded;
    const groundChargeCurve = groundChargeActive ? this.jumpCharge01 : 0;

    // Inside the ~200 ms wall-contact window, compression01 drives visible knee bend & camera compression!
    const contactLoad = this.wallContactWindowActive ? this.wallContactCompression01 : 0;
    const targetKneeLoad = Math.max(groundChargeCurve, contactLoad);
    const targetCamDip = this.wallContactWindowActive
      ? -0.175 * contactLoad
      : groundChargeActive
        ? -0.44 * groundChargeCurve
        : 0;
    const targetCamPitch = this.wallContactWindowActive
      ? -0.052 * contactLoad
      : groundChargeActive
        ? -0.095 * groundChargeCurve
        : 0;

    this.jumpLoadBlend = THREE.MathUtils.damp(
      this.jumpLoadBlend,
      targetKneeLoad,
      this.wallContactWindowActive ? 46 : groundChargeActive ? 22 : 24,
      dt,
    );
    this.jumpLoadCamDip = THREE.MathUtils.damp(
      this.jumpLoadCamDip,
      targetCamDip,
      this.wallContactWindowActive ? 46 : groundChargeActive ? 20 : 22,
      dt,
    );
    this.jumpLoadCamPitch = THREE.MathUtils.damp(
      this.jumpLoadCamPitch,
      targetCamPitch,
      this.wallContactWindowActive ? 44 : groundChargeActive ? 18 : 20,
      dt,
    );
    this.landDipY = THREE.MathUtils.damp(this.landDipY, 0, 12.5, dt);

    this.playerPos.set(
      this.feetPos.x,
      this.feetPos.y + this.playerEyeHeight + this.jumpLoadCamDip + this.armClimbCamDip,
      this.feetPos.z,
    );

    // Strictly ZERO climb blends while wallContactWindowActive or hip-level vault!
    const isClimbingLedge = !this.wallContactWindowActive && this.ledgeState === 'climb';
    const isClimbingArm = !this.wallContactWindowActive && this.ledgeState === 'armClimb';
    const isWallRunState = this.wallMode === 'wallRun';

    this.slideBlend = THREE.MathUtils.damp(this.slideBlend, this.isSliding ? 1 : 0, 14, dt);
    this.crouchBlend = THREE.MathUtils.damp(this.crouchBlend, this.isCrouching ? 1 : 0, 10, dt);
    this.wallContactBlend = THREE.MathUtils.damp(
      this.wallContactBlend,
      this.wallContactWindowActive ? 1 : 0,
      this.wallContactWindowActive ? 36 : 16,
      dt,
    );
    this.wallJumpBlend = THREE.MathUtils.damp(
      this.wallJumpBlend,
      this.wallJumpAnimActive ? 1 : 0,
      this.wallJumpAnimActive ? 28 : 13,
      dt,
    );
    // Keep wallRunBlend soft-active during wallContactWindowActive so legs/body read as pure wall-run!
    this.wallRunBlend = THREE.MathUtils.damp(
      this.wallRunBlend,
      isWallRunState || this.wallContactWindowActive ? 1 : 0,
      13,
      dt,
    );
    this.wallRunUpBlend = THREE.MathUtils.damp(
      this.wallRunUpBlend,
      this.wallMode === 'wallRunUp' ? 1 : 0,
      14,
      dt,
    );
    this.wallSlideBlend = THREE.MathUtils.damp(
      this.wallSlideBlend,
      this.wallMode === 'wallSlide' ? 1 : 0,
      11.5,
      dt,
    );
    this.ledgeBlend = this.wallContactWindowActive
      ? 0
      : THREE.MathUtils.damp(this.ledgeBlend, isClimbingLedge ? 1 : 0, isClimbingLedge ? 26 : 14, dt);
    this.armClimbBlend = this.wallContactWindowActive
      ? 0
      : THREE.MathUtils.damp(this.armClimbBlend, isClimbingArm ? 1 : 0, isClimbingArm ? 26 : 14, dt);

    const liveHorizSpeed = Math.hypot(this.moveVel.x, this.moveVel.z);
    this.sprintBlend = THREE.MathUtils.damp(
      this.sprintBlend,
      isSprinting && (this.isGrounded || isWallRunState) && liveHorizSpeed > mv.walkSpeed * 1.02
        ? 1
        : 0,
      8.0,
      dt,
    );

    const speedRatio = Math.min(1.45, liveHorizSpeed / mv.walkSpeed);
    if ((this.isGrounded || isWallRunState || this.wallContactWindowActive) && !this.isSliding && speedRatio > 0.04) {
      this.walkPhase += dt * (6.4 + speedRatio * 3.4);
    }

    // -----------------------------------------------------------------------
    // 5. CAMERA FOV, HANDHELD DRIFT, GAIT BOB & PARKOUR ROLL/PITCH
    // -----------------------------------------------------------------------
    const targetFovBonus =
      (this.slideBlend * sl.fovBonus +
        this.sprintBlend * sl.sprintFovBonus +
        this.wallRunBlend * wr.fovBonusDeg +
        this.wallJumpBlend * 3.5);
    this.dynamicFovBonus = THREE.MathUtils.damp(this.dynamicFovBonus, targetFovBonus, 10, dt);
    this.shotFovKick = THREE.MathUtils.damp(this.shotFovKick, 0, 26, dt);
    const targetFov = this.config.camera.hipFov + this.dynamicFovBonus + this.shotFovKick;
    if (Math.abs(this.camera.fov - targetFov) > 0.01) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }

    const targetWallCamRoll =
      this.wallMode === 'wallRun'
        ? this.wallSide * wr.cameraRollRad
        : this.wallContactWindowActive
          ? this.wallSide * wr.cameraRollRad * 0.72
          : this.wallMode === 'wallSlide'
            ? this.wallSide * wr.slideCameraRollRad
            : 0;
    this.wallCamRoll = THREE.MathUtils.damp(this.wallCamRoll, targetWallCamRoll, 11.5, dt);

    // Muse game-feel pass: recoil springs softened (pitch 185/19 → 150/21,
    // roll 210/24 → 175/26) so the camera RIDES the punch — powerful but
    // smooth — and the trauma jitter amplitudes are cut ~40% with a faster
    // trauma decay (6.5 → 7.5/s). The kick itself is untouched.
    this.cameraPitchKickVel += (-this.cameraPitchKick * 150 - this.cameraPitchKickVel * 21) * dt;
    this.cameraPitchKick = THREE.MathUtils.clamp(
      this.cameraPitchKick + this.cameraPitchKickVel * dt,
      -0.04,
      0.085,
    );
    this.cameraRollKickVel += (-this.cameraRollKick * 175 - this.cameraRollKickVel * 26) * dt;
    this.cameraRollKick = THREE.MathUtils.clamp(
      this.cameraRollKick + this.cameraRollKickVel * dt,
      -0.055,
      0.055,
    );
    this.cameraYawKick = THREE.MathUtils.damp(this.cameraYawKick, 0, 15, dt);
    this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 7.5);
    const shakeMag = this.cameraTrauma * this.cameraTrauma;
    const traumaPitch =
      shakeMag * (0.009 * Math.sin(this.elapsed * 42.0) + 0.0036 * Math.cos(this.elapsed * 67.0));
    const traumaYaw =
      shakeMag * (0.006 * Math.cos(this.elapsed * 37.0) + 0.003 * Math.sin(this.elapsed * 59.0));
    const traumaRoll =
      shakeMag * (0.012 * Math.sin(this.elapsed * 34.0 + 1.1) + 0.0048 * Math.cos(this.elapsed * 53.0));

    const camSwayMask = 1 - this.slideBlend * 0.4;
    const handheldPitch =
      (Math.sin(this.elapsed * 1.42) * 0.0026 + Math.sin(this.elapsed * 2.88 + 1.2) * 0.0011) *
      camSwayMask;
    const handheldYaw =
      (Math.cos(this.elapsed * 1.08 + 0.5) * 0.0021 + Math.sin(this.elapsed * 2.28) * 0.0009) *
      camSwayMask;
    const handheldRoll =
      (Math.sin(this.elapsed * 0.90 + 0.8) * 0.0052 + Math.cos(this.elapsed * 2.10) * 0.0019) *
      camSwayMask;

    const lateralSpeed = this.moveVel.x * _vecB.x + this.moveVel.z * _vecB.z;
    this.strafeCamRoll = THREE.MathUtils.damp(
      this.strafeCamRoll,
      THREE.MathUtils.clamp(-lateralSpeed * 0.0072, -0.026, 0.026) *
        (1 - this.slideBlend) *
        (1 - Math.max(this.wallRunBlend, this.wallSlideBlend)),
      11,
      dt,
    );

    const stepBobMask =
      (this.isGrounded || this.wallMode === 'wallRun' ? 1 : 0) *
      (1 - this.slideBlend) *
      (1 - this.wallSlideBlend);
    const walkWeight = THREE.MathUtils.clamp(speedRatio, 0, 1.0);
    const sprintBoost = THREE.MathUtils.lerp(1.0, 1.52, this.sprintBlend);

    const gaitDropWave =
      Math.sin(this.walkPhase * 2) * 0.72 + Math.sin(this.walkPhase * 4 - 0.65) * 0.28;
    const walkBobY = gaitDropWave * 0.025 * walkWeight * sprintBoost * stepBobMask;
    const walkBobX = Math.cos(this.walkPhase) * (0.014 + this.sprintBlend * 0.011) * walkWeight * stepBobMask;
    const walkBobRoll =
      Math.cos(this.walkPhase) * (0.0075 + this.sprintBlend * 0.0085) * walkWeight * stepBobMask;
    const walkBobPitch =
      (-Math.abs(Math.sin(this.walkPhase)) * 0.0055 * (1 + this.sprintBlend * 0.75) +
        Math.sin(this.walkPhase * 2 - 0.4) * 0.0038) *
      walkWeight *
      stepBobMask;
    const walkBobYaw =
      Math.sin(this.walkPhase) * (0.0032 + this.sprintBlend * 0.0042) * walkWeight * stepBobMask;
    const sprintForwardPitch = -0.012 * this.sprintBlend * stepBobMask;

    const dYaw = this.yaw - this.prevYaw;
    const dPitch = this.pitch - this.prevPitch;
    this.prevYaw = this.yaw;
    this.prevPitch = this.pitch;
    this.blurVelX = THREE.MathUtils.damp(
      this.blurVelX,
      THREE.MathUtils.clamp((dYaw / Math.max(0.006, dt)) * 0.00125 + lateralSpeed * 0.00035, -0.0115, 0.0115),
      26,
      dt,
    );
    this.blurVelY = THREE.MathUtils.damp(
      this.blurVelY,
      THREE.MathUtils.clamp((-dPitch / Math.max(0.006, dt)) * 0.00115, -0.0105, 0.0105),
      26,
      dt,
    );
    this.mouseDeltaX = THREE.MathUtils.damp(this.mouseDeltaX, 0, 22, dt);
    this.mouseDeltaY = THREE.MathUtils.damp(this.mouseDeltaY, 0, 22, dt);

    const wallLeanCamX = -this.wallSide * (this.wallRunBlend * 0.065 + this.wallSlideBlend * 0.105);
    const camRightOff = walkBobX + wallLeanCamX + Math.cos(this.elapsed * 0.85) * 0.0022 * camSwayMask;
    const slideVibration =
      (this.slideBlend + this.wallSlideBlend * 0.8) * Math.sin(this.elapsed * 46) * 0.0032;

    // Defect #15: First-person stair camera — damp step-by-step rise/settle, pitch nod, and weight-shift roll
    this.stairCamY = THREE.MathUtils.damp(this.stairCamY, 0, 14, dt);
    this.stairCamPitch = THREE.MathUtils.damp(this.stairCamPitch, 0, 13, dt);
    this.stairCamRoll = THREE.MathUtils.damp(this.stairCamRoll, 0, 12, dt);

    this.camera.position.set(
      this.playerPos.x + _vecB.x * camRightOff,
      this.playerPos.y +
        walkBobY +
        slideVibration +
        this.landDipY +
        this.stairCamY +
        Math.sin(this.elapsed * 1.6) * 0.0036,
      this.playerPos.z + _vecB.z * camRightOff,
    );

    const climbProg =
      this.ledgeState === 'climb'
        ? THREE.MathUtils.clamp(this.ledgeClimbTimer / this.ledgeClimbDuration, 0, 1)
        : 0;
    const mantleLookDown =
      this.ledgeState === 'climb'
        ? THREE.MathUtils.smoothstep(climbProg, 0.28, 0.60) *
          (1 - THREE.MathUtils.smoothstep(climbProg, 0.78, 1.0))
        : 0;
    const climbCamPitch =
      this.ledgeState === 'climb'
        ? -0.48 * mantleLookDown -
          0.032 * Math.sin(THREE.MathUtils.clamp(climbProg / 0.28, 0, 1) * Math.PI)
        : 0;
    const climbCamRoll =
      this.ledgeState === 'climb'
        ? Math.sin(THREE.MathUtils.clamp((climbProg - 0.16) / 0.56, 0, 1) * Math.PI * 2) * 0.022
        : 0;

    this.camera.rotation.set(
      this.pitch +
        this.cameraPitchKick +
        traumaPitch +
        handheldPitch +
        walkBobPitch +
        sprintForwardPitch +
        this.jumpLoadCamPitch +
        climbCamPitch +
        this.armClimbCamPitch +
        this.stairCamPitch +
        this.slideBlend * sl.cameraPitch,
      this.yaw + this.cameraYawKick + traumaYaw + handheldYaw + walkBobYaw,
      this.strafeCamRoll +
        this.wallCamRoll +
        this.coverPeekRoll +
        walkBobRoll +
        handheldRoll +
        this.cameraRollKick +
        traumaRoll +
        climbCamRoll +
        this.armClimbCamRoll +
        this.stairCamRoll +
        this.slideBlend * this.slideLeanSign * sl.cameraRoll,
    );

    // -----------------------------------------------------------------------
    // 6. FIRST-PERSON LEGS UPDATE (knees bend clearly during 200 ms compression!)
    // -----------------------------------------------------------------------
    const wallCant =
      this.wallMode === 'wallRun' || this.wallContactWindowActive
        ? this.wallSide * 0.15
        : this.wallMode === 'wallSlide'
          ? this.wallSide * 0.18
          : 0;
    let desiredLegsYaw = this.yaw + wallCant;
    if (this.ledgeState === 'climb' || this.ledgeState === 'armClimb') {
      const wallYaw = Math.atan2(this.ledgeNormalX, this.ledgeNormalZ);
      let dWall = wallYaw - this.yaw;
      while (dWall > Math.PI) dWall -= Math.PI * 2;
      while (dWall < -Math.PI) dWall += Math.PI * 2;
      desiredLegsYaw = this.yaw + THREE.MathUtils.clamp(dWall, -0.32, 0.32);
    }
    let yawDiff = desiredLegsYaw - this.legsYaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    this.legsYaw += yawDiff * (1 - Math.exp(-12 * dt));

    this.legs.root.position.copy(this.feetPos);
    this.legs.root.rotation.set(0, this.legsYaw, 0);
    this.legs.update({
      dt,
      elapsed: this.elapsed,
      horizSpeed: liveHorizSpeed,
      verticalVel: this.verticalVel,
      isGrounded: this.isGrounded,
      isSprinting,
      jumpLoad01: this.jumpLoadBlend,
      crouchBlend: this.crouchBlend,
      groundSlideBlend: this.slideBlend,
      wallRunBlend: this.wallRunBlend,
      wallRunUpBlend: this.wallRunUpBlend,
      wallSlideBlend: this.wallSlideBlend,
      wallSide: this.wallSide,
      ledgeBlend: this.ledgeBlend,
      ledgeClimbProgress: climbProg,
      armClimbBlend: this.armClimbBlend,
      armClimbPhase: this.armClimbPhase,
      stridePhase: this.walkPhase,
      eyeHeight: this.playerEyeHeight,
    });

    // -----------------------------------------------------------------------
    // 7. WORLD-SPACE CLIMB HAND SOLVER (ONLY AFTER 200 MS WINDOW CLOSES!)
    // -----------------------------------------------------------------------
    this.updateClimbHandTargets(climbProg);

    // -----------------------------------------------------------------------
    // 8. SYNC TELEMETRY SNAPSHOTS
    // -----------------------------------------------------------------------
    let parkourState: ParkourState = 'ground';
    if (this.ledgeState === 'climb') parkourState = 'ledgeClimb';
    else if (this.ledgeState === 'armClimb') parkourState = 'armClimb';
    else if (this.wallMode === 'wallSlide') parkourState = 'wallSlide';
    else if (this.wallMode === 'wallRunUp') parkourState = 'wallRunUp';
    else if (this.wallMode === 'wallRun' || this.wallContactWindowActive) parkourState = 'wallRun';
    else if (this.isSliding) parkourState = 'slide';
    else if (!this.isGrounded) parkourState = 'air';

    this.extState.loadoutId = this.activeLoadoutId;
    this.extState.wallContactWindowActive = this.wallContactWindowActive;
    this.extState.wallContactElapsedSec = this.wallContactWindowActive ? this.wallContactTimer : 0;
    this.extState.wallContactWindowSec = WALL_CONTACT_WINDOW_SEC;
    this.extState.wallContactCompression01 = this.wallContactWindowActive
      ? this.wallContactCompression01
      : 0;
    this.extState.wallContactBlend = this.wallContactBlend;
    this.extState.wallJumpActive = this.wallJumpAnimActive;
    this.extState.wallJumpBlend = this.wallJumpBlend;
    this.extState.wallJumpProgress01 = this.wallJumpAnimActive
      ? THREE.MathUtils.clamp(this.wallJumpAnimTimer / Math.max(0.05, this.wallJumpAnimDuration), 0, 1)
      : 0;
    this.extState.ledgeClimbProgress01 = climbProg;
    this.extState.lateClimbDurationSec = this.ledgeClimbDuration;
    this.extState.lateClimbSpeedScale = this.lateClimbSpeedScale;
    this.extState.armClimbPhase = this.armClimbPhase;
    this.extState.climbVariant = this.climbVariant;
    this.extState.jumpCharge01 = this.jumpCharge01;
    this.extState.lastWallJump = this.lastWallJumpStats;
    this.extState.lastLateClimb = this.lastLateClimbStats;

    this.stateOut.isSprinting = isSprinting;
    this.stateOut.isCrouching = this.isCrouching;
    this.stateOut.isSliding = this.isSliding;
    this.stateOut.isGrounded = this.isGrounded;
    this.stateOut.isPointerLocked = this.pointerLocked;
    this.stateOut.parkourState = parkourState;
    this.stateOut.wallRunTimer = this.wallContactWindowActive
      ? this.wallContactTimer
      : this.wallRunTimer;
    this.stateOut.wallSide = this.wallSide;
    this.stateOut.wallMaterial = this.wallMaterial;
    this.stateOut.wallSlideTimer = this.wallSlideTimer;
    this.stateOut.speedMps = liveHorizSpeed;
    this.stateOut.gamepadConnected = this.gamepadConnected;
    this.stateOut.position.copy(this.feetPos);
    this.stateOut.yaw = this.yaw;
    this.stateOut.pitch = this.pitch;
    this.stateOut.cameraMotionX = this.blurVelX;
    this.stateOut.cameraMotionY = this.blurVelY;
    this.stateOut.speedBlur =
      THREE.MathUtils.clamp((liveHorizSpeed - mv.walkSpeed * 1.15) / 6.5, 0, 1) * 0.85;

    this.onStateChange?.(this.stateOut);
  }

  private updateClimbHandTargets(climbProg: number): void {
    // Strictly ZERO climb hands during contact window, wall jump, or ground slide
    const trav = getActiveTraversalState();
    if (
      this.wallContactWindowActive ||
      this.wallJumpAnimActive ||
      this.isSliding
    ) {
      this.extState.hasClimbHandPoses = false;
      this.extState.hasStepUpHandPose = false;
      return;
    }

    const buildHandPose = (
      worldPos: THREE.Vector3,
      worldFwd: THREE.Vector3,
      worldUpHint: THREE.Vector3,
      outPos: THREE.Vector3,
      outQuat: THREE.Quaternion,
    ) => {
      outPos.copy(worldPos);
      _vecF.copy(worldFwd).normalize();
      _vecE.crossVectors(worldUpHint, _vecF);
      if (_vecE.lengthSq() < 1e-6) _vecE.set(1, 0, 0);
      _vecE.normalize();
      _vecG.crossVectors(_vecF, _vecE).normalize();
      _matB.makeBasis(_vecE, _vecG, _vecF);
      _quatD.setFromRotationMatrix(_matB);
      outQuat.copy(_quatD);
    };

    // Fast one-handed left-arm platform support during chest step-up OR waist vault
    if ((trav.tier === 'chestStepUp' || trav.tier === 'vault') && this.ledgeState === 'none') {
      this.extState.hasClimbHandPoses = false;
      this.extState.hasStepUpHandPose = true;
      const intoX = -trav.normalX;
      const intoZ = -trav.normalZ;
      const rightX = trav.normalZ;
      const rightZ = -trav.normalX;
      const u = THREE.MathUtils.clamp(trav.progress01, 0, 1);
      const intoDist = u < 0.25
        ? THREE.MathUtils.lerp(0.05, 0.17, THREE.MathUtils.smoothstep(u, 0, 0.25))
        : THREE.MathUtils.lerp(0.17, 0.26, THREE.MathUtils.smoothstep(u, 0.25, 1.0));
      const pressY = Math.sin(u * Math.PI) * 0.022;
      _vecC.set(
        trav.contactX + intoX * intoDist - rightX * 0.155,
        trav.boxTop + 0.046 - pressY,
        trav.contactZ + intoZ * intoDist - rightZ * 0.155,
      );
      _vecD.set(intoX * 0.92 + rightX * 0.12, -0.24 - pressY * 4.5, intoZ * 0.92 + rightZ * 0.12);
      _vecG.set(-rightX * 0.12, 1, -rightZ * 0.12);
      buildHandPose(
        _vecC,
        _vecD,
        _vecG,
        this.extState.leftHandWorldPos,
        this.extState.leftHandWorldQuat,
      );
      const pushFlex = Math.sin(u * Math.PI);
      this.extState.leftElbowRot.set(-0.38 * pushFlex, -0.22 * pushFlex, -0.34 * pushFlex);
      return;
    }

    this.extState.hasStepUpHandPose = false;
    if (this.ledgeState === 'none') {
      this.extState.hasClimbHandPoses = false;
      return;
    }

    this.extState.hasClimbHandPoses = true;
    const intoX = -this.ledgeNormalX;
    const intoZ = -this.ledgeNormalZ;
    const rightX = this.ledgeNormalZ;
    const rightZ = -this.ledgeNormalX;

    if (this.ledgeState === 'armClimb' || this.armClimbBlend > this.ledgeBlend) {
      const RUNG_STEP = 0.62;
      const rungYAt = (k: number) =>
        Math.min(this.ledgeBoxTop - 0.015, this.armClimbBoxBot + 0.75 + Math.max(0, k) * RUNG_STEP);
      const stepAbs = this.armClimbBaseStep + this.armClimbStep;
      const stepIdx = Math.floor(stepAbs);
      const frac = stepAbs - stepIdx;
      const pullSide: -1 | 1 = ((stepIdx % 2) + 2) % 2 === 0 ? 1 : -1;

      const solveArmSide = (sideSign: -1 | 1, outPos: THREE.Vector3, outQuat: THREE.Quaternion) => {
        const isPullingArm = sideSign === pullSide;
        let worldY: number;
        let outOff: number;
        let latOff: number;
        let fwdPitchBias = 0;

        if (isPullingArm) {
          worldY = rungYAt(stepIdx + 1) - 0.032;
          if (frac < 0.18) {
            const lT = THREE.MathUtils.smoothstep(frac, 0, 0.18);
            outOff = THREE.MathUtils.lerp(0.076, 0.084, lT);
            fwdPitchBias = lT * 0.16;
          } else if (frac < 0.86) {
            const pT = THREE.MathUtils.smoothstep(frac, 0.18, 0.86);
            outOff = 0.084 + Math.sin(pT * Math.PI) * 0.014;
            fwdPitchBias = 0.16 + pT * 0.38;
          } else {
            const hT = THREE.MathUtils.smoothstep(frac, 0.86, 1.0);
            outOff = THREE.MathUtils.lerp(0.084, 0.076, hT);
            fwdPitchBias = THREE.MathUtils.lerp(0.54, 0.24, hT);
          }
          latOff = sideSign * 0.19;
        } else {
          const rStartY = rungYAt(stepIdx) - 0.032;
          const rEndY = rungYAt(stepIdx + 2) - 0.032;
          if (frac < 0.18) {
            worldY = rStartY;
            outOff = 0.076;
            latOff = sideSign * 0.19;
          } else if (frac < 0.76) {
            const rT = THREE.MathUtils.smoothstep(frac, 0.18, 0.76);
            const swingOut = Math.sin(rT * Math.PI);
            worldY = THREE.MathUtils.lerp(rStartY, rEndY, rT);
            outOff = 0.078 + swingOut * 0.145;
            latOff = sideSign * (0.19 - swingOut * 0.055);
            fwdPitchBias = -swingOut * 0.12;
          } else {
            const wT = THREE.MathUtils.smoothstep(frac, 0.76, 1.0);
            worldY = rEndY;
            outOff = THREE.MathUtils.lerp(0.088, 0.076, wT);
            latOff = sideSign * 0.19;
          }
        }

        _vecC.set(
          this.armClimbContactX + rightX * latOff + this.ledgeNormalX * outOff,
          Math.min(worldY, this.ledgeBoxTop - 0.015),
          this.armClimbContactZ + rightZ * latOff + this.ledgeNormalZ * outOff,
        );
        const topRimFrac = THREE.MathUtils.smoothstep(_vecC.y, this.ledgeBoxTop - 0.08, this.ledgeBoxTop - 0.015);
        const intoAmt = THREE.MathUtils.clamp(0.42 + fwdPitchBias + topRimFrac * 0.28, 0.22, 0.92);
        const upAmt = THREE.MathUtils.clamp(0.88 - fwdPitchBias * 0.45 - topRimFrac * 0.30, 0.35, 0.96);
        _vecD.set(
          intoX * intoAmt + rightX * (-sideSign * 0.08),
          upAmt,
          intoZ * intoAmt + rightZ * (-sideSign * 0.08),
        );
        _vecG.set(
          this.ledgeNormalX,
          0.16 + fwdPitchBias * 0.45 + topRimFrac * 0.45,
          this.ledgeNormalZ,
        );
        buildHandPose(_vecC, _vecD, _vecG, outPos, outQuat);
      };

      solveArmSide(-1, this.extState.leftHandWorldPos, this.extState.leftHandWorldQuat);
      solveArmSide(1, this.extState.rightHandWorldPos, this.extState.rightHandWorldQuat);
      const cyc = Math.sin(this.armClimbPhase);
      this.extState.leftElbowRot.set(-0.28 + cyc * 0.22, -0.18, -0.36);
      this.extState.rightElbowRot.set(-0.28 - cyc * 0.22, 0.18, 0.36);
      return;
    }

    // Continuous ledge climb hands (world-locked flush on lip / top of ledge)
    const uClimb = THREE.MathUtils.clamp(climbProg, 0, 1);
    const solveLedgeSide = (
      armU: number,
      sideSign: -1 | 1,
      outPos: THREE.Vector3,
      outQuat: THREE.Quaternion,
    ) => {
      let intoDist: number;
      let latDist: number;
      let worldY: number;
      let fwdX: number;
      let fwdY: number;
      let fwdZ: number;
      let upHintX = 0;
      const upHintY = 1;
      let upHintZ = 0;

      if (armU < 0.15) {
        const t = THREE.MathUtils.smoothstep(armU, 0, 0.15);
        intoDist = THREE.MathUtils.lerp(0.04, 0.10, t);
        latDist = sideSign * THREE.MathUtils.lerp(0.165, 0.155, t);
        worldY = this.ledgeBoxTop + THREE.MathUtils.lerp(0.048, 0.044, t);
        const fwdBase = THREE.MathUtils.lerp(0.95, 0.90, t);
        const inSwing = -sideSign * (0.14 * t);
        fwdX = intoX * fwdBase + rightX * inSwing;
        fwdY = THREE.MathUtils.lerp(-0.18, -0.10, t);
        fwdZ = intoZ * fwdBase + rightZ * inSwing;
      } else if (armU < 0.48) {
        const t = THREE.MathUtils.smoothstep(armU, 0.15, 0.48);
        intoDist = THREE.MathUtils.lerp(0.10, 0.195, t);
        latDist = sideSign * THREE.MathUtils.lerp(0.155, 0.155, t);
        worldY = this.ledgeBoxTop + THREE.MathUtils.lerp(0.044, 0.044, t);
        const fwdBase = THREE.MathUtils.lerp(0.90, 0.96, t);
        const inSwing = -sideSign * THREE.MathUtils.lerp(0.14, 0.18, t);
        fwdX = intoX * fwdBase + rightX * inSwing;
        fwdY = THREE.MathUtils.lerp(-0.10, -0.16, t);
        fwdZ = intoZ * fwdBase + rightZ * inSwing;
      } else {
        const t = THREE.MathUtils.smoothstep(Math.min(armU, 0.82), 0.48, 0.82);
        intoDist = THREE.MathUtils.lerp(0.195, 0.27, t);
        latDist = sideSign * THREE.MathUtils.lerp(0.155, 0.175, t);
        worldY = this.ledgeBoxTop + 0.042;
        const fwdBase = THREE.MathUtils.lerp(0.96, 0.92, t);
        const inSwing = -sideSign * THREE.MathUtils.lerp(0.18, 0.08, t);
        fwdX = intoX * fwdBase + rightX * inSwing;
        fwdY = THREE.MathUtils.lerp(-0.16, -0.34, t);
        fwdZ = intoZ * fwdBase + rightZ * inSwing;
        const subtleSup = sideSign * 0.14 * Math.sin(t * Math.PI);
        upHintX = rightX * subtleSup;
        upHintZ = rightZ * subtleSup;
      }

      _vecC.set(
        this.ledgeContactX + intoX * intoDist + rightX * latDist,
        worldY,
        this.ledgeContactZ + intoZ * intoDist + rightZ * latDist,
      );
      _vecD.set(fwdX, fwdY, fwdZ);
      _vecG.set(upHintX, upHintY, upHintZ);
      buildHandPose(_vecC, _vecD, _vecG, outPos, outQuat);
    };

    const uL = THREE.MathUtils.clamp((uClimb - 0.025) / 0.975, 0, 1);
    const uR = THREE.MathUtils.clamp(uClimb / 0.975, 0, 1);
    solveLedgeSide(uL, -1, this.extState.leftHandWorldPos, this.extState.leftHandWorldQuat);
    solveLedgeSide(uR, 1, this.extState.rightHandWorldPos, this.extState.rightHandWorldQuat);
    const pullElbow = Math.sin(uClimb * Math.PI);
    this.extState.leftElbowRot.set(-0.34 * pullElbow, -0.22 * pullElbow, -0.28 * pullElbow);
    this.extState.rightElbowRot.set(-0.34 * pullElbow, 0.22 * pullElbow, 0.28 * pullElbow);
  }

  public dispose(): void {
    this.disposed = true;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('mousemove', this.onMouseMove);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    this.camera.remove(this.vmKeyLight);
    this.camera.remove(this.vmRimLight);
    this.scene.remove(this.legs.root);
    this.legs.dispose();
  }
}

export function createWallRunPlayerController(options: PlayerKitOptions): WallRunPlayerController {
  return new WallRunPlayerController(options);
}
