// Real recorded ballistic, explosion, and vehicle audio engine outside src/fps/.
// Wires the verified project audio packs on disk:
//  - /audio-gather/sfx-gunfire/ (38 real recorded gunfire, pump, reload & explosion files)
//  - /audio-gather/sfx-vehicle/ (38 usable real vehicle engine, cabin, tire, door, horn & crash files;
//    the 3 rejected files in MANIFEST.md are excluded and absent from disk)
//  - /audio-gather/dnb-jungle/ (19 verified real DnB/jungle driving tracks wired via drivingDnb.ts)
// Enforces take rotation, space-aware acoustic filtering (street/interior/underground/rooftop),
// darker/farther enemy gunshot treatment, strict polyphony caps, and zero synth substitutes
// for the wired real audio packs.

import { demoAlbum } from './demoAlbum';

export const HAS_EXTERNAL_GUNFIRE_PACK = true;
export const HAS_EXTERNAL_VEHICLE_PACK = true;
export const HAS_EXTERNAL_DNB_PACK = true;

export const VERIFIED_GUNFIRE_FILE_COUNT = 38;
export const VERIFIED_VEHICLE_FILE_COUNT = 38;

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
  | 'bomb_explode'
  | 'door_open'
  | 'door_slam'
  | 'engine_start'
  | 'horn'
  | 'vehicle_crash_med'
  | 'vehicle_crash_large'
  | 'pump_rack'
  | 'dry_fire'
  | 'flashlight_click'
  | 'van_doors'
  | 'snatch_grab'
  | 'stash_use'
  | 'cash_count'
  | 'butt_strike'
  | 'head_bash'
  | 'knife_stab'
  | 'knife_slash'
  | 'stealth_choke'
  | 'maul_breath'
  | 'maul_claw';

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

const GUNFIRE_BASE = '/audio-gather/sfx-gunfire/';
const VEHICLE_BASE = '/audio-gather/sfx-vehicle/';

// Exact verified 38-file gunfire & explosion manifest pools
const GUNFIRE_POOLS = {
  pistolNear: [
    'pistol_walther_ppq_9mm_near.wav',
    'pistol_1911_45_near.wav',
    'pistol_bersa_380_near.wav',
    'pistol_sw642_38sp_near.wav',
  ],
  pistolMid: ['pistol_1911_45_mid.wav', 'pistol_1911_45_mid_02.wav'],
  carbineNear: [
    'rifle_ak47_single_near.wav',
    'rifle_ar15_556_near.wav',
    'carbine_sks_762_near.wav',
    'carbine_marlin_3030_near.wav',
  ],
  carbineMid: ['rifle_ar15_556_mid.wav', 'rifle_ak47_burst_near.wav'],
  autoNear: [
    'rifle_ak47_burst_near.wav',
    'auto_ak47_longburst_near.wav',
    'auto_ppsh_longburst_near.wav',
    'auto_swedishk_burst_near.wav',
    'auto_swedishk_longburst_near.wav',
  ],
  autoMid: ['auto_ak47_burst_mid.wav', 'auto_ak47_longburst_mid.wav'],
  shotgunNear: [
    'shotgun_benelli_nova_12ga_near.wav',
    'shotgun_mossberg_12ga_near.wav',
    'shotgun_charlesdaly_12ga_near.wav',
  ],
  shotgunMid: [
    'shotgun_charlesdaly_12ga_mid.wav',
    'shotgun_charlesdaly_12ga_mid_02.wav',
    'shotgun_winchester_m12_12ga_mid.wav',
  ],
  shotgunPump: ['shotgun_pump_cock_01.wav', 'shotgun_pump_cycle_02.wav'],
  sniper: [
    'sniper_mosin_762x54_near.wav',
    'sniper_mosin_762x54_near_02.wav',
    'sniper_springfield1917_3006_near.wav',
    'sniper_tikka_3006_near.wav',
  ],
  explosionLarge: ['explosion_large_bomb_01.wav', 'explosion_large_big_01.flac'],
  explosionSmall: [
    'explosion_small_grenade_01.wav',
    'explosion_small_distant_01.ogg',
    'explosion_distant_muffled_01.wav',
    'explosion_distant_multiple_01.ogg',
  ],
  reloadRifle: ['reload_assault_rifle_01.wav'],
  reloadPistol: ['reload_pistol_01.wav'],
} as const;

// Exact verified 37-file vehicle manifest pools (ZERO rejected files)
const VEHICLE_POOLS = {
  engineLoop: ['engine_loop_4s_ccby.wav', 'driving_moving_car_cc0.wav'],
  cabinLoop: ['driving_cabin_cruise_pd.mp3', 'driving_cabin_ambiance.mp3'],
  truckLoop: ['truck_idle_and_drive.mp3', 'truck_idle_and_pull_off.mp3'],
  engineStart: [
    'engine_start_cc0_a.wav',
    'engine_start_cc0_b.wav',
    'engine_start_cc0_c.wav',
    'engine_start_oldcar_crank_catch.mp3',
    'engine_start_and_driveaway_pd.ogg',
    'engine_beetle_start_idle_rev_drive.ogg',
  ],
  engineRev: ['engine_rev_inside_car.mp3', 'engine_rev_muscle_car.mp3', 'driving_suv_pass_by.mp3', 'truck_driving_off.mp3'],
  tireLoop: ['tires_squeal_loop_3s.wav', 'tires_skid_loop_1s.wav'],
  tireScreech: [
    'driving_cornering_fast_tire_squeal.mp3',
    'tires_loosing_control_screech.mp3',
    'tires_spinning_out_skid.mp3',
  ],
  doorOpen: ['door_open_a.ogg', 'door_open_b.ogg'],
  doorSlam: [
    'door_close_slam_a.ogg',
    'door_close_slam_b.ogg',
    'door_close_slam_c.ogg',
    'door_close_starninjas.ogg',
    'car_door_close_outside.mp3',
  ],
  horn: ['horn_car_cc0.wav', 'horn_honk_short.mp3', 'horn_beetle_vintage_takes.ogg'],
  blinker: [
    'turn_signal_click_a.wav',
    'turn_signal_click_b.wav',
    'turn_signal_click_c.wav',
    'turn_signal_blinker_click.wav',
    'turn_signal_blinker_pattern.wav',
  ],
  crashMedium: ['crash_real_medium_bridge_strike.wav'],
  crashLarge: ['crash_real_large_multi_vehicle.wav'],
} as const;

