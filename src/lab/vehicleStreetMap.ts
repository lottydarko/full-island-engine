// Second ?demo=2 map ('street_lot'): 72 x 58 m wet asphalt street & industrial
// depot yard with perimeter wall-run walls, hip-level Jersey barriers,
// chest step-ups, climbable shipping containers, and 7 vehicle bays.

import * as THREE from 'three';
import { CollisionWorld } from '../sim/collisionWorld';
import type { FpsRayTarget } from '../sim/fpsBridge';
import type { CourseBox, WallMaterialKind, WallRunCourseSpec } from './courseData';
import { createCourseTextures } from './courseTextures';
import type { Demo2RoomResult } from './demo2Room';
import type { CourseBuildResult } from './WallRunCourse';

export const STREET_LOT_ROOM = {
  width: 72, // X: -36 .. +36
  depth: 58, // Z: -29 .. +29
  height: 11.5,
  halfW: 36,
  halfD: 29,
  floorY: 0,
  spawnX: 0,
  spawnZ: 22.0,
  spawnYawRad: 0,
} as const;

export const STREET_LOT_BOUNDS = {
  minX: -(STREET_LOT_ROOM.halfW - 1.8),
  maxX: STREET_LOT_ROOM.halfW - 1.8,
  minZ: -(STREET_LOT_ROOM.halfD - 1.8),
  maxZ: STREET_LOT_ROOM.halfD - 1.8,
  floorY: 0,
  ceilingY: STREET_LOT_ROOM.height,
} as const;

export interface VehicleSpawnSlot {
  archetype: 'sedan' | 'coupe' | 'suv' | 'pickup' | 'van' | 'taxi' | 'patrol';
  paintHex: string;
  x: number;
  z: number;
  yaw: number;
  occupied: boolean;
}

export interface StreetLotMapResult extends Demo2RoomResult {
  bounds: typeof STREET_LOT_BOUNDS;
  vehicleSpawnSlots: readonly VehicleSpawnSlot[];
}

function makeCourseBox(
  id: string,
  cx: number,
  cy: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  opts: {
    runnable?: boolean;
    climbable?: boolean;
    material?: WallMaterialKind;
    mountBandY?: number;
    zoneLabel?: string;
  } = {},
): CourseBox {
  return {
    id,
    center: new THREE.Vector3(cx, cy, cz),
    halfExtents: new THREE.Vector3(w * 0.5, h * 0.5, d * 0.5),
    yawRad: 0,
    pitchRad: 0,
    runnable: opts.runnable ?? false,
    climbable: opts.climbable ?? false,
    materialKind: opts.material ?? 'concrete',
    mountBandY: opts.mountBandY,
    zoneLabel: opts.zoneLabel,
    cosYaw: 1,
    sinYaw: 0,
    cosPitch: 1,
    sinPitch: 0,
  };
}

