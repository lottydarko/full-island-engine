import * as THREE from 'three';
import type {
  WarehouseWarFloorNumber,
  WarehouseWarMapResult,
} from '../lab/warehouseWarMap';
import type { EnemyShooterSystemHandles } from './enemyShooters';
import type { ZombieSystemHandles } from './zombieSystem';

export type WarehouseWarMode = 'three_way_war' | 'team_up_player';
export type WarehouseElevatorState =
  | 'locked'
  | 'opening'
  | 'open'
  | 'closing'
  | 'riding'
  | 'arriving';

export interface WarehouseWarHudSnapshot {
  floor: WarehouseWarFloorNumber;
  floorTitle: string;
  floorSubtitle: string;
  zombiesAlive: number;
  shootersAlive: number;
  enemiesRemaining: number;
  warMode: WarehouseWarMode;
  warActive: boolean;
  elevatorState: WarehouseElevatorState;
  elevatorUnlocked: boolean;
  rideProgress01: number;
  juggernautActive: boolean;
  juggernautHp: number;
  juggernautMaxHp: number;
  promptLabel: string | null;
  statusBanner: string | null;
  campaignComplete: boolean;
  factionHits: number;
  factionKills: number;
}

export interface WarehouseWarDirectorHost {
  getMap: () => WarehouseWarMapResult | null;
  getZombies: () => ZombieSystemHandles | null;
  getShooters: () => EnemyShooterSystemHandles | null;
  onSwapFloorAsync: (nextFloor: WarehouseWarFloorNumber) => Promise<void>;
  onRideTremor?: (intensity01: number) => void;
  onBanner?: (text: string) => void;
}

const THREE_WAY_WAR_DURATION_SEC = 18.0;
const TEAM_UP_DURATION_SEC = 10.0;
const ELEVATOR_RIDE_DURATION_SEC = 2.4;
const DOOR_SPEED_PER_SEC = 1.45;
const CAB_AUTO_RIDE_DELAY_SEC = 1.35;

export class WarehouseWarDirector {
  private host: WarehouseWarDirectorHost;

  private floor: WarehouseWarFloorNumber = 1;
  private warMode: WarehouseWarMode = 'three_way_war';
  private warSwitchTimer = THREE_WAY_WAR_DURATION_SEC;

  private elevatorState: WarehouseElevatorState = 'locked';
  private doorOpen01 = 0;
  private rideTimer = 0;
  private rideTargetFloor: WarehouseWarFloorNumber = 1;
  private swapDispatched = false;
  private swapCompleted = false;
  private cabStayTimer = 0;
  private floorPopulated = false;
  private campaignComplete = false;

  private zombiesAlive = 0;
  private shootersAlive = 0;
  private juggernautHp = 0;
  private juggernautMaxHp = 1150;
  private juggernautActive = false;

  private factionHits = 0;
  private factionKills = 0;
  private bannerText: string | null = null;
  private bannerTimer = 0;

  private snap: WarehouseWarHudSnapshot = {
    floor: 1,
    floorTitle: 'FLOOR 01 · THE WAREHOUSE',
    floorSubtitle: 'THREE-WAY WAR · ZOMBIES vs SHOOTERS',
    zombiesAlive: 0,
    shootersAlive: 0,
    enemiesRemaining: 0,
    warMode: 'three_way_war',
    warActive: false,
    elevatorState: 'locked',
    elevatorUnlocked: false,
    rideProgress01: 0,
    juggernautActive: false,
    juggernautHp: 0,
    juggernautMaxHp: 1150,
    promptLabel: null,
    statusBanner: null,
    campaignComplete: false,
    factionHits: 0,
    factionKills: 0,
  };

  constructor(host: WarehouseWarDirectorHost) {
    this.host = host;
  }

  getFloor(): WarehouseWarFloorNumber {
    return this.floor;
  }

  getWarMode(): WarehouseWarMode {
    return this.warMode;
  }

