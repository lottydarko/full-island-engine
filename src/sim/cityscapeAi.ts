// THE CITYSCAPE — Unified Behind-The-Screen AI Brain (Part II: A–E + Items 17, 18, 26, 29, 30, 32).
// - Per-family ledgers (Voronov, Korsakov, Sokolov): trust, suspicion, skimDebt, bloodDebt, peaceBought.
// - Fresh RunGenerator: unique dealer/buyer/route/personality/go-south odds each run.
// - Autonomous corner turf wars shifting street dealer/buyer allegiance.
// - Police Heat (gunfire, explosions, deals gone south) decaying out of sight.
// - Hidden Director timers: Sniper waves (<= 120s gap), Bomb attacks (600..1200s),
//   Snatch van scaling, Stalker assignment, and Construction repair Safe Zones (1800s).
// - Strictly ZERO HUD percentages or timer readouts — speaks only through world behavior & radio news.

import * as THREE from 'three';
import { subtitleBus } from './subtitles';

export type MobFamilyId = 'voronov' | 'korsakov' | 'sokolov';
export type ReceiverPersonality = 'sharp' | 'sloppy' | 'hot' | 'cold';

export interface FamilyLedger {
  id: MobFamilyId;
  ruName: string;
  enName: string;
  trust: number;       // 0..100
  suspicion: number;   // 0..100 (NEVER exposed numerically on HUD)
  skimDebt: number;    // 0..100
  bloodDebt: number;   // 0..100
  peaceBought: number; // 0..100
  poachCount: number;
  hostile: boolean;
}

export interface GeneratedRunPlan {
  runIndex: number;
  family: MobFamilyId;
  dealerId: string;
  dealerLabel: string;
  buyerId: string;
  buyerLabel: string;
  dropZoneId: string;
  dropZoneLabel: string;
  personality: ReceiverPersonality;
  units: number;
  expectedCash: number;
  payout: number;
  goSouthChance: number; // 0.08 .. 0.65
  routePressureLabel: string;
}

export interface TurfCornerState {
  id: string;
  label: string;
  enLabel: string;
  x: number;
  z: number;
  owner: MobFamilyId;
  contestedTimer: number;
}

export interface DirectorFrameSignals {
  triggerSniperWave: boolean;
  triggerBombAttack: boolean;
  triggerStalkerSpawn: boolean;
  radioNewsKind: 'none' | 'turf' | 'heat';
  radioNewsDetail?: { name: string; family: string };
}

const FAMILY_META: Record<MobFamilyId, { ru: string; en: string }> = {
  voronov: { ru: 'Вороновы', en: 'Voronov crew' },
  korsakov: { ru: 'Корсаковы', en: 'Korsakov crew' },
  sokolov: { ru: 'Соколовы', en: 'Sokolov crew' },
};

const PERSONALITIES: readonly ReceiverPersonality[] = ['sharp', 'sloppy', 'hot', 'cold'];

export class CityscapeAI {
  private ledgers: Record<MobFamilyId, FamilyLedger> = {
    voronov: {
      id: 'voronov',
      ruName: 'ВОРОНОВЫ',
      enName: 'Voronov',
      trust: 60,
      suspicion: 6,
      skimDebt: 0,
      bloodDebt: 0,
      peaceBought: 0,
      poachCount: 0,
      hostile: false,
    },
    korsakov: {
      id: 'korsakov',
      ruName: 'КОРСАКОВЫ',
      enName: 'Korsakov',
      trust: 55,
      suspicion: 8,
      skimDebt: 0,
      bloodDebt: 0,
      peaceBought: 0,
      poachCount: 0,
      hostile: false,
    },
    sokolov: {
      id: 'sokolov',
      ruName: 'СОКОЛОВЫ',
      enName: 'Sokolov',
      trust: 52,
      suspicion: 10,
      skimDebt: 0,
      bloodDebt: 0,
      peaceBought: 0,
      poachCount: 0,
      hostile: false,
    },
  };

  readonly corners: TurfCornerState[] = [
    { id: 'corner_north_market', label: 'Рыночный угол', enLabel: 'Market Corner', x: -24, z: -18, owner: 'voronov', contestedTimer: 0 },
    { id: 'corner_east_club', label: 'Клубный перекрёсток', enLabel: 'Club Crossing', x: 24, z: 18, owner: 'korsakov', contestedTimer: 0 },
    { id: 'corner_south_yard', label: 'Южный двор', enLabel: 'South Yard', x: 18, z: -24, owner: 'sokolov', contestedTimer: 0 },
    { id: 'corner_west_station', label: 'Вокзальная площадь', enLabel: 'Station Square', x: -24, z: 18, owner: 'voronov', contestedTimer: 0 },
  ];

