// First-person 3D Hands-On Work Rig, Over-the-Shoulder Sculpted Body Bag Carry Rig,
// Honest-Hands Body Drag, High-Detail Body-Bag Zip Sequence, Knuckle-Knock + Wait,
// and Full 4-Beat Soviet Rotary Phone Cycle for THE HOTEL.
//
// Defects #5, #6, #9, #10, #12:
// - Imports ACTUAL Hands Engine model (`buildRealisticHands`) READ-ONLY from frozen `src/fps/hands.ts`!
//   ZERO placeholder or block hands anywhere.
// - High-detail multi-part sculpted vinyl body bag showing realistic corpse contours
//   (head bulge, shoulder breadth, ribcage/hips, knees, boots), double side seams,
//   full-length metallic brass zipper track + moving pull tab, webbing carry straps,
//   and gathered cinched neck gripped tightly by our Hands Engine right hand.
// - Gun is strictly put away (force-hidden by DemoWeapons & FpsWeaponView) during every active state.
// - Organic weighted motion: breath sway, pendulum lag on shoulder bag, knuckle knock impulses,
//   and smooth phone handset grip -> lift_to_ear -> talk -> hangup_release.
// - Zero per-frame heap allocations in update().

import * as THREE from 'three';
import { buildRealisticHands, type RealisticHandsRig } from '../fps/hands';

export type HotelWorkStage = 'none' | 'weigh' | 'bag' | 'count_supplier' | 'count_profit';
export type HotelCarryKind = 'none' | 'body_bag' | 'cocaine_bag' | 'drag_body';
export type HotelPhoneBeat = 'none' | 'grip' | 'lift_to_ear' | 'talk' | 'hangup_release';

export interface HotelWorkRigState {
  workActive: boolean;
  stage: HotelWorkStage;
  progress01: number;
  scaleBalance01: number; // 0..1 (0.5 = level balance)
  actionPulse01: number; // 0..1 decaying pulse on each scrape/bag/bill beat
  rawGrams: number;
  separatedGrams: number;
  baggiesCount: number;
  carryKind: HotelCarryKind;
  bagZipProgress01: number; // >0..1 while zipping a corpse into a body bag
  phoneBeat: HotelPhoneBeat;
  phoneProgress01: number; // 0..1 within entire 4-beat phone call cycle
  knockProgress01?: number; // >0..1 during door knuckle-knock & unskippable Wait beat
  handoffProgress01?: number; // >0..1 during the fast bag/money handoff animation
  handoffMode?: 'give' | 'take'; // give: goods out, cash back | take: reach out, goods back
  walkSpeed01: number;
}

// ---------------------------------------------------------------------------
// HAND ORIENTATION FRAME (Lotty, Nov 30 playtest: "arms are totally
// backwards" — across EVERY hotel animation, knock included).
//
// The frozen Hands Engine (src/fps/hands.ts) builds each hand in a basis
// frame via its internal computeBasisQuat(forward, x): local +Z runs
// wrist->fingertips, local +X is the dorsal (back-of-hand) axis, and every
// stance pose is a QUATERNION in that frame. The work rig's poses were
// authored as camera-space eulers and written RAW onto the hand pivots,
// discarding the stance basis entirely — so every pose rendered in an
// arbitrary frame and the arms read backwards no matter how the individual
// eulers were tuned.
//
// Fix: an authored euler is now a TILT composed ON TOP of the kit's own
// stance basis (tilt ∘ base). A zero tilt renders exactly the kit's verified
// stance pose; authored tilts behave like tilts of a sane hand. The basis
// constants below replicate the kit's stance tables (hands.ts
// RIGHT_STANCE_POSES / LEFT_STANCE_POSES) — the kit itself stays untouched.
// ---------------------------------------------------------------------------
function basisQuat(
  fx: number, fy: number, fz: number,
  xx: number, xy: number, xz: number,
): THREE.Quaternion {
  const zAxis = new THREE.Vector3(fx, fy, fz).normalize();
  const xAxis = new THREE.Vector3(xx, xy, xz)
    .addScaledVector(zAxis, -new THREE.Vector3(xx, xy, xz).dot(zAxis))
    .normalize();
  const yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis).normalize();
  const basis = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
  return new THREE.Quaternion().setFromRotationMatrix(basis);
}

const HAND_BASE_QUATS = {
  right: {
    pistol: basisQuat(-0.14, 0.26, -0.95, -0.09, 0.95, 0.28),
    unarmed: basisQuat(-0.26, 0.36, -0.89, 0.14, 0.9, 0.41),
  },
  left: {
    pistol: basisQuat(0.22, 0.3, -0.92, -0.15, -0.93, -0.32),
    unarmed: basisQuat(0.26, 0.36, -0.89, -0.14, -0.9, -0.41),
  },
};

function makeVinylBumpTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#7e7e7e';
  ctx.fillRect(0, 0, 128, 128);
  // Subtle creased heavy-gauge vinyl grain & fold wrinkles
  for (let i = 0; i < 24; i++) {
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(215,215,215,0.22)' : 'rgba(35,35,35,0.26)';
    ctx.lineWidth = 2 + (i % 3);
    ctx.beginPath();
    ctx.moveTo(0, (i * 19) % 128);
    ctx.quadraticCurveTo(64, ((i * 29 + 18) % 128), 128, ((i * 13 + 31) % 128));
    ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 3);
  t.needsUpdate = true;
  return t;
}

/**
 * Builds a high-detail sculpted multi-part vinyl body bag geometry group showing
 * unmistakable human contours (head, shoulders, chest, waist, hips, knees, boots),
 * stitched side seams, full-length metallic zipper track, webbing straps, and gathered neck.
 */
