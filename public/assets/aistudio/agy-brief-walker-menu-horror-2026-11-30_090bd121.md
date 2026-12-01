# AGY BRIEF — Shadow Walker class + start-menu restore + death-flow law + HORROR VERSION
## Pure contract. Exact deliverables, exact files, acceptance checks. No prose beyond specification.
## Repo: lottydarko/full-island-engine · Local: ~/workspace/full-island-engine
## Base: fetch origin/main first and build on the current head. Sync before building; do not build on a stale checkout.

Source of truth for the creature: `~/workspace/time-travel-fps/shadow-walker-spec-2026-11-30.md` — RULED traits only. The spec section "Pitched by Muse, NOT yet ruled" is excluded from this contract (see Deliverable A, exclusions).

---

## DELIVERABLE A — SHADOW WALKER enemy class

A1. Files to touch:
- `src/sim/zombieSystem.ts` — add `isShadowWalker?: boolean` to `ZombieSpawnOptions`.
- `src/sim/proceduralZombies.ts` — the class itself (the warehouse war runs THIS system; the GLB system in zombieSystem.ts is not the warehouse rig).
- `src/sim/warehouseWarDirector.ts` — spawn placement in `populateCurrentFloor`.
- Read-only reference: `src/lab/warehouseWarMap.ts` (`WAREHOUSE_DARK_ZONES`, `warehouseDarkZoneAt`), `src/sim/proceduralZombieSkin.ts` (rig structure).

A2. Spawn and accounting:
- Spawn via the existing `zombies.spawnAgentAt(x, z, { isShadowWalker: true, hp: 130 })`.
- Count: exactly 2 per floor, placed inside that floor's dark zone (F1 west x −27.2..−15, z −17..15; F2 east x 15..27.2, z −17..15; F3 west, same as F1). `spawnAgentAt` resolves collision and clamps to room bounds; choose in-zone points at least 4 m apart.
- Walkers are agents of the zombie system and MUST be counted by the director's existing floor-clear accounting (living zombie-system agents) with no changes to the gate math. They MUST be killable through the existing `applyDamage` / `applyMeleeHit` paths. A floor that cannot be cleared because of a walker is a failed deliverable.

A3. Body deform (extends the existing spawn deform in `spawnAgentAt`):
- Existing mechanism: animation writes pivot ROTATIONS only; spawn-time pivot scales/positions persist for life. Muse's freakish pass already uses this for zombies (thin/stretched limbs, `legLenL`/`legLenR`, `lollMul`, `spineTwist` fields on the agent). Walkers take the same fields further:
  - Legs: thickness scale 0.55–0.65; length L 1.14–1.24, R = L ± 0.04.
  - Arms: thickness 0.50–0.60; length L 1.24–1.36, R = L ± 0.05.
  - Spine pivot scale: x 0.72–0.78, z 0.78–0.86. `hunchBase` 0.46–0.56. `lollMul` ≈ 1.7. `spineTwist` ± 0.17.
  - One shoulder pivot drops an extra 0.02–0.05 in position.y (existing zombie pattern, larger range permitted).
- Grounding: per-leg length factors MUST feed the pelvis-height math in `animateLivingZombie` (the `downL`/`downR` terms — pattern already in code), and average leg length MUST feed the `STAND_HIP_Y` terms in `animateDyingZombie`, `poseZombieKnockdown`, and the head-vs-geometry block in the update loop. Feet floor-exact in every gait, including crawl (A6).

A4. Black material and eyes:
- At spawn: traverse `limbs.rig`; store each mesh's current material in a per-agent list; assign one shared `MeshBasicMaterial({ color: 0x000000 })` to every mesh. (bloodPool and contactShadow are on the agent root, not the rig — they are not swapped.)
- Eyes: two spheres, r ≈ 0.0135, at head-pivot space (±0.034, 0.115, 0.089), shared `MeshBasicMaterial({ color: 0xff1a1a })`; plus ONE additive radial-gradient sprite (shared canvas texture) at (0, 0.115, 0.095), scale ≈ (0.16, 0.10, 1), parented to the head pivot. NO PointLight. NO other color on the living walker.

