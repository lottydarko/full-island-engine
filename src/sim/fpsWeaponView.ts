import * as THREE from 'three';
import { FPS_EYE_HEIGHT_M, FpsBridgeHooks, FpsRayTarget, TrainFrame } from './fpsBridge';
import {
  createSharedWeaponMesh,
  fireSharedWeapon,
  getSharedWeaponSpec,
  SHARED_WEAPON_IDS,
  SHARED_WEAPON_SPECS,
  SharedWeaponFxPool,
  type SharedWeaponId,
  type SharedWeaponSpec,
} from './sharedWeapon';
import { CollisionWorld } from './collisionWorld';
import { buildRealisticHands, type RealisticHandsRig } from '../fps/hands';
import {
  buildRetroSovietSmg,
  buildRusticRussianShotgun,
  buildRusticRussianSmg,
  type RetroWeaponRig,
} from '../fps/russianWeapons';
import {
  applyFreeHandParkourClimb,
  createDefaultParkourAnimState,
  lockRightHandOnGrip,
  type ParkourAnimState,
} from './parkourAnimState';

export type SharedWeaponSoundEvent =
  | 'fire'
  | 'dry_fire'
  | 'pump'
  | 'reload_start'
  | 'reload_end';

export interface FpsWeaponViewCallbacks {
  getRayTargets: (origin: THREE.Vector3, radiusM: number) => FpsRayTarget[];
  collisionWorld: CollisionWorld;
  fxPool: SharedWeaponFxPool;
  onHitNpc: (agentId: string, damage: number, shooterPos: THREE.Vector3) => void;
  onPlayShotSound: (weaponId?: SharedWeaponId) => void;
  /** Real kit audio events routed straight to src/fps/fpsAudio.ts via soundEvents.ts */
  onSoundEvent?: (event: SharedWeaponSoundEvent, weaponId: SharedWeaponId) => void;
  /** When true, mount real kit weapon rigs (src/fps/russianWeapons.ts) held by kit hands (src/fps/hands.ts). */
  useKitHands?: boolean;
  maxAnisotropy?: number;
  /** When true, external 6-slot director owns Digit1-6 switching. */
  disableDirectKeybinds?: boolean;
  /** Flat floor Y override for standalone room. */
  flatFloorY?: number;
  /** District tag override so standalone room never queries island map districts. */
  districtTagOverride?: string;
}

export interface FpsWeaponViewHandles {
  hooks: FpsBridgeHooks;
  isDrawn: () => boolean;
  isActive: () => boolean;
  toggleDraw: () => boolean;
  holsterImmediate: () => void;
  selectWeapon: (weaponId: SharedWeaponId) => SharedWeaponId;
  getWeaponId: () => SharedWeaponId;
  getWeaponSpec: () => SharedWeaponSpec;
  getSightLineY: () => number;
  getAmmoState: () => { ammoInMag: number; magazineSize: number; reloading: boolean };
  setAdsBlend: (ads01: number) => void;
  setSmokingLower: (lower01: number) => void;
  setDamageMultiplier: (mult: number) => void;
  setParkourState: (state: Readonly<ParkourAnimState>) => void;
  triggerFire: () => boolean;
  triggerReload: () => void;
  update: (
    dt: number,
    elapsed: number,
    camera: THREE.PerspectiveCamera,
    walkSpeedKmh: number,
  ) => void;
  dispose: () => void;
}

interface WeaponSlotView {
  id: SharedWeaponId;
  mesh: THREE.Group;
  kitRig: RetroWeaponRig | null;
  muzzleObj: THREE.Object3D;
  pumpForend: THREE.Object3D | null;
  pumpForendRestZ: number;
}

/**
 * First-person weapons viewmodel + shared arsenal firing controller
 * (1 = Service Carbine / AK-74M, 2 = Full-Auto Carbine / PP-41 Drum, 3 = Pump Shotgun / KS-23 Vostok).
 * When useKitHands is true, uses the real kit weapon rigs from src/fps/russianWeapons.ts
 * held by src/fps/hands.ts at exact PlayerKit hip/ADS coordinates with per-weapon reload choreography.
 */