  // Hidden Director timers (never printed on HUD)
  private sniperWaveTimer = 28; // First unannounced wave between 25..65s, then 40..120s
  private bombAttackTimer = 600 + Math.random() * 600; // 10..20 minutes randomized band (600..1200s)
  private stalkerCheckTimer = 34;
  private turfClashTimer = 58;
  private radioChatterTimer = 75;

  // Police Heat (0..100, hidden)
  private heat = 6;
  private outOfSightSec = 0;
  private runCounter = 0;
  private lastDealerId = '';
  private lastDropId = '';

  private rngState = (Date.now() ^ 0x5f3759df) >>> 0;
  private rand(): number {
    this.rngState = (this.rngState * 1664525 + 1013904223) >>> 0;
    return this.rngState / 4294967296;
  }

  getLedger(family: MobFamilyId): Readonly<FamilyLedger> {
    return this.ledgers[family];
  }

  getLedgers(): Record<MobFamilyId, Readonly<FamilyLedger>> {
    return this.ledgers;
  }

  recordPoach(family: MobFamilyId): { poachCount: number; ruName: string } {
    const led = this.ledgers[family];
    led.poachCount++;
    return { poachCount: led.poachCount, ruName: led.ruName };
  }

  isFamilyHostile(family: MobFamilyId): boolean {
    return this.ledgers[family].hostile;
  }

  getCornerOwner(x: number, z: number): MobFamilyId {
    let best = this.corners[0];
    let bestD2 = Infinity;
    for (let i = 0; i < this.corners.length; i++) {
      const c = this.corners[i];
      const d2 = (x - c.x) * (x - c.x) + (z - c.z) * (z - c.z);
      if (d2 < bestD2) {
        bestD2 = d2;
        best = c;
      }
    }
    return best.owner;
  }

  addHeat(amount: number): void {
    this.heat = THREE.MathUtils.clamp(this.heat + amount, 0, 100);
    if (amount > 0) this.outOfSightSec = 0;
  }

  getHeat01(): number {
    return THREE.MathUtils.clamp(this.heat / 100, 0, 1);
  }

  getPatrolTargetCount(): number {
    if (this.heat < 22) return 1;
    if (this.heat < 52) return 2;
    if (this.heat < 78) return 4;
    return 6;
  }

  recordGossip(
    sourceFamily: MobFamilyId,
    suspicionDelta: number,
    bloodDelta: number,
    skimDelta = 0,
  ): void {
    const src = this.ledgers[sourceFamily];
    src.suspicion = THREE.MathUtils.clamp(src.suspicion + suspicionDelta, 0, 100);
    src.bloodDebt = THREE.MathUtils.clamp(src.bloodDebt + bloodDelta, 0, 100);
    src.skimDebt = THREE.MathUtils.clamp(src.skimDebt + skimDelta, 0, 100);
    src.trust = THREE.MathUtils.clamp(
      src.trust - suspicionDelta * 0.4 - bloodDelta * 0.55 - skimDelta * 0.35,
      0,
      100,
    );
    if (src.suspicion >= 68 || src.bloodDebt >= 55) {
      src.hostile = true;
    }

    // Slow word-of-mouth reputation across families without merging ledgers
    const fams: MobFamilyId[] = ['voronov', 'korsakov', 'sokolov'];
    for (let i = 0; i < fams.length; i++) {
      const otherId = fams[i];
      if (otherId === sourceFamily) continue;
      const o = this.ledgers[otherId];
      o.suspicion = THREE.MathUtils.clamp(o.suspicion + suspicionDelta * 0.24, 0, 100);
      o.bloodDebt = THREE.MathUtils.clamp(o.bloodDebt + bloodDelta * 0.14, 0, 100);
      if (o.bloodDebt >= 75) o.hostile = true;
    }
  }

  recordCleanRun(family: MobFamilyId): void {
    const led = this.ledgers[family];
    led.trust = THREE.MathUtils.clamp(led.trust + 9, 0, 100);
    led.suspicion = Math.max(0, led.suspicion - 6);
    led.skimDebt = Math.max(0, led.skimDebt - 8);
    if (led.hostile && led.trust >= 45 && led.bloodDebt < 40) {
      led.hostile = false;
    }
  }

