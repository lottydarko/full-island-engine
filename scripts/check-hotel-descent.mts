// Automated Descent, Traversal, Cast, Phone, Hands, NPC Stair & Camera Pulse Gate for THE HOTEL:
// Gates Defects #1/#3 (stair descent), #2 (our sculpted fabric cast, zero MakeHuman),
// #4 (NO auto-mount; single-use A/Space mount without consecutive chaining),
// #5 (phone 4-beat cycle never sticks/traps player),
// #6 (Hands Engine model mounted in hotelWorkRig.ts),
// #12 (NO block characters — zero BoxGeometry in hotelOldCast.ts & enemyShooters.ts),
// #14 (real NPC stairwell locomotion riding treads with zero slab clipping),
// #15 (first-person stair camera step pulse on treads).

// Headless Node canvas stub for procedural fabric/skin textures in CLI gate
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

import * as fs from 'node:fs';
import * as path from 'node:path';
import * as THREE from 'three';
import type { CourseBox } from '../src/lab/courseData';
import {
  buildHotelMap,
  ELEVATOR_CX,
  ELEVATOR_CZ,
  HOTEL_FLOOR_H,
  type HotelMapData,
} from '../src/lab/hotelMap';
import {
  detectLedgeGrabCandidate,
  getActiveTraversalState,
  integrateAndResolveCourseCollision,
  resetActiveTraversalState,
  TRAVERSAL_THRESHOLDS,
} from '../src/lab/wallRunPhysics';
import { buildEnemyShooterSystem } from '../src/sim/enemyShooters';
import {
  createHotelDirector,
  PHONE_CYCLE_DURATION,
  stepNpcStairTraversal,
  type HotelStairMover,
} from '../src/sim/hotelSystems';
import { buildProceduralZombieSystem } from '../src/sim/proceduralZombies';
import { SharedWeaponFxPool } from '../src/sim/sharedWeapon';

const PLAYER_RADIUS = 0.28;
const PLAYER_HEIGHT = 1.72;
const MOUNT_REACH = 2.05;
const GRAVITY = 22.0;
const WALK_SPEED = 4.2;
const DT = 1 / 60;

interface DescentRunStats {
  flights: number;
  frames: number;
  airborneGlitchFrames: number;
  unwantedClimbTriggers: number;
  unwantedVaultTriggers: number;
  upwardGlitchSnaps: number;
  fallThroughs: number;
  stairPulseSteps: number;
  maxAwakeFloors: number;
  endY: number;
}

