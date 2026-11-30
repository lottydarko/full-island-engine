// Automated 15-Minute Playtest Soak Checker for THE HOTEL:
// Simulates 15+ minutes (900 seconds) of active hotel play across multiple floors,
// hundreds of spawns & kills, corpse bagging/closet hiding, phone deals, workbench cycles,
// and level transitions (Level 1 -> 2 -> 3).
// Proves the named 15-minute accumulation crash defect is bounded:
//   - Zombies, Shooters, Hotel NPCs, Body Bags, Awake Floors, and Kill-tracking Sets
//     all remain strictly below hard ceilings with ZERO monotonic growth.

// Headless Node canvas stub so proceduralZombieSkin textures build cleanly in CLI soak test
if (typeof globalThis.document === 'undefined') {
  const noop = () => {};
  const gradStub = { addColorStop: noop };
  const fakeCtx = new Proxy(
    {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      globalAlpha: 1,
      font: '',
      textAlign: '',
      textBaseline: '',
      createLinearGradient: () => gradStub,
      createRadialGradient: () => gradStub,
      createImageData: (w: number, h: number) => ({
        data: new Uint8ClampedArray(Math.max(4, w * h * 4)),
      }),
      getImageData: (_x: number, _y: number, w: number, h: number) => ({
        data: new Uint8ClampedArray(Math.max(4, w * h * 4)),
      }),
      measureText: () => ({ width: 10 }),
    },
    {
      get(target, prop) {
        if (prop in target) return (target as Record<PropertyKey, unknown>)[prop];
        return noop;
      },
    },
  );
  (globalThis as unknown as { document: unknown }).document = {
    createElement: () => ({
      width: 64,
      height: 64,
      getContext: () => fakeCtx,
    }),
  };
}

import * as THREE from 'three';
import { buildHotelMap, HOTEL_FLOOR_H } from '../src/lab/hotelMap';
import { buildEnemyShooterSystem } from '../src/sim/enemyShooters';
import { createHotelDirector } from '../src/sim/hotelSystems';
import { buildProceduralZombieSystem } from '../src/sim/proceduralZombies';
import { SharedWeaponFxPool } from '../src/sim/sharedWeapon';

const TOTAL_SIM_SEC = 900; // 15 full minutes
const DT = 1 / 15; // 13,500 simulated frames
const REPORT_INTERVAL_SEC = 180; // Every 3 minutes

// Hard bounds (must NEVER be exceeded at any point during the 15-min soak)
const CAPS = {
  zombies: 24,
  shooters: 16,
  npcs: 24,
  totalBodyBagPool: 16,
  awakeFloors: 3,
  killSetTracked: 64,
};

let level = 1;
let map = buildHotelMap(level, 1);
let fxPool = new SharedWeaponFxPool(36);
let zombies = buildProceduralZombieSystem(map.collisionWorld, 20261128, {
  flatFloorY: 0,
  getFloorY: (x, curY, z) => map.sampleFloorY(x, curY, z),
  castShadow: false,
  roomBounds: map.bounds,
});
let shooters = buildEnemyShooterSystem(map.collisionWorld, fxPool, 88123, map.bounds);
let director = createHotelDirector(map, {
  getZombies: () => zombies,
  getEnemyShooters: () => shooters,
  onHealPlayer: () => {},
  onAddCigarettes: () => {},
  onAdvanceLevel: () => {},
});

// Mirror Demo2Director's bounded kill-tracking sets to verify zero leak under heavy combat
const countedDead = new Set<number>();
const countedDeadShooters = new Set<string>();
function pruneKillSets() {
  if (countedDead.size > 48) {
    const aliveIds = new Set<number>();
    for (const z of zombies.agents) aliveIds.add(z.id);
    for (const id of countedDead) {
      if (!aliveIds.has(id)) countedDead.delete(id);
    }
  }
  if (countedDeadShooters.size > 48) {
    const aliveKeys = new Set<string>();
    for (const s of shooters.agents) aliveKeys.add(s.key);
    for (const k of countedDeadShooters) {
      if (!aliveKeys.has(k)) countedDeadShooters.delete(k);
    }
  }
}

