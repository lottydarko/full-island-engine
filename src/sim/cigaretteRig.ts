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
  pivot.add(hands.root);

  // Build composite cigarette prop (cork filter, paper tube, ash ring, glowing ember)
  const cigGroup = new THREE.Group();
  cigGroup.name = 'IntroCigaretteProp';

  const filterGeo = new THREE.CylinderGeometry(0.0038, 0.0038, 0.024, 12);
  filterGeo.rotateX(Math.PI / 2);
  const filterMat = new THREE.MeshStandardMaterial({
    color: 0xc98a4a,
    roughness: 0.78,
    metalness: 0.02,
  });
  const filterMesh = new THREE.Mesh(filterGeo, filterMat);
  filterMesh.position.set(0, 0, -0.012);
  cigGroup.add(filterMesh);

  const paperGeo = new THREE.CylinderGeometry(0.0037, 0.0037, 0.058, 12);
  paperGeo.rotateX(Math.PI / 2);
  const paperMat = new THREE.MeshStandardMaterial({
    color: 0xeae5dc,
    roughness: 0.86,
    metalness: 0.0,
  });
  const paperMesh = new THREE.Mesh(paperGeo, paperMat);
  paperMesh.position.set(0, 0, 0.029);
  cigGroup.add(paperMesh);

  const ashGeo = new THREE.CylinderGeometry(0.0036, 0.0038, 0.007, 12);
  ashGeo.rotateX(Math.PI / 2);
  const ashMat = new THREE.MeshStandardMaterial({
    color: 0x3b3836,
    roughness: 0.96,
    metalness: 0.0,
  });
  const ashMesh = new THREE.Mesh(ashGeo, ashMat);
  ashMesh.position.set(0, 0, 0.060);
  cigGroup.add(ashMesh);

  const emberGeo = new THREE.SphereGeometry(0.0039, 10, 8);
  const emberMat = new THREE.MeshStandardMaterial({
    color: 0xff5a1f,
    emissive: 0xff3b08,
    emissiveIntensity: 2.2,
    roughness: 0.45,
    metalness: 0.0,
  });
  const emberMesh = new THREE.Mesh(emberGeo, emberMat);
  emberMesh.position.set(0, 0, 0.064);
  cigGroup.add(emberMesh);

  const emberLight = new THREE.PointLight(0xff5a22, 0, 0.55, 2);
  emberLight.position.set(0, 0, 0.068);
  cigGroup.add(emberLight);

  // Pin cigarette cleanly between right index & middle fingers on rightIndex.mcp
  const idxSign = hands.rightIndex.mcp.position.x < 0 ? 1 : -1;
  cigGroup.position.set(idxSign * 0.0092, -0.0015, 0.036);
  cigGroup.rotation.set(0.18, idxSign * 0.62, 0.08);
  hands.rightIndex.mcp.add(cigGroup);

  // Pooled soft smoke wisps (zero per-frame allocations)
  const wispGeo = new THREE.SphereGeometry(0.012, 8, 6);
  const wisps: SmokeWisp[] = [];
  const wispContainer = new THREE.Group();
  wispContainer.name = 'CigaretteSmokeWisps';
  pivot.add(wispContainer);

  for (let i = 0; i < 10; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xcbd5e1,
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

  // Calibrated base & lifted hand pose in camera space so the cigarette lifts
  // cleanly from lower-right ready position up toward the mouth as smokeLift -> 1.
  const _basePos = new THREE.Vector3(0.135, -0.175, -0.265);
  const _liftPos = new THREE.Vector3(0.048, -0.072, -0.172);
  const _hiddenOffsetY = -0.24;

  const update = (
    dt: number,
    elapsed: number,
    active01: number,
    smokeLift01: number,
    isLighting01: number,
    ashTap01: number,
    puffsLeft: number,
    maxPuffs: number,
  ) => {
    const blend = THREE.MathUtils.clamp(active01, 0, 1);
    const lift = THREE.MathUtils.clamp(smokeLift01, 0, 1);
    const lit = THREE.MathUtils.clamp(isLighting01, 0, 1);
    const tap = THREE.MathUtils.clamp(ashTap01, 0, 1);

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
      const sc = 0.55 + u * 2.8;
      w.mesh.scale.setScalar(sc);
      w.mat.opacity = Math.sin(u * Math.PI) * 0.24;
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
      hands.setCarCigaretteFingers(lift, lit, elapsed, tap);
      hands.updateSleeveWindOnly(dt, elapsed, 0.4);

      const easeIn = blend * blend * (3 - 2 * blend);
      const liftEase = lift * lift * (3 - 2 * lift);

      // Move right hand smoothly from lowered-ready up to mouth on smokeLift
      pivot.position.set(
        THREE.MathUtils.lerp(_basePos.x, _liftPos.x, liftEase) +
          Math.sin(elapsed * 1.7) * 0.0025,
        THREE.MathUtils.lerp(_basePos.y, _liftPos.y, liftEase) +
          _hiddenOffsetY * (1 - easeIn) +
          Math.cos(elapsed * 2.1) * 0.002,
        THREE.MathUtils.lerp(_basePos.z, _liftPos.z, liftEase),
      );
      pivot.rotation.set(
        THREE.MathUtils.lerp(-0.28, 0.22, liftEase) - (1 - easeIn) * 0.35,
        THREE.MathUtils.lerp(-0.18, -0.52, liftEase),
        THREE.MathUtils.lerp(0.08, 0.28, liftEase) - tap * 0.16,
      );

      // Shorten the cigarette shaft visually across its 7 puffs
      const fracLeft = maxPuffs > 0 ? THREE.MathUtils.clamp(puffsLeft / maxPuffs, 0.18, 1) : 0.2;
      const paperLen = 0.058 * fracLeft;
      paperMesh.scale.set(1, 1, fracLeft);
      paperMesh.position.set(0, 0, paperLen * 0.5);
      ashMesh.position.set(0, 0, paperLen + 0.0025);
      emberMesh.position.set(0, 0, paperLen + 0.006);
      emberLight.position.set(0, 0, paperLen + 0.01);

      // Ember flares hot bright orange-red during inhale lift & lighting
      const glow = 1.6 + liftEase * 4.4 + lit * 2.2 + Math.sin(elapsed * 11) * 0.25;
      emberMat.emissiveIntensity = glow;
      emberLight.intensity = (0.18 + liftEase * 0.55) * easeIn;

      // Spawn thin drifting smoke wisps from the ember tip
      wispSpawnAccum += dt * (3.2 + liftEase * 5.0);
      if (wispSpawnAccum >= 1) {
        wispSpawnAccum = 0;
        const w = wisps[wispCursor++ % wisps.length];
        emberMesh.getWorldPosition(_emberLocal);
        pivot.worldToLocal(_emberLocal);
        w.mesh.position.copy(_emberLocal);
        w.mesh.scale.setScalar(0.5);
        w.mesh.visible = true;
        w.age = 0;
        w.maxAge = 0.85 + (wispCursor % 4) * 0.14;
        w.vx = ((wispCursor % 5) - 2) * 0.012;
        w.vy = 0.095 + (wispCursor % 3) * 0.02;
        w.vz = -0.025 - liftEase * 0.04;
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
