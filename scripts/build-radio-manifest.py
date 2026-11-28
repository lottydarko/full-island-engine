#!/usr/bin/env python3
"""Build the streaming radio library manifest (public/audio/radio/library.json).

The genre shelves of the license-filtered harvest live OUTSIDE the repo
(~/workspace/time-travel-fps/radio-archive/genres/<shelf>/) — 1,900+
files, far too much to embed. Their filenames embed the archive.org
source:  <identifier>__<trackfile>.mp3  — so the game streams each track
straight from archive.org:

    https://archive.org/download/<identifier>/<trackfile>

This script scans the shelves, dedupes mp3/ogg twins and alternate
encodes (preferring the plain mp3), probes durations locally, keeps
full songs (140-420 s, no intros/outros/skits), and emits library.json
with per-station {title, url, dur} arrays. carRadio.ts fetches it at
runtime; the 19 local files in public/audio/radio/ stay as the
instant-start / offline fallback.

Usage: python3 scripts/build-radio-manifest.py [genres_dir]
"""

import json
import os
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import quote

STATION_BY_GENRE = {
    'pop': 'neon',
    'rock': 'garnizon',
    'punk': 'zavod',
    'hiphop': 'ulitsa',
    'eurojazz': 'prichal',
    'electronic': 'orbita',
    'jazz70s': 'elysia',
    # soulfunk + folk shelves have no station on the dial — left out.
}

BAD_TITLE = re.compile(
    r'\b(intro|outro|skit|interlude|prelude|podcast|interview)\b', re.I
)
ALT_ENCODE = re.compile(r'_(64kb|vbr|32kb|16kb)$', re.I)

DEFAULT_GENRES = os.path.expanduser(
    '~/workspace/time-travel-fps/radio-archive/genres'
)
OUT_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    'public', 'audio', 'radio', 'library.json',
)


def track_key(identifier: str, trackfile: str) -> str:
    base = os.path.splitext(trackfile)[0]
    base = ALT_ENCODE.sub('', base)
    return f'{identifier.lower()}|{base.lower()}'


def preference(filename: str) -> int:
    base, ext = os.path.splitext(filename)
    alt = 2 if ALT_ENCODE.search(base) else 0
    return alt + (0 if ext.lower() == '.mp3' else 1)


def probe_duration(path: str) -> float:
    try:
        out = subprocess.run(
            ['ffprobe', '-v', 'quiet', '-show_entries', 'format=duration',
             '-of', 'csv=p=0', path],
            capture_output=True, text=True, timeout=30,
        ).stdout.strip()
        return float(out or 0)
    except Exception:
        return 0.0


def derive_title(trackfile: str) -> str:
    base = os.path.splitext(trackfile)[0]
    return re.sub(r'\s+', ' ', base.replace('_', ' ')).strip()


def scan_genre(genres_dir: str, genre: str):
    shelf = os.path.join(genres_dir, genre)
    stats = {
        'files': 0, 'unparsed': [], 'dupes': 0, 'bad_title': 0,
        'bad_duration': 0, 'probe_failed': 0, 'kept': 0,
    }
    if not os.path.isdir(shelf):
        return [], stats
    names = sorted(os.listdir(shelf))
    stats['files'] = len(names)

    chosen: dict[str, str] = {}
    for name in names:
        if '__' not in name:
            stats['unparsed'].append(name)
            continue
        identifier, trackfile = name.split('__', 1)
        ext = os.path.splitext(trackfile)[1].lower()
        if ext not in ('.mp3', '.ogg') or not identifier or not trackfile:
            stats['unparsed'].append(name)
            continue
        key = track_key(identifier, trackfile)
        cur = chosen.get(key)
        if cur is None:
            chosen[key] = name
        else:
            stats['dupes'] += 1
            if preference(name) < preference(cur):
                chosen[key] = name

    entries = []
    for name in chosen.values():
        identifier, trackfile = name.split('__', 1)
        title = derive_title(trackfile)
        if BAD_TITLE.search(title) or BAD_TITLE.search(name):
            stats['bad_title'] += 1
            continue
        entries.append((name, identifier, trackfile, title))

    def probe_one(entry):
        name, identifier, trackfile, title = entry
        dur = probe_duration(os.path.join(shelf, name))
        return entry, dur

    kept = []
    with ThreadPoolExecutor(max_workers=12) as ex:
        for (name, identifier, trackfile, title), dur in ex.map(probe_one, entries):
            if dur <= 0:
                stats['probe_failed'] += 1
            elif not (140 <= dur <= 420):
                stats['bad_duration'] += 1
            else:
                kept.append({
                    'title': title,
                    'url': 'https://archive.org/download/'
                           f'{quote(identifier, safe="")}/{quote(trackfile, safe="")}',
                    'dur': round(dur),
                })
    kept.sort(key=lambda e: e['title'].casefold())
    stats['kept'] = len(kept)
    return kept, stats


def main() -> int:
    genres_dir = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_GENRES
    stations: dict[str, list] = {}
    skipped: dict[str, dict] = {}
    total = 0
    for genre, station in STATION_BY_GENRE.items():
        kept, stats = scan_genre(genres_dir, genre)
        stations[station] = kept
        total += len(kept)
        skipped[genre] = {
            'files_on_shelf': stats['files'],
            'unparsed': len(stats['unparsed']),
            'unparsed_files': stats['unparsed'][:50],
            'dupe_encodes_dropped': stats['dupes'],
            'title_filtered': stats['bad_title'],
            'duration_filtered': stats['bad_duration'],
            'probe_failed': stats['probe_failed'],
            'kept': stats['kept'],
        }
        print(
            f"{genre:>10} -> {station:<9} shelf={stats['files']:>4} "
            f"kept={stats['kept']:>4} unparsed={len(stats['unparsed'])} "
            f"dupes={stats['dupes']} title={stats['bad_title']} "
            f"dur={stats['bad_duration']} probefail={stats['probe_failed']}"
        )
    manifest = {
        'source': 'archive.org streams built from the local harvest shelves',
        'stations': stations,
        'skipped': skipped,
        'totalTracks': total,
    }
    with open(OUT_PATH, 'w', encoding='utf-8') as fh:
        json.dump(manifest, fh, ensure_ascii=False, separators=(',', ':'))
    size_mb = os.path.getsize(OUT_PATH) / 1048576
    print(f'TOTAL kept={total}  manifest={OUT_PATH} ({size_mb:.2f} MB)')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
