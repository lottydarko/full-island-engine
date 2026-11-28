// Car radio — the in-car tuner for the nine Kaluga stations.
// Slice 1: each station carries a small starter playlist from the licensed
// harvest (music), the produced news bulletins (Вести Калуги) and the talk
// bank (Голос Калуги). The full station library wires in later; the tuner,
// controls and HUD contract stay the same.
//
// Controls (wired in DrivingEngine): N / B or gamepad View/Menu step the
// dial, P or L3 toggles power. The radio is only audible in the car — it
// pauses when you step out and resumes when you get back in.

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

export interface CarRadioState {
  power: boolean;
  stationIdx: number;
  stationName: string;
  freq: string;
  dj: string;
  trackTitle: string;
}

export class CarRadio {
  power = true;
  stationIdx = 0;
  trackIdx = 0;
  onAnnounce?: (msg: string) => void;

  private audio: HTMLAudioElement | null = null;
  private inCar = false;
  private errorStreak = 0;

  private ensureAudio(): HTMLAudioElement | null {
    if (typeof window === 'undefined') return null;
    if (!this.audio) {
      const a = new Audio();
      a.volume = 0.45;
      a.preload = 'auto';
      a.addEventListener('ended', () => this.nextTrack());
      a.addEventListener('error', () => {
        this.errorStreak++;
        if (this.errorStreak <= RADIO_STATIONS.length * 3) this.nextTrack();
      });
      a.addEventListener('canplay', () => {
        this.errorStreak = 0;
      });
      this.audio = a;
    }
    return this.audio;
  }

  private currentStation(): RadioStationDef {
    return RADIO_STATIONS[this.stationIdx];
  }

  private playCurrent() {
    const a = this.ensureAudio();
    if (!a) return;
    const st = this.currentStation();
    const track = st.tracks[this.trackIdx % st.tracks.length];
    const src = `/audio/radio/${track.file}`;
    if (!a.src.endsWith(src)) a.src = src;
    void a.play().catch(() => {
      // Autoplay can be blocked until the first user gesture; retryTick
      // keeps trying while the player is in the car.
    });
  }

  private announce() {
    const st = this.currentStation();
    this.onAnnounce?.(`${st.freq} · ${st.name} — ${st.dj}`);
  }

  setInCar(inCar: boolean) {
    this.inCar = inCar;
    const a = this.ensureAudio();
    if (!a) return;
    if (inCar && this.power) {
      this.playCurrent();
    } else if (!inCar) {
      a.pause();
    }
  }

  nextStation() {
    this.stationIdx = (this.stationIdx + 1) % RADIO_STATIONS.length;
    this.trackIdx = 0;
    if (!this.power) this.power = true;
    this.announce();
    if (this.inCar) this.playCurrent();
  }

  prevStation() {
    this.stationIdx =
      (this.stationIdx - 1 + RADIO_STATIONS.length) % RADIO_STATIONS.length;
    this.trackIdx = 0;
    if (!this.power) this.power = true;
    this.announce();
    if (this.inCar) this.playCurrent();
  }

  togglePower() {
    this.power = !this.power;
    const a = this.ensureAudio();
    if (!a) return;
    if (this.power) {
      this.announce();
      if (this.inCar) this.playCurrent();
    } else {
      a.pause();
      this.onAnnounce?.('Radio off');
    }
  }

  nextTrack() {
    const st = this.currentStation();
    this.trackIdx = (this.trackIdx + 1) % st.tracks.length;
    if (this.inCar && this.power) this.playCurrent();
  }

  setMuted(muted: boolean) {
    if (this.audio) this.audio.muted = muted;
  }

  /** Called periodically by the engine: recover playback after autoplay blocks. */
  retryTick() {
    if (!this.inCar || !this.power || !this.audio) return;
    if (this.audio.paused && !this.audio.ended && this.errorStreak === 0) {
      void this.audio.play().catch(() => {});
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
      trackTitle: st.tracks[this.trackIdx % st.tracks.length].title,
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
