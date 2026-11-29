# HOTEL BUILD — PLAYTEST DEFECTS (Lotty's playtests; his observations outrank all notes)

## Nov 29, 2026 (build from the prompt-only Studio pass, ~10:15 report)

## Nov 29, 2026 — PLAYTEST ROUND 2 (Lotty, ~11:55, after playing the build)
3. **STAIRS STILL GLITCHING — EASY ACCESS UP AND DOWN**: the stairs glitch; the requirement is EASY ACCESS both ways — up and down the stair core must be the cleanest, most reliable movement in the building. (Extends defect #1: descent glitch is the same wound, now stated as a positive law — stairs = easy, both directions.)
4. **AUTO-MOUNT GLITCH + TRAVERSAL IS A-BUTTON GATED (Xbox gamepad)** (Lotty, Nov 29 11:55 + 11:59): AS PLAYED, the player glitches up onto EVERY surface he touches — unwanted auto-mounting is the surface glitch he keeps hitting. THE LAW: **only mount if you press A** — otherwise the player stays grounded and surfaces do nothing at all. The A-gate is the cure for the glitch, not just a control scheme: climbing, mounting, and hurdling/vaulting activate ONLY when the player presses A on the Xbox gamepad. NO auto-traversal from walking into an obstacle. CONSECUTIVE HURDLES NEED CONSECUTIVE PRESSES: each hurdle takes its own A press — if the player does not keep pressing A for each respective hurdle, they STOP mounting at that hurdle opportunity and stay grounded. One press, one mount; the chain is earned press by press.

## Nov 29, 2026 — PLAYTEST ROUND 2, continued (Lotty, 11:55)
5. **PHONE ANIMATION STICKS**: the phone animation keeps the player THERE — rooted in place with the phone held at his head; the cycle does not complete and release. The full cycle (grip → ear → talk → HANG UP) must finish, the hand must come down, and control returns to the player. A phone call is not a trap state.
6. **WRONG HANDS — USE THE HANDS ENGINE MODEL**: the build's player hands are not the game's hands. USE THE ACTUAL HAND MODEL FROM THE HANDS ENGINE — the real hand model built for this game — for the phone grip, the body grab, the bag carry, every hand on screen. No placeholder hands, no substitutes.

## Nov 29, 2026 — PLAYTEST ROUND 2, continued (Lotty, 11:55)
7. **FURNITURE PASS — PLACEMENT + DETAIL**: the furniture in each room needs (a) its PLACEMENT refined — arranged the way a room is actually arranged: beds, tables, chairs, wardrobes placed with sense, walkable space preserved, nothing floating, clipping, or parked at random; and (b) its DETAIL punched up — the pieces themselves modeled/textured richer, in the room's red-and-white Soviet register. Every room, not just the showpieces.

## Nov 29, 2026 — PLAYTEST ROUND 2, continued (Lotty, 11:55)
8. **NO GUESTS IN THEIR ROOMS**: the rooms stand EMPTY — the guests who belong to them are not there in play. The guest ecology (every room its guests, counts varying, one answering the door) is absent from the build as played. A hotel of empty rooms is the one thing this game cannot be.

## Nov 29, 2026 — PLAYTEST ROUND 2, continued (Lotty, 11:56)
9. **BODY BAG — PUNCH IT UP**: the body bag itself needs the detail pass: real bag material and sheen, the body's form reading through it, the zipper and seams modeled — a bag that looks like what it is, not a black capsule. AND THE ANIMATION USES **OUR HANDS** (Lotty, Nov 29 11:56): the body-bag set — rolling it out, lifting him in, the full-length zip — is performed with the Hands Engine hand model (see #6), hands gripping, pulling, and zipping for real. AND THE GUN IS PUT AWAY FOR IT (Lotty, Nov 29 11:56): the body-bag animation plays with weapons holstered — both hands belong to the work. Same law as the bag carry: body work means guns away. OBSERVED SYMPTOM (Lotty, Nov 29 11:56): in the build as played, the bag was just ON TOP OF the gun — weapon still out, bag overlapping it. That layering is exactly what the gun-away law kills.
10. **ANIMATION IS STATIC**: the animation reads STATIC — stiff poses sliding instead of living motion. Movement must actually move: weight, follow-through, secondary motion in the carries, the walk, the reactions. A pose is not an animation.

## Nov 29, 2026 — PLAYTEST ROUND 2, continued (Lotty, 11:56)
11. **HOTEL REALISM PASS — PUNCH IT UP**: the hotel as a whole needs to be MORE REALISTIC: believable architecture and proportions, real materials (concrete, stone, brass, worn wood, glass), light that behaves like light, age and wear where a decades-old building wears. The red-and-white 70s Soviet grandeur stays — grounded in realism instead of flat surfaces. This is the umbrella pass over the bare-corridor evidence below: the building must read as a place that exists.

## Nov 29, 2026 — PLAYTEST ROUND 2, continued (Lotty, 12:07)
13. **RANDOM OPEN WALLS**: some walls in the build are just OPEN — randomly missing/gapped wall sections. Walls must be solid everywhere: an open wall is broken geometry, and it silently breaks the honest-sightlines law the whole building runs on. Checker gate: a wall-integrity pass — every room enclosed, every sightline that should stop, stopping.

## Nov 29, 2026 — PLAYTEST ROUND 2, continued (Lotty, 12:09)
14. **NPCs GLITCH THROUGH THE STAIRS**: hotel staff and other people clip/glitch straight through the stair geometry instead of climbing it. NPCs must WALK the stairs — real stair locomotion, feet on the steps, up and down, the same core the player uses. Nobody ghosts through the building's spine.
15. **FIRST-PERSON STAIR CAMERA**: the player needs a walk-up / walk-down STAIRS ANIMATION for the first-person camera — the view rising and settling step by step, the felt rhythm of climbing and descending in your own body. Stairs you can feel, not a smooth ramp-glide.

## STANDING LAW (Lotty, Nov 29 11:57)
12. **NO MORE BLOCKS**: no block models anywhere — no blocky preset people, no blocky stand-ins for props or furniture. Everything that appears in this game is modeled like the thing it is. Blocks are not a style here; they are a defect wherever they appear.

## VISUAL EVIDENCE — Lotty's corridor screenshot, Nov 29 10:16 (compiled at his word, 10:17)
- **BARE CORRIDOR**: white flat walls, plain doors, a carpet runner and ceiling lights — zero texture or detail. This screenshot is the evidence for the INTERIOR DETAIL mandate: corridors and rooms must not ship like this.
- **THE CARRY DOESN'T READ**: the figure ahead carries a body behind the back, but the carried body merges into the carrier — no visible grab, no clear hold, the load doesn't settle or read at distance. This is the evidence for the BODY ANIMATION STANDARD (proper grips, clearer animation).
- **THE GUN IN HAND READS AS A TOY**: bright green, plastic, water-pistol silhouette in the player's view. The weapon in hand must read as a real weapon (the kit's own gun language), not a toy.
- **THE FIGURE'S HEAD/HAIR**: the blond hair reads as a smooth helmet blob — part of the wrong-cast/new-model face-and-hands defect above.
2. **WRONG CAST — NEW MODELS, HANDS + FACES MESSED UP** (Lotty, Nov 29 10:16): the build used the new (MakeHuman) character models; their hands are all messed up and their faces too. Per design canon the Hotel's cast is the OLD models — fix = swap the cast to the old roster, not a MakeHuman repair pass. SHARPENED (Lotty, Nov 29 11:55): USE **OUR CHARACTERS** — the game's own character roster — and **NOT THE BLOCK MODELS**: no blocky preset figures anywhere in this building. The people in the hotel are our people, modeled like people. FINAL FORM (Lotty, Nov 29 11:57): our characters **WITH THE FABRIC** — dressed, clothing/fabric on every character, real outfits for guests, staff, security, maids — and **NOT MAKEHUMAN**: MakeHuman bodies are excluded from this game entirely, clothed or not.
1. **GOING DOWNSTAIRS GLITCHES OUT** — descending (stairs, floor transitions downward) breaks/glitches the game. Suspect ground for the hunt (not a diagnosis): the spawn-on-arrival floor wake/sleep system handling downward transitions — floors below waking/sleeping out of order, or a level rebuild firing mid-descent. FIX GATE: a descent test in the checker suite — ride/walk from the top floor to the lobby repeatedly with zero glitch, alongside the existing climb checks. Up was verified (walkable L1–3, maxRiser 0.220m); DOWN was never proven — now it is a named gate.
