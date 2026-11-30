import * as THREE from 'three';
import { CollisionWorld } from '../sim/collisionWorld';
import type { FpsRayTarget } from '../sim/fpsBridge';
import type { CourseBox, WallMaterialKind, WallRunCourseSpec } from './courseData';
import { createCourseTextures } from './courseTextures';
import type { CourseBuildResult } from './WallRunCourse';

// ---------------------------------------------------------------------------
// THE SKYSCRAPER (БАШНЯ) — Lotty's mini-game expansion (Nov 30, 2026):
// a pure climb level. A 46.5 m tower skeleton: decks alternate S/E/N/W
// around a runnable + climbable core every 3.1 m, each deck carries an AC
// step block (1.45 scramble) toward the next ledge, scaffold stacks and a
// wall-jump shaft fill the gaps, billboard frames and a crane beam dress
// the upper third. NO enemies on the climb — reaching the SUMMIT triggers
// the finale shooter wave (director-side). Falling just costs you height.
// Boxes only. No new assets.
// ---------------------------------------------------------------------------

export const TOWER = {
  baseHalf: 22,
  summitY: 46.5,
  deckRise: 3.1,
  deckCount: 14,
  spawnX: 0,
  spawnZ: 16,
  spawnYawRad: 0, // facing -Z (toward the tower)
} as const;

export const TOWER_BOUNDS = {
  minX: -(TOWER.baseHalf - 1.6),
  maxX: TOWER.baseHalf - 1.6,
  minZ: -(TOWER.baseHalf - 1.6),
  maxZ: TOWER.baseHalf - 1.6,
  floorY: 0,
  ceilingY: 60,
} as const;

export interface TowerShooterSpawn {
  x: number;
  y: number;
  z: number;
  perch: boolean;
}

