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
import { arenaAudio, type GunshotAudioProfile } from '../sim/arenaAudio';
import { buildArenaVehicles, type ArenaVehiclesHandles } from '../sim/arenaVehicles';
import { CarRadio } from '../sim/carRadio';
import { createCigarettePickupSystem, type CigarettePickupManager } from '../sim/cigarettePickups';
import { createCigaretteSmokeRig, type CigaretteSmokeRig } from '../sim/cigaretteRig';
import { CityscapeActors } from '../sim/cityscapeActors';
import { CityscapeAI, type DirectorFrameSignals } from '../sim/cityscapeAi';
import { CityscapeDestructionSystem } from '../sim/cityscapeDestruction';
import { CityscapeEconomy, type EconomyContextPrompt } from '../sim/cityscapeEconomy';
import { CityscapeRingTrain } from '../sim/cityscapeTrain';
import { demoAlbum } from '../sim/demoAlbum';
import { Demo2Director, type DemoHudState, type DemoMapId } from '../sim/demo2Mode';
import { DemoPostBlur, type DemoPostBlurInput } from '../sim/demoPostBlur';
import {
  buildEnemyShooterSystem,
  type EnemyShooterSystemHandles,
  type EnemyShooterZombieTarget,
} from '../sim/enemyShooters';
import type { FpsRayTarget } from '../sim/fpsBridge';
import {
  createFpsWeaponView,
  type FpsWeaponViewHandles,
  type MeleeAnimMode,
  type SharedWeaponSoundEvent,
} from '../sim/fpsWeaponView';
import { createHotelDirector, type HotelDirectorHandles } from '../sim/hotelSystems';
import { subtitleBus } from '../sim/subtitles';
import { createTextureLibrary, type TextureLibrary } from '../sim/textures';
import {
  createDefaultParkourAnimState,
  type ParkourAnimState,
} from '../sim/parkourAnimState';
import { buildProceduralZombieSystem } from '../sim/proceduralZombies';
import { SharedWeaponFxPool, type SharedWeaponId } from '../sim/sharedWeapon';
import { WarehouseWarDirector } from '../sim/warehouseWarDirector';
import type {
  MeleeHitKind,
  ZombieFactionTarget,
  ZombieSystemHandles,
} from '../sim/zombieSystem';
import {
  buildCityscapeMap,
  classifyCityscapeSpace,
  isInsideInterior,
  sampleCityscapeSurface,
  type CityscapeMapResult,
  type CityscapeSurfaceSample,
} from './cityscapeMap';
import { buildWallRunCourseSpec, WallMaterialKind, type WallRunCourseSpec } from './courseData';
import {
  buildDemo2Room,
  DEMO2_SPAWN_BOUNDS,
  type Demo2RoomResult,
} from './demo2Room';
import { buildHotelMap, type HotelMapData } from './hotelMap';
import { buildSkyscraperMap, type SkyscraperMapResult } from './skyscraperMap';
import { buildWarehouseMap, type WarehouseMapResult } from './warehouseMap';
import {
  buildWarehouseWarMap,
  WAREHOUSE_WAR,
  type WarehouseWarFloorNumber,
  type WarehouseWarMapResult,
} from './warehouseWarMap';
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
  /** 'lab' = default wall-run lab course; 'demo2' = standalone enclosed room or Cityscape district. */
  mode?: 'lab' | 'demo2';
  /** Map selection when mode === 'demo2'. Defaults to 'archive_hall'. */
  mapId?: DemoMapId;
  /** When false in demo2 mode, renders the live map immediately and waits for startFight() to spawn wave 1. */
  autoStartWaves?: boolean;
  onDemoHud?: (hud: DemoHudState) => void;
  onDamageFlash?: () => void;
}

function mapWeaponIdToGunshotProfile(wid: string): GunshotAudioProfile | null {
  switch (wid) {
    case 'retroSmg':
      return 'service_carbine';
    case 'rustSmg':
      return 'full_auto_carbine';
    case 'rustShotgun':
      return 'pump_shotgun';
    case 'futuristic':
      return 'futuristic';
    case 'pistol9mm':
      return 'pistol';
    default:
      return null;
  }
}

