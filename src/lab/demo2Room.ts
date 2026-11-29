import * as THREE from 'three';
import { CollisionWorld } from '../sim/collisionWorld';
import type { FpsRayTarget } from '../sim/fpsBridge';
import type { CourseBox, WallMaterialKind, WallRunCourseSpec } from './courseData';
import { createCourseTextures } from './courseTextures';
import type { CourseBuildResult } from './WallRunCourse';

export const DEMO2_ROOM = {
  width: 40, // X: -20 .. +20
  depth: 30, // Z: -15 .. +15
  height: 9.0, // Y: 0 .. 9.0 (>= 6 m tall)
  halfW: 20,
  halfD: 15,
  floorY: 0,
  spawnX: 0,
  spawnZ: 10.8,
  spawnYawRad: 0, // facing -Z (north toward center of room)
} as const;

export const DEMO2_SPAWN_BOUNDS = {
  minX: -(DEMO2_ROOM.halfW - 1.6),
  maxX: DEMO2_ROOM.halfW - 1.6,
  minZ: -(DEMO2_ROOM.halfD - 1.6),
  maxZ: DEMO2_ROOM.halfD - 1.6,
  floorY: DEMO2_ROOM.floorY,
  ceilingY: DEMO2_ROOM.height,
} as const;

/**
 * Validates and clamps any candidate zombie spawn point strictly INSIDE the
 * enclosed room, clear of cover geometry, and flush on floor Y = 0.
 */
export function validateRoomSpawn(
  x: number,
  z: number,
  collisionWorld: CollisionWorld,
  agentRadius = 0.55,
): { x: number; y: number; z: number } {
  const cx = THREE.MathUtils.clamp(x, DEMO2_SPAWN_BOUNDS.minX, DEMO2_SPAWN_BOUNDS.maxX);
  const cz = THREE.MathUtils.clamp(z, DEMO2_SPAWN_BOUNDS.minZ, DEMO2_SPAWN_BOUNDS.maxZ);
  const res = collisionWorld.resolveCircle(cx, cz, agentRadius);
  const fx = THREE.MathUtils.clamp(res.x, DEMO2_SPAWN_BOUNDS.minX, DEMO2_SPAWN_BOUNDS.maxX);
  const fz = THREE.MathUtils.clamp(res.z, DEMO2_SPAWN_BOUNDS.minZ, DEMO2_SPAWN_BOUNDS.maxZ);
  return { x: fx, y: DEMO2_SPAWN_BOUNDS.floorY, z: fz };
}

