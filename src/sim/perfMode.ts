// Lite mode — lighter rendering + population profiles for weak hardware
// (e.g. a 4 GB Chromebook). ?lite=1 is the first notch, ?lite=2 ("lite
// plus") turns everything further down. The choice is remembered in
// localStorage so later visits stay lite. ?lite=0 turns it back off.
// Nothing about the world, systems or canon changes — only how much the
// machine is asked to draw and simulate per frame.
let cachedLevel: number | null = null;

export function getLiteLevel(): number {
  if (cachedLevel !== null) return cachedLevel;
  let level = 0;
  try {
    const q = new URLSearchParams(window.location.search);
    const param = q.get('lite');
    if (param === '1' || param === '2') {
      level = param === '2' ? 2 : 1;
      window.localStorage.setItem('archive-lite', param);
    } else if (param === '0') {
      level = 0;
      window.localStorage.removeItem('archive-lite');
    } else {
      const saved = window.localStorage.getItem('archive-lite');
      if (saved === '1' || saved === '2') level = saved === '2' ? 2 : 1;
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
