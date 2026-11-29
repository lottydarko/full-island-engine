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
import type { ShooterFaction } from './enemyShooters';

export type MobFamilyId = 'voronov' | 'korsakov' | 'sokolov';
export type ReceiverPersonality = 'sharp' | 'sloppy' | 'hot' | 'cold';
export type DeliveryStage = 'none' | 'carrying_product' | 'carrying_cash';

interface FamilyLedger {
  id: MobFamilyId;
  label: string;
  trust: number;       // 0..100 (hidden)
  suspicion: number;   // 0..100 (hidden — NEVER printed on HUD)
  bloodDebt: number;   // 0..100 (hidden)
  poachCount: number;
  hostile: boolean;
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

interface WorldNpcVisual {
  id: string;
  kind: 'associate' | 'dealer' | 'buyer' | 'drop';
  x: number;
  y: number;
  z: number;
  yaw: number;
  label: string;
  family?: MobFamilyId;
  group: THREE.Group;
}

const PERSONALITIES: readonly ReceiverPersonality[] = ['sharp', 'sloppy', 'hot', 'cold'];

export const CIG_PACK_PRICE = 45;
export const OVERDRIVE_DURATION_SEC = 30.0;
export const COMEDOWN_DURATION_SEC = 20.0;
export const SKIM_HOLD_SEC = 2.1;

export class CityscapeEconomy {
  readonly root = new THREE.Group();
  private map: CityscapeMapResult;
  private visuals: WorldNpcVisual[] = [];
  private disposables: Array<{ dispose: () => void }> = [];

  private ledgers: Record<MobFamilyId, FamilyLedger> = {
    voronov: { id: 'voronov', label: 'ВОРОНОВЫ', trust: 58, suspicion: 6, bloodDebt: 0, poachCount: 0, hostile: false },
    korsakov: { id: 'korsakov', label: 'КОРСАКОВЫ', trust: 54, suspicion: 8, bloodDebt: 0, poachCount: 0, hostile: false },
    sokolov: { id: 'sokolov', label: 'СОКОЛОВЫ', trust: 52, suspicion: 10, bloodDebt: 0, poachCount: 0, hostile: false },
  };

  private cash = 120;
  private stashUnits = 1;
  private deliveryStage: DeliveryStage = 'none';
  private activeDropIndex = 0;
  private activePersonality: ReceiverPersonality = 'sloppy';
  private runCount = 0;
  private bagUnits = 0;
  private expectedCash = 0;
  private bagCash = 0;
  private skimmedCashThisRun = 0;
  private skimmedUnitsThisRun = 0;

  private skimHoldSec = 0;
  private overdriveTimer = 0;
  private comedownTimer = 0;
  private statusBanner: string | null = null;
  private statusBannerUntil = 0;

  constructor(map: CityscapeMapResult) {
    this.map = map;
    this.root.name = 'CityscapeEconomyNpcs';
    this.buildNpcVisuals();
  }

  private buildNpcVisuals() {
    const bodyGeo = new THREE.BoxGeometry(0.42, 0.72, 0.24);
    const headGeo = new THREE.BoxGeometry(0.22, 0.24, 0.22);
    const legGeo = new THREE.BoxGeometry(0.16, 0.68, 0.18);
    this.disposables.push(bodyGeo, headGeo, legGeo);

    const skinMat = new THREE.MeshStandardMaterial({ color: 0xc29e86, roughness: 0.72 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x161a20, roughness: 0.85 });
    const assocMat = new THREE.MeshStandardMaterial({ color: 0x1e4d32, roughness: 0.7 });
    const dealerMat = new THREE.MeshStandardMaterial({ color: 0x3b2f4a, roughness: 0.75 });
    const buyerMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 });
    const dropMat = new THREE.MeshStandardMaterial({ color: 0x451a1a, roughness: 0.75 });
    this.disposables.push(skinMat, pantsMat, assocMat, dealerMat, buyerMat, dropMat);

