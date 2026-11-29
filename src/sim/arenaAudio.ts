// Procedural Web Audio ballistic & foley engine outside src/fps/ for:
//  - Powerful multi-layered realistic gunshots (waveshaped transient crack, chest sub-thump,
//    propellant blast body, mechanical bolt/action clack, & space-aware acoustic tail)
//  - Sniper supersonic crack + distant boom + rooftop canyon echo
//  - Space-aware acoustics (street, interior, underground tunnel boom, rooftop open slap)
//  - Gritty violent weapon reload beats, sword swing/hit, break-in jimmy, usurp throw,
//    Snatch Van diesel stalk vs fast-come charge engine scream, & auto-ducking of music

import { demoAlbum } from './demoAlbum';

// Honest asset availability flags for external audio packs referenced in Round 1 notes.
// Checked against workspace disk: none of the external audio-gather packs are shipped in this repo.
export const HAS_EXTERNAL_GUNFIRE_PACK = false;
export const HAS_EXTERNAL_VEHICLE_PACK = false;
export const HAS_EXTERNAL_DNB_PACK = false;

export type AcousticSpace = 'street' | 'interior' | 'underground' | 'rooftop';

export type ArenaSoundKind =
  | 'mag_rip'
  | 'mag_slam'
  | 'bolt_slam'
  | 'shell_stab'
  | 'hijack_pull'
  | 'usurp_throw'
  | 'break_in_jimmy'
  | 'alarm_chirp'
  | 'metal_spark'
  | 'car_explode'
  | 'door_slam'
  | 'pump_rack'
  | 'dry_fire'
  | 'flashlight_click'
  | 'van_doors'
  | 'snatch_grab'
  | 'stash_use'
  | 'cash_count'
  | 'butt_strike'
  | 'knife_stab'
  | 'knife_slash'
  | 'stealth_choke';

export type GunshotAudioProfile =
  | 'service_carbine'
  | 'full_auto_carbine'
  | 'pump_shotgun'
  | 'futuristic'
  | 'pistol'
  | 'sword_swing'
  | 'sword_hit'
  | 'enemy_carbine'
  | 'enemy_full_auto'
  | 'enemy_pistol'
  | 'sniper'
  | 'sniper_crack';