  getElevatorState(): WarehouseElevatorState {
    return this.elevatorState;
  }

  isRidingElevator(): boolean {
    return this.elevatorState === 'closing' || this.elevatorState === 'riding';
  }

  setWarMode(mode: WarehouseWarMode) {
    this.warMode = mode;
    this.warSwitchTimer = mode === 'three_way_war' ? THREE_WAY_WAR_DURATION_SEC : TEAM_UP_DURATION_SEC;
    this.showBanner(
      mode === 'team_up_player'
        ? 'TRUCE — ZOMBIES & SHOOTERS TEAMING UP ON YOU'
        : '3-WAY WAR — FACTIONS TURNED ON EACH OTHER',
      3.4,
    );
  }

  recordFactionHit(killed: boolean) {
    this.factionHits++;
    if (killed) this.factionKills++;
  }

  showBanner(text: string, durationSec = 3.2) {
    this.bannerText = text;
    this.bannerTimer = durationSec;
    this.host.onBanner?.(text);
  }

  reset(floor: WarehouseWarFloorNumber = 1) {
    this.floor = floor;
    this.warMode = 'three_way_war';
    this.warSwitchTimer = THREE_WAY_WAR_DURATION_SEC;
    this.elevatorState = 'locked';
    this.doorOpen01 = 0;
    this.rideTimer = 0;
    this.rideTargetFloor = floor;
    this.swapDispatched = false;
    this.swapCompleted = false;
    this.cabStayTimer = 0;
    this.floorPopulated = false;
    this.campaignComplete = false;
    this.factionHits = 0;
    this.factionKills = 0;
    this.bannerText = null;
    this.bannerTimer = 0;
  }

  /** Spawn the full enemy roster for the current Warehouse War floor. */
  populateCurrentFloor(map: WarehouseWarMapResult) {
    const zombies = this.host.getZombies();
    const shooters = this.host.getShooters();
    zombies?.clearAll?.();
    shooters?.clearAll();

    if (shooters) {
      for (let i = 0; i < map.shooterSpawns.length; i++) {
        const sp = map.shooterSpawns[i];
        shooters.spawnShooterAt(sp.x, sp.z, {
          y: sp.y,
          hp: sp.hp,
          weaponId: sp.weaponId,
          facingYaw: sp.yaw,
          role: 'ground',
          faction: sp.faction,
          behavior: sp.behavior,
          skilled: true,
        });
      }
    }

    if (zombies) {
      for (let i = 0; i < map.zombieSpawns.length; i++) {
        const zs = map.zombieSpawns[i];
        zombies.spawnAgentAt(zs.x, zs.z, {
          y: zs.y,
          hp: zs.hp,
          isSprinter: zs.isSprinter,
          detectRadius: 75,
          alerted: true,
          facingYaw: zs.yaw,
        });
      }
      if (map.juggernautSpawn) {
        const js = map.juggernautSpawn;
        const boss = zombies.spawnAgentAt(js.x, js.z, {
          y: js.y,
          hp: 1150,
          isSprinter: false,
          isJuggernaut: true,
          detectRadius: 90,
          alerted: true,
          facingYaw: js.yaw,
        });
        if (boss) {
          this.juggernautMaxHp = boss.maxHp;
          this.juggernautHp = boss.hp;
          this.juggernautActive = true;
        }
      } else {
        this.juggernautActive = false;
        this.juggernautHp = 0;
      }
    }

    this.floorPopulated = true;
    this.floor = map.floorNumber;
    // D3 FIX (Muse pass): a mid-ride populate (the floor swap calls this while
    // the cab is 'closing'/'riding') must NOT reset the state machine to
    // 'locked' — that re-applied the boarding gate to a player who had already
    // arrived and sealed him inside the cab on the new floor. During a ride we
    // only keep the doors physically shut + the locked visual for the remainder
    // of the ride; the state machine stays in 'riding' so 'arriving' can fire
    // and the doors open unconditionally on arrival. The floor-clear gate
    // applies to BOARDING/ASCENT only, never to arrival.
    const rideInProgress =
      this.elevatorState === 'closing' ||
      this.elevatorState === 'riding' ||
      this.elevatorState === 'arriving';
    if (!rideInProgress) {
      this.elevatorState = 'locked';
      this.doorOpen01 = 0;
      map.elevator.setDoorOpen01(0);
      map.elevator.setUnlockedVisual(false);
    } else {
      this.doorOpen01 = 0;
      map.elevator.setDoorOpen01(0);
      map.elevator.setUnlockedVisual(false);
    }

    if (map.floorNumber === 1) {
      this.showBanner('FLOOR 01 · THE WAREHOUSE — 3-WAY WAR', 3.6);
    } else if (map.floorNumber === 2) {
      this.showBanner('FLOOR 02 · SORTING DECK — SHOOTERS', 3.6);
    } else {
      this.showBanner('FLOOR 03 · CRANE BAY — JUGGERNAUT FREAKAZOID', 4.0);
    }
  }

