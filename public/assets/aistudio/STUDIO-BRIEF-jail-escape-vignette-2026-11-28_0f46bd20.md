# STUDIO BRIEF — THE JAIL ESCAPE (behavior lab vignette)

Build this INTO the existing behavior lab app, as a new vignette on the bench — not a new app, not a new session. The stage, the pose layers, the patrol states, and the grab code already live here; this is new choreography on the existing stage.

## THE SIMULATION
A cell. An inmate — the player, first person, kit hands. A corridor, a door with a hatch, and ONE guard on shift. The inmate plays a LURE; the guard answers from his TEMPERAMENT; the door either opens or it doesn't, and what walks through it decides whether the escape lives. Every pairing is playable from the bench menu: pick a lure, pick a guard, watch the read.

## REUSE — COPY, DON'T REBUILD
- The grab/kill choreography extends the VAN SNATCH vignette (behaviorVignettes.ts): the same two-point control and close kill, slowed down and gone quiet — a silent kill, not a snatch.
- Guard movement and attention ride pedestrianSystem.ts states (patrol / alert / search / returning) with the cell door as the patrol anchor.
- Poses (collapsed on the floor, clutching chest, hands up, the drag) are behaviorPoseLayers.ts entries — the hands-up layer built here is shared with the police stop and the car-discovery beats in the main game.
- Layout reference for the cell block: the island map's prison sector (island2_GridPrisonAndGhettos.ts) — cell dimensions, corridor widths, steel and paint.

## THE LURES (player picks one per attempt)
1. FAKE ILLNESS — stomach, retching, curled on the floor.
2. THE CHEST PLAY — "can't breathe," clutching the chest, going down.
3. THE SEIZURE — shaking on the floor, then still.
4. PLAYING DEAD — flat and motionless for a long time; the welfare check.
5. FLOOD THE CELL — water creeping under the door.
6. THE NOISE PLAY — banging and screaming without stop.
7. THE CRAZY ACT — fighting a cellmate who isn't there.
8. THE SNITCH PLAY — quiet, through the hatch: "get me the sergeant, I'll talk."
9. THE SMALL ASK — water, medication, a blanket.
10. SMOKE — something smoldering; brings everyone, never one man alone.

## THE GUARDS (bench variants — same lure, different man)
- THE SOFT ONE — opens because he cares. Alone, close, kneels. The silent kill lives here.
- THE ROOKIE — opens because he panics by the book. Alone, fast, sloppy.
- THE SCARED ONE — opens fearing a death on his shift; jumpy — loud noise and he bolts and calls it in.
- THE BULLY — opens to assert; enters as a FIGHT, not a victim.
- THE CORRUPT ONE — opens for a price; hatch negotiation first.
- THE CAREFUL ONE — never opens alone: hatch, radio, second officer. No kill window; the answer is SHIFT CHANGE.
- THE LAZY ONE — opens only when the disturbance costs him personally.
- THE BY-THE-BOOK — opens only for protocol's forced triggers (medical, welfare check), always hatch → radio → door.
- SHIFT CHANGE is a bench control too: rotate the guard mid-attempt and the read resets.

## OUTCOMES THE BENCH MUST SHOW
Opens alone (kill window) · opens with backup (abort) · hatch only (try another lure) · ignored (escalate or wait for shift change) · enters fighting (the hard kill). After a successful kill: the sneak — corridor by corridor past the remaining patrol states, out the door. Every beat animated, first person where the main game is first person, no menus inside the attempt.

## VERIFY
From the bench menu: all 10 lures × 8 guards selectable; the outcome matrix matches the design above (smoke never opens to one man; the careful one never opens alone; playing dead always eventually forces at least a hatch check); TypeScript clean, build passes.
