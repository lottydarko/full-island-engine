// Demo mode — ARCHIVE arena demo, gated behind ?demo=1 (Lotty's order,
// Nov 28, 2026): "small map, zombies endless, Russian quips, all weapons
// and full abilities." With no ?demo=1 param nothing in this file runs and
// the game behaves exactly as before.
//
// DESIGN LOCK (Lotty): the demo is ON FOOT ONLY — no car world, no
// islands, no driving, no traffic, no city streaming. The arena is the
// entire world and the player starts on foot. To guarantee that, the
// engine takes the no-op stubs below instead of constructing the traffic /
// pedestrian / metro / crime / radio systems at all in demo mode — those
// systems are never spun up, which is the performance point of the demo.

import * as THREE from 'three';
import { CollisionWorld } from './mapData';
import type { DrivingEngine } from './DrivingEngine';
import type { PedestrianSystemHandles } from './pedestrianSystem';
import type { TrafficSystemHandles } from './trafficSystem';
import type { MetroSystemHandles, OperatedTrainState } from './metroSystem';
import type { CrimeDirectorHandles, CrimeEventKind } from './crimeDirector';
import type { RadioSystemHandles, DistrictPerception } from './radioSystem';
import type { SharedWeaponId } from './sharedWeapon';
import { DemoQuips } from './demoQuips';
import { DemoWeapons, type DemoExtraWeaponId } from './demoWeapons';
import { demoAlbum } from './demoAlbum';

export function isDemoMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return new URLSearchParams(window.location.search).get('demo') === '1';
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Arena site — verified by probe (scripts/probe-arena.mts): the 130x130 m
// patch centered at (-410, 90) is perfectly flat (terrain height 0), holds
// zero road cells and zero buildings. It sits over the water NW of Island 1
// (no island geometry competes with it) — the demo lays its own floor.
// ---------------------------------------------------------------------------
export const DEMO_ARENA = {
  cx: -410,
  cz: 90,
  half: 65, // 130 m across
  floorY: 0,
} as const;

// ---------------------------------------------------------------------------
// No-op system stubs (demo only). These satisfy the engine's handle
// interfaces so the real systems are never constructed in demo mode.
// ---------------------------------------------------------------------------

const emptyGroup = () => new THREE.Group();

export function createDemoPedestrianStub(): PedestrianSystemHandles {
  return {
    root: emptyGroup(),
    totalCount: 0,
    agents: [],
    update: () => {},
    reseed: () => {},
    getRayTargets: () => [],
    getActiveSubtitle: () => '',
    applyDamageToAgent: () => false,
    notifyPlayerGunshot: () => {},
    getHiddenHeat: () => 0,
    getGangCrewStates: () => [],
  };
}

export function createDemoTrafficStub(): TrafficSystemHandles {
  return {
    root: emptyGroup(),
    agents: [],
    sessionSeed: 1,
    reseed: () => 1,
    update: () => {},
    resolvePlayerTrafficCollision: () => ({
      hit: false,
      pushX: 0,
      pushZ: 0,
      nx: 0,
      nz: 0,
      dvx: 0,
      dvz: 0,
      impactSpeed: 0,
      otherMass: 0,
      otherSpeed: 0,
      otherVx: 0,
      otherVz: 0,
      cornerFactor: 0,
      hitFront: false,
      isParked: false,
    }),
    getBusStopArrivalFlags: () => [],
    getArmoredTruckStates: () => [],
  };
}

const DEMO_TRAIN_STATE: OperatedTrainState = {
  active: false,
  speedKmh: 0,
  doorsOpen: false,
  currentStation: '',
  nextStation: '',
  distToNextM: 0,
  worldPos: new THREE.Vector3(),
  eyePos: new THREE.Vector3(),
  forwardDir: new THREE.Vector3(0, 0, 1),
  seated: false,
  nearSeat: false,
  carIndex: 1,
  passengerCount: 0,
};