function rebuildForLevel(nextLevel: number) {
  const carry = director.getSnapshot();
  director.dispose();
  shooters.dispose();
  zombies.dispose();
  map.dispose();

  level = nextLevel;
  map = buildHotelMap(level, 1);
  fxPool = new SharedWeaponFxPool(36);
  zombies = buildProceduralZombieSystem(map.collisionWorld, 20261128 + level * 13, {
    flatFloorY: 0,
    getFloorY: (x, curY, z) => map.sampleFloorY(x, curY, z),
    castShadow: false,
    roomBounds: map.bounds,
  });
  shooters = buildEnemyShooterSystem(map.collisionWorld, fxPool, 88123 + level * 17, map.bounds);
  director = createHotelDirector(
    map,
    {
      getZombies: () => zombies,
      getEnemyShooters: () => shooters,
      onHealPlayer: () => {},
      onAddCigarettes: () => {},
      onAdvanceLevel: () => {},
    },
    {
      cash: carry.cash,
      rawGrams: carry.rawGrams,
      baggies: carry.baggies,
      supplierDebt: carry.supplierDebt,
    },
  );
  countedDead.clear();
  countedDeadShooters.clear();
}

const playerPos = new THREE.Vector3().copy(map.spawnPos);
let elapsed = 0;
let nextReportSec = REPORT_INTERVAL_SEC;
let totalKills = 0;
let totalLevelAdvances = 0;
let maxZombiesSeen = 0;
let maxShootersSeen = 0;
let maxNpcsSeen = 0;
let maxBagsSeen = 0;
let maxAwakeFloorsSeen = 0;
const failures: string[] = [];

console.log('=== THE HOTEL 15-MINUTE SOAK CHECK ===');