function makeSoftClipCurve(drive = 2.4): Float32Array<ArrayBuffer> {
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

  // Real looping vehicle audio nodes (ZERO synth oscillators)
  private engineSrc: AudioBufferSourceNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private cabinSrc: AudioBufferSourceNode | null = null;
  private cabinGain: GainNode | null = null;
  private tireSrc: AudioBufferSourceNode | null = null;
  private tireGain: GainNode | null = null;

  private vanSrc: AudioBufferSourceNode | null = null;
  private vanGain: GainNode | null = null;
  private vanFilter: BiquadFilterNode | null = null;

  private acousticSpace: AcousticSpace = 'street';
  private fireDuckTimer: number | null = null;
  private muted = false;

  // Stacking & polyphony caps (Round 1 Item 15)
  private activeGunVoices = 0;
  private activeFoleyVoices = 0;
  private readonly maxGunVoices = 7;
  private readonly maxFoleyVoices = 10;
  private lastPlayedByKey = new Map<string, number>();
  private takeCursor = new Map<string, number>();

  private bufferCache = new Map<string, AudioBuffer>();
  private loadingUrls = new Set<string>();
  private preloadStarted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.86;
      this.masterGain.connect(this.ctx.destination);

      this.gunComp = this.ctx.createDynamicsCompressor();
      this.gunComp.threshold.value = -10;
      this.gunComp.knee.value = 10;
      this.gunComp.ratio.value = 5.5;
      this.gunComp.attack.value = 0.0015;
      this.gunComp.release.value = 0.14;

      this.gunShaper = this.ctx.createWaveShaper();
      this.gunShaper.curve = makeSoftClipCurve(2.2);
      this.gunShaper.oversample = '2x';

      this.gunBus = this.ctx.createGain();
      this.gunBus.gain.value = 1.08;
      this.gunBus.connect(this.gunShaper);
      this.gunShaper.connect(this.gunComp);
      this.gunComp.connect(this.masterGain);

      const len = Math.floor(this.ctx.sampleRate * 1.2);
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
    if (ctx && !this.preloadStarted) {
      this.preloadRealBuffers();
    }
  }

  private loadUrl(url: string): void {
    if (this.bufferCache.has(url) || this.loadingUrls.has(url) || typeof fetch === 'undefined') {
      return;
    }
    this.loadingUrls.add(url);
    void fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .then((ab) => (ab && this.ctx ? this.ctx.decodeAudioData(ab) : null))
      .then((decoded) => {
        if (decoded) {
          this.bufferCache.set(url, decoded);
        }
      })
      .catch(() => {
        // Leave uncached if browser codec skips an exotic format (e.g. flac)
      })
      .finally(() => {
        this.loadingUrls.delete(url);
      });
  }

  private preloadRealBuffers(): void {
    if (this.preloadStarted || typeof fetch === 'undefined') return;
    this.preloadStarted = true;

    // PERF (Nov 28, Muse): starter set only. pickBufferFromPool already
    // lazy-loads any pool on first use, so preloading all ~83 SFX files at
    // boot only bought startup decode time and decoded-PCM RAM — the
    // Chromebook's scarcest resource. Preload just the player's own guns,
    // reloads, the pump, and one small explosion; everything else (vehicle
    // set, distant variants, large explosions) loads on first use.
    const starterPools: readonly (readonly string[])[] = [
      GUNFIRE_POOLS.pistolNear,
      GUNFIRE_POOLS.carbineNear,
      GUNFIRE_POOLS.autoNear,
      GUNFIRE_POOLS.shotgunNear,
      GUNFIRE_POOLS.shotgunPump,
      GUNFIRE_POOLS.reloadRifle,
      GUNFIRE_POOLS.reloadPistol,
      GUNFIRE_POOLS.explosionSmall,
    ];
    for (const pool of starterPools) {
      for (const file of pool) {
        this.loadUrl(`${GUNFIRE_BASE}${file}`);
      }
    }

    // 3. Preload existing zombie samples
    const zombieFiles = [
      'zombie_better_than_that.mp3',
      'zombie_down_1.mp3',
      'zombie_hit_1.mp3',
      'zombie_lowhp_1.mp3',
      'zombie_pit_1.mp3',
      'zombie_spot_1.mp3',
      'zombie_swarm_1.mp3',
      'zombie_whiff_1.mp3',
    ];
    for (const file of zombieFiles) {
      this.loadUrl(`/audio/zombies/${file}`);
    }
  }

  private pickBufferFromPool(
    poolKey: string,
    base: string,
    files: readonly string[],
  ): AudioBuffer | null {
    if (files.length === 0) return null;
    const start = ((this.takeCursor.get(poolKey) ?? -1) + 1) % files.length;
    for (let i = 0; i < files.length; i++) {
      const idx = (start + i) % files.length;
      const url = `${base}${files[idx]}`;
      const buf = this.bufferCache.get(url);
      if (buf) {
        this.takeCursor.set(poolKey, idx);
        return buf;
      }
      this.loadUrl(url);
    }
    return null;
  }

  private playDecodedSample(
    buf: AudioBuffer,
    opts: {
      volume: number;
      rate?: number;
      toGunBus?: boolean;
      maxDurationSec?: number;
      offsetSec?: number;
      lowpassHz?: number;
      highpassHz?: number;
      spaceFilter?: boolean;
      delaySec?: number;
      /** Player-gun warmth (item 8): +dB lowshelf @220 Hz, −0.4×dB highshelf @6.8 kHz */
      bodyDb?: number;
    },
  ): boolean {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return false;
    const toGun = Boolean(opts.toGunBus && this.gunBus);
    const dest = toGun && this.gunBus ? this.gunBus : this.masterGain;

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = opts.rate ?? 1.0;

    let tail: AudioNode = src;

    if (opts.highpassHz && opts.highpassHz > 20) {
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = opts.highpassHz;
      tail.connect(hp);
      tail = hp;
    }

    if (opts.lowpassHz && opts.lowpassHz < 19000) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = opts.lowpassHz;
      tail.connect(lp);
      tail = lp;
    }

    if (opts.spaceFilter) {
      const sp = this.acousticSpace;
      if (sp === 'interior') {
        const shelf = ctx.createBiquadFilter();
        shelf.type = 'peaking';
        shelf.frequency.value = 1200;
        shelf.Q.value = 1.2;
        shelf.gain.value = 3.2;
        tail.connect(shelf);
        tail = shelf;
      } else if (sp === 'underground') {
        const boom = ctx.createBiquadFilter();
        boom.type = 'lowshelf';
        boom.frequency.value = 260;
        boom.gain.value = 5.5;
        tail.connect(boom);
        tail = boom;
      } else if (sp === 'rooftop') {
        const air = ctx.createBiquadFilter();
        air.type = 'highshelf';
        air.frequency.value = 2800;
        air.gain.value = 2.4;
        tail.connect(air);
        tail = air;
      }
    }

    if (opts.bodyDb && opts.bodyDb !== 0) {
      const ls = ctx.createBiquadFilter();
      ls.type = 'lowshelf';
      ls.frequency.value = 220;
      ls.gain.value = opts.bodyDb;
      tail.connect(ls);
      tail = ls;
      const hs = ctx.createBiquadFilter();
      hs.type = 'highshelf';
      hs.frequency.value = 6800;
      hs.gain.value = -0.4 * opts.bodyDb;
      tail.connect(hs);
      tail = hs;
    }

    const g = ctx.createGain();
    const t0 = ctx.currentTime + (opts.delaySec ?? 0);
    const vol = Math.max(0.001, opts.volume);
    g.gain.setValueAtTime(vol, t0);

    const availDur = Math.max(0.04, buf.duration - (opts.offsetSec ?? 0));
    const playDur = opts.maxDurationSec ? Math.min(availDur, opts.maxDurationSec) : availDur;
    if (opts.maxDurationSec && playDur < availDur) {
      g.gain.setValueAtTime(vol, t0 + Math.max(0.02, playDur - 0.045));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + playDur);
    }

    tail.connect(g);
    g.connect(dest);

    if (toGun) this.activeGunVoices++;
    else this.activeFoleyVoices++;
    src.onended = () => {
      if (toGun) this.activeGunVoices = Math.max(0, this.activeGunVoices - 1);
      else this.activeFoleyVoices = Math.max(0, this.activeFoleyVoices - 1);
      try {
        src.disconnect();
        tail.disconnect();
        g.disconnect();
      } catch {
        // Already disconnected
      }
    };

    const offset = opts.offsetSec ? Math.min(Math.max(0, opts.offsetSec), Math.max(0, buf.duration - 0.05)) : 0;
    if (opts.maxDurationSec) {
      src.start(t0, offset, playDur + 0.01);
    } else {
      src.start(t0, offset);
    }
    return true;
  }

  public playZombieSample(file: string, distanceM = 0, volume = 0.72): boolean {
    if (this.muted) return false;
    const now = performance.now();
    const last = this.lastPlayedByKey.get(`z:${file}`) ?? 0;
    if (now - last < 420) return false;
    const ctx = this.ensureContext();
    const url = `/audio/zombies/${file}`;
    const buf = this.bufferCache.get(url);
    if (!ctx || !buf || !this.masterGain) {
      this.loadUrl(url);
      return false;
    }
    if (this.activeFoleyVoices >= this.maxFoleyVoices) return false;
    this.lastPlayedByKey.set(`z:${file}`, now);

    const atten = distanceM <= 1.5 ? 1 : Math.max(0.12, 1 / (1 + distanceM * 0.055));
    return this.playDecodedSample(buf, {
      volume: volume * atten,
      rate: 0.94 + Math.random() * 0.12,
    });
  }

  private canSpawnVoice(
    key: string,
    minIntervalMs: number,
    isGun: boolean,
    priority = false,
  ): boolean {
    const now = performance.now();
    const last = this.lastPlayedByKey.get(key) ?? 0;
    if (now - last < minIntervalMs) return false;
    if (isGun) {
      const cap = priority ? this.maxGunVoices + 6 : this.maxGunVoices;
      if (this.activeGunVoices >= cap) return false;
    } else if (this.activeFoleyVoices >= this.maxFoleyVoices) {
      return false;
    }
    if (this.lastPlayedByKey.size > 128) {
      this.lastPlayedByKey.clear();
    }
    this.lastPlayedByKey.set(key, now);
    return true;
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : 0.86, this.ctx.currentTime, 0.03);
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

  /** Lightweight melee / knife / non-firearm impact foley (no gunfire/vehicle synth). */
  private playMeleeNoise(
    durSec: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    gainPeak: number,
    q = 2.0,
    delaySec = 0,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuf || !this.masterGain) return;
    const t0 = ctx.currentTime + delaySec;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(40, freqStart), t0);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t0 + durSec);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, gainPeak), t0 + Math.min(0.004, durSec * 0.16));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + durSec);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    this.activeFoleyVoices++;
    src.onended = () => {
      this.activeFoleyVoices = Math.max(0, this.activeFoleyVoices - 1);
    };
    src.start(t0, Math.random() * 0.5);
    src.stop(t0 + durSec + 0.03);
  }

  private playMeleeThud(
    freqStart: number,
    freqEnd: number,
    durSec: number,
    gainPeak: number,
    type: OscillatorType = 'triangle',
    delaySec = 0,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const t0 = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(25, freqStart), t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(25, freqEnd), t0 + durSec);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, gainPeak), t0 + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + durSec);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t0);
    osc.stop(t0 + durSec + 0.025);
  }

  /**
   * Play a REAL recorded gunshot from /audio-gather/sfx-gunfire/ with take rotation,
   * distance attenuation, darker enemy EQ, and space-aware filtering.
   * Returns true if a real recorded sound (or melee sound) played.
   */
  public playGunshot(profile: GunshotAudioProfile, distanceM = 0): boolean {
    if (this.muted) return false;
    this.unlock();

    const isPlayerShot =
      distanceM < 1.5 &&
      profile !== 'enemy_carbine' &&
      profile !== 'enemy_full_auto' &&
      profile !== 'enemy_pistol';
    const cdMs = isPlayerShot ? 24 : profile === 'sniper' || profile === 'sniper_crack' ? 80 : 60;
    if (!this.canSpawnVoice(`gun:${profile}`, cdMs, true, isPlayerShot)) return false;

    if (profile === 'sword_swing') {
      this.playMeleeNoise(0.11, 'bandpass', 1900 + Math.random() * 400, 420, 0.42, 1.6);
      this.playMeleeThud(165, 68, 0.08, 0.22, 'triangle');
      return true;
    }
    if (profile === 'sword_hit') {
      this.playMeleeThud(130, 42, 0.12, 0.58, 'triangle');
      this.playMeleeNoise(0.06, 'bandpass', 2600, 800, 0.45, 2.2);
      return true;
    }

    const atten = distanceM <= 1.2 ? 1.0 : Math.max(0.1, 1 / (1 + distanceM * 0.042));
    // DYNAMICS (item 8, player only): wider per-shot rate jitter (0.93–1.07 vs
    // 0.96–1.04) and a per-shot volume swing (0.92–1.08) so no two of the
    // player's shots sound identical. Enemy fire keeps the old tight jitter.
    const jitter = isPlayerShot ? 0.93 + Math.random() * 0.14 : 0.96 + Math.random() * 0.08;
    const dynVol = isPlayerShot ? 0.92 + Math.random() * 0.16 : 1.0;
    const isFar = distanceM > 14;
    const isEnemy = !isPlayerShot;

    if (distanceM < 34) {
      this.notifyGunfireDuck();
    }

    // Distant/enemy shots are darker & rolled off above 3.4kHz..7kHz; player shots stay full-spectrum crisp
    const distLowpass = isEnemy
      ? Math.max(1600, 7200 - distanceM * 95)
      : this.acousticSpace === 'underground'
        ? 11500
        : 19500;

    if (profile === 'sniper_crack') {
      const buf = this.pickBufferFromPool('sniper', GUNFIRE_BASE, GUNFIRE_POOLS.sniper);
      if (buf) {
        return this.playDecodedSample(buf, {
          volume: 0.92,
          rate: 1.18 * jitter,
          toGunBus: true,
          maxDurationSec: 0.28,
          highpassHz: 1100,
          spaceFilter: true,
        });
      }
      return false;
    }

    if (profile === 'sniper') {
      const buf = this.pickBufferFromPool('sniper', GUNFIRE_BASE, GUNFIRE_POOLS.sniper);
      if (buf) {
        return this.playDecodedSample(buf, {
          volume: (isPlayerShot ? 1.05 * dynVol : 1.05) * atten,
          rate: 0.96 * jitter,
          toGunBus: true,
          lowpassHz: isFar ? Math.max(2200, 8200 - distanceM * 55) : 18500,
          spaceFilter: true,
          bodyDb: isPlayerShot ? 3 : undefined,
        });
      }
      return false;
    }

    if (profile === 'pump_shotgun' || profile === 'futuristic') {
      const pool = isFar ? GUNFIRE_POOLS.shotgunMid : GUNFIRE_POOLS.shotgunNear;
      const buf = this.pickBufferFromPool(
        profile === 'futuristic' ? 'shotgunVx9' : 'shotgun',
        GUNFIRE_BASE,
        pool,
      );
      if (buf) {
        return this.playDecodedSample(buf, {
          volume: (profile === 'pump_shotgun' ? 1.12 : 1.02) * (isPlayerShot ? dynVol : 1) * atten,
          rate: (profile === 'futuristic' ? 1.04 : 0.98) * jitter,
          toGunBus: true,
          lowpassHz: distLowpass,
          spaceFilter: true,
          // WARMTH (item 8): the two big guns get the full body EQ
          bodyDb: isPlayerShot ? 4 : undefined,
        });
      }
      return false;
    }

    if (profile === 'full_auto_carbine' || profile === 'enemy_full_auto') {
      const pool = isFar || profile === 'enemy_full_auto' ? GUNFIRE_POOLS.autoMid : GUNFIRE_POOLS.autoNear;
      const buf = this.pickBufferFromPool('auto', GUNFIRE_BASE, pool);
      if (buf) {
        // Trim burst recording cleanly to a punchy single-round / short-burst window per trigger event
        return this.playDecodedSample(buf, {
          volume: (isPlayerShot ? 1.02 * dynVol : 0.92) * atten,
          rate: (profile === 'enemy_full_auto' ? 0.92 : 1.0) * jitter,
          toGunBus: true,
          maxDurationSec: 0.28,
          lowpassHz: distLowpass,
          spaceFilter: true,
          bodyDb: isPlayerShot ? 3 : undefined,
        });
      }
      return false;
    }

    if (profile === 'pistol' || profile === 'enemy_pistol') {
      const pool = isFar || profile === 'enemy_pistol' ? GUNFIRE_POOLS.pistolMid : GUNFIRE_POOLS.pistolNear;
      const buf = this.pickBufferFromPool('pistol', GUNFIRE_BASE, pool);
      if (buf) {
        return this.playDecodedSample(buf, {
          volume: (isPlayerShot ? 0.96 * dynVol : 0.88) * atten,
          rate: (profile === 'enemy_pistol' ? 0.93 : 1.0) * jitter,
          toGunBus: true,
          lowpassHz: distLowpass,
          spaceFilter: true,
          bodyDb: isPlayerShot ? 3 : undefined,
        });
      }
      return false;
    }

    // service_carbine & enemy_carbine
    const pool = isFar || profile === 'enemy_carbine' ? GUNFIRE_POOLS.carbineMid : GUNFIRE_POOLS.carbineNear;
    const buf = this.pickBufferFromPool('carbine', GUNFIRE_BASE, pool);
    if (buf) {
      return this.playDecodedSample(buf, {
        volume: (isPlayerShot ? 1.06 * dynVol : 0.96) * atten,
        rate: (profile === 'enemy_carbine' ? 0.92 : 1.0) * jitter,
        toGunBus: true,
        maxDurationSec: 0.68,
        lowpassHz: distLowpass,
        spaceFilter: true,
        bodyDb: isPlayerShot ? 3 : undefined,
      });
    }
    return false;
  }

  public play(kind: ArenaSoundKind, distanceM = 0, variant = 0): void {
    if (this.muted) return;
    this.unlock();

    const isBlast = kind === 'car_explode' || kind === 'bomb_explode';
    const minCd = kind === 'metal_spark' ? 110 : isBlast ? 140 : 45;
    if (!this.canSpawnVoice(`sfx:${kind}`, minCd, isBlast)) return;

    const atten = distanceM <= 1.5 ? 1.0 : Math.max(0.14, 1 / (1 + distanceM * 0.035));

    switch (kind) {
      case 'mag_rip':
      case 'mag_slam':
      case 'bolt_slam':
      case 'shell_stab': {
        const useRifle = kind === 'bolt_slam' || kind === 'shell_stab';
        const buf = this.pickBufferFromPool(
          useRifle ? 'reloadRifle' : 'reloadPistol',
          GUNFIRE_BASE,
          useRifle ? GUNFIRE_POOLS.reloadRifle : GUNFIRE_POOLS.reloadPistol,
        );
        if (buf) {
          const offset =
            kind === 'mag_rip'
              ? 0.02
              : kind === 'mag_slam'
                ? Math.min(0.45, buf.duration * 0.35)
                : kind === 'bolt_slam'
                  ? Math.min(0.75, buf.duration * 0.55)
                  : 0.12;
          this.playDecodedSample(buf, {
            volume: 0.68,
            rate: 0.96 + Math.random() * 0.08,
            offsetSec: offset,
            maxDurationSec: 0.34,
          });
        }
        break;
      }
      case 'pump_rack': {
        const buf = this.pickBufferFromPool('pump', GUNFIRE_BASE, GUNFIRE_POOLS.shotgunPump);
        if (buf) {
          this.playDecodedSample(buf, {
            volume: 0.78,
            rate: 0.97 + Math.random() * 0.06,
          });
        }
        break;
      }
      case 'door_open': {
        const buf = this.pickBufferFromPool('doorOpen', VEHICLE_BASE, VEHICLE_POOLS.doorOpen);
        if (buf) {
          this.playDecodedSample(buf, { volume: 0.72 * atten, rate: 0.96 + Math.random() * 0.08 });
        }
        break;
      }
      case 'door_slam':
      case 'van_doors': {
        const buf = this.pickBufferFromPool('doorSlam', VEHICLE_BASE, VEHICLE_POOLS.doorSlam);
        if (buf) {
          this.playDecodedSample(buf, {
            volume: (kind === 'van_doors' ? 0.9 : 0.78) * atten,
            rate: kind === 'van_doors' ? 0.86 : 0.95 + Math.random() * 0.1,
          });
        }
        break;
      }
      case 'engine_start': {
        const buf = this.pickBufferFromPool('engineStart', VEHICLE_BASE, VEHICLE_POOLS.engineStart);
        if (buf) {
          this.playDecodedSample(buf, {
            volume: 0.76 * atten,
            maxDurationSec: 1.65,
          });
        }
        break;
      }
      case 'horn': {
        const buf = this.pickBufferFromPool('horn', VEHICLE_BASE, VEHICLE_POOLS.horn);
        if (buf) {
          this.playDecodedSample(buf, {
            volume: 0.7 * atten,
            maxDurationSec: 0.85,
          });
        }
        break;
      }
      case 'vehicle_crash_med': {
        const buf = this.pickBufferFromPool('crashMed', VEHICLE_BASE, VEHICLE_POOLS.crashMedium);
        if (buf) {
          this.playDecodedSample(buf, {
            volume: 0.86 * atten,
            rate: 0.95 + Math.random() * 0.1,
            maxDurationSec: 1.4,
          });
        }
        break;
      }
      case 'vehicle_crash_large': {
        const buf = this.pickBufferFromPool('crashLarge', VEHICLE_BASE, VEHICLE_POOLS.crashLarge);
        if (buf) {
          this.playDecodedSample(buf, {
            volume: 0.95 * atten,
            rate: 0.95 + Math.random() * 0.08,
            maxDurationSec: 2.1,
          });
        }
        break;
      }
      case 'car_explode':
      case 'bomb_explode': {
        this.notifyGunfireDuck();
        const isDistant = distanceM > 52;
        const pool =
          kind === 'bomb_explode' && !isDistant
            ? GUNFIRE_POOLS.explosionLarge
            : isDistant
              ? GUNFIRE_POOLS.explosionSmall
              : GUNFIRE_POOLS.explosionLarge;
        const buf =
          this.pickBufferFromPool(isDistant ? 'expSmall' : 'expLarge', GUNFIRE_BASE, pool) ??
          this.pickBufferFromPool('expFallback', GUNFIRE_BASE, GUNFIRE_POOLS.explosionSmall);
        if (buf) {
          this.playDecodedSample(buf, {
            volume: Math.min(1.08, 1.05 * atten),
            rate: kind === 'bomb_explode' ? 0.92 : 0.98 + Math.random() * 0.06,
            toGunBus: true,
            lowpassHz: isDistant ? 2600 : 18500,
            spaceFilter: true,
          });
        }
        break;
      }
      case 'hijack_pull': {
        const openBuf = this.pickBufferFromPool('doorOpen', VEHICLE_BASE, VEHICLE_POOLS.doorOpen);
        if (openBuf) {
          this.playDecodedSample(openBuf, { volume: 0.82, rate: 1.06 });
        }
        this.playMeleeNoise(0.16, 'bandpass', 880, 320, 0.34, 1.4, 0.08);
        break;
      }
      case 'usurp_throw': {
        this.playMeleeNoise(0.12, 'bandpass', 1400, 420, 0.36, 1.5, 0);
        this.playMeleeThud(112, 32, 0.22, 0.62, 'sine', 0.14);
        const slamBuf = this.pickBufferFromPool('doorSlam', VEHICLE_BASE, VEHICLE_POOLS.doorSlam);
        if (slamBuf) {
          this.playDecodedSample(slamBuf, { volume: 0.72, delaySec: 0.24 });
        }
        break;
      }
      case 'break_in_jimmy': {
        const blink = this.pickBufferFromPool('blinker', VEHICLE_BASE, VEHICLE_POOLS.blinker);
        if (blink) {
          this.playDecodedSample(blink, { volume: 0.65, rate: 1.3, maxDurationSec: 0.25 });
        }
        const openBuf = this.pickBufferFromPool('doorOpen', VEHICLE_BASE, VEHICLE_POOLS.doorOpen);
        if (openBuf) {
          this.playDecodedSample(openBuf, { volume: 0.74, delaySec: 0.22 });
        }
        break;
      }
      case 'alarm_chirp': {
        const horn = this.pickBufferFromPool('horn', VEHICLE_BASE, VEHICLE_POOLS.horn);
        if (horn) {
          this.playDecodedSample(horn, { volume: 0.42, rate: 1.45, maxDurationSec: 0.14 });
          this.playDecodedSample(horn, { volume: 0.38, rate: 1.45, maxDurationSec: 0.14, delaySec: 0.2 });
        }
        break;
      }
      case 'metal_spark': {
        const med = this.pickBufferFromPool('crashMed', VEHICLE_BASE, VEHICLE_POOLS.crashMedium);
        if (med) {
          this.playDecodedSample(med, {
            volume: 0.45 * atten,
            rate: 1.35,
            highpassHz: 1400,
            maxDurationSec: 0.22,
          });
        }
        break;
      }
      case 'dry_fire':
      case 'flashlight_click': {
        const click = this.pickBufferFromPool('blinker', VEHICLE_BASE, VEHICLE_POOLS.blinker);
        if (click) {
          this.playDecodedSample(click, {
            volume: 0.55,
            rate: kind === 'flashlight_click' ? 1.55 : 1.15,
            maxDurationSec: 0.12,
          });
        }
        break;
      }
      case 'snatch_grab':
        this.playMeleeThud(140, 38, 0.2, 0.64, 'triangle', 0);
        this.playMeleeNoise(0.22, 'bandpass', 1100, 280, 0.48, 1.4, 0.02);
        break;
      case 'stash_use':
        this.playMeleeNoise(0.24, 'bandpass', 1500, 3800, 0.32, 1.7, 0);
        this.playMeleeThud(74, 142, 0.22, 0.38, 'sine', 0.06);
        break;
      case 'cash_count':
        for (let i = 0; i < 3; i++) {
          this.playMeleeNoise(0.032, 'bandpass', 3200, 1900, 0.22, 2.2, i * 0.065);
        }
        break;
      case 'butt_strike':
        this.playMeleeThud(145, 36, 0.16, 0.78, 'triangle', 0);
        this.playMeleeNoise(0.055, 'bandpass', 1800, 520, 0.52, 1.8, 0);
        break;
      case 'head_bash': {
        // GRAVITY MELEE BASH (item 10) — the loudest, wettest hit in the game.
        // Layers: skull CRACK on contact (brittle transient + splinter tail),
        // wet SQUELCH underneath, low THUMP for body. variant = beat index:
        // beat 1 cracks loudest/sharpest; later beats crack duller (crack
        // share 1.0 → 0.76 → 0.52) as the skull gives and the squelch grows.
        const beat = Math.min(2, Math.max(0, variant));
        const crack = 1 - beat * 0.24;
        this.playMeleeThud(112, 30, 0.24, 0.98, 'sine', 0);
        this.playMeleeNoise(0.032, 'bandpass', 3500 - beat * 420, 1600, 0.9 * crack, 1.1, 0);
        this.playMeleeThud(330 - beat * 45, 95, 0.055, 0.55 * crack, 'triangle', 0);
        this.playMeleeNoise(0.014, 'bandpass', 2700, 1300, 0.34 * crack, 1.3, 0.028);
        this.playMeleeNoise(0.012, 'bandpass', 2300, 1100, 0.24 * crack, 1.3, 0.058);
        this.playMeleeNoise(0.012, 'bandpass', 1900, 900, 0.16 * crack, 1.3, 0.095);
        this.playMeleeNoise(0.17 + beat * 0.035, 'lowpass', 920 - beat * 160, 230, 0.6 + beat * 0.07, 0.8, 0.012);
        this.playMeleeNoise(0.11, 'bandpass', 640, 300, 0.42, 1.6, 0.02);
        break;
      }
      case 'knife_stab':
        this.playMeleeThud(125, 42, 0.11, 0.6, 'sine', 0);
        this.playMeleeNoise(0.075, 'bandpass', 2800, 1100, 0.48, 2.2, 0);
        break;
      case 'knife_slash':
        this.playMeleeNoise(0.085, 'bandpass', 3600, 1400, 0.48, 2.6, 0);
        this.playMeleeThud(178, 65, 0.06, 0.34, 'triangle', 0.01);
        break;
      case 'stealth_choke':
        this.playMeleeNoise(0.18, 'lowpass', 540, 180, 0.32, 1.2, 0);
        this.playMeleeThud(76, 32, 0.22, 0.34, 'sine', 0.14);
        break;
      case 'maul_breath':
        // 1M Critical ragged gasping inhale + wet wheeze exhale (variant scales severity)
        this.playMeleeNoise(0.32, 'bandpass', 680 - Math.min(240, variant * 60), 320, 0.26, 2.4, 0);
        this.playMeleeNoise(0.28, 'lowpass', 420, 190, 0.20, 1.5, 0.30);
        this.playMeleeThud(58, 42, 0.16, 0.22, 'sine', 0.04);
        break;
      case 'maul_claw':
        // 1M Obsidian-blade slash/pierce screech + flesh impact
        this.playMeleeNoise(0.095, 'bandpass', 4200, 1650, 0.62, 3.0, 0);
        this.playMeleeThud(140, 48, 0.14, 0.68, 'triangle', 0.01);
        break;
    }
  }

  private ensureEngineLoops(ctx: AudioContext): boolean {
    if (this.engineSrc && this.engineGain && this.engineFilter) return true;
    const engBuf = this.bufferCache.get(`${VEHICLE_BASE}${VEHICLE_POOLS.engineLoop[0]}`);
    if (!engBuf || !this.masterGain) {
      this.loadUrl(`${VEHICLE_BASE}${VEHICLE_POOLS.engineLoop[0]}`);
      this.loadUrl(`${VEHICLE_BASE}${VEHICLE_POOLS.cabinLoop[0]}`);
      this.loadUrl(`${VEHICLE_BASE}${VEHICLE_POOLS.tireLoop[0]}`);
      return false;
    }

    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 620;

    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0.0001;

    this.engineSrc = ctx.createBufferSource();
    this.engineSrc.buffer = engBuf;
    this.engineSrc.loop = true;
    this.engineSrc.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);
    this.engineSrc.start();

    const cabBuf = this.bufferCache.get(`${VEHICLE_BASE}${VEHICLE_POOLS.cabinLoop[0]}`);
    if (cabBuf) {
      this.cabinGain = ctx.createGain();
      this.cabinGain.gain.value = 0.0001;
      this.cabinSrc = ctx.createBufferSource();
      this.cabinSrc.buffer = cabBuf;
      this.cabinSrc.loop = true;
      this.cabinSrc.connect(this.cabinGain);
      this.cabinGain.connect(this.masterGain);
      this.cabinSrc.start();
    }

    const tireBuf = this.bufferCache.get(`${VEHICLE_BASE}${VEHICLE_POOLS.tireLoop[0]}`);
    if (tireBuf) {
      this.tireGain = ctx.createGain();
      this.tireGain.gain.value = 0.0001;
      this.tireSrc = ctx.createBufferSource();
      this.tireSrc.buffer = tireBuf;
      this.tireSrc.loop = true;
      this.tireSrc.connect(this.tireGain);
      this.tireGain.connect(this.masterGain);
      this.tireSrc.start();
    }

    return true;
  }

  /**
   * Real recorded engine, cabin cruise & drift tire squeal loops from /audio-gather/sfx-vehicle/.
   * ZERO oscillator synthesis.
   */
  public updateEngine(
    active: boolean,
    speedAbsMps: number,
    throttle01: number,
    driftSlip01 = 0,
  ): void {
    if (!active || this.muted) {
      if (this.ctx) {
        this.engineGain?.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.09);
        this.cabinGain?.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.1);
        this.tireGain?.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.06);
      }
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx || !this.ensureEngineLoops(ctx)) return;

    const speedNorm = Math.min(1, speedAbsMps / 26);
    const rpmNorm = Math.min(1, speedNorm * 0.78 + throttle01 * 0.34);
    const rate = 0.74 + rpmNorm * 0.82;
    this.engineSrc!.playbackRate.setTargetAtTime(rate, ctx.currentTime, 0.07);
    this.engineFilter!.frequency.setTargetAtTime(420 + rpmNorm * 1650, ctx.currentTime, 0.07);
    this.engineGain!.gain.setTargetAtTime(0.14 + throttle01 * 0.14 + speedNorm * 0.08, ctx.currentTime, 0.07);

    if (this.cabinGain && this.cabinSrc) {
      this.cabinSrc.playbackRate.setTargetAtTime(0.88 + speedNorm * 0.28, ctx.currentTime, 0.12);
      this.cabinGain.gain.setTargetAtTime(0.04 + speedNorm * 0.14, ctx.currentTime, 0.12);
    }

    if (this.tireGain && this.tireSrc) {
      const slipGain = speedAbsMps > 3.2 ? Math.max(0, driftSlip01 - 0.18) * 0.28 : 0.0001;
      this.tireSrc.playbackRate.setTargetAtTime(0.92 + speedNorm * 0.22, ctx.currentTime, 0.06);
      this.tireGain.gain.setTargetAtTime(Math.max(0.0001, slipGain), ctx.currentTime, 0.05);
    }
  }

  /** Distinct Snatch Van real diesel truck recording (stalk idle vs high-RPM charge). */
  public updateVanProximityAudio(active: boolean, distM: number, isFastCharge: boolean): void {
    if (!active || this.muted || distM > 82) {
      if (this.vanGain && this.ctx) {
        this.vanGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.12);
      }
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    if (!this.vanSrc || !this.vanGain || !this.vanFilter) {
      const truckBuf = this.bufferCache.get(`${VEHICLE_BASE}${VEHICLE_POOLS.truckLoop[0]}`);
      if (!truckBuf) {
        this.loadUrl(`${VEHICLE_BASE}${VEHICLE_POOLS.truckLoop[0]}`);
        return;
      }
      this.vanFilter = ctx.createBiquadFilter();
      this.vanFilter.type = 'lowpass';
      this.vanFilter.frequency.value = 520;
      this.vanGain = ctx.createGain();
      this.vanGain.gain.value = 0.0001;
      this.vanSrc = ctx.createBufferSource();
      this.vanSrc.buffer = truckBuf;
      this.vanSrc.loop = true;
      this.vanSrc.connect(this.vanFilter);
      this.vanFilter.connect(this.vanGain);
      this.vanGain.connect(this.masterGain);
      this.vanSrc.start();
    }
    const maxAudible = isFastCharge ? 82 : 42;
    const prox = Math.max(0, 1 - distM / maxAudible);
    const rate = isFastCharge ? 1.18 + prox * 0.26 : 0.78 + prox * 0.12;
    const filterHz = isFastCharge ? 1200 + prox * 2200 : 340 + prox * 420;
    const vol = (isFastCharge ? 0.34 : 0.22) * (prox * prox * 0.65 + prox * 0.35);
    this.vanSrc.playbackRate.setTargetAtTime(rate, ctx.currentTime, 0.09);
    this.vanFilter.frequency.setTargetAtTime(filterHz, ctx.currentTime, 0.09);
    this.vanGain.gain.setTargetAtTime(Math.max(0.0001, vol), ctx.currentTime, 0.09);
  }

  public dispose(): void {
    if (this.fireDuckTimer !== null) {
      window.clearTimeout(this.fireDuckTimer);
      this.fireDuckTimer = null;
    }
    demoAlbum.setFireDucked(false);
    try {
      this.engineSrc?.stop();
      this.cabinSrc?.stop();
      this.tireSrc?.stop();
      this.vanSrc?.stop();
    } catch {
      // ignore
    }
    this.engineSrc = null;
    this.engineGain = null;
    this.engineFilter = null;
    this.cabinSrc = null;
    this.cabinGain = null;
    this.tireSrc = null;
    this.tireGain = null;
    this.vanSrc = null;
    this.vanGain = null;
    this.vanFilter = null;
    this.bufferCache.clear();
    this.loadingUrls.clear();
    this.preloadStarted = false;
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

export const arenaAudio = new ArenaAudioEngine();
