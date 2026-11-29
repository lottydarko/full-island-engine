// THE HOTEL — Sculpted Anatomical Character Cast WITH OUR FABRIC SYSTEM.
// Defects #2, #10, #12:
// - ZERO MakeHuman GLBs, ZERO network loads, ZERO BoxGeometry block models.
// - Sculpted LatheGeometry & CapsuleGeometry anatomical proportions (cranial jaw,
//   ribcage-to-waist taper, deltoids, forearms, thighs, calves, articulated hands/fingers).
// - Real woven fabric PBR materials (wool herringbone, Melton overcoat, Militsiya twill,
//   crimson concierge serge, crisp linen/apron, pebbled leather) with procedural weave
//   diffuse + bump + roughness maps and MeshPhysicalMaterial fabric sheen.
// - Layered garments: flared swaying coat skirts, lapels, collars, belts, epaulets,
//   aprons, ties, scarves, peaked caps, ushankas, kerchiefs, berets.
// - Living weighted motion: breathing, stride dip, hip sway, counter-rotating shoulders,
//   elbow lag, secondary coat-skirt & scarf follow-through.

import * as THREE from 'three';

export type HotelCastRole =
  | 'guest'
  | 'concierge'
  | 'maid'
  | 'security'
  | 'police'
  | 'buyer'
  | 'supplier'
  | 'rival_mob'
  | 'drifter';

export type HotelCastPoseState =
  | 'idle'
  | 'room_idle'
  | 'seated'
  | 'walk'
  | 'run'
  | 'stair_walk'
  | 'investigate_body'
  | 'knock_answer'
  | 'questioning'
  | 'aim_weapon'
  | 'grab_throw'
  | 'flee'
  | 'dead_floor'
  | 'dragged_by_wrists'
  | 'carried_behind_back';

export interface OldHotelHumanRig {
  root: THREE.Group;
  hips: THREE.Group;
  spine: THREE.Group;
  head: THREE.Group;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  leftHip: THREE.Group;
  leftKnee: THREE.Group;
  rightHip: THREE.Group;
  rightKnee: THREE.Group;
  coatSkirt: THREE.Group | null;
  scarfTail: THREE.Group | null;
  leftWristAnchor: THREE.Object3D;
  rightWristAnchor: THREE.Object3D;
  collarAnchor: THREE.Object3D;
  role: HotelCastRole;
  heightScale: number;
  seed: number;
  /** Shared/owned disposable materials for this rig instance (pooled geometries/textures are shared globally). */
  dispose: () => void;
}

type FabricKind = 'wool' | 'overcoat' | 'twill' | 'crimson' | 'cotton' | 'leather';

interface FabricTexSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

interface SharedCastPool {
  torsoGeo: THREE.LatheGeometry;
  pelvisGeo: THREE.LatheGeometry;
  coatSkirtGeo: THREE.LatheGeometry;
  headGeo: THREE.LatheGeometry;
  neckGeo: THREE.LatheGeometry;
  noseGeo: THREE.CapsuleGeometry;
  earGeo: THREE.SphereGeometry;
  upperArmGeo: THREE.LatheGeometry;
  forearmGeo: THREE.LatheGeometry;
  cuffGeo: THREE.CylinderGeometry;
  palmGeo: THREE.CapsuleGeometry;
  fingerGeo: THREE.CapsuleGeometry;
  thumbGeo: THREE.CapsuleGeometry;
  thighGeo: THREE.LatheGeometry;
  shinGeo: THREE.LatheGeometry;
  shoeGeo: THREE.CapsuleGeometry;
  shoeHeelGeo: THREE.CylinderGeometry;
  beltGeo: THREE.CylinderGeometry;
  collarGeo: THREE.TorusGeometry;
  lapelGeo: THREE.CapsuleGeometry;
  tieGeo: THREE.ConeGeometry;
  buttonGeo: THREE.SphereGeometry;
  epauletGeo: THREE.CapsuleGeometry;
  apronBibGeo: THREE.CylinderGeometry;
  apronSkirtGeo: THREE.CylinderGeometry;
  scarfWrapGeo: THREE.TorusGeometry;
  scarfTailGeo: THREE.CapsuleGeometry;
  capCrownGeo: THREE.LatheGeometry;
  capBandGeo: THREE.CylinderGeometry;
  capVisorGeo: THREE.CylinderGeometry;
  ushankaCrownGeo: THREE.LatheGeometry;
  ushankaFlapGeo: THREE.CapsuleGeometry;
  kerchiefTopGeo: THREE.SphereGeometry;
  kerchiefDrapeGeo: THREE.CylinderGeometry;
  beretGeo: THREE.LatheGeometry;
  hairCapGeo: THREE.SphereGeometry;
  hairSideGeo: THREE.CapsuleGeometry;
  hairBackGeo: THREE.CylinderGeometry;
  faceTextures: THREE.CanvasTexture[];
  fabrics: Partial<Record<FabricKind, FabricTexSet>>;
}

let _pool: SharedCastPool | null = null;

function makeLathe(
  pts: Array<[number, number]>,
  segments = 12,
  scaleX = 1,
  scaleZ = 1,
): THREE.LatheGeometry {
  const vecs = pts.map(([r, y]) => new THREE.Vector2(Math.max(0.001, r), y));
  const geo = new THREE.LatheGeometry(vecs, segments);
  if (scaleX !== 1 || scaleZ !== 1) {
    geo.scale(scaleX, 1, scaleZ);
  }
  geo.computeVertexNormals();
  return geo;
}

