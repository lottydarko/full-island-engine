// THE CITYSCAPE — «КОЛЬЦЕВАЯ» Elevated Ring Train (Item 24 & Item 32).
// Exact 10 Russian stops in fixed order:
//   1. «Вокзальная»
//   2. «Заводская»
//   3. «Портовая»
//   4. «Рыночная»
//   5. «Каменная»
//   6. «Северная»
//   7. «Университетская»
//   8. «Больничная»
//   9. «Векторная»
//  10. «Южная»
// Multilevel elevated loop (rail deck Y = 7.6m) with accessible stairs/platforms,
// Russian illuminated station signs, MakeHuman riders, and boardable moving 2-car train.

import * as THREE from 'three';
import type { CourseBox } from '../lab/courseData';
import type { CollisionWorld } from './collisionWorld';
import { createRiggedHuman, applyHumanPose, type HumanRig } from './humanCharacter';
import { subtitleBus } from './subtitles';
import type { TextureLibrary } from './textures';

export const KOLTSEVAYA_STATIONS: readonly string[] = [
  'Вокзальная',
  'Заводская',
  'Портовая',
  'Рыночная',
  'Каменная',
  'Северная',
  'Университетская',
  'Больничная',
  'Векторная',
  'Южная',
] as const;

export interface RingStation {
  index: number;
  name: string;
  angle: number;
  x: number;
  z: number;
  platformY: number;
  yaw: number;
}

export interface TrainRiderSample {
  onTrain: boolean;
  floorY: number;
  dx: number;
  dy: number;
  dz: number;
  dyaw: number;
  nearDoors: boolean;
}

const RING_RX = 44.5;
const RING_RZ = 36.5;
const DECK_Y = 7.6;
const PLATFORM_Y = 7.75;
const TRACK_SEGMENTS = 80;
const DWELL_SEC = 5.5;
const CRUISE_RAD_PER_SEC = 0.115;

function makeBox(
  id: string,
  cx: number,
  cy: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  yawRad = 0,
): CourseBox {
  return {
    id,
    center: new THREE.Vector3(cx, cy, cz),
    halfExtents: new THREE.Vector3(w * 0.5, h * 0.5, d * 0.5),
    yawRad,
    pitchRad: 0,
    runnable: false,
    climbable: false,
    materialKind: 'concrete',
    cosYaw: Math.cos(yawRad),
    sinYaw: Math.sin(yawRad),
    cosPitch: 1,
    sinPitch: 0,
  };
}

