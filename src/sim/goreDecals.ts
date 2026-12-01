import * as THREE from 'three';
import type { CollisionWorld } from './collisionWorld';

export type GoreSplatterMethod =
  | 'shot'
  | 'headshot'
  | 'bash'
  | 'knife_skull'
  | 'choke'
  | 'punch'
  | 'stomp'
  | 'dismember'
  | 'riddled';

export interface KillSplatterRoll {
  method: GoreSplatterMethod;
  burstCount: number;
  mistShare: number;
  spreadRad: number;
  sizeMul: number;
  camSplatter: number;
  wallHeightBiasY: number;
  floorSpreadMul: number;
  streakMul: number;
}

export interface PersistentGoreDecals {
  spawnMethodSplatter: (opts: {
    method: GoreSplatterMethod;
    x: number;
    y: number;
    z: number;
    dirX: number;
    dirZ: number;
    damage: number;
    rangeM: number;
    sideBias?: number;
  }) => KillSplatterRoll;
  update: (dt: number) => void;
  clear: () => void;
  dispose: () => void;
}

function makeSplatterAlphaTexture(): THREE.CanvasTexture {
  const S = 128;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext('2d')!;
  ctx.clearRect(0, 0, S, S);
  let seed = 1337;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  // Irregular central wet splatter body with thin edges + radiating micro-droplets
  for (let i = 0; i < 18; i++) {
    const a = rnd() * Math.PI * 2;
    const dist = Math.pow(rnd(), 0.75) * S * 0.24;
    const rx = S * (0.14 + rnd() * 0.16);
    const ry = S * (0.12 + rnd() * 0.18);
    const x = S * 0.5 + Math.cos(a) * dist;
    const y = S * 0.48 + Math.sin(a) * dist;
    const g = ctx.createRadialGradient(x, y, rx * 0.12, x, y, Math.max(rx, ry));
    g.addColorStop(0, 'rgba(255,255,255,0.96)');
    g.addColorStop(0.65, 'rgba(235,235,235,0.72)');
    g.addColorStop(1, 'rgba(200,200,200,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, a, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 36; i++) {
    const a = rnd() * Math.PI * 2;
    const dist = S * (0.20 + rnd() * 0.27);
    const rad = S * (0.014 + rnd() * 0.038);
    const x = S * 0.5 + Math.cos(a) * dist;
    const y = S * 0.5 + Math.sin(a) * dist;
    ctx.fillStyle = `rgba(255,255,255,${0.55 + rnd() * 0.4})`;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const FRESH_BLOOD = new THREE.Color(0x8e0b05);
const CLOTTED_BLOOD = new THREE.Color(0x4d0603);
const DRIED_BLOOD = new THREE.Color(0x1b0403);

/**
 * Rolls fresh splatter parameters from actual kill inputs so no two kills
 * repeat identically while method/range/damage dictate the geometry.
 */
export function rollKillSplatterParams(
  method: GoreSplatterMethod,
  damage: number,
  rangeM: number,
  rand: () => number,
): KillSplatterRoll {
  const prox = THREE.MathUtils.clamp(1 - (rangeM - 1.0) / 7.5, 0, 1);
  const dmg01 = THREE.MathUtils.clamp(damage / 75, 0.35, 1.8);
  const jitter = 0.78 + rand() * 0.52;

  let baseCount = 16;
  let spreadRad = 0.65;
  let mistShare = 0.58;
  let sizeMul = 0.9 + prox * 0.55;
  let camSplatter = (0.14 + prox * 0.28) * dmg01 * (0.85 + rand() * 0.35);
  let wallHeightBiasY = 1.05;
  let floorSpreadMul = 1.0;
  let streakMul = 1.0;

  switch (method) {
    case 'headshot':
      baseCount = 30;
      spreadRad = 0.95;
      mistShare = 0.64;
      sizeMul *= 1.25;
      camSplatter = Math.max(camSplatter, 0.46 + prox * 0.26);
      wallHeightBiasY = 1.56;
      floorSpreadMul = 1.15;
      streakMul = 1.45;
      break;
    case 'bash':
      baseCount = 34;
      spreadRad = 1.55;
      mistShare = 0.52;
      sizeMul *= 1.32;
      camSplatter = 0.50 + rand() * 0.22;
      wallHeightBiasY = 0.26;
      floorSpreadMul = 1.65;
      streakMul = 0.95;
      break;
    case 'stomp':
      baseCount = 42;
      spreadRad = 1.75;
      mistShare = 0.50;
      sizeMul *= 1.45;
      camSplatter = 0.62 + rand() * 0.24;
      wallHeightBiasY = 0.22;
      floorSpreadMul = 1.9;
      streakMul = 1.1;
      break;
    case 'knife_skull':
      baseCount = 26;
      spreadRad = 1.15;
      mistShare = 0.60;
      sizeMul *= 1.12;
      camSplatter = 0.36 + rand() * 0.28;
      wallHeightBiasY = 0.68;
      floorSpreadMul = 1.25;
      streakMul = 1.35;
      break;
    case 'dismember':
      baseCount = 28;
      spreadRad = 1.10;
      mistShare = 0.54;
      sizeMul *= 1.28;
      camSplatter = Math.max(camSplatter, 0.38 + prox * 0.28);
      wallHeightBiasY = 0.95;
      floorSpreadMul = 1.35;
      streakMul = 1.4;
      break;
    case 'riddled':
      baseCount = 24;
      spreadRad = 0.85;
      mistShare = 0.62;
      sizeMul *= 1.15;
      camSplatter = Math.max(camSplatter, 0.30 + prox * 0.28);
      wallHeightBiasY = 1.08;
      floorSpreadMul = 1.3;
      streakMul = 1.25;
      break;
    case 'punch':
      baseCount = 16;
      spreadRad = 0.90;
      mistShare = 0.68;
      sizeMul *= 0.95;
      camSplatter = 0.24 + rand() * 0.20;
      wallHeightBiasY = 1.28;
      floorSpreadMul = 0.95;
      streakMul = 0.85;
      break;
    case 'choke':
      baseCount = 6;
      spreadRad = 0.45;
      mistShare = 0.72;
      sizeMul *= 0.7;
      camSplatter = 0.08 + rand() * 0.08;
      wallHeightBiasY = 1.25;
      floorSpreadMul = 0.55;
      streakMul = 0.45;
      break;
    default:
      baseCount = Math.round(12 + dmg01 * 8);
      spreadRad = 0.65;
      mistShare = 0.60;
      wallHeightBiasY = 1.05;
      break;
  }

  return {
    method,
    burstCount: Math.max(4, Math.round(baseCount * (0.75 + prox * 0.65) * jitter)),
    mistShare: THREE.MathUtils.clamp(mistShare + (rand() - 0.5) * 0.14, 0.35, 0.82),
    spreadRad: spreadRad * (0.8 + rand() * 0.45),
    sizeMul: sizeMul * (0.82 + rand() * 0.38),
    camSplatter: THREE.MathUtils.clamp(camSplatter, 0.06, 0.92),
    wallHeightBiasY,
    floorSpreadMul: floorSpreadMul * (0.85 + rand() * 0.35),
    streakMul: streakMul * (0.8 + rand() * 0.45),
  };
}

interface FloorDecalSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  baseScaleX: number;
  baseScaleZ: number;
  targetMul: number;
}

interface WallDecalSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  baseY: number;
  baseW: number;
  baseH: number;
  streakH: number;
}

export function createPersistentGoreDecals(
  parentRoot: THREE.Group,
  collisionWorld: CollisionWorld,
  sampleFloorY: (x: number, curY: number, z: number) => number,
  rand: () => number,
): PersistentGoreDecals {
  const group = new THREE.Group();
  group.name = 'PersistentGoreDecals';
  parentRoot.add(group);

  const splatTex = makeSplatterAlphaTexture();
  const floorGeo = new THREE.PlaneGeometry(1, 1);
  floorGeo.rotateX(-Math.PI * 0.5);
  const wallGeo = new THREE.PlaneGeometry(1, 1);

  const FLOOR_POOL_MAX = 72;
  const WALL_POOL_MAX = 48;

  const floorPool: FloorDecalSlot[] = [];
  for (let i = 0; i < FLOOR_POOL_MAX; i++) {
    const mat = new THREE.MeshBasicMaterial({
      map: splatTex,
      color: FRESH_BLOOD.clone(),
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const mesh = new THREE.Mesh(floorGeo, mat);
    mesh.visible = false;
    group.add(mesh);
    floorPool.push({
      mesh,
      mat,
      active: false,
      age: 0,
      baseScaleX: 0.4,
      baseScaleZ: 0.4,
      targetMul: 1.4,
    });
  }

  const wallPool: WallDecalSlot[] = [];
  for (let i = 0; i < WALL_POOL_MAX; i++) {
    const mat = new THREE.MeshBasicMaterial({
      map: splatTex,
      color: FRESH_BLOOD.clone(),
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const mesh = new THREE.Mesh(wallGeo, mat);
    mesh.visible = false;
    group.add(mesh);
    wallPool.push({
      mesh,
      mat,
      active: false,
      age: 0,
      baseY: 0,
      baseW: 0.35,
      baseH: 0.35,
      streakH: 0.3,
    });
  }

  let floorCursor = 0;
  let wallCursor = 0;
  const _tmpCol = new THREE.Color();

  const placeFloorDecal = (
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirZ: number,
    scaleX: number,
    scaleZ: number,
    targetMul: number,
  ) => {
    const s = floorPool[floorCursor];
    floorCursor = (floorCursor + 1) % FLOOR_POOL_MAX;
    const fy = sampleFloorY(x, y, z) + 0.006 + (floorCursor % 5) * 0.0005;
    s.active = true;
    s.age = 0;
    s.baseScaleX = scaleX;
    s.baseScaleZ = scaleZ;
    s.targetMul = targetMul;
    s.mesh.position.set(x, fy, z);
    s.mesh.rotation.set(0, Math.atan2(dirX, dirZ) + (rand() - 0.5) * 0.55, 0);
    s.mesh.scale.set(scaleX, 1, scaleZ);
    s.mat.color.copy(FRESH_BLOOD);
    s.mat.opacity = 0.88 + rand() * 0.1;
    s.mesh.visible = true;
  };

  const probeAndPlaceWallSplatter = (
    ox: number,
    floorY: number,
    oz: number,
    dirX: number,
    dirZ: number,
    heightOff: number,
    baseW: number,
    baseH: number,
    streakH: number,
  ) => {
    const maxDist = 2.75;
    const step = 0.18;
    for (let d = 0.22; d <= maxDist; d += step) {
      const px = ox + dirX * d;
      const pz = oz + dirZ * d;
      const res = collisionWorld.resolveCircleAtY(px, floorY, pz, 0.14, Math.max(0.45, heightOff));
      if (res.hit) {
        let nx = res.x - px;
        let nz = res.z - pz;
        const nLen = Math.hypot(nx, nz);
        if (nLen < 1e-4) {
          nx = -dirX;
          nz = -dirZ;
        } else {
          nx /= nLen;
          nz /= nLen;
        }
        const wx = res.x - nx * 0.132;
        const wz = res.z - nz * 0.132;
        const wy = sampleFloorY(wx, floorY, wz) + Math.max(0.14, heightOff + (rand() - 0.5) * 0.24);
        const slot = wallPool[wallCursor];
        wallCursor = (wallCursor + 1) % WALL_POOL_MAX;
        slot.active = true;
        slot.age = 0;
        slot.baseY = wy;
        slot.baseW = baseW;
        slot.baseH = baseH;
        slot.streakH = streakH;
        slot.mesh.position.set(wx, wy, wz);
        slot.mesh.rotation.set(0, Math.atan2(nx, nz), (rand() - 0.5) * 0.35);
        slot.mesh.scale.set(baseW, baseH, 1);
        slot.mat.color.copy(FRESH_BLOOD);
        slot.mat.opacity = 0.86 + rand() * 0.12;
        slot.mesh.visible = true;
        return;
      }
    }
  };

  const spawnMethodSplatter: PersistentGoreDecals['spawnMethodSplatter'] = (opts) => {
    const roll = rollKillSplatterParams(opts.method, opts.damage, opts.rangeM, rand);
    const len = Math.hypot(opts.dirX, opts.dirZ) || 1;
    const dx = opts.dirX / len;
    const dz = opts.dirZ / len;
    const rx = -dz;
    const rz = dx;

    const fx = opts.x;
    const fy = opts.y;
    const fz = opts.z;

    if (opts.method === 'bash' || opts.method === 'stomp') {
      // Wide low radial fan across concrete + low wall-base streaks
      const lobes = opts.method === 'stomp' ? 4 : 3;
      for (let i = 0; i < lobes; i++) {
        const ang = (rand() - 0.5) * Math.PI * 1.4;
        const sx = dx * Math.cos(ang) - dz * Math.sin(ang);
        const sz = dx * Math.sin(ang) + dz * Math.cos(ang);
        const dist = (0.14 + rand() * 0.55) * roll.floorSpreadMul;
        const w = (0.36 + rand() * 0.42) * roll.floorSpreadMul;
        const l = (0.48 + rand() * 0.56) * roll.floorSpreadMul;
        placeFloorDecal(fx + sx * dist, fy, fz + sz * dist, sx, sz, w, l, 1.42);
      }
      for (let wIdx = 0; wIdx < 2; wIdx++) {
        const ang = (wIdx === 0 ? 0.28 : -0.28) + (rand() - 0.5) * 0.4;
        const wx = dx * Math.cos(ang) - dz * Math.sin(ang);
        const wz = dx * Math.sin(ang) + dz * Math.cos(ang);
        probeAndPlaceWallSplatter(
          fx,
          fy,
          fz,
          wx,
          wz,
          0.18 + rand() * 0.34,
          0.45 + rand() * 0.35,
          0.24 + rand() * 0.16,
          0.28 * roll.streakMul,
        );
      }
    } else if (opts.method === 'headshot') {
      // High wall spray fan behind head + directional elongated floor splash
      for (let i = 0; i < 2; i++) {
        const ang = (rand() - 0.5) * 0.52;
        const wx = dx * Math.cos(ang) - dz * Math.sin(ang);
        const wz = dx * Math.sin(ang) + dz * Math.cos(ang);
        probeAndPlaceWallSplatter(
          fx,
          fy,
          fz,
          wx,
          wz,
          1.35 + rand() * 0.45,
          0.38 + rand() * 0.28,
          0.34 + rand() * 0.24,
          0.55 * roll.streakMul,
        );
      }
      placeFloorDecal(
        fx + dx * (0.45 + rand() * 0.65),
        fy,
        fz + dz * (0.45 + rand() * 0.65),
        dx,
        dz,
        0.34 + rand() * 0.22,
        0.68 + rand() * 0.42,
        1.35,
      );
    } else if (opts.method === 'knife_skull') {
      const nFloor = 2;
      for (let i = 0; i < nFloor; i++) {
        const ang = (rand() - 0.5) * 1.1;
        const sx = dx * Math.cos(ang) - dz * Math.sin(ang);
        const sz = dx * Math.sin(ang) + dz * Math.cos(ang);
        const dist = 0.18 + rand() * 0.42;
        placeFloorDecal(
          fx + sx * dist,
          fy,
          fz + sz * dist,
          sx,
          sz,
          0.26 + rand() * 0.24,
          0.44 + rand() * 0.34,
          1.38,
        );
      }
      probeAndPlaceWallSplatter(
        fx,
        fy,
        fz,
        dx,
        dz,
        0.55 + rand() * 0.45,
        0.34 + rand() * 0.22,
        0.30 + rand() * 0.22,
        0.48 * roll.streakMul,
      );
    } else if (opts.method === 'dismember') {
      const side = opts.sideBias ?? (rand() < 0.5 ? -1 : 1);
      const sx = dx * 0.7 + rx * side * 0.7;
      const sz = dz * 0.7 + rz * side * 0.7;
      placeFloorDecal(
        fx + sx * (0.32 + rand() * 0.55),
        fy,
        fz + sz * (0.32 + rand() * 0.55),
        sx,
        sz,
        0.34 + rand() * 0.28,
        0.58 + rand() * 0.45,
        1.44,
      );
      probeAndPlaceWallSplatter(
        fx,
        fy,
        fz,
        sx,
        sz,
        0.72 + rand() * 0.45,
        0.36 + rand() * 0.25,
        0.30 + rand() * 0.24,
        0.46 * roll.streakMul,
      );
    } else if (opts.method === 'riddled' || opts.method === 'shot') {
      const dist = 0.28 + rand() * 0.75;
      placeFloorDecal(
        fx + dx * dist,
        fy,
        fz + dz * dist,
        dx,
        dz,
        (0.24 + rand() * 0.22) * roll.floorSpreadMul,
        (0.42 + rand() * 0.35) * roll.floorSpreadMul,
        1.32,
      );
      probeAndPlaceWallSplatter(
        fx,
        fy,
        fz,
        dx,
        dz,
        0.82 + rand() * 0.55,
        0.30 + rand() * 0.24,
        0.28 + rand() * 0.22,
        0.40 * roll.streakMul,
      );
    } else if (opts.method === 'punch') {
      placeFloorDecal(
        fx + dx * (0.20 + rand() * 0.35),
        fy,
        fz + dz * (0.20 + rand() * 0.35),
        dx,
        dz,
        0.20 + rand() * 0.16,
        0.32 + rand() * 0.20,
        1.22,
      );
    } else {
      // choke: minimal floor smear
      placeFloorDecal(fx, fy, fz, dx, dz, 0.18 + rand() * 0.12, 0.22 + rand() * 0.14, 1.15);
    }

    return roll;
  };

  const update = (dt: number) => {
    for (let i = 0; i < FLOOR_POOL_MAX; i++) {
      const s = floorPool[i];
      if (!s.active) continue;
      s.age += dt;
      // Pools spread outward slowly over the first ~4 s then hold
      const spreadT = Math.min(1, s.age / 4.0);
      const easeSpread = 1 - Math.pow(1 - spreadT, 2);
      const mul = THREE.MathUtils.lerp(0.86, s.targetMul, easeSpread);
      s.mesh.scale.set(s.baseScaleX * mul, 1, s.baseScaleZ * mul);
      // Drying: fresh arterial crimson -> clotted -> dried brown-black over ~28 s
      const dry01 = Math.min(1, s.age / 28);
      if (dry01 < 0.45) {
        _tmpCol.copy(FRESH_BLOOD).lerp(CLOTTED_BLOOD, dry01 / 0.45);
      } else {
        _tmpCol.copy(CLOTTED_BLOOD).lerp(DRIED_BLOOD, (dry01 - 0.45) / 0.55);
      }
      s.mat.color.copy(_tmpCol);
    }
    for (let i = 0; i < WALL_POOL_MAX; i++) {
      const s = wallPool[i];
      if (!s.active) continue;
      s.age += dt;
      // Wall splatter streaks DOWNWARD over first 5.5 s while drying dark
      const dripT = Math.min(1, s.age / 5.5);
      const easeDrip = 1 - Math.pow(1 - dripT, 2);
      const curH = s.baseH + s.streakH * easeDrip;
      s.mesh.scale.set(s.baseW * (1 - 0.08 * easeDrip), curH, 1);
      s.mesh.position.y = s.baseY - (curH - s.baseH) * 0.48;
      const dry01 = Math.min(1, s.age / 28);
      if (dry01 < 0.45) {
        _tmpCol.copy(FRESH_BLOOD).lerp(CLOTTED_BLOOD, dry01 / 0.45);
      } else {
        _tmpCol.copy(CLOTTED_BLOOD).lerp(DRIED_BLOOD, (dry01 - 0.45) / 0.55);
      }
      s.mat.color.copy(_tmpCol);
    }
  };

  const clear = () => {
    for (let i = 0; i < FLOOR_POOL_MAX; i++) {
      floorPool[i].active = false;
      floorPool[i].mesh.visible = false;
    }
    for (let i = 0; i < WALL_POOL_MAX; i++) {
      wallPool[i].active = false;
      wallPool[i].mesh.visible = false;
    }
  };

  const dispose = () => {
    clear();
    parentRoot.remove(group);
    floorGeo.dispose();
    wallGeo.dispose();
    splatTex.dispose();
    for (let i = 0; i < FLOOR_POOL_MAX; i++) floorPool[i].mat.dispose();
    for (let i = 0; i < WALL_POOL_MAX; i++) wallPool[i].mat.dispose();
  };

  return {
    spawnMethodSplatter,
    update,
    clear,
    dispose,
  };
}
