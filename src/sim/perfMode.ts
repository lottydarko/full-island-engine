// Lite mode — lighter rendering + population profiles for weak hardware
// (e.g. a 4 GB Chromebook). ?lite=1 is the first notch, ?lite=2 turns it
// further down, ?lite=3 is the memory notch: fewer people AND only 24 of
// the 50 body models are loaded at all (loading all 50 is what gets the
// browser tab killed on a 2.7 GB machine). The choice is remembered in
// localStorage so later visits stay lite. ?lite=0 turns it back off.
// Nothing about the world, systems or canon changes — only how much the
// machine is asked to draw, simulate and hold in memory.
let cachedLevel: number | null = null;

export function getLiteLevel(): number {
  if (cachedLevel !== null) return cachedLevel;
  let level = 0;
  try {
    const q = new URLSearchParams(window.location.search);
    const param = q.get('lite');
    if (param === '1' || param === '2' || param === '3') {
      level = Number(param);
      window.localStorage.setItem('archive-lite', param);
    } else if (param === '0') {
      level = 0;
      window.localStorage.removeItem('archive-lite');
    } else {
      const saved = window.localStorage.getItem('archive-lite');
      if (saved === '1' || saved === '2' || saved === '3') level = Number(saved);
    }
  } catch {
    // Storage unavailable (private mode etc.) — the URL param alone decides.
  }
  cachedLevel = level;
  return level;
}

export function isLiteMode(): boolean {
  return getLiteLevel() > 0;
}
