import * as THREE from 'three';
import { CourseBox, WallMaterialKind } from './courseData';

export interface WallCandidate {
  boxId: string;
  faceId: string;
  normalX: number;
  normalZ: number;
  /** Signed distance from player center to wall surface */
  distance: number;
  /** Width of this wall face in meters */
  faceLength: number;
  boxTop: number;
  boxBot: number;
  contactX: number;
  contactZ: number;
  climbable: boolean;
  materialKind: WallMaterialKind;
}

export interface ClimbCandidate {
  boxId: string;
  faceId: string;
  normalX: number;
  normalZ: number;
  tangentX: number;
  tangentZ: number;
  contactX: number;
  contactZ: number;
  boxTop: number;
  boxBot: number;
  halfSpan: number;
  materialKind: WallMaterialKind;
}

export interface CollisionStepResult {
  grounded: boolean;
  hitCeiling: boolean;
  wallCandidate: WallCandidate | null;
  climbCandidate: ClimbCandidate | null;
  /** True when the supporting surface under the player is a stair tread/landing. */
  onStairs: boolean;
  /** Non-zero vertical step delta (meters) on frames where the player steps up/down a stair tread. */
  stairStepDeltaY: number;
  /** True if this collision step consumed the player's single-use A-button mount token. */
  consumedMountPress: boolean;
}

export interface LedgeCandidate {
  boxId: string;
  ledgeY: number;
  normalX: number;
  normalZ: number;
  contactX: number;
  contactZ: number;
  hangFeetPos: THREE.Vector3;
  standFeetPos: THREE.Vector3;
  materialKind: WallMaterialKind;
}

/**
 * Human-proportioned height thresholds (meters above supporting surface / feet)
 * measured at the moment of contact to pick the athletic traversal tier:
 *  - <= 0.50 m : KNEE HEIGHT AND UNDER  -> effortless auto step-up (no anim break, momentum untouched)
 *  - 0.50–1.10 m : WAIST HEIGHT         -> quick VAULT / car-hood SLIDE-OVER (momentum preserved, weapon ready)
 *  - 1.10–1.45 m : CHEST (BELOW SHOULDERS) -> fast STEP-UP SCRAMBLE (jump, leg up, stand — no two-hand pull)
 *  - > 1.45 m  : ABOVE SHOULDER HEIGHT  -> full PlayerKit 4-beat climb (reach -> load -> pull -> mantle)
 */
export const TRAVERSAL_THRESHOLDS = {
  kneeMaxM: 0.50,
  waistMaxM: 1.10,
  chestMaxM: 1.45,
} as const;

function isStairOrElevatorBox(id: string): boolean {
  return (
    id.startsWith('stair_') ||
    id.startsWith('annex_stair_') ||
    id.startsWith('elevator_')
  );
}

export type TraversalTier = 'none' | 'kneeStep' | 'vault' | 'chestStepUp';

export interface ActiveTraversalState {
  tier: TraversalTier;
  progress01: number;
  duration: number;
  isSlideOver: boolean;
  boxId: string;
  boxTop: number;
  relHeightM: number;
  contactX: number;
  contactZ: number;
  normalX: number;
  normalZ: number;
  dirX: number;
  dirZ: number;
  entrySpeed: number;
  /** True on the single frame a vault/step-up begins (consumed by WallRunEngine for audio). */
  justStarted: boolean;
  /** True on the single frame a vault/step-up completes (consumed by WallRunEngine for audio). */
  justEnded: boolean;
  /** Last completed or active tier for telemetry/verification. */
  lastTriggeredTier: TraversalTier;
  lastTriggeredHeightM: number;
}

// Internal zero-GC traversal controller state
const _tStartPos = new THREE.Vector3();
const _tMidPos = new THREE.Vector3();
const _tEndPos = new THREE.Vector3();
let _tTimer = 0;
let _tCooldown = 0;
let _tExitSpeed = 0;
let _tFarFloorY = 0;

const _activeTraversal: ActiveTraversalState = {
  tier: 'none',
  progress01: 0,
  duration: 0.34,
  isSlideOver: false,
  boxId: '',
  boxTop: 0,
  relHeightM: 0,
  contactX: 0,
  contactZ: 0,
  normalX: 0,
  normalZ: 1,
  dirX: 0,
  dirZ: -1,
  entrySpeed: 0,
  justStarted: false,
  justEnded: false,
  lastTriggeredTier: 'none',
  lastTriggeredHeightM: 0,
};

export function getActiveTraversalState(): Readonly<ActiveTraversalState> {
  return _activeTraversal;
}

