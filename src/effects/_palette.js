/**
 * effects/_palette.js: the one colour source for NeBuLA.
 *
 * Reads the Aether tokens (--rabble-*) at runtime; FALLBACK is the only place a hex
 * literal may live in src/ (values copied from RaBbLE-Agent/RaBbLE-Palette.md). Canvas
 * code cannot use var(), so everything here returns #rrggbb for the helpers below.
 */

export const FALLBACK = {
  magenta: '#ff2d78', cyan: '#00f5ff', violet: '#bf5fff', pink: '#ff79c6',
  bg: '#0a0010', surface: '#12132a', raised: '#1a1b2e', border: '#2a2840',
  text: '#e8e6f0', muted: '#6b6880', dimmer: '#3d3860',
  red: '#e05c6f', green: '#50fa7b', yellow: '#f1fa8c',
};

const HEX = /^#[0-9a-f]{6}$/i;

export function resolvePalette(el) {
  const out = { ...FALLBACK };
  if (typeof window === 'undefined' || !document?.documentElement) return out;
  try {
    const cs = getComputedStyle(el || document.documentElement);
    for (const k of Object.keys(FALLBACK)) {
      const val = (cs.getPropertyValue('--rabble-' + k) || cs.getPropertyValue('--' + k)).trim();
      if (HEX.test(val)) out[k] = val.toLowerCase();
    }
  } catch { /* keep fallback */ }
  return out;
}

function rgbOf(hex) {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

export function hexSolid(hex) {
  if (!hex || hex[0] !== '#') return hex;
  const [r, g, b] = rgbOf(hex);
  return `rgb(${r},${g},${b})`;
}

export function hexAlpha(hex, a) {
  if (!hex || hex[0] !== '#') return hex;
  const [r, g, b] = rgbOf(hex);
  return `rgba(${r},${g},${b},${a})`;
}

/** Linear mix of two #rrggbb colours, t=0 gives a, t=1 gives b. Used to dim a neon toward the void. */
export function mix(a, b, t) {
  const A = rgbOf(a), B = rgbOf(b);
  const c = A.map((v, i) => Math.round(v + (B[i] - v) * t));
  return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
}

/** Seeded 0..1 stream (mulberry32) so layouts are fixed instead of Math.random. */
export function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Particle ramp from tokens only: four neons plus two steps toward the void each,
 * so brightness carries hierarchy and nothing is white, grey or pastel.
 */
export function neonRamp(p) {
  const out = [];
  for (const k of ['cyan', 'magenta', 'violet', 'pink']) {
    out.push(p[k], mix(p[k], p.bg, 0.45), mix(p[k], p.bg, 0.75));
  }
  return out;
}
