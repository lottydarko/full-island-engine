# STUDIO FOLLOW-UP — THE HOTEL, CONSOLIDATED (Nov 29, 2026, morning session)

Everything below is Lotty's word from one session. Where it conflicts with the earlier hotel brief or addendum, THIS document wins. The full brief and addendum live in the Drive incubator ("studio-build-minigame-expansion-2026-11-29.md", "studio-ADDENDUM-hotel-2026-11-29.md") — read them; they never reached the first build.

## 1. TRAVERSAL (consolidated spec attached separately — supersedes the two earlier traversal follow-ups)
Height tiers are the base rule: knee step-over, waist vault, chest scramble with NO two-hand pull, full climb only above shoulder. The wall-contact window applies only to full-climb ledges and wall-run walls.

## 2. THE BUILDING
- THE STAIRS ALWAYS WORK. Never blocked, broken, or barricaded. Difficulty never comes from stairs failing — it comes from who is on them and the cost of being seen using them. The ledge/annex weave is a choice, not a rescue.
- THE STAIRWELL IS STAFFED: sometimes security on patrol, sometimes maids working the stairs, sometimes nobody. A maid is a witness with somewhere to be; security is a question with a uniform.
- THE ELEVATOR IS IN: a working cab — called, ridden, waited for. Fast, enclosed, and the bell tells the building you're coming.
- THE LOBBY IS FANCY: high ceiling, chandeliers, polished stone and brass, red carpet, the concierge's desk staged like an altar. The hotel's face — and the room where being watched matters most.
- INTERIOR DETAIL in every room: wallpaper and stains, worn carpet, furniture with weight, a bathroom, light from somewhere, and the guest's traces (luggage, clothes, bottles). No two rooms read the same; altitude is class inside too — never confuse the second floor with the penthouse. Red-and-white Soviet bones throughout.

## 3. ROOMS, DOORS, GUESTS, REACTIONS
- 100 rooms, 100 WORKING DOORS: open, close, knock, left open, broken. Each with its room number.
- GUEST COUNTS VARY per room: a single man, a couple, a party, nobody. Every system reads the real count.
- ONE PERSON ANSWERS THE DOOR, however many are inside. The rest are sound through the wood — and consequence.
- REACTIONS ARE PROGRAMMED: weapon seen → alarm; shot through a wall → the stir; the concierge's call-out → a floor of doors closing. Honest sightlines and through-wall sound govern all of it — nobody sees or hears through what they couldn't.
- PEOPLE INVESTIGATE BODIES: a person who finds one stops, approaches, checks it — a real beat of curiosity before the scream or the run. Investigation is time: occupied, back turned, before any report starts.

## 4. BODIES
- DROP A BODY ANYWHERE: where it lies, a corridor, a room. Free, instant, exactly as discoverable as where you left it.
- The BODY BAG into a closet is the slow, safe option. Dragging one to your room and THROWING IT OUT THE WINDOW is there if you want it — gone from the building; the city remembers (paper prints, radio mentions).
- BODY ATTENTION: bodies lying around draw people, talk, and eventually the POLICE — who then QUESTION PEOPLE ALL OVER the hotel. Everything anyone saw gets said to a uniform. No rule forbids leaving bodies; the building bills you for it.

## 5. ANIMATION & THE GOODS — SEEN, NOT MENUED
- BODY ANIMATION STANDARD: clearer animations, and in the drag and the BEHIND-THE-BACK carry the player's hands PROPERLY GRAB the dead character — real grips (wrists, arms, collar), fingers closed, weight shifting against the hold. No floating hands. If the hands aren't visibly holding him, it's not done.
- BAG CARRY — OVER THE SHOULDER: a body bag or cocaine bag is carried like a trash bag over the shoulder — hand up GRIPPING the bag's gathered neck, load riding the back, the walk dipped and swaying with the weight. THE GUN IS PUT AWAY for the entire carry; drawing means setting the bag down first.
- PHONE — THE FULL CYCLE: hand grips the handset → receiver up TO HIS EAR → he TALKS → he HANGS UP, receiver back on the cradle, hand lets go. Every call, start to finish.
- THE GOODS ARE VISUAL: the body bag zipping around a visible body; the cocaine as bulk, piles on the scale, portions, filled baggies; the count as two physical STACKS of bills on the table, his share and yours. If the player can't see it, it isn't in the game.

## 6. DEFECTS — FIX FIRST
- GOING DOWNSTAIRS GLITCHES OUT (playtest, this build). Up was checker-proven; down never was. FIX GATE: a descent test in the suite — top floor to lobby, repeatedly, stairs and elevator, zero glitch — reported with numbers like the LOS and soak checks.
- WRONG CAST (playtest, this build): the build used the NEW character models — and their HANDS ARE ALL MESSED UP AND THEIR FACES TOO. This game's cast is the OLD (pre-MakeHuman) character models BY DESIGN — the hotel's guests, staff, shooters, and dead are the old roster. Swap the cast to the old models; do NOT spend this pass repairing the new models' hands and faces for the Hotel — they were never supposed to be in this building.