export function buildDetailedBodyBagGroup(
  vinylMat: THREE.Material,
  brassMat: THREE.Material,
  strapMat: THREE.Material,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  includeGatheredNeck = false,
): { group: THREE.Group; bagShell: THREE.Mesh; neckMesh: THREE.Mesh | null; zipSlider: THREE.Mesh } {
  const group = new THREE.Group();

  // Anatomical corpse-inside-vinyl profile (Y runs from foot-end -0.82 to head-end +0.86)
  const profile: Array<[number, number]> = [
    [0.015, -0.86], // sealed foot seam
    [0.115, -0.80], // boot toe contour
    [0.105, -0.68], // ankles
    [0.132, -0.42], // calves / knees
    [0.165, -0.14], // thighs
    [0.195, 0.08],  // hips / pelvis bulge
    [0.178, 0.24],  // waist cinch
    [0.215, 0.44],  // ribcage / broad shoulders
    [0.175, 0.58],  // neck hollow
    [0.138, 0.72],  // head cranium lump
    [0.095, 0.82],  // crown
    [0.018, 0.86],  // top seam
  ];
  const bagGeo = trackGeo(
    new THREE.LatheGeometry(
      profile.map(([r, y]) => new THREE.Vector2(r, y)),
      16,
    ),
  );
  // Flatten anterior/posterior slightly like a real corpse lying/slung in heavy vinyl
  bagGeo.scale(1.06, 1.0, 0.68);
  bagGeo.computeVertexNormals();

  const bagShell = new THREE.Mesh(bagGeo, vinylMat);
  bagShell.castShadow = false;
  bagShell.receiveShadow = true;
  group.add(bagShell);

  // Full-length metallic brass zipper track along anterior ridge
  const zipTrackGeo = trackGeo(new THREE.CylinderGeometry(0.008, 0.008, 1.48, 6));
  const zipTrack = new THREE.Mesh(zipTrackGeo, brassMat);
  zipTrack.position.set(0, 0.02, 0.138);
  group.add(zipTrack);

  // Moving metallic zipper pull slider
  const sliderGeo = trackGeo(new THREE.CapsuleGeometry(0.013, 0.022, 4, 6));
  const zipSlider = new THREE.Mesh(sliderGeo, brassMat);
  zipSlider.position.set(0, 0.68, 0.152);
  group.add(zipSlider);

  // Double side reinforcement piping seams
  const sideSeamGeo = trackGeo(new THREE.CylinderGeometry(0.006, 0.006, 1.54, 5));
  for (const side of [-1, 1]) {
    const seam = new THREE.Mesh(sideSeamGeo, strapMat);
    seam.position.set(side * 0.19, 0.0, 0.0);
    group.add(seam);
  }

  // Three heavy webbing carry/cinch straps encircling chest, waist, and shins
  const strapYs = [0.36, 0.02, -0.44];
  const strapRadii = [0.21, 0.19, 0.135];
  for (let i = 0; i < strapYs.length; i++) {
    const ringGeo = trackGeo(new THREE.TorusGeometry(strapRadii[i], 0.011, 6, 16));
    ringGeo.scale(1.04, 0.70, 1.0);
    const strap = new THREE.Mesh(ringGeo, strapMat);
    strap.rotation.x = Math.PI * 0.5;
    strap.position.set(0, strapYs[i], 0);
    group.add(strap);
  }

  let neckMesh: THREE.Mesh | null = null;
  if (includeGatheredNeck) {
    // Gathered twisted trash-bag neck bunched right where the hand grips it
    const neckPts: Array<[number, number]> = [
      [0.125, 0.0],
      [0.088, 0.06],
      [0.052, 0.12],
      [0.044, 0.17],
      [0.068, 0.22],
      [0.032, 0.25],
    ];
    const neckGeo = trackGeo(
      new THREE.LatheGeometry(
        neckPts.map(([r, y]) => new THREE.Vector2(r, y)),
        12,
      ),
    );
    neckMesh = new THREE.Mesh(neckGeo, vinylMat);
    neckMesh.position.set(0, 0.76, 0);
    group.add(neckMesh);

    const cinchCollar = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.052, 0.012, 6, 12)),
      strapMat,
    );
    cinchCollar.rotation.x = Math.PI * 0.5;
    cinchCollar.position.set(0, 0.90, 0);
    group.add(cinchCollar);
  }

  return { group, bagShell, neckMesh, zipSlider };
}

export class HotelWorkRig {
  public readonly root = new THREE.Group();

  // ACTUAL Hands Engine rig (from frozen src/fps/hands.ts) — Defect #6!
  private readonly handsRig: RealisticHandsRig | null;
  private readonly handsMount = new THREE.Group();

  private readonly workGroup = new THREE.Group();
  private readonly shoulderBagGroup = new THREE.Group();
  private readonly dragPropsGroup = new THREE.Group();
  private readonly zipGroup = new THREE.Group();
  private readonly phoneGroup = new THREE.Group();

  // Workbench visual goods (seen, not menued!)
  private readonly scaleGroup = new THREE.Group();
  private readonly scaleBeamPivot = new THREE.Group();
  private readonly brickMesh: THREE.Mesh;
  private readonly powderPileMesh: THREE.Mesh;
  private readonly separatedPiles: THREE.Mesh[] = [];
  private readonly bladeMesh: THREE.Mesh;
  private readonly baggieGroup = new THREE.Group();
  private readonly baggieSlots: THREE.Group[] = [];
  private readonly cashGroup = new THREE.Group();
  private readonly supplierStackMesh: THREE.Mesh;
  private readonly profitStackMesh: THREE.Mesh;
  private readonly flyingBillMesh: THREE.Mesh;

  // Over-the-shoulder trash-bag carry (sculpted body bag OR burlap cocaine sack)
  private readonly shoulderBagSackPivot = new THREE.Group();
  private readonly shoulderBagShell: THREE.Mesh;
  private readonly shoulderBagNeck: THREE.Mesh | null;
  private readonly matBodyBagVinyl: THREE.MeshPhysicalMaterial;
  private readonly matCocaineSack: THREE.MeshPhysicalMaterial;

  // Body-bag roll & zip-up foreground visual
  private readonly zipPullMesh: THREE.Mesh;

  // Soviet bakelite rotary handset + the telephone it belongs to.
  // Lotty (Nov 29 playtest): you pick up the SAME telephone — the handset lifts
  // OFF this base and returns TO it; the base/desk never move with your arms.
  private readonly phoneHandsetGroup = new THREE.Group();
  private readonly phoneBaseGroup = new THREE.Group();

  // Hands-stance tracking: in 'unarmed' stance the frozen kit DISABLES the
  // right hand's finger curl (setTriggerFingerCurl is a no-op there), which is
  // why the phone/bag/knock right hand rendered as a flat open paddle that
  // never gripped. Grip actions switch the rig to the grip-capable 'pistol'
  // stance for their duration; the kit itself stays untouched.
  private gripStanceActive = false;

  private readonly ownedGeos: THREE.BufferGeometry[] = [];
  private readonly ownedMats: THREE.Material[] = [];
  private readonly ownedTex: THREE.Texture[] = [];

  private workBlend = 0;
  private shoulderBlend = 0;
  private dragBlend = 0;
  private zipBlend = 0;
  private phoneBlend = 0;
  private knockBlend = 0;
  private handoffBlend = 0;
  private billFlipT = 0;
  private billToSupplier = true;

  // ONE ANIMATION AT A TIME (Lotty, Nov 30): exactly one channel — and one
  // pair of hands — may be on screen. When the active channel changes, every
  // other channel's blend snaps to zero instead of crossfading, so two
  // animations never share a frame.
  private activeChannel: 'none' | 'work' | 'shoulder' | 'drag' | 'zip' | 'phone' | 'knock' | 'handoff' = 'none';

  // Fast bag/money handoff props (Lotty, Nov 30): a tied goods bundle and a
  // cash wad that pass through the player's hands during a transaction.
  private readonly handoffGroup = new THREE.Group();
  private readonly handoffBundleMesh: THREE.Mesh;
  private readonly handoffCashMesh: THREE.Mesh;

  // Reusable zero-GC pose buffers
  private readonly _lPos = new THREE.Vector3();
  private readonly _rPos = new THREE.Vector3();
  private readonly _scratchV = new THREE.Vector3();
  private readonly _lEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly _rEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly _qTilt = new THREE.Quaternion();
  private readonly _qTarget = new THREE.Quaternion();

