// Car radio — the in-car tuner for the nine Kaluga stations.
//
// Music stations STREAM the full license-filtered harvest library from
// archive.org: /audio/radio/library.json (built by
// scripts/build-radio-manifest.py from the genre shelves) carries
// per-station {title, url, dur} arrays — hundreds of tracks per station.
// The two local files per station below are the instant-start / offline
// fallback: they play immediately and head every playlist; the streamed
// library appends behind them once the manifest lands. Вести Калуги
// (produced news bulletins) and Голос Калуги (talk bank) are local-only.
//
// Controls (wired in DrivingEngine): N / B or gamepad View/Menu step the
// dial, P or L3 toggles power. The radio is only audible in the car — it
// pauses when you step out and resumes when you get back in. A dead
// stream link skips to the next track; if streams keep failing the
// station falls back to its local tracks instead of stalling.

export interface RadioTrackDef {
  file: string;
  title: string;
}

export interface RadioStationDef {
  id: string;
  name: string;
  freq: string;
  dj: string;
  tracks: RadioTrackDef[];
}

export const RADIO_STATIONS: RadioStationDef[] = [
  {
    id: 'neon',
    name: 'Радио Неон',
    freq: '104.9',
    dj: 'Мила',
    tracks: [
      { file: 'neon-1.mp3', title: 'Void Places In Weird Places' },
      { file: 'neon-2.mp3', title: 'Charlotte Sometimes (The Cure cover)' },
    ],
  },
  {
    id: 'golos',
    name: 'Голос Калуги',
    freq: '96.3',
    dj: 'Виктор',
    tracks: [
      { file: 'golos-1.wav', title: 'Вторая холодная война' },
      { file: 'golos-2.wav', title: 'Политика чипов' },
    ],
  },
  {
    id: 'garnizon',
    name: 'Радио Гарнизон',
    freq: '88.7',
    dj: 'Майор Соколов',
    tracks: [
      { file: 'garnizon-1.mp3', title: 'Always' },
      { file: 'garnizon-2.mp3', title: 'I Love You' },
    ],
  },
  {
    id: 'zavod',
    name: 'Радио Завод',
    freq: '91.5',
    dj: 'Геннадий',
    tracks: [
      { file: 'zavod-1.mp3', title: 'Malkuofat Disko' },
      { file: 'zavod-2.mp3', title: 'Strike! Occupy! Resist!' },
    ],
  },
  {
    id: 'ulitsa',
    name: 'Радио Улица',
    freq: '99.9',
    dj: 'Кобра',
    tracks: [
      { file: 'ulitsa-1.mp3', title: "Diferentes (ft. Miloni)" },
      { file: 'ulitsa-2.mp3', title: "White Man'z World" },
    ],
  },
  {
    id: 'prichal',
    name: 'Радио Причал',
    freq: '93.1',
    dj: 'Боцман',
    tracks: [
      { file: 'prichal-1.mp3', title: 'La Merda' },
      { file: 'prichal-2.mp3', title: 'Volcan Electronico' },
    ],
  },
  {
    id: 'orbita',
    name: 'Радио Орбита',
    freq: '101.7',
    dj: 'Профессор Волна',
    tracks: [
      { file: 'orbita-1.mp3', title: 'Omelette du Fromage' },
      { file: 'orbita-2.mp3', title: 'xec4' },
    ],
  },
  {
    id: 'elysia',
    name: 'Радио Элизия',
    freq: '106.3',
    dj: 'София',
    tracks: [
      { file: 'elysia-1.mp3', title: 'Hammer The Violator' },
      { file: 'elysia-2.mp3', title: 'Tragic Disco' },
    ],
  },
  {
    id: 'vesti',
    name: 'Вести Калуги',
    freq: '103.5',
    dj: 'Дмитрий',
    tracks: [
      { file: 'vesti-1.wav', title: 'Выпуск новостей 1' },
      { file: 'vesti-2.wav', title: 'Выпуск новостей 2' },
      { file: 'vesti-3.wav', title: 'Выпуск новостей 3' },
    ],
  },
];