    const spawnVisual = (
      id: string,
      kind: WorldNpcVisual['kind'],
      x: number,
      y: number,
      z: number,
      yaw: number,
      label: string,
      coatMat: THREE.Material,
      family?: MobFamilyId,
    ) => {
      const g = new THREE.Group();
      g.position.set(x, y, z);
      g.rotation.y = yaw;
      const legL = new THREE.Mesh(legGeo, pantsMat);
      legL.position.set(-0.1, 0.34, 0);
      const legR = new THREE.Mesh(legGeo, pantsMat);
      legR.position.set(0.1, 0.34, 0);
      const torso = new THREE.Mesh(bodyGeo, coatMat);
      torso.position.set(0, 1.04, 0);
      const head = new THREE.Mesh(headGeo, skinMat);
      head.position.set(0, 1.54, 0);
      g.add(legL, legR, torso, head);
      this.root.add(g);
      this.visuals.push({ id, kind, x, y, z, yaw, label, family, group: g });
    };

    const a = this.map.friendlyAssociatePos;
    spawnVisual('friendly_associate', 'associate', a.x, a.y, a.z, a.yaw, 'СВЯЗНОЙ', assocMat);

    for (const d of this.map.dealerSpots) {
      spawnVisual(d.id, 'dealer', d.x, d.y, d.z, d.yaw, d.label, dealerMat);
    }
    for (let i = 0; i < this.map.buyerSpots.length; i++) {
      const b: CityscapeNpcSlot = this.map.buyerSpots[i];
      const fam: MobFamilyId = i === 0 ? 'voronov' : i === 1 ? 'korsakov' : 'sokolov';
      spawnVisual(b.id, 'buyer', b.x, b.y, b.z, b.yaw, b.label, buyerMat, fam);
    }
    for (const dz of this.map.trunkDropZones) {
      spawnVisual(dz.id, 'drop', dz.x, dz.y, dz.z, 0, dz.label, dropMat, dz.family);
    }
  }

  private setBanner(text: string) {
    this.statusBanner = text;
    this.statusBannerUntil = performance.now() + 3400;
  }

  private spreadGossip(sourceFamily: MobFamilyId, suspicionDelta: number, bloodDelta: number) {
    const fams: MobFamilyId[] = ['voronov', 'korsakov', 'sokolov'];
    const src = this.ledgers[sourceFamily];
    src.suspicion = THREE.MathUtils.clamp(src.suspicion + suspicionDelta, 0, 100);
    src.bloodDebt = THREE.MathUtils.clamp(src.bloodDebt + bloodDelta, 0, 100);
    src.trust = THREE.MathUtils.clamp(src.trust - suspicionDelta * 0.45 - bloodDelta * 0.6, 0, 100);
    if (src.suspicion >= 68 || src.bloodDebt >= 55) src.hostile = true;

    for (const other of fams) {
      if (other === sourceFamily) continue;
      const o = this.ledgers[other];
      // Partial gossip spillover across underground channels
      o.suspicion = THREE.MathUtils.clamp(o.suspicion + suspicionDelta * 0.32, 0, 100);
      o.bloodDebt = THREE.MathUtils.clamp(o.bloodDebt + bloodDelta * 0.2, 0, 100);
      if (o.bloodDebt >= 70) o.hostile = true;
    }
  }

  isFactionHostile(faction: ShooterFaction): boolean {
    if (faction === 'rival') return true;
    if (faction === 'friendly') return false;
    return this.ledgers[faction]?.hostile ?? false;
  }

  recordFactionKill(faction: ShooterFaction, inPublicOrWitnessed: boolean) {
    if (faction === 'friendly' || faction === 'rival') return;
    const mult = inPublicOrWitnessed ? 1.0 : 0.45;
    this.spreadGossip(faction, 18 * mult, 28 * mult);
  }

  recordCivilianCarjack(nearestFamily: MobFamilyId = 'voronov') {
    this.spreadGossip(nearestFamily, 9, 4);
  }

  onCapturedBySnatchVan() {
    this.cash = Math.max(0, Math.round(this.cash * 0.6));
    if (this.deliveryStage !== 'none') {
      this.deliveryStage = 'none';
      this.bagCash = 0;
      this.bagUnits = 0;
      const drop = this.map.trunkDropZones[this.activeDropIndex];
      if (drop) this.spreadGossip(drop.family, 15, 0);
      this.setBanner('ГРУЗ ПОТЕРЯН · ОЧНУЛСЯ В ПОДЗЕМКЕ');
    } else {
      this.setBanner('ВЫБРАЛСЯ В ПОДЗЕМКЕ');
    }
  }

  getSnatchHeat01(): number {
    const maxSusp = Math.max(
      this.ledgers.voronov.suspicion,
      this.ledgers.korsakov.suspicion,
      this.ledgers.sokolov.suspicion,
    );
    const carryHeat =
      this.deliveryStage === 'carrying_cash'
        ? 0.42
        : this.deliveryStage === 'carrying_product'
          ? 0.34
          : this.stashUnits > 2
            ? 0.18
            : 0;
    const cashHeat = Math.min(0.25, this.cash / 2000);
    return THREE.MathUtils.clamp(carryHeat + cashHeat + (maxSusp / 100) * 0.45, 0, 1);
  }

  getActiveTargetZone(): { id: string; label: string; x: number; y: number; z: number } | null {
    if (this.deliveryStage === 'carrying_product') {
      const dz = this.map.trunkDropZones[this.activeDropIndex];
      return dz ? { id: dz.id, label: dz.label, x: dz.x, y: dz.y, z: dz.z } : null;
    }
    if (this.deliveryStage === 'carrying_cash') {
      const a = this.map.friendlyAssociatePos;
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
    const a = this.map.friendlyAssociatePos;
    if (Math.abs(py - a.y) < 2.2 && (px - a.x) ** 2 + (pz - a.z) ** 2 < 2.9 * 2.9) {
      if (this.deliveryStage === 'none') {
        return { kind: 'associate_start', label: '[X / E] ВЗЯТЬ ПОСЫЛКУ НА ТОЧКУ' };
      }
      if (this.deliveryStage === 'carrying_cash') {
        return { kind: 'associate_deliver', label: '[X / E] СДАТЬ КАССУ СВЯЗНОМУ' };
      }
    }

    if (this.deliveryStage === 'carrying_product') {
      const dz = this.map.trunkDropZones[this.activeDropIndex];
      if (dz && Math.abs(py - dz.y) < 2.2 && (px - dz.x) ** 2 + (pz - dz.z) ** 2 < 3.2 * 3.2) {
        return { kind: 'drop_handoff', label: `[X / E] СБРОСИТЬ ТОВАР · ${dz.label}`, targetId: dz.id };
      }
    }

    const sc = this.map.supermarketCounterPos;
    if (Math.abs(py - sc.y) < 2.2 && (px - sc.x) ** 2 + (pz - sc.z) ** 2 < 2.8 * 2.8) {
      return { kind: 'supermarket_buy', label: `[X / E] КУПИТЬ ПАЧКУ СИГАРЕТ ($${CIG_PACK_PRICE})` };
    }

    for (const d of this.map.dealerSpots) {
      if (Math.abs(py - d.y) < 2.2 && (px - d.x) ** 2 + (pz - d.z) ** 2 < 2.8 * 2.8) {
        if (this.stashUnits > 0) {
          return { kind: 'dealer_sell', label: '[X / E] СЛИТЬ ЗАНАЧКУ СКУПЩИКУ (+$160)', targetId: d.id };
        }
      }
    }

    for (const b of this.map.buyerSpots) {
      if (Math.abs(py - b.y) < 2.2 && (px - b.x) ** 2 + (pz - b.z) ** 2 < 2.8 * 2.8) {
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
      this.activeDropIndex = this.runCount % this.map.trunkDropZones.length;
      this.activePersonality = PERSONALITIES[this.runCount % PERSONALITIES.length];
      this.runCount++;
      this.deliveryStage = 'carrying_product';
      this.bagUnits = 5;
      this.expectedCash = 640;
      this.bagCash = 0;
      this.skimmedCashThisRun = 0;
      this.skimmedUnitsThisRun = 0;
      const dz = this.map.trunkDropZones[this.activeDropIndex];
      this.setBanner(`ДОСТАВКА: ${dz.label}`);
      arenaAudio.play('cash_count');
      return true;
    }

    if (prompt.kind === 'drop_handoff' && this.deliveryStage === 'carrying_product') {
      const deliveredFrac = Math.max(0.2, this.bagUnits / 5);
      this.expectedCash = Math.round(640 * deliveredFrac);
      this.bagCash = this.expectedCash;
      this.deliveryStage = 'carrying_cash';
      arenaAudio.play('cash_count');
      this.setBanner(`НАЛ НА РУКАХ: $${this.bagCash} — ВЕРНИ В ШТАБ`);
      return true;
    }

    if (prompt.kind === 'associate_deliver' && this.deliveryStage === 'carrying_cash') {
      const dz = this.map.trunkDropZones[this.activeDropIndex];
      const expectedFull = 640;
      const missingFrac = THREE.MathUtils.clamp(
        (expectedFull - this.bagCash) / expectedFull,
        0,
        1,
      );
      const payout = 220;
      this.cash += payout;
      arenaAudio.play('cash_count');

      // Receiver Personality checks!
      const p = this.activePersonality;
      if (missingFrac <= 0.01) {
        this.ledgers[dz.family].trust = Math.min(100, this.ledgers[dz.family].trust + 8);
        this.setBanner(`ЧИСТАЯ РАБОТА +$${payout}`);
      } else if (p === 'sharp') {
        if (missingFrac > 0.06) {
          this.spreadGossip(dz.family, 34, 18);
          this.setBanner(`ПРИЁМЩИК ПРОСЕК НЕДОСТАЧУ · +$${Math.round(payout * 0.4)}`);
          this.cash -= Math.round(payout * 0.6);
        } else {
          this.setBanner(`ПРОНЕСЛО +$${payout}`);
        }
      } else if (p === 'sloppy') {
        if (missingFrac <= 0.30) {
          this.setBanner(`ПРИНЯТО БЕЗ ВОПРОСОВ +$${payout}`);
        } else {
          this.spreadGossip(dz.family, 18, 6);
          this.setBanner(`СЛИШКОМ МНОГО ПРОПАЛО · +$${payout}`);
        }
      } else if (p === 'hot') {
        if (missingFrac > 0.08) {
          this.spreadGossip(dz.family, 30, 12);
          this.setBanner(`НЕРВНЫЙ ПРИЁМЩИК ПОДНЯЛ ТРЕВОГУ!`);
        } else {
          this.setBanner(`СДАНО +$${payout}`);
        }
      } else {
        // 'cold': quiet blood debt
        if (missingFrac > 0.08) {
          this.spreadGossip(dz.family, 16, 26);
          this.setBanner(`СДАНО · МОЛЧА ЗАПИСАНО В ДОЛГ`);
        } else {
          this.setBanner(`СДАНО +$${payout}`);
        }
      }

      this.deliveryStage = 'none';
      this.bagUnits = 0;
      this.bagCash = 0;
      this.skimmedCashThisRun = 0;
      this.skimmedUnitsThisRun = 0;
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
      arenaAudio.play('cash_count');
      this.setBanner('СКУПЩИК ЗАБРАЛ ЗАНАЧКУ +$160');
      return true;
    }

    if (prompt.kind === 'buyer_sell' && this.stashUnits > 0) {
      this.stashUnits--;
      this.cash += 240;
      arenaAudio.play('cash_count');
      const idx = this.map.buyerSpots.findIndex((b) => b.id === prompt.targetId);
      const fam: MobFamilyId = idx === 0 ? 'voronov' : idx === 1 ? 'korsakov' : 'sokolov';
      const led = this.ledgers[fam];
      led.poachCount++;
      if (led.poachCount <= 1) {
        this.spreadGossip(fam, 10, 0);
        this.setBanner('ПРОДАНО НА ЧУЖОЙ ТОЧКЕ +$240');
      } else if (led.poachCount === 2) {
        this.spreadGossip(fam, 28, 12);
        this.setBanner(`СЕМЬЯ ${led.label} ПРЕДУПРЕЖДАЕТ!`);
      } else {
        this.spreadGossip(fam, 42, 35);
        this.setBanner(`ВЕНДЕТТА! ${led.label} ОХОТЯТСЯ ЗА ТОБОЙ`);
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
      ledgers: this.ledgers,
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
