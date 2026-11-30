import * as THREE from 'three';
import { CollisionWorld } from '../sim/collisionWorld';
import type { FpsRayTarget } from '../sim/fpsBridge';
import type { CourseBox, WallMaterialKind, WallRunCourseSpec } from './courseData';
import { createCourseTextures } from './courseTextures';
import type { CourseBuildResult } from './WallRunCourse';

// ---------------------------------------------------------------------------
// THE WAREHOUSE (СКЛАД) — Lotty's mini-game expansion (Nov 30, 2026):
// a janky dirty warehouse on the demo footprint discipline. Ground floor is
// a shooter arena: shelving rows + crate clusters as COVER (with precomputed
// cover stance points at the ends), a loading dock, a west platform course
// at the traversal tier heights, a mezzanine under a partial ROOF DECK —
// reaching the roof triggers the finale wave (director-side).
// Geometry is boxes only (traversal geometry law). No new assets.
// ---------------------------------------------------------------------------

export const WAREHOUSE = {
  width: 64, // X: -32 .. +32
  depth: 46, // Z: -23 .. +23
  wallH: 9.0,
  roofY: 9.0,
  roofDeckSouthZ: -11, // roof deck covers z <= -11 (north strip)
  spawnX: 0,
  spawnZ: 17,
  spawnYawRad: 0, // facing -Z (into the hall)
} as const;

export const WAREHOUSE_BOUNDS = {
  minX: -(WAREHOUSE.width / 2 - 1.6),
  maxX: WAREHOUSE.width / 2 - 1.6,
  minZ: -(WAREHOUSE.depth / 2 - 1.6),
  maxZ: WAREHOUSE.depth / 2 - 1.6,
  floorY: 0,
  ceilingY: 12,
} as const;

export interface WarehouseShooterSpawn {
  x: number;
  y: number;
  z: number;
  perch: boolean;
}