interface StreamTrack {
  title: string;
  url: string;
  dur: number;
}

interface PlayItem {
  title: string;
  src: string;
  streamed: boolean;
}

/** Significant-word set of a title, for spotting the same song twice
 *  (the local fallback tracks were picked from the same shelves the
 *  stream library is built from). */
function titleTokens(title: string): Set<string> {
  return new Set(
    title
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2)
  );
}

function sameSong(a: Set<string>, b: Set<string>): boolean {
  if (a.size === 0 || b.size === 0) return false;
  let inter = 0;
  for (const w of a) if (b.has(w)) inter++;
  const union = a.size + b.size - inter;
  return union > 0 && inter / union >= 0.8;
}

function shuffle<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export interface CarRadioState {
  power: boolean;
  stationIdx: number;
  stationName: string;
  freq: string;
  dj: string;
  trackTitle: string;
}

const STREAM_ERROR_LIMIT = 12;
const STREAM_STALL_MS = 12000;

export class CarRadio {
  power = true;
  stationIdx = 0;
  trackIdx = 0;
  onAnnounce?: (msg: string) => void;
  onStateChange?: (st: CarRadioState) => void;

  private audio: HTMLAudioElement | null = null;
  private inCar = false;
  private allowOnFoot = false;
  private errorStreak = 0;
  private library: Record<string, StreamTrack[]> | null = null;
  private libraryRequested = false;
  private streamDeadStations = new Set<string>();
  private attemptAt = 0;
  private attemptStreamed = false;

  private ensureAudio(): HTMLAudioElement | null {
    if (typeof window === 'undefined') return null;
    if (!this.audio) {
      const a = new Audio();
      a.volume = 0.45;
      a.preload = 'auto';
      a.addEventListener('ended', () => this.nextTrack());
      a.addEventListener('error', () => this.onTrackError());
      a.addEventListener('canplay', () => {
        this.errorStreak = 0;
      });
      this.audio = a;
      this.requestLibrary();
    }
    return this.audio;
  }