export function createDemoMetroStub(): MetroSystemHandles {
  return {
    root: emptyGroup(),
    update: () => {},
    updateRiderControls: () => ({ exitedToPlatform: false }),
    getNearestTrainStatus: () => '',
    setRiderMode: () => {},
    getOperatedTrainState: () => DEMO_TRAIN_STATE,
    getTrainFrame: () => ({
      eyePos: new THREE.Vector3(),
      forwardDir: new THREE.Vector3(0, 0, 1),
      velocity: new THREE.Vector3(),
      yawDeltaPerSec: 0,
      carIndex: 1,
      seated: false,
    }),
    getPlatformExitPoint: () => ({ pos: new THREE.Vector3(), yaw: 0, stationName: '' }),
    getWalkableStationInfo: () => ({
      onStation: false,
      floorY: 0,
      underShelter: false,
      stationIdx: -1,
      stationName: '',
      nearOpenTrainDoor: false,
    }),
    getStationInfos: () => [],
    getStationTrainFlags: () => [],
    getRayTargets: () => [],
    getActiveSubtitle: () => '',
  };
}

export function createDemoCrimeStub(): CrimeDirectorHandles {
  return {
    root: emptyGroup(),
    actors: [],
    update: () => {},
    getRayTargets: () => [],
    applyDamage: () => false,
    getSummary: () => ({
      activeEvent: null,
      activeActors: 0,
      globalIntenseCooldown: 0,
      armoredTruckCount: 0,
      countsByKind: {} as Record<CrimeEventKind, number>,
    }),
    dispose: () => {},
  };
}

const DEMO_PERCEPTION = {
  authorityScore: 50,
  trustScore: 50,
  policeConvinced: 'unaware',
  publicPerception: 'calm',
  lastIncidentKind: null,
  lastIncidentAt: 0,
} as unknown as Omit<DistrictPerception, 'districtId'>;

export function createDemoRadioStub(): RadioSystemHandles {
  return {
    root: emptyGroup(),
    stations: [],
    update: () => {},
    getDistrictPerception: (districtId: string) => ({ districtId, ...DEMO_PERCEPTION }),
    getAllPerceptions: () => [],
    getPoliceAlertFactor: () => 0,
    getActiveBroadcastSubtitle: () => '',
    dispose: () => {},
  };
}

// ---------------------------------------------------------------------------
// Arena construction — floor, fence ring of building blocks (wall-run
// eligible faces), interior cover, a climbable central tower, spawn pad.
// Geometry is plain boxes added to the scene; collision goes into the
// engine's CollisionWorld via addBox (which also registers wall-run /
// ledge candidates), so the city locomotion kit works unchanged.
// ---------------------------------------------------------------------------

const fenceMat = new THREE.MeshStandardMaterial({ color: 0x8a4a3a, roughness: 0.9 });
const fenceTrimMat = new THREE.MeshStandardMaterial({ color: 0x3c4654, roughness: 0.8 });
const floorMat = new THREE.MeshStandardMaterial({ color: 0x565d63, roughness: 0.95 });
const coverMat = new THREE.MeshStandardMaterial({ color: 0x707a72, roughness: 0.9 });
const crateMat = new THREE.MeshStandardMaterial({ color: 0x9a7d4f, roughness: 0.85 });
const towerMat = new THREE.MeshStandardMaterial({ color: 0x6b5a78, roughness: 0.85 });

