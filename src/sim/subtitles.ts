// Yellow cinematic movie subtitle bus + prerecorded Russian bank/fragment
// audio dispatcher (Cityscape items 33 & 34).
// - Strictly ONE yellow English subtitle line at a time (#fde047 + black edge).
// - Spoken voices stay prerecorded Russian files from /audio/quips/ & /audio/radio/.
// - ZERO live browser speechSynthesis (per project & Chromebook law).

export type VoiceSpeakerRole =
  | 'player'
  | 'dealer'
  | 'receiver'
  | 'civilian'
  | 'radio_news'
  | 'train_pa'
  | 'gang'
  | 'crew';

export interface VoiceBankEntry {
  id: string;
  audioSrc: string | null;
  ru: string;
  en: string;
  durationSec: number;
  role: VoiceSpeakerRole;
}

export interface ActiveSubtitle {
  en: string;
  role: VoiceSpeakerRole;
  untilMs: number;
}

const QUIPS_BASE = '/audio/quips/';
const RADIO_BASE = '/audio/radio/';

// Prerecorded bank clips riding real disk assets in /public/audio/quips/ & /public/audio/radio/
const VOICE_BANKS: Record<string, VoiceBankEntry[]> = {
  dealer_offer: [
    {
      id: 'dealer_1',
      audioSrc: `${QUIPS_BASE}wave_start_1.mp3`,
      ru: 'Не зевай. Товар чистый — тащи в багажник и на точку.',
      en: 'Do not stall. Product is clean — put it in the trunk and move.',
      durationSec: 3.2,
      role: 'dealer',
    },
    {
      id: 'dealer_2',
      audioSrc: `${QUIPS_BASE}idle_2.mp3`,
      ru: 'Хвост не тащи за собой. Сделка живая только до темноты.',
      en: 'Keep the tail off you. This run only holds until the block locks down.',
      durationSec: 3.1,
      role: 'dealer',
    },
  ],
  receiver_clean: [
    {
      id: 'recv_clean_1',
      audioSrc: `${QUIPS_BASE}wave_clear_1.mp3`,
      ru: 'Вес сошёлся до грамма. Свои запомнят.',
      en: 'Weight checks to the gram. The family remembers clean work.',
      durationSec: 3.0,
      role: 'receiver',
    },
  ],
  receiver_short: [
    {
      id: 'recv_short_1',
      audioSrc: `${QUIPS_BASE}damage_2.mp3`,
      ru: 'Тут не хватает. Думаешь, я считать не умею?',
      en: 'Count is short. You think I do not know how to weigh a bag?',
      durationSec: 3.2,
      role: 'receiver',
    },
    {
      id: 'recv_short_2',
      audioSrc: `${QUIPS_BASE}low_health_1.mp3`,
      ru: 'Кто-то щипанул пакет по дороге. Ответишь.',
      en: 'Someone pinched this package on the way. You own that debt.',
      durationSec: 3.2,
      role: 'receiver',
    },
  ],
  deal_south: [
    {
      id: 'south_1',
      audioSrc: `${QUIPS_BASE}damage_1.mp3`,
      ru: 'Ловушка! Стволы на стол, быстро!',
      en: 'It is a setup! Hands off the bag — guns out!',
      durationSec: 2.8,
      role: 'gang',
    },
    {
      id: 'south_2',
      audioSrc: `${QUIPS_BASE}kill_streak_2.mp3`,
      ru: 'Сделка сгорела! Вали его!',
      en: 'The deal just went south — drop him!',
      durationSec: 2.6,
      role: 'gang',
    },
  ],
  civilian_panic: [
    {
      id: 'civ_panic_1',
      audioSrc: `${QUIPS_BASE}damage_3.mp3`,
      ru: 'Стреляют! Уходите с улицы!',
      en: 'Shots fired! Get off the street!',
      durationSec: 2.4,
      role: 'civilian',
    },
    {
      id: 'civ_carjack_1',
      audioSrc: `${QUIPS_BASE}weapon_switch_1.mp3`,
      ru: 'Эй! Вытащил из машины — забирай, только не стреляй!',
      en: 'Hey! Take the car — just do not shoot!',
      durationSec: 2.8,
      role: 'civilian',
    },
  ],
  crew_snatch: [
    {
      id: 'snatch_1',
      audioSrc: `${QUIPS_BASE}wave_start_2.mp3`,
      ru: 'Мешок на голову! Тащи его в фургон!',
      en: 'Bag over his head! Drag him into the van!',
      durationSec: 2.9,
      role: 'crew',
    },
  ],
  radio_vesti: [
    {
      id: 'vesti_1',
      audioSrc: `${RADIO_BASE}vesti-1.wav`,
      ru: 'Вести Калуги: экстренное сообщение о беспорядках на улицах сектора.',
      en: 'Vesti Kalugi: emergency bulletin on street unrest across the district.',
      durationSec: 4.5,
      role: 'radio_news',
    },
    {
      id: 'vesti_2',
      audioSrc: `${RADIO_BASE}vesti-2.wav`,
      ru: 'Вести Калуги: полиция усиливает патрули после перестрелок и взрывов.',
      en: 'Vesti Kalugi: police step up street patrols following gunfire and blasts.',
      durationSec: 4.5,
      role: 'radio_news',
    },
    {
      id: 'vesti_3',
      audioSrc: `${RADIO_BASE}vesti-3.wav`,
      ru: 'Вести Калуги: ремонтные бригады оцепляют повреждённые кварталы.',
      en: 'Vesti Kalugi: repair crews have cordoned off damaged blocks.',
      durationSec: 4.5,
      role: 'radio_news',
    },
  ],
};

