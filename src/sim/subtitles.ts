// Yellow cinematic movie subtitle bus + real prerecorded Russian Cityscape voice bank
// & fragment stitcher (Cityscape items 33 & 34).
// - Strictly ONE yellow English subtitle line at a time (#fde047 + crisp black edge).
// - Spoken voices come from /public/audio-gather/voice-cityscape/ (471 dry Piper WAVs
//   routed through per-channel Web Audio DSP: telecom, broadcast, station-pa, loudspeaker,
//   natural, inner-thought).
// - ZERO live browser speechSynthesis.

import {
  cityscapeVoiceBank,
  type VoiceChannelTag,
  type VoiceManifestRow,
} from './cityscapeVoiceBank';

export type VoiceSpeakerRole =
  | 'player'
  | 'dealer'
  | 'receiver'
  | 'civilian'
  | 'radio_news'
  | 'train_pa'
  | 'gang'
  | 'crew'
  | 'sniper'
  | 'stalker'
  | 'police';

export interface ActiveSubtitle {
  en: string;
  role: VoiceSpeakerRole;
  untilMs: number;
}

export type LegacyBankKey =
  | 'dealer_offer'
  | 'dealer_trusted'
  | 'dealer_guarded'
  | 'dealer_refuse'
  | 'buyer_clean'
  | 'buyer_approach'
  | 'buyer_ambush'
  | 'buyer_short'
  | 'receiver_clean'
  | 'receiver_short'
  | 'receiver_hostile'
  | 'deal_south'
  | 'civilian_idle'
  | 'civilian_panic'
  | 'civilian_carjack'
  | 'civilian_blast'
  | 'crew_snatch'
  | 'crew_snatch_stalk'
  | 'crew_snatch_fight'
  | 'crew_snatch_abort'
  | 'crew_snatch_dump'
  | 'sniper_overwatch'
  | 'sniper_spot'
  | 'sniper_relocate'
  | 'sniper_miss'
  | 'stalker_whisper'
  | 'construction_arrive'
  | 'construction_work'
  | 'construction_done'
  | 'construction_shoo'
  | 'associate_welcome'
  | 'associate_job'
  | 'associate_paid'
  | 'radio_vesti'
  | 'gang_turf'
  | 'gang_warn'
  | 'gang_blood'
  | 'train_doors';

const LEGACY_TO_CITYSCAPE_BANK: Record<
  LegacyBankKey,
  { bank: string; role: VoiceSpeakerRole; fallbackEn: string }
