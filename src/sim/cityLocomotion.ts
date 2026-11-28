import * as THREE from 'three';
import { DEFAULT_PLAYER_CONFIG } from '../fps/playerConfig';
import { CollisionWorld, WallFaceCandidate } from './mapData';

/**
 * CITY LOCOMOTION — the wall-run lab's movement model as the general
 * on-foot locomotion for the open city (Lotty's order, Nov 28, 2026:
 * "make sure we are using the wall run mechanics for in general running
 * and walking and jumping in the city").
 *
 * Every feel number comes from DEFAULT_PLAYER_CONFIG (src/fps/playerConfig.ts)
 * — the exact config the lab's PlayerKit runs with, tuned by Lotty in
 * Studio. Nothing here invents new tuning. The state machine mirrors
 * src/fps/playerKit.ts section by section:
 *
 *   - Ground: exponential damp toward wish-dir * maxSpeed with
 *     movement.groundAccel / groundDecel (kit §2, ground branch).
 *   - Air: momentum-preserving steering — above max speed, aligned input
 *     keeps the launch speed (only airDrag bleeds it); damp with
 *     movement.airAccel / airDrag (kit §2, air branch). This is what lets
 *     wall-leap momentum survive the gap to the next wall.
 *   - Gravity: kit §3 phases — full gravity while rising, 0.72x hang at
 *     the apex, then an exponential fall multiplier up to
 *     movement.fallGravityMaxMult.
 *   - Jump: movement.jumpLoadDuration coil (camera dips by
 *     movement.jumpLoadEyeDip), then launch at movement.jumpVelocity,
 *     with the kit's sprint surge (+2.4 along wish dir) and lateral
 *     burst (+3.1 in the strafe direction, jumpVelocity * 1.07).
 *   - Wall-run: mount while airborne + sprinting alongside a building
 *     wall (CollisionWorld.queryWallCandidate), entry angle <=
 *     wallRun.entryMaxAngleDeg vs the wall tangent, speed >=
 *     wallRun.entryMinSpeed * 0.72 (kit §4 mount test). Run speed =
 *     clamp(max(minRunSpeed, entrySpeed * mountSpeedBoost), ..) decaying
 *     by speedDecayPerSec; gravity is wallRun.wallGravity scaled by the
 *     kit's (0.65 + frac * 1.05) arc. THE 4-SECOND LAW: at
 *     wallRun.maxDurationSec the run ends into a wall slide (kit §2
 *     wallRun branch) — slide gravity wallRun.slideGravity capped at
 *     slideTerminalSpeed, tangent damped by slideTangentDrag; jump out
 *     of a slide is the kit POWER BOUNCE (slideBounceUpBase +
 *     downSpeed * slideBounceDownConversion, forward
 *     slideBounceForwardSpeed, outward slideBounceOutwardSpeed).
 *   - Wall jump: wallRun.leapLoadDuration coil, then tangent speed =
 *     max(wallRunSpeed, sprintSpeed) + wallRun.leapForwardBoost with
 *     wallRun.leapOutwardSpeed outward and wallRun.leapUpVelocity up —
 *     CHAIN VELOCITY: the leap leaves faster than the run that fed it,
 *     and the next mount clamps to wallRun.maxRunSpeed while the leap
 *     boost stacks again, so wall-to-wall chains keep their pace.
 *   - Landing: kit §3 impact curve — landDipY = -0.155 * heavyImpact,
 *     springing back with damp lambda 12.5 (no flat stick-landings).
 *   - TILT LAW: while wall-running the camera rolls by
 *     wallSide * wallRun.cameraRollRad (wallSlide: slideCameraRollRad),
 *     damped at lambda 10.5 exactly like the kit's wallCamRoll. wallSide
 *     uses the kit's convention (rightDot = normal . cameraRight;
 *     wallSide = rightDot >= 0 ? -1 : 1) and DrivingEngine applies the
 *     value with camera.rotateZ after lookAt, so the weapon viewmodel —
 *     a camera child — tilts with the camera.
 *
 * NOT ported (kit features outside this order): ground slide, wall
 * run-up, arm climb, ledge grab/mantle. Head-on sprint contact with a
 * wall therefore just stops at the wall (resolveCircle), matching the
 * kit's entry-angle law (a head-on velocity is ~90deg off the tangent,
 * far outside the 68deg mount cone).
 *
 * The module owns no position state: DrivingEngine passes a LocoBody
 * (its walkPos / walkVel / walkVy) in each frame. step() runs the
 * velocity + integration + wall logic against the city's ground model;
 * the engine then computes groundY with its existing terrain / road /
 * station / vault logic and calls resolveGround() to land/snap.
 */

