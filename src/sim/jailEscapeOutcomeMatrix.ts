import type { NpcWeaponClass } from './behaviorPoseLayers';
import type { OutfitStyleType } from './humanCharacter';

export type JailLureId =
  | 'fake_illness'
  | 'chest_play'
  | 'seizure'
  | 'playing_dead'
  | 'flood_cell'
  | 'noise_play'
  | 'crazy_act'
  | 'snitch_play'
  | 'small_ask'
  | 'smoke';

export type JailGuardId =
  | 'soft'
  | 'rookie'
  | 'scared'
  | 'bully'
  | 'corrupt'
  | 'careful'
  | 'lazy'
  | 'by_the_book';

export type JailOutcomeKind =
  | 'opens_alone'
  | 'opens_with_backup'
  | 'hatch_only'
  | 'ignored'
  | 'enters_fighting';

export interface JailLureSpec {
  id: JailLureId;
  index: number;
  label: string;
  shortLabel: string;
  description: string;
  inmateLine: string;
  isLoud: boolean;
  isMedicalOrWelfare: boolean;
}

export interface JailGuardSpec {
  id: JailGuardId;
  index: number;
  label: string;
  shortLabel: string;
  temperament: string;
  outfit: OutfitStyleType;
  npcClass: NpcWeaponClass;
  variantIdx: number;
  coatColorHex: string;
}

export interface JailOutcomeRead {
  lureId: JailLureId;
  guardId: JailGuardId;
  outcome: JailOutcomeKind;
  outcomeLabel: string;
  summary: string;
  usesHatchFirst: boolean;
  usesRadio: boolean;
  guardKneels: boolean;
  fastSloppyEntry: boolean;
  guardBoltsOnNoise: boolean;
  hatchDialogue: string;
  entryDialogue: string;
}

export const JAIL_LURES: readonly JailLureSpec[] = [
  {
    id: 'fake_illness',
    index: 1,
    label: 'Fake Illness',
    shortLabel: '1. Illness',
    description: 'Stomach cramps, retching, curled on the cell concrete.',
    inmateLine: 'Ugh… my stomach— guard, I’m throwing up blood…',
    isLoud: false,
    isMedicalOrWelfare: true,
  },
  {
    id: 'chest_play',
    index: 2,
    label: 'The Chest Play',
    shortLabel: '2. Chest',
    description: '“Can’t breathe,” clutching the chest, dropping to the floor.',
    inmateLine: 'Can’t… breathe… my chest— help—',
    isLoud: false,
    isMedicalOrWelfare: true,
  },
  {
    id: 'seizure',
    index: 3,
    label: 'The Seizure',
    shortLabel: '3. Seizure',
    description: 'Violent shaking on the floor, then sudden stillness.',
    inmateLine: 'Hh-hhk—',
    isLoud: false,
    isMedicalOrWelfare: true,
  },
  {
    id: 'playing_dead',
    index: 4,
    label: 'Playing Dead',
    shortLabel: '4. Dead',
    description: 'Flat and motionless for a long time; forces a welfare check.',
    inmateLine: '',
    isLoud: false,
    isMedicalOrWelfare: true,
  },
  {
    id: 'flood_cell',
    index: 5,
    label: 'Flood the Cell',
    shortLabel: '5. Flood',
    description: 'Blocked sink overflowing; cold water creeping under the steel door.',
    inmateLine: 'Pipe’s burst! Floor’s flooding out here!',
    isLoud: false,
    isMedicalOrWelfare: false,
  },
  {
    id: 'noise_play',
    index: 6,
    label: 'The Noise Play',
    shortLabel: '6. Noise',
    description: 'Relentless banging on steel and screaming without stop.',
    inmateLine: 'HEY! OPEN THIS DOOR! RIGHT NOW!',
    isLoud: true,
    isMedicalOrWelfare: false,
  },
  {
    id: 'crazy_act',
    index: 7,
    label: 'The Crazy Act',
    shortLabel: '7. Crazy',
    description: 'Fighting and shouting at a cellmate who isn’t there.',
    inmateLine: 'Get off my bunk! I told you— touch me again!',
    isLoud: true,
    isMedicalOrWelfare: false,
  },
  {
    id: 'snitch_play',
    index: 8,
    label: 'The Snitch Play',
    shortLabel: '8. Snitch',
    description: 'Quiet, close to the hatch: “get me the sergeant, I’ll talk.”',
    inmateLine: 'Psst… get me the sergeant. I’ll talk about the truck.',
    isLoud: false,
    isMedicalOrWelfare: false,
  },
  {
    id: 'small_ask',
    index: 9,
    label: 'The Small Ask',
    shortLabel: '9. Ask',
    description: 'Calm tap on the hatch for water, medication, or a blanket.',
    inmateLine: 'Boss… just a cup of water or my pills. Please.',
    isLoud: false,
    isMedicalOrWelfare: false,
  },
  {
    id: 'smoke',
    index: 10,
    label: 'Smoke',
    shortLabel: '10. Smoke',
    description: 'Something smoldering in the corner; brings everyone, never one man alone.',
    inmateLine: 'Fire! Smoke in the cell— I can’t see!',
    isLoud: true,
    isMedicalOrWelfare: false,
  },
];

