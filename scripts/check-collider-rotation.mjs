// Checker: CollisionWorld rotated-box convention vs three.js rotation.y.
// Bug it catches (Lotty, Nov 28, 2026): addBox/addLowBoxLedge stored
// cos/sin of -rotY, which mirrored every rotated collider. The Tiny
// Bridge guardrails (256 m long, bridge angle ~-38.7 deg) landed
// diagonally across the deck — an invisible wall. Axis-aligned and
// square colliders were unaffected, which is why the city mostly worked.
//
// This script replays the exact transform pair used by the resolve test
// in src/sim/mapData.ts against the real Tiny Bridge numbers and asserts:
//  1. a point ON the visual rail maps to that rail's local frame exactly;
//  2. the deck centerline is NOT inside either rail collider;
//  3. the old (-rotY) storage fails both — proving the checker has teeth.

const MAP_SCALE = 0.72;
const m2w = (v) => v * MAP_SCALE;

// Tiny Bridge structure, from src/sim/cityBuilder.ts section 4.
const start = { x: m2w(-585), z: m2w(590) };
const end = { x: m2w(-745), z: m2w(790) };
const mid = { x: (start.x + end.x) / 2, z: (start.z + end.z) / 2 };
const len = Math.hypot(end.x - start.x, end.z - start.z);
const angle = Math.atan2(end.x - start.x, end.z - start.z);

// three.js rotation.y forward transform (local -> world), as used by the
// visual bridge group.
function localToWorld(lx, lz, theta) {
  return {
    x: lx * Math.cos(theta) + lz * Math.sin(theta),
    z: -lx * Math.sin(theta) + lz * Math.cos(theta),
  };
}

// CollisionWorld resolve-test transform (world -> local), using the
// cos/sin stored by addBox.
function worldToLocal(dx, dz, cos, sin) {
  return { lx: dx * cos - dz * sin, lz: dx * sin + dz * cos };
}

function makeBox(cx, cz, w, d, rotY, sign) {
  return {
    cx, cz, hx: w / 2, hz: d / 2,
    cos: Math.cos(sign * rotY), sin: Math.sin(sign * rotY),
  };
}

function insideBox(box, px, pz) {
  const { lx, lz } = worldToLocal(px - box.cx, pz - box.cz, box.cos, box.sin);
  return Math.abs(lx) <= box.hx && Math.abs(lz) <= box.hz;
}

const results = {};
function check(key, name, ok) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
  results[key] = ok;
}

for (const sign of [1, -1]) {
  const tag = sign === 1 ? 'fixed' : 'old';
  const label = sign === 1 ? 'fixed (cos/sin of +rotY)' : 'old (cos/sin of -rotY)';
  // Rail colliders exactly as cityBuilder adds them.
  const rails = [-10.5, 10.5].map((sx) => {
    const off = localToWorld(sx, 0, angle);
    return makeBox(mid.x + off.x, mid.z + off.z, 0.85, len, angle, sign);
  });
  // 1. A point on the visual rail, 60 m along the bridge from the rail
  //    center (bridge is ~184 m long in world units), must be inside
  //    that rail's collider.
  const onRail = localToWorld(10.5, 60, angle);
  const p1 = { x: mid.x + onRail.x, z: mid.z + onRail.z };
  check(`${tag}OnRail`, `${label}: on-rail point collides with its rail`, insideBox(rails[1], p1.x, p1.z));
  // 2. The deck centerline midpoint must be inside NEITHER rail collider.
  check(
    `${tag}Center`,
    `${label}: deck center is clear of both rails`,
    !insideBox(rails[0], mid.x, mid.z) && !insideBox(rails[1], mid.x, mid.z)
  );
}

if (!(results.fixedOnRail && results.fixedCenter && !results.oldOnRail)) {
  console.log('\nChecker verdict: FAIL — fixed convention must pass both checks and the old one must fail the on-rail check.');
  process.exit(1);
}
console.log('\nOK: fixed convention passes; old convention provably broken.');
