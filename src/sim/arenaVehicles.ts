// Destroyable & hijackable arena vehicles for ?demo=2 Map 2 ('street_lot').
// Built with buildSharedVehicleGeometries & buildTrafficVehicleMesh from trafficSystem.ts.
// Supports gunshot/shotgun/sword damage -> sparks -> smoke -> fire -> explosion wreck,
// enemy drivers inside occupied cars (first-person yank-out!), driving controls, and zombie/shooter ramming.
// Zero per-frame heap allocations in hot loops.

import * as THREE from 'three';
import { arenaAudio } from './arenaAudio';
import type { CollisionWorld } from './collisionWorld';
import type { FpsRayTarget } from './fpsBridge';
import type { TextureLibrary } from './textures';
import {
  buildSharedVehicleGeometries,
  buildTrafficVehicleMesh,
  createTrafficTailHaloMat,
} from './trafficSystem';
import type { VehicleSpawnSlot } from '../lab/vehicleStreetMap';

export interface ArenaVehicleEntry {
  id: number;
  key: string;
  archetype: VehicleSpawnSlot['archetype'];
  x: number;
  z: number;
  yaw: number;
  speedMps: number;
  steerAngle: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  occupiedByEnemy: boolean;
  playerDriving: boolean;
  halfW: number;
  halfL: number;
  radius: number;
  group: THREE.Group;
  headMat: THREE.MeshStandardMaterial;
  brakeMat: THREE.MeshStandardMaterial;
  driverGroup: THREE.Group | null;
  fireLight: THREE.PointLight | null;
  rayBox: THREE.Box3;
  rayTarget: FpsRayTarget;
  smokeTimer: number;
  ramCooldown: number;
}

export interface NearbyVehiclePrompt {
  carKey: string;
  occupiedByEnemy: boolean;
  label: string;
}

export interface ArenaVehicleUpdateCtx {
  dt: number;
  elapsed: number;
  steerInput: number; // -1 right .. +1 left (or normalized)
  throttleInput: number; // -1 reverse .. +1 forward
  handbrake: boolean;
  onRamTarget?: (agentId: string, damage: number, hitPoint: THREE.Vector3) => void;
  getRamCandidates?: () => ReadonlyArray<{ id: string; x: number; y: number; z: number }>;
  onPlayerEjectedFromExplosion?: (damage: number) => void;
}

export interface ArenaVehiclesHandles {
  root: THREE.Group;
  vehicles: ArenaVehicleEntry[];
  getRayTargets: (origin: THREE.Vector3, radiusM: number) => FpsRayTarget[];
  getActiveVehicleBounds: () => { id: string; bounds: THREE.Box3 } | null;
  applyDamage: (
    carKey: string,
    damage: number,
    hitPoint?: THREE.Vector3,
    onDriverKilled?: (x: number, z: number) => void,
  ) => boolean;
  findNearbyInteractable: (px: number, pz: number) => NearbyVehiclePrompt | null;
  clearEnemyOccupant: (carKey: string) => { x: number; z: number; yaw: number } | null;
  enterVehicle: (carKey: string) => boolean;
  exitVehicle: () => { x: number; z: number; yaw: number } | null;
  getActiveVehicle: () => ArenaVehicleEntry | null;
  update: (ctx: ArenaVehicleUpdateCtx) => void;
  dispose: () => void;
}

interface FxParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  growRate: number;
  kind: 'spark' | 'smoke' | 'fire';
  active: boolean;
}