function makeStationSignTexture(name: string, index: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#09101a';
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 504, 120);

  ctx.fillStyle = '#ef4444';
  ctx.font = 'bold 20px monospace';
  ctx.fillText(`КОЛЬЦЕВАЯ · ${String(index + 1).padStart(2, '0')}`, 24, 38);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 46px sans-serif';
  ctx.fillText(`«${name}»`, 24, 96);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class CityscapeRingTrain {
  readonly root = new THREE.Group();
  readonly stations: RingStation[] = [];
  readonly trainGroup = new THREE.Group();

  private doorL1!: THREE.Mesh;
  private doorR1!: THREE.Mesh;
  private doorL2!: THREE.Mesh;
  private doorR2!: THREE.Mesh;
  private disposables: Array<{ dispose: () => void }> = [];
  private riders: Array<{ rig: HumanRig; phase: number }> = [];

  private angle = 0;
  private prevX = 0;
  private prevZ = 0;
  private prevYaw = 0;
  private curX = 0;
  private curZ = 0;
  private curYaw = 0;
  private deltaX = 0;
  private deltaZ = 0;
  private deltaYaw = 0;
  private dwellTimer = 2.0;
  private stoppedStationIdx = 0;
  private lastAnnouncedIdx = -1;
  private doorOpen01 = 1;

  constructor(
    courseBoxes: CourseBox[],
    collisionWorld: CollisionWorld,
    textures?: TextureLibrary,
  ) {
    this.root.name = 'KoltsevayaRingTrain';
    this.buildViaductAndStations(courseBoxes, collisionWorld, textures);
    this.buildTrainCars(textures);
    this.updateTrainPose(0);
    this.prevX = this.curX;
    this.prevZ = this.curZ;
    this.prevYaw = this.curYaw;
  }

  private sampleEllipse(theta: number): { x: number; z: number; yaw: number } {
    const x = Math.cos(theta) * RING_RX;
    const z = Math.sin(theta) * RING_RZ;
    const dx = -Math.sin(theta) * RING_RX;
    const dz = Math.cos(theta) * RING_RZ;
    const yaw = Math.atan2(dx, dz);
    return { x, z, yaw };
  }

  private buildViaductAndStations(
    courseBoxes: CourseBox[],
    collisionWorld: CollisionWorld,
    textures?: TextureLibrary,
  ): void {
    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0x303640,
      roughness: 0.88,
      metalness: 0.08,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.45,
      metalness: 0.72,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0xb91c1c,
      roughness: 0.42,
      metalness: 0.25,
    });
    this.disposables.push(concreteMat, steelMat, trimMat);

    // Instanced viaduct deck + rails + pillars along loop
    const segLen = (2 * Math.PI * Math.max(RING_RX, RING_RZ)) / TRACK_SEGMENTS + 0.55;
    const deckGeo = new THREE.BoxGeometry(3.8, 0.45, segLen);
    const railGeo = new THREE.BoxGeometry(0.14, 0.14, segLen);
    const pillarGeo = new THREE.BoxGeometry(0.95, DECK_Y, 0.95);
    this.disposables.push(deckGeo, railGeo, pillarGeo);

    const deckInst = new THREE.InstancedMesh(deckGeo, concreteMat, TRACK_SEGMENTS);
    const railLInst = new THREE.InstancedMesh(railGeo, steelMat, TRACK_SEGMENTS);
    const railRInst = new THREE.InstancedMesh(railGeo, steelMat, TRACK_SEGMENTS);
    const pillarCount = Math.floor(TRACK_SEGMENTS / 4);
    const pillarInst = new THREE.InstancedMesh(pillarGeo, concreteMat, pillarCount);

    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3(1, 1, 1);
    const up = new THREE.Vector3(0, 1, 0);

    let pIdx = 0;
    for (let i = 0; i < TRACK_SEGMENTS; i++) {
      const th = (i / TRACK_SEGMENTS) * Math.PI * 2;
      const pt = this.sampleEllipse(th);
      q.setFromAxisAngle(up, pt.yaw);

      p.set(pt.x, DECK_Y - 0.22, pt.z);
      m.compose(p, q, s);
      deckInst.setMatrixAt(i, m);

      const rx = Math.cos(pt.yaw) * 0.95;
      const rz = -Math.sin(pt.yaw) * 0.95;
      p.set(pt.x + rx, DECK_Y + 0.06, pt.z + rz);
      m.compose(p, q, s);
      railLInst.setMatrixAt(i, m);

      p.set(pt.x - rx, DECK_Y + 0.06, pt.z - rz);
      m.compose(p, q, s);
      railRInst.setMatrixAt(i, m);

      if (i % 4 === 0 && pIdx < pillarCount) {
        p.set(pt.x, DECK_Y * 0.5 - 0.2, pt.z);
        m.compose(p, q, s);
        pillarInst.setMatrixAt(pIdx++, m);
        collisionWorld.addBox(pt.x, pt.z, 1.0, 1.0, pt.yaw);
      }
    }
    this.root.add(deckInst, railLInst, railRInst, pillarInst);

    // Build exact 10 Russian stations around the Ring
    const platGeo = new THREE.BoxGeometry(3.4, 0.36, 9.5);
    const canopyGeo = new THREE.BoxGeometry(3.5, 0.14, 9.6);
    const signPlaneGeo = new THREE.PlaneGeometry(4.4, 1.1);
    const stairStepGeo = new THREE.BoxGeometry(1.8, 0.45, 1.2);
    const benchGeo = new THREE.BoxGeometry(0.55, 0.45, 2.1);
    const platLampGeo = new THREE.BoxGeometry(0.24, 0.08, 6.4);
    const benchMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 });
    const platLampMat = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: new THREE.Color(0xfbbf24),
      emissiveIntensity: 1.8,
    });
    this.disposables.push(platGeo, canopyGeo, signPlaneGeo, stairStepGeo, benchGeo, platLampGeo, benchMat, platLampMat);

    for (let i = 0; i < KOLTSEVAYA_STATIONS.length; i++) {
      const name = KOLTSEVAYA_STATIONS[i];
      const angle = (i / KOLTSEVAYA_STATIONS.length) * Math.PI * 2;
      const pt = this.sampleEllipse(angle);
      // Offset platform slightly inward toward city side
      const inLen = Math.hypot(pt.x, pt.z) || 1;
      const inX = -pt.x / inLen;
      const inZ = -pt.z / inLen;
      const px = pt.x + inX * 3.55;
      const pz = pt.z + inZ * 3.55;

      this.stations.push({
        index: i,
        name,
        angle,
        x: px,
        z: pz,
        platformY: PLATFORM_Y,
        yaw: pt.yaw,
      });

      const stGroup = new THREE.Group();
      stGroup.position.set(px, 0, pz);
      stGroup.rotation.y = pt.yaw;

      const platMesh = new THREE.Mesh(platGeo, concreteMat);
      platMesh.position.set(0, PLATFORM_Y - 0.18, 0);
      stGroup.add(platMesh);

      // Register walkable platform box in world physics
      const platBox = makeBox(`station_plat_${i}`, px, PLATFORM_Y - 0.18, pz, 3.4, 0.36, 9.5, pt.yaw);
      courseBoxes.push(platBox);

      const canopy = new THREE.Mesh(canopyGeo, trimMat);
      canopy.position.set(0, PLATFORM_Y + 2.95, 0);
      stGroup.add(canopy);

      const bench = new THREE.Mesh(benchGeo, benchMat);
      bench.position.set(-1.1, PLATFORM_Y + 0.22, 0);
      const platLamp = new THREE.Mesh(platLampGeo, platLampMat);
      platLamp.position.set(0, PLATFORM_Y + 2.84, 0);
      stGroup.add(bench, platLamp);

      const signTex = makeStationSignTexture(name, i);
      const signMat = new THREE.MeshStandardMaterial({
        map: signTex,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: signTex,
        emissiveIntensity: 0.9,
        roughness: 0.4,
      });
      this.disposables.push(signTex, signMat);
      const signFront = new THREE.Mesh(signPlaneGeo, signMat);
      signFront.position.set(1.76, PLATFORM_Y + 2.2, 0);
      signFront.rotation.y = Math.PI * 0.5;
      const signBack = new THREE.Mesh(signPlaneGeo, signMat);
      signBack.position.set(-1.76, PLATFORM_Y + 2.2, 0);
      signBack.rotation.y = -Math.PI * 0.5;
      stGroup.add(signFront, signBack);

      // Walkable stepped stair tower leading from street Y=0 up to PLATFORM_Y (14 steps ~0.55m rise per flight)
      const stepCount = 14;
      const cosY = Math.cos(pt.yaw);
      const sinY = Math.sin(pt.yaw);
      for (let st = 0; st < stepCount; st++) {
        const frac = (st + 1) / stepCount;
        const stepY = frac * PLATFORM_Y;
        const localX = 2.6;
        const localZ = -5.2 + st * 0.72;
        const stepMesh = new THREE.Mesh(stairStepGeo, concreteMat);
        stepMesh.position.set(localX, stepY - 0.22, localZ);
        stGroup.add(stepMesh);

        const wx = px + localX * cosY + localZ * sinY;
        const wz = pz - localX * sinY + localZ * cosY;
        courseBoxes.push(
          makeBox(`station_${i}_step_${st}`, wx, stepY - 0.22, wz, 1.8, 0.45, 1.2, pt.yaw),
        );
      }

      // Add a MakeHuman waiting passenger on alternate stations
      if (textures && i % 2 === 0) {
        const rig = createRiggedHuman(200 + i, textures, undefined, 'phone');
        rig.root.position.set(-0.6, PLATFORM_Y, (i % 3 - 1) * 2.1);
        rig.root.rotation.y = -Math.PI * 0.5;
        stGroup.add(rig.root);
        this.riders.push({ rig, phase: i * 1.1 });
      }

      this.root.add(stGroup);
    }
  }

  private buildTrainCars(textures?: TextureLibrary): void {
    this.trainGroup.name = 'KoltsevayaTrainConsist';
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x1d2d44,
      roughness: 0.42,
      metalness: 0.48,
    });
    const stripeMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      roughness: 0.35,
      metalness: 0.2,
    });
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x1e222a,
      roughness: 0.85,
    });
    const doorMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.3,
      metalness: 0.7,
    });
    const lightMat = new THREE.MeshStandardMaterial({
      color: 0xfff3c4,
      emissive: new THREE.Color(0xffe082),
      emissiveIntensity: 1.8,
    });
    this.disposables.push(bodyMat, stripeMat, floorMat, doorMat, lightMat);

    const floorGeo = new THREE.BoxGeometry(2.6, 0.16, 13.8);
    const roofGeo = new THREE.BoxGeometry(2.65, 0.16, 13.8);
    const wallEndGeo = new THREE.BoxGeometry(2.6, 2.45, 0.18);
    const wallSideGeo = new THREE.BoxGeometry(0.14, 2.45, 4.4);
    const doorGeo = new THREE.BoxGeometry(0.10, 2.15, 1.55);
    const lightStripGeo = new THREE.BoxGeometry(0.35, 0.06, 11.5);
    this.disposables.push(floorGeo, roofGeo, wallEndGeo, wallSideGeo, doorGeo, lightStripGeo);

    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.position.set(0, 0.08, 0);
    const roof = new THREE.Mesh(roofGeo, bodyMat);
    roof.position.set(0, 2.68, 0);
    const lightStrip = new THREE.Mesh(lightStripGeo, lightMat);
    lightStrip.position.set(0, 2.57, 0);

    const frontWall = new THREE.Mesh(wallEndGeo, stripeMat);
    frontWall.position.set(0, 1.38, 6.8);
    const backWall = new THREE.Mesh(wallEndGeo, stripeMat);
    backWall.position.set(0, 1.38, -6.8);
    this.trainGroup.add(floor, roof, lightStrip, frontWall, backWall);

    // Side panels leaving doorway gaps at z = +/- 2.6 for boarding from platform
    for (const sx of [-1.24, 1.24]) {
      for (const sz of [-4.7, 0, 4.7]) {
        const w = new THREE.Mesh(wallSideGeo, bodyMat);
        w.position.set(sx, 1.38, sz);
        this.trainGroup.add(w);
      }
    }

    // Animated sliding doors on platform side (+X in local coords)
    this.doorL1 = new THREE.Mesh(doorGeo, doorMat);
    this.doorR1 = new THREE.Mesh(doorGeo, doorMat);
    this.doorL2 = new THREE.Mesh(doorGeo, doorMat);
    this.doorR2 = new THREE.Mesh(doorGeo, doorMat);
    this.doorL1.position.set(1.22, 1.25, -2.55);
    this.doorR1.position.set(-1.22, 1.25, -2.55);
    this.doorL2.position.set(1.22, 1.25, 2.55);
    this.doorR2.position.set(-1.22, 1.25, 2.55);
    this.trainGroup.add(this.doorL1, this.doorR1, this.doorL2, this.doorR2);

    if (textures) {
      const passenger = createRiggedHuman(311, textures, 'trench_coat', 'newspaper');
      passenger.root.position.set(-0.65, 0.16, 1.5);
      passenger.root.rotation.y = Math.PI * 0.5;
      this.trainGroup.add(passenger.root);
      this.riders.push({ rig: passenger, phase: 0.7 });
    }

    this.root.add(this.trainGroup);
  }

  private updateTrainPose(dt: number): void {
    const pt = this.sampleEllipse(this.angle);
    this.curX = pt.x;
    this.curZ = pt.z;
    this.curYaw = pt.yaw;
    this.trainGroup.position.set(this.curX, DECK_Y, this.curZ);
    this.trainGroup.rotation.y = this.curYaw;

    // Sliding door animation
    const targetOpen = this.dwellTimer > 0.35 ? 1 : 0;
    this.doorOpen01 = THREE.MathUtils.lerp(this.doorOpen01, targetOpen, Math.min(1, dt * 6));
    const slideZ = this.doorOpen01 * 1.15;
    this.doorL1.position.z = -2.55 - slideZ;
    this.doorR1.position.z = -2.55 - slideZ;
    this.doorL2.position.z = 2.55 + slideZ;
    this.doorR2.position.z = 2.55 + slideZ;
  }

  getTrainWorldPose(): { x: number; y: number; z: number; yaw: number; doorsOpen: boolean } {
    return {
      x: this.curX,
      y: DECK_Y + 0.16,
      z: this.curZ,
      yaw: this.curYaw,
      doorsOpen: this.doorOpen01 > 0.4,
    };
  }

  /**
   * Returns displacement + floorY if position (px, py, pz) is inside the moving
   * train cabin so both player and Stalkers ride smoothly along the loop!
   */
  sampleRiderCarry(px: number, py: number, pz: number): TrainRiderSample {
    const floorY = DECK_Y + 0.16;
    if (Math.abs(py - floorY) > 1.8) {
      return { onTrain: false, floorY: 0, dx: 0, dy: 0, dz: 0, dyaw: 0, nearDoors: false };
    }
    const dx = px - this.curX;
    const dz = pz - this.curZ;
    const cosY = Math.cos(this.curYaw);
    const sinY = Math.sin(this.curYaw);
    const lx = dx * cosY - dz * sinY;
    const lz = dx * sinY + dz * cosY;

    const inside = Math.abs(lx) <= 1.15 && Math.abs(lz) <= 6.5;
    if (!inside) {
      return { onTrain: false, floorY: 0, dx: 0, dy: 0, dz: 0, dyaw: 0, nearDoors: false };
    }

    // Compute exact rigid-body carry delta from prev pose -> current pose
    const rdx = px - this.prevX;
    const rdz = pz - this.prevZ;
    const cD = Math.cos(this.deltaYaw);
    const sD = Math.sin(this.deltaYaw);
    const rotX = rdx * cD + rdz * sD;
    const rotZ = -rdx * sD + rdz * cD;
    const stepX = this.deltaX + (rotX - rdx);
    const stepZ = this.deltaZ + (rotZ - rdz);

    return {
      onTrain: true,
      floorY,
      dx: stepX,
      dy: 0,
      dz: stepZ,
      dyaw: this.deltaYaw,
      nearDoors: Math.abs(Math.abs(lz) - 2.55) < 1.4,
    };
  }

  getNearestStation(x: number, z: number): RingStation {
    let best = this.stations[0];
    let bestD2 = Infinity;
    for (let i = 0; i < this.stations.length; i++) {
      const s = this.stations[i];
      const d2 = (x - s.x) ** 2 + (z - s.z) ** 2;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = s;
      }
    }
    return best;
  }

  update(dt: number, elapsed: number, playerPos?: THREE.Vector3): void {
    const safeDt = Math.min(dt, 0.05);
    this.prevX = this.curX;
    this.prevZ = this.curZ;
    this.prevYaw = this.curYaw;

    if (this.dwellTimer > 0) {
      this.dwellTimer -= safeDt;
      if (this.dwellTimer <= 0) {
        const nextIdx = (this.stoppedStationIdx + 1) % this.stations.length;
        this.stoppedStationIdx = nextIdx;
        if (playerPos && Math.abs(playerPos.y - DECK_Y) < 4.5) {
          subtitleBus.announceFragment('train_station', {
            name: this.stations[nextIdx].name,
          });
        }
      }
    } else {
      const prevAngle = this.angle;
      this.angle = (this.angle + CRUISE_RAD_PER_SEC * safeDt) % (Math.PI * 2);
      const targetAngle = this.stations[this.stoppedStationIdx].angle;
      // Check crossing target station angle cleanly
      const diffPrev = ((prevAngle - targetAngle + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      const diffNow = ((this.angle - targetAngle + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      if (diffPrev <= 0 && diffNow >= 0) {
        this.angle = targetAngle;
        this.dwellTimer = DWELL_SEC;
        if (this.lastAnnouncedIdx !== this.stoppedStationIdx) {
          this.lastAnnouncedIdx = this.stoppedStationIdx;
          if (playerPos && (playerPos.y > 4.0 || (playerPos.x - this.curX) ** 2 + (playerPos.z - this.curZ) ** 2 < 24 * 24)) {
            subtitleBus.announceFragment('train_station', {
              name: this.stations[this.stoppedStationIdx].name,
            });
          }
        }
      }
    }

    this.updateTrainPose(safeDt);
    this.deltaX = this.curX - this.prevX;
    this.deltaZ = this.curZ - this.prevZ;
    let dYaw = this.curYaw - this.prevYaw;
    while (dYaw > Math.PI) dYaw -= Math.PI * 2;
    while (dYaw < -Math.PI) dYaw += Math.PI * 2;
    this.deltaYaw = dYaw;

    // Update train & waiting station passengers cleanly
    for (let i = 0; i < this.riders.length; i++) {
      const r = this.riders[i];
      applyHumanPose(r.rig, {
        mode: i === this.riders.length - 1 ? 'standing_strap' : 'standing_idle',
        elapsed,
        phase: r.phase,
        railSway: this.dwellTimer > 0 ? 0 : Math.sin(elapsed * 2.4) * 0.04,
      });
    }
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.root.clear();
  }
}
