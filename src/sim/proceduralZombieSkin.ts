// Visual-only skin, procedural canvas textures, vertex-AO shading, and
// sculpted multi-part humanoid mesh construction for the demo's zombies.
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
  bloodPool: THREE.Mesh;
  contactShadow: THREE.Mesh;
  variantIndex: number;
  armAsymL: number;
  armAsymR: number;
}

interface VariantPalette {
  name: string;
  // Mottled necrotic skin base & blotch tones (deliberately dark/muted — never white!)
  skinBase: [number, number, number];
  skinBlotch: [number, number, number];
  skinShadow: [number, number, number];
  // Outer jacket / shirt fabric
  jacketBase: [number, number, number];
  jacketAccent: [number, number, number];
  shirtBase: [number, number, number];
  // Trousers & boots
  pantsBase: [number, number, number];
  bootColor: number;
  hairColor: number;
  grimeLevel: number; // 0.55..0.95
  skinSeed: number;
  clothSeed: number;
}

// 5 distinct weathered street-person looks so a wave never reads as clones.
// All RGB values are intentionally damped so zombies sit IN the dark room's lighting.
const ZOMBIE_VARIANTS: readonly VariantPalette[] = [
  {
    name: 'olive_parka_ashen',
    skinBase: [94, 99, 86],
    skinBlotch: [62, 68, 56],
    skinShadow: [38, 40, 35],
    jacketBase: [56, 65, 52],
    jacketAccent: [36, 42, 34],
    shirtBase: [78, 77, 70],
    pantsBase: [42, 48, 56],
    bootColor: 0x1e1c1a,
    hairColor: 0x1d1a18,
    grimeLevel: 0.78,
    skinSeed: 101,
    clothSeed: 211,
  },
  {
    name: 'umber_workcoat_sallow',
    skinBase: [101, 95, 81],
    skinBlotch: [68, 58, 52],
    skinShadow: [42, 35, 32],
    jacketBase: [78, 58, 44],
    jacketAccent: [48, 34, 26],
    shirtBase: [70, 68, 63],
    pantsBase: [46, 45, 44],
    bootColor: 0x2a211b,
    hairColor: 0x2c221b,
    grimeLevel: 0.86,
    skinSeed: 307,
    clothSeed: 409,
  },
  {
    name: 'slate_windbreaker_cyanotic',
    skinBase: [86, 92, 92],
    skinBlotch: [55, 60, 66],
    skinShadow: [34, 37, 42],
    jacketBase: [48, 58, 68],
    jacketAccent: [30, 38, 46],
    shirtBase: [82, 82, 78],
    pantsBase: [48, 50, 42],
    bootColor: 0x1a1c1e,
    hairColor: 0x2b2c2e,
    grimeLevel: 0.68,
    skinSeed: 521,
    clothSeed: 617,
  },
  {
    name: 'oxblood_flannel_necrotic',
    skinBase: [90, 88, 76],
    skinBlotch: [64, 52, 49],
    skinShadow: [38, 30, 29],
    jacketBase: [76, 44, 45],
    jacketAccent: [44, 26, 27],
    shirtBase: [64, 65, 62],
    pantsBase: [52, 45, 39],
    bootColor: 0x231d19,
    hairColor: 0x191716,
    grimeLevel: 0.92,
    skinSeed: 733,
    clothSeed: 827,
  },
  {
    name: 'drab_hoodie_bruised',
    skinBase: [83, 89, 77],
    skinBlotch: [56, 56, 60],
    skinShadow: [34, 34, 36],
    jacketBase: [68, 66, 57],
    jacketAccent: [44, 42, 36],
    shirtBase: [54, 57, 60],
    pantsBase: [34, 38, 45],
    bootColor: 0x1d1b1a,
    hairColor: 0x35312c,
    grimeLevel: 0.82,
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
  tex.needsUpdate = true;
  return tex;
}

function toLinearTex(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Paints a mottled necrotic flesh canvas texture (gray-green/ash blotches,
 * lividity bruises, fine vein-ish streaks, grime creases — never flat or clean).
 */
function paintSkinBodyCanvas(v: VariantPalette): HTMLCanvasElement {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  if (!ctx) return canvas;
  const r = makeSeededRand(v.skinSeed);
  const [br, bg, bb] = v.skinBase;
  const [lr, lg, lb] = v.skinBlotch;
  const [sr, sg, sb] = v.skinShadow;

  ctx.fillStyle = rgbStr(br, bg, bb);
  ctx.fillRect(0, 0, size, size);

  // Broad organic lividity & mottled decomposition patches
  for (let i = 0; i < 48; i++) {
    const x = r() * size;
    const y = r() * size;
    const rad = 12 + r() * 38;
    const useDark = r() < 0.55;
    const cr = useDark ? lr : br * 0.85 + 8;
    const cg = useDark ? lg : bg * 0.88 + 6;
    const cb = useDark ? lb : bb * 0.82;
    const g = ctx.createRadialGradient(x, y, 2, x, y, rad);
    g.addColorStop(0, rgbStr(cr, cg, cb, 0.24 + r() * 0.22));
    g.addColorStop(1, rgbStr(cr, cg, cb, 0));
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }

  // Bruised purple-brown / dark olive marbling
  for (let i = 0; i < 24; i++) {
    const x = r() * size;
    const y = r() * size;
    const rad = 8 + r() * 22;
    const g = ctx.createRadialGradient(x, y, 1, x, y, rad);
    g.addColorStop(0, rgbStr(sr + 14, sg + 4, sb + 10, 0.28 * v.grimeLevel));
    g.addColorStop(1, rgbStr(sr, sg, sb, 0));
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }

  // Fine branching vein-ish dark streaks
  ctx.lineCap = 'round';
  for (let i = 0; i < 28; i++) {
    let x = r() * size;
    let y = r() * size;
    ctx.strokeStyle = rgbStr(sr + 4, sg + 8, sb + 10, 0.22 + r() * 0.16);
    ctx.lineWidth = 0.8 + r() * 1.3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    const segs = 3 + Math.floor(r() * 4);
    for (let s = 0; s < segs; s++) {
      x += (r() - 0.5) * 26;
      y += (r() - 0.5) * 26;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Dried dirt / dried maroon blood smudges & pore grain
  for (let i = 0; i < 180; i++) {
    const x = r() * size;
    const y = r() * size;
    const w = 1.5 + r() * 4.5;
    const h = 1.5 + r() * 4.5;
    const isBlood = r() < 0.08;
    ctx.fillStyle = isBlood
      ? rgbStr(52, 16, 16, 0.26 * v.grimeLevel)
      : rgbStr(sr, sg, sb, 0.14 + r() * 0.16);
    ctx.fillRect(x, y, w, h);
  }

  // Subtle vertical grime / AO darkening at top & bottom borders
  const ao = ctx.createLinearGradient(0, 0, 0, size);
  ao.addColorStop(0, rgbStr(18, 20, 18, 0.28));
  ao.addColorStop(0.2, 'rgba(0,0,0,0)');
  ao.addColorStop(0.8, 'rgba(0,0,0,0)');
  ao.addColorStop(1, rgbStr(16, 18, 16, 0.38));
  ctx.fillStyle = ao;
  ctx.fillRect(0, 0, size, size);

  return canvas;
}

/**
 * Paints the zombie's FACE directly INTO a shaded 256x256 texture —
 * sunken dark eye sockets with a dim lifeless eye point deep inside (NO glow),
 * shadowed brow, gaunt cheek hollows, nasal bridge shadow, dark gaping mouth
 * with inner cavity depth & grime/dried-blood streaks down the chin.
 */
function paintZombieFaceCanvas(v: VariantPalette): HTMLCanvasElement {
  const size = 256;
  const baseCanvas = paintSkinBodyCanvas(v);
  const ctx = baseCanvas.getContext('2d');
  if (!ctx) return baseCanvas;
  const r = makeSeededRand(v.skinSeed + 777);
  const [br, bg, bb] = v.skinBase;
  const [sr, sg, sb] = v.skinShadow;

  // 1. Hairline / forehead grime shadow at top
  const topGrad = ctx.createLinearGradient(0, 0, 0, size * 0.32);
  topGrad.addColorStop(0, rgbStr(16, 17, 15, 0.72));
  topGrad.addColorStop(0.55, rgbStr(sr, sg, sb, 0.28));
  topGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, size, size * 0.34);

  // 2. Temple & side-face curvature shading (fakes rounded skull volume!)
  const sideL = ctx.createLinearGradient(0, 0, size * 0.24, 0);
  sideL.addColorStop(0, rgbStr(16, 18, 16, 0.62));
  sideL.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sideL;
  ctx.fillRect(0, 0, size * 0.24, size);

  const sideR = ctx.createLinearGradient(size, 0, size * 0.76, 0);
  sideR.addColorStop(0, rgbStr(16, 18, 16, 0.62));
  sideR.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sideR;
  ctx.fillRect(size * 0.76, 0, size * 0.24, size);

  // 3. Brow ridge highlight + heavy under-brow shadow
  const browHi = ctx.createRadialGradient(size * 0.5, size * 0.29, 8, size * 0.5, size * 0.29, 76);
  browHi.addColorStop(0, rgbStr(br + 14, bg + 14, bb + 10, 0.32));
  browHi.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = browHi;
  ctx.fillRect(28, 40, size - 56, 64);

  const browUnder = ctx.createLinearGradient(0, size * 0.31, 0, size * 0.43);
  browUnder.addColorStop(0, rgbStr(14, 15, 14, 0.66));
  browUnder.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = browUnder;
  ctx.fillRect(34, size * 0.31, size - 68, size * 0.12);

  // 4. Sunken dark eye sockets (multi-layered soft shadow depth, NOT pasted black boxes)
  const eyeY = size * 0.415;
  const eyeXs = [size * 0.335, size * 0.665];
  for (let i = 0; i < 2; i++) {
    const ex = eyeXs[i];
    // Wide bruised orbital hollow
    const outerSock = ctx.createRadialGradient(ex, eyeY + 3, 4, ex, eyeY + 2, 34);
    outerSock.addColorStop(0, rgbStr(14, 13, 14, 0.92));
    outerSock.addColorStop(0.5, rgbStr(32, 26, 28, 0.64));
    outerSock.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = outerSock;
    ctx.fillRect(ex - 36, eyeY - 34, 72, 72);

    // Deep recessed socket interior
    const innerSock = ctx.createRadialGradient(ex, eyeY, 2, ex, eyeY, 17);
    innerSock.addColorStop(0, 'rgba(7, 7, 8, 0.98)');
    innerSock.addColorStop(0.7, 'rgba(14, 12, 13, 0.88)');
    innerSock.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = innerSock;
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, 18, 13, i === 0 ? 0.14 : -0.14, 0, Math.PI * 2);
    ctx.fill();

    // Faint sunken lower-lid crease
    ctx.strokeStyle = rgbStr(24, 22, 22, 0.55);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ex, eyeY + 4, 14, 0.25, Math.PI - 0.25);
    ctx.stroke();

    // Dim, cloudy dead-eye point deep inside the dark socket (strictly matte, NO glow!)
    const px = ex + (i === 0 ? 1.5 : -1.5);
    const py = eyeY + 1;
    const sclera = ctx.createRadialGradient(px, py, 0.5, px, py, 5.2);
    sclera.addColorStop(0, 'rgba(92, 90, 78, 0.62)');
    sclera.addColorStop(0.55, 'rgba(54, 52, 46, 0.45)');
    sclera.addColorStop(1, 'rgba(10, 10, 10, 0)');
    ctx.fillStyle = sclera;
    ctx.beginPath();
    ctx.arc(px, py, 5.2, 0, Math.PI * 2);
    ctx.fill();

    // Dark pinpoint pupil inside the cloudy eye
    ctx.fillStyle = 'rgba(12, 11, 11, 0.92)';
    ctx.beginPath();
    ctx.arc(px, py, 2.0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 5. Gaunt cheekbone highlights & hollowed cheek shadows
  for (const side of [-1, 1]) {
    const cx = size * (0.5 + side * 0.23);
    const cy = size * 0.54;
    const hi = ctx.createRadialGradient(cx, cy - 10, 2, cx, cy - 10, 22);
    hi.addColorStop(0, rgbStr(br + 12, bg + 11, bb + 8, 0.26));
    hi.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = hi;
    ctx.fillRect(cx - 24, cy - 34, 48, 48);

    const hollow = ctx.createRadialGradient(
      size * (0.5 + side * 0.21),
      size * 0.65,
      4,
      size * (0.5 + side * 0.21),
      size * 0.65,
      28,
    );
    hollow.addColorStop(0, rgbStr(18, 19, 17, 0.68));
    hollow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = hollow;
    ctx.fillRect(cx - 32, size * 0.52, 64, 64);
  }

  // 6. Nasal bridge & dark nostril crevices
  const noseShadow = ctx.createRadialGradient(size * 0.5, size * 0.56, 2, size * 0.5, size * 0.56, 18);
  noseShadow.addColorStop(0, rgbStr(18, 17, 16, 0.65));
  noseShadow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = noseShadow;
  ctx.fillRect(size * 0.42, size * 0.48, size * 0.16, size * 0.16);

  ctx.fillStyle = 'rgba(12, 11, 11, 0.88)';
  ctx.beginPath();
  ctx.ellipse(size * 0.475, size * 0.565, 4.2, 5.2, -0.25, 0, Math.PI * 2);
  ctx.ellipse(size * 0.525, size * 0.565, 4.2, 5.2, 0.25, 0, Math.PI * 2);
  ctx.fill();

  // 7. Sunken dark gaping mouth with inner shadow & dull stained tooth hints
  const mx = size * 0.5;
  const my = size * 0.745;
  const mouthHalo = ctx.createRadialGradient(mx, my, 8, mx, my, 42);
  mouthHalo.addColorStop(0, rgbStr(22, 14, 14, 0.82));
  mouthHalo.addColorStop(0.65, rgbStr(38, 22, 20, 0.42));
  mouthHalo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = mouthHalo;
  ctx.fillRect(mx - 44, my - 34, 88, 68);

  // Dark inner oral cavity
  ctx.fillStyle = 'rgba(9, 7, 8, 0.96)';
  ctx.beginPath();
  ctx.ellipse(mx, my, 27, 14.5, 0.04 * (r() - 0.5), 0, Math.PI * 2);
  ctx.fill();

  // Dull stained upper/lower teeth barely catching dim shadow inside mouth
  ctx.fillStyle = 'rgba(84, 79, 64, 0.55)';
  for (let t = -3; t <= 3; t++) {
    if (r() < 0.2) continue; // missing tooth gap
    const tx = mx + t * 6.4 - 2.2;
    ctx.fillRect(tx, my - 10.5, 4.2, 5.5 + r() * 2);
    if (r() < 0.65) {
      ctx.fillRect(tx + 0.5, my + 5.5, 3.8, 4.5);
    }
  }

  // Deep interior throat shadow over teeth roots
  const throat = ctx.createRadialGradient(mx, my + 1, 2, mx, my + 1, 22);
  throat.addColorStop(0, 'rgba(6, 5, 6, 0.92)');
  throat.addColorStop(0.7, 'rgba(14, 9, 9, 0.48)');
  throat.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = throat;
  ctx.beginPath();
  ctx.ellipse(mx, my, 24, 12, 0, 0, Math.PI * 2);
  ctx.fill();

  // 8. Grime & dried dark-maroon stains running from mouth down chin
  for (let i = 0; i < 9; i++) {
    const sx = mx + (r() - 0.5) * 44;
    const sy = my + 6 + r() * 8;
    const len = 14 + r() * 34;
    ctx.strokeStyle =
      r() < 0.6
        ? rgbStr(44, 14, 14, 0.34 * v.grimeLevel)
        : rgbStr(20, 20, 18, 0.32 * v.grimeLevel);
    ctx.lineWidth = 2 + r() * 4;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + (r() - 0.5) * 8, sy + len);
    ctx.stroke();
  }

  // 9. Strong under-chin AO darkening
  const chinAo = ctx.createLinearGradient(0, size * 0.82, 0, size);
  chinAo.addColorStop(0, 'rgba(0,0,0,0)');
  chinAo.addColorStop(1, rgbStr(10, 11, 10, 0.82));
  ctx.fillStyle = chinAo;
  ctx.fillRect(0, size * 0.82, size, size * 0.18);

  return baseCanvas;
}

/**
 * Paints a weathered cloth texture with woven grain, sweat/mud/blood stains,
 * dark jagged tear slashes, and a strong downward grime/AO gradient.
 */
function paintFabricCanvas(
  baseRgb: [number, number, number],
  accentRgb: [number, number, number],
  grimeLevel: number,
  seed: number,
  options: { tears: boolean; bottomGrimeStrength: number; topShadowStrength: number },
): HTMLCanvasElement {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  if (!ctx) return canvas;
  const r = makeSeededRand(seed);
  const [br, bg, bb] = baseRgb;
  const [ar, ag, ab] = accentRgb;

  ctx.fillStyle = rgbStr(br, bg, bb);
  ctx.fillRect(0, 0, size, size);

  // Subtle vertical seam/fold shading
  for (let i = 0; i < 14; i++) {
    const x = r() * size;
    const w = 8 + r() * 24;
    const fold = ctx.createLinearGradient(x, 0, x + w, 0);
    fold.addColorStop(0, 'rgba(0,0,0,0)');
    fold.addColorStop(0.5, rgbStr(ar, ag, ab, 0.24 + r() * 0.16));
    fold.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = fold;
    ctx.fillRect(x, 0, w, size);
  }

  // Woven fabric crosshatch micro-texture
  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  for (let y = 0; y < size; y += 3) {
    ctx.fillRect(0, y, size, 1);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.035)';
  for (let x = 0; x < size; x += 4) {
    ctx.fillRect(x, 0, 1, size);
  }

  // Water stains, grime blotches & dried dark blood patches
  for (let i = 0; i < 36; i++) {
    const x = r() * size;
    const y = r() * size;
    const rad = 12 + r() * 44;
    const isBlood = r() < 0.24;
    const g = ctx.createRadialGradient(x, y, 2, x, y, rad);
    if (isBlood) {
      g.addColorStop(0, rgbStr(44, 12, 13, 0.36 * grimeLevel));
      g.addColorStop(1, 'rgba(44, 12, 13, 0)');
    } else {
      g.addColorStop(0, rgbStr(ar * 0.65, ag * 0.65, ab * 0.65, 0.32 * grimeLevel));
      g.addColorStop(1, 'rgba(0,0,0,0)');
    }
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }

  // Torn-fabric dark slashes with faint frayed edge highlight
  if (options.tears) {
    ctx.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      const sx = 24 + r() * (size - 48);
      const sy = 34 + r() * (size - 72);
      const ang = (r() - 0.5) * 1.1;
      const len = 18 + r() * 34;
      const ex = sx + Math.cos(ang) * len;
      const ey = sy + Math.sin(ang) * len;

      // Frayed pale thread edge
      ctx.strokeStyle = rgbStr(br + 24, bg + 22, bb + 18, 0.34);
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo((sx + ex) * 0.5 + (r() - 0.5) * 6, (sy + ey) * 0.5 + (r() - 0.5) * 6);
      ctx.lineTo(ex, ey);
      ctx.stroke();

      // Dark rent interior
      ctx.strokeStyle = 'rgba(11, 10, 10, 0.88)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo((sx + ex) * 0.5 + (r() - 0.5) * 5, (sy + ey) * 0.5 + (r() - 0.5) * 5);
      ctx.lineTo(ex, ey);
      ctx.stroke();
    }
  }

  // Top crevice AO (under collar / waist shadow)
  if (options.topShadowStrength > 0.01) {
    const topAo = ctx.createLinearGradient(0, 0, 0, size * 0.28);
    topAo.addColorStop(0, `rgba(8, 9, 10, ${options.topShadowStrength.toFixed(2)})`);
    topAo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = topAo;
    ctx.fillRect(0, 0, size, size * 0.28);
  }

  // Bottom floor-grime darkening (heaviest on trousers & jacket hem)
  if (options.bottomGrimeStrength > 0.01) {
    const botAo = ctx.createLinearGradient(0, size * 0.45, 0, size);
    botAo.addColorStop(0, 'rgba(0,0,0,0)');
    botAo.addColorStop(0.55, `rgba(14, 13, 11, ${(options.bottomGrimeStrength * 0.45).toFixed(2)})`);
    botAo.addColorStop(1, `rgba(9, 9, 8, ${options.bottomGrimeStrength.toFixed(2)})`);
    ctx.fillStyle = botAo;
    ctx.fillRect(0, size * 0.45, size, size * 0.55);
  }

  return canvas;
}

/**
 * Shared damp-sheen roughness map for necrotic skin (mottled 0.36..0.78
 * so overhead light & flashlight catch faint clammy glints on forehead/cheeks
 * while recessed grime stays dry & matte).
 */
function paintSkinRoughnessCanvas(): HTMLCanvasElement {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size, size);
  if (!ctx) return canvas;
  const r = makeSeededRand(4049);
  ctx.fillStyle = 'rgb(168,168,168)'; // ~0.66 base roughness
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 42; i++) {
    const x = r() * size;
    const y = r() * size;
    const rad = 8 + r() * 24;
    const damp = r() < 0.45;
    const v = damp ? 96 : 210; // damp patch (~0.38) vs dry grime (~0.82)
    const g = ctx.createRadialGradient(x, y, 1, x, y, rad);
    g.addColorStop(0, `rgba(${v},${v},${v},0.48)`);
    g.addColorStop(1, `rgba(${v},${v},${v},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  return canvas;
}

/**
 * Shared bump canvas for cloth folds & organic skin texture (zero extra per-variant memory).
 */
function paintFabricBumpCanvas(): HTMLCanvasElement {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size, size);
  if (!ctx) return canvas;
  const r = makeSeededRand(8191);
  ctx.fillStyle = 'rgb(128,128,128)';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 2) {
    ctx.fillStyle = y % 4 === 0 ? 'rgba(148,148,148,0.35)' : 'rgba(108,108,108,0.35)';
    ctx.fillRect(0, y, size, 1);
  }
  for (let i = 0; i < 24; i++) {
    const x = r() * size;
    const y = r() * size;
    const rad = 6 + r() * 18;
    const hi = r() < 0.5 ? 170 : 88;
    const g = ctx.createRadialGradient(x, y, 1, x, y, rad);
    g.addColorStop(0, `rgba(${hi},${hi},${hi},0.35)`);
    g.addColorStop(1, 'rgba(128,128,128,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  return canvas;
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

/**
 * Builds a tapered box with subtle organic beveling & baked crevice vertex-AO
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
    roundCorners?: number; // 0..0.18 subtle corner inset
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
  const round = opts?.roundCorners ?? 0;

  const halfW = w * 0.5 || 1;
  const halfH = h * 0.5 || 1;
  const halfD = d * 0.5 || 1;

  for (let i = 0; i < count; i++) {
    let x = pos.getX(i);
    const y = pos.getY(i);
    let z = pos.getZ(i);

    const ny = THREE.MathUtils.clamp((y + halfH) / (h || 1), 0, 1); // 0 = bottom, 1 = top
    const sx = THREE.MathUtils.lerp(botSX, topSX, ny);
    const sz = THREE.MathUtils.lerp(botSZ, topSZ, ny);
    x *= sx;
    z = z * sz + topShiftZ * ny;

    // Gentle organic corner rounding on outer edges so heads/limbs don't read as razor cubes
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

    // Baked vertex-color AO (crevices, underside, inner limbs, floor grime)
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
    upperArm: THREE.BufferGeometry;
    tornSleeveStub: THREE.BufferGeometry;
    forearm: THREE.BufferGeometry;
    hand: THREE.BufferGeometry;
    clawFingers: THREE.BufferGeometry;
    thigh: THREE.BufferGeometry;
    shin: THREE.BufferGeometry;
    boot: THREE.BufferGeometry;
    bloodPool: THREE.BufferGeometry;
    contactShadow: THREE.BufferGeometry;
    bloodDrop: THREE.BufferGeometry;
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
  bloodPoolMat: THREE.MeshStandardMaterial;
  bloodDropMat: THREE.MeshStandardMaterial;
  contactShadowMat: THREE.MeshBasicMaterial;
  dispose: () => void;
}

export function createZombieSkinAssets(): ZombieSkinAssets {
  // Sculpted, human-proportioned shared geometries with baked crevice AO
  // Standing height ~1.74 m -> head total ~0.215 m (~1/7.6 of height, narrow human skull)
  const geos = {
    pelvis: makeSculptedBox(0.285, 0.135, 0.185, {
      topScaleX: 0.96,
      botScaleX: 0.90,
      aoTop: 0.72,
      aoBot: 0.46, // dark groin/between-legs AO
      roundCorners: 0.12,
    }),
    belt: makeSculptedBox(0.296, 0.036, 0.194, { aoTop: 0.8, aoBot: 0.65, roundCorners: 0.08 }),
    // Narrower human shoulders + tapered ribcage
    upperTorso: makeSculptedBox(0.32, 0.30, 0.20, {
      topScaleX: 1.04,
      botScaleX: 0.86,
      topScaleZ: 1.02,
      botScaleZ: 0.92,
      topShiftZ: 0.025, // built-in forward stoop
      aoTop: 0.64, // neck/collar shadow
      aoBot: 0.84,
      aoSide: 0.56, // armpit crevice darkening
      roundCorners: 0.14,
    }),
    lowerTorso: makeSculptedBox(0.265, 0.21, 0.178, {
      topScaleX: 1.02,
      botScaleX: 0.96,
      aoTop: 0.86,
      aoBot: 0.62, // waist crease AO
      roundCorners: 0.12,
    }),
    // Subtle kyphotic upper-back hump so side/3-quarter silhouette reads stooped immediately
    backHump: makeSculptedBox(0.24, 0.16, 0.10, {
      topScaleX: 0.84,
      botScaleX: 0.96,
      topScaleZ: 0.72,
      aoTop: 0.74,
      aoBot: 0.58,
      roundCorners: 0.16,
    }),
    shirtFront: makeSculptedBox(0.115, 0.33, 0.028, {
      topScaleX: 0.85,
      aoTop: 0.55,
      aoBot: 0.70,
    }),
    collar: makeSculptedBox(0.21, 0.062, 0.185, {
      topScaleX: 0.88,
      aoTop: 0.72,
      aoBot: 0.48,
      roundCorners: 0.14,
    }),
    // Torn hanging cloth flaps (thin angled planes at jacket hem / sleeve tear)
    clothFlapLong: new THREE.PlaneGeometry(0.105, 0.18),
    clothFlapShort: new THREE.PlaneGeometry(0.082, 0.11),
    // Lean forward-jutting neck with deep sub-jaw & collar AO
    neck: makeSculptedBox(0.088, 0.10, 0.092, {
      topScaleX: 0.92,
      botScaleX: 1.08,
      topShiftZ: 0.018,
      aoTop: 0.44, // deep shadow under jaw
      aoBot: 0.50, // deep shadow in collar
      roundCorners: 0.18,
    }),
    // Sculpted human-scale cranium (0.146 W x 0.155 H x 0.172 D -> ~1/7.6 total head height with jaw)
    cranium: makeSculptedBox(0.146, 0.155, 0.172, {
      topScaleX: 0.92,
      topScaleZ: 0.94,
      botScaleX: 0.86,
      botScaleZ: 0.92,
      aoTop: 0.88,
      aoBot: 0.56,
      aoSide: 0.74,
      aoBack: 0.68,
      roundCorners: 0.18,
    }),
    // Front face plane mapped 1:1 to paintedZombieFaceCanvas (sunken eyes + mouth depth)
    facePlate: new THREE.PlaneGeometry(0.132, 0.172, 2, 2),
    // Overhanging brow ridge (casts real overhang shadow above eye sockets)
    browRidge: makeSculptedBox(0.134, 0.028, 0.038, {
      topScaleZ: 0.85,
      botScaleZ: 1.08,
      aoTop: 0.92,
      aoBot: 0.44, // dark shadow underneath brow
      roundCorners: 0.14,
    }),
    // Angled cheekbone planes framing the gaunt face
    cheekPlane: makeSculptedBox(0.036, 0.056, 0.044, {
      topScaleX: 0.85,
      botScaleX: 0.65,
      aoTop: 0.92,
      aoBot: 0.54,
      roundCorners: 0.14,
    }),
    // Broken-bridge tapered nose wedge
    noseWedge: makeSculptedBox(0.026, 0.044, 0.032, {
      topScaleX: 0.62,
      topScaleZ: 0.45,
      botScaleX: 1.0,
      botScaleZ: 1.0,
      aoTop: 0.86,
      aoBot: 0.48,
      roundCorners: 0.12,
    }),
    // Slightly forward-set narrow slack jaw + chin
    jawBlock: makeSculptedBox(0.106, 0.068, 0.122, {
      topScaleX: 1.04,
      botScaleX: 0.78,
      botScaleZ: 0.82,
      aoTop: 0.78,
      aoBot: 0.42, // dark underside of chin
      aoSide: 0.72,
      roundCorners: 0.16,
    }),
    // Low-profile matted hair cap + ragged side strands (never inflates head silhouette)
    hairCap: makeSculptedBox(0.152, 0.052, 0.176, {
      topScaleX: 0.90,
      topScaleZ: 0.90,
      aoTop: 0.85,
      aoBot: 0.58,
      roundCorners: 0.18,
    }),
    hairStrands: new THREE.PlaneGeometry(0.145, 0.065),
    beanie: new THREE.CylinderGeometry(0.068, 0.078, 0.078, 8),
    // Segmented arms (upper arm, torn sleeve stub, lean forearm, palm, curled claw plane)
    upperArm: makeSculptedBox(0.088, 0.295, 0.090, {
      topScaleX: 1.06,
      botScaleX: 0.86,
      topScaleZ: 1.04,
      botScaleZ: 0.88,
      aoTop: 0.52, // armpit crease AO
      aoBot: 0.86,
      roundCorners: 0.16,
    }),
    tornSleeveStub: makeSculptedBox(0.096, 0.165, 0.096, {
      topScaleX: 1.04,
      botScaleX: 1.08, // ragged flared torn cuff
      aoTop: 0.52,
      aoBot: 0.64,
      roundCorners: 0.14,
    }),
    forearm: makeSculptedBox(0.072, 0.265, 0.074, {
      topScaleX: 1.05,
      botScaleX: 0.78,
      topScaleZ: 1.02,
      botScaleZ: 0.80,
      aoTop: 0.78,
      aoBot: 0.68, // wrist grime
      roundCorners: 0.16,
    }),
    hand: makeSculptedBox(0.066, 0.088, 0.044, {
      topScaleX: 0.92,
      botScaleX: 0.86,
      aoTop: 0.78,
      aoBot: 0.58, // dirty fingertips
      roundCorners: 0.14,
    }),
    clawFingers: makeSculptedBox(0.058, 0.054, 0.024, {
      botScaleX: 0.72,
      aoTop: 0.70,
      aoBot: 0.48,
    }),
    // Grounded legs: THIGH_L 0.40 + SHIN_L 0.38 + BOOT_H 0.09 = 0.87 m EXACT
    thigh: makeSculptedBox(0.124, SKIN_THIGH_L, 0.132, {
      topScaleX: 1.06,
      botScaleX: 0.84,
      topScaleZ: 1.06,
      botScaleZ: 0.86,
      aoTop: 0.48, // between-legs / groin AO
      aoBot: 0.82,
      roundCorners: 0.16,
    }),
    shin: makeSculptedBox(0.102, SKIN_SHIN_L, 0.108, {
      topScaleX: 1.02,
      botScaleX: 0.78,
      topScaleZ: 1.04,
      botScaleZ: 0.80,
      aoTop: 0.74,
      aoBot: 0.42, // heaviest floor grime toward ankles
      roundCorners: 0.16,
    }),
    boot: makeSculptedBox(0.104, SKIN_BOOT_H, 0.228, {
      topScaleX: 0.88,
      topScaleZ: 0.86,
      aoTop: 0.62,
      aoBot: 0.36, // mud-caked sole
      roundCorners: 0.12,
    }),
    bloodPool: new THREE.CircleGeometry(1, 14),
    contactShadow: new THREE.PlaneGeometry(0.92, 0.92),
    bloodDrop: new THREE.SphereGeometry(0.03, 5, 4),
  };

  geos.bloodPool.rotateX(-Math.PI * 0.5);
  geos.contactShadow.rotateX(-Math.PI * 0.5);

  // Subtle curved protrusion on facePlate center so the front face wraps over cheekbones
  const fPos = geos.facePlate.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < fPos.count; i++) {
    const fx = fPos.getX(i);
    const fy = fPos.getY(i);
    const curveZ = (1 - Math.min(1, (fx * fx) / (0.066 * 0.066))) * 0.014;
    const chinTapZ = fy < -0.04 ? -0.008 : 0;
    fPos.setZ(i, curveZ + chinTapZ);
  }
  geos.facePlate.computeVertexNormals();

  // Shared maps across all variants (tiny memory footprint)
  const skinRoughTex = toLinearTex(paintSkinRoughnessCanvas(), 1, 1);
  const fabricBumpTex = toLinearTex(paintFabricBumpCanvas(), 2, 2);
  const shadowTex = createContactShadowTexture();

  const texturesToDispose: THREE.Texture[] = [skinRoughTex, fabricBumpTex, shadowTex];
  const materialsToDispose: THREE.Material[] = [];

  const variants = ZOMBIE_VARIANTS.map((v) => {
    const skinTex = toSrgbTex(paintSkinBodyCanvas(v), 1, 1);
    const faceTex = toSrgbTex(paintZombieFaceCanvas(v), 1, 1);
    const jacketTex = toSrgbTex(
      paintFabricCanvas(v.jacketBase, v.jacketAccent, v.grimeLevel, v.clothSeed, {
        tears: true,
        bottomGrimeStrength: 0.52,
        topShadowStrength: 0.38,
      }),
      1,
      1,
    );
    const shirtTex = toSrgbTex(
      paintFabricCanvas(v.shirtBase, v.jacketAccent, v.grimeLevel * 0.9, v.clothSeed + 31, {
        tears: true,
        bottomGrimeStrength: 0.45,
        topShadowStrength: 0.42,
      }),
      1,
      1,
    );
    const pantsTex = toSrgbTex(
      paintFabricCanvas(v.pantsBase, [18, 17, 15], v.grimeLevel, v.clothSeed + 67, {
        tears: false,
        bottomGrimeStrength: 0.78, // floor grime darkest toward ankles
        topShadowStrength: 0.44,
      }),
      1,
      1,
    );
    texturesToDispose.push(skinTex, faceTex, jacketTex, shirtTex, pantsTex);

    // Skin: slightly rough with faint clammy damp sheen (roughnessMap), low envMapIntensity
    // so the zombie sits inside the dark room's lighting and NEVER glows white
    const skinMat = new THREE.MeshStandardMaterial({
      map: skinTex,
      roughnessMap: skinRoughTex,
      bumpMap: fabricBumpTex,
      bumpScale: 0.008,
      roughness: 0.62,
      metalness: 0.03,
      envMapIntensity: 0.36,
      vertexColors: true,
    });

    const faceMat = new THREE.MeshStandardMaterial({
      map: faceTex,
      roughnessMap: skinRoughTex,
      bumpMap: fabricBumpTex,
      bumpScale: 0.010,
      roughness: 0.58,
      metalness: 0.03,
      envMapIntensity: 0.34,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    // Clothes: matte rough weathered fabric, heavily damped envMapIntensity
    const jacketMat = new THREE.MeshStandardMaterial({
      map: jacketTex,
      bumpMap: fabricBumpTex,
      bumpScale: 0.014,
      roughness: 0.91,
      metalness: 0.02,
      envMapIntensity: 0.26,
      vertexColors: true,
    });

    const jacketDoubleMat = new THREE.MeshStandardMaterial({
      map: jacketTex,
      bumpMap: fabricBumpTex,
      bumpScale: 0.012,
      roughness: 0.93,
      metalness: 0.01,
      envMapIntensity: 0.24,
      side: THREE.DoubleSide,
    });

    const shirtMat = new THREE.MeshStandardMaterial({
      map: shirtTex,
      bumpMap: fabricBumpTex,
      bumpScale: 0.012,
      roughness: 0.93,
      metalness: 0.01,
      envMapIntensity: 0.24,
      vertexColors: true,
    });

    const pantsMat = new THREE.MeshStandardMaterial({
      map: pantsTex,
      bumpMap: fabricBumpTex,
      bumpScale: 0.014,
      roughness: 0.92,
      metalness: 0.02,
      envMapIntensity: 0.24,
      vertexColors: true,
    });

    const bootMat = new THREE.MeshStandardMaterial({
      color: v.bootColor,
      bumpMap: fabricBumpTex,
      bumpScale: 0.010,
      roughness: 0.68,
      metalness: 0.08,
      envMapIntensity: 0.34,
      vertexColors: true,
    });

    const hairMat = new THREE.MeshStandardMaterial({
      color: v.hairColor,
      bumpMap: fabricBumpTex,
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

  const bloodPoolMat = new THREE.MeshStandardMaterial({
    color: 0x3f060a,
    roughness: 0.22,
    metalness: 0.08,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const bloodDropMat = new THREE.MeshStandardMaterial({
    color: 0x4d080c,
    roughness: 0.26,
    metalness: 0.05,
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

  materialsToDispose.push(beltMat, bloodPoolMat, bloodDropMat, contactShadowMat);
  const allGeos = Object.values(geos);

  return {
    variantCount: variants.length,
    geos,
    variants,
    beltMat,
    bloodPoolMat,
    bloodDropMat,
    contactShadowMat,
    dispose: () => {
      for (const g of allGeos) g.dispose();
      for (const m of materialsToDispose) m.dispose();
      for (const t of texturesToDispose) t.dispose();
    },
  };
}

/**
 * Assembles one sculpted, torn-clothes, hunched humanoid zombie rig using
 * shared geometries & shared variant canvas-textured materials.
 */
export function buildZombieVisualRig(
  assets: ZombieSkinAssets,
  rand: () => number,
  castShadow: boolean,
  isSprinter: boolean,
  variantIndexOverride?: number,
): ZombieLimbRig {
  const variantIndex =
    variantIndexOverride !== undefined
      ? ((variantIndexOverride % assets.variantCount) + assets.variantCount) % assets.variantCount
      : Math.floor(rand() * assets.variantCount);
  const vm = assets.variants[variantIndex];

  // Asymmetric torn-clothes traits so individuals read differently at a glance
  const tornSleeveSide: -1 | 0 | 1 = rand() < 0.42 ? -1 : rand() < 0.78 ? 1 : 0;
  const shoulderDroopSide: -1 | 1 = rand() < 0.5 ? -1 : 1;
  const hasBeanie = rand() < 0.24;
  const hasFrontFlap = rand() < 0.85;
  const hasSideFlap = rand() < 0.70;
  const armAsymL = (rand() - 0.5) * 0.22;
  const armAsymR = (rand() - 0.5) * 0.22;

  const mk = (geo: THREE.BufferGeometry, mat: THREE.Material, shadow = castShadow) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = shadow;
    m.receiveShadow = true;
    return m;
  };

  const rig = new THREE.Group();
  rig.position.set(0, 0, 0);

  // Pelvis pivot sits strictly at SKIN_STAND_HIP_Y (0.87 m) above rig origin (y = 0)
  const pelvisPivot = new THREE.Group();
  pelvisPivot.position.set(0, SKIN_STAND_HIP_Y, 0);
  rig.add(pelvisPivot);

  const pelvisMesh = mk(assets.geos.pelvis, vm.pantsMat);
  pelvisMesh.position.set(0, 0.01, 0);
  pelvisPivot.add(pelvisMesh);

  const beltMesh = mk(assets.geos.belt, assets.beltMat, false);
  beltMesh.position.set(0, 0.062, 0);
  pelvisPivot.add(beltMesh);

  // --- LEGS (exact vertical chain: 0.40 + 0.38 + 0.09 = 0.87 m; boots flat at y = -0.09) ---
  const buildLeg = (side: -1 | 1) => {
    const hipPivot = new THREE.Group();
    hipPivot.position.set(side * SKIN_HIP_HALF_W, 0, 0);
    pelvisPivot.add(hipPivot);

    const thighMesh = mk(assets.geos.thigh, vm.pantsMat);
    thighMesh.position.set(0, -SKIN_THIGH_L * 0.5, 0);
    hipPivot.add(thighMesh);

    const kneePivot = new THREE.Group();
    kneePivot.position.set(0, -SKIN_THIGH_L, 0);
    hipPivot.add(kneePivot);

    const shinMesh = mk(assets.geos.shin, vm.pantsMat);
    shinMesh.position.set(0, -SKIN_SHIN_L * 0.5, 0);
    kneePivot.add(shinMesh);

    const anklePivot = new THREE.Group();
    anklePivot.position.set(0, -SKIN_SHIN_L, 0);
    kneePivot.add(anklePivot);

    const bootMesh = mk(assets.geos.boot, vm.bootMat);
    bootMesh.position.set(0, -SKIN_BOOT_H * 0.5, 0.042);
    anklePivot.add(bootMesh);

    return { hipPivot, kneePivot, anklePivot };
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // --- HUNCHED, NARROW-SHOULDERED TORSO ---
  const spinePivot = new THREE.Group();
  spinePivot.position.set(0, 0.072, 0);
  pelvisPivot.add(spinePivot);

  // Sprinters are visibly leaner & narrower so they read at a glance across the room
  const torsoWidthScale = isSprinter ? 0.88 : 1.0;
  const torsoDepthScale = isSprinter ? 0.90 : 1.0;

  const lowerTorsoMesh = mk(assets.geos.lowerTorso, vm.jacketMat);
  lowerTorsoMesh.position.set(0, 0.105, 0.004);
  lowerTorsoMesh.scale.set(torsoWidthScale, 1, torsoDepthScale);
  spinePivot.add(lowerTorsoMesh);

  const upperTorsoMesh = mk(assets.geos.upperTorso, vm.jacketMat);
  upperTorsoMesh.position.set(0, 0.34, 0.016);
  upperTorsoMesh.scale.set(torsoWidthScale, 1, torsoDepthScale);
  spinePivot.add(upperTorsoMesh);

  // Hunched upper-back kyphosis wedge behind shoulder blades
  const backHumpMesh = mk(assets.geos.backHump, vm.jacketMat, false);
  backHumpMesh.position.set(0, 0.39, -0.068);
  backHumpMesh.rotation.x = 0.28;
  backHumpMesh.scale.set(torsoWidthScale, 1, 1);
  spinePivot.add(backHumpMesh);

  // Stained torn undershirt showing through open front
  const shirtMesh = mk(assets.geos.shirtFront, vm.shirtMat, false);
  shirtMesh.position.set(0, 0.27, 0.102 * torsoDepthScale);
  shirtMesh.rotation.x = -0.04;
  spinePivot.add(shirtMesh);

  // Slumped uneven jacket collar
  const collarMesh = mk(assets.geos.collar, vm.jacketMat, false);
  collarMesh.position.set(shoulderDroopSide * 0.008, 0.485, 0.024);
  collarMesh.rotation.z = shoulderDroopSide * 0.08;
  spinePivot.add(collarMesh);

  // Torn hanging cloth flaps at jacket hem (simple angled planes selling tattered fabric)
  if (hasFrontFlap) {
    const flap1 = mk(assets.geos.clothFlapLong, vm.jacketDoubleMat, false);
    flap1.position.set(-0.095 * torsoWidthScale, -0.03, 0.092);
    flap1.rotation.set(-0.18, -0.14, 0.12);
    spinePivot.add(flap1);
  }
  if (hasSideFlap) {
    const flap2 = mk(assets.geos.clothFlapShort, vm.jacketDoubleMat, false);
    flap2.position.set(0.125 * torsoWidthScale, -0.01, -0.01);
    flap2.rotation.set(0.08, Math.PI * 0.46, -0.16);
    spinePivot.add(flap2);
  }

  // --- SEGMENTED ARMS WITH OFFSET SHOULDERS & ONE SHORTER TORN SLEEVE ---
  const buildArm = (side: -1 | 1) => {
    const isDrooped = side === shoulderDroopSide;
    const isTornSleeve = side === tornSleeveSide;

    const shoulderPivot = new THREE.Group();
    // Narrower anatomical shoulder span (0.195 m vs old 0.242 m) + uneven droop
    const shX = side * (0.192 * torsoWidthScale);
    const shY = 0.445 - (isDrooped ? 0.028 : 0.0);
    const shZ = 0.032 + (isDrooped ? 0.018 : -0.006);
    shoulderPivot.position.set(shX, shY, shZ);
    spinePivot.add(shoulderPivot);

    if (isTornSleeve) {
      // Torn short sleeve stub revealing mottled upper/lower flesh + hanging rag flap
      const sleeveStub = mk(assets.geos.tornSleeveStub, vm.jacketMat);
      sleeveStub.position.set(0, -0.082, 0);
      shoulderPivot.add(sleeveStub);

      const bareUpper = mk(assets.geos.upperArm, vm.skinMat);
      bareUpper.position.set(0, -0.148, 0);
      bareUpper.scale.set(0.86, 1.0, 0.86);
      shoulderPivot.add(bareUpper);

      const sleeveFlap = mk(assets.geos.clothFlapShort, vm.jacketDoubleMat, false);
      sleeveFlap.position.set(side * 0.038, -0.185, 0.015);
      sleeveFlap.rotation.set(0.12, side * 1.1, side * -0.22);
      shoulderPivot.add(sleeveFlap);
    } else {
      const upperArmMesh = mk(assets.geos.upperArm, vm.jacketMat);
      upperArmMesh.position.set(0, -0.148, 0);
      shoulderPivot.add(upperArmMesh);
    }

    const elbowPivot = new THREE.Group();
    elbowPivot.position.set(0, -0.292, 0);
    shoulderPivot.add(elbowPivot);

    // Torn-sleeve side shows bare mottled forearm; opposite side has grimy jacket sleeve
    const forearmMat = isTornSleeve ? vm.skinMat : vm.jacketMat;
    const forearmMesh = mk(assets.geos.forearm, forearmMat);
    forearmMesh.position.set(0, -0.132, 0);
    elbowPivot.add(forearmMesh);

    const handMesh = mk(assets.geos.hand, vm.skinMat, false);
    handMesh.position.set(0, -0.29, 0.01);
    handMesh.rotation.x = -0.12;
    elbowPivot.add(handMesh);

    // Curled claw-like finger plane angled inward
    const clawMesh = mk(assets.geos.clawFingers, vm.skinMat, false);
    clawMesh.position.set(0, -0.344, 0.024);
    clawMesh.rotation.x = -0.48;
    elbowPivot.add(clawMesh);

    return { shoulderPivot, elbowPivot };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // --- SCULPTED HUMAN-PROPORTIONED HEAD (~1/7.6 of height, forward-jutting) ---
  const neckMesh = mk(assets.geos.neck, vm.skinMat, false);
  neckMesh.position.set(0, 0.525, 0.046);
  neckMesh.rotation.x = 0.24; // forward-leaning crane of the neck
  spinePivot.add(neckMesh);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.562, 0.068);
  headPivot.scale.setScalar(1.04);
  spinePivot.add(headPivot);

  // Cranium (narrow human skull)
  const craniumMesh = mk(assets.geos.cranium, vm.skinMat);
  craniumMesh.position.set(0, 0.118, -0.004);
  headPivot.add(craniumMesh);

  // Slack jaw set slightly forward
  const jawMesh = mk(assets.geos.jawBlock, vm.skinMat, false);
  jawMesh.position.set(0, 0.036, 0.022);
  jawMesh.rotation.x = 0.08;
  headPivot.add(jawMesh);

  // Painted shaded face plate (sunken eyes + dim inner iris + dark mouth + grime streaks)
  const faceMesh = mk(assets.geos.facePlate, vm.faceMat, false);
  faceMesh.position.set(0, 0.096, 0.081);
  headPivot.add(faceMesh);

  // Sculpted overhanging brow ridge
  const browMesh = mk(assets.geos.browRidge, vm.skinMat, false);
  browMesh.position.set(0, 0.146, 0.078);
  browMesh.rotation.x = 0.12;
  headPivot.add(browMesh);

  // Sculpted left & right cheekbone planes framing sunken sockets
  for (const side of [-1, 1]) {
    const cheek = mk(assets.geos.cheekPlane, vm.skinMat, false);
    cheek.position.set(side * 0.052, 0.092, 0.072);
    cheek.rotation.set(0.06, side * 0.42, side * -0.14);
    headPivot.add(cheek);
  }

  // Sculpted broken-bridge nose wedge
  const noseMesh = mk(assets.geos.noseWedge, vm.skinMat, false);
  noseMesh.position.set(0, 0.104, 0.090);
  noseMesh.rotation.x = -0.18;
  headPivot.add(noseMesh);

  // Low-profile matted hair or ragged knit beanie
  if (hasBeanie) {
    const beanie = mk(assets.geos.beanie, vm.hairMat, false);
    beanie.position.set(0, 0.194, -0.016);
    beanie.rotation.x = -0.18;
    headPivot.add(beanie);
  } else {
    const hair = mk(assets.geos.hairCap, vm.hairMat, false);
    hair.position.set(0, 0.182, -0.012);
    headPivot.add(hair);

    // Subtle hanging matted strands at back of skull
    const strands = mk(assets.geos.hairStrands, vm.hairMat, false);
    strands.position.set(0, 0.135, -0.092);
    strands.rotation.x = 0.12;
    headPivot.add(strands);
  }

  // Floor-anchored blood pool (expands on death at y = 0.006)
  const bloodPool = new THREE.Mesh(assets.geos.bloodPool, assets.bloodPoolMat);
  bloodPool.position.set(0, 0.006, 0);
  bloodPool.scale.setScalar(0.05);
  bloodPool.visible = false;
  bloodPool.renderOrder = 2;

  // Ground contact shadow disc directly beneath feet at y = 0.003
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
    bloodPool,
    contactShadow,
    variantIndex,
    armAsymL,
    armAsymR,
  };
}
