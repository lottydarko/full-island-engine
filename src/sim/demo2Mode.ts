// ?demo=2 — Standalone enclosed-room zombie wave arena director & rare quip
// controller. Completely decoupled from DrivingEngine and city systems;
// uses the procedural grounded zombie system (zero imported meshes/voices).

import * as THREE from 'three';
import type { PlayerWeaponId } from '../fps/playerKit';
import type { PlayerSoundEventPayload } from '../fps/soundEvents';
import { validateRoomSpawn } from '../lab/demo2Room';
import type { CollisionWorld } from './collisionWorld';
import type { ActiveQuip, QuipLine, QuipTrigger } from './demoQuips';
import { demoAlbum } from './demoAlbum';
import {
  DemoWeapons,
  type DemoExtraSoundEvent,
  type DemoExtraWeaponId,
  type DemoWeaponsHost,
} from './demoWeapons';
import type { ParkourLoadoutId } from './loadoutParkourAnims';
import type { ParkourAnimState } from './parkourAnimState';
import type { SharedWeaponId } from './sharedWeapon';

import { CIGARETTES_PER_PACK, type CigarettePickupManager } from './cigarettePickups';
import type { EnemyShooterSystemHandles } from './enemyShooters';
import type { AcousticSpace } from './arenaAudio';
import type { CityscapeEconomySnapshot } from './cityscapeEconomy';
import { subtitleBus } from './subtitles';
import type {
  MeleeHandsAnimState,
  ReloadCameraJolt,
  VehicleHandsAnimState,
} from './fpsWeaponView';

import type { WarehouseWarHudSnapshot } from './warehouseWarDirector';

export type DemoPhase = 'idle' | 'combat' | 'breather' | 'gameover';
export type DemoMapId =
  | 'hotel'
  | 'archive_hall'
  | 'cityscape'
  | 'warehouse'
  | 'warehouse_war'
  | 'warehouse_horror'
  | 'skyscraper';

export interface HotelHudSnapshot {
  level: number;
  totalFloors: number;
  currentFloor: number;
  awakeFloors: number[];
  homeRoomLabel: string;
  inHomeRoom: boolean;
  cash: number;
  supplierDebt: number;
  rawGrams: number;
  separatedGrams: number;
  baggies: number;
  dealsCompleted: number;
  dealsTarget: number;
  phoneRinging: boolean;
  activeContractLabel: string | null;
  carryingBody: boolean;
  bodiesHidden: number;
  witnessAlert: boolean;
  conciergeAlert: boolean;
  workActive: boolean;
  workStage: 'none' | 'weigh' | 'bag' | 'count_supplier' | 'count_profit';
  workStageLabel: string | null;
  workProgress01: number;
  workScaleBalance01: number;
  workPrompt: string | null;
  roofReady: boolean;
  promptLabel: string | null;
  statusBanner: string | null;
  elevatorFloor?: number;
  inElevator?: boolean;
  carryKind?: 'none' | 'body_bag' | 'cocaine_bag' | 'drag_body';
  policeActive?: boolean;
  cityHeat?: number;
  policeInterrogationActive?: boolean;
  executionActive?: boolean;
  takeoverLabel?: string | null;
}

export interface DemoHudState {
  phase: DemoPhase;
  mapId: DemoMapId;
  wave: number;
  waveTotal: number;
  alive: number;
  toSpawn: number;
  remaining: number;
  health: number;
  maxHealth: number;
  dopamine: number;
  overdriveSec: number;
  comedownSec: number;
  cigarettes: number;
  cigarettePackLeft: number;
  cigarettePackSize: number;
  cigInHand: boolean;
  cigBurn01: number;
  isSmoking: boolean;
  adsBlend: number;
  jumpCharge01: number;
  inVehicle: boolean;
  hijacking: boolean;
  vehicleHp: number;
  vehicleMaxHp: number;
  vehicleSpeedKmh: number;
  vehiclePrompt: string | null;
  contextPrompt: string | null;
  cash: number;
  trunkCash: number;
  stashUnits: number;
  deliveryLabel: string | null;
  skimProgress01: number;
  sniperTension01: number;
  snatchStruggleActive: boolean;
  snatchStruggleProgress01: number;
  snatchStruggleTimeLeftSec: number;
  stance: 'stand' | 'crouch' | 'crawl';
  acousticSpace: AcousticSpace;
  weaponLabel: string;
  ammoLabel: string;
  banner: string | null;
  quipRu: string | null;
  quipEn: string | null;
  subtitleEn: string | null;
  radioStation: string | null;
  radioFreq: string | null;
  radioTrack: string | null;
  radioHudAlpha: number;
  bloodSplatterAlpha: number;
  bloodSplatterDrip01: number;
  bloodSplatterSeed: number;
  coverHideActive: boolean;
  coverNear: boolean;
  hotel: HotelHudSnapshot | null;
  warehouseWar: WarehouseWarHudSnapshot | null;
}

export interface SmokeRenderState {
  active01: number;
  smokeLift01: number;
  isLighting01: number;
  ashTap01: number;
  puffsLeft: number;
  maxPuffs: number;
  cigBurn01: number;
  swapDip01: number;
  toss01: number;
}

export interface DopamineModifiers {
  speedScale: number;
  jumpScale: number;
  wallRunScale: number;
  damageMultiplier: number;
}

export interface AdsRenderState {
  adsBlend: number;
  activeKind: 'gun' | 'sword' | 'flashlight';
}

export function isDemo2Mode(): boolean {
  return true;
}

// ---------------------------------------------------------------------------
// RareDemoQuips — Lotty's strict pacing law:
// (1) Strictly ONE line at a time (blocks if audio is playing OR subtitle is up)
// (2) After ANY line plays, NO quip for at least 2 minutes (randomized 2–3 min)
// (3) Triggers only make a line eligible; if the gap has not passed, DROP it
// (4) Russian audio ONLY (public/audio/quips/*.mp3) + Russian subtitle + ONE
//     small English translation line (never English audio)
// ---------------------------------------------------------------------------

const QUIP_BASE_PATH = '/audio/quips/';
const MIN_SILENCE_MS = 120_000; // 2 minutes strict floor
const SILENCE_JITTER_MS = 60_000; // +0..60 s -> randomized 2–3 minute cadence

export class RareDemoQuips {
  private manifest: Partial<Record<QuipTrigger, QuipLine[]>> = {};
  private loaded = false;
  private audio: HTMLAudioElement | null = null;
  private audioPlaying = false;
  private nextEligibleAtMs = 0;
  private lastIdxByTrigger = new Map<QuipTrigger, number>();
  private current: ActiveQuip | null = null;
  private onDuck: ((ducked: boolean) => void) | null = null;

  setDuckHandler(fn: (ducked: boolean) => void) {
    this.onDuck = fn;
  }

  get active(): ActiveQuip | null {
    if (this.current && performance.now() > this.current.untilMs && !this.audioPlaying) {
      this.current = null;
    }
    return this.current;
  }

  async load(): Promise<void> {
    if (this.loaded) return;
    try {
      const r = await fetch(`${QUIP_BASE_PATH}manifest.json`);
      if (r.ok) {
        this.manifest = (await r.json()) as Partial<Record<QuipTrigger, QuipLine[]>>;
      }
    } catch {
      // Remain silent if manifest cannot be fetched.
    }
    this.loaded = true;
  }

  private rollSilenceGapMs(): number {
    return MIN_SILENCE_MS + Math.random() * SILENCE_JITTER_MS;
  }

  /**
   * Offer a trigger. If another line is playing/visible OR the 2–3 minute
   * silence window has not elapsed, the trigger is silently dropped (never queued).
   */
  tryPlay(trigger: QuipTrigger): boolean {
    const now = performance.now();

    // Expire finished subtitle before checking active state
    if (this.current && now > this.current.untilMs && !this.audioPlaying) {
      this.current = null;
    }

    // Rule 1: strictly one line at a time — never overlap audio or subtitle
    if (this.audioPlaying || this.current !== null) return false;

    // Rule 2 & 3: drop trigger if the 2–3 minute silence gap has not elapsed
    if (now < this.nextEligibleAtMs) return false;

    const pool = this.manifest[trigger];
    if (!pool || pool.length === 0) return false;

    const last = this.lastIdxByTrigger.get(trigger) ?? -1;
    let idx = Math.floor(Math.random() * pool.length);
    if (pool.length > 1 && idx === last) idx = (idx + 1) % pool.length;
    this.lastIdxByTrigger.set(trigger, idx);
    const line = pool[idx];

    const showMs = Math.max(3000, (line.durationSec ?? 2.6) * 1000);
    const subtitleEndMs = now + showMs;
    this.current = { ru: line.ru, en: line.en, untilMs: subtitleEndMs };
    subtitleBus.showDirect(line.en, 'player', line.durationSec ?? 3.0);

    // Lock out at least 2–3 full minutes AFTER this line finishes showing
    this.nextEligibleAtMs = subtitleEndMs + this.rollSilenceGapMs();

    if (typeof window !== 'undefined') {
      if (!this.audio) {
        this.audio = new Audio();
        const onStop = () => {
          this.audioPlaying = false;
          this.onDuck?.(false);
          // Ensure at least 2 full minutes of silence after actual audio end too
          const minAfterEnd = performance.now() + MIN_SILENCE_MS;
          if (this.nextEligibleAtMs < minAfterEnd) {
            this.nextEligibleAtMs = performance.now() + this.rollSilenceGapMs();
          }
        };
        this.audio.addEventListener('ended', onStop);
        this.audio.addEventListener('error', onStop);
      }
      this.audio.src = `${QUIP_BASE_PATH}${line.file}`;
      this.audio.volume = 0.95;
      this.audioPlaying = true;
      this.onDuck?.(true);
      void this.audio.play().catch(() => {
        this.audioPlaying = false;
        this.onDuck?.(false);
      });
    }
    return true;
  }

  dispose() {
    if (this.audio) {
      this.audio.pause();
      this.audio.src = '';
      this.audio = null;
    }
    this.audioPlaying = false;
    this.current = null;
    this.onDuck?.(false);
  }
}

// ---------------------------------------------------------------------------
// Demo2Director — endless zombie waves, 6-slot kit arsenal, ADS, cigarettes +
// dopamine loop, and rare Russian quips in the enclosed room.
// ---------------------------------------------------------------------------