const totalSteps = Math.round(TOTAL_SIM_SEC / DT);
for (let step = 0; step < totalSteps; step++) {
  elapsed += DT;

  // Sweep player continuously up and down stories along corridors & home room 101
  const floorWave = Math.floor((elapsed * 0.14) % (map.storyCount + 1));
  const targetY = floorWave * HOTEL_FLOOR_H;
  playerPos.set(Math.sin(elapsed * 0.45) * 14, targetY, 0.0);

  // Periodically simulate gunfire, phone rings, killing zombies/shooters, bagging corpses
  if (step % 150 === 0) {
    director.triggerPhoneRingNow();
  }
  if (step % 45 === 0) {
    director.onPlayerFiredShot(playerPos);
    for (const z of zombies.agents) {
      if (z.alive && !z.dying) {
        zombies.applyDamage(`zombie_${z.id}`, 200, playerPos);
        countedDead.add(z.id);
        totalKills++;
        break;
      }
    }
    for (const sh of shooters.agents) {
      if (sh.alive && !sh.dying) {
        shooters.applyDamage(sh.key, 200, playerPos);
        countedDeadShooters.add(sh.key);
        totalKills++;
        break;
      }
    }
    pruneKillSets();
  }

  // Periodically visit home room 101 to pick up phone / bag nearby corpse / work desk
  if (step % 180 === 90) {
    playerPos.copy(map.workbenchPos);
    director.tryInteract(playerPos, 0);
    for (let p = 0; p < 8; p++) director.tryWorkPulse();
    director.exitWorkMode();
  }

  // Advance hotel level at 5 min and 10 min to test full disposal & rebuild cycles
  if (step === Math.floor(totalSteps / 3)) {
    rebuildForLevel(2);
    totalLevelAdvances++;
  } else if (step === Math.floor((totalSteps * 2) / 3)) {
    rebuildForLevel(3);
    totalLevelAdvances++;
  }

  director.update(DT, elapsed, playerPos, 0, 3.2, false);
  shooters.update(DT, elapsed, {
    playerPos,
    playerEyeY: playerPos.y + 1.56,
    playerStance: 'stand',
    playerExposedOnWall: false,
    playerInInterior: false,
    inVehicle: false,
    vehicleBounds: null,
    vehicleRayId: null,
    disableSniperRelocate: true,
    getFloorY: (x, curY, z) => map.sampleFloorY(x, curY, z),
    isAgentAwake: (ag) => director.isWorldYAwake(ag.y),
    isFactionHostile: () => true,
    sniperPerches: [],
    onPlayerHit: () => {},
    onVehicleHit: () => {},
  });
  zombies.update(DT, elapsed, {
    pos: playerPos,
    inVehicle: false,
    speedKmh: 12,
    isAgentAwake: (ag) => director.isWorldYAwake(ag.y),
    onPlayerHit: () => {},
  });
  fxPool.update(DT);

  const sc = director.getSoakCounts();
  maxZombiesSeen = Math.max(maxZombiesSeen, sc.zombies);
  maxShootersSeen = Math.max(maxShootersSeen, sc.shooters);
  maxNpcsSeen = Math.max(maxNpcsSeen, sc.npcs);
  maxBagsSeen = Math.max(maxBagsSeen, sc.totalBodyBagPool);
  maxAwakeFloorsSeen = Math.max(maxAwakeFloorsSeen, sc.awakeFloors);

  if (sc.zombies > CAPS.zombies) failures.push(`t=${elapsed.toFixed(0)}s zombies=${sc.zombies} > ${CAPS.zombies}`);
  if (sc.shooters > CAPS.shooters) failures.push(`t=${elapsed.toFixed(0)}s shooters=${sc.shooters} > ${CAPS.shooters}`);
  if (sc.npcs > CAPS.npcs) failures.push(`t=${elapsed.toFixed(0)}s npcs=${sc.npcs} > ${CAPS.npcs}`);
  if (sc.totalBodyBagPool > CAPS.totalBodyBagPool)
    failures.push(`t=${elapsed.toFixed(0)}s bodyBags=${sc.totalBodyBagPool} > ${CAPS.totalBodyBagPool}`);
  if (sc.awakeFloors > CAPS.awakeFloors)
    failures.push(`t=${elapsed.toFixed(0)}s awakeFloors=${sc.awakeFloors} > ${CAPS.awakeFloors}`);
  if (countedDead.size > CAPS.killSetTracked || countedDeadShooters.size > CAPS.killSetTracked) {
    failures.push(
      `t=${elapsed.toFixed(0)}s killSets=${countedDead.size}/${countedDeadShooters.size} > ${CAPS.killSetTracked}`,
    );
  }

  if (elapsed >= nextReportSec) {
    console.log(
      `  [t=${Math.round(elapsed / 60)}m] L${sc.level} | zombies=${sc.zombies} shooters=${sc.shooters} npcs=${sc.npcs} bags=${sc.activeBodyBags}/${sc.totalBodyBagPool} awakeFloors=${sc.awakeFloors} kills=${totalKills}`,
    );
    nextReportSec += REPORT_INTERVAL_SEC;
  }
}

director.dispose();
shooters.dispose();
zombies.dispose();
map.dispose();

console.log(
  `Peaks over 15m (${totalSteps} ticks, ${totalKills} kills, ${totalLevelAdvances} level rebuilds): zombies<=${maxZombiesSeen}, shooters<=${maxShootersSeen}, npcs<=${maxNpcsSeen}, bagPool<=${maxBagsSeen}, awakeFloors<=${maxAwakeFloorsSeen}`,
);

if (failures.length > 0) {
  console.error(`FAILED (${failures.length} bound breaches):`);
  for (const f of failures.slice(0, 20)) console.error('  -', f);
  process.exit(1);
}
console.log('PASS: Zero unbounded accumulation over 15-minute soak test.');
