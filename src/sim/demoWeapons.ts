// Demo extra weapons — the kit side of the arsenal: 9mm tactical pistol,
// tactical katana sword, and utility flashlight. Mounted in the EXACT same
// (0, 0, 0) weaponPivot frame as PlayerKit (src/fps/playerKit.ts) so the kit
// hands (src/fps/hands.ts) grip EVERY weapon cleanly, with full pistol tritium
// sights + 4 animated rear slide backplate LEDs (updateLeds), kit ADS alignment,
// and dedicated pistol mag-drop/insert/slide-rack reload choreography.

import * as THREE from 'three';
import { buildPistol, type PistolRig } from '../fps/pistol';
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
import type { ZombieSystemHandles } from './zombieSystem';

export interface DemoWeaponsHost {
  getCamera: () => THREE.PerspectiveCamera;
  getFpsWeaponView: () => FpsWeaponViewHandles;
  getFpsRayTargets: (origin: THREE.Vector3, radiusM: number) => FpsRayTarget[];
  getZombies: () => ZombieSystemHandles;
}

export type DemoExtraWeaponId = 'pistol' | 'sword' | 'flashlight';

export type DemoExtraSoundEvent =
  | 'fire'
  | 'dry_fire'
  | 'reload_start'
  | 'reload_end'
  | 'swing'
  | 'blade_hit'
  | 'flashlight_on'
  | 'flashlight_off';

const PISTOL_DAMAGE = 34;
const PISTOL_MAG = 12;
const PISTOL_RATE = 5.5; // shots per second, crisp semi-auto cadence
const PISTOL_RELOAD_SEC = 1.25;
const SWORD_DAMAGE = 120;
const SWORD_RANGE = 2.55;

// Exact PlayerKit hip coordinates (src/fps/playerKit.ts lines 3391–3393)
const HIP_POS: Record<DemoExtraWeaponId, THREE.Vector3> = {
  pistol: new THREE.Vector3(0.112, -0.102, -0.275),
  sword: new THREE.Vector3(0.145, -0.264, -0.28),
  flashlight: new THREE.Vector3(0.132, -0.096, -0.312),
};

export interface DemoWeaponsState {
  extra: DemoExtraWeaponId | null;
  pistolAmmo: number;
  pistolMag: number;
  reloading: boolean;
  flashlightOn: boolean;
  swinging: boolean;
}

export class DemoWeapons {
  private engine: DemoWeaponsHost;
  private pivot: THREE.Group | null = null;
  private hands: RealisticHandsRig | null = null;
  private pistol: PistolRig | null = null;
  private sword: TacticalSwordRig | null = null;
  private torch: PlainFlashlightRig | null = null;
  private torchLight: THREE.SpotLight | null = null;
  private torchTarget: THREE.Object3D | null = null;

  private current: DemoExtraWeaponId | null = null;
  private attached = false;
  private firing = false;
  private padTriggerWas = false;
  private padReloadWas = false;
  private fireCooldown = 0;
  private pistolAmmo = PISTOL_MAG;
  private reloadT = 0;
  private slidePos = 0;
  private flashTimer = 0;
  private swingT = -1;
  private swingDur = 0.42;
  private swingComboStep = 0;
  private swingComboReset = 0;
  private swingHitDone = false;
  private flashOn = true;
  private flashThumbPress = 0;
  private recoil = 0;
  private triggerPull = 0;
  private swapT = 1; // 0..1 draw-in progress
  private adsBlend = 0;
  private smokingLower = 0;
  private damageMultiplier = 1.0;
  private parkour: Readonly<ParkourAnimState> = createDefaultParkourAnimState();
  private enabled = false;
  private disposed = false;

  private lastDryFireAtMs = -Infinity;
  onSwitch: ((id: DemoExtraWeaponId) => void) | null = null;
  onReloadStart: (() => void) | null = null;
  onActionSound: ((kind: DemoExtraWeaponId) => void) | null = null;
  onSoundEvent: ((event: DemoExtraSoundEvent, id: DemoExtraWeaponId, comboStep?: number) => void) | null = null;