export interface SkyscraperMapResult {
  courseSpec: WallRunCourseSpec;
  courseScene: CourseBuildResult;
  collisionWorld: CollisionWorld;
  worldRayTargets: FpsRayTarget[];
  edgeSpawnPoints: ReadonlyArray<{ x: number; z: number }>;
  finaleSpawnPoints: ReadonlyArray<TowerShooterSpawn>;
  bounds: typeof TOWER_BOUNDS;
  sampleFloorY: (x: number, curY: number, z: number) => number;
  isSummitZone: (x: number, y: number, z: number) => boolean;
  summitY: number;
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

export function buildSkyscraperMap(maxAnisotropy: number): SkyscraperMapResult {
  const { baseHalf, summitY, deckRise, deckCount } = TOWER;
  const boxes: CourseBox[] = [];
  const finaleSpawnPoints: TowerShooterSpawn[] = [];
  const add = (b: CourseBox) => {
    boxes.push(b);
    return b;
  };

  // Ground slab + low perimeter planters (0.5 step tier dressing)
  add(makeCourseBox('tw_ground', 0, -0.6, 0, baseHalf * 2 + 4, 1.2, baseHalf * 2 + 4, {
    material: 'concrete', zoneLabel: 'STREET',
  }));
  for (const s of [-1, 1]) {
    add(makeCourseBox(`tw_planter_n${s}`, s * 12, 0.25, -19, 10, 0.5, 2, { material: 'concrete' }));
    add(makeCourseBox(`tw_planter_s${s}`, s * 12, 0.25, 19, 10, 0.5, 2, { material: 'concrete' }));
  }

  // Tower CORE — full-height runnable + climbable column (12 × 12 at z -4)
  add(makeCourseBox('tw_core', 0, summitY / 2, -4, 12, summitY, 12, {
    runnable: true,
    climbable: true,
    material: 'concrete',
    mountBandY: 1.85,
    zoneLabel: 'TOWER CORE',
  }));

  // Wall-jump SHAFT wall: parallel to the core's east face (gap 4.6 m),
  // spanning the mid heights so chained wall jumps gain floors.
  add(makeCourseBox('tw_shaft_wall', 10.6, 21.7, -4, 1.2, 18.6, 12, {
    runnable: true,
    climbable: true,
    material: 'brick',
    mountBandY: 13.9,
    zoneLabel: 'SHAFT WALL',
  }));

  // DECKS — alternating sides S(0) E(1) N(2) W(3), shrinking with height.
  // Each deck: slab (top = i * rise) + an AC step block (1.45) + a scaffold
  // stack on alternating decks. Deck positions hug the core faces.
  const sideOffset = 9.5; // deck center distance from tower axis (core half 6 + deck half ~3.5)
  for (let i = 1; i <= deckCount; i++) {
    const top = i * deckRise;
    const side = i % 4; // 1=E, 2=N, 3=W, 0=S
    const shrink = Math.max(0.62, 1 - i * 0.026);
    const dw = 13 * shrink;
    const dd = 8.5 * shrink;
    let cx = 0;
    let cz = -4;
    let w = dw;
    let d = dd;
    if (side === 0) {
      cz = -4 + sideOffset + 1.5; // south deck
    } else if (side === 1) {
      cx = sideOffset + 1.5; // east deck
      w = dd;
      d = dw;
    } else if (side === 2) {
      cz = -4 - sideOffset - 1.5; // north deck
    } else {
      cx = -sideOffset - 1.5; // west deck
      w = dd;
      d = dw;
    }
    add(makeCourseBox(`tw_deck_${i}`, cx, top - 0.25, cz, w, 0.5, d, {
      material: 'concrete',
      zoneLabel: `DECK ${i}`,
    }));
    // AC step block on the deck (1.45 scramble toward the next rise)
    const acX = side === 1 ? cx - 2.2 : side === 3 ? cx + 2.2 : cx + w / 2 - 1.6;
    const acZ = side === 0 ? cz - 2.2 : side === 2 ? cz + 2.2 : cz - d / 2 + 1.6;
    add(makeCourseBox(`tw_ac_${i}`, acX, top + 0.725, acZ, 1.9, 1.45, 1.9, {
      material: 'steel',
      zoneLabel: 'AC UNIT',
    }));
    // Scaffold stack on every third deck (2.6 mini-tower, climbable)
    if (i % 3 === 0) {
      const scX = side === 1 ? cx + 2.4 : side === 3 ? cx - 2.4 : cx - w / 2 + 1.8;
      const scZ = side === 0 ? cz + 2.0 : side === 2 ? cz - 2.0 : cz + d / 2 - 1.8;
      add(makeCourseBox(`tw_scaf_${i}`, scX, top + 1.3, scZ, 2.4, 2.6, 2.4, {
        climbable: true,
        material: 'steel',
        zoneLabel: 'SCAFFOLD',
      }));
    }
    // Billboard frames on the upper decks (runnable faces, skyline dressing)
    if (i >= 10) {
      const bbX = side === 1 ? cx : side === 3 ? cx : cx - w / 2 + 0.4;
      const bbZ = side === 0 ? cz + d / 2 - 0.4 : side === 2 ? cz - d / 2 + 0.4 : cz;
      const bbW = side === 1 || side === 3 ? 0.35 : 6.5;
      const bbD = side === 1 || side === 3 ? 6.5 : 0.35;
      add(makeCourseBox(`tw_billboard_${i}`, bbX, top + 1.7, bbZ, bbW, 3.4, bbD, {
        runnable: true,
        material: 'steel',
        mountBandY: top + 1.85,
        zoneLabel: 'BILLBOARD',
      }));
    }
  }

  // Crane beam at deck 8 height, reaching east off the core (traversal flavor)
  add(makeCourseBox('tw_crane_beam', 13, 8 * deckRise + 2.6, -4, 16, 0.4, 0.5, {
    material: 'steel', zoneLabel: 'CRANE BEAM',
  }));
  add(makeCourseBox('tw_crane_post', 20.4, (8 * deckRise + 2.6) / 2, -4, 0.5, 8 * deckRise + 2.6, 0.5, {
    material: 'steel',
  }));

  // SUMMIT deck (top = summitY), 20 × 16 over the core, parapet + clutter
  add(makeCourseBox('tw_summit', 0, summitY - 0.25, -4, 20, 0.5, 16, {
    material: 'concrete', zoneLabel: 'SUMMIT',
  }));
  add(makeCourseBox('tw_summit_lip_s', 0, summitY + 0.45, 3.9, 20, 0.9, 0.3, { material: 'concrete' }));
  add(makeCourseBox('tw_summit_lip_n', 0, summitY + 0.45, -11.9, 20, 0.9, 0.3, { material: 'concrete' }));
  add(makeCourseBox('tw_summit_lip_e', 9.9, summitY + 0.45, -4, 0.3, 0.9, 16, { material: 'concrete' }));
  add(makeCourseBox('tw_summit_lip_w', -9.9, summitY + 0.45, -4, 0.3, 0.9, 16, { material: 'concrete' }));
  // Summit cover clutter for the finale fight
  add(makeCourseBox('tw_summit_ac_a', -6, summitY + 0.56, -8, 2.6, 1.12, 1.8, { material: 'steel' }));
  add(makeCourseBox('tw_summit_ac_b', 5, summitY + 0.725, -1, 2.2, 1.45, 2.2, { material: 'steel' }));
  add(makeCourseBox('tw_summit_vent', 0, summitY + 1.1, -6, 1.8, 2.2, 1.8, { material: 'steel' }));
  finaleSpawnPoints.push(
    { x: -8, y: summitY, z: -10, perch: false },
    { x: 8, y: summitY, z: -10, perch: false },
    { x: -8, y: summitY, z: 2, perch: false },
    { x: 8, y: summitY, z: 2, perch: false },
    { x: 0, y: summitY, z: -11, perch: false },
    { x: -3, y: summitY, z: 3, perch: false },
    { x: 4, y: summitY, z: -5, perch: false },
  );

  const edgeSpawnPoints: Array<{ x: number; z: number }> = [
    { x: -16, z: 16 }, { x: 16, z: 16 }, { x: -16, z: -16 }, { x: 16, z: -16 },
    { x: 0, z: 19 }, { x: 0, z: -19 },
  ];

  const tops: Array<{ minX: number; maxX: number; minZ: number; maxZ: number; top: number }> = [];
  for (const b of boxes) {
    if (b.id === 'tw_ground' || b.id === 'tw_core' || b.id === 'tw_shaft_wall') continue;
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

  const isSummitZone = (_x: number, y: number, _z: number): boolean => y >= summitY - 0.9;

  const collisionWorld = new CollisionWorld();
  const worldRayTargets: FpsRayTarget[] = [];
  for (const b of boxes) {
    if (b.id === 'tw_ground') continue;
    const w = b.halfExtents.x * 2;
    const d = b.halfExtents.z * 2;
    collisionWorld.addBox(b.center.x, b.center.z, w, d, 0);
    worldRayTargets.push({
      id: `tw_${b.id}`,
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
  // Visual scene — dusk construction-site dressing from shared textures.
  // -------------------------------------------------------------------------
  const group = new THREE.Group();
  group.name = 'Skyscraper';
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
  const tex = (src: THREE.Texture, rx: number, ry: number): THREE.Texture => {
    const t = src.clone();
    t.repeat.set(rx, ry);
    t.needsUpdate = true;
    clonedTextures.push(t);
    return t;
  };

  const groundMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3e4148,
      map: tex(textures.concreteMap, 12, 12),
      roughnessMap: tex(textures.concreteRoughness, 12, 12),
      roughness: 0.95,
      metalness: 0.04,
    }),
  );
  const coreMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x707a86,
      map: tex(textures.concreteMap, 4, 14),
      roughnessMap: tex(textures.concreteRoughness, 4, 14),
      normalMap: tex(textures.concreteNormal, 4, 14),
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughness: 0.85,
      metalness: 0.07,
    }),
  );
  const deckMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x646c74,
      map: tex(textures.concreteMap, 4, 3),
      roughnessMap: tex(textures.concreteRoughness, 4, 3),
      roughness: 0.88,
      metalness: 0.08,
    }),
  );
  const steelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7a5a34,
      map: tex(textures.steelMap, 2, 1),
      roughnessMap: tex(textures.steelRoughness, 2, 1),
      roughness: 0.62,
      metalness: 0.55,
    }),
  );
  const brickMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x77604c,
      map: tex(textures.brickMap, 4, 6),
      roughnessMap: tex(textures.brickRoughness, 4, 6),
      roughness: 0.9,
      metalness: 0.04,
    }),
  );
  const edgeGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffb35c,
      emissive: new THREE.Color(0xff9a3c),
      emissiveIntensity: 1.5,
      roughness: 0.4,
    }),
  );

  const matFor = (b: CourseBox): THREE.Material => {
    if (b.id === 'tw_ground') return groundMat;
    if (b.id === 'tw_core') return coreMat;
    if (b.id === 'tw_shaft_wall') return brickMat;
    if (b.materialKind === 'steel') return steelMat;
    return deckMat;
  };

  for (const b of boxes) {
    const w = b.halfExtents.x * 2;
    const h = b.halfExtents.y * 2;
    const d = b.halfExtents.z * 2;
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), matFor(b));
    mesh.position.copy(b.center);
    mesh.receiveShadow = true;
    mesh.castShadow = b.id !== 'tw_ground';
    mesh.name = b.id;
    group.add(mesh);
    hitMeshes.push(mesh);

    // Warm edge strip on deck lips — night climb readability
    if (b.id.startsWith('tw_deck_') || b.id === 'tw_summit') {
      const strip = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(w * 0.96, 0.05, 0.18)),
        edgeGlowMat,
      );
      strip.position.set(b.center.x, b.center.y + b.halfExtents.y + 0.01, b.center.z + d / 2 - 0.12);
      group.add(strip);
    }
  }

  // Summit beacon — pulsing red aviation light
  const beaconMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xff2a22,
      emissive: new THREE.Color(0xe01208),
      emissiveIntensity: 2.2,
      roughness: 0.3,
    }),
  );
  const beacon = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.34, 0.34, 0.34)), beaconMat);
  beacon.position.set(0, summitY + 2.6, -6);
  group.add(beacon);
  const beaconLight = new THREE.PointLight(0xff2a1a, 26, 30, 1.7);
  beaconLight.position.set(0, summitY + 2.6, -6);
  group.add(beaconLight);
  const beaconPole = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.09, 0.5, 0.09)),
    steelMat,
  );
  beaconPole.position.set(0, summitY + 2.3, -6);
  group.add(beaconPole);

  const courseSpec: WallRunCourseSpec = {
    boxes,
    targets: [],
    checkpoints: [
      {
        id: 'tw_start',
        label: 'БАШНЯ',
        position: new THREE.Vector3(TOWER.spawnX, 0, TOWER.spawnZ),
        yawRad: TOWER.spawnYawRad,
      },
    ],
    spawnPosition: new THREE.Vector3(TOWER.spawnX, 0, TOWER.spawnZ),
    spawnYawRad: TOWER.spawnYawRad,
    fallRespawnY: -12,
  };

  const courseScene: CourseBuildResult = {
    group,
    hitMeshes,
    targetMeshes: new Map(),
    flashTargetHit: () => {},
    update: (_dt: number, elapsed: number) => {
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 2.4);
      beaconMat.emissiveIntensity = 0.7 + pulse * 2.1;
      beaconLight.intensity = 8 + pulse * 22;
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
    finaleSpawnPoints,
    bounds: TOWER_BOUNDS,
    sampleFloorY,
    isSummitZone,
    summitY,
  };
}
