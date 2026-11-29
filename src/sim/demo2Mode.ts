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
import type { ParkourAnimState } from './parkourAnimState';
import type { SharedWeaponId } from './sharedWeapon';

export type DemoPhase = 'idle' | 'combat' | 'breather' | 'gameover';

export interface DemoHudState {
  phase: DemoPhase;
  wave: number;
  waveTotal: number;
  alive: number;
  toSpawn: number;
  remaining: number;
  health: number;
  maxHealth: number;
  dopamine: number;
  cigarettes: number;
  cigarettePuffsLeft: number;
  cigaretteMaxPuffs: number;
  isSmoking: boolean;
  adsBlend: number;
  weaponLabel: string;
  ammoLabel: string;
  banner: string | null;
  quipRu: string | null;
  quipEn: string | null;
}

export interface SmokeRenderState {
  active01: number;
  smokeLift01: number;
  isLighting01: number;
  ashTap01: number;
  puffsLeft: number;
  maxPuffs: number;
}

export interface DopamineModifiers {
  speedScale: number;
  jumpScale: number;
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
  edgeSpawnPoints: ReadonlyArray<{ x: number; z: number }>;
  onKitSoundEvent?: (payload: PlayerSoundEventPayload) => void;
  onDamageTaken?: (amount: number, remainingHealth: number) => void;
}

const WAVE_BASE = 10;
const WAVE_STEP = 5;
const MAX_CONCURRENT_ALIVE = 24;
const STREAM_SPAWN_INTERVAL_SEC = 1.05;
const WATCHDOG_STALL_SEC = 3.0;
const BREATHER_SEC = 6;
const MAX_HEALTH = 100;

// Cigarettes & Dopamine tuning
const START_CIGARETTES = 5;
const MAX_PUFFS_PER_CIG = 7;
const SMOKE_DURATION_SEC = 2.35;
const START_DOPAMINE = 78;
const DOPAMINE_PUFF_GAIN = 34;
const DOPAMINE_DECAY_PER_SEC = 1.35;
const PAD_Y_HOLD_SMOKE_SEC = 0.32;

const SHARED_SLOTS: SharedWeaponId[] = [
  'service_carbine',
  'full_auto_carbine',
  'pump_shotgun',
];
const EXTRA_SLOTS: DemoExtraWeaponId[] = ['pistol', 'sword', 'flashlight'];
const SLOT_COUNT = SHARED_SLOTS.length + EXTRA_SLOTS.length;

/** Exact mapping from demo 6-slot index to src/fps/playerKit.ts PlayerWeaponId for fpsAudio.ts */
const SLOT_KIT_WEAPON_IDS: readonly PlayerWeaponId[] = [
  'retroSmg',
  'rustSmg',
  'rustShotgun',
  'pistol9mm',
  'sword',
  'flashlight',
];

const EXTRA_TO_KIT_WEAPON_ID: Record<DemoExtraWeaponId, PlayerWeaponId> = {
  pistol: 'pistol9mm',
  sword: 'sword',
  flashlight: 'flashlight',
};

