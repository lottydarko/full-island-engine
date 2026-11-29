// THE CITYSCAPE — Crime economy, 3-family hidden ledger, delivery runs with
// 4 Receiver personalities (Sharp / Sloppy / Hot / Cold), mid-route physical
// skimming, Personal Stash + Overdrive/Comedown, street poaching escalation,
// street Dealers, and working Supermarket cigarette counter ($45 / pack).

import * as THREE from 'three';
import type {
  CityscapeMapResult,
  CityscapeNpcSlot,
} from '../lab/cityscapeMap';
import { arenaAudio } from './arenaAudio';
import { CityscapeAI, type GeneratedRunPlan } from './cityscapeAi';
import type { ShooterFaction } from './enemyShooters';
import { subtitleBus } from './subtitles';

export type DealOutcomeKind = 'clean' | 'short_argument' | 'ambush' | 'interrupted';

export type MobFamilyId = 'voronov' | 'korsakov' | 'sokolov';
export type ReceiverPersonality = 'sharp' | 'sloppy' | 'hot' | 'cold';
export type DeliveryStage = 'none' | 'carrying_product' | 'carrying_cash';

export interface EconomyActorHooks {
  getActorPos?: (id: string) => { x: number; y: number; z: number } | null;
  onDealAnim?: (id: string) => void;
  onDealAmbush?: (x: number, y: number, z: number, family: MobFamilyId) => void;
}

export interface EconomyContextPrompt {
  kind:
    | 'associate_start'
    | 'associate_deliver'
    | 'drop_handoff'
    | 'supermarket_buy'
    | 'dealer_sell'
    | 'buyer_sell'
    | 'trunk_store'
    | 'trunk_take';
  label: string;
  targetId?: string;
}

export interface CityscapeEconomySnapshot {
  cash: number;
  trunkCash: number;
  stashUnits: number;
  deliveryStage: DeliveryStage;
  targetZoneLabel: string | null;
  overdriveSec: number;
  comedownSec: number;
  skimProgress01: number;
  snatchHeat01: number;
  statusBanner: string | null;
  activePrompt: EconomyContextPrompt | null;
}

export const CIG_PACK_PRICE = 45;
export const OVERDRIVE_DURATION_SEC = 30.0;
export const COMEDOWN_DURATION_SEC = 20.0;
export const SKIM_HOLD_SEC = 2.1;

export class CityscapeEconomy {
  readonly root = new THREE.Group();
  readonly ai: CityscapeAI;
  private map: CityscapeMapResult;
  private actorHooks: EconomyActorHooks = {};
  private disposables: Array<{ dispose: () => void }> = [];

  private cash = 120;
  private stashUnits = 1;
  private deliveryStage: DeliveryStage = 'none';
  private activeRun: GeneratedRunPlan | null = null;
  private activeDropIndex = 0;
  private activePersonality: ReceiverPersonality = 'sloppy';
  private bagUnits = 0;
  private expectedCash = 0;
  private bagCash = 0;
  private skimmedCashThisRun = 0;
  private skimmedUnitsThisRun = 0;
  private productInTrunkCarKey: string | null = null;

  private skimHoldSec = 0;
  private overdriveTimer = 0;
  private comedownTimer = 0;
  private statusBanner: string | null = null;
  private statusBannerUntil = 0;

  constructor(map: CityscapeMapResult, ai?: CityscapeAI, hooks?: EconomyActorHooks) {
    this.map = map;
    this.ai = ai ?? new CityscapeAI();
    if (hooks) this.actorHooks = hooks;
    this.root.name = 'CityscapeEconomyNpcs';
  }

  setActorHooks(hooks: EconomyActorHooks) {
    this.actorHooks = hooks;
  }

  private getSlotPos(id: string, fallback: { x: number; y: number; z: number }): { x: number; y: number; z: number } {
    return this.actorHooks.getActorPos?.(id) ?? fallback;
  }

  private setBanner(text: string) {
    this.statusBanner = text;
    this.statusBannerUntil = performance.now() + 3400;
  }

