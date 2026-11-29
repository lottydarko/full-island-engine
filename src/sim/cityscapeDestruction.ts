// THE CITYSCAPE — Bomb Attack Events, Physical Destruction & Debris Field,
// Destructible Facade Ledges, and Progressive Construction Crew Cleanup (Items 26 & 30).
// - Attack lifecycle: idle -> planting (crew/beeping case, defusable) -> detonated
//   (crater + flying/settled street debris obstacles + destroys adjacent facade ledges)
//   -> crew_arriving -> cordoned -> repairing_stage_1 -> repairing_stage_2 -> restored.
// - Safe Zone law: from the moment construction starts at a site, no new attack targets
//   that district for at least 30 minutes (1800 seconds).

import * as THREE from 'three';
import type { CourseBox } from '../lab/courseData';
import { arenaAudio } from './arenaAudio';
import type { CollisionWorld } from './collisionWorld';
import { subtitleBus } from './subtitles';

export type BombSitePhase =
  | 'idle'
  | 'planting'
  | 'detonated'
  | 'crew_arriving'
  | 'cordoned'
  | 'repairing_stage_1'
  | 'repairing_stage_2';

export interface DestructibleLedgeRef {
  box: CourseBox;
  mesh: THREE.Object3D | null;
  origHalfExtents: THREE.Vector3;
}

export interface BombAttackSite {
  id: string;
  districtLabel: string;
  enDistrictLabel: string;
  x: number;
  z: number;
  phase: BombSitePhase;
  phaseTimer: number;
  safeUntilElapsed: number; // >= workStartElapsed + 1800s (30 min Safe Zone)
  ledgeRefs: DestructibleLedgeRef[];
  craterMesh: THREE.Mesh;
  briefcaseMesh: THREE.Group;
  cordonGroup: THREE.Group;
  scaffoldGroup: THREE.Group;
  debrisChunks: Array<{
    mesh: THREE.Mesh;
    vx: number;
    vy: number;
    vz: number;
    rx: number;
    rz: number;
    settled: boolean;
    stageRequired: 1 | 2; // cleared during stage 1 vs stage 2
  }>;
  explosionParticles: Array<{
    mesh: THREE.Mesh;
    vx: number;
    vy: number;
    vz: number;
    life: number;
    maxLife: number;
    active: boolean;
  }>;
}

export interface DestructionUpdateCtx {
  dt: number;
  elapsed: number;
  playerPos: THREE.Vector3;
  onBlastShockwave?: (bx: number, by: number, bz: number, killR: number, heavyR: number) => void;
  onBombDefused?: (siteId: string) => void;
  onSiteStageBanner?: (msg: string) => void;
}

const SAFE_ZONE_SEC = 1800; // 30 minutes minimum Safe Zone once crew begins work

export class CityscapeDestructionSystem {
  readonly root = new THREE.Group();
  readonly sites: BombAttackSite[] = [];
  private disposables: Array<{ dispose: () => void }> = [];
  private collisionWorld: CollisionWorld;

  constructor(collisionWorld: CollisionWorld) {
    this.collisionWorld = collisionWorld;
    this.root.name = 'CityscapeDestruction';
  }

