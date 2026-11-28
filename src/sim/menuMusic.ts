// Menu music — the orchestral running list for the main menu.
// Per the classical design of record (Nov 27, 2026): the menu plays the
// Musopen orchestral shelf back-to-back, crossfaded, FIFA-menu style, and
// the player has NO control — no picker, no skip, no UI. Borodin's
// "In the Steppes of Central Asia" (the crowned flagship) opens the list.
// The list runs while a menu is on screen ('start' or 'paused') and stops
// when the player enters the world. There is deliberately no classical
// station on the car dial — the menu is the orchestral home.

export interface MenuTrackDef {
  file: string;
  title: string;
}

export const MENU_TRACKS: MenuTrackDef[] = [
  { file: '01-borodin-steppes.mp3', title: 'Borodin — In the Steppes of Central Asia' },
  { file: '02-grieg-morning.mp3', title: 'Grieg — Peer Gynt: Morning' },
  { file: '03-mozart-magic-flute-overture.mp3', title: 'Mozart — The Magic Flute: Overture' },
  { file: '04-beethoven-eroica-scherzo.mp3', title: 'Beethoven — Symphony No. 3 "Eroica": Scherzo' },
  { file: '05-mendelssohn-hebrides.mp3', title: "Mendelssohn — The Hebrides (Fingal's Cave)" },
  { file: '06-brahms-sym3-poco-allegretto.mp3', title: 'Brahms — Symphony No. 3: Poco allegretto' },
  { file: '07-mozart-sym40-molto-allegro.mp3', title: 'Mozart — Symphony No. 40: Molto allegro' },
  { file: '08-mendelssohn-italian-allegro-vivace.mp3', title: 'Mendelssohn — Symphony No. 4 "Italian": Allegro vivace' },
  { file: '09-grieg-mountain-king.mp3', title: 'Grieg — Peer Gynt: In the Hall of the Mountain King' },
  { file: '10-brahms-sym1-andante-sostenuto.mp3', title: 'Brahms — Symphony No. 1: Andante sostenuto' },
];

const CROSSFADE_SEC = 4;
const BASE_VOLUME = 0.5;
const TICK_MS = 200;

export class MenuMusic {
  private els: HTMLAudioElement[] = [];
  private activeEl = 0;
  private trackIdx = 0;
  private running = false;
  private muted = false;
  private fade: { from: number; to: number; startedAt: number } | null = null;
  private tickId: number | null = null;
  private errorStreak = 0;
  private gestureHooked = false;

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
          if (this.errorStreak <= MENU_TRACKS.length * 2) this.forceNext();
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
    const a = this.el(elIdx);
    const src = `/audio/menu/${MENU_TRACKS[trackIdx].file}`;
    if (!a.src.endsWith(src)) {
      a.src = src;
      a.load();
    }
  }

  /** Begin (or resume) the running list. Called while a menu is shown. */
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
    const cur = this.el(this.activeEl);
    if (!cur.src) {
      this.loadInto(this.activeEl, this.trackIdx);
      cur.currentTime = 0;
    }
    cur.volume = this.muted ? 0 : BASE_VOLUME;
    this.tryPlayCurrent();
    if (this.tickId === null) {
      this.tickId = window.setInterval(() => this.tick(), TICK_MS);
    }
  }

  /** Stop the list — the player entered the world. Position is kept, so a
   *  later pause menu resumes the piece where it left off. */
  stop() {
    this.running = false;
    this.fade = null;
    if (this.tickId !== null) {
      window.clearInterval(this.tickId);
      this.tickId = null;
    }
    for (const a of this.els) a.pause();
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    for (const a of this.els) a.muted = muted;
  }

  private tryPlayCurrent() {
    if (!this.running) return;
    const cur = this.el(this.activeEl);
    if (cur.paused) {
      void cur.play().catch(() => {
        // Autoplay blocked until the first user gesture; the gesture
        // listeners retry while the menu is up.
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
    const nextTrack = (this.trackIdx + 1) % MENU_TRACKS.length;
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
    // Hard advance (error recovery / missed fade): cut straight over.
    const from = this.el(this.activeEl);
    from.pause();
    this.fade = null;
    this.trackIdx = (this.trackIdx + 1) % MENU_TRACKS.length;
    this.activeEl = 1 - this.activeEl;
    const cur = this.el(this.activeEl);
    this.loadInto(this.activeEl, this.trackIdx);
    cur.currentTime = 0;
    cur.volume = this.muted ? 0 : BASE_VOLUME;
    this.tryPlayCurrent();
  }

  private tick() {
    if (!this.running) return;
    const now = performance.now();
    if (this.fade) {
      const p = Math.min(1, (now - this.fade.startedAt) / (CROSSFADE_SEC * 1000));
      const from = this.el(this.fade.from);
      const to = this.el(this.fade.to);
      const base = this.muted ? 0 : BASE_VOLUME;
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
    if (this.muted) cur.volume = 0;
    else if (cur.volume !== BASE_VOLUME && !cur.paused) cur.volume = BASE_VOLUME;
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
    this.stop();
    for (const a of this.els) {
      a.src = '';
    }
    this.els = [];
  }
}

/** Shared instance — App drives it from the menu lifecycle. */
export const menuMusic = new MenuMusic();
