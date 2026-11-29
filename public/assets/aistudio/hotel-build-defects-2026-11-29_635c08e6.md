# HOTEL BUILD — PLAYTEST DEFECTS (Lotty's playtests; his observations outrank all notes)

## Nov 29, 2026 (build from the prompt-only Studio pass, ~10:15 report)

## VISUAL EVIDENCE — Lotty's corridor screenshot, Nov 29 10:16 (compiled at his word, 10:17)
- **BARE CORRIDOR**: white flat walls, plain doors, a carpet runner and ceiling lights — zero texture or detail. This screenshot is the evidence for the INTERIOR DETAIL mandate: corridors and rooms must not ship like this.
- **THE CARRY DOESN'T READ**: the figure ahead carries a body behind the back, but the carried body merges into the carrier — no visible grab, no clear hold, the load doesn't settle or read at distance. This is the evidence for the BODY ANIMATION STANDARD (proper grips, clearer animation).
- **THE GUN IN HAND READS AS A TOY**: bright green, plastic, water-pistol silhouette in the player's view. The weapon in hand must read as a real weapon (the kit's own gun language), not a toy.
- **THE FIGURE'S HEAD/HAIR**: the blond hair reads as a smooth helmet blob — part of the wrong-cast/new-model face-and-hands defect above.
2. **WRONG CAST — NEW MODELS, HANDS + FACES MESSED UP** (Lotty, Nov 29 10:16): the build used the new (MakeHuman) character models; their hands are all messed up and their faces too. Per design canon the Hotel's cast is the OLD models — fix = swap the cast to the old roster, not a MakeHuman repair pass.
1. **GOING DOWNSTAIRS GLITCHES OUT** — descending (stairs, floor transitions downward) breaks/glitches the game. Suspect ground for the hunt (not a diagnosis): the spawn-on-arrival floor wake/sleep system handling downward transitions — floors below waking/sleeping out of order, or a level rebuild firing mid-descent. FIX GATE: a descent test in the checker suite — ride/walk from the top floor to the lobby repeatedly with zero glitch, alongside the existing climb checks. Up was verified (walkable L1–3, maxRiser 0.220m); DOWN was never proven — now it is a named gate.