  private spreadGossip(sourceFamily: MobFamilyId, suspicionDelta: number, bloodDelta: number) {
    this.ai.recordGossip(sourceFamily, suspicionDelta, bloodDelta);
  }

  isFactionHostile(faction: ShooterFaction): boolean {
    if (faction === 'rival') return true;
    if (faction === 'friendly') return false;
    return this.ai.isFamilyHostile(faction);
  }

  recordFactionKill(faction: ShooterFaction, inPublicOrWitnessed: boolean) {
    if (faction === 'friendly' || faction === 'rival') return;
    const mult = inPublicOrWitnessed ? 1.0 : 0.45;
    this.ai.recordGossip(faction, 18 * mult, 28 * mult);
    this.ai.addHeat(inPublicOrWitnessed ? 18 : 8);
  }

  recordCivilianCarjack(nearestFamily: MobFamilyId = 'voronov') {
    this.ai.recordGossip(nearestFamily, 9, 4);
    this.ai.addHeat(10);
  }

  onCapturedBySnatchVan() {
    this.cash = Math.max(0, Math.round(this.cash * 0.6));
    if (this.deliveryStage !== 'none') {
      this.deliveryStage = 'none';
      this.bagCash = 0;
      this.bagUnits = 0;
      this.productInTrunkCarKey = null;
      const drop = this.map.trunkDropZones[this.activeDropIndex];
      if (drop) this.ai.recordGossip(drop.family, 15, 0);
      this.setBanner('ГРУЗ ПОТЕРЯН · ОЧНУЛСЯ В ПОДЗЕМКЕ');
    } else {
      this.setBanner('ВЫБРАЛСЯ В ПОДЗЕМКЕ');
    }
  }

  getSnatchHeat01(): number {
    const base = this.ai.getVanAppearanceBias(this.deliveryStage !== 'none', this.cash);
    const carryHeat =
      this.deliveryStage === 'carrying_cash'
        ? 0.24
        : this.deliveryStage === 'carrying_product'
          ? 0.18
          : 0;
    return THREE.MathUtils.clamp(base + carryHeat, 0, 1);
  }

  isCarryingPhysicalProduct(): boolean {
    return this.deliveryStage === 'carrying_product' && !this.productInTrunkCarKey && this.bagUnits > 0;
  }

  getProductInTrunkCarKey(): string | null {
    return this.productInTrunkCarKey;
  }

  onProductStoredInTrunk(carKey: string): void {
    this.productInTrunkCarKey = carKey;
    this.setBanner('ТОВАР УБРАН В БАГАЖНИК');
  }

  onProductTakenFromTrunk(): void {
    this.productInTrunkCarKey = null;
    this.setBanner('ТОВАР В РУКАХ — НЕСИ ПОКУПАТЕЛЮ');
  }

  getActiveTargetZone(): { id: string; label: string; x: number; y: number; z: number } | null {
    if (this.deliveryStage === 'carrying_product') {
      const dz = this.map.trunkDropZones[this.activeDropIndex];
      return dz ? { id: dz.id, label: dz.label, x: dz.x, y: dz.y, z: dz.z } : null;
    }
    if (this.deliveryStage === 'carrying_cash') {
      const a = this.getSlotPos('friendly_associate', this.map.friendlyAssociatePos);
      return { id: 'safehouse', label: 'ВЕРНУТЬ НАЛ В ШТАБ', x: a.x, y: a.y, z: a.z };
    }
    return null;
  }