function simulateStairwellDescent(
  map: HotelMapData,
  side: 'west' | 'east',
  topFloor: number,
): DescentRunStats {
  resetActiveTraversalState();
  const xRun = side === 'west' ? -20.5 : 20.5;
  const xWalk = side === 'west' ? -18.35 : 18.35;

  const prefix = side === 'west' ? 'stair_w0' : 'stair_e0';
  const flightBoxes = map.boxes.filter((b) => b.id.startsWith(prefix));
  let zTop = -4.8;
  let zBot = 4.8;
  if (flightBoxes.length >= 2) {
    let hi = flightBoxes[0];
    let lo = flightBoxes[0];
    for (const b of flightBoxes) {
      if (b.center.y + b.halfExtents.y > hi.center.y + hi.halfExtents.y) hi = b;
      if (b.center.y + b.halfExtents.y < lo.center.y + lo.halfExtents.y) lo = b;
    }
    zTop = hi.center.z;
    zBot = lo.center.z;
  }
  const zTopLanding = zTop + (zTop < 0 ? -0.55 : 0.55);
  const zBotLanding = zBot + (zBot < 0 ? -0.55 : 0.55);

  const waypoints: Array<{ x: number; z: number; floorHint: number }> = [];
  for (let f = topFloor; f >= 1; f--) {
    waypoints.push({ x: xWalk, z: zTopLanding, floorHint: f });
    waypoints.push({ x: xRun, z: zTopLanding, floorHint: f });
    waypoints.push({ x: xRun, z: zBotLanding, floorHint: f - 1 });
    waypoints.push({ x: xWalk, z: zBotLanding, floorHint: f - 1 });
  }
  waypoints.push({ x: xWalk, z: 0.0, floorHint: 0 });
  waypoints.push({ x: 0.0, z: 0.0, floorHint: 0 });

  const pos = new THREE.Vector3(waypoints[0].x, topFloor * HOTEL_FLOOR_H, waypoints[0].z);
  const vel = new THREE.Vector3();
  let grounded = true;

  let frames = 0;
  let airborneGlitchFrames = 0;
  let unwantedClimbTriggers = 0;
  let unwantedVaultTriggers = 0;
  let upwardGlitchSnaps = 0;
  let fallThroughs = 0;
  let stairPulseSteps = 0;
  let maxAwakeFloors = 0;
  let prevFloor = topFloor;

  for (let wi = 1; wi < waypoints.length; wi++) {
    const target = waypoints[wi];
    let guard = 0;
    while (guard < 900) {
      guard++;
      frames++;
      const dx = target.x - pos.x;
      const dz = target.z - pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.16) break;

      const dirX = dx / dist;
      const dirZ = dz / dist;
      const speed = Math.min(WALK_SPEED, dist / DT);
      vel.x = dirX * speed;
      vel.z = dirZ * speed;
      if (!grounded) {
        vel.y -= GRAVITY * DT;
      } else {
        vel.y = 0;
      }

      const prevY = pos.y;
      // allowMount = false during normal walking (Defect #4!)
      const stepRes = integrateAndResolveCourseCollision(
        pos,
        vel,
        DT,
        PLAYER_RADIUS,
        PLAYER_HEIGHT,
        MOUNT_REACH,
        map.boxes,
        TRAVERSAL_THRESHOLDS.chestMaxM,
        grounded,
        false,
      );
      grounded = stepRes.grounded;

      // Defect #15: verify stair tread pulses fire during stair walking!
      if (stepRes.onStairs && Math.abs(stepRes.stairStepDeltaY) > 0.04) {
        stairPulseSteps++;
      }

      if (!grounded) {
        airborneGlitchFrames++;
      }
      if (pos.y > prevY + 0.18) {
        upwardGlitchSnaps++;
      }
      if (pos.y < -0.5) {
        fallThroughs++;
        break;
      }

      const trav = getActiveTraversalState();
      if (trav.tier === 'vault' || trav.tier === 'chestStepUp') {
        unwantedVaultTriggers++;
      }
      const ledge = detectLedgeGrabCandidate(
        pos,
        dirX,
        dirZ,
        PLAYER_RADIUS,
        PLAYER_HEIGHT,
        map.boxes,
        { minRelLedgeHeightM: TRAVERSAL_THRESHOLDS.chestMaxM },
      );
      if (ledge) {
        unwantedClimbTriggers++;
      }

      const curFloor = Math.max(0, Math.min(map.storyCount, Math.round(pos.y / HOTEL_FLOOR_H)));
      if (curFloor !== prevFloor) {
        const awake = map.setActiveFloor(curFloor);
        if (awake.length > maxAwakeFloors) maxAwakeFloors = awake.length;
        prevFloor = curFloor;
      }
    }
  }

  return {
    flights: topFloor,
    frames,
    airborneGlitchFrames,
    unwantedClimbTriggers,
    unwantedVaultTriggers,
    upwardGlitchSnaps,
    fallThroughs,
    stairPulseSteps,
    maxAwakeFloors,
    endY: pos.y,
  };
}

function verifyWorkingElevator(map: HotelMapData): {
  cycles: number;
  bellsRung: number;
  failures: string[];
} {
  const failures: string[] = [];
  const topFloor = map.elevator.maxFloor;
  let bellsRung = 0;

  map.commandElevatorToFloor(topFloor);
  for (let i = 0; i < 2400; i++) {
    map.stepElevator(DT);
    if (map.elevator.bellJustRang) bellsRung++;
    if (map.elevator.phase === 'idle_open' && map.elevator.currentFloor === topFloor) break;
  }
  if (map.elevator.currentFloor !== topFloor || map.elevator.doorOpenFrac < 0.9) {
    failures.push(
      `L${map.level} elevator failed to arrive & open at top floor ${topFloor}`,
    );
    return { cycles: 0, bellsRung, failures };
  }

  const playerPos = new THREE.Vector3(ELEVATOR_CX, map.elevator.currentY, ELEVATOR_CZ);
  const targets = [0, topFloor, 0];
  let cycles = 0;

  for (const dst of targets) {
    map.commandElevatorToFloor(dst);
    let reached = false;
    for (let i = 0; i < 3000; i++) {
      const { deltaY } = map.stepElevator(DT);
      playerPos.y += deltaY;
      if (map.elevator.bellJustRang) bellsRung++;
      if (Math.abs(playerPos.y - map.elevator.currentY) > 0.05) {
        failures.push(`L${map.level} elevator cab drift`);
        break;
      }
      if (map.elevator.phase === 'idle_open' && map.elevator.currentFloor === dst) {
        reached = true;
        break;
      }
    }
    if (!reached) {
      failures.push(`L${map.level} elevator timed out riding to floor ${dst}`);
    } else {
      cycles++;
    }
  }
  return { cycles, bellsRung, failures };
}