export const JAIL_GUARDS: readonly JailGuardSpec[] = [
  {
    id: 'soft',
    index: 1,
    label: 'The Soft One',
    shortLabel: 'Soft',
    temperament: 'Opens because he cares. Alone, close, kneels — silent kill lives here.',
    outfit: 'transit_security',
    npcClass: 'police_officer',
    variantIdx: 2,
    coatColorHex: '#28394c',
  },
  {
    id: 'rookie',
    index: 2,
    label: 'The Rookie',
    shortLabel: 'Rookie',
    temperament: 'Opens because he panics by the book. Alone, fast, sloppy.',
    outfit: 'transit_security',
    npcClass: 'police_officer',
    variantIdx: 12,
    coatColorHex: '#33485c',
  },
  {
    id: 'scared',
    index: 3,
    label: 'The Scared One',
    shortLabel: 'Scared',
    temperament: 'Opens fearing a death on his shift; jumpy — loud noise and he bolts and calls it in.',
    outfit: 'transit_security',
    npcClass: 'police_officer',
    variantIdx: 7,
    coatColorHex: '#2e3846',
  },
  {
    id: 'bully',
    index: 4,
    label: 'The Bully',
    shortLabel: 'Bully',
    temperament: 'Opens to assert dominance; enters as a FIGHT, not a victim.',
    outfit: 'soviet_soldier',
    npcClass: 'mob_muscle',
    variantIdx: 20,
    coatColorHex: '#252a2e',
  },
  {
    id: 'corrupt',
    index: 5,
    label: 'The Corrupt One',
    shortLabel: 'Corrupt',
    temperament: 'Opens for a price; hatch negotiation first.',
    outfit: 'transit_security',
    npcClass: 'police_officer',
    variantIdx: 16,
    coatColorHex: '#262b34',
  },
  {
    id: 'careful',
    index: 6,
    label: 'The Careful One',
    shortLabel: 'Careful',
    temperament: 'Never opens alone: hatch, radio, second officer. Answer is SHIFT CHANGE.',
    outfit: 'soviet_soldier',
    npcClass: 'police_officer',
    variantIdx: 14,
    coatColorHex: '#1d2834',
  },
  {
    id: 'lazy',
    index: 7,
    label: 'The Lazy One',
    shortLabel: 'Lazy',
    temperament: 'Opens only when the disturbance costs him personally.',
    outfit: 'transit_security',
    npcClass: 'police_officer',
    variantIdx: 8,
    coatColorHex: '#363b42',
  },
  {
    id: 'by_the_book',
    index: 8,
    label: 'The By-the-Book',
    shortLabel: 'By-Book',
    temperament: 'Opens only for protocol forced triggers (medical, welfare check); hatch → radio → door.',
    outfit: 'soviet_soldier',
    npcClass: 'police_officer',
    variantIdx: 15,
    coatColorHex: '#1f2b38',
  },
];

const OUTCOME_LABELS: Record<JailOutcomeKind, string> = {
  opens_alone: 'Opens Alone (Kill Window)',
  opens_with_backup: 'Opens With Backup (Abort)',
  hatch_only: 'Hatch Only (Try Another Lure)',
  ignored: 'Ignored (Escalate / Shift Change)',
  enters_fighting: 'Enters Fighting (Hard Kill)',
};

type MatrixCell = {
  outcome: JailOutcomeKind;
  summary: string;
  usesHatchFirst?: boolean;
  usesRadio?: boolean;
  guardKneels?: boolean;
  fastSloppyEntry?: boolean;
  guardBoltsOnNoise?: boolean;
  hatchDialogue?: string;
  entryDialogue?: string;
};

