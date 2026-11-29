// Multi-level destroyable, driftable, and hijackable vehicles for ?demo=2.
// Enforces:
//   - Collision + Tumble Proportionality Law & Zero Hopping (player car most stable)
//   - Easier stylistic turn-in drifting while preserving corner momentum
//   - Multi-height driving (Street Y=0, Spiral Road Y=0..9.6m, Underground Y=-5.2m)
//   - Speed-gated Car Usurp (<= 4.5 m/s), Break-In jimmy, Civilian Traffic AI
//   - Rival Bratva Snatch Van (Slow Stalk vs Fast Come) + First-Person Struggle + Blast Cover Law

import * as THREE from 'three';
import type { CityscapeSurfaceSample, CityscapeTrafficLane, CityscapeVehicleSlot } from '../lab/cityscapeMap';
import type { VehicleSpawnSlot } from '../lab/vehicleStreetMap';
import { arenaAudio } from './arenaAudio';
import type { CollisionWorld } from './collisionWorld';
import type { FpsRayTarget } from './fpsBridge';
import type { TextureLibrary } from './textures';
import {
  buildSharedVehicleGeometries,
  buildTrafficVehicleMesh,
  createTrafficTailHaloMat,
} from './trafficSystem';
import { createRiggedHuman, type HumanRig } from './humanCharacter';
import { applyBehaviorPose } from './behaviorPoseLayers';
import { subtitleBus } from './subtitles';

export type AnyVehicleSlot = VehicleSpawnSlot | CityscapeVehicleSlot;

export interface ArenaVehicleEntry {
  id: number;
  key: string;
  archetype: VehicleSpawnSlot['archetype'];
  kind: 'parked' | 'enemy' | 'civilian' | 'snatch_van';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitchRad: number;
  rollRad: number;
  rollVel: number;
  speedMps: number;
  steerAngle: number;
  driftSlip01: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  occupiedByEnemy: boolean;
  hasCivilianDriver: boolean;
  brokenIn: boolean;
  playerDriving: boolean;
  halfW: number;
  halfL: number;
  radius: number;
  patrolLaneId?: string;
  patrolWpIdx: number;
  panicTimer: number;
  stunCooldown: number;
  trunkCash: number;
  trunkUnits: number;
  driverDoorOpen01: number;
  driverDoorTarget01: number;
  trunkOpen01: number;
  trunkTarget01: number;
  group: THREE.Group;
  driverDoorPivot: THREE.Group;
  trunkLidPivot: THREE.Group;
  trunkParcelMesh: THREE.Mesh;
  vanSideDoorPivot: THREE.Group | null;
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
  action: 'usurp' | 'break_in' | 'enter' | 'trunk' | 'trunk_store_product' | 'trunk_take_product';
  occupiedByEnemy: boolean;
  isCivilian: boolean;
  label: string;
}

export interface SnatchVanStatus {
  active: boolean;
  mode: 'idle' | 'stalk' | 'fast_come' | 'parking' | 'struggle' | 'throwing' | 'aborting';
  distanceM: number;
  struggleActive: boolean;
  struggleProgress01: number;
  struggleTimeLeftSec: number;
  struggleMaxSec: number;
  throwProgress01: number;
  vanX: number;
  vanY: number;
  vanZ: number;
}

export interface ArenaVehicleUpdateCtx {
  dt: number;
  elapsed: number;
  steerInput: number;
  throttleInput: number;
  handbrake: boolean;
  playerPos?: THREE.Vector3;
  playerInInterior?: boolean;
  snatchHeat01?: number;
  allowSnatchVan?: boolean;
  getSurface?: (x: number, curY: number, z: number, out?: CityscapeSurfaceSample) => CityscapeSurfaceSample;
  trafficLanes?: readonly CityscapeTrafficLane[];
  vanSpawnPoints?: ReadonlyArray<{ x: number; y: number; z: number; yaw: number; underground?: boolean }>;
  onRamTarget?: (agentId: string, damage: number, hitPoint: THREE.Vector3) => void;
  getRamCandidates?: () => ReadonlyArray<{ id: string; x: number; y: number; z: number }>;
  onPlayerEjectedFromExplosion?: (damage: number) => void;
  onBlastShockwave?: (bx: number, by: number, bz: number, killRadius: number, heavyRadius: number) => void;
  onSnatchEscaped?: () => void;
  onSnatchCaptured?: () => void;
  onVehicleImpact?: (impactMps: number, isPlayerCar: boolean) => void;
}

