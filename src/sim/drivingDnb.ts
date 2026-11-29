// Driving DnB / Jungle playlist — 19 verified full-length MP3 tracks under
// /public/audio-gather/dnb-jungle/ (MANIFEST.md).
// Enforces the 5-second driving fade-in law: starts fading in after ~5s of
// driving (when car radio is not overriding) and fades out cleanly on exit.

export interface DnbTrackDef {
  file: string;
  title: string;
  artist: string;
}

export const DNB_BASE_PATH = '/audio-gather/dnb-jungle/';
export const VERIFIED_DNB_TRACK_COUNT = 19;
export const DRIVING_DNB_FADE_DELAY_SEC = 5.0;

export const DNB_TRACKS: readonly DnbTrackDef[] = [
  { file: '01_Cycom_-_Void.mp3', title: 'Void', artist: 'Cycom' },
  { file: '02_Cycom_-_Static_Electrikal.mp3', title: 'Static Electrikal (ft. Dustlab)', artist: 'Cycom' },
  { file: '03_Buzz_-_Revelation.mp3', title: 'Revelation', artist: 'Buzz' },
  { file: '04_Buzz_-_The_Ninth_Wave.mp3', title: 'The Ninth Wave', artist: 'Buzz' },
  { file: '05_Iaka_-_The_One_You_Like.mp3', title: 'The One You Like', artist: 'Iaka' },
  { file: '06_Barth_-_Schizophrenic.mp3', title: 'Schizophrenic', artist: 'Barth' },
  { file: '07_Barth_-_Cyclotron.mp3', title: 'Cyclotron', artist: 'Barth' },
  { file: '08_Martsman_-_Roads.mp3', title: 'Roads', artist: 'Martsman' },
  { file: '09_Martsman_-_Geister.mp3', title: 'Geister', artist: 'Martsman' },
  { file: '10_Macc_-_Empty_Instrument.mp3', title: 'Empty Instrument', artist: 'Macc' },
  { file: '11_dgoHn_-_Vase.mp3', title: 'Vase', artist: 'dgoHn' },
  { file: '12_dgoHn_-_Familiar.mp3', title: 'Familiar', artist: 'dgoHn' },
  { file: '13_Beckett_-_Old_Feelings.mp3', title: 'Old Feelings', artist: 'Beckett' },
  { file: '14_Temulent_-_Angershine.mp3', title: 'Angershine', artist: 'Temulent' },
  { file: '15_Temulent_and_JInitial_-_Domino_Effect.mp3', title: 'Domino Effect', artist: 'Temulent & J.Initial' },
  { file: '16_Throttler_-_Obey.mp3', title: 'Obey', artist: 'Throttler' },
  { file: '17_Blal_-_Carnivore.mp3', title: 'Carnivore', artist: 'Blal' },
  { file: '18_MF_-_Last_Prediction.mp3', title: 'Last Prediction', artist: 'MF' },
  { file: '19_Fucoza_-_B13.mp3', title: 'B13', artist: 'Fucoza' },
];

const TARGET_VOLUME = 0.44;
const DUCKED_VOLUME = 0.14;
const FADE_IN_SEC = 2.4;
const FADE_OUT_SEC = 1.1;

function buildShuffledIndices(len: number, lastPlayed: number): number[] {
  const order = Array.from({ length: len }, (_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  if (len > 1 && order[0] === lastPlayed) {
    const swapIdx = 1 + Math.floor(Math.random() * (len - 1));
    [order[0], order[swapIdx]] = [order[swapIdx], order[0]];
  }
  return order;
}

export class DrivingDnbPlayer {
  private audio: HTMLAudioElement | null = null;
  private queue: number[] = [];
  private cursor = 0;
  private lastTrackIdx = -1;
  private driveTimerSec = 0;
  private fade01 = 0;
  private muted = false;
  private ducked = false;
  private errorStreak = 0;

  private ensureAudio(): HTMLAudioElement | null {
    if (typeof window === 'undefined') return null;
    if (!this.audio) {
      const a = new Audio();
      a.preload = 'auto';
      a.volume = 0;
      a.addEventListener('ended', () => this.nextTrack());
      a.addEventListener('error', () => {
        this.errorStreak++;
        if (this.errorStreak <= DNB_TRACKS.length) this.nextTrack();
      });
      a.addEventListener('canplay', () => {
        this.errorStreak = 0;
      });
      this.audio = a;
    }
    return this.audio;
  }

  private nextIndex(): number {
    if (this.queue.length === 0 || this.cursor >= this.queue.length) {
      this.queue = buildShuffledIndices(DNB_TRACKS.length, this.lastTrackIdx);
      this.cursor = 0;
    }
    const idx = this.queue[this.cursor++];
    this.lastTrackIdx = idx;
    return idx;
  }

  private loadTrack(idx: number): void {
    const a = this.ensureAudio();
    const t = DNB_TRACKS[idx];
    if (!a || !t) return;
    const src = `${DNB_BASE_PATH}${t.file}`;
    if (!a.src.endsWith(src)) {
      a.src = src;
      a.load();
    }
  }

  public nextTrack(): void {
    const idx = this.nextIndex();
    this.loadTrack(idx);
    if (this.fade01 > 0.02 && this.audio) {
      void this.audio.play().catch(() => {});
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.audio) this.audio.muted = muted;
  }

  public setDucked(ducked: boolean): void {
    this.ducked = ducked;
  }

  /** Returns true when DnB is actively audible so on-foot orchestral score can duck/yield. */
  public isAudible(): boolean {
    return this.fade01 > 0.06 && !this.muted;
  }

  public getCurrentTrack(): DnbTrackDef | null {
    if (this.lastTrackIdx < 0) return null;
    return DNB_TRACKS[this.lastTrackIdx] ?? null;
  }

  public update(dt: number, inVehicle: boolean, radioOverriding: boolean): void {
    const shouldPlay = inVehicle && !radioOverriding && !this.muted;
    if (shouldPlay) {
      this.driveTimerSec += dt;
      if (this.driveTimerSec >= DRIVING_DNB_FADE_DELAY_SEC) {
        this.fade01 = Math.min(1, this.fade01 + dt / FADE_IN_SEC);
      }
    } else {
      if (!inVehicle) this.driveTimerSec = 0;
      this.fade01 = Math.max(0, this.fade01 - dt / FADE_OUT_SEC);
    }

    const a = this.ensureAudio();
    if (!a) return;

    if (this.fade01 > 0.005) {
      if (!a.src) {
        this.loadTrack(this.nextIndex());
      }
      const target = this.ducked ? DUCKED_VOLUME : TARGET_VOLUME;
      a.volume = target * this.fade01;
      if (a.paused && this.errorStreak < DNB_TRACKS.length) {
        void a.play().catch(() => {});
      }
    } else if (!a.paused) {
      a.volume = 0;
      a.pause();
    }
  }

  public dispose(): void {
    if (this.audio) {
      this.audio.pause();
      this.audio.src = '';
      this.audio = null;
    }
    this.fade01 = 0;
    this.driveTimerSec = 0;
  }
}
