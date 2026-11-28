// Russian player quips for the demo — Vigoney's voice (Piper
// ru_RU-ruslan-medium, the established bank voice), produced into
// /audio/quips/ with a manifest mapping trigger -> [{file, ru, en}].
// On a trigger: play the line, show the Russian text with a small English
// subtitle (~3 s), and duck the demo album while it plays. A shared ~8 s
// cooldown keeps quips from spamming; structural beats (wave start) may
// cut through a nearly-spent cooldown. Kill-streak lines follow the taunt
// law: they are only requested on streaks of 3+, one line at a time.

export type QuipTrigger =
  | 'wave_start'
  | 'wave_clear'
  | 'kill_streak'
  | 'reload'
  | 'damage'
  | 'low_health'
  | 'weapon_switch'
  | 'idle';

export interface QuipLine {
  file: string;
  ru: string;
  en: string;
  durationSec?: number;
}

export interface ActiveQuip {
  ru: string;
  en: string;
  /** Wall-clock ms when the subtitle should clear. */
  untilMs: number;
}

const BASE_PATH = '/audio/quips/';
const SHARED_COOLDOWN_MS = 8000;
const WAVE_START_OVERRIDE_MS = 2500;

export class DemoQuips {
  private manifest: Partial<Record<QuipTrigger, QuipLine[]>> = {};
  private loaded = false;
  private audio: HTMLAudioElement | null = null;
  private lastPlayedAt = -Infinity;
  private lastIdxByTrigger = new Map<QuipTrigger, number>();
  private current: ActiveQuip | null = null;
  private onDuck: ((ducked: boolean) => void) | null = null;
  private onChange: (() => void) | null = null;

  setDuckHandler(fn: (ducked: boolean) => void) {
    this.onDuck = fn;
  }

  setChangeHandler(fn: () => void) {
    this.onChange = fn;
  }

  get active(): ActiveQuip | null {
    if (this.current && performance.now() > this.current.untilMs) {
      this.current = null;
    }
    return this.current;
  }

  get isLoaded(): boolean {
    return this.loaded;
  }

  async load(): Promise<void> {
    if (this.loaded) return;
    try {
      const r = await fetch(`${BASE_PATH}manifest.json`);
      if (r.ok) {
        this.manifest = (await r.json()) as Partial<Record<QuipTrigger, QuipLine[]>>;
      }
    } catch {
      // Text/audio simply stay silent if the manifest is unreachable.
    }
    this.loaded = true;
  }

  /**
   * Request a line for a trigger. Returns true if a line started.
   * `priority` (wave start) may override the shared cooldown once it is
   * nearly spent.
   */
  play(trigger: QuipTrigger, priority = false): boolean {
    const now = performance.now();
    const since = now - this.lastPlayedAt;
    if (since < SHARED_COOLDOWN_MS) {
      if (!(priority && since >= WAVE_START_OVERRIDE_MS)) return false;
    }
    if (this.audio && !this.audio.paused && !this.audio.ended) {
      // One line at a time (taunt law) — except a priority beat.
      if (!priority) return false;
      this.audio.pause();
    }
    const pool = this.manifest[trigger];
    if (!pool || pool.length === 0) return false;

    // Rotate without immediate repeats.
    const last = this.lastIdxByTrigger.get(trigger) ?? -1;
    let idx = Math.floor(Math.random() * pool.length);
    if (pool.length > 1 && idx === last) idx = (idx + 1) % pool.length;
    this.lastIdxByTrigger.set(trigger, idx);
    const line = pool[idx];

    this.lastPlayedAt = now;
    const showMs = Math.max(3000, (line.durationSec ?? 2.5) * 1000);
    this.current = { ru: line.ru, en: line.en, untilMs: now + showMs };
    this.onChange?.();

    if (typeof window !== 'undefined') {
      if (!this.audio) {
        this.audio = new Audio();
        this.audio.addEventListener('ended', () => {
          this.onDuck?.(false);
          this.onChange?.();
        });
      }
      this.audio.src = `${BASE_PATH}${line.file}`;
      this.audio.volume = 0.95;
      this.onDuck?.(true);
      void this.audio.play().catch(() => {
        this.onDuck?.(false);
      });
    }
    return true;
  }

  dispose() {
    if (this.audio) {
      this.audio.pause();
      this.audio.src = '';
      this.audio = null;
    }
    this.current = null;
    this.onDuck?.(false);
  }
}