export interface Demo2DirectorHost extends DemoWeaponsHost {
  getPlayerPosition: () => THREE.Vector3;
  getPlayerForwardXZ: (out: THREE.Vector3) => THREE.Vector3;
  getWalkSpeedKmh: () => number;
  isPointerLocked: () => boolean;
  collisionWorld: CollisionWorld;
  edgeSpawnPoints: ReadonlyArray<{ x: number; y?: number; z: number }>;
  getUndergroundSpawnPoints?: () => ReadonlyArray<{ x: number; y: number; z: number }>;
  getCityscapeSpawns?: () => {
    shooters: ReadonlyArray<{ x: number; y: number; z: number; faction: 'rival' | 'voronov' | 'korsakov' | 'sokolov' }>;
    snipers: ReadonlyArray<{ x: number; y: number; z: number; yaw: number }>;
  } | null;
  getEnemyShooters?: () => EnemyShooterSystemHandles | null;
  /** Warehouse wave spawns (ground + perches) for shooter-only waves. */
  getShooterWaveSpawns?: () => ReadonlyArray<{
    x: number;
    y: number;
    z: number;
    perch: boolean;
  }> | null;
  /** Roof/summit finale: ready when the player reaches the top zone. */
  getFinaleState?: () => {
    ready: boolean;
    spawns: ReadonlyArray<{ x: number; y: number; z: number; perch: boolean }>;
  } | null;
  getCigarettePickups?: () => CigarettePickupManager | null;
  getMapId?: () => DemoMapId;
  /** Warehouse cover context: while true, RB means "take cover", not smoke. */
  isCoverContext?: () => boolean;
  onUseStash?: () => boolean | void;
  onRespawn?: () => void;
  onKitSoundEvent?: (payload: PlayerSoundEventPayload) => void;
  onDamageTaken?: (amount: number, remainingHealth: number) => void;
}

const WAVE_BASE = 10;
const WAVE_STEP = 5;
const MAX_CONCURRENT_ALIVE = 24;
const STREAM_SPAWN_INTERVAL_SEC = 1.05;
const WATCHDOG_STALL_SEC = 3.0;
const BREATHER_SEC = 6;
const WAREHOUSE_BREATHER_SEC = 3; // fast pace on the warehouse map
const MAX_HEALTH = 100;

// Cigarettes & Dopamine tuning: 7 cigarettes per green pack; hold RB / T to smoke continuously & chain sticks!
const START_CIGARETTES = CIGARETTES_PER_PACK; // 7 (1 full green pack)
// DRAW-BURN LAW (Lotty, presentation pass Nov 30, 2026): holding the smoke
// input IS the draw. The cigarette burns in proportion to accumulated DRAW
// time only — release the input and the burn pauses mid-cigarette; hold
// again and it resumes. 10 seconds of total draw = one full cigarette.
const CIG_DRAW_BURN_SEC = 10.0;
const CIG_LIGHT_SEC = 0.55; // Raise + light before the first draw lands
const CIG_TOSS_SEC = 0.6; // Quick fast toss of the finished butt
// CIGARETTE = THE HEALTH MECHANIC (Lotty, Nov 30, 2026): health comes back
// in proportion to the DRAW — 4.5 HP per draw-second at full lift, so one
// full cigarette (10 draw-seconds) returns ≈45 HP, and a cut-short drag
// returns cut-short health. Passive regen stays slow on purpose: cover + a
// smoke break is how you heal on the floor.
const SMOKE_HEAL_PER_DRAW_SEC = 4.5;
const CIG_SWAP_SEC = 0.54; // Animated dip down to grab & light next cigarette from pack
const START_DOPAMINE = 78;
const DOPAMINE_CIG_GAIN = 36;
const DOPAMINE_DECAY_PER_SEC = 1.45;

const SHARED_SLOTS: SharedWeaponId[] = [
  'service_carbine',
  'full_auto_carbine',
  'pump_shotgun',
];
const EXTRA_SLOTS: DemoExtraWeaponId[] = [
  'futuristic',
  'pistol',
  'sword',
  'flashlight',
  'unarmed',
];
const SLOT_COUNT = SHARED_SLOTS.length + EXTRA_SLOTS.length;

/** Exact mapping from demo 8-slot index to src/fps/playerKit.ts PlayerWeaponId for fpsAudio.ts */
const SLOT_KIT_WEAPON_IDS: readonly PlayerWeaponId[] = [
  'retroSmg',
  'rustSmg',
  'rustShotgun',
  'futuristic',
  'pistol9mm',
  'sword',
  'flashlight',
  'unarmed',
];

const EXTRA_TO_KIT_WEAPON_ID: Record<DemoExtraWeaponId, PlayerWeaponId> = {
  futuristic: 'futuristic',
  pistol: 'pistol9mm',
  sword: 'sword',
  flashlight: 'flashlight',
  unarmed: 'unarmed',
};