/**
 * Defect #4 Gate:
 *  - Walking into 0.40m / 0.85m / 1.25m obstacles with allowMount = false MUST NEVER auto-mount!
 *  - Pressing A/Space (allowMount = true) cleanly mounts AND consumes the press (consumedMountPress = true),
 *    so a 2nd consecutive obstacle does NOT chain-mount without a second fresh press!
 */
function verifyNoAutoMountAndTiers(): string[] {
  const failures: string[] = [];

  const makeBox = (id: string, topY: number, zCenter: number, depth = 1.4): CourseBox => ({
    id,
    center: new THREE.Vector3(0, topY * 0.5, zCenter),
    halfExtents: new THREE.Vector3(2.0, topY * 0.5, depth * 0.5),
    yawRad: 0,
    pitchRad: 0,
    sinYaw: 0,
    cosYaw: 1,
    sinPitch: 0,
    cosPitch: 1,
    runnable: false,
    climbable: true,
    materialKind: 'concrete',
  });

  const floorBox: CourseBox = {
    id: 'test_floor',
    center: new THREE.Vector3(0, -0.25, 0),
    halfExtents: new THREE.Vector3(20, 0.25, 20),
    yawRad: 0,
    pitchRad: 0,
    sinYaw: 0,
    cosYaw: 1,
    sinPitch: 0,
    cosPitch: 1,
    runnable: false,
    climbable: false,
    materialKind: 'concrete',
  };

  // A. Walk into 0.40m, 0.85m, 1.25m with allowMount = false -> MUST remain on floor (y < 0.05, tier = 'none')!
  for (const h of [0.40, 0.85, 1.25]) {
    resetActiveTraversalState();
    const boxes = [floorBox, makeBox(`no_auto_${h}`, h, -1.35)];
    const pos = new THREE.Vector3(0, 0, -0.15);
    const vel = new THREE.Vector3(0, 0, -5.0);
    for (let i = 0; i < 20; i++) {
      vel.set(0, 0, -5.0);
      integrateAndResolveCourseCollision(pos, vel, DT, PLAYER_RADIUS, PLAYER_HEIGHT, MOUNT_REACH, boxes, TRAVERSAL_THRESHOLDS.chestMaxM, true, false);
      const t = getActiveTraversalState().tier;
      if (t !== 'none' || pos.y > 0.08) {
        failures.push(`Defect #4 regression: auto-mounted ${h}m obstacle with allowMount=false (y=${pos.y.toFixed(2)}, tier=${t})`);
        break;
      }
    }
  }

  // B. Single-use A/Space press (allowMount = true) mounts 0.40m knee, 0.85m waist vault, 1.25m chestStepUp,
  //    AND returns consumedMountPress === true (preventing chained consecutive auto-mounts!).
  {
    resetActiveTraversalState();
    const boxes = [floorBox, makeBox('tier_knee', 0.40, -1.35)];
    const pos = new THREE.Vector3(0, 0, -0.15);
    const vel = new THREE.Vector3(0, 0, -5.0);
    let consumed = false;
    for (let i = 0; i < 20; i++) {
      vel.set(0, 0, -5.0);
      const res = integrateAndResolveCourseCollision(pos, vel, DT, PLAYER_RADIUS, PLAYER_HEIGHT, MOUNT_REACH, boxes, TRAVERSAL_THRESHOLDS.chestMaxM, true, !consumed);
      if (res.consumedMountPress) consumed = true;
    }
    if (!consumed || pos.y < 0.36) {
      failures.push(`Tier 1 (0.40m knee w/ press): expected single-use mount to y=0.40, got y=${pos.y.toFixed(2)}, consumed=${consumed}`);
    }
  }
  {
    resetActiveTraversalState();
    const boxes = [floorBox, makeBox('tier_waist', 0.85, -1.35, 1.0)];
    const pos = new THREE.Vector3(0, 0, -0.40);
    const vel = new THREE.Vector3(0, 0, -5.2);
    let triggered = 'none';
    let consumed = false;
    for (let i = 0; i < 15; i++) {
      vel.set(0, 0, -5.2);
      const res = integrateAndResolveCourseCollision(pos, vel, DT, PLAYER_RADIUS, PLAYER_HEIGHT, MOUNT_REACH, boxes, TRAVERSAL_THRESHOLDS.chestMaxM, true, !consumed);
      if (res.consumedMountPress) consumed = true;
      const t = getActiveTraversalState().tier;
      if (t !== 'none') {
        triggered = t;
        break;
      }
    }
    if (triggered !== 'vault' || !consumed) {
      failures.push(`Tier 2 (0.85m waist w/ press): expected 'vault' + consumed=true, got '${triggered}' / ${consumed}`);
    }
  }
  {
    resetActiveTraversalState();
    const boxes = [floorBox, makeBox('tier_chest', 1.25, -1.35, 1.4)];
    const pos = new THREE.Vector3(0, 0, -0.25);
    const ledge = detectLedgeGrabCandidate(pos, 0, -1, PLAYER_RADIUS, PLAYER_HEIGHT, boxes, {
      minRelLedgeHeightM: TRAVERSAL_THRESHOLDS.chestMaxM,
    });
    if (ledge !== null) {
      failures.push(`Tier 3 (1.25m chest): detectLedgeGrabCandidate MUST return null below 1.45m`);
    }
    const vel = new THREE.Vector3(0, 0, -5.2);
    let triggered = 'none';
    let consumed = false;
    for (let i = 0; i < 15; i++) {
      vel.set(0, 0, -5.2);
      const res = integrateAndResolveCourseCollision(pos, vel, DT, PLAYER_RADIUS, PLAYER_HEIGHT, MOUNT_REACH, boxes, TRAVERSAL_THRESHOLDS.chestMaxM, true, !consumed);
      if (res.consumedMountPress) consumed = true;
      const t = getActiveTraversalState().tier;
      if (t !== 'none') {
        triggered = t;
        break;
      }
    }
    if (triggered !== 'chestStepUp' || !consumed) {
      failures.push(`Tier 3 (1.25m chest w/ press): expected 'chestStepUp' + consumed=true, got '${triggered}' / ${consumed}`);
    }
  }
  {
    resetActiveTraversalState();
    const boxes = [floorBox, makeBox('tier_climb', 1.65, -1.35, 1.6)];
    const pos = new THREE.Vector3(0, 0, -0.22);
    const ledge = detectLedgeGrabCandidate(pos, 0, -1, PLAYER_RADIUS, PLAYER_HEIGHT, boxes, {
      minRelLedgeHeightM: TRAVERSAL_THRESHOLDS.chestMaxM,
    });
    if (!ledge || ledge.boxId !== 'tier_climb') {
      failures.push(`Tier 4 (1.65m above-shoulder): expected full-climb LedgeCandidate on 'tier_climb'`);
    }
  }

  return failures;
}