  private _ray = new THREE.Raycaster();
  private _hitPoint = new THREE.Vector3();
  private _tmpV = new THREE.Vector3();
  private _tmpV2 = new THREE.Vector3();
  private _tmpOffset = new THREE.Vector3();
  private _leftRestPos = new THREE.Vector3();
  private _leftRestQuat = new THREE.Quaternion();
  private _rightRestPos = new THREE.Vector3();
  private _rightRestQuat = new THREE.Quaternion();
  private _reloadMagQuat = new THREE.Quaternion();
  private _reloadOverhandQuat = new THREE.Quaternion();

  constructor(engine: DemoWeaponsHost) {
    this.engine = engine;
    window.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('keydown', this.handleKeyDown);
  }

  private handlePointerDown = (e: PointerEvent) => {
    if (e.button === 0) this.firing = true;
  };
  private handlePointerUp = (e: PointerEvent) => {
    if (e.button === 0) this.firing = false;
  };
  private handleKeyDown = (e: KeyboardEvent) => {
    if (e.code === 'KeyR') this.startReload();
  };

  setEnabled(on: boolean) {
    this.enabled = on;
    if (!on) this.firing = false;
  }

  setAdsBlend(ads01: number) {
    this.adsBlend = THREE.MathUtils.clamp(ads01, 0, 1);
  }

  setSmokingLower(lower01: number) {
    this.smokingLower = THREE.MathUtils.clamp(lower01, 0, 1);
  }

  setDamageMultiplier(mult: number) {
    this.damageMultiplier = Math.max(0.5, mult);
  }

  setParkourState(state: Readonly<ParkourAnimState>) {
    this.parkour = state;
  }

  getSightLineY(): number {
    return this.pistol?.sightLineY ?? 0.0264;
  }

  private ensureBuilt() {
    if (this.pivot) return;
    const camera = this.engine.getCamera();
    this.pivot = new THREE.Group();
    this.pivot.name = 'DemoWeaponsPivot';
    this.pivot.visible = false;

    // ALL kit weapons AND kit hands live at (0, 0, 0) inside pivot,
    // matching PlayerKit's exact transform hierarchy so hands ALWAYS grip every weapon!
    this.hands = buildRealisticHands('medium', 4);
    this.hands.getReloadHandQuat('magGrip', this._reloadMagQuat);
    this.hands.getReloadHandQuat('overhandPinch', this._reloadOverhandQuat);
    this.pivot.add(this.hands.root);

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
    if (!this.pistol) return;
    this.pistol.magazineGroup.position.set(0, 0, 0);
    this.pistol.magazineGroup.rotation.set(0, 0, 0);
    this.pistol.setSlideOffset(0);
    this.pistol.setMuzzleFlash(0);
    this.pistol.setTriggerPull(0);
  }

  /** Equip an extra weapon (holsters the shared view). */
  equip(id: DemoExtraWeaponId) {
    this.ensureBuilt();
    const view = this.engine.getFpsWeaponView();
    if (view.isDrawn()) view.holsterImmediate();
    this.current = id;
    this.swapT = 0;
    this.swingT = -1;
    this.reloadT = 0;
    this.slidePos = 0;
    this.flashTimer = 0;
    this.resetPistolParts();
    if (this.pivot) this.pivot.visible = true;
    if (this.pistol) {
      this.pistol.root.visible = id === 'pistol';
      if (id === 'pistol') {
        // Immediately sync rear backplate LEDs on equip
        this.pistol.updateLeds?.(this.pistolAmmo, PISTOL_MAG, false, performance.now() / 1000);
      }
    }
    if (this.sword) {
      this.sword.root.visible = id === 'sword';
      this.sword.root.position.set(0, 0, 0);
      this.sword.root.rotation.set(0, 0, 0);
      this.sword.setSlashTrail(0);
    }
    if (this.torch) {
      this.torch.root.visible = id === 'flashlight';
      this.torch.setOn(id === 'flashlight' && this.flashOn);
    }
    if (this.torchLight) {
      this.torchLight.intensity = id === 'flashlight' && this.flashOn ? 18 : 0;
    }
    this.hands?.setStance(id === 'pistol' ? 'pistol' : id);
    this.applyHandRestPose();
    this.onSwitch?.(id);
  }