function makeSoftClipCurve(drive = 2.8): Float32Array<ArrayBuffer> {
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

  private vanOsc: OscillatorNode | null = null;
  private vanGain: GainNode | null = null;
  private vanFilter: BiquadFilterNode | null = null;

  private acousticSpace: AcousticSpace = 'street';
  private fireDuckTimer: number | null = null;
  private muted = false;

  // Stacking & polyphony caps (Round 1 Item 15): prevent 20+ layered sounds mushing
  private activeGunVoices = 0;
  private activeFoleyVoices = 0;
  private readonly maxGunVoices = 6;
  private readonly maxFoleyVoices = 8;
  private lastPlayedByKey = new Map<string, number>();
  private zombieBuffers = new Map<string, AudioBuffer>();
  private zombieLoadingStarted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.82;
      this.masterGain.connect(this.ctx.destination);

      // Punchy dynamics compressor + warm saturation bus so guns sit loudest in mix
      this.gunComp = this.ctx.createDynamicsCompressor();
      this.gunComp.threshold.value = -11;
      this.gunComp.knee.value = 10;
      this.gunComp.ratio.value = 6.0;
      this.gunComp.attack.value = 0.0012;
      this.gunComp.release.value = 0.12;

      this.gunShaper = this.ctx.createWaveShaper();
      this.gunShaper.curve = makeSoftClipCurve(2.9);
      this.gunShaper.oversample = '2x';

      this.gunBus = this.ctx.createGain();
      this.gunBus.gain.value = 1.05;
      this.gunBus.connect(this.gunShaper);
      this.gunShaper.connect(this.gunComp);
      this.gunComp.connect(this.masterGain);

      const len = Math.floor(this.ctx.sampleRate * 1.6);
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
    const ctx = this.ensureContext();
    if (ctx && !this.zombieLoadingStarted) {
      this.preloadRealBuffers();
    }
  }

  private preloadRealBuffers(): void {
    if (this.zombieLoadingStarted || typeof fetch === 'undefined') return;
    this.zombieLoadingStarted = true;
    const files = [
      'zombie_better_than_that.mp3',
      'zombie_down_1.mp3',
      'zombie_hit_1.mp3',
      'zombie_lowhp_1.mp3',
      'zombie_pit_1.mp3',
      'zombie_spot_1.mp3',
      'zombie_swarm_1.mp3',
      'zombie_whiff_1.mp3',
    ];
    for (const file of files) {
      void fetch(`/audio/zombies/${file}`)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .then((ab) => (ab && this.ctx ? this.ctx.decodeAudioData(ab) : null))
        .then((decoded) => {
          if (decoded) this.zombieBuffers.set(file, decoded);
        })
        .catch(() => {});
    }
  }

  public playZombieSample(file: string, distanceM = 0, volume = 0.72): boolean {
    if (this.muted) return false;
    const now = performance.now();
    const last = this.lastPlayedByKey.get(`z:${file}`) ?? 0;
    if (now - last < 420) return false;
    const ctx = this.ensureContext();
    const buf = this.zombieBuffers.get(file);
    if (!ctx || !buf || !this.masterGain) return false;
    if (this.activeFoleyVoices >= this.maxFoleyVoices) return false;
    this.lastPlayedByKey.set(`z:${file}`, now);

    const atten = distanceM <= 1.5 ? 1 : Math.max(0.12, 1 / (1 + distanceM * 0.055));
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = 0.94 + Math.random() * 0.12;
    const g = ctx.createGain();
    g.gain.value = volume * atten;
    src.connect(g);
    g.connect(this.masterGain);
    this.activeFoleyVoices++;
    src.onended = () => {
      this.activeFoleyVoices = Math.max(0, this.activeFoleyVoices - 1);
    };
    src.start();
    return true;
  }

  private canSpawnVoice(key: string, minIntervalMs: number, isGun: boolean): boolean {
    const now = performance.now();
    const last = this.lastPlayedByKey.get(key) ?? 0;
    if (now - last < minIntervalMs) return false;
    if (isGun) {
      if (this.activeGunVoices >= this.maxGunVoices) return false;
    } else if (this.activeFoleyVoices >= this.maxFoleyVoices) {
      return false;
    }
    this.lastPlayedByKey.set(key, now);
    return true;
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : 0.82, this.ctx.currentTime, 0.03);
    }
  }

  public setAcousticSpace(space: AcousticSpace): void {
    this.acousticSpace = space;
  }

  public getAcousticSpace(): AcousticSpace {
    return this.acousticSpace;
  }

  private notifyGunfireDuck(): void {
    demoAlbum.setFireDucked(true);
    if (typeof window !== 'undefined') {
      if (this.fireDuckTimer !== null) window.clearTimeout(this.fireDuckTimer);
      this.fireDuckTimer = window.setTimeout(() => {
        demoAlbum.setFireDucked(false);
        this.fireDuckTimer = null;
      }, 650);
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
    g.gain.linearRampToValueAtTime(Math.max(0.0002, gainPeak), t0 + Math.min(0.003, durSec * 0.14));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + durSec);

    src.connect(filter);
    filter.connect(g);
    g.connect(dest);
    if (toGunBus) this.activeGunVoices++;
    else this.activeFoleyVoices++;
    src.onended = () => {
      if (toGunBus) this.activeGunVoices = Math.max(0, this.activeGunVoices - 1);
      else this.activeFoleyVoices = Math.max(0, this.activeFoleyVoices - 1);
    };
    src.start(t0, Math.random() * 0.55);
    src.stop(t0 + durSec + 0.03);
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
    osc.frequency.setValueAtTime(Math.max(20, freqStart), t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + durSec);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, gainPeak), t0 + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + durSec);

    osc.connect(g);
    g.connect(dest);
    osc.start(t0);
    osc.stop(t0 + durSec + 0.025);
  }

  /** Space-aware reflection tail tailored to street, interior, underground tunnel, or rooftop */
  private playAcousticTail(atten: number, weight: number, isSniper = false): void {
    const sp = this.acousticSpace;
    if (sp === 'interior') {
      // Tight drywall/wood snap reflection, short decay
      this.playNoiseBurst(0.16 * weight, 'bandpass', 1100, 320, 0.28 * atten, 1.4, 0.015, true);
    } else if (sp === 'underground') {
      // Concrete tunnel rumble + slapback boom
      this.playNoiseBurst(0.46 * weight, 'lowpass', 620, 110, 0.44 * atten, 0.85, 0.022, true);
      this.playNoiseBurst(0.28 * weight, 'bandpass', 480, 170, 0.24 * atten, 1.3, 0.095, true);
    } else if (sp === 'rooftop' || isSniper) {
      // Open air snap + distant block echo
      this.playNoiseBurst(0.42 * weight, 'bandpass', 920, 200, 0.32 * atten, 0.9, 0.032, true);
      this.playNoiseBurst(0.25 * weight, 'lowpass', 680, 180, 0.18 * atten, 0.7, 0.145, true);
    } else {
      // Street canyon crisp urban slap
      this.playNoiseBurst(0.28 * weight, 'lowpass', 840, 190, 0.34 * atten, 0.75, 0.024, true);
      this.playNoiseBurst(0.18 * weight, 'bandpass', 720, 260, 0.16 * atten, 1.1, 0.088, true);
    }
  }

  /**
   * Realistic multi-layered ballistic gunfire synthesizer:
   * 1. High-SPL supersonic muzzle whip crack (0..18ms)
   * 2. Chest-punch sub-bass shockwave
   * 3. Propellant combustion roar
   * 4. Mechanical bolt/carrier clack (player) or darker detune (enemy)
   * 5. Space-aware reflection tail (street/interior/underground/rooftop)
   */
  public playGunshot(profile: GunshotAudioProfile, distanceM = 0): void {
    if (this.muted) return;
    const isPlayerShot = distanceM < 1.5;
    const cdMs = isPlayerShot ? 28 : profile === 'sniper' || profile === 'sniper_crack' ? 75 : 55;
    if (!this.canSpawnVoice(`gun:${profile}`, cdMs, true)) return;
    if (profile === 'sword_swing') {
      this.playNoiseBurst(0.11, 'bandpass', 1900 + Math.random() * 400, 420, 0.44, 1.6);
      this.playThud(170, 68, 0.08, 0.22, 'triangle');
      return;
    }
    if (profile === 'sword_hit') {
      this.playThud(130, 42, 0.12, 0.62, 'triangle');
      this.playNoiseBurst(0.06, 'bandpass', 2600, 800, 0.48, 2.2);
      return;
    }

    const atten = distanceM <= 1.2 ? 1.0 : Math.max(0.09, 1 / (1 + distanceM * 0.045));
    const jitter = 0.93 + Math.random() * 0.14;
    const isPlayer = distanceM < 1.5;

    if (distanceM < 32) {
      this.notifyGunfireDuck();
    }

    if (profile === 'sniper_crack') {
      // Sharp near-miss supersonic snap preceding the distant sniper boom
      this.playNoiseBurst(0.016, 'highpass', 4200 * jitter, 1450, 0.96, 1.6, 0, true);
      this.playThud(440 * jitter, 95, 0.045, 0.45, 'sawtooth', 0, true);
      this.playAcousticTail(0.55, 1.15, true);
      return;
    }

    if (profile === 'sniper') {
      // High-caliber 7.62x54R / .338 bolt rifle: whip crack + deep chest shockwave + rooftop canyon boom
      this.playThud(162 * jitter, 25, 0.26, 1.05 * atten, 'sine', 0, true);
      this.playThud(290 * jitter, 42, 0.14, 0.66 * atten, 'sawtooth', 0, true);
      this.playNoiseBurst(0.022, 'highpass', 3800 * jitter, 1200, 0.98 * atten, 1.4, 0, true);
      this.playNoiseBurst(0.22, 'bandpass', 1450 * jitter, 240, 0.92 * atten, 0.85, 0.003, true);
      this.playAcousticTail(atten, 1.45, true);
      return;
    }

    if (profile === 'pump_shotgun') {
      // Heavy 12-ga / KS-23 cannon: massive low shockwave + wide ripping roar
      this.playThud(155 * jitter, 26, 0.24, 1.05 * atten, 'sine', 0, true);
      this.playThud(220 * jitter, 48, 0.14, 0.72 * atten, 'sawtooth', 0, true);
      this.playNoiseBurst(0.022, 'highpass', 2400 * jitter, 900, 0.92 * atten, 1.2, 0, true);
      this.playNoiseBurst(0.19, 'lowpass', 2800 * jitter, 240, 0.96 * atten, 0.85, 0.003, true);
      this.playAcousticTail(atten, 1.25);
      return;
    }

    if (profile === 'futuristic') {
      // VX-9 heavy kinetic shotgun: high-pressure snap + low sub punch
      this.playThud(185 * jitter, 30, 0.20, 0.98 * atten, 'sine', 0, true);
      this.playThud(440 * jitter, 64, 0.09, 0.56 * atten, 'sawtooth', 0, true);
      this.playNoiseBurst(0.024, 'bandpass', 3600 * jitter, 1400, 0.95 * atten, 1.5, 0, true);
      this.playNoiseBurst(0.16, 'lowpass', 3100 * jitter, 280, 0.88 * atten, 0.9, 0.003, true);
      this.playAcousticTail(atten, 1.15);
      return;
    }

    if (profile === 'full_auto_carbine' || profile === 'enemy_full_auto') {
      const darkBias = profile === 'enemy_full_auto' ? 0.86 : 1.0;
      this.playThud(195 * jitter * darkBias, 42 * darkBias, 0.085, 0.78 * atten, 'triangle', 0, true);
      this.playNoiseBurst(0.015, 'highpass', 3100 * jitter * darkBias, 1250, 0.88 * atten, 1.4, 0, true);
      this.playNoiseBurst(0.088, 'bandpass', 1850 * jitter * darkBias, 360, 0.84 * atten, 1.05, 0.002, true);
      if (isPlayer) {
        this.playNoiseBurst(0.024, 'bandpass', 4600 * jitter, 2900, 0.34 * atten, 3.8, 0.018, true);
      }
      this.playAcousticTail(atten, 0.85);
      return;
    }

    if (profile === 'pistol' || profile === 'enemy_pistol') {
      const darkBias = profile === 'enemy_pistol' ? 0.88 : 1.0;
      this.playThud(225 * jitter * darkBias, 46, 0.08, 0.76 * atten, 'triangle', 0, true);
      this.playNoiseBurst(0.014, 'highpass', 3400 * jitter * darkBias, 1500, 0.86 * atten, 1.5, 0, true);
      this.playNoiseBurst(0.078, 'bandpass', 2100 * jitter * darkBias, 440, 0.76 * atten, 1.15, 0.002, true);
      if (isPlayer) {
        this.playNoiseBurst(0.022, 'bandpass', 5100 * jitter, 3100, 0.32 * atten, 4.2, 0.016, true);
      }
      this.playAcousticTail(atten, 0.78);
      return;
    }

    // service_carbine & enemy_carbine (5.45 / 5.56 rifle)
    const pitchBias = profile === 'enemy_carbine' ? 0.89 : 1.0;
    this.playThud(178 * jitter * pitchBias, 36, 0.11, 0.88 * atten, 'sine', 0, true);
    this.playThud(310 * jitter * pitchBias, 72, 0.06, 0.46 * atten, 'sawtooth', 0, true);
    this.playNoiseBurst(0.018, 'highpass', 3200 * jitter * pitchBias, 1150, 0.94 * atten, 1.35, 0, true);
    this.playNoiseBurst(0.115, 'bandpass', 1650 * jitter * pitchBias, 310, 0.88 * atten, 0.95, 0.002, true);
    if (isPlayer) {
      this.playNoiseBurst(0.026, 'bandpass', 4300 * jitter, 2600, 0.34 * atten, 3.6, 0.02, true);
    }
    this.playAcousticTail(atten, 1.0);
  }

  public play(kind: ArenaSoundKind): void {
    if (this.muted) return;
    const minCd = kind === 'metal_spark' ? 95 : kind === 'car_explode' ? 140 : 45;
    if (!this.canSpawnVoice(`sfx:${kind}`, minCd, kind === 'car_explode')) return;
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
      case 'flashlight_click':
        this.playThud(1420, 740, 0.018, 0.22, 'square');
        this.playNoiseBurst(0.014, 'highpass', 5200, 3400, 0.18, 3.2);
        break;
      case 'hijack_pull':
        this.playNoiseBurst(0.07, 'bandpass', 1900, 820, 0.42, 2.6, 0);
        this.playNoiseBurst(0.18, 'bandpass', 720, 310, 0.38, 1.3, 0.08);
        this.playThud(135, 44, 0.17, 0.52, 'triangle', 0.16);
        break;
      case 'usurp_throw':
        // Cloth rip -> body heave -> heavy street asphalt thud
        this.playNoiseBurst(0.06, 'bandpass', 2200, 920, 0.44, 2.2, 0);
        this.playNoiseBurst(0.14, 'bandpass', 880, 340, 0.34, 1.4, 0.06);
        this.playThud(108, 30, 0.22, 0.68, 'sine', 0.18);
        this.playNoiseBurst(0.09, 'lowpass', 620, 140, 0.42, 1.0, 0.18);
        break;
      case 'break_in_jimmy':
        // Metallic lockpick scrape -> latch pop -> door ajar
        this.playNoiseBurst(0.055, 'bandpass', 3600, 5200, 0.28, 5.2, 0);
        this.playNoiseBurst(0.05, 'bandpass', 4100, 2600, 0.30, 4.6, 0.14);
        this.playThud(440, 180, 0.045, 0.32, 'square', 0.28);
        this.playThud(135, 44, 0.10, 0.38, 'triangle', 0.34);
        break;
      case 'alarm_chirp':
        this.playThud(2240, 2240, 0.055, 0.22, 'square', 0);
        this.playThud(2240, 2240, 0.055, 0.20, 'square', 0.12);
        break;
      case 'van_doors':
        // Heavy steel sliding van door slam open on rail
        this.playNoiseBurst(0.24, 'bandpass', 740, 260, 0.54, 1.9, 0);
        this.playThud(95, 34, 0.16, 0.56, 'sawtooth', 0.19);
        break;
      case 'snatch_grab':
        this.playThud(150, 36, 0.22, 0.72, 'sawtooth', 0);
        this.playNoiseBurst(0.24, 'bandpass', 1200, 280, 0.52, 1.4, 0.02);
        break;
      case 'stash_use':
        // Sharp inhale rush + deep pulse
        this.playNoiseBurst(0.22, 'bandpass', 1400, 3600, 0.28, 1.8, 0);
        this.playThud(72, 140, 0.24, 0.42, 'sine', 0.08);
        break;
      case 'cash_count':
        for (let i = 0; i < 3; i++) {
          this.playNoiseBurst(0.032, 'bandpass', 3200, 1900, 0.24, 2.2, i * 0.07);
        }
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
        this.notifyGunfireDuck();
        this.playThud(115, 20, 0.78, 0.96, 'sawtooth', 0, true);
        this.playThud(74, 16, 0.88, 0.84, 'triangle', 0.02, true);
        this.playNoiseBurst(0.82, 'lowpass', 2100, 110, 0.94, 0.9, 0, true);
        this.playAcousticTail(1.0, 1.6);
        break;
      case 'butt_strike':
        // Heavy polymer/steel gun-butt crunch + skull/bone thump
        this.playThud(148, 36, 0.16, 0.88, 'triangle', 0);
        this.playNoiseBurst(0.055, 'bandpass', 1850, 520, 0.58, 1.8, 0);
        this.playNoiseBurst(0.04, 'highpass', 2900, 1400, 0.34, 1.4, 0.01);
        break;
      case 'knife_stab':
        // Wet punch + sharp steel slide-in
        this.playThud(125, 42, 0.11, 0.64, 'sine', 0);
        this.playNoiseBurst(0.075, 'bandpass', 2800, 1100, 0.52, 2.2, 0);
        break;
      case 'knife_slash':
        // Crisp short-blade air whip + cut
        this.playNoiseBurst(0.085, 'bandpass', 3600, 1400, 0.52, 2.6, 0);
        this.playThud(180, 65, 0.06, 0.36, 'triangle', 0.01);
        break;
      case 'stealth_choke':
        // Muffled cloth/throat grapple + quiet slump (no loud gunfire/alert)
        this.playNoiseBurst(0.18, 'lowpass', 540, 180, 0.34, 1.2, 0);
        this.playThud(76, 32, 0.22, 0.36, 'sine', 0.14);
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

  /** Distinct Snatch Van audio: deep diesel stalk rumble OR screaming high-RPM Fast Come charge */
  public updateVanProximityAudio(active: boolean, distM: number, isFastCharge: boolean): void {
    if (!active || this.muted || distM > 82) {
      if (this.vanGain && this.ctx) {
        this.vanGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.12);
      }
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    if (!this.vanOsc || !this.vanGain || !this.vanFilter) {
      this.vanFilter = ctx.createBiquadFilter();
      this.vanFilter.type = 'bandpass';
      this.vanFilter.Q.value = 2.6;
      this.vanGain = ctx.createGain();
      this.vanGain.gain.value = 0.0001;
      this.vanOsc = ctx.createOscillator();
      this.vanOsc.type = 'sawtooth';
      this.vanOsc.connect(this.vanFilter);
      this.vanFilter.connect(this.vanGain);
      this.vanGain.connect(this.masterGain);
      this.vanOsc.start();
    }
    const maxAudible = isFastCharge ? 82 : 42;
    const prox = Math.max(0, 1 - distM / maxAudible);
    const hz = isFastCharge ? 118 + prox * 62 : 34 + prox * 16;
    const filterHz = isFastCharge ? 640 + prox * 920 : 120 + prox * 160;
    const vol = (isFastCharge ? 0.15 : 0.095) * (prox * prox * 0.7 + prox * 0.3);
    this.vanOsc.frequency.setTargetAtTime(hz, ctx.currentTime, 0.08);
    this.vanFilter.frequency.setTargetAtTime(filterHz, ctx.currentTime, 0.08);
    this.vanGain.gain.setTargetAtTime(Math.max(0.0001, vol), ctx.currentTime, 0.08);
  }

  public dispose(): void {
    if (this.fireDuckTimer !== null) {
      window.clearTimeout(this.fireDuckTimer);
      this.fireDuckTimer = null;
    }
    demoAlbum.setFireDucked(false);
    try {
      this.engineOsc?.stop();
      this.engineSubOsc?.stop();
      this.vanOsc?.stop();
    } catch {
      // ignore
    }
    this.engineOsc = null;
    this.engineSubOsc = null;
    this.engineGain = null;
    this.engineFilter = null;
    this.vanOsc = null;
    this.vanGain = null;
    this.vanFilter = null;
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

export const arenaAudio = new ArenaAudioEngine();
