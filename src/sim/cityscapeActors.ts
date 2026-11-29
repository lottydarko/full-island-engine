// THE CITYSCAPE — MakeHuman Cast Population & Role-Specific Brains
// (Items 1, 9, 12, 18, 22, 30, 32 + Part II-A).
// Casts EVERY third-party person (dealers, buyers, civilians, safehouse allies,
// stalkers, police patrols, construction workers, snatch crew) using the existing
// rigged MakeHuman pool (`createRiggedHuman` + `applyHumanPose` / `applyBehaviorPose`).
// Zero BoxGeometry people anywhere.

import * as THREE from 'three';
import type { CityscapeNpcSlot } from '../lab/cityscapeMap';
import { applyBehaviorPose, type BehaviorArchetype, type InteractionPoseAction } from './behaviorPoseLayers';
import type { CollisionWorld } from './collisionWorld';
import {
  applyHumanPose,
  createRiggedHuman,
  preloadHumanBodyPool,
  type HumanRig,
  type OutfitStyleType,
} from './humanCharacter';
import type { TextureLibrary } from './textures';
import { subtitleBus } from './subtitles';

export type ActorRole =
  | 'civilian'
  | 'dealer'
  | 'buyer'
  | 'associate'
  | 'safehouse_guard'
  | 'stalker'
  | 'police'
  | 'construction';

export interface CityActor {
  id: string;
  role: ActorRole;
  label: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  homeX: number;
  homeZ: number;
  targetX: number;
  targetZ: number;
  speed: number;
  stateTimer: number;
  panicTimer: number;
  cowering: boolean;
  patienceSec: number;
  attackTriggered: boolean;
  onTrain: boolean;
  phase: number;
  rig: HumanRig;
  interaction: InteractionPoseAction;
  interactTimer: number;
}

export interface CityActorsUpdateCtx {
  dt: number;
  elapsed: number;
  playerPos: THREE.Vector3;
  playerLookDirXZ: { x: number; z: number };
  inVehicle: boolean;
  heat01: number;
  repairSite: { x: number; z: number; stage: string } | null;
  trainPose?: { x: number; y: number; z: number; yaw: number; doorsOpen: boolean } | null;
  onStalkerStrike?: (damage: number, actor: CityActor) => void;
}

const SIDEWALK_RINGS: ReadonlyArray<{ x: number; z: number }> = [
  { x: -20, z: -20 },
  { x: 0, z: -20 },
  { x: 20, z: -20 },
  { x: 20, z: 0 },
  { x: 20, z: 20 },
  { x: 0, z: 20 },
  { x: -20, z: 20 },
  { x: -20, z: 0 },
];

export class CityscapeActors {
  readonly root = new THREE.Group();
  readonly actors: CityActor[] = [];
  private textures: TextureLibrary;
  private collisionWorld: CollisionWorld;
  private bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  private stalkerCount = 0;

  constructor(
    textures: TextureLibrary,
    collisionWorld: CollisionWorld,
    bounds: { minX: number; maxX: number; minZ: number; maxZ: number },
    cfg: {
      associatePos: { x: number; y: number; z: number; yaw: number };
      dealers: readonly CityscapeNpcSlot[];
      buyers: readonly CityscapeNpcSlot[];
      safehouseFloorPos?: ReadonlyArray<{ x: number; y: number; z: number; yaw: number }>;
    },
  ) {
    this.textures = textures;
    this.collisionWorld = collisionWorld;
    this.bounds = bounds;
    this.root.name = 'CityscapeMakeHumanActors';

    void preloadHumanBodyPool();
    this.populateInitialCast(cfg);
  }

