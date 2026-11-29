// Standalone 2D XZ spatial collision world (OBBs, circles, and LOS checks)
// decoupled from the city mapData module so the room demo never imports or
// initializes island roads, buildings, districts, or terrain.

export interface ColliderBox {
  cx: number;
  cz: number;
  hx: number;
  hz: number;
  cos: number;
  sin: number;
  radius: number;
}

export interface ColliderBox3D extends ColliderBox {
  cy: number;
  hy: number;
  minY: number;
  maxY: number;
  blocksLos: boolean;
}

export interface LowCircleLedge {
  cx: number;
  cz: number;
  r: number;
  height: number;
}

export interface LowBoxLedge {
  cx: number;
  cz: number;
  hx: number;
  hz: number;
  cos: number;
  sin: number;
  radius: number;
  height: number;
}

export interface WallFaceCandidate {
  boxId: string;
  faceId: string;
  normalX: number;
  normalZ: number;
  distance: number;
  faceLength: number;
  boxTop: number;
  boxBot: number;
  contactX: number;
  contactZ: number;
  climbable: boolean;
}

export class CollisionWorld {
  public readonly boxes: ColliderBox[] = [];
  public readonly boxes3D: ColliderBox3D[] = [];
  public readonly circles: { cx: number; cz: number; r: number }[] = [];
  public readonly lowCircleLedges: LowCircleLedge[] = [];
  public readonly lowBoxLedges: LowBoxLedge[] = [];

  addBox(cx: number, cz: number, w: number, d: number, rotY = 0) {
    const hx = w * 0.5;
    const hz = d * 0.5;
    this.boxes.push({
      cx,
      cz,
      hx,
      hz,
      cos: Math.cos(rotY),
      sin: Math.sin(rotY),
      radius: Math.hypot(hx, hz),
    });
  }

  addBox3D(
    cx: number,
    cy: number,
    cz: number,
    w: number,
    h: number,
    d: number,
    rotY = 0,
    blocksLos = true,
  ) {
    const hx = w * 0.5;
    const hy = h * 0.5;
    const hz = d * 0.5;
    this.boxes3D.push({
      cx,
      cy,
      cz,
      hx,
      hy,
      hz,
      minY: cy - hy,
      maxY: cy + hy,
      cos: Math.cos(rotY),
      sin: Math.sin(rotY),
      radius: Math.hypot(hx, hz),
      blocksLos,
    });
  }

  addCircle(cx: number, cz: number, r: number) {
    this.circles.push({ cx, cz, r });
  }

  addLowCircleLedge(cx: number, cz: number, r: number, height: number) {
    this.lowCircleLedges.push({ cx, cz, r, height });
  }

  addLowBoxLedge(cx: number, cz: number, w: number, d: number, rotY = 0, height = 0.42) {
    const hx = w * 0.5;
    const hz = d * 0.5;
    this.lowBoxLedges.push({
      cx,
      cz,
      hx,
      hz,
      cos: Math.cos(rotY),
      sin: Math.sin(rotY),
      radius: Math.hypot(hx, hz),
      height,
    });
  }

  sampleLedgeHeight(x: number, z: number): { height: number; nx: number; nz: number } {
    let maxH = 0;
    let outNx = 0;
    let outNz = 0;

    for (let i = 0; i < this.lowCircleLedges.length; i++) {
      const lc = this.lowCircleLedges[i];
      const dx = x - lc.cx;
      const dz = z - lc.cz;
      const d2 = dx * dx + dz * dz;
      const rampOuter = lc.r + 0.65;
      if (d2 < rampOuter * rampOuter) {
        const d = Math.sqrt(d2);
        const t = d <= lc.r ? 1.0 : Math.max(0, 1.0 - (d - lc.r) / 0.65);
        const h = lc.height * t;
        if (h > maxH) {
          maxH = h;
          if (d > 1e-4) {
            outNx = dx / d;
            outNz = dz / d;
          }
        }
      }
    }

    for (let i = 0; i < this.lowBoxLedges.length; i++) {
      const lb = this.lowBoxLedges[i];
      const dx = x - lb.cx;
      const dz = z - lb.cz;
      const maxR = lb.radius + 0.75;
      if (dx * dx + dz * dz > maxR * maxR) continue;
      const lx = dx * lb.cos - dz * lb.sin;
      const lz = dx * lb.sin + dz * lb.cos;
      const ox = Math.abs(lx) - lb.hx;
      const oz = Math.abs(lz) - lb.hz;
      const outsideDist = Math.max(ox, oz);
      if (outsideDist < 0.65) {
        const t = outsideDist <= 0 ? 1.0 : Math.max(0, 1.0 - outsideDist / 0.65);
        const h = lb.height * t;
        if (h > maxH) {
          maxH = h;
          let lnx = 0;
          let lnz = 0;
          if (ox > oz) lnx = lx >= 0 ? 1 : -1;
          else lnz = lz >= 0 ? 1 : -1;
          outNx = lnx * lb.cos + lnz * lb.sin;
          outNz = -lnx * lb.sin + lnz * lb.cos;
        }
      }
    }

    return { height: maxH, nx: outNx, nz: outNz };
  }