> = {
  dealer_offer: { bank: 'D1', role: 'dealer', fallbackEn: 'There is product. Question is whether you have money.' },
  dealer_trusted: { bank: 'D2', role: 'dealer', fallbackEn: 'For our own — the best product. Take it.' },
  dealer_guarded: { bank: 'D3', role: 'dealer', fallbackEn: 'Money first. Then talk.' },
  dealer_refuse: { bank: 'D4', role: 'dealer', fallbackEn: 'Nobody sells to you here. Leave.' },
  buyer_clean: { bank: 'B1', role: 'receiver', fallbackEn: 'All there? Good. Here is the money.' },
  buyer_approach: { bank: 'B2', role: 'receiver', fallbackEn: 'Not here. Around the corner.' },
  buyer_ambush: { bank: 'B5', role: 'gang', fallbackEn: 'Boys. He is ours.' },
  buyer_short: { bank: 'B6', role: 'receiver', fallbackEn: 'It is short. What, am I blind?' },
  receiver_clean: { bank: 'R-SH-1', role: 'receiver', fallbackEn: 'Exact. To the kopeck. Good.' },
  receiver_short: { bank: 'R-SH-3', role: 'receiver', fallbackEn: 'It is short. And I know where it is.' },
  receiver_hostile: { bank: 'R-HO-3', role: 'gang', fallbackEn: 'Thief! Stealing from his own! Fire!' },
  deal_south: { bank: 'B5', role: 'gang', fallbackEn: 'Now — everything here. The money too.' },
  civilian_idle: { bank: 'C1a', role: 'civilian', fallbackEn: 'Cold today. As always.' },
  civilian_panic: { bank: 'C2a', role: 'civilian', fallbackEn: 'Shooting! Run!' },
  civilian_carjack: { bank: 'C5a', role: 'civilian', fallbackEn: 'Okay, okay! Take it! Just do not hit me!' },
  civilian_blast: { bank: 'C3b', role: 'civilian', fallbackEn: 'Everyone back! There could be more!' },
  crew_snatch: { bank: 'V2', role: 'crew', fallbackEn: 'Got him! Into the van! Fast!' },
  crew_snatch_stalk: { bank: 'V1', role: 'crew', fallbackEn: 'I see him. I am following.' },
  crew_snatch_fight: { bank: 'V3', role: 'crew', fallbackEn: 'He is fighting! Hold him tighter!' },
  crew_snatch_abort: { bank: 'V4', role: 'crew', fallbackEn: 'He is shooting! Get us out of here!' },
  crew_snatch_dump: { bank: 'V5', role: 'crew', fallbackEn: 'Dump him. Let him sleep it off in the tunnel.' },
  sniper_overwatch: { bank: 'S1', role: 'sniper', fallbackEn: 'Roof is clean. Watching.' },
  sniper_spot: { bank: 'S2', role: 'sniper', fallbackEn: 'Target in sight. One more second, friend.' },
  sniper_relocate: { bank: 'S3', role: 'sniper', fallbackEn: 'This position is dead. Finding a new one.' },
  sniper_miss: { bank: 'S4', role: 'sniper', fallbackEn: 'Fast. Next time I will not miss.' },
  stalker_whisper: { bank: 'ST1', role: 'stalker', fallbackEn: 'Do not turn around.' },
  construction_arrive: { bank: 'K1', role: 'crew', fallbackEn: 'All right. Set the barrier. We work.' },
  construction_work: { bank: 'K2', role: 'crew', fallbackEn: 'Careful, debris over there.' },
  construction_done: { bank: 'K3', role: 'crew', fallbackEn: 'Done. Like nothing happened.' },
  construction_shoo: { bank: 'K4', role: 'crew', fallbackEn: 'Citizen, you cannot be here. Work in progress.' },
  associate_welcome: { bank: 'Y1', role: 'receiver', fallbackEn: 'Come in. You are among your own here.' },
  associate_job: { bank: 'Y2', role: 'receiver', fallbackEn: 'There is work. Product needs moving.' },
  associate_paid: { bank: 'Y3', role: 'receiver', fallbackEn: 'Good work. Here is yours.' },
  radio_vesti: { bank: 'N4', role: 'radio_news', fallbackEn: 'Forecasters promise a cold night. As always.' },
  gang_turf: { bank: 'G4', role: 'gang', fallbackEn: 'The corner is ours! Hold the corner!' },
  gang_warn: { bank: 'G1', role: 'gang', fallbackEn: 'This is our corner. You do not sell here.' },
  gang_blood: { bank: 'G3', role: 'gang', fallbackEn: 'Blood for blood. That is how it is with us.' },
  train_doors: { bank: 'T1b', role: 'train_pa', fallbackEn: 'Caution, the doors are closing.' },
};

class SubtitleAudioBus {
  private current: ActiveSubtitle | null = null;
  private muted = false;
  private lastPlayedAt = 0;

  constructor() {
    void cityscapeVoiceBank.load();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    cityscapeVoiceBank.setMuted(muted);
  }

