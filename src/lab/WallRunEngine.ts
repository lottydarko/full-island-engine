import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { FpsAudioSynth } from '../fps/fpsAudio';
import { DEFAULT_PLAYER_CONFIG } from '../fps/playerConfig';
import type { PlayerKitState, PlayerWeaponId } from '../fps/playerKit';
import type { ParkourLoadoutId } from '../sim/loadoutParkourAnims';
import {
  createWallRunPlayerController,
  WallRunPlayerController,
  type WallRunParkourExtensionState,
} from './wallRunPlayerController';
import type { PlayerSoundEventPayload } from '../fps/soundEvents';
import { createCigaretteSmokeRig, type CigaretteSmokeRig } from '../sim/cigaretteRig';
import { Demo2Director, type DemoHudState } from '../sim/demo2Mode';
import { DemoPostBlur, type DemoPostBlurInput } from '../sim/demoPostBlur';
import type { FpsRayTarget } from '../sim/fpsBridge';
import {
  createFpsWeaponView,
  type FpsWeaponViewHandles,
  type SharedWeaponSoundEvent,
} from '../sim/fpsWeaponView';
import {
  createDefaultParkourAnimState,
  type ParkourAnimState,
} from '../sim/parkourAnimState';
import { buildProceduralZombieSystem } from '../sim/proceduralZombies';
import { SharedWeaponFxPool, type SharedWeaponId } from '../sim/sharedWeapon';
import type { ZombieSystemHandles } from '../sim/zombieSystem';
import { buildWallRunCourseSpec, WallMaterialKind } from './courseData';
import {
  buildDemo2Room,
  DEMO2_SPAWN_BOUNDS,
  type Demo2RoomResult,
} from './demo2Room';
import { ParkourFxPool } from './parkourFx';
import { buildWallRunCourseScene, CourseBuildResult } from './WallRunCourse';
import {
  getActiveTraversalState,
  resetActiveTraversalState,
} from './wallRunPhysics';

export interface WallRunTelemetry extends PlayerKitState {
  fps: number;
  frameMs: number;
}

export interface WallRunEngineOptions {
  /** 'lab' = default wall-run lab course; 'demo2' = standalone enclosed room zombie arena. */
  mode?: 'lab' | 'demo2';
  /** When false in demo2 mode, renders the live room immediately and waits for startFight() (click / gamepad A) to spawn wave 1. */
  autoStartWaves?: boolean;
  onDemoHud?: (hud: DemoHudState) => void;
  onDamageFlash?: () => void;
}