const SLOT_LABELS: Record<string, string> = {
  service_carbine: 'АК-74М «Вектор»',
  full_auto_carbine: 'ПП-41 «Гроза»',
  pump_shotgun: 'КС-23 «Восток»',
  futuristic: 'VX-9 «Авангард»',
  pistol: 'Пистолет 9мм',
  sword: 'Тактический клинок',
  flashlight: 'Фонарь',
  unarmed: 'Пустые руки',
};

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export class Demo2Director {
  private host: Demo2DirectorHost;
  readonly quips = new RareDemoQuips();
  private weapons: DemoWeapons;

  private started = false;
  private prepared = false;
  private disposed = false;

  private phase: DemoPhase = 'idle';
  private wave = 0;
  private waveTotal = 0;
  private waveSpawned = 0;
  private waveHp = 80;
  private waveSprinterFrac = 0.12;
  private aliveThisWave = 0;
  private spawnCooldown = 0;
  private timeSinceLastSpawn = 0;
  private breatherT = 0;
  /** Roof/summit finale (warehouse + skyscraper): none → active → done. */
  private finaleState: 'none' | 'active' | 'done' = 'none';
  private bannerText: string | null = null;
  private bannerUntil = 0;
  private _fwdScratch = new THREE.Vector3();

  private health = MAX_HEALTH;
  private lastHealth = MAX_HEALTH;
  private timeSinceDamageSec = 999;
  private lowHealthQuipped = false;

  // Smooth moderate/close-range camera lens blood splatter state
  private bloodSplatterTarget = 0;
  private bloodSplatterAlpha = 0;
  private bloodSplatterDrip01 = 0;
  private bloodSplatterSeed = 1;
  private coverHideActive = false;
  private coverNear = false;
  private padRbSmokeDelayTimer = -1;

  // Dopamine & Cigarettes state (7 cigarettes per pack)
  private dopamine = START_DOPAMINE;
  private cigarettes = START_CIGARETTES;
  private isSmoking = false;
  private smokeTimer = 0;
  private smokePuffApplied = false;
  private smokeLower01 = 0;
  private cigBurn01 = 0;
  private cigSwapTimer = 0;
  private smokeActiveBlend = 0;
  private smokeLiftBlend = 0;
  private smokeReleaseTimer = 0;
  private keyTSmokeHeld = false;
  private padRbSmokeHeld = false;
  private _smokeRender: SmokeRenderState = {
    active01: 0,
    smokeLift01: 0,
    isLighting01: 0,
    ashTap01: 0,
    puffsLeft: CIGARETTES_PER_PACK,
    maxPuffs: CIGARETTES_PER_PACK,
    cigBurn01: 0,
    swapDip01: 0,
    toss01: 0,
  };
  // Hold-to-draw stage machine (presentation pass): light → draw ⇄ rest →
  // (burn complete) toss → swap → draw … Release pauses the burn in 'rest'.
  private smokeStage: 'light' | 'draw' | 'rest' | 'toss' | 'swap' = 'light';
  private smokeDrawSec = 0; // draw accumulated on the current cigarette (min-puff + bookkeeping)
  private ashTapTimer = 0;
  private cigInHand = false; // a cigarette has been taken from the pack and is in the fingers
  private _dopamineMods: DopamineModifiers = {
    speedScale: 1.0,
    jumpScale: 1.0,
    wallRunScale: 1.0,
    damageMultiplier: 1.0,
  };

  // Vehicle, Parkour & Cityscape HUD sync
  private inVehicle = false;
  private hijacking = false;
  private vehicleHp = 0;
  private vehicleMaxHp = 320;
  private vehicleSpeedKmh = 0;
  private vehiclePrompt: string | null = null;
  private jumpCharge01 = 0;
  private suppressPadReload = false;
  private sniperTension01 = 0;
  private acousticSpace: AcousticSpace = 'street';
  private snatchStruggleActive = false;
  private snatchStruggleProgress01 = 0;
  private snatchStruggleTimeLeftSec = 0;
  private econSnap: CityscapeEconomySnapshot | null = null;
  private stance: 'stand' | 'crouch' | 'crawl' = 'stand';
  private overdriveActive = false;
  private comedownActive = false;
  private snipersSpawned = false;
  private sniffActive = false;
  private sniffTimer = 0;
  private radioStation: string | null = null;
  private radioFreq: string | null = null;
  private radioTrack: string | null = null;
  private radioHudTimer = 0;
  private radioHudAlpha = 0;

  // ADS state
  private adsBlend = 0;
  private prevWantsAds = false;
  private _adsRender: AdsRenderState = {
    adsBlend: 0,
    activeKind: 'gun',
  };

  private slot = 0; // 0..2 shared, 3 vx9, 4 pistol, 5 sword, 6 flashlight, 7 unarmed
  private killStreak = 0;
  private streakWindowEnd = 0;
  private lastActionAt = 0;
  private elapsed = 0;

  private lmbHeld = false;
  private rmbHeld = false;
  private padCycleWas = false;
  private padYWas = false;
  private padRbWas = false;
  private padReloadWas = false;
  private padStartFightWas = false;
  private padAnyAudioUnlocked = false;
  private prevSharedReloading = false;
  private countedDead = new Set<number>();
  private countedDeadShooters = new Set<number>();
  private aliveShootersThisWave = 0;

  // Scratch array for sorting edge spawn candidates without per-frame GC
  private spawnOrder: number[] = [];

  constructor(host: Demo2DirectorHost) {
    this.host = host;
    this.weapons = new DemoWeapons(host);
    this.quips.setDuckHandler((ducked) => demoAlbum.setDucked(ducked));
    this.weapons.onSwitch = () => this.quips.tryPlay('weapon_switch');
    this.weapons.onReloadStart = () => {
      this.quips.tryPlay('reload');
    };
    this.weapons.onSoundEvent = (ev: DemoExtraSoundEvent, id: DemoExtraWeaponId, comboStep?: number) => {
      const kitId = EXTRA_TO_KIT_WEAPON_ID[id];
      const intensity =
        ev === 'fire'
          ? 0.9
          : ev === 'swing'
            ? comboStep === 2
              ? 1.0
              : 0.92
            : ev === 'blade_hit'
              ? 0.95
              : ev === 'flashlight_on' || ev === 'flashlight_off'
                ? 0.72
                : 0.8;
      this.host.onKitSoundEvent?.({
        event: ev,
        weaponId: kitId,
        source: 'kbm',
        intensity,
      });
    };

    this.spawnOrder = host.edgeSpawnPoints.map((_, idx) => idx);
    void this.quips.load();
    this.recomputeDopamineModifiers();

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('blur', this.handleBlur);
  }

  private handleBlur = () => {
    this.lmbHeld = false;
    this.rmbHeld = false;
  };

  private handlePointerDown = (e: PointerEvent) => {
    if (!this.host.isPointerLocked()) return;
    if (this.inVehicle || this.hijacking) return;
    if (e.button === 2) {
      this.rmbHeld = true;
      return;
    }
    if (e.button !== 0) return;
    this.lmbHeld = true;
    if (
      this.started &&
      this.phase !== 'gameover' &&
      !this.isSmoking &&
      !this.hotelHandsBusy &&
      this.slot < SHARED_SLOTS.length
    ) {
      if (this.host.getFpsWeaponView().triggerFire()) {
        this.lastActionAt = this.elapsed;
      }
    }
  };

  private handlePointerUp = (e: PointerEvent) => {
    if (e.button === 0) this.lmbHeld = false;
    if (e.button === 2) this.rmbHeld = false;
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    if (!this.started || this.phase === 'gameover') return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (e.code === 'KeyG' && !e.repeat) {
      if (this.host.getMapId?.() === 'hotel') return;
      this.triggerSniff();
      return;
    }

    if (this.inVehicle || this.hijacking) return;

    if (e.code === 'KeyT') {
      this.keyTSmokeHeld = true;
      if (!e.repeat) this.tryStartSmoke();
      return;
    }

    const n = [
      'Digit1',
      'Digit2',
      'Digit3',
      'Digit4',
      'Digit5',
      'Digit6',
      'Digit7',
      'Digit8',
    ].indexOf(e.code);
    if (n >= 0) {
      if (this.host.getMapId?.() === 'hotel') {
        // Section 7: 3-Slot Hotel Loadout ONLY (1 = Hands, 2 = Pistol, 3 = Flashlight)
        const hotelSlots = [7, 4, 6];
        if (n < hotelSlots.length) {
          this.selectSlot(hotelSlots[n]);
        }
        return;
      }
      this.selectSlot(n);
      return;
    }
    if (e.code === 'KeyR' && !this.isSmoking && !this.suppressPadReload && this.slot < SHARED_SLOTS.length) {
      this.host.getFpsWeaponView().triggerReload();
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    if (e.code === 'KeyT') {
      this.keyTSmokeHeld = false;
    }
  };

  /** Sniff 1 stash unit [G] — works on foot and inside a vehicle. */
  triggerSniff(): boolean {
    const canFight = this.phase === 'combat' || this.phase === 'breather';
    if (!this.started || !canFight || this.hijacking) return false;
    const used = this.host.onUseStash?.();
    if (used === false) return false;
    this.sniffActive = true;
    this.sniffTimer = 0;
    this.lastActionAt = this.elapsed;
    return true;
  }

  isSniffing(): boolean {
    return this.sniffActive;
  }

  /** Smooth outer-edge lens blood splatter when hitting enemies at close to moderate range (<= 7.5m). */
  triggerCameraBloodSplatter(intensity01: number): void {
    const clamped = THREE.MathUtils.clamp(intensity01, 0.14, 0.78);
    // Smoothly cap max intensity so screen edges stay moody and readable (never too heavy!)
    this.bloodSplatterTarget = Math.min(0.78, Math.max(this.bloodSplatterTarget * 0.72 + clamped * 0.55, clamped));
    this.bloodSplatterDrip01 = Math.max(0, this.bloodSplatterDrip01 * 0.35);
    this.bloodSplatterSeed = (this.bloodSplatterSeed % 997) + 1;
  }

  setCoverHudState(active: boolean, near: boolean): void {
    this.coverHideActive = active;
    this.coverNear = near;
  }

  setRadioHudState(
    station: string | null,
    freq: string | null,
    track: string | null,
    fadeDurationSec = 3.8,
  ): void {
    this.radioStation = station;
    this.radioFreq = freq;
    this.radioTrack = track;
    if (fadeDurationSec > 0) {
      this.radioHudTimer = fadeDurationSec;
      this.radioHudAlpha = 1;
    }
  }

  /** Begin (or resume) smoking. Hold-to-draw: the press lights a cigarette;
   *  the burn then runs only while the input stays held (see the stage
   *  machine in updateSmokingAndDopamine). A cigarette leaves the pack when
   *  it is TAKEN — here, and at the swap midpoint when chaining. */
  tryStartSmoke(): boolean {
    const canFight = this.phase === 'combat' || this.phase === 'breather';
    if (!this.started || !canFight || this.inVehicle || this.hijacking) return false;
    if (this.cigarettes <= 0 && !this.cigInHand) return false;

    if (!this.isSmoking) {
      this.isSmoking = true;
      this.smokeStage = 'light';
      this.smokeTimer = 0;
      this.cigSwapTimer = 0;
      this.smokeReleaseTimer = 0;
      this.smokeDrawSec = 0;
      this.ashTapTimer = 0;
      if (!this.cigInHand) {
        // Take a fresh cigarette from the pack (a half-burned one still in
        // the fingers is resumed instead — its burn persists across sessions).
        this.cigBurn01 = 0;
        this.cigarettes = Math.max(0, this.cigarettes - 1);
        this.smokePuffApplied = false;
        this.cigInHand = true;
      }
      this.lastActionAt = this.elapsed;
    } else if (this.smokeStage === 'rest') {
      // Re-hold during the lowered pause: resume the draw on the same stick.
      this.smokeStage = 'draw';
      this.smokeTimer = 0;
    }
    return true;
  }

  addCigarettePack(packCount = 1): void {
    const add = Math.max(0, Math.round(packCount)) * CIGARETTES_PER_PACK;
    this.cigarettes = Math.min(35, Math.max(0, Math.round(this.cigarettes || 0)) + add);
  }

  applyDopamineDelta(delta: number, maxCap = 100): void {
    this.dopamine = THREE.MathUtils.clamp(this.dopamine + delta, 0, maxCap);
    this.recomputeDopamineModifiers();
  }

  setDopamineModifiersMeta(overdrive: boolean, comedown: boolean): void {
    this.overdriveActive = overdrive;
    this.comedownActive = comedown;
    this.recomputeDopamineModifiers();
  }

  private recomputeDopamineModifiers() {
    const rawD = THREE.MathUtils.clamp(this.dopamine / 100, 0, 1.55);
    const d = Math.min(1, rawD);
    const over = Math.max(0, rawD - 1.0);
    const boost = Math.max(0, (d - 0.5) * 2);
    const comedownPenalty = this.comedownActive ? 0.88 : 1.0;

    this._dopamineMods.jumpScale =
      THREE.MathUtils.lerp(0.52, 1.0, Math.pow(d, 0.78)) * (1 + over * 0.24) * comedownPenalty;
    this._dopamineMods.wallRunScale =
      THREE.MathUtils.lerp(0.24, 1.0, Math.pow(d, 0.8)) * (1 + over * 0.3) * comedownPenalty;
    this._dopamineMods.speedScale =
      THREE.MathUtils.lerp(0.84, 1.22, d) * (1 + over * 0.26) * (this.comedownActive ? 0.9 : 1.0);
    this._dopamineMods.damageMultiplier =
      THREE.MathUtils.lerp(1.0, 1.4, boost) * (this.overdriveActive ? 1.28 : 1.0);
  }

  getDopamineModifiers(): DopamineModifiers {
    return this._dopamineMods;
  }

  getReloadCameraTilt(out: { pitch: number; roll: number }): void {
    if (this.inVehicle || this.hijacking) {
      out.pitch = 0;
      out.roll = 0;
      return;
    }
    if (this.slot < SHARED_SLOTS.length) {
      this.host.getFpsWeaponView().getReloadCameraTilt(out);
    } else {
      this.weapons.getReloadCameraTilt(out);
    }
  }

  consumeReloadJolt(out: ReloadCameraJolt): boolean {
    if (this.slot < SHARED_SLOTS.length) {
      return this.host.getFpsWeaponView().consumeReloadJolt(out);
    }
    return this.weapons.consumeReloadJolt(out);
  }

  setHijackPull(pull01: number): void {
    this.host.getFpsWeaponView().setHijackPull(pull01);
    this.weapons.setHijackPull(pull01);
  }

  setVehicleAnimState(st: VehicleHandsAnimState): void {
    this.host.getFpsWeaponView().setVehicleAnimState(st);
    this.weapons.setVehicleAnimState(st);
  }

  setMeleeAnimState(st: MeleeHandsAnimState): void {
    this.host.getFpsWeaponView().setMeleeAnimState(st);
    this.weapons.setMeleeAnimState(st);
  }

  notifySwordLookDelta(dx: number, dy: number): void {
    this.weapons.notifySwordLookDelta(dx, dy);
  }

  triggerSwordThrust(): boolean {
    if (!this.started || this.phase === 'gameover' || this.isSmoking || this.hotelHandsBusy) {
      return false;
    }
    const ok = this.weapons.triggerSwordThrust();
    if (ok) this.lastActionAt = this.elapsed;
    return ok;
  }

  isSwordActivelySwinging(): boolean {
    return this.weapons.isSwordActivelySwinging();
  }

  tryInterceptIncomingBullet(origin: THREE.Vector3, hitPoint: THREE.Vector3): boolean {
    return this.weapons.tryInterceptIncomingBullet(origin, hitPoint);
  }

  setStance(stance: 'stand' | 'crouch' | 'crawl'): void {
    this.stance = stance;
  }

  setSuppressPadReload(suppress: boolean): void {
    this.suppressPadReload = suppress;
    this.weapons.setSuppressReload(suppress);
  }

  setJumpCharge01(charge01: number): void {
    this.jumpCharge01 = THREE.MathUtils.clamp(charge01, 0, 1);
  }

  private hotelSnap: HotelHudSnapshot | null = null;
  private hotelHandsBusy = false;
  private warehouseWarSnap: WarehouseWarHudSnapshot | null = null;

  setWarehouseWarOverlayState(snap: WarehouseWarHudSnapshot | null): void {
    this.warehouseWarSnap = snap;
  }

  setHotelOverlayState(opts: {
    sniperTension01: number;
    acousticSpace: AcousticSpace;
    hotelSnap: HotelHudSnapshot | null;
    handsBusy: boolean;
  }): void {
    this.sniperTension01 = opts.sniperTension01;
    this.acousticSpace = opts.acousticSpace;
    this.hotelSnap = opts.hotelSnap;
    this.hotelHandsBusy = opts.handsBusy;
    this.weapons.setForceHidden(opts.handsBusy);
    if (opts.handsBusy) {
      this.lmbHeld = false;
      this.rmbHeld = false;
      this.adsBlend = 0;
      const view = this.host.getFpsWeaponView();
      if (view.isDrawn()) view.holsterImmediate();
    }
  }

  healPlayer(amount: number): void {
    if (!this.started || this.phase === 'gameover' || amount <= 0) return;
    this.health = Math.min(MAX_HEALTH, this.health + amount);
    this.lastHealth = this.health;
  }

  getSoakCounts(): { countedDead: number; countedDeadShooters: number } {
    return {
      countedDead: this.countedDead.size,
      countedDeadShooters: this.countedDeadShooters.size,
    };
  }

  setCityscapeOverlayState(opts: {
    sniperTension01: number;
    acousticSpace: AcousticSpace;
    snatchStruggleActive: boolean;
    snatchStruggleProgress01: number;
    snatchStruggleTimeLeftSec: number;
    econSnap: CityscapeEconomySnapshot | null;
  }): void {
    this.sniperTension01 = opts.sniperTension01;
    this.acousticSpace = opts.acousticSpace;
    this.snatchStruggleActive = opts.snatchStruggleActive;
    this.snatchStruggleProgress01 = opts.snatchStruggleProgress01;
    this.snatchStruggleTimeLeftSec = opts.snatchStruggleTimeLeftSec;
    this.econSnap = opts.econSnap;
  }

  setVehicleHudState(opts: {
    inVehicle: boolean;
    hijacking: boolean;
    vehicleHp: number;
    vehicleMaxHp: number;
    vehicleSpeedKmh: number;
    vehiclePrompt: string | null;
  }): void {
    this.inVehicle = opts.inVehicle;
    this.hijacking = opts.hijacking;
    this.vehicleHp = opts.vehicleHp;
    this.vehicleMaxHp = opts.vehicleMaxHp;
    this.vehicleSpeedKmh = opts.vehicleSpeedKmh;
    this.vehiclePrompt = opts.vehiclePrompt;
    this.host.getFpsWeaponView().setInVehicleMode(opts.inVehicle);
    this.weapons.setInVehicleMode(opts.inVehicle);
    if (opts.inVehicle || opts.hijacking) {
      this.lmbHeld = false;
      this.rmbHeld = false;
      this.adsBlend = 0;
    }
  }

  isInVehicle(): boolean {
    return this.inVehicle;
  }

  isHijacking(): boolean {
    return this.hijacking;
  }

  setCollisionAndSpawns(
    collisionWorld: CollisionWorld,
    edgeSpawnPoints: ReadonlyArray<{ x: number; y?: number; z: number }>,
  ): void {
    this.host.collisionWorld = collisionWorld;
    this.host.edgeSpawnPoints = edgeSpawnPoints;
    this.spawnOrder = edgeSpawnPoints.map((_, idx) => idx);
  }

  resetForMapSwitch(): void {
    this.countedDead.clear();
    this.countedDeadShooters.clear();
    this.finaleState = 'none';
    this.aliveShootersThisWave = 0;
    this.snipersSpawned = false;
    this.wave = 0;
    this.waveTotal = 0;
    this.waveSpawned = 0;
    this.aliveThisWave = 0;
    this.isSmoking = false;
    this.adsBlend = 0;
    this.health = MAX_HEALTH;
    this.lastHealth = MAX_HEALTH;
    this.dopamine = START_DOPAMINE;
    this.cigarettes = START_CIGARETTES;
    this.cigInHand = false;
    this.cigBurn01 = 0;
    this.recomputeDopamineModifiers();
    this.inVehicle = false;
    this.hijacking = false;
    this.vehiclePrompt = null;
    this.vehicleSpeedKmh = 0;
    if (this.started) {
      this.phase = 'combat';
      if (this.host.getMapId?.() === 'skyscraper') {
        // Pure climb: no waves — the summit finale is the only fight
        this.wave = 0;
        this.waveTotal = 0;
        this.waveSpawned = 0;
        this.showBanner('БАШНЯ · НАВЕРХ');
      } else if (
        this.host.getMapId?.() === 'warehouse_war' ||
        this.host.getMapId?.() === 'warehouse_horror'
      ) {
        // Multi-floor Warehouse War / Horror director owns spawning & elevator gating
        this.wave = 1;
        this.waveTotal = 0;
        this.waveSpawned = 0;
      } else if (this.host.getMapId?.() !== 'hotel') {
        this.startWave(1);
      } else {
        this.wave = 1;
        this.waveTotal = 0;
        this.waveSpawned = 0;
        if (this.slot !== 7 && this.slot !== 4 && this.slot !== 6) {
          this.selectSlot(7);
        }
      }
    } else {
      this.phase = 'idle';
    }
  }

  getAdsState(): AdsRenderState {
    this._adsRender.adsBlend = this.adsBlend;
    this._adsRender.activeKind =
      this.slot === 5 ? 'sword' : this.slot === 6 ? 'flashlight' : 'gun';
    return this._adsRender;
  }

  getActiveLoadoutId(): ParkourLoadoutId {
    if (this.slot < SHARED_SLOTS.length) {
      return SHARED_SLOTS[this.slot];
    }
    return EXTRA_SLOTS[this.slot - SHARED_SLOTS.length] ?? 'unarmed';
  }

  /** True when player visibly holds a firearm or blade (used for honest-LOS Hotel witness & concierge alarm). */
  isWeaponDrawn(): boolean {
    if (this.hotelHandsBusy || this.inVehicle || this.hijacking) return false;
    return this.slot >= 0 && this.slot <= 5;
  }

  getSmokeRenderState(): SmokeRenderState {
    return this._smokeRender;
  }

  isFlashlightOn(): boolean {
    return this.slot === 6 && this.weapons.getState().flashlightOn;
  }

  setParkourState(state: Readonly<ParkourAnimState>) {
    this.weapons.setParkourState(state);
  }

  /** Mount the player's starting weapon & kit hands inside the live room before wave 1 begins. */
  prepareInRoom() {
    if (this.prepared) return;
    this.prepared = true;
    const view = this.host.getFpsWeaponView();
    view.hooks.onEnterOnFoot(this.host.getPlayerPosition(), 0);
    if (this.host.getMapId?.() === 'hotel') {
      // Section 7: THE HOTEL uses a 3-slot loadout (1 = Hands, 2 = Pistol, 3 = Flashlight), starting on Hands (slot 7).
      this.slot = 7;
      view.holsterImmediate();
      this.weapons.equip('unarmed');
    } else {
      this.slot = 0;
      view.selectWeapon('service_carbine');
      if (!view.isDrawn()) view.toggleDraw();
      this.weapons.holster();
    }
  }

  begin() {
    if (this.started) return;
    this.prepareInRoom();
    this.started = true;
    this.lastActionAt = this.elapsed;
    this.health = MAX_HEALTH;
    this.lastHealth = MAX_HEALTH;
    this.timeSinceDamageSec = 999;
    this.lowHealthQuipped = false;
    this.dopamine = START_DOPAMINE;
    this.cigarettes = START_CIGARETTES;
    this.cigInHand = false;
    this.cigBurn01 = 0;
    this.recomputeDopamineModifiers();
    if (this.host.getMapId?.() === 'hotel') {
      this.phase = 'combat';
      this.wave = 1;
      this.waveTotal = 0;
      this.waveSpawned = 0;
      this.showBanner('ГОСТИНИЦА · ЭТАЖ 1');
    } else if (this.host.getMapId?.() === 'skyscraper') {
      this.phase = 'combat';
      this.wave = 0;
      this.waveTotal = 0;
      this.waveSpawned = 0;
      this.finaleState = 'none';
      this.showBanner('БАШНЯ · НАВЕРХ');
    } else if (
      this.host.getMapId?.() === 'warehouse_war' ||
      this.host.getMapId?.() === 'warehouse_horror'
    ) {
      this.phase = 'combat';
      this.wave = 1;
      this.waveTotal = 0;
      this.waveSpawned = 0;
    } else {
      this.startWave(1);
    }
  }

  isStarted(): boolean {
    return this.started;
  }

  selectSlot(n: number) {
    if (this.inVehicle || this.hijacking) return;
    if (this.host.getMapId?.() === 'hotel') {
      if (n !== 7 && n !== 4 && n !== 6) return;
    }
    if (n === this.slot || n < 0 || n >= SLOT_COUNT) return;
    const prevKitId = SLOT_KIT_WEAPON_IDS[this.slot] ?? 'retroSmg';
    const nextKitId = SLOT_KIT_WEAPON_IDS[n] ?? 'retroSmg';
    this.slot = n;
    this.lastActionAt = this.elapsed;

    // Emit authentic kit weapon-handling audio through src/fps/fpsAudio.ts
    this.host.onKitSoundEvent?.({
      event: 'weapon_lower',
      weaponId: prevKitId,
      source: 'kbm',
      intensity: 0.55,
    });
    this.host.onKitSoundEvent?.({
      event: 'weapon_switch',
      weaponId: nextKitId,
      source: 'kbm',
      intensity: 0.85,
    });
    this.host.onKitSoundEvent?.({
      event: 'weapon_raise',
      weaponId: nextKitId,
      source: 'kbm',
      intensity: 0.75,
    });

    const view = this.host.getFpsWeaponView();
    if (n < SHARED_SLOTS.length) {
      this.weapons.holster();
      view.selectWeapon(SHARED_SLOTS[n]);
      if (!view.isDrawn()) view.toggleDraw();
      this.quips.tryPlay('weapon_switch');
    } else {
      view.holsterImmediate();
      this.weapons.equip(EXTRA_SLOTS[n - SHARED_SLOTS.length]);
    }
  }

  cycleSlot(dir: 1 | -1) {
    if (this.host.getMapId?.() === 'hotel') {
      const hotelSlots = [7, 4, 6];
      const idx = hotelSlots.indexOf(this.slot);
      const nextIdx = idx < 0 ? 0 : (idx + dir + hotelSlots.length) % hotelSlots.length;
      this.selectSlot(hotelSlots[nextIdx]);
      return;
    }
    this.selectSlot((this.slot + dir + SLOT_COUNT) % SLOT_COUNT);
  }

  applyPlayerDamage(amount: number) {
    if (!this.started || this.phase === 'gameover' || amount <= 0) return;
    this.health = Math.max(0, this.health - amount);
    this.timeSinceDamageSec = 0;
    this.lastActionAt = this.elapsed;
    this.host.onDamageTaken?.(amount, this.health);
  }

  /** 1M Walker Mauling damage: lethal-looking punishment that floors at a critical sliver and never kills. */
  applyPlayerDamageWithFloor(amount: number, floorHp = 9): number {
    if (!this.started || this.phase === 'gameover' || amount <= 0) return this.health;
    const prev = this.health;
    if (prev > floorHp) {
      this.health = Math.max(floorHp, prev - amount);
    }
    this.timeSinceDamageSec = 0;
    this.lastActionAt = this.elapsed;
    this.host.onDamageTaken?.(Math.max(0, prev - this.health), this.health);
    return this.health;
  }

  getPlayerHealth(): number {
    return this.health;
  }

  isGameOver(): boolean {
    return this.phase === 'gameover';
  }

  private registerKill() {
    const now = performance.now();
    if (now > this.streakWindowEnd) this.killStreak = 0;
    this.killStreak++;
    this.streakWindowEnd = now + 6000;
    this.lastActionAt = this.elapsed;
    // Never trigger on single kills — only streak >= 3 (still gated by 2–3 min silence law)
    if (this.killStreak >= 3) {
      this.quips.tryPlay('kill_streak');
    }
  }

  private spawnNextEdgeZombie(): boolean {
    if (this.waveSpawned >= this.waveTotal) return false;
    const zombies = this.host.getZombies();
    const playerPos = this.host.getPlayerPosition();
    const isCity = this.host.getMapId?.() === 'cityscape';
    const ugPts = isCity ? this.host.getUndergroundSpawnPoints?.() : null;
    const useUg = Boolean(ugPts && ugPts.length > 0 && (playerPos.y < -1.5 || this.waveSpawned % 4 === 3));
    const pts = useUg && ugPts ? ugPts : this.host.edgeSpawnPoints;
    if (pts.length === 0) return false;

    let slotIdx = (this.waveSpawned + this.wave * 3) % pts.length;
    if (!useUg && this.spawnOrder.length === pts.length) {
      this.spawnOrder.sort((ia, ib) => {
        const a = pts[ia];
        const b = pts[ib];
        const da = (a.x - playerPos.x) ** 2 + (a.z - playerPos.z) ** 2;
        const db = (b.x - playerPos.x) ** 2 + (b.z - playerPos.z) ** 2;
        return db - da;
      });
      const usablePoolSize = Math.max(1, Math.floor(pts.length * 0.72));
      slotIdx = this.spawnOrder[(this.waveSpawned + this.wave * 3) % usablePoolSize];
    }

    const basePt = pts[slotIdx];
    const spawnY = basePt.y ?? 0;
    const idx = this.waveSpawned;
    const jx = (((idx * 37 + this.wave * 13) % 7) - 3) * 0.24;
    const jz = (((idx * 23 + this.wave * 19) % 7) - 3) * 0.24;

    const valid = isCity
      ? {
          ...this.host.collisionWorld.resolveCircleAtY(basePt.x + jx, spawnY, basePt.z + jz, 0.5),
          y: spawnY,
        }
      : validateRoomSpawn(basePt.x + jx, basePt.z + jz, this.host.collisionWorld);
    const facingYaw = Math.atan2(playerPos.x - valid.x, playerPos.z - valid.z);
    const isSprinter = ((idx * 7 + this.wave) % 20) / 20 < this.waveSprinterFrac;

    const ag = zombies.spawnAgentAt(valid.x, valid.z, {
      y: valid.y,
      hp: this.waveHp,
      isSprinter,
      detectRadius: 90,
      alerted: true,
      facingYaw,
    });
    if (ag) {
      this.waveSpawned++;
      this.timeSinceLastSpawn = 0;
      return true;
    }
    return false;
  }

  private startWave(n: number) {
    if (this.host.getMapId?.() === 'warehouse') {
      this.startShooterWave(n);
      return;
    }
    this.wave = n;
    this.phase = 'combat';
    this.waveTotal = WAVE_BASE + WAVE_STEP * (n - 1);
    this.waveSpawned = 0;
    this.waveHp = Math.round(80 * (1 + 0.12 * (n - 1)));
    this.waveSprinterFrac = Math.min(0.45, 0.12 + 0.06 * (n - 1));
    this.spawnCooldown = 0.75;
    this.timeSinceLastSpawn = 0;

    const isCity = this.host.getMapId?.() === 'cityscape';
    const zombies = this.host.getZombies();
    const playerPos = this.host.getPlayerPosition();
    const fwd = this.host.getPlayerForwardXZ(this._fwdScratch);

    const proofBaseY = isCity ? Math.round(playerPos.y * 10) / 10 : 0;
    const proofPos = isCity
      ? {
          ...this.host.collisionWorld.resolveCircleAtY(
            playerPos.x + fwd.x * 7.0,
            proofBaseY,
            playerPos.z + fwd.z * 7.0,
            0.5,
          ),
          y: proofBaseY < -2 ? -5.2 : 0,
        }
      : validateRoomSpawn(
          playerPos.x + fwd.x * 6.0,
          playerPos.z + fwd.z * 6.0,
          this.host.collisionWorld,
        );
    const proofYaw = Math.atan2(playerPos.x - proofPos.x, playerPos.z - proofPos.z);
    const proofAgent = zombies.spawnAgentAt(proofPos.x, proofPos.z, {
      y: proofPos.y,
      hp: this.waveHp,
      isSprinter: false,
      detectRadius: 90,
      alerted: true,
      facingYaw: proofYaw,
    });
    if (proofAgent) {
      this.waveSpawned++;
    }

    const openingBatch = Math.min(this.waveTotal - this.waveSpawned, 6);
    for (let i = 0; i < openingBatch; i++) {
      this.spawnNextEdgeZombie();
    }

    const shooters = this.host.getEnemyShooters?.();
    if (shooters) {
      const citySpawns = isCity ? this.host.getCityscapeSpawns?.() : null;
      if (citySpawns) {
        // Spawn Cityscape ground shooters & underground shooter nest
        for (const sp of citySpawns.shooters) {
          const valid = this.host.collisionWorld.resolveCircleAtY(sp.x, sp.y, sp.z, 0.45);
          shooters.spawnShooterAt(valid.x, valid.z, {
            y: sp.y,
            hp: Math.round(80 * (1 + 0.1 * (n - 1))),
            weaponId: sp.faction === 'rival' ? 'full_auto_carbine' : 'service_carbine',
            facingYaw: Math.atan2(playerPos.x - valid.x, playerPos.z - valid.z),
            role: sp.faction === 'rival' ? 'ground' : 'guard',
            faction: sp.faction,
          });
        }
        // Spawn persistent Rooftop Snipers once if none remain
        if (!this.snipersSpawned || shooters.getAliveCount('sniper') === 0) {
          this.snipersSpawned = true;
          for (const sn of citySpawns.snipers) {
            shooters.spawnShooterAt(sn.x, sn.z, {
              y: sn.y,
              hp: 95,
              weaponId: 'service_carbine',
              facingYaw: sn.yaw,
              role: 'sniper',
              faction: 'rival',
            });
          }
        }
      } else {
        const shooterCount = Math.min(4, 1 + Math.floor(n / 2));
        const pts = this.host.edgeSpawnPoints;
        for (let s = 0; s < shooterCount && pts.length > 0; s++) {
          const pt = pts[(s * 5 + n * 2 + 3) % pts.length];
          const valid = validateRoomSpawn(pt.x, pt.z, this.host.collisionWorld);
          const yaw = Math.atan2(playerPos.x - valid.x, playerPos.z - valid.z);
          shooters.spawnShooterAt(valid.x, valid.z, {
            hp: Math.round(75 * (1 + 0.1 * (n - 1))),
            weaponId: (s + n) % 2 === 0 ? 'service_carbine' : 'full_auto_carbine',
            facingYaw: yaw,
            role: 'ground',
            faction: 'rival',
          });
        }
      }
      this.aliveShootersThisWave = shooters.getAliveCount();
    } else {
      this.aliveShootersThisWave = 0;
    }

    this.aliveThisWave = this.waveSpawned;
    this.showBanner(`ВОЛНА ${n}`);
    this.quips.tryPlay('wave_start');
  }

  // ============ WAREHOUSE: SHOOTER-ONLY WAVES (no zombies, no police) ============
  private startShooterWave(n: number) {
    this.wave = n;
    this.phase = 'combat';
    this.waveTotal = Math.min(6 + 3 * (n - 1), 24);
    this.waveSpawned = 0;
    this.spawnCooldown = 0.5;
    this.timeSinceLastSpawn = 0;
    const opening = Math.min(5, this.waveTotal);
    for (let i = 0; i < opening; i++) {
      this.spawnNextWarehouseShooter();
    }
    const shooters = this.host.getEnemyShooters?.();
    this.aliveShootersThisWave = shooters ? shooters.getAliveCount() : 0;
    this.aliveThisWave = 0;
    this.showBanner(`ВОЛНА ${n}`);
    this.quips.tryPlay('wave_start');
  }

  private spawnNextWarehouseShooter(): boolean {
    if (this.waveSpawned >= this.waveTotal) return false;
    const shooters = this.host.getEnemyShooters?.();
    const spawns = this.host.getShooterWaveSpawns?.();
    if (!shooters || !spawns || spawns.length === 0) return false;
    const playerPos = this.host.getPlayerPosition();
    // Far-from-player preference: scan a few candidates, keep the farthest
    let best: { x: number; y: number; z: number; perch: boolean } | null = null;
    let bestD = -1;
    for (let k = 0; k < 5; k++) {
      const cand = spawns[(this.waveSpawned * 3 + k * 2 + this.wave) % spawns.length];
      const d = Math.hypot(cand.x - playerPos.x, cand.z - playerPos.z);
      if (d > bestD) {
        bestD = d;
        best = cand;
      }
    }
    if (!best) return false;
    // Too close — retry next tick, UNLESS the field is empty (never soft-lock)
    if (bestD < 9 && shooters.getAliveCount() > 0) return false;
    // Role mix: ~1 in 5 knife rushers (slightly more on later waves),
    // holders take perches, flankers + standard gunmen are the bulk.
    const idx = this.waveSpawned;
    const rusherEvery = Math.max(4, 6 - Math.floor(this.wave / 3));
    let behavior: 'standard' | 'holder' | 'flanker' | 'rusher';
    if (idx % rusherEvery === rusherEvery - 1) behavior = 'rusher';
    else if (best.perch || idx % 5 === 0) behavior = 'holder';
    else if (idx % 5 === 1 || idx % 5 === 3) behavior = 'flanker';
    else behavior = 'standard';
    const valid = this.host.collisionWorld.resolveCircleAtY(best.x, best.y, best.z, 0.45);
    const agent = shooters.spawnShooterAt(valid.x, valid.z, {
      y: best.y,
      hp: behavior === 'rusher' ? 70 : Math.round(85 * (1 + 0.08 * (this.wave - 1))),
      weaponId: idx % 2 === 0 ? 'service_carbine' : 'full_auto_carbine',
      facingYaw: Math.atan2(playerPos.x - valid.x, playerPos.z - valid.z),
      role: 'ground',
      faction: idx % 3 === 0 ? 'voronov' : idx % 3 === 1 ? 'korsakov' : 'rival',
      behavior,
      skilled: true,
    });
    if (!agent) return false;
    this.waveSpawned++;
    return true;
  }

  /** ROOF / SUMMIT FINALE: one big skilled wave at the top of the map. */
  private startFinale(
    spawns: ReadonlyArray<{ x: number; y: number; z: number; perch: boolean }>,
    isTower: boolean,
  ) {
    const shooters = this.host.getEnemyShooters?.();
    if (!shooters || spawns.length === 0) {
      this.finaleState = 'done';
      return;
    }
    const playerPos = this.host.getPlayerPosition();
    const count = Math.min(spawns.length + 4, isTower ? 11 : 12);
    for (let i = 0; i < count; i++) {
      const sp = spawns[i % spawns.length];
      let behavior: 'standard' | 'holder' | 'flanker' | 'rusher';
      if (i % 5 === 4) behavior = 'rusher';
      else if (i % 5 === 0) behavior = 'holder';
      else if (i % 5 === 1 || i % 5 === 3) behavior = 'flanker';
      else behavior = 'standard';
      const dupOffset = i >= spawns.length ? (i - spawns.length + 1) * 1.4 : 0;
      const valid = this.host.collisionWorld.resolveCircleAtY(sp.x + dupOffset, sp.y, sp.z, 0.45);
      shooters.spawnShooterAt(valid.x, valid.z, {
        y: sp.y,
        hp: behavior === 'rusher' ? 70 : 95,
        weaponId: i % 2 === 0 ? 'full_auto_carbine' : 'service_carbine',
        facingYaw: Math.atan2(playerPos.x - valid.x, playerPos.z - valid.z),
        role: 'ground',
        faction: i % 3 === 0 ? 'korsakov' : 'rival',
        behavior,
        skilled: true,
      });
    }
    this.finaleState = 'active';
    this.showBanner(isTower ? 'ФИНАЛ · ВЕРШИНА' : 'ФИНАЛ · КРЫША');
    this.quips.tryPlay('wave_start');
  }

  private showBanner(text: string) {
    this.bannerText = text;
    this.bannerUntil = performance.now() + 2600;
  }

  private updateSmokingAndDopamine(dt: number, canFight: boolean) {
    // Passive dopamine decay during active play
    if (this.phase === 'combat') {
      this.dopamine = Math.max(0, this.dopamine - DOPAMINE_DECAY_PER_SEC * dt);
    } else if (this.phase === 'breather') {
      this.dopamine = Math.max(0, this.dopamine - DOPAMINE_DECAY_PER_SEC * 0.45 * dt);
    }

    const packLeft = this.cigarettes > 0 ? ((this.cigarettes - 1) % CIGARETTES_PER_PACK) + 1 : 0;
    const held = this.keyTSmokeHeld || this.padRbSmokeHeld;

    let liftTarget = 0;
    let lighting = 0;
    let toss01 = 0;
    let swapDip = 0;

    if (this.isSmoking && canFight && !this.inVehicle && !this.hijacking) {
      this.smokeTimer += dt;

      switch (this.smokeStage) {
        case 'light': {
          // Release mid-light stows immediately back to last weapon (no toss).
          if (!held) {
            this.isSmoking = false;
            this.smokeTimer = 0;
            this.smokeReleaseTimer = 0;
            break;
          }
          // Raise + light: lift climbs partway, the lighter flares.
          liftTarget = 0.55;
          lighting = Math.sin(THREE.MathUtils.clamp(this.smokeTimer / CIG_LIGHT_SEC, 0, 1) * Math.PI);
          if (this.smokeTimer >= CIG_LIGHT_SEC) {
            this.smokeStage = 'draw';
            this.smokeTimer = 0;
            this.smokeReleaseTimer = 0;
          }
          break;
        }
        case 'draw': {
          if (!held) {
            // STOW LAW: releasing RB/T mid-cigarette stows it immediately,
            // returns hands to last weapon, remembers cigBurn01, never tosses.
            this.isSmoking = false;
            this.smokeStage = 'light';
            this.smokeTimer = 0;
            this.smokeReleaseTimer = 0;
            if (this.cigBurn01 > 0.12) this.ashTapTimer = 0.28;
            break;
          }
          liftTarget = 1;
          const liftNow = this.smokeLiftBlend;
          this.smokeDrawSec += dt;
          this.cigBurn01 = Math.min(1, this.cigBurn01 + dt / CIG_DRAW_BURN_SEC);
          if (!this.smokePuffApplied && this.cigBurn01 > 0.02) {
            // First real draw on this cigarette: dopamine lands.
            this.smokePuffApplied = true;
            this.dopamine = Math.min(100, this.dopamine + DOPAMINE_CIG_GAIN);
            this.host.onKitSoundEvent?.({
              event: 'weapon_lower',
              weaponId: SLOT_KIT_WEAPON_IDS[this.slot] ?? 'unarmed',
              source: 'kbm',
              intensity: 0.35,
            });
          }
          // SMOKE HEAL: in proportion to the draw — 4.5 HP per draw-second
          // at full lift ≈ 45 HP across one full cigarette.
          if (liftNow > 0 && this.health > 0 && this.health < MAX_HEALTH) {
            this.health = Math.min(MAX_HEALTH, this.health + SMOKE_HEAL_PER_DRAW_SEC * liftNow * dt);
            this.lastHealth = this.health;
            if (this.health >= 50) this.lowHealthQuipped = false;
          }
          if (this.cigBurn01 >= 1) {
            // Burned to the filter: quick fast toss of the butt.
            this.smokeStage = 'toss';
            this.smokeTimer = 0;
            this.cigInHand = false;
          }
          break;
        }
        case 'rest': {
          if (held) {
            this.smokeStage = 'draw';
            this.smokeTimer = 0;
          } else {
            this.isSmoking = false;
            this.smokeStage = 'light';
            this.smokeTimer = 0;
          }
          break;
        }
        case 'toss': {
          liftTarget = 0;
          toss01 = THREE.MathUtils.clamp(this.smokeTimer / CIG_TOSS_SEC, 0, 1);
          if (this.smokeTimer >= CIG_TOSS_SEC) {
            this.smokeTimer = 0;
            if (held && this.cigarettes > 0) {
              this.smokeStage = 'swap';
            } else {
              this.isSmoking = false;
              this.smokeStage = 'light';
            }
          }
          break;
        }
        case 'swap': {
          // Dip to the pack; at the bottom a fresh cigarette is taken and
          // the burn resets — chain-smoking while the input stays held.
          if (!held) {
            this.isSmoking = false;
            this.smokeStage = 'light';
            this.smokeTimer = 0;
            break;
          }
          liftTarget = 0;
          const u = THREE.MathUtils.clamp(this.smokeTimer / CIG_SWAP_SEC, 0, 1);
          swapDip = Math.sin(u * Math.PI);
          if (u >= 0.5 && !this.cigInHand) {
            this.cigInHand = true;
            this.cigarettes = Math.max(0, this.cigarettes - 1);
            this.cigBurn01 = 0;
            this.smokeDrawSec = 0;
            this.smokePuffApplied = false;
          }
          if (this.smokeTimer >= CIG_SWAP_SEC) {
            this.smokeStage = 'draw';
            this.smokeTimer = 0;
            this.smokeReleaseTimer = 0;
          }
          break;
        }
      }

    } else if (this.isSmoking) {
      // Session cut by context (vehicle, phase change): end it; the blends
      // below still fade the hand out instead of snapping.
      this.isSmoking = false;
    }

    // Damped presentation blends (the rig poses off these, never off the raw
    // stage) — they also carry the exit fade after a session ends.
    const aRate = !this.isSmoking
      ? 13.0
      : this.smokeStage === 'toss' && this.smokeTimer > CIG_TOSS_SEC * 0.45
        ? 5.5
        : 9.0;
    this.smokeActiveBlend = THREE.MathUtils.damp(this.smokeActiveBlend, this.isSmoking ? 1 : 0, aRate, dt);
    this.smokeLiftBlend = THREE.MathUtils.damp(this.smokeLiftBlend, this.isSmoking ? liftTarget : 0, 10.0, dt);
    if (this.smokeActiveBlend < 0.004 && !this.isSmoking) this.smokeActiveBlend = 0;
    if (this.ashTapTimer > 0) this.ashTapTimer = Math.max(0, this.ashTapTimer - dt);
    const ashTap = this.ashTapTimer > 0 ? Math.sin((this.ashTapTimer / 0.38) * Math.PI) : 0;

    this.smokeLower01 = this.smokeActiveBlend;
    const R = this._smokeRender;
    R.active01 = this.smokeActiveBlend;
    R.smokeLift01 = this.smokeLiftBlend;
    R.isLighting01 = this.isSmoking ? lighting : 0;
    R.ashTap01 = ashTap;
    R.puffsLeft = Math.max(1, packLeft);
    R.maxPuffs = CIGARETTES_PER_PACK;
    R.cigBurn01 = this.cigBurn01;
    R.swapDip01 = this.isSmoking ? swapDip : 0;
    R.toss01 = this.isSmoking ? toss01 : 0;

    this.recomputeDopamineModifiers();
  }

  update(dt: number) {
    if (this.disposed) return;

    // Poll first connected gamepad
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

    if (!this.started) {
      // Allow gamepad A (button 0) or Start (button 9) to start fighting straight from the room title
      const startDown = pad
        ? (pad.buttons[0]?.pressed ?? false) || (pad.buttons[9]?.pressed ?? false)
        : false;
      if (startDown && !this.padStartFightWas) {
        demoAlbum.start();
        this.begin();
      }
      this.padStartFightWas = startDown;
      return;
    }

    this.elapsed += dt;

    const canFight = this.phase === 'combat' || this.phase === 'breather';
    const pointerLocked = this.host.isPointerLocked();

    if (pad) {
      // Retry orchestral music unlock on first gamepad press for pad-only sessions
      if (!this.padAnyAudioUnlocked) {
        for (let b = 0; b < pad.buttons.length; b++) {
          if (pad.buttons[b]?.pressed) {
            this.padAnyAudioUnlocked = true;
            demoAlbum.start();
            break;
          }
        }
      }

      if (!this.inVehicle && !this.hijacking) {
        // D-pad left (14) / right (15) switches weapons
        const dpadDir = (pad.buttons[15]?.pressed ? 1 : 0) - (pad.buttons[14]?.pressed ? 1 : 0);
        const cycleDown = dpadDir !== 0;
        if (cycleDown && !this.padCycleWas && canFight) {
          this.cycleSlot(dpadDir as 1 | -1);
        }
        this.padCycleWas = cycleDown;

        // Y (button 3) swaps weapon forward on foot (unless near a vehicle prompt)
        const yDown = pad.buttons[3]?.pressed ?? false;
        if (yDown && !this.padYWas && canFight && !this.vehiclePrompt) {
          this.cycleSlot(1);
        }
        this.padYWas = yDown;

        // RB (button 5) smokes continuously while held (NEVER reloads!) —
        // Pressing LB + RB simultaneously toggles cover and MUST NOT smoke!
        const lbDown = pad.buttons[4]?.pressed ?? false;
        const rbDown = pad.buttons[5]?.pressed ?? false;
        this.padRbSmokeHeld = rbDown && !lbDown && canFight;
        if (lbDown) {
          this.padRbSmokeDelayTimer = -1;
        } else if (rbDown && !this.padRbWas && canFight) {
          if (this.host.isCoverContext?.()) {
            // Brief chord grace window when near cover so simultaneous LB+RB never sparks a cig
            this.padRbSmokeDelayTimer = 0.11;
          } else {
            this.tryStartSmoke();
          }
        }
        if (this.padRbSmokeDelayTimer >= 0) {
          this.padRbSmokeDelayTimer -= dt;
          if (this.padRbSmokeDelayTimer <= 0) {
            this.padRbSmokeDelayTimer = -1;
            if (!lbDown && rbDown && canFight) {
              this.tryStartSmoke();
            }
          }
        }
        this.padRbWas = rbDown;
      } else {
        this.padCycleWas = false;
        this.padYWas = pad.buttons[3]?.pressed ?? false;
        this.padRbWas = false;
        this.padRbSmokeHeld = false;
        this.padRbSmokeDelayTimer = -1;
      }

      // Gamepad gameover input (A/dpad/stick) is owned by THE BEGINNING GATE in DemoOverlay.
    } else {
      this.padCycleWas = false;
      this.padYWas = false;
      this.padRbWas = false;
      this.padRbSmokeHeld = false;
    }

    // Update radio HUD fade-out & [G] sniff left-hand animation
    if (this.radioHudTimer > 0) {
      this.radioHudTimer = Math.max(0, this.radioHudTimer - dt);
      this.radioHudAlpha = THREE.MathUtils.clamp(this.radioHudTimer / 1.1, 0, 1);
    } else {
      this.radioHudAlpha = 0;
    }

    if (this.sniffActive) {
      this.sniffTimer += dt;
      const u = THREE.MathUtils.clamp(this.sniffTimer / 1.05, 0, 1);
      this.setVehicleAnimState({ mode: 'sniff', progress01: u });
      if (u >= 1) {
        this.sniffActive = false;
        this.sniffTimer = 0;
        this.setVehicleAnimState({ mode: 'none', progress01: 0 });
      }
    }

    // Gradual health regeneration: 5.0s clean no-damage delay, then steady 7.5 HP/sec recovery (not too fast)
    if (canFight && this.health > 0 && this.health < MAX_HEALTH) {
      this.timeSinceDamageSec += dt;
      if (this.timeSinceDamageSec >= 5.0) {
        this.health = Math.min(MAX_HEALTH, this.health + 7.5 * dt);
        this.lastHealth = this.health;
        if (this.health >= 50) {
          this.lowHealthQuipped = false;
        }
      }
    }

    // Smooth attack & gentle downward drip/fade for close/moderate-range camera blood splatter
    if (this.bloodSplatterTarget > 0.002 || this.bloodSplatterAlpha > 0.002) {
      this.bloodSplatterTarget = Math.max(0, this.bloodSplatterTarget - dt * 0.24);
      const rate = this.bloodSplatterTarget > this.bloodSplatterAlpha ? 15.0 : 2.4;
      this.bloodSplatterAlpha = THREE.MathUtils.damp(
        this.bloodSplatterAlpha,
        this.bloodSplatterTarget,
        rate,
        dt,
      );
      if (this.bloodSplatterAlpha > 0.01) {
        this.bloodSplatterDrip01 = Math.min(1, this.bloodSplatterDrip01 + dt * 0.22);
      } else {
        this.bloodSplatterAlpha = 0;
        this.bloodSplatterDrip01 = 0;
      }
    }

    // Update smoking & dopamine before weapons so damageMultiplier & smokeLower apply immediately
    this.updateSmokingAndDopamine(dt, canFight);

    const view = this.host.getFpsWeaponView();
    const ltDown = pad ? (pad.buttons[6]?.value ?? 0) > 0.35 : false;
    const rtDown = pad ? (pad.buttons[7]?.value ?? 0) > 0.35 : false;
    // ONLY X (button 2) reloads — RB (button 5) is reserved exclusively for smoking
    const padReloadDown =
      !this.suppressPadReload && !this.inVehicle && !this.hijacking && pad
        ? (pad.buttons[2]?.pressed ?? false)
        : false;

    // Strictly one weapon on screen at a time
    if (this.weapons.isEquipped && view.isDrawn()) {
      view.holsterImmediate();
    }

    // Apply dopamine damage scaling + smoking/work/body-carry lower pose to both weapon layers
    const effectiveLower = Math.max(this.smokeLower01, this.hotelHandsBusy ? 1.0 : 0.0);
    view.setDamageMultiplier(this._dopamineMods.damageMultiplier);
    view.setSmokingLower(effectiveLower);
    this.weapons.setDamageMultiplier(this._dopamineMods.damageMultiplier);
    this.weapons.setSmokingLower(effectiveLower);
    this.weapons.setForceHidden(this.hotelHandsBusy);

    // ADS (LT on gamepad / RMB on mouse) with exact PlayerKit damping (16.5 in, 13.0 out)
    const ammoBefore = view.getAmmoState();
    const extraBefore = this.weapons.getState();
    const isReloading =
      this.slot < SHARED_SLOTS.length ? ammoBefore.reloading : extraBefore.reloading;
    const wantsAds =
      canFight &&
      !this.inVehicle &&
      !this.hijacking &&
      !this.hotelHandsBusy &&
      this.slot !== 7 &&
      ((this.rmbHeld && pointerLocked) || ltDown) &&
      !isReloading &&
      !this.isSmoking &&
      !extraBefore.swinging;
    if (wantsAds !== this.prevWantsAds) {
      this.prevWantsAds = wantsAds;
      this.host.onKitSoundEvent?.({
        event: wantsAds ? 'ads_in' : 'ads_out',
        weaponId: SLOT_KIT_WEAPON_IDS[this.slot] ?? 'retroSmg',
        source: ltDown ? 'gamepad' : 'kbm',
        intensity: 0.55,
      });
    }
    const adsRate = wantsAds ? 16.5 : 13.0;
    const adsAlpha = 1 - Math.exp(-adsRate * dt);
    this.adsBlend = THREE.MathUtils.lerp(this.adsBlend, wantsAds ? 1 : 0, adsAlpha);
    if (this.adsBlend < 0.001 && !wantsAds) this.adsBlend = 0;
    if (this.adsBlend > 0.999 && wantsAds) this.adsBlend = 1;

    view.setAdsBlend(this.adsBlend);
    this.weapons.setAdsBlend(this.adsBlend);

    // Shared weapon firing & reload (slots 0..2)
    if (
      canFight &&
      !this.isSmoking &&
      !this.inVehicle &&
      !this.hijacking &&
      !this.hotelHandsBusy &&
      this.slot < SHARED_SLOTS.length
    ) {
      const fireHeld = (this.lmbHeld && pointerLocked) || rtDown;
      if (fireHeld) {
        if (view.triggerFire()) {
          this.lastActionAt = this.elapsed;
        }
      }
      if (padReloadDown && !this.padReloadWas) {
        view.triggerReload();
      }
    }
    this.padReloadWas = padReloadDown;

    // Extra weapon layer (slots 3..7: vx9, pistol, sword, flashlight, unarmed)
    const allowExtraInput =
      canFight &&
      !this.isSmoking &&
      !this.inVehicle &&
      !this.hijacking &&
      !this.hotelHandsBusy &&
      (pointerLocked || pad !== null);
    this.weapons.setEnabled(allowExtraInput);
    this.weapons.update(dt, this.elapsed, this.host.getWalkSpeedKmh());

    // Shared reload quip trigger (reload_start audio is already emitted directly by fpsWeaponView)
    const ammo = view.getAmmoState();
    if (ammo.reloading && !this.prevSharedReloading && this.slot < SHARED_SLOTS.length) {
      this.quips.tryPlay('reload');
    }
    this.prevSharedReloading = ammo.reloading;

    // Health-driven quips (strictly gated by 2–3 min silence law)
    if (this.health < this.lastHealth - 4 && this.phase === 'combat') {
      this.quips.tryPlay('damage');
    }
    if (this.health <= 30 && this.health > 0 && !this.lowHealthQuipped && this.phase === 'combat') {
      this.lowHealthQuipped = true;
      this.quips.tryPlay('low_health');
    }
    if (this.health > 45) this.lowHealthQuipped = false;
    this.lastHealth = this.health;

    // Idle trigger (strictly gated by 2–3 min silence law)
    if (this.phase === 'combat' && this.elapsed - this.lastActionAt > 25) {
      if (this.quips.tryPlay('idle')) {
        this.lastActionAt = this.elapsed;
      }
    }

    // Count remaining zombies, enemy shooters & random green cigarette pack drops on kill
    // BOUNDED ACCUMULATION FIX (15-min soak): prune obsolete dead IDs once pruned from agent arrays
    const zombies = this.host.getZombies();
    const pickups = this.host.getCigarettePickups?.();
    let alive = 0;
    let minLiveOrCorpseZombieId = Number.POSITIVE_INFINITY;
    for (let i = 0; i < zombies.agents.length; i++) {
      const ag = zombies.agents[i];
      if (ag.id < minLiveOrCorpseZombieId) minLiveOrCorpseZombieId = ag.id;
      if (ag.districtId !== 'DEMO') continue;
      if (ag.alive && !ag.dying) {
        alive++;
      } else if (!ag.alive && !this.countedDead.has(ag.id)) {
        this.countedDead.add(ag.id);
        pickups?.maybeDropAt(ag.x, ag.z, false, ag.y);
        if (this.phase === 'combat') this.registerKill();
      }
    }
    if (this.countedDead.size > 48) {
      for (const id of this.countedDead) {
        if (id < minLiveOrCorpseZombieId || this.countedDead.size > 64) {
          this.countedDead.delete(id);
        }
      }
    }

    const shooters = this.host.getEnemyShooters?.();
    let aliveShooters = 0;
    let minShooterId = Number.POSITIVE_INFINITY;
    if (shooters) {
      for (let i = 0; i < shooters.agents.length; i++) {
        const sh = shooters.agents[i];
        if (sh.id < minShooterId) minShooterId = sh.id;
        if (sh.alive && !sh.dying && sh.concedePhase === 'none') {
          aliveShooters++;
        } else if (!sh.alive && !this.countedDeadShooters.has(sh.id)) {
          this.countedDeadShooters.add(sh.id);
          pickups?.maybeDropAt(sh.x, sh.z, false, sh.y);
          if (this.phase === 'combat') this.registerKill();
        }
      }
    }
    if (this.countedDeadShooters.size > 48) {
      for (const id of this.countedDeadShooters) {
        if (id < minShooterId || this.countedDeadShooters.size > 64) {
          this.countedDeadShooters.delete(id);
        }
      }
    }
    this.aliveShootersThisWave = aliveShooters;

    const isHotel = this.host.getMapId?.() === 'hotel';
    const isWarehouse = this.host.getMapId?.() === 'warehouse';
    const curMapId = this.host.getMapId?.();
    const isWarehouseWar = curMapId === 'warehouse_war' || curMapId === 'warehouse_horror';
    const isTower = this.host.getMapId?.() === 'skyscraper';
    if (this.phase === 'combat') {
      this.aliveThisWave = alive;
      // FINALE trigger: reaching the warehouse roof / skyscraper summit
      if ((isWarehouse || isTower) && this.finaleState === 'none') {
        const fs = this.host.getFinaleState?.();
        if (fs && fs.ready && fs.spawns.length > 0) {
          this.startFinale(fs.spawns, isTower);
        }
      }
      if (this.finaleState === 'active' && (isWarehouse || isTower)) {
        if (aliveShooters === 0) {
          this.finaleState = 'done';
          this.showBanner(isTower ? 'ВЕРШИНА ЗАЧИЩЕНА' : 'КРЫША ЗАЧИЩЕНА');
          this.quips.tryPlay('wave_clear');
          if (isWarehouse) {
            this.phase = 'breather';
            this.breatherT = WAREHOUSE_BREATHER_SEC;
          }
        }
      } else if (isWarehouse) {
        // Shooter-only streaming (fast cadence — skill sets the pace)
        const unspawned = Math.max(0, this.waveTotal - this.waveSpawned);
        if (unspawned > 0) {
          this.spawnCooldown -= dt;
          if (this.spawnCooldown <= 0 && aliveShooters < 14) {
            this.spawnNextWarehouseShooter();
            this.spawnCooldown = 0.7;
          }
        }
        if (
          this.waveSpawned >= this.waveTotal &&
          this.aliveShootersThisWave === 0 &&
          this.wave > 0
        ) {
          this.phase = 'breather';
          this.breatherT = WAREHOUSE_BREATHER_SEC;
          if (this.cigarettes === 0) {
            this.cigarettes = CIGARETTES_PER_PACK;
          } else {
            this.cigarettes = Math.min(35, this.cigarettes + 2);
          }
          this.showBanner('ВОЛНА ЗАЧИЩЕНА');
          this.quips.tryPlay('wave_clear');
        }
      } else if (isWarehouseWar) {
        // Multi-floor Warehouse War director drives spawning, elevator locks, and floor swaps
      } else if (isTower) {
        // Pure climb — no waves; the summit finale above is the only fight
      } else if (!isHotel) {
        const unspawned = Math.max(0, this.waveTotal - this.waveSpawned);

        if (unspawned > 0) {
          this.timeSinceLastSpawn += dt;
          this.spawnCooldown -= dt;

          // Stream remaining zombies in steadily until waveSpawned === waveTotal
          if (this.spawnCooldown <= 0 && alive < MAX_CONCURRENT_ALIVE) {
            if (this.spawnNextEdgeZombie()) {
              alive++;
              this.aliveThisWave = alive;
            }
            // Slightly tighter cadence on higher waves so pressure escalates
            this.spawnCooldown = Math.max(0.55, STREAM_SPAWN_INTERVAL_SEC - (this.wave - 1) * 0.06);
          }

          // 3-SECOND STALL WATCHDOG: if wave still has unspawned zombies, none are
          // alive, and nothing spawned for 3 s, force the next spawn and log it.
          if (
            this.waveSpawned < this.waveTotal &&
            this.aliveThisWave === 0 &&
            this.timeSinceLastSpawn >= WATCHDOG_STALL_SEC
          ) {
            console.warn(
              `[Demo2Director] Watchdog forced zombie spawn on wave ${this.wave} (${this.waveSpawned}/${this.waveTotal} spawned, 0 alive for ${this.timeSinceLastSpawn.toFixed(1)}s)`,
            );
            if (this.spawnNextEdgeZombie()) {
              this.aliveThisWave++;
            }
            this.spawnCooldown = 0.6;
          }
        }

        // Wave ends ONLY when EVERY zombie & enemy shooter has spawned AND all are dead
        if (
          this.waveSpawned >= this.waveTotal &&
          this.aliveThisWave === 0 &&
          this.aliveShootersThisWave === 0 &&
          this.wave > 0
        ) {
          this.phase = 'breather';
          this.breatherT = BREATHER_SEC;
          // Resupply a green cigarette pack if empty, or +2 sticks on wave clear
          if (this.cigarettes === 0) {
            this.cigarettes = CIGARETTES_PER_PACK;
          } else {
            this.cigarettes = Math.min(35, this.cigarettes + 2);
          }
          this.showBanner('ВОЛНА ЗАЧИЩЕНА');
          this.quips.tryPlay('wave_clear');
        }
      }
    } else if (this.phase === 'breather' && !isHotel) {
      this.breatherT -= dt;
      if (this.breatherT <= 0) {
        this.startWave(this.wave + 1);
      }
    }

    if (this.health <= 0 && this.phase !== 'gameover') {
      if (
        this.host.getMapId?.() === 'cityscape' ||
        this.host.getMapId?.() === 'skyscraper'
      ) {
        this.health = MAX_HEALTH;
        this.lastHealth = MAX_HEALTH;
        this.lowHealthQuipped = false;
        this.isSmoking = false;
        this.sniffActive = false;
        this.adsBlend = 0;
        this.lmbHeld = false;
        this.rmbHeld = false;
        this.dopamine = Math.max(58, this.dopamine);
        this.recomputeDopamineModifiers();
        this.showBanner('ВОЗВРАТ В РАЙОН');
        this.host.onRespawn?.();
      } else {
        this.phase = 'gameover';
        this.lmbHeld = false;
        this.rmbHeld = false;
        this.adsBlend = 0;
        this.isSmoking = false;
        this.weapons.setEnabled(false);
        this.showBanner('');
        if (document.pointerLockElement) {
          try {
            document.exitPointerLock();
          } catch {
            // ignore
          }
        }
      }
    }
  }

  getHudState(): DemoHudState {
    const view = this.host.getFpsWeaponView();
    const ammo = view.getAmmoState();
    const extra = this.weapons.getState();
    const health = Math.max(0, Math.round(this.health));

    let weaponLabel: string;
    let ammoLabel: string;
    if (extra.extra) {
      weaponLabel = SLOT_LABELS[extra.extra] ?? extra.extra;
      ammoLabel =
        extra.extra === 'futuristic'
          ? extra.reloading
            ? 'ПЕРЕЗАРЯДКА'
            : `${extra.vx9Ammo} / ∞`
          : extra.extra === 'pistol'
            ? extra.reloading
              ? 'ПЕРЕЗАРЯДКА'
              : `${extra.pistolAmmo} / ∞`
            : extra.extra === 'flashlight'
              ? extra.flashlightOn
                ? 'ВКЛ'
                : 'ВЫКЛ'
              : '—';
    } else {
      const wid = view.getWeaponId();
      weaponLabel = SLOT_LABELS[wid] ?? wid;
      ammoLabel = ammo.reloading ? 'ПЕРЕЗАРЯДКА' : `${ammo.ammoInMag} / ∞`;
    }

    const quip = this.quips.active;
    const activeSub = subtitleBus.getActive();
    const toSpawn =
      this.phase === 'combat' && this.finaleState !== 'active'
        ? Math.max(0, this.waveTotal - this.waveSpawned)
        : 0;
    const alive =
      this.phase === 'combat' ? this.aliveThisWave + this.aliveShootersThisWave : 0;
    const safeCigs = Number.isFinite(this.cigarettes) ? Math.max(0, Math.round(this.cigarettes)) : 0;
    const packSize = Number.isFinite(CIGARETTES_PER_PACK) && CIGARETTES_PER_PACK > 0 ? CIGARETTES_PER_PACK : 7;
    const packLeft = safeCigs > 0 ? ((safeCigs - 1) % packSize) + 1 : 0;
    const econ = this.econSnap;
    return {
      phase: this.phase,
      mapId: this.host.getMapId?.() ?? 'archive_hall',
      wave: this.wave,
      waveTotal: this.waveTotal,
      alive,
      toSpawn,
      remaining: alive + toSpawn,
      health,
      maxHealth: MAX_HEALTH,
      dopamine: Math.round(this.dopamine),
      overdriveSec: econ?.overdriveSec ?? 0,
      comedownSec: econ?.comedownSec ?? 0,
      cigarettes: safeCigs,
      cigarettePackLeft: packLeft,
      cigarettePackSize: packSize,
      cigInHand: this.cigInHand,
      cigBurn01: this.cigBurn01,
      isSmoking: this.isSmoking,
      adsBlend: this.adsBlend,
      jumpCharge01: this.jumpCharge01,
      inVehicle: this.inVehicle,
      hijacking: this.hijacking,
      vehicleHp: Math.round(this.vehicleHp),
      vehicleMaxHp: this.vehicleMaxHp,
      vehicleSpeedKmh: Math.round(this.vehicleSpeedKmh),
      vehiclePrompt: this.vehiclePrompt,
      contextPrompt:
        this.warehouseWarSnap?.promptLabel ??
        this.hotelSnap?.promptLabel ??
        econ?.activePrompt?.label ??
        null,
      cash: this.hotelSnap?.cash ?? econ?.cash ?? 0,
      trunkCash: econ?.trunkCash ?? 0,
      stashUnits: this.hotelSnap?.baggies ?? econ?.stashUnits ?? 0,
      deliveryLabel: this.hotelSnap?.activeContractLabel ?? econ?.targetZoneLabel ?? null,
      skimProgress01: econ?.skimProgress01 ?? 0,
      sniperTension01: this.sniperTension01,
      snatchStruggleActive: this.snatchStruggleActive,
      snatchStruggleProgress01: this.snatchStruggleProgress01,
      snatchStruggleTimeLeftSec: this.snatchStruggleTimeLeftSec,
      stance: this.stance,
      acousticSpace: this.acousticSpace,
      weaponLabel,
      ammoLabel,
      banner:
        (this.bannerText && performance.now() < this.bannerUntil ? this.bannerText : null) ??
        this.warehouseWarSnap?.statusBanner ??
        this.hotelSnap?.statusBanner ??
        econ?.statusBanner ??
        null,
      quipRu: quip?.ru ?? null,
      quipEn: quip?.en ?? null,
      subtitleEn: activeSub?.en ?? quip?.en ?? null,
      radioStation: this.radioStation,
      radioFreq: this.radioFreq,
      radioTrack: this.radioTrack,
      radioHudAlpha: this.radioHudAlpha,
      bloodSplatterAlpha: this.bloodSplatterAlpha,
      bloodSplatterDrip01: this.bloodSplatterDrip01,
      bloodSplatterSeed: this.bloodSplatterSeed,
      coverHideActive: this.coverHideActive,
      coverNear: this.coverNear,
      hotel: this.hotelSnap,
      warehouseWar: this.warehouseWarSnap,
    };
  }

  dispose() {
    this.disposed = true;
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('blur', this.handleBlur);
    this.weapons.dispose();
    this.quips.dispose();
  }
}
