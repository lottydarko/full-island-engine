// Articulated armed enemy shooters for ?demo=2 (Archive Hall & Street Lot).
// Tactical silhouettes holding real shared black carbines w/ red aim LED,
// 3-round bursts via fireSharedWeapon, punchy gunshot audio, hit stagger,
// dark maroon blood bursts, and grounded floor corpses.
// Zero per-frame heap allocations in update().

import * as THREE from 'three';
import { arenaAudio } from './arenaAudio';
import type { CollisionWorld } from './collisionWorld';
import {
  createEnemyCarbineVisual,
  disposeEnemyCarbineVisual,
  MuzzleFlashLightPool,
  triggerEnemyCarbineFlash,
  updateEnemyCarbineVisual,
  type EnemyCarbineVisual,
} from './enemyWeapons';
import type { FpsRayTarget } from './fpsBridge';
import { fireSharedWeapon, type SharedWeaponFxPool } from './sharedWeapon';

export interface EnemyShooterUpdateCtx {
  playerPos: THREE.Vector3;
  inVehicle: boolean;
  vehicleBounds?: THREE.Box3 | null;
  vehicleRayId?: string | null;
  extraRayTargets?: readonly FpsRayTarget[];
  onPlayerHit?: (damage: number) => void;
  onVehicleHit?: (carKey: string, damage: number, hitPoint?: THREE.Vector3) => void;
}

export interface EnemyShooterAgent {
  id: number;
  key: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  dying: boolean;
  deathProgress: number;
  fallDir: -1 | 1;
  fallRoll: number;
  staggerTimer: number;
  flinchPitch: number;
  flinchYaw: number;
  weaponId: 'service_carbine' | 'full_auto_carbine';
  aimRamp: number;
  burstLeft: number;
  burstCooldown: number;
  fireCooldown: number;
  strafeSign: -1 | 1;
  strafeTimer: number;
  gaitPhase: number;
  bodyScale: number;
  bloodPoolRadius: number;
  root: THREE.Group;
  pelvisPivot: THREE.Group;
  spinePivot: THREE.Group;
  headPivot: THREE.Group;
  leftHipPivot: THREE.Group;
  leftKneePivot: THREE.Group;
  rightHipPivot: THREE.Group;
  rightKneePivot: THREE.Group;
  leftShoulderPivot: THREE.Group;
  rightShoulderPivot: THREE.Group;
  gunVisual: EnemyCarbineVisual;
  bloodPool: THREE.Mesh;
  rayBox: THREE.Box3;
  rayTarget: FpsRayTarget;
}

export interface EnemyShooterSystemHandles {
  root: THREE.Group;
  agents: EnemyShooterAgent[];
  spawnShooterAt: (
    x: number,
    z: number,
    opts?: {
      hp?: number;
      weaponId?: 'service_carbine' | 'full_auto_carbine';
      facingYaw?: number;
    },
  ) => EnemyShooterAgent | null;
  update: (dt: number, elapsed: number, ctx: EnemyShooterUpdateCtx) => void;
  getRayTargets: (origin: THREE.Vector3, radiusM: number) => FpsRayTarget[];
  getMeleeTargets: (out: Array<{ id: string; x: number; y: number; z: number }>) => void;
  applyDamage: (
    agentKey: string,
    damage: number,
    shooterPos?: THREE.Vector3,
    hitPoint?: THREE.Vector3,
  ) => boolean;
  getAliveCount: () => number;
  clearAll: () => void;
  dispose: () => void;
}

interface BloodDrop {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  active: boolean;
}

const SHOOTER_RADIUS = 0.42;
const THIGH_L = 0.41;
const SHIN_L = 0.40;
const BOOT_H = 0.08;
const STAND_HIP_Y = THIGH_L + SHIN_L + BOOT_H;
const MAX_CORPSES = 12;

function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