A5. Antsy hands (the rig has NO finger bones — build them):
- Per hand: a group parented to the elbow pivot at (0, −0.318, 0.014), rotation.x = −0.30 (the rig's hand mesh sits at elbow-space (0, −0.29, 0.01); claws at (0, −0.344, 0.024)).
- 5 fingers per hand (4 + thumb): each finger = base pivot + mid pivot; segments are thin boxes (shared BoxGeometry, ≈ 0.0135 × 0.056 and 0.011 × 0.046). Original material: a dead-skin MeshStandardMaterial — this is what the death revert reveals. Register every finger mesh in the A4 swap list (black while alive).
- Fidget, applied every living frame including when the body is idle: per finger, per-finger phase seed; base.rotation.x ≈ −0.38 + sin(t·6.3 + seed·2.7)·0.24 + sin(t·10.7 + seed)·0.13; mid.rotation.x ≈ −0.55 + sin(t·7.9 + seed·3.9)·0.34 + sin(t·13.1 + seed·0.7)·0.15; base.rotation.z = sin(t·3.9 + seed·1.3)·0.09. Fingers must never be at rest while the walker lives.

A6. Revolving head and spider-crawl (post-pose pass, applied AFTER `animateLivingZombie` each living frame):
- Head: per-agent angle advancing ≈ 0.55 rad/s, written to `headPivot.rotation.y`. Continuous rotation, past human range, no easing back.
- Crawl blend `crawl01`, approach rate ≈ 3.2/s. Target 1 iff: hasLOS && attackState === 'none' && knockdownT <= 0 && 2.0 < distanceToPlayer < 10.0. Else 0.
- At blend b: pelvis position.y → lerp toward 0.40 × average leg length; pelvis rotation.x += 0.55b; spine rotation.x += 0.80b; head rotation.x −= 0.55b (revolve from A6 still applies); shoulder rotation.x → lerp toward −2.35 ± scuttle, where scuttle = sin(t·9 + gaitPhase·0.5)·0.22 with opposite signs per side; elbow rotation.x → −0.35; shoulder rotation.z splay ∓ 0.38b (left −, right +); hip rotation.x → 0.85 ∓ scuttle·0.3; knee rotation.x → 1.15; hip rotation.z splay ∓ 0.30b.
- Crawl is the fast gait: movement speed × 1.35 while crawl01 > 0.5 (apply in the update loop's moveSpeed computation).
- Hit volume follows the pose: in `updateAgentRayBox`, box height = 0.95 × bodyScale while crawl01 > 0.5 (standing: 1.78 × bodyScale). In `applyDamage`, while crawling, hit-zone bands by relative height (hitPoint.y − agent.y) / bodyScale: head ≥ 0.40, chest ≥ 0.26, body ≥ 0.15, else limb.
- Anatomy law: proportions never change. The spider is in the gait only; the figure reads as a freakish human on all fours at every frame of the blend.

A7. Blood:
- All bleeding uses the existing systems only (`spawnBloodBurst` on hits, existing blood pool on death). Red is the walker's only color besides the eyes.
- A wounded walker crossing a room must leave visible red on the floor via the existing burst-droplet system. No new trail/decal system without separate approval.

A8. DEATH LAW (exact order, no exceptions):
- Hook all three death entries: `applyDamage` (hp <= 0), `applyMeleeHit` (hp <= 0), `applyMeleeHit` (stealth_choke). Each starts the walker's revert timer at death.
- In the update loop's dying branch: at death + 0.30 s, restore every material saved in A4 (fingers included) and hide the eye group. At death + 0.45 s, fire `spawnBloodBurst` (count ≈ 26) at torso height and set bloodPoolTarget = max(current, 1.0).
- The splatter must NEVER fire before or simultaneously with the revert. Revert first, splatter after.

A9. Exclusions (pitched, NOT ruled — do NOT build): head-stop tell on noticing the player; finger-tapping audio tell; wounded walkers retreating into darkness; death fold / black releasing the hands last.

A10. Acceptance: build PASS, lint CLEAN. In warehouse war, each floor's dark room contains 2 walkers; a walker idles with visibly moving fingers and a revolving head; it crawls to close and stands to strike; its ray box matches its pose; killing it shows materials reverting to the human rig, eyes out, THEN the burst; the elevator gate still opens after all hostiles on the floor (walkers included) are dead.

---

## DELIVERABLE B — START MENU RESTORE (the computer menu as front door)

B1. The component already exists: `src/ui/CrtMenuOverlay.tsx` (in the tree since the initial commit; currently imported NOWHERE). It is a self-contained 3D CRT monitor in a void: canvas-texture screen (1024×768), blood rivulets on the inner glass, procedural Web Audio synth, keyboard nav (W/S select, A/D camera angle, Enter/Space confirm), pointer picking (raycast against row bands), and gamepad nav (dpad/stick select, A confirm) — all already implemented. RESTORE it; do not write a new menu.

B2. Current limitation to remove: rows are hardcoded to 3 — the options array in the screen draw, the `ROW_BANDS` constant, `selectRow` modulo 3, camera pitch `(selectedRow − 1) · −0.18`, and `activateRow` switching on row index; props are `onEnterWorld` / `onToggleCrtWarp` / `onToggleAudio`.
- Generalize to N entries passed as props: `entries: { id: string; label: string; glyph: GlyphKind; kind: 'enter' | 'toggle'; value?: boolean }[]` and `onSelectEntry(id: string)`.
- Row bands for pointer picking must be computed from the same layout math that draws the rows. Camera row-pitch sweeps proportionally across the entry list. Selection wraps modulo N.

B3. Wiring: render `CrtMenuOverlay` in `src/components/Demo2Arena.tsx` as THE front door at boot (it replaces the current idle overlay as the first screen; the engine still mounts in idle phase behind it). Entry actions reuse the existing handlers: map entries → `handleSelectMap(mapId)` then `handleStartFight()`; the lab entry → `onOpenBehaviorLab`.

B4. Roster (entry ids, in this order):
1. `warehouse_war` — glyph: building
2. `hotel` — glyph: door
3. `archive_hall` — glyph: skull
4. `cityscape` — glyph: buildings
5. `warehouse` (legacy arena) — glyph: crate
6. `skyscraper` — glyph: tower
7. `warehouse_horror` (Deliverable D) — glyph: eye
8. `behavior_lab` — glyph: flask
9. Home row: `crt_warp` toggle — glyph: wavy lines. Drives the overlay's existing `crtWarp` prop (its own screen-warp shader uniform), as the original menu's toggle did.
10. Home row: `audio` toggle — glyph: speaker. Drives `WallRunEngine.setMuted` and `demoAlbum.setMuted`.

B5. LANGUAGE AND GLYPH LAW:
- ALL menu text is RUSSIAN (header СТАРТ / ПАУЗА; footer control hint in Russian; toggle states ВКЛ / ВЫКЛ). The old English default rows ("ENTER WORLD", "CRT WARP: ON", "AUDIO: ON") do not ship.
- EVERY entry carries a basic symbol/glyph drawn beside its label, readable at a glance. Glyphs are drawn as canvas vector shapes on the screen texture (the screen is a canvas — draw paths; do NOT rely on emoji or unicode symbols rendering in the HUD font). One glyph per entry, per the B4 assignments: building, door, skull, buildings, crate, tower, eye, flask, wavy lines, speaker.

B6. Acceptance: build PASS, lint CLEAN. Boot shows the CRT computer menu, in Russian, glyph beside every entry; every roster entry enters its mode; both toggles work; keyboard, mouse, and gamepad all navigate and confirm.

---

## DELIVERABLE C — DEATH FLOW LAW

C1. Current behavior to REMOVE: death dumps the player to the main menu via full page reload — `Demo2Arena` passes `onRestart={() => window.location.reload()}` to `DemoOverlay`, and `src/sim/demo2Mode.ts` calls `window.location.reload()` on gamepad A/Start while phase is 'gameover'. Both reload calls are deleted by this deliverable.

C2. Engine restart (no reload): add `WallRunEngine.restartCurrentRun()` = `disposeDemo2World()` + `mountDemo2World(this.mapId, false)` (both exist, private, same class; `mountDemo2World` is synchronous and re-runs exactly what a reload re-ran). The caller then runs `startFight()` and re-locks the pointer.

C3. Quit path: add `WallRunEngine.stopToIdle()` = `disposeDemo2World()` + `mountDemo2World(this.mapId, false)` WITHOUT begin (fresh director idles in 'idle' phase). The caller shows the restored main menu (Deliverable B).

C4. THE BEGINNING GATE (replaces the current game-over panel in `DemoOverlay`, shown when `hud.phase === 'gameover'`):
- Content: the mode's name, and two selectable rows: `ЕЩЁ РАЗ` (selected by default) and `ВЫЙТИ В МЕНЮ`.
- Input: gamepad A, Enter, or click activates the SELECTED row; W/S, dpad, or left stick moves the selection; mouse click activates a row directly.
- Law: pressing A on the default selection restarts the current mode immediately (C2). Reaching the main menu is possible ONLY by deliberately selecting `ВЫЙТИ В МЕНЮ` (C3). Death alone never shows the main menu.
- Remove the `window.location.reload()` in `demo2Mode.ts`; the gate owns gamepad A while phase is 'gameover'.

C5. Scope: every mode with a 'gameover' phase (warehouse_war, warehouse, archive_hall, hotel, warehouse_horror). Cityscape and skyscraper keep their existing instant respawn (they never enter 'gameover') — do not change them.

C6. Acceptance: build PASS, lint CLEAN. Dying in warehouse war shows the gate, not the menu; A restarts the same mode in place with no page reload; only selecting ВЫЙТИ В МЕНЮ reaches the main menu; no `window.location.reload()` remains in any death path.

---

## DELIVERABLE D — HORROR VERSION (the game in the dark)

D1. Identity: a distinct mode, menu-listed as its own entry (Deliverable B4, entry 7, glyph: eye). New map id (suggested `warehouse_horror`) on the existing warehouse war stack — NOT a new map build. Reuses: `src/lab/warehouseWarMap.ts` floors, `src/sim/warehouseWarDirector.ts` (war, waves, elevator, gates), the procedural zombie system, the shooter system.

D2. Lights-out default: darkness is the mode's DEFAULT state, not a room feature. Every room on every floor renders in the dark-zone lighting state (the dark zones built in 20e4fa7 are the lighting reference); the only lit pocket is the elevator lobby. Implementation: a mode flag driving the existing dark-zone light rig floor-wide. Do NOT build a second lighting system.

D3. Light is risk:
- Player light sources: the existing flashlight (demo loadout) and the cigarette ember. Nothing new.
- Exposure: reuse the F2 ember tell — `playerEmberVisible` (smoking while in a dark zone) already exposes the player to careful (> 0.55) or accurate (> 0.65) shooters within 17 m with aim-ramp × 1.6. In horror mode the dark condition is floor-wide, so the ember exposure applies floor-wide. Flashlight-on carries the same exposure class: hostiles with line of sight to a lit player get the same detection/aim benefit. Darkness is safety; light is information at a price.

D4. Enemy population: Shadow Walkers (Deliverable A) are the PRIMARY presence.
- Per floor: at least 6 walkers distributed across the floor's rooms (including the dark room's pair from A2), as zombie-class population.
- Zombies and shooters remain as supporting cast at reduced counts relative to warehouse_war.
- Gate accounting unchanged: every walker counts toward floor-clear exactly like any hostile (A2). No soft-locks.

D5. THE ELEVATOR IS THE SPINE of the mode (Lotty's ruling: "elevator warehouse"):
- All floor transitions ride the EXISTING warehouse elevator: the `warehouseWarDirector` elevator state machine and its floor-clear gate, unchanged.
- The ride happens IN DARKNESS: elevator interior is unlit during the 'closing' and 'riding' states.
- THE BELL: on arrival at a floor, the elevator bell sounds. Sound carries in the dark — the bell announces the player: on the bell, hostiles on the arrival floor orient to the elevator (seed the elevator position as their search/last-known target through the existing search system; no new AI system).
- Doors open onto a BLACK floor: no lit reveal on arrival; the player steps out into darkness.
- This loop — dark ride, bell, black arrival — is the mode's core traversal and dread device. It must survive every other change in this brief; if a change conflicts with it, the change loses.

D6. Win/lose: floor-clear gates and war progression identical to warehouse_war. Death uses Deliverable C's beginning gate.

D7. Acceptance: build PASS, lint CLEAN. The mode appears on the restored menu with the eye glyph; floors are dark by default with a lit elevator lobby only; smoking or shining the flashlight exposes the player floor-wide; walkers are the majority presence and the gates still clear; the elevator ride is dark, the bell rings on arrival and draws the floor's attention, and the doors open onto black.

---

## DO-NOT-TOUCH LIST (all deliverables)
- Cover/peek law (commit 2fc4455), cigarette system and burn law, camera-blood tiers and the wipe, F2 shooter spectrum / terrorists / aces (20e4fa7), elevator gate math, hotel mode systems, the zombie class's freakish edits (Muse's pass — walkers extend the deform, zombies are not reverted).
- No new imported models anywhere. No new audio files (the bell uses the existing elevator audio route).
- No yellow eyes anywhere. Walker eyes are RED (this game's ruling; the Grand Archive ban on yellow-eyed shadow people is a different game and stays untouched — different repo, do not touch it).
- The Babylon port is a different repo — do not touch it.
- Do not delete or shrink anything under `public/`.

## GLOBAL ACCEPTANCE
- `npm run build` PASS and `npm run lint` CLEAN on the final commit.
- Sync check: work started from the current origin/main head; nothing built on a stale checkout.
- Nothing in this brief is play-proven until Lotty plays it; report honest gaps per deliverable.