  constructor() {
    this.root.name = 'HotelWorkRig';
    this.workGroup.visible = false;
    this.shoulderBagGroup.visible = false;
    this.dragPropsGroup.visible = false;
    this.zipGroup.visible = false;
    this.phoneGroup.visible = false;
    this.handsMount.visible = false;

    // Mount the REAL Hands Engine model (read-only import from frozen src/fps/hands.ts)!
    let rig: RealisticHandsRig | null = null;
    try {
      rig = buildRealisticHands('medium', 4);
      rig.setStance('unarmed');
      this.handsMount.add(rig.root);
    } catch {
      rig = null;
    }
    this.handsRig = rig;

    this.root.add(
      this.handsMount,
      this.workGroup,
      this.shoulderBagGroup,
      this.dragPropsGroup,
      this.zipGroup,
      this.phoneGroup,
    );

    const g = <T extends THREE.BufferGeometry>(geo: T): T => {
      this.ownedGeos.push(geo);
      return geo;
    };
    const m = <T extends THREE.Material>(mat: T): T => {
      this.ownedMats.push(mat);
      return mat;
    };

    const vinylBump = makeVinylBumpTexture();
    if (vinylBump) this.ownedTex.push(vinylBump);

    const matSkin = m(new THREE.MeshStandardMaterial({ color: 0xc9a38b, roughness: 0.72 }));
    const matDesk = m(new THREE.MeshStandardMaterial({ color: 0x452d1f, roughness: 0.76 }));
    const matSteel = m(new THREE.MeshStandardMaterial({ color: 0xbac2c8, roughness: 0.28, metalness: 0.80 }));
    const matBrass = m(new THREE.MeshStandardMaterial({ color: 0xd0a64c, roughness: 0.30, metalness: 0.82 }));
    const matRedEnamel = m(new THREE.MeshStandardMaterial({ color: 0xa41c1c, roughness: 0.42, metalness: 0.24 }));
    const matPowder = m(new THREE.MeshStandardMaterial({ color: 0xf4f2ec, roughness: 0.92 }));
    const matBaggie = m(
      new THREE.MeshPhysicalMaterial({
        color: 0xe2eef6,
        roughness: 0.14,
        metalness: 0.04,
        transparent: true,
        opacity: 0.56,
        clearcoat: 0.5,
      }),
    );
    const matBill = m(new THREE.MeshStandardMaterial({ color: 0x7a9674, roughness: 0.76 }));
    const matSupplierBand = m(new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.58 }));
    this.matBodyBagVinyl = m(
      new THREE.MeshPhysicalMaterial({
        color: 0x15171b,
        roughness: 0.34,
        metalness: 0.10,
        clearcoat: 0.38,
        clearcoatRoughness: 0.36,
        bumpMap: vinylBump,
        bumpScale: 0.012,
      }),
    );
    this.matCocaineSack = m(
      new THREE.MeshPhysicalMaterial({
        color: 0xd6cfc0,
        roughness: 0.90,
        metalness: 0.02,
        sheen: 0.65,
        sheenRoughness: 0.85,
        bumpMap: vinylBump,
        bumpScale: 0.016,
      }),
    );
    const matStrap = m(new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.82 }));
    const matCoatTarget = m(
      new THREE.MeshPhysicalMaterial({ color: 0x52463a, roughness: 0.86, sheen: 0.5 }),
    );
    const matPhoneBakelite = m(
      new THREE.MeshPhysicalMaterial({
        color: 0x17181b,
        roughness: 0.24,
        metalness: 0.18,
        clearcoat: 0.65,
      }),
    );

    // =====================================================================
    // 1. WORKBENCH FOREGROUND STAGE (SCULPTED GOODS — ZERO BLOCK PROPS)
    // =====================================================================
    this.workGroup.position.set(0, -0.28, -0.58);
    this.workGroup.rotation.set(0.24, 0, 0);

    const deskSurf = new THREE.Mesh(g(new THREE.CylinderGeometry(0.56, 0.58, 0.04, 16)), matDesk);
    deskSurf.scale.set(1.0, 1.0, 0.52);
    deskSurf.position.set(0, -0.08, 0);
    this.workGroup.add(deskSurf);

    // Stage 1: Soviet Brass Balance Scale, Sculpted Bulk Brick, Powder Pile & Separated Mounds
    const scaleBase = new THREE.Mesh(g(new THREE.CylinderGeometry(0.068, 0.078, 0.032, 14)), matRedEnamel);
    scaleBase.position.set(0.07, -0.042, -0.04);
    const scalePillar = new THREE.Mesh(g(new THREE.CylinderGeometry(0.011, 0.016, 0.135, 10)), matBrass);
    scalePillar.position.set(0.07, 0.038, -0.04);
    this.scaleBeamPivot.position.set(0.07, 0.105, -0.04);
    const scaleBeam = new THREE.Mesh(g(new THREE.CylinderGeometry(0.007, 0.007, 0.24, 8)), matBrass);
    scaleBeam.rotation.z = Math.PI * 0.5;
    const panL = new THREE.Mesh(g(new THREE.CylinderGeometry(0.048, 0.038, 0.012, 14)), matSteel);
    panL.position.set(-0.105, -0.056, 0);
    const panR = new THREE.Mesh(g(new THREE.CylinderGeometry(0.048, 0.038, 0.012, 14)), matSteel);
    panR.position.set(0.105, -0.056, 0);
    const cordGeo = g(new THREE.CylinderGeometry(0.002, 0.002, 0.056, 5));
    for (const sx of [-0.105, 0.105]) {
      const cord = new THREE.Mesh(cordGeo, matBrass);
      cord.position.set(sx, -0.028, 0);
      this.scaleBeamPivot.add(cord);
    }
    const weightCyl = new THREE.Mesh(g(new THREE.CylinderGeometry(0.018, 0.022, 0.030, 10)), matRedEnamel);
    weightCyl.position.set(0.105, -0.036, 0);
    this.powderPileMesh = new THREE.Mesh(g(new THREE.ConeGeometry(0.036, 0.028, 12)), matPowder);
    this.powderPileMesh.position.set(-0.105, -0.042, 0);
    this.scaleBeamPivot.add(scaleBeam, panL, panR, weightCyl, this.powderPileMesh);
    this.scaleGroup.add(scaleBase, scalePillar, this.scaleBeamPivot);

    // Chipped wrapped brick (rounded capsule-slab)
    const brickGeo = g(new THREE.CapsuleGeometry(0.038, 0.095, 5, 10));
    brickGeo.rotateZ(Math.PI * 0.5);
    brickGeo.scale(1.0, 0.65, 1.15);
    this.brickMesh = new THREE.Mesh(brickGeo, matPowder);
    this.brickMesh.position.set(-0.19, -0.032, 0.04);
    this.scaleGroup.add(this.brickMesh);

    const moundGeo = g(new THREE.ConeGeometry(0.028, 0.022, 10));
    for (let i = 0; i < 4; i++) {
      const mound = new THREE.Mesh(moundGeo, matPowder);
      mound.position.set(-0.16 + i * 0.075, -0.048, -0.14);
      mound.visible = false;
      this.separatedPiles.push(mound);
      this.scaleGroup.add(mound);
    }

    this.bladeMesh = new THREE.Mesh(g(new THREE.CylinderGeometry(0.026, 0.026, 0.004, 12)), matSteel);
    this.bladeMesh.scale.set(1.2, 1.0, 0.52);
    this.scaleGroup.add(this.bladeMesh);
    this.workGroup.add(this.scaleGroup);

    // Stage 2: Filled Tied Baggies lined up visibly
    const bagOuterGeo = g(new THREE.CapsuleGeometry(0.028, 0.035, 5, 10));
    bagOuterGeo.rotateX(Math.PI * 0.5);
    bagOuterGeo.scale(1.1, 0.42, 1.0);
    const bagFillGeo = g(new THREE.SphereGeometry(0.022, 10, 8));
    bagFillGeo.scale(1.1, 0.45, 0.95);
    for (let i = 0; i < 5; i++) {
      const slot = new THREE.Group();
      slot.position.set(-0.20 + i * 0.10, -0.048, -0.02);
      const bag = new THREE.Mesh(bagOuterGeo, matBaggie);
      const fill = new THREE.Mesh(bagFillGeo, matPowder);
      fill.position.set(0, -0.002, 0.006);
      slot.add(bag, fill);
      this.baggieSlots.push(slot);
      this.baggieGroup.add(slot);
    }
    this.workGroup.add(this.baggieGroup);

    // Stage 3 & 4: Counting Money — TWO PHYSICAL RUBLES STACKS (Supplier Share Left FIRST, Profit Right)
    const stackTrayGeo = g(new THREE.CylinderGeometry(0.088, 0.092, 0.008, 12));
    stackTrayGeo.scale(1.1, 1.0, 0.68);
    const supplierMat = new THREE.Mesh(stackTrayGeo, matSupplierBand);
    supplierMat.position.set(-0.17, -0.055, 0.0);
    const stackGeo = g(new THREE.CylinderGeometry(0.068, 0.068, 0.065, 8));
    stackGeo.scale(1.15, 1.0, 0.62);
    this.supplierStackMesh = new THREE.Mesh(stackGeo, matBill);
    this.supplierStackMesh.position.set(-0.17, -0.025, 0.0);
    this.profitStackMesh = new THREE.Mesh(stackGeo, matBill);
    this.profitStackMesh.position.set(0.17, -0.025, 0.0);
    const billGeo = g(new THREE.CylinderGeometry(0.062, 0.062, 0.004, 8));
    billGeo.scale(1.15, 1.0, 0.60);
    this.flyingBillMesh = new THREE.Mesh(billGeo, matBill);
    this.flyingBillMesh.visible = false;
    this.cashGroup.add(supplierMat, this.supplierStackMesh, this.profitStackMesh, this.flyingBillMesh);
    this.workGroup.add(this.cashGroup);

    // =====================================================================
    // 2. OVER-THE-SHOULDER TRASH-BAG CARRY (HIGH-DETAIL SCULPTED BODY BAG!)
    //    Hands Engine right hand grips the gathered neck over right shoulder;
    //    heavy sculpted corpse-contoured vinyl bag rides back over shoulder;
    //    gun is 100% put away!
    // =====================================================================
    this.shoulderBagGroup.position.set(0.24, -0.10, -0.34);
    this.shoulderBagSackPivot.position.set(0.02, 0.04, 0.02);

    const detailedShoulderBag = buildDetailedBodyBagGroup(
      this.matBodyBagVinyl,
      matBrass,
      matStrap,
      g,
      true,
    );
    detailedShoulderBag.group.scale.setScalar(0.56);
    // Position so the gathered neck sits directly inside the right Hands Engine grip
    // and the sculpted corpse mass drapes heavy back over the right shoulder!
    detailedShoulderBag.group.position.set(0.11, -0.14, 0.34);
    detailedShoulderBag.group.rotation.set(-1.12, 0.14, 0.24);
    this.shoulderBagShell = detailedShoulderBag.bagShell;
    this.shoulderBagNeck = detailedShoulderBag.neckMesh;
    this.shoulderBagSackPivot.add(detailedShoulderBag.group);
    this.shoulderBagGroup.add(this.shoulderBagSackPivot);

    // =====================================================================
    // 3. HONEST-HANDS BODY DRAG (DEAD WRISTS/COAT SLEEVES HELD BY HANDS ENGINE)
    // =====================================================================
    this.dragPropsGroup.position.set(0, -0.30, -0.40);
    const wristGeo = g(new THREE.CylinderGeometry(0.030, 0.033, 0.12, 10));
    const sleeveStubGeo = g(new THREE.CylinderGeometry(0.048, 0.056, 0.28, 10));
    for (const side of [-1, 1]) {
      const targetArm = new THREE.Group();
      targetArm.position.set(side * 0.16, -0.02, -0.02);
      const wrist = new THREE.Mesh(wristGeo, matSkin);
      wrist.rotation.x = Math.PI * 0.5;
      const coatSleeve = new THREE.Mesh(sleeveStubGeo, matCoatTarget);
      coatSleeve.rotation.x = Math.PI * 0.5 - 0.22;
      coatSleeve.position.set(0, -0.03, -0.17);
      targetArm.add(wrist, coatSleeve);
      this.dragPropsGroup.add(targetArm);
    }

    // =====================================================================
    // 4. BODY-BAG ROLL & ZIP-UP FOREGROUND (HIGH-DETAIL SCULPTED BODY BAG)
    // =====================================================================
    this.zipGroup.position.set(0, -0.29, -0.48);
    const zipBag = buildDetailedBodyBagGroup(this.matBodyBagVinyl, matBrass, matStrap, g, false);
    zipBag.group.scale.setScalar(0.42);
    zipBag.group.rotation.set(0, 0, Math.PI * 0.5);
    zipBag.group.position.set(0, -0.08, -0.05);
    this.zipPullMesh = zipBag.zipSlider;
    this.zipGroup.add(zipBag.group);

    // =====================================================================
    // 5. FULL 4-BEAT SOVIET BAKELITE ROTARY PHONE HANDSET (SCULPTED CURVE)
    // =====================================================================
    this.phoneGroup.position.set(0.20, -0.18, -0.34);
    // Arched sculpted bakelite handle curve
    const handleCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.015, -0.078, 0),
      new THREE.Vector3(0.016, -0.035, 0),
      new THREE.Vector3(0.018, 0.035, 0),
      new THREE.Vector3(-0.015, 0.078, 0),
    ]);
    const handsetBar = new THREE.Mesh(g(new THREE.TubeGeometry(handleCurve, 12, 0.015, 8, false)), matPhoneBakelite);
    const earCup = new THREE.Mesh(g(new THREE.CylinderGeometry(0.034, 0.038, 0.036, 12)), matPhoneBakelite);
    earCup.rotation.z = Math.PI * 0.5;
    earCup.position.set(-0.028, 0.074, 0);
    const mouthCup = new THREE.Mesh(g(new THREE.CylinderGeometry(0.034, 0.038, 0.036, 12)), matPhoneBakelite);
    mouthCup.rotation.z = Math.PI * 0.5;
    mouthCup.position.set(-0.028, -0.074, 0);
    // Spiral coiled bakelite cord
    const cordPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 18; i++) {
      const u = i / 18;
      cordPts.push(new THREE.Vector3(Math.cos(u * Math.PI * 8) * 0.010, -0.095 - u * 0.18, 0.01 + Math.sin(u * Math.PI * 8) * 0.010));
    }
    const cordCurve = new THREE.CatmullRomCurve3(cordPts);
    const cordMesh = new THREE.Mesh(g(new THREE.TubeGeometry(cordCurve, 22, 0.0045, 5, false)), matPhoneBakelite);
    this.phoneHandsetGroup.add(handsetBar, earCup, mouthCup, cordMesh);
    this.phoneGroup.add(this.phoneHandsetGroup);

    // THE TELEPHONE BASE — cradle, rotary dial body, and the desk slab it sits
    // on. Static inside phoneGroup for the entire call: the handset starts the
    // cycle SEATED on the cradle forks (its rest pose below), lifts clear of
    // them, and settles back onto them at hangup. The cradle reads EMPTY while
    // you hold the handset — one telephone, picked up, not a duplicate.
    const deskSlab = new THREE.Mesh(g(new THREE.CylinderGeometry(0.30, 0.32, 0.025, 14)), matDesk);
    deskSlab.scale.set(1.15, 1.0, 0.72);
    deskSlab.position.set(0.06, -0.335, -0.10);
    const baseBody = new THREE.Mesh(g(new THREE.CylinderGeometry(0.085, 0.105, 0.055, 12)), matPhoneBakelite);
    baseBody.scale.set(1.25, 1.0, 0.85);
    baseBody.position.set(0.06, -0.295, -0.10);
    const dialDisc = new THREE.Mesh(g(new THREE.CylinderGeometry(0.042, 0.042, 0.012, 16)), matBrass);
    dialDisc.rotation.x = Math.PI * 0.5 - 0.5;
    dialDisc.position.set(0.06, -0.272, -0.048);
    this.phoneBaseGroup.add(deskSlab, baseBody, dialDisc);
    for (const fx of [-0.028, 0.028]) {
      const fork = new THREE.Mesh(g(new THREE.CylinderGeometry(0.006, 0.008, 0.035, 6)), matPhoneBakelite);
      fork.position.set(0.06 + fx, -0.252, -0.10);
      const cup = new THREE.Mesh(g(new THREE.CylinderGeometry(0.016, 0.011, 0.010, 8)), matPhoneBakelite);
      cup.position.set(0.06 + fx, -0.232, -0.10);
      this.phoneBaseGroup.add(fork, cup);
    }
    this.phoneGroup.add(this.phoneBaseGroup);

    // =====================================================================
    // 6. FAST HANDOFF PROPS — tied goods bundle + cash wad (Lotty, Nov 30)
    // =====================================================================
    const bundleGeo = g(new THREE.CapsuleGeometry(0.030, 0.045, 5, 10));
    bundleGeo.scale(1.1, 1.0, 0.72);
    this.handoffBundleMesh = new THREE.Mesh(bundleGeo, matPowder);
    this.handoffBundleMesh.visible = false;
    const cashGeo = g(new THREE.CylinderGeometry(0.055, 0.055, 0.030, 8));
    cashGeo.scale(1.15, 1.0, 0.62);
    this.handoffCashMesh = new THREE.Mesh(cashGeo, matBill);
    this.handoffCashMesh.visible = false;
    this.handoffGroup.add(this.handoffBundleMesh, this.handoffCashMesh);
    this.handoffGroup.visible = false;
    this.root.add(this.handoffGroup);
  }

  public triggerBillFlip(toSupplier: boolean): void {
    this.billFlipT = 1.0;
    this.billToSupplier = toSupplier;
  }

  private poseHandsEngine(
    dt: number,
    elapsed: number,
    lx: number, ly: number, lz: number, lrx: number, lry: number, lrz: number,
    rx: number, ry: number, rz: number, rrx: number, rry: number, rrz: number,
    leftCurl: number,
    rightCurl: number,
    showLeft = true,
    showRight = true,
  ): void {
    const hr = this.handsRig;
    if (!hr) return;
    hr.leftHandGroup.visible = showLeft;
    hr.rightHandGroup.visible = showRight;

    this._lPos.set(lx, ly, lz);
    this._rPos.set(rx, ry, rz);
    this._lEuler.set(lrx, lry, lrz);
    this._rEuler.set(rrx, rry, rrz);

    const k = 1 - Math.exp(-18 * dt);
    hr.leftHandGroup.position.lerp(this._lPos, k);
    hr.rightHandGroup.position.lerp(this._rPos, k);

    // Orientation: authored euler = TILT over the kit's stance basis
    // (tilt ∘ base), slerped as a quaternion. Raw euler writes to the pivots
    // are what made every hotel animation's arms read backwards — the
    // pivots' native frame is the kit basis frame, not camera space.
    const baseL = this.gripStanceActive ? HAND_BASE_QUATS.left.pistol : HAND_BASE_QUATS.left.unarmed;
    const baseR = this.gripStanceActive ? HAND_BASE_QUATS.right.pistol : HAND_BASE_QUATS.right.unarmed;
    this._qTilt.setFromEuler(this._lEuler);
    this._qTarget.copy(this._qTilt).multiply(baseL);
    hr.leftHandGroup.quaternion.slerp(this._qTarget, k);
    this._qTilt.setFromEuler(this._rEuler);
    this._qTarget.copy(this._qTilt).multiply(baseR);
    hr.rightHandGroup.quaternion.slerp(this._qTarget, k);

    hr.setPickupHandPose(Math.max(0, 1 - leftCurl), leftCurl);
    hr.setTriggerFingerCurl(rightCurl);
    hr.updateSleeveWindOnly(dt, elapsed, 0.25);
  }

  public update(dt: number, elapsed: number, st: HotelWorkRigState): void {
    const k = 1 - Math.exp(-12 * dt);
    const knockP = st.knockProgress01 ?? 0;
    const showKnock = !st.workActive && st.phoneBeat === 'none' && st.bagZipProgress01 <= 0 && knockP > 0;
    const showShoulder = !st.workActive && st.phoneBeat === 'none' && st.bagZipProgress01 <= 0 && !showKnock &&
      (st.carryKind === 'body_bag' || st.carryKind === 'cocaine_bag');
    const showDrag = !st.workActive && st.phoneBeat === 'none' && st.bagZipProgress01 <= 0 && !showKnock &&
      st.carryKind === 'drag_body';
    const showZip = !st.workActive && st.phoneBeat === 'none' && st.bagZipProgress01 > 0;
    const showPhone = !st.workActive && st.phoneBeat !== 'none';
    const handoffP = st.handoffProgress01 ?? 0;
    const showHandoff =
      !st.workActive && st.phoneBeat === 'none' && st.bagZipProgress01 <= 0 && knockP <= 0 && handoffP > 0;

    // ONE ANIMATION AT A TIME (Lotty, Nov 30): resolve the single active
    // channel by priority. On a channel change every other blend SNAPS to
    // zero — no crossfade overlap, never two animations or two pairs of
    // hands on screen at once.
    const channel: typeof this.activeChannel = st.workActive
      ? 'work'
      : showPhone
        ? 'phone'
        : showKnock
          ? 'knock'
          : showHandoff
            ? 'handoff'
            : showZip
              ? 'zip'
              : showDrag
                ? 'drag'
                : showShoulder
                  ? 'shoulder'
                  : 'none';
    if (channel !== this.activeChannel) {
      this.activeChannel = channel;
      if (channel !== 'work') this.workBlend = 0;
      if (channel !== 'shoulder') this.shoulderBlend = 0;
      if (channel !== 'drag') this.dragBlend = 0;
      if (channel !== 'zip') this.zipBlend = 0;
      if (channel !== 'phone') this.phoneBlend = 0;
      if (channel !== 'knock') this.knockBlend = 0;
      if (channel !== 'handoff') this.handoffBlend = 0;
    }
    this.workBlend = THREE.MathUtils.lerp(this.workBlend, channel === 'work' ? 1 : 0, k);
    this.shoulderBlend = THREE.MathUtils.lerp(this.shoulderBlend, channel === 'shoulder' ? 1 : 0, k);
    this.dragBlend = THREE.MathUtils.lerp(this.dragBlend, channel === 'drag' ? 1 : 0, k);
    this.zipBlend = THREE.MathUtils.lerp(this.zipBlend, channel === 'zip' ? 1 : 0, k);
    this.phoneBlend = THREE.MathUtils.lerp(this.phoneBlend, channel === 'phone' ? 1 : 0, k);
    this.knockBlend = THREE.MathUtils.lerp(this.knockBlend, channel === 'knock' ? 1 : 0, k);
    this.handoffBlend = THREE.MathUtils.lerp(this.handoffBlend, channel === 'handoff' ? 1 : 0, k);
    this.billFlipT = Math.max(0, this.billFlipT - dt * 3.4);

    const anyActive =
      this.workBlend > 0.02 ||
      this.shoulderBlend > 0.02 ||
      this.dragBlend > 0.02 ||
      this.zipBlend > 0.02 ||
      this.phoneBlend > 0.02 ||
      this.knockBlend > 0.02 ||
      this.handoffBlend > 0.02;
    this.handsMount.visible = anyActive;

    // Grip actions (phone, shoulder-bag carry, knock, drag, zip, handoff)
    // need a right hand that can actually CLOSE. In 'unarmed' stance the kit
    // zeroes the right finger curl, so switch to the grip-capable 'pistol'
    // stance while any of them is on screen and back to 'unarmed' for the
    // workbench stages (whose left-hand pickup poses are calibrated against
    // the unarmed base).
    const wantGripStance = showPhone || showShoulder || showKnock || showDrag || showZip || showHandoff;
    if (this.handsRig && wantGripStance !== this.gripStanceActive) {
      this.gripStanceActive = wantGripStance;
      this.handsRig.setStance(wantGripStance ? 'pistol' : 'unarmed');
    }

    const breathe = Math.sin(elapsed * 2.0) * 0.006;

    // --- 1. WORKBENCH RIG (HANDS ENGINE + VISUAL GOODS) ---
    this.workGroup.visible = this.workBlend > 0.02;
    if (this.workGroup.visible) {
      this.workGroup.position.y = THREE.MathUtils.lerp(-0.62, -0.26, this.workBlend);
      const isWeigh = st.stage === 'weigh';
      const isBag = st.stage === 'bag';
      const isCash = st.stage === 'count_supplier' || st.stage === 'count_profit';

      this.scaleGroup.visible = isWeigh;
      this.bladeMesh.visible = isWeigh;
      this.baggieGroup.visible = isBag;
      this.cashGroup.visible = isCash;

      const pulse = st.actionPulse01;

      if (isWeigh) {
        const brickScale = THREE.MathUtils.clamp(0.45 + (st.rawGrams / 120) * 0.65, 0.35, 1.15);
        this.brickMesh.scale.set(brickScale, brickScale, brickScale);
        const visibleMounds = Math.min(4, Math.floor((st.separatedGrams + st.progress01 * 30) / 10));
        for (let i = 0; i < this.separatedPiles.length; i++) {
          this.separatedPiles[i].visible = i < visibleMounds;
        }

        const scrapeWave = Math.sin(elapsed * 6.5) * 0.042 * (0.3 + pulse * 0.9);
        this.bladeMesh.position.set(-0.07 + scrapeWave + pulse * 0.04, -0.042, 0.01 - pulse * 0.04);
        this.bladeMesh.rotation.set(0, -0.35 + scrapeWave * 2.0, 0.12);

        // Lotty (Nov 30 playtest): the cocaine mechanism works but the hand
        // ORIENTATION during it is wrong. The working (right) hand holds the
        // scraper blade — its tilt now TRACKS the blade's own rotation as it
        // sweeps (same pattern as the phone handset and the bag neck), so
        // the hand and the tool it holds can never point different ways.
        this.poseHandsEngine(
          dt, elapsed,
          -0.21, -0.20 + breathe, -0.38, -0.25, 0.22, -0.18,
          -0.02 + scrapeWave + pulse * 0.04, -0.18 + Math.abs(scrapeWave) * 0.5 + breathe, -0.40 - pulse * 0.04,
          this.bladeMesh.rotation.x - 0.28 - pulse * 0.10,
          this.bladeMesh.rotation.y + 0.03,
          this.bladeMesh.rotation.z + 0.04,
          0.65, 0.82,
        );

        const tiltRad = THREE.MathUtils.clamp((0.5 - st.scaleBalance01) * 0.55, -0.32, 0.32);
        this.scaleBeamPivot.rotation.z = THREE.MathUtils.lerp(
          this.scaleBeamPivot.rotation.z,
          tiltRad,
          1 - Math.exp(-8 * dt),
        );
        const pileScale = 0.25 + THREE.MathUtils.clamp(st.progress01, 0, 1) * 1.15;
        this.powderPileMesh.scale.setScalar(pileScale);
      } else if (isBag) {
        const showSlots = Math.max(1, Math.min(this.baggieSlots.length, Math.max(st.baggiesCount, 1) + 1));
        for (let i = 0; i < this.baggieSlots.length; i++) {
          this.baggieSlots[i].visible = i < showSlots;
        }
        const fold = Math.sin(elapsed * 5.2) * 0.026 + pulse * 0.048;
        // Lotty (Nov 30): both hands converge on the baggie ACTUALLY being
        // filled — the active slot advances along the row as baggies are
        // counted, so the hands fold the real bag, not the air at center.
        const activeSlot = this.baggieSlots[THREE.MathUtils.clamp(st.baggiesCount, 0, this.baggieSlots.length - 1)];
        const slotX = activeSlot ? activeSlot.position.x : 0;
        this.poseHandsEngine(
          dt, elapsed,
          slotX - 0.055, -0.20 + breathe, -0.38, -0.18, 0.34, -0.26 - fold,
          slotX + 0.055, -0.20 + breathe + fold * 0.4, -0.38 - pulse * 0.03, -0.18, -0.34, 0.26 + fold,
          0.78, 0.85,
        );
      } else if (isCash) {
        const toLeft = st.stage === 'count_supplier';
        const sweepX = toLeft ? -0.11 * pulse : 0.12 * pulse;
        this.poseHandsEngine(
          dt, elapsed,
          -0.08, -0.19 + breathe, -0.38, -0.20, 0.28, -0.22,
          0.08 + sweepX, -0.18 + pulse * 0.04 + breathe, -0.39, -0.18 - pulse * 0.25, -0.28 + sweepX * 1.4, 0.18,
          0.72, 0.78,
        );

        const supScaleY = st.stage === 'count_supplier' ? Math.max(0.08, st.progress01) : 1.0;
        const profScaleY = st.stage === 'count_profit' ? Math.max(0.08, st.progress01) : 0.08;
        this.supplierStackMesh.scale.set(1, supScaleY, 1);
        this.supplierStackMesh.position.y = -0.052 + supScaleY * 0.032;
        this.profitStackMesh.scale.set(1, profScaleY, 1);
        this.profitStackMesh.position.y = -0.052 + profScaleY * 0.032;

        if (this.billFlipT > 0.02) {
          const u = 1 - this.billFlipT;
          const targetX = this.billToSupplier ? -0.17 : 0.17;
          this.flyingBillMesh.visible = true;
          this.flyingBillMesh.position.set(
            THREE.MathUtils.lerp(0.0, targetX, u),
            -0.01 + Math.sin(u * Math.PI) * 0.09,
            0.04 * (1 - u),
          );
          this.flyingBillMesh.rotation.set(u * 0.9, u * 0.5, (this.billToSupplier ? 1 : -1) * Math.sin(u * Math.PI) * 0.6);
        } else {
          this.flyingBillMesh.visible = false;
        }
      }
    }

    // --- 2. OVER-THE-SHOULDER TRASH-BAG CARRY (HANDS ENGINE + SCULPTED BODY BAG) ---
    this.shoulderBagGroup.visible = this.shoulderBlend > 0.02;
    if (this.shoulderBagGroup.visible) {
      const mat = st.carryKind === 'cocaine_bag' ? this.matCocaineSack : this.matBodyBagVinyl;
      if (this.shoulderBagShell.material !== mat) {
        this.shoulderBagShell.material = mat;
        if (this.shoulderBagNeck) this.shoulderBagNeck.material = mat;
      }
      const strideFreq = 3.0 + st.walkSpeed01 * 4.2;
      const sway = Math.sin(elapsed * strideFreq) * (0.014 + st.walkSpeed01 * 0.032);
      const heavyDip = Math.abs(Math.cos(elapsed * strideFreq)) * (0.012 + st.walkSpeed01 * 0.036);
      const by = THREE.MathUtils.lerp(-0.55, -0.08 - heavyDip, this.shoulderBlend);
      this.shoulderBagGroup.position.set(0.24 + sway * 0.55, by, -0.34);
      this.shoulderBagGroup.rotation.z = -0.05 + sway * 1.4;
      // Heavy weighted pendulum lag on slung bag behind right shoulder
      this.shoulderBagSackPivot.rotation.z = sway * 1.95;
      this.shoulderBagSackPivot.rotation.x = heavyDip * 1.75;

      // Hands Engine right hand gripping the cinched neck; left hand free
      // low-left counterbalance. Lotty (Nov 29 playtest): the grab's
      // ORIENTATION/placement was wrong — a fixed guessed offset left the hand
      // floating off the neck while the bag swung. The hand now TRACKS the
      // gathered neck's real position in rig space every frame, pendulum and
      // all, with a fist rolled around the near-vertical twist of vinyl.
      let gripX = 0.24 + sway * 0.55;
      let gripY = -0.04 - heavyDip + breathe;
      let gripZ = -0.30;
      if (this.shoulderBagNeck) {
        this.shoulderBagGroup.updateMatrixWorld(true);
        this.shoulderBagNeck.getWorldPosition(this._scratchV);
        this.root.worldToLocal(this._scratchV);
        gripX = this._scratchV.x;
        gripY = this._scratchV.y;
        gripZ = this._scratchV.z;
      }
      this.poseHandsEngine(
        dt, elapsed,
        -0.26 - sway * 0.35, -0.26 - heavyDip * 0.5 + breathe, -0.34,
        -0.14, 0.22, -0.18,
        gripX, gripY, gripZ,
        0.85, -0.25, 0.35 + sway * 1.2,
        0.22, 0.98,
      );
    }

    // --- 3. HONEST-HANDS BODY DRAG (HANDS ENGINE LOCKED ON WRISTS) ---
    this.dragPropsGroup.visible = this.dragBlend > 0.02;
    if (this.dragPropsGroup.visible) {
      const pull = Math.sin(elapsed * (2.8 + st.walkSpeed01 * 4.0)) * (0.012 + st.walkSpeed01 * 0.026);
      const bob = Math.abs(Math.cos(elapsed * (2.8 + st.walkSpeed01 * 4.0))) * (0.008 + st.walkSpeed01 * 0.022);
      this.dragPropsGroup.position.set(
        pull * 0.5,
        THREE.MathUtils.lerp(-0.66, -0.28 - bob, this.dragBlend),
        -0.40 + pull * 0.4,
      );
      this.poseHandsEngine(
        dt, elapsed,
        -0.16 + pull * 0.5, -0.24 - bob, -0.34 + pull * 0.35, -0.34, 0.16, 0.14,
        0.16 + pull * 0.5, -0.24 - bob, -0.34 + pull * 0.35, -0.34, -0.16, -0.14,
        0.96, 0.96,
      );
    }

    // --- 4. BODY-BAG ROLL & ZIP SEQUENCE (HANDS ENGINE PULLING BRASS ZIPPER) ---
    this.zipGroup.visible = this.zipBlend > 0.02;
    if (this.zipGroup.visible) {
      const zt = THREE.MathUtils.clamp(st.bagZipProgress01, 0, 1);
      // Slider travels full length along the sculpted body bag
      this.zipPullMesh.position.y = THREE.MathUtils.lerp(-0.68, 0.68, zt);
      this.zipGroup.position.y = THREE.MathUtils.lerp(-0.56, -0.28, this.zipBlend);
      const handX = THREE.MathUtils.lerp(-0.24, 0.24, zt);
      const tug = Math.sin(zt * Math.PI * 8) * 0.008;
      this.poseHandsEngine(
        dt, elapsed,
        -0.22, -0.24 + breathe, -0.38, -0.28, 0.25, -0.15,
        handX, -0.20 + tug + breathe, -0.38, -0.32, -0.22, 0.25,
        0.85, 0.95,
      );
    }

    // --- 5. FULL 4-BEAT ROTARY PHONE CYCLE (HANDS ENGINE GRIPPING BAKELITE HANDSET) ---
    this.phoneGroup.visible = this.phoneBlend > 0.02;
    if (this.phoneGroup.visible) {
      const p = THREE.MathUtils.clamp(st.phoneProgress01, 0, 1);
      // Beat 1: grip (0..0.18) | Beat 2: lift_to_ear (0.18..0.38) | Beat 3: talk (0.38..0.82) | Beat 4: hangup_release (0.82..1.0)
      let lift01 = 0;
      let grip01 = 0;
      if (p < 0.18) {
        grip01 = p / 0.18;
      } else if (p < 0.38) {
        const u = (p - 0.18) / 0.20;
        grip01 = 1;
        lift01 = u * u * (3 - 2 * u);
      } else if (p < 0.82) {
        grip01 = 1;
        lift01 = 1;
      } else {
        const u = (p - 0.82) / 0.18;
        lift01 = 1 - u * u * (3 - 2 * u);
        grip01 = u > 0.72 ? 1 - (u - 0.72) / 0.28 : 1;
      }

      const talkSway = st.phoneBeat === 'talk' ? Math.sin(elapsed * 2.4) * 0.008 : 0;
      const hx = THREE.MathUtils.lerp(0.06, -0.02, lift01);
      const hy = THREE.MathUtils.lerp(-0.24, 0.12 + talkSway, lift01);
      const hz = THREE.MathUtils.lerp(-0.10, 0.08, lift01);
      this.phoneHandsetGroup.position.set(hx, hy, hz);
      this.phoneHandsetGroup.rotation.set(
        THREE.MathUtils.lerp(1.25, 0.12, lift01),
        THREE.MathUtils.lerp(0.25, -0.28, lift01),
        THREE.MathUtils.lerp(0.85, 0.18, lift01),
      );

      // Lotty (Nov 29 playtest): the hand's ORIENTATION on the handset was
      // wrong — it used its own unrelated euler lerp, so the palm never matched
      // the bar it holds. The gripping hand now TRACKS the handset's own
      // rotation with one fixed grip offset, at the cradle and at the ear alike:
      // wherever the bar points, the wrapped hand points with it.
      const hsRx = THREE.MathUtils.lerp(1.25, 0.12, lift01);
      const hsRy = THREE.MathUtils.lerp(0.25, -0.28, lift01);
      const hsRz = THREE.MathUtils.lerp(0.85, 0.18, lift01);
      const reachOff = (1 - grip01) * 0.08;
      this.poseHandsEngine(
        dt, elapsed,
        -0.28, -0.34, -0.30, -0.1, 0.1, 0,
        0.20 + hx + 0.03 + reachOff, -0.18 + hy - 0.02, -0.34 + hz + 0.03 + reachOff,
        hsRx - 1.02, hsRy + 0.14, hsRz + 0.10,
        0.15, 0.25 + grip01 * 0.72,
        false, true,
      );
    }

    // --- 6. DOOR KNUCKLE-KNOCK + UNSKIPPABLE WAIT BEAT (HANDS ENGINE FIST KNOCK) ---
    if (this.knockBlend > 0.02 && !this.workGroup.visible && !this.phoneGroup.visible && !this.zipGroup.visible) {
      // First 35% of knockProgress01 = 3 crisp knuckle raps; 35%..100% = lowered tense Wait stance
      let rapZ = 0;
      let raiseY = 0;
      if (knockP < 0.35) {
        const u = knockP / 0.35;
        const strike = Math.pow(Math.max(0, Math.sin(u * Math.PI * 3)), 2);
        rapZ = -strike * 0.11;
        raiseY = 0.14;
      } else {
        const u = Math.min(1, (knockP - 0.35) / 0.22);
        raiseY = THREE.MathUtils.lerp(0.14, 0.0, u * u * (3 - 2 * u));
      }
      // Lotty (Nov 29 playtest): the knocking ORIENTATION was wrong — the hand
      // knocked with a palm-down working pose, knuckles pointing at the floor.
      // The fist now stands upright with KNUCKLES TO THE DOOR (rotation.x rolled
      // forward ~1.3 rad) and drives INTO each rap: as rapZ punches forward the
      // fist tips further forward with it, so the strike reads as knuckles
      // meeting wood, three times, at chest height in front of the player.
      this.poseHandsEngine(
        dt, elapsed,
        -0.22, -0.24 + breathe, -0.32, -0.12, 0.18, -0.12,
        0.06, -0.10 + raiseY + breathe, -0.34 + rapZ,
        1.30 - rapZ * 1.6, -0.10, 0.08,
        0.20, 0.95,
        true, true,
      );
    }

    // --- 7. FAST BAG/MONEY HANDOFF (Lotty, Nov 30: a real handoff animation,
    // and FAST — the whole exchange plays inside ~0.8s of director time) ---
    this.handoffGroup.visible = this.handoffBlend > 0.02;
    if (this.handoffGroup.visible && this.handsRig) {
      const hr = this.handsRig;
      const p = THREE.MathUtils.clamp(handoffP, 0, 1);
      const mode = st.handoffMode ?? 'give';
      // Reach envelope: out 0..0.38, hold 0.38..0.58, return 0.58..1
      let reach = 0;
      if (p < 0.38) {
        const u = p / 0.38;
        reach = u * u * (3 - 2 * u);
      } else if (p < 0.58) {
        reach = 1;
      } else {
        const u = (p - 0.58) / 0.42;
        reach = 1 - u * u * (3 - 2 * u);
      }
      const exchanged = p >= 0.48;
      const rightCurl = mode === 'give' ? (exchanged ? 0.25 : 0.88) : exchanged ? 0.88 : 0.25;
      // 'give': after the exchange the left hand comes up holding the cash.
      const cashIn = mode === 'give' && exchanged ? Math.min(1, (p - 0.48) / 0.2) : 0;
      this.poseHandsEngine(
        dt, elapsed,
        THREE.MathUtils.lerp(-0.28, -0.13, cashIn),
        THREE.MathUtils.lerp(-0.36, -0.19, cashIn) + breathe,
        THREE.MathUtils.lerp(-0.28, -0.44, cashIn),
        -0.15 - cashIn * 0.1, 0.15, -0.1,
        THREE.MathUtils.lerp(0.26, 0.10, reach),
        THREE.MathUtils.lerp(-0.34, -0.15, reach) + breathe,
        THREE.MathUtils.lerp(-0.28, -0.55, reach),
        -0.10 - 0.55 * reach, 0.08, 0.12,
        mode === 'give' ? 0.25 + cashIn * 0.6 : 0.25,
        rightCurl,
      );
      // Props ride the posed hands (hand pivot positions are rig-space;
      // handsMount sits at identity inside the rig root).
      this.handoffBundleMesh.visible = (mode === 'give' ? !exchanged : exchanged) && reach > 0.25;
      if (this.handoffBundleMesh.visible) {
        this.handoffBundleMesh.position.set(
          hr.rightHandGroup.position.x,
          hr.rightHandGroup.position.y - 0.03,
          hr.rightHandGroup.position.z - 0.06,
        );
      }
      this.handoffCashMesh.visible = mode === 'give' && exchanged;
      if (this.handoffCashMesh.visible) {
        this.handoffCashMesh.position.set(
          hr.leftHandGroup.position.x,
          hr.leftHandGroup.position.y - 0.01,
          hr.leftHandGroup.position.z - 0.05,
        );
      }
    } else {
      this.handoffBundleMesh.visible = false;
      this.handoffCashMesh.visible = false;
    }
  }

  public dispose(): void {
    this.handsRig?.dispose();
    this.root.parent?.remove(this.root);
    for (const g of this.ownedGeos) g.dispose();
    for (const m of this.ownedMats) m.dispose();
    for (const t of this.ownedTex) t.dispose();
    this.root.clear();
  }
}