  setDuckHandler(fn: (ducked: boolean) => void): void {
    cityscapeVoiceBank.setDuckHandler(fn);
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

  /** Play any real Cityscape voice bank code directly (e.g. 'S2', 'V2', 'R-HO-3', 'K1', 'Q2'). */
  playCityscapeBank(
    bankCode: string,
    role: VoiceSpeakerRole,
    opts?: {
      idx?: number;
      customEn?: string;
      priority?: boolean;
      volume?: number;
      minCooldownMs?: number;
      preferYelled?: boolean;
      channelOverride?: VoiceChannelTag;
      stitchRows?: VoiceManifestRow[];
    },
  ): boolean {
    const now = performance.now();
    const minCd = opts?.minCooldownMs ?? 2800;
    if (!opts?.priority && now - this.lastPlayedAt < minCd) return false;
    if (!opts?.priority && this.current && now < this.current.untilMs) return false;

    const row = cityscapeVoiceBank.pickRow(bankCode, opts?.idx, opts?.preferYelled ?? false);
    const enText = opts?.customEn ?? row?.en ?? '';
    if (!enText) return false;

    this.lastPlayedAt = now;
    const estDurationSec = Math.max(2.6, Math.min(5.4, enText.length * 0.055 + 1.2));
    this.current = {
      en: enText,
      role,
      untilMs: now + estDurationSec * 1000,
    };

    if (!this.muted && row) {
      const seq = opts?.stitchRows ? [row, ...opts.stitchRows] : [row];
      cityscapeVoiceBank.playSequence(seq, opts?.channelOverride, opts?.volume ?? 0.84);
    }
    return true;
  }

  /** Play a named Cityscape voice bank + show its exact English yellow movie subtitle. */
  playBank(
    bankKey: LegacyBankKey,
    opts?: {
      customEn?: string;
      priority?: boolean;
      volume?: number;
      minCooldownMs?: number;
      receiverArchetype?: 'sharp' | 'sloppy' | 'hothead' | 'cold';
    },
  ): boolean {
    const mapping = LEGACY_TO_CITYSCAPE_BANK[bankKey];
    if (!mapping) return false;

    let bankCode = mapping.bank;
    if (opts?.receiverArchetype && (bankKey === 'receiver_clean' || bankKey === 'receiver_short' || bankKey === 'receiver_hostile')) {
      const prefix =
        opts.receiverArchetype === 'sharp'
          ? 'R-SH'
          : opts.receiverArchetype === 'sloppy'
            ? 'R-SL'
            : opts.receiverArchetype === 'hothead'
              ? 'R-HO'
              : 'R-CO';
      bankCode =
        bankKey === 'receiver_clean'
          ? `${prefix}-1`
          : bankKey === 'receiver_short'
            ? `${prefix}-2`
            : `${prefix}-3`;
    }

    const played = this.playCityscapeBank(bankCode, mapping.role, {
      customEn: opts?.customEn,
      priority: opts?.priority,
      volume: opts?.volume,
      minCooldownMs: opts?.minCooldownMs,
    });
    if (!played && !cityscapeVoiceBank.isLoaded()) {
      this.showDirect(opts?.customEn ?? mapping.fallbackEn, mapping.role, 3.2);
      return true;
    }
    return played;
  }

  /**
   * Dynamic fragment assembler (Item 34): plays real dry Piper Russian base clips
   * stitched with F-PLACE / station clips through the right channel DSP (station-pa / broadcast / natural)
   * and displays the exact English movie subtitle.
   */
  announceFragment(
    kind: 'train_station' | 'radio_attack' | 'radio_cleanup' | 'radio_turf' | 'receiver_skim',
    fragments: { name?: string; amount?: number; family?: string },
  ): void {
    if (kind === 'train_station') {
      const idx = cityscapeVoiceBank.resolveStationIndex(fragments.name) + 1;
      const doorsRow = cityscapeVoiceBank.pickRow('T1b');
      this.playCityscapeBank('T1', 'train_pa', {
        idx,
        priority: false,
        volume: 0.62,
        minCooldownMs: 6500,
        channelOverride: 'station-pa',
        stitchRows: doorsRow ? [doorsRow] : undefined,
      });
      return;
    }

    if (kind === 'radio_attack') {
      const place = cityscapeVoiceBank.pickPlaceFragment(fragments.name, 'irina');
      const placeLabel = fragments.name ?? place?.en ?? 'the central station';
      this.playCityscapeBank('N1', 'radio_news', {
        idx: 1,
        priority: true,
        volume: 0.74,
        channelOverride: 'broadcast',
        stitchRows: place ? [place] : undefined,
        customEn: `We report: an explosion near ${placeLabel}. An investigation is underway.`,
      });
      return;
    }

    if (kind === 'radio_cleanup') {
      const place = cityscapeVoiceBank.pickPlaceFragment(fragments.name, 'irina');
      const placeLabel = fragments.name ?? place?.en ?? 'the blast site';
      this.playCityscapeBank('N2', 'radio_news', {
        priority: false,
        volume: 0.64,
        minCooldownMs: 11000,
        channelOverride: 'broadcast',
        stitchRows: place ? [place] : undefined,
        customEn: `Construction crews are working near ${placeLabel}. The street is expected to reopen soon.`,
      });
      return;
    }

    if (kind === 'radio_turf') {
      const place = cityscapeVoiceBank.pickPlaceFragment(fragments.name, 'irina');
      const placeLabel = fragments.name ?? place?.en ?? 'the market';
      this.playCityscapeBank('N3', 'radio_news', {
        idx: 1,
        priority: false,
        volume: 0.62,
        minCooldownMs: 13000,
        channelOverride: 'broadcast',
        stitchRows: place ? [place] : undefined,
        customEn: `Gunfire was heard near ${placeLabel} tonight${fragments.family ? ` — ${fragments.family} claimed the corner` : ''}. Police have no comment.`,
      });
      return;
    }

    if (kind === 'receiver_skim') {
      const amt = fragments.amount ?? 160;
      const missingFrag = cityscapeVoiceBank.pickRow('F-MONEY', 9);
      this.playCityscapeBank('R-SH-3', 'receiver', {
        priority: true,
        volume: 0.86,
        stitchRows: missingFrag ? [missingFrag] : undefined,
        customEn: `It is short by $${amt}. And I know where it is.`,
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
    cityscapeVoiceBank.stopActive();
    this.current = null;
  }
}

export const subtitleBus = new SubtitleAudioBus();
