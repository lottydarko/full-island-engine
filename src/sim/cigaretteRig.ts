// First-person cigarette smoking viewmodel driven strictly through the kit
// hands' existing intro-scene smoke channel (setCarCigaretteFingers /
// smokeLift in src/fps/hands.ts). Zero per-frame allocations.

import * as THREE from 'three';
import { buildRealisticHands, type RealisticHandsRig } from '../fps/hands';

export interface CigaretteSmokeWorldOpts {
  worldRoot?: THREE.Object3D;
  getFloorY?: (x: number, y: number, z: number) => number;
  getPlayerVelXZ?: () => { x: number; z: number };
}

export interface CigaretteSmokeRig {
  update: (
    dt: number,
    elapsed: number,
    active01: number,
    smokeLift01: number,
    isLighting01: number,
    ashTap01: number,
    puffsLeft: number,
    maxPuffs: number,
    cigBurn01?: number,
    swapDip01?: number,
    toss01?: number,
    climbBlend01?: number,
    climbPhase?: number,
  ) => void;
  dispose: () => void;
}

interface SmokeWisp {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  age: number;
  maxAge: number;
  vx: number;
  vy: number;
  vz: number;
  seed: number;
  spin: number;
}

/** Procedural soft smoke puff: layered radial blobs under a radial falloff —
 *  irregular enough to read as smoke, no texture asset needed. */