export interface Demo2RoomResult {
  courseSpec: WallRunCourseSpec;
  courseScene: CourseBuildResult;
  collisionWorld: CollisionWorld;
  worldRayTargets: FpsRayTarget[];
  edgeSpawnPoints: ReadonlyArray<{ x: number; z: number }>;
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

/**
 * Builds the standalone enclosed 40 × 30 × 9 m room for ?demo=2.
 * Features:
 * - Four full-length unobstructed wall-run perimeter stretches (40 m N/S, 30 m E/W)
 * - Three dedicated waist-to-chest mantle ledges (1.32 m, 1.44 m, 1.56 m)
 * - Two climbable + runnable mid-room monoliths (4.4 m) for vertical run-up / arm-climb
 * - Open, well-lit center sightline from spawn (0, 0, 10.8) straight north to (0, 0, 4.8)
 */
export function buildDemo2Room(maxAnisotropy: number): Demo2RoomResult {
  const { width, depth, height, halfW, halfD } = DEMO2_ROOM;
  const wallT = 1.2;

  const boxes: CourseBox[] = [
    // Floor slab (top surface flush at Y = 0)
    makeCourseBox('room_floor', 0, -0.6, 0, width + wallT * 2, 1.2, depth + wallT * 2, {
      material: 'concrete',
      zoneLabel: 'ARCHIVE ROOM',
    }),
    // Ceiling slab (bottom surface at Y = 9.0)
    makeCourseBox('room_ceiling', 0, height + 0.6, 0, width + wallT * 2, 1.2, depth + wallT * 2, {
      material: 'steel',
    }),

    // Four enclosing walls — all 9 m tall and wall-run eligible (uninterrupted long lanes)
    makeCourseBox(
      'wall_north',
      0,
      height * 0.5,
      -(halfD + wallT * 0.5),
      width + wallT * 2,
      height,
      wallT,
      { runnable: true, material: 'concrete', mountBandY: 1.85, zoneLabel: 'NORTH WALL' },
    ),
    makeCourseBox(
      'wall_south',
      0,
      height * 0.5,
      halfD + wallT * 0.5,
      width + wallT * 2,
      height,
      wallT,
      { runnable: true, material: 'concrete', mountBandY: 1.85, zoneLabel: 'SOUTH WALL' },
    ),
    makeCourseBox(
      'wall_west',
      -(halfW + wallT * 0.5),
      height * 0.5,
      0,
      wallT,
      height,
      depth + wallT * 2,
      { runnable: true, material: 'brick', mountBandY: 1.85, zoneLabel: 'WEST WALL' },
    ),
    makeCourseBox(
      'wall_east',
      halfW + wallT * 0.5,
      height * 0.5,
      0,
      wallT,
      height,
      depth + wallT * 2,
      { runnable: true, material: 'brick', mountBandY: 1.85, zoneLabel: 'EAST WALL' },
    ),

    // TIER 1 — KNEE-HEIGHT STEP-UP PLINTH (0.42 m <= 0.50 m): effortless step over, momentum untouched
    makeCourseBox('step_south_w', -4.8, 0.21, 7.6, 3.4, 0.42, 1.2, {
      material: 'concrete',
      zoneLabel: 'KNEE STEP',
    }),

    // TIER 2 — WAIST-HEIGHT VAULT / CAR-HOOD SLIDE-OVER BLOCKS (0.92 m in 0.50–1.10 m, 1.15 m deep)
    makeCourseBox('vault_west', -6.8, 0.46, 5.2, 4.2, 0.92, 1.15, {
      material: 'steel',
      zoneLabel: 'WEST VAULT BLOCK',
    }),
    makeCourseBox('vault_east', 6.8, 0.46, 5.2, 4.2, 0.92, 1.15, {
      material: 'steel',
      zoneLabel: 'EAST VAULT BLOCK',
    }),

    // TIER 3 — CHEST-HEIGHT STEP-UP SCRAMBLE BLOCKS (1.30 m in 1.10–1.45 m, below shoulders)
    makeCourseBox('chest_west', -10.8, 0.65, 1.8, 4.4, 1.30, 2.2, {
      material: 'concrete',
      zoneLabel: 'WEST CHEST STEP-UP',
    }),
    makeCourseBox('chest_east', 10.8, 0.65, 1.8, 4.4, 1.30, 2.2, {
      material: 'concrete',
      zoneLabel: 'EAST CHEST STEP-UP',
    }),

    // TIER 4 — ABOVE-SHOULDER FULL-CLIMB LEDGES (1.85 m & 1.95 m > 1.45 m)
    // Placed >= 6 m inside perimeter walls so all 4 outer wall-run lanes stay unobstructed.
    makeCourseBox('ledge_north', 0, 0.925, -8.2, 5.4, 1.85, 2.8, {
      material: 'concrete',
      zoneLabel: 'NORTH CLIMB LEDGE',
    }),
    makeCourseBox('ledge_nw', -10.8, 0.975, -6.4, 4.0, 1.95, 2.2, {
      material: 'concrete',
      zoneLabel: 'NW CLIMB LEDGE',
    }),
    makeCourseBox('ledge_ne', 10.8, 0.975, -6.4, 4.0, 1.95, 2.2, {
      material: 'concrete',
      zoneLabel: 'NE CLIMB LEDGE',
    }),

    // Two mid-room structural monoliths (5.2 m long, 4.4 m tall, runnable AND climbable)
    // supporting both horizontal wall-run chains and vertical wallRunUp -> armClimb!
    makeCourseBox('cover_wall_w', -5.8, 2.2, -1.2, 1.4, 4.4, 5.2, {
      runnable: true,
      climbable: true,
      material: 'concrete',
      mountBandY: 1.85,
    }),
    makeCourseBox('cover_wall_e', 5.8, 2.2, -1.2, 1.4, 4.4, 5.2, {
      runnable: true,
      climbable: true,
      material: 'concrete',
      mountBandY: 1.85,
    }),
  ];

  // Register walls & cover blocks in CollisionWorld (used by zombieSystem & LOS checks)
  const collisionWorld = new CollisionWorld();
  const worldRayTargets: FpsRayTarget[] = [];

  for (const b of boxes) {
    if (b.id === 'room_floor' || b.id === 'room_ceiling') continue;
    const w = b.halfExtents.x * 2;
    const d = b.halfExtents.z * 2;
    collisionWorld.addBox(b.center.x, b.center.z, w, d, 0);
    worldRayTargets.push({
      id: `room_${b.id}`,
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

  // Visual scene construction — full original texture/material detail
  const group = new THREE.Group();
  group.name = 'Demo2EnclosedRoom';
  const textures = createCourseTextures(maxAnisotropy);
  const hitMeshes: THREE.Object3D[] = [];
  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMats.push(m);
    return m;
  };

  // Floor — slightly damp cold poured archive concrete
  const floorMap = textures.concreteMap.clone();
  floorMap.repeat.set(10, 8);
  floorMap.needsUpdate = true;
  const floorRough = textures.concreteRoughness.clone();
  floorRough.repeat.set(10, 8);
  floorRough.needsUpdate = true;
  const floorNorm = textures.concreteNormal.clone();
  floorNorm.repeat.set(10, 8);
  floorNorm.needsUpdate = true;

  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x626c76,
      map: floorMap,
      roughnessMap: floorRough,
      normalMap: floorNorm,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.62,
      metalness: 0.14,
    }),
  );

