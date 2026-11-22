/**
 * entity-mini.js: SVG mini-entity renderer
 *
 * Creates a scaled-down twin of <rabble-entity>: particle haze + twin orb-eyes
 * in opposing portal slits. Each Collective entity has its own palette so they
 * read as distinct beings.
 *
 * Usage:
 *   const mini = createEntityMini('e-aether', { size: 48 });
 *   container.appendChild(mini.el);
 *   mini.destroy();
 */

import { nextUid } from './shared.js';
import { resolvePalette, mix } from '../effects/_palette.js';
import { REGISTRY } from '../registry/entity.generated.js';

const EYE_FILL = REGISTRY.base.colour.eye_fill;

/**
 * Pole pair per organ, by Aether token name (magenta, cyan, violet, pink, green only).
 * Hue, haze and dots all derive from the pair, so nothing here is a literal colour.
 */
const ORGAN_POLES = {
  'e-rabble':   ['magenta', 'cyan'],
  'e-aether':   ['pink', 'magenta'],
  'e-nebula':   ['violet', 'cyan'],
  'e-score':    ['green', 'cyan'],
  'e-scribble': ['pink', 'violet'],
  'e-os':       ['violet', 'cyan'],
};

/**
 * Silhouette per organ so the beings differ by form, not only hue: eye gap, eye height, portal width
 * and a tilt of the whole pair. Portals stay on a diagonal for every one.
 */
const ORGAN_FORMS = {
  'e-rabble':   { gap: 4.8, eyeRy: 3.55, portalRx: 4.0, tilt: 0 },
  'e-aether':   { gap: 5.6, eyeRy: 2.9,  portalRx: 5.2, tilt: 0 },
  'e-nebula':   { gap: 4.2, eyeRy: 4.2,  portalRx: 3.4, tilt: 0 },
  'e-score':    { gap: 4.8, eyeRy: 3.55, portalRx: 4.0, tilt: -9 },
  'e-scribble': { gap: 3.6, eyeRy: 3.2,  portalRx: 3.4, tilt: 7 },
  'e-os':       { gap: 6.4, eyeRy: 3.0,  portalRx: 4.6, tilt: 0 },
};

function derive(poles, pal) {
  const left = pal[poles[0]], right = pal[poles[1]];
  const haze = mix(left, right, 0.5);
  return { left, right, haze, dots: [left, right, mix(left, pal.bg, 0.5), mix(right, pal.bg, 0.5)] };
}

/** Canonical entity color palettes: left/right eye + haze + particle dots (snapshot at import). */
export const ENTITY_PALETTES = Object.fromEntries(
  Object.entries(ORGAN_POLES).map(([k, v]) => [k, derive(v, resolvePalette())]),
);

/**
 * Deterministic dot layout: same seed produces the same particle field every
 * render, preventing layout thrash when the component re-mounts.
 */
function buildDots(seed, count) {
  const dots = [];
  for (let i = 0; i < count; i++) {
    const a = ((Math.sin(i * 12.9898 + seed) * 43758.5453) % 1 + 1) % 1;
    const b = ((Math.sin(i * 78.2330 + seed) * 43758.5453) % 1 + 1) % 1;
    const c = ((Math.sin(i * 39.3460 + seed) * 43758.5453) % 1 + 1) % 1;
    const ang = a * Math.PI * 2;
    const rad = Math.pow(b, 0.55);
    dots.push({
      x: 30 + Math.cos(ang) * rad * 24,
      y: 22 + Math.sin(ang) * rad * 13,
      r: 0.35 + c * 1.0,
      delay: a * 5,
      dur:   3   + c * 3,
    });
  }
  return dots;
}

/**
 * @param {string} entityId  : e.g. 'e-aether', 'e-nebula'
 * @param {object} [opts]
 * @param {number} [opts.size=34]         : width in px; height is size*(40/60)
 * @param {boolean} [opts.dense=false]    : 36 vs 14 particles
 * @param {boolean} [opts.holographic=false]: adds scanline overlay
 * @param {boolean} [opts.blinking=false] : CSS blink animation on orbs
 * @returns {{ el: HTMLElement, destroy: () => void }}
 */