export interface ArenaVehiclesHandles {
  root: THREE.Group;
  vehicles: ArenaVehicleEntry[];
  getRayTargets: (origin: THREE.Vector3, radiusM: number) => FpsRayTarget[];
  getActiveVehicleBounds: () => { id: string; bounds: THREE.Box3 } | null;
  getAllVehicleRayBoxes: () => ReadonlyArray<{ id: string; bounds: THREE.Box3; intact: boolean }>;
  applyDamage: (
    carKey: string,
    damage: number,
    hitPoint?: THREE.Vector3,
    onDriverKilled?: (x: number, y: number, z: number) => void,
  ) => boolean;
  findNearbyInteractable: (
    px: number,
    py: number,
    pz: number,
    carryingProduct?: boolean,
  ) => NearbyVehiclePrompt | null;
  markBrokenIn: (carKey: string) => void;
  clearEnemyOccupant: (
    carKey: string,
  ) => { x: number; y: number; z: number; yaw: number; isCivilian: boolean } | null;
  setDriverDoorOpen: (carKey: string, open01: number) => void;
  setTrunkOpen: (carKey: string, open01: number) => void;
  enterVehicle: (carKey: string) => boolean;
  exitVehicle: () => { x: number; y: number; z: number; yaw: number } | null;
  getActiveVehicle: () => ArenaVehicleEntry | null;
  getSnatchVanStatus: () => SnatchVanStatus;
  getCaptureThrowCameraOffset: (out: {
    posX: number;
    posY: number;
    posZ: number;
    pitch: number;
    roll: number;
  }) => boolean;
  damageSnatchStruggle: (damage: number) => void;
  triggerSnatchCycle: (mode: 'stalk' | 'fast_come') => boolean;
  notifyGunfire: (x: number, y: number, z: number) => void;
  storeTrunkCash: (carKey: string, amount: number) => boolean;
  takeTrunkCash: (carKey: string) => number;
  storeTrunkProduct: (carKey: string, units: number) => boolean;
  takeTrunkProduct: (carKey: string) => number;
  getTrunkProduct: (carKey: string) => number;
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
    for (let i = 0; i < 180; i++) ctx.fillRect((i * 37) % 128, (i * 53) % 128, 3, 2);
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
      for (let x = y % 8 === 0 ? 0 : 2; x < 64; x += 4) ctx.fillRect(x, y, 2, 2);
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
  slots: readonly AnyVehicleSlot[],
  collisionWorld: CollisionWorld,
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number },
): ArenaVehiclesHandles {
  const root = new THREE.Group();
  root.name = 'ArenaVehicles';

  const sharedGeo = buildSharedVehicleGeometries();
  const tailHaloMat = createTrafficTailHaloMat();
  const texBundle = createLightweightVehicleTextures();

  const driverBodyGeo = new THREE.BoxGeometry(0.36, 0.44, 0.24);
  const driverHeadGeo = new THREE.BoxGeometry(0.18, 0.20, 0.19);
  const driverBodyMat = new THREE.MeshStandardMaterial({ color: 0x1d232b, roughness: 0.78 });
  const driverSkinMat = new THREE.MeshStandardMaterial({ color: 0x6b5c52, roughness: 0.72 });

  const headSpot = new THREE.SpotLight(0xeef6ff, 0, 42, 0.62, 0.48, 1.35);
  const headTarget = new THREE.Object3D();
  root.add(headSpot);
  root.add(headTarget);
  headSpot.target = headTarget;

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
      chosen.maxLife =
        kind === 'spark'
          ? 0.25 + Math.random() * 0.2
          : kind === 'fire'
            ? 0.35 + Math.random() * 0.25
            : 0.85 + Math.random() * 0.55;
      chosen.growRate = kind === 'spark' ? -0.4 : kind === 'smoke' ? 2.0 : 1.1;
      chosen.mesh.position.set(
        wx + (Math.random() - 0.5) * 0.45,
        wy + Math.random() * 0.25,
        wz + (Math.random() - 0.5) * 0.45,
      );
      chosen.vx = (Math.random() - 0.5) * speed;
      chosen.vy = (kind === 'spark' ? 1.8 : 1.3) + Math.random() * speed * 0.6;
      chosen.vz = (Math.random() - 0.5) * speed;
      chosen.mesh.scale.setScalar(kind === 'spark' ? 0.9 : 0.65);
      chosen.mesh.visible = true;
    }
  }

  const vehicles: ArenaVehicleEntry[] = [];
  const vehiclesByKey = new Map<string, ArenaVehicleEntry>();
  const rayTargetsOut: FpsRayTarget[] = [];
  const hullCacheOut: Array<{ id: string; bounds: THREE.Box3; intact: boolean }> = [];
  const _ramHitPt = new THREE.Vector3();
  const _surfSample: CityscapeSurfaceSample = {
    floorY: 0,
    pitchRad: 0,
    yawRad: 0,
    onSpiral: false,
    onTunnelRamp: false,
    inUnderground: false,
  };

  function updateVehicleBounds(v: ArenaVehicleEntry) {
    const c = Math.abs(Math.cos(v.yaw));
    const s = Math.abs(Math.sin(v.yaw));
    const ex = v.halfW * c + v.halfL * s;
    const ez = v.halfW * s + v.halfL * c;
    v.rayBox.min.set(v.x - ex, v.y + 0.05, v.z - ez);
    v.rayBox.max.set(v.x + ex, v.y + 1.76, v.z + ez);
  }

  const doorPanelMat = new THREE.MeshStandardMaterial({ color: 0x1e2530, roughness: 0.45, metalness: 0.45 });
  const parcelMat = new THREE.MeshStandardMaterial({ color: 0xd9d2c5, roughness: 0.88 });
  const doorGeo = new THREE.BoxGeometry(0.06, 0.56, 0.92);
  const trunkLidGeo = new THREE.BoxGeometry(1.42, 0.08, 0.72);
  const parcelGeo = new THREE.BoxGeometry(0.46, 0.24, 0.34);
  const vanDoorGeo = new THREE.BoxGeometry(0.08, 1.24, 1.08);

  const vanCrew: HumanRig[] = [];
  let vanDoorOpen01 = 0;
  let vanThrowTimer = 0;
  const VAN_THROW_SEC = 1.05;

  let snatchVan: ArenaVehicleEntry | null = null;
  let vanState: SnatchVanStatus['mode'] = 'idle';
  let vanSpawnCooldown = 14.0;
  let vanWindowTimer = 0;
  let vanStruggleDmg = 0;
  let vanStruggleDmgReq = 120;
  let vanStruggleTimer = 0;
  let vanStruggleMaxSec = 3.2;
  let vanWasFastCome = false;
  let vanAbortTimer = 0;
  let vanDoorPlayed = false;

  slots.forEach((slot, idx) => {
    const id = idx + 1;
    const key = `car_${id}`;
    const cSlot = slot as Partial<CityscapeVehicleSlot>;
    const kind = cSlot.kind ?? (slot.occupied ? 'enemy' : 'parked');
    const y0 = cSlot.y ?? 0;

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
    built.group.position.set(slot.x, y0 + 0.095, slot.z);
    built.group.rotation.set(0, slot.yaw, 0);

    // Articulated driver door pivot at front-left A-pillar (-halfW)
    const driverDoorPivot = new THREE.Group();
    driverDoorPivot.position.set(-built.halfW - 0.01, 0.62, 0.52);
    const driverDoorMesh = new THREE.Mesh(doorGeo, doorPanelMat);
    driverDoorMesh.position.set(0, 0, -0.46);
    driverDoorPivot.add(driverDoorMesh);
    built.group.add(driverDoorPivot);

    // Articulated rear trunk lid + visible wrapped parcel brick inside trunk
    const trunkLidPivot = new THREE.Group();
    trunkLidPivot.position.set(0, 0.86, -built.halfL * 0.60);
    const trunkLidMesh = new THREE.Mesh(trunkLidGeo, doorPanelMat);
    trunkLidMesh.position.set(0, 0, -0.34);
    trunkLidPivot.add(trunkLidMesh);
    built.group.add(trunkLidPivot);

    const trunkParcelMesh = new THREE.Mesh(parcelGeo, parcelMat);
    trunkParcelMesh.position.set(0, 0.56, -built.halfL * 0.78);
    trunkParcelMesh.visible = false;
    built.group.add(trunkParcelMesh);

    let vanSideDoorPivot: THREE.Group | null = null;
    if (kind === 'snatch_van') {
      vanSideDoorPivot = new THREE.Group();
      vanSideDoorPivot.position.set(-built.halfW - 0.03, 1.04, 0.15);
      const vDoorMesh = new THREE.Mesh(vanDoorGeo, doorPanelMat);
      vanSideDoorPivot.add(vDoorMesh);
      built.group.add(vanSideDoorPivot);

      for (let c = 0; c < 2; c++) {
        const crewRig = createRiggedHuman(91 + c, texBundle.lib, 'gang_2059', 'none');
        crewRig.root.visible = false;
        root.add(crewRig.root);
        vanCrew.push(crewRig);
      }
    }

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

    const maxHp =
      kind === 'snatch_van'
        ? 340
        : slot.archetype === 'van' || slot.archetype === 'pickup'
          ? 240
          : 190;
    const rayBox = new THREE.Box3();
    const entry: ArenaVehicleEntry = {
      id,
      key,
      archetype: slot.archetype,
      kind,
      x: slot.x,
      y: y0,
      z: slot.z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: slot.yaw,
      pitchRad: 0,
      rollRad: 0,
      rollVel: 0,
      speedMps: 0,
      steerAngle: 0,
      driftSlip01: 0,
      hp: maxHp,
      maxHp,
      destroyed: false,
      occupiedByEnemy: kind === 'enemy' || kind === 'snatch_van',
      hasCivilianDriver: kind === 'civilian',
      brokenIn: kind !== 'parked',
      playerDriving: false,
      halfW: built.halfW,
      halfL: built.halfL,
      radius: Math.max(built.halfW, built.halfL) * 0.72,
      patrolLaneId: cSlot.patrolLaneId,
      patrolWpIdx: idx % 4,
      panicTimer: 0,
      stunCooldown: 0,
      trunkCash: 0,
      trunkUnits: 0,
      driverDoorOpen01: 0,
      driverDoorTarget01: 0,
      trunkOpen01: 0,
      trunkTarget01: 0,
      group: built.group,
      driverDoorPivot,
      trunkLidPivot,
      trunkParcelMesh,
      vanSideDoorPivot,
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
    hullCacheOut.push({ id: key, bounds: rayBox, intact: true });
    if (kind === 'snatch_van') {
      snatchVan = entry;
      entry.group.visible = false;
    }
  });

  /** Apply proportional collision impact & zero-hopping response curve. */
  const applyProportionalImpact = (
    v: ArenaVehicleEntry,
    impactMps: number,
    pushNx: number,
    pushNz: number,
    isBlast = false,
  ) => {
    // Player car is the most stable on the street: strong self-righting & resists tumbling
    const sideSign = (Math.cos(v.yaw) * pushNx - Math.sin(v.yaw) * pushNz) >= 0 ? 1 : -1;

    if (v.playerDriving) {
      if (impactMps < 10.0) {
        // Scrape & shove only: zero lift, zero tumble
        v.vx += pushNx * impactMps * 0.16;
        v.vz += pushNz * impactMps * 0.16;
        v.rollVel += sideSign * impactMps * 0.08;
      } else if (impactMps < 20.0 && !isBlast) {
        // Hard hit: fishtail & firm suspension lean, zero airtime
        v.vx += pushNx * impactMps * 0.28;
        v.vz += pushNz * impactMps * 0.28;
        v.rollVel += sideSign * impactMps * 0.16;
      } else {
        // Severe / extreme impact ONLY: earned air & roll!
        v.vx += pushNx * impactMps * 0.42;
        v.vz += pushNz * impactMps * 0.42;
        v.vy = Math.max(v.vy, Math.min(7.5, (impactMps - 17.5) * 0.36));
        v.rollVel += sideSign * Math.min(8.0, (impactMps - 18.0) * 0.45);
      }
      return;
    }

    // Non-player vehicles: proportional energy tiers, ZERO hopping on ordinary collisions
    if (impactMps < 7.0 && !isBlast) {
      // Tier 1: Parking speed -> scrape & shove
      v.vx += pushNx * impactMps * 0.24;
      v.vz += pushNz * impactMps * 0.24;
      v.rollVel += sideSign * impactMps * 0.09;
    } else if (impactMps < 13.0 && !isBlast) {
      // Tier 2: Mid hit -> slide & fishtail
      v.vx += pushNx * impactMps * 0.44;
      v.vz += pushNz * impactMps * 0.44;
      v.yaw += sideSign * 0.14;
      v.rollVel += sideSign * impactMps * 0.2;
    } else if (impactMps < 20.0 && !isBlast) {
      // Tier 3: Hard hit -> possible roll, tiny lift only at top end
      v.vx += pushNx * impactMps * 0.58;
      v.vz += pushNz * impactMps * 0.58;
      v.yaw += sideSign * 0.28;
      v.rollVel += sideSign * Math.min(7.2, (impactMps - 9.0) * 0.42);
      if (impactMps > 17.0) v.vy = Math.max(v.vy, (impactMps - 17.0) * 0.35);
    } else {
      // Tier 4: Extreme / explosion -> earned cartwheel & airtime
      const e = Math.max(impactMps, isBlast ? 24 : 20);
      v.vx += pushNx * e * 0.65;
      v.vz += pushNz * e * 0.65;
      v.vy = Math.max(v.vy, Math.min(9.0, (e - 15.0) * 0.48));
      v.rollVel += sideSign * Math.min(11.0, (e - 12.0) * 0.52);
    }
  };

  const getRayTargets = (origin: THREE.Vector3, radiusM: number): FpsRayTarget[] => {
    rayTargetsOut.length = 0;
    const r2 = radiusM * radiusM;
    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      if (v.playerDriving || !v.group.visible) continue;
      const dx = v.x - origin.x;
      const dy = v.y - origin.y;
      const dz = v.z - origin.z;
      const rLim = Math.sqrt(r2) + v.radius;
      if (dx * dx + dy * dy + dz * dz > rLim * rLim) continue;
      rayTargetsOut.push(v.rayTarget);
    }
    return rayTargetsOut;
  };

  const getAllVehicleRayBoxes = () => {
    for (let i = 0; i < vehicles.length; i++) {
      hullCacheOut[i].intact = !vehicles[i].destroyed && vehicles[i].group.visible;
    }
    return hullCacheOut;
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

  let latestBlastCtx: ArenaVehicleUpdateCtx | null = null;

  const destroyVehicle = (
    v: ArenaVehicleEntry,
    onDriverKilled?: (x: number, y: number, z: number) => void,
  ) => {
    if (v.destroyed) return;
    v.destroyed = true;
    v.hp = 0;
    v.speedMps = 0;
    v.vx = 0;
    v.vz = 0;
    if ((v.occupiedByEnemy || v.hasCivilianDriver) && v.driverGroup) {
      v.occupiedByEnemy = false;
      v.hasCivilianDriver = false;
      v.driverGroup.visible = false;
      onDriverKilled?.(v.x, v.y, v.z);
    }
    arenaAudio.play('car_explode');
    emitFx('fire', v.x, v.y + 1.0, v.z, 16, 8.5);
    emitFx('smoke', v.x, v.y + 1.2, v.z, 14, 4.6);
    emitFx('spark', v.x, v.y + 1.0, v.z, 16, 10.0);

    // Extreme blast shockwave (kills within 7.5m, heavy damage 7.5..15m, obstructed by cover!)
    if (v.kind === 'snatch_van') {
      vanState = 'idle';
      vanSpawnCooldown = 36.0;
      arenaAudio.updateVanProximityAudio(false, 99, false);
      latestBlastCtx?.onBlastShockwave?.(v.x, v.y + 0.9, v.z, 7.5, 15.0);
    } else {
      latestBlastCtx?.onBlastShockwave?.(v.x, v.y + 0.9, v.z, 5.5, 11.5);
    }

    // Proportional blast kick to adjacent cars
    for (let i = 0; i < vehicles.length; i++) {
      const o = vehicles[i];
      if (o === v || !o.group.visible) continue;
      const dx = o.x - v.x;
      const dz = o.z - v.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 12.0 && Math.abs(o.y - v.y) < 3.5) {
        const nx = dist > 0.1 ? dx / dist : 1;
        const nz = dist > 0.1 ? dz / dist : 0;
        applyProportionalImpact(o, 22.0 * (1 - dist / 14.0), nx, nz, true);
      }
    }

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
    onDriverKilled?: (x: number, y: number, z: number) => void,
  ): boolean => {
    const v = vehiclesByKey.get(carKey);
    if (!v || !v.group.visible) return false;
    const sx = hitPoint ? hitPoint.x : v.x;
    const sy = hitPoint ? hitPoint.y : v.y + 0.9;
    const sz = hitPoint ? hitPoint.z : v.z;
    emitFx('spark', sx, sy, sz, 5, 5.2);
    arenaAudio.play('metal_spark');

    if (v.destroyed) return true;
    v.hp = Math.max(0, v.hp - damage);

    if (v.kind === 'snatch_van') {
      if (vanState === 'struggle') {
        vanStruggleDmg += damage;
      } else if (v.hp > 0 && v.hp < v.maxHp * 0.58 && (vanState === 'stalk' || vanState === 'fast_come')) {
        // Moderate damage forces the Snatch Van to abort & peel off!
        vanState = 'aborting';
        vanAbortTimer = 5.5;
      }
    } else if (v.hasCivilianDriver) {
      v.panicTimer = 8.0;
    }

    if (v.hp <= 0) {
      destroyVehicle(v, onDriverKilled);
    }
    return true;
  };

  const findNearbyInteractable = (
    px: number,
    py: number,
    pz: number,
    carryingProduct = false,
  ): NearbyVehiclePrompt | null => {
    let best: ArenaVehicleEntry | null = null;
    let bestD2 = 3.9 * 3.9;
    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      if (v.destroyed || v.playerDriving || !v.group.visible) continue;
      if (v.kind === 'snatch_van') continue;
      if (Math.abs(v.y - py) > 2.3) continue;
      const dx = v.x - px;
      const dz = v.z - pz;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = v;
      }
    }
    if (!best) return null;

    // Rear bumper check for physical trunk store / take
    const rearX = best.x - Math.sin(best.yaw) * best.halfL;
    const rearZ = best.z - Math.cos(best.yaw) * best.halfL;
    const nearRear = Math.hypot(px - rearX, pz - rearZ) < 2.25;

    const hasDriver = best.occupiedByEnemy || best.hasCivilianDriver;
    if (hasDriver) {
      // Speed gate: ANY character (civilian OR enemy) usable when stopped or slow (<= 4.5 m/s)
      if (Math.abs(best.speedMps) > 4.5) return null;
      return {
        carKey: best.key,
        action: 'usurp',
        occupiedByEnemy: best.occupiedByEnemy,
        isCivilian: best.hasCivilianDriver,
        label: '[Y] ВЫТАЩИТЬ ВОДИТЕЛЯ',
      };
    }

    if (nearRear && carryingProduct && best.trunkUnits === 0) {
      return {
        carKey: best.key,
        action: 'trunk_store_product',
        occupiedByEnemy: false,
        isCivilian: false,
        label: '[X / E] ПОЛОЖИТЬ ТОВАР В БАГАЖНИК',
      };
    }

    if (nearRear && !carryingProduct && best.trunkUnits > 0) {
      return {
        carKey: best.key,
        action: 'trunk_take_product',
        occupiedByEnemy: false,
        isCivilian: false,
        label: '[X / E] ДОСТАТЬ ТОВАР ИЗ БАГАЖНИКА',
      };
    }

    if (!best.brokenIn) {
      return {
        carKey: best.key,
        action: 'break_in',
        occupiedByEnemy: false,
        isCivilian: false,
        label: '[Y] ВЗЛОМАТЬ ЗАМОК',
      };
    }

    return {
      carKey: best.key,
      action: 'enter',
      occupiedByEnemy: false,
      isCivilian: false,
      label: '[Y] СЕСТЬ ЗА РУЛЬ',
    };
  };

  const markBrokenIn = (carKey: string) => {
    const v = vehiclesByKey.get(carKey);
    if (!v) return;
    v.brokenIn = true;
  };

  const setDriverDoorOpen = (carKey: string, open01: number) => {
    const v = vehiclesByKey.get(carKey);
    if (v) v.driverDoorTarget01 = THREE.MathUtils.clamp(open01, 0, 1);
  };

  const setTrunkOpen = (carKey: string, open01: number) => {
    const v = vehiclesByKey.get(carKey);
    if (v) v.trunkTarget01 = THREE.MathUtils.clamp(open01, 0, 1);
  };

  const clearEnemyOccupant = (
    carKey: string,
  ): { x: number; y: number; z: number; yaw: number; isCivilian: boolean } | null => {
    const v = vehiclesByKey.get(carKey);
    if (!v || (!v.occupiedByEnemy && !v.hasCivilianDriver)) return null;
    const isCivilian = v.hasCivilianDriver;
    v.occupiedByEnemy = false;
    v.hasCivilianDriver = false;
    v.brokenIn = true;
    v.speedMps = 0;
    v.vx = 0;
    v.vz = 0;
    v.driverDoorTarget01 = 1;
    if (v.driverGroup) v.driverGroup.visible = false;

    const leftX = -Math.cos(v.yaw);
    const leftZ = Math.sin(v.yaw);
    const col = collisionWorld.resolveCircleAtY(
      v.x + leftX * (v.halfW + 1.15),
      v.y,
      v.z + leftZ * (v.halfW + 1.15),
      0.45,
    );
    return {
      x: THREE.MathUtils.clamp(col.x, bounds.minX, bounds.maxX),
      y: v.y,
      z: THREE.MathUtils.clamp(col.z, bounds.minZ, bounds.maxZ),
      yaw: v.yaw + Math.PI * 0.5,
      isCivilian,
    };
  };

  const enterVehicle = (carKey: string): boolean => {
    const v = vehiclesByKey.get(carKey);
    if (!v || v.destroyed || v.occupiedByEnemy || v.hasCivilianDriver) return false;
    v.brokenIn = true;
    v.playerDriving = true;
    v.driverDoorTarget01 = 0;
    v.trunkTarget01 = 0;
    v.headMat.emissiveIntensity = 2.2;
    v.brakeMat.emissiveIntensity = 1.4;
    arenaAudio.play('door_slam');
    return true;
  };

  const exitVehicle = (): { x: number; y: number; z: number; yaw: number } | null => {
    const v = getActiveVehicle();
    if (!v) return null;
    v.playerDriving = false;
    v.driverDoorTarget01 = 0.8;
    v.headMat.emissiveIntensity = 0.05;
    v.brakeMat.emissiveIntensity = 0.1;
    headSpot.intensity = 0;
    arenaAudio.updateEngine(false, 0, 0);
    arenaAudio.play('door_slam');

    const leftX = -Math.cos(v.yaw);
    const leftZ = Math.sin(v.yaw);
    const candX = THREE.MathUtils.clamp(v.x + leftX * (v.halfW + 1.0), bounds.minX, bounds.maxX);
    const candZ = THREE.MathUtils.clamp(v.z + leftZ * (v.halfW + 1.0), bounds.minZ, bounds.maxZ);
    const col = collisionWorld.resolveCircleAtY(candX, v.y, candZ, 0.44);
    return { x: col.x, y: v.y, z: col.z, yaw: v.yaw };
  };

  const storeTrunkCash = (carKey: string, amount: number): boolean => {
    const v = vehiclesByKey.get(carKey);
    if (!v || v.destroyed || amount <= 0) return false;
    v.trunkCash += amount;
    v.trunkTarget01 = 1;
    return true;
  };

  const takeTrunkCash = (carKey: string): number => {
    const v = vehiclesByKey.get(carKey);
    if (!v) return 0;
    const amt = v.trunkCash;
    v.trunkCash = 0;
    v.trunkTarget01 = 1;
    return amt;
  };

  const storeTrunkProduct = (carKey: string, units: number): boolean => {
    const v = vehiclesByKey.get(carKey);
    if (!v || v.destroyed || units <= 0) return false;
    v.trunkUnits += units;
    v.trunkParcelMesh.visible = v.trunkUnits > 0;
    v.trunkTarget01 = 1;
    return true;
  };

  const takeTrunkProduct = (carKey: string): number => {
    const v = vehiclesByKey.get(carKey);
    if (!v) return 0;
    const u = v.trunkUnits;
    v.trunkUnits = 0;
    v.trunkParcelMesh.visible = false;
    v.trunkTarget01 = 1;
    return u;
  };

  const getTrunkProduct = (carKey: string): number => {
    return vehiclesByKey.get(carKey)?.trunkUnits ?? 0;
  };

  const notifyGunfire = (x: number, y: number, z: number) => {
    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      if (!v.hasCivilianDriver || v.destroyed) continue;
      if (Math.abs(v.y - y) < 3.5 && (v.x - x) ** 2 + (v.z - z) ** 2 < 24 * 24) {
        v.panicTimer = 7.0;
      }
    }
  };

  const triggerSnatchCycle = (mode: 'stalk' | 'fast_come'): boolean => {
    if (!snatchVan || snatchVan.destroyed) return false;
    snatchVan.group.visible = true;
    snatchVan.hp = snatchVan.maxHp;
    snatchVan.rollRad = 0;
    snatchVan.rollVel = 0;
    vanWasFastCome = mode === 'fast_come';
    vanState = mode;
    vanWindowTimer = mode === 'fast_come' ? 0.55 : 1.75;
    vanDoorPlayed = false;
    vanDoorOpen01 = 0;
    vanThrowTimer = 0;
    return true;
  };

  const damageSnatchStruggle = (damage: number) => {
    if (vanState !== 'struggle') return;
    vanStruggleDmg += Math.max(0, damage);
  };

  const getSnatchVanStatus = (): SnatchVanStatus => {
    const active = Boolean(snatchVan && snatchVan.group.visible && !snatchVan.destroyed && vanState !== 'idle');
    const dist =
      snatchVan && latestBlastCtx?.playerPos
        ? Math.hypot(
            snatchVan.x - latestBlastCtx.playerPos.x,
            snatchVan.y - latestBlastCtx.playerPos.y,
            snatchVan.z - latestBlastCtx.playerPos.z,
          )
        : 999;
    return {
      active,
      mode: vanState,
      distanceM: dist,
      struggleActive: vanState === 'struggle',
      struggleProgress01: vanStruggleDmgReq > 0 ? THREE.MathUtils.clamp(vanStruggleDmg / vanStruggleDmgReq, 0, 1) : 0,
      struggleTimeLeftSec: Math.max(0, vanStruggleTimer),
      struggleMaxSec: vanStruggleMaxSec,
      throwProgress01: vanState === 'throwing' ? THREE.MathUtils.clamp(1 - vanThrowTimer / VAN_THROW_SEC, 0, 1) : 0,
      vanX: snatchVan?.x ?? 0,
      vanY: snatchVan?.y ?? 0,
      vanZ: snatchVan?.z ?? 0,
    };
  };

  const getCaptureThrowCameraOffset = (out: {
    posX: number;
    posY: number;
    posZ: number;
    pitch: number;
    roll: number;
  }): boolean => {
    if (vanState !== 'throwing' || !snatchVan) return false;
    const u = THREE.MathUtils.clamp(1 - vanThrowTimer / VAN_THROW_SEC, 0, 1);
    const slam = u > 0.65 ? Math.sin(((u - 0.65) / 0.35) * Math.PI) : 0;
    const lift = Math.sin(u * Math.PI) * 0.35;
    out.posX = THREE.MathUtils.lerp(0, (snatchVan.x - (latestBlastCtx?.playerPos?.x ?? snatchVan.x)) * 0.55, u);
    out.posY = lift - slam * 0.42;
    out.posZ = THREE.MathUtils.lerp(0, (snatchVan.z - (latestBlastCtx?.playerPos?.z ?? snatchVan.z)) * 0.55, u);
    out.pitch = -0.35 * Math.sin(u * Math.PI) + slam * 0.58;
    out.roll = Math.sin(u * Math.PI * 1.5) * 0.55 + slam * 0.45;
    return true;
  };

  const update = (ctx: ArenaVehicleUpdateCtx) => {
    latestBlastCtx = ctx;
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
      p.mesh.position.y = Math.max(-5.1, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      p.mesh.scale.setScalar(Math.max(0.1, p.mesh.scale.x + p.growRate * dt));
    }

    const steerSnatchVan = (van: ArenaVehicleEntry, desiredYaw: number, stepDt: number, turnRate: number) => {
      const candOffsets = [0, 0.48, -0.48, 0.95, -0.95];
      let chosenYaw = desiredYaw;
      for (let c = 0; c < candOffsets.length; c++) {
        const testYaw = desiredYaw + candOffsets[c];
        const fx = Math.sin(testYaw);
        const fz = Math.cos(testYaw);
        const p1 = collisionWorld.resolveCircleAtY(van.x + fx * 3.6, van.y, van.z + fz * 3.6, van.halfW + 0.35);
        const p2 = collisionWorld.resolveCircleAtY(van.x + fx * 7.2, van.y, van.z + fz * 7.2, van.halfW + 0.35);
        if (!p1.hit && !p2.hit) {
          chosenYaw = testYaw;
          break;
        }
      }
      let diff = chosenYaw - van.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      van.yaw += THREE.MathUtils.clamp(diff, -turnRate * stepDt, turnRate * stepDt);
    };

    // Snatch Van AI orchestration (Slow Stalk / Fast Come -> Smooth Pull-Up Park -> Crew Hop-Out -> Struggle -> Violent Throw)
    if (snatchVan && !snatchVan.destroyed && ctx.allowSnatchVan && ctx.playerPos) {
      const pPos = ctx.playerPos;
      const inCar = Boolean(getActiveVehicle());
      const protectedSpot = Boolean(ctx.playerInInterior || inCar || pPos.y > 4.2);

      if (vanState === 'idle') {
        vanDoorOpen01 = THREE.MathUtils.damp(vanDoorOpen01, 0, 8, dt);
        for (let c = 0; c < vanCrew.length; c++) vanCrew[c].root.visible = false;
        vanSpawnCooldown -= dt * (1 + (ctx.snatchHeat01 ?? 0) * 0.9);
        if (vanSpawnCooldown <= 0 && !protectedSpot && ctx.vanSpawnPoints && ctx.vanSpawnPoints.length > 0) {
          const playerUg = pPos.y < -1.5;
          let chosen = ctx.vanSpawnPoints[0];
          let bestDist = -1;
          for (let s = 0; s < ctx.vanSpawnPoints.length; s++) {
            const sp = ctx.vanSpawnPoints[s];
            if (Boolean(sp.underground) !== playerUg) continue;
            const d = Math.hypot(sp.x - pPos.x, sp.z - pPos.z);
            if (d > bestDist) {
              bestDist = d;
              chosen = sp;
            }
          }
          snatchVan.x = chosen.x;
          snatchVan.y = chosen.y;
          snatchVan.z = chosen.z;
          snatchVan.yaw = chosen.yaw;
          snatchVan.group.visible = true;
          snatchVan.hp = snatchVan.maxHp;
          const fastProb = THREE.MathUtils.clamp(0.18 + (ctx.snatchHeat01 ?? 0) * 0.58, 0.18, 0.78);
          vanWasFastCome = Math.random() < fastProb;
          vanState = vanWasFastCome ? 'fast_come' : 'stalk';
          vanWindowTimer = vanWasFastCome ? 0.52 : 1.15;
          vanDoorPlayed = false;
        }
      } else if (vanState === 'stalk' || vanState === 'fast_come') {
        const dx = pPos.x - snatchVan.x;
        const dz = pPos.z - snatchVan.z;
        const dy = Math.abs(pPos.y - snatchVan.y);
        const distXZ = Math.hypot(dx, dz);

        if (dy > 4.0) {
          vanState = 'aborting';
          vanAbortTimer = 3.5;
        } else {
          steerSnatchVan(snatchVan, Math.atan2(dx, dz), dt, vanState === 'fast_come' ? 2.6 : 3.6);

          const cruiseSpd =
            distXZ < 12.0
              ? THREE.MathUtils.lerp(4.5, vanState === 'fast_come' ? 18.0 : 9.5, (distXZ - 4.5) / 7.5)
              : vanState === 'fast_come'
                ? 20.0
                : 10.6;
          snatchVan.speedMps = THREE.MathUtils.damp(snatchVan.speedMps, Math.max(0, cruiseSpd), 4.6, dt);
          const nx = snatchVan.x + Math.sin(snatchVan.yaw) * snatchVan.speedMps * dt;
          const nz = snatchVan.z + Math.cos(snatchVan.yaw) * snatchVan.speedMps * dt;
          const col = collisionWorld.resolveCircleAtY(nx, snatchVan.y, nz, snatchVan.halfW + 0.25);
          snatchVan.x = THREE.MathUtils.clamp(col.x, bounds.minX + 2, bounds.maxX - 2);
          snatchVan.z = THREE.MathUtils.clamp(col.z, bounds.minZ + 2, bounds.maxZ - 2);
          snatchVan.vx = Math.sin(snatchVan.yaw) * snatchVan.speedMps;
          snatchVan.vz = Math.cos(snatchVan.yaw) * snatchVan.speedMps;
          snatchVan.headMat.emissiveIntensity = 2.4;
          arenaAudio.updateVanProximityAudio(true, distXZ, vanState === 'fast_come');

          if (protectedSpot) {
            if (distXZ < 8.5 && vanState === 'fast_come') {
              vanState = 'aborting';
              vanAbortTimer = 4.0;
            }
          } else if (distXZ < 6.4 && dy < 1.8) {
            // Pull up & park smoothly beside the player (zero bumper ramming!)
            vanState = 'parking';
            vanWindowTimer = vanWasFastCome ? 0.55 : 0.9;
            vanDoorPlayed = false;
            subtitleBus.playBank('crew_snatch', { priority: true });
          }
        }
      } else if (vanState === 'parking') {
        vanWindowTimer -= dt;
        snatchVan.speedMps = THREE.MathUtils.damp(snatchVan.speedMps, 0, 7.5, dt);
        snatchVan.vx = Math.sin(snatchVan.yaw) * snatchVan.speedMps;
        snatchVan.vz = Math.cos(snatchVan.yaw) * snatchVan.speedMps;
        const nx = snatchVan.x + snatchVan.vx * dt;
        const nz = snatchVan.z + snatchVan.vz * dt;
        const col = collisionWorld.resolveCircleAtY(nx, snatchVan.y, nz, snatchVan.halfW + 0.25);
        snatchVan.x = THREE.MathUtils.clamp(col.x, bounds.minX + 2, bounds.maxX - 2);
        snatchVan.z = THREE.MathUtils.clamp(col.z, bounds.minZ + 2, bounds.maxZ - 2);
        vanDoorOpen01 = THREE.MathUtils.damp(vanDoorOpen01, 1, 7.5, dt);
        if (!vanDoorPlayed && vanWindowTimer < 0.72) {
          vanDoorPlayed = true;
          arenaAudio.play('van_doors');
        }
        // Crew hops out of sliding side door & advances toward player
        const hopT = THREE.MathUtils.clamp(1 - vanWindowTimer / (vanWasFastCome ? 0.55 : 0.9), 0, 1);
        const sideX = -Math.cos(snatchVan.yaw);
        const sideZ = Math.sin(snatchVan.yaw);
        for (let c = 0; c < vanCrew.length; c++) {
          const crew = vanCrew[c];
          crew.root.visible = true;
          const doorX = snatchVan.x + sideX * (snatchVan.halfW + 0.35);
          const doorZ = snatchVan.z + sideZ * (snatchVan.halfW + 0.35);
          const tx = THREE.MathUtils.lerp(doorX, pPos.x + (c === 0 ? -0.45 : 0.45), hopT);
          const tz = THREE.MathUtils.lerp(doorZ, pPos.z + (c === 0 ? -0.35 : 0.35), hopT);
          crew.root.position.set(tx, snatchVan.y, tz);
          crew.root.rotation.y = Math.atan2(pPos.x - tx, pPos.z - tz);
          applyBehaviorPose(crew, {
            archetype: 'mob',
            baseMode: 'walking',
            elapsed,
            phase: c * 1.4,
            walkSpeed: 3.2,
            gunState: 'holstered',
            interaction: 'approach',
            interactionProgress: hopT,
          });
        }
        if (protectedSpot) {
          vanState = 'aborting';
          vanAbortTimer = 3.5;
        } else if (vanWindowTimer <= 0) {
          vanState = 'struggle';
          vanStruggleDmg = 0;
          vanStruggleMaxSec = vanWasFastCome ? 1.45 : 3.4;
          vanStruggleTimer = vanStruggleMaxSec;
          vanStruggleDmgReq = vanWasFastCome ? 85 : 105;
          arenaAudio.play('snatch_grab');
        }
      } else if (vanState === 'struggle') {
        snatchVan.speedMps = 0;
        snatchVan.vx = 0;
        snatchVan.vz = 0;
        vanDoorOpen01 = THREE.MathUtils.damp(vanDoorOpen01, 1, 7.5, dt);
        arenaAudio.updateVanProximityAudio(true, 2.2, false);
        vanStruggleTimer -= dt;
        const sProg = 1 - Math.max(0, vanStruggleTimer) / Math.max(0.1, vanStruggleMaxSec);
        for (let c = 0; c < vanCrew.length; c++) {
          const crew = vanCrew[c];
          crew.root.visible = true;
          const tx = pPos.x + (c === 0 ? -0.62 : 0.62);
          const tz = pPos.z + (c === 0 ? -0.38 : 0.38);
          crew.root.position.set(tx, pPos.y, tz);
          crew.root.rotation.y = Math.atan2(pPos.x - tx, pPos.z - tz);
          applyBehaviorPose(crew, {
            archetype: 'mob',
            baseMode: 'standing_idle',
            elapsed,
            phase: c * 1.4,
            walkSpeed: 0,
            gunState: 'holstered',
            interaction: 'kidnap_carry',
            interactionProgress: sProg,
          });
        }
        if (vanStruggleDmg >= vanStruggleDmgReq) {
          vanState = 'aborting';
          vanAbortTimer = 4.5;
          ctx.onSnatchEscaped?.();
        } else if (vanStruggleTimer <= 0 || protectedSpot) {
          if (protectedSpot) {
            vanState = 'aborting';
            vanAbortTimer = 3.5;
          } else {
            // Violent throw phase before underground dump (Item 3)
            vanState = 'throwing';
            vanThrowTimer = VAN_THROW_SEC;
            arenaAudio.play('usurp_throw');
          }
        }
      } else if (vanState === 'throwing') {
        vanThrowTimer -= dt;
        vanDoorOpen01 = 1;
        const tProg = THREE.MathUtils.clamp(1 - vanThrowTimer / VAN_THROW_SEC, 0, 1);
        for (let c = 0; c < vanCrew.length; c++) {
          const crew = vanCrew[c];
          crew.root.visible = true;
          applyBehaviorPose(crew, {
            archetype: 'mob',
            baseMode: 'standing_idle',
            elapsed,
            phase: c * 1.4,
            walkSpeed: 0,
            gunState: 'holstered',
            interaction: 'thrown_in_van',
            interactionProgress: tProg,
          });
        }
        if (vanThrowTimer <= 0) {
          vanState = 'idle';
          vanSpawnCooldown = 32.0;
          snatchVan.group.visible = false;
          for (let c = 0; c < vanCrew.length; c++) vanCrew[c].root.visible = false;
          arenaAudio.updateVanProximityAudio(false, 99, false);
          ctx.onSnatchCaptured?.();
        }
      } else if (vanState === 'aborting') {
        vanAbortTimer -= dt;
        vanDoorOpen01 = THREE.MathUtils.damp(vanDoorOpen01, 0, 8, dt);
        for (let c = 0; c < vanCrew.length; c++) vanCrew[c].root.visible = false;
        steerSnatchVan(snatchVan, snatchVan.yaw, dt, 2.2);
        snatchVan.speedMps = THREE.MathUtils.damp(snatchVan.speedMps, 21.0, 4.0, dt);
        const nx = snatchVan.x + Math.sin(snatchVan.yaw) * snatchVan.speedMps * dt;
        const nz = snatchVan.z + Math.cos(snatchVan.yaw) * snatchVan.speedMps * dt;
        const col = collisionWorld.resolveCircleAtY(nx, snatchVan.y, nz, snatchVan.halfW + 0.25);
        snatchVan.x = THREE.MathUtils.clamp(col.x, bounds.minX + 2, bounds.maxX - 2);
        snatchVan.z = THREE.MathUtils.clamp(col.z, bounds.minZ + 2, bounds.maxZ - 2);
        const dist = Math.hypot(pPos.x - snatchVan.x, pPos.z - snatchVan.z);
        arenaAudio.updateVanProximityAudio(true, dist, true);
        if (vanAbortTimer <= 0 || dist > 62) {
          vanState = 'idle';
          vanSpawnCooldown = 26.0;
          snatchVan.group.visible = false;
          snatchVan.speedMps = 0;
          arenaAudio.updateVanProximityAudio(false, 99, false);
        }
      }
      if (snatchVan.vanSideDoorPivot) {
        snatchVan.vanSideDoorPivot.position.z = 0.15 - vanDoorOpen01 * 1.12;
      }
    } else if (snatchVan && (!ctx.allowSnatchVan || snatchVan.destroyed)) {
      for (let c = 0; c < vanCrew.length; c++) vanCrew[c].root.visible = false;
      arenaAudio.updateVanProximityAudio(false, 99, false);
    }

    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      if (!v.group.visible) continue;
      v.driverDoorOpen01 = THREE.MathUtils.damp(v.driverDoorOpen01, v.driverDoorTarget01, 10, dt);
      v.driverDoorPivot.rotation.y = v.driverDoorOpen01 * 1.15;
      if (v.driverDoorTarget01 > 0 && v.driverDoorOpen01 > 0.94 && !v.playerDriving) {
        v.driverDoorTarget01 = 0;
      }
      v.trunkOpen01 = THREE.MathUtils.damp(v.trunkOpen01, v.trunkTarget01, 10, dt);
      v.trunkLidPivot.rotation.x = v.trunkOpen01 * 1.15;
      if (v.trunkTarget01 > 0 && v.trunkOpen01 > 0.94) {
        v.trunkTarget01 = 0;
      }
      const hpRatio = v.hp / v.maxHp;

      if (v.destroyed) {
        v.smokeTimer -= dt;
        if (v.smokeTimer <= 0) {
          v.smokeTimer = 0.16;
          emitFx('smoke', v.x, v.y + 0.95, v.z, 1, 1.4);
          emitFx('fire', v.x, v.y + 0.85, v.z, 1, 1.1);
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
          emitFx('smoke', hoodX, v.y + 0.95, hoodZ, 1, 1.2);
          if (hpRatio < 0.25) emitFx('fire', hoodX, v.y + 0.85, hoodZ, 1, 1.0);
        }
      }

      if (v.ramCooldown > 0) v.ramCooldown = Math.max(0, v.ramCooldown - dt);
      if (v.panicTimer > 0) v.panicTimer = Math.max(0, v.panicTimer - dt);

      if (v.playerDriving && !v.destroyed) {
        // =====================================================================
        // PLAYER DRIVING: Easier stylistic turn-in drifting + momentum carry
        // =====================================================================
        const maxFwd = 23.5;
        const maxRev = -9.5;
        const fwdX = Math.sin(v.yaw);
        const fwdZ = Math.cos(v.yaw);
        const rightX = Math.cos(v.yaw);
        const rightZ = -Math.sin(v.yaw);

        let fwdVel = v.vx * fwdX + v.vz * fwdZ;
        let latVel = v.vx * rightX + v.vz * rightZ;

        const throttle = ctx.throttleInput;
        const absSteer = Math.abs(ctx.steerInput);
        const accel = throttle > 0 ? 19.5 : throttle < 0 ? 15.5 : 0;
        if (ctx.handbrake) {
          fwdVel = THREE.MathUtils.damp(fwdVel, 0, 2.9, dt);
        } else if (Math.abs(throttle) > 0.04) {
          fwdVel = THREE.MathUtils.clamp(fwdVel + throttle * accel * dt, maxRev, maxFwd);
        } else {
          fwdVel = THREE.MathUtils.damp(fwdVel, 0, 1.65, dt);
        }

        // Initiating drift smoothly: turning hard at speed OR holding handbrake softens rear lateral grip
        const driftTrigger =
          (ctx.handbrake && Math.abs(fwdVel) > 4.5 && absSteer > 0.12) ||
          (absSteer > 0.42 && Math.abs(fwdVel) > 6.8);
        const targetLatGrip = ctx.handbrake ? 2.35 : driftTrigger ? 4.15 : 11.2;
        const speedFactor = THREE.MathUtils.clamp(Math.abs(fwdVel) / 4.2, 0, 1);
        const dirSign = fwdVel >= -0.2 ? 1 : -1;

        const yawRate = 2.28 * (ctx.handbrake ? 1.42 : driftTrigger ? 1.24 : 1.0);
        const dYaw = ctx.steerInput * yawRate * speedFactor * dirSign * dt;
        v.yaw += dYaw;

        // Recompute new heading basis & preserve momentum smoothly into the drift slip angle!
        const nFwdX = Math.sin(v.yaw);
        const nFwdZ = Math.cos(v.yaw);
        const nRightX = Math.cos(v.yaw);
        const nRightZ = -Math.sin(v.yaw);

        const worldVx = fwdVel * fwdX + latVel * rightX;
        const worldVz = fwdVel * fwdZ + latVel * rightZ;
        let nextFwd = worldVx * nFwdX + worldVz * nFwdZ;
        let nextLat = worldVx * nRightX + worldVz * nRightZ;

        // Keep stylistic cornering momentum while lateral slip scrubs gently
        nextLat = THREE.MathUtils.damp(nextLat, 0, targetLatGrip, dt);
        if (driftTrigger && Math.abs(throttle) > 0.1) {
          nextFwd = THREE.MathUtils.clamp(nextFwd + throttle * 4.2 * dt, maxRev, maxFwd);
        }

        v.vx = nFwdX * nextFwd + nRightX * nextLat;
        v.vz = nFwdZ * nextFwd + nRightZ * nextLat;
        v.speedMps = nextFwd;
        v.driftSlip01 = THREE.MathUtils.clamp(Math.abs(nextLat) / 7.5, 0, 1);

        if (v.driftSlip01 > 0.42 && Math.random() < 0.35) {
          emitFx('smoke', v.x - nFwdX * v.halfL * 0.65, v.y + 0.18, v.z - nFwdZ * v.halfL * 0.65, 1, 1.5);
        }

        const nx = v.x + v.vx * dt;
        const nz = v.z + v.vz * dt;
        const col = collisionWorld.resolveCircleAtY(nx, v.y, nz, v.halfW + 0.18);
        if (col.hit) {
          const vn = v.vx * col.nx + v.vz * col.nz;
          if (vn < 0) {
            const impactMps = -vn;
            v.vx -= col.nx * vn * 1.12;
            v.vz -= col.nz * vn * 1.12;
            if (impactMps > 5.0) {
              emitFx('spark', col.x, v.y + 0.65, col.z, 4, 4.5);
              applyProportionalImpact(v, impactMps, col.nx, col.nz);
              ctx.onVehicleImpact?.(impactMps, true);
            }
          }
        }
        v.x = THREE.MathUtils.clamp(col.x, bounds.minX + v.halfW, bounds.maxX - v.halfW);
        v.z = THREE.MathUtils.clamp(col.z, bounds.minZ + v.halfW, bounds.maxZ - v.halfW);

        // Multi-height surface check (Street / Spiral Ramp / Underground)
        if (ctx.getSurface) {
          const surf = ctx.getSurface(v.x, v.y + 0.2, v.z, _surfSample);
          if (v.vy === 0 && Math.abs(v.y - surf.floorY) < 1.35) {
            v.y = surf.floorY;
          } else {
            v.vy -= 19.6 * dt;
            v.y += v.vy * dt;
            if (v.y <= surf.floorY) {
              v.y = surf.floorY;
              v.vy = 0;
            }
          }
          const fwdPitch = surf.pitchRad * Math.cos(v.yaw - surf.yawRad);
          v.pitchRad = THREE.MathUtils.damp(v.pitchRad, -fwdPitch, 14, dt);
        }

        // Vehicle-to-vehicle proportional collision
        for (let j = 0; j < vehicles.length; j++) {
          if (i === j) continue;
          const o = vehicles[j];
          if (!o.group.visible || Math.abs(o.y - v.y) > 2.0) continue;
          const dx = v.x - o.x;
          const dz = v.z - o.z;
          const minDist = v.radius + o.radius;
          const d2 = dx * dx + dz * dz;
          if (d2 < minDist * minDist && d2 > 1e-5) {
            const d = Math.sqrt(d2);
            const nxPush = dx / d;
            const nzPush = dz / d;
            const push = (minDist - d) * 0.55;
            v.x += nxPush * push;
            v.z += nzPush * push;
            o.x -= nxPush * push;
            o.z -= nzPush * push;

            const relVx = v.vx - o.vx;
            const relVz = v.vz - o.vz;
            const closing = Math.max(0, -(relVx * nxPush + relVz * nzPush));
            if (closing > 3.0) {
              emitFx('spark', (v.x + o.x) * 0.5, v.y + 0.7, (v.z + o.z) * 0.5, 4, 4.2);
              v.vx *= 0.72;
              v.vz *= 0.72;
              applyProportionalImpact(v, closing * 0.65, nxPush, nzPush);
              applyProportionalImpact(o, closing * 1.15, -nxPush, -nzPush);
              ctx.onVehicleImpact?.(closing, true);
              if (o.kind === 'snatch_van' && closing > 7.5) {
                applyDamage(o.key, closing * 2.4);
              }
            }
          }
        }

        // Player car self-righting bias
        const targetRoll = -ctx.steerInput * speedFactor * 0.042 - v.driftSlip01 * Math.sign(nextLat || 1) * 0.032;
        v.rollVel += (targetRoll - v.rollRad) * 38.0 * dt;
        v.rollVel *= Math.exp(-9.5 * dt);
        v.rollRad += v.rollVel * dt;

        v.group.position.set(v.x, v.y + 0.095, v.z);
        v.group.rotation.order = 'YXZ';
        v.group.rotation.set(v.pitchRad, v.yaw, v.rollRad);
        updateVehicleBounds(v);

        headSpot.position.set(v.x + nFwdX * (v.halfL * 0.85), v.y + 0.95, v.z + nFwdZ * (v.halfL * 0.85));
        headTarget.position.set(v.x + nFwdX * 14.0, v.y + 0.35, v.z + nFwdZ * 14.0);
        headTarget.updateMatrixWorld();
        headSpot.intensity = 58;
        v.brakeMat.emissiveIntensity = ctx.handbrake || throttle < -0.1 ? 3.2 : 1.1;

        arenaAudio.updateEngine(true, Math.hypot(v.vx, v.vz), Math.abs(throttle));

        if (Math.hypot(v.vx, v.vz) > 3.6 && ctx.getRamCandidates && ctx.onRamTarget && v.ramCooldown <= 0) {
          const cands = ctx.getRamCandidates();
          const hitRadSq = (v.radius + 0.55) ** 2;
          const spd = Math.hypot(v.vx, v.vz);
          for (let c = 0; c < cands.length; c++) {
            const tg = cands[c];
            if (Math.abs(tg.y - v.y) > 2.2) continue;
            const dx = tg.x - v.x;
            const dz = tg.z - v.z;
            if (dx * dx + dz * dz <= hitRadSq) {
              _ramHitPt.set(tg.x, v.y + 0.95, tg.z);
              ctx.onRamTarget(tg.id, Math.round(45 + spd * 6.5), _ramHitPt);
              v.ramCooldown = 0.08;
            }
          }
        }

        if (v.destroyed) {
          ctx.onPlayerEjectedFromExplosion?.(35);
        }
      } else {
        // =====================================================================
        // AI TRAFFIC OR COASTING NON-PLAYER VEHICLES
        // =====================================================================
        const isPatrol =
          !v.destroyed &&
          (v.hasCivilianDriver || v.occupiedByEnemy) &&
          v.kind !== 'snatch_van' &&
          v.patrolLaneId &&
          ctx.trafficLanes;

        if (isPatrol && ctx.trafficLanes) {
          let lane: CityscapeTrafficLane | null = null;
          for (let l = 0; l < ctx.trafficLanes.length; l++) {
            if (ctx.trafficLanes[l].id === v.patrolLaneId) {
              lane = ctx.trafficLanes[l];
              break;
            }
          }
          if (lane && lane.points.length > 0) {
            const wp = lane.points[v.patrolWpIdx % lane.points.length];
            const dx = wp.x - v.x;
            const dz = wp.z - v.z;
            const dWp = Math.hypot(dx, dz);
            if (dWp < 3.6) {
              v.patrolWpIdx = (v.patrolWpIdx + 1) % lane.points.length;
            }
            const tYaw = Math.atan2(dx, dz);
            let yDiff = tYaw - v.yaw;
            while (yDiff > Math.PI) yDiff -= Math.PI * 2;
            while (yDiff < -Math.PI) yDiff += Math.PI * 2;
            v.yaw += THREE.MathUtils.clamp(yDiff, -2.6 * dt, 2.6 * dt);

            // Check ahead yield (player or other cars)
            let blockedAhead = false;
            const fwdX = Math.sin(v.yaw);
            const fwdZ = Math.cos(v.yaw);
            if (ctx.playerPos && Math.abs(ctx.playerPos.y - v.y) < 2.0) {
              const px = ctx.playerPos.x - v.x;
              const pz = ctx.playerPos.z - v.z;
              const along = px * fwdX + pz * fwdZ;
              const side = Math.abs(px * fwdZ - pz * fwdX);
              if (along > 0 && along < 6.5 && side < 2.2) blockedAhead = true;
            }
            for (let j = 0; j < vehicles.length && !blockedAhead; j++) {
              if (i === j || !vehicles[j].group.visible) continue;
              const o = vehicles[j];
              if (Math.abs(o.y - v.y) > 2.0) continue;
              const ox = o.x - v.x;
              const oz = o.z - v.z;
              const along = ox * fwdX + oz * fwdZ;
              const side = Math.abs(ox * fwdZ - oz * fwdX);
              if (along > 0 && along < 7.5 && side < 2.5) blockedAhead = true;
            }

            const baseCruise = v.kind === 'enemy' ? 3.8 : lane.speedMps; // Enemy cars cruise slowly (<= 4.5 m/s) so player can usurp!
            const targetSpd = blockedAhead && v.panicTimer <= 0 ? 0 : v.panicTimer > 0 ? 15.5 : baseCruise;
            v.speedMps = THREE.MathUtils.damp(v.speedMps, targetSpd, blockedAhead ? 6.5 : 3.2, dt);
            v.vx = fwdX * v.speedMps;
            v.vz = fwdZ * v.speedMps;
            v.headMat.emissiveIntensity = 1.6;
          }
        } else if (v.kind !== 'snatch_van') {
          v.vx = THREE.MathUtils.damp(v.vx, 0, 3.2, dt);
          v.vz = THREE.MathUtils.damp(v.vz, 0, 3.2, dt);
          v.speedMps = Math.hypot(v.vx, v.vz);
        }

        // Integrate velocity & bounce/settle roll/vertical lift cleanly
        if (Math.abs(v.vx) > 0.03 || Math.abs(v.vz) > 0.03 || v.vy !== 0) {
          const nx = v.x + v.vx * dt;
          const nz = v.z + v.vz * dt;
          const col = collisionWorld.resolveCircleAtY(nx, v.y, nz, v.halfW + 0.18);
          if (col.hit) {
            const vn = v.vx * col.nx + v.vz * col.nz;
            if (vn < 0) {
              v.vx -= col.nx * vn * 1.1;
              v.vz -= col.nz * vn * 1.1;
            }
          }
          v.x = THREE.MathUtils.clamp(col.x, bounds.minX + v.halfW, bounds.maxX - v.halfW);
          v.z = THREE.MathUtils.clamp(col.z, bounds.minZ + v.halfW, bounds.maxZ - v.halfW);
        }

        const baseFloorY = ctx.getSurface ? ctx.getSurface(v.x, v.y + 0.25, v.z, _surfSample).floorY : 0;
        if (v.vy !== 0 || v.y > baseFloorY + 0.02) {
          v.vy -= 19.6 * dt;
          v.y += v.vy * dt;
          if (v.y <= baseFloorY) {
            v.y = baseFloorY;
            v.vy = 0;
          }
        } else {
          v.y = baseFloorY;
        }

        // Roll settle (non-player cars can remain rolled slightly if flipped by severe hit, or damp upright gently from moderate leans)
        if (Math.abs(v.rollRad) < 1.2) {
          v.rollVel += (0 - v.rollRad) * 16.0 * dt;
        }
        v.rollVel *= Math.exp(-5.0 * dt);
        v.rollRad += v.rollVel * dt;

        v.group.position.set(v.x, v.y + 0.095, v.z);
        v.group.rotation.order = 'YXZ';
        v.group.rotation.set(v.pitchRad, v.yaw, v.rollRad);
        updateVehicleBounds(v);
      }
    }
  };

  const dispose = () => {
    arenaAudio.updateEngine(false, 0, 0);
    arenaAudio.updateVanProximityAudio(false, 99, false);
    for (let c = 0; c < vanCrew.length; c++) {
      vanCrew[c].root.removeFromParent();
      vanCrew[c].root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material?.dispose();
        }
      });
    }
    Object.values(sharedGeo).forEach((g) => {
      if (g && typeof (g as THREE.BufferGeometry).dispose === 'function') {
        (g as THREE.BufferGeometry).dispose();
      }
    });
    tailHaloMat.dispose();
    texBundle.dispose();
    doorPanelMat.dispose();
    parcelMat.dispose();
    doorGeo.dispose();
    trunkLidGeo.dispose();
    parcelGeo.dispose();
    vanDoorGeo.dispose();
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
    getAllVehicleRayBoxes,
    applyDamage,
    findNearbyInteractable,
    markBrokenIn,
    clearEnemyOccupant,
    setDriverDoorOpen,
    setTrunkOpen,
    enterVehicle,
    exitVehicle,
    getActiveVehicle,
    getSnatchVanStatus,
    getCaptureThrowCameraOffset,
    damageSnatchStruggle,
    triggerSnatchCycle,
    notifyGunfire,
    storeTrunkCash,
    takeTrunkCash,
    storeTrunkProduct,
    takeTrunkProduct,
    getTrunkProduct,
    update,
    dispose,
  };
}
