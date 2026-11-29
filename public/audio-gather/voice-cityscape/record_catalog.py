#!/usr/bin/env python3
"""Record the Cityscape audio catalog with Piper (ru_RU ruslan/dmitri/irina).

Source: ~/workspace/time-travel-fps/audio-catalog-cityscape-2026-11-28.md
Invocation matches the established stack (full-island-engine/scripts/generate-demo-assets.py):
  PYTHONPATH=~/workspace/tools/piper ~/workspace/tools/piper/bin/piper
      --model ~/workspace/tools/piper-voices/ru_RU-<voice>-medium.onnx
      --output_file <out.wav>          (text on stdin)
Quips (Q banks): --length-scale 0.943  (= speed 1.06, per production fix note).
Output: WAV files (the catalog deliverable format), organised by bank subfolder:
  lines:     <BANK>/<BANK>_<line#02>.wav
  fragments: <SET>/<voice>/<SET>_<#02>.wav
Resume-safe: existing non-empty files are skipped. Progress -> progress.json,
manifest rows -> manifest_rows.tsv, failures -> failures.json.
Templated news lines containing [STATION]/[PLACE] slots are recorded with the
slot replaced by an ellipsis pause (the slot itself is filled by fragments at
runtime stitch); those files are flagged in the manifest rows with slot=1.
"""
import json
import os
import re
import subprocess
import sys

HOME = os.path.expanduser("~")
CATALOG = os.path.join(HOME, "workspace/time-travel-fps/audio-catalog-cityscape-2026-11-28.md")
OUT = os.path.join(HOME, "workspace/time-travel-fps/audio-gather/voice-cityscape")
PIPER = os.path.join(HOME, "workspace/tools/piper/bin/piper")
MODELS = {v: os.path.join(HOME, f"workspace/tools/piper-voices/ru_RU-{v}-medium.onnx")
          for v in ("ruslan", "dmitri", "irina")}
ENV = dict(os.environ, PYTHONPATH=os.path.join(HOME, "workspace/tools/piper"))

# ---------------------------------------------------------------- parse catalog
text = open(CATALOG, encoding="utf-8").read()
part1 = text.split("# PART 1")[1].split("# PART 2")[0]
part2 = text.split("# PART 2")[1].split("# PART 3")[0]
part3 = text.split("# PART 3")[1].split("# PART 4")[0]

bank_voice, bank_count = {}, {}
for row in part1.splitlines():
    m = re.match(r"\|\s*([A-Z][A-Za-z0-9-]*)\s*\|[^|]*\|[^|]*\|[^|]*\|\s*(ruslan|dmitri|irina)\s*\|\s*(\d+)\s*\|", row)
    if m:
        bank_voice[m.group(1)] = m.group(2)
        bank_count[m.group(1)] = int(m.group(3))

lines = {}  # bank -> list of (ru, en)
cur = None
for ln in part2.splitlines():
    h = re.match(r"#{3,4}\s+([A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*[a-z]?)\s+—", ln)
    if h and h.group(1) in bank_voice:
        cur = h.group(1)
        lines.setdefault(cur, [])
        continue
    m = re.match(r"(\d+)\.\s+(.+?)\s+—\s+\*(.+)\*\s*$", ln)
    if m and cur:
        lines[cur].append((m.group(2).strip(), m.group(3).strip()))

problems = []
for b, n in bank_count.items():
    got = len(lines.get(b, []))
    if got != n:
        problems.append(f"bank {b}: catalog map says {n} lines, parsed {got}")
if problems:
    print("PARSE PROBLEMS:\n" + "\n".join(problems))
    sys.exit(1)
print(f"parsed {len(lines)} line banks, {sum(len(v) for v in lines.values())} full lines")

# fragments ---------------------------------------------------------------
def frag_section(name):
    seg = part3.split(f"## {name}")[1]
    return seg.split("\n## ")[0]

fnum = []  # (index, value, ru, en) in reading order
for row in frag_section("F-NUM").splitlines():
    cells = [c.strip() for c in row.split("|")]
    if len(cells) >= 7 and cells[1].isdigit() and cells[2]:
        fnum.append((cells[2], cells[3]))            # left triple
        if cells[5]:
            fnum.append((cells[5], cells[6]))        # right triple
assert len(fnum) == 37, len(fnum)
F_NUM = [(i + 1, ru, en) for i, (ru, en) in enumerate(fnum)]
RUSLAN_NUM_IDX = set(range(1, 21)) | set(range(28, 37)) | {37}

def numbered_list(name):
    out = []
    for ln in frag_section(name).splitlines():
        m = re.match(r"(\d+)\.\s+(.+?)\s+—\s+\*(.+)\*\s*$", ln)
        if m:
            out.append((int(m.group(1)), m.group(2).strip(), m.group(3).strip()))
    return out

FRAGS = {  # set -> (entries, voices or per-voice filter)
    "F-NUM": (F_NUM, None),
    "F-MONEY": (numbered_list("F-MONEY"), ["ruslan", "dmitri", "irina"]),
    "F-PLACE": (numbered_list("F-PLACE"), ["irina", "dmitri"]),
    "F-FAM": (numbered_list("F-FAM"), ["ruslan", "dmitri"]),
    "F-CONNECT": (numbered_list("F-CONNECT"), ["irina"]),
}
for s, (entries, _) in FRAGS.items():
    print(f"fragment set {s}: {len(entries)} texts")