  resolveCircle(
    x: number,
    z: number,
    radius: number,
  ): { x: number; z: number; hit: boolean; nx: number; nz: number } {
    let px = x;
    let pz = z;
    let hit = false;
    let outNx = 0;
    let outNz = 0;

    for (let i = 0; i < this.circles.length; i++) {
      const c = this.circles[i];
      const dx = px - c.cx;
      const dz = pz - c.cz;
      const minD = c.r + radius;
      const d2 = dx * dx + dz * dz;
      if (d2 < minD * minD) {
        const d = Math.sqrt(d2);
        const nx = d > 1e-5 ? dx / d : 1;
        const nz = d > 1e-5 ? dz / d : 0;
        const pen = minD - d;
        px += nx * pen;
        pz += nz * pen;
        outNx = nx;
        outNz = nz;
        hit = true;
      }
    }

    for (let i = 0; i < this.boxes.length; i++) {
      const b = this.boxes[i];
      const dx = px - b.cx;
      const dz = pz - b.cz;
      const maxR = b.radius + radius;
      if (dx * dx + dz * dz > maxR * maxR) continue;

      const lx = dx * b.cos - dz * b.sin;
      const lz = dx * b.sin + dz * b.cos;

      const clampedX = Math.max(-b.hx, Math.min(b.hx, lx));
      const clampedZ = Math.max(-b.hz, Math.min(b.hz, lz));

      const diffX = lx - clampedX;
      const diffZ = lz - clampedZ;
      const dist2 = diffX * diffX + diffZ * diffZ;

      if (dist2 < radius * radius) {
        let localNx = 0;
        let localNz = 0;
        let pen = 0;

        if (dist2 > 1e-6) {
          const dist = Math.sqrt(dist2);
          localNx = diffX / dist;
          localNz = diffZ / dist;
          pen = radius - dist;
        } else {
          const penX = b.hx - Math.abs(lx);
          const penZ = b.hz - Math.abs(lz);
          if (penX < penZ) {
            localNx = lx >= 0 ? 1 : -1;
            pen = penX + radius;
          } else {
            localNz = lz >= 0 ? 1 : -1;
            pen = penZ + radius;
          }
        }

        const wNx = localNx * b.cos + localNz * b.sin;
        const wNz = -localNx * b.sin + localNz * b.cos;

        px += wNx * pen;
        pz += wNz * pen;
        outNx = wNx;
        outNz = wNz;
        hit = true;
      }
    }

    return { x: px, z: pz, hit, nx: outNx, nz: outNz };
  }

  queryWallCandidate(
    x: number,
    z: number,
    radius: number,
    maxReach: number,
  ): WallFaceCandidate | null {
    const maxDetect = radius + maxReach;
    let best: WallFaceCandidate | null = null;
    let bestDist = Infinity;

    for (let i = 0; i < this.boxes.length; i++) {
      const b = this.boxes[i];
      const dx = x - b.cx;
      const dz = z - b.cz;
      const maxR = b.radius + maxDetect;
      if (dx * dx + dz * dz > maxR * maxR) continue;

      const lx = dx * b.cos - dz * b.sin;
      const lz = dx * b.sin + dz * b.cos;

      const clampedX = Math.max(-b.hx, Math.min(b.hx, lx));
      const clampedZ = Math.max(-b.hz, Math.min(b.hz, lz));
      const diffX = lx - clampedX;
      const diffZ = lz - clampedZ;
      const dist = Math.hypot(diffX, diffZ);
      if (dist > maxDetect || dist >= bestDist) continue;

      let lnx = 0;
      let lnz = 0;
      if (dist > 1e-5) {
        lnx = diffX / dist;
        lnz = diffZ / dist;
      } else {
        const penX = b.hx - Math.abs(lx);
        const penZ = b.hz - Math.abs(lz);
        if (penX < penZ) lnx = lx >= 0 ? 1 : -1;
        else lnz = lz >= 0 ? 1 : -1;
      }

      const isXFace = Math.abs(lnx) >= Math.abs(lnz);
      const snapLnx = isXFace ? (lnx >= 0 ? 1 : -1) : 0;
      const snapLnz = isXFace ? 0 : lnz >= 0 ? 1 : -1;
      const faceLength = isXFace ? b.hz * 2 : b.hx * 2;
      const faceDepth = isXFace ? b.hx * 2 : b.hz * 2;
      if (faceLength < 3.0 || faceDepth < 2.2) continue;

      const fnx = snapLnx * b.cos + snapLnz * b.sin;
      const fnz = -snapLnx * b.sin + snapLnz * b.cos;
      const localContactX = isXFace ? snapLnx * b.hx : clampedX;
      const localContactZ = isXFace ? clampedZ : snapLnz * b.hz;
      const boxId = `box#${i}`;
      best = {
        boxId,
        faceId: `${boxId}:${isXFace ? (snapLnx > 0 ? 'px' : 'nx') : snapLnz > 0 ? 'pz' : 'nz'}`,
        normalX: fnx,
        normalZ: fnz,
        distance: dist,
        faceLength,
        boxTop: Number.POSITIVE_INFINITY,
        boxBot: Number.NEGATIVE_INFINITY,
        contactX: b.cx + localContactX * b.cos + localContactZ * b.sin,
        contactZ: b.cz - localContactX * b.sin + localContactZ * b.cos,
        climbable: false,
      };
      bestDist = dist;
    }

    return best;
  }