function makeCanvasTex(size: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  draw(ctx);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createLightweightVehicleTextures(): { lib: TextureLibrary; dispose: () => void } {
  const created: THREE.CanvasTexture[] = [];
  const mk = (sz: number, fn: (ctx: CanvasRenderingContext2D) => void) => {
    const t = makeCanvasTex(sz, fn);
    created.push(t);
    return t;
  };
  const trafficPaintMap = mk(128, (ctx) => {
    ctx.fillStyle = '#dcdcdc';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = 'rgba(0,0,0,0.06)';
    for (let i = 0; i < 180; i++) {
      ctx.fillRect((i * 37) % 128, (i * 53) % 128, 3, 2);
    }
  });
  const trafficPaintRoughness = mk(64, (ctx) => {
    ctx.fillStyle = '#505050';
    ctx.fillRect(0, 0, 64, 64);
  });
  const trafficPaintBump = mk(64, (ctx) => {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 64, 64);
  });
  const tireTreadMap = mk(64, (ctx) => {
    ctx.fillStyle = '#1d2025';
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = '#111317';
    for (let y = 0; y < 64; y += 8) ctx.fillRect(0, y, 64, 3);
  });
  const carbonWeaveMap = mk(64, (ctx) => {
    ctx.fillStyle = '#1b1f25';
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = '#252b34';
    for (let y = 0; y < 64; y += 4) {
      for (let x = (y % 8 === 0 ? 0 : 2); x < 64; x += 4) ctx.fillRect(x, y, 2, 2);
    }
  });
  const licensePlateMap = mk(128, (ctx) => {
    ctx.fillStyle = '#d8dee6';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#1e242c';
    ctx.font = 'bold 34px monospace';
    ctx.fillText('774 AP', 10, 74);
  });
  const tailLightMap = mk(64, (ctx) => {
    ctx.fillStyle = '#66080d';
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = '#ff2a1f';
    ctx.fillRect(4, 16, 56, 32);
  });
  const truckCargoMap = mk(64, (ctx) => {
    ctx.fillStyle = '#9aa5b0';
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = '#7e8994';
    for (let x = 0; x < 64; x += 8) ctx.fillRect(x, 0, 2, 64);
  });

  const lib = {
    trafficPaintMap,
    trafficPaintRoughness,
    trafficPaintBump,
    tireTreadMap,
    carbonWeaveMap,
    licensePlateMap,
    tailLightMap,
    truckCargoMap,
  } as unknown as TextureLibrary;

  return {
    lib,
    dispose: () => {
      for (const t of created) t.dispose();
    },
  };
}