  private spawnActor(
    id: string,
    role: ActorRole,
    label: string,
    x: number,
    y: number,
    z: number,
    yaw: number,
    variantIdx: number,
    outfit?: OutfitStyleType,
  ): CityActor {
    const activity =
      role === 'civilian'
        ? variantIdx % 3 === 0
          ? 'cigarette'
          : variantIdx % 3 === 1
            ? 'phone'
            : 'none'
        : role === 'dealer'
          ? 'cigarette'
          : 'none';
    const rig = createRiggedHuman(variantIdx, this.textures, outfit, activity);
    rig.root.position.set(x, y, z);
    rig.root.rotation.y = yaw;
    this.root.add(rig.root);

    const nextWp = SIDEWALK_RINGS[variantIdx % SIDEWALK_RINGS.length];
    const actor: CityActor = {
      id,
      role,
      label,
      x,
      y,
      z,
      yaw,
      homeX: x,
      homeZ: z,
      targetX: nextWp.x + ((variantIdx % 5) - 2) * 1.4,
      targetZ: nextWp.z + (((variantIdx + 2) % 5) - 2) * 1.4,
      speed: 0,
      stateTimer: 1 + (variantIdx % 6),
      panicTimer: 0,
      cowering: false,
      patienceSec: 18 + (variantIdx % 14),
      attackTriggered: false,
      onTrain: false,
      phase: variantIdx * 0.73,
      rig,
      interaction: 'none',
      interactTimer: 0,
    };
    this.actors.push(actor);
    return actor;
  }

  private populateInitialCast(cfg: {
    associatePos: { x: number; y: number; z: number; yaw: number };
    dealers: readonly CityscapeNpcSlot[];
    buyers: readonly CityscapeNpcSlot[];
    safehouseFloorPos?: ReadonlyArray<{ x: number; y: number; z: number; yaw: number }>;
  }): void {
    // Friendly safehouse associate
    this.spawnActor(
      'friendly_associate',
      'associate',
      'СВЯЗНОЙ',
      cfg.associatePos.x,
      cfg.associatePos.y,
      cfg.associatePos.z,
      cfg.associatePos.yaw,
      10,
      'leather_biker',
    );

    // Safe house upper-floor allies (Item 9)
    if (cfg.safehouseFloorPos) {
      for (let i = 0; i < cfg.safehouseFloorPos.length; i++) {
        const sp = cfg.safehouseFloorPos[i];
        this.spawnActor(
          `safehouse_guard_${i}`,
          'safehouse_guard',
          'СВОИ',
          sp.x,
          sp.y,
          sp.z,
          sp.yaw,
          30 + i * 3,
          'hoodie_parka',
        );
      }
    }

    // Walking Dealers (Item 22)
    for (let i = 0; i < cfg.dealers.length; i++) {
      const d = cfg.dealers[i];
      this.spawnActor(d.id, 'dealer', d.label, d.x, d.y, d.z, d.yaw, 40 + i * 4, 'trench_coat');
    }

    // Walking Buyers (Item 22)
    for (let i = 0; i < cfg.buyers.length; i++) {
      const b = cfg.buyers[i];
      this.spawnActor(b.id, 'buyer', b.label, b.x, b.y, b.z, b.yaw, 55 + i * 4, 'puffer_jacket');
    }

    // Dense Night Civilians walking sidewalks, crossing streets, corner people (Item 1 & 12)
    const civOutfits: OutfitStyleType[] = [
      'trench_coat',
      'puffer_jacket',
      'hoodie_parka',
      'tailored_blazer',
      'cardigan_scarf',
      'leather_biker',
    ];
    for (let i = 0; i < 24; i++) {
      const wp = SIDEWALK_RINGS[i % SIDEWALK_RINGS.length];
      const ox = wp.x + ((i * 7) % 9) - 4;
      const oz = wp.z + ((i * 5) % 9) - 4;
      const res = this.collisionWorld.resolveCircle(ox, oz, 0.45);
      this.spawnActor(
        `civ_${i}`,
        'civilian',
        'ПРОХОЖИЙ',
        res.x,
        0,
        res.z,
        (i * 1.1) % (Math.PI * 2),
        100 + i,
        civOutfits[i % civOutfits.length],
      );
    }

    // Police patrol officers (visible reaction to Heat, zero HUD meter)
    for (let i = 0; i < 3; i++) {
      const wp = SIDEWALK_RINGS[(i * 2 + 1) % SIDEWALK_RINGS.length];
      const actor = this.spawnActor(
        `police_${i}`,
        'police',
        'ПАТРУЛЬ',
        wp.x,
        0,
        wp.z,
        0,
        75 + i,
        'transit_security',
      );
      actor.rig.root.visible = i === 0;
    }

    // Construction repair crew (arrives on active cleanup sites)
    for (let i = 0; i < 3; i++) {
      const worker = this.spawnActor(
        `worker_${i}`,
        'construction',
        'БРИГАДА',
        -46,
        0,
        -38 + i * 2,
        0,
        90 + i,
        'metro_worker',
      );
      worker.rig.root.visible = false;
    }

    // Spawn 1 patient Stalker immediately in the city shadows
    this.spawnStalker(-28, 0, -28);
  }

