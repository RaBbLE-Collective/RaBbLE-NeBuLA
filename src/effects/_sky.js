/**
 * effects/_sky.js: the shared sky layout for starfield, constellation, streaks and haze.
 *
 * Six anchor stars, one per organ, sit on the entity's diagonal (lower left to upper right)
 * above the horizon the ambient field draws. Poles alternate cyan and magenta. Everything
 * else in the sky (stars, links, signal streaks) is placed relative to these anchors.
 */
import { seeded } from './_palette.js';

export const HORIZON = 0.74;                 // fraction of height, same as AmbientField
export const ORGANS = ['Aether', 'NeBuLA', 'sCoRE', 'OS', 'Pocket', 'World'];
export const POLE_KEYS = ['cyan', 'magenta'];

/** Fixed positions in 0..1 space; no Math.random, so the sky is the same every load. */
export function anchorLayout(names = ORGANS) {
  const rnd = seeded(356);
  return names.map((name, i) => {
    const t = (i + 0.5) / names.length;
    const x = 0.10 + t * 0.80 + (rnd() - 0.5) * 0.05;
    const y = 0.60 - t * 0.46 + (rnd() - 0.5) * 0.07;
    return { name, x, y: Math.min(y, HORIZON - 0.06), pole: POLE_KEYS[i % 2] };
  });
}

/** Mono face from the Aether token, with a safe fallback for canvas font strings. */
export function monoFont(el, px) {
  let f = '';
  try { f = getComputedStyle(el || document.documentElement).getPropertyValue('--rabble-font-mono').trim(); } catch { /* none */ }
  return `${px}px ${f || 'ui-monospace, monospace'}`;
}
