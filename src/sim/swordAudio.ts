/**
 * Procedural Web Audio synthesizer for the imported klinok sword mechanism:
 * blade whooshes, forte/foible-scaled steel-on-steel clashes, continuous
 * bind-slides, Prise de Fer rhythm snatch sting, falter cues, flesh cuts,
 * and supersonic bullet slicing / deflection.
 */
export class SwordAudioSynth {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  public unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;
      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.44;
      master.connect(ctx.destination);
      this.masterGain = master;

      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    } catch {
      // Ignore restricted headless audio contexts
    }
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 0.44, this.ctx.currentTime, 0.03);
    }
  }

  public playSwordWhoosh(heavy = false, pitchScale = 1.0): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = heavy ? 3.2 : 4.2;
    filter.frequency.setValueAtTime((heavy ? 320 : 520) * pitchScale, now);
    filter.frequency.exponentialRampToValueAtTime((heavy ? 1200 : 1850) * pitchScale, now + 0.07);
    filter.frequency.exponentialRampToValueAtTime(250 * pitchScale, now + 0.2);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(heavy ? 0.52 : 0.36, now + 0.048);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.23);
  }

  public playSteelClash(intensity = 1.0, forteToFoible01 = 0.5, isBeatAside = false): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const pitchMul = 0.84 + forteToFoible01 * 0.44;
    const partials = isBeatAside
      ? [1540, 2620, 4180, 5920, 7420]
      : [1880, 3040, 4620, 6340];

    for (let i = 0; i < partials.length; i++) {
      const osc = this.ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      const base = partials[i] * pitchMul * (0.96 + Math.random() * 0.08);
      osc.frequency.setValueAtTime(base, now);
      osc.frequency.exponentialRampToValueAtTime(base * 0.96, now + 0.56);

      const g = this.ctx.createGain();
      const peak = (0.36 / (i + 1)) * intensity;
      g.gain.setValueAtTime(peak, now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.34 + i * 0.11);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.72);
    }

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'highpass';
    bp.frequency.value = 2600 * pitchMul;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.48 * intensity, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    src.connect(bp);
    bp.connect(ng);
    ng.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.16);
  }

  public playSteelBindSlide(force01 = 0.8): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 7.2;
    bp.frequency.setValueAtTime(2100, now);
    bp.frequency.exponentialRampToValueAtTime(4950, now + 0.13);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.3 * force01, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.16);
  }

  public playRhythmSnatchSting(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const sub = this.ctx.createOscillator();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(110, now);
    sub.frequency.exponentialRampToValueAtTime(42, now + 0.45);
    const subG = this.ctx.createGain();
    subG.gain.setValueAtTime(0.001, now);
    subG.gain.linearRampToValueAtTime(0.62, now + 0.03);
    subG.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
    sub.connect(subG);
    subG.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 0.76);

    const swell = this.ctx.createOscillator();
    swell.type = 'sawtooth';
    swell.frequency.setValueAtTime(146.8, now);
    swell.frequency.exponentialRampToValueAtTime(220, now + 0.24);
    const swellLp = this.ctx.createBiquadFilter();
    swellLp.type = 'lowpass';
    swellLp.frequency.setValueAtTime(380, now);
    swellLp.frequency.exponentialRampToValueAtTime(1600, now + 0.22);
    swellLp.frequency.exponentialRampToValueAtTime(260, now + 0.68);
    const swellG = this.ctx.createGain();
    swellG.gain.setValueAtTime(0.001, now);
    swellG.gain.linearRampToValueAtTime(0.22, now + 0.06);
    swellG.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
    swell.connect(swellLp);
    swellLp.connect(swellG);
    swellG.connect(this.masterGain);
    swell.start(now);
    swell.stop(now + 0.72);

    const freqs = [1568, 2349, 3136, 4698, 6272];
    for (let i = 0; i < freqs.length; i++) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freqs[i], now);
      osc.frequency.exponentialRampToValueAtTime(freqs[i] * 0.99, now + 0.85);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.28 / (i + 1), now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.52 + i * 0.14);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.92);
    }
  }

  public playBotFalterCue(isHitch: boolean): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = isHitch ? 3.8 : 1.6;
    bp.frequency.setValueAtTime(isHitch ? 920 : 520, now);
    bp.frequency.exponentialRampToValueAtTime(isHitch ? 320 : 210, now + 0.22);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.26);
  }

  public playFleshCut(dismember = false, isStab = false): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(isStab ? 168 : dismember ? 155 : 128, now);
    sub.frequency.exponentialRampToValueAtTime(30, now + 0.21);
    const subG = this.ctx.createGain();
    subG.gain.setValueAtTime(dismember || isStab ? 0.76 : 0.56, now);
    subG.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    sub.connect(subG);
    subG.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 0.26);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(isStab ? 1320 : 980, now);
    bp.frequency.exponentialRampToValueAtTime(280, now + 0.19);
    bp.Q.value = isStab ? 2.4 : 1.5;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(dismember ? 0.64 : 0.48, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.23);
  }

  public playBulletSlice(deflected: boolean): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    const freqs = deflected ? [2420, 4180, 6450, 8820] : [2950, 4920, 7200];
    for (let i = 0; i < freqs.length; i++) {
      const osc = this.ctx.createOscillator();
      osc.type = i === 0 ? 'triangle' : 'sine';
      const base = freqs[i] * (0.97 + Math.random() * 0.06);
      osc.frequency.setValueAtTime(base, now);
      osc.frequency.exponentialRampToValueAtTime(base * (deflected ? 0.62 : 0.86), now + 0.36);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.32 / (i + 1), now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.24 + i * 0.07);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.42);
    }

    const whine = this.ctx.createOscillator();
    whine.type = 'sawtooth';
    whine.frequency.setValueAtTime(deflected ? 3400 : 2100, now);
    whine.frequency.exponentialRampToValueAtTime(deflected ? 680 : 390, now + 0.22);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 5.5;
    bp.frequency.setValueAtTime(2400, now);
    const wg = this.ctx.createGain();
    wg.gain.setValueAtTime(0.24, now);
    wg.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    whine.connect(bp);
    bp.connect(wg);
    wg.connect(this.masterGain);
    whine.start(now);
    whine.stop(now + 0.26);
  }

  public dispose(): void {
    try {
      void this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
    this.masterGain = null;
  }
}

export const swordAudio = new SwordAudioSynth();