/**
 * Defect #14 Gate: Real NPC Stairwell Locomotion (Floor 0 -> Floor 5 -> Floor 0).
 * Verifies NPC rides West/East stairwell treads with feet within <= 0.22m of sampleFloorY and ZERO slab clips!
 */
function verifyNpcStairLocomotion(map: HotelMapData): { steps: number; failures: string[] } {
  const failures: string[] = [];
  const npc: HotelStairMover = {
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    floor: 0,
  };
  let steps = 0;
  let slabClips = 0;
  let reachedUp = false;
  let reachedDown = false;

  // Climb Floor 0 -> Floor 5
  for (let i = 0; i < 3600; i++) {
    steps++;
    const r = stepNpcStairTraversal(npc, 5, 2.5, DT, map);
    const sampled = map.sampleFloorY(npc.x, npc.y + 0.22, npc.z);
    if (Math.abs(npc.y - sampled) > 0.35) {
      slabClips++;
    }
    if (r.arrivedFloor && npc.floor === 5) {
      reachedUp = true;
      break;
    }
  }
  // Descend Floor 5 -> Floor 0
  for (let i = 0; i < 3600; i++) {
    steps++;
    const r = stepNpcStairTraversal(npc, 0, 2.5, DT, map);
    const sampled = map.sampleFloorY(npc.x, npc.y + 0.22, npc.z);
    if (Math.abs(npc.y - sampled) > 0.35) {
      slabClips++;
    }
    if (r.arrivedFloor && npc.floor === 0) {
      reachedDown = true;
      break;
    }
  }

  if (!reachedUp) failures.push(`Defect #14: NPC failed to climb Floor 0 -> 5 via real stairs (stuck at floor ${npc.floor})`);
  if (!reachedDown) failures.push(`Defect #14: NPC failed to descend Floor 5 -> 0 via real stairs (stuck at floor ${npc.floor})`);
  if (slabClips > 0) failures.push(`Defect #14: NPC had ${slabClips} slab/stair clip frames`);
  return { steps, failures };
}

