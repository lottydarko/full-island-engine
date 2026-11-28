// Demo extra weapons — the kit side of the arsenal: pistol, tactical sword,
// flashlight. The shared weapons (carbine / full-auto / shotgun) live in
// fpsWeaponView exactly as in the main game; this layer covers the three
// kit weapons that fpsWeaponView does not carry, using the FPS kit rigs
// (src/fps/) and the SAME kit hands (buildRealisticHands) the main game
// uses — no substitute hands, no new animations: draw/holster/reload are
// the kit's own pose handling, mirrored from playerKit's usage.
//
// When an extra weapon is equipped the shared view is holstered; when the
// player switches back to a shared slot this layer hides and the shared
// view redraws. Slot selection itself lives in the demo director.

import * as THREE from 'three';
import { buildPistol, type PistolRig } from '../fps/pistol';
import { buildTacticalSword, type TacticalSwordRig } from '../fps/sword';
import {
  buildPlainFlashlight,
  createSoftFlashlightCookieTexture,
  type PlainFlashlightRig,
} from '../fps/flashlight';
import { buildRealisticHands, type RealisticHandsRig } from '../fps/hands';
import type { DrivingEngine } from './DrivingEngine';

export type DemoExtraWeaponId = 'pistol' | 'sword' | 'flashlight';

const PISTOL_DAMAGE = 34;
const PISTOL_MAG = 12;
const PISTOL_RATE = 5; // shots per second, semi-auto cadence
const PISTOL_RELOAD_SEC = 1.15;
const SWORD_DAMAGE = 120;
const SWORD_RANGE = 2.4;
const SWORD_SWING_SEC = 0.38;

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
}

export class DemoWeapons {
  private engine: DrivingEngine;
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
  private swingT = -1;
  private swingHitDone = false;
  private flashOn = true;
  private recoil = 0;
  private triggerPull = 0;
  private swapT = 1; // 0..1 draw-in progress
  private enabled = false;
  private disposed = false;

  onSwitch: ((id: DemoExtraWeaponId) => void) | null = null;
  onReloadStart: (() => void) | null = null;

  private _ray = new THREE.Raycaster();
  private _hitPoint = new THREE.Vector3();
  private _tmpV = new THREE.Vector3();
  private _tmpV2 = new THREE.Vector3();

  constructor(engine: DrivingEngine) {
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

  private ensureBuilt() {
    if (this.pivot) return;
    const camera = this.engine.getCamera();
    this.pivot = new THREE.Group();
    this.pivot.name = 'DemoWeaponsPivot';
    this.pivot.visible = false;

    this.hands = buildRealisticHands('medium', 4);
    this.pivot.add(this.hands.root);

    this.pistol = buildPistol(4);
    this.pistol.root.position.copy(HIP_POS.pistol);
    this.pistol.root.visible = false;
    this.pivot.add(this.pistol.root);

    this.sword = buildTacticalSword(4);
    this.sword.root.position.copy(HIP_POS.sword);
    this.sword.root.visible = false;
    this.pivot.add(this.sword.root);

    this.torch = buildPlainFlashlight(4);
    this.torch.root.position.copy(HIP_POS.flashlight);
    this.torch.root.visible = false;
    this.pivot.add(this.torch.root);

    // Flashlight beam (playerKit pattern): spotlight riding the lens.
    this.torchLight = new THREE.SpotLight(0xfff2d8, 0, 42, 0.46, 0.55, 0.6);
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
    this.hands.getLeftHandRestPose(
      this.hands.leftHandGroup.position,
      this.hands.leftHandGroup.quaternion,
    );
    this.hands.getRightHandRestPose(
      this.hands.rightHandGroup.position,
      this.hands.rightHandGroup.quaternion,
    );
    this.hands.resetLeftElbowPose(0);
    this.hands.resetRightElbowPose(0);
    this.hands.setLeftHandReloadPose(0, 0);
  }

  /** Equip an extra weapon (holsters the shared view). */
  equip(id: DemoExtraWeaponId) {
    this.ensureBuilt();
    const view = this.engine.getFpsWeaponView();
    if (view.isDrawn()) view.toggleDraw();
    this.current = id;
    this.swapT = 0;
    this.swingT = -1;
    this.reloadT = 0;
    if (this.pivot) this.pivot.visible = true;
    if (this.pistol) this.pistol.root.visible = id === 'pistol';
    if (this.sword) this.sword.root.visible = id === 'sword';
    if (this.torch) {
      this.torch.root.visible = id === 'flashlight';
      this.torch.setOn(id === 'flashlight' && this.flashOn);
    }
    if (this.torchLight) {
      this.torchLight.intensity = id === 'flashlight' && this.flashOn ? 14 : 0;
    }
    this.hands?.setStance(id === 'pistol' ? 'pistol' : id);
    this.applyHandRestPose();
    this.onSwitch?.(id);
  }

  /** Holster the extra layer (a shared slot takes over). */
  holster() {
    this.current = null;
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
    };
  }