function makeFabricTextureSet(kind: FabricKind): FabricTexSet | null {
  if (typeof document === 'undefined') return null;
  const size = 128;
  const cMap = document.createElement('canvas');
  const cBump = document.createElement('canvas');
  const cRough = document.createElement('canvas');
  cMap.width = cBump.width = cRough.width = size;
  cMap.height = cBump.height = cRough.height = size;
  const ctxM = cMap.getContext('2d');
  const ctxB = cBump.getContext('2d');
  const ctxR = cRough.getContext('2d');
  if (!ctxM || !ctxB || !ctxR) return null;

  // Neutral white-base albedo modulated by weave grain so material.color tints cleanly
  ctxM.fillStyle = '#efefef';
  ctxM.fillRect(0, 0, size, size);
  ctxB.fillStyle = '#808080';
  ctxB.fillRect(0, 0, size, size);
  ctxR.fillStyle = kind === 'leather' ? '#969696' : '#dcdcdc';
  ctxR.fillRect(0, 0, size, size);

  if (kind === 'wool' || kind === 'overcoat') {
    // Herringbone / Melton brushed Soviet wool weave
    const step = kind === 'overcoat' ? 4 : 3;
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        const diag = ((x / step) + ((y / step) % 2 === 0 ? 1 : -1) * (y / step)) & 3;
        const bright = diag < 2 ? 248 : 220;
        const bump = diag < 2 ? 156 : 102;
        const rough = diag < 2 ? 225 : 244;
        ctxM.fillStyle = `rgb(${bright},${bright},${bright})`;
        ctxM.fillRect(x, y, step, step);
        ctxB.fillStyle = `rgb(${bump},${bump},${bump})`;
        ctxB.fillRect(x, y, step, step);
        ctxR.fillStyle = `rgb(${rough},${rough},${rough})`;
        ctxR.fillRect(x, y, step, step);
      }
    }
    // Fine vertical tailored seams & hem fold shadow
    ctxM.fillStyle = 'rgba(0,0,0,0.09)';
    ctxM.fillRect(size * 0.25, 0, 2, size);
    ctxM.fillRect(size * 0.75, 0, 2, size);
    ctxM.fillRect(0, size - 6, size, 6);
  } else if (kind === 'twill' || kind === 'crimson') {
    // Diagonal uniform serge twill
    for (let y = 0; y < size; y += 2) {
      for (let x = 0; x < size; x += 2) {
        const rib = ((x + y) >> 1) & 3;
        const v = rib === 0 ? 252 : rib === 1 ? 236 : rib === 2 ? 226 : 242;
        const b = rib === 0 ? 164 : rib === 2 ? 96 : 128;
        ctxM.fillStyle = `rgb(${v},${v},${v})`;
        ctxM.fillRect(x, y, 2, 2);
        ctxB.fillStyle = `rgb(${b},${b},${b})`;
        ctxB.fillRect(x, y, 2, 2);
      }
    }
    // Stitched center seam
    ctxM.fillStyle = 'rgba(0,0,0,0.12)';
    ctxM.fillRect(size * 0.5 - 1, 0, 2, size);
  } else if (kind === 'cotton') {
    // Fine plain linen/cotton weave
    for (let y = 0; y < size; y += 2) {
      ctxM.fillStyle = y % 4 === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.05)';
      ctxM.fillRect(0, y, size, 1);
      ctxB.fillStyle = y % 4 === 0 ? '#969696' : '#6c6c6c';
      ctxB.fillRect(0, y, size, 1);
    }
    for (let x = 0; x < size; x += 2) {
      ctxM.fillStyle = x % 4 === 0 ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.04)';
      ctxM.fillRect(x, 0, 1, size);
    }
  } else {
    // Pebbled dark Soviet overcoat leather with subtle crease lines
    let seed = 41321;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 480; i++) {
      const px = rnd() * size;
      const py = rnd() * size;
      const pr = 1.4 + rnd() * 2.4;
      const shade = Math.floor(110 + rnd() * 50);
      ctxB.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctxB.beginPath();
      ctxB.arc(px, py, pr, 0, Math.PI * 2);
      ctxB.fill();
      const rg = Math.floor(115 + rnd() * 55);
      ctxR.fillStyle = `rgb(${rg},${rg},${rg})`;
      ctxR.fillRect(px, py, 3, 3);
    }
  }

  const wrap = (c: HTMLCanvasElement, isColor: boolean): THREE.CanvasTexture => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(3, 3);
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  return {
    map: wrap(cMap, true),
    bumpMap: wrap(cBump, false),
    roughnessMap: wrap(cRough, false),
  };
}