export function resetActiveTraversalState(): void {
  _activeTraversal.tier = 'none';
  _activeTraversal.progress01 = 0;
  _activeTraversal.isSlideOver = false;
  _activeTraversal.boxId = '';
  _activeTraversal.justStarted = false;
  _activeTraversal.justEnded = false;
  _activeTraversal.lastTriggeredTier = 'none';
  _activeTraversal.lastTriggeredHeightM = 0;
  _tTimer = 0;
  _tCooldown = 0;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Find the highest supporting floor surface directly beneath (x, z) below maxY. */
export function findSupportingFloorY(
  x: number,
  z: number,
  maxY: number,
  playerRadius: number,
  boxes: readonly CourseBox[],
  ignoreBoxId?: string,
): number {
  let floorY = -Infinity;
  for (let i = 0; i < boxes.length; i++) {
    const fb = boxes[i];
    if (fb.id === ignoreBoxId || fb.pitchRad !== 0) continue;
    const fTop = fb.center.y + fb.halfExtents.y;
    if (fTop > maxY) continue;
    const fdx = x - fb.center.x;
    const fdz = z - fb.center.z;
    const flx = fdx * fb.cosYaw - fdz * fb.sinYaw;
    const flz = fdx * fb.sinYaw + fdz * fb.cosYaw;
    if (
      Math.abs(flx) <= fb.halfExtents.x + playerRadius * 0.45 &&
      Math.abs(flz) <= fb.halfExtents.z + playerRadius * 0.45
    ) {
      if (fTop > floorY) floorY = fTop;
    }
  }
  return floorY;
}

/** Verify unobstructed standing clearance at (x, footY, z) against all other boxes. */
export function isHeadroomClear(
  x: number,
  footY: number,
  z: number,
  playerRadius: number,
  clearanceH: number,
  boxes: readonly CourseBox[],
  ignoreBoxId?: string,
): boolean {
  for (let j = 0; j < boxes.length; j++) {
    const ob = boxes[j];
    if (ob.id === ignoreBoxId || ob.pitchRad !== 0) continue;
    const oTop = ob.center.y + ob.halfExtents.y;
    const oBot = ob.center.y - ob.halfExtents.y;
    if (oTop <= footY + 0.12 || oBot >= footY + clearanceH) continue;
    const odx = x - ob.center.x;
    const odz = z - ob.center.z;
    const olx = odx * ob.cosYaw - odz * ob.sinYaw;
    const olz = odx * ob.sinYaw + odz * ob.cosYaw;
    if (
      Math.abs(olx) <= ob.halfExtents.x + playerRadius * 0.65 &&
      Math.abs(olz) <= ob.halfExtents.z + playerRadius * 0.65
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Detect whether the player is contacting a waist-high (0.50–1.10 m) or
 * chest-high (1.10–1.45 m) obstacle and launch the matching fast traversal.
 */
function tryStartTieredTraversal(
  pos: THREE.Vector3,
  vel: THREE.Vector3,
  playerRadius: number,
  playerHeight: number,
  boxes: readonly CourseBox[],
  maxTraversalRelHeightM: number = TRAVERSAL_THRESHOLDS.chestMaxM,
): boolean {
  // Only vault / chest-step when upright (not ground-sliding or crouching)
  if (playerHeight < 1.48) return false;

  const horizSpeed = Math.hypot(vel.x, vel.z);
  if (horizSpeed < 0.45) return false;

  const moveDirX = vel.x / horizSpeed;
  const moveDirZ = vel.z / horizSpeed;

  const maxApproachDist = playerRadius + 0.40;
  let bestDist = Infinity;
  let bestBox: CourseBox | null = null;
  let bestWnx = 0;
  let bestWnz = 1;
  let bestContactX = 0;
  let bestContactZ = 0;
  let bestBoxDepth = 1;
  let bestRelH = 0;

  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (b.pitchRad !== 0 || isStairOrElevatorBox(b.id)) continue;
    const hx = b.halfExtents.x;
    const hy = b.halfExtents.y;
    const hz = b.halfExtents.z;
    if (hx < 0.25 || hz < 0.25) continue;

    const boxTop = b.center.y + hy;
    const boxBot = b.center.y - hy;
    // Skip ceilings or boxes completely above/below player
    if (boxBot > pos.y + 0.5 || boxTop <= pos.y + 0.25) continue;

    const dx = pos.x - b.center.x;
    const dz = pos.z - b.center.z;
    const lx = dx * b.cosYaw - dz * b.sinYaw;
    const lz = dx * b.sinYaw + dz * b.cosYaw;

    const cx = Math.max(-hx, Math.min(hx, lx));
    const cz = Math.max(-hz, Math.min(hz, lz));
    const vx = lx - cx;
    const vz = lz - cz;
    const dist = Math.hypot(vx, vz);

    if (dist < 1e-4 || dist > maxApproachDist) continue;

    const lnx = vx / dist;
    const lnz = vz / dist;
    const isXFace = Math.abs(lnx) >= Math.abs(lnz);
    const snapLnx = isXFace ? (lnx >= 0 ? 1 : -1) : 0;
    const snapLnz = isXFace ? 0 : lnz >= 0 ? 1 : -1;

    const wnx = snapLnx * b.cosYaw + snapLnz * b.sinYaw;
    const wnz = -snapLnx * b.sinYaw + snapLnz * b.cosYaw;

    // Must be heading generally into this face (not strictly perpendicular-only)
    const intoDot = -(moveDirX * wnx + moveDirZ * wnz);
    if (intoDot < 0.34) continue;
    const inwardSpeed = horizSpeed * intoDot;

    // Measure ledge top against player's body height at the supporting floor
    const floorBelow = findSupportingFloorY(pos.x, pos.z, pos.y + 0.25, playerRadius, boxes, b.id);
    const baseRefY =
      floorBelow > -Infinity && pos.y - floorBelow < 1.25 ? floorBelow : pos.y;
    const relH = boxTop - baseRefY;

    // Strictly above curb/step height (> 0.27 m) up to configured maxTraversalRelHeightM
    if (relH <= TRAVERSAL_THRESHOLDS.kneeMaxM || relH > maxTraversalRelHeightM) {
      continue;
    }

    const isWaist = relH <= TRAVERSAL_THRESHOLDS.waistMaxM;
    // Responsive hoist trigger at walk/jog or hop into any in-reach ledge
    const minInward = isWaist ? (vel.y > 0.6 ? 0.35 : 0.42) : (vel.y > 0.4 ? 0.35 : 0.42);
    if (inwardSpeed < minInward) continue;

    // Require player feet to be reasonably near approach height (not already standing on top)
    if (pos.y > boxTop - 0.22) continue;

    const localContactX = isXFace ? snapLnx * hx : cx;
    const localContactZ = isXFace ? cz : snapLnz * hz;
    const contactX = b.center.x + localContactX * b.cosYaw + localContactZ * b.sinYaw;
    const contactZ = b.center.z - localContactX * b.sinYaw + localContactZ * b.cosYaw;
    const boxDepth = isXFace ? hx * 2 : hz * 2;

    // Check headroom above the top lip
    const topCheckX = contactX - wnx * Math.min(boxDepth * 0.5, playerRadius + 0.42);
    const topCheckZ = contactZ - wnz * Math.min(boxDepth * 0.5, playerRadius + 0.42);
    if (!isHeadroomClear(topCheckX, boxTop, topCheckZ, playerRadius, 1.55, boxes, b.id)) {
      continue;
    }

    if (dist < bestDist) {
      bestDist = dist;
      bestBox = b;
      bestWnx = wnx;
      bestWnz = wnz;
      bestContactX = contactX;
      bestContactZ = contactZ;
      bestBoxDepth = boxDepth;
      bestRelH = relH;
    }
  }

  if (!bestBox) return false;

  const boxTop = bestBox.center.y + bestBox.halfExtents.y;
  const intoX = -bestWnx;
  const intoZ = -bestWnz;
  // Blend travel direction slightly toward box inward normal so player clears cleanly without losing tangential momentum
  let dirX = moveDirX * 0.55 + intoX * 0.45;
  let dirZ = moveDirZ * 0.55 + intoZ * 0.45;
  const dirLen = Math.hypot(dirX, dirZ) || 1;
  dirX /= dirLen;
  dirZ /= dirLen;

  const isWaist = bestRelH <= TRAVERSAL_THRESHOLDS.waistMaxM;
  _tStartPos.copy(pos);

  if (isWaist) {
    // TIER 2: WAIST HEIGHT (0.50–1.10 m) -> Quick VAULT / CAR-HOOD SLIDE-OVER!
    // Narrow barrier (<= 2.4 m deep): slide all the way up, across, and down the far side.
    // Wide deck (> 2.4 m deep): vault cleanly onto top with full momentum preserved.
    let doSlideOver = false;
    let farFloorY = pos.y;
    const farDist = bestBoxDepth + playerRadius + 0.46;
    const farX = bestContactX + intoX * farDist;
    const farZ = bestContactZ + intoZ * farDist;

    if (bestBoxDepth <= 2.45) {
      const fY = findSupportingFloorY(farX, farZ, boxTop - 0.15, playerRadius, boxes, bestBox.id);
      if (fY > -Infinity && boxTop - fY <= 2.2) {
        if (isHeadroomClear(farX, fY, farZ, playerRadius, 1.65, boxes, bestBox.id)) {
          doSlideOver = true;
          farFloorY = fY;
        }
      }
    }

    _tFarFloorY = farFloorY;
    const exitSpeed = Math.max(horizSpeed, doSlideOver ? 7.8 : 6.9);
    _tExitSpeed = exitSpeed;

    if (doSlideOver) {
      _tMidPos.set(
        bestContactX + intoX * (bestBoxDepth * 0.5),
        boxTop + 0.08,
        bestContactZ + intoZ * (bestBoxDepth * 0.5),
      );
      _tEndPos.set(farX, farFloorY, farZ);
      const spanM = Math.hypot(_tEndPos.x - _tStartPos.x, _tEndPos.z - _tStartPos.z);
      _activeTraversal.duration = THREE.MathUtils.clamp(spanM / exitSpeed, 0.21, 0.28);
    } else {
      const topStep = playerRadius + 0.56;
      _tMidPos.set(
        bestContactX + intoX * (topStep * 0.45),
        boxTop + 0.10,
        bestContactZ + intoZ * (topStep * 0.45),
      );
      _tEndPos.set(
        bestContactX + intoX * topStep,
        boxTop,
        bestContactZ + intoZ * topStep,
      );
      _activeTraversal.duration = 0.21;
    }

    _activeTraversal.tier = 'vault';
    _activeTraversal.isSlideOver = doSlideOver;
    _activeTraversal.lastTriggeredTier = 'vault';
  } else {
    // TIER 3: CHEST HEIGHT BELOW SHOULDERS (1.10–1.45 m) -> Fast STEP-UP SCRAMBLE!
    // Jump, leg up, one-hand support, stand — over in a fast beat (~0.24 s).
    const topStep = Math.min(bestBoxDepth - 0.22, playerRadius + 0.48);
    _tMidPos.set(
      bestContactX + intoX * (topStep * 0.38),
      boxTop + 0.09,
      bestContactZ + intoZ * (topStep * 0.38),
    );
    _tEndPos.set(
      bestContactX + intoX * Math.max(0.32, topStep),
      boxTop,
      bestContactZ + intoZ * Math.max(0.32, topStep),
    );
    _tExitSpeed = Math.max(horizSpeed * 0.92, 5.4);
    _tFarFloorY = boxTop;
    _activeTraversal.duration = 0.24;
    _activeTraversal.tier = 'chestStepUp';
    _activeTraversal.isSlideOver = false;
    _activeTraversal.lastTriggeredTier = 'chestStepUp';
  }

  _tTimer = 0;
  _activeTraversal.progress01 = 0;
  _activeTraversal.boxId = bestBox.id;
  _activeTraversal.boxTop = boxTop;
  _activeTraversal.relHeightM = bestRelH;
  _activeTraversal.contactX = bestContactX;
  _activeTraversal.contactZ = bestContactZ;
  _activeTraversal.normalX = bestWnx;
  _activeTraversal.normalZ = bestWnz;
  _activeTraversal.dirX = dirX;
  _activeTraversal.dirZ = dirZ;
  _activeTraversal.entrySpeed = horizSpeed;
  _activeTraversal.lastTriggeredHeightM = bestRelH;
  _activeTraversal.justStarted = true;
  _activeTraversal.justEnded = false;
  return true;
}

/**
 * Zero-allocation collision solver with multi-substep horizontal sweep,
 * height-tiered athletic traversal (knee auto-step, waist hood-slide vault,
 * chest fast step-up), and two-pass depenetration.
 * Mutates `pos` and `vel` in place.
 */
export function integrateAndResolveCourseCollision(
  pos: THREE.Vector3,
  vel: THREE.Vector3,
  dt: number,
  playerRadius: number,
  playerHeight: number,
  mountReach: number,
  boxes: readonly CourseBox[],
  maxTraversalRelHeightM: number = TRAVERSAL_THRESHOLDS.chestMaxM,
  wasGrounded = false,
  allowMount = false,
): CollisionStepResult {
  _activeTraversal.justStarted = false;
  _activeTraversal.justEnded = false;
  let consumedMountPress = false;

  if (_tCooldown > 0) {
    _tCooldown = Math.max(0, _tCooldown - dt);
  }

  // Defect #4 Law: Climbing, mounting, and hurdling/vaulting activate ONLY on an explicit A/Space press!
  // Walking into an obstacle without pressing A/Space NEVER triggers auto-mounting.
  // One press = one mount (consecutive hurdles require consecutive fresh presses).
  if (allowMount && _activeTraversal.tier === 'none' && _tCooldown <= 0) {
    if (tryStartTieredTraversal(pos, vel, playerRadius, playerHeight, boxes, maxTraversalRelHeightM)) {
      consumedMountPress = true;
    }
  }

  // Drive active VAULT or CHEST STEP-UP smoothly with preserved forward momentum!
  if (_activeTraversal.tier === 'vault' || _activeTraversal.tier === 'chestStepUp') {
    _tTimer += dt;
    const u = THREE.MathUtils.clamp(_tTimer / Math.max(0.05, _activeTraversal.duration), 0, 1);
    _activeTraversal.progress01 = u;

    if (_activeTraversal.tier === 'vault') {
      // One fast, smooth car-hood slide motion: up, across, down the other side (zero pause!)
      // Constant-feel horizontal glide using quadratic Bezier through _tMidPos
      const inv = 1 - u;
      pos.x = inv * inv * _tStartPos.x + 2 * inv * u * _tMidPos.x + u * u * _tEndPos.x;
      pos.z = inv * inv * _tStartPos.z + 2 * inv * u * _tMidPos.z + u * u * _tEndPos.z;

      if (_activeTraversal.isSlideOver) {
        // Rise swiftly to hood peak (0..0.38), glide flat across hood (0.38..0.68), drop cleanly off far side (0.68..1.0)
        if (u < 0.38) {
          const t = smoothstep(0, 0.38, u);
          pos.y = THREE.MathUtils.lerp(_tStartPos.y, _tMidPos.y, t);
        } else if (u < 0.68) {
          const t = (u - 0.38) / 0.30;
          pos.y = _tMidPos.y + Math.sin(t * Math.PI) * 0.035;
        } else {
          const t = smoothstep(0.68, 1.0, u);
          pos.y = THREE.MathUtils.lerp(_tMidPos.y, _tEndPos.y, t * t);
        }
      } else {
        const riseT = smoothstep(0, 0.62, u);
        const hopCrest = Math.sin(u * Math.PI) * 0.07;
        pos.y = THREE.MathUtils.lerp(_tStartPos.y, _tEndPos.y, riseT) + hopCrest;
      }

      // Preserve forward velocity throughout and on exit!
      vel.x = _activeTraversal.dirX * _tExitSpeed;
      vel.z = _activeTraversal.dirZ * _tExitSpeed;
      vel.y = _activeTraversal.isSlideOver && u > 0.72 ? -1.4 : 0;
    } else {
      // CHEST STEP-UP SCRAMBLE: jump -> high-knee leg up -> stand onto boxTop
      const riseT = smoothstep(0, 0.58, u);
      const stepT = smoothstep(0.16, 1.0, u);
      const kneePop = Math.sin(u * Math.PI) * 0.085;
      pos.x = THREE.MathUtils.lerp(_tStartPos.x, _tEndPos.x, stepT);
      pos.z = THREE.MathUtils.lerp(_tStartPos.z, _tEndPos.z, stepT);
      pos.y = THREE.MathUtils.lerp(_tStartPos.y, _tEndPos.y, riseT) + kneePop;

      vel.x = _activeTraversal.dirX * _tExitSpeed;
      vel.z = _activeTraversal.dirZ * _tExitSpeed;
      vel.y = 0;
    }

    if (u >= 1) {
      const wasSlideOver = _activeTraversal.isSlideOver;
      pos.copy(_tEndPos);
      vel.x = _activeTraversal.dirX * _tExitSpeed;
      vel.z = _activeTraversal.dirZ * _tExitSpeed;
      vel.y = 0;
      _activeTraversal.tier = 'none';
      _activeTraversal.progress01 = 0;
      _activeTraversal.justEnded = true;
      _tCooldown = 0.22;
      return {
        grounded: !wasSlideOver || pos.y <= _tFarFloorY + 0.06,
        hitCeiling: false,
        wallCandidate: null,
        climbCandidate: null,
        onStairs: false,
        stairStepDeltaY: 0,
        consumedMountPress,
      };
    }

    return {
      grounded: false,
      hitCeiling: false,
      wallCandidate: null,
      climbCandidate: null,
      onStairs: false,
      stairStepDeltaY: 0,
      consumedMountPress,
    };
  }

  const horizDisp = Math.hypot(vel.x, vel.z) * dt;
  const vertDisp = Math.abs(vel.y) * dt;
  const maxStep = playerRadius * 0.42;
  const subSteps = Math.max(
    1,
    Math.min(5, Math.ceil(Math.max(horizDisp / maxStep, vertDisp / 0.35))),
  );
  const subDt = dt / subSteps;

  let finalResult: CollisionStepResult = {
    grounded: false,
    hitCeiling: false,
    wallCandidate: null,
    climbCandidate: null,
    onStairs: false,
    stairStepDeltaY: 0,
    consumedMountPress: false,
  };

  let stepGrounded = wasGrounded;
  let stepAllowMount = allowMount;
  let totalStairDeltaY = 0;
  let anyOnStairs = false;
  let anyConsumedMount = false;
  for (let s = 0; s < subSteps; s++) {
    pos.x += vel.x * subDt;
    pos.z += vel.z * subDt;
    pos.y += vel.y * subDt;
    finalResult = resolveCourseCollision(
      pos,
      vel,
      playerRadius,
      playerHeight,
      mountReach,
      boxes,
      stepGrounded,
      stepAllowMount,
    );
    stepGrounded = finalResult.grounded;
    if (finalResult.onStairs) anyOnStairs = true;
    totalStairDeltaY += finalResult.stairStepDeltaY;
    if (finalResult.consumedMountPress) {
      anyConsumedMount = true;
      stepAllowMount = false; // Single-use token: never chain consecutive mounts/hurdles on one press!
    }
  }

  finalResult.onStairs = anyOnStairs;
  finalResult.stairStepDeltaY = totalStairDeltaY;
  finalResult.consumedMountPress = anyConsumedMount;
  return finalResult;
}

/**
 * Zero-allocation single-step collision solver for oriented boxes, sloped recovery ramps,
 * knee-height (<= 0.50 m) seamless auto step-up, smooth downward stair step-snap, and
 * runnable/climbable wall-face detection.
 * Mutates `pos` and `vel` in place.
 */
export function resolveCourseCollision(
  pos: THREE.Vector3,
  vel: THREE.Vector3,
  playerRadius: number,
  playerHeight: number,
  mountReach: number,
  boxes: readonly CourseBox[],
  wasGrounded = false,
  allowMount = false,
): CollisionStepResult {
  let grounded = false;
  let hitCeiling = false;
  let bestWall: WallCandidate | null = null;
  let bestWallScore = Infinity;
  let bestClimb: ClimbCandidate | null = null;
  let bestClimbScore = Infinity;
  let onStairs = false;
  let consumedMountPress = false;
  const entryY = pos.y;

  const r = playerRadius;
  const maxDetect = r + mountReach;

  // 1. Floor / Ramp / Ceiling pass + downward stair step-snap
  let bestGroundY = -Infinity;
  let bestGroundIsStair = false;
  let bestStepDownY = -Infinity;
  let bestStepDownIsStair = false;
  const allowStepDown = wasGrounded && vel.y <= 0.15;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    const dx = pos.x - b.center.x;
    const dz = pos.z - b.center.z;

    const lx = dx * b.cosYaw - dz * b.sinYaw;
    const lz = dx * b.sinYaw + dz * b.cosYaw;

    const hx = b.halfExtents.x;
    const hy = b.halfExtents.y;
    const hz = b.halfExtents.z;

    if (b.pitchRad !== 0) {
      const effHz = hz * b.cosPitch + hy * Math.abs(b.sinPitch);
      if (Math.abs(lx) <= hx + r * 0.45 && Math.abs(lz) <= effHz + r * 0.45) {
        const topY = b.center.y + (hy - lz * b.sinPitch) / b.cosPitch;
        if (pos.y <= topY + 0.42 && pos.y >= topY - 0.65 && vel.y <= 2.2) {
          if (topY > bestGroundY) {
            bestGroundY = topY;
            bestGroundIsStair = isStairOrElevatorBox(b.id);
          }
        }
      }
      continue;
    }

    const boxTop = b.center.y + hy;
    const boxBot = b.center.y - hy;
    const isStair = b.id.startsWith('stair_') || b.id.startsWith('annex_stair_');

    if (Math.abs(lx) <= hx + r * 0.36 && Math.abs(lz) <= hz + r * 0.36) {
      if (pos.y <= boxTop + 0.045 && pos.y >= boxTop - 0.34 && vel.y <= 0.8) {
        if (boxTop > bestGroundY) {
          bestGroundY = boxTop;
          bestGroundIsStair = isStair;
        }
      } else if (
        allowStepDown &&
        pos.y > boxTop + 0.045 &&
        pos.y <= boxTop + 0.42
      ) {
        if (boxTop > bestStepDownY) {
          bestStepDownY = boxTop;
          bestStepDownIsStair = isStair;
        }
      }
      const headY = pos.y + playerHeight;
      if (headY >= boxBot && headY <= boxBot + 0.35 && vel.y > 0) {
        pos.y = boxBot - playerHeight;
        vel.y = 0;
        hitCeiling = true;
      }
    }
  }

  if (bestGroundY > -Infinity) {
    pos.y = bestGroundY;
    if (vel.y < 0) vel.y = 0;
    grounded = true;
    onStairs = bestGroundIsStair;
  } else if (bestStepDownY > -Infinity) {
    pos.y = bestStepDownY;
    if (vel.y < 0) vel.y = 0;
    grounded = true;
    onStairs = bestStepDownIsStair;
  }

  // 2. Two-pass Horizontal Wall Push-Out + Knee Auto-Step-Up (<= 0.50 m) + Runnable/Climbable Face Detection
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (b.pitchRad !== 0) continue;

      const hy = b.halfExtents.y;
      const boxBot = b.center.y - hy;
      const boxTop = b.center.y + hy;

      if (pos.y >= boxTop - 0.14 || pos.y + playerHeight <= boxBot + 0.12) {
        continue;
      }

      const dx = pos.x - b.center.x;
      const dz = pos.z - b.center.z;
      const lx = dx * b.cosYaw - dz * b.sinYaw;
      const lz = dx * b.sinYaw + dz * b.cosYaw;

      const hx = b.halfExtents.x;
      const hz = b.halfExtents.z;

      const cx = Math.max(-hx, Math.min(hx, lx));
      const cz = Math.max(-hz, Math.min(hz, lz));

      const vx = lx - cx;
      const vz = lz - cz;
      let dist = Math.hypot(vx, vz);

      let lnx = 0;
      let lnz = 0;
      let pen = 0;

      if (dist < 1e-5) {
        const penX = hx - Math.abs(lx);
        const penZ = hz - Math.abs(lz);
        if (penX < penZ) {
          lnx = lx >= 0 ? 1 : -1;
          pen = penX + r;
        } else {
          lnz = lz >= 0 ? 1 : -1;
          pen = penZ + r;
        }
        dist = 0;
      } else {
        lnx = vx / dist;
        lnz = vz / dist;
        if (dist < r) {
          pen = r - dist;
        }
      }

      const wnx = lnx * b.cosYaw + lnz * b.sinYaw;
      const wnz = -lnx * b.sinYaw + lnz * b.cosYaw;

      // Defect #3 & #4 Law:
      //  - Stair treads (stair_ / annex_stair_) and tiny thresholds (<= 0.28 m) step seamlessly without a button press!
      //  - Any furniture/curb/knee-height obstacle (0.28..0.50 m) ONLY steps up when A/Space is pressed (`allowMount`),
      //    so walking into beds, desks, armchairs, or bathtubs NEVER glitches the player onto them!
      const stepDeltaY = boxTop - pos.y;
      const isStairStep = b.id.startsWith('stair_') || b.id.startsWith('annex_stair_');
      const freeStepAllowed = isStairStep || stepDeltaY <= 0.28;
      const maxAllowedStepY = freeStepAllowed ? 0.32 : allowMount ? TRAVERSAL_THRESHOLDS.kneeMaxM : 0;
      if (
        pen > 0 &&
        stepDeltaY > 0.02 &&
        stepDeltaY <= maxAllowedStepY &&
        vel.y <= 3.5
      ) {
        const vn = vel.x * wnx + vel.z * wnz;
        if (vn < -0.15) {
          const stepTestX = pos.x - wnx * (pen + 0.08);
          const stepTestZ = pos.z - wnz * (pen + 0.08);
          if (isHeadroomClear(stepTestX, boxTop, stepTestZ, r, playerHeight * 0.9, boxes, b.id)) {
            pos.y = boxTop;
            if (vel.y < 0) vel.y = 0;
            grounded = true;
            if (isStairStep) {
              onStairs = true;
            } else if (!freeStepAllowed) {
              pos.x -= wnx * (pen + 0.14);
              pos.z -= wnz * (pen + 0.14);
              consumedMountPress = true;
              _activeTraversal.lastTriggeredTier = 'kneeStep';
              _activeTraversal.lastTriggeredHeightM = stepDeltaY;
            }
            continue;
          }
        }
      }

      if (pen > 0) {
        pos.x += wnx * pen;
        pos.z += wnz * pen;
        const vn = vel.x * wnx + vel.z * wnz;
        if (vn < 0) {
          vel.x -= wnx * vn;
          vel.z -= wnz * vn;
        }
        dist = r;
      }

      if (pass === 1) {
        const isXFace = Math.abs(lnx) >= Math.abs(lnz);
        const faceLength = isXFace ? hz * 2 : hx * 2;
        const snapLnx = isXFace ? (lnx >= 0 ? 1 : -1) : 0;
        const snapLnz = isXFace ? 0 : lnz >= 0 ? 1 : -1;
        const fnx = snapLnx * b.cosYaw + snapLnz * b.sinYaw;
        const fnz = -snapLnx * b.sinYaw + snapLnz * b.cosYaw;
        const localContactX = isXFace ? snapLnx * hx : cx;
        const localContactZ = isXFace ? cz : snapLnz * hz;
        const contactX =
          b.center.x + localContactX * b.cosYaw + localContactZ * b.sinYaw;
        const contactZ =
          b.center.z - localContactX * b.sinYaw + localContactZ * b.cosYaw;
        const faceId = `${b.id}:${isXFace ? (snapLnx > 0 ? 'px' : 'nx') : snapLnz > 0 ? 'pz' : 'nz'}`;

        if (
          b.runnable &&
          dist <= maxDetect &&
          pos.y >= boxBot - 0.15 &&
          pos.y <= boxTop - 0.25 &&
          faceLength >= 3.0
        ) {
          if (dist < bestWallScore) {
            bestWallScore = dist;
            bestWall = {
              boxId: b.id,
              faceId,
              normalX: fnx,
              normalZ: fnz,
              distance: dist,
              faceLength,
              boxTop,
              boxBot,
              contactX,
              contactZ,
              climbable: Boolean(b.climbable),
              materialKind: b.materialKind,
            };
          }
        }

        if (
          b.climbable &&
          dist <= r + 0.56 &&
          pos.y >= boxBot - 0.35 &&
          pos.y <= boxTop - 0.50 &&
          faceLength >= 2.0
        ) {
          if (dist < bestClimbScore) {
            bestClimbScore = dist;
            const tx = -fnz;
            const tz = fnx;
            bestClimb = {
              boxId: b.id,
              faceId,
              normalX: fnx,
              normalZ: fnz,
              tangentX: tx,
              tangentZ: tz,
              contactX,
              contactZ,
              boxTop,
              boxBot,
              halfSpan: faceLength * 0.5 - 0.35,
              materialKind: b.materialKind,
            };
          }
        }
      }
    }
  }

  return {
    grounded,
    hitCeiling,
    wallCandidate: bestWall,
    climbCandidate: bestClimb,
    onStairs,
    stairStepDeltaY: onStairs ? pos.y - entryY : 0,
    consumedMountPress,
  };
}