export function createFpsWeaponView(
  camera: THREE.PerspectiveCamera,
  callbacks: FpsWeaponViewCallbacks,
): FpsWeaponViewHandles {
  const viewRoot = new THREE.Group();
  viewRoot.name = 'FpsWeaponViewRoot';
  viewRoot.visible = false;
  camera.add(viewRoot);

  const weaponPivot = new THREE.Group();
  viewRoot.add(weaponPivot);

  const useKitHands = callbacks.useKitHands === true;
  const maxAniso = callbacks.maxAnisotropy ?? 4;

  const slots: Record<SharedWeaponId, WeaponSlotView> = {} as Record<
    SharedWeaponId,
    WeaponSlotView
  >;
  const ammoByWeapon: Record<SharedWeaponId, number> = {
    service_carbine: SHARED_WEAPON_SPECS.service_carbine.magazineSize,
    full_auto_carbine: SHARED_WEAPON_SPECS.full_auto_carbine.magazineSize,
    pump_shotgun: SHARED_WEAPON_SPECS.pump_shotgun.magazineSize,
  };

  if (useKitHands) {
    // Real kit weapons from src/fps/russianWeapons.ts mounted at (0, 0, 0) inside weaponPivot,
    // matching PlayerKit's exact coordinate frame (-Z forward, grip at origin) so hands lock cleanly!
    const kitBuilders: Record<SharedWeaponId, () => RetroWeaponRig> = {
      service_carbine: () => buildRetroSovietSmg(maxAniso),
      full_auto_carbine: () => buildRusticRussianSmg(maxAniso),
      pump_shotgun: () => buildRusticRussianShotgun(maxAniso),
    };
    for (const id of SHARED_WEAPON_IDS) {
      const kitRig = kitBuilders[id]();
      kitRig.root.visible = id === 'service_carbine';
      kitRig.setMuzzleFlash(0);
      kitRig.setFlashlightOn(false);
      weaponPivot.add(kitRig.root);
      slots[id] = {
        id,
        mesh: kitRig.root,
        kitRig,
        muzzleObj: kitRig.muzzleTip,
        pumpForend: kitRig.pumpGroup ?? null,
        pumpForendRestZ: 0,
      };
    }
  } else {
    weaponPivot.position.set(0.21, -0.20, -0.42);
    for (const id of SHARED_WEAPON_IDS) {
      const mesh = createSharedWeaponMesh(0.86, id);
      mesh.rotation.y = Math.PI;
      mesh.visible = id === 'service_carbine';
      weaponPivot.add(mesh);

      const muzzleObj = mesh.getObjectByName('MuzzleAnchor') ?? mesh;
      const pumpForend = mesh.getObjectByName('PumpForend') ?? null;
      slots[id] = {
        id,
        mesh,
        kitRig: null,
        muzzleObj,
        pumpForend,
        pumpForendRestZ: pumpForend ? pumpForend.position.z : 0.31,
      };
    }
  }

  let kitHands: RealisticHandsRig | null = null;
  let leftArm: THREE.Group | null = null;
  const _kitLeftRestPos = new THREE.Vector3();
  const _kitLeftRestQuat = new THREE.Quaternion();
  const _kitRightRestPos = new THREE.Vector3();
  const _kitRightRestQuat = new THREE.Quaternion();
  const _reloadMagQuat = new THREE.Quaternion();
  const _reloadOverhandQuat = new THREE.Quaternion();
  const _reloadShellQuat = new THREE.Quaternion();
  const _tmpOffset = new THREE.Vector3();

  if (useKitHands) {
    kitHands = buildRealisticHands('medium', maxAniso);
    kitHands.setStance('smg');
    kitHands.getLeftHandRestPose(_kitLeftRestPos, _kitLeftRestQuat);
    kitHands.getRightHandRestPose(_kitRightRestPos, _kitRightRestQuat);
    kitHands.getReloadHandQuat('magGrip', _reloadMagQuat);
    kitHands.getReloadHandQuat('overhandPinch', _reloadOverhandQuat);
    kitHands.getReloadHandQuat('shellFeed', _reloadShellQuat);
    kitHands.leftHandGroup.position.copy(_kitLeftRestPos);
    kitHands.leftHandGroup.quaternion.copy(_kitLeftRestQuat);
    kitHands.rightHandGroup.position.copy(_kitRightRestPos);
    kitHands.rightHandGroup.quaternion.copy(_kitRightRestQuat);
    // Mounted at (0, 0, 0) in weaponPivot — exact same frame as all kit weapons!
    weaponPivot.add(kitHands.root);
  } else {
    const sleeveMat = new THREE.MeshStandardMaterial({
      color: '#1e242d',
      emissive: '#0c1118',
      emissiveIntensity: 0.35,
      roughness: 0.72,
      metalness: 0.1,
    });
    const gloveMat = new THREE.MeshStandardMaterial({
      color: '#161b22',
      emissive: '#0a0f16',
      emissiveIntensity: 0.3,
      roughness: 0.52,
      metalness: 0.16,
    });
    const knuckleMat = new THREE.MeshStandardMaterial({
      color: '#2d343e',
      emissive: '#0f1620',
      emissiveIntensity: 0.25,
      roughness: 0.4,
      metalness: 0.32,
    });

    const rightArm = new THREE.Group();
    const rForearm = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.044, 0.34, 10), sleeveMat);
    rForearm.rotation.x = Math.PI * 0.46;
    rForearm.rotation.z = -0.16;
    rForearm.position.set(0.045, -0.095, 0.18);
    rightArm.add(rForearm);
    const rPalm = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.068, 0.062), gloveMat);
    rPalm.position.set(0.004, -0.038, 0.012);
    rPalm.rotation.x = 0.24;
    rightArm.add(rPalm);
    const rKnuckle = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.018, 0.022), knuckleMat);
    rKnuckle.position.set(0.004, -0.014, -0.012);
    rightArm.add(rKnuckle);
    weaponPivot.add(rightArm);

    leftArm = new THREE.Group();
    const lForearm = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.043, 0.38, 10), sleeveMat);
    lForearm.rotation.x = Math.PI * 0.41;
    lForearm.rotation.z = 0.42;
    lForearm.rotation.y = 0.36;
    lForearm.position.set(-0.145, -0.105, -0.035);
    leftArm.add(lForearm);
    const lPalm = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.052, 0.072), gloveMat);
    lPalm.position.set(-0.012, -0.012, -0.235);
    lPalm.rotation.z = 0.28;
    leftArm.add(lPalm);
    const lKnuckle = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.016, 0.024), knuckleMat);
    lKnuckle.position.set(-0.024, -0.028, -0.235);
    leftArm.add(lKnuckle);
    weaponPivot.add(leftArm);
  }

  // State
  let currentWeaponId: SharedWeaponId = 'service_carbine';
  let active = false;
  let mode: 'driving' | 'onFoot' | 'train' = 'driving';
  let drawn = true;
  let drawFrac = 0;
  let adsBlend = 0;
  let smokingLower = 0;
  let damageMultiplier = 1.0;
  let parkourState: Readonly<ParkourAnimState> = createDefaultParkourAnimState();
  let recoilKick = 0;
  let triggerPull = 0;
  let slidePos = 0;
  let flashTimer = 0;
  let fireHeat = 0;
  let fireCooldown = 0;
  let pumpTimer = 0;
  let pumpSoundPlayed = false;
  let reloadPumpPlayed = false;
  let lastShotAtMs = -Infinity;
  let lastDryFireAtMs = -Infinity;
  let reloadTimer = 0;
  let swayPhase = 0;
  let trainSpeedMps = 0;
  let trainYawRate = 0;
  let trainSeated = false;

  const _rayDir = new THREE.Vector3();
  const _muzzleWorld = new THREE.Vector3();

  const resetWeaponMechanicalParts = (slot: WeaponSlotView) => {
    if (slot.kitRig) {
      slot.kitRig.magazineGroup.position.set(0, 0, 0);
      slot.kitRig.magazineGroup.rotation.set(0, 0, 0);
      slot.kitRig.setSlideOffset(0);
      slot.kitRig.setPumpOffset?.(0);
      slot.kitRig.setMuzzleFlash(0);
      if (slot.kitRig.shellInsertMesh) {
        slot.kitRig.shellInsertMesh.visible = false;
        slot.kitRig.shellInsertMesh.position.set(0, -0.026, -0.075);
      }
    } else if (slot.pumpForend) {
      slot.pumpForend.position.z = slot.pumpForendRestZ;
    }
  };

  const syncKitHandStance = (wid: SharedWeaponId) => {
    if (!kitHands) return;
    kitHands.setStance(wid === 'pump_shotgun' ? 'shotgun' : 'smg');
    kitHands.getLeftHandRestPose(_kitLeftRestPos, _kitLeftRestQuat);
    kitHands.getRightHandRestPose(_kitRightRestPos, _kitRightRestQuat);
    kitHands.leftHandGroup.position.copy(_kitLeftRestPos);
    kitHands.leftHandGroup.quaternion.copy(_kitLeftRestQuat);
    kitHands.rightHandGroup.position.copy(_kitRightRestPos);
    kitHands.rightHandGroup.quaternion.copy(_kitRightRestQuat);
    kitHands.resetLeftElbowPose(0);
    kitHands.resetRightElbowPose(0);
    kitHands.setLeftHandReloadPose(0, 0);
  };

  const selectWeapon = (weaponId: SharedWeaponId): SharedWeaponId => {
    if (!slots[weaponId]) return currentWeaponId;
    if (weaponId === currentWeaponId) return currentWeaponId;

    const prevSlot = slots[currentWeaponId];
    resetWeaponMechanicalParts(prevSlot);
    prevSlot.mesh.visible = false;

    currentWeaponId = weaponId;
    slots[currentWeaponId].mesh.visible = true;
    resetWeaponMechanicalParts(slots[currentWeaponId]);
    syncKitHandStance(currentWeaponId);
    reloadTimer = 0;
    pumpTimer = 0;
    pumpSoundPlayed = false;
    reloadPumpPlayed = false;
    slidePos = 0;
    flashTimer = 0;
    fireHeat = 0;
    fireCooldown = 0.14;
    recoilKick = 0;
    drawn = true;
    drawFrac = Math.min(drawFrac, 0.12);
    return currentWeaponId;
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (!active || callbacks.disableDirectKeybinds) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.key === '1') selectWeapon('service_carbine');
    else if (e.key === '2') selectWeapon('full_auto_carbine');
    else if (e.key === '3') selectWeapon('pump_shotgun');
  };
  if (typeof window !== 'undefined' && !callbacks.disableDirectKeybinds) {
    window.addEventListener('keydown', onKeyDown);
  }

  const hooks: FpsBridgeHooks = {
    onEnterOnFoot: (_spawnPos: THREE.Vector3, _yaw: number) => {
      mode = 'onFoot';
      active = true;
      drawn = true;
      drawFrac = 0.15;
      trainSpeedMps = 0;
      trainYawRate = 0;
      trainSeated = false;
      viewRoot.visible = true;
      void FPS_EYE_HEIGHT_M;
    },
    onEnterTrain: (frame: TrainFrame) => {
      mode = 'train';
      active = true;
      drawn = true;
      drawFrac = 0.15;
      trainSpeedMps = frame.velocity.length();
      trainYawRate = frame.yawDeltaPerSec;
      trainSeated = frame.seated;
      viewRoot.visible = true;
    },
    updateTrainFrame: (frame: TrainFrame) => {
      if (mode !== 'train') return;
      trainSpeedMps = frame.velocity.length();
      trainYawRate = frame.yawDeltaPerSec;
      trainSeated = frame.seated;
    },
    onEnterVehicle: () => {
      mode = 'driving';
      active = false;
      drawFrac = 0;
      recoilKick = 0;
      pumpTimer = 0;
      viewRoot.visible = false;
    },
    getRayTargets: callbacks.getRayTargets,
  };

  const toggleDraw = (): boolean => {
    if (!active) return false;
    drawn = !drawn;
    return drawn;
  };

  const holsterImmediate = () => {
    drawn = false;
    drawFrac = 0;
    recoilKick = 0;
    pumpTimer = 0;
    reloadTimer = 0;
    flashTimer = 0;
    resetWeaponMechanicalParts(slots[currentWeaponId]);
    viewRoot.visible = false;
  };

  const triggerReload = () => {
    const spec = getSharedWeaponSpec(currentWeaponId);
    if (!active || !drawn || reloadTimer > 0 || smokingLower > 0.08) return;
    if (ammoByWeapon[currentWeaponId] >= spec.magazineSize) return;
    reloadTimer = spec.reloadSec;
    reloadPumpPlayed = false;
    pumpTimer = 0;
    pumpSoundPlayed = false;
    callbacks.onSoundEvent?.('reload_start', currentWeaponId);
  };

  const triggerFire = (): boolean => {
    const spec = getSharedWeaponSpec(currentWeaponId);
    if (
      !active ||
      !drawn ||
      drawFrac < 0.72 ||
      reloadTimer > 0 ||
      fireCooldown > 0 ||
      smokingLower > 0.08
    ) {
      return false;
    }
    const nowMs = performance.now();
    if (nowMs - lastShotAtMs < 1000 / spec.fireRateHz) {
      return false;
    }
    if (ammoByWeapon[currentWeaponId] <= 0) {
      if (nowMs - lastDryFireAtMs > 260) {
        lastDryFireAtMs = nowMs;
        callbacks.onSoundEvent?.('dry_fire', currentWeaponId);
      }
      triggerReload();
      return false;
    }

    ammoByWeapon[currentWeaponId]--;
    lastShotAtMs = nowMs;
    fireCooldown = 1 / spec.fireRateHz;
    triggerPull = 1;
    slidePos = 0.068;

    const adsRecoilDamp = THREE.MathUtils.lerp(1.0, 0.58, adsBlend);
    if (currentWeaponId === 'pump_shotgun') {
      recoilKick = Math.min(1.45, recoilKick + 1.25 * adsRecoilDamp);
      pumpTimer = spec.pumpCycleSec;
      pumpSoundPlayed = false;
      flashTimer = 0.092;
      fireHeat = Math.min(1, fireHeat + 0.78);
    } else if (currentWeaponId === 'full_auto_carbine') {
      recoilKick = Math.min(0.95, recoilKick + 0.44 * adsRecoilDamp);
      flashTimer = 0.056;
      fireHeat = Math.min(1, fireHeat + 0.24);
    } else {
      recoilKick = Math.min(1.0, recoilKick + 0.65 * adsRecoilDamp);
      flashTimer = 0.056;
      fireHeat = Math.min(1, fireHeat + 0.26);
    }

    const activeSlot = slots[currentWeaponId];
    camera.getWorldDirection(_rayDir);
    activeSlot.muzzleObj.getWorldPosition(_muzzleWorld);
    if (
      !Number.isFinite(_muzzleWorld.x + _muzzleWorld.y + _muzzleWorld.z) ||
      _muzzleWorld.distanceToSquared(camera.position) > 9
    ) {
      _muzzleWorld.copy(camera.position).addScaledVector(_rayDir, 0.45);
      _muzzleWorld.y -= 0.12;
    }

    const targets = hooks.getRayTargets(camera.position, spec.rangeM);
    const distTag = callbacks.districtTagOverride ?? 'DEMO';
    const spreadRad = spec.playerSpreadRad * THREE.MathUtils.lerp(1.0, 0.38, adsBlend);

    const hit = fireSharedWeapon({
      origin: camera.position.clone(),
      muzzleWorld: _muzzleWorld.clone(),
      dir: _rayDir,
      shooterKind: 'player',
      shooterId: 'player',
      spreadRad,
      rayTargets: targets,
      collisionWorld: callbacks.collisionWorld,
      fxPool: callbacks.fxPool,
      districtId: distTag,
      onSound: () => callbacks.onPlayShotSound(currentWeaponId),
      listenerPos: camera.position,
      weaponId: currentWeaponId,
      flatFloorY: callbacks.flatFloorY,
    });

    if (hit.hits && hit.hits.length > 0) {
      for (let i = 0; i < hit.hits.length; i++) {
        const ph = hit.hits[i];
        if (ph.kind === 'npc' && ph.agentId) {
          callbacks.onHitNpc(ph.agentId, Math.round(ph.damage * damageMultiplier), camera.position);
        }
      }
    } else if (hit.hit && hit.kind === 'npc' && hit.agentId) {
      callbacks.onHitNpc(hit.agentId, Math.round(hit.damage * damageMultiplier), camera.position);
    }

    if (ammoByWeapon[currentWeaponId] <= 0) {
      reloadTimer = spec.reloadSec;
      reloadPumpPlayed = false;
      pumpTimer = 0;
      pumpSoundPlayed = false;
      callbacks.onSoundEvent?.('reload_start', currentWeaponId);
    }
    return true;
  };

  const update = (
    dt: number,
    elapsed: number,
    _camera: THREE.PerspectiveCamera,
    walkSpeedKmh: number,
  ) => {
    if (!active) {
      viewRoot.visible = false;
      return;
    }

    const spec = getSharedWeaponSpec(currentWeaponId);
    const activeSlot = slots[currentWeaponId];
    const kitRig = activeSlot.kitRig;

    fireCooldown = Math.max(0, fireCooldown - dt);
    if (pumpTimer > 0) {
      pumpTimer = Math.max(0, pumpTimer - dt);
    }
    if (reloadTimer > 0) {
      reloadTimer = Math.max(0, reloadTimer - dt);
      if (reloadTimer === 0) {
        ammoByWeapon[currentWeaponId] = spec.magazineSize;
        reloadPumpPlayed = false;
        resetWeaponMechanicalParts(activeSlot);
        callbacks.onSoundEvent?.('reload_end', currentWeaponId);
        if (kitHands) {
          kitHands.leftHandGroup.position.copy(_kitLeftRestPos);
          kitHands.leftHandGroup.quaternion.copy(_kitLeftRestQuat);
          kitHands.setLeftHandReloadPose(0, 0);
        }
      }
    }

    triggerPull = Math.max(0, triggerPull - dt * 7.5);
    fireHeat = Math.max(0, fireHeat - dt * 0.6);
    if (flashTimer > 0) {
      flashTimer = Math.max(0, flashTimer - dt);
    }
    if (reloadTimer <= 0) {
      slidePos = THREE.MathUtils.damp(slidePos, 0, 26, dt);
    }

    const targetDraw = drawn ? 1.0 : 0.0;
    const drawRate = drawn ? 6.5 : 8.0;
    drawFrac = THREE.MathUtils.damp(drawFrac, targetDraw, drawRate, dt);
    recoilKick = THREE.MathUtils.damp(
      recoilKick,
      0,
      currentWeaponId === 'pump_shotgun' ? 9.5 : 14.0,
      dt,
    );

    viewRoot.visible = drawFrac > 0.02;
    if (!viewRoot.visible) return;

    const walkNorm = mode === 'onFoot' ? Math.min(1, walkSpeedKmh / 18) : 0;
    const trainNorm = mode === 'train' ? Math.min(1, trainSpeedMps / 22) : 0;
    swayPhase += dt * (2.2 + walkNorm * 8.5 + trainNorm * 3.8);

    const adsSmooth = adsBlend * adsBlend * (3 - 2 * adsBlend);
    const swayMult = THREE.MathUtils.lerp(1.0, 0.24, adsSmooth);
    const bobX = Math.cos(swayPhase * 0.5) * (0.002 + walkNorm * 0.011) * swayMult;
    const bobY = Math.abs(Math.sin(swayPhase)) * -(0.002 + walkNorm * 0.012) * swayMult;
    const trainSwayX =
      mode === 'train'
        ? THREE.MathUtils.clamp(-trainYawRate * 0.04, -0.025, 0.025) +
          Math.sin(elapsed * 4.2) * 0.003 * trainNorm
        : 0;

    const isReloading = reloadTimer > 0;
    const reloadU = isReloading ? 1 - reloadTimer / spec.reloadSec : 0;

    let reloadPosX = 0;
    let reloadPosY = 0;
    let reloadPosZ = 0;
    let reloadRotX = 0;
    let reloadRotY = 0;
    let reloadRotZ = 0;
    let pumpStroke = 0;
    let pumpTilt = 0;

    // -----------------------------------------------------------------------
    // PER-WEAPON RELOAD & PUMP CHOREOGRAPHY (unique to each kit weapon!)
    // -----------------------------------------------------------------------
    if (useKitHands && kitRig && kitHands) {
      if (currentWeaponId === 'pump_shotgun') {
        if (!isReloading && pumpTimer > 0 && spec.pumpCycleSec > 0) {
          const u = 1.0 - pumpTimer / spec.pumpCycleSec;
          if (u > 0.14 && u < 0.54) {
            if (!pumpSoundPlayed) {
              pumpSoundPlayed = true;
              callbacks.onSoundEvent?.('pump', 'pump_shotgun');
            }
            const p = (u - 0.14) / 0.4;
            pumpStroke = Math.sin(p * Math.PI);
            pumpTilt = pumpStroke;
          }
          kitRig.setPumpOffset?.(pumpStroke);
          kitHands.leftHandGroup.position
            .copy(_kitLeftRestPos)
            .add(_tmpOffset.set(0, 0, pumpStroke * 0.095));
          kitHands.leftHandGroup.quaternion.copy(_kitLeftRestQuat);
        } else if (isReloading) {
          // KS-23 Vostok: tilt sideways exposing loading gate -> 4 individual shell feeds -> final pump rack!
          const bell = Math.sin(reloadU * Math.PI);
          if (reloadU < 0.78) {
            const feedPhase = reloadU / 0.78;
            const shellCount = 4;
            const shellCycle = (feedPhase * shellCount) % 1;
            const feedPush = Math.sin(shellCycle * Math.PI);
            const cant = Math.min(1, feedPhase * 5) * Math.min(1, (1 - feedPhase) * 6);

            reloadPosX = -0.025 * cant;
            reloadPosY = -0.03 * cant + feedPush * 0.012;
            reloadRotX = 0.24 * cant + feedPush * 0.045;
            reloadRotZ = -0.52 * cant;

            if (kitRig.shellInsertMesh) {
              kitRig.shellInsertMesh.visible = shellCycle > 0.08 && shellCycle < 0.92;
              kitRig.shellInsertMesh.position.set(
                0,
                -0.095 + feedPush * 0.072,
                -0.075,
              );
            }
            kitHands.leftHandGroup.position
              .copy(_kitLeftRestPos)
              .add(_tmpOffset.set(0.018 * cant, -0.068 * cant + feedPush * 0.062, 0.135 * cant));
            kitHands.leftHandGroup.quaternion
              .copy(_kitLeftRestQuat)
              .slerp(_reloadShellQuat, cant);
            kitHands.setLeftHandReloadPose(0.55 * (1 - feedPush * 0.4), 0);
            kitRig.setPumpOffset?.(0);
          } else {
            // Final crisp chamber pump rack
            if (!reloadPumpPlayed) {
              reloadPumpPlayed = true;
              callbacks.onSoundEvent?.('pump', 'pump_shotgun');
            }
            if (kitRig.shellInsertMesh) kitRig.shellInsertMesh.visible = false;
            const rackP = (reloadU - 0.78) / 0.22;
            pumpStroke = Math.sin(rackP * Math.PI);
            pumpTilt = pumpStroke * 0.9;
            reloadPosY = -0.015 * bell;
            reloadRotZ = -0.14 * pumpStroke;
            kitRig.setPumpOffset?.(pumpStroke);
            kitHands.leftHandGroup.position
              .copy(_kitLeftRestPos)
              .add(_tmpOffset.set(0, 0, pumpStroke * 0.095));
            kitHands.leftHandGroup.quaternion.copy(_kitLeftRestQuat);
            kitHands.setLeftHandReloadPose(0, 0);
          }
        } else {
          kitRig.setPumpOffset?.(0);
          if (kitRig.shellInsertMesh) kitRig.shellInsertMesh.visible = false;
          kitHands.setLeftHandReloadPose(0, 0);
        }
      } else if (currentWeaponId === 'full_auto_carbine') {
        // PP-41 Drum SMG: heavy circular 71-round drum straight-drop -> straight vertical seat -> overhand bolt rack
        if (isReloading) {
          const bell = Math.sin(reloadU * Math.PI);
          reloadPosY = -bell * 0.045;
          reloadRotX = bell * 0.22;
          reloadRotZ = -bell * 0.30;

          if (reloadU < 0.32) {
            const t = reloadU / 0.32;
            const ease = t * t;
            kitRig.magazineGroup.position.set(0, -0.22 * ease, 0.015 * ease);
            kitRig.magazineGroup.rotation.set(0.08 * ease, 0, 0);
            kitHands.leftHandGroup.position
              .copy(_kitLeftRestPos)
              .add(_tmpOffset.set(0.01, -0.14 * ease, 0.055));
            kitHands.leftHandGroup.quaternion
              .copy(_kitLeftRestQuat)
              .slerp(_reloadMagQuat, Math.min(1, t * 2.2));
            kitHands.setLeftHandReloadPose(Math.min(1, t * 1.4), 0);
            slidePos = 0;
          } else if (reloadU < 0.68) {
            const t = (reloadU - 0.32) / 0.36;
            const ease = 1 - Math.pow(1 - t, 3);
            const seatBump = t > 0.85 ? Math.sin(((t - 0.85) / 0.15) * Math.PI) : 0;
            kitRig.magazineGroup.position.set(0, -0.22 * (1 - ease), 0.015 * (1 - ease));
            kitRig.magazineGroup.rotation.set(0.08 * (1 - ease), 0, 0);
            reloadPosY += seatBump * 0.018;
            reloadRotX += seatBump * 0.05;
            kitHands.leftHandGroup.position
              .copy(_kitLeftRestPos)
              .add(_tmpOffset.set(0.01, -0.14 * (1 - ease), 0.055));
            kitHands.leftHandGroup.quaternion
              .copy(_kitLeftRestQuat)
              .slerp(_reloadMagQuat, 1 - Math.max(0, (t - 0.8) * 4));
            kitHands.setLeftHandReloadPose(0.85 * (1 - ease * 0.4), 0);
            slidePos = 0;
          } else {
            kitRig.magazineGroup.position.set(0, 0, 0);
            kitRig.magazineGroup.rotation.set(0, 0, 0);
            const rack = Math.sin(((reloadU - 0.68) / 0.32) * Math.PI);
            slidePos = rack * 0.068;
            reloadRotZ -= rack * 0.14;
            kitHands.leftHandGroup.position
              .copy(_kitLeftRestPos)
              .add(_tmpOffset.set(0.015, 0.055 * rack, 0.085 * rack));
            kitHands.leftHandGroup.quaternion
              .copy(_kitLeftRestQuat)
              .slerp(_reloadOverhandQuat, rack);
            kitHands.setLeftHandReloadPose(0.25, rack);
          }
        } else {
          kitRig.magazineGroup.position.set(0, 0, 0);
          kitRig.magazineGroup.rotation.set(0, 0, 0);
          kitHands.setLeftHandReloadPose(0, 0);
        }
      } else {
        // AK-74M Service Carbine: rock-and-lock curved Bakelite banana mag out -> rock fresh mag in -> overhand AK bolt rack
        if (isReloading) {
          const bell = Math.sin(reloadU * Math.PI);
          reloadPosY = -bell * 0.038;
          reloadRotX = bell * 0.20;
          reloadRotZ = -bell * 0.38;

          if (reloadU < 0.28) {
            const t = reloadU / 0.28;
            const ease = t * t;
            kitRig.magazineGroup.position.set(0, -0.16 * ease, -0.055 * ease);
            kitRig.magazineGroup.rotation.set(-0.42 * ease, 0, 0);
            kitHands.leftHandGroup.position
              .copy(_kitLeftRestPos)
              .add(_tmpOffset.set(-0.015, -0.105 * ease, 0.035));
            kitHands.leftHandGroup.quaternion
              .copy(_kitLeftRestQuat)
              .slerp(_reloadMagQuat, Math.min(1, t * 2.4));
            kitHands.setLeftHandReloadPose(Math.min(1, t * 1.3), 0);
            slidePos = 0;
          } else if (reloadU < 0.64) {
            const t = (reloadU - 0.28) / 0.36;
            const ease = 1 - Math.pow(1 - t, 3);
            const lockRock = t > 0.78 ? Math.sin(((t - 0.78) / 0.22) * Math.PI) : 0;
            kitRig.magazineGroup.position.set(0, -0.16 * (1 - ease), -0.055 * (1 - ease));
            kitRig.magazineGroup.rotation.set(-0.36 * (1 - ease), 0, 0);
            reloadPosY += lockRock * 0.014;
            reloadRotX += lockRock * 0.04;
            kitHands.leftHandGroup.position
              .copy(_kitLeftRestPos)
              .add(_tmpOffset.set(-0.015, -0.105 * (1 - ease), 0.035));
            kitHands.leftHandGroup.quaternion
              .copy(_kitLeftRestQuat)
              .slerp(_reloadMagQuat, 1 - Math.max(0, (t - 0.8) * 4));
            kitHands.setLeftHandReloadPose(0.8 * (1 - ease * 0.35), 0);
            slidePos = 0;
          } else {
            kitRig.magazineGroup.position.set(0, 0, 0);
            kitRig.magazineGroup.rotation.set(0, 0, 0);
            const rack = Math.sin(((reloadU - 0.64) / 0.36) * Math.PI);
            slidePos = rack * 0.068;
            reloadRotY = 0.08 * rack;
            kitHands.leftHandGroup.position
              .copy(_kitLeftRestPos)
              .add(_tmpOffset.set(0.025 * rack, 0.052 * rack, 0.095 * rack));
            kitHands.leftHandGroup.quaternion
              .copy(_kitLeftRestQuat)
              .slerp(_reloadOverhandQuat, rack);
            kitHands.setLeftHandReloadPose(0.25, rack);
          }
        } else {
          kitRig.magazineGroup.position.set(0, 0, 0);
          kitRig.magazineGroup.rotation.set(0, 0, 0);
          kitHands.setLeftHandReloadPose(0, 0);
        }
      }

      // Drive kit weapon mechanical animations + rear 4-LED telemetry panel!
      kitRig.setSlideOffset(slidePos);
      kitRig.setTriggerPull(triggerPull);
      kitRig.setFireGlow(fireHeat);
      kitRig.setMuzzleFlash(
        flashTimer > 0
          ? Math.min(1, flashTimer / (currentWeaponId === 'pump_shotgun' ? 0.092 : 0.056))
          : 0,
      );
      kitRig.updateLeds(ammoByWeapon[currentWeaponId], spec.magazineSize, isReloading, elapsed);

      const pk = parkourState;
      const isShotgun = currentWeaponId === 'pump_shotgun';
      const isDrumSmg = currentWeaponId === 'full_auto_carbine';
      const wallParkourBlend = Math.max(pk.wallRunBlend, pk.wallSlideBlend);
      const climbBlend = Math.max(pk.ledgeBlend, pk.armClimbBlend, pk.wallRunUpBlend * 0.85);
      const combatBusy = isReloading || pumpTimer > 0;

      // Exact PlayerKit hip & ADS coordinates + per-weapon parkour & tiered traversal kinematics
      // Set weaponPivot transform FIRST so world->local conversion for PlayerKit's LeftHandPivot is exact!
      const hipX = 0.112;
      const hipY = -0.102;
      const hipZ = isShotgun ? -0.34 : -0.31;
      const adsX = 0;
      const adsY = -kitRig.sightLineY;
      const adsZ = isShotgun ? -0.25 : -0.24;

      const holsterDrop = (1 - drawFrac) * 0.28 + smokingLower * 0.34;
      const recoilPitch =
        (isShotgun ? recoilKick * 0.125 : recoilKick * 0.072) *
        THREE.MathUtils.lerp(1.0, 0.55, adsSmooth);
      const recoilBack =
        (isShotgun ? recoilKick * 0.062 : recoilKick * 0.042) *
        THREE.MathUtils.lerp(1.0, 0.65, adsSmooth);
      const breathY = Math.sin(elapsed * 1.8) * 0.0024 * (1 - adsSmooth * 0.72);

      // Per-weapon jump/airborne weight lag (KS-23 heaviest 1.35, PP-41 1.12, AK-74M 1.04)
      const weightLag = isShotgun ? 1.35 : isDrumSmg ? 1.12 : 1.04;
      const velNorm = THREE.MathUtils.clamp(pk.verticalVel / 10.5, -1, 1);
      const airMask = pk.airBlend * (1 - adsSmooth * 0.75);
      const jumpPosY =
        (-velNorm * 0.026 * weightLag - pk.landPulse * 0.044 * weightLag) * (1 - adsSmooth * 0.7);
      const jumpPosZ = -Math.max(0, velNorm) * 0.018 * airMask;
      const jumpRotX =
        velNorm * (isShotgun ? 0.15 : 0.12) * airMask -
        pk.landPulse * 0.12 * (1 - adsSmooth * 0.65);
      const jumpRotZ = (isShotgun ? -0.10 : isDrumSmg ? -0.07 : 0.08) * airMask;

      // Exact PlayerKit wall-run & wall-slide offsets (zero counter-roll per TILT LAW)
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

      const slideCant = pk.slideBlend * (1 - adsSmooth * 0.8);
      const slidePosY = -0.020 * slideCant;
      const slideRotZ = (isShotgun ? -0.26 : -0.21) * slideCant;

      // Tier 2 (Waist Vault / Hood Slide): light, quick right cant — barrel stays forward & ready!
      const vaultArc = Math.sin(THREE.MathUtils.clamp(pk.vaultProgress01, 0, 1) * Math.PI);
      const vaultMask = pk.vaultBlend * (1 - adsSmooth * 0.55);
      const vaultPosX = 0.042 * vaultArc * vaultMask;
      const vaultPosY = (-0.018 * vaultArc) * vaultMask;
      const vaultRotX = (-0.055 * vaultArc) * vaultMask;
      const vaultRotZ = (-0.16 * vaultArc) * vaultMask;

      // Tier 3 (Chest Step-Up Scramble): crisp athletic hop/knee-up heave — both hands stay on weapon!
      const stepArc = Math.sin(THREE.MathUtils.clamp(pk.stepUpProgress01, 0, 1) * Math.PI);
      const stepMask = pk.stepUpBlend * (1 - adsSmooth * 0.65);
      const stepPosY = (0.014 * stepArc - 0.022 * pk.stepUpProgress01 * (1 - pk.stepUpProgress01) * 4) * stepMask;
      const stepRotX = (0.075 * stepArc) * stepMask;
      const stepRotZ = (-0.09 * stepArc) * stepMask;

      // Tier 4 (Above-Shoulder Climb): subtle right-hand retention tuck so rifle & right arm stay cleanly gripped in frame
      const climbPullWave =
        pk.parkourState === 'ledgeClimb'
          ? Math.sin(THREE.MathUtils.clamp(pk.ledgeClimbProgress01, 0, 1) * Math.PI)
          : pk.parkourState === 'armClimb'
            ? Math.sin(pk.armClimbPhase) * 0.35
            : 0;
      const climbPosX = (isShotgun ? 0.088 : isDrumSmg ? 0.082 : 0.078) * climbBlend;
      const climbPosY =
        ((isShotgun ? -0.056 : isDrumSmg ? -0.048 : -0.044) - climbPullWave * 0.022) * climbBlend;
      const climbPosZ = (isShotgun ? 0.022 : 0.018) * climbBlend;
      const climbRotX =
        ((isShotgun ? 0.24 : isDrumSmg ? 0.21 : 0.19) + climbPullWave * 0.06) * climbBlend;
      const climbRotY = (isShotgun ? 0.14 : 0.12) * climbBlend;
      const climbRotZ =
        ((isShotgun ? -0.24 : isDrumSmg ? -0.21 : -0.19) - climbPullWave * 0.05) * climbBlend;

      weaponPivot.position.set(
        THREE.MathUtils.lerp(hipX, adsX, adsSmooth) +
          bobX +
          reloadPosX -
          pumpTilt * 0.010 +
          wallPivotX +
          vaultPosX +
          climbPosX,
        THREE.MathUtils.lerp(hipY, adsY, adsSmooth) +
          bobY +
          breathY -
          holsterDrop +
          reloadPosY +
          recoilKick * 0.010 -
          pumpTilt * 0.008 +
          jumpPosY +
          wallPivotY +
          slidePosY +
          vaultPosY +
          stepPosY +
          climbPosY,
        THREE.MathUtils.lerp(hipZ, adsZ, adsSmooth) +
          recoilBack +
          reloadPosZ +
          pumpStroke * 0.012 +
          jumpPosZ +
          wallPivotZ +
          climbPosZ,
      );
      weaponPivot.rotation.order = 'YXZ';
      weaponPivot.rotation.set(
        recoilPitch -
          (1 - drawFrac) * 0.48 -
          smokingLower * 0.62 +
          reloadRotX +
          pumpTilt * 0.055 +
          jumpRotX +
          vaultRotX +
          stepRotX +
          climbRotX,
        reloadRotY - pumpTilt * 0.03 + climbRotY,
        -recoilKick * 0.028 * (1 - adsSmooth * 0.6) -
          (1 - drawFrac) * 0.20 +
          reloadRotZ +
          pumpTilt * 0.12 +
          jumpRotZ +
          slideRotZ +
          vaultRotZ +
          stepRotZ +
          climbRotZ,
      );

      // Update world matrices BEFORE solving world-locked free left hand on climb/vault!
      _camera.updateMatrixWorld(true);
      weaponPivot.updateMatrixWorld(true);

      kitHands.setTriggerFingerCurl(triggerPull);
      kitHands.updateAliveMotion(
        dt,
        elapsed,
        Math.min(1, recoilKick),
        adsBlend,
        combatBusy || climbBlend > 0.03 || pk.vaultBlend > 0.02,
        triggerPull,
        Math.min(1, walkNorm + pk.slideBlend + wallParkourBlend + climbBlend + pk.vaultBlend),
      );

      // Free left hand parkour layer: exact PlayerKit climb / waist-vault hood brush / wall-run
      if (!combatBusy) {
        const climbOrVaultHandled = applyFreeHandParkourClimb(
          kitHands,
          weaponPivot,
          pk,
          dt,
          elapsed,
          false,
        );
        if (!climbOrVaultHandled && wallParkourBlend > 0.01 && pk.wallSide !== 0) {
          kitHands.setWallParkourPose({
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
          // Keep right hand locked firmly on weapon grip even when setWallParkourPose runs!
          lockRightHandOnGrip(kitHands);
        } else if (!climbOrVaultHandled) {
          const alpha = 1 - Math.exp(-14 * dt);
          kitHands.leftHandGroup.position.lerp(_kitLeftRestPos, alpha);
          kitHands.leftHandGroup.quaternion.slerp(_kitLeftRestQuat, alpha);
          kitHands.setPickupHandPose(0, 0);
          kitHands.resetLeftElbowPose(dt);
          lockRightHandOnGrip(kitHands);
        }
      } else {
        lockRightHandOnGrip(kitHands);
      }
      return;
    }

    // Legacy non-kit path (untouched for main game)
    const reloadDip = isReloading ? Math.sin(reloadU * Math.PI) * 0.12 : 0;
    const holsterDrop = (1 - drawFrac) * 0.34 + smokingLower * 0.34;
    const seatedOffsetY = trainSeated ? -0.015 : 0;

    if (currentWeaponId === 'pump_shotgun') {
      if (pumpTimer > 0 && spec.pumpCycleSec > 0) {
        const u = 1.0 - pumpTimer / spec.pumpCycleSec;
        if (u > 0.16 && u < 0.78) {
          const p = (u - 0.16) / 0.62;
          pumpStroke = Math.sin(p * Math.PI);
          pumpTilt = pumpStroke;
        }
      } else if (isReloading && reloadU > 0.78 && reloadU < 0.96) {
        const p = (reloadU - 0.78) / 0.18;
        pumpStroke = Math.sin(p * Math.PI);
        pumpTilt = pumpStroke * 0.8;
      }
      if (activeSlot.pumpForend) {
        activeSlot.pumpForend.position.z = activeSlot.pumpForendRestZ - pumpStroke * 0.098;
      }
      if (leftArm) {
        leftArm.position.set(0, -0.008, -0.022 + pumpStroke * 0.084);
      }
    } else if (leftArm) {
      leftArm.position.set(0, 0, 0);
    }

    const recoilPitch =
      currentWeaponId === 'pump_shotgun' ? recoilKick * 0.145 : recoilKick * 0.085;
    const recoilBack =
      currentWeaponId === 'pump_shotgun' ? recoilKick * 0.072 : recoilKick * 0.048;

    weaponPivot.position.set(
      0.205 + bobX + trainSwayX - pumpTilt * 0.012,
      -0.195 +
        bobY -
        holsterDrop -
        reloadDip +
        seatedOffsetY +
        recoilKick * 0.014 -
        pumpTilt * 0.01,
      -0.41 + recoilBack + pumpStroke * 0.014,
    );
    weaponPivot.rotation.set(
      recoilPitch - (1 - drawFrac) * 0.58 - reloadDip * 1.4 + pumpTilt * 0.065,
      trainSwayX * 0.65 - pumpTilt * 0.04,
      -recoilKick * 0.035 - (1 - drawFrac) * 0.24 + pumpTilt * 0.16,
    );
  };

  return {
    hooks,
    isDrawn: () => drawn && active,
    isActive: () => active,
    toggleDraw,
    holsterImmediate,
    selectWeapon,
    getWeaponId: () => currentWeaponId,
    getWeaponSpec: () => getSharedWeaponSpec(currentWeaponId),
    getSightLineY: () => slots[currentWeaponId].kitRig?.sightLineY ?? 0.0685,
    getAmmoState: () => ({
      ammoInMag: ammoByWeapon[currentWeaponId],
      magazineSize: getSharedWeaponSpec(currentWeaponId).magazineSize,
      reloading: reloadTimer > 0,
    }),
    setAdsBlend: (ads01: number) => {
      adsBlend = THREE.MathUtils.clamp(ads01, 0, 1);
    },
    setSmokingLower: (lower01: number) => {
      smokingLower = THREE.MathUtils.clamp(lower01, 0, 1);
    },
    setDamageMultiplier: (mult: number) => {
      damageMultiplier = Math.max(0.5, mult);
    },
    setParkourState: (state: Readonly<ParkourAnimState>) => {
      parkourState = state;
    },
    triggerFire,
    triggerReload,
    update,
    dispose: () => {
      if (typeof window !== 'undefined' && !callbacks.disableDirectKeybinds) {
        window.removeEventListener('keydown', onKeyDown);
      }
      for (const id of SHARED_WEAPON_IDS) {
        slots[id].kitRig?.dispose();
      }
      kitHands?.dispose();
      camera.remove(viewRoot);
    },
  };
}