export function buildDemoArena(scene: THREE.Scene, collision: CollisionWorld): THREE.Group {
  const { cx, cz, half, floorY } = DEMO_ARENA;
  const root = new THREE.Group();
  root.name = 'DemoArena';

  // Collision model (matches the city's): boxes are heightless solid
  // columns (solid for the player and for zombies, and wall-run eligible
  // when a face is >= 3 m long and >= 2.2 m deep). Standable blocks ALSO
  // register a low-box ledge at their top height; the engine's demo ground
  // branch lets the player stand on ledge tops while the box keeps the
  // block solid from the sides.
  const addBlock = (
    x: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    standable = false,
  ) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, floorY + h / 2, z);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    root.add(mesh);
    collision.addBox(x, z, w, d, 0);
    if (standable) {
      collision.addLowBoxLedge(x, z, w, d, 0, floorY + h);
    }
    return mesh;
  };

  // Floor slab (visual; the locomotion ground resolves to floorY here).
  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(half * 2 + 24, 1, half * 2 + 24),
    floorMat,
  );
  floor.position.set(cx, floorY - 0.5, cz);
  floor.receiveShadow = true;
  root.add(floor);

  // Fence ring: 13 m-long, 6 m-deep blocks (13 x 10 = the full 130 m side,
  // no gaps, no corner overlaps) — every face is >= 3 m long and >= 2.2 m
  // deep, so all of them are wall-run eligible. Heights vary 9-15 m (tall
  // enough that a wall-run cannot clear them).
  const segLen = 13;
  const segDepth = 6;
  const inner = half - segDepth / 2; // block centers sit on this square
  let segIdx = 0;
  const placeSeg = (x: number, z: number, horizontal: boolean) => {
    const h = 9 + ((segIdx * 37) % 4) * 2; // 9, 11, 13, 15 deterministic variety
    segIdx++;
    addBlock(x, z, horizontal ? segLen : segDepth, h, horizontal ? segDepth : segLen, fenceMat);
    // Dark cap so the ring reads as one structure.
    const cap = new THREE.Mesh(
      new THREE.BoxGeometry(horizontal ? segLen : segDepth, 0.5, horizontal ? segDepth : segLen),
      fenceTrimMat,
    );
    cap.position.set(x, floorY + h + 0.25, z);
    root.add(cap);
  };
  for (let k = 0; k < 10; k++) {
    const s = -58.5 + segLen * k;
    placeSeg(cx + s, cz - inner, true); // north edge
    placeSeg(cx + s, cz + inner, true); // south edge
  }
  for (let k = 0; k < 8; k++) {
    const s = -45.5 + segLen * k; // skips the corners the N/S runs cover
    placeSeg(cx - inner, cz + s, false); // west edge
    placeSeg(cx + inner, cz + s, false); // east edge
  }

  // Interior cover: low blocks (waist-high cover, standable tops) ...
  const coverSpots: Array<[number, number, number, number]> = [
    // dx, dz, w, d
    [-30, -28, 10, 3], [26, -34, 3, 12], [-38, 18, 3, 14], [34, 26, 12, 3],
    [-14, 40, 14, 3], [16, -12, 8, 3], [-20, -2, 3, 8], [42, -6, 3, 10],
    [-44, -40, 8, 3], [8, 22, 3, 8],
  ];
  for (const [dx, dz, w, d] of coverSpots) {
    addBlock(cx + dx, cz + dz, w, 1.15, d, coverMat, true);
  }
  // ... crates (jumpable 1.1 m cubes) ...
  const crateSpots: Array<[number, number]> = [
    [-24, 8], [-22.8, 8], [20, 36], [21.2, 36], [20.6, 34.9], [-6, -34], [38, 44], [-48, 30],
  ];
  for (const [dx, dz] of crateSpots) {
    addBlock(cx + dx, cz + dz, 1.1, 1.1, 1.1, crateMat, true);
  }
  // ... and two taller blocks for vertical play / wall-run chains.
  addBlock(cx - 34, cz - 44, 12, 5, 8, towerMat, true);
  addBlock(cx + 40, cz + 40, 10, 7, 10, towerMat, true);

  // Central tower: a climbable stack (2.6 -> 5.2 -> 7.8) — each tier is
  // solid from the sides and standable on top, so it climbs like stairs
  // and every tier face is wall-run eligible.
  addBlock(cx, cz, 9, 2.6, 9, towerMat, true);
  addBlock(cx, cz, 6.5, 5.2, 6.5, towerMat, true);
  addBlock(cx, cz, 4, 7.8, 4, towerMat, true);

  // Spawn pad marker at the center-south spawn point.
  const pad = new THREE.Mesh(
    new THREE.CylinderGeometry(2.2, 2.2, 0.06, 24),
    new THREE.MeshStandardMaterial({ color: 0xb03a2e, roughness: 0.7 }),
  );
  pad.position.set(cx, floorY + 0.03, cz + 14);
  root.add(pad);

  scene.add(root);
  return root;
}

