#!/usr/bin/env python3
"""Generate demo-mode audio assets:
1. Russian player quips (Piper ru_RU-ruslan-medium, length-scale 1.06 — the
   established Vigoney voice) -> public/audio/quips/*.mp3 + manifest.json
2. Demo album: 7 movements from the Musopen shelf, FLAC -> mp3 160 kbps
   -> public/audio/demo-album/*.mp3 + manifest.json
Run: python3 scripts/generate-demo-assets.py
"""
import json
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
QUIPS_DIR = os.path.join(ROOT, "public", "audio", "quips")
ALBUM_DIR = os.path.join(ROOT, "public", "audio", "demo-album")
SHELF = os.path.expanduser("~/workspace/time-travel-fps/radio-archive/strings/musopen")
MODEL = os.path.expanduser("~/workspace/tools/piper-voices/ru_RU-ruslan-medium.onnx")
PIPER_ENV = dict(os.environ, PYTHONPATH=os.path.expanduser("~/workspace/tools/piper"))

QUIPS = {
    "wave_start": [
        ("Волна номер... да какая разница. Всех в расход.", "Wave number... who cares. All of them go down."),
        ("Очередь, пожалуйста. По одному. Шучу — все сразу.", "Form a line, please. One at a time. Kidding — all at once."),
        ("Опять они. Калуга, ты щедрая.", "Them again. Kaluga, you're generous."),
        ("Музыка громче. Гости пришли.", "Music up. Guests have arrived."),
    ],
    "wave_clear": [
        ("Тихо. Подозрительно тихо. Мне нравится.", "Quiet. Suspiciously quiet. I like it."),
        ("Волна закрыта. Как отчёт — в срок и без ошибок.", "Wave closed. Like a report — on time, no errors."),
        ("Передышка. Перезарядка. Улыбка.", "Breather. Reload. Smile."),
    ],
    "kill_streak": [
        ("Три подряд. Это уже статистика.", "Three in a row. That's statistics now."),
        ("Я не злюсь. Я работаю.", "I'm not angry. I'm working."),
        ("Кто-то заказывал тишину? Доставляю.", "Someone ordered silence? Delivering."),
        ("Продолжайте. У меня патронов — как у государства долгов.", "Keep coming. I have as much ammo as the state has debt."),
    ],
    "reload": [
        ("Секунду. Магазин тоже хочет внимания.", "One second. The magazine wants attention too."),
        ("Перезарядка. Не умирай без меня.", "Reloading. Don't die without me."),
        ("Тишина на две секунды. Цени её.", "Two seconds of quiet. Treasure it."),
    ],
    "damage": [
        ("Ай. Это было лишнее.", "Ow. That was uncalled for."),
        ("Ты только что подписал себе приговор.", "You just signed your own sentence."),
        ("Больно? Мне — нет. Уже нет.", "Hurt? Me — no. Not anymore."),
    ],
    "low_health": [
        ("Так. Дышим. Мы ещё не закончили.", "Okay. Breathe. We're not done yet."),
        ("Если я упаду — встану злее.", "If I fall, I get up angrier."),
        ("Медицина подождёт. Сначала — вы.", "Medicine can wait. You first."),
    ],
    "weapon_switch": [
        ("Сменим инструмент. Оркестр должен играть всё.", "Change of instrument. The orchestra plays everything."),
        ("Этот — для особых гостей.", "This one is for special guests."),
    ],
    "idle": [
        ("Калуга спит. Я — нет.", "Kaluga sleeps. I don't."),
        ("Тишина — тоже музыка. Просто тихая.", "Silence is music too. Just quiet."),
    ],
}

ALBUM = [
    ("01-borodin-steppes.mp3", "Borodin — In the Steppes of Central Asia",
     "Borodin - In The Steppes Of Central Asia/In The Steppes of Central Asia.flac"),
    ("02-grieg-mountain-king.mp3", "Grieg — Peer Gynt: In the Hall of the Mountain King",
     "Grieg - Peer Gynt/Peer Gynt Suite No. 1, Op. 46 - IV. In the Hall Of The Mountain King.flac"),
    ("03-mozart-magic-flute-overture.mp3", "Mozart — The Magic Flute: Overture",
     "Mozart - Magic Flute Overture/Magic Flute Overture.flac"),
    ("04-beethoven-eroica-scherzo.mp3", "Beethoven — Symphony No. 3 \"Eroica\": Scherzo",
     "Beethoven - Symphony No 3 Eroica/Symphony No. 3 in E Flat Major Eroica, Op. 55 - III. Scherzo Allegro vivace.flac"),
    ("05-brahms-sym3-poco-allegretto.mp3", "Brahms — Symphony No. 3: Poco allegretto",
     "Brahms - Symphony No 3/Symphony No. 3 in F Major, Op. 90 - III. Poco allegretto.flac"),
    ("06-mendelssohn-italian-allegro-vivace.mp3", "Mendelssohn — Symphony No. 4 \"Italian\": Allegro vivace",
     "Mendelssohn - Italian Symphony/Symphon No. 4 in A Major, Op. 90 'Italian' - I. Allegro vivace.flac"),
]


def duration_sec(path):
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path],
        capture_output=True, text=True, check=True,
    )
    return float(out.stdout.strip())


def gen_quips():
    os.makedirs(QUIPS_DIR, exist_ok=True)
    manifest = {}
    for trigger, lines in QUIPS.items():
        entries = []
        for i, (ru, en) in enumerate(lines, start=1):
            name = f"{trigger}_{i}"
            wav = f"/tmp/{name}.wav"
            mp3 = os.path.join(QUIPS_DIR, f"{name}.mp3")
            p = subprocess.run(
                [sys.executable, "-m", "piper", "-m", MODEL, "-f", wav, "--length-scale", "1.06"],
                input=ru.encode("utf-8"), env=PIPER_ENV, capture_output=True,
            )
            if p.returncode != 0:
                print("PIPER FAIL", name, p.stderr.decode()[-300:])
                sys.exit(1)
            subprocess.run(
                ["ffmpeg", "-y", "-v", "error", "-i", wav, "-codec:a", "libmp3lame", "-b:a", "96k", "-ac", "1", mp3],
                check=True,
            )
            dur = duration_sec(mp3)
            entries.append({"file": f"{name}.mp3", "ru": ru, "en": en, "durationSec": round(dur, 2)})
            print(f"quip {name}: {dur:.2f}s")
        manifest[trigger] = entries
    with open(os.path.join(QUIPS_DIR, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=1)
    total = sum(len(v) for v in manifest.values())
    print(f"quips done: {total} lines")


def gen_album():
    os.makedirs(ALBUM_DIR, exist_ok=True)
    tracks = []
    total_bytes = 0
    for fname, title, rel in ALBUM:
        src = os.path.join(SHELF, rel)
        dst = os.path.join(ALBUM_DIR, fname)
        subprocess.run(
            ["ffmpeg", "-y", "-v", "error", "-i", src, "-codec:a", "libmp3lame", "-b:a", "160k", dst],
            check=True,
        )
        dur = duration_sec(dst)
        size = os.path.getsize(dst)
        total_bytes += size
        tracks.append({"file": fname, "title": title, "durationSec": round(dur, 1)})
        print(f"album {fname}: {dur:.0f}s {size/1e6:.1f} MB")
    with open(os.path.join(ALBUM_DIR, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump({"album": "ARCHIVE Demo — Orchestral", "tracks": tracks}, f, ensure_ascii=False, indent=1)
    print(f"album done: {len(tracks)} tracks, {total_bytes/1e6:.1f} MB total")


if __name__ == "__main__":
    gen_quips()
    gen_album()
