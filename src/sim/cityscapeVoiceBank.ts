// Real Cityscape Russian voice library loader, Web Audio channel DSP processor,
// and fragment stitcher for /public/audio-gather/voice-cityscape/ (471 dry Piper WAVs:
// 457 rows in manifest_rows.tsv + 14 yelled combat takes in emote_rows.tsv).
// Zero live browser speechSynthesis. Every spoken line carries its exact English
// yellow movie subtitle from the TSV manifest.

export type VoiceChannelTag =
  | 'telecom'
  | 'broadcast'
  | 'station-pa'
  | 'loudspeaker'
  | 'natural'
  | 'inner-thought'
  | 'inherits-at-stitch';

export interface VoiceManifestRow {
  relpath: string;
  bank: string;
  idx: number;
  voice: string;
  ru: string;
  en: string;
  take: 'calm' | 'yelled';
  channel: VoiceChannelTag;
}

const VOICE_BASE = '/audio-gather/voice-cityscape/';
export const VERIFIED_VOICE_FILE_COUNT = 471;

// Exact Ring Line station order matching T1_01..T1_10 and F-PLACE_01..F-PLACE_10
const STATION_NAMES_RU = [
  'Вокзальная',
  'Заводская',
  'Портовая',
  'Рыночная',
  'Каменная',
  'Северная',
  'Университетская',
  'Больничная',
  'Векторная',
  'Южная',
] as const;

const STATION_NAMES_EN = [
  'Vokzalskaya',
  'Zavodskaya',
  'Portovaya',
  'Rynochnaya',
  'Kamennaya',
  'Severnaya',
  'Universitetskaya',
  'Bolnichnaya',
  'Vektornaya',
  'Yuzhnaya',
] as const;

function parseTsvRows(tsv: string, defaultTake: 'calm' | 'yelled'): VoiceManifestRow[] {
  const out: VoiceManifestRow[] = [];
  const lines = tsv.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith('relpath\t')) continue;
    const cols = line.split('\t');
    if (cols.length < 6) continue;
    const relpath = cols[0].trim();
    const bank = cols[1].trim();
    const idx = Number.parseInt(cols[2].trim(), 10) || 1;
    const voice = cols[3].trim();
    const ru = cols[4].trim();
    const en = cols[5].trim();
    const rawTake = (cols[6] ?? '').trim().toLowerCase();
    const take: 'calm' | 'yelled' =
      rawTake === 'yelled' || rawTake === 'true' || relpath.includes('_YELL')
        ? 'yelled'
        : defaultTake;
    const rawChan = (cols[7] ?? 'natural').trim() as VoiceChannelTag;
    out.push({
      relpath,
      bank,
      idx,
      voice,
      ru,
      en,
      take,
      channel: rawChan || 'natural',
    });
  }
  return out;
}

function makeLightDistortionCurve(drive: number): Float32Array<ArrayBuffer> {
  const n = 256;
  const buf = new ArrayBuffer(n * 4);
  const curve = new Float32Array(buf);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    curve[i] = Math.tanh(x * drive) / Math.tanh(drive);
  }
  return curve;
}

class CityscapeVoiceBank {
  private rowsByBank = new Map<string, VoiceManifestRow[]>();
  private rowsByRelpath = new Map<string, VoiceManifestRow>();
  private cursorByBank = new Map<string, number>();
  private bufferCache = new Map<string, AudioBuffer>();
  private loaded = false;
  private loadingPromise: Promise<void> | null = null;

  private ctx: AudioContext | null = null;
  private activeSource: AudioBufferSourceNode | null = null;
  private activeSeqToken = 0;
  private muted = false;
  private onDuck: ((ducked: boolean) => void) | null = null;

