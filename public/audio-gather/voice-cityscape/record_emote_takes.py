#!/usr/bin/env python3
"""Phase 2 — EMOTION TAKES (Lotty, Nov 28 20:36): yelled alternate takes for the
player's combat quip banks (wave_start, kill_streak, damage, low_health —
the existing survival quips from full-island-engine/scripts/generate-demo-assets.py).
Text in CAPS with "!", Piper --length-scale 0.88, ruslan, dry master.
Files: <trigger>/<trigger>_<n>_YELL.wav ; calm takes keep their default names.
Channel tag: inner-thought ; take: yelled. Rows -> emote_rows.tsv.
"""
import json
import os
import re
import subprocess

HOME = os.path.expanduser("~")
OUT = os.path.join(HOME, "workspace/time-travel-fps/audio-gather/voice-cityscape")
PIPER = os.path.join(HOME, "workspace/tools/piper/bin/piper")
MODEL = os.path.join(HOME, "workspace/tools/piper-voices/ru_RU-ruslan-medium.onnx")
ENV = dict(os.environ, PYTHONPATH=os.path.join(HOME, "workspace/tools/piper"))

BANKS = {
    "wave_start": [
        ("Волна номер... да какая разница. Всех в расход.", "Wave number... who cares. All of them go down."),
        ("Очередь, пожалуйста. По одному. Шучу — все сразу.", "Form a line, please. One at a time. Kidding — all at once."),
        ("Опять они. Калуга, ты щедрая.", "Them again. Kaluga, you're generous."),
        ("Музыка громче. Гости пришли.", "Music up. Guests have arrived."),
    ],
    "kill_streak": [
        ("Три подряд. Это уже статистика.", "Three in a row. That's statistics now."),
        ("Я не злюсь. Я работаю.", "I'm not angry. I'm working."),
        ("Кто-то заказывал тишину? Доставляю.", "Someone ordered silence? Delivering."),
        ("Продолжайте. У меня патронов — как у государства долгов.", "Keep coming. I have as much ammo as the state has debt."),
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
}

def yell(text):
    t = text.upper()
    t = t.replace("…", "!").replace("...", "!")
    t = t.replace(".", "!").replace("?", "!")
    t = re.sub(r"!+", "!", t)
    if not t.endswith("!"):
        t += "!"
    return t

rows_path = os.path.join(OUT, "emote_rows.tsv")
done = set()
if os.path.exists(rows_path):
    for r in open(rows_path, encoding="utf-8"):
        done.add(r.split("\t")[0])
rows = open(rows_path, "a", encoding="utf-8")
failures, recorded, skipped = [], 0, 0
for trigger, lines in BANKS.items():
    for i, (ru, en) in enumerate(lines, start=1):
        rel = f"{trigger}/{trigger}_{i}_YELL.wav"
        out = os.path.join(OUT, rel)
        if rel in done and os.path.exists(out) and os.path.getsize(out) > 0:
            skipped += 1
            continue
        os.makedirs(os.path.dirname(out), exist_ok=True)
        yt = yell(ru)
        p = subprocess.run([PIPER, "--model", MODEL, "--output_file", out,
                            "--length-scale", "0.88"],
                           input=yt.encode("utf-8"), env=ENV, capture_output=True)
        if p.returncode != 0 or not os.path.exists(out) or os.path.getsize(out) == 0:
            failures.append({"file": rel, "error": p.stderr.decode(errors="replace")[-300:]})
            print(f"FAIL {rel}")
            continue
        rows.write("\t".join([rel, trigger, str(i), "ruslan", yt, en, "0",
                              "inner-thought", "yelled"]) + "\n")
        rows.flush()
        recorded += 1
        print(f"emote {rel} ok", flush=True)
rows.close()
with open(os.path.join(OUT, "emote_failures.json"), "w", encoding="utf-8") as f:
    json.dump(failures, f, ensure_ascii=False, indent=1)
print(f"EMOTE DONE recorded={recorded} skipped={skipped} failed={len(failures)}")