  // Ceiling — dark corrugated steel archive roof
  const ceilMap = textures.steelMap.clone();
  ceilMap.repeat.set(8, 6);
  ceilMap.needsUpdate = true;
  const ceilMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x262e38,
      map: ceilMap,
      roughness: 0.72,
      metalness: 0.55,
    }),
  );

  const concreteCoverMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x79838e,
      map: textures.concreteMap,
      roughnessMap: textures.concreteRoughness,
      normalMap: textures.concreteNormal,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughness: 0.82,
      metalness: 0.08,
    }),
  );

  const steelCrateMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4b5866,
      map: textures.steelMap,
      roughnessMap: textures.steelRoughness,
      roughness: 0.52,
      metalness: 0.62,
    }),
  );

  const stripeMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.mountStripeMap,
      emissive: new THREE.Color(0x5a1612),
      emissiveIntensity: 0.32,
      roughness: 0.68,
      metalness: 0.1,
    }),
  );

  const trimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1b222b,
      roughness: 0.58,
      metalness: 0.64,
    }),
  );

  const clonedTextures: THREE.Texture[] = [floorMap, floorRough, floorNorm, ceilMap];

  for (const b of boxes) {
    const w = b.halfExtents.x * 2;
    const h = b.halfExtents.y * 2;
    const d = b.halfExtents.z * 2;
    const geo = trackGeo(new THREE.BoxGeometry(w, h, d));

    let mat: THREE.Material;
    if (b.id === 'room_floor') {
      mat = floorMat;
    } else if (b.id === 'room_ceiling') {
      mat = ceilMat;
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
          color: isBrick ? 0x877770 : 0x6f7984,
          map: baseMap,
          roughnessMap: baseRough,
          normalMap: baseNorm,
          normalScale: new THREE.Vector2(isBrick ? 1.15 : 0.9, isBrick ? 1.15 : 0.9),
          roughness: isBrick ? 0.88 : 0.78,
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
    mesh.castShadow = b.id !== 'room_floor' && b.id !== 'room_ceiling';
    mesh.name = b.id;
    group.add(mesh);
    hitMeshes.push(mesh);

    // Wall-run mount band stripe oriented cleanly on the interior face(s)
    if (b.runnable && b.mountBandY !== undefined) {
      const alongX = w > d;
      if (b.id.startsWith('wall_')) {
        // Paint only on the inward-facing side of the enclosing wall
        const stripeLen = alongX ? width - 0.6 : depth - 0.6;
        const stripeGeo = trackGeo(
          new THREE.PlaneGeometry(stripeLen, 0.34),
        );
        const stripe = new THREE.Mesh(stripeGeo, stripeMat);
        if (b.id === 'wall_north') {
          stripe.position.set(0, b.mountBandY, -halfD + 0.02);
        } else if (b.id === 'wall_south') {
          stripe.position.set(0, b.mountBandY, halfD - 0.02);
          stripe.rotation.y = Math.PI;
        } else if (b.id === 'wall_west') {
          stripe.position.set(-halfW + 0.02, b.mountBandY, 0);
          stripe.rotation.y = Math.PI * 0.5;
        } else {
          stripe.position.set(halfW - 0.02, b.mountBandY, 0);
          stripe.rotation.y = -Math.PI * 0.5;
        }
        group.add(stripe);
      } else {
        // Interior runnable monoliths: wrap stripe cleanly on both long sides
        const stripeGeo = trackGeo(new THREE.BoxGeometry(w + 0.03, 0.28, d - 0.3));
        const stripe = new THREE.Mesh(stripeGeo, stripeMat);
        stripe.position.set(b.center.x, b.mountBandY, b.center.z);
        group.add(stripe);
      }
    }

    // Industrial steel top cap on cover blocks, vault/chest blocks & above-shoulder climb ledges
    if (
      b.id.startsWith('cover_') ||
      b.id.startsWith('crate_') ||
      b.id.startsWith('ledge_') ||
      b.id.startsWith('vault_') ||
      b.id.startsWith('chest_') ||
      b.id.startsWith('step_')
    ) {
      const capGeo = trackGeo(new THREE.BoxGeometry(w + 0.06, 0.06, d + 0.06));
      const cap = new THREE.Mesh(capGeo, trimMat);
      cap.position.set(b.center.x, b.center.y + b.halfExtents.y + 0.03, b.center.z);
      cap.receiveShadow = true;
      group.add(cap);
      if (b.id.startsWith('ledge_')) {
        const lipGeo = trackGeo(new THREE.BoxGeometry(w + 0.1, 0.06, d + 0.1));
        const lipMat = trackMat(
          new THREE.MeshStandardMaterial({
            color: 0xd4a359,
            emissive: new THREE.Color(0x5c3a12),
            emissiveIntensity: 0.35,
            roughness: 0.65,
            metalness: 0.25,
          }),
        );
        const lip = new THREE.Mesh(lipGeo, lipMat);
        lip.position.set(b.center.x, b.center.y + b.halfExtents.y - 0.02, b.center.z);
        group.add(lip);
      } else if (b.id.startsWith('vault_')) {
        // Subtle cool steel-blue hood edge accent marking fast vault/slide blocks
        const lipGeo = trackGeo(new THREE.BoxGeometry(w + 0.08, 0.045, d + 0.08));
        const lipMat = trackMat(
          new THREE.MeshStandardMaterial({
            color: 0x5c7c99,
            emissive: new THREE.Color(0x162b3d),
            emissiveIntensity: 0.35,
            roughness: 0.55,
            metalness: 0.45,
          }),
        );
        const lip = new THREE.Mesh(lipGeo, lipMat);
        lip.position.set(b.center.x, b.center.y + b.halfExtents.y - 0.015, b.center.z);
        group.add(lip);
      }
    }
  }

  // Structural overhead steel roof trusses spanning Z across the 40 × 30 hall
  const trussGeo = trackGeo(new THREE.BoxGeometry(0.45, 0.42, depth));
  for (let x = -15; x <= 15; x += 6) {
    const beam = new THREE.Mesh(trussGeo, trimMat);
    beam.position.set(x, height - 0.22, 0);
    group.add(beam);
  }
  const purlinGeo = trackGeo(new THREE.BoxGeometry(width, 0.26, 0.34));
  for (const z of [-9, 0, 9]) {
    const purlin = new THREE.Mesh(purlinGeo, trimMat);
    purlin.position.set(0, height - 0.16, z);
    group.add(purlin);
  }

  // Baseboard steel kick-trim at top of wall-ceiling seam (never intrudes on wall-run height)
  const corniceNS = trackGeo(new THREE.BoxGeometry(width, 0.32, 0.28));
  for (const sign of [-1, 1]) {
    const c = new THREE.Mesh(corniceNS, trimMat);
    c.position.set(0, height - 0.16, sign * (halfD - 0.14));
    group.add(c);
  }
  const corniceEW = trackGeo(new THREE.BoxGeometry(0.28, 0.32, depth));
  for (const sign of [-1, 1]) {
    const c = new THREE.Mesh(corniceEW, trimMat);
    c.position.set(sign * (halfW - 0.14), height - 0.16, 0);
    group.add(c);
  }

  // Motivated overhead fluorescent industrial fixtures (3 × 2 grid) + local point lights
  const housingGeo = trackGeo(new THREE.BoxGeometry(3.4, 0.16, 0.56));
  const tubeGeo = trackGeo(new THREE.BoxGeometry(3.1, 0.07, 0.24));

  const steadyTubeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdbe8f5,
      emissive: new THREE.Color(0xbcd6ef),
      emissiveIntensity: 2.0,
      roughness: 0.25,
      metalness: 0.05,
    }),
  );

  // One fixture flickers subtly for wet archival horror tension
  const flickerTubeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd8e4f0,
      emissive: new THREE.Color(0x9ec0df),
      emissiveIntensity: 1.8,
      roughness: 0.25,
      metalness: 0.05,
    }),
  );

  const fixturePositions: Array<[number, number, boolean]> = [
    [-11, -7.5, false],
    [0, -7.5, false],
    [11, -7.5, true],
    [-11, 7.5, true],
    [0, 7.5, false],
    [11, 7.5, false],
  ];

  for (const [fx, fz, isFlicker] of fixturePositions) {
    const housing = new THREE.Mesh(housingGeo, trimMat);
    housing.position.set(fx, height - 0.42, fz);
    group.add(housing);

    const tube = new THREE.Mesh(tubeGeo, isFlicker ? flickerTubeMat : steadyTubeMat);
    tube.position.set(fx, height - 0.52, fz);
    group.add(tube);
  }

  // Motivated interior light pools aligned directly beneath the ceiling fixtures
  const lampA = new THREE.PointLight(0xc2daf2, 46, 36, 1.5);
  lampA.position.set(-9, height - 0.85, -4.5);
  group.add(lampA);

  const lampB = new THREE.PointLight(0xd8e4f0, 50, 38, 1.5);
  lampB.position.set(9, height - 0.85, 4.5);
  group.add(lampB);

  // Motivated overhead light under the south-center fluorescent illuminating the 6 m wave-start lane
  const lampCenter = new THREE.PointLight(0xdce8f4, 54, 32, 1.48);
  lampCenter.position.set(0, height - 0.85, 5.2);
  group.add(lampCenter);

  const lampFlicker = new THREE.PointLight(0xaac8e6, 28, 28, 1.6);
  lampFlicker.position.set(11, height - 0.85, -7.5);
  group.add(lampFlicker);

  // Subtle dark-red emergency bulkhead sconce on the north wall
  const alarmGeo = trackGeo(new THREE.BoxGeometry(0.42, 0.22, 0.16));
  const alarmMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7f1d1d,
      emissive: new THREE.Color(0xb91c1c),
      emissiveIntensity: 1.9,
      roughness: 0.35,
    }),
  );
  const alarmBox = new THREE.Mesh(alarmGeo, alarmMat);
  alarmBox.position.set(0, 6.2, -halfD + 0.08);
  group.add(alarmBox);

  const alarmLight = new THREE.PointLight(0xb91c1c, 9, 14, 1.8);
  alarmLight.position.set(0, 6.1, -halfD + 0.65);
  group.add(alarmLight);

  // Precomputed edge spawn coordinates inside the 4 walls (1.8 m clear of walls)
  const edgeSpawnPoints: Array<{ x: number; z: number }> = [];
  const edgeX = halfW - 1.8;
  const edgeZ = halfD - 1.8;
  for (let x = -16; x <= 16; x += 4) {
    edgeSpawnPoints.push({ x, z: -edgeZ });
    edgeSpawnPoints.push({ x, z: edgeZ });
  }
  for (let z = -10; z <= 10; z += 4) {
    edgeSpawnPoints.push({ x: -edgeX, z });
    edgeSpawnPoints.push({ x: edgeX, z });
  }

  const courseSpec: WallRunCourseSpec = {
    boxes,
    targets: [],
    checkpoints: [
      {
        id: 'room_start',
        label: 'АРХИВ · ЗАЛ',
        position: new THREE.Vector3(DEMO2_ROOM.spawnX, 0, DEMO2_ROOM.spawnZ),
        yawRad: DEMO2_ROOM.spawnYawRad,
      },
    ],
    spawnPosition: new THREE.Vector3(DEMO2_ROOM.spawnX, 0, DEMO2_ROOM.spawnZ),
    spawnYawRad: DEMO2_ROOM.spawnYawRad,
    fallRespawnY: -6,
  };

  const courseScene: CourseBuildResult = {
    group,
    hitMeshes,
    targetMeshes: new Map(),
    flashTargetHit: () => {},
    update: (_dt: number, elapsed: number) => {
      // Subtle organic fluorescent hum & occasional brief dip (zero allocations)
      const wave =
        Math.sin(elapsed * 23.0) * Math.sin(elapsed * 7.3) * Math.sin(elapsed * 1.7);
      const dip = wave > 0.72 ? 0.35 : 1.0;
      flickerTubeMat.emissiveIntensity = 1.75 * dip;
      lampFlicker.intensity = 26 * dip;

      const alarmPulse = 0.65 + 0.35 * Math.sin(elapsed * 2.1);
      alarmMat.emissiveIntensity = 1.4 + alarmPulse * 0.9;
      alarmLight.intensity = 6.5 + alarmPulse * 4.5;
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
  };
}