  registerSite(
    id: string,
    districtLabel: string,
    enDistrictLabel: string,
    x: number,
    z: number,
    ledgeRefs: DestructibleLedgeRef[],
  ): void {
    const craterGeo = new THREE.CircleGeometry(4.4, 20);
    craterGeo.rotateX(-Math.PI * 0.5);
    const craterMat = new THREE.MeshStandardMaterial({
      color: 0x0b0c0f,
      roughness: 0.96,
      metalness: 0.05,
    });
    const craterMesh = new THREE.Mesh(craterGeo, craterMat);
    craterMesh.position.set(x, 0.025, z);
    craterMesh.visible = false;
    this.root.add(craterMesh);
    this.disposables.push(craterGeo, craterMat);

    // Planting briefcase + blinking LED
    const briefcaseGroup = new THREE.Group();
    briefcaseGroup.position.set(x, 0.14, z);
    const caseGeo = new THREE.BoxGeometry(0.46, 0.30, 0.16);
    const caseMat = new THREE.MeshStandardMaterial({ color: 0x1a1d24, roughness: 0.5, metalness: 0.4 });
    const ledGeo = new THREE.BoxGeometry(0.08, 0.04, 0.04);
    const ledMat = new THREE.MeshStandardMaterial({
      color: 0xff2222,
      emissive: new THREE.Color(0xff1e1e),
      emissiveIntensity: 3.5,
    });
    const caseMesh = new THREE.Mesh(caseGeo, caseMat);
    const ledMesh = new THREE.Mesh(ledGeo, ledMat);
    ledMesh.position.set(0, 0.16, 0);
    briefcaseGroup.add(caseMesh, ledMesh);
    briefcaseGroup.visible = false;
    this.root.add(briefcaseGroup);
    this.disposables.push(caseGeo, caseMat, ledGeo, ledMat);

    // Cordon group (orange cones & hazard tape rails)
    const cordonGroup = new THREE.Group();
    cordonGroup.position.set(x, 0, z);
    const coneGeo = new THREE.ConeGeometry(0.18, 0.54, 8);
    const coneMat = new THREE.MeshStandardMaterial({
      color: 0xea580c,
      emissive: new THREE.Color(0x9a3412),
      emissiveIntensity: 0.35,
      roughness: 0.48,
    });
    const railGeo = new THREE.BoxGeometry(2.6, 0.10, 0.08);
    const railMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      roughness: 0.5,
      metalness: 0.1,
    });
    this.disposables.push(coneGeo, coneMat, railGeo, railMat);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const r = 5.4;
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.position.set(Math.cos(a) * r, 0.27, Math.sin(a) * r);
      cordonGroup.add(cone);
      if (i % 2 === 0) {
        const rail = new THREE.Mesh(railGeo, railMat);
        rail.position.set(Math.cos(a) * r, 0.72, Math.sin(a) * r);
        rail.rotation.y = -a + Math.PI * 0.5;
        cordonGroup.add(rail);
      }
    }
    cordonGroup.visible = false;
    this.root.add(cordonGroup);

    // Progressive scaffolding group visible during repair stage 1 & 2
    const scaffoldGroup = new THREE.Group();
    scaffoldGroup.position.set(x, 0, z);
    const poleGeo = new THREE.CylinderGeometry(0.055, 0.055, 6.2, 6);
    const plankGeo = new THREE.BoxGeometry(4.8, 0.12, 0.9);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.55, metalness: 0.7 });
    const plankMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.88 });
    this.disposables.push(poleGeo, plankGeo, poleMat, plankMat);
    for (const sx of [-2.2, 2.2]) {
      for (const sz of [-2.2, 2.2]) {
        const p = new THREE.Mesh(poleGeo, poleMat);
        p.position.set(sx, 3.1, sz);
        scaffoldGroup.add(p);
      }
    }
    const deck1 = new THREE.Mesh(plankGeo, plankMat);
    deck1.position.set(0, 2.6, 2.0);
    const deck2 = new THREE.Mesh(plankGeo, plankMat);
    deck2.position.set(0, 5.1, 2.0);
    scaffoldGroup.add(deck1, deck2);
    scaffoldGroup.visible = false;
    this.root.add(scaffoldGroup);

    // Physical rubble chunks thrown by detonation
    const chunkGeo = new THREE.DodecahedronGeometry(0.42, 0);
    const chunkMat = new THREE.MeshStandardMaterial({ color: 0x3b3f46, roughness: 0.92, metalness: 0.08 });
    this.disposables.push(chunkGeo, chunkMat);
    const debrisChunks: BombAttackSite['debrisChunks'] = [];
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(chunkGeo, chunkMat);
      m.scale.set(0.6 + (i % 3) * 0.35, 0.45 + (i % 4) * 0.22, 0.65 + (i % 2) * 0.4);
      m.visible = false;
      this.root.add(m);
      debrisChunks.push({
        mesh: m,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        rz: 0,
        settled: false,
        stageRequired: i < 8 ? 1 : 2,
      });
    }

    // Blast fireball/smoke pool
    const puffGeo = new THREE.SphereGeometry(0.55, 7, 6);
    const puffMat = new THREE.MeshBasicMaterial({
      color: 0xff6b2c,
      transparent: true,
      opacity: 0.88,
    });
    this.disposables.push(puffGeo, puffMat);
    const explosionParticles: BombAttackSite['explosionParticles'] = [];
    for (let i = 0; i < 18; i++) {
      const pm = new THREE.Mesh(puffGeo, puffMat);
      pm.visible = false;
      this.root.add(pm);
      explosionParticles.push({
        mesh: pm,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        active: false,
      });
    }

    this.sites.push({
      id,
      districtLabel,
      enDistrictLabel,
      x,
      z,
      phase: 'idle',
      phaseTimer: 0,
      safeUntilElapsed: 0,
      ledgeRefs,
      craterMesh,
      briefcaseMesh: briefcaseGroup,
      cordonGroup,
      scaffoldGroup,
      debrisChunks,
      explosionParticles,
    });
  }

  hasActiveAttack(): boolean {
    for (let i = 0; i < this.sites.length; i++) {
      if (this.sites[i].phase === 'planting' || this.sites[i].phase === 'detonated') return true;
    }
    return false;
  }

  triggerAttack(elapsed: number): BombAttackSite | null {
    const eligible = this.sites.filter(
      (s) => s.phase === 'idle' && elapsed >= s.safeUntilElapsed,
    );
    if (eligible.length === 0) return null;
    const site = eligible[Math.floor(Math.random() * eligible.length)];
    site.phase = 'planting';
    site.phaseTimer = 24.0; // 24s suspicious planting window before detonation
    site.briefcaseMesh.visible = true;
    return site;
  }

  findDefusePrompt(px: number, py: number, pz: number): { siteId: string; label: string } | null {
    for (let i = 0; i < this.sites.length; i++) {
      const s = this.sites[i];
      if (s.phase !== 'planting') continue;
      if (Math.abs(py) < 2.2 && (px - s.x) ** 2 + (pz - s.z) ** 2 < 2.8 * 2.8) {
        return { siteId: s.id, label: `[X / E] ОБЕЗВРЕДИТЬ ЗАРЯД · ${s.districtLabel}` };
      }
    }
    return null;
  }

  tryDefuse(siteId: string, elapsed: number): boolean {
    const s = this.sites.find((item) => item.id === siteId);
    if (!s || s.phase !== 'planting') return false;
    s.phase = 'idle';
    s.phaseTimer = 0;
    s.briefcaseMesh.visible = false;
    s.safeUntilElapsed = elapsed + 600;
    arenaAudio.play('dry_fire');
    subtitleBus.playBank('receiver_clean', {
      priority: true,
      customEn: 'Charge disarmed. Good eyes on the corner.',
    });
    return true;
  }

  private detonateSite(site: BombAttackSite, ctx: DestructionUpdateCtx): void {
    site.phase = 'detonated';
    site.phaseTimer = 14.0; // Ruin sits smoking before construction crew arrives
    site.briefcaseMesh.visible = false;
    site.craterMesh.visible = true;

    arenaAudio.play('car_explode');
    ctx.onBlastShockwave?.(site.x, 0.4, site.z, 6.5, 16.0);
    ctx.onSiteStageBanner?.(`ВЗРЫВ: ${site.districtLabel}`);
    subtitleBus.announceFragment('radio_attack', { name: site.enDistrictLabel });

    // Destroy attached climbable facade ledges & remove from physics collision!
    for (let i = 0; i < site.ledgeRefs.length; i++) {
      const lr = site.ledgeRefs[i];
      lr.box.halfExtents.set(0, 0, 0);
      if (lr.mesh) lr.mesh.visible = false;
    }

    // Scatter physical debris chunks into the street
    for (let i = 0; i < site.debrisChunks.length; i++) {
      const ch = site.debrisChunks[i];
      const ang = (i / site.debrisChunks.length) * Math.PI * 2 + (i % 3) * 0.25;
      const speed = 3.5 + (i % 5) * 1.4;
      ch.mesh.position.set(site.x + Math.cos(ang) * 0.6, 0.7, site.z + Math.sin(ang) * 0.6);
      ch.vx = Math.cos(ang) * speed;
      ch.vy = 3.8 + (i % 4) * 1.3;
      ch.vz = Math.sin(ang) * speed;
      ch.rx = (i % 2 === 0 ? 1 : -1) * 4.5;
      ch.rz = (i % 3 === 0 ? 1 : -1) * 3.8;
      ch.settled = false;
      ch.mesh.visible = true;
    }

    // Fireball particles
    for (let i = 0; i < site.explosionParticles.length; i++) {
      const p = site.explosionParticles[i];
      const a = (i / site.explosionParticles.length) * Math.PI * 2;
      const spd = 2.5 + (i % 4) * 2.1;
      p.mesh.position.set(site.x, 0.6, site.z);
      p.vx = Math.cos(a) * spd;
      p.vy = 3.2 + (i % 5) * 1.6;
      p.vz = Math.sin(a) * spd;
      p.life = 0;
      p.maxLife = 0.8 + (i % 4) * 0.22;
      p.active = true;
      p.mesh.visible = true;
    }

    // Add persistent street obstacle collision circle until crew clears rubble
    this.collisionWorld.addCircle(site.x, site.z, 1.35);
  }

  getActiveRepairSite(): { x: number; z: number; stage: string } | null {
    for (let i = 0; i < this.sites.length; i++) {
      const s = this.sites[i];
      if (
        s.phase === 'crew_arriving' ||
        s.phase === 'cordoned' ||
        s.phase === 'repairing_stage_1' ||
        s.phase === 'repairing_stage_2'
      ) {
        return { x: s.x, z: s.z, stage: s.phase };
      }
    }
    return null;
  }

  getIsPointInSafeZone(x: number, z: number, elapsed: number): boolean {
    for (let i = 0; i < this.sites.length; i++) {
      const s = this.sites[i];
      if (elapsed < s.safeUntilElapsed && (x - s.x) ** 2 + (z - s.z) ** 2 < 24 * 24) {
        return true;
      }
    }
    return false;
  }

  update(ctx: DestructionUpdateCtx): void {
    const dt = Math.min(ctx.dt, 0.08);
    for (let i = 0; i < this.sites.length; i++) {
      const s = this.sites[i];

      // Animate blast particles
      for (let pIdx = 0; pIdx < s.explosionParticles.length; pIdx++) {
        const p = s.explosionParticles[pIdx];
        if (!p.active) continue;
        p.life += dt;
        if (p.life >= p.maxLife) {
          p.active = false;
          p.mesh.visible = false;
          continue;
        }
        p.vy -= 9.5 * dt;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y = Math.max(0.2, p.mesh.position.y + p.vy * dt);
        p.mesh.position.z += p.vz * dt;
        const sc = 1.0 + (p.life / p.maxLife) * 2.4;
        p.mesh.scale.setScalar(sc);
      }

      // Animate debris chunk settling
      for (let cIdx = 0; cIdx < s.debrisChunks.length; cIdx++) {
        const ch = s.debrisChunks[cIdx];
        if (!ch.mesh.visible || ch.settled) continue;
        ch.vy -= 18.0 * dt;
        ch.mesh.position.x += ch.vx * dt;
        ch.mesh.position.y += ch.vy * dt;
        ch.mesh.position.z += ch.vz * dt;
        ch.mesh.rotation.x += ch.rx * dt;
        ch.mesh.rotation.z += ch.rz * dt;
        if (ch.mesh.position.y <= 0.24) {
          ch.mesh.position.y = 0.24;
          ch.settled = true;
        }
      }

      if (s.phase === 'idle') continue;

      s.phaseTimer -= dt;
      if (s.phase === 'planting') {
        // Blink LED faster as detonation approaches
        const pulse = Math.sin(ctx.elapsed * (s.phaseTimer < 6 ? 18 : 6)) > 0;
        s.briefcaseMesh.scale.setScalar(pulse ? 1.06 : 1.0);
        if (s.phaseTimer <= 0) {
          this.detonateSite(s, ctx);
        }
      } else if (s.phase === 'detonated') {
        if (s.phaseTimer <= 0) {
          s.phase = 'crew_arriving';
          s.phaseTimer = 10.0;
          // Construction Safe Zone begins NOW (30 minutes minimum)
          s.safeUntilElapsed = ctx.elapsed + SAFE_ZONE_SEC;
          subtitleBus.announceFragment('radio_cleanup', { name: s.enDistrictLabel });
        }
      } else if (s.phase === 'crew_arriving') {
        if (s.phaseTimer <= 0) {
          s.phase = 'cordoned';
          s.phaseTimer = 18.0;
          s.cordonGroup.visible = true;
        }
      } else if (s.phase === 'cordoned') {
        if (s.phaseTimer <= 0) {
          s.phase = 'repairing_stage_1';
          s.phaseTimer = 22.0;
          s.scaffoldGroup.visible = true;
          // Clear half the rubble chunks progressively
          for (let k = 0; k < s.debrisChunks.length; k++) {
            if (s.debrisChunks[k].stageRequired === 1) {
              s.debrisChunks[k].mesh.visible = false;
            }
          }
        }
      } else if (s.phase === 'repairing_stage_1') {
        if (s.phaseTimer <= 0) {
          s.phase = 'repairing_stage_2';
          s.phaseTimer = 24.0;
          // Clear remaining rubble & restore half the ledges
          for (let k = 0; k < s.debrisChunks.length; k++) {
            s.debrisChunks[k].mesh.visible = false;
          }
          const half = Math.ceil(s.ledgeRefs.length * 0.5);
          for (let l = 0; l < half; l++) {
            const lr = s.ledgeRefs[l];
            lr.box.halfExtents.copy(lr.origHalfExtents);
            if (lr.mesh) lr.mesh.visible = true;
          }
        }
      } else if (s.phase === 'repairing_stage_2') {
        if (s.phaseTimer <= 0) {
          s.phase = 'idle';
          s.craterMesh.visible = false;
          s.cordonGroup.visible = false;
          s.scaffoldGroup.visible = false;
          // Fully restore all facade climbable ledges
          for (let l = 0; l < s.ledgeRefs.length; l++) {
            const lr = s.ledgeRefs[l];
            lr.box.halfExtents.copy(lr.origHalfExtents);
            if (lr.mesh) lr.mesh.visible = true;
          }
        }
      }
    }
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.root.clear();
  }
}
