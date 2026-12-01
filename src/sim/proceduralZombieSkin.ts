// Visual-only skin, 512² procedural canvas textures + matching bump/roughness maps,
// vertex-AO shading, sculpted beveled humanoid parts, hood/hair/beanie/bare-head
// variants, and hit-wound decal for the demo's zombies.
// Zero AI, zero spawning, zero hitboxes, zero audio, zero external assets.
//
// Proportions & grounding contract:
// - Standing hip height stays strictly at THIGH_L (0.40) + SHIN_L (0.38) + BOOT_H (0.09) = 0.87 m
// - Boot soles sit flush at y = -BOOT_H (-0.09) in anklePivot space
// - Head height is ~1/7.6 of total standing height (~0.215 m total, narrow human skull)
// - Built ONCE per system in createZombieSkinAssets(); all geometries, textures,
//   and materials are shared across the entire wave for 60 fps Chromebook performance.

import * as THREE from 'three';

export const SKIN_THIGH_L = 0.40;
export const SKIN_SHIN_L = 0.38;
export const SKIN_BOOT_H = 0.09;
export const SKIN_HIP_HALF_W = 0.098;
export const SKIN_STAND_HIP_Y = SKIN_THIGH_L + SKIN_SHIN_L + SKIN_BOOT_H; // 0.87 m exact

export interface ShadowWalkerFingerRig {
  proxPivot: THREE.Group;
  distPivot: THREE.Group;
  phase: number;
  freq: number;
  baseSplayZ: number;
  isThumb: boolean;
}

export interface ShadowWalkerHandRig {
  handPivot: THREE.Group;
  fingers: ShadowWalkerFingerRig[];
}

export interface ShadowWalkerMatSwap {
  mesh: THREE.Mesh;
  humanMat: THREE.Material;
  blackMat: THREE.Material;
}

export interface ShadowWalkerVisualData {
  matSwaps: ShadowWalkerMatSwap[];
  eyeGroup: THREE.Group;
  leftEye: THREE.Mesh;
  rightEye: THREE.Mesh;
  eyeGlow: THREE.Sprite;
  leftHand: ShadowWalkerHandRig;
  rightHand: ShadowWalkerHandRig;
  leftUpperArmMesh: THREE.Mesh;
  rightUpperArmMesh: THREE.Mesh;
  leftForearmMesh: THREE.Mesh;
  rightForearmMesh: THREE.Mesh;
  collarMesh: THREE.Mesh;
  implantedBlades: THREE.Mesh[];
}

export interface ZombieLimbRig {
  rig: THREE.Group;
  pelvisPivot: THREE.Group;
  spinePivot: THREE.Group;
  headPivot: THREE.Group;
  leftHipPivot: THREE.Group;
  leftKneePivot: THREE.Group;
  leftAnklePivot: THREE.Group;
  rightHipPivot: THREE.Group;
  rightKneePivot: THREE.Group;
  rightAnklePivot: THREE.Group;
  leftShoulderPivot: THREE.Group;
  leftElbowPivot: THREE.Group;
  rightShoulderPivot: THREE.Group;
  rightElbowPivot: THREE.Group;
  coatBackPivot: THREE.Group;
  coatLeftPivot: THREE.Group;
  coatRightPivot: THREE.Group;
  coatFrontLeftPivot: THREE.Group;
  coatFrontRightPivot: THREE.Group;
  scarfPivot: THREE.Group;
  woundDecal: THREE.Mesh;
  bloodPool: THREE.Mesh;
  contactShadow: THREE.Mesh;
  variantIndex: number;
  armAsymL: number;
  armAsymR: number;
  dragArmSide: -1 | 0 | 1;
  walker?: ShadowWalkerVisualData;
}

interface VariantPalette {
  name: string;
  skinBase: [number, number, number];
  skinBlotch: [number, number, number];
  skinShadow: [number, number, number];
  jacketBase: [number, number, number];
  jacketAccent: [number, number, number];
  shirtBase: [number, number, number];
  pantsBase: [number, number, number];
  bootColor: number;
  hairColor: number;
  grimeLevel: number;
  skinSeed: number;
  clothSeed: number;
}

const ZOMBIE_VARIANTS: readonly VariantPalette[] = [
  {
    name: 'olive_parka_ashen',
    skinBase: [92, 97, 84],
    skinBlotch: [60, 66, 54],
    skinShadow: [34, 36, 32],
    jacketBase: [54, 63, 50],
    jacketAccent: [34, 40, 32],
    shirtBase: [76, 74, 67],
    pantsBase: [40, 46, 54],
    bootColor: 0x1d1b19,
    hairColor: 0x1c1917,
    grimeLevel: 0.90,
    skinSeed: 101,
    clothSeed: 211,
  },
  {
    name: 'umber_workcoat_sallow',
    skinBase: [99, 93, 79],
    skinBlotch: [66, 56, 50],
    skinShadow: [39, 32, 30],
    jacketBase: [76, 56, 42],
    jacketAccent: [46, 32, 24],
    shirtBase: [68, 66, 61],
    pantsBase: [44, 43, 42],
    bootColor: 0x29201a,
    hairColor: 0x2b211a,
    grimeLevel: 0.97,
    skinSeed: 307,
    clothSeed: 409,
  },
  {
    name: 'slate_windbreaker_cyanotic',
    skinBase: [84, 90, 90],
    skinBlotch: [53, 58, 64],
    skinShadow: [32, 35, 40],
    jacketBase: [46, 56, 66],
    jacketAccent: [28, 36, 44],
    shirtBase: [80, 80, 76],
    pantsBase: [46, 48, 40],
    bootColor: 0x191b1d,
    hairColor: 0x292a2c,
    grimeLevel: 0.80,
    skinSeed: 521,
    clothSeed: 617,
  },
  {
    name: 'oxblood_flannel_necrotic',
    skinBase: [88, 86, 74],
    skinBlotch: [62, 50, 47],
    skinShadow: [36, 28, 27],
    jacketBase: [74, 42, 43],
    jacketAccent: [42, 24, 25],
    shirtBase: [62, 63, 60],
    pantsBase: [50, 43, 37],
    bootColor: 0x221c18,
    hairColor: 0x181615,
    grimeLevel: 1.0,
    skinSeed: 733,
    clothSeed: 827,
  },
  {
    name: 'drab_hoodie_bruised',
    skinBase: [81, 87, 75],
    skinBlotch: [54, 54, 58],
    skinShadow: [32, 32, 34],
    jacketBase: [66, 64, 55],
    jacketAccent: [42, 40, 34],
    shirtBase: [52, 55, 58],
    pantsBase: [32, 36, 43],
    bootColor: 0x1c1a19,
    hairColor: 0x332f2a,
    grimeLevel: 0.94,
    skinSeed: 941,
    clothSeed: 1031,
  },
];

function makeSeededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function rgbStr(r: number, g: number, b: number, a = 1): string {
  return a >= 0.999
    ? `rgb(${clampByte(r)},${clampByte(g)},${clampByte(b)})`
    : `rgba(${clampByte(r)},${clampByte(g)},${clampByte(b)},${a.toFixed(3)})`;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D | null] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function toSrgbTex(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  // GRAPHICS PUNCH-UP (Nov 30, 2026): anisotropy keeps the painted cloth /
  // skin detail readable at the raking angles warehouse fights happen at —
  // without it the 512² canvases smear flat at distance.
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function toLinearTex(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Derives a matching bumpMap & roughnessMap from a painted 512x512 albedo canvas:
 * darker areas (folds, pockets, wounds, seams, mud) become physically lower
 * (bump) and rougher/duller (`roughnessMap` inverse luma -> dark albedo = rough),
 * while collar edges, buttons, and taut highlights catch raking flashlight sheen.
 */
function deriveBumpAndRoughCanvases(
  srcCanvas: HTMLCanvasElement,
  opts: { baseRoughByte: number; contrast: number; invertRough?: boolean },
): { bump: HTMLCanvasElement; rough: HTMLCanvasElement } {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const [bump, bCtx] = makeCanvas(w, h);
  const [rough, rCtx] = makeCanvas(w, h);
  const sCtx = srcCanvas.getContext('2d');
  if (!sCtx || !bCtx || !rCtx) return { bump, rough };

  const srcData = sCtx.getImageData(0, 0, w, h);
  const bImg = bCtx.createImageData(w, h);
  const rImg = rCtx.createImageData(w, h);
  const sd = srcData.data;
  const bd = bImg.data;
  const rd = rImg.data;

  // Compute average luma first so height/roughness centers cleanly around variant tone
  let sum = 0;
  for (let i = 0; i < sd.length; i += 4) {
    sum += sd[i] * 0.299 + sd[i + 1] * 0.587 + sd[i + 2] * 0.114;
  }
  const avgLuma = sum / Math.max(1, sd.length / 4);

  for (let i = 0; i < sd.length; i += 4) {
    const luma = sd[i] * 0.299 + sd[i + 1] * 0.587 + sd[i + 2] * 0.114;
    const delta = (luma - avgLuma) * opts.contrast;
    const bVal = clampByte(128 + delta);
    // Dark grime/wounds/crevices = rougher (higher roughness byte toward 242),
    // taut ridges & damp blood stains = slightly lower roughness
    const rVal = opts.invertRough
      ? clampByte(opts.baseRoughByte - delta * 0.72)
      : clampByte(opts.baseRoughByte + delta * 0.45);

    bd[i] = bVal;
    bd[i + 1] = bVal;
    bd[i + 2] = bVal;
    bd[i + 3] = 255;

    rd[i] = rVal;
    rd[i + 1] = rVal;
    rd[i + 2] = rVal;
    rd[i + 3] = 255;
  }

  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  return { bump, rough };
}

/**
 * 512x512 mottled necrotic skin canvas with lividity, veins, scratches,
 * bite wounds, and dark maroon blood stains — never flat or uniform noise.
 */
function paintSkinBodyCanvas(v: VariantPalette): HTMLCanvasElement {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  if (!ctx) return canvas;
  const r = makeSeededRand(v.skinSeed);
  const [br, bg, bb] = v.skinBase;
  const [lr, lg, lb] = v.skinBlotch;
  const [sr, sg, sb] = v.skinShadow;

  ctx.fillStyle = rgbStr(br, bg, bb);
  ctx.fillRect(0, 0, size, size);

  // Broad organic lividity & mottled decomposition patches
  for (let i = 0; i < 64; i++) {
    const x = r() * size;
    const y = r() * size;
    const rad = 24 + r() * 78;
    const useDark = r() < 0.58;
    const cr = useDark ? lr : br * 0.86 + 9;
    const cg = useDark ? lg : bg * 0.89 + 7;
    const cb = useDark ? lb : bb * 0.83;
    const g = ctx.createRadialGradient(x, y, 4, x, y, rad);
    g.addColorStop(0, rgbStr(cr, cg, cb, 0.26 + r() * 0.2));
    g.addColorStop(1, rgbStr(cr, cg, cb, 0));
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }

  // Bruised purple-brown / olive necrotic marbling
  for (let i = 0; i < 34; i++) {
    const x = r() * size;
    const y = r() * size;
    const rad = 16 + r() * 44;
    const g = ctx.createRadialGradient(x, y, 2, x, y, rad);
    g.addColorStop(0, rgbStr(sr + 16, sg + 4, sb + 12, 0.30 * v.grimeLevel));
    g.addColorStop(1, rgbStr(sr, sg, sb, 0));
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }

  // Fine branching subcutaneous veins
  ctx.lineCap = 'round';
  for (let i = 0; i < 42; i++) {
    let x = r() * size;
    let y = r() * size;
    ctx.strokeStyle = rgbStr(sr + 6, sg + 10, sb + 14, 0.24 + r() * 0.16);
    ctx.lineWidth = 1.4 + r() * 2.2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    const segs = 3 + Math.floor(r() * 5);
    for (let s = 0; s < segs; s++) {
      x += (r() - 0.5) * 48;
      y += (r() - 0.5) * 48;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Explicit jagged claw scratches across skin (3 parallel gouges)
  for (let gIdx = 0; gIdx < 3; gIdx++) {
    const sx = 80 + r() * (size - 160);
    const sy = 90 + r() * (size - 180);
    const ang = (r() - 0.5) * 1.4;
    const len = 52 + r() * 76;
    for (let k = -1; k <= 1; k++) {
      const ox = -Math.sin(ang) * k * 9;
      const oy = Math.cos(ang) * k * 9;
      // Swollen edge
      ctx.strokeStyle = rgbStr(64, 24, 24, 0.36);
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(sx + ox, sy + oy);
      ctx.lineTo(sx + ox + Math.cos(ang) * len, sy + oy + Math.sin(ang) * len);
      ctx.stroke();
      // Deep maroon gouge core
      ctx.strokeStyle = rgbStr(34, 8, 9, 0.85);
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(sx + ox, sy + oy);
      ctx.lineTo(sx + ox + Math.cos(ang) * len, sy + oy + Math.sin(ang) * len);
      ctx.stroke();
    }
  }

  // Jagged bite mark wound (bruised ring + torn dark tooth punctures + drip)
  const bx = 130 + r() * (size - 260);
  const by = 140 + r() * (size - 280);
  const bHalo = ctx.createRadialGradient(bx, by, 6, bx, by, 44);
  bHalo.addColorStop(0, rgbStr(44, 12, 13, 0.65));
  bHalo.addColorStop(0.6, rgbStr(58, 28, 28, 0.35));
  bHalo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = bHalo;
  ctx.fillRect(bx - 48, by - 48, 96, 96);

  for (let t = 0; t < 10; t++) {
    const ta = (t / 10) * Math.PI * 2;
    const px = bx + Math.cos(ta) * 19;
    const py = by + Math.sin(ta) * 14;
    ctx.fillStyle = 'rgba(28, 6, 7, 0.90)';
    ctx.beginPath();
    ctx.arc(px, py, 3.2 + r() * 1.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle vertical grime / AO darkening at top & bottom
  const ao = ctx.createLinearGradient(0, 0, 0, size);
  ao.addColorStop(0, rgbStr(16, 18, 16, 0.28));
  ao.addColorStop(0.2, 'rgba(0,0,0,0)');
  ao.addColorStop(0.8, 'rgba(0,0,0,0)');
  ao.addColorStop(1, rgbStr(14, 16, 14, 0.42));
  ctx.fillStyle = ao;
  ctx.fillRect(0, 0, size, size);

  return canvas;
}

/**
 * 512x512 painted face texture — readable at 1m:
 * heavy brow shadow, sunken dark eye pits (zero glow), nasal shadow & nostrils,
 * gaunt cheeks, open crooked mouth with dull teeth hints and blood at corner/chin.
 */
function paintZombieFaceCanvas(v: VariantPalette): HTMLCanvasElement {
  const size = 512;
  const baseCanvas = paintSkinBodyCanvas(v);
  const ctx = baseCanvas.getContext('2d');
  if (!ctx) return baseCanvas;
  const r = makeSeededRand(v.skinSeed + 777);
  const [br, bg, bb] = v.skinBase;
  const [sr, sg, sb] = v.skinShadow;

  // 1. Hairline & forehead grime shadow
  const topGrad = ctx.createLinearGradient(0, 0, 0, size * 0.32);
  topGrad.addColorStop(0, rgbStr(14, 15, 13, 0.78));
  topGrad.addColorStop(0.55, rgbStr(sr, sg, sb, 0.30));
  topGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, size, size * 0.34);

  // 2. Temple & side curvature shading
  const sideL = ctx.createLinearGradient(0, 0, size * 0.25, 0);
  sideL.addColorStop(0, rgbStr(14, 16, 14, 0.68));
  sideL.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sideL;
  ctx.fillRect(0, 0, size * 0.25, size);

  const sideR = ctx.createLinearGradient(size, 0, size * 0.75, 0);
  sideR.addColorStop(0, rgbStr(14, 16, 14, 0.68));
  sideR.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sideR;
  ctx.fillRect(size * 0.75, 0, size * 0.25, size);

  // 3. Forehead tension creases + heavy overhanging brow shadow
  ctx.strokeStyle = rgbStr(sr - 6, sg - 6, sb - 6, 0.55);
  ctx.lineWidth = 3.2;
  for (let row = 0; row < 3; row++) {
    const wy = size * (0.19 + row * 0.036);
    ctx.beginPath();
    ctx.moveTo(size * 0.28, wy);
    ctx.quadraticCurveTo(size * 0.5, wy - 8 + row * 3, size * 0.72, wy + 2);
    ctx.stroke();
  }

  const browHi = ctx.createRadialGradient(size * 0.5, size * 0.285, 16, size * 0.5, size * 0.285, 152);
  browHi.addColorStop(0, rgbStr(br + 18, bg + 16, bb + 12, 0.36));
  browHi.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = browHi;
  ctx.fillRect(56, 80, size - 112, 128);

  const browUnder = ctx.createLinearGradient(0, size * 0.305, 0, size * 0.44);
  browUnder.addColorStop(0, rgbStr(10, 11, 10, 0.78));
  browUnder.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = browUnder;
  ctx.fillRect(64, size * 0.305, size - 128, size * 0.14);

  // 4. Deep sunken dark eye sockets (pure matte darkness inside — NO glow!)
  const eyeY = size * 0.415;
  const eyeXs = [size * 0.335, size * 0.665];
  for (let i = 0; i < 2; i++) {
    const ex = eyeXs[i];
    const outerSock = ctx.createRadialGradient(ex, eyeY + 6, 8, ex, eyeY + 4, 70);
    outerSock.addColorStop(0, rgbStr(10, 9, 10, 0.96));
    outerSock.addColorStop(0.52, rgbStr(28, 22, 24, 0.70));
    outerSock.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = outerSock;
    ctx.fillRect(ex - 72, eyeY - 68, 144, 144);

    // Deep sunken pit
    ctx.fillStyle = 'rgba(6, 6, 7, 0.98)';
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, 35, 25, i === 0 ? 0.16 : -0.16, 0, Math.PI * 2);
    ctx.fill();

    // Sunken under-eye bag creases
    ctx.strokeStyle = rgbStr(22, 20, 20, 0.65);
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(ex, eyeY + 8, 28, 0.25, Math.PI - 0.25);
    ctx.stroke();
    ctx.strokeStyle = rgbStr(16, 15, 16, 0.42);
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(ex, eyeY + 14, 34, 0.35, Math.PI - 0.35);
    ctx.stroke();

    // Very faint matte sunken pupil glint deep inside pit (dark, strictly non-glowing)
    const px = ex + (i === 0 ? 3 : -3);
    const py = eyeY + 2;
    ctx.fillStyle = 'rgba(42, 41, 36, 0.46)';
    ctx.beginPath();
    ctx.arc(px, py, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(4, 4, 5, 0.96)';
    ctx.beginPath();
    ctx.arc(px, py, 4.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // 5. Gaunt cheekbone highlights & hollow cheek shadows
  for (const side of [-1, 1]) {
    const cx = size * (0.5 + side * 0.23);
    const cy = size * 0.54;
    const hi = ctx.createRadialGradient(cx, cy - 20, 4, cx, cy - 20, 44);
    hi.addColorStop(0, rgbStr(br + 16, bg + 14, bb + 10, 0.30));
    hi.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = hi;
    ctx.fillRect(cx - 48, cy - 68, 96, 96);

    const hollow = ctx.createRadialGradient(
      size * (0.5 + side * 0.21),
      size * 0.65,
      8,
      size * (0.5 + side * 0.21),
      size * 0.65,
      56,
    );
    hollow.addColorStop(0, rgbStr(14, 15, 13, 0.74));
    hollow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = hollow;
    ctx.fillRect(cx - 64, size * 0.52, 128, 128);
  }

  // 6. Nasal bridge highlight, deep lateral shadow, & dark nostrils
  const noseShadow = ctx.createRadialGradient(size * 0.5, size * 0.56, 4, size * 0.5, size * 0.56, 36);
  noseShadow.addColorStop(0, rgbStr(14, 13, 12, 0.72));
  noseShadow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = noseShadow;
  ctx.fillRect(size * 0.42, size * 0.48, size * 0.16, size * 0.16);

  ctx.fillStyle = rgbStr(br + 14, bg + 12, bb + 9, 0.34);
  ctx.fillRect(size * 0.486, size * 0.42, size * 0.028, size * 0.12);

  ctx.fillStyle = 'rgba(9, 8, 8, 0.94)';
  ctx.beginPath();
  ctx.ellipse(size * 0.474, size * 0.568, 8.5, 10.5, -0.25, 0, Math.PI * 2);
  ctx.ellipse(size * 0.526, size * 0.568, 8.5, 10.5, 0.25, 0, Math.PI * 2);
  ctx.fill();

  // 7. Open dark jagged mouth with stained teeth hints & corner blood
  const mx = size * 0.5;
  const my = size * 0.745;
  const mouthHalo = ctx.createRadialGradient(mx, my, 16, mx, my, 84);
  mouthHalo.addColorStop(0, rgbStr(18, 10, 10, 0.88));
  mouthHalo.addColorStop(0.65, rgbStr(42, 18, 16, 0.48));
  mouthHalo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = mouthHalo;
  ctx.fillRect(mx - 88, my - 68, 176, 136);

  // Split lip border & dark mouth pit
  ctx.fillStyle = 'rgba(7, 5, 6, 0.98)';
  ctx.beginPath();
  ctx.ellipse(mx, my, 56, 31, 0.04 * (r() - 0.5), 0, Math.PI * 2);
  ctx.fill();

  // Uneven dull stained tooth hints upper & lower
  ctx.fillStyle = 'rgba(102, 95, 76, 0.68)';
  for (let t = -3; t <= 3; t++) {
    if (r() < 0.18) continue;
    const tx = mx + t * 12.6 - 4.4;
    const hUp = 10 + r() * 5;
    ctx.fillRect(tx, my - 23, 8.2, hUp);
    if (r() < 0.72) {
      ctx.fillRect(tx + 1.0, my + 12, 7.6, 8 + r() * 4);
    }
  }

  // Deep interior throat shadow
  const throat = ctx.createRadialGradient(mx, my + 2, 4, mx, my + 2, 44);
  throat.addColorStop(0, 'rgba(4, 3, 4, 0.94)');
  throat.addColorStop(0.7, 'rgba(12, 7, 7, 0.52)');
  throat.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = throat;
  ctx.beginPath();
  ctx.ellipse(mx, my, 48, 24, 0, 0, Math.PI * 2);
  ctx.fill();

  // 8. Dark-maroon blood smeared at corner of mouth & dripping down chin
  const cornerSide = r() < 0.5 ? -1 : 1;
  const cBlood = ctx.createRadialGradient(mx + cornerSide * 48, my + 6, 3, mx + cornerSide * 48, my + 10, 32);
  cBlood.addColorStop(0, 'rgba(54, 7, 9, 0.88)');
  cBlood.addColorStop(1, 'rgba(44, 6, 8, 0)');
  ctx.fillStyle = cBlood;
  ctx.fillRect(mx + cornerSide * 48 - 34, my - 24, 68, 68);

  for (let i = 0; i < 12; i++) {
    const sx = mx + cornerSide * 22 + (r() - 0.5) * 66;
    const sy = my + 12 + r() * 14;
    const len = 26 + r() * 70;
    ctx.strokeStyle =
      r() < 0.7
        ? rgbStr(48, 9, 10, 0.52 * v.grimeLevel)
        : rgbStr(18, 18, 16, 0.36 * v.grimeLevel);
    ctx.lineWidth = 3.5 + r() * 7;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + (r() - 0.5) * 14, sy + len);
    ctx.stroke();
  }

  // 9. Strong under-chin AO darkening
  const chinAo = ctx.createLinearGradient(0, size * 0.82, 0, size);
  chinAo.addColorStop(0, 'rgba(0,0,0,0)');
  chinAo.addColorStop(1, rgbStr(8, 9, 8, 0.86));
  ctx.fillStyle = chinAo;
  ctx.fillRect(0, size * 0.82, size, size * 0.18);

  return baseCanvas;
}

/**
 * 512x512 feature-rich garment canvas:
 * - Jacket: collar fold line, stitched placket + weathered buttons, chest/hip pockets,
 *   side seams, ragged tears revealing dark inner blood/skin, mud gradient toward hem.
 * - Shirt: collar V-neck, button placket, blood/sweat stains, torn ribs.
 * - Pants: stitched seam & pockets, knee wear/tears, ankle cuffs, heavy ground dirt gradient.
 */
function paintFabricCanvas(
  baseRgb: [number, number, number],
  accentRgb: [number, number, number],
  skinRgb: [number, number, number],
  grimeLevel: number,
  seed: number,
  options: { kind: 'jacket' | 'shirt' | 'pants'; bottomGrimeStrength: number; topShadowStrength: number },
): HTMLCanvasElement {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  if (!ctx) return canvas;
  const r = makeSeededRand(seed);
  const [br, bg, bb] = baseRgb;
  const [ar, ag, ab] = accentRgb;
  const [skr, skg, skb] = skinRgb;

  ctx.fillStyle = rgbStr(br, bg, bb);
  ctx.fillRect(0, 0, size, size);

  // Subtle vertical cloth drapery folds
  for (let i = 0; i < 24; i++) {
    const x = r() * size;
    const w = 14 + r() * 42;
    const fold = ctx.createLinearGradient(x, 0, x + w, 0);
    fold.addColorStop(0, 'rgba(0,0,0,0)');
    fold.addColorStop(0.5, rgbStr(ar * 0.72, ag * 0.72, ab * 0.72, 0.34 + r() * 0.24));
    fold.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = fold;
    ctx.fillRect(x, 0, w, size);
  }

  // Crisp woven canvas/denim weave
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  for (let y = 0; y < size; y += 4) {
    ctx.fillRect(0, y, size, 1.5);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.045)';
  for (let x = 0; x < size; x += 6) {
    ctx.fillRect(x, 0, 1.5, size);
  }

  // Garment-specific real tailoring features (collar, placket, buttons, pockets, cuffs, seams)
  if (options.kind === 'jacket' || options.kind === 'shirt') {
    // Vertical center placket & stitching line
    const cx = size * 0.5;
    ctx.fillStyle = rgbStr(ar * 0.85, ag * 0.85, ab * 0.85, 0.65);
    ctx.fillRect(cx - 14, size * 0.16, 28, size * 0.78);
    ctx.strokeStyle = rgbStr(br + 24, bg + 22, bb + 18, 0.36);
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.moveTo(cx - 11, size * 0.16);
    ctx.lineTo(cx - 11, size * 0.94);
    ctx.moveTo(cx + 11, size * 0.16);
    ctx.lineTo(cx + 11, size * 0.94);
    ctx.stroke();
    ctx.setLineDash([]);

    // Collar V-line & lapel folds at top
    ctx.strokeStyle = 'rgba(10, 10, 10, 0.75)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(cx - 88, 0);
    ctx.lineTo(cx, size * 0.19);
    ctx.lineTo(cx + 88, 0);
    ctx.stroke();
    ctx.strokeStyle = rgbStr(br + 28, bg + 26, bb + 22, 0.42);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - 78, 0);
    ctx.lineTo(cx, size * 0.17);
    ctx.lineTo(cx + 78, 0);
    ctx.stroke();

    // Weathered buttons down placket
    for (let b = 0; b < 5; b++) {
      const by = size * (0.24 + b * 0.14);
      ctx.fillStyle = 'rgba(14, 13, 12, 0.9)';
      ctx.beginPath();
      ctx.arc(cx, by, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = rgbStr(br + 30, bg + 28, bb + 24, 0.55);
      ctx.beginPath();
      ctx.arc(cx - 1.5, by - 1.5, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    if (options.kind === 'jacket') {
      // Two stitched utility pockets (left & right chest/hip)
      for (const side of [-1, 1]) {
        const px = cx + side * 124 - 44;
        const py = size * 0.52;
        ctx.fillStyle = rgbStr(ar * 0.9, ag * 0.9, ab * 0.9, 0.52);
        ctx.fillRect(px, py, 88, 96);
        ctx.strokeStyle = 'rgba(12, 12, 12, 0.65)';
        ctx.lineWidth = 3;
        ctx.strokeRect(px, py, 88, 96);
        // Pocket flap + top stitch
        ctx.fillStyle = rgbStr(br + 8, bg + 8, bb + 6, 0.78);
        ctx.fillRect(px - 3, py - 4, 94, 24);
        ctx.strokeRect(px - 3, py - 4, 94, 24);
      }
    }
  } else {
    // Pants: outer side seams, front slash pockets, knee crease lines, folded cuffs
    ctx.strokeStyle = 'rgba(10, 10, 10, 0.62)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(size * 0.14, 0);
    ctx.lineTo(size * 0.14, size);
    ctx.moveTo(size * 0.86, 0);
    ctx.lineTo(size * 0.86, size);
    ctx.stroke();

    // Angled trouser pockets at top
    ctx.strokeStyle = 'rgba(10, 10, 10, 0.72)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(size * 0.18, size * 0.04);
    ctx.lineTo(size * 0.34, size * 0.24);
    ctx.moveTo(size * 0.82, size * 0.04);
    ctx.lineTo(size * 0.66, size * 0.24);
    ctx.stroke();

    // Folded trouser hem cuff seam near bottom
    ctx.fillStyle = rgbStr(ar * 0.8, ag * 0.8, ab * 0.8, 0.58);
    ctx.fillRect(0, size * 0.88, size, size * 0.12);
    ctx.strokeStyle = 'rgba(12, 12, 12, 0.78)';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(0, size * 0.88);
    ctx.lineTo(size, size * 0.88);
    ctx.stroke();
  }

  // Bloodstains, sweat grime & mud blotches
  for (let i = 0; i < 42; i++) {
    const x = r() * size;
    const y = r() * size;
    const rad = 20 + r() * 78;
    const isBlood = r() < 0.28;
    const g = ctx.createRadialGradient(x, y, 4, x, y, rad);
    if (isBlood) {
      g.addColorStop(0, rgbStr(48, 10, 11, 0.44 * grimeLevel));
      g.addColorStop(1, 'rgba(48, 10, 11, 0)');
    } else {
      g.addColorStop(0, rgbStr(ar * 0.6, ag * 0.6, ab * 0.6, 0.34 * grimeLevel));
      g.addColorStop(1, 'rgba(0,0,0,0)');
    }
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }

  // Jagged fabric tears revealing mottled necrotic skin underneath!
  const tearCount = options.kind === 'pants' ? 3 : 6;
  ctx.lineCap = 'round';
  for (let i = 0; i < tearCount; i++) {
    const sx = 54 + r() * (size - 108);
    const sy = 76 + r() * (size - 170);
    const ang = (r() - 0.5) * 1.1;
    const len = 34 + r() * 58;
    const ex = sx + Math.cos(ang) * len;
    const ey = sy + Math.sin(ang) * len;
    const mx = (sx + ex) * 0.5 + (r() - 0.5) * 12;
    const my = (sy + ey) * 0.5 + (r() - 0.5) * 12;

    // Frayed pale thread outline
    ctx.strokeStyle = rgbStr(br + 28, bg + 26, bb + 22, 0.45);
    ctx.lineWidth = 11;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(mx, my);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    // Inner tear cavity + glimpse of mottled skin / blood
    ctx.strokeStyle = rgbStr(skr * 0.72, skg * 0.68, skb * 0.68, 0.94);
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(mx, my);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(22, 7, 8, 0.78)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(mx, my);
    ctx.lineTo(ex, ey);
    ctx.stroke();
  }

  // Top crevice AO
  if (options.topShadowStrength > 0.01) {
    const topAo = ctx.createLinearGradient(0, 0, 0, size * 0.28);
    topAo.addColorStop(0, `rgba(8, 9, 10, ${options.topShadowStrength.toFixed(2)})`);
    topAo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = topAo;
    ctx.fillRect(0, 0, size, size * 0.28);
  }

  // Strong floor dirt / mud gradient toward ground
  if (options.bottomGrimeStrength > 0.01) {
    const botAo = ctx.createLinearGradient(0, size * 0.42, 0, size);
    botAo.addColorStop(0, 'rgba(0,0,0,0)');
    botAo.addColorStop(0.55, `rgba(14, 13, 11, ${(options.bottomGrimeStrength * 0.52).toFixed(2)})`);
    botAo.addColorStop(1, `rgba(8, 8, 7, ${options.bottomGrimeStrength.toFixed(2)})`);
    ctx.fillStyle = botAo;
    ctx.fillRect(0, size * 0.42, size, size * 0.58);
  }

  return canvas;
}

function createWoundDecalTexture(): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size, size);
  if (ctx) {
    const cx = size * 0.5;
    const cy = size * 0.5;
    const outer = ctx.createRadialGradient(cx, cy, 4, cx, cy, 56);
    outer.addColorStop(0, 'rgba(26, 2, 4, 0.96)');
    outer.addColorStop(0.32, 'rgba(64, 7, 10, 0.88)');
    outer.addColorStop(0.68, 'rgba(42, 5, 7, 0.42)');
    outer.addColorStop(1, 'rgba(30, 4, 5, 0.0)');
    ctx.fillStyle = outer;
    ctx.fillRect(0, 0, size, size);
    // Drip streak downward
    const drip = ctx.createLinearGradient(cx, cy, cx, size - 4);
    drip.addColorStop(0, 'rgba(56, 6, 8, 0.78)');
    drip.addColorStop(1, 'rgba(42, 4, 6, 0.0)');
    ctx.fillStyle = drip;
    ctx.fillRect(cx - 8, cy, 16, size * 0.46);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 64;
  const [canvas, ctx] = makeCanvas(size, size);
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size * 0.5,
      size * 0.5,
      2,
      size * 0.5,
      size * 0.5,
      size * 0.48,
    );
    grad.addColorStop(0, 'rgba(5, 7, 10, 0.78)');
    grad.addColorStop(0.55, 'rgba(5, 7, 10, 0.36)');
    grad.addColorStop(1, 'rgba(5, 7, 10, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createWalkerEyeGlowTexture(): THREE.CanvasTexture {
  const size = 64;
  const [canvas, ctx] = makeCanvas(size, size);
  if (ctx) {
    const c = size * 0.5;
    const grad = ctx.createRadialGradient(c, c, 1, c, c, c - 1);
    grad.addColorStop(0.0, 'rgba(255, 42, 34, 0.96)');
    grad.addColorStop(0.24, 'rgba(215, 16, 16, 0.68)');
    grad.addColorStop(0.55, 'rgba(135, 6, 8, 0.24)');
    grad.addColorStop(1.0, 'rgba(80, 0, 0, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds a tapered box with organic beveling & baked crevice vertex-AO
 * so body parts read as sculpted anatomy/garments rather than crisp Lego cubes.
 */
function makeSculptedBox(
  w: number,
  h: number,
  d: number,
  opts?: {
    topScaleX?: number;
    topScaleZ?: number;
    botScaleX?: number;
    botScaleZ?: number;
    topShiftZ?: number;
    aoTop?: number;
    aoBot?: number;
    aoSide?: number;
    aoBack?: number;
    roundCorners?: number;
  },
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(w, h, d, 2, 2, 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const count = pos.count;
  const colors = new Float32Array(count * 3);

  const topSX = opts?.topScaleX ?? 1;
  const topSZ = opts?.topScaleZ ?? 1;
  const botSX = opts?.botScaleX ?? 1;
  const botSZ = opts?.botScaleZ ?? 1;
  const topShiftZ = opts?.topShiftZ ?? 0;
  const aoTop = opts?.aoTop ?? 1.0;
  const aoBot = opts?.aoBot ?? 1.0;
  const aoSide = opts?.aoSide ?? 1.0;
  const aoBack = opts?.aoBack ?? 1.0;
  const round = opts?.roundCorners ?? 0.14;

  const halfW = w * 0.5 || 1;
  const halfH = h * 0.5 || 1;
  const halfD = d * 0.5 || 1;

  for (let i = 0; i < count; i++) {
    let x = pos.getX(i);
    const y = pos.getY(i);
    let z = pos.getZ(i);

    const ny = THREE.MathUtils.clamp((y + halfH) / (h || 1), 0, 1);
    const sx = THREE.MathUtils.lerp(botSX, topSX, ny);
    const sz = THREE.MathUtils.lerp(botSZ, topSZ, ny);
    x *= sx;
    z = z * sz + topShiftZ * ny;

    if (round > 0) {
      const ax = Math.abs(x) / (halfW * sx || 1);
      const ay = Math.abs(y) / halfH;
      const az = Math.abs(z - topShiftZ * ny) / (halfD * sz || 1);
      const cornerness = ax * az * (0.55 + 0.45 * ay);
      const pull = 1 - round * cornerness;
      x *= pull;
      z = (z - topShiftZ * ny) * pull + topShiftZ * ny;
    }

    pos.setXYZ(i, x, y, z);

    let ao = THREE.MathUtils.lerp(aoBot, aoTop, ny);
    const sideFactor = Math.min(1, Math.abs(x) / (halfW * sx || 1));
    ao *= THREE.MathUtils.lerp(1.0, aoSide, sideFactor * sideFactor);
    if (z < 0) {
      const backFactor = Math.min(1, Math.abs(z) / (halfD * sz || 1));
      ao *= THREE.MathUtils.lerp(1.0, aoBack, backFactor);
    }
    colors[i * 3] = ao;
    colors[i * 3 + 1] = ao;
    colors[i * 3 + 2] = ao;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

export interface ZombieSkinAssets {
  variantCount: number;
  geos: {
    pelvis: THREE.BufferGeometry;
    belt: THREE.BufferGeometry;
    upperTorso: THREE.BufferGeometry;
    lowerTorso: THREE.BufferGeometry;
    backHump: THREE.BufferGeometry;
    shirtFront: THREE.BufferGeometry;
    collar: THREE.BufferGeometry;
    clothFlapLong: THREE.BufferGeometry;
    clothFlapShort: THREE.BufferGeometry;
    neck: THREE.BufferGeometry;
    cranium: THREE.BufferGeometry;
    facePlate: THREE.BufferGeometry;
    browRidge: THREE.BufferGeometry;
    cheekPlane: THREE.BufferGeometry;
    noseWedge: THREE.BufferGeometry;
    jawBlock: THREE.BufferGeometry;
    hairCap: THREE.BufferGeometry;
    hairStrands: THREE.BufferGeometry;
    beanie: THREE.BufferGeometry;
    hoodCrown: THREE.BufferGeometry;
    hoodCheekDrape: THREE.BufferGeometry;
    upperArm: THREE.BufferGeometry;
    tornSleeveStub: THREE.BufferGeometry;
    forearm: THREE.BufferGeometry;
    hand: THREE.BufferGeometry;
    clawFingers: THREE.BufferGeometry;
    thigh: THREE.BufferGeometry;
    shin: THREE.BufferGeometry;
    boot: THREE.BufferGeometry;
    woundDecal: THREE.BufferGeometry;
    bloodPool: THREE.BufferGeometry;
    contactShadow: THREE.BufferGeometry;
    bloodDrop: THREE.BufferGeometry;
    coatTailBack: THREE.BufferGeometry;
    coatTailSide: THREE.BufferGeometry;
    coatTailFront: THREE.BufferGeometry;
    scarfTail: THREE.BufferGeometry;
    walkerFingerProx: THREE.BufferGeometry;
    walkerFingerDist: THREE.BufferGeometry;
    walkerEye: THREE.BufferGeometry;
    walkerBlade: THREE.BufferGeometry;
  };
  variants: Array<{
    skinMat: THREE.MeshStandardMaterial;
    faceMat: THREE.MeshStandardMaterial;
    jacketMat: THREE.MeshStandardMaterial;
    jacketDoubleMat: THREE.MeshStandardMaterial;
    shirtMat: THREE.MeshStandardMaterial;
    pantsMat: THREE.MeshStandardMaterial;
    bootMat: THREE.MeshStandardMaterial;
    hairMat: THREE.MeshStandardMaterial;
  }>;
  beltMat: THREE.MeshStandardMaterial;
  woundDecalMat: THREE.MeshStandardMaterial;
  bloodPoolMat: THREE.MeshStandardMaterial;
  bloodDropMat: THREE.MeshStandardMaterial;
  contactShadowMat: THREE.MeshBasicMaterial;
  walkerBlackMat: THREE.MeshBasicMaterial;
  walkerBlackDoubleMat: THREE.MeshBasicMaterial;
  walkerEyeMat: THREE.MeshBasicMaterial;
  walkerEyeGlowMat: THREE.SpriteMaterial;
  dispose: () => void;
}

export function createZombieSkinAssets(): ZombieSkinAssets {
  const geos = {
    pelvis: makeSculptedBox(0.285, 0.135, 0.185, {
      topScaleX: 0.96,
      botScaleX: 0.88,
      aoTop: 0.72,
      aoBot: 0.46,
      roundCorners: 0.16,
    }),
    belt: makeSculptedBox(0.296, 0.036, 0.194, { aoTop: 0.8, aoBot: 0.65, roundCorners: 0.12 }),
    upperTorso: makeSculptedBox(0.32, 0.30, 0.20, {
      topScaleX: 1.06,
      botScaleX: 0.82,
      topScaleZ: 1.04,
      botScaleZ: 0.88,
      topShiftZ: 0.028,
      aoTop: 0.64,
      aoBot: 0.84,
      aoSide: 0.56,
      roundCorners: 0.18,
    }),
    lowerTorso: makeSculptedBox(0.265, 0.21, 0.178, {
      topScaleX: 1.04,
      botScaleX: 0.92,
      aoTop: 0.86,
      aoBot: 0.62,
      roundCorners: 0.16,
    }),
    backHump: makeSculptedBox(0.24, 0.16, 0.10, {
      topScaleX: 0.82,
      botScaleX: 0.96,
      topScaleZ: 0.68,
      aoTop: 0.74,
      aoBot: 0.58,
      roundCorners: 0.20,
    }),
    shirtFront: makeSculptedBox(0.115, 0.33, 0.028, {
      topScaleX: 0.82,
      botScaleX: 0.94,
      aoTop: 0.55,
      aoBot: 0.70,
      roundCorners: 0.14,
    }),
    collar: makeSculptedBox(0.21, 0.062, 0.185, {
      topScaleX: 0.86,
      botScaleX: 1.04,
      aoTop: 0.72,
      aoBot: 0.48,
      roundCorners: 0.18,
    }),
    clothFlapLong: new THREE.PlaneGeometry(0.105, 0.18),
    clothFlapShort: new THREE.PlaneGeometry(0.082, 0.11),
    neck: makeSculptedBox(0.088, 0.10, 0.092, {
      topScaleX: 0.90,
      botScaleX: 1.10,
      topShiftZ: 0.018,
      aoTop: 0.44,
      aoBot: 0.50,
      roundCorners: 0.22,
    }),
    cranium: makeSculptedBox(0.146, 0.155, 0.172, {
      topScaleX: 0.88,
      topScaleZ: 0.90,
      botScaleX: 0.82,
      botScaleZ: 0.88,
      aoTop: 0.88,
      aoBot: 0.56,
      aoSide: 0.72,
      aoBack: 0.66,
      roundCorners: 0.22,
    }),
    facePlate: new THREE.PlaneGeometry(0.132, 0.172, 2, 2),
    browRidge: makeSculptedBox(0.134, 0.028, 0.038, {
      topScaleZ: 0.82,
      botScaleZ: 1.08,
      aoTop: 0.92,
      aoBot: 0.44,
      roundCorners: 0.18,
    }),
    cheekPlane: makeSculptedBox(0.036, 0.056, 0.044, {
      topScaleX: 0.85,
      botScaleX: 0.62,
      aoTop: 0.92,
      aoBot: 0.54,
      roundCorners: 0.16,
    }),
    noseWedge: makeSculptedBox(0.026, 0.044, 0.032, {
      topScaleX: 0.58,
      topScaleZ: 0.42,
      botScaleX: 1.0,
      botScaleZ: 1.0,
      aoTop: 0.86,
      aoBot: 0.48,
      roundCorners: 0.14,
    }),
    jawBlock: makeSculptedBox(0.106, 0.068, 0.122, {
      topScaleX: 1.04,
      botScaleX: 0.72,
      botScaleZ: 0.78,
      aoTop: 0.78,
      aoBot: 0.42,
      aoSide: 0.72,
      roundCorners: 0.20,
    }),
    hairCap: makeSculptedBox(0.152, 0.052, 0.176, {
      topScaleX: 0.86,
      topScaleZ: 0.88,
      aoTop: 0.85,
      aoBot: 0.58,
      roundCorners: 0.22,
    }),
    hairStrands: new THREE.PlaneGeometry(0.145, 0.065),
    beanie: new THREE.CylinderGeometry(0.066, 0.080, 0.078, 8),
    hoodCrown: makeSculptedBox(0.188, 0.185, 0.210, {
      topScaleX: 0.86,
      topScaleZ: 0.88,
      botScaleX: 1.08,
      botScaleZ: 1.06,
      topShiftZ: -0.012,
      aoTop: 0.76,
      aoBot: 0.46,
      roundCorners: 0.22,
    }),
    hoodCheekDrape: makeSculptedBox(0.036, 0.155, 0.115, {
      topScaleZ: 0.78,
      botScaleZ: 1.08,
      aoTop: 0.75,
      aoBot: 0.48,
      roundCorners: 0.16,
    }),
    upperArm: makeSculptedBox(0.088, 0.295, 0.090, {
      topScaleX: 1.08,
      botScaleX: 0.82,
      topScaleZ: 1.06,
      botScaleZ: 0.84,
      aoTop: 0.52,
      aoBot: 0.86,
      roundCorners: 0.20,
    }),
    tornSleeveStub: makeSculptedBox(0.096, 0.165, 0.096, {
      topScaleX: 1.04,
      botScaleX: 1.12,
      aoTop: 0.52,
      aoBot: 0.64,
      roundCorners: 0.18,
    }),
    forearm: makeSculptedBox(0.072, 0.265, 0.074, {
      topScaleX: 1.06,
      botScaleX: 0.72,
      topScaleZ: 1.04,
      botScaleZ: 0.74,
      aoTop: 0.78,
      aoBot: 0.68,
      roundCorners: 0.20,
    }),
    hand: makeSculptedBox(0.066, 0.088, 0.044, {
      topScaleX: 0.92,
      botScaleX: 0.82,
      aoTop: 0.78,
      aoBot: 0.58,
      roundCorners: 0.18,
    }),
    clawFingers: makeSculptedBox(0.058, 0.054, 0.024, {
      botScaleX: 0.68,
      aoTop: 0.70,
      aoBot: 0.48,
      roundCorners: 0.14,
    }),
    thigh: makeSculptedBox(0.124, SKIN_THIGH_L, 0.132, {
      topScaleX: 1.08,
      botScaleX: 0.80,
      topScaleZ: 1.08,
      botScaleZ: 0.82,
      aoTop: 0.48,
      aoBot: 0.82,
      roundCorners: 0.20,
    }),
    shin: makeSculptedBox(0.102, SKIN_SHIN_L, 0.108, {
      topScaleX: 1.04,
      botScaleX: 0.74,
      topScaleZ: 1.06,
      botScaleZ: 0.76,
      aoTop: 0.74,
      aoBot: 0.42,
      roundCorners: 0.20,
    }),
    boot: makeSculptedBox(0.104, SKIN_BOOT_H, 0.228, {
      topScaleX: 0.86,
      topScaleZ: 0.84,
      aoTop: 0.62,
      aoBot: 0.36,
      roundCorners: 0.16,
    }),
    woundDecal: new THREE.PlaneGeometry(0.14, 0.17),
    bloodPool: new THREE.CircleGeometry(1, 16),
    contactShadow: new THREE.PlaneGeometry(0.92, 0.92),
    bloodDrop: new THREE.SphereGeometry(0.032, 6, 5),
    // Top-hinged curved flowing cloth panels (pivot at y = 0, hangs to -h)
    coatTailBack: (() => {
      const g = new THREE.PlaneGeometry(0.34, 0.44, 4, 5);
      const p = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const y = p.getY(i); // +0.22 (top) .. -0.22 (bottom)
        const v = (0.22 - y) / 0.44; // 0 at waist, 1 at hem
        const flare = 1 + v * 0.34;
        const archZ = -Math.cos((x / 0.17) * Math.PI * 0.42) * 0.032 - v * v * 0.045;
        const tatter = v > 0.88 ? Math.sin(x * 38) * 0.028 : 0;
        p.setXYZ(i, x * flare, y - 0.22 + tatter, archZ);
      }
      g.computeVertexNormals();
      return g;
    })(),
    coatTailSide: (() => {
      const g = new THREE.PlaneGeometry(0.22, 0.40, 3, 4);
      const p = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const y = p.getY(i);
        const v = (0.20 - y) / 0.40;
        const flare = 1 + v * 0.28;
        const billow = Math.sin(v * Math.PI * 0.85) * 0.028 + v * v * 0.025;
        const tatter = v > 0.86 ? Math.cos(x * 42) * 0.024 : 0;
        p.setXYZ(i, x * flare, y - 0.20 + tatter, billow);
      }
      g.computeVertexNormals();
      return g;
    })(),
    coatTailFront: (() => {
      const g = new THREE.PlaneGeometry(0.15, 0.34, 2, 4);
      const p = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const y = p.getY(i);
        const v = (0.17 - y) / 0.34;
        const flare = 1 + v * 0.24;
        const curveZ = v * v * 0.032;
        const tatter = v > 0.86 ? Math.sin(x * 52) * 0.02 : 0;
        p.setXYZ(i, x * flare, y - 0.17 + tatter, curveZ);
      }
      g.computeVertexNormals();
      return g;
    })(),
    scarfTail: (() => {
      const g = new THREE.PlaneGeometry(0.085, 0.34, 2, 5);
      const p = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const y = p.getY(i);
        const v = (0.17 - y) / 0.34;
        const waveZ = Math.sin(v * Math.PI * 1.35) * 0.022 - v * 0.03;
        p.setXYZ(i, x * (1 - v * 0.18), y - 0.17, waveZ);
      }
      g.computeVertexNormals();
      return g;
    })(),
    walkerFingerProx: makeSculptedBox(0.0135, 0.056, 0.0135, {
      topScaleX: 1.04,
      botScaleX: 0.78,
      aoTop: 0.72,
      aoBot: 0.56,
      roundCorners: 0.22,
    }),
    walkerFingerDist: makeSculptedBox(0.011, 0.046, 0.011, {
      topScaleX: 0.95,
      botScaleX: 0.48,
      botScaleZ: 0.52,
      aoTop: 0.65,
      aoBot: 0.42,
      roundCorners: 0.24,
    }),
    walkerEye: new THREE.SphereGeometry(0.0135, 8, 6),
    walkerBlade: makeSculptedBox(0.011, 0.275, 0.036, {
      topScaleX: 0.92,
      topScaleZ: 1.0,
      botScaleX: 0.12,
      botScaleZ: 0.06,
      aoTop: 0.62,
      aoBot: 0.22,
      roundCorners: 0.12,
    }),
  };

  geos.bloodPool.rotateX(-Math.PI * 0.5);
  geos.contactShadow.rotateX(-Math.PI * 0.5);

  // Subtle curved protrusion on facePlate center so the front face wraps over cheekbones
  const fPos = geos.facePlate.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < fPos.count; i++) {
    const fx = fPos.getX(i);
    const fy = fPos.getY(i);
    const curveZ = (1 - Math.min(1, (fx * fx) / (0.066 * 0.066))) * 0.015;
    const chinTapZ = fy < -0.04 ? -0.008 : 0;
    fPos.setZ(i, curveZ + chinTapZ);
  }
  geos.facePlate.computeVertexNormals();

  const woundTex = createWoundDecalTexture();
  const shadowTex = createContactShadowTexture();
  const walkerEyeGlowTex = createWalkerEyeGlowTexture();
  const texturesToDispose: THREE.Texture[] = [woundTex, shadowTex, walkerEyeGlowTex];
  const materialsToDispose: THREE.Material[] = [];

  const variants = ZOMBIE_VARIANTS.map((v) => {
    const skinCanvas = paintSkinBodyCanvas(v);
    const faceCanvas = paintZombieFaceCanvas(v);
    const jacketCanvas = paintFabricCanvas(
      v.jacketBase,
      v.jacketAccent,
      v.skinBase,
      v.grimeLevel,
      v.clothSeed,
      { kind: 'jacket', bottomGrimeStrength: 0.52, topShadowStrength: 0.38 },
    );
    const shirtCanvas = paintFabricCanvas(
      v.shirtBase,
      v.jacketAccent,
      v.skinBase,
      v.grimeLevel * 0.9,
      v.clothSeed + 31,
      { kind: 'shirt', bottomGrimeStrength: 0.45, topShadowStrength: 0.42 },
    );
    const pantsCanvas = paintFabricCanvas(
      v.pantsBase,
      [18, 17, 15],
      v.skinBase,
      v.grimeLevel,
      v.clothSeed + 67,
      { kind: 'pants', bottomGrimeStrength: 0.80, topShadowStrength: 0.44 },
    );

    const skinBR = deriveBumpAndRoughCanvases(skinCanvas, { baseRoughByte: 150, contrast: 2.3, invertRough: true });
    const faceBR = deriveBumpAndRoughCanvases(faceCanvas, { baseRoughByte: 146, contrast: 2.5, invertRough: true });
    const jacketBR = deriveBumpAndRoughCanvases(jacketCanvas, { baseRoughByte: 230, contrast: 2.5, invertRough: true });
    const shirtBR = deriveBumpAndRoughCanvases(shirtCanvas, { baseRoughByte: 232, contrast: 2.4, invertRough: true });
    const pantsBR = deriveBumpAndRoughCanvases(pantsCanvas, { baseRoughByte: 230, contrast: 2.5, invertRough: true });

    const skinTex = toSrgbTex(skinCanvas, 1, 1);
    const skinBumpTex = toLinearTex(skinBR.bump, 1, 1);
    const skinRoughTex = toLinearTex(skinBR.rough, 1, 1);

    const faceTex = toSrgbTex(faceCanvas, 1, 1);
    const faceBumpTex = toLinearTex(faceBR.bump, 1, 1);
    const faceRoughTex = toLinearTex(faceBR.rough, 1, 1);

    const jacketTex = toSrgbTex(jacketCanvas, 1, 1);
    const jacketBumpTex = toLinearTex(jacketBR.bump, 1, 1);
    const jacketRoughTex = toLinearTex(jacketBR.rough, 1, 1);

    const shirtTex = toSrgbTex(shirtCanvas, 1, 1);
    const shirtBumpTex = toLinearTex(shirtBR.bump, 1, 1);
    const shirtRoughTex = toLinearTex(shirtBR.rough, 1, 1);

    const pantsTex = toSrgbTex(pantsCanvas, 1, 1);
    const pantsBumpTex = toLinearTex(pantsBR.bump, 1, 1);
    const pantsRoughTex = toLinearTex(pantsBR.rough, 1, 1);

    texturesToDispose.push(
      skinTex,
      skinBumpTex,
      skinRoughTex,
      faceTex,
      faceBumpTex,
      faceRoughTex,
      jacketTex,
      jacketBumpTex,
      jacketRoughTex,
      shirtTex,
      shirtBumpTex,
      shirtRoughTex,
      pantsTex,
      pantsBumpTex,
      pantsRoughTex,
    );

    const skinMat = new THREE.MeshStandardMaterial({
      map: skinTex,
      roughnessMap: skinRoughTex,
      bumpMap: skinBumpTex,
      bumpScale: 0.026,
      roughness: 0.56,
      metalness: 0.03,
      envMapIntensity: 0.34,
      vertexColors: true,
    });

    const faceMat = new THREE.MeshStandardMaterial({
      map: faceTex,
      roughnessMap: faceRoughTex,
      bumpMap: faceBumpTex,
      bumpScale: 0.038,
      roughness: 0.54,
      metalness: 0.03,
      envMapIntensity: 0.26,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    const jacketMat = new THREE.MeshStandardMaterial({
      map: jacketTex,
      roughnessMap: jacketRoughTex,
      bumpMap: jacketBumpTex,
      bumpScale: 0.034,
      roughness: 0.88,
      metalness: 0.02,
      envMapIntensity: 0.28,
      vertexColors: true,
    });

    const jacketDoubleMat = new THREE.MeshStandardMaterial({
      map: jacketTex,
      roughnessMap: jacketRoughTex,
      bumpMap: jacketBumpTex,
      bumpScale: 0.026,
      roughness: 0.88,
      metalness: 0.01,
      envMapIntensity: 0.28,
      side: THREE.DoubleSide,
    });

    const shirtMat = new THREE.MeshStandardMaterial({
      map: shirtTex,
      roughnessMap: shirtRoughTex,
      bumpMap: shirtBumpTex,
      bumpScale: 0.028,
      roughness: 0.88,
      metalness: 0.01,
      envMapIntensity: 0.28,
      vertexColors: true,
    });

    const pantsMat = new THREE.MeshStandardMaterial({
      map: pantsTex,
      roughnessMap: pantsRoughTex,
      bumpMap: pantsBumpTex,
      bumpScale: 0.032,
      roughness: 0.88,
      metalness: 0.02,
      envMapIntensity: 0.28,
      vertexColors: true,
    });

    const bootMat = new THREE.MeshStandardMaterial({
      color: v.bootColor,
      bumpMap: pantsBumpTex,
      bumpScale: 0.012,
      roughness: 0.55,
      metalness: 0.08,
      envMapIntensity: 0.45,
      vertexColors: true,
    });

    const hairMat = new THREE.MeshStandardMaterial({
      color: v.hairColor,
      bumpMap: jacketBumpTex,
      bumpScale: 0.015,
      roughness: 0.92,
      metalness: 0.02,
      envMapIntensity: 0.22,
      side: THREE.DoubleSide,
    });

    materialsToDispose.push(
      skinMat,
      faceMat,
      jacketMat,
      jacketDoubleMat,
      shirtMat,
      pantsMat,
      bootMat,
      hairMat,
    );

    return {
      skinMat,
      faceMat,
      jacketMat,
      jacketDoubleMat,
      shirtMat,
      pantsMat,
      bootMat,
      hairMat,
    };
  });

  const beltMat = new THREE.MeshStandardMaterial({
    color: 0x1a1614,
    roughness: 0.58,
    metalness: 0.14,
    envMapIntensity: 0.3,
    vertexColors: true,
  });

  const woundDecalMat = new THREE.MeshStandardMaterial({
    map: woundTex,
    roughness: 0.24,
    metalness: 0.05,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const bloodPoolMat = new THREE.MeshStandardMaterial({
    // Glossy wet dark-maroon pooled blood (never bright arcade red)
    color: 0x2a0307,
    roughness: 0.12,
    metalness: 0.12,
    envMapIntensity: 0.85,
    transparent: true,
    opacity: 0.94,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const bloodDropMat = new THREE.MeshStandardMaterial({
    color: 0x45050b,
    roughness: 0.14,
    metalness: 0.10,
    envMapIntensity: 0.75,
  });

  const contactShadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  // Shadow Walker shared light-eating #000000 unlit materials & red coal eyes
  const walkerBlackMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    fog: false,
  });
  const walkerBlackDoubleMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    side: THREE.DoubleSide,
    fog: false,
  });
  const walkerEyeMat = new THREE.MeshBasicMaterial({
    color: 0xff1a1a,
    toneMapped: false,
    fog: false,
  });
  const walkerEyeGlowMat = new THREE.SpriteMaterial({
    map: walkerEyeGlowTex,
    color: 0xff1a1a,
    blending: THREE.AdditiveBlending,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });

  materialsToDispose.push(
    beltMat,
    woundDecalMat,
    bloodPoolMat,
    bloodDropMat,
    contactShadowMat,
    walkerBlackMat,
    walkerBlackDoubleMat,
    walkerEyeMat,
    walkerEyeGlowMat,
  );
  const allGeos = Object.values(geos);

  return {
    variantCount: variants.length,
    geos,
    variants,
    beltMat,
    woundDecalMat,
    bloodPoolMat,
    bloodDropMat,
    contactShadowMat,
    walkerBlackMat,
    walkerBlackDoubleMat,
    walkerEyeMat,
    walkerEyeGlowMat,
    dispose: () => {
      for (const g of allGeos) g.dispose();
      for (const m of materialsToDispose) m.dispose();
      for (const t of texturesToDispose) t.dispose();
    },
  };
}

/**
 * Assembles one sculpted, torn-clothes, hunched humanoid zombie rig using
 * shared geometries & shared 512² variant canvas-textured materials,
 * per-zombie micro-rotation jitter, and hood/hair/beanie/bare-head silhouette variants.
 */
export function buildZombieVisualRig(
  assets: ZombieSkinAssets,
  rand: () => number,
  castShadow: boolean,
  isSprinter: boolean,
  variantIndexOverride?: number,
  isShadowWalker = false,
): ZombieLimbRig {
  const variantIndex =
    variantIndexOverride !== undefined
      ? ((variantIndexOverride % assets.variantCount) + assets.variantCount) % assets.variantCount
      : Math.floor(rand() * assets.variantCount);
  const vm = assets.variants[variantIndex];

  const tornSleeveSide: -1 | 0 | 1 = rand() < 0.42 ? -1 : rand() < 0.78 ? 1 : 0;
  const shoulderDroopSide: -1 | 1 = rand() < 0.5 ? -1 : 1;
  // 4 distinct head silhouettes: 0 = hood, 1 = beanie, 2 = matted hair, 3 = bare skull
  // Shadow walkers use bare skull or matted hair only so the revolving head & neck stalk read clearly
  const headRoll = rand();
  const headStyle: 'hood' | 'beanie' | 'hair' | 'bare' = isShadowWalker
    ? headRoll < 0.22
      ? 'hair'
      : 'bare'
    : headRoll < 0.28
      ? 'hood'
      : headRoll < 0.52
        ? 'beanie'
        : headRoll < 0.80
          ? 'hair'
          : 'bare';

  const hasFrontFlap = isShadowWalker ? false : rand() < 0.85;
  const hasSideFlap = isShadowWalker ? false : rand() < 0.70;
  const armAsymL = (rand() - 0.5) * 0.24;
  const armAsymR = (rand() - 0.5) * 0.24;
  const dragArmSide: -1 | 0 | 1 = rand() < 0.36 ? -1 : rand() < 0.72 ? 1 : 0;
  const microRot = () => (rand() - 0.5) * 0.085;

  const walkerMatSwaps: ShadowWalkerMatSwap[] = [];
  const implantedBlades: THREE.Mesh[] = [];
  const mk = (geo: THREE.BufferGeometry, mat: THREE.Material, shadow = castShadow) => {
    let activeMat = mat;
    if (isShadowWalker) {
      const blackMat =
        mat.side === THREE.DoubleSide ? assets.walkerBlackDoubleMat : assets.walkerBlackMat;
      activeMat = blackMat;
    }
    const m = new THREE.Mesh(geo, activeMat);
    m.castShadow = shadow;
    m.receiveShadow = !isShadowWalker;
    if (isShadowWalker) {
      const blackMat =
        mat.side === THREE.DoubleSide ? assets.walkerBlackDoubleMat : assets.walkerBlackMat;
      walkerMatSwaps.push({ mesh: m, humanMat: mat, blackMat });
    }
    return m;
  };

  const rig = new THREE.Group();
  rig.position.set(0, 0, 0);

  const pelvisPivot = new THREE.Group();
  pelvisPivot.position.set(0, SKIN_STAND_HIP_Y, 0);
  rig.add(pelvisPivot);

  const pelvisMesh = mk(assets.geos.pelvis, vm.pantsMat);
  pelvisMesh.position.set(0, 0.01, 0);
  pelvisMesh.rotation.set(0, microRot() * 0.5, microRot() * 0.5);
  pelvisPivot.add(pelvisMesh);

  const beltMesh = mk(assets.geos.belt, assets.beltMat, false);
  beltMesh.position.set(0, 0.062, 0);
  beltMesh.rotation.z = microRot() * 0.6;
  pelvisPivot.add(beltMesh);

  const buildLeg = (side: -1 | 1) => {
    const hipPivot = new THREE.Group();
    hipPivot.position.set(side * SKIN_HIP_HALF_W, 0, 0);
    pelvisPivot.add(hipPivot);

    const thighMesh = mk(assets.geos.thigh, vm.pantsMat);
    thighMesh.position.set(0, -SKIN_THIGH_L * 0.5, 0);
    thighMesh.rotation.set(0, microRot(), microRot() * 0.5);
    hipPivot.add(thighMesh);

    const kneePivot = new THREE.Group();
    kneePivot.position.set(0, -SKIN_THIGH_L, 0);
    hipPivot.add(kneePivot);

    const shinMesh = mk(assets.geos.shin, vm.pantsMat);
    shinMesh.position.set(0, -SKIN_SHIN_L * 0.5, 0);
    shinMesh.rotation.set(0, microRot(), microRot() * 0.5);
    kneePivot.add(shinMesh);

    const anklePivot = new THREE.Group();
    anklePivot.position.set(0, -SKIN_SHIN_L, 0);
    kneePivot.add(anklePivot);

    const bootMesh = mk(assets.geos.boot, vm.bootMat);
    bootMesh.position.set(0, -SKIN_BOOT_H * 0.5, 0.042);
    bootMesh.rotation.y = side * 0.05 + microRot() * 0.6;
    anklePivot.add(bootMesh);

    return { hipPivot, kneePivot, anklePivot };
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  const spinePivot = new THREE.Group();
  spinePivot.position.set(0, 0.072, 0);
  pelvisPivot.add(spinePivot);

  const torsoWidthScale = isSprinter ? 0.86 : 1.0;
  const torsoDepthScale = isSprinter ? 0.88 : 1.0;

  const lowerTorsoMesh = mk(assets.geos.lowerTorso, vm.jacketMat);
  lowerTorsoMesh.position.set(0, 0.105, 0.004);
  lowerTorsoMesh.scale.set(torsoWidthScale, 1, torsoDepthScale);
  lowerTorsoMesh.rotation.set(0, microRot(), microRot() * 0.5);
  spinePivot.add(lowerTorsoMesh);

  const upperTorsoMesh = mk(assets.geos.upperTorso, vm.jacketMat);
  upperTorsoMesh.position.set(0, 0.34, 0.016);
  upperTorsoMesh.scale.set(torsoWidthScale, 1, torsoDepthScale);
  upperTorsoMesh.rotation.set(0, microRot(), microRot() * 0.6);
  spinePivot.add(upperTorsoMesh);

  const backHumpMesh = mk(assets.geos.backHump, vm.jacketMat, false);
  backHumpMesh.position.set(0, 0.39, -0.068);
  backHumpMesh.rotation.x = 0.28 + microRot() * 0.5;
  backHumpMesh.scale.set(torsoWidthScale, 1, 1);
  spinePivot.add(backHumpMesh);

  const shirtMesh = mk(assets.geos.shirtFront, vm.shirtMat, false);
  shirtMesh.position.set(0, 0.27, 0.102 * torsoDepthScale);
  shirtMesh.rotation.x = -0.04;
  spinePivot.add(shirtMesh);

  // Hit wound decal on torso (toggled & repositioned when bullet lands)
  const woundDecal = new THREE.Mesh(assets.geos.woundDecal, assets.woundDecalMat);
  woundDecal.position.set(0.03, 0.31, 0.118 * torsoDepthScale);
  woundDecal.visible = false;
  woundDecal.renderOrder = 3;
  spinePivot.add(woundDecal);

  const collarMesh = mk(assets.geos.collar, vm.jacketMat, false);
  collarMesh.position.set(shoulderDroopSide * 0.008, 0.485, 0.024);
  collarMesh.rotation.z = shoulderDroopSide * 0.08 + microRot() * 0.5;
  spinePivot.add(collarMesh);

  // Articulated flowing coat tails, unbuttoned front jacket flaps, & tattered neck scarf
  // — driven organically every frame by movement speed, stride, stagger, and ragdoll collapse!
  const coatBackPivot = new THREE.Group();
  coatBackPivot.position.set(0, 0.06, -0.095 * torsoDepthScale);
  spinePivot.add(coatBackPivot);
  const coatBackMesh = mk(assets.geos.coatTailBack, vm.jacketDoubleMat, false);
  coatBackPivot.add(coatBackMesh);

  const coatLeftPivot = new THREE.Group();
  coatLeftPivot.position.set(-0.145 * torsoWidthScale, 0.06, -0.01);
  spinePivot.add(coatLeftPivot);
  const coatLeftMesh = mk(assets.geos.coatTailSide, vm.jacketDoubleMat, false);
  coatLeftMesh.rotation.y = -Math.PI * 0.5;
  coatLeftPivot.add(coatLeftMesh);

  const coatRightPivot = new THREE.Group();
  coatRightPivot.position.set(0.145 * torsoWidthScale, 0.06, -0.01);
  spinePivot.add(coatRightPivot);
  const coatRightMesh = mk(assets.geos.coatTailSide, vm.jacketDoubleMat, false);
  coatRightMesh.rotation.y = Math.PI * 0.5;
  coatRightPivot.add(coatRightMesh);

  const coatFrontLeftPivot = new THREE.Group();
  coatFrontLeftPivot.position.set(-0.088 * torsoWidthScale, 0.055, 0.096 * torsoDepthScale);
  spinePivot.add(coatFrontLeftPivot);
  const coatFrontLeftMesh = mk(assets.geos.coatTailFront, vm.jacketDoubleMat, false);
  coatFrontLeftMesh.rotation.y = -0.22;
  coatFrontLeftPivot.add(coatFrontLeftMesh);

  const coatFrontRightPivot = new THREE.Group();
  coatFrontRightPivot.position.set(0.088 * torsoWidthScale, 0.055, 0.096 * torsoDepthScale);
  spinePivot.add(coatFrontRightPivot);
  const coatFrontRightMesh = mk(assets.geos.coatTailFront, vm.jacketDoubleMat, false);
  coatFrontRightMesh.rotation.y = 0.22;
  coatFrontRightPivot.add(coatFrontRightMesh);

  const scarfPivot = new THREE.Group();
  scarfPivot.position.set(shoulderDroopSide * 0.055, 0.485, -0.068);
  spinePivot.add(scarfPivot);
  const scarfMesh = mk(assets.geos.scarfTail, vm.shirtMat, false);
  scarfMesh.material = vm.jacketDoubleMat;
  scarfPivot.add(scarfMesh);

  if (hasFrontFlap) {
    const flap1 = mk(assets.geos.clothFlapLong, vm.jacketDoubleMat, false);
    flap1.position.set(-0.02, -0.14, 0.015);
    flap1.rotation.set(-0.14, -0.12, 0.08);
    coatFrontLeftPivot.add(flap1);
  }
  if (hasSideFlap) {
    const flap2 = mk(assets.geos.clothFlapShort, vm.jacketDoubleMat, false);
    flap2.position.set(0.01, -0.12, -0.01);
    flap2.rotation.set(0.06, Math.PI * 0.46, -0.12);
    coatRightPivot.add(flap2);
  }

  const buildArm = (side: -1 | 1) => {
    const isDrooped = side === shoulderDroopSide;
    const isTornSleeve = isShadowWalker ? true : side === tornSleeveSide;

    const shoulderPivot = new THREE.Group();
    const shX = isShadowWalker
      ? side * 0.128
      : side * (0.192 * torsoWidthScale);
    const shY = 0.445 - (isDrooped ? 0.032 : 0.0);
    const shZ = 0.032 + (isDrooped ? 0.018 : -0.006);
    shoulderPivot.position.set(shX, shY, shZ);
    spinePivot.add(shoulderPivot);

    let upperArmMesh: THREE.Mesh;
    if (isTornSleeve) {
      const sleeveStub = mk(assets.geos.tornSleeveStub, vm.jacketMat);
      sleeveStub.position.set(0, -0.082, 0);
      sleeveStub.rotation.y = microRot();
      if (isShadowWalker) sleeveStub.visible = false;
      shoulderPivot.add(sleeveStub);

      const bareUpper = mk(assets.geos.upperArm, vm.skinMat);
      bareUpper.position.set(0, -0.148, 0);
      bareUpper.scale.set(0.86, 1.0, 0.86);
      bareUpper.rotation.y = microRot();
      shoulderPivot.add(bareUpper);
      upperArmMesh = bareUpper;

      if (!isShadowWalker) {
        const sleeveFlap = mk(assets.geos.clothFlapShort, vm.jacketDoubleMat, false);
        sleeveFlap.position.set(side * 0.038, -0.185, 0.015);
        sleeveFlap.rotation.set(0.12, side * 1.1, side * -0.22);
        shoulderPivot.add(sleeveFlap);
      }
    } else {
      const uMesh = mk(assets.geos.upperArm, vm.jacketMat);
      uMesh.position.set(0, -0.148, 0);
      uMesh.rotation.y = microRot();
      shoulderPivot.add(uMesh);
      upperArmMesh = uMesh;
    }

    const elbowPivot = new THREE.Group();
    elbowPivot.position.set(0, -0.292, 0);
    shoulderPivot.add(elbowPivot);

    const forearmMat = isTornSleeve ? vm.skinMat : vm.jacketMat;
    const forearmMesh = mk(assets.geos.forearm, forearmMat);
    forearmMesh.position.set(0, -0.132, 0);
    forearmMesh.rotation.y = microRot();
    elbowPivot.add(forearmMesh);

    let walkerHand: ShadowWalkerHandRig | undefined;
    if (isShadowWalker) {
      const handPivot = new THREE.Group();
      handPivot.position.set(0, -0.318, 0.014);
      handPivot.rotation.x = -0.30;
      elbowPivot.add(handPivot);

      const handMesh = mk(assets.geos.hand, vm.skinMat, false);
      handMesh.position.set(0, 0.022, -0.004);
      handMesh.scale.set(0.76, 1.06, 0.66);
      handPivot.add(handMesh);

      const fingers: ShadowWalkerFingerRig[] = [];
      // 4 long spindly fingers + 1 opposable thumb, each with base + mid pivots
      const fingerOffsetsX = [-0.0195, -0.0065, 0.0065, 0.0195];
      const fingerLenMuls = [0.96, 1.10, 1.02, 0.84];
      for (let f = 0; f < 4; f++) {
        const fx = fingerOffsetsX[f] * (side < 0 ? -1 : 1);
        const lenMul = fingerLenMuls[f];
        const proxPivot = new THREE.Group();
        proxPivot.position.set(fx, -0.022, 0.002);
        handPivot.add(proxPivot);

        const proxMesh = mk(assets.geos.walkerFingerProx, vm.skinMat, false);
        proxMesh.position.set(0, -0.028 * lenMul, 0);
        proxMesh.scale.set(1, lenMul, 1);
        proxPivot.add(proxMesh);

        const distPivot = new THREE.Group();
        distPivot.position.set(0, -0.054 * lenMul, 0);
        proxPivot.add(distPivot);

        const distMesh = mk(assets.geos.walkerFingerDist, vm.skinMat, false);
        distMesh.position.set(0, -0.023 * lenMul, 0);
        distMesh.scale.set(1, lenMul, 1);
        distPivot.add(distMesh);

        fingers.push({
          proxPivot,
          distPivot,
          phase: rand() * Math.PI * 2,
          freq: 5.4 + rand() * 5.8,
          baseSplayZ: (f - 1.5) * 0.09 * (side < 0 ? -1 : 1),
          isThumb: false,
        });
      }

      // Opposable thumb
      const thumbProx = new THREE.Group();
      thumbProx.position.set(-side * 0.025, 0.004, 0.010);
      handPivot.add(thumbProx);
      const thumbProxMesh = mk(assets.geos.walkerFingerProx, vm.skinMat, false);
      thumbProxMesh.position.set(0, -0.020, 0);
      thumbProxMesh.scale.set(1.05, 0.72, 1.05);
      thumbProx.add(thumbProxMesh);

      const thumbDist = new THREE.Group();
      thumbDist.position.set(0, -0.038, 0);
      thumbProx.add(thumbDist);
      const thumbDistMesh = mk(assets.geos.walkerFingerDist, vm.skinMat, false);
      thumbDistMesh.position.set(0, -0.016, 0);
      thumbDistMesh.scale.set(1.0, 0.70, 1.0);
      thumbDist.add(thumbDistMesh);

      fingers.push({
        proxPivot: thumbProx,
        distPivot: thumbDist,
        phase: rand() * Math.PI * 2,
        freq: 4.8 + rand() * 4.5,
        baseSplayZ: -side * 0.42,
        isThumb: true,
      });

      walkerHand = { handPivot, fingers };

      // 1M CREATURE LAW: weapons implanted directly into walker forearms and hands (pitch-black, inseparable while shadow walker lives)
      const forearmBlade = new THREE.Mesh(assets.geos.walkerBlade, assets.walkerBlackMat);
      forearmBlade.position.set(side * 0.026, -0.24, -0.024);
      forearmBlade.rotation.set(0.16, side * 0.14, side * -0.08);
      forearmBlade.castShadow = castShadow;
      elbowPivot.add(forearmBlade);
      implantedBlades.push(forearmBlade);

      const palmBlade = new THREE.Mesh(assets.geos.walkerBlade, assets.walkerBlackMat);
      palmBlade.scale.set(0.86, 0.84, 0.86);
      palmBlade.position.set(0, -0.108, 0.028);
      palmBlade.rotation.set(0.32, 0, side * 0.06);
      palmBlade.castShadow = castShadow;
      handPivot.add(palmBlade);
      implantedBlades.push(palmBlade);
    } else {
      const handMesh = mk(assets.geos.hand, vm.skinMat, false);
      handMesh.position.set(0, -0.29, 0.01);
      handMesh.rotation.x = -0.12;
      elbowPivot.add(handMesh);

      const clawMesh = mk(assets.geos.clawFingers, vm.skinMat, false);
      clawMesh.position.set(0, -0.344, 0.024);
      clawMesh.rotation.x = -0.48;
      elbowPivot.add(clawMesh);
    }

    return { shoulderPivot, elbowPivot, upperArmMesh, forearmMesh, walkerHand };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  const neckMesh = mk(assets.geos.neck, vm.skinMat, false);
  neckMesh.position.set(0, 0.525, 0.046);
  neckMesh.rotation.set(0.24, microRot() * 0.5, microRot() * 0.5);
  spinePivot.add(neckMesh);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.562, 0.068);
  headPivot.scale.setScalar(1.04);
  spinePivot.add(headPivot);

  const craniumMesh = mk(assets.geos.cranium, vm.skinMat);
  craniumMesh.position.set(0, 0.118, -0.004);
  headPivot.add(craniumMesh);

  const jawMesh = mk(assets.geos.jawBlock, vm.skinMat, false);
  jawMesh.position.set(0, 0.036, 0.022);
  jawMesh.rotation.set(0.11, microRot() * 0.5, microRot() * 0.5);
  headPivot.add(jawMesh);

  const faceMesh = mk(assets.geos.facePlate, vm.faceMat, false);
  faceMesh.position.set(0, 0.096, 0.081);
  headPivot.add(faceMesh);

  const browMesh = mk(assets.geos.browRidge, vm.skinMat, false);
  browMesh.position.set(0, 0.146, 0.078);
  browMesh.rotation.x = 0.12;
  headPivot.add(browMesh);

  for (const side of [-1, 1]) {
    const cheek = mk(assets.geos.cheekPlane, vm.skinMat, false);
    cheek.position.set(side * 0.052, 0.092, 0.072);
    cheek.rotation.set(0.06, side * 0.42, side * -0.14);
    headPivot.add(cheek);
  }

  const noseMesh = mk(assets.geos.noseWedge, vm.skinMat, false);
  noseMesh.position.set(0, 0.104, 0.090);
  noseMesh.rotation.x = -0.18;
  headPivot.add(noseMesh);

  if (headStyle === 'hood') {
    const hoodCrown = mk(assets.geos.hoodCrown, vm.jacketDoubleMat, castShadow);
    hoodCrown.position.set(0, 0.118, -0.026);
    hoodCrown.rotation.x = 0.10;
    headPivot.add(hoodCrown);
    for (const side of [-1, 1]) {
      const drape = mk(assets.geos.hoodCheekDrape, vm.jacketDoubleMat, false);
      drape.position.set(side * 0.082, 0.098, 0.026);
      drape.rotation.set(0.06, side * -0.16, side * -0.08);
      headPivot.add(drape);
    }
  } else if (headStyle === 'beanie') {
    const beanie = mk(assets.geos.beanie, vm.hairMat, false);
    beanie.position.set(0, 0.194, -0.016);
    beanie.rotation.x = -0.18;
    headPivot.add(beanie);
  } else if (headStyle === 'hair') {
    const hair = mk(assets.geos.hairCap, vm.hairMat, false);
    if (isShadowWalker) {
      hair.scale.set(0.92, 0.22, 0.92);
      hair.position.set(0, 0.160, -0.010);
    } else {
      hair.position.set(0, 0.182, -0.012);
    }
    headPivot.add(hair);

    const strands = mk(assets.geos.hairStrands, vm.hairMat, false);
    strands.position.set(0, 0.135, -0.092);
    strands.rotation.x = 0.12;
    headPivot.add(strands);
  }

  let walkerData: ShadowWalkerVisualData | undefined;
  if (isShadowWalker && leftArm.walkerHand && rightArm.walkerHand) {
    // Slim bulky parka/coat tails & back hump; pinched waist under starved ribcage and narrow pelvis
    backHumpMesh.scale.set(0.42, 0.58, 0.32);
    lowerTorsoMesh.scale.set(0.50, 1.08, 0.54);
    upperTorsoMesh.scale.set(0.78, 1.06, 0.68);
    pelvisMesh.scale.set(0.60, 0.90, 0.66);
    beltMesh.scale.set(0.58, 0.82, 0.64);
    shirtMesh.position.set(0, 0.27, 0.068);
    woundDecal.position.set(0.02, 0.31, 0.084);
    jawMesh.scale.set(0.84, 1.04, 0.90);
    neckMesh.scale.set(0.62, 1.42, 0.62);
    neckMesh.position.set(0, 0.538, 0.048);
    headPivot.position.set(0, 0.598, 0.068);
    coatBackPivot.visible = false;
    coatLeftPivot.visible = false;
    coatRightPivot.visible = false;
    coatFrontLeftPivot.visible = false;
    coatFrontRightPivot.visible = false;
    scarfPivot.visible = false;

    // Two coal-red eyes + ONE shared additive glow sprite inside an eye group (no PointLight)
    const eyeGroup = new THREE.Group();
    eyeGroup.name = 'ShadowWalkerEyes';
    headPivot.add(eyeGroup);

    const makeEye = (x: number) => {
      const eyeMesh = new THREE.Mesh(assets.geos.walkerEye, assets.walkerEyeMat);
      eyeMesh.position.set(x, 0.115, 0.089);
      eyeMesh.castShadow = false;
      eyeMesh.receiveShadow = false;
      eyeGroup.add(eyeMesh);
      return eyeMesh;
    };
    const leftEye = makeEye(-0.034);
    const rightEye = makeEye(0.034);

    const eyeGlow = new THREE.Sprite(assets.walkerEyeGlowMat);
    eyeGlow.position.set(0, 0.115, 0.095);
    eyeGlow.scale.set(0.16, 0.10, 1);
    eyeGlow.renderOrder = 4;
    eyeGroup.add(eyeGlow);

    walkerData = {
      matSwaps: walkerMatSwaps,
      eyeGroup,
      leftEye,
      rightEye,
      eyeGlow,
      leftHand: leftArm.walkerHand,
      rightHand: rightArm.walkerHand,
      leftUpperArmMesh: leftArm.upperArmMesh,
      rightUpperArmMesh: rightArm.upperArmMesh,
      leftForearmMesh: leftArm.forearmMesh,
      rightForearmMesh: rightArm.forearmMesh,
      collarMesh,
      implantedBlades,
    };
  }

  const bloodPool = new THREE.Mesh(assets.geos.bloodPool, assets.bloodPoolMat);
  bloodPool.position.set(0, 0.006, 0);
  bloodPool.scale.setScalar(0.05);
  bloodPool.visible = false;
  bloodPool.renderOrder = 2;

  const contactShadow = new THREE.Mesh(assets.geos.contactShadow, assets.contactShadowMat);
  contactShadow.position.set(0, 0.003, 0);
  contactShadow.renderOrder = 1;

  return {
    rig,
    pelvisPivot,
    spinePivot,
    headPivot,
    leftHipPivot: leftLeg.hipPivot,
    leftKneePivot: leftLeg.kneePivot,
    leftAnklePivot: leftLeg.anklePivot,
    rightHipPivot: rightLeg.hipPivot,
    rightKneePivot: rightLeg.kneePivot,
    rightAnklePivot: rightLeg.anklePivot,
    leftShoulderPivot: leftArm.shoulderPivot,
    leftElbowPivot: leftArm.elbowPivot,
    rightShoulderPivot: rightArm.shoulderPivot,
    rightElbowPivot: rightArm.elbowPivot,
    coatBackPivot,
    coatLeftPivot,
    coatRightPivot,
    coatFrontLeftPivot,
    coatFrontRightPivot,
    scarfPivot,
    woundDecal,
    bloodPool,
    contactShadow,
    variantIndex,
    armAsymL,
    armAsymR,
    dragArmSide,
    walker: walkerData,
  };
}