  buyPeace(family: MobFamilyId): void {
    const led = this.ledgers[family];
    led.peaceBought = Math.min(100, led.peaceBought + 35);
    led.suspicion = Math.max(0, led.suspicion - 28);
    led.bloodDebt = Math.max(0, led.bloodDebt - 22);
    led.hostile = false;
  }

  /**
   * Part II-B: Run Generator — creates a unique cocaine delivery run weighing
   * family trust, corner turf ownership, van heat, and recent run variety.
   */
  generateRun(
    dealers: ReadonlyArray<{ id: string; label: string; x: number; z: number }>,
    buyers: ReadonlyArray<{ id: string; label: string; x: number; z: number }>,
    dropZones: ReadonlyArray<{ id: string; label: string; x: number; z: number; family: MobFamilyId }>,
    vanHeat01: number,
  ): GeneratedRunPlan {
    this.runCounter++;

    const eligibleDealers = dealers.filter((d) => d.id !== this.lastDealerId);
    const dealerPool = eligibleDealers.length > 0 ? eligibleDealers : dealers;
    const dealer = dealerPool[Math.floor(this.rand() * dealerPool.length)];
    this.lastDealerId = dealer.id;

    const eligibleDrops = dropZones.filter((dz) => dz.id !== this.lastDropId);
    const dropPool = eligibleDrops.length > 0 ? eligibleDrops : dropZones;
    const drop = dropPool[Math.floor(this.rand() * dropPool.length)];
    this.lastDropId = drop.id;

    const buyer = buyers[Math.floor(this.rand() * buyers.length)];
    const cornerOwner = this.getCornerOwner(drop.x, drop.z);
    const family: MobFamilyId = this.rand() < 0.65 ? drop.family : cornerOwner;
    const ledger = this.ledgers[family];

    // Weight personality by family ledger & heat
    let personality: ReceiverPersonality;
    if (ledger.suspicion > 42 || ledger.skimDebt > 25) {
      personality = this.rand() < 0.6 ? 'sharp' : 'hot';
    } else {
      personality = PERSONALITIES[Math.floor(this.rand() * PERSONALITIES.length)];
    }

    const units = 4 + Math.floor(this.rand() * 4); // 4..7 bricks
    const unitValue = 125 + Math.floor(this.rand() * 35);
    const expectedCash = units * unitValue;
    const payout = Math.round(180 + units * 28 + ledger.trust * 0.9);

    const turfFriction = cornerOwner !== family ? 0.14 : 0.0;
    const suspFactor = (ledger.suspicion / 100) * 0.28 + (ledger.bloodDebt / 100) * 0.22;
    const heatFactor = vanHeat01 * 0.14 + this.getHeat01() * 0.14;
    const goSouthChance = THREE.MathUtils.clamp(
      0.12 + turfFriction + suspFactor + heatFactor + this.rand() * 0.10,
      0.10,
      0.68,
    );

    const pressureTag =
      goSouthChance > 0.42
        ? 'НАПРЯЖЁННАЯ ТОЧКА'
        : cornerOwner !== family
          ? 'ЧУЖАЯ ТЕРРИТОРИЯ'
          : 'ЧИСТЫЙ МАРШРУТ';

    return {
      runIndex: this.runCounter,
      family,
      dealerId: dealer.id,
      dealerLabel: dealer.label,
      buyerId: buyer.id,
      buyerLabel: buyer.label,
      dropZoneId: drop.id,
      dropZoneLabel: drop.label,
      personality,
      units,
      expectedCash,
      payout,
      goSouthChance,
      routePressureLabel: pressureTag,
    };
  }

  /**
   * Resolves a street deal / buyer handoff with AI probability (Item 29).
   * Returns 'clean' | 'short_argument' | 'ambush' | 'interrupted'.
   */
  resolveDealOutcome(
    family: MobFamilyId,
    personality: ReceiverPersonality,
    missingFrac: number,
    goSouthChance: number,
  ): 'clean' | 'short_argument' | 'ambush' | 'interrupted' {
    const roll = this.rand();
    if (missingFrac > 0.06) {
      if (personality === 'sharp' || personality === 'hot') {
        if (roll < 0.55) return 'short_argument';
        return 'ambush';
      }
      if (missingFrac > 0.28 && roll < 0.5) return 'short_argument';
    }

    const ledger = this.ledgers[family];
    const hostilityBoost = ledger.hostile ? 0.35 : 0;
    const totalSouth = THREE.MathUtils.clamp(goSouthChance + hostilityBoost, 0.08, 0.85);
    if (roll < totalSouth * 0.45) return 'ambush';
    if (roll < totalSouth * 0.78) return 'short_argument';
    if (roll < totalSouth) return 'interrupted';
    return 'clean';
  }