const MATRIX: Record<JailLureId, Record<JailGuardId, MatrixCell>> = {
  fake_illness: {
    soft: {
      outcome: 'opens_alone',
      guardKneels: true,
      summary: 'Soft guard opens alone, steps close, and kneels beside retching inmate — clean silent kill window.',
      hatchDialogue: 'Hey — hold on, I’m coming in.',
      entryDialogue: 'Easy, breathe slow… let me look at you.',
    },
    rookie: {
      outcome: 'opens_alone',
      fastSloppyEntry: true,
      guardKneels: true,
      summary: 'Rookie panics over sick call, unlocks fast and sloppy without checking angles — open kill window.',
      hatchDialogue: 'Uh— stay right there! Opening cell!',
      entryDialogue: 'What’d you swallow?! Sit up!',
    },
    scared: {
      outcome: 'opens_alone',
      guardKneels: true,
      summary: 'Scared guard fears a death on his shift, opens alone on edge — silent kill window.',
      hatchDialogue: 'Don’t you die on my shift…',
      entryDialogue: 'Hey! Answer me— are you breathing?!',
    },
    bully: {
      outcome: 'enters_fighting',
      summary: 'Bully unlocks to punish a faker and enters swinging — no easy kneel, hard close-quarters fight.',
      hatchDialogue: 'Fake sick on my block? Watch this.',
      entryDialogue: 'Get off the floor before I drag you up!',
    },
    corrupt: {
      outcome: 'hatch_only',
      usesHatchFirst: true,
      summary: 'Corrupt guard peers through the hatch and refuses to unlock without payment.',
      hatchDialogue: 'Doctor costs extra, inmate. What’ve you got?',
      entryDialogue: '',
    },
    careful: {
      outcome: 'opens_with_backup',
      usesHatchFirst: true,
      usesRadio: true,
      summary: 'Careful guard checks hatch, calls second officer on radio, and opens covered — forced abort.',
      hatchDialogue: 'Stay visible on the floor. Calling two-man check.',
      entryDialogue: 'Hands where we see them! Both of us in.',
    },
    lazy: {
      outcome: 'ignored',
      summary: 'Lazy guard dismisses retching from down the hall and stays anchored at his corridor beat.',
      hatchDialogue: '',
      entryDialogue: '',
    },
    by_the_book: {
      outcome: 'opens_alone',
      usesHatchFirst: true,
      usesRadio: true,
      guardKneels: true,
      summary: 'Protocol medical trigger: hatch check → radio log → unlocks door for medical verify.',
      hatchDialogue: 'Medical complaint logged. Standby at hatch.',
      entryDialogue: 'Control, entering cell three for medical check.',
    },
  },
  chest_play: {
    soft: {
      outcome: 'opens_alone',
      guardKneels: true,
      summary: 'Soft guard hears gasping, rushes in alone, and kneels right beside chest — silent kill window.',
      hatchDialogue: 'Cardiac?! Hold on, unlocking now!',
      entryDialogue: 'Look at me— deep breath, I’ve got you.',
    },
    rookie: {
      outcome: 'opens_alone',
      fastSloppyEntry: true,
      guardKneels: true,
      summary: 'Rookie panics at cardiac distress, whips key in sloppy and rushes straight into reach.',
      hatchDialogue: 'Chest pain?! Unlocking— don’t move!',
      entryDialogue: 'Hey! Stay awake, man!',
    },
    scared: {
      outcome: 'opens_alone',
      guardKneels: true,
      summary: 'Scared guard panics over a fatal shift incident, unlocks solo and leans in nervously.',
      hatchDialogue: 'Not a heart attack, not tonight—',
      entryDialogue: 'Speak to me! Don’t close your eyes!',
    },
    bully: {
      outcome: 'enters_fighting',
      summary: 'Bully storms in thinking it’s a stunt and comes forward with fists raised — hard kill.',
      hatchDialogue: 'Nice theater. Let’s test your ribs.',
      entryDialogue: 'Stand up and breathe on your feet!',
    },
    corrupt: {
      outcome: 'hatch_only',
      usesHatchFirst: true,
      summary: 'Corrupt guard checks hatch, laughs off the acting, and asks for a cut before calling medics.',
      hatchDialogue: 'Breathe through your nose unless you’re paying.',
      entryDialogue: '',
    },
    careful: {
      outcome: 'opens_with_backup',
      usesHatchFirst: true,
      usesRadio: true,
      summary: 'Careful guard never opens alone: hatch → radio → second officer covers the threshold.',
      hatchDialogue: 'Keep hands clear of chest. Two-man medical entry.',
      entryDialogue: 'Hold still! Two officers entering.',
    },
    lazy: {
      outcome: 'hatch_only',
      usesHatchFirst: true,
      summary: 'Lazy guard cracks the hatch annoyed and tells the inmate to sit against the wall.',
      hatchDialogue: 'Stop whining. Sit up by the bunk.',
      entryDialogue: '',
    },
    by_the_book: {
      outcome: 'opens_alone',
      usesHatchFirst: true,
      usesRadio: true,
      guardKneels: true,
      summary: 'Protocol medical trigger: hatch → radio log → door unlocked for chest check.',
      hatchDialogue: 'Possible cardiac. Logging time on radio.',
      entryDialogue: 'Control, cell three unlocked for medical protocol.',
    },
  },
  seizure: {
    soft: {
      outcome: 'opens_alone',
      guardKneels: true,
      summary: 'Soft guard unlocks fast to cushion inmate’s head when shaking stops — close silent kill.',
      hatchDialogue: 'Seizure! Hang on— I’m opening!',
      entryDialogue: 'Hold his head— hey, can you hear me?',
    },
    rookie: {
      outcome: 'opens_alone',
      fastSloppyEntry: true,
      guardKneels: true,
      summary: 'Rookie sees stillness after convulsions, panics sloppy, and kneels without watching hands.',
      hatchDialogue: 'He stopped shaking— unlocking now!',
      entryDialogue: 'Wake up! Pulse check—',
    },
    scared: {
      outcome: 'opens_alone',
      guardKneels: true,
      summary: 'Scared guard freezes at seizure then bolts in fearing he just watched someone die.',
      hatchDialogue: 'Oh no— he’s not moving…',
      entryDialogue: 'Don’t be dead, please don’t be dead—',
    },
    bully: {
      outcome: 'enters_fighting',
      summary: 'Bully steps in aggressively to kick/shove the inmate awake — enters fighting.',
      hatchDialogue: 'Quit twitching on the concrete.',
      entryDialogue: 'On your feet! Knock off the show!',
    },
    corrupt: {
      outcome: 'opens_alone',
      usesHatchFirst: true,
      summary: 'Corrupt guard checks hatch first; sudden stillness forces him inside solo to shake down the body.',
      hatchDialogue: 'Hey— quit flopping… hey! Answer!',
      entryDialogue: 'If you kicked it, I’m checking your pockets first.',
    },
    careful: {
      outcome: 'opens_with_backup',
      usesHatchFirst: true,
      usesRadio: true,
      summary: 'Careful guard sees seizure through hatch, radios second officer, never steps in alone.',
      hatchDialogue: 'Seizure post-ictal. Requesting backup at cell three.',
      entryDialogue: 'Covered! Check him while I watch his hands.',
    },
    lazy: {
      outcome: 'hatch_only',
      usesHatchFirst: true,
      summary: 'Lazy guard peers through the hatch until shaking stops, slaps the steel, and waits.',
      hatchDialogue: 'Hey! Blink if you’re awake. Lazy bastard…',
      entryDialogue: '',
    },
    by_the_book: {
      outcome: 'opens_alone',
      usesHatchFirst: true,
      usesRadio: true,
      guardKneels: true,
      summary: 'Forced medical trigger: hatch → radio → enters cell to log unresponsive inmate.',
      hatchDialogue: 'Post-seizure unresponsive. Logging entry.',
      entryDialogue: 'Entering cell three per medical directive.',
    },
  },
  playing_dead: {
    soft: {
      outcome: 'opens_alone',
      guardKneels: true,
      summary: 'Long stillness forces welfare check; Soft guard unlocks quietly and kneels close.',
      hatchDialogue: 'Hey… inmate? Wake up. Opening for welfare check.',
      entryDialogue: 'Still warm… hey, talk to me.',
    },
    rookie: {
      outcome: 'opens_alone',
      fastSloppyEntry: true,
      guardKneels: true,
      summary: 'Motionless body breaks Rookie’s composure — unlocks fast and sloppy for welfare check.',
      hatchDialogue: 'Inmate! Move! I’m unlocking right now!',
      entryDialogue: 'Hey! Wake up! Don’t do this!',
    },
    scared: {
      outcome: 'opens_alone',
      guardKneels: true,
      summary: 'Scared guard dreads a corpse on his shift; forced welfare check brings him in trembling.',
      hatchDialogue: 'No response at hatch… god, no…',
      entryDialogue: 'Please still be breathing…',
    },
    bully: {
      outcome: 'enters_fighting',
      summary: 'Welfare check forces Bully through the door — enters swinging to prove inmate is faking.',
      hatchDialogue: 'Playing dead on my shift? I’ll wake you up.',
      entryDialogue: 'Get up before I break your ribs!',
    },
    corrupt: {
      outcome: 'hatch_only',
      usesHatchFirst: true,
      summary: 'Playing dead ALWAYS forces at least a hatch check — Corrupt guard slams hatch open to verify life.',
      hatchDialogue: 'Welfare check. Move a finger or I’m charging cleanup.',
      entryDialogue: '',
    },
    careful: {
      outcome: 'opens_with_backup',
      usesHatchFirst: true,
      usesRadio: true,
      summary: 'Unresponsive inmate forces welfare protocol — Careful guard calls backup before opening.',
      hatchDialogue: 'Zero response on welfare check. Need second officer.',
      entryDialogue: 'Two-man welfare entry. Keep distance until cuffed.',
    },
    lazy: {
      outcome: 'opens_alone',
      usesHatchFirst: true,
      guardKneels: true,
      summary: 'A dead inmate means endless reports and no break — costs Lazy guard personally, so he opens alone.',
      hatchDialogue: 'Hey! Don’t make me fill out a body form…',
      entryDialogue: 'You better be breathing, idiot.',
    },
    by_the_book: {
      outcome: 'opens_alone',
      usesHatchFirst: true,
      usesRadio: true,
      guardKneels: true,
      summary: 'Protocol welfare-check trigger: hatch → radio log → door unlocked.',
      hatchDialogue: 'Non-responsive welfare trigger. Radioing desk.',
      entryDialogue: 'Control, entering cell three for welfare check.',
    },
  },
  flood_cell: {
    soft: {
      outcome: 'opens_alone',
      summary: 'Soft guard steps in alone to check burst pipe and keep inmate’s bunk dry.',
      hatchDialogue: 'Water’s under the door— step back, I’ll shut the valve.',
      entryDialogue: 'Watch the puddle. Where’s the leak?',
    },
    rookie: {
      outcome: 'opens_alone',
      fastSloppyEntry: true,
      summary: 'Rookie sees water spreading in corridor and hurries in sloppy to shut the sink valve.',
      hatchDialogue: 'Whoa— pipe burst! Stepping in to cut the line!',
      entryDialogue: 'Get clear of the sink!',
    },
    scared: {
      outcome: 'hatch_only',
      usesHatchFirst: true,
      usesRadio: true,
      summary: 'Scared guard checks hatch suspicious of an ambush behind the noise, calls maintenance instead.',
      hatchDialogue: 'Stay back from the door. Maintenance is on the way.',
      entryDialogue: '',
    },
    bully: {
      outcome: 'enters_fighting',
      summary: 'Bully sees water on his boots, unlocks furious, and charges in swinging — hard kill.',
      hatchDialogue: 'Flooding my corridor?! You’re dead!',
      entryDialogue: 'Clean this up with your teeth!',
    },
    corrupt: {
      outcome: 'hatch_only',
      usesHatchFirst: true,
      summary: 'Corrupt guard watches water through hatch and demands cash to turn the shutoff.',
      hatchDialogue: 'Hope you like wet socks unless you’re paying.',
      entryDialogue: '',
    },
    careful: {
      outcome: 'opens_with_backup',
      usesHatchFirst: true,
      usesRadio: true,
      summary: 'Careful guard treats cell flood as potential trap — hatch, radio, second officer before unlocking.',
      hatchDialogue: 'Stand against back wall. Backup en route for valve.',
      entryDialogue: 'Hands on the wall! Maintenance cover.',
    },
    lazy: {
      outcome: 'opens_alone',
      summary: 'Water creeps to Lazy guard’s boots and chair — costs him personally, so he unlocks alone to shut it off.',
      hatchDialogue: 'Aw, hell— my boots are soaked. Stay back!',
      entryDialogue: 'Turn that damn valve off right now.',
    },
    by_the_book: {
      outcome: 'hatch_only',
      usesHatchFirst: true,
      usesRadio: true,
      summary: 'Non-medical facility issue: By-the-Book inspects hatch, radios maintenance work order, keeps lock shut.',
      hatchDialogue: 'Plumbing fault logged. Door remains secured.',
      entryDialogue: '',
    },
  },
  noise_play: {
    soft: {
      outcome: 'hatch_only',
      usesHatchFirst: true,
      summary: 'Soft guard opens hatch to talk the inmate down without unlocking the cell.',
      hatchDialogue: 'Hey, calm down! Stop hitting the steel, talk to me.',
      entryDialogue: '',
    },
    rookie: {
      outcome: 'hatch_only',
      usesHatchFirst: true,
      summary: 'Rookie yells reprimand through the hatch by the book and refuses entry.',
      hatchDialogue: 'Step away from the door! Quiet down!',
      entryDialogue: '',
    },
    scared: {
      outcome: 'ignored',
      usesRadio: true,
      guardBoltsOnNoise: true,
      summary: 'Loud banging spooks the Scared guard — he bolts back down the corridor and calls it in.',
      hatchDialogue: 'Cell three’s kicking the door— sending alert!',
      entryDialogue: '',
    },
    bully: {
      outcome: 'enters_fighting',
      summary: 'Bully snaps at the noise, throws the bolt, and storms in swinging — hard kill.',
      hatchDialogue: 'Keep banging! See what walks through!',
      entryDialogue: 'Shut your mouth right now!',
    },
    corrupt: {
      outcome: 'ignored',
      summary: 'Corrupt guard ignores loud banging — noise doesn’t pay him.',
      hatchDialogue: '',
      entryDialogue: '',
    },
    careful: {
      outcome: 'hatch_only',
      usesHatchFirst: true,
      summary: 'Careful guard checks hatch from an offset angle, logs disturbance, never unlocks.',
      hatchDialogue: 'Back from the door. You’re getting nothing loud.',
      entryDialogue: '',
    },
    lazy: {
      outcome: 'opens_alone',
      summary: 'Relentless banging ruins Lazy guard’s shift nap — costs him personally, so he unlocks alone.',
      hatchDialogue: 'Shut UP! God, my head—',
      entryDialogue: 'One more bang and I take your mattress!',
    },
    by_the_book: {
      outcome: 'ignored',
      usesRadio: true,
      summary: 'Non-protocol noise complaint logged on radio; door remains locked.',
      hatchDialogue: '',
      entryDialogue: '',
    },
  },
  crazy_act: {
    soft: {
      outcome: 'hatch_only',
      usesHatchFirst: true,
      summary: 'Soft guard watches shadowboxing worriedly through the hatch, won’t enter solo.',
      hatchDialogue: 'There’s nobody in there with you— breathe!',
      entryDialogue: '',
    },
    rookie: {
      outcome: 'opens_alone',
      fastSloppyEntry: true,
      summary: 'Rookie hears fighting, panics thinking another inmate slipped in, and unlocks fast & sloppy.',
      hatchDialogue: 'Break it up! Who’s in there?! Opening!',
      entryDialogue: 'Hands up! Where’s the other guy?!',
    },
    scared: {
      outcome: 'ignored',
      usesRadio: true,
      guardBoltsOnNoise: true,
      summary: 'Violent screaming spooks the Scared guard — he retreats fast and radios psych backup.',
      hatchDialogue: 'He’s losing it in three! Backing off!',
      entryDialogue: '',
    },
    bully: {
      outcome: 'enters_fighting',
      summary: 'Bully unlocks to beat the mania out of the inmate — enters fighting.',
      hatchDialogue: 'Want a real fight? Here I come.',
      entryDialogue: 'Hit me instead, tough guy!',
    },
    corrupt: {
      outcome: 'hatch_only',
      usesHatchFirst: true,
      summary: 'Corrupt guard watches the show through the hatch and moves on.',
      hatchDialogue: 'Swing all night. Costs nothing for me to watch.',
      entryDialogue: '',
    },
    careful: {
      outcome: 'opens_with_backup',
      usesHatchFirst: true,
      usesRadio: true,
      summary: 'Careful guard keeps hatch between them, radios restraint team, opens with backup.',
      hatchDialogue: 'Psych episode in cell three. Need two-man restraint.',
      entryDialogue: 'On the knees! Two officers covering.',
    },
    lazy: {
      outcome: 'ignored',
      summary: 'Lazy guard lets the inmate wear himself out in the cell.',
      hatchDialogue: '',
      entryDialogue: '',
    },
    by_the_book: {
      outcome: 'hatch_only',
      usesHatchFirst: true,
      usesRadio: true,
      summary: 'By-the-Book observes through hatch, logs psych incident, keeps door locked.',
      hatchDialogue: 'No physical threat to life. Logging psych watch.',
      entryDialogue: '',
    },
  },
  snitch_play: {
    soft: {
      outcome: 'hatch_only',
      usesHatchFirst: true,
      summary: 'Soft guard leans to the hatch, takes the message, and promises to fetch the sergeant.',
      hatchDialogue: 'Keep your voice low. I’ll pass word to Sarge.',
      entryDialogue: '',
    },
    rookie: {
      outcome: 'hatch_only',
      usesHatchFirst: true,
      summary: 'Rookie listens awkwardly at the hatch, refuses to unlock without sergeant’s order.',
      hatchDialogue: 'Sergeant’s busy. Tell me through the slot.',
      entryDialogue: '',
    },
    scared: {
      outcome: 'hatch_only',
      usesHatchFirst: true,
      summary: 'Scared guard listens nervously through the hatch without touching the deadbolt.',
      hatchDialogue: 'Talk through the steel. I’m not opening for rumors.',
      entryDialogue: '',
    },
    bully: {
      outcome: 'enters_fighting',
      summary: 'Bully hates rats or suspects a setup — unlocks to shake him down physically.',
      hatchDialogue: 'Got names? Say them to my knuckles.',
      entryDialogue: 'Talk fast before I split your lip!',
    },
    corrupt: {
      outcome: 'opens_alone',
      usesHatchFirst: true,
      summary: 'Corrupt guard wants the street intel and cut before the sergeant hears — negotiates at hatch, opens alone!',
      hatchDialogue: 'Skip the sergeant. What’s the shipment worth to me?',
      entryDialogue: 'Alright, quiet. Give me the address.',
    },
    careful: {
      outcome: 'hatch_only',
      usesHatchFirst: true,
      summary: 'Careful guard takes statement strictly through the closed hatch.',
      hatchDialogue: 'Speak at the hatch. Door stays bolted.',
      entryDialogue: '',
    },
    lazy: {
      outcome: 'ignored',
      summary: 'Snitch play means paperwork; Lazy guard walks right past the door.',
      hatchDialogue: '',
      entryDialogue: '',
    },
    by_the_book: {
      outcome: 'hatch_only',
      usesHatchFirst: true,
      usesRadio: true,
      summary: 'By-the-Book logs intelligence request via hatch and radios desk sergeant.',
      hatchDialogue: 'Stay inside. Requesting sergeant intake at hatch.',
      entryDialogue: '',
    },
  },
  small_ask: {
    soft: {
      outcome: 'opens_alone',
      summary: 'Soft guard unlocks briefly out of kindness to hand in water/blanket — clean solo kill window.',
      hatchDialogue: 'Hold on, I’ve got an extra cup here.',
      entryDialogue: 'Take this quick before rounds.',
    },
    rookie: {
      outcome: 'hatch_only',
      usesHatchFirst: true,
      summary: 'Rookie slides cup through the hatch without unlocking the main door.',
      hatchDialogue: 'Through the slot only. Rules are rules.',
      entryDialogue: '',
    },
    scared: {
      outcome: 'ignored',
      summary: 'Scared guard keeps distance from the door.',
      hatchDialogue: '',
      entryDialogue: '',
    },
    bully: {
      outcome: 'ignored',
      summary: 'Bully scoffs at the request and keeps walking.',
      hatchDialogue: '',
      entryDialogue: '',
    },
    corrupt: {
      outcome: 'opens_alone',
      usesHatchFirst: true,
      summary: 'Corrupt guard negotiates a price at the hatch and unlocks solo to collect.',
      hatchDialogue: 'Blanket and smokes? You owe double tomorrow.',
      entryDialogue: 'Hand over the watch. Quick.',
    },
    careful: {
      outcome: 'ignored',
      summary: 'Careful guard refuses off-schedule requests without opening.',
      hatchDialogue: '',
      entryDialogue: '',
    },
    lazy: {
      outcome: 'ignored',
      summary: 'Lazy guard won’t unlock for water or a blanket.',
      hatchDialogue: '',
      entryDialogue: '',
    },
    by_the_book: {
      outcome: 'ignored',
      summary: 'Supply outside distribution hour is ignored per protocol.',
      hatchDialogue: '',
      entryDialogue: '',
    },
  },
  smoke: {
    soft: {
      outcome: 'opens_with_backup',
      usesHatchFirst: true,
      usesRadio: true,
      summary: 'Smoke NEVER opens to one man alone: Soft guard hits fire radio and enters with backup.',
      hatchDialogue: 'Smoke! Cover your face— calling fire backup!',
      entryDialogue: 'Out of the cell! Both officers moving!',
    },
    rookie: {
      outcome: 'opens_with_backup',
      usesHatchFirst: true,
      usesRadio: true,
      summary: 'Smoke triggers block fire alarm; Rookie calls second officer before opening.',
      hatchDialogue: 'Fire in three! Need backup on the door!',
      entryDialogue: 'Hands up! Step into the corridor!',
    },
    scared: {
      outcome: 'opens_with_backup',
      usesHatchFirst: true,
      usesRadio: true,
      summary: 'Smoke panics Scared guard into calling full fire backup before cracking the lock.',
      hatchDialogue: 'Smoke!! Calling everyone— stay back!',
      entryDialogue: 'Armed backup here! Stay down!',
    },
    bully: {
      outcome: 'opens_with_backup',
      usesHatchFirst: true,
      usesRadio: true,
      summary: 'Even Bully won’t eat smoke solo — fire alarm brings a second officer onto the threshold.',
      hatchDialogue: 'Smoke?! Fire alert on block— backup!',
      entryDialogue: 'Hands up, arsonist! Out!',
    },
    corrupt: {
      outcome: 'opens_with_backup',
      usesHatchFirst: true,
      usesRadio: true,
      summary: 'Smoke draws block-wide alarm; second officer arrives before the door opens.',
      hatchDialogue: 'Damn— real smoke. Radioing fire response!',
      entryDialogue: 'Out! Both of us on you!',
    },
    careful: {
      outcome: 'opens_with_backup',
      usesHatchFirst: true,
      usesRadio: true,
      summary: 'Smoke meets Careful protocol: hatch, fire radio, second officer — zero solo entry.',
      hatchDialogue: 'Smoke confirmed. Fire protocol — second officer on latch.',
      entryDialogue: 'Hands visible! Step out slowly.',
    },
    lazy: {
      outcome: 'opens_with_backup',
      usesHatchFirst: true,
      usesRadio: true,
      summary: 'Fire alarm forces everyone out; Lazy guard waits for second officer at the hatch.',
      hatchDialogue: 'Fire bell’s ringing— backup’s already coming.',
      entryDialogue: 'Out in the hall, both eyes on you.',
    },
    by_the_book: {
      outcome: 'opens_with_backup',
      usesHatchFirst: true,
      usesRadio: true,
      summary: 'Fire protocol mandates two officers on door — Smoke never opens to one man alone.',
      hatchDialogue: 'Code red smoke. Holding door for backup.',
      entryDialogue: 'Two-officer fire extraction. Hands up!',
    },
  },
};