/** Demo ground height: flat floorY inside the arena apron, else the
 *  engine's normal ground (never reached in practice — the player is
 *  fenced in). */
export function demoGroundHeightAt(x: number, z: number): number | null {
  const { cx, cz, half, floorY } = DEMO_ARENA;
  if (Math.abs(x - cx) <= half + 12 && Math.abs(z - cz) <= half + 12) return floorY;
  return null;
}

// ---------------------------------------------------------------------------
// Wave director
// ---------------------------------------------------------------------------

export type DemoPhase = 'idle' | 'combat' | 'breather' | 'gameover';

export interface DemoHudState {
  phase: DemoPhase;
  wave: number;
  remaining: number;
  health: number;
  maxHealth: number;
  weaponLabel: string;
  ammoLabel: string;
  banner: string | null;
  quipRu: string | null;
  quipEn: string | null;
}

export const DEMO_SPAWN = {
  x: DEMO_ARENA.cx,
  z: DEMO_ARENA.cz + 14,
  yawDeg: 180, // face the arena center / north
} as const;

const WAVE_BASE = 6;
const WAVE_STEP = 3;
const BREATHER_SEC = 6;
const SHARED_SLOTS: SharedWeaponId[] = ['service_carbine', 'full_auto_carbine', 'pump_shotgun'];
const EXTRA_SLOTS: DemoExtraWeaponId[] = ['pistol', 'sword', 'flashlight'];
const SLOT_LABELS: Record<string, string> = {
  service_carbine: 'Карабин «Вектор»',
  full_auto_carbine: 'Автомат «Гроза»',
  pump_shotgun: 'Дробовик «Тайфун»',
  pistol: 'Пистолет Макарова',
  sword: 'Тактический клинок',
  flashlight: 'Фонарь',
};
const SLOT_COUNT = SHARED_SLOTS.length + EXTRA_SLOTS.length;

export class DemoDirector {
  private engine: DrivingEngine;
  readonly quips = new DemoQuips();
  private weapons: DemoWeapons;
  private started = false;
  private disposed = false;

  private phase: DemoPhase = 'idle';
  private wave = 0;
  private aliveThisWave = 0;
  private breatherT = 0;
  private bannerText: string | null = null;
  private bannerUntil = 0;

  private slot = 0; // 0..2 shared, 3 pistol, 4 sword, 5 flashlight
  private killStreak = 0;
  private streakWindowEnd = 0;
  private lastHealth = 100;
  private lowHealthQuipped = false;
  private lastActionAt = 0;
  private elapsed = 0;
  private walkSpeedKmh = 0;
  private lastWalkX: number = DEMO_SPAWN.x;
  private lastWalkZ: number = DEMO_SPAWN.z;
  private padCycleWas = false;
  private padStartWas = false;
  private prevSharedWeapon: SharedWeaponId = 'service_carbine';
  private prevSharedReloading = false;

  onGameOver: ((wave: number) => void) | null = null;

  constructor(engine: DrivingEngine) {
    this.engine = engine;
    this.weapons = new DemoWeapons(engine);
    this.quips.setDuckHandler((ducked) => demoAlbum.setDucked(ducked));
    this.weapons.onSwitch = () => this.quips.play('weapon_switch');
    this.weapons.onReloadStart = () => this.quips.play('reload');
    // Preload the quip manifest during the menu so wave 1's line is ready.
    void this.quips.load();
    window.addEventListener('keydown', this.handleKeyDown);
  }

  private handleKeyDown = (e: KeyboardEvent) => {
    if (!this.started || this.phase === 'gameover') return;
    const n = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6'].indexOf(e.code);
    if (n >= 0) this.selectSlot(n);
  };

  /** Called once when the player enters the world: teleport to the arena,
   *  hand over the full arsenal, start wave 1. */
  begin() {
    if (this.started) return;
    this.started = true;
    this.lastActionAt = this.elapsed;
    this.engine.teleportOnFoot(DEMO_SPAWN.x, DEMO_SPAWN.z, DEMO_SPAWN.yawDeg);
    // Full arsenal from spawn: shared view starts drawn with the carbine.
    const view = this.engine.getFpsWeaponView();
    view.selectWeapon('service_carbine');
    if (!view.isDrawn()) view.toggleDraw();
    this.slot = 0;
    this.startWave(1);
  }