  startReload() {
    if (this.current !== 'pistol' || this.reloadT > 0 || this.pistolAmmo >= PISTOL_MAG) return;
    this.reloadT = PISTOL_RELOAD_SEC;
    this.onReloadStart?.();
  }

  private firePistol() {
    if (!this.pistol || this.pistolAmmo <= 0) {
      if (this.pistolAmmo <= 0) this.startReload();
      return;
    }
    this.pistolAmmo--;
    this.fireCooldown = 1 / PISTOL_RATE;
    this.recoil = 1;
    this.triggerPull = 1;
    this.pistol.setSlideOffset(-0.028);
    this.pistol.setMuzzleFlash(1);

    const camera = this.engine.getCamera();
    const origin = camera.getWorldPosition(this._tmpV);
    const dir = camera.getWorldDirection(this._tmpV2);
    this._ray.set(origin, dir);
    this._ray.far = 60;
    const targets = this.engine.getFpsRayTargets(origin, 60);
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
      zombies.applyDamage(bestAgentId, PISTOL_DAMAGE, origin);
    }
    if (this.pistolAmmo === 0) this.startReload();
  }

  private startSwing() {
    if (this.swingT >= 0) return;
    this.swingT = 0;
    this.swingHitDone = false;
  }

  private applySwordHit() {
    const camera = this.engine.getCamera();
    const camPos = camera.getWorldPosition(this._tmpV);
    const fwd = camera.getWorldDirection(this._tmpV2);
    const zombies = this.engine.getZombies();
    for (const ag of zombies.agents) {
      if (!ag.alive || ag.dying) continue;
      const dx = ag.x - camPos.x;
      const dz = ag.z - camPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > SWORD_RANGE || dist < 0.001) continue;
      const dot = (dx / dist) * fwd.x + (dz / dist) * fwd.z;
      if (dot < 0.35) continue;
      zombies.applyDamage(`zombie_${ag.id}`, SWORD_DAMAGE, camPos);
    }
  }

  private toggleFlashlight() {
    this.flashOn = !this.flashOn;
    this.torch?.setOn(this.flashOn);
    this.torch?.setSwitchPress(1);
    if (this.torchLight) this.torchLight.intensity = this.flashOn ? 14 : 0;
  }

  update(dt: number, elapsed: number, walkSpeedKmh: number) {
    if (this.disposed || !this.current || !this.pivot) return;

    // Gamepad: RT fires/swings/toggles, RB reloads (polled here so the
    // extra layer follows the same pad conventions as the shared view).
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
    const rbDown = pad ? (pad.buttons[5]?.pressed ?? false) : false;
    if (rbDown && !this.padReloadWas) this.startReload();
    this.padReloadWas = rbDown;

    if (this.enabled) {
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

    // Draw-in / sway / bob — mirrors fpsWeaponView's feel numbers.
    this.swapT = Math.min(1, this.swapT + dt / 0.22);
    const drawEase = 1 - Math.pow(1 - this.swapT, 3);
    const speedNorm = Math.min(1, Math.abs(walkSpeedKmh) / 34);
    const bobT = elapsed * (4.4 + speedNorm * 3.4);
    const bobX = Math.sin(bobT) * 0.0045 * (0.35 + speedNorm);
    const bobY = -Math.abs(Math.cos(bobT)) * 0.0038 * (0.35 + speedNorm);
    this.pivot.position.set(bobX, -0.055 * (1 - drawEase) + bobY, 0);
    this.pivot.rotation.set(-0.38 * (1 - drawEase) + this.recoil * 0.05, 0, 0);

    // Recoil / trigger decay.
    this.recoil = Math.max(0, this.recoil - dt * 7);
    this.triggerPull = Math.max(0, this.triggerPull - dt * 6);
    if (this.pistol) {
      this.pistol.setMuzzleFlash(this.recoil);
      if (this.fireCooldown < 1 / PISTOL_RATE - 0.09) this.pistol.setSlideOffset(0);
    }

    // Reload timer.
    if (this.reloadT > 0) {
      this.reloadT -= dt;
      const p = 1 - Math.max(0, this.reloadT) / PISTOL_RELOAD_SEC;
      const bell = Math.sin(Math.min(1, p) * Math.PI);
      this.hands?.setLeftHandReloadPose(bell, bell * 0.6);
      if (this.reloadT <= 0) {
        this.pistolAmmo = PISTOL_MAG;
        this.hands?.setLeftHandReloadPose(0, 0);
      }
    }

    // Sword swing: rotate the whole view through the arc; hit at the apex.
    if (this.sword && this.current === 'sword') {
      if (this.swingT >= 0) {
        this.swingT += dt;
        const p = this.swingT / SWORD_SWING_SEC;
        if (p >= 1) {
          this.swingT = -1;
          this.sword.root.position.copy(HIP_POS.sword);
          this.sword.root.rotation.set(0, 0, 0);
          this.sword.setSlashTrail(0);
          this.hands?.resetRightElbowPose(0.1);
        } else {
          const windup = p < 0.3 ? p / 0.3 : 1;
          const slash = p < 0.3 ? 0 : (p - 0.3) / 0.7;
          const arc = -0.9 * windup + 1.7 * slash * slash;
          this.sword.root.rotation.set(0.25 * slash, arc * 0.4, arc);
          this.sword.root.position.set(
            HIP_POS.sword.x + 0.1 * slash,
            HIP_POS.sword.y + 0.05 * windup - 0.08 * slash,
            HIP_POS.sword.z - 0.06 * slash,
          );
          this.sword.setSlashTrail(slash > 0.15 && slash < 0.9 ? 1 : 0);
          this.hands?.setRightElbowPose(-0.5 * slash, 0, -0.4 * slash);
          if (!this.swingHitDone && p >= 0.45) {
            this.swingHitDone = true;
            this.applySwordHit();
          }
        }
      }
    }

    // Flashlight beam follows the lens.
    if (this.torch && this.torchLight && this.torchTarget && this.current === 'flashlight') {
      this.torch.lensAnchor.getWorldPosition(this._tmpV);
      this.pivot.worldToLocal(this._tmpV);
      this.torchLight.position.copy(this._tmpV);
      const camera = this.engine.getCamera();
      const fwd = camera.getWorldDirection(this._tmpV2);
      this.torchTarget.position.copy(this._tmpV).addScaledVector(fwd, 12);
    }

    // Kit hands alive-motion, same call shape playerKit uses.
    this.hands?.updateAliveMotion(
      dt,
      elapsed,
      this.recoil,
      0,
      this.reloadT > 0,
      this.triggerPull,
      Math.min(1, Math.abs(walkSpeedKmh) / 18),
    );
    this.hands?.setTriggerFingerCurl(this.triggerPull);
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