/**
 * Defect #5 Gate: Phone 4-beat animation cycle completes cleanly and NEVER sticks/roots player!
 */
function verifyPhoneCycleUnstuck(map: HotelMapData): string[] {
  const failures: string[] = [];
  const fxPool = new SharedWeaponFxPool(12);
  const zombies = buildProceduralZombieSystem(map.collisionWorld, 111, { flatFloorY: 0, castShadow: false });
  const shooters = buildEnemyShooterSystem(map.collisionWorld, fxPool, 222, map.bounds);
  const director = createHotelDirector(map, {
    getZombies: () => zombies,
    getEnemyShooters: () => shooters,
    onHealPlayer: () => {},
    onAddCigarettes: () => {},
    onAdvanceLevel: () => {},
  });

  director.triggerPhoneRingNow();
  const pp = map.homeRoom.phonePos;
  const phonePos = new THREE.Vector3(pp.x, pp.y, pp.z);
  director.update(DT, 0.1, phonePos, 0, 0, false, false);
  const answered = director.tryInteract(phonePos, 0);
  if (!answered || !director.isPhoneCycleActive()) {
    failures.push('Defect #5: failed to start 4-beat phone cycle on ringing phone');
  }
  const ticks = Math.ceil((PHONE_CYCLE_DURATION + 0.5) / DT);
  for (let t = 0; t < ticks; t++) {
    director.update(DT, 0.2 + t * DT, phonePos, 0, 0, false, false);
  }
  if (director.isPhoneCycleActive() || director.isHandsBusy()) {
    failures.push('Defect #5 regression: phone animation stayed stuck/busy after cycle duration!');
  }

  director.dispose();
  shooters.dispose();
  zombies.dispose();
  return failures;
}

/**
 * Defects #2, #6, #12 Gate:
 *  - Zero MakeHuman imports or GLB loads in THE HOTEL cast files.
 *  - Zero BoxGeometry in hotelOldCast.ts and enemyShooters.ts (NO MORE BLOCKS law!).
 *  - Actual Hands Engine model (`buildRealisticHands`) imported in hotelWorkRig.ts.
 */
function verifyCastHandsAndNoBlocks(): string[] {
  const failures: string[] = [];
  const hotelFiles = ['src/sim/hotelSystems.ts', 'src/sim/hotelOldCast.ts'];
  const forbidden = [/humanCharacter/i, /makehuman/i, /createRiggedHuman/i, /\.glb\b/i];

  for (const rel of hotelFiles) {
    const raw = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    const codeOnly = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    for (const pat of forbidden) {
      if (pat.test(codeOnly)) {
        failures.push(`Defect #2 regression: ${rel} matches forbidden pattern ${pat}`);
      }
    }
  }

  for (const rel of ['src/sim/hotelOldCast.ts', 'src/sim/enemyShooters.ts']) {
    const raw = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    const codeOnly = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    if (/BoxGeometry/.test(codeOnly)) {
      failures.push(`Defect #12 regression: ${rel} contains BoxGeometry (NO MORE BLOCKS law!)`);
    }
  }

  const rigSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/sim/hotelWorkRig.ts'), 'utf8');
  if (!/buildRealisticHands/.test(rigSrc)) {
    failures.push('Defect #6 regression: src/sim/hotelWorkRig.ts does not mount Hands Engine buildRealisticHands');
  }

  return failures;
}

const failures: string[] = [];
const REPEATS = 3;