  private telecomCurve = makeLightDistortionCurve(2.2);
  private loudspeakerCurve = makeLightDistortionCurve(3.4);

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) this.stopActive();
  }

  setDuckHandler(fn: (ducked: boolean) => void): void {
    this.onDuck = fn;
  }

  isLoaded(): boolean {
    return this.loaded;
  }

  getRowCount(): number {
    return this.rowsByRelpath.size;
  }

  async load(): Promise<void> {
    if (this.loaded) return;
    if (this.loadingPromise) return this.loadingPromise;
    if (typeof fetch === 'undefined') {
      this.loaded = true;
      return;
    }

    this.loadingPromise = (async () => {
      try {
        const [mainRes, emoteRes] = await Promise.all([
          fetch(`${VOICE_BASE}manifest_rows.tsv`),
          fetch(`${VOICE_BASE}emote_rows.tsv`),
        ]);
        const mainText = mainRes.ok ? await mainRes.text() : '';
        const emoteText = emoteRes.ok ? await emoteRes.text() : '';
        const allRows = [
          ...parseTsvRows(mainText, 'calm'),
          ...parseTsvRows(emoteText, 'yelled'),
        ];
        for (const row of allRows) {
          this.rowsByRelpath.set(row.relpath, row);
          const list = this.rowsByBank.get(row.bank) ?? [];
          list.push(row);
          this.rowsByBank.set(row.bank, list);
        }
      } catch {
        // Leave bank empty if fetch fails
      } finally {
        this.loaded = true;
      }
    })();

    return this.loadingPromise;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private async decodeClip(relpath: string): Promise<AudioBuffer | null> {
    const cached = this.bufferCache.get(relpath);
    if (cached) return cached;
    const ctx = this.ensureContext();
    if (!ctx || typeof fetch === 'undefined') return null;
    try {
      const r = await fetch(`${VOICE_BASE}${relpath}`);
      if (!r.ok) return null;
      const ab = await r.arrayBuffer();
      const buf = await ctx.decodeAudioData(ab);
      if (this.bufferCache.size > 96) {
        const oldestKey = this.bufferCache.keys().next().value;
        if (oldestKey) this.bufferCache.delete(oldestKey);
      }
      this.bufferCache.set(relpath, buf);
      return buf;
    } catch {
      return null;
    }
  }

  /**
   * Build the exact Lotty Nov 28 channel DSP chain for a dry Piper WAV.
   */
  private connectChannelChain(
    ctx: AudioContext,
    src: AudioNode,
    channel: VoiceChannelTag,
    volume: number,
  ): void {
    const outGain = ctx.createGain();
    outGain.gain.value = Math.max(0.05, Math.min(1.15, volume));
    outGain.connect(ctx.destination);

    if (channel === 'telecom') {
      // Radio-comms bandpass (420..2900 Hz) + gentle saturation + compression
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 420;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2850;
      const shaper = ctx.createWaveShaper();
      shaper.curve = this.telecomCurve;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.ratio.value = 6;
      src.connect(hp);
      hp.connect(lp);
      lp.connect(shaper);
      shaper.connect(comp);
      comp.connect(outGain);
      return;
    }

    if (channel === 'broadcast') {
      // Warm car-radio / FM broadcast band (180..4600 Hz) + tight broadcast limiter
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 180;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 4600;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.ratio.value = 5;
      src.connect(hp);
      hp.connect(lp);
      lp.connect(comp);
      comp.connect(outGain);
      return;
    }

    if (channel === 'station-pa') {
      // Platform public-address horn + subtle concrete slapback echo
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 340;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 3400;
      const peak = ctx.createBiquadFilter();
      peak.type = 'peaking';
      peak.frequency.value = 1450;
      peak.Q.value = 1.6;
      peak.gain.value = 4.2;

      const delay = ctx.createDelay(0.4);
      delay.delayTime.value = 0.135;
      const echoGain = ctx.createGain();
      echoGain.gain.value = 0.24;

      src.connect(hp);
      hp.connect(lp);
      lp.connect(peak);
      peak.connect(outGain);
      peak.connect(delay);
      delay.connect(echoGain);
      echoGain.connect(outGain);
      return;
    }

    if (channel === 'loudspeaker') {
      // Police megaphone horn (520..2500 Hz) + strong clip + short street echo
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 520;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2500;
      const shaper = ctx.createWaveShaper();
      shaper.curve = this.loudspeakerCurve;
      const delay = ctx.createDelay(0.4);
      delay.delayTime.value = 0.17;
      const echoGain = ctx.createGain();
      echoGain.gain.value = 0.22;

      src.connect(hp);
      hp.connect(lp);
      lp.connect(shaper);
      shaper.connect(outGain);
      shaper.connect(delay);
      delay.connect(echoGain);
      echoGain.connect(outGain);
      return;
    }

    if (channel === 'inner-thought') {
      // Lotty's inner-thought law: dry (zero reverb), warm low-mid body, harsh 3.4kHz notch cut,
      // softened highs, smooth compression — buried intimately in the mix like hearing yourself think.
      const warm = ctx.createBiquadFilter();
      warm.type = 'lowshelf';
      warm.frequency.value = 240;
      warm.gain.value = 2.6;
      const notch = ctx.createBiquadFilter();
      notch.type = 'peaking';
      notch.frequency.value = 3400;
      notch.Q.value = 1.8;
      notch.gain.value = -5.5;
      const softHigh = ctx.createBiquadFilter();
      softHigh.type = 'lowpass';
      softHigh.frequency.value = 5200;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -22;
      comp.knee.value = 14;
      comp.ratio.value = 4.2;
      comp.attack.value = 0.008;
      comp.release.value = 0.18;

      outGain.gain.value = Math.max(0.05, Math.min(0.76, volume * 0.78));
      src.connect(warm);
      warm.connect(notch);
      notch.connect(softHigh);
      softHigh.connect(comp);
      comp.connect(outGain);
      return;
    }

    // 'natural' face-to-face dry playback (mild presence smoothing only)
    src.connect(outGain);
  }

  public pickRow(bank: string, idx1Based?: number, preferYelled = false): VoiceManifestRow | null {
    const pool = this.rowsByBank.get(bank);
    if (!pool || pool.length === 0) return null;

    if (idx1Based !== undefined) {
      const exact = pool.find((r) => r.idx === idx1Based);
      if (exact) return exact;
    }

    const filtered = preferYelled ? pool.filter((r) => r.take === 'yelled') : pool;
    const list = filtered.length > 0 ? filtered : pool;
    const prev = this.cursorByBank.get(bank) ?? -1;
    const next = (prev + 1) % list.length;
    this.cursorByBank.set(bank, next);
    return list[next];
  }

  public resolveStationIndex(stationName?: string): number {
    if (!stationName) return 0;
    const norm = stationName.toLowerCase();
    for (let i = 0; i < STATION_NAMES_RU.length; i++) {
      if (
        norm.includes(STATION_NAMES_RU[i].toLowerCase().slice(0, 5)) ||
        norm.includes(STATION_NAMES_EN[i].toLowerCase().slice(0, 5))
      ) {
        return i;
      }
    }
    return 0;
  }

  public pickPlaceFragment(name: string | undefined, voice = 'irina'): VoiceManifestRow | null {
    const idx = this.resolveStationIndex(name) + 1; // 1..10 match F-PLACE_01..10
    const pool = this.rowsByBank.get('F-PLACE');
    if (!pool || pool.length === 0) return null;
    return (
      pool.find((r) => r.idx === idx && r.voice === voice) ??
      pool.find((r) => r.idx === idx) ??
      pool[0]
    );
  }

  public stopActive(): void {
    this.activeSeqToken++;
    if (this.activeSource) {
      try {
        this.activeSource.stop();
      } catch {
        // ignore
      }
      this.activeSource = null;
    }
    this.onDuck?.(false);
  }

  /**
   * Play one or more stitched real WAV clips sequentially through a single channel DSP chain.
   */
  public playSequence(
    rows: VoiceManifestRow[],
    channelOverride?: VoiceChannelTag,
    volume = 0.84,
  ): void {
    if (this.muted || rows.length === 0) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    this.stopActive();
    const myToken = ++this.activeSeqToken;
    const channel: VoiceChannelTag =
      channelOverride && channelOverride !== 'inherits-at-stitch'
        ? channelOverride
        : rows[0].channel === 'inherits-at-stitch'
          ? 'natural'
          : rows[0].channel;

    void (async () => {
      const buffers: AudioBuffer[] = [];
      for (const r of rows) {
        const b = await this.decodeClip(r.relpath);
        if (myToken !== this.activeSeqToken) return;
        if (b) buffers.push(b);
      }
      if (buffers.length === 0 || myToken !== this.activeSeqToken) return;

      this.onDuck?.(true);
      let idx = 0;
      const playNext = () => {
        if (myToken !== this.activeSeqToken || !this.ctx || idx >= buffers.length) {
          this.activeSource = null;
          this.onDuck?.(false);
          return;
        }
        const buf = buffers[idx++];
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        this.activeSource = src;
        this.connectChannelChain(this.ctx, src, channel, volume);
        src.onended = () => {
          if (myToken !== this.activeSeqToken) return;
          playNext();
        };
        src.start();
      };
      playNext();
    })();
  }

  public dispose(): void {
    this.stopActive();
    this.bufferCache.clear();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

export const cityscapeVoiceBank = new CityscapeVoiceBank();