const MV = DEFAULT_PLAYER_CONFIG.movement;
const WR = DEFAULT_PLAYER_CONFIG.wallRun;

export interface LocoInputFrame {
  /** -1..1, + = forward (city: input.throttle - input.brake). */
  moveFwd: number;
  /** -1..1, + = left (city steer convention). */
  moveStrafe: number;
  /** Shift held, or gamepad sprint (LS-click latch / full stick tilt). */
  sprint: boolean;
  /** Edge-triggered jump (the engine's walkJumpQueued). */
  jumpPressed: boolean;
  /** Unit look-forward in world XZ (city convention). */
  fwdX: number;
  fwdZ: number;
  /** Unit look-left in world XZ (city convention). */
  leftX: number;
  leftZ: number;
  /** False on station floors and inside the Ark vault. */
  allowWallRun: boolean;
}

export interface LocoBody {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  vy: number;
}

export type CityWallMode = 'none' | 'wallRun' | 'wallSlide';

export class CityLocomotion {
  private _grounded = true;
  private _wallMode: CityWallMode = 'none';

  // Wall-run state (kit field names kept where practical)
  private wallNormalX = 0;
  private wallNormalZ = 0;
  private wallTangentX = 0;
  private wallTangentZ = 0;
  private wallSide = 0;
  private wallFaceId = '';
  private wallRunTimer = 0;
  private wallRunSpeed = 0;
  private wallSlideTimer = 0;
  private wallPullAwayTimer = 0;
  private lastDismountFaceId = '';
  private sameWallCooldown = 0;

  // Vertical / air state
  private airFallTimer = 0;
  private airSprintActive = false;

  // Jump load coils (kit: jumpLoadTimer / wallJumpLoadTimer, -1 = idle)
  private jumpLoadTimer = -1;
  private wallJumpLoadTimer = -1;

  // Camera feel state
  private landDipY = 0;
  private jumpLoadCamDip = 0;
  private wallCamRoll = 0;
  private blendWallRun = 0;
  private blendWallSlide = 0;

  get grounded(): boolean {
    return this._grounded;
  }

  get wallMode(): CityWallMode {
    return this._wallMode;
  }

  /** Combined eye-height offset: landing compression + jump-load dip. */
  get eyeDip(): number {
    return this.landDipY + this.jumpLoadCamDip;
  }

  /** Camera roll (radians) for the Tilt Law; apply with camera.rotateZ. */
  get camRoll(): number {
    return this.wallCamRoll;
  }

  /** 0..1 wall-run blend (drives the kit's wallRun.fovBonusDeg surge). */
  get wallRunBlend(): number {
    return this.blendWallRun;
  }

  get fovBonusDeg(): number {
    return this.blendWallRun * WR.fovBonusDeg;
  }