  /** Trigger elevator ride if doors are open and player is inside (or forced for test). */
  tryActivateElevator(playerPos: THREE.Vector3, force = false): boolean {
    const map = this.host.getMap();
    if (!map) return false;
    if (this.floor >= 3) return false;
    if (!force) {
      if (this.elevatorState !== 'open') return false;
      if (!map.elevator.isPlayerInCab(playerPos.x, playerPos.y, playerPos.z)) return false;
    }
    this.elevatorState = 'closing';
    this.rideTimer = 0;
    this.rideTargetFloor = (this.floor + 1) as WarehouseWarFloorNumber;
    this.swapDispatched = false;
    this.swapCompleted = false;
    this.cabStayTimer = 0;
    this.showBanner(`ASCENDING TO FLOOR 0${this.floor + 1}…`, 2.6);
    return true;
  }

  /** Debug / verification helper: eliminate all enemies on current floor to unlock elevator cleanly. */
  clearFloorEnemies() {
    const zombies = this.host.getZombies();
    const shooters = this.host.getShooters();
    if (zombies) {
      for (let i = 0; i < zombies.agents.length; i++) {
        const z = zombies.agents[i];
        if (z.alive && !z.dying) {
          zombies.applyDamage(z.key ?? `zombie_${z.id}`, z.hp + 500);
        }
      }
    }
    if (shooters) {
      for (let i = 0; i < shooters.agents.length; i++) {
        const s = shooters.agents[i];
        if (s.alive && !s.dying) {
          shooters.applyDamage(s.key, s.hp + 500);
        }
      }
    }
  }

