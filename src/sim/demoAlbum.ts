// Demo album — orchestral only, automatic, NOT switchable (Lotty's lock,
// Nov 28, 2026). In demo mode (?demo=1) this album starts with the demo and
// plays continuously underneath everything — menu screens and gameplay —
// crossfaded back-to-back like the menu player, looping forever. There are
// NO controls: no picker, no skip, no station. The track list lives in
// /audio/demo-album/manifest.json (6 movements from the Musopen shelf,
// ~160 kbps, ~45 MB total — kept lean so the demo runs smoothly).
// Quips duck the album briefly while a line plays (setDucked).

export interface DemoAlbumTrack {
  file: string;
  title: string;
  durationSec?: number;
}

const BASE_PATH = '/audio/demo-album/';
const CROSSFADE_SEC = 4;
const BASE_VOLUME = 0.42;
const FIRE_DUCK_VOLUME = 0.25;
const DUCK_VOLUME = 0.13;
const TICK_MS = 200;

export class DemoAlbum {
  private tracks: DemoAlbumTrack[] = [];
  private els: HTMLAudioElement[] = [];
  private activeEl = 0;
  private trackIdx = 0;
  private running = false;
  private muted = false;
  private ducked = false;
  private fireDucked = false;
  private musicYielded = false;
  private fade: { from: number; to: number; startedAt: number } | null = null;
  private tickId: number | null = null;
  private errorStreak = 0;
  private gestureHooked = false;
  private manifestPromise: Promise<void> | null = null;

  private targetVolume(): number {
    if (this.muted || this.musicYielded) return 0;
    if (this.ducked) return DUCK_VOLUME;
    if (this.fireDucked) return FIRE_DUCK_VOLUME;
    return BASE_VOLUME;
  }

  private ensureEls(): HTMLAudioElement[] {
    if (typeof window === 'undefined') return this.els;
    if (this.els.length === 0) {
      for (let i = 0; i < 2; i++) {
        const a = new Audio();
        a.preload = 'auto';
        a.volume = 0;
        a.addEventListener('error', () => {
          if (!this.running) return;
          this.errorStreak++;
          if (this.errorStreak <= Math.max(2, this.tracks.length * 2)) this.forceNext();
        });
        a.addEventListener('canplay', () => {
          this.errorStreak = 0;
        });
        this.els.push(a);
      }
    }
    return this.els;
  }

  private el(idx: number): HTMLAudioElement {
    return this.els[idx];
  }

  private loadInto(elIdx: number, trackIdx: number) {
    const track = this.tracks[trackIdx];
    if (!track) return;
    const a = this.el(elIdx);
    const src = `${BASE_PATH}${track.file}`;
    if (!a.src.endsWith(src)) {
      a.src = src;
      a.load();
    }
  }

  private loadManifest(): Promise<void> {
    if (!this.manifestPromise) {
      this.manifestPromise = fetch(`${BASE_PATH}manifest.json`)
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`album manifest ${r.status}`))))
        .then((data: { tracks?: DemoAlbumTrack[] }) => {
          this.tracks = Array.isArray(data.tracks) ? data.tracks : [];
        })
        .catch(() => {
          this.tracks = [];
        });
    }
    return this.manifestPromise;
  }

  /** Begin the album. Plays under menus and gameplay alike; never stops
   *  until dispose. Safe to call repeatedly. */
  start() {
    const els = this.ensureEls();
    if (els.length === 0) return;
    this.hookGestures();
    if (this.running) {
      this.tryPlayCurrent();
      return;
    }
    this.running = true;
    this.fade = null;
    void this.loadManifest().then(() => {
      if (!this.running || this.tracks.length === 0) return;
      const cur = this.el(this.activeEl);
      if (!cur.src) {
        this.loadInto(this.activeEl, this.trackIdx);
        cur.currentTime = 0;
      }
      cur.volume = this.targetVolume();
      this.tryPlayCurrent();
    });
    if (this.tickId === null) {
      this.tickId = window.setInterval(() => this.tick(), TICK_MS);
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    for (const a of this.els) a.muted = muted;
  }

  /** Quips duck the album while a line plays. */
  setDucked(ducked: boolean) {
    this.ducked = ducked;
  }

  /** Sustained gunfire ducks the album by a few dB so guns sit loudest in the mix. */
  setFireDucked(ducked: boolean) {
    this.fireDucked = ducked;
  }

  /** Driving DnB / active car radio yields the orchestral score cleanly. */
  setMusicYielded(yielded: boolean) {
    this.musicYielded = yielded;
  }

  private tryPlayCurrent() {
    if (!this.running || this.tracks.length === 0) return;
    const cur = this.el(this.activeEl);
    if (cur.paused) {
      void cur.play().catch(() => {
        // Autoplay blocked until the first user gesture; the gesture
        // listeners retry while the demo is up.
      });
    }
  }

  private hookGestures() {
    if (this.gestureHooked || typeof window === 'undefined') return;
    this.gestureHooked = true;
    const retry = () => this.tryPlayCurrent();
    window.addEventListener('pointerdown', retry);
    window.addEventListener('keydown', retry);
  }

  private beginFade() {
    const fromIdx = this.activeEl;
    const toIdx = 1 - this.activeEl;
    const nextTrack = (this.trackIdx + 1) % this.tracks.length;
    this.loadInto(toIdx, nextTrack);
    const to = this.el(toIdx);
    to.currentTime = 0;
    to.volume = 0;
    void to.play().catch(() => {});
    this.fade = { from: fromIdx, to: toIdx, startedAt: performance.now() };
    this.trackIdx = nextTrack;
    this.activeEl = toIdx;
  }

  private forceNext() {
    if (this.tracks.length === 0) return;
    const from = this.el(this.activeEl);
    from.pause();
    this.fade = null;
    this.trackIdx = (this.trackIdx + 1) % this.tracks.length;
    this.activeEl = 1 - this.activeEl;
    const cur = this.el(this.activeEl);
    this.loadInto(this.activeEl, this.trackIdx);
    cur.currentTime = 0;
    cur.volume = this.targetVolume();
    this.tryPlayCurrent();
  }

  private tick() {
    if (!this.running || this.tracks.length === 0) return;
    const now = performance.now();
    if (this.fade) {
      const p = Math.min(1, (now - this.fade.startedAt) / (CROSSFADE_SEC * 1000));
      const from = this.el(this.fade.from);
      const to = this.el(this.fade.to);
      const base = this.targetVolume();
      from.volume = base * (1 - p);
      to.volume = base * p;
      if (p >= 1) {
        from.pause();
        from.currentTime = 0;
        this.fade = null;
      }
      return;
    }
    const cur = this.el(this.activeEl);
    if (cur.ended) {
      this.forceNext();
      return;
    }
    const target = this.targetVolume();
    if (!cur.paused && cur.volume !== target) cur.volume = target;
    const dur = cur.duration;
    if (
      Number.isFinite(dur) &&
      dur > CROSSFADE_SEC + 1 &&
      !cur.paused &&
      dur - cur.currentTime <= CROSSFADE_SEC
    ) {
      this.beginFade();
    }
  }

  dispose() {
    this.running = false;
    this.fade = null;
    if (this.tickId !== null) {
      window.clearInterval(this.tickId);
      this.tickId = null;
    }
    for (const a of this.els) {
      a.pause();
      a.src = '';
    }
    this.els = [];
  }
}

/** Shared instance — App starts it once in demo mode. */
export const demoAlbum = new DemoAlbum();