  /** Allow an immediate test trigger hook or standard 10..20 min randomized scheduling */
  scheduleNextBombAttack(): void {
    this.bombAttackTimer = 600 + this.rand() * 600; // 10..20 minutes
  }

  step(
    dt: number,
    playerExposedInPublic: boolean,
    sniperWaveActive: boolean,
    bombActive: boolean,
    signalsOut: DirectorFrameSignals,
  ): void {
    signalsOut.triggerSniperWave = false;
    signalsOut.triggerBombAttack = false;
    signalsOut.triggerStalkerSpawn = false;
    signalsOut.radioNewsKind = 'none';
    signalsOut.radioNewsDetail = undefined;

    // 1. Heat cool-down when out of fire/public chaos
    if (!playerExposedInPublic) {
      this.outOfSightSec += dt;
      if (this.outOfSightSec > 6.0 && this.heat > 0) {
        this.heat = Math.max(0, this.heat - dt * 2.2);
      }
    } else {
      this.outOfSightSec = 0;
    }

    // 2. Unannounced Sniper Waves — max 120s gap between waves (Item 17)
    if (!sniperWaveActive) {
      this.sniperWaveTimer -= dt;
      if (this.sniperWaveTimer <= 0) {
        signalsOut.triggerSniperWave = true;
        // Max 2 minutes (120s) gap before the next wave rolls
        this.sniperWaveTimer = 42 + this.rand() * 76; // 42..118s (< 120s hard cap)
      }
    }

    // 3. Terrorist Attack Event Scheduler — randomized 10..20 minutes (Item 26)
    if (!bombActive) {
      this.bombAttackTimer -= dt;
      if (this.bombAttackTimer <= 0) {
        signalsOut.triggerBombAttack = true;
        this.scheduleNextBombAttack();
      }
    }

    // 4. Stalker patrol check (Item 18)
    this.stalkerCheckTimer -= dt;
    if (this.stalkerCheckTimer <= 0) {
      signalsOut.triggerStalkerSpawn = true;
      this.stalkerCheckTimer = 48 + this.rand() * 45;
    }

    // 5. Autonomous Gang Corner Turf Clash (Item 32)
    this.turfClashTimer -= dt;
    if (this.turfClashTimer <= 0) {
      this.turfClashTimer = 55 + this.rand() * 55;
      const corner = this.corners[Math.floor(this.rand() * this.corners.length)];
      const fams: MobFamilyId[] = ['voronov', 'korsakov', 'sokolov'];
      const challengers = fams.filter((f) => f !== corner.owner);
      const nextOwner = challengers[Math.floor(this.rand() * challengers.length)];
      if (this.rand() < 0.62) {
        corner.owner = nextOwner;
        corner.contestedTimer = 18;
        signalsOut.radioNewsKind = 'turf';
        signalsOut.radioNewsDetail = {
          name: corner.enLabel,
          family: FAMILY_META[nextOwner].en,
        };
      }
    }

    for (let i = 0; i < this.corners.length; i++) {
      if (this.corners[i].contestedTimer > 0) {
        this.corners[i].contestedTimer = Math.max(0, this.corners[i].contestedTimer - dt);
      }
    }

    // 6. Occasional ambient Vesti Kalugi radio chatter about district heat
    this.radioChatterTimer -= dt;
    if (this.radioChatterTimer <= 0) {
      this.radioChatterTimer = 80 + this.rand() * 70;
      if (this.heat > 45) {
        subtitleBus.playBank('radio_vesti', {
          volume: 0.45,
          minCooldownMs: 25000,
          customEn: 'Vesti Kalugi: Police patrols are sweeping the avenues after recent gunfire.',
        });
      }
    }
  }

  getVanAppearanceBias(carryingProduct: boolean, cash: number): number {
    const maxSusp = Math.max(
      this.ledgers.voronov.suspicion,
      this.ledgers.korsakov.suspicion,
      this.ledgers.sokolov.suspicion,
    );
    const cashBias = THREE.MathUtils.clamp(cash / 1500, 0, 0.35);
    const prodBias = carryingProduct ? 0.38 : 0;
    return THREE.MathUtils.clamp(0.10 + cashBias + prodBias + (maxSusp / 100) * 0.35, 0.05, 1.0);
  }
}