const SLOT_LABELS: Record<string, string> = {
  service_carbine: 'АК-74М «Вектор»',
  full_auto_carbine: 'ПП-41 «Гроза»',
  pump_shotgun: 'КС-23 «Восток»',
  pistol: 'Пистолет 9мм',
  sword: 'Тактический клинок',
  flashlight: 'Фонарь',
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
  private bannerText: string | null = null;
  private bannerUntil = 0;
  private _fwdScratch = new THREE.Vector3();

  private health = MAX_HEALTH;
  private lastHealth = MAX_HEALTH;
  private lowHealthQuipped = false;

  // Dopamine & Cigarettes state
  private dopamine = START_DOPAMINE;
  private cigarettes = START_CIGARETTES;
  private cigarettePuffsLeft = MAX_PUFFS_PER_CIG;
  private isSmoking = false;
  private smokeTimer = 0;
  private smokePuffApplied = false;
  private smokeIsFirstPuff = false;
  private smokeLower01 = 0;
  private _smokeRender: SmokeRenderState = {
    active01: 0,
    smokeLift01: 0,
    isLighting01: 0,
    ashTap01: 0,
    puffsLeft: MAX_PUFFS_PER_CIG,
    maxPuffs: MAX_PUFFS_PER_CIG,
  };
  private _dopamineMods: DopamineModifiers = {
    speedScale: 1.0,
    jumpScale: 1.0,
    damageMultiplier: 1.0,
  };

  // ADS state
  private adsBlend = 0;
  private prevWantsAds = false;
  private _adsRender: AdsRenderState = {
    adsBlend: 0,
    activeKind: 'gun',
  };

  private slot = 0; // 0..2 shared, 3 pistol, 4 sword, 5 flashlight
  private killStreak = 0;
  private streakWindowEnd = 0;
  private lastActionAt = 0;
  private elapsed = 0;

  private lmbHeld = false;
  private rmbHeld = false;
  private padCycleWas = false;
  private padYWas = false;
  private padYHoldSec = 0;
  private padYHoldConsumed = false;
  private padReloadWas = false;
  private padRestartWas = false;
  private padStartFightWas = false;
  private padAnyAudioUnlocked = false;
  private prevSharedReloading = false;
  private countedDead = new Set<number>();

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

    if (e.code === 'KeyT' && !e.repeat) {
      this.tryStartSmoke();
      return;
    }

    const n = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6'].indexOf(e.code);
    if (n >= 0) {
      this.selectSlot(n);
      return;
    }
    if (e.code === 'KeyR' && !this.isSmoking && this.slot < SHARED_SLOTS.length) {
      this.host.getFpsWeaponView().triggerReload();
    }
  };

  /** Start a single cigarette puff (consumes 1 of 7 uses on current cigarette). */
  tryStartSmoke(): boolean {
    const canFight = this.phase === 'combat' || this.phase === 'breather';
    if (!this.started || !canFight || this.isSmoking) return false;
    if (this.cigarettes <= 0 || this.cigarettePuffsLeft <= 0) return false;

    this.isSmoking = true;
    this.smokeTimer = 0;
    this.smokePuffApplied = false;
    this.smokeIsFirstPuff = this.cigarettePuffsLeft === MAX_PUFFS_PER_CIG;
    this.lastActionAt = this.elapsed;
    return true;
  }

  private recomputeDopamineModifiers() {
    const d = THREE.MathUtils.clamp(this.dopamine / 100, 0, 1);
    const boost = Math.max(0, (d - 0.5) * 2);
    // High dopamine: full 1.0 jump height, +22% speed, +40% weapon damage.
    // As dopamine falls: jump height scales down continuously with dopamine.
    this._dopamineMods.jumpScale = THREE.MathUtils.lerp(0.62, 1.0, Math.pow(d, 0.75));
    this._dopamineMods.speedScale = THREE.MathUtils.lerp(0.86, 1.22, d);
    this._dopamineMods.damageMultiplier = THREE.MathUtils.lerp(1.0, 1.4, boost);
  }

  getDopamineModifiers(): DopamineModifiers {
    return this._dopamineMods;
  }

  getAdsState(): AdsRenderState {
    this._adsRender.adsBlend = this.adsBlend;
    this._adsRender.activeKind =
      this.slot === 4 ? 'sword' : this.slot === 5 ? 'flashlight' : 'gun';
    return this._adsRender;
  }

  getSmokeRenderState(): SmokeRenderState {
    return this._smokeRender;
  }

  setParkourState(state: Readonly<ParkourAnimState>) {
    this.weapons.setParkourState(state);
  }

  /** Mount the player's starting weapon & kit hands inside the live room before wave 1 begins. */
  prepareInRoom() {
    if (this.prepared) return;
    this.prepared = true;
    this.slot = 0;
    const view = this.host.getFpsWeaponView();
    view.hooks.onEnterOnFoot(this.host.getPlayerPosition(), 0);
    view.selectWeapon('service_carbine');
    if (!view.isDrawn()) view.toggleDraw();
    this.weapons.holster();
  }

  begin() {
    if (this.started) return;
    this.prepareInRoom();
    this.started = true;
    this.lastActionAt = this.elapsed;
    this.health = MAX_HEALTH;
    this.lastHealth = MAX_HEALTH;
    this.dopamine = START_DOPAMINE;
    this.cigarettes = START_CIGARETTES;
    this.cigarettePuffsLeft = MAX_PUFFS_PER_CIG;
    this.recomputeDopamineModifiers();
    this.startWave(1);
  }

  isStarted(): boolean {
    return this.started;
  }

  selectSlot(n: number) {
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
    this.selectSlot((this.slot + dir + SLOT_COUNT) % SLOT_COUNT);
  }

  applyPlayerDamage(amount: number) {
    if (!this.started || this.phase === 'gameover' || amount <= 0) return;
    this.health = Math.max(0, this.health - amount);
    this.lastActionAt = this.elapsed;
    this.host.onDamageTaken?.(amount, this.health);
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
    const pts = this.host.edgeSpawnPoints;

    // Sort edge spawn slots farthest from player first so waves pour in from
    // the room's perimeter rather than popping directly on top of the player.
    this.spawnOrder.sort((ia, ib) => {
      const a = pts[ia];
      const b = pts[ib];
      const da = (a.x - playerPos.x) ** 2 + (a.z - playerPos.z) ** 2;
      const db = (b.x - playerPos.x) ** 2 + (b.z - playerPos.z) ** 2;
      return db - da;
    });

    const usablePoolSize = Math.max(1, Math.floor(pts.length * 0.72));
    const idx = this.waveSpawned;
    const slotIdx = this.spawnOrder[(idx + this.wave * 3) % usablePoolSize];
    const basePt = pts[slotIdx];
    const jx = (((idx * 37 + this.wave * 13) % 7) - 3) * 0.24;
    const jz = (((idx * 23 + this.wave * 19) % 7) - 3) * 0.24;

    const valid = validateRoomSpawn(basePt.x + jx, basePt.z + jz, this.host.collisionWorld);
    const facingYaw = Math.atan2(playerPos.x - valid.x, playerPos.z - valid.z);
    const isSprinter = ((idx * 7 + this.wave) % 20) / 20 < this.waveSprinterFrac;

    const ag = zombies.spawnAgentAt(valid.x, valid.z, {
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
    this.wave = n;
    this.phase = 'combat';
    this.waveTotal = WAVE_BASE + WAVE_STEP * (n - 1);
    this.waveSpawned = 0;
    this.waveHp = Math.round(80 * (1 + 0.12 * (n - 1)));
    this.waveSprinterFrac = Math.min(0.45, 0.12 + 0.06 * (n - 1));
    this.spawnCooldown = 0.75;
    this.timeSinceLastSpawn = 0;

    const zombies = this.host.getZombies();
    const playerPos = this.host.getPlayerPosition();
    const fwd = this.host.getPlayerForwardXZ(this._fwdScratch);

    // PROOF SPAWN (#1): directly 6 m in front of the player, facing the player,
    // inside the room on floor Y = 0, in the open and well lit.
    const proofPos = validateRoomSpawn(
      playerPos.x + fwd.x * 6.0,
      playerPos.z + fwd.z * 6.0,
      this.host.collisionWorld,
    );
    const proofYaw = Math.atan2(playerPos.x - proofPos.x, playerPos.z - proofPos.z);
    const proofAgent = zombies.spawnAgentAt(proofPos.x, proofPos.z, {
      hp: this.waveHp,
      isSprinter: false,
      detectRadius: 90,
      alerted: true,
      facingYaw: proofYaw,
    });
    if (proofAgent) {
      this.waveSpawned++;
    }

    // Immediate opening perimeter push so the horde pressure starts right away
    const openingBatch = Math.min(this.waveTotal - this.waveSpawned, 6);
    for (let i = 0; i < openingBatch; i++) {
      this.spawnNextEdgeZombie();
    }

    this.aliveThisWave = this.waveSpawned;
    this.showBanner(`ВОЛНА ${n}`);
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

    if (this.isSmoking && canFight) {
      this.smokeTimer += dt;
      const u = THREE.MathUtils.clamp(this.smokeTimer / SMOKE_DURATION_SEC, 0, 1);

      const activeIn = smoothstep01(0.0, 0.16, u);
      const activeOut = 1 - smoothstep01(0.84, 1.0, u);
      const lowerIn = smoothstep01(0.0, 0.14, u);
      const lowerOut = 1 - smoothstep01(0.86, 1.0, u);
      const liftIn = smoothstep01(0.18, 0.44, u);
      const liftOut = 1 - smoothstep01(0.66, 0.84, u);

      const isLighting = this.smokeIsFirstPuff
        ? Math.sin(THREE.MathUtils.clamp((u - 0.1) / 0.18, 0, 1) * Math.PI)
        : 0;
      const ashTap =
        u > 0.72 && u < 0.86 ? Math.sin(((u - 0.72) / 0.14) * Math.PI) : 0;

      // Consume 1 puff at the peak of the inhale and boost dopamine
      if (u >= 0.48 && !this.smokePuffApplied) {
        this.smokePuffApplied = true;
        this.cigarettePuffsLeft = Math.max(0, this.cigarettePuffsLeft - 1);
        if (this.cigarettePuffsLeft === 0) {
          this.cigarettes = Math.max(0, this.cigarettes - 1);
          if (this.cigarettes > 0) {
            this.cigarettePuffsLeft = MAX_PUFFS_PER_CIG;
          }
        }
        this.dopamine = Math.min(100, this.dopamine + DOPAMINE_PUFF_GAIN);
        this.host.onKitSoundEvent?.({
          event: 'weapon_lower',
          weaponId: SLOT_KIT_WEAPON_IDS[this.slot] ?? 'unarmed',
          source: 'kbm',
          intensity: 0.35,
        });
      }

      this.smokeLower01 = lowerIn * lowerOut;
      this._smokeRender.active01 = activeIn * activeOut;
      this._smokeRender.smokeLift01 = liftIn * liftOut;
      this._smokeRender.isLighting01 = isLighting;
      this._smokeRender.ashTap01 = ashTap;
      this._smokeRender.puffsLeft = Math.max(1, this.cigarettePuffsLeft);
      this._smokeRender.maxPuffs = MAX_PUFFS_PER_CIG;

      if (this.smokeTimer >= SMOKE_DURATION_SEC) {
        this.isSmoking = false;
        this.smokeLower01 = 0;
        this._smokeRender.active01 = 0;
        this._smokeRender.smokeLift01 = 0;
        this._smokeRender.isLighting01 = 0;
        this._smokeRender.ashTap01 = 0;
      }
    } else {
      this.isSmoking = false;
      this.smokeLower01 = 0;
      this._smokeRender.active01 = 0;
      this._smokeRender.smokeLift01 = 0;
      this._smokeRender.isLighting01 = 0;
      this._smokeRender.ashTap01 = 0;
      this._smokeRender.puffsLeft = this.cigarettePuffsLeft;
      this._smokeRender.maxPuffs = MAX_PUFFS_PER_CIG;
    }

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

      // D-pad left (14) / right (15) switches weapons
      const dpadDir = (pad.buttons[15]?.pressed ? 1 : 0) - (pad.buttons[14]?.pressed ? 1 : 0);
      const cycleDown = dpadDir !== 0;
      if (cycleDown && !this.padCycleWas && canFight) {
        this.cycleSlot(dpadDir as 1 | -1);
      }
      this.padCycleWas = cycleDown;

      // Y (button 3): tap (< 0.32s) swaps weapon forward; hold (>= 0.32s) takes a cigarette puff
      const yDown = pad.buttons[3]?.pressed ?? false;
      if (yDown) {
        this.padYHoldSec += dt;
        if (this.padYHoldSec >= PAD_Y_HOLD_SMOKE_SEC && !this.padYHoldConsumed && canFight) {
          this.padYHoldConsumed = true;
          this.tryStartSmoke();
        }
      } else {
        if (this.padYWas && !this.padYHoldConsumed && canFight) {
          this.cycleSlot(1);
        }
        this.padYHoldSec = 0;
        this.padYHoldConsumed = false;
      }
      this.padYWas = yDown;

      // Gamepad A (button 0) or Start (button 9) restarts on «ВЫ ПАЛИ» screen
      const restartDown = (pad.buttons[0]?.pressed ?? false) || (pad.buttons[9]?.pressed ?? false);
      if (restartDown && !this.padRestartWas && this.phase === 'gameover') {
        window.location.reload();
      }
      this.padRestartWas = restartDown;
    } else {
      this.padCycleWas = false;
      this.padYWas = false;
      this.padYHoldSec = 0;
      this.padYHoldConsumed = false;
      this.padRestartWas = false;
    }

    // Update smoking & dopamine before weapons so damageMultiplier & smokeLower apply immediately
    this.updateSmokingAndDopamine(dt, canFight);

    const view = this.host.getFpsWeaponView();
    const ltDown = pad ? (pad.buttons[6]?.value ?? 0) > 0.35 : false;
    const rtDown = pad ? (pad.buttons[7]?.value ?? 0) > 0.35 : false;
    const padReloadDown = pad
      ? (pad.buttons[2]?.pressed ?? false) || (pad.buttons[5]?.pressed ?? false)
      : false;

    // Strictly one weapon on screen at a time
    if (this.weapons.isEquipped && view.isDrawn()) {
      view.holsterImmediate();
    }

    // Apply dopamine damage scaling + smoking lower pose to both weapon layers
    view.setDamageMultiplier(this._dopamineMods.damageMultiplier);
    view.setSmokingLower(this.smokeLower01);
    this.weapons.setDamageMultiplier(this._dopamineMods.damageMultiplier);
    this.weapons.setSmokingLower(this.smokeLower01);

    // ADS (LT on gamepad / RMB on mouse) with exact PlayerKit damping (16.5 in, 13.0 out)
    const ammoBefore = view.getAmmoState();
    const extraBefore = this.weapons.getState();
    const isReloading =
      this.slot < SHARED_SLOTS.length ? ammoBefore.reloading : extraBefore.reloading;
    const wantsAds =
      canFight &&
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
    if (canFight && !this.isSmoking && this.slot < SHARED_SLOTS.length) {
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

    // Extra weapon layer (slots 3..5: pistol, sword, flashlight)
    const allowExtraInput = canFight && !this.isSmoking && (pointerLocked || pad !== null);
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

    // Count remaining zombies & kills across DEMO agents
    const zombies = this.host.getZombies();
    let alive = 0;
    for (let i = 0; i < zombies.agents.length; i++) {
      const ag = zombies.agents[i];
      if (ag.districtId !== 'DEMO') continue;
      if (ag.alive && !ag.dying) {
        alive++;
      } else if (!ag.alive && !this.countedDead.has(ag.id)) {
        this.countedDead.add(ag.id);
        if (this.phase === 'combat') this.registerKill();
      }
    }
    if (this.phase === 'combat') {
      this.aliveThisWave = alive;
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

      // Wave ends ONLY when EVERY zombie in the wave has spawned AND alive === 0
      if (this.waveSpawned >= this.waveTotal && this.aliveThisWave === 0 && this.wave > 0) {
        this.phase = 'breather';
        this.breatherT = BREATHER_SEC;
        // Resupply +1 cigarette on wave clear
        if (this.cigarettes === 0) {
          this.cigarettes = 1;
          this.cigarettePuffsLeft = MAX_PUFFS_PER_CIG;
        } else {
          this.cigarettes += 1;
        }
        this.showBanner('ВОЛНА ЗАЧИЩЕНА');
        this.quips.tryPlay('wave_clear');
      }
    } else if (this.phase === 'breather') {
      this.breatherT -= dt;
      if (this.breatherT <= 0) {
        this.startWave(this.wave + 1);
      }
    }

    if (this.health <= 0 && this.phase !== 'gameover') {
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

  getHudState(): DemoHudState {
    const view = this.host.getFpsWeaponView();
    const ammo = view.getAmmoState();
    const extra = this.weapons.getState();
    const health = Math.max(0, Math.round(this.health));

    let weaponLabel: string;
    let ammoLabel: string;
    if (extra.extra) {
      weaponLabel = SLOT_LABELS[extra.extra];
      ammoLabel =
        extra.extra === 'pistol'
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
    const toSpawn =
      this.phase === 'combat' ? Math.max(0, this.waveTotal - this.waveSpawned) : 0;
    const alive = this.phase === 'combat' ? this.aliveThisWave : 0;
    return {
      phase: this.phase,
      wave: this.wave,
      waveTotal: this.waveTotal,
      alive,
      toSpawn,
      remaining: alive + toSpawn,
      health,
      maxHealth: MAX_HEALTH,
      dopamine: Math.round(this.dopamine),
      cigarettes: this.cigarettes,
      cigarettePuffsLeft: this.cigarettes > 0 ? this.cigarettePuffsLeft : 0,
      cigaretteMaxPuffs: MAX_PUFFS_PER_CIG,
      isSmoking: this.isSmoking,
      adsBlend: this.adsBlend,
      weaponLabel,
      ammoLabel,
      banner: this.bannerText && performance.now() < this.bannerUntil ? this.bannerText : null,
      quipRu: quip?.ru ?? null,
      quipEn: quip?.en ?? null,
    };
  }

  dispose() {
    this.disposed = true;
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('blur', this.handleBlur);
    this.weapons.dispose();
    this.quips.dispose();
  }
}
