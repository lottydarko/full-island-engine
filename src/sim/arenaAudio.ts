// Procedural Web Audio ballistic & foley engine outside src/fps/ for:
//  - Powerful multi-layered realistic gunshots (waveshaped transient crack, chest sub-thump,
//    propellant blast body, mechanical bolt/action clack, & room/street acoustic tail)
//  - Gritty violent weapon reload beats (mag rip, mag slam, bolt rack, shell stab)
//  - Vehicle hijack pull-out rip/thud, bullet metal sparks, car explosion, engine rumble

export type ArenaSoundKind =
  | 'mag_rip'
  | 'mag_slam'
  | 'bolt_slam'
  | 'shell_stab'
  | 'hijack_pull'
  | 'metal_spark'
  | 'car_explode'
  | 'door_slam'
  | 'pump_rack'
  | 'dry_fire';

export type GunshotAudioProfile =
  | 'service_carbine'
  | 'full_auto_carbine'
  | 'pump_shotgun'
  | 'futuristic'
  | 'pistol'
  | 'enemy_carbine';

function makeSoftClipCurve(drive = 2.6): Float32Array<ArrayBuffer> {
  const n = 512;
  const buf = new ArrayBuffer(n * 4);
  const curve = new Float32Array(buf);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    curve[i] = Math.tanh(x * drive) / Math.tanh(drive);
  }
  return curve;
}

class ArenaAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private masterGain: GainNode | null = null;
  private gunBus: GainNode | null = null;
  private gunComp: DynamicsCompressorNode | null = null;
  private gunShaper: WaveShaperNode | null = null;

  private engineOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.72;
      this.masterGain.connect(this.ctx.destination);

      // Punchy dynamics compressor + warm saturation bus for firearms so rapid fire
      // hits chest-hard without digital harshness or ear-splitting clipping
      this.gunComp = this.ctx.createDynamicsCompressor();
      this.gunComp.threshold.value = -12;
      this.gunComp.knee.value = 10;
      this.gunComp.ratio.value = 6.5;
      this.gunComp.attack.value = 0.0015;
      this.gunComp.release.value = 0.11;

      this.gunShaper = this.ctx.createWaveShaper();
      this.gunShaper.curve = makeSoftClipCurve(2.8);
      this.gunShaper.oversample = '2x';

      this.gunBus = this.ctx.createGain();
      this.gunBus.gain.value = 0.92;
      this.gunBus.connect(this.gunShaper);
      this.gunShaper.connect(this.gunComp);
      this.gunComp.connect(this.masterGain);

      const len = Math.floor(this.ctx.sampleRate * 1.4);
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock(): void {
    this.ensureContext();
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : 0.72, this.ctx.currentTime, 0.03);
    }
  }

  private playNoiseBurst(
    durSec: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    gainPeak: number,
    q = 2.0,
    delaySec = 0,
    toGunBus = false,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuf || !this.masterGain) return;
    const dest = toGunBus && this.gunBus ? this.gunBus : this.masterGain;
    const t0 = ctx.currentTime + delaySec;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(35, freqStart), t0);
    filter.frequency.exponentialRampToValueAtTime(Math.max(35, freqEnd), t0 + durSec);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gainPeak, t0 + Math.min(0.003, durSec * 0.14));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + durSec);

    src.connect(filter);
    filter.connect(g);
    g.connect(dest);
    src.start(t0, Math.random() * 0.55);
    src.stop(t0 + durSec + 0.025);
  }

  private playThud(
    freqStart: number,
    freqEnd: number,
    durSec: number,
    gainPeak: number,
    type: OscillatorType = 'triangle',
    delaySec = 0,
    toGunBus = false,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const dest = toGunBus && this.gunBus ? this.gunBus : this.masterGain;
    const t0 = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(22, freqStart), t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(22, freqEnd), t0 + durSec);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gainPeak, t0 + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + durSec);

    osc.connect(g);
    g.connect(dest);
    osc.start(t0);
    osc.stop(t0 + durSec + 0.02);
  }

  /**
   * Realistic multi-layered ballistic gunfire synthesizer:
   * 1. High-SPL supersonic muzzle whip crack (0..18ms)
   * 2. Chest-punch sub-bass shockwave (160 -> 32 Hz)
   * 3. Propellant combustion roar (shaped resonant noise body)
   * 4. Mechanical bolt/carrier metallic clack (player weapons)
   * 5. Concrete/street acoustic tail reflection
   */
  public playGunshot(profile: GunshotAudioProfile, distanceM = 0): void {
    if (this.muted) return;
    const atten = distanceM <= 1 ? 1.0 : Math.max(0.08, 1 / (1 + distanceM * 0.065));
    const jitter = 0.94 + Math.random() * 0.12;
    const isPlayer = distanceM < 1.5;

    if (profile === 'pump_shotgun') {
      // Heavy 12-ga / KS-23 cannon: massive low shockwave + wide ripping roar + deep hall boom
      this.playThud(155 * jitter, 26, 0.24, 1.05 * atten, 'sine', 0, true);
      this.playThud(220 * jitter, 48, 0.14, 0.72 * atten, 'sawtooth', 0, true);
      this.playNoiseBurst(0.022, 'highpass', 2400 * jitter, 900, 0.92 * atten, 1.2, 0, true);
      this.playNoiseBurst(0.19, 'lowpass', 2800 * jitter, 240, 0.96 * atten, 0.85, 0.003, true);
      this.playNoiseBurst(0.38, 'bandpass', 620, 170, 0.44 * atten, 0.75, 0.025, true);
      return;
    }

    if (profile === 'futuristic') {
      // VX-9 tactical heavy shotgun: brutal kinetic punch + high-pressure plasma snap + booming tail
      this.playThud(185 * jitter, 30, 0.20, 0.98 * atten, 'sine', 0, true);
      this.playThud(440 * jitter, 64, 0.09, 0.56 * atten, 'sawtooth', 0, true);
      this.playNoiseBurst(0.024, 'bandpass', 3600 * jitter, 1400, 0.95 * atten, 1.5, 0, true);
      this.playNoiseBurst(0.16, 'lowpass', 3100 * jitter, 280, 0.88 * atten, 0.9, 0.003, true);
      this.playNoiseBurst(0.32, 'bandpass', 740, 190, 0.40 * atten, 0.8, 0.02, true);
      return;
    }

    if (profile === 'full_auto_carbine') {
      // PP-41 fast aggressive carbine/SMG: crisp rapid crack + tight mid bark + bolt chatter
      this.playThud(195 * jitter, 42, 0.085, 0.76 * atten, 'triangle', 0, true);
      this.playNoiseBurst(0.015, 'highpass', 3100 * jitter, 1300, 0.88 * atten, 1.4, 0, true);
      this.playNoiseBurst(0.088, 'bandpass', 1850 * jitter, 380, 0.82 * atten, 1.05, 0.002, true);
      if (isPlayer) {
        this.playNoiseBurst(0.024, 'bandpass', 4600, 2900, 0.34 * atten, 3.8, 0.018, true);
      }
      this.playNoiseBurst(0.18, 'lowpass', 860, 210, 0.28 * atten, 0.7, 0.02, true);
      return;
    }

    if (profile === 'pistol') {
      // 9mm tactical sidearm: sharp supersonic snap + snappy slide slam + crisp room crack
      this.playThud(225 * jitter, 46, 0.08, 0.74 * atten, 'triangle', 0, true);
      this.playNoiseBurst(0.014, 'highpass', 3400 * jitter, 1500, 0.86 * atten, 1.5, 0, true);
      this.playNoiseBurst(0.078, 'bandpass', 2100 * jitter, 440, 0.74 * atten, 1.15, 0.002, true);
      if (isPlayer) {
        this.playNoiseBurst(0.022, 'bandpass', 5100, 3100, 0.32 * atten, 4.2, 0.016, true);
      }
      this.playNoiseBurst(0.16, 'lowpass', 920, 240, 0.26 * atten, 0.75, 0.018, true);
      return;
    }

    // service_carbine & enemy_carbine (5.45 / 5.56 assault rifle): supersonic whip + heavy chest punch + bolt slam
    const pitchBias = profile === 'enemy_carbine' ? 0.92 : 1.0;
    this.playThud(178 * jitter * pitchBias, 36, 0.11, 0.86 * atten, 'sine', 0, true);
    this.playThud(310 * jitter * pitchBias, 72, 0.06, 0.44 * atten, 'sawtooth', 0, true);
    this.playNoiseBurst(0.018, 'highpass', 3200 * jitter, 1150, 0.94 * atten, 1.35, 0, true);
    this.playNoiseBurst(0.115, 'bandpass', 1650 * jitter, 310, 0.88 * atten, 0.95, 0.002, true);
    if (isPlayer) {
      this.playNoiseBurst(0.026, 'bandpass', 4300, 2600, 0.34 * atten, 3.6, 0.02, true);
    }
    this.playNoiseBurst(0.24, 'lowpass', 780, 180, 0.34 * atten, 0.7, 0.022, true);
  }

  public play(kind: ArenaSoundKind): void {
    if (this.muted) return;
    switch (kind) {
      case 'mag_rip':
        this.playNoiseBurst(0.055, 'bandpass', 2500, 980, 0.36, 3.2);
        this.playThud(240, 95, 0.05, 0.25, 'sawtooth');
        break;
      case 'mag_slam':
        this.playThud(175, 50, 0.09, 0.48, 'triangle');
        this.playNoiseBurst(0.048, 'bandpass', 1900, 3400, 0.40, 4.5);
        this.playNoiseBurst(0.028, 'highpass', 3800, 2700, 0.26, 1.4, 0.012);
        break;
      case 'bolt_slam':
        this.playNoiseBurst(0.042, 'bandpass', 2900, 4400, 0.38, 4.0, 0);
        this.playThud(350, 140, 0.038, 0.28, 'square', 0.004);
        this.playNoiseBurst(0.05, 'bandpass', 4000, 1950, 0.44, 3.6, 0.055);
        this.playThud(250, 68, 0.065, 0.36, 'triangle', 0.055);
        break;
      case 'shell_stab':
        this.playThud(290, 115, 0.042, 0.26, 'triangle');
        this.playNoiseBurst(0.034, 'bandpass', 3300, 1750, 0.28, 4.2);
        break;
      case 'pump_rack':
        this.playNoiseBurst(0.045, 'bandpass', 2400, 3600, 0.34, 3.2, 0);
        this.playThud(210, 90, 0.05, 0.26, 'triangle', 0.005);
        this.playNoiseBurst(0.045, 'bandpass', 3400, 1800, 0.36, 3.5, 0.07);
        break;
      case 'dry_fire':
        this.playThud(980, 480, 0.024, 0.22, 'square');
        this.playNoiseBurst(0.018, 'highpass', 4200, 2600, 0.16, 2.5);
        break;
      case 'hijack_pull':
        this.playNoiseBurst(0.07, 'bandpass', 1900, 820, 0.4, 2.6, 0);
        this.playNoiseBurst(0.18, 'bandpass', 720, 310, 0.36, 1.3, 0.08);
        this.playThud(135, 44, 0.17, 0.5, 'triangle', 0.16);
        break;
      case 'door_slam':
        this.playThud(120, 38, 0.12, 0.44, 'triangle');
        this.playNoiseBurst(0.06, 'lowpass', 950, 240, 0.3, 1.2);
        break;
      case 'metal_spark':
        this.playNoiseBurst(0.05, 'highpass', 3400, 5800, 0.24, 2.2);
        this.playThud(1100 + Math.random() * 550, 460, 0.035, 0.14, 'sine');
        break;
      case 'car_explode':
        this.playThud(115, 22, 0.7, 0.92, 'sawtooth', 0, true);
        this.playThud(78, 18, 0.8, 0.78, 'triangle', 0.02, true);
        this.playNoiseBurst(0.72, 'lowpass', 1950, 130, 0.88, 0.9, 0, true);
        break;
    }
  }

  public updateEngine(active: boolean, speedAbsMps: number, throttle01: number): void {
    if (!active || this.muted) {
      if (this.engineGain && this.ctx) {
        this.engineGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.08);
      }
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    if (!this.engineOsc || !this.engineSubOsc || !this.engineGain || !this.engineFilter) {
      this.engineFilter = ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 260;
      this.engineFilter.Q.value = 2.2;

      this.engineGain = ctx.createGain();
      this.engineGain.gain.value = 0.0001;

      this.engineOsc = ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 46;

      this.engineSubOsc = ctx.createOscillator();
      this.engineSubOsc.type = 'triangle';
      this.engineSubOsc.frequency.value = 23;

      this.engineOsc.connect(this.engineFilter);
      this.engineSubOsc.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);

      this.engineOsc.start();
      this.engineSubOsc.start();
    }
    const rpmNorm = Math.min(1, speedAbsMps / 24 + throttle01 * 0.25);
    const baseHz = 40 + rpmNorm * 82;
    this.engineOsc.frequency.setTargetAtTime(baseHz, ctx.currentTime, 0.06);
    this.engineSubOsc.frequency.setTargetAtTime(baseHz * 0.5, ctx.currentTime, 0.06);
    this.engineFilter.frequency.setTargetAtTime(190 + rpmNorm * 460, ctx.currentTime, 0.06);
    this.engineGain.gain.setTargetAtTime(0.08 + throttle01 * 0.06, ctx.currentTime, 0.06);
  }

  public dispose(): void {
    try {
      this.engineOsc?.stop();
      this.engineSubOsc?.stop();
    } catch {
      // ignore
    }
    this.engineOsc = null;
    this.engineSubOsc = null;
    this.engineGain = null;
    this.engineFilter = null;
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

export const arenaAudio = new ArenaAudioEngine();