function makeSmokeTexture(): THREE.Texture {
  const S = 128;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext('2d')!;
  ctx.clearRect(0, 0, S, S);
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < 46; i++) {
    const a = rnd() * Math.PI * 2;
    const rr = Math.pow(rnd(), 0.6) * S * 0.30;
    const x = S / 2 + Math.cos(a) * rr;
    const y = S / 2 + Math.sin(a) * rr;
    const rad = S * (0.10 + rnd() * 0.20);
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    const al = 0.05 + rnd() * 0.09;
    g.addColorStop(0, `rgba(255,255,255,${al})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  // Radial falloff mask so the puff never shows a square edge
  const img = ctx.getImageData(0, 0, S, S);
  const d = img.data;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = (x - S / 2) / (S / 2);
      const dy = (y - S / 2) / (S / 2);
      const r2 = dx * dx + dy * dy;
      const fall = Math.max(0, 1 - r2 * r2);
      d[(y * S + x) * 4 + 3] = Math.round(d[(y * S + x) * 4 + 3] * fall);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Small additive radial glow for the ember halo. */
function makeGlowTexture(): THREE.Texture {
  const S = 64;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext('2d')!;
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,190,120,1)');
  g.addColorStop(0.35, 'rgba(255,110,30,0.55)');
  g.addColorStop(1, 'rgba(255,60,5,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCigaretteSmokeRig(
  camera: THREE.PerspectiveCamera,
  maxAnisotropy = 4,
  worldOpts?: CigaretteSmokeWorldOpts,
): CigaretteSmokeRig {
  const pivot = new THREE.Group();
  pivot.name = 'CigaretteSmokePivot';
  pivot.visible = false;
  camera.add(pivot);

  const hands: RealisticHandsRig = buildRealisticHands('medium', maxAnisotropy);
  hands.setStance('unarmed');
  // Standing Hands Law: hide left arm on the dedicated smoking rig so only the right hand raises the cigarette
  hands.leftHandGroup.visible = false;
  if (hands.leftHandGroup.parent) {
    hands.leftHandGroup.parent.visible = false;
  }
  pivot.add(hands.root);

  // Build clearly readable first-person cigarette prop in rightIndex.mcp local space:
  // In the unarmed smoke finger pose, local -Z points BACK toward the player's mouth (camera)
  // and local +Z points OUTWARD away from the face into the room!
  // So cork filter sits at -Z (facing mouth), and white paper + ash + glowing ember extend to +Z (outward)!
  const cigGroup = new THREE.Group();
  cigGroup.name = 'IntroCigaretteProp';

  const filterGeo = new THREE.CylinderGeometry(0.0052, 0.0052, 0.028, 12);
  filterGeo.rotateX(Math.PI / 2);
  const filterMat = new THREE.MeshStandardMaterial({
    color: 0xd9954c,
    roughness: 0.72,
    metalness: 0.02,
    emissive: 0x3a1e08,
    emissiveIntensity: 0.28,
  });
  const filterMesh = new THREE.Mesh(filterGeo, filterMat);
  filterMesh.position.set(0, 0, -0.014);
  cigGroup.add(filterMesh);

  const bandGeo = new THREE.CylinderGeometry(0.0054, 0.0054, 0.003, 12);
  bandGeo.rotateX(Math.PI / 2);
  const bandMat = new THREE.MeshStandardMaterial({
    color: 0xd8b45c,
    roughness: 0.35,
    metalness: 0.72,
  });
  const bandMesh = new THREE.Mesh(bandGeo, bandMat);
  bandMesh.position.set(0, 0, 0.001);
  cigGroup.add(bandMesh);

  const PAPER_FULL_LEN = 0.072;
  const paperGeo = new THREE.CylinderGeometry(0.0050, 0.0051, PAPER_FULL_LEN, 12);
  paperGeo.rotateX(Math.PI / 2);
  const paperMat = new THREE.MeshStandardMaterial({
    color: 0xf4efe6,
    roughness: 0.82,
    metalness: 0.0,
    emissive: 0x2a2520,
    emissiveIntensity: 0.24,
  });
  const paperMesh = new THREE.Mesh(paperGeo, paperMat);
  paperMesh.position.set(0, 0, PAPER_FULL_LEN * 0.5);
  cigGroup.add(paperMesh);

  const ashGeo = new THREE.CylinderGeometry(0.0049, 0.0051, 0.009, 12);
  ashGeo.rotateX(Math.PI / 2);
  const ashMat = new THREE.MeshStandardMaterial({
    color: 0x4a4643,
    roughness: 0.96,
    metalness: 0.0,
  });
  const ashMesh = new THREE.Mesh(ashGeo, ashMat);
  ashMesh.position.set(0, 0, PAPER_FULL_LEN + 0.004);
  cigGroup.add(ashMesh);

  const emberGeo = new THREE.SphereGeometry(0.0056, 12, 10);
  const emberMat = new THREE.MeshStandardMaterial({
    color: 0xff6a1f,
    emissive: 0xff4206,
    emissiveIntensity: 3.6,
    roughness: 0.35,
    metalness: 0.0,
  });
  const emberMesh = new THREE.Mesh(emberGeo, emberMat);
  emberMesh.position.set(0, 0, PAPER_FULL_LEN + 0.009);
  cigGroup.add(emberMesh);

  const emberLight = new THREE.PointLight(0xff5e1f, 0, 0.65, 2);
  emberLight.position.set(0, 0.006, PAPER_FULL_LEN + 0.016);
  cigGroup.add(emberLight);

  // EMBER GLOW (presentation pass): an additive halo sprite at the tip so the
  // cherry reads as a live coal in a dark room, not just an orange dot. The
  // enemy-perception half of the ember was wired in the F2 pass; this is the
  // visual half. Scale/opacity ride the same glow value as the emissive.
  const glowTex = makeGlowTexture();
  const emberHaloMat = new THREE.SpriteMaterial({
    map: glowTex,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const emberHalo = new THREE.Sprite(emberHaloMat);
  emberHalo.position.set(0, 0, PAPER_FULL_LEN + 0.010);
  emberHalo.scale.setScalar(0.02);
  cigGroup.add(emberHalo);

  // Pin cigarette cleanly between right index & middle fingers on rightIndex.mcp,
  // with cork filter pointing BACK to the mouth (middle of bottom third) and lit tip outward!
  // ORIENTATION — MEASURED, not tuned (Muse presentation pass, Nov 30, 2026):
  // the posed rig was dumped headless (harness stills in .proof_tmp/cig_*).
  // The old constants (pos idxSign×0.012/+0.012/0.036, yaw idxSign×−0.46 from a
  // guessed sign flip) put the shaft 26.4° off the index finger's own axis and
  // ~19 mm off the pinch groove — it speared across the fingers. Measured in
  // the drag pose: the two finger axes converge 11.3° (pinch yaw), the groove
  // midpoint at the pinch station sits at mcp-local (−0.0064, +0.0066, 0.0344),
  // and the axis that lies along BOTH fingers is mcp-local pitch ≈ +0.155 with
  // yaw/roll ≈ 0. Constants below are the drag/rest average of that dump.
  cigGroup.position.set(-0.0067, 0.0071, 0.0348);
  cigGroup.rotation.set(0.14, 0, 0);
  hands.rightIndex.mcp.add(cigGroup);

  // THROW-AWAY BUTT (presentation pass): a stub prop (filter + band + burnt
  // tip) that lives in CAMERA space. When the toss fires it spawns at the
  // held cigarette's exact transform and flies ballistically — a quick fast
  // toss, arcing off, landing, ember dying. No fade-out disappearance.
  const buttGroup = new THREE.Group();
  buttGroup.name = 'CigaretteButt';
  const buttFilterGeo = new THREE.CylinderGeometry(0.0052, 0.0052, 0.020, 10);
  buttFilterGeo.rotateX(Math.PI / 2);
  const buttFilter = new THREE.Mesh(buttFilterGeo, filterMat);
  buttFilter.position.set(0, 0, -0.010);
  buttGroup.add(buttFilter);
  const buttBandGeo = new THREE.CylinderGeometry(0.0054, 0.0054, 0.003, 10);
  buttBandGeo.rotateX(Math.PI / 2);
  const buttBand = new THREE.Mesh(buttBandGeo, bandMat);
  buttBand.position.set(0, 0, 0.001);
  buttGroup.add(buttBand);
  const buttStubGeo = new THREE.CylinderGeometry(0.0049, 0.0051, 0.007, 10);
  buttStubGeo.rotateX(Math.PI / 2);
  const buttStub = new THREE.Mesh(buttStubGeo, ashMat);
  buttStub.position.set(0, 0, 0.006);
  buttGroup.add(buttStub);
  const buttEmberGeo = new THREE.SphereGeometry(0.0048, 10, 8);
  const buttEmberMat = new THREE.MeshStandardMaterial({
    color: 0xff6a1f,
    emissive: 0xff4206,
    emissiveIntensity: 2.6,
    roughness: 0.4,
    metalness: 0.0,
  });
  const buttEmber = new THREE.Mesh(buttEmberGeo, buttEmberMat);
  buttEmber.position.set(0, 0, 0.010);
  buttGroup.add(buttEmber);
  buttGroup.visible = false;
  // DEFECT FIX: parent tossed butt in WORLD space (never camera!) so it lands and rolls off in the world!
  const worldRoot = worldOpts?.worldRoot ?? camera.parent ?? camera;
  worldRoot.add(buttGroup);
  const toss = {
    active: false,
    t: 0,
    landed: false,
    pos: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    quat: new THREE.Quaternion(),
    spinAxis: new THREE.Vector3(1, 0, 0),
    spinRate: 0,
  };
  const _tossScratchQ = new THREE.Quaternion();
  const _tossScratchV = new THREE.Vector3();
  const _camWorldQ = new THREE.Quaternion();

  // Pooled smoke wisps (zero per-frame allocations): soft procedural sprites
  // that curl, linger and thin as they rise — replaced the old faceted sphere
  // blobs in the presentation pass. Sprites auto-billboard; per-wisp material
  // clones carry individual opacity/rotation.
  const smokeTex = makeSmokeTexture();
  const wisps: SmokeWisp[] = [];
  const wispContainer = new THREE.Group();
  wispContainer.name = 'CigaretteSmokeWisps';
  pivot.add(wispContainer);

  for (let i = 0; i < 14; i++) {
    const mat = new THREE.SpriteMaterial({
      map: smokeTex,
      color: 0xd6dde6,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.visible = false;
    wispContainer.add(sprite);
    wisps.push({
      sprite,
      mat,
      age: 99,
      maxAge: 1.0,
      vx: 0,
      vy: 0,
      vz: 0,
      seed: (i * 0.61803) % 1,
      spin: 0,
    });
  }
  let wispCursor = 0;
  let wispSpawnAccum = 0;
  let prevToss01 = 0;
  const _emberLocal = new THREE.Vector3();

  // Calibrated in camera space (accounting for RIGHT_STANCE_POSES.unarmed at +0.115, -0.175, -0.045):
  //  - Hand is pulled DOWN cleanly so it stays low in the bottom third of the screen
  //  - Mouth sits at the MIDDLE OF THE BOTTOM THIRD of the screen (center-X, lower-Y, close to lens):
  //    cork filter aims directly into mouth while white shaft + glowing cherry point outward into the scene!
  const _basePos = new THREE.Vector3(-0.022, -0.072, -0.165);
  const _liftPos = new THREE.Vector3(-0.098, -0.018, -0.088);
  const _hiddenOffsetY = -0.26;

  const update = (
    dt: number,
    elapsed: number,
    active01: number,
    smokeLift01: number,
    isLighting01: number,
    ashTap01: number,
    puffsLeft: number,
    maxPuffs: number,
    cigBurn01 = 0,
    swapDip01 = 0,
    toss01 = 0,
    climbBlend01 = 0,
    climbPhase = 0,
  ) => {
    const blend = THREE.MathUtils.clamp(active01, 0, 1);
    const lift = THREE.MathUtils.clamp(smokeLift01, 0, 1);
    const lit = THREE.MathUtils.clamp(isLighting01, 0, 1);
    const tap = THREE.MathUtils.clamp(ashTap01, 0, 1);
    const burn = THREE.MathUtils.clamp(cigBurn01, 0, 1);
    const swapDip = THREE.MathUtils.clamp(swapDip01, 0, 1);
    const tossV = THREE.MathUtils.clamp(toss01, 0, 1);
    const climbB = THREE.MathUtils.clamp(climbBlend01, 0, 1);

    // WORLD-SPACE THROW-AWAY: spawn butt at cigarette's exact world transform and
    // fly/bounce/roll along the real floor in world coordinates (NEVER follows POV!).
    if (tossV > 0.02 && prevToss01 <= 0.02 && !toss.active) {
      toss.active = true;
      toss.t = 0;
      toss.landed = false;
      camera.updateMatrixWorld(true);
      cigGroup.updateWorldMatrix(true, false);
      cigGroup.getWorldPosition(toss.pos);
      cigGroup.getWorldQuaternion(toss.quat);
      camera.getWorldQuaternion(_camWorldQ);
      _tossScratchV.set(-0.24, 0.78, -1.68).applyQuaternion(_camWorldQ);
      const pv = worldOpts?.getPlayerVelXZ?.();
      if (pv) {
        _tossScratchV.x += pv.x * 0.45;
        _tossScratchV.z += pv.z * 0.45;
      }
      toss.vel.copy(_tossScratchV);
      toss.spinAxis.set(0.85, 0.3, 0.25).applyQuaternion(_camWorldQ).normalize();
      toss.spinRate = 11.5;
      buttGroup.visible = true;
      buttEmberMat.emissiveIntensity = 2.6;
    }
    prevToss01 = tossV;
    cigGroup.visible = tossV <= 0.02;
    if (toss.active) {
      toss.t += dt;
      toss.vel.y -= 9.8 * dt;
      toss.pos.addScaledVector(toss.vel, dt);
      const floorY =
        (worldOpts?.getFloorY ? worldOpts.getFloorY(toss.pos.x, toss.pos.y + 0.35, toss.pos.z) : 0) + 0.008;
      if (toss.pos.y <= floorY) {
        toss.pos.y = floorY;
        if (!toss.landed && Math.abs(toss.vel.y) > 0.7) {
          toss.vel.y = -toss.vel.y * 0.34;
          toss.vel.x *= 0.70;
          toss.vel.z *= 0.70;
        } else {
          toss.landed = true;
          toss.vel.y = 0;
          const damp = Math.exp(-3.4 * dt);
          toss.vel.x *= damp;
          toss.vel.z *= damp;
        }
      }
      if (!toss.landed) {
        _tossScratchQ.setFromAxisAngle(toss.spinAxis, toss.spinRate * dt);
        toss.quat.premultiply(_tossScratchQ);
      } else {
        // Roll perpendicular to floor travel as it settles
        const hSpd = Math.hypot(toss.vel.x, toss.vel.z);
        if (hSpd > 0.03) {
          _tossScratchV.set(toss.vel.z / hSpd, 0, -toss.vel.x / hSpd);
          _tossScratchQ.setFromAxisAngle(_tossScratchV, (hSpd / 0.006) * dt);
          toss.quat.premultiply(_tossScratchQ);
        }
        buttEmberMat.emissiveIntensity = Math.max(0, 2.6 - (toss.t - 0.5) * 1.45);
        if (toss.t > 5.0) {
          toss.active = false;
          buttGroup.visible = false;
        }
      }
      if (toss.active) {
        buttGroup.position.copy(toss.pos);
        buttGroup.quaternion.copy(toss.quat);
      }
    }

    // Keep wisps updating briefly as they fade out even as hand drops away.
    // Curl: each wisp wanders on its own seeded sine while buoyancy lifts it;
    // it grows ~8x and thins out over a 1.6–2.7 s life.
    let anyWispVisible = false;
    for (let i = 0; i < wisps.length; i++) {
      const w = wisps[i];
      if (w.age >= w.maxAge) continue;
      w.age += dt;
      if (w.age >= w.maxAge) {
        w.sprite.visible = false;
        continue;
      }
      anyWispVisible = true;
      const u = w.age / w.maxAge;
      w.vx += Math.sin(w.age * 2.4 + w.seed * 6.283) * 0.030 * dt;
      w.vz += Math.cos(w.age * 1.9 + w.seed * 4.71) * 0.022 * dt;
      w.vy += 0.010 * dt;
      w.sprite.position.x += w.vx * dt;
      w.sprite.position.y += w.vy * dt;
      w.sprite.position.z += w.vz * dt;
      const sc = 0.016 * (0.5 + u * 4.4);
      w.sprite.scale.set(sc, sc, 1);
      w.mat.rotation += w.spin * dt;
      w.mat.opacity = Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.12)), 1.4) * 0.19;
    }

    if (blend <= 0.005 && !anyWispVisible && !toss.active) {
      pivot.visible = false;
      emberLight.intensity = 0;
      return;
    }
    pivot.visible = true;
    hands.root.visible = blend > 0.005;

    if (blend > 0.005) {
      // Climbing/mounting with cigarette: keep filter firmly pinched aside/low while ascending,
      // keeping ember & smoke uninterrupted, then return cleanly to mouth on cresting!
      const effectiveLift = lift * (1 - swapDip) * (1 - tossV) * (1 - climbB * 0.85);
      hands.setCarCigaretteFingers(
        effectiveLift,
        lit,
        elapsed,
        Math.min(1, tap + tossV * 0.9 + climbB * 0.35),
      );
      hands.updateSleeveWindOnly(dt, elapsed, 0.4 + climbB * 0.85, climbB * Math.cos(climbPhase) * 0.5);

      const easeIn = blend * blend * (3 - 2 * blend);
      const liftEase = lift * lift * (3 - 2 * lift) * (1 - climbB * 0.88);
      const flick = Math.sin(Math.PI * Math.min(1, tossV * 1.12));
      const climbWaveY = Math.sin(climbPhase) * 0.026 * climbB;
      const climbWaveZ = Math.cos(climbPhase) * 0.022 * climbB;

      pivot.position.set(
        THREE.MathUtils.lerp(_basePos.x, _liftPos.x, liftEase) +
          swapDip * 0.065 +
          climbB * 0.145 +
          Math.sin(elapsed * 1.7) * 0.0018,
        THREE.MathUtils.lerp(_basePos.y, _liftPos.y, liftEase) +
          _hiddenOffsetY * (1 - easeIn) -
          swapDip * 0.24 -
          climbB * 0.055 +
          climbWaveY -
          flick * 0.038 +
          Math.cos(elapsed * 2.1) * 0.0016,
        THREE.MathUtils.lerp(_basePos.z, _liftPos.z, liftEase) +
          swapDip * 0.04 -
          climbB * 0.085 +
          climbWaveZ,
      );
      pivot.rotation.set(
        THREE.MathUtils.lerp(-0.12, 0.06, liftEase) -
          (1 - easeIn) * 0.34 -
          swapDip * 0.52 -
          climbB * 0.28 -
          flick * 0.30,
        THREE.MathUtils.lerp(0.14, 0.22, liftEase) - swapDip * 0.26 + climbB * 0.22,
        THREE.MathUtils.lerp(0.05, 0.14, liftEase) - tap * 0.16 + swapDip * 0.22 - climbB * 0.24 - flick * 0.12,
      );

      // Burn the paper down in proportion to the draw (demo2 feeds cigBurn01
      // from accumulated draw-seconds: 10 s of draw = one whole cigarette).
      void puffsLeft;
      void maxPuffs;
      const fracLeft = THREE.MathUtils.clamp(1 - burn * 0.90, 0.10, 1.0);
      const paperLen = PAPER_FULL_LEN * fracLeft;
      paperMesh.scale.set(1, 1, fracLeft);
      paperMesh.position.set(0, 0, paperLen * 0.5);
      ashMesh.position.set(0, 0, paperLen + 0.004);
      emberMesh.position.set(0, 0, paperLen + 0.009);
      emberLight.position.set(0, 0.006, paperLen + 0.016);
      emberHalo.position.set(0, 0, paperLen + 0.010);

      // Ember flares hot bright orange-red during inhale lift & lighting
      const glow = (2.6 + liftEase * 5.4 + lit * 3.2 + Math.sin(elapsed * 11) * 0.35) * (1 - swapDip * 0.7);
      emberMat.emissiveIntensity = glow;
      emberLight.intensity = (0.38 + liftEase * 0.95 + lit * 0.55) * easeIn * (1 - swapDip * 0.65);
      // Halo: a live coal bloom — present at rest, flaring hard on the draw.
      emberHaloMat.opacity =
        (0.30 + liftEase * 0.42 + lit * 0.25) * easeIn * (1 - swapDip * 0.7) * (tossV > 0.02 ? 0 : 1);
      emberHalo.scale.setScalar(0.020 + liftEase * 0.016 + lit * 0.008);

      // Spawn smoke wisps from the ember tip: a thin idle thread at rest,
      // a full exhale stream while drawing (lift high) and just after.
      const drawing = liftEase > 0.55 ? 1 : 0;
      wispSpawnAccum += dt * (1.7 + drawing * 9.5 + lit * 2.0);
      if (wispSpawnAccum >= 1) {
        wispSpawnAccum = 0;
        const w = wisps[wispCursor++ % wisps.length];
        emberMesh.getWorldPosition(_emberLocal);
        pivot.worldToLocal(_emberLocal);
        w.sprite.position.copy(_emberLocal);
        w.sprite.scale.set(0.008, 0.008, 1);
        w.sprite.visible = true;
        w.age = 0;
        w.maxAge = 1.6 + w.seed * 1.1;
        w.spin = (w.seed - 0.5) * 1.5;
        w.mat.rotation = w.seed * 6.283;
        w.vx = (w.seed - 0.5) * 0.016;
        w.vy = 0.052 + w.seed * 0.026 + drawing * 0.012;
        w.vz = -0.016 - liftEase * 0.038;
      }
    } else {
      emberLight.intensity = 0;
      emberHaloMat.opacity = 0;
    }
  };

  return {
    update,
    dispose() {
      camera.remove(pivot);
      worldRoot.remove(buttGroup);
      filterGeo.dispose();
      filterMat.dispose();
      bandGeo.dispose();
      bandMat.dispose();
      paperGeo.dispose();
      paperMat.dispose();
      ashGeo.dispose();
      ashMat.dispose();
      emberGeo.dispose();
      emberMat.dispose();
      smokeTex.dispose();
      glowTex.dispose();
      emberHaloMat.dispose();
      buttFilterGeo.dispose();
      buttBandGeo.dispose();
      buttStubGeo.dispose();
      buttEmberGeo.dispose();
      buttEmberMat.dispose();
      for (const w of wisps) w.mat.dispose();
      hands.dispose();
    },
  };
}