function makePaintedFaceTex(variant: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  const skinTones = ['#dfb89c', '#d5a888', '#e5c6ad', '#c89778', '#d9b092', '#c39072'];
  const browColors = ['#2d2119', '#3d2c20', '#4f3a28', '#231c18', '#56493e', '#2f241e'];
  const skin = skinTones[variant % skinTones.length];
  const brow = browColors[(variant * 3) % browColors.length];
  const hasMustache = variant % 3 === 1;
  const hasGlasses = variant % 5 === 2;
  const hasStubble = variant % 4 === 0;

  // LatheGeometry UV u=0.5 faces +Z (after rotation.y alignment); center face at x=128
  ctx.fillStyle = skin;
  ctx.fillRect(0, 0, 256, 128);

  // Warm cheek & jaw contour shading
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, 'rgba(55, 32, 20, 0.14)');
  grad.addColorStop(0.45, 'rgba(255, 240, 225, 0.06)');
  grad.addColorStop(0.85, 'rgba(58, 34, 22, 0.18)');
  grad.addColorStop(1, 'rgba(42, 24, 16, 0.26)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 128);

  const cx = 128;
  if (hasStubble) {
    ctx.fillStyle = 'rgba(38, 30, 24, 0.15)';
    ctx.fillRect(cx - 32, 74, 64, 34);
  }

  // Brows
  ctx.fillStyle = brow;
  ctx.fillRect(cx - 26, 44, 18, 4);
  ctx.fillRect(cx + 8, 44, 18, 4);

  // Eyes (sclera + iris + pupil)
  ctx.fillStyle = '#ece9e2';
  ctx.fillRect(cx - 24, 52, 15, 7);
  ctx.fillRect(cx + 9, 52, 15, 7);
  ctx.fillStyle = variant % 2 === 0 ? '#2b3d4a' : '#3d2b1f';
  ctx.fillRect(cx - 19, 53, 6, 6);
  ctx.fillRect(cx + 13, 53, 6, 6);
  ctx.fillStyle = '#111111';
  ctx.fillRect(cx - 17, 54, 3, 3);
  ctx.fillRect(cx + 15, 54, 3, 3);

  // Under-eye shadows
  ctx.fillStyle = 'rgba(65, 38, 25, 0.22)';
  ctx.fillRect(cx - 25, 59, 17, 3);
  ctx.fillRect(cx + 8, 59, 17, 3);

  // 1970s dark horn-rimmed glasses
  if (hasGlasses) {
    ctx.strokeStyle = '#1f1c19';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(cx - 27, 49, 21, 13);
    ctx.strokeRect(cx + 6, 49, 21, 13);
    ctx.beginPath();
    ctx.moveTo(cx - 6, 55);
    ctx.lineTo(cx + 6, 55);
    ctx.stroke();
  }

  // Nose shadow
  ctx.fillStyle = 'rgba(84, 50, 35, 0.24)';
  ctx.fillRect(cx - 3, 52, 6, 20);
  ctx.fillStyle = 'rgba(58, 32, 22, 0.34)';
  ctx.fillRect(cx - 6, 71, 12, 3);

  // Mustache
  if (hasMustache) {
    ctx.fillStyle = brow;
    ctx.fillRect(cx - 16, 78, 32, 6);
    ctx.fillRect(cx - 19, 81, 5, 5);
    ctx.fillRect(cx + 14, 81, 5, 5);
  }

  // Mouth
  ctx.fillStyle = '#7e4842';
  ctx.fillRect(cx - 13, 87, 26, 4);
  ctx.fillStyle = 'rgba(35, 16, 14, 0.35)';
  ctx.fillRect(cx - 11, 89, 22, 2);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function getPool(): SharedCastPool {
  if (_pool) return _pool;
  const faceTextures: THREE.CanvasTexture[] = [];
  for (let i = 0; i < 8; i++) {
    const tex = makePaintedFaceTex(i);
    if (tex) faceTextures.push(tex);
  }
  const fabrics: Partial<Record<FabricKind, FabricTexSet>> = {};
  for (const k of ['wool', 'overcoat', 'twill', 'crimson', 'cotton', 'leather'] as FabricKind[]) {
    const set = makeFabricTextureSet(k);
    if (set) fabrics[k] = set;
  }

  // Sculpted anatomical LatheGeometry profiles (ZERO BoxGeometry!)
  const torsoGeo = makeLathe(
    [
      [0.145, 0.0],
      [0.158, 0.08],
      [0.168, 0.19],
      [0.195, 0.32],
      [0.212, 0.43],
      [0.185, 0.49],
      [0.082, 0.52],
    ],
    12,
    1.0,
    0.62,
  );
  const pelvisGeo = makeLathe(
    [
      [0.145, -0.09],
      [0.175, -0.02],
      [0.178, 0.05],
      [0.152, 0.10],
    ],
    12,
    1.0,
    0.66,
  );
  const coatSkirtGeo = makeLathe(
    [
      [0.215, -0.34],
      [0.202, -0.18],
      [0.184, -0.05],
      [0.168, 0.04],
    ],
    12,
    1.0,
    0.72,
  );
  // Sculpted human head (chin -> jaw -> cheeks -> brow -> rounded cranium)
  const headGeo = makeLathe(
    [
      [0.015, 0.0],
      [0.062, 0.025],
      [0.084, 0.068],
      [0.095, 0.118],
      [0.098, 0.165],
      [0.092, 0.205],
      [0.068, 0.232],
      [0.012, 0.246],
    ],
    14,
    0.94,
    1.06,
  );
  // Rotate so UV u=0.5 (face center) points directly toward +Z!
  headGeo.rotateY(Math.PI * 0.5);

  const neckGeo = makeLathe(
    [
      [0.064, 0.0],
      [0.054, 0.055],
      [0.056, 0.10],
    ],
    10,
  );
  const upperArmGeo = makeLathe(
    [
      [0.046, -0.28],
      [0.052, -0.16],
      [0.062, -0.05],
      [0.058, 0.01],
    ],
    10,
  );
  const forearmGeo = makeLathe(
    [
      [0.036, -0.25],
      [0.043, -0.14],
      [0.049, -0.03],
      [0.045, 0.0],
    ],
    10,
  );
  const thighGeo = makeLathe(
    [
      [0.064, -0.42],
      [0.078, -0.24],
      [0.092, -0.06],
      [0.082, 0.01],
    ],
    10,
    0.96,
    1.02,
  );
  const shinGeo = makeLathe(
    [
      [0.045, -0.40],
      [0.056, -0.26],
      [0.068, -0.12],
      [0.060, 0.0],
    ],
    10,
  );
  const shoeGeo = new THREE.CapsuleGeometry(0.052, 0.135, 5, 8);
  shoeGeo.rotateX(Math.PI * 0.5);
  shoeGeo.scale(1.0, 0.72, 1.0);

  const capCrownGeo = makeLathe(
    [
      [0.098, 0.0],
      [0.105, 0.03],
      [0.128, 0.072],
      [0.122, 0.088],
      [0.012, 0.094],
    ],
    14,
    1.0,
    1.06,
  );
  const capVisorGeo = new THREE.CylinderGeometry(0.115, 0.115, 0.014, 12, 1, false, -Math.PI * 0.42, Math.PI * 0.84);
  const ushankaCrownGeo = makeLathe(
    [
      [0.108, 0.0],
      [0.118, 0.045],
      [0.115, 0.095],
      [0.085, 0.122],
      [0.012, 0.130],
    ],
    12,
    1.04,
    1.08,
  );
  const beretGeo = makeLathe(
    [
      [0.098, 0.0],
      [0.132, 0.025],
      [0.124, 0.052],
      [0.012, 0.064],
    ],
    14,
  );

  _pool = {
    torsoGeo,
    pelvisGeo,
    coatSkirtGeo,
    headGeo,
    neckGeo,
    noseGeo: new THREE.CapsuleGeometry(0.013, 0.028, 4, 6),
    earGeo: new THREE.SphereGeometry(0.022, 7, 6),
    upperArmGeo,
    forearmGeo,
    cuffGeo: new THREE.CylinderGeometry(0.044, 0.046, 0.032, 10),
    palmGeo: new THREE.CapsuleGeometry(0.034, 0.038, 4, 7),
    fingerGeo: new THREE.CapsuleGeometry(0.026, 0.036, 4, 7),
    thumbGeo: new THREE.CapsuleGeometry(0.013, 0.028, 4, 6),
    thighGeo,
    shinGeo,
    shoeGeo,
    shoeHeelGeo: new THREE.CylinderGeometry(0.044, 0.042, 0.035, 8),
    beltGeo: new THREE.CylinderGeometry(0.168, 0.172, 0.046, 12),
    collarGeo: new THREE.TorusGeometry(0.085, 0.024, 7, 14),
    lapelGeo: new THREE.CapsuleGeometry(0.022, 0.17, 4, 7),
    tieGeo: new THREE.ConeGeometry(0.026, 0.24, 6),
    buttonGeo: new THREE.SphereGeometry(0.013, 6, 5),
    epauletGeo: new THREE.CapsuleGeometry(0.016, 0.072, 4, 6),
    apronBibGeo: new THREE.CylinderGeometry(0.168, 0.175, 0.27, 10, 1, true, -Math.PI * 0.26, Math.PI * 0.52),
    apronSkirtGeo: new THREE.CylinderGeometry(0.185, 0.215, 0.36, 10, 1, true, -Math.PI * 0.34, Math.PI * 0.68),
    scarfWrapGeo: new THREE.TorusGeometry(0.082, 0.028, 7, 14),
    scarfTailGeo: new THREE.CapsuleGeometry(0.026, 0.22, 4, 7),
    capCrownGeo,
    capBandGeo: new THREE.CylinderGeometry(0.102, 0.100, 0.032, 14),
    capVisorGeo,
    ushankaCrownGeo,
    ushankaFlapGeo: new THREE.CapsuleGeometry(0.026, 0.095, 4, 6),
    kerchiefTopGeo: new THREE.SphereGeometry(0.108, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
    kerchiefDrapeGeo: new THREE.CylinderGeometry(0.104, 0.125, 0.19, 10, 1, true, Math.PI * 0.55, Math.PI * 0.90),
    beretGeo,
    hairCapGeo: new THREE.SphereGeometry(0.104, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52),
    hairSideGeo: new THREE.CapsuleGeometry(0.022, 0.072, 4, 6),
    hairBackGeo: new THREE.CylinderGeometry(0.100, 0.094, 0.135, 10, 1, true, Math.PI * 0.62, Math.PI * 0.76),
    faceTextures,
    fabrics,
  };
  return _pool;
}

interface RolePalette {
  jacket: number;
  shirt: number;
  pants: number;
  shoes: number;
  skin: number;
  hair: number;
  accent: number;
  fabricKind: FabricKind;
  pantsFabric: FabricKind;
  hat: 'none' | 'peaked_cap' | 'kerchief' | 'ushanka' | 'beret';
  hatColor: number;
  hatBandColor: number;
  apron: boolean;
  tie: boolean;
  hasCoatSkirt: boolean;
  hasScarf: boolean;
  scarfColor: number;
}

function getPaletteForRole(role: HotelCastRole, seed: number): RolePalette {
  const skinChoices = [0xdfb89c, 0xd5a888, 0xe5c6ad, 0xc89778, 0xd9b092];
  const hairChoices = [0x2a2018, 0x3f2e22, 0x52463d, 0x1d1a18, 0x675b52, 0x3b281c];
  const skin = skinChoices[Math.abs(seed) % skinChoices.length];
  const hair = hairChoices[Math.abs(seed * 7 + 3) % hairChoices.length];

  if (role === 'concierge') {
    return {
      jacket: 0x7b1418, // Deep Soviet Hotel crimson serge uniform
      shirt: 0xebe6da,
      pants: 0x1c1e22,
      shoes: 0x141313,
      skin,
      hair: 0x635d58,
      accent: 0xd0a84e, // Brass buttons & braid
      fabricKind: 'crimson',
      pantsFabric: 'twill',
      hat: 'none',
      hatColor: 0x7b1418,
      hatBandColor: 0xd0a84e,
      apron: false,
      tie: true,
      hasCoatSkirt: true,
      hasScarf: false,
      scarfColor: 0x7b1418,
    };
  }
  if (role === 'maid') {
    return {
      jacket: 0x263142,
      shirt: 0xf0ede6,
      pants: 0x1f2836,
      shoes: 0x191717,
      skin,
      hair,
      accent: 0xf0ede6,
      fabricKind: 'cotton',
      pantsFabric: 'twill',
      hat: 'kerchief',
      hatColor: 0xedeae2,
      hatBandColor: 0xa82020,
      apron: true,
      tie: false,
      hasCoatSkirt: true,
      hasScarf: false,
      scarfColor: 0xedeae2,
    };
  }
  if (role === 'security') {
    return {
      jacket: 0x36424e,
      shirt: 0xd6d2c6,
      pants: 0x252c36,
      shoes: 0x141313,
      skin,
      hair,
      accent: 0xa62020,
      fabricKind: 'twill',
      pantsFabric: 'twill',
      hat: 'peaked_cap',
      hatColor: 0x303b46,
      hatBandColor: 0xa62020,
      apron: false,
      tie: true,
      hasCoatSkirt: true,
      hasScarf: false,
      scarfColor: 0xa62020,
    };
  }
  if (role === 'police') {
    return {
      jacket: 0x3c4f66, // 1970s Soviet Militsiya gray-blue wool serge
      shirt: 0xd2dae2,
      pants: 0x2a384a,
      shoes: 0x121215,
      skin,
      hair,
      accent: 0xc21c1c, // Bright Militsiya crimson piping & cap band
      fabricKind: 'twill',
      pantsFabric: 'twill',
      hat: 'peaked_cap',
      hatColor: 0x34475e,
      hatBandColor: 0xc21c1c,
      apron: false,
      tie: true,
      hasCoatSkirt: true,
      hasScarf: false,
      scarfColor: 0xc21c1c,
    };
  }
  if (role === 'buyer') {
    const buyerCoats = [0x42362c, 0x2f363d, 0x4f3d2d, 0x2f2c30];
    return {
      jacket: buyerCoats[Math.abs(seed) % buyerCoats.length],
      shirt: 0xc4bdb0,
      pants: 0x252629,
      shoes: 0x1b1714,
      skin,
      hair,
      accent: 0x8a6540,
      fabricKind: 'overcoat',
      pantsFabric: 'wool',
      hat: seed % 2 === 0 ? 'ushanka' : 'none',
      hatColor: 0x3c3229,
      hatBandColor: 0x231d18,
      apron: false,
      tie: false,
      hasCoatSkirt: true,
      hasScarf: true,
      scarfColor: 0x7b2525,
    };
  }
  if (role === 'supplier') {
    return {
      jacket: 0x241f1c, // Heavy dark pebbled leather overcoat
      shirt: 0x8c2222,
      pants: 0x1c1b1d,
      shoes: 0x131110,
      skin,
      hair: 0x231d19,
      accent: 0xb99042,
      fabricKind: 'leather',
      pantsFabric: 'wool',
      hat: 'ushanka',
      hatColor: 0x2c241e,
      hatBandColor: 0x504032,
      apron: false,
      tie: false,
      hasCoatSkirt: true,
      hasScarf: true,
      scarfColor: 0x6e1818,
    };
  }
  if (role === 'rival_mob') {
    const mobCoats = [0x2a181a, 0x1f2228, 0x34201c];
    return {
      jacket: mobCoats[Math.abs(seed) % mobCoats.length],
      shirt: 0x282628,
      pants: 0x18191c,
      shoes: 0x111010,
      skin,
      hair,
      accent: 0xa41c1c,
      fabricKind: 'leather',
      pantsFabric: 'twill',
      hat: seed % 3 === 0 ? 'ushanka' : 'none',
      hatColor: 0x221d1b,
      hatBandColor: 0x161414,
      apron: false,
      tie: false,
      hasCoatSkirt: true,
      hasScarf: false,
      scarfColor: 0x8f1a1a,
    };
  }
  if (role === 'drifter') {
    return {
      jacket: 0x4b443b,
      shirt: 0x8a8275,
      pants: 0x322f2b,
      shoes: 0x211d1a,
      skin,
      hair,
      accent: 0x635748,
      fabricKind: 'overcoat',
      pantsFabric: 'wool',
      hat: 'ushanka',
      hatColor: 0x463d34,
      hatBandColor: 0x2b2622,
      apron: false,
      tie: false,
      hasCoatSkirt: true,
      hasScarf: true,
      scarfColor: 0x5a4c3e,
    };
  }

  // Guests: authentic 1970s Soviet wool coats, knit cardigans, scarves, trousers
  const guestJackets = [0x61564a, 0x48564c, 0x643c3a, 0x4a505e, 0x706046, 0x3e4a57, 0x674d44, 0x54594a];
  const guestPants = [0x2c2a29, 0x34312d, 0x272c33, 0x3a352f];
  const guestScarves = [0x992626, 0xc7bba8, 0x3b4f45, 0x735238];
  const guestHats: Array<RolePalette['hat']> = ['none', 'none', 'none', 'beret', 'ushanka'];
  return {
    jacket: guestJackets[Math.abs(seed) % guestJackets.length],
    shirt: 0xdcd5c6,
    pants: guestPants[Math.abs(seed * 5 + 1) % guestPants.length],
    shoes: 0x1b1816,
    skin,
    hair,
    accent: 0x992824,
    fabricKind: seed % 2 === 0 ? 'wool' : 'overcoat',
    pantsFabric: 'wool',
    hat: guestHats[Math.abs(seed * 3 + 2) % guestHats.length],
    hatColor: guestJackets[Math.abs(seed + 2) % guestJackets.length],
    hatBandColor: 0x2d2825,
    apron: false,
    tie: seed % 3 === 0,
    hasCoatSkirt: seed % 3 !== 1,
    hasScarf: seed % 2 === 1,
    scarfColor: guestScarves[Math.abs(seed * 5) % guestScarves.length],
  };
}

/**
 * Builds OUR sculpted anatomical Hotel character dressed in real woven fabric PBR materials
 * (wool, Melton overcoat, Militsiya twill, crimson serge, linen, leather) with ZERO BoxGeometry
 * and ZERO MakeHuman GLBs.
 */
export function createOldHotelHuman(role: HotelCastRole, seed: number): OldHotelHumanRig {
  const pool = getPool();
  const pal = getPaletteForRole(role, seed);
  const ownedMats: THREE.Material[] = [];

  const makeFabricMat = (
    color: number,
    kind: FabricKind,
    roughBase: number,
    sheenAmt: number,
  ): THREE.MeshPhysicalMaterial => {
    const tex = pool.fabrics[kind];
    const m = new THREE.MeshPhysicalMaterial({
      color,
      map: tex?.map ?? null,
      bumpMap: tex?.bumpMap ?? null,
      bumpScale: kind === 'leather' ? 0.006 : 0.011,
      roughnessMap: tex?.roughnessMap ?? null,
      roughness: roughBase,
      metalness: kind === 'leather' ? 0.14 : 0.02,
      sheen: sheenAmt,
      sheenRoughness: kind === 'crimson' ? 0.58 : 0.78,
      sheenColor: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.35),
      side: kind === 'cotton' || kind === 'overcoat' || kind === 'wool' ? THREE.DoubleSide : THREE.FrontSide,
    });
    ownedMats.push(m);
    return m;
  };

  const makeStdMat = (params: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial => {
    const m = new THREE.MeshStandardMaterial(params);
    ownedMats.push(m);
    return m;
  };

  const jacketMat = makeFabricMat(
    pal.jacket,
    pal.fabricKind,
    pal.fabricKind === 'leather' ? 0.48 : 0.88,
    pal.fabricKind === 'leather' ? 0.18 : pal.fabricKind === 'crimson' ? 0.72 : 0.55,
  );
  const shirtMat = makeFabricMat(pal.shirt, 'cotton', 0.86, 0.35);
  const pantsMat = makeFabricMat(pal.pants, pal.pantsFabric, 0.88, 0.45);
  const shoeMat = makeStdMat({ color: pal.shoes, roughness: 0.46, metalness: 0.16 });
  const skinMat = makeStdMat({ color: pal.skin, roughness: 0.72, metalness: 0.02 });
  const hairMat = makeStdMat({ color: pal.hair, roughness: 0.90, metalness: 0.03 });
  const accentMat = makeStdMat({
    color: pal.accent,
    roughness: pal.accent === 0xd0a84e ? 0.34 : 0.62,
    metalness: pal.accent === 0xd0a84e ? 0.76 : 0.08,
  });

  const faceTex = pool.faceTextures.length > 0
    ? pool.faceTextures[Math.abs(seed) % pool.faceTextures.length]
    : null;
  const faceMat = makeStdMat({
    color: faceTex ? 0xffffff : pal.skin,
    map: faceTex,
    roughness: 0.72,
    metalness: 0.02,
  });

  const heightScale = 0.95 + (Math.abs(seed * 17) % 12) * 0.01;
  const root = new THREE.Group();
  root.name = `hotel_fabric_cast_${role}_${seed}`;
  root.scale.setScalar(heightScale);

  // Hips (~0.92m above ground)
  const hips = new THREE.Group();
  hips.position.set(0, 0.92, 0);
  root.add(hips);

  const pelvisMesh = new THREE.Mesh(pool.pelvisGeo, pantsMat);
  pelvisMesh.receiveShadow = true;
  hips.add(pelvisMesh);

  // Tailored flared coat skirt (animated secondary fabric follow-through!)
  let coatSkirt: THREE.Group | null = null;
  if (pal.hasCoatSkirt) {
    coatSkirt = new THREE.Group();
    coatSkirt.position.set(0, 0.04, 0);
    const skirtMesh = new THREE.Mesh(pool.coatSkirtGeo, jacketMat);
    skirtMesh.receiveShadow = true;
    coatSkirt.add(skirtMesh);
    hips.add(coatSkirt);
  }

  // Spine & Sculpted Fabric Torso
  const spine = new THREE.Group();
  spine.position.set(0, 0.07, 0);
  hips.add(spine);

  const torsoMesh = new THREE.Mesh(pool.torsoGeo, jacketMat);
  torsoMesh.receiveShadow = true;
  spine.add(torsoMesh);

  // Tailored coat collar & lapels
  const collar = new THREE.Mesh(pool.collarGeo, jacketMat);
  collar.rotation.x = Math.PI * 0.5;
  collar.position.set(0, 0.495, -0.005);
  spine.add(collar);

  const lapelL = new THREE.Mesh(pool.lapelGeo, jacketMat);
  lapelL.position.set(-0.068, 0.37, 0.118);
  lapelL.rotation.z = -0.24;
  spine.add(lapelL);
  const lapelR = new THREE.Mesh(pool.lapelGeo, jacketMat);
  lapelR.position.set(0.068, 0.37, 0.118);
  lapelR.rotation.z = 0.24;
  spine.add(lapelR);

  // Shirt bib inside V-neck
  const shirtBib = new THREE.Mesh(pool.lapelGeo, shirtMat);
  shirtBib.scale.set(2.1, 0.85, 0.45);
  shirtBib.position.set(0, 0.39, 0.108);
  spine.add(shirtBib);

  if (pal.tie) {
    const tieMesh = new THREE.Mesh(pool.tieGeo, accentMat);
    tieMesh.position.set(0, 0.32, 0.128);
    tieMesh.rotation.z = Math.PI;
    tieMesh.scale.set(1.0, 1.0, 0.32);
    spine.add(tieMesh);
  }

  // Sculpted leather waist belt
  const belt = new THREE.Mesh(pool.beltGeo, shoeMat);
  belt.scale.set(1.0, 1.0, 0.65);
  belt.position.set(0, 0.04, 0);
  spine.add(belt);

  if (role === 'concierge' || role === 'security' || role === 'police') {
    for (let b = 0; b < 3; b++) {
      const btn = new THREE.Mesh(pool.buttonGeo, accentMat);
      btn.position.set(0.036, 0.14 + b * 0.095, 0.128);
      spine.add(btn);
    }
    const epL = new THREE.Mesh(pool.epauletGeo, accentMat);
    epL.rotation.z = Math.PI * 0.5 - 0.12;
    epL.position.set(-0.16, 0.49, 0);
    spine.add(epL);
    const epR = new THREE.Mesh(pool.epauletGeo, accentMat);
    epR.rotation.z = Math.PI * 0.5 + 0.12;
    epR.position.set(0.16, 0.49, 0);
    spine.add(epR);
  }

  if (pal.apron) {
    const apronBib = new THREE.Mesh(pool.apronBibGeo, shirtMat);
    apronBib.scale.set(1.0, 1.0, 0.72);
    apronBib.position.set(0, 0.23, 0.012);
    spine.add(apronBib);
    const apronSkirt = new THREE.Mesh(pool.apronSkirtGeo, shirtMat);
    apronSkirt.scale.set(1.0, 1.0, 0.74);
    apronSkirt.position.set(0, -0.15, 0.015);
    hips.add(apronSkirt);
  }

  // Layered woven wool scarf with secondary animated tail
  let scarfTail: THREE.Group | null = null;
  if (pal.hasScarf) {
    const scarfMat = makeFabricMat(pal.scarfColor, 'wool', 0.90, 0.65);
    const wrap = new THREE.Mesh(pool.scarfWrapGeo, scarfMat);
    wrap.rotation.x = Math.PI * 0.5;
    wrap.position.set(0, 0.505, 0.006);
    spine.add(wrap);
    scarfTail = new THREE.Group();
    scarfTail.position.set(0.055, 0.48, 0.10);
    const tailMesh = new THREE.Mesh(pool.scarfTailGeo, scarfMat);
    tailMesh.position.set(0, -0.12, 0.015);
    tailMesh.scale.set(1.1, 1.0, 0.42);
    scarfTail.add(tailMesh);
    spine.add(scarfTail);
  }

  const collarAnchor = new THREE.Object3D();
  collarAnchor.position.set(0, 0.48, -0.06);
  spine.add(collarAnchor);

  // Neck + Sculpted Cranial/Jaw Head
  const head = new THREE.Group();
  head.position.set(0, 0.51, 0);
  spine.add(head);

  const neckMesh = new THREE.Mesh(pool.neckGeo, skinMat);
  neckMesh.position.set(0, 0.0, 0);
  head.add(neckMesh);

  const headMesh = new THREE.Mesh(pool.headGeo, faceMat);
  headMesh.position.set(0, 0.075, 0);
  head.add(headMesh);

  // Sculpted nose & ears
  const nose = new THREE.Mesh(pool.noseGeo, skinMat);
  nose.position.set(0, 0.185, 0.102);
  nose.rotation.x = -0.18;
  head.add(nose);

  const earL = new THREE.Mesh(pool.earGeo, skinMat);
  earL.scale.set(0.62, 1.25, 0.78);
  earL.position.set(-0.092, 0.19, -0.005);
  head.add(earL);
  const earR = earL.clone();
  earR.position.x = 0.092;
  head.add(earR);

  // Sculpted fabric headwear or parted 1970s hair
  if (pal.hat === 'peaked_cap') {
    const capMat = makeFabricMat(pal.hatColor, 'twill', 0.80, 0.45);
    const bandMat = makeFabricMat(pal.hatBandColor, 'crimson', 0.72, 0.52);
    const crown = new THREE.Mesh(pool.capCrownGeo, capMat);
    crown.position.set(0, 0.258, 0);
    head.add(crown);
    const band = new THREE.Mesh(pool.capBandGeo, bandMat);
    band.position.set(0, 0.264, 0);
    head.add(band);
    const visor = new THREE.Mesh(pool.capVisorGeo, shoeMat);
    visor.position.set(0, 0.248, 0.045);
    visor.rotation.x = 0.24;
    head.add(visor);
    const cockade = new THREE.Mesh(pool.buttonGeo, accentMat);
    cockade.scale.set(1.2, 1.4, 0.6);
    cockade.position.set(0, 0.295, 0.112);
    head.add(cockade);
  } else if (pal.hat === 'kerchief') {
    const kerchiefMat = makeFabricMat(pal.hatColor, 'cotton', 0.88, 0.42);
    const topWrap = new THREE.Mesh(pool.kerchiefTopGeo, kerchiefMat);
    topWrap.position.set(0, 0.21, -0.005);
    head.add(topWrap);
    const drape = new THREE.Mesh(pool.kerchiefDrapeGeo, kerchiefMat);
    drape.position.set(0, 0.15, -0.01);
    head.add(drape);
  } else if (pal.hat === 'ushanka') {
    const furMat = makeFabricMat(pal.hatColor, 'overcoat', 0.96, 0.75);
    const crown = new THREE.Mesh(pool.ushankaCrownGeo, furMat);
    crown.position.set(0, 0.23, 0);
    head.add(crown);
    const flapL = new THREE.Mesh(pool.ushankaFlapGeo, furMat);
    flapL.position.set(-0.106, 0.20, -0.008);
    flapL.rotation.z = 0.12;
    head.add(flapL);
    const flapR = new THREE.Mesh(pool.ushankaFlapGeo, furMat);
    flapR.position.set(0.106, 0.20, -0.008);
    flapR.rotation.z = -0.12;
    head.add(flapR);
  } else if (pal.hat === 'beret') {
    const beretMat = makeFabricMat(pal.hatColor, 'wool', 0.92, 0.68);
    const cap = new THREE.Mesh(pool.beretGeo, beretMat);
    cap.position.set(0.016, 0.268, -0.006);
    cap.rotation.z = -0.18;
    head.add(cap);
  } else {
    const hairTop = new THREE.Mesh(pool.hairCapGeo, hairMat);
    hairTop.scale.set(0.98, 0.86, 1.06);
    hairTop.position.set(0, 0.228, -0.006);
    head.add(hairTop);
    const hairBack = new THREE.Mesh(pool.hairBackGeo, hairMat);
    hairBack.position.set(0, 0.175, -0.01);
    head.add(hairBack);
    const sideL = new THREE.Mesh(pool.hairSideGeo, hairMat);
    sideL.position.set(-0.088, 0.21, -0.015);
    head.add(sideL);
    const sideR = sideL.clone();
    sideR.position.x = 0.088;
    head.add(sideR);
  }

  // Sculpted fabric-sleeved arms with articulated rounded palms & fingers
  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.225, 0.45, 0);
    spine.add(shoulder);

    const upper = new THREE.Mesh(pool.upperArmGeo, jacketMat);
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.28, 0);
    shoulder.add(elbow);

    const lower = new THREE.Mesh(pool.forearmGeo, jacketMat);
    elbow.add(lower);

    const cuff = new THREE.Mesh(pool.cuffGeo, shirtMat);
    cuff.position.set(0, -0.245, 0);
    elbow.add(cuff);

    const wristAnchor = new THREE.Object3D();
    wristAnchor.position.set(0, -0.27, 0);
    elbow.add(wristAnchor);

    const palm = new THREE.Mesh(pool.palmGeo, skinMat);
    palm.scale.set(1.0, 1.0, 0.56);
    palm.position.set(0, -0.042, 0);
    wristAnchor.add(palm);

    const fingers = new THREE.Mesh(pool.fingerGeo, skinMat);
    fingers.scale.set(1.18, 1.0, 0.52);
    fingers.position.set(0, -0.098, 0.012);
    fingers.rotation.x = 0.28;
    wristAnchor.add(fingers);

    const thumb = new THREE.Mesh(pool.thumbGeo, skinMat);
    thumb.position.set(-side * 0.036, -0.052, 0.02);
    thumb.rotation.z = side * 0.46;
    wristAnchor.add(thumb);

    return { shoulder, elbow, wristAnchor };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // Sculpted fabric trouser legs & curved leather dress shoes
  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.098, -0.05, 0);
    hips.add(hip);

    const thigh = new THREE.Mesh(pool.thighGeo, pantsMat);
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.42, 0);
    hip.add(knee);

    const shin = new THREE.Mesh(pool.shinGeo, pantsMat);
    knee.add(shin);

    const shoe = new THREE.Mesh(pool.shoeGeo, shoeMat);
    shoe.position.set(0, -0.415, 0.045);
    knee.add(shoe);

    const heel = new THREE.Mesh(pool.shoeHeelGeo, shoeMat);
    heel.position.set(0, -0.43, -0.018);
    knee.add(heel);

    return { hip, knee };
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  return {
    root,
    hips,
    spine,
    head,
    leftShoulder: leftArm.shoulder,
    leftElbow: leftArm.elbow,
    rightShoulder: rightArm.shoulder,
    rightElbow: rightArm.elbow,
    leftHip: leftLeg.hip,
    leftKnee: leftLeg.knee,
    rightHip: rightLeg.hip,
    rightKnee: rightLeg.knee,
    coatSkirt,
    scarfTail,
    leftWristAnchor: leftArm.wristAnchor,
    rightWristAnchor: rightArm.wristAnchor,
    collarAnchor,
    role,
    heightScale,
    seed,
    dispose: () => {
      for (const m of ownedMats) m.dispose();
    },
  };
}

