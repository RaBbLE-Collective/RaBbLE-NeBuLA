/**
 * grimoire-ring.js: animated SVG rune ring for the Grimoire applet
 *
 * Three concentric layers spinning at different speeds/directions, 12 neutral
 * marks around the perimeter (rune glyphs wait for the shared kernel glyph set),
 * and a swappable center slot. Colour is the CSS custom property --ring-color
 * (default: the violet token); ticks use the muted token.
 *
 * Usage:
 *   const ring = createGrimoireRing();
 *   container.appendChild(ring.el);
 *   ring.setColor(palette.cyan);
 *   ring.setCenter(someElement);  // swap the center content
 *   ring.setSummoning(true);      // accelerate ring + add is-summoning class
 *   ring.destroy();
 */

import { nextUid, injectStyle } from './shared.js';

const CSS = `
.sc-ring{position:relative;width:240px;height:240px;--ring-color:var(--rabble-violet)}
.sc-ring-svg{position:absolute;inset:0;width:100%;height:100%}
.sc-ring-halo{display:none}
.sc-ring-center{position:absolute;inset:0;display:grid;place-items:center}
.sc-ring-rotate{transform-box:fill-box;transform-origin:center;animation:sc-ring-spin 90s linear infinite}
.sc-ring-counter{transform-box:fill-box;transform-origin:center;animation:sc-ring-spin 140s linear infinite reverse}
.sc-ring.is-summoning .sc-ring-rotate{animation-duration:18s}
.sc-ring.is-summoning .sc-ring-counter{animation-duration:28s}
@keyframes sc-ring-spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.sc-ring-rotate,.sc-ring-counter{animation:none}}
`;

// Twelve neutral square marks stand where the rune glyphs go. Glyphs wait for the shared 8x8 kernel set.
function buildMarks() {
  return Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    const x = (100 + Math.cos(a) * 76 - 1.5).toFixed(2), y = (100 + Math.sin(a) * 76 - 1.5).toFixed(2);
    return `<rect x="${x}" y="${y}" width="3" height="3" style="fill:var(--ring-color)" opacity="${i % 3 === 0 ? 0.95 : 0.45}"/>`;
  }).join('');
}

/**
 * @param {object} [opts]
 * @param {string} [opts.color] defaults to the violet token
 * @returns {{
 *   el: HTMLElement,
 *   centerEl: HTMLElement,
 *   setColor(c:string): void,
 *   setSummoning(b:boolean): void,
 *   setCenter(node:Node): void,
 *   destroy(): void,
 * }}
 */
export function createGrimoireRing(opts = {}) {
  const { color } = opts;
  injectStyle('rbl-ui-ring-style', CSS);
  const uid = nextUid('gr');

  const el = document.createElement('div');
  el.className = 'sc-ring';
  if (color) el.style.setProperty('--ring-color', color);

  // Tick marks around the outer ring
  const ticks = Array.from({ length: 24 }, (_, i) => {
    const a  = (i / 24) * Math.PI * 2;
    const r1 = i % 6 === 0 ? 84 : 86;
    const r2 = 92;
    const x1 = (100 + Math.cos(a) * r1).toFixed(2), y1 = (100 + Math.sin(a) * r1).toFixed(2);
    const x2 = (100 + Math.cos(a) * r2).toFixed(2), y2 = (100 + Math.sin(a) * r2).toFixed(2);
    const w  = i % 6 === 0 ? '0.9' : '0.3';
    const op = i % 6 === 0 ? '0.95' : '0.4';
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"
      style="stroke:var(--rabble-muted)" stroke-width="${w}" opacity="${op}"/>`;
  }).join('');

  el.innerHTML = `
<div class="sc-ring-halo"></div>

<svg viewBox="0 0 200 200" class="sc-ring-svg" aria-hidden="true">
  <defs>
    <radialGradient id="${uid}-floor" cx="50%" cy="50%" r="50%">
      <stop offset="0%"   stop-color="var(--ring-color)" stop-opacity="0.10"/>
      <stop offset="70%"  stop-color="var(--ring-color)" stop-opacity="0.02"/>
      <stop offset="100%" stop-color="var(--ring-color)" stop-opacity="0"/>
    </radialGradient>
  </defs>

  <!-- inner floor wash -->
  <circle cx="100" cy="100" r="78" fill="url(#${uid}-floor)"/>

  <!-- outer solid ring -->
  <circle cx="100" cy="100" r="92" fill="none"
    style="stroke:var(--ring-color);filter:drop-shadow(0 0 6px var(--ring-color))"
    stroke-width="0.9" opacity="0.8"/>

  <!-- counter-rotating dashed inner rings -->
  <g class="sc-ring-counter">
    <circle cx="100" cy="100" r="70" fill="none"
      style="stroke:var(--ring-color)" stroke-width="0.5" stroke-dasharray="2 5" opacity="0.55"/>
    <circle cx="100" cy="100" r="62" fill="none"
      style="stroke:var(--ring-color)" stroke-width="0.3" stroke-dasharray="1 4" opacity="0.45"/>
  </g>

  <!-- rotating mid ring with tick marks -->
  <g class="sc-ring-rotate">
    <circle cx="100" cy="100" r="82" fill="none"
      style="stroke:var(--ring-color)" stroke-width="0.4" stroke-dasharray="1 8" opacity="0.75"/>
    ${ticks}
  </g>

  <!-- neutral marks -->
  ${buildMarks()}

  <!-- axis crosshairs -->
  <line x1="100" y1="8"   x2="100" y2="22"  style="stroke:var(--ring-color)" stroke-width="0.6" opacity="0.7"/>
  <line x1="100" y1="178" x2="100" y2="192" style="stroke:var(--ring-color)" stroke-width="0.6" opacity="0.7"/>
  <line x1="8"   y1="100" x2="22"  y2="100" style="stroke:var(--ring-color)" stroke-width="0.6" opacity="0.7"/>
  <line x1="178" y1="100" x2="192" y2="100" style="stroke:var(--ring-color)" stroke-width="0.6" opacity="0.7"/>
</svg>

<!-- Center content slot (swapped by setCenter) -->
<div class="sc-ring-center"></div>`;

  const centerSlot = el.querySelector('.sc-ring-center');

  function setColor(c) {
    el.style.setProperty('--ring-color', c);
  }

  function setSummoning(active) {
    el.classList.toggle('is-summoning', active);
  }

  /** Replace the ring center with any DOM node (AmbientEye or HologramSigil). */
  function setCenter(node) {
    centerSlot.innerHTML = '';
    if (node) centerSlot.appendChild(node);
  }

  function destroy() { el.remove(); }

  return { el, centerEl: centerSlot, setColor, setSummoning, setCenter, destroy };
}