export class WallRunEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private envRT: THREE.WebGLRenderTarget;
  private course!: CourseBuildResult;
  private fxPool: ParkourFxPool;
  private audio: FpsAudioSynth;
  private player!: WallRunPlayerController;

  private mode: 'lab' | 'demo2';
  private mapId: DemoMapId;
  private maxAniso = 4;
  private demo2Room: Demo2RoomResult | null = null;
  private cityscapeMap: CityscapeMapResult | null = null;
  private hotelMap: HotelMapData | null = null;
  private warehouseMap: WarehouseMapResult | null = null;
  private warehouseWarMap: WarehouseWarMapResult | null = null;
  private warehouseWarDirector: WarehouseWarDirector | null = null;
  private _wwZombieTargetsPool: EnemyShooterZombieTarget[] = [];
  private _wwZombieTargetsActive: EnemyShooterZombieTarget[] = [];
  private _wwShooterTargetsPool: ZombieFactionTarget[] = [];
  private _wwShooterTargetsActive: ZombieFactionTarget[] = [];
  private _wwInteractWas = false;
  private _wwFloorPopulatedOnStart = false;
  private towerMap: SkyscraperMapResult | null = null;
  // Player hide/cover state: press LB+RB simultaneously once (or Q) to lock tightly into cover
  // against a close wall/object; stays locked until LB+RB (or Q) is pressed again.
  // Turns POV parallel to the wall while hugging tight; holding ADS slides to closest edge & peeks out.
  private coverState = {
    active: false,
    side: 0 as -1 | 0 | 1,
    x: 0,
    z: 0,
    floorY: 0,
    faceCenterX: 0,
    faceCenterZ: 0,
    normalX: 0,
    normalZ: 1,
    tangentX: 1,
    tangentZ: 0,
    halfSpan: 1.0,
    boxTop: 1.25,
    isLowCover: true,
    hideX: 0,
    hideZ: 0,
    peekEdgeSign: 1 as -1 | 1,
    peekOverTop: false,
    leanDirX: 0,
    leanDirZ: 0,
    lean01: 0,
    hide01: 0,
    turnInTimer: 0,
    adsTurnTimer: 0,
    wasAdsPeeking: false,
  };
  private coverContextNear = false;
  private _padCoverLbWas = false;
  private _padCoverRbWas = false;
  private _padCoverLbTimer = 0;
  private _padCoverRbTimer = 0;
  private _padCoverChordConsumed = false;
  private _keyCoverQWas = false;
  private _playerVelX = 0;
  private _playerVelZ = 0;
  private _prevPlayerX = 0;
  private _prevPlayerZ = 0;
  private hotelDirector: HotelDirectorHandles | null = null;
  private hotelLevel = 1;
  private hotelCarryover:
    | { cash?: number; rawGrams?: number; baggies?: number; supplierDebt?: number }
    | undefined = undefined;
  private _hotelLmbDown = false;
  private _padHotelBWas = false;
  private _padHotelRtWas = false;
  private _padHotelYWas = false;
  private _wasHotelWorkActive = false;
  private textures: TextureLibrary | null = null;
  private ringTrain: CityscapeRingTrain | null = null;
  private cityscapeAi: CityscapeAI | null = null;
  private cityscapeActors: CityscapeActors | null = null;
  private cityscapeDestruction: CityscapeDestructionSystem | null = null;
  private carRadio: CarRadio | null = null;
  private zombies: ZombieSystemHandles | null = null;
  private shooters: EnemyShooterSystemHandles | null = null;
  private vehicles: ArenaVehiclesHandles | null = null;
  private economy: CityscapeEconomy | null = null;
  private cigarettePickups: CigarettePickupManager | null = null;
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
  private _meleeRawScratch: Array<{
    id: string;
    x: number;
    y: number;
    z: number;
    yaw: number;
    alerted: boolean;
  }> = [];
  private _meleeOutScratch: Array<{ agentId: string; x: number; z: number }> = [];
  private _ramCandidatesScratch: Array<{ id: string; x: number; y: number; z: number }> = [];
  private _extraShotTargetsScratch: FpsRayTarget[] = [];
  private _surfScratch: CityscapeSurfaceSample = {
    floorY: 0,
    pitchRad: 0,
    yawRad: 0,
    onSpiral: false,
    onTunnelRamp: false,
    inUnderground: false,
  };
  private _directorSignalsScratch: DirectorFrameSignals = {
    triggerSniperWave: false,
    triggerBombAttack: false,
    triggerStalkerSpawn: false,
    radioNewsKind: 'none',
  };
  private _throwCamScratch = { posX: 0, posY: 0, posZ: 0, pitch: 0, roll: 0 };
  private _lookDirScratch = { x: 0, z: -1 };
  private _trunkAnimTimer = 0;
  private _trunkAnimMode: 'none' | 'trunk_load' | 'trunk_unload' = 'none';
  private _sniperWaveActiveTimer = 0;
  private _walkSpeedKmh = 0;
  private _pointerLocked = false;
  private _parkourState: ParkourAnimState = createDefaultParkourAnimState();
  private _hitJoltPitch = 0;
  private _hitJoltRoll = 0;
  private _hitJoltSign = 1;
  private _travCamPitch = 0;
  private _travCamRoll = 0;
  private _heldKeys = new Set<string>();
  private _padInteractWas = false;
  private _padVehicleYWas = false;
  private _padMeleeWas = false;
  private _padRadioPrevWas = false;
  private _padRadioNextWas = false;
  private _padRadioPowerWas = false;
  private _meleeStrikeCount = 0;
  private _meleeKnifeBeat = 0;
  private _lastMeleeClickAt = -10;
  private _meleeCamFwd = new THREE.Vector3();
  private _meleeState: {
    active: boolean;
    mode: MeleeAnimMode;
    hitKind: MeleeHitKind;
    targetKey: string;
    targetKind: 'zombie' | 'shooter' | 'snatch';
    dirX: number;
    dirZ: number;
    damage: number;
    kbSpeed: number;
    timer: number;
    dur: number;
    hitDone: boolean;
  } = {
    active: false,
    mode: 'none',
    hitKind: 'head_left',
    targetKey: '',
    targetKind: 'zombie',
    dirX: 0,
    dirZ: -1,
    damage: 75,
    kbSpeed: 4.5,
    timer: 0,
    dur: 0.34,
    hitDone: false,
  };
  private _hijackState: {
    active: boolean;
    kind: 'usurp' | 'break_in';
    carKey: string;
    timer: number;
    dur: number;
    stageDone: boolean;
  } = {
    active: false,
    kind: 'usurp',
    carKey: '',
    timer: 0,
    dur: 0.54,
    stageDone: false,
  };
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
    this.mapId = options?.mapId ?? 'archive_hall';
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

    const gl = this.renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = dbg
      ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '')
      : '';
    this.isSoftwareGl = /swiftshader|llvmpipe|software|mesa/i.test(rendererStr);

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
    this.camera = new THREE.PerspectiveCamera(74, width / height, 0.035, isDemo2 ? 180 : 360);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRT.texture;
    roomEnv.dispose();
    pmrem.dispose();

    this.hemiLight = new THREE.HemisphereLight(0x88a2bd, 0x10161e, 0.44);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xd2e3f4, 1.38);
    this.sunLight.position.set(5, 19, 4);
    this.sunLight.castShadow = true;
    const shadowSize = this.isSoftwareGl ? 512 : isDemo2 ? 1536 : 1024;
    this.sunLight.shadow.mapSize.set(shadowSize, shadowSize);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = isDemo2 ? 64 : 160;
    const shadowHalf = isDemo2 ? 28 : 55;
    this.sunLight.shadow.camera.left = -shadowHalf;
    this.sunLight.shadow.camera.right = shadowHalf;
    this.sunLight.shadow.camera.top = shadowHalf;
    this.sunLight.shadow.camera.bottom = -shadowHalf;
    this.sunLight.shadow.bias = -0.0006;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.maxAniso = this.isSoftwareGl
      ? 1
      : Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    this.fxPool = new ParkourFxPool(this.scene);
    this.audio = new FpsAudioSynth();

    if (isDemo2) {
      this.mountDemo2World(this.mapId, options?.autoStartWaves !== false);
    } else {
      this.scene.background = new THREE.Color(0x16212d);
      this.scene.fog = new THREE.FogExp2(0x16212d, 0.0072);
      this.hemiLight.color.setHex(0xaec6df);
      this.hemiLight.groundColor.setHex(0x1e2733);
      this.hemiLight.intensity = 0.65;
      this.sunLight.color.setHex(0xfff0da);
      this.sunLight.intensity = 1.85;
      this.sunLight.position.set(42, 68, 28);

      const courseSpec = buildWallRunCourseSpec();
      this.course = buildWallRunCourseScene(courseSpec, this.maxAniso);
      this.scene.add(this.course.group);
      this._playerPos.copy(courseSpec.spawnPosition);
      this.createPlayerController(courseSpec, false);
    }

    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onGlobalKeyDown);
    window.addEventListener('keyup', this.onGlobalKeyUp);
    window.addEventListener('blur', this.onGlobalBlur);
    window.addEventListener('mousedown', this.onGlobalMouseDown);
    window.addEventListener('mouseup', this.onGlobalMouseUp);
    this.renderer.domElement.addEventListener('mousedown', this.unlockAudio);
    window.addEventListener('keydown', this.unlockAudio);

    this.lastTimeMs = performance.now();
    this.scheduleNextFrame();
  }

  private createPlayerController(courseSpec: WallRunCourseSpec, isDemo2: boolean) {
    this.player = createWallRunPlayerController({
      scene: this.scene,
      camera: this.camera,
      domElement: this.renderer.domElement,
      courseSpec,
      maxAnisotropy: this.maxAniso,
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
        if (!this.vehicles?.getActiveVehicle() && !this._hijackState.active) {
          this._playerPos.copy(state.position);
        }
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
  }

  private getTextureLibrary(): TextureLibrary {
    if (!this.textures) {
      this.textures = createTextureLibrary(this.renderer);
    }
    return this.textures;
  }

  private disposeDemo2World() {
    this._hijackState.active = false;
    this._trunkAnimTimer = 0;
    this._trunkAnimMode = 'none';
    this._sniperWaveActiveTimer = 0;
    this._hotelLmbDown = false;
    this._wasHotelWorkActive = false;
    this.carRadio?.dispose();
    this.carRadio = null;
    this.demo2Director?.dispose();
    this.demo2Director = null;
    this.cigaretteRig?.dispose();
    this.cigaretteRig = null;
    this.fpsWeaponView?.dispose();
    this.fpsWeaponView = null;
    if (this.hotelDirector) {
      this.camera.remove(this.hotelDirector.workRig.root);
      this.scene.remove(this.hotelDirector.root);
      this.hotelDirector.dispose();
      this.hotelDirector = null;
    }
    if (this.weaponFxPool) {
      this.scene.remove(this.weaponFxPool.root);
      this.weaponFxPool = null;
    }
    if (this.cigarettePickups) {
      this.scene.remove(this.cigarettePickups.root);
      this.cigarettePickups.dispose();
      this.cigarettePickups = null;
    }
    if (this.cityscapeActors) {
      this.scene.remove(this.cityscapeActors.root);
      this.cityscapeActors.dispose();
      this.cityscapeActors = null;
    }
    if (this.cityscapeDestruction) {
      this.scene.remove(this.cityscapeDestruction.root);
      this.cityscapeDestruction.dispose();
      this.cityscapeDestruction = null;
    }
    if (this.ringTrain) {
      this.scene.remove(this.ringTrain.root);
      this.ringTrain.dispose();
      this.ringTrain = null;
    }
    this.cityscapeAi = null;
    if (this.economy) {
      this.scene.remove(this.economy.root);
      this.economy.dispose();
      this.economy = null;
    }
    if (this.vehicles) {
      this.scene.remove(this.vehicles.root);
      this.vehicles.dispose();
      this.vehicles = null;
    }
    if (this.shooters) {
      this.scene.remove(this.shooters.root);
      this.shooters.dispose();
      this.shooters = null;
    }
    if (this.zombies) {
      this.scene.remove(this.zombies.root);
      this.zombies.dispose();
      this.zombies = null;
    }
    if (this.course) {
      this.scene.remove(this.course.group);
      this.course.dispose();
    }
    if (this.hotelMap) {
      this.hotelMap.dispose();
      this.hotelMap = null;
    }
    this.demo2Room = null;
    this.cityscapeMap = null;
    this.warehouseMap = null;
    this.warehouseWarMap = null;
    this.warehouseWarDirector = null;
    this._wwFloorPopulatedOnStart = false;
    this.towerMap = null;
    this.coverState.active = false;
    this.coverState.lean01 = 0;
    this.coverContextNear = false;
    if (typeof window !== 'undefined') {
      delete (window as unknown as Record<string, unknown>).__cityscapeDebug;
      delete (window as unknown as Record<string, unknown>).__hotelDebug;
      delete (window as unknown as Record<string, unknown>).__warehouseWarDebug;
    }
  }

  /**
   * Asynchronously loads and swaps the next Warehouse War floor behind closed
   * freight elevator doors (zero loading screen, player remains seamlessly inside cab).
   */
  private async swapWarehouseWarFloorAsync(nextFloor: WarehouseWarFloorNumber): Promise<void> {
    if (this.disposed || this.mapId !== 'warehouse_war') return;
    // Yield a frame so the elevator ride vibration & closed doors keep rendering smoothly
    await new Promise<void>((resolve) => {
      window.requestAnimationFrame(() => resolve());
    });
    if (this.disposed || this.mapId !== 'warehouse_war') return;

    if (this.shooters) {
      this.scene.remove(this.shooters.root);
      this.shooters.dispose();
      this.shooters = null;
    }
    if (this.zombies) {
      this.scene.remove(this.zombies.root);
      this.zombies.dispose();
      this.zombies = null;
    }
    if (this.course) {
      this.scene.remove(this.course.group);
      this.course.dispose();
    }

    this.warehouseWarMap = buildWarehouseWarMap(nextFloor, this.maxAniso, true);
    this.course = this.warehouseWarMap.courseScene;
    this.scene.add(this.course.group);
    // Keep doors closed while the ride finishes
    this.warehouseWarMap.elevator.setDoorOpen01(0);
    this.warehouseWarMap.elevator.setUnlockedVisual(false);

    // Preserve player inside the elevator cab facing +Z out of the elevator
    this.player.setCourseSpec(this.warehouseWarMap.courseSpec);
    this.player.setPoseForVerification(
      WAREHOUSE_WAR.elevatorArrivalX,
      0,
      WAREHOUSE_WAR.elevatorArrivalZ,
      WAREHOUSE_WAR.elevatorArrivalYawRad,
      0,
    );
    this.player.update(0.001);
    this._playerPos.set(WAREHOUSE_WAR.elevatorArrivalX, 0, WAREHOUSE_WAR.elevatorArrivalZ);

    const col = this.warehouseWarMap.collisionWorld;
    this.zombies = buildProceduralZombieSystem(col, 20261130 + nextFloor * 97, {
      flatFloorY: 0,
      getFloorY: (x, curY, z) => this.warehouseWarMap!.sampleFloorY(x, curY, z),
      castShadow: true,
      roomBounds: this.warehouseWarMap.bounds,
    });
    this.scene.add(this.zombies.root);

    this.shooters = buildEnemyShooterSystem(
      col,
      this.weaponFxPool!,
      78211 + nextFloor * 53,
      this.warehouseWarMap.bounds,
    );
    this.scene.add(this.shooters.root);

    this.demo2Director?.setCollisionAndSpawns(col, this.warehouseWarMap.edgeSpawnPoints);
    this.warehouseWarDirector?.populateCurrentFloor(this.warehouseWarMap);
    // Re-lock doors closed for remainder of elevator ride
    this.warehouseWarMap.elevator.setDoorOpen01(0);
    this.warehouseWarMap.elevator.setUnlockedVisual(false);
  }

  private advanceHotelLevel(nextLevel: number) {
    if (this.disposed || this.mapId !== 'hotel') return;
    const snap = this.hotelDirector?.getSnapshot();
    if (snap) {
      this.hotelCarryover = {
        cash: snap.cash,
        rawGrams: snap.rawGrams,
        baggies: snap.baggies,
        supplierDebt: snap.supplierDebt,
      };
    }
    this.hotelLevel = Math.max(1, Math.floor(nextLevel));
    this.disposeDemo2World();
    this.mountDemo2World('hotel', true);
  }

  private mountDemo2World(mapId: DemoMapId, autoStartWaves: boolean) {
    this.mapId = mapId;
    resetActiveTraversalState();

    const isCity = mapId === 'cityscape';
    const isHotel = mapId === 'hotel';
    const isWarehouse = mapId === 'warehouse';
    const isWarehouseWar = mapId === 'warehouse_war';
    const isTower = mapId === 'skyscraper';
    this.coverState.active = false;
    this.coverState.lean01 = 0;
    this.coverContextNear = false;
    let courseSpec: WallRunCourseSpec;
    let cityTextures: TextureLibrary | null = null;
    if (isHotel) {
      this.hotelMap = buildHotelMap(this.hotelLevel, this.maxAniso);
      this.cityscapeMap = null;
      this.demo2Room = null;
      this.warehouseMap = null;
      this.towerMap = null;
      courseSpec = {
        boxes: this.hotelMap.boxes,
        targets: [],
        checkpoints: [
          {
            id: 'hotel_home_101',
            label: 'НОМЕР 101',
            position: this.hotelMap.spawnPos.clone(),
            yawRad: this.hotelMap.spawnYaw,
          },
        ],
        spawnPosition: this.hotelMap.spawnPos.clone(),
        spawnYawRad: this.hotelMap.spawnYaw,
        fallRespawnY: -18,
      };
      const hm = this.hotelMap;
      this.course = {
        group: hm.root,
        hitMeshes: [],
        targetMeshes: new Map(),
        flashTargetHit: () => {},
        update: (_dt: number, elapsed: number) => {
          if (hm.redStarMesh) {
            hm.redStarMesh.rotation.y = Math.sin(elapsed * 0.45) * 0.14;
          }
          if (hm.roofBeaconLight) {
            hm.roofBeaconLight.intensity = 2.1 + Math.sin(elapsed * 2.8) * 0.7;
          }
        },
        dispose: () => {
          // Cleaned up via this.hotelMap.dispose() in disposeDemo2World
        },
      };

      // Chromebook 60fps discipline: render tall hotel at 1x pixel ratio
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(
        Math.max(1, this.container.clientWidth),
        Math.max(1, this.container.clientHeight),
        false,
      );
      this.postBlur?.setSize(
        Math.max(1, this.container.clientWidth),
        Math.max(1, this.container.clientHeight),
        1,
      );

      // Motivated cold Soviet night lighting + fog (never flat ambient)
      this.scene.background = new THREE.Color(0x090b0f);
      this.scene.fog = new THREE.FogExp2(0x090b0f, 0.0165);
      this.camera.far = 165;
      this.camera.updateProjectionMatrix();
      this.hemiLight.color.setHex(0x4b5c70);
      this.hemiLight.groundColor.setHex(0x0a0b0e);
      this.hemiLight.intensity = 0.22;
      this.sunLight.color.setHex(0x9cb3cc);
      this.sunLight.intensity = 0.92;
      this.sunLight.position.set(14, 38, 12);
      arenaAudio.setAcousticSpace('interior');
      // Quiet game: yield orchestral background album in THE HOTEL
      demoAlbum.setMusicYielded(true);
    } else if (isCity) {
      this.hotelMap = null;
      this.cityscapeMap = buildCityscapeMap(this.maxAniso);
      this.demo2Room = null;
      this.warehouseMap = null;
      this.towerMap = null;
      courseSpec = this.cityscapeMap.courseSpec;
      this.course = this.cityscapeMap.courseScene;

      cityTextures = this.getTextureLibrary();
      // Construct Ring Train BEFORE createPlayerController / setCourseSpec so platforms & stairs enter physics!
      this.ringTrain = new CityscapeRingTrain(
        courseSpec.boxes,
        this.cityscapeMap.collisionWorld,
        cityTextures,
      );

      // PERF (Lotty's ruling, Nov 28 23:25): the CITY renders at 1x pixel
      // ratio so the Chromebook can play it tonight. The room demo keeps 2x.
      // Reversible in one line when the near-player streaming build lands.
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(
        Math.max(1, this.container.clientWidth),
        Math.max(1, this.container.clientHeight),
        false,
      );
      this.postBlur?.setSize(
        Math.max(1, this.container.clientWidth),
        Math.max(1, this.container.clientHeight),
        1,
      );

      this.scene.background = new THREE.Color(0x070b11);
      this.scene.fog = new THREE.FogExp2(0x070b11, 0.0155);
      this.camera.far = 180;
      this.camera.updateProjectionMatrix();
      this.hemiLight.color.setHex(0x55708a);
      this.hemiLight.groundColor.setHex(0x0b0f15);
      this.hemiLight.intensity = 0.34;
      this.sunLight.color.setHex(0xb9d0ea);
      this.sunLight.intensity = 1.05;
      this.sunLight.position.set(12, 34, 10);
      arenaAudio.setAcousticSpace('street');
      demoAlbum.setMusicYielded(false);
    } else if (isWarehouse) {
      this.hotelMap = null;
      this.cityscapeMap = null;
      this.demo2Room = null;
      this.warehouseWarMap = null;
      this.towerMap = null;
      this.warehouseMap = buildWarehouseMap(this.maxAniso);
      courseSpec = this.warehouseMap.courseSpec;
      this.course = this.warehouseMap.courseScene;

      // Janky interior: warm tungsten gloom, dust-thick air
      this.scene.background = new THREE.Color(0x0a0906);
      this.scene.fog = new THREE.FogExp2(0x0a0906, 0.011);
      this.camera.far = 150;
      this.camera.updateProjectionMatrix();
      this.hemiLight.color.setHex(0x8a7350);
      this.hemiLight.groundColor.setHex(0x141008);
      this.hemiLight.intensity = 0.5;
      this.sunLight.color.setHex(0xffd9a0);
      this.sunLight.intensity = 1.12;
      this.sunLight.position.set(10, 26, 6);
      arenaAudio.setAcousticSpace('interior');
      demoAlbum.setMusicYielded(false);
    } else if (isWarehouseWar) {
      this.hotelMap = null;
      this.cityscapeMap = null;
      this.demo2Room = null;
      this.warehouseMap = null;
      this.towerMap = null;
      this.warehouseWarMap = buildWarehouseWarMap(1, this.maxAniso, false);
      courseSpec = this.warehouseWarMap.courseSpec;
      this.course = this.warehouseWarMap.courseScene;

      // Desaturated cold industrial horror warehouse + wet fog (never flat ambient)
      this.scene.background = new THREE.Color(0x0b0f14);
      this.scene.fog = new THREE.FogExp2(0x0c1117, 0.0145);
      this.camera.far = 140;
      this.camera.updateProjectionMatrix();
      this.hemiLight.color.setHex(0x637990);
      this.hemiLight.groundColor.setHex(0x0e1116);
      this.hemiLight.intensity = 0.34;
      this.sunLight.color.setHex(0xb8cde2);
      this.sunLight.intensity = 0.85;
      this.sunLight.position.set(10, 24, 8);
      arenaAudio.setAcousticSpace('interior');
      demoAlbum.setMusicYielded(false);
    } else if (isTower) {
      this.hotelMap = null;
      this.cityscapeMap = null;
      this.demo2Room = null;
      this.warehouseMap = null;
      this.warehouseWarMap = null;
      this.towerMap = buildSkyscraperMap(this.maxAniso);
      courseSpec = this.towerMap.courseSpec;
      this.course = this.towerMap.courseScene;

      // Dusk construction site: cold sky, long sightlines up the skeleton
      this.scene.background = new THREE.Color(0x0d1420);
      this.scene.fog = new THREE.FogExp2(0x0d1420, 0.0075);
      this.camera.far = 260;
      this.camera.updateProjectionMatrix();
      this.hemiLight.color.setHex(0x546a86);
      this.hemiLight.groundColor.setHex(0x0c0e12);
      this.hemiLight.intensity = 0.52;
      this.sunLight.color.setHex(0xa8c4e4);
      this.sunLight.intensity = 1.1;
      this.sunLight.position.set(18, 40, 8);
      arenaAudio.setAcousticSpace('street');
      demoAlbum.setMusicYielded(false);
    } else {
      this.hotelMap = null;
      this.demo2Room = buildDemo2Room(this.maxAniso);
      this.cityscapeMap = null;
      this.warehouseMap = null;
      this.towerMap = null;
      courseSpec = this.demo2Room.courseSpec;
      this.course = this.demo2Room.courseScene;

      this.scene.background = new THREE.Color(0x0b1016);
      this.scene.fog = new THREE.FogExp2(0x0b1016, 0.02);
      this.camera.far = 120;
      this.camera.updateProjectionMatrix();
      this.hemiLight.color.setHex(0x88a2bd);
      this.hemiLight.groundColor.setHex(0x10161e);
      this.hemiLight.intensity = 0.44;
      this.sunLight.color.setHex(0xd2e3f4);
      this.sunLight.intensity = 1.38;
      this.sunLight.position.set(5, 19, 4);
      arenaAudio.setAcousticSpace('interior');
      demoAlbum.setMusicYielded(false);
    }

    this.scene.add(this.course.group);
    if (this.ringTrain) {
      this.scene.add(this.ringTrain.root);
    }
    this._playerPos.copy(courseSpec.spawnPosition);

    if (!this.player) {
      this.createPlayerController(courseSpec, true);
    } else {
      this.player.setExternalControlDisabled(false);
      this.player.setCourseSpec(courseSpec);
    }
    this.player.update(0.001);

    const collisionWorld = isHotel
      ? this.hotelMap!.collisionWorld
      : isCity
        ? this.cityscapeMap!.collisionWorld
        : isWarehouse
          ? this.warehouseMap!.collisionWorld
          : isWarehouseWar
            ? this.warehouseWarMap!.collisionWorld
            : isTower
              ? this.towerMap!.collisionWorld
              : this.demo2Room!.collisionWorld;
    const edgeSpawnPoints = isHotel
      ? []
      : isCity
        ? this.cityscapeMap!.edgeSpawnPoints
        : isWarehouse
          ? this.warehouseMap!.edgeSpawnPoints
          : isWarehouseWar
            ? this.warehouseWarMap!.edgeSpawnPoints
            : isTower
              ? this.towerMap!.edgeSpawnPoints
              : this.demo2Room!.edgeSpawnPoints;

    this.zombies = buildProceduralZombieSystem(collisionWorld, 20261128 + this.hotelLevel * 13, {
      flatFloorY: 0,
      getFloorY: isHotel
        ? (x, curY, z) => this.hotelMap!.sampleFloorY(x, curY, z)
        : isCity
          ? (x, curY, z) => sampleCityscapeSurface(x, curY, z).floorY
          : isWarehouse
            ? (x, curY, z) => this.warehouseMap!.sampleFloorY(x, curY, z)
            : isWarehouseWar
              ? (x, curY, z) => this.warehouseWarMap!.sampleFloorY(x, curY, z)
              : isTower
                ? (x, curY, z) => this.towerMap!.sampleFloorY(x, curY, z)
                : undefined,
      castShadow: true,
      roomBounds: isHotel
        ? this.hotelMap!.bounds
        : isCity
          ? this.cityscapeMap!.bounds
          : isWarehouse
            ? this.warehouseMap!.bounds
            : isWarehouseWar
              ? this.warehouseWarMap!.bounds
              : isTower
                ? this.towerMap!.bounds
                : DEMO2_SPAWN_BOUNDS,
    });
    this.scene.add(this.zombies.root);

    this.weaponFxPool = new SharedWeaponFxPool(36);
    this.scene.add(this.weaponFxPool.root);

    this.cigarettePickups = createCigarettePickupSystem();
    this.scene.add(this.cigarettePickups.root);

    if (isHotel && this.hotelMap) {
      this.shooters = buildEnemyShooterSystem(
        collisionWorld,
        this.weaponFxPool,
        88123 + this.hotelLevel * 17,
        this.hotelMap.bounds,
      );
      this.scene.add(this.shooters.root);

      this.hotelDirector = createHotelDirector(
        this.hotelMap,
        {
          getZombies: () => this.zombies!,
          getEnemyShooters: () => this.shooters!,
          onHealPlayer: (amt) => this.demo2Director?.healPlayer(amt),
          onDamagePlayer: (amt) => this.demo2Director?.applyPlayerDamage(amt),
          onAddCigarettes: (packs) => this.demo2Director?.addCigarettePack(packs),
          onAdvanceLevel: (nextLv) => this.advanceHotelLevel(nextLv),
        },
        this.hotelCarryover,
      );
      this.scene.add(this.hotelDirector.root);
      this.camera.add(this.hotelDirector.workRig.root);
    }
    if ((isWarehouse && this.warehouseMap) || (isTower && this.towerMap)) {
      this.shooters = buildEnemyShooterSystem(
        collisionWorld,
        this.weaponFxPool,
        isWarehouse ? 77131 : 77177,
        isWarehouse ? this.warehouseMap!.bounds : this.towerMap!.bounds,
      );
      this.scene.add(this.shooters.root);
    }
    if (isWarehouseWar && this.warehouseWarMap) {
      this.shooters = buildEnemyShooterSystem(
        collisionWorld,
        this.weaponFxPool,
        78211,
        this.warehouseWarMap.bounds,
      );
      this.scene.add(this.shooters.root);

      this.warehouseWarDirector = new WarehouseWarDirector({
        getMap: () => this.warehouseWarMap,
        getZombies: () => this.zombies,
        getShooters: () => this.shooters,
        onSwapFloorAsync: (nextFloor) => this.swapWarehouseWarFloorAsync(nextFloor),
        onRideTremor: (intensity01) => {
          this._hitJoltPitch = THREE.MathUtils.clamp(
            this._hitJoltPitch + (Math.random() - 0.5) * 0.004 * intensity01,
            -0.02,
            0.02,
          );
          this._hitJoltRoll = THREE.MathUtils.clamp(
            this._hitJoltRoll + (Math.random() - 0.5) * 0.004 * intensity01,
            -0.02,
            0.02,
          );
        },
      });
      this._wwFloorPopulatedOnStart = false;
    }
    this.fpsWeaponView?.setMutedRealism(isHotel);

    if (isCity && this.cityscapeMap && cityTextures) {
      this.shooters = buildEnemyShooterSystem(
        collisionWorld,
        this.weaponFxPool,
        90421,
        this.cityscapeMap.bounds,
      );
      this.scene.add(this.shooters.root);

      this.vehicles = buildArenaVehicles(
        this.cityscapeMap.vehicleSlots,
        collisionWorld,
        this.cityscapeMap.bounds,
      );
      this.scene.add(this.vehicles.root);

      this.cityscapeAi = new CityscapeAI();
      this.economy = new CityscapeEconomy(this.cityscapeMap, this.cityscapeAi);
      this.scene.add(this.economy.root);

      this.cityscapeDestruction = new CityscapeDestructionSystem(collisionWorld);
      for (const bs of this.cityscapeMap.bombSiteSpecs) {
        this.cityscapeDestruction.registerSite(
          bs.id,
          bs.districtLabel,
          bs.enDistrictLabel,
          bs.x,
          bs.z,
          bs.ledgeRefs,
        );
      }
      this.scene.add(this.cityscapeDestruction.root);

      this.cityscapeActors = new CityscapeActors(
        cityTextures,
        collisionWorld,
        this.cityscapeMap.bounds,
        {
          associatePos: this.cityscapeMap.friendlyAssociatePos,
          dealers: this.cityscapeMap.dealerSpots,
          buyers: this.cityscapeMap.buyerSpots,
          safehouseFloorPos: this.cityscapeMap.safehouseFloorPos,
        },
      );
      this.scene.add(this.cityscapeActors.root);

      this.economy.setActorHooks({
        getActorPos: (id) => this.cityscapeActors?.getLiveRolePosition(id) ?? null,
        onDealAnim: (id) => this.cityscapeActors?.triggerDealGesture(id),
        onDealAmbush: (x, y, z, family) => {
          if (!this.shooters || !this.cityscapeMap) return;
          for (let k = 0; k < 2; k++) {
            const ang = k * 2.1 + 0.5;
            const sp = this.cityscapeMap.collisionWorld.resolveCircleAtY(
              x + Math.cos(ang) * 3.2,
              y,
              z + Math.sin(ang) * 3.2,
              0.45,
            );
            this.shooters.spawnShooterAt(sp.x, sp.z, {
              y,
              hp: 85,
              weaponId: k === 0 ? 'service_carbine' : 'full_auto_carbine',
              facingYaw: Math.atan2(this._playerPos.x - sp.x, this._playerPos.z - sp.z),
              role: 'ground',
              faction: family,
            });
          }
        },
      });

      this.carRadio = new CarRadio();
      this.carRadio.setAllowOnFoot(true);
      this.carRadio.onStateChange = (st) => {
        this.demo2Director?.setRadioHudState(
          st.power ? st.stationName : 'РАДИО ВЫКЛ',
          st.power ? st.freq : null,
          st.power ? st.trackTitle : null,
          3.8,
        );
      };

      // Scatter rooftop & underground cigarette loot packs
      for (const spot of this.cityscapeMap.lootSpots) {
        this.cigarettePickups.maybeDropAt(spot.x, spot.z, true, spot.y);
      }
    }

    this.fpsWeaponView = createFpsWeaponView(this.camera, {
      getRayTargets: (origin, radiusM) => this.getDemo2RayTargets(origin, radiusM),
      collisionWorld,
      fxPool: this.weaponFxPool,
      onHitNpc: (agentId, damage, shooterPos, hitPoint) =>
        this.handleDemoHit(agentId, damage, shooterPos, hitPoint),
      onPlayShotSound: (wid) => this.playSharedWeaponSound('fire', wid ?? 'service_carbine'),
      onSoundEvent: (ev, wid) => this.playSharedWeaponSound(ev, wid),
      useKitHands: true,
      maxAnisotropy: this.maxAniso,
      disableDirectKeybinds: true,
      flatFloorY: 0,
      districtTagOverride: 'DEMO',
    });

    this.cigaretteRig = createCigaretteSmokeRig(this.camera, this.maxAniso);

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
      collisionWorld,
      edgeSpawnPoints,
      getUndergroundSpawnPoints: isCity
        ? () => this.cityscapeMap!.undergroundSpawnPoints
        : undefined,
      getCityscapeSpawns: isCity
        ? () => ({
            shooters: this.cityscapeMap!.shooterSpawnPoints,
            snipers: this.cityscapeMap!.sniperPerches,
          })
        : undefined,
      getShooterWaveSpawns: isWarehouse
        ? () => this.warehouseMap!.shooterSpawnPoints
        : undefined,
      getFinaleState: isWarehouse
        ? () => ({
            ready: this.warehouseMap!.isRoofZone(
              this._playerPos.x,
              this._playerPos.y,
              this._playerPos.z,
            ),
            spawns: this.warehouseMap!.finaleSpawnPoints,
          })
        : isTower
          ? () => ({
              ready: this.towerMap!.isSummitZone(
                this._playerPos.x,
                this._playerPos.y,
                this._playerPos.z,
              ),
              spawns: this.towerMap!.finaleSpawnPoints,
            })
          : undefined,
      isCoverContext: () =>
        (this.mapId === 'warehouse' || this.mapId === 'warehouse_war') && this.coverContextNear,
      getEnemyShooters: () => this.shooters,
      getCigarettePickups: () => this.cigarettePickups,
      getMapId: () => this.mapId,
      onUseStash: () => {
        if (!this.economy || !this.demo2Director) return false;
        return this.economy.tryUseStash((delta, cap) =>
          this.demo2Director!.applyDopamineDelta(delta, cap),
        );
      },
      onRespawn: () => {
        if (this.vehicles?.getActiveVehicle()) {
          this.vehicles.exitVehicle();
          this.carRadio?.setInCar(false);
        }
        this.hotelDirector?.exitWorkMode();
        this._hijackState.active = false;
        this.player.setExternalControlDisabled(false);
        const sp =
          this.hotelMap?.spawnPos ??
          this.cityscapeMap?.courseSpec.spawnPosition ??
          this.warehouseMap?.courseSpec.spawnPosition ??
          this.warehouseWarMap?.courseSpec.spawnPosition ??
          this.towerMap?.courseSpec.spawnPosition ??
          this._playerPos;
        const yaw =
          this.hotelMap?.spawnYaw ??
          this.cityscapeMap?.courseSpec.spawnYawRad ??
          this.warehouseMap?.courseSpec.spawnYawRad ??
          this.warehouseWarMap?.courseSpec.spawnYawRad ??
          this.towerMap?.courseSpec.spawnYawRad ??
          0;
        this.player.setPoseForVerification(sp.x, sp.y, sp.z, yaw, 0);
        this.player.update(0.001);
        this._playerPos.copy(sp);
      },
      onKitSoundEvent: (payload) => this.emitKitSound(payload),
      onDamageTaken: () => {
        this.onDamageFlash?.();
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
    if (this.carRadio) {
      const st = this.carRadio.getState();
      this.demo2Director.setRadioHudState(st.stationName, st.freq, st.trackTitle, 3.8);
    }
    if (autoStartWaves) {
      this.demo2Director.begin();
      if (isWarehouseWar && this.warehouseWarMap && this.warehouseWarDirector) {
        this.warehouseWarDirector.populateCurrentFloor(this.warehouseWarMap);
        this._wwFloorPopulatedOnStart = true;
      }
    }
    this.onDemoHud?.(this.demo2Director.getHudState());

    if (isWarehouseWar && this.warehouseWarMap && typeof window !== 'undefined') {
      (window as unknown as Record<string, unknown>).__warehouseWarDebug = {
        getState: () => ({
          fps: this.liveFps,
          frameMs: this.liveFrameMs,
          playerPos: { x: this._playerPos.x, y: this._playerPos.y, z: this._playerPos.z },
          playerState: this.player.getState(),
          parkourExt: this.player.getParkourExtensionState(),
          parkourAnim: {
            parkourState: this._parkourState.parkourState,
            ledgeBlend: this._parkourState.ledgeBlend,
            ledgeClimbProgress01: this._parkourState.ledgeClimbProgress01,
            stepUpBlend: this._parkourState.stepUpBlend,
            stepUpProgress01: this._parkourState.stepUpProgress01,
            vaultBlend: this._parkourState.vaultBlend,
            vaultProgress01: this._parkourState.vaultProgress01,
            hasPkLeftHandPose: this._parkourState.hasPkLeftHandPose,
            hasPkStepUpHandPose: this._parkourState.hasPkStepUpHandPose,
            hasPkRightHandPose: this._parkourState.hasPkRightHandPose,
          },
          war: this.warehouseWarDirector?.getHudSnapshot() ?? null,
          zombies: this.zombies?.agents.map((z) => ({
            key: z.key ?? `zombie_${z.id}`,
            x: z.x,
            y: z.y,
            z: z.z,
            hp: z.hp,
            maxHp: z.maxHp,
            alive: z.alive,
            isJuggernaut: Boolean(z.isJuggernaut),
          })) ?? [],
          shooters: this.shooters?.agents.map((s) => ({
            key: s.key,
            x: s.x,
            y: s.y,
            z: s.z,
            hp: s.hp,
            alive: s.alive,
            behavior: s.behavior,
          })) ?? [],
          mountTestCrate: this.warehouseWarMap?.mountTestCrate ?? null,
          wallRunWall: this.warehouseWarMap?.wallRunWall ?? null,
        }),
        startFight: () => this.startFight(),
        beginViaGamepadPath: () => {
          this.demo2Director?.begin();
        },
        triggerSmoke: () => this.demo2Director?.tryStartSmoke() ?? false,
        getSmokeState: () => this.demo2Director?.getSmokeRenderState() ?? null,
        damagePlayer: (amount: number) => this.demo2Director?.applyPlayerDamage(amount),
        getHealth: () => this.demo2Director?.getPlayerHealth() ?? 0,
        triggerHide: () => (this.coverState.active ? (this.exitCover(), false) : this.tryEnterHideBehindClosestObject()),
        getCoverState: () => ({
          active: this.coverState.active,
          near: this.coverContextNear,
          isLowCover: this.coverState.isLowCover,
          peekEdgeSign: this.coverState.peekEdgeSign,
          peekOverTop: this.coverState.peekOverTop,
          lean01: this.coverState.lean01,
          hide01: this.coverState.hide01,
          hideX: this.coverState.hideX,
          hideZ: this.coverState.hideZ,
        }),
        triggerBloodSplatter: (intensity = 0.65) =>
          this.demo2Director?.triggerCameraBloodSplatter(intensity),
        testFireShake: (weaponId: PlayerWeaponId = 'rustShotgun') => {
          this.player.applyWeaponFireShake(weaponId, 0);
        },
        unlockAudio: () => {
          this.audio.unlock();
          arenaAudio.unlock();
        },
        testPlayerGunshot: (weaponId: PlayerWeaponId = 'retroSmg') => {
          arenaAudio.unlock();
          const prof = mapWeaponIdToGunshotProfile(weaponId);
          return prof ? arenaAudio.playGunshot(prof, 0) : false;
        },
        setPose: (x: number, y: number, z: number, yaw: number, pitch = 0) => {
          this.player.setPoseForVerification(x, y, z, yaw, pitch);
          this.player.update(0.001);
          this._playerPos.set(x, y, z);
        },
        setWarMode: (mode: 'three_way_war' | 'team_up_player') => {
          this.warehouseWarDirector?.setWarMode(mode);
        },
        clearFloor: () => {
          this.warehouseWarDirector?.clearFloorEnemies();
        },
        activateElevator: (force = false) => {
          return this.warehouseWarDirector?.tryActivateElevator(this._playerPos, force) ?? false;
        },
        loadFloorDirect: async (floor: WarehouseWarFloorNumber) => {
          await this.swapWarehouseWarFloorAsync(floor);
        },
        healPlayer: () => {
          this.demo2Director?.healPlayer(100);
        },
        selectSlot: (slot: number) => {
          this.demo2Director?.selectSlot(slot);
        },
      };
    }

    if (isHotel && this.hotelMap && typeof window !== 'undefined') {
      (window as unknown as Record<string, unknown>).__hotelDebug = {
        getState: () => ({
          fps: this.liveFps,
          frameMs: this.liveFrameMs,
          level: this.hotelLevel,
          playerPos: { x: this._playerPos.x, y: this._playerPos.y, z: this._playerPos.z },
          hotel: this.hotelDirector?.getSnapshot(),
          hud: this.demo2Director?.getHudState(),
        }),
        getSoakCounts: () => ({
          hotel: this.hotelDirector?.getSoakCounts(),
          director: this.demo2Director?.getSoakCounts(),
        }),
        triggerPhone: () => this.hotelDirector?.triggerPhoneRingNow(),
        interact: () => this.hotelDirector?.tryInteract(this._playerPos, this.player.getState().yaw),
        knock: () => this.hotelDirector?.tryKnockDoor(this._playerPos, this.player.getState().yaw),
        drop: () => this.hotelDirector?.tryDropCarried(this._playerPos),
        callElevator: (floor: number) => this.hotelMap?.commandElevatorToFloor(floor),
        cycleElevator: (delta: 1 | -1) => this.hotelDirector?.cycleElevatorFloor(delta),
        openDoor: (roomNumber: string | number) => {
          this.hotelMap?.setRoomDoorState(String(roomNumber), 'open');
        },
        advanceLevel: () => this.advanceHotelLevel(this.hotelLevel + 1),
        teleportTo: (x: number, y: number, z: number, yaw = 0) => {
          this.hotelDirector?.exitWorkMode();
          this.player.setExternalControlDisabled(false);
          this.player.setPoseForVerification(x, y, z, yaw, 0);
          this.player.update(0.001);
          this._playerPos.set(x, y, z);
        },
        checkSightline: (
          x0: number,
          y0: number,
          z0: number,
          x1: number,
          y1: number,
          z1: number,
        ) => this.hotelMap?.collisionWorld.hasLineOfSight3D(x0, y0, z0, x1, y1, z1) ?? false,
      };
    }

    if (isCity && typeof window !== 'undefined') {
      (window as unknown as Record<string, unknown>).__cityscapeDebug = {
        getPlayerPos: () => ({ x: this._playerPos.x, y: this._playerPos.y, z: this._playerPos.z }),
        teleport: (x: number, y: number, z: number, yaw = 0) => {
          if (this.vehicles?.getActiveVehicle()) {
            this.vehicles.exitVehicle();
            this.carRadio?.setInCar(false);
          }
          this.player.setExternalControlDisabled(false);
          this.player.setPoseForVerification(x, y, z, yaw, 0);
          this.player.update(0.001);
        },
        sampleSurface: (x: number, curY: number, z: number) => sampleCityscapeSurface(x, curY, z),
        classifySpace: (x: number, y: number, z: number) => classifyCityscapeSpace(x, y, z),
        isInsideInterior: (x: number, y: number, z: number) => isInsideInterior(x, y, z),
        getStats: () => ({
          fps: this.liveFps,
          frameMs: this.liveFrameMs,
          vehicles: this.vehicles?.vehicles.map((v) => ({
            key: v.key,
            kind: v.kind,
            x: v.x,
            y: v.y,
            z: v.z,
            speedMps: v.speedMps,
            vy: v.vy,
            rollRad: v.rollRad,
            pitchRad: v.pitchRad,
            hp: v.hp,
            playerDriving: v.playerDriving,
            occupiedByEnemy: v.occupiedByEnemy,
            hasCivilianDriver: v.hasCivilianDriver,
          })),
          snatch: this.vehicles?.getSnatchVanStatus(),
          economy: this.economy?.getDebugLedgers(),
          hud: this.demo2Director?.getHudState(),
          shootersAlive: this.shooters?.getAliveCount(),
          snipersAlive: this.shooters?.getAliveCount('sniper'),
          trainPose: this.ringTrain?.getTrainWorldPose(),
          bombSites: this.cityscapeDestruction?.sites.map((s) => ({
            id: s.id,
            phase: s.phase,
            x: s.x,
            z: s.z,
          })),
        }),
        triggerSnatch: (mode: 'stalk' | 'fast_come') => this.vehicles?.triggerSnatchCycle(mode),
        damageSnatchStruggle: (dmg: number) => this.vehicles?.damageSnatchStruggle(dmg),
        triggerBomb: () => this.cityscapeDestruction?.triggerAttack(this.elapsedSec),
        triggerSniperWave: () =>
          this.cityscapeMap && this.shooters
            ? this.shooters.spawnSniperWave(this.cityscapeMap.sniperPerches, 2, this._playerPos)
            : 0,
        sniff: () => this.demo2Director?.triggerSniff(),
        tryVehicleAction: () => this.tryVehicleInteract(),
        tryEconomyAction: () => this.tryEconomyInteract(),
        triggerMelee: () => this.tryTriggerContextualMelee(),
        getStance: () => this.player.getStance(),
        getMeleeState: () => ({ ...this._meleeState }),
        useStash: () =>
          this.economy?.tryUseStash((d, c) => this.demo2Director?.applyDopamineDelta(d, c)),
        getSurface: sampleCityscapeSurface,
        testVehicleImpact: (key: string, impactMps: number, nx = 1, nz = 0) => {
          const v = this.vehicles?.vehicles.find((c) => c.key === key);
          if (!v) return null;
          v.vx += nx * impactMps;
          v.vz += nz * impactMps;
          return { vy: v.vy, rollVel: v.rollVel };
        },
      };
    }
  }

  public getMapId(): DemoMapId {
    return this.mapId;
  }

  public setMap(mapId: DemoMapId, autoStartWaves = false) {
    if (this.mode !== 'demo2' || this.disposed) return;
    if (this.mapId === mapId) return;
    this.disposeDemo2World();
    this.mountDemo2World(mapId, autoStartWaves);
  }

  private triggerHitCameraBloodSplatter(
    shooterPos: THREE.Vector3,
    targetX: number,
    targetY: number,
    targetZ: number,
    damage: number,
  ): void {
    const dist = Math.hypot(targetX - shooterPos.x, targetY - shooterPos.y, targetZ - shooterPos.z);
    // Smooth outer-edge lens blood splatter from close up through moderate range (<= 7.5m)
    if (dist <= 7.5) {
      const range01 = THREE.MathUtils.clamp(1 - (dist - 1.2) / 6.3, 0, 1);
      const smoothRange = range01 * range01 * (3 - 2 * range01);
      const dmgBoost = THREE.MathUtils.clamp(damage / 55, 0.75, 1.22);
      const intensity = (0.20 + smoothRange * 0.46) * dmgBoost;
      this.demo2Director?.triggerCameraBloodSplatter(intensity);
    }
  }

  private handleDemoHit(
    agentId: string,
    damage: number,
    shooterPos: THREE.Vector3,
    hitPoint?: THREE.Vector3,
  ) {
    if (agentId.startsWith('hotel_npc_')) {
      this.hotelDirector?.applyNpcDamage(agentId, damage, shooterPos);
      return;
    }
    if (agentId.startsWith('shooter_')) {
      const target = this.shooters?.agents.find((a) => a.key === agentId);
      const wasAlive = Boolean(target && target.alive && !target.dying);
      this.shooters?.applyDamage(agentId, damage, shooterPos, hitPoint);
      if (target) {
        const hx = hitPoint ? hitPoint.x : target.x;
        const hy = hitPoint ? hitPoint.y : target.y + 1.15;
        const hz = hitPoint ? hitPoint.z : target.z;
        this.triggerHitCameraBloodSplatter(shooterPos, hx, hy, hz, damage);
      }
      if (wasAlive && target && (!target.alive || target.dying)) {
        this.economy?.recordFactionKill(target.faction, true);
        this.cityscapeActors?.notifyChaos(target.x, target.z, 26);
      }
      return;
    }
    if (agentId.startsWith('car_')) {
      this.vehicles?.applyDamage(agentId, damage, hitPoint, (x, y, z) => {
        this.shooters?.spawnShooterAt(x, z, {
          y,
          hp: 65,
          facingYaw: Math.random() * Math.PI * 2,
          role: 'ground',
          faction: 'rival',
          stunSec: 2.0,
        });
      });
      return;
    }
    if (agentId === 'snatch_van') {
      this.vehicles?.damageSnatchStruggle(damage);
      return;
    }
    const zTarget = this.zombies?.agents.find(
      (z) => z.key === agentId || `zombie_${z.id}` === agentId,
    );
    this.zombies?.applyDamage(agentId, damage, shooterPos, hitPoint);
    if (zTarget) {
      const hx = hitPoint ? hitPoint.x : zTarget.x;
      const hy = hitPoint ? hitPoint.y : zTarget.y + 1.15;
      const hz = hitPoint ? hitPoint.z : zTarget.z;
      this.triggerHitCameraBloodSplatter(shooterPos, hx, hy, hz, damage);
    }
  }

  private collectExtraMeleeTargets(): Array<{ agentId: string; x: number; z: number }> {
    const out = this._meleeOutScratch;
    out.length = 0;
    if (this.shooters) {
      this._meleeRawScratch.length = 0;
      this.shooters.getMeleeTargets(this._meleeRawScratch);
      for (let i = 0; i < this._meleeRawScratch.length; i++) {
        const t = this._meleeRawScratch[i];
        if (Math.abs(t.y - this._playerPos.y) <= 2.6) {
          out.push({ agentId: t.id, x: t.x, z: t.z });
        }
      }
    }
    const snatch = this.vehicles?.getSnatchVanStatus();
    if (snatch && snatch.struggleActive) {
      out.push({ agentId: 'snatch_van', x: snatch.vanX, z: snatch.vanZ });
    }
    return out;
  }

  private getDemo2RayTargets(origin: THREE.Vector3, radiusM: number): FpsRayTarget[] {
    const out = this._rayTargetsScratch;
    out.length = 0;
    if (this.zombies) {
      const zTargets = this.zombies.getRayTargets(origin, radiusM);
      for (let i = 0; i < zTargets.length; i++) out.push(zTargets[i]);
    }
    if (this.shooters) {
      const sTargets = this.shooters.getRayTargets(origin, radiusM);
      for (let i = 0; i < sTargets.length; i++) out.push(sTargets[i]);
    }
    if (this.hotelDirector) {
      const hTargets = this.hotelDirector.getNpcRayTargets(origin, radiusM);
      for (let i = 0; i < hTargets.length; i++) out.push(hTargets[i]);
    }
    if (this.vehicles) {
      const vTargets = this.vehicles.getRayTargets(origin, radiusM);
      for (let i = 0; i < vTargets.length; i++) out.push(vTargets[i]);
    }
    const wTargets = this.hotelMap
      ? this.hotelMap.worldRayTargets
      : this.cityscapeMap
        ? this.cityscapeMap.worldRayTargets
        : this.warehouseMap
          ? this.warehouseMap.worldRayTargets
          : this.warehouseWarMap
            ? this.warehouseWarMap.worldRayTargets
            : this.towerMap
              ? this.towerMap.worldRayTargets
              : this.demo2Room?.worldRayTargets;
    if (wTargets) {
      for (let i = 0; i < wTargets.length; i++) out.push(wTargets[i]);
    }
    return out;
  }

  private emitKitSound(ev: PlayerSoundEventPayload) {
    this.audio.unlock();
    arenaAudio.unlock();

    // Real recorded gunfire & weapon acoustics on ALL maps — never layer fake synth shots over real WAVs!
    if (ev.event === 'fire') {
      const prof = mapWeaponIdToGunshotProfile(ev.weaponId);
      const playedReal = prof ? arenaAudio.playGunshot(prof, 0) : false;
      if (!playedReal) {
        this.audio.handleSoundEvent(ev);
      }
    } else if (ev.event === 'pump') {
      arenaAudio.play('pump_rack', 0);
    } else if (ev.event === 'dry_fire') {
      arenaAudio.play('dry_fire', 0);
    } else if (ev.event === 'swing') {
      arenaAudio.playGunshot('sword_swing', 0);
    } else if (ev.event === 'blade_hit') {
      arenaAudio.playGunshot('sword_hit', 0);
    } else {
      this.audio.handleSoundEvent(ev);
    }

    if (this.mapId === 'hotel') {
      if (ev.event === 'fire') {
        this.hotelDirector?.onPlayerFiredShot(this._playerPos);
      }
    } else if (this.mapId === 'cityscape') {
      if (ev.event === 'fire') {
        this.vehicles?.notifyGunfire(this._playerPos.x, this._playerPos.y, this._playerPos.z);
        this.cityscapeActors?.notifyChaos(this._playerPos.x, this._playerPos.z, 26);
        this.cityscapeAi?.addHeat(2.2);
        // Point-blank struggle resistance during Snatch grab even if barrel clips close to van door
        const snatch = this.vehicles?.getSnatchVanStatus();
        if (snatch?.struggleActive) {
          this.vehicles?.damageSnatchStruggle(28);
        }
      } else if (ev.event === 'swing') {
        const snatch = this.vehicles?.getSnatchVanStatus();
        if (snatch?.struggleActive) {
          this.vehicles?.damageSnatchStruggle(42);
        }
      }
    }

    if (ev.event === 'fire') {
      // Crisp tactical firing camera recoil + Xbox controller dual-rumble vibration for intense feel without eye strain!
      const adsBlend = this.demo2Director?.getAdsState().adsBlend ?? 0;
      this.player.applyWeaponFireShake(ev.weaponId, adsBlend);
      if (ev.weaponId === 'rustShotgun') {
        this.triggerControllerRumble(0.95, 0.72, 130);
      } else if (ev.weaponId === 'pistol9mm') {
        this.triggerControllerRumble(0.58, 0.42, 65);
      } else {
        this.triggerControllerRumble(0.54, 0.38, 58);
      }
      if (this.postBlur) {
        const strength =
          ev.weaponId === 'rustShotgun' ? 0.32 : ev.weaponId === 'pistol9mm' ? 0.16 : 0.20;
        this.postBlur.triggerRecoilMicroSmear(strength);
      }
    } else if (ev.event === 'pump' || ev.event === 'reload_end') {
      this.triggerControllerRumble(0.28, 0.22, 50);
    }
  }

  /** Fires Xbox/WebGamepad dual-rumble haptic feedback safely on any connected controller. */
  private triggerControllerRumble(
    strongMagnitude: number,
    weakMagnitude: number,
    durationMs: number,
  ) {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return;
    const pads = navigator.getGamepads();
    for (const p of pads) {
      if (!p || !p.connected) continue;
      const actuator = (
        p as Gamepad & {
          vibrationActuator?: {
            playEffect?: (
              type: string,
              params: {
                startDelay: number;
                duration: number;
                weakMagnitude: number;
                strongMagnitude: number;
              },
            ) => Promise<string>;
          };
        }
      ).vibrationActuator;
      if (actuator && typeof actuator.playEffect === 'function') {
        try {
          void actuator.playEffect('dual-rumble', {
            startDelay: 0,
            duration: Math.max(20, Math.round(durationMs)),
            weakMagnitude: THREE.MathUtils.clamp(weakMagnitude, 0, 1),
            strongMagnitude: THREE.MathUtils.clamp(strongMagnitude, 0, 1),
          });
        } catch {
          // ignore unsupported rumble effect
        }
      }
      break;
    }
  }

  private playSharedWeaponSound(event: SharedWeaponSoundEvent, weaponId: SharedWeaponId) {
    const mapped: PlayerWeaponId =
      weaponId === 'pump_shotgun'
        ? 'rustShotgun'
        : weaponId === 'full_auto_carbine'
          ? 'rustSmg'
          : (weaponId as string) === 'futuristic'
            ? 'futuristic'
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

  private tryAutoLoadTrunkProduct(carKey: string): void {
    if (!this.economy || !this.vehicles) return;
    if (this.economy.isCarryingPhysicalProduct()) {
      const st = this.economy.getStashState();
      if (this.vehicles.storeTrunkProduct(carKey, st.bagUnits)) {
        this.economy.onProductStoredInTrunk(carKey);
      }
    }
  }

  private tryVehicleInteract(): boolean {
    if (!this.vehicles || !this.demo2Director) return false;
    if (this._hijackState.active) return false;
    const active = this.vehicles.getActiveVehicle();
    if (active) {
      const exitPt = this.vehicles.exitVehicle();
      if (exitPt) {
        this.carRadio?.setInCar(false);
        this.player.setExternalControlDisabled(false);
        this.player.setPoseForVerification(exitPt.x, exitPt.y, exitPt.z, exitPt.yaw, 0);
        this._playerPos.set(exitPt.x, exitPt.y, exitPt.z);
        return true;
      }
      return false;
    }

    const prompt = this.vehicles.findNearbyInteractable(
      this._playerPos.x,
      this._playerPos.y,
      this._playerPos.z,
      this.economy?.isCarryingPhysicalProduct() ?? false,
    );
    if (!prompt) return false;

    if (prompt.action === 'enter') {
      if (this.vehicles.enterVehicle(prompt.carKey)) {
        this.carRadio?.setInCar(true);
        this.tryAutoLoadTrunkProduct(prompt.carKey);
        this.player.setExternalControlDisabled(true);
        return true;
      }
      return false;
    }

    if (prompt.action === 'usurp' || prompt.action === 'break_in') {
      this._hijackState.active = true;
      this._hijackState.kind = prompt.action;
      this._hijackState.carKey = prompt.carKey;
      this._hijackState.timer = 0;
      this._hijackState.dur = prompt.action === 'usurp' ? 0.56 : 0.6;
      this._hijackState.stageDone = false;
      this.vehicles.setDriverDoorOpen(prompt.carKey, 1);
      this.player.setExternalControlDisabled(true);
      arenaAudio.play(prompt.action === 'usurp' ? 'hijack_pull' : 'break_in_jimmy');
      return true;
    }
    return false;
  }

  private tryEconomyInteract(kindOverride?: 'trunk_store'): boolean {
    if (!this.economy || !this.vehicles || !this.demo2Director) return false;
    if (this.vehicles.getActiveVehicle() || this._hijackState.active) return false;

    if (!kindOverride && this.cityscapeDestruction) {
      const defuse = this.cityscapeDestruction.findDefusePrompt(
        this._playerPos.x,
        this._playerPos.y,
        this._playerPos.z,
      );
      if (defuse) {
        return this.cityscapeDestruction.tryDefuse(defuse.siteId, this.elapsedSec);
      }
    }

    const nearby = this.vehicles.findNearbyInteractable(
      this._playerPos.x,
      this._playerPos.y,
      this._playerPos.z,
      this.economy.isCarryingPhysicalProduct(),
    );

    if (!kindOverride && nearby?.action === 'trunk_store_product') {
      const st = this.economy.getStashState();
      if (this.vehicles.storeTrunkProduct(nearby.carKey, st.bagUnits)) {
        this.economy.onProductStoredInTrunk(nearby.carKey);
        this._trunkAnimMode = 'trunk_load';
        this._trunkAnimTimer = 0.85;
        arenaAudio.play('door_slam');
        return true;
      }
    }

    if (!kindOverride && nearby?.action === 'trunk_take_product') {
      const taken = this.vehicles.takeTrunkProduct(nearby.carKey);
      if (taken > 0) {
        this.economy.onProductTakenFromTrunk();
        this._trunkAnimMode = 'trunk_unload';
        this._trunkAnimTimer = 0.85;
        arenaAudio.play('door_slam');
        return true;
      }
    }

    const car = nearby ? this.vehicles.vehicles.find((v) => v.key === nearby.carKey) : null;

    if (kindOverride === 'trunk_store' && car) {
      return this.economy.executePrompt(
        { kind: 'trunk_store', label: '', targetId: car.key },
        {
          onStoreTrunkCash: (ck, amt) => this.vehicles!.storeTrunkCash(ck, amt),
        },
      );
    }

    const prompt = this.economy.findPrompt(
      this._playerPos.x,
      this._playerPos.y,
      this._playerPos.z,
      car?.key ?? null,
      car?.trunkCash ?? 0,
    );
    if (!prompt) return false;
    if (prompt.kind === 'trunk_store') return false; // [K] handles store so [E/X] stays clean

    return this.economy.executePrompt(prompt, {
      onBuyCigPack: () => this.demo2Director?.addCigarettePack(1),
      onStoreTrunkCash: (ck, amt) => this.vehicles!.storeTrunkCash(ck, amt),
      onTakeTrunkCash: (ck) => this.vehicles!.takeTrunkCash(ck),
    });
  }

  // ============ TIGHT WALL-HUG COVER & PARALLEL-POV CORNER PEEK ============
  // Pressing LB + RB simultaneously ONCE (or keyboard Q) when close (<= 1.65m) to a solid
  // wall/crate/pillar locks the player tightly against the wall and turns their POV parallel
  // to the wall they are hugging. You can slide right up to either edge of the wall without
  // detaching; cover stays locked until you press LB + RB (or Q) again!
  // Holding ADS (LT / RMB) glides smoothly to the closest edge, swings POV around the corner
  // so you can aim freely & shoot, and pulls back tight & parallel when released.
  private findClosestHideFace(maxDistM = 1.65): {
    hideX: number;
    hideZ: number;
    faceCenterX: number;
    faceCenterZ: number;
    normalX: number;
    normalZ: number;
    tangentX: number;
    tangentZ: number;
    halfSpan: number;
    boxTop: number;
    isLowCover: boolean;
    dist: number;
  } | null {
    const activeBoxes =
      this.mapId === 'warehouse_war'
        ? this.warehouseWarMap?.courseSpec.boxes
        : this.mapId === 'warehouse'
          ? this.warehouseMap?.courseSpec.boxes
          : this.mapId === 'cityscape'
            ? this.cityscapeMap?.courseSpec.boxes
            : this.mapId === 'skyscraper'
              ? this.towerMap?.courseSpec.boxes
              : this.demo2Room?.courseSpec.boxes;
    if (!activeBoxes) return null;

    const px = this._playerPos.x;
    const py = this._playerPos.y;
    const pz = this._playerPos.z;
    if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz)) return null;
    // Hug right against the collider face (playerRadiusM = 0.42)
    const standoff = 0.425;

    let best: {
      hideX: number;
      hideZ: number;
      faceCenterX: number;
      faceCenterZ: number;
      normalX: number;
      normalZ: number;
      tangentX: number;
      tangentZ: number;
      halfSpan: number;
      boxTop: number;
      isLowCover: boolean;
      dist: number;
    } | null = null;

    for (let i = 0; i < activeBoxes.length; i++) {
      const b = activeBoxes[i];
      const base = b.center.y - b.halfExtents.y;
      const top = b.center.y + b.halfExtents.y;
      const height = top - base;
      // Allow hugging any solid wall, partition, pillar, shelf, desk, or crate on the current floor
      if (height < 0.78) continue;
      if (base > py + 0.65 || top < py + 0.78) continue;
      const hw = b.halfExtents.x;
      const hd = b.halfExtents.z;
      // Skip giant flat floor/ceiling slabs (very wide on BOTH axes)
      if (hw > 11 && hd > 11) continue;

      const minX = b.center.x - hw;
      const maxX = b.center.x + hw;
      const minZ = b.center.z - hd;
      const maxZ = b.center.z + hd;
      const clampedX = THREE.MathUtils.clamp(px, minX, maxX);
      const clampedZ = THREE.MathUtils.clamp(pz, minZ, maxZ);
      const dx = px - clampedX;
      const dz = pz - clampedZ;
      const edgeDist = Math.hypot(dx, dz);
      if (!Number.isFinite(edgeDist) || edgeDist > maxDistM || edgeDist < 0.001) continue;

      let nx = 0;
      let nz = 0;
      let tx = 1;
      let tz = 0;
      let fcx = b.center.x;
      let fcz = b.center.z;
      let halfSpan = hw;

      if (Math.abs(dx) >= Math.abs(dz)) {
        nx = dx >= 0 ? 1 : -1;
        nz = 0;
        tx = 0;
        tz = 1;
        fcx = nx > 0 ? maxX : minX;
        fcz = b.center.z;
        halfSpan = hd;
      } else {
        nx = 0;
        nz = dz >= 0 ? 1 : -1;
        tx = 1;
        tz = 0;
        fcx = b.center.x;
        fcz = nz > 0 ? maxZ : minZ;
        halfSpan = hw;
      }

      const along = THREE.MathUtils.clamp(
        (px - fcx) * tx + (pz - fcz) * tz,
        -Math.max(0, halfSpan - 0.06),
        Math.max(0, halfSpan - 0.06),
      );
      const hideX = fcx + nx * standoff + tx * along;
      const hideZ = fcz + nz * standoff + tz * along;

      if (!best || edgeDist < best.dist) {
        best = {
          hideX,
          hideZ,
          faceCenterX: fcx,
          faceCenterZ: fcz,
          normalX: nx,
          normalZ: nz,
          tangentX: tx,
          tangentZ: tz,
          halfSpan,
          boxTop: top,
          isLowCover: top - py <= 1.56,
          dist: edgeDist,
        };
      }
    }

    return best;
  }

  private tryEnterHideBehindClosestObject(): boolean {
    if (!this.demo2Director?.isStarted() || this.demo2Director.isGameOver()) {
      return false;
    }
    const candidate = this.findClosestHideFace(1.65);
    if (!candidate) return false;

    const cs = this.coverState;
    cs.active = true;
    cs.floorY = this._playerPos.y;
    cs.faceCenterX = candidate.faceCenterX;
    cs.faceCenterZ = candidate.faceCenterZ;
    cs.normalX = candidate.normalX;
    cs.normalZ = candidate.normalZ;
    cs.tangentX = candidate.tangentX;
    cs.tangentZ = candidate.tangentZ;
    cs.halfSpan = candidate.halfSpan;
    cs.boxTop = candidate.boxTop;
    cs.isLowCover = candidate.isLowCover;
    cs.hideX = candidate.hideX;
    cs.hideZ = candidate.hideZ;
    cs.x = candidate.hideX;
    cs.z = candidate.hideZ;
    const along =
      (this._playerPos.x - cs.faceCenterX) * cs.tangentX +
      (this._playerPos.z - cs.faceCenterZ) * cs.tangentZ;
    // Prefer whichever corner edge the player is closest to; if centered, align with current look direction
    if (Math.abs(along) > 0.14) {
      cs.peekEdgeSign = along >= 0 ? 1 : -1;
    } else {
      const yaw = this.player.getState().yaw;
      const lookX = -Math.sin(yaw);
      const lookZ = -Math.cos(yaw);
      cs.peekEdgeSign = lookX * cs.tangentX + lookZ * cs.tangentZ >= 0 ? 1 : -1;
    }
    cs.side = cs.peekEdgeSign;
    // If barricade is shorter than the player, allow peeking OVER the top anywhere except right at the corner edge!
    const distToEdge = Math.max(0, cs.halfSpan - Math.abs(along));
    cs.peekOverTop = cs.isLowCover && distToEdge >= 0.32;
    cs.leanDirX = cs.tangentX * cs.peekEdgeSign;
    cs.leanDirZ = cs.tangentZ * cs.peekEdgeSign;
    // Smoothly turn POV parallel to the wall as we hug into cover
    cs.turnInTimer = 0.65;
    cs.adsTurnTimer = 0;
    cs.wasAdsPeeking = false;
    return true;
  }

  private exitCover() {
    this.coverState.active = false;
    this.coverState.side = 0;
    this.coverState.turnInTimer = 0;
    this.coverState.adsTurnTimer = 0;
    this.coverState.wasAdsPeeking = false;
    this.player.setCoverHidePose(0, 0);
  }

  private updateCover(dt: number) {
    const cs = this.coverState;
    const inVehicle = Boolean(this.vehicles?.getActiveVehicle());
    if (inVehicle || !this.demo2Director?.isStarted() || this.demo2Director.isGameOver()) {
      if (cs.active) this.exitCover();
      this.coverContextNear = false;
      this.demo2Director?.setCoverHudState(false, false);
      return;
    }

    const nearCandidate = cs.active ? null : this.findClosestHideFace(1.65);
    this.coverContextNear = cs.active || nearCandidate !== null;

    // Poll first connected gamepad for simultaneous LB (4) + RB (5) chord!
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
    const lbDown = pad ? (pad.buttons[4]?.pressed ?? false) : false;
    const rbDown = pad ? (pad.buttons[5]?.pressed ?? false) : false;
    const lbJust = lbDown && !this._padCoverLbWas;
    const rbJust = rbDown && !this._padCoverRbWas;
    this._padCoverLbWas = lbDown;
    this._padCoverRbWas = rbDown;

    if (lbJust) this._padCoverLbTimer = 0.18;
    else if (this._padCoverLbTimer > 0) this._padCoverLbTimer = Math.max(0, this._padCoverLbTimer - dt);

    if (rbJust) this._padCoverRbTimer = 0.18;
    else if (this._padCoverRbTimer > 0) this._padCoverRbTimer = Math.max(0, this._padCoverRbTimer - dt);

    const bothHeldNow = lbDown && rbDown;
    const chordHit =
      bothHeldNow &&
      !this._padCoverChordConsumed &&
      (lbJust || rbJust || this._padCoverLbTimer > 0 || this._padCoverRbTimer > 0);
    if (!bothHeldNow) {
      this._padCoverChordConsumed = false;
    }

    const qDown = this._heldKeys.has('KeyQ');
    const qJust = qDown && !this._keyCoverQWas;
    this._keyCoverQWas = qDown;

    // Toggle cover strictly by pressing LB + RB (or Q) once to enter, and again to exit!
    if (chordHit || qJust) {
      if (chordHit) {
        this._padCoverChordConsumed = true;
        this._padCoverLbTimer = 0;
        this._padCoverRbTimer = 0;
      }
      if (cs.active) {
        this.exitCover();
      } else {
        this.tryEnterHideBehindClosestObject();
      }
    }

    if (cs.active) {
      const pSt = this.player.getState();
      const adsBlend = this.demo2Director.getAdsState().adsBlend;
      const isAdsPeeking = adsBlend > 0.14;
      const standoff = 0.425;

      // Project player strictly along the wall face — you can slide smoothly all the way
      // to either edge of the wall, and it NEVER lets you slip off or detach until LB+RB is pressed again!
      const rawAlong =
        (this._playerPos.x - cs.faceCenterX) * cs.tangentX +
        (this._playerPos.z - cs.faceCenterZ) * cs.tangentZ;
      const maxAlong = Math.max(0, cs.halfSpan - 0.05);
      const clampedAlong = THREE.MathUtils.clamp(rawAlong, -maxAlong, maxAlong);

      if (!isAdsPeeking) {
        // Just released ADS? Smoothly turn POV back parallel to the wall!
        if (cs.wasAdsPeeking) {
          cs.wasAdsPeeking = false;
          cs.turnInTimer = 0.55;
        }
        cs.hideX = cs.faceCenterX + cs.normalX * standoff + cs.tangentX * clampedAlong;
        cs.hideZ = cs.faceCenterZ + cs.normalZ * standoff + cs.tangentZ * clampedAlong;
        // Pick whichever edge the player is closest to (or moving toward)
        if (Math.abs(clampedAlong) > 0.08) {
          const nextSign: -1 | 1 = clampedAlong >= 0 ? 1 : -1;
          if (nextSign !== cs.peekEdgeSign) {
            cs.peekEdgeSign = nextSign;
            cs.turnInTimer = Math.max(cs.turnInTimer, 0.38);
          }
        }
        cs.side = cs.peekEdgeSign;
        // Shorter-than-player barricades allow peeking right OVER the top (unless slid right up to the corner edge!)
        const distToEdge = Math.max(0, cs.halfSpan - Math.abs(clampedAlong));
        cs.peekOverTop = cs.isLowCover && distToEdge >= 0.32;
      } else if (!cs.wasAdsPeeking) {
        // Just pressed ADS! Begin smooth turn-out around the corner (or over the top) to face past the barricade
        cs.wasAdsPeeking = true;
        cs.adsTurnTimer = 0.28;
      }

      // Compute exact locked feet position:
      // - Tucked: hugs tight against the wall at `standoff` and clamped to `[-maxAlong, +maxAlong]`
      // - Holding ADS: glides smoothly to the closest edge if peeking around corner, or stays in place if peeking over top!
      const edgeAlong = cs.peekEdgeSign * maxAlong;
      const cornerTargetX = cs.faceCenterX + cs.normalX * standoff + cs.tangentX * edgeAlong;
      const cornerTargetZ = cs.faceCenterZ + cs.normalZ * standoff + cs.tangentZ * edgeAlong;

      const adsSmooth = THREE.MathUtils.smoothstep(adsBlend, 0.14, 0.88);
      const targetFeetX =
        isAdsPeeking && !cs.peekOverTop
          ? THREE.MathUtils.lerp(cs.hideX, cornerTargetX, adsSmooth)
          : cs.hideX;
      const targetFeetZ =
        isAdsPeeking && !cs.peekOverTop
          ? THREE.MathUtils.lerp(cs.hideZ, cornerTargetZ, adsSmooth)
          : cs.hideZ;

      // Always keep feet locked tightly to the wall rail (high stiffness perpendicular & at edges)
      this.player.nudgeFeetToward(targetFeetX, targetFeetZ, isAdsPeeking ? 14.0 : 18.0, dt);
      this._playerPos.copy(this.player.getState().position);

      // Turn POV parallel to the wall while hugging cover, and turn around the corner when ADS peeking!
      const parX = cs.tangentX * cs.peekEdgeSign;
      const parZ = cs.tangentZ * cs.peekEdgeSign;
      // Angle ~10° away from flat wall so you look cleanly down the wall toward the corner edge
      const parallelLookX = parX * 0.985 + cs.normalX * 0.17;
      const parallelLookZ = parZ * 0.985 + cs.normalZ * 0.17;
      const parallelYaw = Math.atan2(-parallelLookX, -parallelLookZ);
      // Outward look past the wall away from the player's side is (-normalX, -normalZ)
      const outCornerYaw = Math.atan2(cs.normalX, cs.normalZ);

      if (isAdsPeeking) {
        if (cs.adsTurnTimer > 0) {
          cs.adsTurnTimer = Math.max(0, cs.adsTurnTimer - dt);
          this.player.guideYawToward(outCornerYaw, 10.5, dt);
        }
      } else {
        if (cs.turnInTimer > 0) {
          cs.turnInTimer = Math.max(0, cs.turnInTimer - dt);
          this.player.guideYawToward(parallelYaw, 10.0, dt);
        } else {
          // Gently keep POV from staring directly into the wall brick while allowing free look along/away from wall
          const curYaw = this.player.getState().yaw;
          const lookX = -Math.sin(curYaw);
          const lookZ = -Math.cos(curYaw);
          const intoWallDot = -(lookX * cs.normalX + lookZ * cs.normalZ);
          if (intoWallDot > 0.35) {
            this.player.guideYawToward(parallelYaw, 6.5, dt);
          }
        }
      }

      // Compute tactile shoulder-hug roll (pressing shoulder into the wall while tucked, leaning out on ADS)
      const camYaw = this.player.getState().yaw;
      const camRightX = Math.cos(camYaw);
      const camRightZ = -Math.sin(camYaw);
      // Wall is on the side of (-normalX, -normalZ); determine if wall is to camera-left or camera-right
      const wallRightDot = -(cs.normalX * camRightX + cs.normalZ * camRightZ);
      const hugShoulderRoll = -Math.sign(wallRightDot || cs.peekEdgeSign) * 0.085 * (1 - cs.lean01);
      const peekRightAlign = parX * camRightX + parZ * camRightZ;
      const adsPeekRoll = cs.peekOverTop
        ? 0
        : -Math.sign(peekRightAlign || cs.peekEdgeSign) * 0.085 * cs.lean01;
      const totalRoll = hugShoulderRoll + adsPeekRoll;

      // Drop eye stance low when behind low cover; keep compact combat hunch against tall walls
      const crouchHideWeight = cs.isLowCover
        ? cs.peekOverTop
          ? 1 - cs.lean01 * 0.90
          : 0.92 - cs.lean01 * 0.22
        : 0.38 * (1 - cs.lean01 * 0.45);
      this.player.setCoverHidePose(crouchHideWeight, totalRoll);

      cs.leanDirX = parX;
      cs.leanDirZ = parZ;
    } else {
      this.player.setCoverHidePose(0, 0);
    }

    const hideTarget = cs.active ? 1 : 0;
    const adsTarget = cs.active ? (this.demo2Director?.getAdsState().adsBlend ?? 0) : 0;
    cs.hide01 = THREE.MathUtils.damp(cs.hide01, hideTarget, 11, dt);
    cs.lean01 = THREE.MathUtils.damp(cs.lean01, adsTarget, 12, dt);

    if (cs.hide01 > 0.01) {
      // Pull camera tightly INWARD against the wall surface while tucked (really hugs the wall!)
      const tightHugPull = cs.hide01 * (1 - cs.lean01) * 0.19;
      this.camera.position.x -= cs.normalX * tightHugPull;
      this.camera.position.z -= cs.normalZ * tightHugPull;

      if (cs.lean01 > 0.01) {
        if (cs.peekOverTop) {
          // Rise just enough over the short barricade rim to clear eyes & barrel cleanly (subtle, tight!)
          this.camera.position.y += 0.24 * cs.lean01;
          this.camera.position.x -= cs.normalX * 0.08 * cs.lean01;
          this.camera.position.z -= cs.normalZ * 0.08 * cs.lean01;
        } else {
          // Tight half-head tactical corner peek (don't expose full body past the edge!)
          this.camera.position.x += (cs.leanDirX * 0.30 - cs.normalX * 0.08) * cs.lean01;
          this.camera.position.z += (cs.leanDirZ * 0.30 - cs.normalZ * 0.08) * cs.lean01;
          this.camera.position.y += (cs.isLowCover ? 0.06 : -0.02) * cs.lean01;
        }
      }
    }

    this.demo2Director?.setCoverHudState(cs.active, this.coverContextNear);
  }

  private tryTriggerContextualMelee(): boolean {
    if (
      this.mode !== 'demo2' ||
      !this.demo2Director ||
      !this.demo2Director.isStarted() ||
      this.demo2Director.isGameOver()
    ) {
      return false;
    }
    if (this._meleeState.active || this._hijackState.active || this.vehicles?.getActiveVehicle()) {
      return false;
    }
    if (this.demo2Director.getSmokeRenderState().active01 > 0.08) {
      return false;
    }

    this.camera.getWorldDirection(this._meleeCamFwd);
    const fwdLen = Math.hypot(this._meleeCamFwd.x, this._meleeCamFwd.z) || 1;
    const fwdX = this._meleeCamFwd.x / fwdLen;
    const fwdZ = this._meleeCamFwd.z / fwdLen;

    const snatch = this.vehicles?.getSnatchVanStatus();
    if (snatch?.struggleActive) {
      const m = this._meleeState;
      m.active = true;
      m.mode = 'knife_slash';
      m.hitKind = 'slash';
      m.targetKey = 'snatch_van';
      m.targetKind = 'snatch';
      m.dirX = fwdX;
      m.dirZ = fwdZ;
      m.damage = 44;
      m.kbSpeed = 0;
      m.timer = 0;
      m.dur = 0.28;
      m.hitDone = false;
      this.demo2Director.setMeleeAnimState({ mode: m.mode, progress01: 0.01 });
      return true;
    }

    const stance = this.player.getStance();
    const playerEyeY =
      this._playerPos.y + (stance === 'crawl' ? 0.44 : stance === 'crouch' ? 1.02 : 1.56);
    const col =
      this.cityscapeMap?.collisionWorld ??
      this.warehouseMap?.collisionWorld ??
      this.warehouseWarMap?.collisionWorld ??
      this.towerMap?.collisionWorld ??
      this.demo2Room?.collisionWorld;

    let bestScore = Infinity;
    let bestKey = '';
    let bestKind: 'zombie' | 'shooter' = 'zombie';
    let bestDist = 0;
    let bestDirX = fwdX;
    let bestDirZ = fwdZ;
    let bestYaw = 0;

    if (this.zombies) {
      for (let i = 0; i < this.zombies.agents.length; i++) {
        const ag = this.zombies.agents[i];
        if (!ag.alive || ag.dying) continue;
        const dx = ag.x - this._playerPos.x;
        const dz = ag.z - this._playerPos.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 2.25 || Math.abs(ag.y - this._playerPos.y) > 1.6) continue;
        const dirX = dist > 0.001 ? dx / dist : fwdX;
        const dirZ = dist > 0.001 ? dz / dist : fwdZ;
        const dot = dirX * fwdX + dirZ * fwdZ;
        if (dot < 0.35) continue;
        if (
          col &&
          dist > 1.4 &&
          !col.hasLineOfSight3D(
            this._playerPos.x,
            playerEyeY,
            this._playerPos.z,
            ag.x,
            ag.y + 1.0,
            ag.z,
          )
        ) {
          continue;
        }
        const score = dist - dot * 0.45;
        if (score < bestScore) {
          bestScore = score;
          bestKey = `zombie_${ag.id}`;
          bestKind = 'zombie';
          bestDist = dist;
          bestDirX = dirX;
          bestDirZ = dirZ;
          bestYaw = ag.yaw;
        }
      }
    }

    if (this.shooters) {
      this._meleeRawScratch.length = 0;
      this.shooters.getMeleeTargets(this._meleeRawScratch);
      for (let i = 0; i < this._meleeRawScratch.length; i++) {
        const sh = this._meleeRawScratch[i];
        const dx = sh.x - this._playerPos.x;
        const dz = sh.z - this._playerPos.z;
        const dist = Math.hypot(dx, dz);
        const footY = sh.y - 1.0;
        if (dist > 2.25 || Math.abs(footY - this._playerPos.y) > 1.6) continue;
        const dirX = dist > 0.001 ? dx / dist : fwdX;
        const dirZ = dist > 0.001 ? dz / dist : fwdZ;
        const dot = dirX * fwdX + dirZ * fwdZ;
        if (dot < 0.35) continue;
        if (
          col &&
          dist > 1.4 &&
          !col.hasLineOfSight3D(
            this._playerPos.x,
            playerEyeY,
            this._playerPos.z,
            sh.x,
            sh.y,
            sh.z,
          )
        ) {
          continue;
        }
        const score = dist - dot * 0.45;
        if (score < bestScore) {
          bestScore = score;
          bestKey = sh.id;
          bestKind = 'shooter';
          bestDist = dist;
          bestDirX = dirX;
          bestDirZ = dirZ;
          bestYaw = sh.yaw;
        }
      }
    }

    // RANGE LAW: no enemy within close commit step range -> RS click does NOTHING (no air whiff!)
    if (!bestKey) {
      return false;
    }

    // FACING LAW: enemy with back turned to player -> quiet, final stealth choke from behind
    const toPlayerX = -bestDirX;
    const toPlayerZ = -bestDirZ;
    const toPlayerDot = toPlayerX * Math.sin(bestYaw) + toPlayerZ * Math.cos(bestYaw);
    const clickGap = this.elapsedSec - this._lastMeleeClickAt;
    this._lastMeleeClickAt = this.elapsedSec;
    const speed = this.player.getState().speedMps;
    const loadout = this.demo2Director.getActiveLoadoutId();
    const dopMult = this.demo2Director.getDopamineModifiers().damageMultiplier;

    let mode: MeleeAnimMode;
    let hitKind: MeleeHitKind;
    let dur: number;
    let damage: number;
    let kbSpeed: number;

    if (toPlayerDot < -0.25) {
      mode = 'stealth_choke';
      hitKind = 'stealth_choke';
      dur = 0.54;
      damage = 999;
      kbSpeed = 0;
    } else {
      const idx = this._meleeStrikeCount++;
      const canKnife = loadout !== 'unarmed' && loadout !== 'sword';
      const preferKnife =
        canKnife &&
        (idx % 3 === 2 || (clickGap < 0.72 && idx % 2 === 1) || (bestDist < 1.02 && idx % 2 === 1));

      if (preferKnife) {
        if (stance === 'crouch' || stance === 'crawl') {
          mode = 'knife_underhand';
          hitKind = 'underhand';
        } else if (speed > 5.0) {
          mode = 'knife_slash';
          hitKind = 'slash';
        } else {
          const beat = this._meleeKnifeBeat;
          this._meleeKnifeBeat = (this._meleeKnifeBeat + 1) % 4;
          if (beat === 0) {
            mode = 'knife_chest';
            hitKind = 'chest_stab';
          } else if (beat === 1) {
            mode = 'knife_overhead';
            hitKind = 'overhead';
          } else if (beat === 2) {
            mode = 'knife_underhand';
            hitKind = 'underhand';
          } else {
            mode = 'knife_slash';
            hitKind = 'slash';
          }
        }
        dur = 0.30;
        damage = Math.round(86 * dopMult);
        kbSpeed = 3.2;
      } else if (
        clickGap < 0.92 &&
        bestDist < 1.48 &&
        (loadout === 'service_carbine' ||
          loadout === 'full_auto_carbine' ||
          loadout === 'pump_shotgun' ||
          loadout === 'futuristic')
      ) {
        mode = 'weapon_thrust';
        hitKind = 'chest_stab';
        dur = 0.31;
        damage = Math.round(74 * dopMult);
        kbSpeed = 4.6;
      } else if (loadout === 'pistol') {
        mode = 'pistol_whip';
        hitKind = idx % 2 === 0 ? 'head_left' : 'head_right';
        dur = 0.31;
        damage = Math.round(68 * dopMult);
        kbSpeed = 3.8;
      } else if (loadout === 'flashlight') {
        mode = 'flashlight_bash';
        hitKind = 'overhead';
        dur = 0.33;
        damage = Math.round(72 * dopMult);
        kbSpeed = 4.2;
      } else if (loadout === 'service_carbine') {
        mode = 'carbine_butt';
        hitKind = 'head_left';
        dur = 0.34;
        damage = Math.round(84 * dopMult);
        kbSpeed = 4.8;
      } else if (loadout === 'full_auto_carbine') {
        mode = 'auto_sweep';
        hitKind = 'head_right';
        dur = 0.36;
        damage = Math.round(88 * dopMult);
        kbSpeed = 5.0;
      } else if (loadout === 'pump_shotgun') {
        mode = 'shotgun_pump_strike';
        hitKind = 'head_left';
        dur = 0.38;
        damage = Math.round(98 * dopMult);
        kbSpeed = 5.8;
      } else if (loadout === 'futuristic') {
        mode = 'vx9_smash';
        hitKind = 'head_right';
        dur = 0.36;
        damage = Math.round(94 * dopMult);
        kbSpeed = 5.5;
      } else if (loadout === 'sword') {
        mode = 'weapon_thrust';
        hitKind = 'chest_stab';
        dur = 0.28;
        damage = Math.round(115 * dopMult);
        kbSpeed = 4.4;
      } else {
        mode = 'unarmed_shove';
        hitKind = 'shove';
        dur = 0.30;
        damage = Math.round(48 * dopMult);
        kbSpeed = 6.2;
      }
    }

    // BASH UPGRADE (Nov 30, 2026): blunt loadout hits on shooters land
    // harder and throw harder — lethal or near-lethal at point blank, and
    // the knockback feeds the ragdoll's heavy bash impulse.
    const isBashMode =
      !mode.startsWith('knife') && mode !== 'stealth_choke' && mode !== 'weapon_thrust';
    if (isBashMode && bestKind === 'shooter') {
      damage = Math.round(damage * 1.3);
      kbSpeed *= 1.7;
    }

    // Committed short step forward to meet enemy cleanly at contact range (no clipping past!)
    const contactDist = mode === 'stealth_choke' ? 0.65 : 0.78;
    const stepGap = Math.max(0, bestDist - contactDist);
    if (stepGap > 0.05) {
      this.player.triggerMeleeCommitStep(bestDirX, bestDirZ, Math.min(7.2, stepGap / 0.14), 0.14);
    }

    const m = this._meleeState;
    m.active = true;
    m.mode = mode;
    m.hitKind = hitKind;
    m.targetKey = bestKey;
    m.targetKind = bestKind;
    m.dirX = bestDirX;
    m.dirZ = bestDirZ;
    m.damage = damage;
    m.kbSpeed = kbSpeed;
    m.timer = 0;
    m.dur = dur;
    m.hitDone = false;
    this.demo2Director.setMeleeAnimState({ mode, progress01: 0.01 });
    if (isBashMode) {
      // CAMERA MOVE: a quick forward lurch INTO the strike as it launches
      this.player.addCameraJolt(-0.055, 0.012, 0.34, 0.3);
    }
    return true;
  }

  private onGlobalKeyDown = (e: KeyboardEvent) => {
    this._heldKeys.add(e.code);
    if (this.mode !== 'demo2' || !this.demo2Director || e.repeat) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (!this.demo2Director.isStarted() || this.demo2Director.isGameOver()) return;

    if (this.mapId === 'hotel' && this.hotelDirector) {
      if (this.hotelDirector.isExecutionActive()) return;
      if (this.hotelDirector.isPoliceInterrogating()) {
        if (e.code === 'KeyE') {
          this.hotelDirector.tryPoliceRespond('cooperate');
        } else if (e.code === 'KeyR') {
          this.hotelDirector.tryPoliceRespond('refuse');
        }
        return;
      }
      if (this.hotelDirector.isWorkActive()) {
        if (e.code === 'KeyE' || e.code === 'Space') {
          this.hotelDirector.tryWorkPulse();
        } else if (e.code === 'KeyF') {
          this.hotelDirector.tryWorkSkimSupplier();
        } else if (e.code === 'Tab' || e.code === 'Escape' || e.code === 'KeyB') {
          if (e.code === 'Tab') e.preventDefault();
          this.hotelDirector.exitWorkMode();
        }
        return;
      }
      if (e.code === 'KeyE') {
        this.hotelDirector.tryInteract(this._playerPos, this.player.getState().yaw);
      } else if (e.code === 'KeyK') {
        this.hotelDirector.tryKnockDoor(this._playerPos, this.player.getState().yaw);
      } else if (e.code === 'KeyG') {
        this.hotelDirector.tryDropCarried(this._playerPos);
      } else if (e.code === 'ArrowUp' || e.code === 'PageUp') {
        if (this.hotelDirector.cycleElevatorFloor(1)) e.preventDefault();
      } else if (e.code === 'ArrowDown' || e.code === 'PageDown') {
        if (this.hotelDirector.cycleElevatorFloor(-1)) e.preventDefault();
      } else if (e.code === 'KeyV') {
        if (this.hotelDirector.isCarryingBody()) {
          this.hotelDirector.tryDropCarried(this._playerPos);
        }
        this.tryTriggerContextualMelee();
      } else if (
        this.hotelDirector.isCarryingBody() &&
        (e.code.startsWith('Digit') || e.code === 'KeyQ')
      ) {
        // Bag-carry law: drawing/swapping a weapon puts the carried bag down first.
        this.hotelDirector.tryDropCarried(this._playerPos);
      }
      return;
    }

    if (e.code === 'KeyY') {
      this.tryVehicleInteract();
    } else if (e.code === 'KeyE') {
      this.tryEconomyInteract();
    } else if (e.code === 'KeyK') {
      this.tryEconomyInteract('trunk_store');
    } else if (e.code === 'KeyV') {
      this.tryTriggerContextualMelee();
    } else if (e.code === 'KeyN') {
      this.carRadio?.nextStation();
    } else if (e.code === 'KeyB') {
      this.carRadio?.prevStation();
    } else if (e.code === 'KeyP') {
      this.carRadio?.togglePower();
    }
  };

  private onGlobalKeyUp = (e: KeyboardEvent) => {
    this._heldKeys.delete(e.code);
  };

  private onGlobalMouseDown = (e: MouseEvent) => {
    if (e.button !== 0) return;
    this._hotelLmbDown = true;
    if (this.mode === 'demo2' && this.mapId === 'hotel' && this.hotelDirector) {
      if (this.hotelDirector.isWorkActive()) {
        this.hotelDirector.tryWorkPulse();
      } else if (this.hotelDirector.isCarryingBody()) {
        // Bag-carry law: gun is put away during carry; pressing fire sets the bag down first.
        this.hotelDirector.tryDropCarried(this._playerPos);
      }
    }
  };

  private onGlobalMouseUp = (e: MouseEvent) => {
    if (e.button === 0) {
      this._hotelLmbDown = false;
    }
  };

  private onGlobalBlur = () => {
    this._heldKeys.clear();
    this._hotelLmbDown = false;
  };

  private unlockAudio = () => {
    this.audio.unlock();
    arenaAudio.unlock();
  };

  private onResize = () => {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    const maxDpr =
      this.mapId === 'cityscape' || this.mapId === 'hotel' ? 1 : this.mode === 'demo2' ? 2 : 1.5;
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

    const damp = (cur: number, target: number, rate: number) =>
      THREE.MathUtils.lerp(cur, target, 1 - Math.exp(-rate * dt));

    const isLedge = mode === 'ledgeHang' || mode === 'ledgeClimb';
    if (ext.wallContactWindowActive || ext.wallJumpActive) {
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
      pk.hasPkStepUpHandPose = false;

      pk.pkRightHandWorldPos.copy(ext.rightHandWorldPos);
      pk.pkRightHandWorldQuat.copy(ext.rightHandWorldQuat);
      pk.pkRightElbowRot.copy(ext.rightElbowRot);
      pk.hasPkRightHandPose = true;
    } else if (ext.hasStepUpHandPose && !ext.wallContactWindowActive) {
      pk.pkLeftHandWorldPos.copy(ext.leftHandWorldPos);
      pk.pkLeftHandWorldQuat.copy(ext.leftHandWorldQuat);
      pk.pkLeftElbowRot.copy(ext.leftElbowRot);
      pk.hasPkStepUpHandPose = true;
      // FIX (Lotty playtest): Existing Hands Engine mount animation requires
      // hasPkLeftHandPose = true so applyFreeHandParkourClimb drives the free
      // left hand onto the crate/ledge while lockRightHandOnGrip keeps the gun hand on grip!
      pk.hasPkLeftHandPose = true;
      pk.hasPkRightHandPose = false;
    } else {
      pk.hasPkLeftHandPose = false;
      pk.hasPkRightHandPose = false;
      pk.hasPkStepUpHandPose = false;
    }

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

    let targetTravPitch = 0;
    let targetTravRoll = 0;
    if (isVaulting) {
      const arc = Math.sin(trav.progress01 * Math.PI);
      targetTravPitch = -0.065 * arc;
      targetTravRoll = -0.155 * arc;
    } else if (isStepUp) {
      const u = trav.progress01;
      targetTravPitch =
        u < 0.45
          ? 0.045 * Math.sin((u / 0.45) * Math.PI)
          : -0.04 * Math.sin(((u - 0.45) / 0.55) * Math.PI);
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
      const isCity = this.mapId === 'cityscape';
      const isHotel = this.mapId === 'hotel';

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

      if (!gameOver) {
        if (fightStarted) {
          // 1. Update Economy timers & Overdrive/Comedown dopamine hooks
          if (this.economy) {
            this.economy.update(dt);
            const econSt = this.economy.getStashState();
            this.demo2Director.setDopamineModifiersMeta(econSt.inOverdrive, econSt.inComedown);
          }

          // 2. Active vehicle hijack / usurp / break-in sequence
          if (this._hijackState.active && this.vehicles) {
            this._hijackState.timer += dt;
            const u = THREE.MathUtils.clamp(this._hijackState.timer / this._hijackState.dur, 0, 1);
            this.demo2Director.setVehicleAnimState({
              mode:
                this._hijackState.kind === 'break_in'
                  ? 'break_in'
                  : u < 0.62
                    ? 'usurp'
                    : 'throw',
              progress01: u,
            });
            const targetCar = this.vehicles.vehicles.find(
              (v) => v.key === this._hijackState.carKey,
            );
            if (targetCar) {
              this.camera.position.lerp(
                new THREE.Vector3(targetCar.x, targetCar.y + 1.38, targetCar.z),
                1 - Math.exp(-8 * dt),
              );
            }
            if (!this._hijackState.stageDone && u >= 0.56) {
              this._hijackState.stageDone = true;
              if (this._hijackState.kind === 'usurp') {
                const res = this.vehicles.clearEnemyOccupant(this._hijackState.carKey);
                arenaAudio.play('usurp_throw');
                if (res) {
                  if (res.isCivilian) {
                    this.cityscapeActors?.spawnDisplacedCivilian(res.x, res.y, res.z, res.yaw);
                    this.economy?.recordCivilianCarjack();
                  } else if (this.shooters) {
                    this.shooters.spawnShooterAt(res.x, res.z, {
                      y: res.y,
                      hp: 65,
                      facingYaw: res.yaw,
                      role: 'ground',
                      faction: 'rival',
                      stunSec: 2.3,
                    });
                  }
                }
              } else {
                arenaAudio.play('alarm_chirp');
              }
            }
            if (u >= 1) {
              if (this._hijackState.kind === 'break_in') {
                this.vehicles.markBrokenIn(this._hijackState.carKey);
              }
              if (this.vehicles.enterVehicle(this._hijackState.carKey)) {
                this.carRadio?.setInCar(true);
                this.tryAutoLoadTrunkProduct(this._hijackState.carKey);
              }
              this._hijackState.active = false;
              this.demo2Director.setVehicleAnimState({ mode: 'none', progress01: 0 });
            }
          }

          const activeCar = this.vehicles?.getActiveVehicle() ?? null;
          const inVehicle = activeCar !== null;
          const hijacking = this._hijackState.active;

          if (isCity) {
            this.ringTrain?.update(dt, this.elapsedSec, this._playerPos);
          }

          if (!inVehicle && !hijacking) {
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

            cfg.movement.jumpVelocity = baseM.jumpVelocity * dop.jumpScale;
            cfg.slide.hopJumpVelocity = baseS.hopJumpVelocity * dop.jumpScale;
            cfg.wallRun.leapUpVelocity = baseW.leapUpVelocity * dop.jumpScale;
            cfg.wallRun.slideBounceUpBase = baseW.slideBounceUpBase * dop.jumpScale;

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

            if (isCity && this.ringTrain) {
              const pCur = this.player.getState();
              const carry = this.ringTrain.sampleRiderCarry(
                pCur.position.x,
                this._playerPos.y,
                pCur.position.z,
              );
              if (carry.onTrain) {
                const nx = pCur.position.x + carry.dx;
                const nz = pCur.position.z + carry.dz;
                const ny = Math.max(this._playerPos.y, carry.floorY);
                this.player.teleportPose(nx, ny, nz, pCur.yaw + carry.dyaw, pCur.pitch);
                this._playerPos.set(nx, ny, nz);
              }
            }

            this.syncParkourStateFromPlayer(dt);

            const curStance = this.player.getStance();
            this.demo2Director.setStance(curStance);

            // RS click (gamepad button 11): contextual melee when an enemy is in range,
            // otherwise toggles persistent sprint latch so player stays sprinting without holding!
            const padMeleeDown = pad ? (pad.buttons[11]?.pressed ?? false) : false;
            if (padMeleeDown && !this._padMeleeWas && fightStarted) {
              const didMelee = this.tryTriggerContextualMelee();
              if (!didMelee) {
                this.player.toggleGamepadSprintLatch();
              }
            }
            this._padMeleeWas = padMeleeDown;

            // Advance active close-quarters melee / stealth choke
            if (this._meleeState.active) {
              const m = this._meleeState;
              m.timer += dt;
              const u = THREE.MathUtils.clamp(m.timer / m.dur, 0, 1);
              this.demo2Director.setMeleeAnimState({ mode: m.mode, progress01: u });

              if (!m.hitDone && u >= 0.44) {
                m.hitDone = true;
                const kbx = m.dirX * m.kbSpeed;
                const kbz = m.dirZ * m.kbSpeed;
                if (m.targetKind === 'snatch') {
                  this.vehicles?.damageSnatchStruggle(m.damage);
                } else if (m.targetKind === 'shooter') {
                  this.shooters?.applyMeleeHit(
                    m.targetKey,
                    m.damage,
                    m.hitKind,
                    kbx,
                    kbz,
                    this._playerPos,
                  );
                } else {
                  this.zombies?.applyMeleeHit?.(
                    m.targetKey,
                    m.damage,
                    m.hitKind,
                    kbx,
                    kbz,
                    this._playerPos,
                  );
                }

                if (m.mode === 'stealth_choke') {
                  arenaAudio.play('stealth_choke');
                  this.player.addCameraJolt(-0.015, 0.01, 0.08, 0.12);
                } else if (m.mode === 'knife_slash') {
                  arenaAudio.play('knife_slash');
                  this.player.addCameraJolt(0.025, 0.03, 0.25, 0.22);
                  this.postBlur?.triggerRecoilMicroSmear(0.20);
                } else if (
                  m.mode === 'knife_chest' ||
                  m.mode === 'knife_overhead' ||
                  m.mode === 'knife_underhand'
                ) {
                  arenaAudio.play('knife_stab');
                  this.player.addCameraJolt(0.032, -0.02, -0.22, 0.24);
                  this.postBlur?.triggerRecoilMicroSmear(0.22);
                } else {
                  // BASH CONNECT (Nov 30, 2026): hard impact jolt + dip +
                  // smear — the camera sells the severity the ragdoll shows
                  arenaAudio.play('butt_strike');
                  this.player.addCameraJolt(0.075, 0.04, 0.45, 0.42);
                  this._hitJoltPitch = THREE.MathUtils.clamp(
                    this._hitJoltPitch - 0.05,
                    -0.14,
                    0.06,
                  );
                  this.postBlur?.triggerRecoilMicroSmear(0.38);
                }
              }

              if (u >= 1) {
                m.active = false;
                m.mode = 'none';
                this.demo2Director.setMeleeAnimState({ mode: 'none', progress01: 0 });
              }
            }

            this._hitJoltPitch = THREE.MathUtils.damp(this._hitJoltPitch, 0, 14, dt);
            this._hitJoltRoll = THREE.MathUtils.damp(this._hitJoltRoll, 0, 13, dt);
            this.camera.rotation.x += this._hitJoltPitch + this._travCamPitch;
            this.camera.rotation.z += this._hitJoltRoll + this._travCamRoll;

            this.fpsWeaponView?.setParkourState(this._parkourState);
            this.demo2Director.setParkourState(this._parkourState);
            this.demo2Director.setJumpCharge01(
              this.player.getParkourExtensionState().jumpCharge01,
            );
          } else if (activeCar) {
            this._padMeleeWas = false;
            this.demo2Director.setStance('stand');
            if (this._meleeState.active) {
              this._meleeState.active = false;
              this._meleeState.mode = 'none';
              this.demo2Director.setMeleeAnimState({ mode: 'none', progress01: 0 });
            }
            this._playerPos.set(activeCar.x, activeCar.y, activeCar.z);
            this._walkSpeedKmh = Math.abs(activeCar.speedMps) * 3.6;
            const fwdX = Math.sin(activeCar.yaw);
            const fwdZ = Math.cos(activeCar.yaw);
            const rightX = Math.cos(activeCar.yaw);
            const rightZ = -Math.sin(activeCar.yaw);
            this.camera.position.set(
              activeCar.x - rightX * 0.28 + fwdX * 0.14,
              activeCar.y + 1.24,
              activeCar.z - rightZ * 0.28 + fwdZ * 0.14,
            );
            this.camera.rotation.order = 'YXZ';
            this.camera.rotation.set(
              -activeCar.pitchRad * 0.72 - 0.035,
              activeCar.yaw + Math.PI,
              -activeCar.rollRad * 0.6,
            );
            this.player.teleportPose(
              activeCar.x,
              activeCar.y,
              activeCar.z,
              activeCar.yaw + Math.PI,
              0,
            );
          }

          // 3. Space-aware acoustics + Interior cover check
          const playerInInterior = isCity
            ? Boolean(isInsideInterior(this._playerPos.x, this._playerPos.y, this._playerPos.z))
            : true;
          const acousticSpace = isCity
            ? classifyCityscapeSpace(this._playerPos.x, this._playerPos.y, this._playerPos.z)
            : 'interior';
          arenaAudio.setAcousticSpace(acousticSpace);

          // 4. Driving inputs + ArenaVehicles update
          if (isCity && this.vehicles && this.cityscapeMap) {
            const steerLeft = this._heldKeys.has('KeyA') || this._heldKeys.has('ArrowLeft') ? 1 : 0;
            const steerRight =
              this._heldKeys.has('KeyD') || this._heldKeys.has('ArrowRight') ? 1 : 0;
            const thrFwd = this._heldKeys.has('KeyW') || this._heldKeys.has('ArrowUp') ? 1 : 0;
            const thrBack = this._heldKeys.has('KeyS') || this._heldKeys.has('ArrowDown') ? 1 : 0;
            const padSteer = pad ? -pad.axes[0] || 0 : 0;
            const padThr = pad ? (pad.buttons[7]?.value ?? 0) - (pad.buttons[6]?.value ?? 0) : 0;
            const padBrake = pad ? (pad.buttons[0]?.pressed ?? false) : false;

            const steerInput = THREE.MathUtils.clamp(
              steerLeft - steerRight + (Math.abs(padSteer) > 0.14 ? padSteer : 0),
              -1,
              1,
            );
            const throttleInput = THREE.MathUtils.clamp(
              thrFwd - thrBack + (Math.abs(padThr) > 0.08 ? padThr : 0),
              -1,
              1,
            );
            const handbrake = this._heldKeys.has('Space') || padBrake;

            // Gamepad Y (button 3) for car usurp / exit
            const padYDown = pad ? (pad.buttons[3]?.pressed ?? false) : false;
            if (padYDown && !this._padVehicleYWas) {
              this.tryVehicleInteract();
            }
            this._padVehicleYWas = padYDown;

            // Gamepad X (button 2) for economy interaction when context prompt visible
            const padXDown = pad ? (pad.buttons[2]?.pressed ?? false) : false;
            if (padXDown && !this._padInteractWas) {
              this.tryEconomyInteract();
            }
            this._padInteractWas = padXDown;

            // Gamepad radio tuning while driving (View=prev, Menu=next, L3=power)
            if (activeCar && pad) {
              const rPrev = pad.buttons[8]?.pressed ?? false;
              const rNext = pad.buttons[9]?.pressed ?? false;
              const rPwr = pad.buttons[10]?.pressed ?? false;
              if (rPrev && !this._padRadioPrevWas) this.carRadio?.prevStation();
              if (rNext && !this._padRadioNextWas) this.carRadio?.nextStation();
              if (rPwr && !this._padRadioPowerWas) this.carRadio?.togglePower();
              this._padRadioPrevWas = rPrev;
              this._padRadioNextWas = rNext;
              this._padRadioPowerWas = rPwr;
            } else {
              this._padRadioPrevWas = false;
              this._padRadioNextWas = false;
              this._padRadioPowerWas = false;
            }

            // Gather zombie + shooter ram targets
            this._ramCandidatesScratch.length = 0;
            if (this.zombies) {
              for (const ag of this.zombies.agents) {
                if (ag.alive && !ag.dying) {
                  this._ramCandidatesScratch.push({
                    id: `zombie_${ag.id}`,
                    x: ag.x,
                    y: ag.y,
                    z: ag.z,
                  });
                }
              }
            }
            if (this.shooters) {
              for (const sh of this.shooters.agents) {
                if (sh.alive && !sh.dying) {
                  this._ramCandidatesScratch.push({
                    id: sh.key,
                    x: sh.x,
                    y: sh.y,
                    z: sh.z,
                  });
                }
              }
            }

            this.vehicles.update({
              dt,
              elapsed: this.elapsedSec,
              steerInput,
              throttleInput,
              handbrake,
              playerPos: this._playerPos,
              playerInInterior,
              snatchHeat01: this.economy?.getSnatchHeat01() ?? 0,
              allowSnatchVan: true,
              getSurface: (x, curY, z) =>
                sampleCityscapeSurface(x, curY, z, this._surfScratch),
              trafficLanes: this.cityscapeMap.trafficLanes,
              vanSpawnPoints: this.cityscapeMap.vanSpawnPoints,
              getRamCandidates: () => this._ramCandidatesScratch,
              onRamTarget: (id, dmg, hitPt) => {
                if (id.startsWith('shooter_')) {
                  this.shooters?.applyDamage(id, dmg, this._playerPos, hitPt);
                } else {
                  this.zombies?.applyDamage(id, dmg, this._playerPos, hitPt);
                }
              },
              onPlayerEjectedFromExplosion: (dmg) => {
                this.carRadio?.setInCar(false);
                this.player.setExternalControlDisabled(false);
                this.demo2Director?.applyPlayerDamage(dmg);
              },
              onBlastShockwave: (bx, by, bz, killR, heavyR) => {
                const d = Math.hypot(
                  this._playerPos.x - bx,
                  this._playerPos.y + 0.9 - by,
                  this._playerPos.z - bz,
                );
                if (d > heavyR) return;
                const clearLos = this.cityscapeMap!.collisionWorld.hasLineOfSight3D(
                  bx,
                  by,
                  bz,
                  this._playerPos.x,
                  this._playerPos.y + 1.0,
                  this._playerPos.z,
                );
                if (!clearLos || playerInInterior) return;
                const shieldedByCar = Boolean(this.vehicles?.getActiveVehicle());
                if (d <= killR && !shieldedByCar) {
                  this.demo2Director?.applyPlayerDamage(120);
                } else {
                  this.demo2Director?.applyPlayerDamage(shieldedByCar ? 32 : 58);
                  this.player.addCameraJolt(0.08, 0.04, 0.3, 0.85);
                }
              },
              onSnatchCaptured: () => {
                this.carRadio?.setInCar(false);
                const ug = this.cityscapeMap!.undergroundDumpPoints[0];
                this.player.setExternalControlDisabled(false);
                this.player.setPoseForVerification(ug.x, ug.y, ug.z, ug.yaw, 0);
                this._playerPos.set(ug.x, ug.y, ug.z);
                this.economy?.onCapturedBySnatchVan();
                this.demo2Director?.applyPlayerDamage(28);
                this.demo2Director?.applyDopamineDelta(-32, 100);
                this.demo2Director?.setVehicleAnimState({ mode: 'none', progress01: 0 });
              },
              onSnatchEscaped: () => {
                this.demo2Director?.setVehicleAnimState({ mode: 'none', progress01: 0 });
              },
              onVehicleImpact: (impactMps, isPlayerCar) => {
                if (isPlayerCar) {
                  this.player.addCameraJolt(
                    Math.min(0.06, impactMps * 0.003),
                    0,
                    0.12,
                    Math.min(0.55, impactMps * 0.025),
                  );
                }
              },
            });
          }

          // 4b. Unified Cityscape AI Director, Bomb Destruction & MakeHuman Cast
          if (isCity && this.cityscapeMap) {
            this.carRadio?.retryTick();

            if (this._sniperWaveActiveTimer > 0) {
              this._sniperWaveActiveTimer = Math.max(0, this._sniperWaveActiveTimer - dt);
            }

            if (this.cityscapeAi) {
              const sniperAlive = (this.shooters?.getAliveCount('sniper') ?? 0) > 0;
              const bombActive = this.cityscapeDestruction?.hasActiveAttack() ?? false;
              const exposedPublic = !playerInInterior && !inVehicle && this._walkSpeedKmh > 12;
              this.cityscapeAi.step(
                dt,
                exposedPublic,
                sniperAlive || this._sniperWaveActiveTimer > 0,
                bombActive,
                this._directorSignalsScratch,
              );
              const sig = this._directorSignalsScratch;
              if (sig.triggerSniperWave && this.shooters) {
                this.shooters.spawnSniperWave(
                  this.cityscapeMap.sniperPerches,
                  2,
                  this._playerPos,
                );
                this._sniperWaveActiveTimer = 25;
              }
              if (sig.triggerBombAttack && this.cityscapeDestruction) {
                this.cityscapeDestruction.triggerAttack(this.elapsedSec);
              }
              if (sig.triggerStalkerSpawn && this.cityscapeActors) {
                const sp = this.cityscapeMap.edgeSpawnPoints[
                  Math.floor(this.elapsedSec) % this.cityscapeMap.edgeSpawnPoints.length
                ];
                this.cityscapeActors.spawnStalker(sp.x, sp.y, sp.z);
              }
              if (sig.radioNewsKind === 'turf' && sig.radioNewsDetail) {
                subtitleBus.announceFragment('radio_turf', sig.radioNewsDetail);
              }
            }

            this.cityscapeDestruction?.update({
              dt,
              elapsed: this.elapsedSec,
              playerPos: this._playerPos,
              onBlastShockwave: (bx, by, bz, killR, heavyR) => {
                this.cityscapeActors?.notifyChaos(bx, bz, 36);
                this.cityscapeAi?.addHeat(24);
                const d = Math.hypot(
                  this._playerPos.x - bx,
                  this._playerPos.y + 0.9 - by,
                  this._playerPos.z - bz,
                );
                if (d > heavyR || playerInInterior) return;
                const shielded = Boolean(this.vehicles?.getActiveVehicle());
                if (d <= killR && !shielded) {
                  this.demo2Director?.applyPlayerDamage(92);
                } else {
                  this.demo2Director?.applyPlayerDamage(shielded ? 24 : 44);
                  this.player.addCameraJolt(0.09, 0.05, 0.35, 0.9);
                }
              },
            });

            if (this.cityscapeActors) {
              this.camera.getWorldDirection(this._meleeCamFwd);
              const lLen = Math.hypot(this._meleeCamFwd.x, this._meleeCamFwd.z) || 1;
              this._lookDirScratch.x = this._meleeCamFwd.x / lLen;
              this._lookDirScratch.z = this._meleeCamFwd.z / lLen;
              this.cityscapeActors.update({
                dt,
                elapsed: this.elapsedSec,
                playerPos: this._playerPos,
                playerLookDirXZ: this._lookDirScratch,
                inVehicle,
                heat01: this.cityscapeAi?.getHeat01() ?? 0.1,
                repairSite: this.cityscapeDestruction?.getActiveRepairSite() ?? null,
                trainPose: this.ringTrain?.getTrainWorldPose() ?? null,
                onStalkerStrike: (dmg) => this.demo2Director?.applyPlayerDamage(dmg),
              });
            }
          }

          // 5. Snatch struggle/throw camera & hand tension
          const snatch = this.vehicles?.getSnatchVanStatus() ?? null;
          if (!inVehicle && !hijacking && this.vehicles?.getCaptureThrowCameraOffset(this._throwCamScratch)) {
            this.camera.position.x += this._throwCamScratch.posX;
            this.camera.position.y += this._throwCamScratch.posY;
            this.camera.position.z += this._throwCamScratch.posZ;
            this.camera.rotation.x += this._throwCamScratch.pitch;
            this.camera.rotation.z += this._throwCamScratch.roll;
          }

          if (this._trunkAnimTimer > 0) {
            this._trunkAnimTimer = Math.max(0, this._trunkAnimTimer - dt);
            if (this._trunkAnimTimer === 0) {
              this._trunkAnimMode = 'none';
            }
          }

          if (snatch?.struggleActive) {
            this.demo2Director.setVehicleAnimState({
              mode: 'snatch_struggle',
              progress01: snatch.struggleProgress01,
            });
            const jx = Math.sin(this.elapsedSec * 36) * 0.022;
            const jz = Math.cos(this.elapsedSec * 29) * 0.026;
            this.camera.rotation.z += jz;
            this.camera.rotation.x += jx;
          } else if (!this._hijackState.active && !this.demo2Director.isSniffing() && this.economy) {
            const skim = this.economy.updateSkimHold(
              dt,
              this._heldKeys.has('KeyF'),
              Boolean(this.vehicles?.getActiveVehicle()),
            );
            if (skim.active) {
              this.demo2Director.setVehicleAnimState({ mode: 'bag_skim', progress01: skim.progress01 });
            } else if (this._trunkAnimMode !== 'none') {
              this.demo2Director.setVehicleAnimState({
                mode: this._trunkAnimMode,
                progress01: 1 - this._trunkAnimTimer / 0.85,
              });
            } else if (!inVehicle && this.economy.isCarryingPhysicalProduct()) {
              this.demo2Director.setVehicleAnimState({ mode: 'carry_parcel', progress01: 0.5 });
            } else {
              this.demo2Director.setVehicleAnimState({ mode: 'none', progress01: 0 });
            }
          }

          // 6. Update Enemy Shooters & Rooftop/Annex Snipers
          if (isCity && this.shooters && this.cityscapeMap) {
            const pSt = this.player.getState();
            const exposedOnWall =
              pSt.parkourState === 'wallRun' ||
              pSt.parkourState === 'wallRunUp' ||
              pSt.parkourState === 'wallSlide' ||
              pSt.parkourState === 'ledgeHang' ||
              pSt.parkourState === 'ledgeClimb' ||
              pSt.parkourState === 'armClimb';

            this._extraShotTargetsScratch.length = 0;
            if (this.vehicles) {
              const hulls = this.vehicles.getAllVehicleRayBoxes();
              for (let h = 0; h < hulls.length; h++) {
                if (hulls[h].intact) {
                  this._extraShotTargetsScratch.push({
                    id: hulls[h].id,
                    agentId: hulls[h].id,
                    kind: 'world',
                    bounds: hulls[h].bounds,
                  });
                }
              }
            }

            const activeHull = this.vehicles?.getActiveVehicleBounds() ?? null;
            const shooterStance = inVehicle ? 'stand' : this.player.getStance();
            const playerEyeY =
              this._playerPos.y +
              (shooterStance === 'crawl' ? 0.44 : shooterStance === 'crouch' ? 1.02 : 1.56);
            this.shooters.update(dt, this.elapsedSec, {
              playerPos: this._playerPos,
              playerEyeY,
              playerStance: shooterStance,
              playerExposedOnWall: exposedOnWall,
              playerInInterior,
              inVehicle: Boolean(activeHull),
              vehicleBounds: activeHull?.bounds ?? null,
              vehicleRayId: activeHull?.id ?? null,
              extraRayTargets: this._extraShotTargetsScratch,
              getFloorY: (x, curY, z) => sampleCityscapeSurface(x, curY, z).floorY,
              isFactionHostile: (faction) =>
                faction === 'rival'
                  ? true
                  : faction === 'friendly'
                    ? false
                    : this.economy?.isFactionHostile(faction) ?? false,
              sniperPerches: this.cityscapeMap.sniperPerches,
              onPlayerHit: (dmg) => this.demo2Director?.applyPlayerDamage(dmg),
              onVehicleHit: (carKey, dmg, hitPt) => this.vehicles?.applyDamage(carKey, dmg, hitPt),
            });
          } else if (isHotel && this.hotelDirector && this.hotelMap) {
            // Gamepad controls for THE HOTEL interact / hands-on work
            const padXDown = pad ? (pad.buttons[2]?.pressed ?? false) : false;
            const padBDown = pad ? (pad.buttons[1]?.pressed ?? false) : false;
            const padYDown = pad ? (pad.buttons[3]?.pressed ?? false) : false;
            const padRtVal = pad ? (pad.buttons[7]?.value ?? 0) : 0;
            const padRtDown = padRtVal > 0.35;

            if (this.hotelDirector.isWorkActive()) {
              if ((padXDown && !this._padInteractWas) || (padRtDown && !this._padHotelRtWas)) {
                this.hotelDirector.tryWorkPulse();
              }
              if (padYDown && !this._padHotelYWas) {
                this.hotelDirector.tryWorkSkimSupplier();
              }
              if (padBDown && !this._padHotelBWas) {
                this.hotelDirector.exitWorkMode();
              }
            } else {
              if (padXDown && !this._padInteractWas) {
                this.hotelDirector.tryInteract(this._playerPos, this.player.getState().yaw);
              }
            }
            this._padInteractWas = padXDown;
            this._padHotelBWas = padBDown;
            this._padHotelYWas = padYDown;
            this._padHotelRtWas = padRtDown;

            const workActive = this.hotelDirector.isWorkActive();
            const workHeld =
              workActive &&
              (this._hotelLmbDown ||
                this._heldKeys.has('KeyE') ||
                this._heldKeys.has('Space') ||
                padRtDown ||
                padXDown);
            const pStHotel = this.player.getState();
            const weaponDrawn = this.demo2Director.isWeaponDrawn();
            const {
              hud: hotelSnap,
              elevatorDeltaY,
              inElevatorCab,
              elevatorCabFloorY,
              cameraOverride,
              lockPlayerControl,
            } = this.hotelDirector.update(
              dt,
              this.elapsedSec,
              this._playerPos,
              pStHotel.yaw,
              pStHotel.speedMps,
              workHeld,
              weaponDrawn,
            );
            if (lockPlayerControl !== this._wasHotelWorkActive) {
              this._wasHotelWorkActive = lockPlayerControl;
              this.player.setExternalControlDisabled(lockPlayerControl);
            }
            if (cameraOverride) {
              this.camera.position.set(
                cameraOverride.posX,
                cameraOverride.posY,
                cameraOverride.posZ,
              );
              this.camera.rotation.order = 'YXZ';
              this.camera.rotation.set(
                cameraOverride.pitch,
                cameraOverride.yaw,
                cameraOverride.roll,
              );
            } else if (inElevatorCab && Math.abs(elevatorDeltaY) > 1e-6) {
              this.player.applyExternalVerticalShift(elevatorDeltaY, elevatorCabFloorY);
              this._playerPos.y = elevatorCabFloorY;
            }

            // Honest 3D-sightline shooters & enterable/killable Annex window snipers
            if (this.shooters) {
              const shooterStance = this.player.getStance();
              const playerEyeY =
                this._playerPos.y +
                (shooterStance === 'crawl' ? 0.44 : shooterStance === 'crouch' ? 1.02 : 1.56);
              this.shooters.update(dt, this.elapsedSec, {
                playerPos: this._playerPos,
                playerEyeY,
                playerStance: shooterStance,
                playerExposedOnWall: false,
                playerInInterior: false,
                inVehicle: false,
                vehicleBounds: null,
                vehicleRayId: null,
                disableSniperRelocate: true,
                getFloorY: (x, curY, z) => this.hotelMap!.sampleFloorY(x, curY, z),
                isAgentAwake: (ag) => this.hotelDirector!.isWorldYAwake(ag.y),
                isFactionHostile: () => true,
                sniperPerches: [],
                onPlayerHit: (dmg) => this.demo2Director?.applyPlayerDamage(dmg),
                onVehicleHit: () => {},
              });
            }

            const handsBusy = this.hotelDirector.isHandsBusy();
            this.demo2Director.setSuppressPadReload(
              Boolean(
                hotelSnap.promptLabel ||
                  hotelSnap.workActive ||
                  hotelSnap.policeInterrogationActive ||
                  hotelSnap.executionActive ||
                  handsBusy,
              ),
            );
            this.demo2Director.setHotelOverlayState({
              sniperTension01: this.shooters?.getSniperExposure01() ?? 0,
              acousticSpace: this._playerPos.z < -8.6 && this._playerPos.z > -15.4 ? 'street' : 'interior',
              hotelSnap,
              handsBusy,
            });
          }

          // 6b. Warehouse / Skyscraper shooters (skilled waves + roof finales)
          if (
            (this.mapId === 'warehouse' || this.mapId === 'skyscraper') &&
            this.shooters
          ) {
            const shooterStance = this.player.getStance();
            const playerEyeY =
              this._playerPos.y +
              (shooterStance === 'crawl' ? 0.44 : shooterStance === 'crouch' ? 1.02 : 1.56);
            // Player velocity (for skilled target lead), clamped sane
            if (dt > 0.0001) {
              const vx = (this._playerPos.x - this._prevPlayerX) / dt;
              const vz = (this._playerPos.z - this._prevPlayerZ) / dt;
              const vl = Math.hypot(vx, vz);
              const vScale = vl > 12 ? 12 / vl : 1;
              this._playerVelX = vx * vScale;
              this._playerVelZ = vz * vScale;
            }
            const arenaMap = this.mapId === 'warehouse' ? this.warehouseMap : this.towerMap;
            this.shooters.update(dt, this.elapsedSec, {
              playerPos: this._playerPos,
              playerEyeY,
              playerStance: shooterStance,
              playerVelXZ: { x: this._playerVelX, z: this._playerVelZ },
              playerExposedOnWall: false,
              playerInInterior: false,
              inVehicle: false,
              vehicleBounds: null,
              vehicleRayId: null,
              getFloorY: (x, curY, z) => arenaMap!.sampleFloorY(x, curY, z),
              isFactionHostile: () => true,
              sniperPerches: [],
              coverPoints:
                this.mapId === 'warehouse' ? this.warehouseMap!.coverPoints : undefined,
              onPlayerHit: (dmg) => this.demo2Director?.applyPlayerDamage(dmg),
              onVehicleHit: () => {},
            });
          }
          // 6c. Multi-Floor Warehouse War (3-way faction war + balcony posts + elevator gate)
          const isWarehouseWar = this.mapId === 'warehouse_war';
          if (isWarehouseWar && this.warehouseWarMap && this.warehouseWarDirector) {
            // CRITICAL FIX: Always populate Floor 1 the instant fightStarted flips true —
            // even when started via Xbox gamepad A/Start inside Demo2Director (which bypasses startFight())!
            if (!this._wwFloorPopulatedOnStart) {
              this._wwFloorPopulatedOnStart = true;
              this.warehouseWarDirector.populateCurrentFloor(this.warehouseWarMap);
            }
            const pad =
              typeof navigator !== 'undefined' ? (navigator.getGamepads?.()[0] ?? null) : null;
            const interactDown =
              this._heldKeys.has('KeyE') || Boolean(pad && pad.buttons[2]?.pressed);
            const interactPressed = interactDown && !this._wwInteractWas;
            this._wwInteractWas = interactDown;

            this.warehouseWarDirector.update(dt, this._playerPos, interactPressed);
            const wwSnap = this.warehouseWarDirector.getHudSnapshot();
            const wwMode = wwSnap.warMode;

            // Populate zero-allocation faction target arrays for 3-way war
            this._wwZombieTargetsActive.length = 0;
            if (this.zombies && wwMode === 'three_way_war') {
              let slot = 0;
              for (let i = 0; i < this.zombies.agents.length; i++) {
                const zg = this.zombies.agents[i];
                if (!zg.alive || zg.dying || !zg.rayTarget) continue;
                const zKey = zg.key ?? `zombie_${zg.id}`;
                let rec = this._wwZombieTargetsPool[slot];
                if (!rec) {
                  rec = {
                    key: zKey,
                    x: zg.x,
                    y: zg.y,
                    z: zg.z,
                    rayTarget: zg.rayTarget,
                    isJuggernaut: zg.isJuggernaut,
                  };
                  this._wwZombieTargetsPool[slot] = rec;
                } else {
                  rec.key = zKey;
                  rec.x = zg.x;
                  rec.y = zg.y;
                  rec.z = zg.z;
                  rec.rayTarget = zg.rayTarget;
                  rec.isJuggernaut = zg.isJuggernaut;
                }
                this._wwZombieTargetsActive.push(rec);
                slot++;
              }
            }

            this._wwShooterTargetsActive.length = 0;
            if (this.shooters && wwMode === 'three_way_war') {
              let slot = 0;
              for (let i = 0; i < this.shooters.agents.length; i++) {
                const sh = this.shooters.agents[i];
                if (!sh.alive || sh.dying) continue;
                let rec = this._wwShooterTargetsPool[slot];
                if (!rec) {
                  rec = { key: sh.key, x: sh.x, y: sh.y, z: sh.z };
                  this._wwShooterTargetsPool[slot] = rec;
                } else {
                  rec.key = sh.key;
                  rec.x = sh.x;
                  rec.y = sh.y;
                  rec.z = sh.z;
                }
                this._wwShooterTargetsActive.push(rec);
                slot++;
              }
            }

            if (this.shooters) {
              const shooterStance = this.player.getStance();
              const playerEyeY =
                this._playerPos.y +
                (shooterStance === 'crawl' ? 0.44 : shooterStance === 'crouch' ? 1.02 : 1.56);
              if (dt > 0.0001) {
                const vx = (this._playerPos.x - this._prevPlayerX) / dt;
                const vz = (this._playerPos.z - this._prevPlayerZ) / dt;
                const vl = Math.hypot(vx, vz);
                const vScale = vl > 12 ? 12 / vl : 1;
                this._playerVelX = vx * vScale;
                this._playerVelZ = vz * vScale;
              }
              this.shooters.update(dt, this.elapsedSec, {
                playerPos: this._playerPos,
                playerEyeY,
                playerStance: shooterStance,
                playerVelXZ: { x: this._playerVelX, z: this._playerVelZ },
                playerExposedOnWall: false,
                playerInInterior: false,
                inVehicle: false,
                vehicleBounds: null,
                vehicleRayId: null,
                zombieTargets: this._wwZombieTargetsActive,
                warMode: wwMode,
                holdPostYMin: 3.4,
                getFloorY: (x, curY, z) => this.warehouseWarMap!.sampleFloorY(x, curY, z),
                isFactionHostile: () => true,
                sniperPerches: [],
                coverPoints: this.warehouseWarMap.coverPoints,
                onPlayerHit: (dmg) => this.demo2Director?.applyPlayerDamage(dmg),
                onVehicleHit: () => {},
                onZombieHit: (zKey, dmg, shooterPos, hitPt) => {
                  const target = this.zombies?.agents.find(
                    (z) => (z.key ?? `zombie_${z.id}`) === zKey,
                  );
                  const wasAlive = Boolean(target && target.alive && !target.dying);
                  this.zombies?.applyDamage(zKey, dmg, shooterPos, hitPt);
                  const killed = Boolean(wasAlive && target && (!target.alive || target.dying));
                  this.warehouseWarDirector?.recordFactionHit(killed);
                },
              });
            }

            this.demo2Director.setWarehouseWarOverlayState(wwSnap);
          }

          this._prevPlayerX = this._playerPos.x;
          this._prevPlayerZ = this._playerPos.z;

          // 7. Update Zombies (supports 3-way faction war & Juggernaut stomp tremor)
          this.zombies?.update(dt, this.elapsedSec, {
            pos: this._playerPos,
            inVehicle: Boolean(this.vehicles?.getActiveVehicle()),
            speedKmh: this._walkSpeedKmh,
            hostileTargets:
              isWarehouseWar ? this._wwShooterTargetsActive : undefined,
            warMode:
              isWarehouseWar && this.warehouseWarDirector
                ? this.warehouseWarDirector.getWarMode()
                : undefined,
            isAgentAwake:
              isHotel && this.hotelDirector
                ? (ag) => this.hotelDirector!.isWorldYAwake(ag.y)
                : undefined,
            onPlayerHit: (dmg) => {
              this.demo2Director?.applyPlayerDamage(dmg);
            },
            onHostileTargetHit: isWarehouseWar
              ? (targetKey, dmg, attackerPos) => {
                  const target = this.shooters?.agents.find((s) => s.key === targetKey);
                  const wasAlive = Boolean(target && target.alive && !target.dying);
                  this.shooters?.applyDamage(targetKey, dmg, attackerPos);
                  const killed = Boolean(wasAlive && target && (!target.alive || target.dying));
                  this.warehouseWarDirector?.recordFactionHit(killed);
                }
              : undefined,
            onJuggernautStomp: (distM) => {
              const strength = THREE.MathUtils.clamp(1 - distM / 18, 0, 1);
              if (strength > 0.05) {
                this._hitJoltPitch = THREE.MathUtils.clamp(
                  this._hitJoltPitch - 0.022 * strength,
                  -0.08,
                  0.04,
                );
                this._hitJoltRoll = THREE.MathUtils.clamp(
                  this._hitJoltRoll + (Math.random() < 0.5 ? -1 : 1) * 0.018 * strength,
                  -0.08,
                  0.08,
                );
              }
            },
          });

          // 8. Pickups & Context HUD Sync
          if (this.cigarettePickups) {
            this.cigarettePickups.update(dt, this.elapsedSec);
            if (!this.vehicles?.getActiveVehicle()) {
              const packs = this.cigarettePickups.collectNear(
                this._playerPos.x,
                this._playerPos.z,
                1.45,
                this._playerPos.y,
              );
              if (packs > 0) {
                this.demo2Director.addCigarettePack(packs);
                arenaAudio.play('cash_count');
              }
            }
          }

          if (!isHotel) {
            const curCar = this.vehicles?.getActiveVehicle() ?? null;
            const nearbyPrompt =
              this.vehicles && !curCar && !this._hijackState.active
                ? this.vehicles.findNearbyInteractable(
                    this._playerPos.x,
                    this._playerPos.y,
                    this._playerPos.z,
                    this.economy?.isCarryingPhysicalProduct() ?? false,
                  )
                : null;
            const nearbyCar = nearbyPrompt
              ? this.vehicles?.vehicles.find((v) => v.key === nearbyPrompt.carKey) ?? null
              : null;
            const defusePrompt =
              !curCar && !this._hijackState.active && this.cityscapeDestruction
                ? this.cityscapeDestruction.findDefusePrompt(
                    this._playerPos.x,
                    this._playerPos.y,
                    this._playerPos.z,
                  )
                : null;
            const isTrunkProductPrompt =
              nearbyPrompt?.action === 'trunk_store_product' ||
              nearbyPrompt?.action === 'trunk_take_product';
            const rawEconPrompt =
              this.economy && !curCar && !this._hijackState.active
                ? this.economy.findPrompt(
                    this._playerPos.x,
                    this._playerPos.y,
                    this._playerPos.z,
                    nearbyCar?.key ?? null,
                    nearbyCar?.trunkCash ?? 0,
                  )
                : null;
            const displayContextPrompt: EconomyContextPrompt | null = defusePrompt
              ? { kind: 'associate_start', label: defusePrompt.label, targetId: defusePrompt.siteId }
              : isTrunkProductPrompt && nearbyPrompt
                ? { kind: 'trunk_store', label: nearbyPrompt.label, targetId: nearbyPrompt.carKey }
                : rawEconPrompt;

            if (this.mapId !== 'warehouse_war') {
              this.demo2Director.setWarehouseWarOverlayState(null);
            }
            const wwPromptActive = Boolean(
              this.mapId === 'warehouse_war' &&
                this.warehouseWarDirector?.getHudSnapshot().elevatorUnlocked &&
                this.warehouseWarDirector?.getHudSnapshot().promptLabel,
            );
            this.demo2Director.setSuppressPadReload(
              wwPromptActive ||
                Boolean(
                  displayContextPrompt &&
                    (defusePrompt || isTrunkProductPrompt || displayContextPrompt.kind !== 'trunk_store'),
                ),
            );

            this.demo2Director.setVehicleHudState({
              inVehicle: Boolean(curCar),
              hijacking: this._hijackState.active,
              vehicleHp: curCar?.hp ?? 0,
              vehicleMaxHp: curCar?.maxHp ?? 320,
              vehicleSpeedKmh: curCar ? Math.abs(curCar.speedMps) * 3.6 : 0,
              vehiclePrompt: curCar
                ? '[Y] ВЫЙТИ ИЗ МАШИНЫ'
                : isTrunkProductPrompt
                  ? null
                  : nearbyPrompt?.label ?? null,
            });

            this.demo2Director.setCityscapeOverlayState({
              sniperTension01: this.shooters?.getSniperExposure01() ?? 0,
              acousticSpace,
              snatchStruggleActive: snatch?.struggleActive ?? false,
              snatchStruggleProgress01: snatch?.struggleProgress01 ?? 0,
              snatchStruggleTimeLeftSec: snatch?.struggleTimeLeftSec ?? 0,
              econSnap: this.economy
                ? this.economy.getSnapshot(nearbyCar?.trunkCash ?? 0, displayContextPrompt)
                : null,
            });
          }
        }

        // Keep shadow box centered on player across Cityscape blocks & Hotel stories
        if (isCity || isHotel) {
          this.sunLight.position.set(
            this._playerPos.x + 12,
            this._playerPos.y + 34,
            this._playerPos.z + 10,
          );
          this.sunLight.target.position.set(
            this._playerPos.x,
            this._playerPos.y,
            this._playerPos.z,
          );
          this.sunLight.target.updateMatrixWorld();
        }

        // Player cover lean (warehouse) — offsets the camera AFTER the
        // controller composed it, BEFORE the weapon view reads it, so
        // aimed shots originate past the corner.
        this.updateCover(dt);

        const drivingHide =
          Boolean(this.vehicles?.getActiveVehicle()) ||
          this._hijackState.active ||
          Boolean(this.hotelDirector?.isHandsBusy());
        if (!drivingHide || this.demo2Director.isSniffing()) {
          this.fpsWeaponView?.update(
            dt,
            this.elapsedSec,
            this.camera,
            fightStarted && !drivingHide ? this._walkSpeedKmh : 0,
          );
        }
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
        sm.cigBurn01,
        sm.swapDip01,
      );
      this.weaponFxPool?.update(dt);
      this.course.update(dt, this.elapsedSec);
      this.fxPool.update(dt);

      this.onDemoHud?.(this.demo2Director.getHudState());
    } else {
      this.player.update(dt);
      this.course.update(dt, nowMs / 1000);
      this.fxPool.update(dt);

      const camPos = this.camera.position;
      this.sunLight.position.set(camPos.x + 36, camPos.y + 60, camPos.z + 24);
      this.sunLight.target.position.set(camPos.x, camPos.y - 4, camPos.z - 8);
      this.sunLight.target.updateMatrixWorld();
    }

    if (this.mode === 'demo2' && this.postBlur) {
      const pSt = this.player.getState();
      const fightActive = Boolean(this.demo2Director?.isStarted() && !this.demo2Director?.isGameOver());
      const inVehicle = Boolean(this.vehicles?.getActiveVehicle());
      const bi = this._blurInput;
      bi.dt = dt;
      bi.cameraMotionX = fightActive && !inVehicle ? pSt.cameraMotionX : 0;
      bi.cameraMotionY = fightActive && !inVehicle ? pSt.cameraMotionY : 0;
      bi.speedBlur = fightActive
        ? inVehicle
          ? Math.min(1, Math.abs(this._walkSpeedKmh) / 110)
          : pSt.speedBlur
        : 0;
      bi.verticalVel = fightActive && !inVehicle ? this._parkourState.verticalVel : 0;
      bi.isGrounded = fightActive ? (inVehicle ? true : pSt.isGrounded) : true;
      bi.isAnchoredClimb =
        !inVehicle &&
        (pSt.parkourState === 'ledgeHang' ||
          pSt.parkourState === 'ledgeClimb' ||
          pSt.parkourState === 'armClimb' ||
          pSt.parkourState === 'wallSlide');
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
    arenaAudio.unlock();
    this.demo2Director?.begin();
    if (
      this.mapId === 'warehouse_war' &&
      this.warehouseWarMap &&
      this.warehouseWarDirector &&
      !this._wwFloorPopulatedOnStart
    ) {
      this._wwFloorPopulatedOnStart = true;
      this.warehouseWarDirector.populateCurrentFloor(this.warehouseWarMap);
      this.demo2Director?.setWarehouseWarOverlayState(this.warehouseWarDirector.getHudSnapshot());
    }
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
    arenaAudio.setMuted(muted);
    this.carRadio?.setMuted(muted);
    subtitleBus.setMuted(muted);
  }

  public requestPointerLock() {
    this.audio.unlock();
    arenaAudio.unlock();
    this.player.requestPointerLock();
  }

  public dispose() {
    this.disposed = true;
    resetActiveTraversalState();
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onGlobalKeyDown);
    window.removeEventListener('keyup', this.onGlobalKeyUp);
    window.removeEventListener('blur', this.onGlobalBlur);
    window.removeEventListener('mousedown', this.onGlobalMouseDown);
    window.removeEventListener('mouseup', this.onGlobalMouseUp);
    this.renderer.domElement.removeEventListener('mousedown', this.unlockAudio);
    window.removeEventListener('keydown', this.unlockAudio);
    if (this.mode === 'demo2') {
      this.disposeDemo2World();
    } else {
      this.course.dispose();
    }
    this.textures?.dispose();
    this.textures = null;
    this.postBlur?.dispose();
    this.postBlur = null;
    this.player?.dispose();
    this.fxPool.dispose();
    this.audio.dispose();
    this.envRT.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
