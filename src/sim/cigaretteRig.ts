// First-person cigarette smoking viewmodel driven strictly through the kit
// hands' existing intro-scene smoke channel (setCarCigaretteFingers /
// smokeLift in src/fps/hands.ts). Zero per-frame allocations.

import * as THREE from 'three';
import { buildRealisticHands, type RealisticHandsRig } from '../fps/hands';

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
  ) => void;
  dispose: () => void;
}

interface SmokeWisp {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  maxAge: number;
  vx: number;
  vy: number;
  vz: number;
}

export function createCigaretteSmokeRig(
  camera: THREE.PerspectiveCamera,
  maxAnisotropy = 4,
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

  // Pin cigarette cleanly between right index & middle fingers on rightIndex.mcp,
  // with cork filter pointing BACK to the mouth (middle of bottom third) and lit tip outward!
  const idxSign = hands.rightIndex.mcp.position.x < 0 ? 1 : -1;
  cigGroup.position.set(idxSign * 0.012, 0.012, 0.036);
  cigGroup.rotation.set(0.14, idxSign * -0.46, -0.06);
  hands.rightIndex.mcp.add(cigGroup);

  // Pooled soft smoke wisps (zero per-frame allocations)
  const wispGeo = new THREE.SphereGeometry(0.014, 8, 6);
  const wisps: SmokeWisp[] = [];
  const wispContainer = new THREE.Group();
  wispContainer.name = 'CigaretteSmokeWisps';
  pivot.add(wispContainer);

  for (let i = 0; i < 12; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xd8e0ea,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(wispGeo, mat);
    mesh.visible = false;
    wispContainer.add(mesh);
    wisps.push({ mesh, mat, age: 99, maxAge: 1.0, vx: 0, vy: 0, vz: 0 });
  }
  let wispCursor = 0;
  let wispSpawnAccum = 0;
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
  ) => {
    const blend = THREE.MathUtils.clamp(active01, 0, 1);
    const lift = THREE.MathUtils.clamp(smokeLift01, 0, 1);
    const lit = THREE.MathUtils.clamp(isLighting01, 0, 1);
    const tap = THREE.MathUtils.clamp(ashTap01, 0, 1);
    const burn = THREE.MathUtils.clamp(cigBurn01, 0, 1);
    const swapDip = THREE.MathUtils.clamp(swapDip01, 0, 1);

    // Keep wisps updating briefly as they fade out even as hand drops away
    let anyWispVisible = false;
    for (let i = 0; i < wisps.length; i++) {
      const w = wisps[i];
      if (w.age >= w.maxAge) continue;
      w.age += dt;
      if (w.age >= w.maxAge) {
        w.mesh.visible = false;
        continue;
      }
      anyWispVisible = true;
      const u = w.age / w.maxAge;
      w.mesh.position.x += w.vx * dt;
      w.mesh.position.y += w.vy * dt;
      w.mesh.position.z += w.vz * dt;
      const sc = 0.55 + u * 2.9;
      w.mesh.scale.setScalar(sc);
      w.mat.opacity = Math.sin(u * Math.PI) * 0.30;
    }

    if (blend <= 0.005 && !anyWispVisible) {
      pivot.visible = false;
      emberLight.intensity = 0;
      return;
    }
    pivot.visible = true;
    hands.root.visible = blend > 0.005;

    if (blend > 0.005) {
      // Drive the kit's existing intro-scene smoke channel directly
      hands.setCarCigaretteFingers(lift * (1 - swapDip), lit, elapsed, tap);
      hands.updateSleeveWindOnly(dt, elapsed, 0.4);

      const easeIn = blend * blend * (3 - 2 * blend);
      const liftEase = lift * lift * (3 - 2 * lift);

      // Pull hand down & bring cigarette filter right to the mouth at the middle of the bottom third;
      // dip cleanly down & inward when grabbing a fresh cigarette from the pack!
      pivot.position.set(
        THREE.MathUtils.lerp(_basePos.x, _liftPos.x, liftEase) +
          swapDip * 0.065 +
          Math.sin(elapsed * 1.7) * 0.0018,
        THREE.MathUtils.lerp(_basePos.y, _liftPos.y, liftEase) +
          _hiddenOffsetY * (1 - easeIn) -
          swapDip * 0.24 +
          Math.cos(elapsed * 2.1) * 0.0016,
        THREE.MathUtils.lerp(_basePos.z, _liftPos.z, liftEase) + swapDip * 0.04,
      );
      pivot.rotation.set(
        THREE.MathUtils.lerp(-0.12, 0.06, liftEase) - (1 - easeIn) * 0.34 - swapDip * 0.52,
        THREE.MathUtils.lerp(0.14, 0.22, liftEase) - swapDip * 0.26,
        THREE.MathUtils.lerp(0.05, 0.14, liftEase) - tap * 0.16 + swapDip * 0.22,
      );

      // Visibly burn cigarette paper down fast from full stick to filter stub!
      void puffsLeft;
      void maxPuffs;
      const fracLeft = THREE.MathUtils.clamp(1 - burn * 0.90, 0.10, 1.0);
      const paperLen = PAPER_FULL_LEN * fracLeft;
      paperMesh.scale.set(1, 1, fracLeft);
      paperMesh.position.set(0, 0, paperLen * 0.5);
      ashMesh.position.set(0, 0, paperLen + 0.004);
      emberMesh.position.set(0, 0, paperLen + 0.009);
      emberLight.position.set(0, 0.006, paperLen + 0.016);

      // Ember flares hot bright orange-red during inhale lift & lighting
      const glow = (2.6 + liftEase * 5.4 + lit * 3.2 + Math.sin(elapsed * 11) * 0.35) * (1 - swapDip * 0.7);
      emberMat.emissiveIntensity = glow;
      emberLight.intensity = (0.38 + liftEase * 0.95 + lit * 0.55) * easeIn * (1 - swapDip * 0.65);

      // Spawn drifting smoke wisps from the ember tip
      wispSpawnAccum += dt * (4.2 + liftEase * 6.5);
      if (wispSpawnAccum >= 1) {
        wispSpawnAccum = 0;
        const w = wisps[wispCursor++ % wisps.length];
        emberMesh.getWorldPosition(_emberLocal);
        pivot.worldToLocal(_emberLocal);
        w.mesh.position.copy(_emberLocal);
        w.mesh.scale.setScalar(0.52);
        w.mesh.visible = true;
        w.age = 0;
        w.maxAge = 0.9 + (wispCursor % 4) * 0.14;
        w.vx = ((wispCursor % 5) - 2) * 0.014;
        w.vy = 0.088 + (wispCursor % 3) * 0.022;
        w.vz = -0.025 - liftEase * 0.045;
      }
    } else {
      emberLight.intensity = 0;
    }
  };

  return {
    update,
    dispose() {
      camera.remove(pivot);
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
      wispGeo.dispose();
      for (const w of wisps) w.mat.dispose();
      hands.dispose();
    },
  };
}
