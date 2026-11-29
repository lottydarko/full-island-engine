// Pooled green cigarette-box pickups dropped by killed enemies in ?demo=2.
// Walking over a green pack adds 7 cigarettes (+1 pack) to the player's stash.
// Zero per-frame heap allocations in hot loops.

import * as THREE from 'three';

export const CIGARETTES_PER_PACK = 7;
const MAX_ACTIVE_BOXES = 36;

interface PickupSlot {
  group: THREE.Group;
  active: boolean;
  x: number;
  y: number;
  z: number;
  spawnElapsed: number;
  bobPhase: number;
}

export interface CigarettePickupManager {
  root: THREE.Group;
  maybeDropAt: (x: number, z: number, force?: boolean, y?: number) => boolean;
  update: (dt: number, elapsed: number) => void;
  collectNear: (px: number, pz: number, radiusM?: number, py?: number) => number;
  getActiveCount: () => number;
  clearAll: () => void;
  dispose: () => void;
}

function createGreenPackTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;

  // Matte archival forest-green carton
  ctx.fillStyle = '#1b6d3b';
  ctx.fillRect(0, 0, 128, 128);

  // Darker lid crease & weathered paper grain
  ctx.fillStyle = '#134f2a';
  ctx.fillRect(0, 0, 128, 34);
  ctx.fillStyle = '#0e361d';
  ctx.fillRect(0, 32, 128, 4);

  // Crisp off-white archival band (no brand/logo/text)
  ctx.fillStyle = '#dce4de';
  ctx.fillRect(14, 46, 100, 40);
  ctx.fillStyle = '#1b6d3b';
  ctx.fillRect(22, 54, 84, 6);
  ctx.fillStyle = '#9aa89e';
  ctx.fillRect(22, 66, 84, 4);

  // Subtle scuff speckling
  ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
  for (let i = 0; i < 90; i++) {
    ctx.fillRect((i * 41) % 126, (i * 67) % 126, 2, 2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCigarettePickupSystem(): CigarettePickupManager {
  const root = new THREE.Group();
  root.name = 'CigarettePickups';

  const packTex = createGreenPackTexture();
  const boxGeo = new THREE.BoxGeometry(0.14, 0.2, 0.065);
  const foilGeo = new THREE.BoxGeometry(0.128, 0.032, 0.056);
  const ringGeo = new THREE.RingGeometry(0.18, 0.24, 16);
  ringGeo.rotateX(-Math.PI / 2);

  const packMat = new THREE.MeshStandardMaterial({
    map: packTex,
    roughness: 0.58,
    metalness: 0.08,
    emissive: 0x0f4d26,
    emissiveIntensity: 0.52,
  });
  const foilMat = new THREE.MeshStandardMaterial({
    color: 0xd1dbd4,
    roughness: 0.35,
    metalness: 0.55,
    emissive: 0x163d24,
    emissiveIntensity: 0.25,
  });
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x32a85c,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });

  const slots: PickupSlot[] = [];
  for (let i = 0; i < MAX_ACTIVE_BOXES; i++) {
    const group = new THREE.Group();
    const box = new THREE.Mesh(boxGeo, packMat);
    box.position.y = 0.12;
    box.castShadow = false;
    box.receiveShadow = true;
    group.add(box);

    const foil = new THREE.Mesh(foilGeo, foilMat);
    foil.position.y = 0.222;
    group.add(foil);

    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.025;
    group.add(ring);

    group.visible = false;
    root.add(group);
    slots.push({
      group,
      active: false,
      x: 0,
      y: 0,
      z: 0,
      spawnElapsed: 0,
      bobPhase: i * 1.1,
    });
  }

  let killsWithoutDrop = 0;

  const maybeDropAt = (x: number, z: number, force = false, y = 0): boolean => {
    killsWithoutDrop++;
    // ~42% base drop rate, guaranteed every 3rd kill so player never starves
    const shouldDrop = force || killsWithoutDrop >= 3 || Math.random() < 0.42;
    if (!shouldDrop) return false;

    let slot: PickupSlot | null = null;
    let oldestSlot: PickupSlot = slots[0];
    for (let i = 0; i < slots.length; i++) {
      if (!slots[i].active) {
        slot = slots[i];
        break;
      }
      if (slots[i].spawnElapsed < oldestSlot.spawnElapsed) {
        oldestSlot = slots[i];
      }
    }
    if (!slot) slot = oldestSlot;

    killsWithoutDrop = 0;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.spawnElapsed = 0;
    slot.group.position.set(x, y, z);
    slot.group.visible = true;
    return true;
  };

  const update = (dt: number, elapsed: number) => {
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      if (!s.active) continue;
      s.spawnElapsed += dt;
      const boxMesh = s.group.children[0];
      const foilMesh = s.group.children[1];
      const ringMesh = s.group.children[2];
      const bob = Math.sin(elapsed * 3.1 + s.bobPhase) * 0.045;
      const rot = elapsed * 1.45 + s.bobPhase;
      if (boxMesh) {
        boxMesh.position.y = 0.16 + bob;
        boxMesh.rotation.y = rot;
        boxMesh.rotation.z = 0.14;
      }
      if (foilMesh) {
        foilMesh.position.y = 0.26 + bob;
        foilMesh.rotation.y = rot;
        foilMesh.rotation.z = 0.14;
      }
      if (ringMesh) {
        const pulse = 0.92 + Math.sin(elapsed * 4.2 + s.bobPhase) * 0.14;
        ringMesh.scale.setScalar(pulse);
      }
    }
  };

  const collectNear = (px: number, pz: number, radiusM = 2.25, py?: number): number => {
    const r2 = radiusM * radiusM;
    let collected = 0;
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      if (!s.active) continue;
      if (py !== undefined && Math.abs(s.y - (py - 1.5)) > 2.4) continue;
      const dx = s.x - px;
      const dz = s.z - pz;
      if (dx * dx + dz * dz <= r2) {
        s.active = false;
        s.group.visible = false;
        collected++;
      }
    }
    return collected;
  };

  const getActiveCount = () => {
    let n = 0;
    for (let i = 0; i < slots.length; i++) {
      if (slots[i].active) n++;
    }
    return n;
  };

  const clearAll = () => {
    killsWithoutDrop = 0;
    for (let i = 0; i < slots.length; i++) {
      slots[i].active = false;
      slots[i].group.visible = false;
    }
  };

  const dispose = () => {
    clearAll();
    boxGeo.dispose();
    foilGeo.dispose();
    ringGeo.dispose();
    packMat.dispose();
    foilMat.dispose();
    ringMat.dispose();
    packTex.dispose();
    root.clear();
  };

  return {
    root,
    maybeDropAt,
    update,
    collectNear,
    getActiveCount,
    clearAll,
    dispose,
  };
}