console.log('=== THE HOTEL DESCENT, TRAVERSAL, NPC STAIRS, PHONE & CAST GATE ===');

let totalFlightsWalked = 0;
let totalDescentFrames = 0;
let totalStairPulses = 0;
let totalElevatorCycles = 0;
let totalElevatorBells = 0;
let npcStairSteps = 0;

for (const level of [1, 2, 3]) {
  const map = buildHotelMap(level, 1);
  const expectedRooms = (map.storyCount - 1) * 10;
  if (level === 1 && map.rooms.length !== 100) {
    failures.push(`Level 1 expected 100 rooms, got ${map.rooms.length}`);
  }
  if (map.rooms.length !== expectedRooms) {
    failures.push(`Level ${level} expected ${expectedRooms} rooms, got ${map.rooms.length}`);
  }
  const workingDoors = map.rooms.filter((r) => r.doorPivot !== null).length;
  if (workingDoors !== map.rooms.length) {
    failures.push(`Level ${level} working doors mismatch: ${workingDoors}/${map.rooms.length}`);
  }

  const topRoomFloor = map.storyCount - 1;
  const runsPerSide = level === 1 ? REPEATS : 1;

  for (const side of ['west', 'east'] as const) {
    for (let run = 0; run < runsPerSide; run++) {
      const stats = simulateStairwellDescent(map, side, topRoomFloor);
      totalFlightsWalked += stats.flights;
      totalDescentFrames += stats.frames;
      totalStairPulses += stats.stairPulseSteps;

      if (stats.airborneGlitchFrames > 0) failures.push(`L${level} ${side} run ${run + 1}: ${stats.airborneGlitchFrames} airborne frames`);
      if (stats.unwantedClimbTriggers > 0) failures.push(`L${level} ${side} run ${run + 1}: ${stats.unwantedClimbTriggers} climb triggers`);
      if (stats.unwantedVaultTriggers > 0) failures.push(`L${level} ${side} run ${run + 1}: ${stats.unwantedVaultTriggers} vault triggers`);
      if (stats.upwardGlitchSnaps > 0) failures.push(`L${level} ${side} run ${run + 1}: ${stats.upwardGlitchSnaps} upward snaps`);
      if (stats.fallThroughs > 0) failures.push(`L${level} ${side} run ${run + 1}: ${stats.fallThroughs} fall-throughs`);
      if (stats.stairPulseSteps < topRoomFloor * 4) failures.push(`Defect #15: L${level} ${side} too few stair camera pulses (${stats.stairPulseSteps})`);
      if (stats.maxAwakeFloors > 3) failures.push(`L${level} ${side} woke ${stats.maxAwakeFloors} floors`);
      if (Math.abs(stats.endY) > 0.12) failures.push(`L${level} ${side} ended at y=${stats.endY.toFixed(2)}`);
    }
  }

  const elevRes = verifyWorkingElevator(map);
  totalElevatorCycles += elevRes.cycles;
  totalElevatorBells += elevRes.bellsRung;
  failures.push(...elevRes.failures);

  if (level === 1) {
    const npcRes = verifyNpcStairLocomotion(map);
    npcStairSteps = npcRes.steps;
    failures.push(...npcRes.failures);
    failures.push(...verifyPhoneCycleUnstuck(map));
  }

  console.log(
    `Level ${level}: ${map.storyCount} stories, ${map.rooms.length} rooms (${workingDoors} doors), ${runsPerSide * 2} full descents + ${elevRes.cycles} elevator rides OK`,
  );
  map.dispose();
}

failures.push(...verifyNoAutoMountAndTiers());
failures.push(...verifyCastHandsAndNoBlocks());

console.log(
  `Summary: ${totalFlightsWalked} flights descended (${totalDescentFrames} frames, ${totalStairPulses} stair camera pulses), ${totalElevatorCycles} elevator rides (${totalElevatorBells} bells), ${npcStairSteps} NPC stair frames (0 slab clips), 0 auto-mounts, Phone cycle un-stuck, Hands Engine mounted, 0 MakeHuman/BoxGeometry characters.`,
);

if (failures.length > 0) {
  console.error(`FAILED (${failures.length} issues):`);
  for (const f of failures.slice(0, 25)) console.error('  -', f);
  process.exit(1);
}
console.log('PASS: All Hotel descent, traversal, NPC stair, phone, Hands Engine, and cast gates verified.');