  hasLineOfSight(x0: number, z0: number, x1: number, z1: number): boolean {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len2 = dx * dx + dz * dz;
    if (len2 < 1e-4) return true;

    for (let i = 0; i < this.circles.length; i++) {
      const c = this.circles[i];
      const fx = x0 - c.cx;
      const fz = z0 - c.cz;
      const t = Math.max(0, Math.min(1, -(fx * dx + fz * dz) / len2));
      const px = fx + dx * t;
      const pz = fz + dz * t;
      if (px * px + pz * pz < c.r * c.r * 0.92) return false;
    }

    for (let i = 0; i < this.boxes.length; i++) {
      const b = this.boxes[i];
      const midX = (x0 + x1) * 0.5 - b.cx;
      const midZ = (z0 + z1) * 0.5 - b.cz;
      const halfSeg = Math.sqrt(len2) * 0.5 + b.radius;
      if (midX * midX + midZ * midZ > halfSeg * halfSeg) continue;

      const lx0 = (x0 - b.cx) * b.cos - (z0 - b.cz) * b.sin;
      const lz0 = (x0 - b.cx) * b.sin + (z0 - b.cz) * b.cos;
      const lx1 = (x1 - b.cx) * b.cos - (z1 - b.cz) * b.sin;
      const lz1 = (x1 - b.cx) * b.sin + (z1 - b.cz) * b.cos;
      const ldx = lx1 - lx0;
      const ldz = lz1 - lz0;

      let tMin = 0;
      let tMax = 1;
      const hx = b.hx * 0.96;
      const hz = b.hz * 0.96;

      if (Math.abs(ldx) < 1e-6) {
        if (lx0 < -hx || lx0 > hx) continue;
      } else {
        const inv = 1 / ldx;
        let t1 = (-hx - lx0) * inv;
        let t2 = (hx - lx0) * inv;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        tMin = Math.max(tMin, t1);
        tMax = Math.min(tMax, t2);
        if (tMin > tMax) continue;
      }

      if (Math.abs(ldz) < 1e-6) {
        if (lz0 < -hz || lz0 > hz) continue;
      } else {
        const inv = 1 / ldz;
        let t1 = (-hz - lz0) * inv;
        let t2 = (hz - lz0) * inv;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        tMin = Math.max(tMin, t1);
        tMax = Math.min(tMax, t2);
        if (tMin > tMax) continue;
      }

      if (tMax > 0.02 && tMin < 0.98) return false;
    }

    return true;
  }