export function resolveJailOutcome(lureId: JailLureId, guardId: JailGuardId): JailOutcomeRead {
  const cell = MATRIX[lureId][guardId];
  return {
    lureId,
    guardId,
    outcome: cell.outcome,
    outcomeLabel: OUTCOME_LABELS[cell.outcome],
    summary: cell.summary,
    usesHatchFirst: Boolean(cell.usesHatchFirst),
    usesRadio: Boolean(cell.usesRadio),
    guardKneels: Boolean(cell.guardKneels),
    fastSloppyEntry: Boolean(cell.fastSloppyEntry),
    guardBoltsOnNoise: Boolean(cell.guardBoltsOnNoise),
    hatchDialogue: cell.hatchDialogue ?? '',
    entryDialogue: cell.entryDialogue ?? '',
  };
}

export function makeJailVariantId(lureId: JailLureId, guardId: JailGuardId): string {
  return `${lureId}__${guardId}`;
}

export function parseJailVariantId(variantId: string): { lureId: JailLureId; guardId: JailGuardId } {
  const [rawLure, rawGuard] = variantId.split('__');
  const lure = JAIL_LURES.find((l) => l.id === rawLure)?.id ?? 'fake_illness';
  const guard = JAIL_GUARDS.find((g) => g.id === rawGuard)?.id ?? 'soft';
  return { lureId: lure, guardId: guard };
}

export function getNextJailGuard(guardId: JailGuardId): JailGuardSpec {
  const idx = JAIL_GUARDS.findIndex((g) => g.id === guardId);
  return JAIL_GUARDS[(idx + 1) % JAIL_GUARDS.length];
}