  /** Holster the extra layer (a shared slot takes over). */
  holster() {
    this.current = null;
    this.reloadT = 0;
    this.swingT = -1;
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
      reloading: this.reloadT > 0,
      flashlightOn: this.flashOn,
      swinging: this.swingT >= 0,
    };
  }

  startReload() {
    if (
      this.current !== 'pistol' ||
      this.reloadT > 0 ||
      this.pistolAmmo >= PISTOL_MAG ||
      this.smokingLower > 0.08
    ) {
      return;
    }
    this.reloadT = PISTOL_RELOAD_SEC;
    this.onReloadStart?.();
    this.onSoundEvent?.('reload_start', 'pistol');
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
    this.slidePos = 0.068; // Positive rearward slide blowback (clamped 0..0.074 in pistol.ts)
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
      }
    }
    if (bestAgentId && bestAgentId.startsWith('zombie_')) {
      const zombies = this.engine.getZombies();
      zombies.applyDamage(bestAgentId, Math.round(PISTOL_DAMAGE * this.damageMultiplier), origin);
    }
    if (this.pistolAmmo === 0) this.startReload();
  }

  private startSwing() {
    if (this.swingT >= 0 || this.smokingLower > 0.08) return;
    this.swingComboStep = this.swingComboReset > 0 ? (this.swingComboStep + 1) % 3 : 0;
    this.swingComboReset = 0.85;
    this.swingDur = this.swingComboStep === 2 ? 0.48 : 0.40;
    this.swingT = 0;
    this.swingHitDone = false;
    this.onActionSound?.('sword');
    this.onSoundEvent?.('swing', 'sword', this.swingComboStep);
  }

  private applySwordHit() {
    const camera = this.engine.getCamera();
    const camPos = camera.getWorldPosition(this._tmpV);
    const fwd = camera.getWorldDirection(this._tmpV2);
    const zombies = this.engine.getZombies();
    const dmg = Math.round(
      (this.swingComboStep === 2 ? SWORD_DAMAGE * 1.25 : SWORD_DAMAGE) * this.damageMultiplier,
    );
    let landed = false;
    for (const ag of zombies.agents) {
      if (!ag.alive || ag.dying) continue;
      const dx = ag.x - camPos.x;
      const dz = ag.z - camPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > SWORD_RANGE || dist < 0.001) continue;
      const dot = (dx / dist) * fwd.x + (dz / dist) * fwd.z;
      if (dot < 0.3) continue;
      zombies.applyDamage(`zombie_${ag.id}`, dmg, camPos);
      landed = true;
    }
    if (landed) {
      this.onSoundEvent?.('blade_hit', 'sword', this.swingComboStep);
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
    const rbDown = pad
      ? (pad.buttons[5]?.pressed ?? false) || (pad.buttons[2]?.pressed ?? false)
      : false;
    if (rbDown && !this.padReloadWas) this.startReload();
    this.padReloadWas = rbDown;

    if (this.enabled && this.smokingLower <= 0.08) {
      if (this.current === 'pistol') {
        this.fireCooldown -= dt;
        if ((this.firing || rtDown) && this.fireCooldown <= 0 && this.reloadT <= 0) {
          this.firePistol();
        }
      } else if (this.current === 'sword') {
        if ((this.firing || rtDown) && !this.padTriggerWas) this.startSwing();
      } else if (this.current === 'flashlight') {
        if ((this.firing || rtDown) && !this.padTriggerWas) this.toggleFlashlight();
      }
    }
    this.padTriggerWas = rtDown || this.firing;

    this.swapT = Math.min(1, this.swapT + dt / 0.22);
    const drawEase = 1 - Math.pow(1 - this.swapT, 3);
    const adsSmooth = this.adsBlend * this.adsBlend * (3 - 2 * this.adsBlend);
    const swayMult = THREE.MathUtils.lerp(1.0, 0.24, adsSmooth);
    const speedNorm = Math.min(1, Math.abs(walkSpeedKmh) / 20);
    const bobT = elapsed * (4.4 + speedNorm * 3.8);
    const bobX = Math.sin(bobT) * 0.0042 * (0.35 + speedNorm) * swayMult;
    const bobY = -Math.abs(Math.cos(bobT)) * 0.0036 * (0.35 + speedNorm) * swayMult;
    const breathY = Math.sin(elapsed * 1.8) * 0.0024 * (1 - adsSmooth * 0.72);

    this.recoil = Math.max(0, this.recoil - dt * 7.5);
    this.triggerPull = Math.max(0, this.triggerPull - dt * 6.5);
    if (this.flashTimer > 0) this.flashTimer = Math.max(0, this.flashTimer - dt);
    if (this.flashThumbPress > 0) {
      this.flashThumbPress = Math.max(0, this.flashThumbPress - dt * 5.0);
      this.torch?.setSwitchPress(this.flashThumbPress);
      this.hands?.setFlashlightThumbPress(this.flashThumbPress);
    }

    if (this.reloadT <= 0) {
      this.slidePos = THREE.MathUtils.damp(this.slidePos, 0, 26, dt);
    }

    // -----------------------------------------------------------------------
    // PISTOL RELOAD CHOREOGRAPHY + TRITIUM / 4-LED BACKPLATE ANIMATION
    // -----------------------------------------------------------------------
    let reloadPosY = 0;
    let reloadRotX = 0;
    let reloadRotZ = 0;

    if (this.current === 'pistol' && this.pistol && this.hands) {
      const isReloading = this.reloadT > 0;
      if (isReloading) {
        this.reloadT -= dt;
        const p = THREE.MathUtils.clamp(1 - Math.max(0, this.reloadT) / PISTOL_RELOAD_SEC, 0, 1);
        const bell = Math.sin(p * Math.PI);
        reloadPosY = -bell * 0.036;
        reloadRotX = bell * 0.22;
        reloadRotZ = -bell * 0.40;

        if (p < 0.26) {
          // Phase 1: Drop vertical pistol magazine smoothly along grip angle
          const t = p / 0.26;
          const ease = t * t;
          this.pistol.magazineGroup.position.set(0, -0.155 * ease, 0.052 * ease);
          this.hands.leftHandGroup.position
            .copy(this._leftRestPos)
            .add(this._tmpOffset.set(-0.018, -0.095 * ease, 0.035));
          this.hands.leftHandGroup.quaternion
            .copy(this._leftRestQuat)
            .slerp(this._reloadMagQuat, Math.min(1, t * 2.2));
          this.hands.setLeftHandReloadPose(Math.min(1, t * 1.4), 0);
          this.slidePos = 0.055; // Slide locked back on empty reload
        } else if (p < 0.64) {
          // Phase 2: Left hand drives fresh magazine back up into pistol grip with heel slap
          const t = (p - 0.26) / 0.38;
          const ease = 1 - Math.pow(1 - t, 3);
          const slap = t > 0.84 ? Math.sin(((t - 0.84) / 0.16) * Math.PI) : 0;
          this.pistol.magazineGroup.position.set(0, -0.155 * (1 - ease), 0.052 * (1 - ease));
          reloadPosY += slap * 0.015;
          reloadRotX += slap * 0.045;
          this.hands.leftHandGroup.position
            .copy(this._leftRestPos)
            .add(this._tmpOffset.set(-0.018, -0.095 * (1 - ease), 0.035));
          this.hands.leftHandGroup.quaternion
            .copy(this._leftRestQuat)
            .slerp(this._reloadMagQuat, 1 - Math.max(0, (t - 0.82) * 4));
          this.hands.setLeftHandReloadPose(0.8 * (1 - ease * 0.4), 0);
          this.slidePos = 0.055;
        } else {
          // Phase 3: Overhand pinch slide rack back & release forward
          this.pistol.magazineGroup.position.set(0, 0, 0);
          const rack = Math.sin(((p - 0.64) / 0.36) * Math.PI);
          this.slidePos = rack * 0.068;
          this.hands.leftHandGroup.position
            .copy(this._leftRestPos)
            .add(this._tmpOffset.set(-0.008, 0.046 * rack, 0.048 * rack));
          this.hands.leftHandGroup.quaternion
            .copy(this._leftRestQuat)
            .slerp(this._reloadOverhandQuat, rack);
          this.hands.setLeftHandReloadPose(0.25, rack);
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
      // Reproduce src/fps/pistol.ts exact 4 rear slide backplate LEDs (ammo drain + reload neon swirl)
      this.pistol.updateLeds?.(this.pistolAmmo, PISTOL_MAG, this.reloadT > 0, elapsed);
    }

    // -----------------------------------------------------------------------
    // SWORD 3-HIT COMBO SLASH (exact PlayerKit slash kinematics)
    // -----------------------------------------------------------------------
    let swordPosX = 0;
    let swordPosY = 0;
    let swordPosZ = 0;
    let swordRotX = 0;
    let swordRotY = 0;
    let swordRotZ = 0;

    if (this.swingComboReset > 0 && this.swingT < 0) {
      this.swingComboReset = Math.max(0, this.swingComboReset - dt);
    }
    if (this.sword && this.current === 'sword') {
      if (this.swingT >= 0) {
        this.swingT += dt;
        const p = Math.min(1, this.swingT / this.swingDur);
        const slash = Math.sin(p * Math.PI);
        const dir = this.swingComboStep === 1 ? -1 : 1;
        swordPosX = dir * THREE.MathUtils.lerp(0.18, -0.22, p);
        swordPosY = -0.01 - slash * 0.05;
        swordPosZ = -slash * 0.16;
        swordRotX = -slash * 0.68;
        swordRotY = dir * THREE.MathUtils.lerp(-0.35, 0.82, p);
        swordRotZ = dir * slash * 0.78;
        this.sword.setSlashTrail(p > 0.16 && p < 0.84 ? 1 : 0);
        if (!this.swingHitDone && p >= 0.42) {
          this.swingHitDone = true;
          this.applySwordHit();
        }
        if (p >= 1) {
          this.swingT = -1;
          this.sword.setSlashTrail(0);
        }
      } else {
        this.sword.setSlashTrail(0);
      }
    }

    // -----------------------------------------------------------------------
    // PIVOT POSITION & ROTATION (PlayerKit hip -> ADS + per-weapon parkour)
    // -----------------------------------------------------------------------
    const pk = this.parkour;
    const isPistol = this.current === 'pistol';
    const isSword = this.current === 'sword';
    const isFlashlight = this.current === 'flashlight';

    const hip = HIP_POS[this.current];
    const adsX = 0;
    const adsY = isSword
      ? -0.185
      : isFlashlight
        ? -0.055
        : -(this.pistol?.sightLineY ?? 0.0264);
    const adsZ = isPistol ? -0.22 : -0.24;

    const holsterDrop = (1 - drawEase) * 0.16 + this.smokingLower * 0.34;
    const recoilDamp = THREE.MathUtils.lerp(1.0, 0.58, adsSmooth);
    const swordGuardRoll = isSword ? adsSmooth * 0.42 : 0;

    // Per-weapon jump / airborne & landing inertia
    const weightLag = isSword ? 0.92 : isFlashlight ? 0.88 : 0.85;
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
        : 0.06 * airMask;

    // Per-weapon wall-run / wall-slide / ground-slide offsets (PlayerKit TILT LAW: wallPivotRoll = 0)
    const wallParkourBlend = Math.max(pk.wallRunBlend, pk.wallSlideBlend);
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
    const flashlightWallSweepYaw =
      isFlashlight && wallParkourBlend > 0.01 && pk.wallSide !== 0
        ? wallParkourBlend * (pk.wallSide * -0.32 + Math.sin(elapsed * 3.4) * 0.14)
        : 0;
    const slideCant = pk.slideBlend * (1 - adsSmooth * 0.8);
    const slidePosY = -0.018 * slideCant;
    const slideRotZ = (isSword ? 0.28 : -0.22) * slideCant;

    // Tier 2 (Waist Vault / Hood Slide): quick right cant — weapon stays in hand & ready!
    const vaultArc = Math.sin(THREE.MathUtils.clamp(pk.vaultProgress01, 0, 1) * Math.PI);
    const vaultMask = pk.vaultBlend * (1 - adsSmooth * 0.55);
    const vaultPosX = 0.036 * vaultArc * vaultMask;
    const vaultPosY = -0.015 * vaultArc * vaultMask;
    const vaultRotX = -0.045 * vaultArc * vaultMask;
    const vaultRotZ = (isSword ? 0.14 : -0.14) * vaultArc * vaultMask;

    // Tier 3 (Chest Step-Up Scramble): fast athletic hop heave — no two-hand pull!
    const stepArc = Math.sin(THREE.MathUtils.clamp(pk.stepUpProgress01, 0, 1) * Math.PI);
    const stepMask = pk.stepUpBlend * (1 - adsSmooth * 0.65);
    const stepPosY = 0.012 * stepArc * stepMask;
    const stepRotX = 0.068 * stepArc * stepMask;
    const stepRotZ = -0.075 * stepArc * stepMask;

    // Tier 4 (Above-Shoulder Climb): subtle right-hand retention tuck so weapon & right arm stay cleanly gripped
    const climbBlend = Math.max(pk.ledgeBlend, pk.armClimbBlend, pk.wallRunUpBlend * 0.85);
    const climbPullWave =
      pk.parkourState === 'ledgeClimb'
        ? Math.sin(THREE.MathUtils.clamp(pk.ledgeClimbProgress01, 0, 1) * Math.PI)
        : pk.parkourState === 'armClimb'
          ? Math.sin(pk.armClimbPhase) * 0.35
          : 0;
    let climbPosX = 0;
    let climbPosY = 0;
    let climbPosZ = 0;
    let climbRotX = 0;
    let climbRotY = 0;
    let climbRotZ = 0;
    if (climbBlend > 0.005) {
      if (isPistol) {
        climbPosX = 0.072 * climbBlend;
        climbPosY = (-0.036 - climbPullWave * 0.018) * climbBlend;
        climbPosZ = 0.016 * climbBlend;
        climbRotX = (0.18 + climbPullWave * 0.06) * climbBlend;
        climbRotY = 0.14 * climbBlend;
        climbRotZ = (-0.14 - climbPullWave * 0.05) * climbBlend;
      } else if (isSword) {
        climbPosX = 0.078 * climbBlend;
        climbPosY = (-0.040 - climbPullWave * 0.018) * climbBlend;
        climbPosZ = 0.020 * climbBlend;
        climbRotX = -0.16 * climbBlend;
        climbRotY = -0.20 * climbBlend;
        climbRotZ = (-0.24 - climbPullWave * 0.06) * climbBlend;
      } else {
        climbPosX = 0.064 * climbBlend;
        climbPosY = (-0.016 - climbPullWave * 0.014) * climbBlend;
        climbPosZ = 0.010 * climbBlend;
        climbRotX = (0.12 + climbPullWave * 0.06) * climbBlend;
        climbRotY = 0.10 * climbBlend;
        climbRotZ = -0.10 * climbBlend;
      }
    }

    this.pivot.position.set(
      THREE.MathUtils.lerp(hip.x, adsX, adsSmooth) +
        bobX +
        swordPosX +
        wallPivotX +
        vaultPosX +
        climbPosX,
      THREE.MathUtils.lerp(hip.y, adsY, adsSmooth) +
        bobY +
        breathY -
        holsterDrop +
        reloadPosY +
        swordPosY +
        jumpPosY +
        wallPivotY +
        slidePosY +
        vaultPosY +
        stepPosY +
        climbPosY,
      THREE.MathUtils.lerp(hip.z, adsZ, adsSmooth) +
        this.recoil * 0.032 * recoilDamp +
        swordPosZ +
        jumpPosZ +
        wallPivotZ +
        climbPosZ,
    );
    this.pivot.rotation.order = 'YXZ';
    this.pivot.rotation.set(
      -0.38 * (1 - drawEase) -
        this.smokingLower * 0.62 +
        this.recoil * 0.075 * recoilDamp +
        reloadRotX +
        swordRotX +
        jumpRotX +
        vaultRotX +
        stepRotX +
        climbRotX,
      swordRotY + flashlightWallSweepYaw + climbRotY,
      reloadRotZ +
        swordRotZ +
        swordGuardRoll +
        jumpRotZ +
        slideRotZ +
        vaultRotZ +
        stepRotZ +
        climbRotZ,
    );

    // Update world matrices BEFORE flashlight lens & world-locked climb/vault left hand!
    const camera = this.engine.getCamera();
    camera.updateMatrixWorld(true);
    this.pivot.updateMatrixWorld(true);

    // Flashlight beam follows the lens straight forward (-Z in pivot local space)
    if (this.torch && this.torchLight && this.torchTarget && isFlashlight) {
      this.torch.lensAnchor.getWorldPosition(this._tmpV);
      this.pivot.worldToLocal(this._tmpV);
      this.torchLight.position.copy(this._tmpV);
      this.torchTarget.position.set(this._tmpV.x, this._tmpV.y, this._tmpV.z - 14);
      this.torchLight.angle = THREE.MathUtils.lerp(0.56, 0.34, adsSmooth);
      this.torchLight.intensity = this.flashOn ? THREE.MathUtils.lerp(18, 28, adsSmooth) : 0;
    }

    // Kit hands alive-motion FIRST, then parkour hand layer (matching PlayerKit.ts exact order!)
    const combatBusy = this.reloadT > 0 || this.swingT >= 0;
    const climbBusy = climbBlend > 0.03 || pk.vaultBlend > 0.02;
    this.hands?.updateAliveMotion(
      dt,
      elapsed,
      this.recoil,
      this.adsBlend,
      combatBusy || climbBusy,
      this.triggerPull,
      Math.min(1, speedNorm + pk.slideBlend + wallParkourBlend + climbBlend + pk.vaultBlend),
    );
    this.hands?.setTriggerFingerCurl(this.triggerPull);

    if (this.hands && !combatBusy) {
      const climbOrVaultHandled = applyFreeHandParkourClimb(
        this.hands,
        this.pivot,
        pk,
        dt,
        elapsed,
        false,
      );
      if (!climbOrVaultHandled && wallParkourBlend > 0.01 && pk.wallSide !== 0) {
        this.hands.setWallParkourPose({
          blend: wallParkourBlend,
          mode: pk.wallSlideBlend > pk.wallRunBlend ? 'wallSlide' : 'wallRun',
          wallSide: pk.wallSide,
          runProgress01: pk.wallRunProgress01,
          slideSpeed01: pk.wallSlideSpeed01,
          stridePhase: pk.stridePhase,
          contactPulse: pk.wallContactPulse,
          elapsed,
          dt,
        });
        lockRightHandOnGrip(this.hands);
      } else if (!climbOrVaultHandled) {
        const alpha = 1 - Math.exp(-14 * dt);
        this.hands.leftHandGroup.position.lerp(this._leftRestPos, alpha);
        this.hands.leftHandGroup.quaternion.slerp(this._leftRestQuat, alpha);
        this.hands.setPickupHandPose(0, 0);
        this.hands.resetLeftElbowPose(dt);
        lockRightHandOnGrip(this.hands);
      }
    } else if (this.hands) {
      lockRightHandOnGrip(this.hands);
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
    this.pistol?.dispose();
    this.sword?.dispose();
    this.torch?.dispose();
    this.hands?.dispose();
    this.pivot = null;
  }
}