  resolveCircleAtY(
    x: number,
    y: number,
    z: number,
    radius: number,
    height = 1.72,
  ): { x: number; z: number; hit: boolean; nx: number; nz: number } {
    const base = this.resolveCircle(x, z, radius);
    if (this.boxes3D.length === 0) return base;

    let px = base.x;
    let pz = base.z;
    let hit = base.hit;
    let outNx = base.nx;
    let outNz = base.nz;

    const footMinY = y + 0.22;
    const headMaxY = y + height - 0.1;

    for (let i = 0; i < this.boxes3D.length; i++) {
      const b = this.boxes3D[i];
      if (headMaxY <= b.minY || footMinY >= b.maxY) continue;

      const dx = px - b.cx;
      const dz = pz - b.cz;
      const maxR = b.radius + radius;
      if (dx * dx + dz * dz > maxR * maxR) continue;

      const lx = dx * b.cos - dz * b.sin;
      const lz = dx * b.sin + dz * b.cos;

      const clampedX = Math.max(-b.hx, Math.min(b.hx, lx));
      const clampedZ = Math.max(-b.hz, Math.min(b.hz, lz));
      const diffX = lx - clampedX;
      const diffZ = lz - clampedZ;
      const dist2 = diffX * diffX + diffZ * diffZ;

      if (dist2 < radius * radius) {
        let localNx = 0;
        let localNz = 0;
        let pen = 0;

        if (dist2 > 1e-6) {
          const dist = Math.sqrt(dist2);
          localNx = diffX / dist;
          localNz = diffZ / dist;
          pen = radius - dist;
        } else {
          const penX = b.hx - Math.abs(lx);
          const penZ = b.hz - Math.abs(lz);
          if (penX < penZ) {
            localNx = lx >= 0 ? 1 : -1;
            pen = penX + radius;
          } else {
            localNz = lz >= 0 ? 1 : -1;
            pen = penZ + radius;
          }
        }

        const wNx = localNx * b.cos + localNz * b.sin;
        const wNz = -localNx * b.sin + localNz * b.cos;
        px += wNx * pen;
        pz += wNz * pen;
        outNx = wNx;
        outNz = wNz;
        hit = true;
      }
    }

    return { x: px, z: pz, hit, nx: outNx, nz: outNz };
  }

