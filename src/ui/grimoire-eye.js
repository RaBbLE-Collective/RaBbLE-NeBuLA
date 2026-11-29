/**
 * grimoire-eye.js: SVG entity eye renderers for the Grimoire applet
 *
 * createGrimoireEye(): one portal and one eye. Left side is cyan with the portal above, right side is
 * magenta with the portal below, the same pairing as the entity. No pupil, no lid: a blink squashes the eye.
 * A caption shows only when setState(word) is given a state word from the entity; nothing is printed otherwise.
 *
 * createAmbientEye(): the entity cell at small size: a set bracket around two portals and two eyes, drawn
 * from the cell word (set, MSB, LSB) in RaBbLE-NeBuLA-EyeStates.md. setEntityState() and setCell() drive it.
 *
 * Colours are the Aether tokens, read through CSS custom properties; no raw colour lives here.
 */

import { injectStyle } from './shared.js';
import { REGISTRY } from '../registry/entity.generated.js';

const EYE_FILL = REGISTRY.base.colour.eye_fill;

const CSS = `
.sc-eye{display:inline-flex;align-items:center;gap:10px;--eye-color:var(--rabble-cyan)}
.sc-eye-svg{width:44px;height:44px;display:block}
.sc-eye-eye{transform-box:fill-box;transform-origin:center;transition:transform 70ms linear}
.sc-eye.is-blink .sc-eye-eye{transform:scaleY(.08)}
.sc-eye.is-alert .sc-eye-eye{filter:drop-shadow(0 0 4px var(--eye-color))}
.sc-eye.is-alert .sc-eye-portal{stroke-width:1.8}
.sc-eye-state{font:11px/1 var(--rabble-font-mono,ui-monospace,monospace);letter-spacing:.08em;text-transform:uppercase;color:var(--rabble-muted)}
.sc-eye-state:empty{display:none}
.sc-ambient{display:inline-block;width:64px;height:48px;--cell-left:var(--rabble-cyan);--cell-right:var(--rabble-magenta)}
.sc-ambient-svg{width:100%;height:100%;display:block}
`;

/**
 * @param {object} [opts]
 * @param {'left'|'right'} [opts.side='left'] left: cyan, portal above. right: magenta, portal below.
 * @param {string} [opts.color] override the pole with a token value, e.g. 'var(--rabble-violet)'
 * @returns {{ el: HTMLElement, setColor(c:string):void, setState(word:string):void, setSummoning(b:boolean):void, triggerBlink():void, startBlinkLoop():()=>void, destroy():void }}
 */
export function createGrimoireEye(opts = {}) {
  injectStyle('rbl-ui-eye-style', CSS);
  const { side = 'left', color } = opts;
  const pole = side === 'right' ? 'var(--rabble-magenta)' : 'var(--rabble-cyan)';
  const portalY = side === 'right' ? 33 : 9;

  const el = document.createElement('div');
  el.className = 'sc-eye';
  el.style.setProperty('--eye-color', color || pole);

  el.innerHTML = `
<svg viewBox="0 0 40 42" class="sc-eye-svg" aria-hidden="true">
  <ellipse class="sc-eye-portal" cx="20" cy="${portalY}" rx="14" ry="4" style="fill:var(--rabble-bg);stroke:var(--eye-color)" stroke-width="1.2"/>
  <ellipse class="sc-eye-eye" cx="20" cy="21" rx="6" ry="15" fill="${EYE_FILL}" style="stroke:var(--eye-color)" stroke-width="1.4"/>
</svg>
<div class="sc-eye-state"></div>`;

  const stateEl = el.querySelector('.sc-eye-state');
  let _blinkTimer = null;

  function setColor(c) { el.style.setProperty('--eye-color', c); }
  /** Show the entity's own state word (calm, curious...). Empty string clears the caption. */
  function setState(word) { stateEl.textContent = word || ''; }
  function setSummoning(active) { el.classList.toggle('is-alert', active); }

  function triggerBlink() {
    el.classList.add('is-blink');
    setTimeout(() => el.classList.remove('is-blink'), 140);
  }

  /** Starts the random blink loop. Returns a cancel function. */
  function startBlinkLoop() {
    let cancelled = false;
    function schedule() {
      if (cancelled) return;
      _blinkTimer = setTimeout(() => { triggerBlink(); schedule(); }, 2400 + Math.random() * 3600);
    }
    schedule();
    return function cancel() { cancelled = true; clearTimeout(_blinkTimer); };
  }

  function destroy() { clearTimeout(_blinkTimer); el.remove(); }

  return { el, setColor, setState, setSummoning, triggerBlink, startBlinkLoop, destroy };
}

/** Cell word as 'set,MSB,LSB' bits, e.g. '001' is Rest in round brackets. See EyeStates.md. */
function cellSvg(word) {
  const [set, msb, lsb] = word.split('').map((b) => b === '1');
  const L = msb ? 'var(--cell-right)' : 'var(--cell-left)';   // MSB 1: magenta eye on the left
  const R = msb ? 'var(--cell-left)'  : 'var(--cell-right)';
  const lpY = lsb ? 9 : 31, rpY = lsb ? 31 : 9;                // LSB 1: portals top-left and bottom-right
  const d = set
    ? ['M12 6H7V34H12', 'M52 6H57V34H52']                       // [ ]
    : ['M12 6Q5 20 12 34', 'M52 6Q59 20 52 34'];                // ( )
  return `<svg viewBox="0 0 64 40" class="sc-ambient-svg" aria-hidden="true">
  <path d="${d[0]}" fill="none" style="stroke:var(--rabble-violet)" stroke-width="1.6"/>
  <path d="${d[1]}" fill="none" style="stroke:var(--rabble-violet)" stroke-width="1.6"/>
  <ellipse cx="25" cy="${lpY}" rx="8" ry="2.4" style="fill:var(--rabble-bg);stroke:${L}" stroke-width="1"/>
  <ellipse cx="39" cy="${rpY}" rx="8" ry="2.4" style="fill:var(--rabble-bg);stroke:${R}" stroke-width="1"/>
  <ellipse cx="25" cy="20" rx="3.4" ry="9.5" fill="${EYE_FILL}" style="stroke:${L}" stroke-width="1.1"/>
  <ellipse cx="39" cy="20" rx="3.4" ry="9.5" fill="${EYE_FILL}" style="stroke:${R}" stroke-width="1.1"/>
</svg>`;
}

/**
 * @returns {{ el: HTMLElement, setCell(word:string):void, setEntityState(state:string):void, destroy: () => void }}
 */
export function createAmbientEye() {
  injectStyle('rbl-ui-eye-style', CSS);
  const el = document.createElement('div');
  el.className = 'sc-ambient';
  let cell = '001';
  el.innerHTML = cellSvg(cell);

  function setCell(word) {
    if (!/^[01]{3}$/.test(word) || word === cell) return;
    cell = word;
    el.innerHTML = cellSvg(cell);
  }

  /** Provisional: calm and idle sit in round brackets; any other state closes the set to square brackets. */
  function setEntityState(state) {
    const idle = !state || state === 'idle' || state === 'calm';
    setCell((idle ? '0' : '1') + cell.slice(1));
  }

  return { el, setCell, setEntityState, destroy() { el.remove(); } };
}