  spawnStalker(x: number, y: number, z: number): CityActor | null {
    if (this.stalkerCount >= 3) return null;
    this.stalkerCount++;
    const idx = this.stalkerCount;
    const s = this.spawnActor(
      `stalker_${idx}`,
      'stalker',
      'ХВОСТ',
      x,
      y,
      z,
      0,
      240 + idx * 7,
      'trench_coat',
    );
    s.patienceSec = 22 + idx * 9;
    return s;
  }

  /** Trigger animated handshake/exchange on a nearby dealer or buyer. */
  triggerDealGesture(id: string): void {
    const actor = this.actors.find((a) => a.id === id);
    if (!actor) return;
    actor.interaction = 'comply_give';
    actor.interactTimer = 1.6;
  }

  /** Spawn displaced civilian fleeing/cowering when player usurps any car (Item 2, 11, 13). */
  spawnDisplacedCivilian(x: number, y: number, z: number, yaw: number): void {
    const fleeCiv = this.actors.find((a) => a.role === 'civilian' && a.panicTimer <= 0);
    if (fleeCiv) {
      fleeCiv.x = x;
      fleeCiv.y = y;
      fleeCiv.z = z;
      fleeCiv.yaw = yaw;
      fleeCiv.panicTimer = 12.0;
      fleeCiv.cowering = Math.random() < 0.35;
      fleeCiv.interaction = fleeCiv.cowering ? 'hands_up' : 'flee';
      fleeCiv.interactTimer = 3.0;
      subtitleBus.playBank('civilian_panic', { priority: true });
    }
  }

  /** Alert nearby pedestrians on gunfire / explosions. */
  notifyChaos(x: number, z: number, radiusM = 28): void {
    const r2 = radiusM * radiusM;
    for (let i = 0; i < this.actors.length; i++) {
      const a = this.actors[i];
      if (a.role !== 'civilian') continue;
      if ((a.x - x) ** 2 + (a.z - z) ** 2 < r2) {
        a.panicTimer = 10 + (i % 5);
        a.cowering = (i % 4 === 0);
        const dx = a.x - x;
        const dz = a.z - z;
        const len = Math.hypot(dx, dz) || 1;
        a.targetX = THREE.MathUtils.clamp(a.x + (dx / len) * 26, this.bounds.minX + 3, this.bounds.maxX - 3);
        a.targetZ = THREE.MathUtils.clamp(a.z + (dz / len) * 26, this.bounds.minZ + 3, this.bounds.maxZ - 3);
      }
    }
  }

  /** Get live world coordinates of walking dealers & buyers for economy prompt queries. */
  getLiveRolePosition(id: string): { x: number; y: number; z: number } | null {
    const a = this.actors.find((item) => item.id === id);
    return a ? { x: a.x, y: a.y, z: a.z } : null;
  }