export interface WarehouseMapResult {
  courseSpec: WallRunCourseSpec;
  courseScene: CourseBuildResult;
  collisionWorld: CollisionWorld;
  worldRayTargets: FpsRayTarget[];
  edgeSpawnPoints: ReadonlyArray<{ x: number; z: number }>;
  shooterSpawnPoints: ReadonlyArray<WarehouseShooterSpawn>;
  finaleSpawnPoints: ReadonlyArray<WarehouseShooterSpawn>;
  coverPoints: ReadonlyArray<{ x: number; y: number; z: number }>;
  coverBoxes: ReadonlyArray<CourseBox>;
  bounds: typeof WAREHOUSE_BOUNDS;
  sampleFloorY: (x: number, curY: number, z: number) => number;
  isRoofZone: (x: number, y: number, z: number) => boolean;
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

export function buildWarehouseMap(maxAnisotropy: number): WarehouseMapResult {
  const { width, depth, wallH, roofY } = WAREHOUSE;
  const halfW = width / 2;
  const halfD = depth / 2;
  const wallT = 1.2;

  const boxes: CourseBox[] = [];
  const coverBoxes: CourseBox[] = [];
  const coverPoints: Array<{ x: number; y: number; z: number }> = [];
  const shooterSpawnPoints: WarehouseShooterSpawn[] = [];
  const finaleSpawnPoints: WarehouseShooterSpawn[] = [];

  const add = (b: CourseBox, cover = false) => {
    boxes.push(b);
    if (cover) coverBoxes.push(b);
    return b;
  };
  // Cover stance points at both ends of a box's long axis (floor level y=0
  // pieces only — the player cover system and the shooter cover AI share
  // this list).
  const addCoverEnds = (cx: number, cz: number, w: number, d: number) => {
    if (w >= d) {
      coverPoints.push({ x: cx - w / 2 - 0.55, y: 0, z: cz });
      coverPoints.push({ x: cx + w / 2 + 0.55, y: 0, z: cz });
    } else {
      coverPoints.push({ x: cx, y: 0, z: cz - d / 2 - 0.55 });
      coverPoints.push({ x: cx, y: 0, z: cz + d / 2 + 0.55 });
    }
  };

  // Floor slab (top flush at Y = 0)
  add(makeCourseBox('wh_floor', 0, -0.6, 0, width + wallT * 2, 1.2, depth + wallT * 2, {
    material: 'concrete',
    zoneLabel: 'WAREHOUSE FLOOR',
  }));

  // Perimeter walls — wall-run eligible long lanes. North + E/W rise to
  // 9.9 so their tops form the roof parapet; south stays at 9.0 (janky).
  add(makeCourseBox('wh_wall_north', 0, 9.9 / 2, -(halfD + wallT / 2), width + wallT * 2, 9.9, wallT, {
    runnable: true, material: 'brick', mountBandY: 1.85, zoneLabel: 'NORTH WALL',
  }));
  add(makeCourseBox('wh_wall_south', 0, wallH / 2, halfD + wallT / 2, width + wallT * 2, wallH, wallT, {
    runnable: true, material: 'brick', mountBandY: 1.85, zoneLabel: 'SOUTH WALL',
  }));
  add(makeCourseBox('wh_wall_west', -(halfW + wallT / 2), 9.9 / 2, 0, wallT, 9.9, depth + wallT * 2, {
    runnable: true, material: 'concrete', mountBandY: 1.85, zoneLabel: 'WEST WALL',
  }));
  add(makeCourseBox('wh_wall_east', halfW + wallT / 2, 9.9 / 2, 0, wallT, 9.9, depth + wallT * 2, {
    runnable: true, material: 'concrete', mountBandY: 1.85, zoneLabel: 'EAST WALL',
  }));

  // ROOF DECK over the north strip (x -33..24; the east strip stays open as
  // the scaffold light-well). Top at roofY = 9.0.
  add(makeCourseBox('wh_roof_deck', -4.5, roofY - 0.3, -17, 57, 0.6, 13.2, {
    material: 'steel', zoneLabel: 'ROOF DECK',
  }));
  // South parapet lip on the roof deck edge
  add(makeCourseBox('wh_roof_lip', -4.5, roofY + 0.45, -10.9, 57, 0.9, 0.3, {
    material: 'steel',
  }));
  // Roof clutter = finale cover: AC units + vent stacks on the deck
  const roofCover: Array<[number, number, number, number, number]> = [
    // cx, cz, w, h, d
    [-24, -19, 2.6, 1.12, 1.8],
    [-8, -15, 2.2, 1.45, 2.2],
    [8, -20, 3.0, 1.12, 1.6],
    [18, -14.5, 1.8, 2.2, 1.8],
    [-16, -13.5, 1.6, 1.12, 1.6],
  ];
  roofCover.forEach(([cx, cz, w, h, d], i) => {
    add(makeCourseBox(`wh_roof_prop_${i}`, cx, roofY + h / 2, cz, w, h, d, {
      material: 'steel', zoneLabel: 'ROOF UNIT',
    }));
  });
  finaleSpawnPoints.push(
    { x: -26, y: roofY, z: -20, perch: false },
    { x: -12, y: roofY, z: -21, perch: false },
    { x: 2, y: roofY, z: -13.5, perch: false },
    { x: 14, y: roofY, z: -19, perch: false },
    { x: 22, y: roofY, z: -15, perch: false },
    { x: 28.5, y: roofY, z: -18.5, perch: false },
    { x: -28, y: roofY, z: -13, perch: false },
    { x: 6, y: roofY, z: -21.5, perch: false },
  );

  // MEZZANINE under the roof deck (top 4.4), x -20..20, z -23..-13
  add(makeCourseBox('wh_mezz', 0, 4.4 - 0.25, -18, 40, 0.5, 10, {
    material: 'concrete', zoneLabel: 'MEZZANINE',
  }));
  // Mezzanine support pillars (thin, collidable)
  for (const px of [-19, -6.5, 6.5, 19]) {
    add(makeCourseBox(`wh_mezz_pillar_${px}`, px, 4.4 / 2 - 0.25, -13.6, 0.55, 3.9, 0.55, {
      material: 'steel',
    }));
  }
  // Mezzanine railing segments (0.55 step-tier) with gaps
  for (const [rx, rw] of [[-15, 9], [-3.5, 6], [7.5, 8], [17, 5]] as Array<[number, number]>) {
    add(makeCourseBox(`wh_mezz_rail_${rx}`, rx, 4.4 + 0.275, -13.15, rw, 0.55, 0.25, {
      material: 'steel',
    }));
  }
  // Office partitions on the mezzanine (cover up there)
  add(makeCourseBox('wh_mezz_office_a', -10, 4.4 + 1.3, -19, 7, 2.6, 0.3, { material: 'concrete' }), true);
  add(makeCourseBox('wh_mezz_office_b', 9, 4.4 + 1.3, -20.5, 0.3, 2.6, 5, { material: 'concrete' }), true);
  shooterSpawnPoints.push(
    { x: -16, y: 4.4, z: -18, perch: true },
    { x: 16, y: 4.4, z: -18, perch: true },
  );

  // EAST SCAFFOLD — the climb route to the roof (tier rises 1.45/2.9/5.8/9.0)
  add(makeCourseBox('wh_scaf_1', 28.5, 1.45 / 2, -5, 5, 1.45, 3.4, {
    climbable: true, material: 'steel', zoneLabel: 'SCAFFOLD 1',
  }));
  add(makeCourseBox('wh_scaf_2', 28.5, 2.9 / 2, -9.5, 5, 2.9, 3.4, {
    climbable: true, material: 'steel', zoneLabel: 'SCAFFOLD 2',
  }));
  add(makeCourseBox('wh_scaf_3', 28.5, 5.8 / 2, -14, 5, 5.8, 3.4, {
    climbable: true, material: 'steel', zoneLabel: 'SCAFFOLD 3',
  }));
  add(makeCourseBox('wh_scaf_4', 28.5, 9.0 / 2, -18.5, 6, 9.0, 5, {
    climbable: true, material: 'concrete', zoneLabel: 'SCAFFOLD TOWER',
  }));

  // WEST PLATFORM COURSE — tier heights in sequence: 0.5 / 1.1 / 1.45 / 2.6
  add(makeCourseBox('wh_course_1', -28, 0.25, 8, 5, 0.5, 4, { material: 'concrete', zoneLabel: 'STEP 0.5' }));
  add(makeCourseBox('wh_course_2', -28, 0.55, 2, 5, 1.1, 4, { material: 'steel', zoneLabel: 'VAULT 1.1' }));
  add(makeCourseBox('wh_course_3', -28, 0.725, -4, 5, 1.45, 4, { material: 'concrete', zoneLabel: 'SCRAMBLE 1.45' }));
  add(makeCourseBox('wh_course_4', -24.5, 1.3, -10, 5, 2.6, 4, {
    climbable: true, material: 'steel', zoneLabel: 'DECK 2.6',
  }));

  // LOADING DOCK (south) — 1.1 platform + 0.5 step + crates on top
  add(makeCourseBox('wh_dock', -14, 0.55, 19.5, 20, 1.1, 6, {
    material: 'concrete', zoneLabel: 'LOADING DOCK',
  }), true);
  addCoverEnds(-14, 19.5, 20, 6);
  add(makeCourseBox('wh_dock_step', -25.5, 0.25, 19.5, 3, 0.5, 6, { material: 'concrete' }));
  add(makeCourseBox('wh_dock_crate_a', -19, 1.1 + 0.55, 18.6, 1.1, 1.1, 1.1, { material: 'steel' }), true);
  add(makeCourseBox('wh_dock_crate_b', -17.8, 1.1 + 0.55, 18.6, 1.1, 1.1, 1.1, { material: 'steel' }), true);
  add(makeCourseBox('wh_dock_crate_c', -18.4, 1.1 + 1.65, 18.6, 1.1, 1.1, 1.1, { material: 'steel' }), true);
  shooterSpawnPoints.push({ x: -14, y: 1.1, z: 19.5, perch: true });

  // SHELVING ROWS — the cover field. Units 7.6 long × 1.05 deep, heights
  // cycle cover (1.12) / stack (2.6) / tall (3.8); 2.2 m aisles between.
  const rowZ = [-6, 0.5, 7];
  const heightCycle = [1.12, 2.6, 1.12, 3.8, 1.12, 2.6];
  rowZ.forEach((rz, ri) => {
    for (let k = 0; k < 6; k++) {
      const cx = -24.5 + k * 9.8;
      const h = heightCycle[(k + ri) % heightCycle.length];
      const isCover = h <= 1.5;
      add(
        makeCourseBox(`wh_shelf_${ri}_${k}`, cx, h / 2, rz, 7.6, h, 1.05, {
          material: 'steel',
          climbable: h >= 2.6,
          zoneLabel: h >= 3.8 ? 'TALL SHELF' : h >= 2.6 ? 'SHELF STACK' : 'SHELF COVER',
        }),
        isCover,
      );
      if (isCover) addCoverEnds(cx, rz, 7.6, 1.05);
      if (h >= 2.6) {
        shooterSpawnPoints.push({ x: cx, y: h, z: rz, perch: true });
      }
    }
  });

  // CRATE CLUSTERS — stacked 1.1 cubes (jumpable / climbable mini-towers)
  const crateClusters: Array<{ x: number; z: number; levels: number[] }> = [
    { x: 14, z: 12.5, levels: [3, 2, 1] },
    { x: -18, z: 13, levels: [2, 1] },
    { x: 24, z: -1.5, levels: [4, 2] },
    { x: -2, z: -11.5, levels: [2, 1] },
  ];
  crateClusters.forEach((cl, ci) => {
    cl.levels.forEach((count, li) => {
      for (let c = 0; c < count; c++) {
        const cx = cl.x + (c - (count - 1) / 2) * 1.12;
        const cz = cl.z + (li % 2 === 0 ? 0 : 0.4);
        add(
          makeCourseBox(`wh_crate_${ci}_${li}_${c}`, cx, li * 1.1 + 0.55, cz, 1.1, 1.1, 1.1, {
            material: 'steel',
            zoneLabel: 'CRATE',
          }),
          li === 0,
        );
        if (li === 0) addCoverEnds(cx, cz, 1.1, 1.1);
      }
    });
  });

  // PALLET STACKS — 0.5 step-tier platforms scattered for flow
  const pallets: Array<[number, number]> = [[-8, 16], [20, 16.5], [-26, -12], [6, -12.5], [12, 3.5]];
  pallets.forEach(([px, pz], i) => {
    add(makeCourseBox(`wh_pallet_${i}`, px, 0.25, pz, 2.4, 0.5, 2.4, {
      material: 'concrete', zoneLabel: 'PALLET STACK',
    }));
  });

  // Ground shooter spawns (edges + dock + mid)
  shooterSpawnPoints.push(
    { x: -28, y: 0, z: 18, perch: false },
    { x: 28, y: 0, z: 18, perch: false },
    { x: -28, y: 0, z: -8, perch: false },
    { x: 28, y: 0, z: 4, perch: false },
    { x: 0, y: 0, z: -9.5, perch: false },
    { x: -6, y: 0, z: 12, perch: false },
    { x: 8, y: 0, z: -3, perch: false },
    { x: -20, y: 0, z: 3, perch: false },
  );

  const edgeSpawnPoints = shooterSpawnPoints
    .filter((p) => p.y === 0)
    .map((p) => ({ x: p.x, z: p.z }));

  // Floor sampler for NPC feet: highest standable box top at (x,z) that is
  // no more than 0.6 above the caller's current Y (so agents step up small
  // rises but never teleport up walls).
  const tops: Array<{ minX: number; maxX: number; minZ: number; maxZ: number; top: number }> = [];
  for (const b of boxes) {
    if (b.id === 'wh_floor' || b.id.startsWith('wh_wall')) continue;
    tops.push({
      minX: b.center.x - b.halfExtents.x,
      maxX: b.center.x + b.halfExtents.x,
      minZ: b.center.z - b.halfExtents.z,
      maxZ: b.center.z + b.halfExtents.z,
      top: b.center.y + b.halfExtents.y,
    });
  }
  const sampleFloorY = (x: number, curY: number, z: number): number => {
    let best = 0;
    for (const t of tops) {
      if (x < t.minX || x > t.maxX || z < t.minZ || z > t.maxZ) continue;
      if (t.top <= curY + 0.6 && t.top > best) best = t.top;
    }
    return best;
  };

  const isRoofZone = (x: number, y: number, z: number): boolean =>
    y >= roofY - 0.45 && z <= WAREHOUSE.roofDeckSouthZ + 0.5 && Math.abs(x) <= halfW + 1;

  // CollisionWorld for NPC LOS / movement (mirrors demo2Room registration)
  const collisionWorld = new CollisionWorld();
  const worldRayTargets: FpsRayTarget[] = [];
  for (const b of boxes) {
    if (b.id === 'wh_floor') continue;
    const w = b.halfExtents.x * 2;
    const d = b.halfExtents.z * 2;
    collisionWorld.addBox(b.center.x, b.center.z, w, d, 0);
    worldRayTargets.push({
      id: `wh_${b.id}`,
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

  // -------------------------------------------------------------------------
  // Visual scene — dirty/janky dressing from the shared course textures,
  // tinted grimy. No new assets.
  // -------------------------------------------------------------------------
  const group = new THREE.Group();
  group.name = 'Warehouse';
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
  const dirtyTex = (
    src: THREE.Texture,
    rx: number,
    ry: number,
  ): THREE.Texture => {
    const t = src.clone();
    t.repeat.set(rx, ry);
    t.needsUpdate = true;
    clonedTextures.push(t);
    return t;
  };

  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4f463c,
      map: dirtyTex(textures.concreteMap, 14, 11),
      roughnessMap: dirtyTex(textures.concreteRoughness, 14, 11),
      normalMap: dirtyTex(textures.concreteNormal, 14, 11),
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughness: 0.96,
      metalness: 0.04,
    }),
  );
  const wallMatBrick = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x6a5138,
      map: dirtyTex(textures.brickMap, 12, 3),
      roughnessMap: dirtyTex(textures.brickRoughness, 12, 3),
      normalMap: dirtyTex(textures.brickNormal, 12, 3),
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughness: 0.94,
      metalness: 0.03,
    }),
  );
  const wallMatConcrete = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x5d564a,
      map: dirtyTex(textures.concreteMap, 12, 3),
      roughnessMap: dirtyTex(textures.concreteRoughness, 12, 3),
      normalMap: dirtyTex(textures.concreteNormal, 12, 3),
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughness: 0.92,
      metalness: 0.05,
    }),
  );
  const shelfMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x5a5c4e,
      map: dirtyTex(textures.steelMap, 3, 1),
      roughnessMap: dirtyTex(textures.steelRoughness, 3, 1),
      roughness: 0.78,
      metalness: 0.42,
    }),
  );
  const tallShelfMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4e5a66,
      map: dirtyTex(textures.steelMap, 3, 2),
      roughnessMap: dirtyTex(textures.steelRoughness, 3, 2),
      roughness: 0.7,
      metalness: 0.5,
    }),
  );
  const crateMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8a6b42,
      map: dirtyTex(textures.steelMap, 1, 1),
      roughnessMap: dirtyTex(textures.steelRoughness, 1, 1),
      roughness: 0.85,
      metalness: 0.18,
    }),
  );
  const structureMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x59544a,
      map: dirtyTex(textures.concreteMap, 4, 2),
      roughnessMap: dirtyTex(textures.concreteRoughness, 4, 2),
      roughness: 0.9,
      metalness: 0.08,
    }),
  );
  const roofMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3c4046,
      map: dirtyTex(textures.steelMap, 10, 3),
      roughnessMap: dirtyTex(textures.steelRoughness, 10, 3),
      roughness: 0.82,
      metalness: 0.45,
    }),
  );
  const trimMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x23211c, roughness: 0.8, metalness: 0.4 }),
  );

  const matFor = (b: CourseBox): THREE.Material => {
    if (b.id === 'wh_floor') return floorMat;
    if (b.id === 'wh_wall_north' || b.id === 'wh_wall_south') return wallMatBrick;
    if (b.id === 'wh_wall_west' || b.id === 'wh_wall_east') return wallMatConcrete;
    if (b.id === 'wh_roof_deck' || b.id === 'wh_roof_lip' || b.id.startsWith('wh_roof_prop')) return roofMat;
    if (b.id.startsWith('wh_crate') || b.id.startsWith('wh_dock_crate')) return crateMat;
    if (b.id.startsWith('wh_shelf')) {
      return b.halfExtents.y >= 1.9 ? tallShelfMat : shelfMat;
    }
    if (b.materialKind === 'steel') return shelfMat;
    return structureMat;
  };

  for (const b of boxes) {
    const w = b.halfExtents.x * 2;
    const h = b.halfExtents.y * 2;
    const d = b.halfExtents.z * 2;
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), matFor(b));
    mesh.position.copy(b.center);
    mesh.receiveShadow = true;
    mesh.castShadow = b.id !== 'wh_floor';
    mesh.name = b.id;
    group.add(mesh);
    hitMeshes.push(mesh);
  }

  // Oil / grime stains on the floor (visual only, wafer-thin dark slabs)
  const stainMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x17140f,
      roughness: 0.35,
      metalness: 0.1,
      transparent: true,
      opacity: 0.55,
    }),
  );
  const stainSpots: Array<[number, number, number, number]> = [
    [-10, 4, 7, 5], [16, -3, 9, 4], [2, 14, 6, 6], [-22, -14, 5, 4], [24, 10, 4, 7], [-4, -8, 5, 3],
  ];
  for (const [sx, sz, sw, sd] of stainSpots) {
    const stain = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(sw, 0.02, sd)), stainMat);
    stain.position.set(sx, 0.012, sz);
    stain.receiveShadow = true;
    group.add(stain);
  }

  // Hanging work lamps: emissive tubes + two real warm point lights, one flickers
  const lampHousingGeo = trackGeo(new THREE.BoxGeometry(2.6, 0.14, 0.5));
  const lampTubeGeo = trackGeo(new THREE.BoxGeometry(2.3, 0.06, 0.22));
  const lampMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf0dfbc,
      emissive: new THREE.Color(0xffca7a),
      emissiveIntensity: 1.9,
      roughness: 0.3,
    }),
  );
  const flickerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe8d9b8,
      emissive: new THREE.Color(0xffbe62),
      emissiveIntensity: 1.6,
      roughness: 0.3,
    }),
  );
  const lampPositions: Array<[number, number, boolean]> = [
    [-16, -2, false], [16, -2, true], [-16, 10, false], [16, 10, false], [0, -16, false],
  ];
  for (const [lx, lz, flick] of lampPositions) {
    const housing = new THREE.Mesh(lampHousingGeo, trimMat);
    housing.position.set(lx, 8.2, lz);
    group.add(housing);
    const tube = new THREE.Mesh(lampTubeGeo, flick ? flickerMat : lampMat);
    tube.position.set(lx, 8.1, lz);
    group.add(tube);
  }
  const lampA = new THREE.PointLight(0xffc98a, 60, 44, 1.6);
  lampA.position.set(-14, 7.4, 2);
  group.add(lampA);
  const lampB = new THREE.PointLight(0xffc182, 54, 42, 1.6);
  lampB.position.set(14, 7.4, 6);
  group.add(lampB);
  const lampFlicker = new THREE.PointLight(0xffbf74, 30, 30, 1.7);
  lampFlicker.position.set(16, 7.4, -2);
  group.add(lampFlicker);

  const courseSpec: WallRunCourseSpec = {
    boxes,
    targets: [],
    checkpoints: [
      {
        id: 'wh_start',
        label: 'СКЛАД',
        position: new THREE.Vector3(WAREHOUSE.spawnX, 0, WAREHOUSE.spawnZ),
        yawRad: WAREHOUSE.spawnYawRad,
      },
    ],
    spawnPosition: new THREE.Vector3(WAREHOUSE.spawnX, 0, WAREHOUSE.spawnZ),
    spawnYawRad: WAREHOUSE.spawnYawRad,
    fallRespawnY: -8,
  };

  const courseScene: CourseBuildResult = {
    group,
    hitMeshes,
    targetMeshes: new Map(),
    flashTargetHit: () => {},
    update: (_dt: number, elapsed: number) => {
      const wave = Math.sin(elapsed * 19.0) * Math.sin(elapsed * 6.1) * Math.sin(elapsed * 1.3);
      const dip = wave > 0.74 ? 0.3 : 1.0;
      flickerMat.emissiveIntensity = 1.55 * dip;
      lampFlicker.intensity = 28 * dip;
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
    shooterSpawnPoints,
    finaleSpawnPoints,
    coverPoints,
    coverBoxes,
    bounds: WAREHOUSE_BOUNDS,
    sampleFloorY,
    isRoofZone,
  };
}