# ---------------------------------------------------------------- build jobs
# job: (kind, group, voice, num, ru, en, outpath, quip?)
jobs = []

def add_frag(setname, voices):
    entries, default_voices = FRAGS[setname]
    for voice in voices:
        for idx, ru, en in entries:
            if setname == "F-NUM" and voice == "ruslan" and idx not in RUSLAN_NUM_IDX:
                continue
            out = os.path.join(OUT, setname, voice, f"{setname}_{idx:02d}.wav")
            jobs.append(("frag", setname, voice, idx, ru, en, out, False))

def add_bank(bank):
    voice = bank_voice[bank]
    for i, (ru, en) in enumerate(lines[bank], start=1):
        out = os.path.join(OUT, bank, f"{bank}_{i:02d}.wav")
        jobs.append(("line", bank, voice, i, ru, en, out, bank.startswith("Q")))

# Recording order per Part 4
add_frag("F-NUM", ["dmitri", "irina", "ruslan"])
add_frag("F-MONEY", ["ruslan", "dmitri", "irina"])
for b in ["R-SH-1", "R-SH-2", "R-SH-3", "R-SH-4", "R-SL-1", "R-SL-2", "R-SL-3", "R-SL-4",
          "R-HO-1", "R-HO-2", "R-HO-3", "R-CO-1", "R-CO-2", "R-CO-3"]:
    add_bank(b)
for b in ["Y2", "Y3", "D1", "D2", "D3", "D4", "D5", "B1", "B2", "B3", "B4", "B5", "B6"]:
    add_bank(b)
for b in ["V1", "V2", "V2b", "V3", "V4", "V5", "G1", "G2", "G3", "G4", "G5", "G6"]:
    add_bank(b)
add_frag("F-FAM", ["ruslan", "dmitri"])
for b in ["T1", "T1b", "T3", "T2a", "T2b", "N1", "N2", "N3", "N4"]:
    add_bank(b)
add_frag("F-PLACE", ["irina", "dmitri"])
add_frag("F-CONNECT", ["irina"])
for b in ["C1a", "C1b", "C2a", "C2b", "C3a", "C3b", "C4a", "C4b", "C5a", "C5b", "C6a", "C6b"]:
    add_bank(b)
for b in ["S1", "S2", "S3", "S4", "ST1", "K1", "K2", "K3", "K4", "P1", "P2", "P3", "Y1", "Y4", "Y5"]:
    add_bank(b)
for b in ["Q1", "Q2", "Q3", "Q4", "Q5"]:
    add_bank(b)

print(f"total jobs: {len(jobs)}")
assert len(jobs) == 457, len(jobs)

# ---------------------------------------------------------------- channels
# Production law (Lotty, Nov 28 20:34-20:35): masters are recorded DRY; the
# channel tag tells Studio which filter to apply at playback.
def channel_for(kind, group):
    if kind == "frag":
        return "inherits-at-stitch"
    if group.startswith("Q"):
        return "inner-thought"
    if group in ("S1", "S2", "S3", "S4"):
        return "telecom"
    if group.startswith("N"):
        return "broadcast"
    if group in ("T1", "T1b", "T3"):
        return "station-pa"
    if group.startswith("P"):
        return "loudspeaker"
    return "natural"

# ---------------------------------------------------------------- record
os.makedirs(OUT, exist_ok=True)
rows_path = os.path.join(OUT, "manifest_rows.tsv")
done_keys = set()
if os.path.exists(rows_path):
    for r in open(rows_path, encoding="utf-8"):
        done_keys.add(r.split("\t")[0])
rows = open(rows_path, "a", encoding="utf-8")
failures = []
recorded = skipped = 0
for n, (kind, group, voice, num, ru, en, out, quip) in enumerate(jobs, start=1):
    rel = os.path.relpath(out, OUT)
    if rel in done_keys and os.path.getsize(out) > 0:
        skipped += 1
        continue
    os.makedirs(os.path.dirname(out), exist_ok=True)
    speak = re.sub(r"\[(STATION|PLACE)\]", "…", ru)
    slot = 1 if speak != ru else 0
    cmd = [PIPER, "--model", MODELS[voice], "--output_file", out]
    if quip:
        cmd += ["--length-scale", "0.943"]
    p = subprocess.run(cmd, input=speak.encode("utf-8"), env=ENV, capture_output=True)
    if p.returncode != 0 or not os.path.exists(out) or os.path.getsize(out) == 0:
        failures.append({"file": rel, "bank": group, "num": num, "voice": voice,
                         "error": p.stderr.decode(errors="replace")[-300:]})
        print(f"FAIL {rel}: {failures[-1]['error'][:120]}")
        continue
    rows.write("\t".join([rel, group, str(num), voice, ru, en, str(slot),
                          channel_for(kind, group)]) + "\n")
    rows.flush()
    recorded += 1
    if n % 25 == 0 or n == len(jobs):
        print(f"[{n}/{len(jobs)}] recorded={recorded} skipped={skipped} failed={len(failures)}", flush=True)
    with open(os.path.join(OUT, "progress.json"), "w") as f:
        json.dump({"position": n, "total": len(jobs), "recorded": recorded,
                   "skipped": skipped, "failed": len(failures)}, f)

rows.close()
with open(os.path.join(OUT, "failures.json"), "w", encoding="utf-8") as f:
    json.dump(failures, f, ensure_ascii=False, indent=1)
print(f"DONE recorded={recorded} skipped={skipped} failed={len(failures)}")