class SubtitleAudioBus {
  private current: ActiveSubtitle | null = null;
  private audio: HTMLAudioElement | null = null;
  private muted = false;
  private lastPlayedAt = 0;
  private onDuck: ((ducked: boolean) => void) | null = null;
  private idxByKey = new Map<string, number>();

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted && this.audio) {
      this.audio.pause();
    }
  }

  setDuckHandler(fn: (ducked: boolean) => void): void {
    this.onDuck = fn;
  }

  /** Show a single yellow movie subtitle directly (e.g. from RareDemoQuips). */
  showDirect(en: string, role: VoiceSpeakerRole, durationSec = 3.2): void {
    if (!en) return;
    const now = performance.now();
    this.current = {
      en,
      role,
      untilMs: now + Math.max(2200, durationSec * 1000),
    };
  }

  /** Play a prerecorded bank clip + show its English yellow movie subtitle. */
  playBank(
    bankKey: keyof typeof VOICE_BANKS,
    opts?: {
      customEn?: string;
      priority?: boolean;
      volume?: number;
      minCooldownMs?: number;
    },
  ): boolean {
    const pool = VOICE_BANKS[bankKey];
    if (!pool || pool.length === 0) return false;
    const now = performance.now();
    const minCd = opts?.minCooldownMs ?? 3600;
    if (!opts?.priority && now - this.lastPlayedAt < minCd) return false;
    if (!opts?.priority && this.current && now < this.current.untilMs) return false;

    const lastIdx = this.idxByKey.get(bankKey) ?? -1;
    const idx = (lastIdx + 1) % pool.length;
    this.idxByKey.set(bankKey, idx);
    const entry = pool[idx];

    this.lastPlayedAt = now;
    const enText = opts?.customEn ?? entry.en;
    this.current = {
      en: enText,
      role: entry.role,
      untilMs: now + Math.max(2400, entry.durationSec * 1000),
    };

    if (!this.muted && entry.audioSrc && typeof window !== 'undefined') {
      if (!this.audio) {
        this.audio = new Audio();
        const done = () => this.onDuck?.(false);
        this.audio.addEventListener('ended', done);
        this.audio.addEventListener('error', done);
      }
      this.audio.src = entry.audioSrc;
      this.audio.volume = opts?.volume ?? 0.78;
      this.onDuck?.(true);
      void this.audio.play().catch(() => {
        this.onDuck?.(false);
      });
    }
    return true;
  }

  /**
   * Dynamic fragment assembler (Item 34): selects a real prerecorded Russian
   * base clip and pairs dynamic district / station / amount English translation.
   */
  announceFragment(
    kind: 'train_station' | 'radio_attack' | 'radio_cleanup' | 'radio_turf' | 'receiver_skim',
    fragments: { name?: string; amount?: number; family?: string },
  ): void {
    if (kind === 'train_station') {
      const stopName = fragments.name ?? 'Вокзальная';
      this.playBank('radio_vesti', {
        priority: false,
        volume: 0.42,
        minCooldownMs: 9000,
        customEn: `Koltsevaya Ring Line — Station: ${stopName}. Watch the platform gap.`,
      });
      return;
    }

    if (kind === 'radio_attack') {
      this.playBank('radio_vesti', {
        priority: true,
        volume: 0.68,
        customEn: `Vesti Kalugi: An explosion hit ${fragments.name ?? 'the central block'}. Stay clear of the rubble.`,
      });
      return;
    }

    if (kind === 'radio_cleanup') {
      this.playBank('radio_vesti', {
        priority: false,
        volume: 0.56,
        minCooldownMs: 12000,
        customEn: `Vesti Kalugi: Repair crews cordoned ${fragments.name ?? 'the damaged street'}. Area locked down.`,
      });
      return;
    }

    if (kind === 'radio_turf') {
      this.playBank('radio_vesti', {
        priority: false,
        volume: 0.54,
        minCooldownMs: 14000,
        customEn: `Vesti Kalugi: Gunfire on ${fragments.name ?? 'the corner'} — ${fragments.family ?? 'crews'} took the block.`,
      });
      return;
    }

    if (kind === 'receiver_skim') {
      const amt = fragments.amount ?? 160;
      this.playBank('receiver_short', {
        priority: true,
        volume: 0.84,
        customEn: `Count is light by $${amt}. Keep your hands out of the bag.`,
      });
    }
  }

  getActive(): ActiveSubtitle | null {
    if (this.current && performance.now() > this.current.untilMs) {
      this.current = null;
    }
    return this.current;
  }

  dispose(): void {
    if (this.audio) {
      this.audio.pause();
      this.audio.src = '';
      this.audio = null;
    }
    this.current = null;
    this.onDuck?.(false);
  }
}

export const subtitleBus = new SubtitleAudioBus();
