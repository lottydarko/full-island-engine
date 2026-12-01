# STUDIO BRIEF — Shadow Walkers (for Google AI Studio, Draft 3 desk)
## Dual-layer prompt: Lotty's simulation language on top, Muse's Builder's Notes underneath.
## Iterate in rounds against the render. Lotty's eye is the gate.

---

There is a room on every floor of the warehouse where the lights never worked right, and something lives in it that used to be a person.

It stands in the dark the way a hole stands in a wall. It does not reflect the room — it eats the light that reaches it, so what you see is not a body lit badly but a person-shaped absence, darker than the darkness around it, with edges your eyes keep sliding off. The only color it owns is red. Two red eyes burn in the head — not bright, not kind, just lit, like coals that never went out — and red is what comes out of it when you hurt it. That is how you read it: the black tells you nothing, so the blood tells you everything. A wounded one crosses the room and leaves its red behind it on the floor.

It was starved before it was this. The torso is a ribcage with skin pulled over it, nothing wasted, nothing spare. The arms are wrong — too long, too thin, hanging past where arms should end, and they never rest. The hands are the first thing you notice and the thing you cannot stop noticing: the fingers fidget constantly, tapping and curling and worrying at the air, antsy, restless, alive with a nervous energy the rest of the body does not share. Even when the creature is perfectly still — and it can be perfectly, patiently still — the hands keep moving, like it is counting something only it can hear.

The head does not sit right. It lolls on the neck, heavy, and it turns — slowly, continuously, revolving around and around past where a neck should stop, the red eyes sweeping the room like a lighthouse nobody built. One shoulder sits lower than the other. The spine is twisted the way a wet rope twists. Nothing about it is symmetrical, because nothing about what happened to it was gentle.

When it comes for you it does not always walk. It drops. All fours, limbs splayed wide, and it scuttles — fast, low, wrong — and your brain keeps trying to file it as an animal or an insect and failing, because the proportions never stop being human: a starved person with arms and legs too long, moving the way a spider moves. That mismatch is the horror. It is never a creature. It is always a person, moving wrong.

And when you kill it, the dark lets go. The black drains off the body the way water runs off a stone, and underneath is just a person again — skin, cloth, a face — lying in the light like anyone else you have killed in this war. A beat of that. Just long enough to understand what it was. Then the blood comes, all at once, the splatter it was holding in while it was a shadow. They were people. The kill reveals it.

Build this creature the way the guns and gloves in this project were built: from code, from the body we already have, bent and starved and darkened — never imported. It lives in the dark rooms. In the dark version of this game, it is not a guest in those rooms. It is the population.

---

## BUILDER'S NOTES (Muse — machine layer, not simulation prose)

**What this brief is for:** Studio (Draft 3) iterates the walker's LOOK and pose language against renders, on top of the existing zombie rig. The walker's game code (class, behavior, death law wiring) is Antigravity's deliverable — see the Agy brief below. Studio does not write game logic here; Studio makes the creature READ right, the same way the guns/gloves were made: prompt, render, look, prompt again.

**Source of truth (Lotty's words are law):**
- Spec: `~/workspace/time-travel-fps/shadow-walker-spec-2026-11-30.md` — ruled traits ONLY. The spec's section "Pitched by Muse, NOT yet ruled" (head-stop tell, finger-tapping audio, wounded retreat, death fold) is NOT law — do not build or imply those.
- Agy brief (code deliverables): `~/workspace/time-travel-fps/agy-brief-walker-menu-horror-2026-11-30.md`

**Base that already exists (Muse's freakish pass, commit pending on main after b66cbf2):**
- The warehouse zombies run the PROCEDURAL rig: `src/sim/proceduralZombies.ts` + `src/sim/proceduralZombieSkin.ts` (the GLB system in `zombieSystem.ts` is NOT the warehouse rig).
- Muse's pass already bent that rig: spawn-time pivot-scale deform (animation writes rotations only, so spawn scales persist) — thin stretched limbs, asymmetric leg/arm lengths, pinched torso, dropped shoulder, twisted spine (`spineTwist`), heavier head loll (`lollMul`), plus grime/contrast punch-up in the skin painter. The walker takes this deform FURTHER, it does not start from a clean rig.
- Grounding law already solved: `animateLivingZombie` computes pelvis height analytically; per-leg length factors (`legLenL/legLenR`) feed that math. Any Studio pose work must preserve floor-exact feet.

**Visual targets (mockups — Lotty approved these, "perfect"):**
- `~/workspace/imagine_media/media-generation-shadow-walker-1-standing-0-1ef6cceb-1a79-426d-a71b-66b6a66444b6.webp` — single walker, dark room
- `~/workspace/imagine_media/media-generation-shadow-walker-3-pair-dark-aisl-0-98045393-8d2c-41f4-8f72-85880d575cf7.webp` — pair in a dark aisle
- `~/workspace/imagine_media/media-generation-shadow-walker-sketch-sheet-0-6106ef82-d537-45fe-95ea-6a17f086da0e.webp` — silhouette studies
- `~/workspace/imagine_media/media-generation-shadow-walker-sketch-crawl-0-544c462a-6f7e-4686-a748-6c0e7ef5f3af.webp` — spider-crawl studies, red eyes
- `~/workspace/imagine_media/media-generation-shadow-walker-sketch-revert-0-049eec95-46c8-4e95-9353-2601f0944618.webp` — 3-panel death-revert (black → human → splatter)

**Hard constraints for any Studio output:**
- NO new imported models, ever. The walker is the existing zombie rig, bone-bent. Imports arrive with broken texture paths, wrong scale, and no environment light (proven on the Babylon port).
- The black is a MATERIAL, not a texture: unlit, flat, light-eating (MeshBasicMaterial #000 family). Do not paint black onto the skin canvas.
- The ONLY colors on the living walker are red: the eyes and its blood. No other accent, no clothing color, no rim light tint.
- Eyes must read in a dark room at distance: emissive-style red + a soft additive glow sprite. NO PointLight per walker (Chromebook budget).
- Fingers: the rig has NO finger bones. Antsy hands need small two-segment finger pivots added under each elbow pivot at the palm position (hand mesh sits at elbow-space (0, −0.29, 0.01)). Studio pose studies should treat the hands as a separate articulated layer.
- Death law is a material event, not an animation: black swaps back to the rig's own skin/cloth materials, eyes die, THEN the blood burst fires. Studio's revert panels (sketch-revert mockup) are the timing reference: revert first, splatter after — never simultaneous.
- Chromebook-safe: 2 walkers per dark room, 1 dark room per floor, 3 floors. Shared materials/geometries only.

**Do-not-touch list:**
- Do not modify the zombie class itself — zombies stay their own class with Muse's freakish edits; walkers are a separate class on the same rig.
- Do not touch the warehouse war director's elevator gate accounting, the cover/peek law, the cigarette system, or camera blood (all locked in earlier passes tonight).
- Do not smooth the walker toward photoreal. The crunchy retro rendering is the rot; lean into it.
- Grand Archive is a DIFFERENT game: its "no yellow eyes" law does not apply here — this game's walker eyes are RED by Lotty's ruling. Do not conflate the two games' canon.

**Iteration protocol:** each Studio round ships stills (standing in dark room / crawl / revert mid-frame) for Lotty's eye before the next round. No stills, no seal.