  findPrompt(
    px: number,
    py: number,
    pz: number,
    nearbyCarKey: string | null,
    nearbyTrunkCash: number,
  ): EconomyContextPrompt | null {
    const a = this.getSlotPos('friendly_associate', this.map.friendlyAssociatePos);
    if (Math.abs(py - a.y) < 2.2 && (px - a.x) ** 2 + (pz - a.z) ** 2 < 2.9 * 2.9) {
      if (this.deliveryStage === 'none') {
        return { kind: 'associate_start', label: '[X / E] ВЗЯТЬ ПОСЫЛКУ НА ТОЧКУ' };
      }
      if (this.deliveryStage === 'carrying_cash') {
        return { kind: 'associate_deliver', label: '[X / E] СДАТЬ КАССУ СВЯЗНОМУ' };
      }
    }

    if (this.deliveryStage === 'carrying_product' && !this.productInTrunkCarKey) {
      const dz = this.map.trunkDropZones[this.activeDropIndex];
      if (dz && Math.abs(py - dz.y) < 2.2 && (px - dz.x) ** 2 + (pz - dz.z) ** 2 < 3.4 * 3.4) {
        return { kind: 'drop_handoff', label: `[X / E] СБРОСИТЬ ТОВАР · ${dz.label}`, targetId: dz.id };
      }
    }

    const sc = this.map.supermarketCounterPos;
    if (Math.abs(py - sc.y) < 2.2 && (px - sc.x) ** 2 + (pz - sc.z) ** 2 < 2.8 * 2.8) {
      return { kind: 'supermarket_buy', label: `[X / E] КУПИТЬ ПАЧКУ СИГАРЕТ ($${CIG_PACK_PRICE})` };
    }

    for (const d of this.map.dealerSpots) {
      const dp = this.getSlotPos(d.id, d);
      if (Math.abs(py - dp.y) < 2.2 && (px - dp.x) ** 2 + (pz - dp.z) ** 2 < 2.9 * 2.9) {
        if (this.stashUnits > 0) {
          return { kind: 'dealer_sell', label: '[X / E] СЛИТЬ ЗАНАЧКУ СКУПЩИКУ (+$160)', targetId: d.id };
        }
      }
    }

    for (const b of this.map.buyerSpots) {
      const bp = this.getSlotPos(b.id, b);
      if (Math.abs(py - bp.y) < 2.2 && (px - bp.x) ** 2 + (pz - bp.z) ** 2 < 2.9 * 2.9) {
        if (this.stashUnits > 0) {
          return { kind: 'buyer_sell', label: '[X / E] ПРОДАТЬ НА УЛИЦЕ (+$240)', targetId: b.id };
        }
      }
    }

    if (nearbyCarKey) {
      if (nearbyTrunkCash > 0) {
        return { kind: 'trunk_take', label: `[X / E] ЗАБРАТЬ ИЗ БАГАЖНИКА ($${nearbyTrunkCash})`, targetId: nearbyCarKey };
      }
      if (this.cash >= 100) {
        return { kind: 'trunk_store', label: '[K] УБРАТЬ НАЛ В БАГАЖНИК ($100)', targetId: nearbyCarKey };
      }
    }

    return null;
  }