  update(dt: number, playerPos: THREE.Vector3, interactPressed: boolean) {
    const map = this.host.getMap();
    if (!map) return;

    if (this.bannerTimer > 0) {
      this.bannerTimer = Math.max(0, this.bannerTimer - dt);
      if (this.bannerTimer === 0) this.bannerText = null;
    }

    // Count living zombies, shooters & juggernaut boss HP (strictly hp > 0 && alive && !dying)
    const zombies = this.host.getZombies();
    const shooters = this.host.getShooters();
    let zAlive = 0;
    let jugAlive = false;
    let jugHp = 0;
    let jugMax = this.juggernautMaxHp;
    if (zombies) {
      for (let i = 0; i < zombies.agents.length; i++) {
        const z = zombies.agents[i];
        if (z.alive && !z.dying && z.hp > 0) {
          zAlive++;
          if (z.isJuggernaut) {
            jugAlive = true;
            jugHp = Math.max(0, Math.round(z.hp));
            jugMax = z.maxHp;
          }
        }
      }
    }
    let sAlive = 0;
    if (shooters) {
      for (let i = 0; i < shooters.agents.length; i++) {
        const s = shooters.agents[i];
        if (s.alive && !s.dying && s.hp > 0) {
          sAlive++;
        }
      }
    }
    this.zombiesAlive = zAlive;
    this.shootersAlive = sAlive;
    this.juggernautActive = jugAlive;
    this.juggernautHp = jugHp;
    this.juggernautMaxHp = jugMax;
    const remaining = zAlive + sAlive;

    // UNIQUE WAR MECHANICS: Shifting three-way war <-> team-up against player
    const warActive = this.floor === 1 && zAlive > 0 && sAlive > 0;
    if (warActive) {
      this.warSwitchTimer -= dt;
      if (this.warSwitchTimer <= 0) {
        if (this.warMode === 'three_way_war') {
          this.setWarMode('team_up_player');
        } else {
          this.setWarMode('three_way_war');
        }
      }
    } else if (this.floor !== 1) {
      this.warMode = 'team_up_player';
    }

    // ELEVATOR STATE MACHINE (Elevator Law: sole vertical route, locked until remaining === 0)
    const inCab = map.elevator.isPlayerInCab(playerPos.x, playerPos.y, playerPos.z);
    const nearDoor = map.elevator.isPlayerNearDoor(playerPos.x, playerPos.y, playerPos.z);

    if (this.elevatorState === 'locked') {
      this.doorOpen01 = Math.max(0, this.doorOpen01 - dt * DOOR_SPEED_PER_SEC);
      map.elevator.setDoorOpen01(this.doorOpen01);
      map.elevator.setUnlockedVisual(false);

      if (this.floorPopulated && remaining === 0) {
        if (this.floor < 3) {
          this.elevatorState = 'opening';
          map.elevator.setUnlockedVisual(true);
          this.showBanner(`FLOOR 0${this.floor} CLEAR — FREIGHT ELEVATOR UNLOCKED`, 4.5);
        } else if (!this.campaignComplete) {
          this.campaignComplete = true;
          this.elevatorState = 'opening';
          map.elevator.setUnlockedVisual(true);
          this.showBanner('JUGGERNAUT ELIMINATED — WAREHOUSE CLEARED', 6.0);
        }
      }
    } else if (this.elevatorState === 'opening') {
      map.elevator.setUnlockedVisual(true);
      this.doorOpen01 = Math.min(1, this.doorOpen01 + dt * DOOR_SPEED_PER_SEC);
      map.elevator.setDoorOpen01(this.doorOpen01);
      if (this.doorOpen01 >= 1) {
        this.elevatorState = 'open';
      }
    } else if (this.elevatorState === 'open') {
      map.elevator.setUnlockedVisual(true);
      map.elevator.setDoorOpen01(1);
      if (this.floor < 3 && inCab) {
        this.cabStayTimer += dt;
        if (interactPressed || this.cabStayTimer >= CAB_AUTO_RIDE_DELAY_SEC) {
          this.tryActivateElevator(playerPos, false);
        }
      } else {
        this.cabStayTimer = 0;
      }
    } else if (this.elevatorState === 'closing') {
      this.doorOpen01 = Math.max(0, this.doorOpen01 - dt * (DOOR_SPEED_PER_SEC * 1.25));
      map.elevator.setDoorOpen01(this.doorOpen01);
      map.elevator.setUnlockedVisual(false);
      if (this.doorOpen01 <= 0) {
        this.elevatorState = 'riding';
        this.rideTimer = 0;
      }
    } else if (this.elevatorState === 'riding') {
      this.rideTimer += dt;
      map.elevator.setDoorOpen01(0);
      map.elevator.setUnlockedVisual(false);
      // Subtle cab rattle/hum while ascending behind closed doors
      const pulse = Math.sin(this.rideTimer * 28) * 0.5 + 0.5;
      this.host.onRideTremor?.(0.28 + pulse * 0.16);

      // Asynchronously load & swap the next floor behind the closed elevator doors!
      if (!this.swapDispatched && this.rideTimer >= 0.45 && this.floor < 3) {
        this.swapDispatched = true;
        const nextFloor = (this.floor + 1) as WarehouseWarFloorNumber;
        void this.host.onSwapFloorAsync(nextFloor).then(() => {
          this.swapCompleted = true;
        });
      }

      if (this.rideTimer >= ELEVATOR_RIDE_DURATION_SEC && this.swapCompleted) {
        this.elevatorState = 'arriving';
        this.doorOpen01 = 0;
      }
    } else if (this.elevatorState === 'arriving') {
      // Doors slide open onto the freshly loaded floor while player exits the cab
      this.doorOpen01 = Math.min(1, this.doorOpen01 + dt * DOOR_SPEED_PER_SEC);
      map.elevator.setDoorOpen01(this.doorOpen01);
      map.elevator.setUnlockedVisual(true);
      if (this.floorPopulated && remaining === 0) {
        // Floor cleared before or during exit — immediately unlock elevator cleanly!
        if (this.floor < 3) {
          this.elevatorState = this.doorOpen01 >= 0.99 ? 'open' : 'opening';
          this.showBanner(`FLOOR 0${this.floor} CLEAR — FREIGHT ELEVATOR UNLOCKED`, 4.5);
        } else if (!this.campaignComplete) {
          this.campaignComplete = true;
          this.elevatorState = this.doorOpen01 >= 0.99 ? 'open' : 'opening';
          this.showBanner('JUGGERNAUT ELIMINATED — WAREHOUSE CLEARED', 6.0);
        }
      } else if (this.doorOpen01 >= 0.95 && !inCab && remaining > 0) {
        // Once the player steps out of the elevator cab onto the active combat floor, doors close & lock!
        this.elevatorState = 'locked';
      }
    }

    // Contextual elevator prompt
    let promptLabel: string | null = null;
    if (this.elevatorState === 'locked' && nearDoor && remaining > 0) {
      promptLabel = `ELEVATOR LOCKED — ELIMINATE ${remaining} REMAINING ENEMIES`;
    } else if (this.elevatorState === 'open' && this.floor < 3) {
      if (inCab) {
        promptLabel = `[E / X] RIDE ELEVATOR TO FLOOR 0${this.floor + 1}`;
      } else if (nearDoor) {
        promptLabel = `ENTER FREIGHT ELEVATOR → FLOOR 0${this.floor + 1}`;
      }
    } else if (this.elevatorState === 'riding' || this.elevatorState === 'closing') {
      // Use the latched ride target: populateCurrentFloor updates this.floor
      // mid-ride, so floor+1 would overshoot the destination after the swap.
      promptLabel = `FREIGHT ELEVATOR ASCENDING → FLOOR 0${this.rideTargetFloor}`;
    }

    // Update zero-allocation HUD snapshot
    this.snap.floor = this.floor;
    this.snap.floorTitle = map.floorTitle;
    this.snap.floorSubtitle = map.floorSubtitle;
    this.snap.zombiesAlive = zAlive;
    this.snap.shootersAlive = sAlive;
    this.snap.enemiesRemaining = remaining;
    this.snap.warMode = this.warMode;
    this.snap.warActive = warActive;
    this.snap.elevatorState = this.elevatorState;
    this.snap.elevatorUnlocked =
      this.elevatorState === 'opening' || this.elevatorState === 'open';
    this.snap.rideProgress01 =
      this.elevatorState === 'riding'
        ? THREE.MathUtils.clamp(this.rideTimer / ELEVATOR_RIDE_DURATION_SEC, 0, 1)
        : 0;
    this.snap.juggernautActive = jugAlive;
    this.snap.juggernautHp = jugHp;
    this.snap.juggernautMaxHp = jugMax;
    this.snap.promptLabel = promptLabel;
    this.snap.statusBanner = this.bannerText;
    this.snap.campaignComplete = this.campaignComplete;
    this.snap.factionHits = this.factionHits;
    this.snap.factionKills = this.factionKills;
  }

  getHudSnapshot(): WarehouseWarHudSnapshot {
    return this.snap;
  }
}