  update(ctx: CityActorsUpdateCtx): void {
    const dt = Math.min(ctx.dt, 0.05);
    const activePoliceTarget = Math.max(1, Math.round(ctx.heat01 * 5));
    let policeVisibleIdx = 0;
    let workerIdx = 0;

    for (let i = 0; i < this.actors.length; i++) {
      const a = this.actors[i];

      if (a.interactTimer > 0) {
        a.interactTimer = Math.max(0, a.interactTimer - dt);
        if (a.interactTimer === 0) a.interaction = 'none';
      }

      if (a.role === 'police') {
        a.rig.root.visible = policeVisibleIdx < activePoliceTarget;
        policeVisibleIdx++;
        if (!a.rig.root.visible) continue;
      }

      if (a.role === 'construction') {
        if (!ctx.repairSite) {
          a.rig.root.visible = false;
          continue;
        }
        a.rig.root.visible = true;
        const ang = (workerIdx / 3) * Math.PI * 2 + Math.sin(ctx.elapsed * 0.25 + workerIdx) * 0.4;
        a.targetX = ctx.repairSite.x + Math.cos(ang) * 3.1;
        a.targetZ = ctx.repairSite.z + Math.sin(ang) * 3.1;
        workerIdx++;
      }

      if (a.role === 'associate' || a.role === 'safehouse_guard') {
        const dist2 = (ctx.playerPos.x - a.x) ** 2 + (ctx.playerPos.z - a.z) ** 2;
        if (dist2 < 42 * 42) {
          applyBehaviorPose(a.rig, {
            archetype: 'mob',
            baseMode: 'standing_idle',
            gunState: a.role === 'safehouse_guard' ? 'low_ready' : 'holstered',
            interaction: a.interaction,
            interactionProgress: a.interactTimer > 0 ? 1 - a.interactTimer / 1.6 : 0,
            elapsed: ctx.elapsed,
            phase: a.phase,
          });
        }
        continue;
      }

      // Stalker AI (Item 18 & 32: patient tailing, freezes/acts natural when looked at, can board Ring Train)
      if (a.role === 'stalker') {
        const dx = ctx.playerPos.x - a.x;
        const dz = ctx.playerPos.z - a.z;
        const dist = Math.hypot(dx, dz) || 1;
        const dirX = dx / dist;
        const dirZ = dz / dist;

        // Check if player is staring straight at stalker
        const fromPlayerDot =
          (-dirX * ctx.playerLookDirXZ.x) + (-dirZ * ctx.playerLookDirXZ.z);
        const playerLookingAtStalker = fromPlayerDot > 0.72 && dist < 34;

        // Board the Koltsevaya train if player rides it!
        if (ctx.trainPose && ctx.playerPos.y > 5.5 && Math.abs(a.y - ctx.playerPos.y) > 2.5) {
          const tdx = ctx.trainPose.x - a.x;
          const tdz = ctx.trainPose.z - a.z;
          if (tdx * tdx + tdz * tdz < 22 * 22 && ctx.trainPose.doorsOpen) {
            a.onTrain = true;
            a.x = ctx.trainPose.x + 0.5;
            a.y = ctx.trainPose.y;
            a.z = ctx.trainPose.z - 1.2;
          }
        } else if (a.onTrain && ctx.trainPose) {
          a.x = ctx.trainPose.x + 0.5;
          a.y = ctx.trainPose.y;
          a.z = ctx.trainPose.z - 1.2;
          if (ctx.playerPos.y < 3.0 && ctx.trainPose.doorsOpen) {
            a.onTrain = false;
            a.y = 0;
          }
        }

        if (!a.onTrain) {
          if (playerLookingAtStalker && !a.attackTriggered) {
            a.speed = 0;
            a.interaction = 'cover_phone';
          } else if (a.attackTriggered) {
            a.speed = 4.6;
            a.targetX = ctx.playerPos.x;
            a.targetZ = ctx.playerPos.z;
            if (dist < 1.85 && Math.abs(a.y - ctx.playerPos.y) < 1.8) {
              a.interaction = 'brawl_punch';
              a.interactTimer = 0.7;
              ctx.onStalkerStrike?.(18, a);
              a.attackTriggered = false;
              a.patienceSec = 26;
            }
          } else {
            // Keep peripheral follow distance (14..24 m)
            a.interaction = 'none';
            if (dist > 22) {
              a.speed = 3.2;
              a.targetX = ctx.playerPos.x - dirX * 16;
              a.targetZ = ctx.playerPos.z - dirZ * 16;
            } else if (dist < 11) {
              a.speed = 1.6;
              a.targetX = a.x - dirX * 8;
              a.targetZ = a.z - dirZ * 8;
            } else {
              a.speed = 1.4;
              a.patienceSec -= dt;
              if (a.patienceSec <= 0 && !ctx.inVehicle && dist < 24) {
                a.attackTriggered = true;
              }
            }
          }
        }
      } else {
        // Walking Dealers, Buyers, Civilians, Police, Construction
        if (a.panicTimer > 0) {
          a.panicTimer = Math.max(0, a.panicTimer - dt);
        } else {
          a.cowering = false;
        }

        const dx = a.targetX - a.x;
        const dz = a.targetZ - a.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < 1.6) {
          a.stateTimer -= dt;
          a.speed = 0;
          if (a.stateTimer <= 0) {
            a.stateTimer = 2 + ((i * 7) % 5);
            if (a.role === 'dealer' || a.role === 'buyer') {
              // Patrol neighborhood corners around home turf (Item 22)
              const ang = (ctx.elapsed * 0.3 + i * 1.9) % (Math.PI * 2);
              const r = 6 + (i % 4) * 2.5;
              a.targetX = THREE.MathUtils.clamp(a.homeX + Math.cos(ang) * r, this.bounds.minX + 4, this.bounds.maxX - 4);
              a.targetZ = THREE.MathUtils.clamp(a.homeZ + Math.sin(ang) * r, this.bounds.minZ + 4, this.bounds.maxZ - 4);
            } else {
              const nextIdx = (Math.floor(ctx.elapsed * 0.2) + i * 3) % SIDEWALK_RINGS.length;
              const wp = SIDEWALK_RINGS[nextIdx];
              a.targetX = wp.x + ((i % 5) - 2) * 1.8;
              a.targetZ = wp.z + (((i + 3) % 5) - 2) * 1.8;
            }
          }
        } else if (!a.cowering) {
          a.speed =
            a.panicTimer > 0
              ? 4.4
              : a.role === 'police'
                ? 2.2
                : a.role === 'dealer' || a.role === 'buyer'
                  ? 1.55
                  : 1.45;
        } else {
          a.speed = 0;
        }
      }

      if (a.speed > 0.05 && !a.onTrain) {
        const dx = a.targetX - a.x;
        const dz = a.targetZ - a.z;
        const dist = Math.hypot(dx, dz) || 1;
        const step = Math.min(dist, a.speed * dt);
        const nx = a.x + (dx / dist) * step;
        const nz = a.z + (dz / dist) * step;
        const resolved = this.collisionWorld.resolveCircle(nx, nz, 0.42);
        a.x = THREE.MathUtils.clamp(resolved.x, this.bounds.minX + 2, this.bounds.maxX - 2);
        a.z = THREE.MathUtils.clamp(resolved.z, this.bounds.minZ + 2, this.bounds.maxZ - 2);
        const targetYaw = Math.atan2(dx, dz);
        let dy = targetYaw - a.yaw;
        while (dy > Math.PI) dy -= Math.PI * 2;
        while (dy < -Math.PI) dy += Math.PI * 2;
        a.yaw += dy * Math.min(1, dt * 8);
      }

      a.rig.root.position.set(a.x, a.y, a.z);
      a.rig.root.rotation.y = a.yaw;

      // Distance-based LOD pose update for Chromebook 60fps
      const pDist2 = (ctx.playerPos.x - a.x) ** 2 + (ctx.playerPos.z - a.z) ** 2;
      if (pDist2 > 58 * 58) continue;

      if (a.role === 'civilian' && a.panicTimer <= 0 && a.interaction === 'none') {
        applyHumanPose(a.rig, {
          mode: a.speed > 0.15 ? 'walking' : 'standing_idle',
          elapsed: ctx.elapsed,
          phase: a.phase,
          walkCycle: ctx.elapsed * 5.8 + a.phase,
          windStrength: 0.35,
          variantStyle: i % 5,
        });
      } else {
        const arch: BehaviorArchetype =
          a.role === 'police'
            ? 'police'
            : a.role === 'dealer' || a.role === 'buyer'
              ? 'mob'
              : a.role === 'stalker'
                ? 'undercover'
                : 'civilian';
        const intMode: InteractionPoseAction = a.cowering
          ? 'hands_up'
          : a.panicTimer > 0
            ? 'flee'
            : a.interaction;
        applyBehaviorPose(a.rig, {
          archetype: arch,
          baseMode: a.speed > 0.15 ? 'walking' : 'standing_idle',
          walkSpeed: a.speed,
          gunState: a.role === 'police' ? 'low_ready' : 'holstered',
          interaction: intMode,
          interactionProgress: a.interactTimer > 0 ? 1 - a.interactTimer / 1.6 : 0.6,
          elapsed: ctx.elapsed,
          phase: a.phase,
        });
      }
    }
  }

  dispose(): void {
    this.root.clear();
  }
}