  /** Execute context interaction [X/E]. Returns outcomes for Director (cigs bought, cash stored/taken, etc). */
  executePrompt(
    prompt: EconomyContextPrompt,
    opts?: {
      onBuyCigPack?: () => void;
      onStoreTrunkCash?: (carKey: string, amount: number) => boolean;
      onTakeTrunkCash?: (carKey: string) => number;
    },
  ): boolean {
    if (prompt.kind === 'associate_start' && this.deliveryStage === 'none') {
      const run = this.ai.generateRun(
        this.map.dealerSpots,
        this.map.buyerSpots,
        this.map.trunkDropZones,
        this.getSnatchHeat01(),
      );
      this.activeRun = run;
      const dropIdx = this.map.trunkDropZones.findIndex((z) => z.id === run.dropZoneId);
      this.activeDropIndex = dropIdx >= 0 ? dropIdx : 0;
      this.activePersonality = run.personality;
      this.deliveryStage = 'carrying_product';
      this.bagUnits = run.units;
      this.expectedCash = run.expectedCash;
      this.bagCash = 0;
      this.skimmedCashThisRun = 0;
      this.skimmedUnitsThisRun = 0;
      this.productInTrunkCarKey = null;
      this.actorHooks.onDealAnim?.('friendly_associate');
      const dz = this.map.trunkDropZones[this.activeDropIndex];
      this.setBanner(`ДОСТАВКА: ${dz.label}`);
      subtitleBus.playBank('dealer_offer', { priority: true });
      arenaAudio.play('cash_count');
      return true;
    }

    if (prompt.kind === 'drop_handoff' && this.deliveryStage === 'carrying_product') {
      const dz = this.map.trunkDropZones[this.activeDropIndex];
      const runUnits = this.activeRun?.units ?? 5;
      const runCash = this.activeRun?.expectedCash ?? 640;
      const deliveredFrac = THREE.MathUtils.clamp(this.bagUnits / Math.max(1, runUnits), 0.15, 1);
      const outcome: DealOutcomeKind = this.ai.resolveDealOutcome(
        dz.family,
        this.activePersonality,
        1 - deliveredFrac,
        this.activeRun?.goSouthChance ?? 0.16,
      );
      this.actorHooks.onDealAnim?.(dz.id);
      if (outcome === 'ambush') {
        this.deliveryStage = 'none';
        this.bagCash = 0;
        this.bagUnits = 0;
        this.ai.addHeat(16);
        subtitleBus.playBank('deal_south', { priority: true });
        this.setBanner('ЗАСАДА НА СДЕЛКЕ! СТВОЛЫ К БОЮ!');
        this.actorHooks.onDealAmbush?.(dz.x, dz.y, dz.z, dz.family);
        return true;
      }
      this.expectedCash = Math.round(runCash * deliveredFrac);
      this.bagCash = this.expectedCash;
      this.deliveryStage = 'carrying_cash';
      arenaAudio.play('cash_count');
      if (outcome === 'short_argument') {
        subtitleBus.announceFragment('receiver_skim', { amount: Math.max(120, runCash - this.bagCash) });
        this.setBanner(`ПРИЁМЩИК НЕДОВОЛЕН · НАЛ $${this.bagCash}`);
      } else if (outcome === 'interrupted') {
        subtitleBus.playBank('deal_south', { priority: true });
        this.setBanner(`ПЕРЕСТРЕЛКА НА ТОЧКЕ · НАЛ $${this.bagCash}`);
      } else {
        subtitleBus.playBank('receiver_clean', { priority: true });
        this.setBanner(`НАЛ НА РУКАХ: $${this.bagCash} — ВЕРНИ В ШТАБ`);
      }
      return true;
    }

    if (prompt.kind === 'associate_deliver' && this.deliveryStage === 'carrying_cash') {
      const dz = this.map.trunkDropZones[this.activeDropIndex];
      const expectedFull = this.activeRun?.expectedCash ?? 640;
      const missingFrac = THREE.MathUtils.clamp(
        (expectedFull - this.bagCash) / Math.max(1, expectedFull),
        0,
        1,
      );
      const payout = this.activeRun?.payout ?? 220;
      this.cash += payout;
      arenaAudio.play('cash_count');
      this.actorHooks.onDealAnim?.('friendly_associate');

      const p = this.activePersonality;
      if (missingFrac <= 0.01) {
        this.ai.recordCleanRun(dz.family);
        subtitleBus.playBank('receiver_clean', { priority: true });
        this.setBanner(`ЧИСТАЯ РАБОТА +$${payout}`);
      } else if (p === 'sharp') {
        if (missingFrac > 0.06) {
          this.ai.recordGossip(dz.family, 34, 18);
          subtitleBus.announceFragment('receiver_skim', { amount: expectedFull - this.bagCash });
          this.setBanner(`ПРИЁМЩИК ПРОСЕК НЕДОСТАЧУ · +$${Math.round(payout * 0.4)}`);
          this.cash -= Math.round(payout * 0.6);
        } else {
          this.setBanner(`ПРОНЕСЛО +$${payout}`);
        }
      } else if (p === 'sloppy') {
        if (missingFrac <= 0.30) {
          this.setBanner(`ПРИНЯТО БЕЗ ВОПРОСОВ +$${payout}`);
        } else {
          this.ai.recordGossip(dz.family, 18, 6);
          this.setBanner(`СЛИШКОМ МНОГО ПРОПАЛО · +$${payout}`);
        }
      } else if (p === 'hot') {
        if (missingFrac > 0.08) {
          this.ai.recordGossip(dz.family, 30, 12);
          subtitleBus.playBank('deal_south', { priority: true });
          this.setBanner(`НЕРВНЫЙ ПРИЁМЩИК ПОДНЯЛ ТРЕВОГУ!`);
        } else {
          this.setBanner(`СДАНО +$${payout}`);
        }
      } else {
        if (missingFrac > 0.08) {
          this.ai.recordGossip(dz.family, 16, 26);
          this.setBanner(`СДАНО · МОЛЧА ЗАПИСАНО В ДОЛГ`);
        } else {
          this.setBanner(`СДАНО +$${payout}`);
        }
      }

      this.deliveryStage = 'none';
      this.activeRun = null;
      this.bagUnits = 0;
      this.bagCash = 0;
      this.skimmedCashThisRun = 0;
      this.skimmedUnitsThisRun = 0;
      this.productInTrunkCarKey = null;
      return true;
    }

    if (prompt.kind === 'supermarket_buy') {
      if (this.cash < CIG_PACK_PRICE) {
        this.setBanner(`НУЖНО $${CIG_PACK_PRICE} НА СИГАРЕТЫ`);
        return false;
      }
      this.cash -= CIG_PACK_PRICE;
      opts?.onBuyCigPack?.();
      arenaAudio.play('cash_count');
      this.setBanner('КУПЛЕНА ПАЧКА СИГАРЕТ (7 ШТ.)');
      return true;
    }

    if (prompt.kind === 'dealer_sell' && this.stashUnits > 0) {
      this.stashUnits--;
      this.cash += 160;
      if (prompt.targetId) this.actorHooks.onDealAnim?.(prompt.targetId);
      arenaAudio.play('cash_count');
      this.setBanner('СКУПЩИК ЗАБРАЛ ЗАНАЧКУ +$160');
      return true;
    }

    if (prompt.kind === 'buyer_sell' && this.stashUnits > 0) {
      this.stashUnits--;
      this.cash += 240;
      if (prompt.targetId) this.actorHooks.onDealAnim?.(prompt.targetId);
      arenaAudio.play('cash_count');
      const idx = this.map.buyerSpots.findIndex((b) => b.id === prompt.targetId);
      const fam: MobFamilyId = idx === 0 ? 'voronov' : idx === 1 ? 'korsakov' : 'sokolov';
      const { poachCount, ruName } = this.ai.recordPoach(fam);
      if (poachCount <= 1) {
        this.ai.recordGossip(fam, 10, 0);
        this.setBanner('ПРОДАНО НА ЧУЖОЙ ТОЧКЕ +$240');
      } else if (poachCount === 2) {
        this.ai.recordGossip(fam, 28, 12);
        this.setBanner(`СЕМЬЯ ${ruName} ПРЕДУПРЕЖДАЕТ!`);
      } else {
        this.ai.recordGossip(fam, 42, 35);
        this.setBanner(`ВЕНДЕТТА! ${ruName} ОХОТЯТСЯ ЗА ТОБОЙ`);
      }
      return true;
    }

    if (prompt.kind === 'trunk_take' && prompt.targetId && opts?.onTakeTrunkCash) {
      const taken = opts.onTakeTrunkCash(prompt.targetId);
      if (taken > 0) {
        this.cash += taken;
        arenaAudio.play('cash_count');
        this.setBanner(`ИЗ БАГАЖНИКА +$${taken}`);
        return true;
      }
    }

    if (prompt.kind === 'trunk_store' && prompt.targetId && opts?.onStoreTrunkCash && this.cash >= 100) {
      if (opts.onStoreTrunkCash(prompt.targetId, 100)) {
        this.cash -= 100;
        arenaAudio.play('cash_count');
        this.setBanner('В БАГАЖНИК УБРАНО $100');
        return true;
      }
    }

    return false;
  }