  /** Clear all locomotion state (called on every walk-mode entry). */
  reset(): void {
    this._grounded = true;
    this._wallMode = 'none';
    this.wallNormalX = 0;
    this.wallNormalZ = 0;
    this.wallTangentX = 0;
    this.wallTangentZ = 0;
    this.wallSide = 0;
    this.wallFaceId = '';
    this.wallRunTimer = 0;
    this.wallRunSpeed = 0;
    this.wallSlideTimer = 0;
    this.wallPullAwayTimer = 0;
    this.lastDismountFaceId = '';
    this.sameWallCooldown = 0;
    this.airFallTimer = 0;
    this.airSprintActive = false;
    this.jumpLoadTimer = -1;
    this.wallJumpLoadTimer = -1;
    this.landDipY = 0;
    this.jumpLoadCamDip = 0;
    this.wallCamRoll = 0;
    this.blendWallRun = 0;
    this.blendWallSlide = 0;
  }

  private exitWallMode(): void {
    // Kit exitWallMode: leaving a face arms the same-wall cooldown.
    if (this.wallFaceId) {
      this.lastDismountFaceId = this.wallFaceId;
      this.sameWallCooldown = WR.sameWallCooldownSec;
    }
    this._wallMode = 'none';
    this.wallSide = 0;
    this.wallFaceId = '';
    this.wallRunTimer = 0;
    this.wallSlideTimer = 0;
    this.wallPullAwayTimer = 0;
    this.wallJumpLoadTimer = -1;
  }

  private launchGroundJump(body: LocoBody, input: LocoInputFrame): void {
    // Kit executeGroundJumpLaunch (non-slide path).
    const strafe = input.moveStrafe;
    const lateralSign = Math.abs(strafe) > 0.35 ? Math.sign(strafe) : 0;
    const springSprint = input.sprint;
    if (springSprint && Math.abs(input.moveFwd) + Math.abs(strafe) > 0.1) {
      // Superhero forward/directional velocity surge off ground spring
      let dx = input.fwdX * input.moveFwd + input.leftX * strafe;
      let dz = input.fwdZ * input.moveFwd + input.leftZ * strafe;
      const len = Math.hypot(dx, dz);
      if (len > 0.001) {
        dx /= len;
        dz /= len;
        body.vx += dx * 2.4;
        body.vz += dz * 2.4;
      }
    }
    if (lateralSign !== 0) {
      // Extra sideways lateral burst across wide gaps — in the strafe
      // direction (city strafe + is left, and leftX/leftZ point left).
      body.vx += input.leftX * lateralSign * 3.1;
      body.vz += input.leftZ * lateralSign * 3.1;
    }
    if (springSprint || lateralSign !== 0) {
      this.airSprintActive = true;
    }
    this._grounded = false;
    this.airFallTimer = 0;
    this.jumpLoadTimer = -1;
    body.vy = lateralSign !== 0 ? MV.jumpVelocity * 1.07 : MV.jumpVelocity;
  }

  private launchWallJump(body: LocoBody): void {
    // Kit executeWallJumpLaunch('wallRun') — the chain-velocity leap.
    const boostSpeed = Math.max(this.wallRunSpeed, MV.sprintSpeed) + WR.leapForwardBoost;
    body.vx = this.wallTangentX * boostSpeed + this.wallNormalX * WR.leapOutwardSpeed;
    body.vz = this.wallTangentZ * boostSpeed + this.wallNormalZ * WR.leapOutwardSpeed;
    body.vy = WR.leapUpVelocity;
    this.airFallTimer = 0;
    this.airSprintActive = true;
    this._grounded = false;
    this.exitWallMode();
  }

  private launchSlideBounce(body: LocoBody): void {
    // Kit wall-slide POWER BOUNCE: downward slide momentum converts up.
    const downSpeed = Math.max(0, -body.vy);
    const bounceUp = WR.slideBounceUpBase + downSpeed * WR.slideBounceDownConversion;
    const launchFwd = Math.max(this.wallRunSpeed, WR.slideBounceForwardSpeed);
    body.vx = this.wallTangentX * launchFwd + this.wallNormalX * WR.slideBounceOutwardSpeed;
    body.vz = this.wallTangentZ * launchFwd + this.wallNormalZ * WR.slideBounceOutwardSpeed;
    body.vy = bounceUp;
    this.airFallTimer = 0;
    this.airSprintActive = true;
    this._grounded = false;
    this.exitWallMode();
  }