  /** Fetch the streaming manifest once; fail-soft (locals keep playing). */
  private requestLibrary() {
    if (this.libraryRequested || typeof fetch === 'undefined') return;
    this.libraryRequested = true;
    fetch('/audio/radio/library.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const stations = (data as { stations?: Record<string, StreamTrack[]> } | null)
          ?.stations;
        if (!stations) return;
        const lib: Record<string, StreamTrack[]> = {};
        for (const [id, tracks] of Object.entries(stations)) {
          if (Array.isArray(tracks) && tracks.length > 0) {
            lib[id] = shuffle([...tracks]);
          }
        }
        this.library = lib;
      })
      .catch(() => {
        // Offline or missing manifest — local fallback keeps playing.
      });
  }

  private currentStation(): RadioStationDef {
    return RADIO_STATIONS[this.stationIdx];
  }

  /** Effective playlist: local fallback tracks first, then the station's
   *  streamed library (minus streamed copies of the local songs). */
  private playlist(): PlayItem[] {
    const st = this.currentStation();
    const items: PlayItem[] = st.tracks.map((t) => ({
      title: t.title,
      src: `/audio/radio/${t.file}`,
      streamed: false,
    }));
    const streamed = this.library?.[st.id];
    if (streamed && !this.streamDeadStations.has(st.id)) {
      const localTokens = st.tracks.map((t) => titleTokens(t.title));
      for (const s of streamed) {
        const tokens = titleTokens(s.title);
        if (localTokens.some((lt) => sameSong(lt, tokens))) continue;
        items.push({ title: s.title, src: s.url, streamed: true });
      }
    }
    return items;
  }

  private currentItem(): PlayItem {
    const items = this.playlist();
    return items[this.trackIdx % items.length];
  }

  private playCurrent() {
    const a = this.ensureAudio();
    if (!a) return;
    const item = this.currentItem();
    if (!a.src.endsWith(item.src) && a.src !== item.src) {
      a.src = item.src;
      this.attemptAt = performance.now();
      this.attemptStreamed = item.streamed;
    }
    void a.play().catch(() => {
      // Autoplay can be blocked until the first user gesture; retryTick
      // keeps trying while the player is in the car.
    });
  }

  private onTrackError() {
    this.errorStreak++;
    const st = this.currentStation();
    if (this.errorStreak > STREAM_ERROR_LIMIT) {
      // Streams (or files) keep failing — drop to the local fallback for
      // this station rather than skipping forever.
      if (!this.streamDeadStations.has(st.id)) {
        this.streamDeadStations.add(st.id);
        this.trackIdx = 0;
        this.errorStreak = 0;
        if (this.inCar && this.power) this.playCurrent();
        return;
      }
      this.errorStreak = 0;
      return;
    }
    this.nextTrack();
  }

  private isPlaybackAllowed(): boolean {
    return (this.inCar || this.allowOnFoot) && this.power;
  }

  private announce() {
    const st = this.currentStation();
    this.onAnnounce?.(`${st.freq} · ${st.name} — ${st.dj}`);
    this.onStateChange?.(this.getState());
  }

  setAllowOnFoot(allow: boolean) {
    this.allowOnFoot = allow;
    const a = this.ensureAudio();
    if (!a) return;
    a.volume = this.inCar ? 0.45 : 0.24;
    if (this.isPlaybackAllowed()) {
      this.playCurrent();
    } else {
      a.pause();
    }
  }

  setInCar(inCar: boolean) {
    this.inCar = inCar;
    const a = this.ensureAudio();
    if (!a) return;
    a.volume = inCar ? 0.45 : 0.24;
    if (this.isPlaybackAllowed()) {
      this.playCurrent();
    } else {
      a.pause();
    }
  }

  nextStation() {
    this.stationIdx = (this.stationIdx + 1) % RADIO_STATIONS.length;
    this.trackIdx = 0;
    if (!this.power) this.power = true;
    this.announce();
    if (this.isPlaybackAllowed()) this.playCurrent();
  }

  prevStation() {
    this.stationIdx =
      (this.stationIdx - 1 + RADIO_STATIONS.length) % RADIO_STATIONS.length;
    this.trackIdx = 0;
    if (!this.power) this.power = true;
    this.announce();
    if (this.isPlaybackAllowed()) this.playCurrent();
  }

  togglePower() {
    this.power = !this.power;
    const a = this.ensureAudio();
    if (!a) return;
    if (this.power) {
      this.announce();
      if (this.isPlaybackAllowed()) this.playCurrent();
    } else {
      a.pause();
      this.onAnnounce?.('Radio off');
      this.onStateChange?.(this.getState());
    }
  }

  nextTrack() {
    const items = this.playlist();
    this.trackIdx = (this.trackIdx + 1) % items.length;
    this.onStateChange?.(this.getState());
    if (this.isPlaybackAllowed()) this.playCurrent();
  }

  setMuted(muted: boolean) {
    if (this.audio) this.audio.muted = muted;
  }

  /** Called periodically by the engine: recover playback after autoplay
   *  blocks, and skip streamed tracks that stall without data. */
  retryTick() {
    if (!this.isPlaybackAllowed() || !this.audio) return;
    const a = this.audio;
    if (
      this.attemptStreamed &&
      a.readyState < 2 &&
      performance.now() - this.attemptAt > STREAM_STALL_MS
    ) {
      this.onTrackError();
      return;
    }
    if (a.paused && !a.ended && this.errorStreak === 0) {
      void a.play().catch(() => {});
    }
  }

  getState(): CarRadioState {
    const st = this.currentStation();
    return {
      power: this.power,
      stationIdx: this.stationIdx,
      stationName: st.name,
      freq: st.freq,
      dj: st.dj,
      trackTitle: this.currentItem().title,
    };
  }

  dispose() {
    if (this.audio) {
      this.audio.pause();
      this.audio.src = '';
      this.audio = null;
    }
  }
}