export function createEntityMini(entityId, opts = {}) {
  const { size = 34, dense = false, holographic = false, blinking = false, active = false } = opts;
  const pal0    = resolvePalette();
  const palette = derive(ORGAN_POLES[entityId] || ORGAN_POLES['e-rabble'], pal0);
  const seed    = (entityId.charCodeAt(2) || 7);
  const count   = dense ? 36 : 14;
  const dots    = buildDots(seed, count);
  const uid     = nextUid('em');
  const w       = size;
  const h       = Math.round(size * (40 / 60));

  // Geometry mirrors Canvas2D backend proportions (scaled to 60×40 viewBox)
  const cx       = 30, baseY = 19;
  const form     = ORGAN_FORMS[entityId] || ORGAN_FORMS['e-rabble'];
  const eyeGap   = form.gap, eyeRx = 1.95, eyeRy = form.eyeRy;
  const portalRx = form.portalRx, portalRy = 1.25, portalDY = 3.2;
  const glow     = (c) => active ? `style="filter:drop-shadow(0 0 1.2px ${c})"` : '';
  const haloR    = 5.8;
  const lx = cx - eyeGap, rx = cx + eyeGap;
  const lPortalY = baseY + portalDY, rPortalY = baseY - portalDY;

  const dotsSvg = dots.map((d, i) => {
    const fill = palette.dots[i % palette.dots.length];
    const sz = (d.r * 1.6).toFixed(2);
    return `<rect x="${(d.x - d.r * 0.8).toFixed(2)}" y="${(d.y - d.r * 0.8).toFixed(2)}" width="${sz}" height="${sz}"
      fill="${fill}" class="ec-dot"
      style="animation-delay:-${d.delay.toFixed(2)}s;animation-duration:${d.dur.toFixed(2)}s"/>`;
  }).join('');

  const el = document.createElement('span');
  el.className = 'entity-creature' + (holographic ? ' is-holo' : '') + (blinking ? ' is-blink' : '');
  el.style.cssText = `display:inline-block;width:${w}px;height:${h}px;--ec-left:${palette.left};--ec-right:${palette.right}`;

  el.innerHTML = `
<svg viewBox="0 0 60 40" class="ec-svg" aria-hidden="true">
  <defs>
    <radialGradient id="${uid}-haze" cx="50%" cy="55%" r="50%">
      <stop offset="0%"   stop-color="${palette.haze}" stop-opacity="0.22"/>
      <stop offset="55%"  stop-color="${palette.haze}" stop-opacity="0.06"/>
      <stop offset="100%" stop-color="${palette.haze}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="${uid}-portal" cx="50%" cy="50%" r="50%">
      <stop offset="0%"   stop-color="${pal0.bg}"/>
      <stop offset="65%"  stop-color="${pal0.bg}"/>
      <stop offset="100%" stop-color="${pal0.bg}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="${uid}-haloL" cx="50%" cy="50%" r="50%">
      <stop offset="0%"   stop-color="${palette.left}"  stop-opacity="0.30"/>
      <stop offset="100%" stop-color="${palette.left}"  stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="${uid}-haloR" cx="50%" cy="50%" r="50%">
      <stop offset="0%"   stop-color="${palette.right}" stop-opacity="0.30"/>
      <stop offset="100%" stop-color="${palette.right}" stop-opacity="0"/>
    </radialGradient>
  </defs>

  <!-- Nebula haze -->
  <ellipse cx="30" cy="22" rx="27" ry="17" fill="url(#${uid}-haze)"/>

  <!-- Particle field -->
  ${dotsSvg}

  <g transform="rotate(${form.tilt} 30 ${baseY})">
  <!-- Portal slits: left below, right above (asymmetric offset) -->
  <ellipse cx="${lx}" cy="${lPortalY}" rx="${portalRx}" ry="${portalRy}" fill="url(#${uid}-portal)"/>
  <ellipse cx="${rx}" cy="${rPortalY}" rx="${portalRx}" ry="${portalRy}" fill="url(#${uid}-portal)"/>
  <ellipse cx="${lx}" cy="${lPortalY}" rx="${portalRx}" ry="${portalRy}"
    fill="none" stroke="${palette.left}" stroke-width="0.4" opacity="1"
    ${glow(palette.left)}/>
  <ellipse cx="${rx}" cy="${rPortalY}" rx="${portalRx}" ry="${portalRy}"
    fill="none" stroke="${palette.right}" stroke-width="0.4" opacity="1"
    ${glow(palette.right)}/>

  ${active ? `<circle cx="${lx}" cy="${baseY}" r="${haloR}" fill="url(#${uid}-haloL)"/>
  <circle cx="${rx}" cy="${baseY}" r="${haloR}" fill="url(#${uid}-haloR)"/>` : ''}

  <!-- Eye orbs -->
  <g class="ec-orb-wrap ec-orb-wrap--left">
    <ellipse cx="${lx}" cy="${baseY}" rx="${eyeRx}" ry="${eyeRy}"
      fill="${EYE_FILL}" stroke="${palette.left}" stroke-width="0.32"
      ${glow(palette.left)}/>
  </g>
  <g class="ec-orb-wrap ec-orb-wrap--right">
    <ellipse cx="${rx}" cy="${baseY}" rx="${eyeRx}" ry="${eyeRy}"
      fill="${EYE_FILL}" stroke="${palette.right}" stroke-width="0.32"
      ${glow(palette.right)}/>
  </g>
  </g>
</svg>
${holographic ? '<span class="ec-scanlines" aria-hidden="true"></span>' : ''}`;

  return {
    el,
    destroy() { el.remove(); },
  };
}