  /**
   * Velocity + integration + wall logic for one frame. Mutates `body`.
   * The engine computes groundY afterwards and calls resolveGround().
   */
  step(dt: number, input: LocoInputFrame, body: LocoBody, world: CollisionWorld): void {
    if (this.sameWallCooldown > 0) {
      this.sameWallCooldown = Math.max(0, this.sameWallCooldown - dt);
    }

    const moveFwd = THREE.MathUtils.clamp(input.moveFwd, -1, 1);
    const moveStrafe = THREE.MathUtils.clamp(input.moveStrafe, -1, 1);
    const hasInput = Math.abs(moveFwd) > 0.01 || Math.abs(moveStrafe) > 0.01;
    const moveMag = Math.hypot(moveFwd, moveStrafe);

    // Wish direction in world XZ (unnormalized kit-style: components are
    // the raw inputs; normalized only if longer than 1).
    let wishX = input.fwdX * moveFwd + input.leftX * moveStrafe;
    let wishZ = input.fwdZ * moveFwd + input.leftZ * moveStrafe;
    const wishLen = Math.hypot(wishX, wishZ);
    if (wishLen > 1) {
      wishX /= wishLen;
      wishZ /= wishLen;
    }

    // Sprint state (kit: isSprinting / airSprintActive bookkeeping)
    const hasSprintDir =
      moveFwd > 0.1 || (input.sprint && moveMag > 0.16 && moveFwd > -0.32);
    const isSprinting = input.sprint && hasSprintDir;
    if (this._grounded) {
      this.airSprintActive = isSprinting;
    } else if (!hasSprintDir && !input.sprint) {
      this.airSprintActive = false;
    }
    const maxSpeed = isSprinting ? MV.sprintSpeed : MV.walkSpeed;

    // -------------------------------------------------------------------
    // 1. JUMP INPUT + LOAD COILS (kit §1)
    // -------------------------------------------------------------------
    if (input.jumpPressed) {
      if (this._wallMode === 'wallRun') {
        if (this.wallJumpLoadTimer < 0 && WR.leapLoadDuration > 0.01) {
          this.wallJumpLoadTimer = 0;
        } else {
          this.launchWallJump(body);
        }
      } else if (this._wallMode === 'wallSlide') {
        this.launchSlideBounce(body);
      } else if (this._grounded) {
        if (this.jumpLoadTimer < 0 && MV.jumpLoadDuration > 0.01) {
          this.jumpLoadTimer = 0;
        } else {
          this.launchGroundJump(body, input);
        }
      }
    }

    if (this.wallJumpLoadTimer >= 0) {
      if (this._wallMode !== 'wallRun') {
        this.wallJumpLoadTimer = -1;
      } else {
        this.wallJumpLoadTimer += dt;
        if (this.wallJumpLoadTimer >= WR.leapLoadDuration) {
          this.wallJumpLoadTimer = -1;
          this.launchWallJump(body);
        }
      }
    }

    if (this.jumpLoadTimer >= 0) {
      if (this._wallMode !== 'none') {
        this.jumpLoadTimer = -1;
      } else if (!this._grounded) {
        // Stepped off a ledge while loading -> launch cleanly (kit rule)
        this.launchGroundJump(body, input);
      } else {
        this.jumpLoadTimer += dt;
        if (this.jumpLoadTimer >= MV.jumpLoadDuration) {
          this.launchGroundJump(body, input);
        }
      }
    }

    // -------------------------------------------------------------------
    // 2. VELOCITY BY STATE (kit §2)
    // -------------------------------------------------------------------
    if (this._wallMode === 'wallRun') {
      this.wallRunTimer += dt;
      this.wallRunSpeed = Math.max(4.8, this.wallRunSpeed - WR.speedDecayPerSec * dt);

      // Gentle plateau arc early, subtle drop-off as the 4s law expires
      const frac = THREE.MathUtils.clamp(this.wallRunTimer / WR.maxDurationSec, 0, 1);
      const gravScale = 0.65 + frac * 1.05;
      body.vy -= WR.wallGravity * gravScale * dt;

      // Press gently into the wall face so contact stays locked
      body.vx = this.wallTangentX * this.wallRunSpeed - this.wallNormalX * 1.4;
      body.vz = this.wallTangentZ * this.wallRunSpeed - this.wallNormalZ * 1.4;

      // THE 4-SECOND LAW: no jump by maxDurationSec -> wall slide
      if (this.wallRunTimer >= WR.maxDurationSec) {
        this._wallMode = 'wallSlide';
        this.wallSlideTimer = 0;
        this.wallPullAwayTimer = 0;
      }
    } else if (this._wallMode === 'wallSlide') {
      this.wallSlideTimer += dt;
      this.wallRunSpeed = THREE.MathUtils.damp(this.wallRunSpeed, 0.5, WR.slideTangentDrag, dt);
      body.vy = Math.max(-WR.slideTerminalSpeed, body.vy - WR.slideGravity * dt);
      body.vx = this.wallTangentX * this.wallRunSpeed - this.wallNormalX * 1.1;
      body.vz = this.wallTangentZ * this.wallRunSpeed - this.wallNormalZ * 1.1;

      // Escapable slide: pulling strongly away from the wall drops off
      const wishAway = wishX * this.wallNormalX + wishZ * this.wallNormalZ;
      if (wishAway > 0.55) {
        this.wallPullAwayTimer += dt;
      } else {
        this.wallPullAwayTimer = 0;
      }
      if (this.wallPullAwayTimer > 0.14) {
        body.vx += this.wallNormalX * 3.4;
        body.vz += this.wallNormalZ * 3.4;
        this.exitWallMode();
      }
    } else if (this._grounded) {
      const tx = hasInput ? wishX * maxSpeed : 0;
      const tz = hasInput ? wishZ * maxSpeed : 0;
      const accel = hasInput ? MV.groundAccel : MV.groundDecel;
      body.vx = THREE.MathUtils.damp(body.vx, tx, accel, dt);
      body.vz = THREE.MathUtils.damp(body.vz, tz, accel, dt);
    } else if (hasInput) {
      // Air steering: preserve superhuman wall-leap / sprint-jump
      // momentum across large gaps instead of clamping to maxSpeed.
      let dx = wishX;
      let dz = wishZ;
      const dLen = Math.hypot(dx, dz);
      if (dLen > 0.001) {
        dx /= dLen;
        dz /= dLen;
      }
      const curSpeed = Math.hypot(body.vx, body.vz);
      const alignDot =
        curSpeed > 0.5 ? (body.vx * dx + body.vz * dz) / curSpeed : 0;
      const targetAirSpeed =
        curSpeed > maxSpeed && alignDot > -0.25
          ? Math.max(maxSpeed, curSpeed * Math.exp(-MV.airDrag * dt))
          : maxSpeed;
      body.vx = THREE.MathUtils.damp(body.vx, dx * targetAirSpeed, MV.airAccel, dt);
      body.vz = THREE.MathUtils.damp(body.vz, dz * targetAirSpeed, MV.airAccel, dt);
    } else {
      body.vx = THREE.MathUtils.damp(body.vx, 0, MV.airDrag, dt);
      body.vz = THREE.MathUtils.damp(body.vz, 0, MV.airDrag, dt);
    }

    // -------------------------------------------------------------------
    // 3. GRAVITY (kit §3 phases; wall modes already applied their own)
    // -------------------------------------------------------------------
    if (this._wallMode === 'none' && !this._grounded) {
      if (body.vy > 0.85) {
        this.airFallTimer = 0;
        body.vy -= MV.gravity * dt;
      } else if (body.vy >= -0.85) {
        // Apex peak hang before the exponential downward snap
        this.airFallTimer += dt * 0.35;
        body.vy -= MV.gravity * 0.72 * dt;
      } else {
        this.airFallTimer += dt;
        const expMult = Math.min(
          MV.fallGravityMaxMult,
          Math.exp(MV.fallGravityExpRate * this.airFallTimer)
        );
        body.vy -= MV.gravity * expMult * dt;
      }
    } else {
      this.airFallTimer = 0;
    }

    // -------------------------------------------------------------------
    // 4. INTEGRATE
    // -------------------------------------------------------------------
    body.x += body.vx * dt;
    body.z += body.vz * dt;
    body.y += body.vy * dt;

    // -------------------------------------------------------------------
    // 5. WALL MOUNT / MAINTAIN (kit §4, against city building colliders)
    // -------------------------------------------------------------------
    const wc: WallFaceCandidate | null = world.queryWallCandidate(
      body.x,
      body.z,
      WR.playerRadiusM,
      WR.mountReachM
    );

    if (this._wallMode !== 'none') {
      if (!wc || !input.allowWallRun) {
        // Ran cleanly off the end of the wall (or left the open city):
        // velocity already carries the full tangent momentum across the
        // gap — just let go.
        this.exitWallMode();
      } else {
        // Track the face dynamically (angled segments / corners)
        this.wallNormalX = wc.normalX;
        this.wallNormalZ = wc.normalZ;
        const tAx = -wc.normalZ;
        const tAz = wc.normalX;
        const alignA = tAx * this.wallTangentX + tAz * this.wallTangentZ;
        if (alignA >= 0) {
          this.wallTangentX = tAx;
          this.wallTangentZ = tAz;
        } else {
          this.wallTangentX = -tAx;
          this.wallTangentZ = -tAz;
        }
        const rightX = -input.leftX;
        const rightZ = -input.leftZ;
        const rightDot = wc.normalX * rightX + wc.normalZ * rightZ;
        this.wallSide = rightDot >= 0 ? -1 : 1;
      }
    } else if (!this._grounded && input.allowWallRun && wc) {
      const sameWallBlocked =
        wc.faceId === this.lastDismountFaceId && this.sameWallCooldown > 0;
      const postSpeed = Math.hypot(body.vx, body.vz);
      const sprintIntent = input.sprint || isSprinting || this.airSprintActive;

      // Tangent choice: align with velocity, fall back to look direction
      const tAx = -wc.normalZ;
      const tAz = wc.normalX;
      const dirX = postSpeed > 0.5 ? body.vx / postSpeed : input.fwdX;
      const dirZ = postSpeed > 0.5 ? body.vz / postSpeed : input.fwdZ;
      const dotA = dirX * tAx + dirZ * tAz;
      const dotLookA = input.fwdX * tAx + input.fwdZ * tAz;
      const useA = Math.abs(dotA) > 0.12 ? dotA >= 0 : dotLookA >= 0;
      const tx = useA ? tAx : -tAx;
      const tz = useA ? tAz : -tAz;
      const cosAngle = Math.abs(dirX * tx + dirZ * tz);
      const angleDeg = THREE.MathUtils.radToDeg(
        Math.acos(THREE.MathUtils.clamp(cosAngle, 0, 1))
      );

      if (
        sprintIntent &&
        !sameWallBlocked &&
        postSpeed >= WR.entryMinSpeed * 0.72 &&
        angleDeg <= WR.entryMaxAngleDeg
      ) {
        this._wallMode = 'wallRun';
        this.wallFaceId = wc.faceId;
        this.wallNormalX = wc.normalX;
        this.wallNormalZ = wc.normalZ;
        this.wallTangentX = tx;
        this.wallTangentZ = tz;
        const rightX = -input.leftX;
        const rightZ = -input.leftZ;
        const rightDot = wc.normalX * rightX + wc.normalZ * rightZ;
        this.wallSide = rightDot >= 0 ? -1 : 1;
        this.wallRunTimer = 0;
        this.wallSlideTimer = 0;
        this.wallPullAwayTimer = 0;
        this.wallRunSpeed = THREE.MathUtils.clamp(
          Math.max(WR.minRunSpeed, postSpeed * WR.mountSpeedBoost),
          WR.minRunSpeed,
          WR.maxRunSpeed
        );
        // Heroic vertical arrest on wall mount (kit)
        body.vy = Math.max(body.vy * 0.25, WR.mountUpCarry);
        this.airFallTimer = 0;
      }
    }

    // -------------------------------------------------------------------
    // 6. CAMERA FEEL STATE (kit §5 blends, recovered springs)
    // -------------------------------------------------------------------
    this.blendWallRun = THREE.MathUtils.damp(
      this.blendWallRun,
      this._wallMode === 'wallRun' ? 1 : 0,
      11.5,
      dt
    );
    this.blendWallSlide = THREE.MathUtils.damp(
      this.blendWallSlide,
      this._wallMode === 'wallSlide' ? 1 : 0,
      11.5,
      dt
    );
    const targetWallCamRoll =
      this._wallMode === 'wallRun'
        ? this.wallSide * WR.cameraRollRad
        : this._wallMode === 'wallSlide'
          ? this.wallSide * WR.slideCameraRollRad
          : 0;
    this.wallCamRoll = THREE.MathUtils.damp(this.wallCamRoll, targetWallCamRoll, 10.5, dt);
    this.landDipY = THREE.MathUtils.damp(this.landDipY, 0, 12.5, dt);

    const jumpLoadActive = this.jumpLoadTimer >= 0;
    const jumpLoadFrac = jumpLoadActive
      ? THREE.MathUtils.clamp(this.jumpLoadTimer / MV.jumpLoadDuration, 0, 1)
      : 0;
    const jumpLoadCurve = jumpLoadActive ? Math.sin(jumpLoadFrac * Math.PI * 0.68) : 0;
    this.jumpLoadCamDip = THREE.MathUtils.damp(
      this.jumpLoadCamDip,
      jumpLoadActive ? -MV.jumpLoadEyeDip * jumpLoadCurve : 0,
      jumpLoadActive ? 42 : 22,
      dt
    );
  }