  /** Mid-route physical skimming while standing exposed on foot (hold key). Returns true if skimming active. */
  updateSkimHold(dt: number, holdingSkim: boolean, inVehicle: boolean): { active: boolean; progress01: number } {
    if (!holdingSkim || inVehicle || this.deliveryStage === 'none') {
      this.skimHoldSec = Math.max(0, this.skimHoldSec - dt * 2.5);
      return { active: false, progress01: 0 };
    }
    this.skimHoldSec += dt;
    const progress01 = THREE.MathUtils.clamp(this.skimHoldSec / SKIM_HOLD_SEC, 0, 1);
    if (this.skimHoldSec >= SKIM_HOLD_SEC) {
      this.skimHoldSec = 0;
      if (this.deliveryStage === 'carrying_product' && this.bagUnits > 1) {
        this.bagUnits -= 1;
        this.stashUnits += 1;
        this.skimmedUnitsThisRun += 1;
        arenaAudio.play('cash_count');
        this.setBanner('ОТЛОЖИЛ ЕДИНИЦУ В ЗАНАЧКУ');
      } else if (this.deliveryStage === 'carrying_cash' && this.bagCash >= 160) {
        this.bagCash -= 160;
        this.cash += 160;
        this.skimmedCashThisRun += 160;
        arenaAudio.play('cash_count');
        this.setBanner('ОТЩИПНУЛ $160 ИЗ СУМКИ');
      } else {
        this.setBanner('СУМКА УЖЕ НА ПРЕДЕЛЕ');
      }
    }
    return { active: true, progress01 };
  }