/**
 * TIER 4 — ABOVE SHOULDER HEIGHT (> 1.45 m) ONLY:
 * Detects a grabbable ledge top edge strictly above shoulder height relative
 * to the player's body / supporting surface, returning exact hang & mantle-stand
 * coordinates for PlayerKit's full 4-beat climb (reach -> load -> pull -> mantle).
 * Nothing <= 1.45 m is ever eligible for a full climb.
 */
export function detectLedgeGrabCandidate(
  pos: THREE.Vector3,
  lookDirX: number,
  lookDirZ: number,
  playerRadius: number,
  playerHeight: number,
  boxes: readonly CourseBox[],
  options?: {
    minRelLedgeHeightM?: number;
    maxRelLedgeHeightM?: number;
    minEdgeDeltaY?: number;
    maxReachHoriz?: number;
  },
): LedgeCandidate | null {
  // Never trigger a climb while executing or exiting a waist vault
  if (_activeTraversal.tier !== 'none' || _tCooldown > 0.08) {
    return null;
  }

  let bestScore = Infinity;
  let best: LedgeCandidate | null = null;

  const maxReachHoriz = options?.maxReachHoriz ?? playerRadius + 0.62;
  const minEdgeY = pos.y + (options?.minEdgeDeltaY ?? 0.28);
  const maxEdgeY = pos.y + Math.min(playerHeight + 0.87, options?.maxRelLedgeHeightM ?? playerHeight + 0.87);
  const minRelLedgeHeightM = options?.minRelLedgeHeightM ?? TRAVERSAL_THRESHOLDS.chestMaxM;

  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (b.pitchRad !== 0 || isStairOrElevatorBox(b.id)) continue;

    const hx = b.halfExtents.x;
    const hy = b.halfExtents.y;
    const hz = b.halfExtents.z;
    if (hx < 0.35 || hz < 0.35) continue;

    const boxTop = b.center.y + hy;
    if (boxTop < minEdgeY || boxTop > maxEdgeY) continue;

    const dx = pos.x - b.center.x;
    const dz = pos.z - b.center.z;
    const lx = dx * b.cosYaw - dz * b.sinYaw;
    const lz = dx * b.sinYaw + dz * b.cosYaw;

    const cx = Math.max(-hx, Math.min(hx, lx));
    const cz = Math.max(-hz, Math.min(hz, lz));

    const vx = lx - cx;
    const vz = lz - cz;
    const dist = Math.hypot(vx, vz);

    // Must be just outside the ledge face within arm's reach
    if (dist < playerRadius * 0.30 || dist > maxReachHoriz) continue;

    const lnx = vx / dist;
    const lnz = vz / dist;

    // Snap cleanly to the nearest straight edge normal when near a face
    const isXFace = Math.abs(lnx) >= Math.abs(lnz);
    const snapLnx = isXFace ? (lnx >= 0 ? 1 : -1) : 0;
    const snapLnz = isXFace ? 0 : lnz >= 0 ? 1 : -1;

    const wnx = snapLnx * b.cosYaw + snapLnz * b.sinYaw;
    const wnz = -snapLnx * b.sinYaw + snapLnz * b.cosYaw;

    // Player must be looking generally toward the ledge
    const facingDot = -(lookDirX * wnx + lookDirZ * wnz);
    if (facingDot < 0.22) continue;

    // World contact point right on top of the edge lip
    const localContactX = isXFace ? snapLnx * hx : cx;
    const localContactZ = isXFace ? cz : snapLnz * hz;
    const contactX =
      b.center.x + localContactX * b.cosYaw + localContactZ * b.sinYaw;
    const contactZ =
      b.center.z - localContactX * b.sinYaw + localContactZ * b.cosYaw;

    const hangX = contactX + wnx * (playerRadius + 0.04);
    const hangZ = contactZ + wnz * (playerRadius + 0.04);

    // Find supporting floor directly below hang spot so we measure ledge height against player's body
    const floorBelowY = findSupportingFloorY(
      hangX,
      hangZ,
      boxTop - 0.35,
      playerRadius,
      boxes,
      b.id,
    );

    // Height gate (> 1.10m for window law, > 1.45m for legacy PlayerKit):
    const baseRefY =
      floorBelowY > -Infinity && pos.y - floorBelowY < 1.35 ? floorBelowY : pos.y;
    const relLedgeHeight = boxTop - baseRefY;
    if (relLedgeHeight <= minRelLedgeHeightM) {
      continue;
    }

    // Eye-at-lip height is boxTop - 1.72, clamped above supporting floor so feet never sink underground
    let hangY = boxTop - 1.72;
    if (floorBelowY > -Infinity) {
      hangY = Math.max(hangY, floorBelowY);
    }

    const boxDepth = isXFace ? hx * 2 : hz * 2;
    const inwardStep = Math.min(playerRadius + 0.40, Math.max(0.32, boxDepth - 0.24));

    const hangFeetPos = new THREE.Vector3(hangX, hangY, hangZ);
    const standFeetPos = new THREE.Vector3(
      contactX - wnx * inwardStep,
      boxTop,
      contactZ - wnz * inwardStep,
    );

    // Verify unobstructed standing headroom on top of the platform/building
    if (!isHeadroomClear(standFeetPos.x, boxTop, standFeetPos.z, playerRadius, 1.65, boxes, b.id)) {
      continue;
    }

    const score = dist + Math.abs(boxTop - (pos.y + 1.52)) * 0.45 - facingDot * 0.25;
    if (score < bestScore) {
      bestScore = score;
      best = {
        boxId: b.id,
        ledgeY: boxTop,
        normalX: wnx,
        normalZ: wnz,
        contactX,
        contactZ,
        hangFeetPos,
        standFeetPos,
        materialKind: b.materialKind,
      };
    }
  }

  return best;
}