  /**
   * Ground resolution, called by the engine after it computes groundY at
   * the body's new position with the city's existing terrain / road /
   * station / vault logic. Handles the kit landing impact (compression
   * dip), ground snapping, and slope glue. Mutates body.y / body.vy.
   */
  resolveGround(groundY: number, body: LocoBody, dt: number): void {
    if (body.y <= groundY + 0.001) {
      if (!this._grounded) {
        // Landing (kit §3): impact scales with fall speed
        const fallSpeed = Math.abs(body.vy);
        const impact = THREE.MathUtils.clamp((fallSpeed - 2.0) / 11.2, 0, 1);
        const heavyImpact = impact * (0.65 + 0.55 * impact);
        this.landDipY = -0.155 * Math.min(1.15, heavyImpact);
        if (this._wallMode !== 'none') {
          this.exitWallMode();
        }
        this._grounded = true;
        this.airFallTimer = 0;
      }
      body.y = groundY;
      body.vy = 0;
    } else if (this._grounded && body.y - groundY <= 0.3) {
      // Slope / step glue: feet follow the ground down (and up, via the
      // snap above) without going airborne — mirrors the city's previous
      // damp-to-ground follow.
      body.y = THREE.MathUtils.damp(body.y, groundY, 16, dt);
    } else {
      this._grounded = false;
    }
  }
}