/**
 * Drives living weighted procedural animation (Defect #10) on OUR fabric-clad Hotel characters.
 * Zero per-frame heap allocations; includes breathing, stride weight transfer, elbow lag,
 * head look weight, and secondary coat-skirt & scarf cloth follow-through.
 */
export function applyOldHotelHumanPose(
  rig: OldHotelHumanRig,
  pose: HotelCastPoseState,
  timeSec: number,
  speedMps = 0,
): void {
  const t = timeSec + rig.seed * 0.73;

  rig.hips.position.set(0, 0.92, 0);
  rig.hips.rotation.set(0, 0, 0);
  rig.spine.rotation.set(0, 0, 0);
  rig.head.rotation.set(0, 0, 0);
  rig.leftShoulder.rotation.set(0, 0, 0.06);
  rig.leftElbow.rotation.set(-0.16, 0, 0);
  rig.rightShoulder.rotation.set(0, 0, -0.06);
  rig.rightElbow.rotation.set(-0.16, 0, 0);
  rig.leftHip.rotation.set(0, 0, 0);
  rig.leftKnee.rotation.set(0, 0, 0);
  rig.rightHip.rotation.set(0, 0, 0);
  rig.rightKnee.rotation.set(0, 0, 0);
  if (rig.coatSkirt) rig.coatSkirt.rotation.set(0, 0, 0);
  if (rig.scarfTail) rig.scarfTail.rotation.set(0, 0, 0);

  if (pose === 'dead_floor') {
    rig.hips.position.set(0, 0.14, 0);
    rig.hips.rotation.set(-Math.PI * 0.5, 0, 0.18 * Math.sin(rig.seed));
    rig.spine.rotation.set(0.05, 0, 0.08);
    rig.head.rotation.set(0.12, 0.25 * Math.cos(rig.seed), 0.18);
    rig.leftShoulder.rotation.set(-0.35, 0, 0.52);
    rig.leftElbow.rotation.set(-0.42, 0, 0);
    rig.rightShoulder.rotation.set(-0.18, 0, -0.38);
    rig.rightElbow.rotation.set(-0.26, 0, 0);
    rig.leftHip.rotation.set(0.08, 0, 0.14);
    rig.leftKnee.rotation.set(0.24, 0, 0);
    rig.rightHip.rotation.set(-0.04, 0, -0.10);
    rig.rightKnee.rotation.set(0.14, 0, 0);
    return;
  }

  if (pose === 'dragged_by_wrists') {
    rig.hips.position.set(0, 0.16, 0);
    rig.hips.rotation.set(-Math.PI * 0.46, 0, 0);
    rig.spine.rotation.set(0.14, 0, Math.sin(t * 5.2) * 0.05);
    rig.head.rotation.set(0.26, Math.sin(t * 4.4) * 0.10, 0);
    rig.leftShoulder.rotation.set(-2.55, 0, 0.12);
    rig.leftElbow.rotation.set(-0.12, 0, 0);
    rig.rightShoulder.rotation.set(-2.55, 0, -0.12);
    rig.rightElbow.rotation.set(-0.12, 0, 0);
    rig.leftHip.rotation.set(0.12, 0, 0.08);
    rig.leftKnee.rotation.set(0.22 + Math.sin(t * 6.0) * 0.07, 0, 0);
    rig.rightHip.rotation.set(0.08, 0, -0.08);
    rig.rightKnee.rotation.set(0.18 - Math.sin(t * 6.0) * 0.07, 0, 0);
    return;
  }

  if (pose === 'carried_behind_back') {
    rig.hips.position.set(0, 0.62, 0);
    rig.hips.rotation.set(0.32, 0, 0);
    rig.spine.rotation.set(0.42, 0, Math.sin(t * 5.0) * 0.06);
    rig.head.rotation.set(0.55, Math.sin(t * 3.8) * 0.14, 0.14);
    rig.leftShoulder.rotation.set(-1.35, 0, 0.25);
    rig.leftElbow.rotation.set(-0.35, 0, 0);
    rig.rightShoulder.rotation.set(-1.35, 0, -0.25);
    rig.rightElbow.rotation.set(-0.35, 0, 0);
    rig.leftHip.rotation.set(-0.48, 0, 0.12);
    rig.leftKnee.rotation.set(0.85, 0, 0);
    rig.rightHip.rotation.set(-0.42, 0, -0.12);
    rig.rightKnee.rotation.set(0.78, 0, 0);
    return;
  }

  if (pose === 'seated') {
    const breath = Math.sin(t * 1.7);
    rig.hips.position.set(0, 0.50, 0);
    rig.spine.rotation.set(0.06 + breath * 0.02, Math.sin(t * 0.55) * 0.06, 0);
    rig.head.rotation.set(0.05 + Math.sin(t * 0.85) * 0.04, Math.sin(t * 0.52) * 0.24, 0);
    rig.leftHip.rotation.set(-1.45, 0, 0.08);
    rig.leftKnee.rotation.set(1.48, 0, 0);
    rig.rightHip.rotation.set(-1.42, 0, -0.08);
    rig.rightKnee.rotation.set(1.44, 0, 0);
    rig.leftShoulder.rotation.set(-0.42, 0.16, 0.10);
    rig.leftElbow.rotation.set(-0.85, 0, 0);
    rig.rightShoulder.rotation.set(-0.48 + Math.sin(t * 1.3) * 0.06, -0.14, -0.10);
    rig.rightElbow.rotation.set(-0.92, 0, 0);
    if (rig.coatSkirt) rig.coatSkirt.rotation.x = -0.58;
    return;
  }

  if (pose === 'aim_weapon') {
    const tremor = Math.sin(t * 5.2) * 0.015;
    rig.hips.position.set(0, 0.89, 0);
    rig.hips.rotation.y = -0.18;
    rig.spine.rotation.set(0.06, 0.20, 0);
    rig.head.rotation.set(0.02 + tremor, -0.04, -0.05);
    rig.leftHip.rotation.set(-0.16, 0, 0.06);
    rig.leftKnee.rotation.set(0.24, 0, 0);
    rig.rightHip.rotation.set(0.14, 0, -0.06);
    rig.rightKnee.rotation.set(0.18, 0, 0);
    rig.rightShoulder.rotation.set(-1.45 + tremor, -0.14, -0.06);
    rig.rightElbow.rotation.set(-0.18, 0, 0);
    rig.leftShoulder.rotation.set(-1.38 + tremor, 0.36, 0.08);
    rig.leftElbow.rotation.set(-0.45, 0, 0);
    return;
  }

  if (pose === 'grab_throw') {
    const heave = Math.sin(t * 6.5) * 0.16;
    rig.hips.position.set(0, 0.86 + Math.abs(heave) * 0.05, 0);
    rig.spine.rotation.set(0.24 + heave * 0.5, 0, 0);
    rig.head.rotation.set(-0.12, 0, 0);
    rig.leftShoulder.rotation.set(-1.35 - heave, 0.24, 0.16);
    rig.leftElbow.rotation.set(-0.52, 0, 0);
    rig.rightShoulder.rotation.set(-1.35 - heave, -0.24, -0.16);
    rig.rightElbow.rotation.set(-0.52, 0, 0);
    rig.leftHip.rotation.set(-0.22, 0, 0.08);
    rig.leftKnee.rotation.set(0.36, 0, 0);
    rig.rightHip.rotation.set(0.18, 0, -0.08);
    rig.rightKnee.rotation.set(0.26, 0, 0);
    return;
  }

  if (pose === 'investigate_body') {
    const sway = Math.sin(t * 2.1) * 0.06;
    rig.hips.position.set(0, 0.79, 0);
    rig.spine.rotation.set(0.68, sway, 0);
    rig.head.rotation.set(0.36, Math.sin(t * 1.6) * 0.20, 0);
    rig.leftHip.rotation.set(-0.36, 0, 0);
    rig.leftKnee.rotation.set(0.62, 0, 0);
    rig.rightHip.rotation.set(-0.28, 0, 0);
    rig.rightKnee.rotation.set(0.48, 0, 0);
    rig.leftShoulder.rotation.set(-0.92, 0, 0.12);
    rig.leftElbow.rotation.set(-0.35, 0, 0);
    rig.rightShoulder.rotation.set(-1.05 + Math.sin(t * 2.8) * 0.14, 0, -0.10);
    rig.rightElbow.rotation.set(-0.28, 0, 0);
    if (rig.coatSkirt) rig.coatSkirt.rotation.x = 0.24;
    return;
  }

  if (pose === 'questioning') {
    const nod = Math.sin(t * 2.4) * 0.08;
    const weightShift = Math.sin(t * 0.9) * 0.03;
    rig.hips.position.set(weightShift, 0.92, 0);
    rig.hips.rotation.z = -weightShift * 0.9;
    rig.spine.rotation.set(0.05, Math.sin(t * 0.9) * 0.06, weightShift * 0.7);
    rig.head.rotation.set(nod, Math.sin(t * 1.1) * 0.14, 0);
    rig.leftShoulder.rotation.set(-0.62, 0.20, 0.08);
    rig.leftElbow.rotation.set(-1.12, 0, 0);
    rig.rightShoulder.rotation.set(-0.48 + Math.sin(t * 3.1) * 0.10, -0.14, -0.06);
    rig.rightElbow.rotation.set(-0.95, 0, 0);
    return;
  }

  if (pose === 'knock_answer') {
    rig.spine.rotation.set(0.06, -0.12, 0);
    rig.head.rotation.set(0.02, Math.sin(t * 1.4) * 0.18, 0);
    rig.rightShoulder.rotation.set(-0.78, 0, -0.08);
    rig.rightElbow.rotation.set(-0.55, 0, 0);
    rig.leftShoulder.rotation.set(-0.12, 0, 0.08);
    rig.leftElbow.rotation.set(-0.22, 0, 0);
    return;
  }

  if (pose === 'idle' || pose === 'room_idle') {
    const breath = Math.sin(t * 1.85);
    const weightShift = Math.sin(t * 0.58) * 0.024;
    rig.hips.position.set(weightShift, 0.92 + breath * 0.009, 0);
    rig.hips.rotation.z = -weightShift * 1.2;
    rig.spine.rotation.set(0.02 + breath * 0.018, Math.sin(t * 0.42) * 0.06, weightShift * 0.9);
    rig.head.rotation.set(Math.sin(t * 0.88) * 0.04, Math.sin(t * 0.62) * 0.22, Math.sin(t * 0.45) * 0.03);
    rig.leftShoulder.rotation.set(Math.sin(t * 1.05) * 0.05, 0, 0.06 + breath * 0.015);
    rig.leftElbow.rotation.set(-0.18 - Math.sin(t * 0.8) * 0.04, 0, 0);
    rig.rightShoulder.rotation.set(
      pose === 'room_idle' ? -0.24 + Math.sin(t * 1.4) * 0.08 : -Math.sin(t * 1.05) * 0.05,
      0,
      -0.06 - breath * 0.015,
    );
    rig.rightElbow.rotation.set(pose === 'room_idle' ? -0.58 : -0.18, 0, 0);
    if (rig.scarfTail) rig.scarfTail.rotation.x = 0.04 + breath * 0.03;
    return;
  }

  // Weighted Walk / Run / Flee / Stair walk with stride dip, elbow lag, and secondary cloth follow-through
  const isFast = pose === 'run' || pose === 'flee';
  const isStair = pose === 'stair_walk';
  const cadence = isFast ? 10.6 : isStair ? 6.6 : Math.max(4.4, speedMps * 3.1);
  const phase = t * cadence;
  const stride = isFast ? 0.74 : isStair ? 0.58 : Math.min(0.54, Math.max(0.24, speedMps * 0.22));
  const s = Math.sin(phase);
  const c = Math.cos(phase);
  const lagS = Math.sin(phase - 0.35);

  // Double-frequency vertical stride bob + lateral hip weight transfer
  rig.hips.position.set(s * (isFast ? 0.022 : 0.014), 0.92 - (1 - Math.abs(c)) * (isFast ? 0.042 : 0.024), 0);
  rig.hips.rotation.set(0, s * 0.085, -s * 0.042);
  rig.spine.rotation.set(isFast ? 0.20 : isStair ? 0.14 : 0.05, -s * 0.11, s * 0.035);
  rig.head.rotation.set(isStair ? -0.08 : 0.02, s * 0.05, 0);

  // Legs with natural swing & knee flex
  rig.leftHip.rotation.x = s * stride;
  rig.leftKnee.rotation.x = Math.max(0, -c) * (isStair ? 1.02 : isFast ? 0.96 : 0.62);
  rig.rightHip.rotation.x = -s * stride;
  rig.rightKnee.rotation.x = Math.max(0, c) * (isStair ? 1.02 : isFast ? 0.96 : 0.62);

  // Secondary cloth motion: flared coat skirt & scarf lag stride velocity
  if (rig.coatSkirt) {
    rig.coatSkirt.rotation.x = (isFast ? 0.26 : 0.10) + Math.abs(lagS) * 0.12;
    rig.coatSkirt.rotation.z = -lagS * (isFast ? 0.14 : 0.07);
  }
  if (rig.scarfTail) {
    rig.scarfTail.rotation.x = (isFast ? 0.42 : 0.14) + Math.abs(lagS) * 0.16;
    rig.scarfTail.rotation.z = lagS * 0.14;
  }

  // Arms with natural delayed elbow lag (fleeing raises forearms defensively)
  if (pose === 'flee') {
    rig.leftShoulder.rotation.x = -0.88 - s * 0.58;
    rig.leftElbow.rotation.x = -1.18 + lagS * 0.18;
    rig.rightShoulder.rotation.x = -0.88 + s * 0.58;
    rig.rightElbow.rotation.x = -1.18 - lagS * 0.18;
    rig.head.rotation.y = Math.sin(t * 5.2) * 0.24;
  } else {
    rig.leftShoulder.rotation.x = -s * stride * 0.88;
    rig.leftElbow.rotation.x = -0.22 - Math.max(0, lagS) * 0.42;
    rig.rightShoulder.rotation.x = s * stride * 0.88;
    rig.rightElbow.rotation.x = -0.22 - Math.max(0, -lagS) * 0.42;
  }
}