export class WallRunEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private envRT: THREE.WebGLRenderTarget;
  private course: CourseBuildResult;
  private fxPool: ParkourFxPool;
  private audio: FpsAudioSynth;
  private player: WallRunPlayerController;

  private mode: 'lab' | 'demo2';
  private demo2Room: Demo2RoomResult | null = null;
  private zombies: ZombieSystemHandles | null = null;
  private weaponFxPool: SharedWeaponFxPool | null = null;
  private fpsWeaponView: FpsWeaponViewHandles | null = null;
  private cigaretteRig: CigaretteSmokeRig | null = null;
  private demo2Director: Demo2Director | null = null;
  private postBlur: DemoPostBlur | null = null;
  private onDemoHud: ((hud: DemoHudState) => void) | null = null;
  private onDamageFlash: (() => void) | null = null;

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private isSoftwareGl = false;
  private rafId: number | null = null;
  private lastTimeMs = 0;
  private elapsedSec = 0;
  private fpsAccumTime = 0;
  private fpsFrames = 0;
  private liveFps = 60;
  private liveFrameMs = 16.7;
  private disposed = false;

  // Scratch state for zero-GC hot loop
  private _playerPos = new THREE.Vector3();
  private _prevPlayerY = 0;
  private _rayTargetsScratch: FpsRayTarget[] = [];
  private _walkSpeedKmh = 0;
  private _pointerLocked = false;
  private _parkourState: ParkourAnimState = createDefaultParkourAnimState();
  private _hitJoltPitch = 0;
  private _hitJoltRoll = 0;
  private _hitJoltSign = 1;
  private _travCamPitch = 0;
  private _travCamRoll = 0;
  private _blurInput: DemoPostBlurInput = {
    dt: 1 / 60,
    cameraMotionX: 0,
    cameraMotionY: 0,
    speedBlur: 0,
    verticalVel: 0,
    isGrounded: true,
    isAnchoredClimb: false,
    adsBlend: 0,
    aspect: 16 / 9,
  };

  private onTelemetry: (snap: WallRunTelemetry) => void;

  constructor(
    container: HTMLElement,
    onTelemetry: (snap: WallRunTelemetry) => void,
    options?: WallRunEngineOptions,
  ) {
    this.container = container;
    this.onTelemetry = onTelemetry;
    this.mode = options?.mode ?? 'lab';
    this.onDemoHud = options?.onDemoHud ?? null;
    this.onDamageFlash = options?.onDamageFlash ?? null;

    const isDemo2 = this.mode === 'demo2';
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = isDemo2 ? 1.0 : 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // Detect software WebGL (SwiftShader / llvmpipe) to cap shadow resolution & pixelRatio safely
    const gl = this.renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = dbg
      ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '')
      : '';
    this.isSoftwareGl = /swiftshader|llvmpipe|software|mesa/i.test(rendererStr);

    // Full original graphics in ?demo=2 (never downscaled by perfMode)
    const maxDpr = isDemo2 ? 2 : 1.5;
    const dpr = this.isSoftwareGl
      ? 1
      : Math.min(window.devicePixelRatio || 1, maxDpr);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    container.appendChild(this.renderer.domElement);

    if (isDemo2) {
      this.postBlur = new DemoPostBlur(this.renderer, width, height, dpr);
    }

    this.scene = new THREE.Scene();
    if (isDemo2) {
      this.scene.background = new THREE.Color(0x0b1016);
      this.scene.fog = new THREE.FogExp2(0x0b1016, 0.02);
    } else {
      this.scene.background = new THREE.Color(0x16212d);
      this.scene.fog = new THREE.FogExp2(0x16212d, 0.0072);
    }

    this.camera = new THREE.PerspectiveCamera(74, width / height, 0.08, isDemo2 ? 120 : 360);

    // PMREM procedural environment so metals, weapons, and leather gloves read crisply
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRT.texture;
    roomEnv.dispose();
    pmrem.dispose();

    if (isDemo2) {
      // Motivated cold archival interior lighting + overhead directional shadow key
      this.hemiLight = new THREE.HemisphereLight(0x88a2bd, 0x10161e, 0.44);
      this.scene.add(this.hemiLight);

      this.sunLight = new THREE.DirectionalLight(0xd2e3f4, 1.38);
      this.sunLight.position.set(5, 19, 4);
      this.sunLight.castShadow = true;
      const shadowSize = this.isSoftwareGl ? 512 : 2048;
      this.sunLight.shadow.mapSize.set(shadowSize, shadowSize);
      this.sunLight.shadow.camera.near = 2;
      this.sunLight.shadow.camera.far = 42;
      const d = 24;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.bias = -0.0006;
      this.scene.add(this.sunLight);
      this.scene.add(this.sunLight.target);
    } else {
      // Motivated directional low sun + atmospheric sky/mist hemisphere fill
      this.hemiLight = new THREE.HemisphereLight(0xaec6df, 0x1e2733, 0.65);
      this.scene.add(this.hemiLight);

      this.sunLight = new THREE.DirectionalLight(0xfff0da, 1.85);
      this.sunLight.position.set(42, 68, 28);
      this.sunLight.castShadow = true;
      const shadowSize = this.isSoftwareGl ? 512 : 1024;
      this.sunLight.shadow.mapSize.set(shadowSize, shadowSize);
      this.sunLight.shadow.camera.near = 5;
      this.sunLight.shadow.camera.far = 160;
      const d = 55;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.bias = -0.0008;
      this.scene.add(this.sunLight);
      this.scene.add(this.sunLight.target);
    }

    const maxAniso = this.isSoftwareGl
      ? 1
      : Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    let courseSpec;
    if (isDemo2) {
      this.demo2Room = buildDemo2Room(maxAniso);
      courseSpec = this.demo2Room.courseSpec;
      this.course = this.demo2Room.courseScene;
    } else {
      courseSpec = buildWallRunCourseSpec();
      this.course = buildWallRunCourseScene(courseSpec, maxAniso);
    }
    this.scene.add(this.course.group);
    this._playerPos.copy(courseSpec.spawnPosition);

    this.fxPool = new ParkourFxPool(this.scene);
    this.audio = new FpsAudioSynth();

    // Movement Law player controller (src/lab/wallRunPlayerController.ts) keeps
    // src/fps/ 100% byte-untouched while enforcing the 200ms wall-contact window,
    // momentum-scaled wall jumps, continuous late climbs, and per-loadout poses.
    this.player = createWallRunPlayerController({
      scene: this.scene,
      camera: this.camera,
      domElement: this.renderer.domElement,
      courseSpec,
      maxAnisotropy: maxAniso,
      initialWeapon: isDemo2 ? 'unarmed' : 'pistol9mm',
      config: isDemo2
        ? {
            keybinds: {
              reload: [],
              flashlight: [],
              quickMelee: [],
              switchWeapon: [],
              slots: {
                pistol9mm: '',
                futuristic: '',
                rustSmg: '',
                retroSmg: '',
                rustShotgun: '',
                sword: '',
                flashlight: '',
                unarmed: '',
              },
            },
            gamepad: {
              reloadInteractButton: 99,
              switchWeaponButton: 99,
              quickMeleeButton: 99,
              fireTrigger: 99,
              flashlightButtons: [],
            },
          }
        : undefined,
      shootableMeshes: this.course.hitMeshes,
      onSoundEvent: (ev) => {
        this.audio.handleSoundEvent(ev);
        if (
          ev.event === 'wall_mount' ||
          ev.event === 'wall_step' ||
          ev.event === 'wall_run_up'
        ) {
          this._parkourState.wallContactPulse = 1;
        }
        if (ev.event === 'land') {
          this._parkourState.landPulse = Math.max(
            this._parkourState.landPulse,
            Math.min(1, ev.intensity ?? 0.8),
          );
        }
        // Emit crisp lab parkour FX particles on wall/ledge/landing beats
        if (
          ev.event === 'wall_mount' ||
          ev.event === 'wall_leap' ||
          ev.event === 'slide_bounce_jump' ||
          ev.event === 'ledge_grab' ||
          ev.event === 'ledge_climb' ||
          ev.event === 'land'
        ) {
          const p = this._playerPos;
          const color =
            ev.event === 'ledge_grab' || ev.event === 'ledge_climb'
              ? 0xf59e0b
              : ev.event === 'slide_bounce_jump'
                ? 0x38bdf8
                : 0xcbd5e1;
          const count = ev.event === 'wall_leap' || ev.event === 'slide_bounce_jump' ? 8 : 5;
          this.fxPool.spawnBurst(p.x, p.y + 0.12, p.z, 0, 0.8, 0, count, color, 2.6, 0.72);
        }
      },
      onBulletHit: (point, normal, hitObj) => {
        const targetId = this.course.targetMeshes.get(hitObj);
        if (targetId) {
          this.course.flashTargetHit(targetId);
          this.fxPool.spawnBurst(
            point.x,
            point.y,
            point.z,
            normal.x,
            normal.y,
            normal.z,
            12,
            0xfbbf24,
            4.5,
            1.1,
          );
        } else {
          this.fxPool.spawnBurst(
            point.x,
            point.y,
            point.z,
            normal.x,
            normal.y,
            normal.z,
            6,
            0xd6d3d1,
            3.2,
            0.75,
          );
        }
      },
      onWallSlideParticle: (x, y, z, nx, nz, mat: WallMaterialKind) => {
        const hex =
          mat === 'brick' ? 0xc2654c : mat === 'glass' ? 0x93c5fd : 0xcbd5e1;
        this.fxPool.spawnBurst(x, y, z, nx, 0.35, nz, 3, hex, 2.2, 0.65);
      },
      onStateChange: (state) => {
        this._playerPos.copy(state.position);
        this._walkSpeedKmh = state.speedMps * 3.6;
        this._pointerLocked = state.isPointerLocked;
        if (state.parkourState === 'wallSlide') {
          this.audio.startOrUpdateWallSlideLoop(
            Math.min(1, state.wallSlideTimer * 0.6 + 0.25),
          );
        }
        this.onTelemetry({
          ...state,
          fps: this.liveFps,
          frameMs: this.liveFrameMs,
        });
      },
    });

    if (isDemo2 && this.demo2Room) {
      resetActiveTraversalState();
      // Sync standing eye height, camera spawn pose, and legs before frame 1
      this.player.update(0.001);

      // Procedural grounded zombies built from scratch in code (plain street-clothes
      // look, zero imported models, zero glowing heads, zero English audio).
      this.zombies = buildProceduralZombieSystem(this.demo2Room.collisionWorld, 20261128, {
        flatFloorY: 0,
        castShadow: true,
        roomBounds: DEMO2_SPAWN_BOUNDS,
      });
      this.scene.add(this.zombies.root);

      this.weaponFxPool = new SharedWeaponFxPool(36);
      this.scene.add(this.weaponFxPool.root);
      this.fpsWeaponView = createFpsWeaponView(this.camera, {
        getRayTargets: (origin, radiusM) => this.getDemo2RayTargets(origin, radiusM),
        collisionWorld: this.demo2Room.collisionWorld,
        fxPool: this.weaponFxPool,
        onHitNpc: (agentId, damage, shooterPos) => {
          this.zombies?.applyDamage(agentId, damage, shooterPos);
        },
        onPlayShotSound: (wid) => this.playSharedWeaponSound('fire', wid ?? 'service_carbine'),
        onSoundEvent: (ev, wid) => this.playSharedWeaponSound(ev, wid),
        useKitHands: true,
        maxAnisotropy: maxAniso,
        disableDirectKeybinds: true,
        flatFloorY: 0,
        districtTagOverride: 'DEMO',
      });

      this.cigaretteRig = createCigaretteSmokeRig(this.camera, maxAniso);

      this.demo2Director = new Demo2Director({
        getCamera: () => this.camera,
        getFpsWeaponView: () => this.fpsWeaponView!,
        getFpsRayTargets: (origin, radiusM) => this.getDemo2RayTargets(origin, radiusM),
        getZombies: () => this.zombies!,
        getPlayerPosition: () => this._playerPos,
        getPlayerForwardXZ: (out: THREE.Vector3) => {
          this.camera.getWorldDirection(out);
          out.y = 0;
          const len = Math.hypot(out.x, out.z);
          if (len > 1e-4) {
            out.x /= len;
            out.z /= len;
          } else {
            out.set(0, 0, -1);
          }
          return out;
        },
        getWalkSpeedKmh: () => this._walkSpeedKmh,
        isPointerLocked: () => this._pointerLocked,
        collisionWorld: this.demo2Room.collisionWorld,
        edgeSpawnPoints: this.demo2Room.edgeSpawnPoints,
        onKitSoundEvent: (payload) => this.emitKitSound(payload),
        onDamageTaken: () => {
          this.onDamageFlash?.();
          // Crisp small camera jolt + flesh-thud impact beat on zombie hit
          this._hitJoltSign = -this._hitJoltSign;
          this._hitJoltPitch = THREE.MathUtils.clamp(this._hitJoltPitch - 0.055, -0.14, 0.06);
          this._hitJoltRoll = THREE.MathUtils.clamp(
            this._hitJoltRoll + this._hitJoltSign * 0.068,
            -0.15,
            0.15,
          );
          this.emitKitSound({
            event: 'land',
            weaponId: 'unarmed',
            source: 'kbm',
            intensity: 0.72,
          });
        },
      });
      this.demo2Director.prepareInRoom();
      if (options?.autoStartWaves !== false) {
        this.demo2Director.begin();
      }
      this.onDemoHud?.(this.demo2Director.getHudState());
    }

    window.addEventListener('resize', this.onResize);
    this.renderer.domElement.addEventListener('mousedown', this.unlockAudio);
    window.addEventListener('keydown', this.unlockAudio);

    this.lastTimeMs = performance.now();
    this.scheduleNextFrame();
  }

  private getDemo2RayTargets(origin: THREE.Vector3, radiusM: number): FpsRayTarget[] {
    const out = this._rayTargetsScratch;
    out.length = 0;
    if (this.zombies) {
      const zTargets = this.zombies.getRayTargets(origin, radiusM);
      for (let i = 0; i < zTargets.length; i++) out.push(zTargets[i]);
    }
    if (this.demo2Room) {
      const wTargets = this.demo2Room.worldRayTargets;
      for (let i = 0; i < wTargets.length; i++) out.push(wTargets[i]);
    }
    return out;
  }

  private emitKitSound(ev: PlayerSoundEventPayload) {
    this.audio.unlock();
    this.audio.handleSoundEvent(ev);
    // Optional 1-2 frame vertical micro-smear on weapon fire recoil spike (zero extra camera shake)
    if (ev.event === 'fire' && this.postBlur) {
      const strength =
        ev.weaponId === 'rustShotgun' ? 0.34 : ev.weaponId === 'pistol9mm' ? 0.16 : 0.22;
      this.postBlur.triggerRecoilMicroSmear(strength);
    }
  }

  private playSharedWeaponSound(event: SharedWeaponSoundEvent, weaponId: SharedWeaponId) {
    const mapped: PlayerWeaponId =
      weaponId === 'pump_shotgun'
        ? 'rustShotgun'
        : weaponId === 'full_auto_carbine'
          ? 'rustSmg'
          : 'retroSmg';
    const intensity =
      event === 'fire'
        ? weaponId === 'pump_shotgun'
          ? 1.0
          : 0.9
        : event === 'pump'
          ? 0.92
          : event === 'dry_fire'
            ? 0.72
            : 0.82;
    this.emitKitSound({
      event,
      weaponId: mapped,
      source: 'kbm',
      intensity,
    });
  }

  private unlockAudio = () => {
    this.audio.unlock();
  };

  private onResize = () => {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    const maxDpr = this.mode === 'demo2' ? 2 : 1.5;
    const dpr = this.isSoftwareGl
      ? 1
      : Math.min(window.devicePixelRatio || 1, maxDpr);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);
    this.postBlur?.setSize(width, height, dpr);
  };

  private syncParkourStateFromPlayer(dt: number) {
    const st = this.player.getState();
    const ext = this.player.getParkourExtensionState();
    const pk = this._parkourState;
    const mode = st.parkourState;

    const loadoutId: ParkourLoadoutId = this.demo2Director
      ? this.demo2Director.getActiveLoadoutId()
      : this.player.getLoadoutId();
    this.player.setLoadoutId(loadoutId);
    pk.loadoutId = loadoutId;

    const vy = (st.position.y - this._prevPlayerY) / Math.max(0.001, dt);
    this._prevPlayerY = st.position.y;

    pk.parkourState = mode;
    pk.isGrounded = st.isGrounded;
    pk.isSprinting = st.isSprinting;
    pk.isCrouching = st.isCrouching;
    pk.isSliding = st.isSliding;
    pk.speedMps = st.speedMps;
    pk.verticalVel = THREE.MathUtils.clamp(vy, -18, 18);
    pk.wallSide = st.wallSide;
    pk.wallRunProgress01 =
      st.wallRunMaxSec > 0 ? THREE.MathUtils.clamp(st.wallRunTimer / st.wallRunMaxSec, 0, 1) : 0;
    pk.wallSlideSpeed01 =
      mode === 'wallSlide' ? THREE.MathUtils.clamp(st.wallSlideTimer * 0.75 + 0.25, 0, 1) : 0;

    // Movement Law timing window, wall-jump, and momentum-scaled late climb state
    pk.wallContactWindowActive = ext.wallContactWindowActive;
    pk.wallContactElapsedSec = ext.wallContactElapsedSec;
    pk.wallContactWindowSec = ext.wallContactWindowSec;
    pk.wallContactCompression01 = ext.wallContactCompression01;
    pk.wallContactBlend = ext.wallContactBlend;

    pk.wallJumpActive = ext.wallJumpActive;
    pk.wallJumpBlend = ext.wallJumpBlend;
    pk.wallJumpProgress01 = ext.wallJumpProgress01;

    pk.ledgeClimbProgress01 = ext.ledgeClimbProgress01;
    pk.lateClimbDurationSec = ext.lateClimbDurationSec;
    pk.lateClimbSpeedScale = ext.lateClimbSpeedScale;
    pk.armClimbPhase = ext.armClimbPhase;

    if (mode === 'wallRun' || mode === 'wallRunUp' || (st.isGrounded && st.speedMps > 0.4)) {
      pk.stridePhase += dt * Math.max(4.5, st.speedMps * 1.42);
    }

    pk.wallContactPulse = Math.max(0, pk.wallContactPulse - dt * 5.2);
    pk.landPulse = Math.max(0, pk.landPulse - dt * 4.4);

    // Smooth exponential damping on state blends
    const damp = (cur: number, target: number, rate: number) =>
      THREE.MathUtils.lerp(cur, target, 1 - Math.exp(-rate * dt));

    const isLedge = mode === 'ledgeHang' || mode === 'ledgeClimb';
    if (ext.wallContactWindowActive || ext.wallJumpActive) {
      // Strictly ZERO hands up during the ~200ms wall-contact window or wall-jump cancel
      pk.ledgeBlend = 0;
      pk.armClimbBlend = 0;
    } else {
      pk.ledgeBlend = damp(pk.ledgeBlend, isLedge ? 1 : 0, isLedge ? 22 : 14);
      pk.armClimbBlend = damp(pk.armClimbBlend, mode === 'armClimb' ? 1 : 0, 22);
    }
    pk.wallRunBlend = damp(pk.wallRunBlend, mode === 'wallRun' ? 1 : 0, 14);
    pk.wallRunUpBlend = damp(pk.wallRunUpBlend, mode === 'wallRunUp' ? 1 : 0, 15);
    pk.wallSlideBlend = damp(pk.wallSlideBlend, mode === 'wallSlide' ? 1 : 0, 14);
    pk.slideBlend = damp(pk.slideBlend, mode === 'slide' || st.isSliding ? 1 : 0, 13);
    pk.airBlend = damp(
      pk.airBlend,
      !st.isGrounded &&
        !isLedge &&
        !ext.wallContactWindowActive &&
        mode !== 'wallRun' &&
        mode !== 'wallRunUp' &&
        mode !== 'wallSlide' &&
        mode !== 'armClimb'
        ? 1
        : 0,
      12,
    );

    if (ext.hasClimbHandPoses && !ext.wallContactWindowActive && pk.vaultBlend <= 0.02) {
      pk.pkLeftHandWorldPos.copy(ext.leftHandWorldPos);
      pk.pkLeftHandWorldQuat.copy(ext.leftHandWorldQuat);
      pk.pkLeftElbowRot.copy(ext.leftElbowRot);
      pk.hasPkLeftHandPose = true;

      pk.pkRightHandWorldPos.copy(ext.rightHandWorldPos);
      pk.pkRightHandWorldQuat.copy(ext.rightHandWorldQuat);
      pk.pkRightElbowRot.copy(ext.rightElbowRot);
      pk.hasPkRightHandPose = true;
    } else {
      pk.hasPkLeftHandPose = false;
      pk.hasPkRightHandPose = false;
    }

    // Sync height-tiered athletic traversal state (waist hood-vault & chest step-up scramble)
    const trav = getActiveTraversalState();
    const isVaulting = trav.tier === 'vault';
    const isStepUp = trav.tier === 'chestStepUp';
    pk.vaultBlend = damp(pk.vaultBlend, isVaulting ? 1 : 0, isVaulting ? 24 : 14);
    pk.stepUpBlend = damp(pk.stepUpBlend, isStepUp ? 1 : 0, isStepUp ? 22 : 14);
    if (isVaulting) {
      pk.vaultProgress01 = trav.progress01;
      pk.vaultIsSlideOver = trav.isSlideOver;
      pk.vaultTopY = trav.boxTop;
      pk.vaultContactX = trav.contactX;
      pk.vaultContactZ = trav.contactZ;
      pk.vaultDirX = trav.dirX;
      pk.vaultDirZ = trav.dirZ;
    } else if (pk.vaultBlend < 0.01) {
      pk.vaultProgress01 = 0;
    }
    if (isStepUp) {
      pk.stepUpProgress01 = trav.progress01;
    } else if (pk.stepUpBlend < 0.01) {
      pk.stepUpProgress01 = 0;
    }

    if (trav.justStarted) {
      this.emitKitSound({
        event: trav.tier === 'vault' ? 'slide' : 'wall_step',
        weaponId: 'unarmed',
        source: 'kbm',
        intensity: trav.tier === 'vault' ? 0.72 : 0.78,
      });
    }
    if (trav.justEnded) {
      this.emitKitSound({
        event: 'land',
        weaponId: 'unarmed',
        source: 'kbm',
        intensity: 0.42,
      });
    }

    // Quick, light athletic camera feel for waist vault & chest step-up
    let targetTravPitch = 0;
    let targetTravRoll = 0;
    if (isVaulting) {
      const arc = Math.sin(trav.progress01 * Math.PI);
      targetTravPitch = -0.065 * arc; // slight look-across hood glide
      targetTravRoll = -0.155 * arc; // crisp car-hood slide bank (away from left planting palm)
    } else if (isStepUp) {
      const u = trav.progress01;
      // Quick upward hop kick -> subtle boot-plant settle
      targetTravPitch = u < 0.45 ? 0.045 * Math.sin((u / 0.45) * Math.PI) : -0.04 * Math.sin(((u - 0.45) / 0.55) * Math.PI);
      targetTravRoll = 0.055 * Math.sin(u * Math.PI);
    }
    this._travCamPitch = damp(this._travCamPitch, targetTravPitch, 18);
    this._travCamRoll = damp(this._travCamRoll, targetTravRoll, 18);
  }

  private scheduleNextFrame = () => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.tick);
  };

  private tick = (nowMs: number) => {
    if (this.disposed) return;
    const rawDt = Math.max(0.001, (nowMs - this.lastTimeMs) / 1000);
    this.lastTimeMs = nowMs;

    this.fpsAccumTime += rawDt;
    this.fpsFrames += 1;
    if (this.fpsAccumTime >= 0.4) {
      this.liveFps = Math.round(this.fpsFrames / this.fpsAccumTime);
      this.liveFrameMs = Number(((this.fpsAccumTime / this.fpsFrames) * 1000).toFixed(1));
      this.fpsAccumTime = 0;
      this.fpsFrames = 0;
    }

    const dt = Math.min(0.05, rawDt);
    this.elapsedSec += dt;

    if (this.mode === 'demo2' && this.demo2Director) {
      const gameOver = this.demo2Director.isGameOver();
      const fightStarted = this.demo2Director.isStarted();
      if (!gameOver) {
        if (fightStarted) {
          // Modulate PlayerKit's live config cleanly from DEFAULT_PLAYER_CONFIG
          // (zero edits to frozen src/fps/): dopamine scales speed & jump height,
          // and ADS applies the kit's exact FOV zoom & look-sensitivity damping.
          const dop = this.demo2Director.getDopamineModifiers();
          const ads = this.demo2Director.getAdsState();
          const cfg = this.player.getConfig();
          const baseM = DEFAULT_PLAYER_CONFIG.movement;
          const baseS = DEFAULT_PLAYER_CONFIG.slide;
          const baseW = DEFAULT_PLAYER_CONFIG.wallRun;
          const baseC = DEFAULT_PLAYER_CONFIG.camera;

          const adsMoveScale = THREE.MathUtils.lerp(
            1.0,
            baseM.adsSpeed / baseM.walkSpeed,
            ads.adsBlend,
          );
          cfg.movement.walkSpeed = baseM.walkSpeed * dop.speedScale * adsMoveScale;
          cfg.movement.sprintSpeed =
            baseM.sprintSpeed * dop.speedScale * THREE.MathUtils.lerp(1.0, 0.52, ads.adsBlend);
          cfg.movement.crouchSpeed = baseM.crouchSpeed * dop.speedScale * adsMoveScale;
          cfg.movement.adsSpeed = baseM.adsSpeed * dop.speedScale;
          cfg.movement.crouchAdsSpeed = baseM.crouchAdsSpeed * dop.speedScale;

          // Full jump height when dopamine is UP; falls continuously with dopamine
          cfg.movement.jumpVelocity = baseM.jumpVelocity * dop.jumpScale;
          cfg.slide.hopJumpVelocity = baseS.hopJumpVelocity * dop.jumpScale;
          cfg.wallRun.leapUpVelocity = baseW.leapUpVelocity * dop.jumpScale;
          cfg.wallRun.slideBounceUpBase = baseW.slideBounceUpBase * dop.jumpScale;

          // Kit ADS FOV zoom & look-sensitivity damping
          const adsTargetFov =
            ads.activeKind === 'sword'
              ? baseC.swordGuardFov
              : ads.activeKind === 'flashlight'
                ? baseC.flashlightFocusFov
                : baseC.adsFov;
          cfg.camera.hipFov = THREE.MathUtils.lerp(baseC.hipFov, adsTargetFov, ads.adsBlend);
          cfg.camera.mouseSensitivityHip = THREE.MathUtils.lerp(
            baseC.mouseSensitivityHip,
            baseC.mouseSensitivityAds,
            ads.adsBlend,
          );
          cfg.camera.gamepadLookSpeedHip = THREE.MathUtils.lerp(
            baseC.gamepadLookSpeedHip,
            baseC.gamepadLookSpeedAds,
            ads.adsBlend,
          );

          this.player.update(dt);
          this.syncParkourStateFromPlayer(dt);

          // Apply damped zombie-hit camera jolt & tiered vault/step-up camera lean cleanly
          this._hitJoltPitch = THREE.MathUtils.damp(this._hitJoltPitch, 0, 14, dt);
          this._hitJoltRoll = THREE.MathUtils.damp(this._hitJoltRoll, 0, 13, dt);
          this.camera.rotation.x += this._hitJoltPitch + this._travCamPitch;
          this.camera.rotation.z += this._hitJoltRoll + this._travCamRoll;

          this.fpsWeaponView?.setParkourState(this._parkourState);
          this.demo2Director.setParkourState(this._parkourState);

          this.zombies?.update(dt, this.elapsedSec, {
            pos: this._playerPos,
            inVehicle: false,
            speedKmh: this._walkSpeedKmh,
            onPlayerHit: (dmg) => {
              this.demo2Director?.applyPlayerDamage(dmg);
            },
          });
        }
        this.fpsWeaponView?.update(
          dt,
          this.elapsedSec,
          this.camera,
          fightStarted ? this._walkSpeedKmh : 0,
        );
      }
      this.demo2Director.update(dt);
      const sm = this.demo2Director.getSmokeRenderState();
      this.cigaretteRig?.update(
        dt,
        this.elapsedSec,
        sm.active01,
        sm.smokeLift01,
        sm.isLighting01,
        sm.ashTap01,
        sm.puffsLeft,
        sm.maxPuffs,
      );
      this.weaponFxPool?.update(dt);
      this.course.update(dt, this.elapsedSec);
      this.fxPool.update(dt);

      // Emit real-time director HUD counts every frame (wave, alive, toSpawn)
      this.onDemoHud?.(this.demo2Director.getHudState());
    } else {
      this.player.update(dt);
      this.course.update(dt, nowMs / 1000);
      this.fxPool.update(dt);

      // Track directional sun shadow box around player
      const camPos = this.camera.position;
      this.sunLight.position.set(camPos.x + 36, camPos.y + 60, camPos.z + 24);
      this.sunLight.target.position.set(camPos.x, camPos.y - 4, camPos.z - 8);
      this.sunLight.target.updateMatrixWorld();
    }

    if (this.mode === 'demo2' && this.postBlur) {
      const pSt = this.player.getState();
      const fightActive = Boolean(this.demo2Director?.isStarted() && !this.demo2Director?.isGameOver());
      const bi = this._blurInput;
      bi.dt = dt;
      bi.cameraMotionX = fightActive ? pSt.cameraMotionX : 0;
      bi.cameraMotionY = fightActive ? pSt.cameraMotionY : 0;
      bi.speedBlur = fightActive ? pSt.speedBlur : 0;
      bi.verticalVel = fightActive ? this._parkourState.verticalVel : 0;
      bi.isGrounded = fightActive ? pSt.isGrounded : true;
      bi.isAnchoredClimb =
        pSt.parkourState === 'ledgeHang' ||
        pSt.parkourState === 'ledgeClimb' ||
        pSt.parkourState === 'armClimb' ||
        pSt.parkourState === 'wallSlide';
      bi.adsBlend = this.demo2Director ? this.demo2Director.getAdsState().adsBlend : pSt.adsBlend;
      bi.aspect = this.camera.aspect;
      this.postBlur.render(this.scene, this.camera, bi);
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    if (this.isSoftwareGl) {
      window.setTimeout(this.scheduleNextFrame, 0);
    } else {
      this.scheduleNextFrame();
    }
  };

  public switchWeapon(id: PlayerWeaponId) {
    if (this.mode === 'demo2') return;
    this.player.switchWeapon(id, 'kbm');
  }

  public selectDemo2Slot(slotIndex: number) {
    this.demo2Director?.selectSlot(slotIndex);
  }

  public getParkourExtensionState(): Readonly<WallRunParkourExtensionState> {
    return this.player.getParkourExtensionState();
  }

  public getParkourAnimState(): Readonly<ParkourAnimState> {
    return this._parkourState;
  }

  public startFight() {
    this.audio.unlock();
    this.demo2Director?.begin();
    if (this.demo2Director) {
      this.onDemoHud?.(this.demo2Director.getHudState());
    }
  }

  public respawn(checkpointIndex?: number) {
    resetActiveTraversalState();
    this.postBlur?.resetSignals();
    this.player.respawnAtCheckpoint(checkpointIndex);
  }

  public setMuted(muted: boolean) {
    this.audio.setMuted(muted);
  }

  public requestPointerLock() {
    this.audio.unlock();
    this.player.requestPointerLock();
  }

  public dispose() {
    this.disposed = true;
    resetActiveTraversalState();
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.onResize);
    this.renderer.domElement.removeEventListener('mousedown', this.unlockAudio);
    window.removeEventListener('keydown', this.unlockAudio);
    this.demo2Director?.dispose();
    this.cigaretteRig?.dispose();
    this.cigaretteRig = null;
    this.fpsWeaponView?.dispose();
    if (this.weaponFxPool) {
      this.scene.remove(this.weaponFxPool.root);
      this.weaponFxPool = null;
    }
    this.zombies?.dispose();
    this.postBlur?.dispose();
    this.postBlur = null;
    this.player.dispose();
    this.course.dispose();
    this.fxPool.dispose();
    this.audio.dispose();
    this.envRT.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