  private selectSlot(n: number) {
    if (n === this.slot || n < 0 || n >= SLOT_COUNT) return;
    this.slot = n;
    this.lastActionAt = this.elapsed;
    if (n < SHARED_SLOTS.length) {
      this.weapons.holster();
      const view = this.engine.getFpsWeaponView();
      view.selectWeapon(SHARED_SLOTS[n]);
      if (!view.isDrawn()) view.toggleDraw();
      this.quips.play('weapon_switch');
    } else {
      this.weapons.equip(EXTRA_SLOTS[n - SHARED_SLOTS.length]);
    }
  }

  private cycleSlot(dir: 1 | -1) {
    this.selectSlot((this.slot + dir + SLOT_COUNT) % SLOT_COUNT);
  }

  private registerKill() {
    const now = performance.now();
    if (now > this.streakWindowEnd) this.killStreak = 0;
    this.killStreak++;
    this.streakWindowEnd = now + 6000; // ~6 s window, refreshed per kill
    this.lastActionAt = this.elapsed;
    if (this.killStreak >= 3) {
      // Taunt law: streak lines only at 3+, one at a time (the quip
      // system's shared cooldown + single-line rule enforces the rest).
      this.quips.play('kill_streak');
    }
  }

  private startWave(n: number) {
    this.wave = n;
    this.phase = 'combat';
    const zombies = this.engine.getZombies();
    const count = WAVE_BASE + WAVE_STEP * (n - 1);
    const hp = Math.round(80 * (1 + 0.12 * (n - 1)));
    const sprinterFrac = Math.min(0.45, 0.1 + 0.05 * (n - 1));
    const { cx, cz } = DEMO_ARENA;
    const ringR = 52;
    let spawned = 0;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + (n * 0.7);
      const r = ringR + ((i * 13) % 9);
      const x = cx + Math.cos(ang) * r;
      const z = cz + Math.sin(ang) * r;
      const ag = zombies.spawnAgentAt(x, z, {
        hp,
        isSprinter: (i % 10) / 10 < sprinterFrac,
        detectRadius: 140,
        alerted: true,
      });
      if (ag) spawned++;
    }
    this.aliveThisWave = spawned;
    this.showBanner(`ВОЛНА ${n}`);
    this.quips.play('wave_start', true);
  }

  private showBanner(text: string) {
    this.bannerText = text;
    this.bannerUntil = performance.now() + 2600;
  }

  /** Per-frame drive from App's rAF (demo only). */
  update(dt: number) {
    if (!this.started || this.disposed) return;
    this.elapsed += dt;
    const engine = this.engine;

    // Safety net: if anything ever gets the player outside the fence
    // (a physics pop, a wall-run over a corner), put them back at spawn.
    {
      const p = engine.getWalkPosition();
      const { cx, cz, half } = DEMO_ARENA;
      if (Math.abs(p.x - cx) > half + 4 || Math.abs(p.z - cz) > half + 4) {
        engine.teleportOnFoot(DEMO_SPAWN.x, DEMO_SPAWN.z, DEMO_SPAWN.yawDeg);
      }
    }

    // Walk speed estimate for view bob / hands activity.
    const pos = engine.getWalkPosition();
    if (dt > 0) {
      const d = Math.hypot(pos.x - this.lastWalkX, pos.z - this.lastWalkZ);
      this.walkSpeedKmh = d / dt * 3.6;
    }
    this.lastWalkX = pos.x;
    this.lastWalkZ = pos.z;

    // Extra weapons layer (active only while a kit weapon is equipped).
    this.weapons.setEnabled(this.phase === 'combat' || this.phase === 'breather');
    this.weapons.update(dt, this.elapsed, this.walkSpeedKmh);

    // Watch the shared view for reload quips (kills are counted by
    // polling zombie deaths below — one path for every weapon).
    const view = engine.getFpsWeaponView();
    // One weapon on screen: if a kit weapon is equipped, the shared view
    // stays holstered even if the player hits the draw toggle (Y / KeyC).
    if (this.weapons.isEquipped && view.isDrawn()) view.toggleDraw();
    const ammo = view.getAmmoState();
    if (ammo.reloading && !this.prevSharedReloading && this.slot < SHARED_SLOTS.length) {
      this.quips.play('reload');
    }
    this.prevSharedReloading = ammo.reloading;
    this.prevSharedWeapon = view.getWeaponId();

    // Gamepad: D-pad left/right (14/15) cycles weapons; A restarts on the
    // game-over screen.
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
    if (pad) {
      const cycle = (pad.buttons[15]?.pressed ? 1 : 0) - (pad.buttons[14]?.pressed ? 1 : 0);
      const cycleDown = cycle !== 0;
      if (cycleDown && !this.padCycleWas && this.phase !== 'gameover') {
        this.cycleSlot(cycle as 1 | -1);
      }
      this.padCycleWas = cycleDown;
      const startDown = (pad.buttons[0]?.pressed ?? false) || (pad.buttons[9]?.pressed ?? false);
      if (startDown && !this.padStartWas && this.phase === 'gameover') {
        window.location.reload();
      }
      this.padStartWas = startDown;
    }

    // Health-driven quips + game over.
    const health = engine.getPlayerHealth();
    if (health < this.lastHealth - 4 && this.phase === 'combat') {
      this.quips.play('damage');
    }
    if (health <= 30 && health > 0 && !this.lowHealthQuipped && this.phase === 'combat') {
      this.lowHealthQuipped = true;
      this.quips.play('low_health');
    }
    if (health > 45) this.lowHealthQuipped = false;
    this.lastHealth = health;

    if (this.phase === 'combat' || this.phase === 'breather') {
      // Idle quips: rare, only while nothing has happened for a while.
      if (this.elapsed - this.lastActionAt > 25 && this.phase === 'combat') {
        if (this.quips.play('idle')) this.lastActionAt = this.elapsed;
      }
    }

    // Wave bookkeeping + kill counting (deaths of DEMO agents, any weapon).
    {
      const zombies = engine.getZombies();
      let alive = 0;
      for (const ag of zombies.agents) {
        if (ag.districtId !== 'DEMO') continue;
        if (ag.alive && !ag.dying) {
          alive++;
        } else if (!ag.alive && !this.countedDead.has(ag.id)) {
          this.countedDead.add(ag.id);
          if (this.phase === 'combat') this.registerKill();
        }
      }
      if (this.phase === 'combat') this.aliveThisWave = alive;
    }
    if (this.phase === 'combat') {
      if (this.aliveThisWave === 0 && this.wave > 0) {
        this.phase = 'breather';
        this.breatherT = BREATHER_SEC;
        this.showBanner('ВОЛНА ЗАЧИЩЕНА');
        this.quips.play('wave_clear', true);
      }
    } else if (this.phase === 'breather') {
      this.breatherT -= dt;
      if (this.breatherT <= 0) {
        this.startWave(this.wave + 1);
      }
    }

    if (health <= 0 && this.phase !== 'gameover') {
      this.phase = 'gameover';
      this.showBanner('');
      this.onGameOver?.(this.wave);
    }
  }

  private countedDead = new Set<number>();

  getHudState(): DemoHudState {
    const view = this.engine.getFpsWeaponView();
    const ammo = view.getAmmoState();
    const extra = this.weapons.getState();
    const health = Math.max(0, Math.round(this.engine.getPlayerHealth()));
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
    return {
      phase: this.phase,
      wave: this.wave,
      remaining: this.aliveThisWave,
      health,
      maxHealth: 100,
      weaponLabel,
      ammoLabel,
      banner: this.bannerText && performance.now() < this.bannerUntil ? this.bannerText : null,
      quipRu: quip?.ru ?? null,
      quipEn: quip?.en ?? null,
    };
  }

  restart() {
    window.location.reload();
  }

  dispose() {
    this.disposed = true;
    window.removeEventListener('keydown', this.handleKeyDown);
    this.weapons.dispose();
    this.quips.dispose();
  }
}