  /**
   * Exact 3D segment raycast against all solid LOS-blocking obstacles (boxes3D, 2D boxes, circles).
   * Zero wall shrink and physical-distance endpoint margin (0.025m) so thin interior hotel walls,
   * floor slabs, and ceilings strictly block sightlines, gunfire, and sniper beams.
   */
  raycast3D(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    out?: { hit: boolean; t: number; dist: number; x: number; y: number; z: number },
  ): { hit: boolean; t: number; dist: number; x: number; y: number; z: number } {
    const res = out ?? { hit: false, t: 1, dist: 0, x: x1, y: y1, z: z1 };
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dz = z1 - z0;
    const segLen = Math.hypot(dx, dy, dz);
    res.hit = false;
    res.t = 1;
    res.dist = segLen;
    res.x = x1;
    res.y = y1;
    res.z = z1;
    if (segLen < 1e-4) return res;

    // Small physical endpoint clearance (2.5 cm) instead of percentage of segment length
    const epsT = Math.min(0.08, 0.025 / segLen);
    const tMinAllow = epsT;
    const tMaxAllow = 1 - epsT;
    let bestT = 2;

    const lenXZ2 = dx * dx + dz * dz;
    if (lenXZ2 > 1e-6) {
      for (let i = 0; i < this.circles.length; i++) {
        const c = this.circles[i];
        const fx = x0 - c.cx;
        const fz = z0 - c.cz;
        const bCoef = 2 * (fx * dx + fz * dz);
        const cCoef = fx * fx + fz * fz - c.r * c.r;
        const disc = bCoef * bCoef - 4 * lenXZ2 * cCoef;
        if (disc < 0) continue;
        const sqrtD = Math.sqrt(disc);
        const tEnter = (-bCoef - sqrtD) / (2 * lenXZ2);
        const tExit = (-bCoef + sqrtD) / (2 * lenXZ2);
        if (tExit > tMinAllow && tEnter < tMaxAllow) {
          const hitT = Math.max(0, tEnter);
          if (hitT < bestT) bestT = hitT;
        }
      }

      const halfSegXZ = Math.sqrt(lenXZ2) * 0.5;
      const midXZx = (x0 + x1) * 0.5;
      const midXZz = (z0 + z1) * 0.5;
      for (let i = 0; i < this.boxes.length; i++) {
        const b = this.boxes[i];
        const mdx = midXZx - b.cx;
        const mdz = midXZz - b.cz;
        const reach = halfSegXZ + b.radius;
        if (mdx * mdx + mdz * mdz > reach * reach) continue;

        const lx0 = (x0 - b.cx) * b.cos - (z0 - b.cz) * b.sin;
        const lz0 = (x0 - b.cx) * b.sin + (z0 - b.cz) * b.cos;
        const lx1 = (x1 - b.cx) * b.cos - (z1 - b.cz) * b.sin;
        const lz1 = (x1 - b.cx) * b.sin + (z1 - b.cz) * b.cos;
        const ldx = lx1 - lx0;
        const ldz = lz1 - lz0;

        let tMin = 0;
        let tMax = 1;
        const hx = b.hx;
        const hz = b.hz;

        if (Math.abs(ldx) < 1e-6) {
          if (lx0 < -hx || lx0 > hx) continue;
        } else {
          const inv = 1 / ldx;
          let t1 = (-hx - lx0) * inv;
          let t2 = (hx - lx0) * inv;
          if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
          tMin = Math.max(tMin, t1);
          tMax = Math.min(tMax, t2);
          if (tMin > tMax) continue;
        }

        if (Math.abs(ldz) < 1e-6) {
          if (lz0 < -hz || lz0 > hz) continue;
        } else {
          const inv = 1 / ldz;
          let t1 = (-hz - lz0) * inv;
          let t2 = (hz - lz0) * inv;
          if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
          tMin = Math.max(tMin, t1);
          tMax = Math.min(tMax, t2);
          if (tMin > tMax) continue;
        }

        if (tMax > tMinAllow && tMin < tMaxAllow) {
          const hitT = Math.max(0, tMin);
          if (hitT < bestT) bestT = hitT;
        }
      }
    }

    if (this.boxes3D.length > 0) {
      const halfSeg = segLen * 0.5;
      const midX = (x0 + x1) * 0.5;
      const midY = (y0 + y1) * 0.5;
      const midZ = (z0 + z1) * 0.5;

      for (let i = 0; i < this.boxes3D.length; i++) {
        const b = this.boxes3D[i];
        if (!b.blocksLos) continue;
        const bdx = midX - b.cx;
        const bdy = midY - b.cy;
        const bdz = midZ - b.cz;
        const reach = halfSeg + Math.hypot(b.radius, b.hy);
        if (bdx * bdx + bdy * bdy + bdz * bdz > reach * reach) continue;

        const lx0 = (x0 - b.cx) * b.cos - (z0 - b.cz) * b.sin;
        const lz0 = (x0 - b.cx) * b.sin + (z0 - b.cz) * b.cos;
        const lx1 = (x1 - b.cx) * b.cos - (z1 - b.cz) * b.sin;
        const lz1 = (x1 - b.cx) * b.sin + (z1 - b.cz) * b.cos;

        const ldx = lx1 - lx0;
        const ldz = lz1 - lz0;
        const ly0 = y0 - b.cy;

        let tMin = 0;
        let tMax = 1;
        // Exact bounds (+1mm seam seal) — never shrink walls or slabs!
        const hx = b.hx + 0.001;
        const hy = b.hy + 0.001;
        const hz = b.hz + 0.001;

        if (Math.abs(ldx) < 1e-6) {
          if (lx0 < -hx || lx0 > hx) continue;
        } else {
          const inv = 1 / ldx;
          let t1 = (-hx - lx0) * inv;
          let t2 = (hx - lx0) * inv;
          if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
          tMin = Math.max(tMin, t1);
          tMax = Math.min(tMax, t2);
          if (tMin > tMax) continue;
        }

        if (Math.abs(dy) < 1e-6) {
          if (ly0 < -hy || ly0 > hy) continue;
        } else {
          const inv = 1 / dy;
          let t1 = (-hy - ly0) * inv;
          let t2 = (hy - ly0) * inv;
          if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
          tMin = Math.max(tMin, t1);
          tMax = Math.min(tMax, t2);
          if (tMin > tMax) continue;
        }

        if (Math.abs(ldz) < 1e-6) {
          if (lz0 < -hz || lz0 > hz) continue;
        } else {
          const inv = 1 / ldz;
          let t1 = (-hz - lz0) * inv;
          let t2 = (hz - lz0) * inv;
          if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
          tMin = Math.max(tMin, t1);
          tMax = Math.min(tMax, t2);
          if (tMin > tMax) continue;
        }

        if (tMax > tMinAllow && tMin < tMaxAllow) {
          const hitT = Math.max(0, tMin);
          if (hitT < bestT) bestT = hitT;
        }
      }
    }

    if (bestT <= 1) {
      res.hit = true;
      res.t = bestT;
      res.dist = bestT * segLen;
      res.x = x0 + dx * bestT;
      res.y = y0 + dy * bestT;
      res.z = z0 + dz * bestT;
    }
    return res;
  }

  hasLineOfSight3D(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
  ): boolean {
    return !this.raycast3D(x0, y0, z0, x1, y1, z1, this._losScratch).hit;
  }

  private readonly _losScratch = { hit: false, t: 1, dist: 0, x: 0, y: 0, z: 0 };
}