## 7. PLAYTEST ROUND 2 (Nov 29, ~11:55 — Lotty, after playing the build)
- STAIRS = EASY ACCESS UP AND DOWN: the stair core must be the cleanest, most reliable movement in the building, both directions (the descent glitch is defect #1; this is its positive form).
- TRAVERSAL IS A-BUTTON GATED (Xbox gamepad): climbing, mounting, and hurdling/vaulting fire ONLY on an A press — never automatically from walking into an obstacle. Each hurdle takes its OWN press: no continued pressing, no chain — the player stops mounting at that hurdle opportunity. One press, one mount.

## 8. ROUND 2 + THE SYSTEMS BURST (Nov 29, 11:55–12:04 — full text in the addendum, the rooms follow-up, and the defect log; this is the index)
- CONTROLS: stairs = easy access UP AND DOWN. Traversal is A-BUTTON GATED on the Xbox controller — no press, no mount, and no glitching up surfaces (the auto-mount surface glitch is defect #4). Each hurdle takes its own press.
- PHONE: the animation currently STICKS (player rooted, phone at head) — the full cycle must complete and release. All player hands = THE HANDS WE MADE (Hands Engine model): phone, grabs, carries, the body-bag set.
- CAST: OUR CHARACTERS, WITH THE FABRIC — dressed. NOT MakeHuman, NOT block models. NO MORE BLOCKS anywhere, for anything.
- ROOMS AS PLAYED: no guests were in their rooms (defect #8) — the ecology must actually populate. Furniture: placement refined + detail punched up, every room. The hotel overall: MORE REALISTIC — real materials, proportions, light, wear.
- BODY BAG: punched up (material, form, zipper, seams); its animation uses OUR HANDS with the GUN PUT AWAY (as played, the bag sat on top of the gun — defect #9). Animation in general must stop being STATIC — weight and follow-through.
- LOADOUT: 1 = hands, 2 = pistol, 3 = flashlight. That is all.
- THE MANAGER RULE: gun out around staff or guests → they run DOWNSTAIRS and tell the manager.
- THE TAKEOVER: killing everyone and taking the hotel is possible — and nearly impossible, because a found body sends someone to the front desk and the police get called.
- DISPOSAL, THE FULL LADDER: drop anywhere → bag it (placeable ANYWHERE, pile them in your room freely) → out the window onto THE STREET (streets on all sides; bags pile visibly; clear them fast or a cop stops by / the manager calls the cops) → THE DUMPSTER (the only true disposal; hides longer; a finder like the maid tells the HOTEL MANAGER) → FIRE or THE RIVER (longest karma; still bites; heavy police surveillance when it lands, which is only every once in a while).
- THE STREETS CARRY TRAFFIC on each side of the building — moving cars on every face; a street pile has headlights sweeping over it all night. THE STAIRWELL is SPACIOUS AND ELEGANT: wide flights, real landings, a RAILING along the flights, easy up and down — a grand hotel's stair core, not a shaft.
- THE PERIMETER: beyond the streets, THE HIGHWAY is restricted — sniped on sight, no warning, police standing guard. The honest edge of the world.
- POLICE ON FOOT: for every tier, police walk the building talking to people; if they get ahold of you, they TALK to you. REFUSE → arrested → taken to YOUR ROOM → investigated (the room is the evidence) → FOUND GUILTY → shot by a firing squad in your hotel room — OR thrown out your window by a group of men and shot in the face at the bottom by the man waiting there. ALL OF IT ANIMATED — no text screen, no fade.

## 9. COMPILE #3 + #4 (Nov 29, 12:04–12:08 — full text in the addendum and the rooms follow-up)
- DOOR STATES ROLL RANDOM: locked, open, or unlocked-but-closed; you learn by the handle, and the handle is a sound in a quiet building.
- GUESTS ARE IN THEIR ROOMS (the fix owed, defect #8) — and sometimes OUTSIDE them: corridors, landings, the lobby, the street, under open-space rules.
- THE DEAL SEQUENCE: knock (our hands, knuckles on wood) → THE WAIT, an unskippable animation at the door → invited in → CLOSE THE DOOR BEHIND YOU → the deal done MANUALLY inside, by hand.
- NUMBERS GUIDE: door numbers and spoken addresses are the navigation system. No waypoints, no pins.
- BAGS: placeable anywhere; the named HIDING SPOTS (closets, your room, the dumpster, the last tier) are GUARANTEED concealment until their clocks run out — anywhere else is just a bag in the open.
- THE FIRE TIER has its place: a burning spot NEAR THE DUMPSTER. Burning there clears the evidence completely; its exposure is the street's own drifters — a witness who gets away reports you by face.
- DEFECT #13: RANDOM OPEN WALLS — wall sections missing at random. Walls are solid everywhere; a wall-integrity checker is the gate, because open walls silently break the sightlines law.
- THE SNATCH: some guests are RIVAL MOBS, and it's a real setup — the call sounds exactly like a regular customer call. Invited in, snatched in the room, fight your way out, and their men flood in from the whole floor: a FIREFIGHT ON THAT ENTIRE LEVEL. Random, and rare — most knocks are business, which is why the one that isn't works. The building's attention systems price the aftermath.

## 10. COMPILE #5 (Nov 29, 12:09 — defect log #14, #15)
- NPCs WALK THE STAIRS: staff and guests currently glitch straight through the stair geometry. Real stair locomotion for every NPC — feet on the steps, up and down, on the same core the player uses.
- FIRST-PERSON STAIR CAMERA: a walk-up / walk-down stairs animation for the player's camera — the view rising and settling step by step. Stairs you can feel in your own body, not a ramp-glide.

## STANDING
- src/fps/ FROZEN. Report tests and counts, not intentions.
