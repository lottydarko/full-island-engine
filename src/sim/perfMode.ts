// Lite mode — a lighter rendering + population profile for weak hardware
// (e.g. a 4 GB Chromebook). Turn it on with ?lite=1 in the URL; the choice
// is remembered in localStorage so later visits stay lite. ?lite=0 turns
// it back off. Nothing about the world, systems or canon changes — only
// how much the machine is asked to draw and simulate per frame.
let cached: boolean | null = null;

export function isLiteMode(): boolean {
  if (cached !== null) return cached;
  let lite = false;
  try {
    const q = new URLSearchParams(window.location.search);
    if (q.get('lite') === '1') {
      lite = true;
      window.localStorage.setItem('archive-lite', '1');
    } else if (q.get('lite') === '0') {
      lite = false;
      window.localStorage.removeItem('archive-lite');
    } else if (window.localStorage.getItem('archive-lite') === '1') {
      lite = true;
    }
  } catch {
    // Storage unavailable (private mode etc.) — the URL param alone decides.
  }
  cached = lite;
  return lite;
}