export function buildVehicleStreetMap(maxAnisotropy: number): StreetLotMapResult {
  const { width, depth, halfW, halfD } = STREET_LOT_ROOM;
  const wallT = 1.4;
  const wallH = 8.5;

  const boxes: CourseBox[] = [
    // Wet asphalt lot floor slab (top flush at Y = 0)
    makeCourseBox('room_floor', 0, -0.6, 0, width + wallT * 2, 1.2, depth + wallT * 2, {
      material: 'concrete',
      zoneLabel: 'STREET LOT',
    }),

    // Perimeter enclosing brick & concrete walls (full wall-runnable lanes)
    makeCourseBox('wall_north', 0, wallH * 0.5, -(halfD + wallT * 0.5), width + wallT * 2, wallH, wallT, {
      runnable: true,
      material: 'concrete',
      mountBandY: 1.85,
    }),
    makeCourseBox('wall_south', 0, wallH * 0.5, halfD + wallT * 0.5, width + wallT * 2, wallH, wallT, {
      runnable: true,
      material: 'concrete',
      mountBandY: 1.85,
    }),
    makeCourseBox('wall_west', -(halfW + wallT * 0.5), wallH * 0.5, 0, wallT, wallH, depth + wallT * 2, {
      runnable: true,
      material: 'brick',
      mountBandY: 1.85,
    }),
    makeCourseBox('wall_east', halfW + wallT * 0.5, wallH * 0.5, 0, wallT, wallH, depth + wallT * 2, {
      runnable: true,
      material: 'brick',
      mountBandY: 1.85,
    }),

    // Hip-level concrete Jersey barriers (0.88 m -> fast vault / hood-slide with free-arm support)
    makeCourseBox('vault_barrier_w', -11.5, 0.44, 14.5, 5.2, 0.88, 0.9, { material: 'concrete' }),
    makeCourseBox('vault_barrier_e', 11.5, 0.44, 14.5, 5.2, 0.88, 0.9, { material: 'concrete' }),
    makeCourseBox('vault_barrier_n', 0, 0.44, -14.0, 6.4, 0.88, 0.9, { material: 'concrete' }),

    // Chest-height steel shipping crates (1.28 m -> fast 1-handed step-up)
    makeCourseBox('chest_dock_w', -23.0, 0.64, -4.0, 3.4, 1.28, 4.2, { material: 'steel' }),
    makeCourseBox('chest_dock_e', 23.0, 0.64, -4.0, 3.4, 1.28, 4.2, { material: 'steel' }),

    // Above-shoulder climb ledges (1.92 m) + central runnable depot pillars (4.2 m)
    makeCourseBox('ledge_container_nw', -21.0, 0.96, -18.5, 5.4, 1.92, 2.5, { material: 'steel' }),
    makeCourseBox('ledge_container_ne', 21.0, 0.96, -18.5, 5.4, 1.92, 2.5, { material: 'steel' }),
    makeCourseBox('cover_pillar_w', -14.0, 2.1, -1.5, 1.8, 4.2, 6.4, {
      runnable: true,
      climbable: true,
      material: 'concrete',
      mountBandY: 1.85,
    }),
    makeCourseBox('cover_pillar_e', 14.0, 2.1, -1.5, 1.8, 4.2, 6.4, {
      runnable: true,
      climbable: true,
      material: 'concrete',
      mountBandY: 1.85,
    }),
  ];

  const collisionWorld = new CollisionWorld();
  const worldRayTargets: FpsRayTarget[] = [];
  for (const b of boxes) {
    if (b.id === 'room_floor') continue;
    const w = b.halfExtents.x * 2;
    const d = b.halfExtents.z * 2;
    collisionWorld.addBox(b.center.x, b.center.z, w, d, 0);
    worldRayTargets.push({
      id: `street_${b.id}`,
      kind: 'world',
      bounds: new THREE.Box3(
        new THREE.Vector3(
          b.center.x - b.halfExtents.x,
          b.center.y - b.halfExtents.y,
          b.center.z - b.halfExtents.z,
        ),
        new THREE.Vector3(
          b.center.x + b.halfExtents.x,
          b.center.y + b.halfExtents.y,
          b.center.z + b.halfExtents.z,
        ),
      ),
    });
  }

  const group = new THREE.Group();
  group.name = 'StreetLotMap';
  const textures = createCourseTextures(maxAnisotropy);
  const hitMeshes: THREE.Object3D[] = [];
  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];
  const clonedTextures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMats.push(m);
    return m;
  };

  // Wet dark asphalt ground
  const floorMap = textures.concreteMap.clone();
  floorMap.repeat.set(18, 15);
  floorMap.needsUpdate = true;
  const floorRough = textures.concreteRoughness.clone();
  floorRough.repeat.set(18, 15);
  floorRough.needsUpdate = true;
  const floorNorm = textures.concreteNormal.clone();
  floorNorm.repeat.set(18, 15);
  floorNorm.needsUpdate = true;
  clonedTextures.push(floorMap, floorRough, floorNorm);

  const asphaltMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b424c,
      map: floorMap,
      roughnessMap: floorRough,
      normalMap: floorNorm,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.44,
      metalness: 0.14,
    }),
  );

  const concreteCoverMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x6f7882,
      map: textures.concreteMap,
      roughnessMap: textures.concreteRoughness,
      normalMap: textures.concreteNormal,
      roughness: 0.82,
      metalness: 0.08,
    }),
  );

  const steelCrateMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x414e5c,
      map: textures.steelMap,
      roughnessMap: textures.steelRoughness,
      roughness: 0.50,
      metalness: 0.64,
    }),
  );

  const stripeMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.mountStripeMap,
      emissive: new THREE.Color(0x521512),
      emissiveIntensity: 0.28,
      roughness: 0.68,
    }),
  );

  for (const b of boxes) {
    const w = b.halfExtents.x * 2;
    const h = b.halfExtents.y * 2;
    const d = b.halfExtents.z * 2;
    const geo = trackGeo(new THREE.BoxGeometry(w, h, d));
    let mat: THREE.Material;
    if (b.id === 'room_floor') {
      mat = asphaltMat;
    } else if (b.id.startsWith('wall_')) {
      const span = Math.max(w, d);
      const isBrick = b.materialKind === 'brick';
      const baseMap = (isBrick ? textures.brickMap : textures.concreteMap).clone();
      const baseRough = (isBrick ? textures.brickRoughness : textures.concreteRoughness).clone();
      const baseNorm = (isBrick ? textures.brickNormal : textures.concreteNormal).clone();
      const rx = Math.max(1, Math.round(span / 4));
      const ry = Math.max(1, Math.round(h / 3));
      baseMap.repeat.set(rx, ry);
      baseRough.repeat.set(rx, ry);
      baseNorm.repeat.set(rx, ry);
      baseMap.needsUpdate = true;
      baseRough.needsUpdate = true;
      baseNorm.needsUpdate = true;
      clonedTextures.push(baseMap, baseRough, baseNorm);
      mat = trackMat(
        new THREE.MeshStandardMaterial({
          color: isBrick ? 0x7b6a64 : 0x626b75,
          map: baseMap,
          roughnessMap: baseRough,
          normalMap: baseNorm,
          roughness: 0.85,
          metalness: 0.08,
        }),
      );
    } else if (b.materialKind === 'steel') {
      mat = steelCrateMat;
    } else {
      mat = concreteCoverMat;
    }

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(b.center);
    mesh.receiveShadow = true;
    mesh.castShadow = b.id !== 'room_floor';
    mesh.name = b.id;
    group.add(mesh);
    hitMeshes.push(mesh);

    if (b.runnable && b.mountBandY !== undefined) {
      if (b.id.startsWith('wall_')) {
        const stripeLen = w > d ? width - 0.8 : depth - 0.8;
        const sg = trackGeo(new THREE.PlaneGeometry(stripeLen, 0.34));
        const st = new THREE.Mesh(sg, stripeMat);
        if (b.id === 'wall_north') st.position.set(0, b.mountBandY, -halfD + 0.02);
        else if (b.id === 'wall_south') {
          st.position.set(0, b.mountBandY, halfD - 0.02);
          st.rotation.y = Math.PI;
        } else if (b.id === 'wall_west') {
          st.position.set(-halfW + 0.02, b.mountBandY, 0);
          st.rotation.y = Math.PI * 0.5;
        } else {
          st.position.set(halfW - 0.02, b.mountBandY, 0);
          st.rotation.y = -Math.PI * 0.5;
        }
        group.add(st);
      } else {
        const sg = trackGeo(new THREE.BoxGeometry(w + 0.03, 0.28, d - 0.3));
        const st = new THREE.Mesh(sg, stripeMat);
        st.position.set(b.center.x, b.mountBandY, b.center.z);
        group.add(st);
      }
    }
  }

  // Painted street lane dashes & parking bay markings (flush on asphalt)
  const lineMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x9aa4ae,
      roughness: 0.72,
      metalness: 0.05,
    }),
  );
  const dashGeo = trackGeo(new THREE.PlaneGeometry(0.24, 3.2));
  dashGeo.rotateX(-Math.PI * 0.5);
  for (let z = -22; z <= 22; z += 6.5) {
    const dash = new THREE.Mesh(dashGeo, lineMat);
    dash.position.set(0, 0.01, z);
    group.add(dash);
  }

  // Motivated streetlamp poles + cold overcast pools (Chromebook friendly: 4 point lights)
  const poleGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.14, 7.6, 8));
  const armGeo = trackGeo(new THREE.BoxGeometry(1.8, 0.12, 0.14));
  const bulbGeo = trackGeo(new THREE.BoxGeometry(0.56, 0.08, 0.24));
  const poleMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1b2128, roughness: 0.52, metalness: 0.65 }));
  const bulbMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdbeafe,
      emissive: new THREE.Color(0xc2d8ee),
      emissiveIntensity: 2.2,
    }),
  );

  const lampCoords: Array<[number, number, number]> = [
    [-28, -14, 1],
    [28, -14, -1],
    [-28, 14, 1],
    [28, 14, -1],
  ];
  const lights: THREE.PointLight[] = [];
  for (const [lx, lz, dir] of lampCoords) {
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(lx, 3.8, lz);
    group.add(pole);
    const arm = new THREE.Mesh(armGeo, poleMat);
    arm.position.set(lx + dir * 0.85, 7.5, lz);
    group.add(arm);
    const bulb = new THREE.Mesh(bulbGeo, bulbMat);
    bulb.position.set(lx + dir * 1.45, 7.42, lz);
    group.add(bulb);
    const pt = new THREE.PointLight(0xcbe0f5, 72, 42, 1.45);
    pt.position.set(lx + dir * 1.45, 7.1, lz);
    group.add(pt);
    lights.push(pt);
  }

  // Subtle red depot alarm sconce on north wall
  const alarmPt = new THREE.PointLight(0xb91c1c, 12, 18, 1.7);
  alarmPt.position.set(0, 5.4, -halfD + 0.8);
  group.add(alarmPt);

  // 7 spaced vehicles clear of player spawn (0, 0, 22) and static pillars/ledges
  const vehicleSpawnSlots: VehicleSpawnSlot[] = [
    { archetype: 'patrol', paintHex: '#1b2432', x: -5.2, z: 12.2, yaw: 0.25, occupied: false },
    { archetype: 'sedan', paintHex: '#505b66', x: 5.4, z: 9.8, yaw: -0.35, occupied: true },
    { archetype: 'pickup', paintHex: '#3f4d3b', x: -6.2, z: -2.0, yaw: 0.8, occupied: false },
    { archetype: 'coupe', paintHex: '#7a252a', x: 6.0, z: -4.2, yaw: -1.1, occupied: true },
    { archetype: 'suv', paintHex: '#25313d', x: -24.5, z: 9.2, yaw: 0.1, occupied: false },
    { archetype: 'van', paintHex: '#6c7278', x: 24.5, z: 9.5, yaw: Math.PI - 0.15, occupied: true },
    { archetype: 'taxi', paintHex: '#a37b22', x: 0.0, z: -21.0, yaw: Math.PI * 0.5, occupied: false },
  ];

  // Perimeter edge spawns inside the 72x58 lot
  const edgeSpawnPoints: Array<{ x: number; z: number }> = [];
  const ex = halfW - 2.2;
  const ez = halfD - 2.2;
  for (let x = -30; x <= 30; x += 6) {
    edgeSpawnPoints.push({ x, z: -ez });
    edgeSpawnPoints.push({ x, z: ez });
  }
  for (let z = -22; z <= 22; z += 6) {
    edgeSpawnPoints.push({ x: -ex, z });
    edgeSpawnPoints.push({ x: ex, z });
  }

  const courseSpec: WallRunCourseSpec = {
    boxes,
    targets: [],
    checkpoints: [
      {
        id: 'street_start',
        label: 'УЛИЦА · АВТОПАРК',
        position: new THREE.Vector3(STREET_LOT_ROOM.spawnX, 0, STREET_LOT_ROOM.spawnZ),
        yawRad: STREET_LOT_ROOM.spawnYawRad,
      },
    ],
    spawnPosition: new THREE.Vector3(STREET_LOT_ROOM.spawnX, 0, STREET_LOT_ROOM.spawnZ),
    spawnYawRad: STREET_LOT_ROOM.spawnYawRad,
    fallRespawnY: -6,
  };

  const courseScene: CourseBuildResult = {
    group,
    hitMeshes,
    targetMeshes: new Map(),
    flashTargetHit: () => {},
    update: (_dt, elapsed) => {
      const dip = Math.sin(elapsed * 19.0) * Math.sin(elapsed * 5.7) > 0.78 ? 0.45 : 1.0;
      if (lights[2]) lights[2].intensity = 72 * dip;
      alarmPt.intensity = 9.5 + 3.5 * Math.sin(elapsed * 2.4);
    },
    dispose: () => {
      for (const g of disposableGeos) g.dispose();
      for (const m of disposableMats) m.dispose();
      for (const t of clonedTextures) t.dispose();
      textures.dispose();
    },
  };

  return {
    courseSpec,
    courseScene,
    collisionWorld,
    worldRayTargets,
    edgeSpawnPoints,
    bounds: STREET_LOT_BOUNDS,
    vehicleSpawnSlots,
  };
}