  /** Consume 1 Stash unit anywhere -> 2x cigarette dopamine + Overdrive (>100%). */
  tryUseStash(applyDopamine: (delta: number, maxCap: number) => void): boolean {
    if (this.stashUnits <= 0) return false;
    this.stashUnits--;
    applyDopamine(72, 155);
    this.overdriveTimer = OVERDRIVE_DURATION_SEC;
    this.comedownTimer = 0;
    arenaAudio.play('stash_use');
    this.setBanner('ФОРСАЖ АКТИВЕН · 2x ДОФАМИН');
    return true;
  }

  update(dt: number) {
    if (this.overdriveTimer > 0) {
      this.overdriveTimer = Math.max(0, this.overdriveTimer - dt);
      if (this.overdriveTimer === 0) {
        this.comedownTimer = COMEDOWN_DURATION_SEC;
        this.setBanner('ОТХОДНЯК...');
      }
    } else if (this.comedownTimer > 0) {
      this.comedownTimer = Math.max(0, this.comedownTimer - dt);
    }
  }

  getStashState() {
    return {
      stashUnits: this.stashUnits,
      inOverdrive: this.overdriveTimer > 0,
      overdriveSec: this.overdriveTimer,
      inComedown: this.comedownTimer > 0,
      comedownSec: this.comedownTimer,
      cash: this.cash,
      deliveryStage: this.deliveryStage,
      bagCash: this.bagCash,
      bagUnits: this.bagUnits,
      activePersonality: this.activePersonality,
    };
  }

  getSnapshot(trunkCash: number, activePrompt: EconomyContextPrompt | null): CityscapeEconomySnapshot {
    const target = this.getActiveTargetZone();
    return {
      cash: this.cash,
      trunkCash,
      stashUnits: this.stashUnits,
      deliveryStage: this.deliveryStage,
      targetZoneLabel: target ? target.label : null,
      overdriveSec: Math.ceil(this.overdriveTimer),
      comedownSec: Math.ceil(this.comedownTimer),
      skimProgress01: THREE.MathUtils.clamp(this.skimHoldSec / SKIM_HOLD_SEC, 0, 1),
      snatchHeat01: this.getSnatchHeat01(),
      statusBanner: this.statusBanner && performance.now() < this.statusBannerUntil ? this.statusBanner : null,
      activePrompt,
    };
  }

  // Test/debug hook to inspect ledger personality / values in headless verification
  getDebugLedgers() {
    return {
      ledgers: this.ai.getLedgers(),
      personality: this.activePersonality,
      skimmedCashThisRun: this.skimmedCashThisRun,
      skimmedUnitsThisRun: this.skimmedUnitsThisRun,
      bagCash: this.bagCash,
      bagUnits: this.bagUnits,
    };
  }

  dispose() {
    for (const d of this.disposables) d.dispose();
    this.root.clear();
  }
}