export function buildEnemyShooterSystem(
  collisionWorld: CollisionWorld,
  fxPool: SharedWeaponFxPool,
  seed = 90421,
  bounds?: { minX: number; maxX: number; minZ: number; maxZ: number },
): EnemyShooterSystemHandles {
  let s = seed >>> 0;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  const root = new THREE.Group();
  root.name = 'EnemyShooterSystem';

  const lightPool = new MuzzleFlashLightPool(root, 4);

  // Shared tactical geometries & wet dark materials (zero per-agent geometry bloat)
  const geos = {
    pelvis: new THREE.BoxGeometry(0.30, 0.16, 0.21),
    torso: new THREE.BoxGeometry(0.36, 0.44, 0.23),
    rigVest: new THREE.BoxGeometry(0.39, 0.30, 0.26),
    thigh: new THREE.CylinderGeometry(0.082, 0.068, THIGH_L, 7),
    shin: new THREE.CylinderGeometry(0.066, 0.054, SHIN_L, 7),
    boot: new THREE.BoxGeometry(0.11, BOOT_H, 0.22),
    upperArm: new THREE.CylinderGeometry(0.055, 0.048, 0.28, 7),
    forearm: new THREE.CylinderGeometry(0.046, 0.038, 0.25, 7),
    head: new THREE.BoxGeometry(0.19, 0.22, 0.20),
    helmet: new THREE.SphereGeometry(0.132, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.56),
    goggles: new THREE.BoxGeometry(0.16, 0.055, 0.06),
    bloodPool: new THREE.CircleGeometry(1, 14),
    bloodDrop: new THREE.SphereGeometry(0.034, 6, 5),
  };
  geos.bloodPool.rotateX(-Math.PI * 0.5);

  const mats = {
    jacket: new THREE.MeshStandardMaterial({ color: 0x222830, roughness: 0.78, metalness: 0.12 }),
    vest: new THREE.MeshStandardMaterial({ color: 0x161b21, roughness: 0.68, metalness: 0.24 }),
    pants: new THREE.MeshStandardMaterial({ color: 0x1c2128, roughness: 0.82, metalness: 0.08 }),
    boot: new THREE.MeshStandardMaterial({ color: 0x0e1013, roughness: 0.58, metalness: 0.18 }),
    skin: new THREE.MeshStandardMaterial({ color: 0x6b5c52, roughness: 0.72, metalness: 0.04 }),
    helmet: new THREE.MeshStandardMaterial({ color: 0x283038, roughness: 0.52, metalness: 0.32 }),
    goggles: new THREE.MeshStandardMaterial({
      color: 0x101318,
      emissive: new THREE.Color(0x2a0808),
      emissiveIntensity: 0.35,
      roughness: 0.22,
      metalness: 0.55,
    }),
    bloodPool: new THREE.MeshStandardMaterial({
      color: 0x3b0509,
      roughness: 0.14,
      metalness: 0.08,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    }),
    bloodDrop: new THREE.MeshStandardMaterial({
      color: 0x4b080d,
      roughness: 0.35,
      metalness: 0.05,
    }),
  };

  const bloodGroup = new THREE.Group();
  root.add(bloodGroup);
  const droplets: BloodDrop[] = [];
  let dropCursor = 0;
  for (let i = 0; i < 36; i++) {
    const mesh = new THREE.Mesh(geos.bloodDrop, mats.bloodDrop);
    mesh.visible = false;
    bloodGroup.add(mesh);
    droplets.push({ mesh, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.35, active: false });
  }

  function spawnBloodBurst(wx: number, wy: number, wz: number, count: number, fromPos?: THREE.Vector3) {
    let dirX = 0;
    let dirZ = 0;
    if (fromPos) {
      const dx = wx - fromPos.x;
      const dz = wz - fromPos.z;
      const len = Math.hypot(dx, dz) || 1;
      dirX = dx / len;
      dirZ = dz / len;
    }
    for (let i = 0; i < count; i++) {
      const d = droplets[dropCursor];
      dropCursor = (dropCursor + 1) % droplets.length;
      d.active = true;
      d.life = 0;
      d.maxLife = 0.26 + rand() * 0.24;
      d.mesh.position.set(
        wx + (rand() - 0.5) * 0.18,
        wy + (rand() - 0.5) * 0.22,
        wz + (rand() - 0.5) * 0.18,
      );
      d.vx = dirX * (2.0 + rand() * 2.2) + (rand() - 0.5) * 1.9;
      d.vy = 1.0 + rand() * 1.8;
      d.vz = dirZ * (2.0 + rand() * 2.2) + (rand() - 0.5) * 1.9;
      d.mesh.scale.setScalar(0.7 + rand() * 0.8);
      d.mesh.visible = true;
    }
  }

  const agents: EnemyShooterAgent[] = [];
  const agentsByKey = new Map<string, EnemyShooterAgent>();
  const rayTargetsOut: FpsRayTarget[] = [];
  const shotRayTargets: FpsRayTarget[] = [];
  const playerRayTarget: FpsRayTarget = {
    id: '__player__',
    agentId: '__player__',
    kind: 'npc',
    bounds: new THREE.Box3(),
  };

  // Pre-allocated scratch vectors (zero per-frame allocations)
  const _muzzleWorld = new THREE.Vector3();
  const _aimTarget = new THREE.Vector3();
  const _shotDir = new THREE.Vector3();

  let nextId = 1;
  let activeBounds = bounds;

  function clampInside(x: number, z: number): { x: number; z: number } {
    if (!activeBounds) return { x, z };
    return {
      x: THREE.MathUtils.clamp(x, activeBounds.minX, activeBounds.maxX),
      z: THREE.MathUtils.clamp(z, activeBounds.minZ, activeBounds.maxZ),
    };
  }

  function pruneCorpses() {
    let deadCount = 0;
    let firstDead = -1;
    for (let i = 0; i < agents.length; i++) {
      if (!agents[i].alive) {
        deadCount++;
        if (firstDead === -1) firstDead = i;
      }
    }
    while (deadCount > MAX_CORPSES && firstDead >= 0) {
      const dead = agents[firstDead];
      root.remove(dead.root);
      disposeEnemyCarbineVisual(dead.gunVisual);
      agentsByKey.delete(dead.key);
      agents.splice(firstDead, 1);
      deadCount--;
      firstDead = agents.findIndex((a) => !a.alive);
    }
  }

  function mkMesh(geo: THREE.BufferGeometry, mat: THREE.Material, shadow = true): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = shadow;
    m.receiveShadow = true;
    return m;
  }

  function poseLivingShooter(ag: EnemyShooterAgent, moveSpeed: number, elapsed: number) {
    const stride = moveSpeed > 0.2 ? Math.sin(ag.gaitPhase) : 0;
    const swing = moveSpeed > 0.2 ? Math.cos(ag.gaitPhase) : 0;
    const legAmp = moveSpeed > 0.2 ? 0.42 : 0.02;

    const lHipX = -stride * legAmp;
    const rHipX = stride * legAmp;
    const lKneeX = 0.10 + Math.max(0, swing) * 0.46;
    const rKneeX = 0.10 + Math.max(0, -swing) * 0.46;

    ag.leftHipPivot.rotation.set(lHipX, 0, -0.02);
    ag.leftKneePivot.rotation.set(lKneeX, 0, 0);
    ag.rightHipPivot.rotation.set(rHipX, 0, 0.02);
    ag.rightKneePivot.rotation.set(rKneeX, 0, 0);

    const downL = THIGH_L * Math.cos(lHipX) + SHIN_L * Math.cos(lHipX + lKneeX) + BOOT_H;
    const downR = THIGH_L * Math.cos(rHipX) + SHIN_L * Math.cos(rHipX + rKneeX) + BOOT_H;
    ag.pelvisPivot.position.set(0, Math.max(downL, downR), 0);
    ag.pelvisPivot.rotation.set(0, 0, stride * 0.03);

    const stagger01 = ag.staggerTimer > 0 ? Math.min(1, ag.staggerTimer / 0.22) : 0;
    const aimRaise = ag.aimRamp;
    ag.spinePivot.rotation.set(
      0.08 + ag.flinchPitch * stagger01,
      Math.sin(elapsed * 0.8 + ag.id) * 0.03 + ag.flinchYaw * stagger01,
      0,
    );
    ag.headPivot.rotation.set(
      -0.04 + ag.flinchPitch * 1.15 * stagger01,
      -ag.flinchYaw * 0.7 * stagger01,
      0,
    );

    const recoilTilt = ag.gunVisual.ledFirePulse * 0.16;
    ag.rightShoulderPivot.rotation.set(
      THREE.MathUtils.lerp(-0.52, -1.28, aimRaise) + recoilTilt - stagger01 * 0.25,
      -0.14,
      0.06,
    );
    ag.leftShoulderPivot.rotation.set(
      THREE.MathUtils.lerp(-0.62, -1.22, aimRaise) + recoilTilt - stagger01 * 0.20,
      0.34,
      -0.12,
    );

    ag.root.position.set(ag.x, ag.y, ag.z);
    ag.root.rotation.set(0, ag.yaw, 0);
  }

  function poseDyingShooter(ag: EnemyShooterAgent, dt: number) {
    ag.deathProgress = Math.min(1, ag.deathProgress + dt / 0.56);
    const u = ag.deathProgress;
    const fall01 = u < 0.85 ? (u / 0.85) ** 2 : 1.0 - Math.sin(((u - 0.85) / 0.15) * Math.PI) * 0.025;
    const curPitch = ag.fallDir * (Math.PI * 0.5) * fall01;
    const cosP = Math.max(0, Math.cos(curPitch));
    const pelvisY = 0.115 + (STAND_HIP_Y - 0.115) * cosP;

    ag.pelvisPivot.position.set(0, pelvisY, ag.fallDir * 0.14 * Math.sin(Math.abs(curPitch)));
    ag.pelvisPivot.rotation.set(curPitch, 0, ag.fallRoll * 0.20 * fall01);
    ag.spinePivot.rotation.set(0, 0, ag.fallRoll * 0.08 * fall01);
    ag.headPivot.rotation.set(0, ag.fallRoll * 0.35 * fall01, 0);
    ag.leftHipPivot.rotation.set(0, 0, -0.10 * fall01);
    ag.leftKneePivot.rotation.set(0.14 * fall01, 0, 0);
    ag.rightHipPivot.rotation.set(0, 0, 0.12 * fall01);
    ag.rightKneePivot.rotation.set(0.18 * fall01, 0, 0);
    ag.leftShoulderPivot.rotation.set(0, 0, (-0.54 - ag.fallRoll * 0.2) * fall01);
    ag.rightShoulderPivot.rotation.set(0, 0, (0.56 + ag.fallRoll * 0.2) * fall01);

    if (u > 0.42) {
      ag.bloodPool.visible = true;
      ag.bloodPool.position.set(0, 0.006, ag.fallDir * 0.38 * ag.bodyScale);
      ag.bloodPoolRadius = THREE.MathUtils.lerp(ag.bloodPoolRadius, 0.72, 1 - Math.exp(-1.4 * dt));
      ag.bloodPool.scale.setScalar(ag.bloodPoolRadius);
    }
    ag.root.position.set(ag.x, ag.y, ag.z);
    ag.root.rotation.set(0, ag.yaw, 0);
  }

  const spawnShooterAt = (
    rawX: number,
    rawZ: number,
    opts?: {
      hp?: number;
      weaponId?: 'service_carbine' | 'full_auto_carbine';
      facingYaw?: number;
    },
  ): EnemyShooterAgent | null => {
    const c0 = clampInside(rawX, rawZ);
    const res = collisionWorld.resolveCircle(c0.x, c0.z, SHOOTER_RADIUS + 0.08);
    const c1 = clampInside(res.x, res.z);
    const id = nextId++;
    const key = `shooter_${id}`;
    const hp = opts?.hp ?? 95;
    const weaponId = opts?.weaponId ?? (rand() < 0.45 ? 'full_auto_carbine' : 'service_carbine');
    const yaw = opts?.facingYaw ?? rand() * Math.PI * 2;
    const bodyScale = 0.96 + rand() * 0.08;

    const agentRoot = new THREE.Group();
    agentRoot.name = `EnemyShooter_${id}`;
    agentRoot.position.set(c1.x, 0, c1.z);
    agentRoot.rotation.set(0, yaw, 0);

    const rig = new THREE.Group();
    rig.scale.setScalar(bodyScale);
    agentRoot.add(rig);

    const pelvisPivot = new THREE.Group();
    pelvisPivot.position.set(0, STAND_HIP_Y, 0);
    rig.add(pelvisPivot);

    const pelvisMesh = mkMesh(geos.pelvis, mats.pants);
    pelvisMesh.position.set(0, 0, 0);
    pelvisPivot.add(pelvisMesh);

    const buildLeg = (side: -1 | 1) => {
      const hipPivot = new THREE.Group();
      hipPivot.position.set(side * 0.095, -0.04, 0);
      pelvisPivot.add(hipPivot);
      const thigh = mkMesh(geos.thigh, mats.pants);
      thigh.position.set(0, -THIGH_L * 0.5, 0);
      hipPivot.add(thigh);
      const kneePivot = new THREE.Group();
      kneePivot.position.set(0, -THIGH_L, 0);
      hipPivot.add(kneePivot);
      const shin = mkMesh(geos.shin, mats.pants);
      shin.position.set(0, -SHIN_L * 0.5, 0);
      kneePivot.add(shin);
      const boot = mkMesh(geos.boot, mats.boot);
      boot.position.set(0, -SHIN_L - BOOT_H * 0.5, 0.04);
      kneePivot.add(boot);
      return { hipPivot, kneePivot };
    };
    const lLeg = buildLeg(-1);
    const rLeg = buildLeg(1);

    const spinePivot = new THREE.Group();
    spinePivot.position.set(0, 0.07, 0);
    pelvisPivot.add(spinePivot);

    const torso = mkMesh(geos.torso, mats.jacket);
    torso.position.set(0, 0.24, 0);
    spinePivot.add(torso);
    const vest = mkMesh(geos.rigVest, mats.vest);
    vest.position.set(0, 0.26, 0.01);
    spinePivot.add(vest);

    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.50, 0.02);
    spinePivot.add(headPivot);
    const head = mkMesh(geos.head, mats.skin);
    head.position.set(0, 0.11, 0);
    headPivot.add(head);
    const helmet = mkMesh(geos.helmet, mats.helmet);
    helmet.position.set(0, 0.15, -0.01);
    headPivot.add(helmet);
    const goggles = mkMesh(geos.goggles, mats.goggles, false);
    goggles.position.set(0, 0.13, 0.095);
    headPivot.add(goggles);

    const leftShoulderPivot = new THREE.Group();
    leftShoulderPivot.position.set(-0.21, 0.42, 0.02);
    spinePivot.add(leftShoulderPivot);
    const lUpper = mkMesh(geos.upperArm, mats.jacket);
    lUpper.position.set(0, -0.14, 0);
    leftShoulderPivot.add(lUpper);
    const lFore = mkMesh(geos.forearm, mats.jacket);
    lFore.position.set(0, -0.30, 0.10);
    lFore.rotation.x = -0.85;
    leftShoulderPivot.add(lFore);

    const rightShoulderPivot = new THREE.Group();
    rightShoulderPivot.position.set(0.21, 0.42, 0.02);
    spinePivot.add(rightShoulderPivot);
    const rUpper = mkMesh(geos.upperArm, mats.jacket);
    rUpper.position.set(0, -0.14, 0);
    rightShoulderPivot.add(rUpper);
    const rFore = mkMesh(geos.forearm, mats.jacket);
    rFore.position.set(0, -0.30, 0.10);
    rFore.rotation.x = -0.85;
    rightShoulderPivot.add(rFore);

    const gunVisual = createEnemyCarbineVisual(0.95, weaponId);
    gunVisual.root.position.set(-0.08, -0.34, 0.26);
    gunVisual.root.rotation.set(1.26, 0.06, 0);
    rightShoulderPivot.add(gunVisual.root);

    const bloodPool = new THREE.Mesh(geos.bloodPool, mats.bloodPool);
    bloodPool.position.set(0, 0.006, 0);
    bloodPool.scale.setScalar(0.05);
    bloodPool.visible = false;
    agentRoot.add(bloodPool);

    root.add(agentRoot);

    const rayBox = new THREE.Box3();
    const rayTarget: FpsRayTarget = {
      id: key,
      agentId: key,
      kind: 'npc',
      bounds: rayBox,
    };

    const ag: EnemyShooterAgent = {
      id,
      key,
      x: c1.x,
      y: 0,
      z: c1.z,
      yaw,
      hp,
      maxHp: hp,
      alive: true,
      dying: false,
      deathProgress: 0,
      fallDir: rand() < 0.6 ? -1 : 1,
      fallRoll: (rand() - 0.5) * 1.2,
      staggerTimer: 0,
      flinchPitch: 0,
      flinchYaw: 0,
      weaponId,
      aimRamp: 0.2,
      burstLeft: 0,
      burstCooldown: 0.7 + rand() * 0.7,
      fireCooldown: 0,
      strafeSign: rand() < 0.5 ? -1 : 1,
      strafeTimer: 1.5 + rand() * 1.8,
      gaitPhase: rand() * Math.PI * 2,
      bodyScale,
      bloodPoolRadius: 0.06,
      root: agentRoot,
      pelvisPivot,
      spinePivot,
      headPivot,
      leftHipPivot: lLeg.hipPivot,
      leftKneePivot: lLeg.kneePivot,
      rightHipPivot: rLeg.hipPivot,
      rightKneePivot: rLeg.kneePivot,
      leftShoulderPivot,
      rightShoulderPivot,
      gunVisual,
      bloodPool,
      rayBox,
      rayTarget,
    };

    poseLivingShooter(ag, 0, 0);
    rayBox.min.set(ag.x - 0.38, 0, ag.z - 0.38);
    rayBox.max.set(ag.x + 0.38, 1.78 * bodyScale, ag.z + 0.38);
    agents.push(ag);
    agentsByKey.set(key, ag);
    pruneCorpses();
    return ag;
  };

  const update = (dt: number, elapsed: number, ctx: EnemyShooterUpdateCtx) => {
    lightPool.update(dt);

    // Blood droplets
    for (let i = 0; i < droplets.length; i++) {
      const d = droplets[i];
      if (!d.active) continue;
      d.life += dt;
      if (d.life >= d.maxLife) {
        d.active = false;
        d.mesh.visible = false;
        continue;
      }
      d.vy -= 9.8 * dt;
      d.mesh.position.x += d.vx * dt;
      d.mesh.position.y = Math.max(0.015, d.mesh.position.y + d.vy * dt);
      d.mesh.position.z += d.vz * dt;
    }

    const px = ctx.playerPos.x;
    const py = ctx.playerPos.y;
    const pz = ctx.playerPos.z;

    // Build shared ray targets list once per frame
    shotRayTargets.length = 0;
    if (ctx.inVehicle && ctx.vehicleBounds && ctx.vehicleRayId) {
      playerRayTarget.id = ctx.vehicleRayId;
      playerRayTarget.agentId = ctx.vehicleRayId;
      playerRayTarget.bounds.copy(ctx.vehicleBounds);
      shotRayTargets.push(playerRayTarget);
    } else {
      playerRayTarget.id = '__player__';
      playerRayTarget.agentId = '__player__';
      const feetY = Math.max(0, py - 1.66);
      playerRayTarget.bounds.min.set(px - 0.42, feetY, pz - 0.42);
      playerRayTarget.bounds.max.set(px + 0.42, feetY + 1.72, pz + 0.42);
      shotRayTargets.push(playerRayTarget);
    }
    if (ctx.extraRayTargets) {
      for (let i = 0; i < ctx.extraRayTargets.length; i++) {
        const t = ctx.extraRayTargets[i];
        if (t.id !== playerRayTarget.id) shotRayTargets.push(t);
      }
    }

    for (let i = 0; i < agents.length; i++) {
      const ag = agents[i];
      if (!ag.alive || ag.dying) {
        poseDyingShooter(ag, dt);
        updateEnemyCarbineVisual(ag.gunVisual, dt, elapsed, 0, ag.id);
        continue;
      }

      if (ag.staggerTimer > 0) ag.staggerTimer = Math.max(0, ag.staggerTimer - dt);

      const dx = px - ag.x;
      const dz = pz - ag.z;
      const dist = Math.hypot(dx, dz) || 0.001;
      const toPlayerX = dx / dist;
      const toPlayerZ = dz / dist;

      const hasLOS = dist < 4.5 || collisionWorld.hasLineOfSight(ag.x, ag.z, px, pz);
      const desiredYaw = Math.atan2(dx, dz);
      const yawDiff = normalizeAngle(desiredYaw - ag.yaw);
      ag.yaw = normalizeAngle(ag.yaw + THREE.MathUtils.clamp(yawDiff, -6.5 * dt, 6.5 * dt));

      // Tactical advance / strafe movement
      ag.strafeTimer -= dt;
      if (ag.strafeTimer <= 0) {
        ag.strafeTimer = 1.6 + rand() * 1.8;
        ag.strafeSign = ag.strafeSign === 1 ? -1 : 1;
      }

      let moveX = 0;
      let moveZ = 0;
      let moveSpeed = 0;
      if (ag.staggerTimer <= 0.02) {
        if (!hasLOS || dist > 16.5) {
          moveX = toPlayerX;
          moveZ = toPlayerZ;
          moveSpeed = 3.2;
        } else if (dist < 7.2) {
          moveX = -toPlayerX * 0.7 + -toPlayerZ * ag.strafeSign * 0.7;
          moveZ = -toPlayerZ * 0.7 + toPlayerX * ag.strafeSign * 0.7;
          moveSpeed = 2.5;
        } else {
          // Strafe laterally while lining up shots
          moveX = -toPlayerZ * ag.strafeSign;
          moveZ = toPlayerX * ag.strafeSign;
          moveSpeed = 2.1;
        }
      }

      if (moveSpeed > 0.05) {
        const len = Math.hypot(moveX, moveZ) || 1;
        const stepX = ag.x + (moveX / len) * moveSpeed * dt;
        const stepZ = ag.z + (moveZ / len) * moveSpeed * dt;
        const col = collisionWorld.resolveCircle(stepX, stepZ, SHOOTER_RADIUS);
        const cl = clampInside(col.x, col.z);
        ag.x = cl.x;
        ag.z = cl.z;
        ag.gaitPhase += dt * moveSpeed * 3.1;
      }

      // Telegraph red LED & fire 3-round burst when LOS clear
      const canShoot = hasLOS && dist < 30 && ag.staggerTimer <= 0.04;
      if (canShoot) {
        ag.aimRamp = Math.min(1, ag.aimRamp + dt * 2.2);
      } else {
        ag.aimRamp = Math.max(0.15, ag.aimRamp - dt * 1.8);
        ag.burstLeft = 0;
      }

      if (ag.burstLeft > 0 && canShoot) {
        ag.fireCooldown -= dt;
        if (ag.fireCooldown <= 0) {
          ag.burstLeft--;
          ag.fireCooldown = ag.weaponId === 'full_auto_carbine' ? 0.11 : 0.16;

          ag.root.updateMatrixWorld(true);
          ag.gunVisual.muzzleAnchor.getWorldPosition(_muzzleWorld);
          _aimTarget.set(px, ctx.inVehicle ? 0.95 : py - 0.18, pz);
          _shotDir.subVectors(_aimTarget, _muzzleWorld).normalize();

          triggerEnemyCarbineFlash(ag.gunVisual, lightPool, _muzzleWorld);
          arenaAudio.playGunshot('enemy_carbine', dist);

          const res = fireSharedWeapon({
            origin: _muzzleWorld,
            muzzleWorld: _muzzleWorld,
            dir: _shotDir,
            shooterKind: 'enemy',
            shooterId: ag.key,
            spreadRad: 0.052,
            rayTargets: shotRayTargets,
            collisionWorld,
            fxPool,
            districtId: 'DEMO',
            listenerPos: ctx.playerPos,
            weaponId: ag.weaponId,
            flatFloorY: 0,
          });

          if (res.hit && res.agentId === '__player__') {
            ctx.onPlayerHit?.(6);
          } else if (res.hit && res.agentId && res.agentId.startsWith('car_')) {
            ctx.onVehicleHit?.(res.agentId, 11, res.point);
          }

          if (ag.burstLeft === 0) {
            ag.burstCooldown = 1.25 + rand() * 0.95;
          }
        }
      } else if (canShoot && ag.aimRamp >= 0.95) {
        ag.burstCooldown -= dt;
        if (ag.burstCooldown <= 0) {
          ag.burstLeft = ag.weaponId === 'full_auto_carbine' ? 4 : 3;
          ag.fireCooldown = 0;
        }
      }

      poseLivingShooter(ag, moveSpeed, elapsed);
      updateEnemyCarbineVisual(
        ag.gunVisual,
        dt,
        elapsed,
        canShoot ? ag.aimRamp : 0.12,
        ag.id,
      );
      ag.rayBox.min.set(ag.x - 0.38, 0, ag.z - 0.38);
      ag.rayBox.max.set(ag.x + 0.38, 1.78 * ag.bodyScale, ag.z + 0.38);
    }
  };

  const getRayTargets = (origin: THREE.Vector3, radiusM: number): FpsRayTarget[] => {
    rayTargetsOut.length = 0;
    const r2 = radiusM * radiusM;
    for (let i = 0; i < agents.length; i++) {
      const ag = agents[i];
      if (!ag.alive || ag.dying) continue;
      const dx = ag.x - origin.x;
      const dz = ag.z - origin.z;
      if (dx * dx + dz * dz > r2) continue;
      rayTargetsOut.push(ag.rayTarget);
    }
    return rayTargetsOut;
  };

  const getMeleeTargets = (out: Array<{ id: string; x: number; y: number; z: number }>) => {
    for (let i = 0; i < agents.length; i++) {
      const ag = agents[i];
      if (!ag.alive || ag.dying) continue;
      out.push({ id: ag.key, x: ag.x, y: 1.0, z: ag.z });
    }
  };

  const applyDamage = (
    agentKey: string,
    damage: number,
    shooterPos?: THREE.Vector3,
    hitPoint?: THREE.Vector3,
  ): boolean => {
    const ag = agentsByKey.get(agentKey);
    if (!ag || !ag.alive || ag.dying) return false;
    ag.hp -= damage;
    ag.staggerTimer = 0.22;
    let hitFromFront = true;
    if (shooterPos) {
      const toSx = shooterPos.x - ag.x;
      const toSz = shooterPos.z - ag.z;
      hitFromFront = toSx * Math.sin(ag.yaw) + toSz * Math.cos(ag.yaw) >= 0;
    }
    ag.flinchPitch = hitFromFront ? -0.45 : 0.40;
    ag.flinchYaw = (rand() < 0.5 ? -1 : 1) * 0.32;
    const bx = hitPoint ? hitPoint.x : ag.x;
    const by = hitPoint ? hitPoint.y : 1.15 * ag.bodyScale;
    const bz = hitPoint ? hitPoint.z : ag.z;
    spawnBloodBurst(bx, by, bz, ag.hp <= 0 ? 11 : 6, shooterPos);

    if (ag.hp <= 0) {
      ag.hp = 0;
      ag.alive = false;
      ag.dying = true;
      ag.deathProgress = 0;
      ag.fallDir = hitFromFront ? -1 : 1;
      return true;
    }
    return true;
  };

  const getAliveCount = () => {
    let n = 0;
    for (let i = 0; i < agents.length; i++) {
      if (agents[i].alive && !agents[i].dying) n++;
    }
    return n;
  };

  const clearAll = () => {
    for (let i = 0; i < agents.length; i++) {
      root.remove(agents[i].root);
      disposeEnemyCarbineVisual(agents[i].gunVisual);
    }
    agents.length = 0;
    agentsByKey.clear();
    for (let i = 0; i < droplets.length; i++) {
      droplets[i].active = false;
      droplets[i].mesh.visible = false;
    }
  };

  const dispose = () => {
    clearAll();
    lightPool.dispose();
    Object.values(geos).forEach((g) => g.dispose());
    Object.values(mats).forEach((m) => m.dispose());
    root.clear();
  };

  return {
    root,
    agents,
    spawnShooterAt,
    update,
    getRayTargets,
    getMeleeTargets,
    applyDamage,
    getAliveCount,
    clearAll,
    dispose,
  };
}