export function buildArenaVehicles(
  slots: readonly VehicleSpawnSlot[],
  collisionWorld: CollisionWorld,
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number },
): ArenaVehiclesHandles {
  const root = new THREE.Group();
  root.name = 'ArenaVehicles';

  const sharedGeo = buildSharedVehicleGeometries();
  const tailHaloMat = createTrafficTailHaloMat();
  const texBundle = createLightweightVehicleTextures();

  // Seated driver figure geometries & materials
  const driverBodyGeo = new THREE.BoxGeometry(0.36, 0.44, 0.24);
  const driverHeadGeo = new THREE.BoxGeometry(0.18, 0.20, 0.19);
  const driverBodyMat = new THREE.MeshStandardMaterial({ color: 0x1d232b, roughness: 0.78 });
  const driverSkinMat = new THREE.MeshStandardMaterial({ color: 0x6b5c52, roughness: 0.72 });

  // Headlight SpotLight rig attached to player-driven car
  const headSpot = new THREE.SpotLight(0xeef6ff, 0, 42, 0.62, 0.48, 1.35);
  const headTarget = new THREE.Object3D();
  root.add(headSpot);
  root.add(headTarget);
  headSpot.target = headTarget;

  // FX particles (sparks, smoke, fire) — pooled zero-GC
  const fxGroup = new THREE.Group();
  root.add(fxGroup);
  const sparkGeo = new THREE.BoxGeometry(0.06, 0.06, 0.14);
  const puffGeo = new THREE.DodecahedronGeometry(0.24, 0);
  const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffc152 });
  const smokeMat = new THREE.MeshStandardMaterial({
    color: 0x26292e,
    roughness: 0.95,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const fireMat = new THREE.MeshBasicMaterial({
    color: 0xff5418,
    transparent: true,
    opacity: 0.85,
  });

  const particles: FxParticle[] = [];
  let pCursor = 0;
  for (let i = 0; i < 64; i++) {
    const kind: FxParticle['kind'] = i < 24 ? 'spark' : i < 50 ? 'smoke' : 'fire';
    const mesh = new THREE.Mesh(
      kind === 'spark' ? sparkGeo : puffGeo,
      kind === 'spark' ? sparkMat : kind === 'smoke' ? smokeMat : fireMat,
    );
    mesh.visible = false;
    fxGroup.add(mesh);
    particles.push({ mesh, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.5, growRate: 1, kind, active: false });
  }

  function emitFx(
    kind: FxParticle['kind'],
    wx: number,
    wy: number,
    wz: number,
    count: number,
    speed: number,
  ) {
    for (let k = 0; k < count; k++) {
      // Pick slot matching kind or overwrite oldest
      let chosen = particles[pCursor];
      for (let scan = 0; scan < particles.length; scan++) {
        const cand = particles[(pCursor + scan) % particles.length];
        if (cand.kind === kind && !cand.active) {
          chosen = cand;
          pCursor = (pCursor + scan + 1) % particles.length;
          break;
        }
      }
      if (chosen.kind !== kind) {
        for (let scan = 0; scan < particles.length; scan++) {
          const cand = particles[(pCursor + scan) % particles.length];
          if (cand.kind === kind) {
            chosen = cand;
            pCursor = (pCursor + scan + 1) % particles.length;
            break;
          }
        }
      }
      chosen.active = true;
      chosen.life = 0;
      chosen.maxLife = kind === 'spark' ? 0.25 + Math.random() * 0.20 : kind === 'fire' ? 0.35 + Math.random() * 0.25 : 0.9 + Math.random() * 0.6;
      chosen.growRate = kind === 'spark' ? -0.4 : kind === 'smoke' ? 2.2 : 1.1;
      chosen.mesh.position.set(
        wx + (Math.random() - 0.5) * 0.45,
        wy + Math.random() * 0.25,
        wz + (Math.random() - 0.5) * 0.45,
      );
      chosen.vx = (Math.random() - 0.5) * speed;
      chosen.vy = (kind === 'spark' ? 1.8 : 1.4) + Math.random() * speed * 0.65;
      chosen.vz = (Math.random() - 0.5) * speed;
      chosen.mesh.scale.setScalar(kind === 'spark' ? 0.9 : 0.65);
      chosen.mesh.visible = true;
    }
  }

  const vehicles: ArenaVehicleEntry[] = [];
  const vehiclesByKey = new Map<string, ArenaVehicleEntry>();
  const rayTargetsOut: FpsRayTarget[] = [];
  const _ramHitPt = new THREE.Vector3();

  function updateVehicleBounds(v: ArenaVehicleEntry) {
    const c = Math.abs(Math.cos(v.yaw));
    const s = Math.abs(Math.sin(v.yaw));
    const ex = v.halfW * c + v.halfL * s;
    const ez = v.halfW * s + v.halfL * c;
    v.rayBox.min.set(v.x - ex, 0.05, v.z - ez);
    v.rayBox.max.set(v.x + ex, 1.72, v.z + ez);
  }

  slots.forEach((slot, idx) => {
    const id = idx + 1;
    const key = `car_${id}`;
    const built = buildTrafficVehicleMesh(
      slot.archetype,
      slot.paintHex,
      `0${id}`,
      sharedGeo,
      texBundle.lib,
      tailHaloMat,
      !slot.occupied,
      idx,
    );
    built.group.position.set(slot.x, 0.095, slot.z);
    built.group.rotation.set(0, slot.yaw, 0);
    built.group.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        m.receiveShadow = true;
      }
    });
    root.add(built.group);

    let driverGroup: THREE.Group | null = null;
    if (slot.occupied) {
      driverGroup = new THREE.Group();
      const torso = new THREE.Mesh(driverBodyGeo, driverBodyMat);
      torso.position.set(-0.34, 0.92, 0.14);
      const head = new THREE.Mesh(driverHeadGeo, driverSkinMat);
      head.position.set(-0.34, 1.24, 0.14);
      driverGroup.add(torso, head);
      built.group.add(driverGroup);
    }

    const maxHp = slot.archetype === 'van' || slot.archetype === 'pickup' ? 240 : 190;
    const rayBox = new THREE.Box3();
    const entry: ArenaVehicleEntry = {
      id,
      key,
      archetype: slot.archetype,
      x: slot.x,
      z: slot.z,
      yaw: slot.yaw,
      speedMps: 0,
      steerAngle: 0,
      hp: maxHp,
      maxHp,
      destroyed: false,
      occupiedByEnemy: slot.occupied,
      playerDriving: false,
      halfW: built.halfW,
      halfL: built.halfL,
      radius: Math.max(built.halfW, built.halfL) * 0.72,
      group: built.group,
      headMat: built.headMat,
      brakeMat: built.brakeMat,
      driverGroup,
      fireLight: null,
      rayBox,
      rayTarget: {
        id: key,
        agentId: key,
        kind: 'npc',
        bounds: rayBox,
      },
      smokeTimer: 0,
      ramCooldown: 0,
    };
    updateVehicleBounds(entry);
    vehicles.push(entry);
    vehiclesByKey.set(key, entry);
  });

  const getRayTargets = (origin: THREE.Vector3, radiusM: number): FpsRayTarget[] => {
    rayTargetsOut.length = 0;
    const r2 = radiusM * radiusM;
    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      if (v.playerDriving) continue;
      const dx = v.x - origin.x;
      const dz = v.z - origin.z;
      if (dx * dx + dz * dz > (Math.sqrt(r2) + v.radius) ** 2) continue;
      rayTargetsOut.push(v.rayTarget);
    }
    return rayTargetsOut;
  };

  const getActiveVehicle = (): ArenaVehicleEntry | null => {
    for (let i = 0; i < vehicles.length; i++) {
      if (vehicles[i].playerDriving) return vehicles[i];
    }
    return null;
  };

  const getActiveVehicleBounds = () => {
    const active = getActiveVehicle();
    if (!active) return null;
    return { id: active.key, bounds: active.rayBox };
  };

  const destroyVehicle = (v: ArenaVehicleEntry, onDriverKilled?: (x: number, z: number) => void) => {
    if (v.destroyed) return;
    v.destroyed = true;
    v.hp = 0;
    v.speedMps = 0;
    if (v.occupiedByEnemy && v.driverGroup) {
      v.occupiedByEnemy = false;
      v.driverGroup.visible = false;
      onDriverKilled?.(v.x, v.z);
    }
    arenaAudio.play('car_explode');
    emitFx('fire', v.x, 1.0, v.z, 14, 7.5);
    emitFx('smoke', v.x, 1.2, v.z, 12, 4.2);
    emitFx('spark', v.x, 1.0, v.z, 14, 9.0);

    // Char hull dark soot
    v.group.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh) return;
      const mat = m.material as THREE.MeshStandardMaterial;
      if (mat && mat.color) {
        const cloned = mat.clone();
        cloned.color.multiplyScalar(0.22);
        if (cloned.emissive) cloned.emissiveIntensity = 0;
        if ('roughness' in cloned) cloned.roughness = 0.94;
        if ('clearcoat' in cloned) (cloned as THREE.MeshPhysicalMaterial).clearcoat = 0;
        m.material = cloned;
      }
    });
    if (!v.fireLight) {
      v.fireLight = new THREE.PointLight(0xff5218, 9, 12, 1.8);
      v.fireLight.position.set(0, 1.35, 1.4);
      v.group.add(v.fireLight);
    }
  };

  const applyDamage = (
    carKey: string,
    damage: number,
    hitPoint?: THREE.Vector3,
    onDriverKilled?: (x: number, z: number) => void,
  ): boolean => {
    const v = vehiclesByKey.get(carKey);
    if (!v) return false;
    const sx = hitPoint ? hitPoint.x : v.x;
    const sy = hitPoint ? hitPoint.y : 0.9;
    const sz = hitPoint ? hitPoint.z : v.z;
    emitFx('spark', sx, sy, sz, 5, 5.2);
    arenaAudio.play('metal_spark');

    if (v.destroyed) return true;
    v.hp = Math.max(0, v.hp - damage);
    if (v.hp <= 0) {
      destroyVehicle(v, onDriverKilled);
    }
    return true;
  };

  const findNearbyInteractable = (px: number, pz: number): NearbyVehiclePrompt | null => {
    let best: ArenaVehicleEntry | null = null;
    let bestD2 = 3.55 * 3.55;
    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      if (v.destroyed || v.playerDriving) continue;
      const dx = v.x - px;
      const dz = v.z - pz;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = v;
      }
    }
    if (!best) return null;
    return {
      carKey: best.key,
      occupiedByEnemy: best.occupiedByEnemy,
      label: best.occupiedByEnemy
        ? '[X / E] УГНАТЬ (ВЫТАЩИТЬ ВОДИТЕЛЯ)'
        : '[X / E] СЕСТЬ В МАШИНУ',
    };
  };

  const clearEnemyOccupant = (carKey: string): { x: number; z: number; yaw: number } | null => {
    const v = vehiclesByKey.get(carKey);
    if (!v || !v.occupiedByEnemy) return null;
    v.occupiedByEnemy = false;
    if (v.driverGroup) {
      v.driverGroup.visible = false;
    }
    const leftX = -Math.cos(v.yaw);
    const leftZ = Math.sin(v.yaw);
    const col = collisionWorld.resolveCircle(v.x + leftX * (v.halfW + 1.05), v.z + leftZ * (v.halfW + 1.05), 0.45);
    return {
      x: THREE.MathUtils.clamp(col.x, bounds.minX, bounds.maxX),
      z: THREE.MathUtils.clamp(col.z, bounds.minZ, bounds.maxZ),
      yaw: v.yaw + Math.PI * 0.5,
    };
  };

  const enterVehicle = (carKey: string): boolean => {
    const v = vehiclesByKey.get(carKey);
    if (!v || v.destroyed || v.occupiedByEnemy) return false;
    v.playerDriving = true;
    v.headMat.emissiveIntensity = 2.2;
    v.brakeMat.emissiveIntensity = 1.4;
    arenaAudio.play('door_slam');
    return true;
  };

  const exitVehicle = (): { x: number; z: number; yaw: number } | null => {
    const v = getActiveVehicle();
    if (!v) return null;
    v.playerDriving = false;
    v.headMat.emissiveIntensity = 0.05;
    v.brakeMat.emissiveIntensity = 0.1;
    headSpot.intensity = 0;
    arenaAudio.updateEngine(0, false);
    arenaAudio.play('door_slam');

    // Place player cleanly beside left driver door (or right if blocked)
    const leftX = -Math.cos(v.yaw);
    const leftZ = Math.sin(v.yaw);
    const candX = THREE.MathUtils.clamp(v.x + leftX * (v.halfW + 0.95), bounds.minX, bounds.maxX);
    const candZ = THREE.MathUtils.clamp(v.z + leftZ * (v.halfW + 0.95), bounds.minZ, bounds.maxZ);
    const col = collisionWorld.resolveCircle(candX, candZ, 0.44);
    return { x: col.x, z: col.z, yaw: v.yaw };
  };

  const update = (ctx: ArenaVehicleUpdateCtx) => {
    const { dt, elapsed } = ctx;

    // Update FX particles
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      if (p.kind === 'spark') p.vy -= 14.0 * dt;
      else p.vy += 0.8 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(0.05, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      const sc = Math.max(0.1, p.mesh.scale.x + p.growRate * dt);
      p.mesh.scale.setScalar(sc);
    }

    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      const hpRatio = v.hp / v.maxHp;

      // Smoke / Fire damage FX
      if (v.destroyed) {
        v.smokeTimer -= dt;
        if (v.smokeTimer <= 0) {
          v.smokeTimer = 0.16;
          emitFx('smoke', v.x, 0.95, v.z, 1, 1.4);
          emitFx('fire', v.x, 0.85, v.z, 1, 1.1);
        }
        if (v.fireLight) {
          v.fireLight.intensity = 7.0 + Math.sin(elapsed * 21 + v.id) * 2.5;
        }
      } else if (hpRatio < 0.55) {
        v.smokeTimer -= dt;
        if (v.smokeTimer <= 0) {
          v.smokeTimer = hpRatio < 0.25 ? 0.12 : 0.24;
          const hoodX = v.x + Math.sin(v.yaw) * (v.halfL * 0.6);
          const hoodZ = v.z + Math.cos(v.yaw) * (v.halfL * 0.6);
          emitFx('smoke', hoodX, 0.95, hoodZ, 1, 1.2);
          if (hpRatio < 0.25) emitFx('fire', hoodX, 0.85, hoodZ, 1, 1.0);
        }
      }

      if (v.ramCooldown > 0) v.ramCooldown = Math.max(0, v.ramCooldown - dt);

      if (v.playerDriving && !v.destroyed) {
        const maxFwd = 22.0;
        const maxRev = -9.5;
        const accel = ctx.throttleInput > 0 ? 18.5 : ctx.throttleInput < 0 ? 15.0 : 0;
        if (ctx.handbrake) {
          v.speedMps = THREE.MathUtils.damp(v.speedMps, 0, 8.5, dt);
        } else if (Math.abs(ctx.throttleInput) > 0.04) {
          v.speedMps = THREE.MathUtils.clamp(
            v.speedMps + ctx.throttleInput * accel * dt,
            maxRev,
            maxFwd,
          );
        } else {
          v.speedMps = THREE.MathUtils.damp(v.speedMps, 0, 2.2, dt);
        }

        const speedFactor = THREE.MathUtils.clamp(Math.abs(v.speedMps) / 4.5, 0, 1);
        const dirSign = v.speedMps >= -0.2 ? 1 : -1;
        v.yaw += ctx.steerInput * 2.15 * speedFactor * dirSign * dt;

        const nx = v.x + Math.sin(v.yaw) * v.speedMps * dt;
        const nz = v.z + Math.cos(v.yaw) * v.speedMps * dt;
        const col = collisionWorld.resolveCircle(nx, nz, v.halfW + 0.18);
        if (col.hit && Math.abs(v.speedMps) > 5.0) {
          emitFx('spark', col.x, 0.65, col.z, 4, 4.5);
          v.speedMps *= 0.45;
        }
        v.x = THREE.MathUtils.clamp(col.x, bounds.minX + v.halfW, bounds.maxX - v.halfW);
        v.z = THREE.MathUtils.clamp(col.z, bounds.minZ + v.halfW, bounds.maxZ - v.halfW);

        // Vehicle-to-vehicle bump separation
        for (let j = 0; j < vehicles.length; j++) {
          if (i === j) continue;
          const o = vehicles[j];
          const dx = v.x - o.x;
          const dz = v.z - o.z;
          const minDist = v.radius + o.radius;
          const d2 = dx * dx + dz * dz;
          if (d2 < minDist * minDist && d2 > 1e-5) {
            const d = Math.sqrt(d2);
            const push = (minDist - d) * 0.65;
            v.x += (dx / d) * push;
            v.z += (dz / d) * push;
            if (Math.abs(v.speedMps) > 5.5) {
              emitFx('spark', (v.x + o.x) * 0.5, 0.7, (v.z + o.z) * 0.5, 4, 4.2);
              v.speedMps *= 0.5;
            }
          }
        }

        v.group.position.set(v.x, 0.095, v.z);
        v.group.rotation.set(0, v.yaw, -ctx.steerInput * speedFactor * 0.035);
        updateVehicleBounds(v);

        // Headlight rig follows car front
        const fwdX = Math.sin(v.yaw);
        const fwdZ = Math.cos(v.yaw);
        headSpot.position.set(v.x + fwdX * (v.halfL * 0.85), 0.95, v.z + fwdZ * (v.halfL * 0.85));
        headTarget.position.set(v.x + fwdX * 14.0, 0.35, v.z + fwdZ * 14.0);
        headTarget.updateMatrixWorld();
        headSpot.intensity = 58;
        v.brakeMat.emissiveIntensity = ctx.handbrake || ctx.throttleInput < -0.1 ? 3.2 : 1.1;

        arenaAudio.updateEngine(Math.abs(v.speedMps) / maxFwd, true);

        // Ramming zombies & enemy shooters
        if (Math.abs(v.speedMps) > 3.6 && ctx.getRamCandidates && ctx.onRamTarget && v.ramCooldown <= 0) {
          const cands = ctx.getRamCandidates();
          const hitRadSq = (v.radius + 0.55) ** 2;
          for (let c = 0; c < cands.length; c++) {
            const tg = cands[c];
            const dx = tg.x - v.x;
            const dz = tg.z - v.z;
            if (dx * dx + dz * dz <= hitRadSq) {
              _ramHitPt.set(tg.x, 0.95, tg.z);
              const ramDmg = Math.round(45 + Math.abs(v.speedMps) * 6.5);
              ctx.onRamTarget(tg.id, ramDmg, _ramHitPt);
              v.ramCooldown = 0.08;
            }
          }
        }

        if (v.destroyed) {
          ctx.onPlayerEjectedFromExplosion?.(35);
        }
      } else {
        // Static or coasting unoccupied car
        if (Math.abs(v.speedMps) > 0.05) {
          v.speedMps = THREE.MathUtils.damp(v.speedMps, 0, 3.5, dt);
          const nx = v.x + Math.sin(v.yaw) * v.speedMps * dt;
          const nz = v.z + Math.cos(v.yaw) * v.speedMps * dt;
          const col = collisionWorld.resolveCircle(nx, nz, v.halfW + 0.18);
          v.x = THREE.MathUtils.clamp(col.x, bounds.minX + v.halfW, bounds.maxX - v.halfW);
          v.z = THREE.MathUtils.clamp(col.z, bounds.minZ + v.halfW, bounds.maxZ - v.halfW);
          v.group.position.set(v.x, 0.095, v.z);
          updateVehicleBounds(v);
        }
      }
    }
  };

  const dispose = () => {
    arenaAudio.updateEngine(0, false);
    Object.values(sharedGeo).forEach((g) => {
      if (g && typeof (g as THREE.BufferGeometry).dispose === 'function') {
        (g as THREE.BufferGeometry).dispose();
      }
    });
    tailHaloMat.dispose();
    texBundle.dispose();
    driverBodyGeo.dispose();
    driverHeadGeo.dispose();
    driverBodyMat.dispose();
    driverSkinMat.dispose();
    sparkGeo.dispose();
    puffGeo.dispose();
    sparkMat.dispose();
    smokeMat.dispose();
    fireMat.dispose();
    root.clear();
  };

  return {
    root,
    vehicles,
    getRayTargets,
    getActiveVehicleBounds,
    applyDamage,
    findNearbyInteractable,
    clearEnemyOccupant,
    enterVehicle,
    exitVehicle,
    getActiveVehicle,
    update,
    dispose,
  };
}
