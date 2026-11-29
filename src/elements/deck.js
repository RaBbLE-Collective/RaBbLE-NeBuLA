/**
 * elements/deck.js: <nebula-deck> custom element
 *
 * The Pocket Deck: a handheld "management device" drawn by NeBuLA. Rounded body
 * with a double outline, a semicircular cradle on the right
 * edge with a USB-C tab, a status strip and a panel screen (host-filled slots),
 * D-pad (left), face buttons (right), Start/Select, L/R shoulders on the top edge, power (top right), volume thumb wheel (right edge). A <nebula-pocket> sits in the cradle.
 *
 * Usage:
 *   <nebula-deck docked cable="flow">
 *     <div slot="status">...</div>
 *     <div slot="screen">...</div>
 *     <nebula-pocket slot="cradle"></nebula-pocket>
 *     <div slot="drawer">...</div>
 *   </nebula-deck>
 *
 * Slots:      status, screen, cradle, drawer. The display is blank while nothing is slotted; screen="off" blanks it anyway
 * Attributes: docked, cable (out|in|flow), drawer-open, pressed (reflected, button held),
 *             keyboard (default on; "false" turns the key map off), quality (high|low),
 *             layout (auto|wide|tall; auto switches to tall under DECK_LAYOUT.breakpoint px)
 * Events:     deck-button {button, phase}  bubbles + composed. Buttons: up down left right a b x y start select shoulder shoulder_r power vol_up vol_down (wheel: scroll, drag, or arrows)
 *             deck-dock {docked}           after dock()/undock() settle
 * Methods:    dock(fromRect?) -> Promise, undock() -> Promise, flash(progress 0..1), press(button, ms)
 *
 * The shoulder (L) and shoulder_r buttons only emit their event; the host decides what it opens (drawer-open is the host's).
 * Keyboard map: arrows = d-pad, Enter = A, Esc = B, ` = X, p = Y, d = shoulder L, e = shoulder R, z = Select, x = Start.
 * Colors are Aether tokens only. Respects prefers-reduced-motion and pauses animation offscreen.
 */

// ---- layout table: every size in the module lives here (viewBox units)
const PM = 600 / 540;   // pocket element box / pocket body (see pocket.js POCKET_LAYOUT)
export const DECK_LAYOUT = {
  breakpoint: 720,      // host px width under which the tall layout is used
  usbLen: 24,           // USB-C tab length out of the cradle wall
  usbThick: 44,
  ringGap: 14,          // flash ring distance outside the pocket rim
  wide: {
    w: 1140, h: 620,
    body: { x0: 20, y0: 20, x1: 980, y1: 600, r: 56 },
    cradle: { cx: 980, cy: 282, R: 170, pr: 140 },
    status: { x: 52, y: 52, w: 708, h: 48 },
    screen: { x: 52, y: 112, w: 708, h: 264 },
    frameR: 30,           // display frame corner radius: concentric with the body's inner outline (r 56 at inset 14 is 42, less the 12 gap)
    drawer: { x: 36, y: 108, w: 300, h: 300 },
    face: { cx: 690, cy: 484, spread: 54, r: 24 },
    dpad: { cx: 170, cy: 484, w: 36, h: 46, off: 36, hub: 20 },
    shoulderL: { x: 110, y: 8, w: 104, h: 16 },      // 90 in from the body's left edge
    shoulderR: { x: 786, y: 8, w: 104, h: 16 },      // its right end 90 in from the body's right edge
    power: { cx: 918, cy: 68, r: 14 },
    vol: { x: 970, y: 488, w: 24, h: 62 },           // thumb wheel: mostly behind the body, 14 px of it proud of the right edge
    startSel: { cx: 450, cy: 412, gap: 46, w: 62, h: 22 },
    vents: { x: 330, y: 470, w: 240, h: 64, n: 5 },
  },
  tall: {
    w: 600, h: 960,
    body: { x0: 20, y0: 20, x1: 520, y1: 940, r: 52 },
    cradle: { cx: 520, cy: 650, R: 135, pr: 92 },
    status: { x: 52, y: 52, w: 394, h: 84 },
    screen: { x: 52, y: 148, w: 394, h: 340 },
    frameR: 26,
    drawer: { x: 36, y: 108, w: 280, h: 372 },
    face: { cx: 350, cy: 815, spread: 54, r: 24 },
    dpad: { cx: 150, cy: 815, w: 36, h: 46, off: 36, hub: 20 },
    shoulderL: { x: 80, y: 8, w: 84, h: 16 },        // 60 in from the body's left edge
    shoulderR: { x: 376, y: 8, w: 84, h: 16 },       // its right end 60 in from the body's right edge
    power: { cx: 480, cy: 78, r: 12 },
    vol: { x: 510, y: 766, w: 24, h: 62 },
    startSel: { cx: 270, cy: 526, gap: 46, w: 62, h: 22 },
    vents: { x: 56, y: 560, w: 240, h: 150, n: 7 },
  },
};

// button -> accent token (face) ; keyboard map
const FACE = { x: '--rabble-violet', y: '--rabble-pink', a: '--rabble-magenta', b: '--rabble-cyan' };
const KEYS = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  Enter: 'a', Escape: 'b', '`': 'x', p: 'y', P: 'y', d: 'shoulder', D: 'shoulder', e: 'shoulder_r', E: 'shoulder_r',
  '=': 'vol_up', '-': 'vol_down', z: 'select', Z: 'select', x: 'start', X: 'start',
};
const SVGNS = 'http://www.w3.org/2000/svg';

const STYLE = `
:host{display:block;position:relative;width:100%;max-width:1140px;margin-inline:auto;contain:layout style}
.stage{position:relative;width:100%;touch-action:manipulation;user-select:none;-webkit-user-select:none}
svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible;display:block}
.slot{position:absolute;box-sizing:border-box}
.status,.screen{overflow:hidden}
.status{border-radius:var(--dk-r,10px) var(--dk-r,10px) 0 0}
.screen{border-radius:0 0 var(--dk-r,10px) var(--dk-r,10px)}
.status{display:flex;align-items:center}
.screen{overflow:auto;color:var(--rabble-text);font-family:var(--rabble-font-ui)}
.cradle{visibility:hidden;opacity:0;pointer-events:none;z-index:3}
:host([docked]) .cradle{visibility:visible;opacity:1;pointer-events:auto}
.drawer{z-index:4;overflow:auto;border-radius:12px;background:color-mix(in srgb,var(--rabble-surface) 94%,transparent);
  border:1px solid var(--rabble-border);box-shadow:var(--rabble-glow-violet-md);transform:translateX(-110%);opacity:0;pointer-events:none;
  transition:transform .3s ease,opacity .25s ease}
:host([drawer-open]) .drawer{transform:none;opacity:1;pointer-events:auto}
::slotted(*){max-width:100%}
/* body */
.body-fill{fill:url(#dk-body)}
.o1{fill:none;stroke:var(--rabble-border);stroke-width:3}
.o2{fill:none;stroke:url(#dk-edge);stroke-width:2;stroke-opacity:.8}
.o3{fill:none;stroke:var(--rabble-void);stroke-width:6;stroke-opacity:.7}
.glow{filter:drop-shadow(0 0 12px color-mix(in srgb,var(--rabble-violet) 30%,transparent)) drop-shadow(0 6px 10px color-mix(in srgb,var(--rabble-void) 80%,transparent))}
:host([quality=low]) .glow{filter:none}
.well{fill:var(--rabble-bg);stroke:var(--rabble-border);stroke-width:2}
.well-glow{fill:none;stroke:var(--rabble-cyan);stroke-opacity:.25;stroke-width:1.5}
.frame{fill:var(--rabble-void);stroke:var(--rabble-border);stroke-width:2.5}
.frame2{fill:none;stroke:var(--rabble-cyan);stroke-opacity:.28;stroke-width:1.5}
.divider{visibility:hidden}
:host([data-lit]) .divider{visibility:visible}
:host([screen="off"]) .divider,:host([screen="off"]) .status,:host([screen="off"]) .screen{visibility:hidden}
.divider{stroke:var(--rabble-magenta);stroke-opacity:.35;stroke-width:1.5;stroke-linecap:round}
.vent{stroke:var(--rabble-void);stroke-width:4;stroke-linecap:round;stroke-opacity:.9}
.vent-hi{stroke:var(--rabble-border);stroke-width:1;stroke-linecap:round;transform:translateY(3px)}
.usb{fill:url(#dk-metal);stroke:var(--rabble-border);stroke-width:2}
.usb-in{fill:var(--rabble-void)}
.cable{fill:none;stroke:var(--rabble-cyan);stroke-width:3;stroke-linecap:round;stroke-dasharray:4 7;opacity:0;
  filter:drop-shadow(0 0 4px var(--rabble-cyan))}
:host([cable]) .cable{opacity:1}
:host([cable=out]) .cable{animation:dk-flow .6s linear infinite}
:host([cable=in]) .cable{animation:dk-flow .6s linear infinite reverse}
:host([cable=flow]) .cable{stroke:var(--rabble-magenta);filter:drop-shadow(0 0 5px var(--rabble-magenta));animation:dk-flow .35s linear infinite}
@keyframes dk-flow{to{stroke-dashoffset:-22}}
.ghost{fill:none;stroke:var(--rabble-dimmer);stroke-width:2;stroke-dasharray:6 8}
:host([docked]) .ghost{opacity:0}
.ring-bg,.ring{fill:none;stroke-width:6;stroke-linecap:round}
.ring-bg{stroke:var(--rabble-border);stroke-opacity:.5}
.ring{stroke:var(--rabble-cyan);filter:drop-shadow(0 0 6px var(--rabble-cyan));transform:rotate(-90deg);transform-box:fill-box;transform-origin:center}
.ring.done{stroke:var(--rabble-green);filter:drop-shadow(0 0 6px var(--rabble-green))}
.ringg{opacity:0;transition:opacity .25s}
.ringg.on{opacity:1}
/* buttons */
.b{cursor:pointer;-webkit-tap-highlight-color:transparent;outline:none}
.b .press{transition:transform .06s ease-out}
.b.on .press{transform:translateY(3px)}
.shoulder.b.on .press{transform:translateY(2px)}
.pill .cap{stroke-opacity:.6}
.cap.sh{fill:url(#dk-cap)}
.sh-hi{stroke:var(--rabble-text);stroke-opacity:.18;stroke-width:1.5;stroke-linecap:round}
.sock{fill:var(--rabble-void);stroke:var(--rabble-border);stroke-width:1.5;stroke-opacity:.7}
.cap.pw{stroke:var(--rabble-cyan);stroke-opacity:.9}
.wslot{fill:var(--rabble-void);stroke:var(--rabble-border);stroke-width:1.5;stroke-opacity:.8}
.wheel{cursor:ns-resize;outline:none;touch-action:none}
.wbody{fill:var(--rabble-border)}
.ridge{stroke:var(--rabble-void);stroke-width:2;stroke-opacity:.9}
.wshade{fill:url(#dk-wheel);pointer-events:all;stroke:var(--rabble-border);stroke-width:1.2}
.wheel:focus-visible .wshade{stroke:var(--rabble-text)}
.b .small{fill:var(--rabble-muted);font-family:var(--rabble-font-mono);font-weight:700;font-size:11px;letter-spacing:.08em;text-anchor:middle;dominant-baseline:central;pointer-events:none}
.pwr .glyph{fill:none;stroke:var(--rabble-muted);stroke-width:2.2;stroke-linecap:round;pointer-events:none}
.b.on .glyph{stroke:var(--rabble-text)}
.b .under{fill:var(--rabble-void)}
.cap{fill:url(#dk-cap);stroke:var(--accent,var(--rabble-border));stroke-width:2;stroke-opacity:.8;transition:fill .06s,stroke-opacity .06s}
.b.on .cap{fill:color-mix(in srgb,var(--accent,var(--rabble-violet)) 38%,var(--rabble-surface));stroke-opacity:1}
.b .lbl{fill:var(--accent,var(--rabble-muted));font-family:var(--rabble-font-mono);font-weight:700;font-size:20px;text-anchor:middle;dominant-baseline:central;pointer-events:none}
.b .tri{fill:var(--rabble-muted);pointer-events:none}
.b.on .tri{fill:var(--rabble-text)}
.b:hover .cap{stroke-opacity:1}
.hubc{fill:url(#dk-cap);stroke:var(--rabble-border);stroke-width:2}
.hit{fill:transparent}
.b:focus-visible .cap{stroke:var(--rabble-text)}
.stage.hold *{animation-play-state:paused!important}
@media (prefers-reduced-motion:reduce){.cable{animation:none!important}.b .press,.drawer{transition:none}}
`;

function el(tag, attrs, parent) {
  const n = document.createElementNS(SVGNS, tag);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(n);
  return n;
}

/** Body outline with the cradle cut into the right edge. `i` insets the outline. */
function bodyPath(B, C, i) {
  const x0 = B.x0 + i, y0 = B.y0 + i, xe = B.x1 - i, y1 = B.y1 - i, r = Math.max(4, B.r - i);
  const cR = C.R + i, dy = Math.sqrt(cR * cR - i * i);
  return `M${x0 + r},${y0} H${xe - r} A${r},${r} 0 0 1 ${xe},${y0 + r} V${C.cy - dy} ` +
    `A${cR},${cR} 0 0 0 ${xe},${C.cy + dy} V${y1 - r} A${r},${r} 0 0 1 ${xe - r},${y1} ` +
    `H${x0 + r} A${r},${r} 0 0 1 ${x0},${y1 - r} V${y0 + r} A${r},${r} 0 0 1 ${x0 + r},${y0} Z`;
}

class NebulaDeckElement extends HTMLElement {
  static get observedAttributes() { return ['cable', 'docked', 'layout', 'keyboard']; }

  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._held = new Set();
    this._mode = null;
    this._ringTimer = 0;
    this._reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  connectedCallback() {
    if (!this._built) this._build();
    this._ro = new ResizeObserver((es) => {
      const w = es[es.length - 1].contentRect.width;
      if (w) this._applyLayout(w);
    });
    this._ro.observe(this);
    this._io = new IntersectionObserver((es) => {
      this._stage.classList.toggle('hold', !es[es.length - 1].isIntersecting || document.hidden);
    });
    this._io.observe(this);
    this._onKeyDown = (e) => this._key(e, 'down');
    this._onKeyUp = (e) => this._key(e, 'up');
    this._onBlur = () => this._releaseAll();
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    this._applyLayout(this.getBoundingClientRect().width || 1140);
  }

  disconnectedCallback() {
    this._ro && this._ro.disconnect();
    this._io && this._io.disconnect();
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    clearTimeout(this._ringTimer);
  }

  attributeChangedCallback(name) {
    if (!this._built) return;
    if (name === 'layout') this._applyLayout(this._lastW || 1140, true);
  }

  _build() {
    this._built = true;
    this.shadowRoot.innerHTML = `<style>${STYLE}</style>
      <div class="stage" data-r="stage">
        <svg data-r="svg" aria-hidden="false" role="group" aria-label="Pocket Deck">
          <defs>
            <linearGradient id="dk-body" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" style="stop-color:var(--rabble-elevation-3)"/>
              <stop offset=".4" style="stop-color:var(--rabble-raised)"/>
              <stop offset="1" style="stop-color:var(--rabble-surface)"/>
            </linearGradient>
            <linearGradient id="dk-edge" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" style="stop-color:var(--rabble-magenta)"/>
              <stop offset=".5" style="stop-color:var(--rabble-violet)"/>
              <stop offset="1" style="stop-color:var(--rabble-cyan)"/>
            </linearGradient>
            <radialGradient id="dk-cap" cx="35%" cy="30%" r="80%">
              <stop offset="0" style="stop-color:var(--rabble-elevation-3)"/>
              <stop offset="1" style="stop-color:var(--rabble-surface)"/>
            </radialGradient>
            <linearGradient id="dk-wheel" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" style="stop-color:var(--rabble-void);stop-opacity:.85"/>
              <stop offset=".35" style="stop-color:var(--rabble-void);stop-opacity:0"/>
              <stop offset=".65" style="stop-color:var(--rabble-void);stop-opacity:0"/>
              <stop offset="1" style="stop-color:var(--rabble-void);stop-opacity:.85"/>
            </linearGradient>
            <linearGradient id="dk-metal" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" style="stop-color:var(--rabble-elevation-3)"/>
              <stop offset="1" style="stop-color:var(--rabble-border)"/>
            </linearGradient>
          </defs>
          <g data-r="art"></g>
        </svg>
        <div class="slot status" data-r="status"><slot name="status"></slot></div>
        <div class="slot screen" data-r="screen"><slot name="screen"></slot></div>
        <div class="slot cradle" data-r="cradle"><slot name="cradle"></slot></div>
        <div class="slot drawer" data-r="drawer"><slot name="drawer"></slot></div>
      </div>`;
    const q = (n) => this.shadowRoot.querySelector(`[data-r=${n}]`);
    this._stage = q('stage'); this._art = q('art');
    this._svg = q('svg');
    this._slots = { status: q('status'), screen: q('screen'), cradle: q('cradle'), drawer: q('drawer') };
    // the display is blank (no divider) until both the strip and the panel have something in them
    const filled = (name) => [...this.children].some((e) => e.slot === name && !e.hidden && (e.childElementCount || e.textContent.trim() || e.matches('canvas,img,video,svg')));
    const lit = () => this.toggleAttribute('data-lit', filled('status') && filled('screen'));
    this._watch = new MutationObserver(lit);
    this._watch.observe(this, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'slot'] });
    lit();
    // pointer input: one delegated set on the svg
    this._svg.addEventListener('pointerdown', (e) => {
      const b = e.target.closest && e.target.closest('[data-b]');
      if (!b) return;
      e.preventDefault();
      try { this._svg.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      this._ptr = this._ptr || new Map();
      this._ptr.set(e.pointerId, b.dataset.b);
      this._set(b.dataset.b, 'down');
    });
    const up = (e) => {
      if (!this._ptr || !this._ptr.has(e.pointerId)) return;
      const n = this._ptr.get(e.pointerId); this._ptr.delete(e.pointerId);
      this._set(n, 'up');
    };
    this._svg.addEventListener('pointerup', up);
    this._svg.addEventListener('pointercancel', up);
  }

  _applyLayout(width, force) {
    this._lastW = width;
    { const m = this._mode || (width < DECK_LAYOUT.breakpoint ? 'tall' : 'wide'), Lm = DECK_LAYOUT[m]; this._stage.style.setProperty('--dk-r', `${Math.max(4, (Lm.frameR - 6) * width / Lm.w)}px`); }
    const pref = this.getAttribute('layout');
    const mode = pref === 'wide' || pref === 'tall' ? pref : (width < DECK_LAYOUT.breakpoint ? 'tall' : 'wide');
    if (mode === this._mode && !force) return;
    this._mode = mode;
    this._draw(DECK_LAYOUT[mode]);
    this.dispatchEvent(new CustomEvent('deck-layout', { detail: { layout: mode }, bubbles: true, composed: true }));
  }

  /** 'wide' | 'tall' */
  get layoutMode() { return this._mode; }

  _draw(L) {
    const art = this._art; art.textContent = '';
    this._svg.setAttribute('viewBox', `0 0 ${L.w} ${L.h}`);
    this._stage.style.aspectRatio = `${L.w} / ${L.h}`;
    const B = L.body, C = L.cradle;
    const g = el('g', { class: 'glow' }, art);
    // shoulder buttons: two tabs on the top edge, behind the body
    for (const [n, label, S] of [['shoulder', 'Shoulder L', L.shoulderL], ['shoulder_r', 'Shoulder R', L.shoulderR]]) {
      this._button(g, n, label, () => {
        el('rect', { class: 'cap sh', x: S.x, y: S.y, width: S.w, height: S.h, rx: 7 }, this._pressG);
        el('line', { class: 'sh-hi', x1: S.x + 8, y1: S.y + 4, x2: S.x + S.w - 8, y2: S.y + 4 }, this._pressG);
      }, { cls: 'shoulder', hit: { x: S.x - 4, y: S.y - 4, width: S.w + 8, height: S.h + 10 }, under: { x: S.x, y: S.y + 2, width: S.w, height: S.h, rx: 7 }, accent: '--rabble-violet' });
    }
    // volume: a thumb wheel in the right side wall, like a Game Boy's: behind the body, its ridged edge proud of it
    this._wheel(g, L.vol);
    // body + double outline
    el('path', { class: 'body-fill', d: bodyPath(B, C, 0) }, g);
    el('path', { class: 'o1', d: bodyPath(B, C, 1.5) }, g);
    el('path', { class: 'o3', d: bodyPath(B, C, 10) }, g);
    el('path', { class: 'o2', d: bodyPath(B, C, 14) }, g);
    // cradle well glow (the inner wall)
    el('path', { class: 'well-glow', d: `M${B.x1},${C.cy - C.R + 10} A${C.R - 10},${C.R - 10} 0 0 0 ${B.x1},${C.cy + C.R - 10}` }, g);
    // USB-C tab on the inner wall
    const wall = C.cx - C.R, T = DECK_LAYOUT;
    el('rect', { class: 'usb', x: wall - 4, y: C.cy - T.usbThick / 2, width: T.usbLen + 4, height: T.usbThick, rx: 8 }, g);
    el('rect', { class: 'usb-in', x: wall + 4, y: C.cy - 7, width: T.usbLen - 6, height: 14, rx: 7 }, g);
    el('line', { class: 'cable', x1: wall + 6, y1: C.cy, x2: wall + T.usbLen + 14, y2: C.cy }, g);
    // ghost ring where the Pocket docks
    const pcx = wall + T.usbLen + C.pr;
    el('circle', { class: 'ghost', cx: pcx, cy: C.cy, r: C.pr }, g);
    // one display: the status strip and the panel screen share a single recessed frame (a hairline divides them)
    const U = { x: L.status.x, y: L.status.y, w: L.screen.w, h: L.screen.y + L.screen.h - L.status.y };
    el('rect', { class: 'frame', x: U.x - 6, y: U.y - 6, width: U.w + 12, height: U.h + 12, rx: L.frameR }, g);
    el('rect', { class: 'frame2', x: U.x - 2, y: U.y - 2, width: U.w + 4, height: U.h + 4, rx: L.frameR - 4 }, g);
    const dv = (L.status.y + L.status.h + L.screen.y) / 2;
    el('line', { class: 'divider', x1: U.x + 6, y1: dv, x2: U.x + U.w - 6, y2: dv }, g);
    // vents
    const V = L.vents;
    for (let i = 0; i < V.n; i++) {
      const y = V.y + (V.h / Math.max(1, V.n - 1)) * i;
      el('line', { class: 'vent', x1: V.x, y1: y, x2: V.x + V.w, y2: y }, g);
      el('line', { class: 'vent-hi', x1: V.x, y1: y, x2: V.x + V.w, y2: y }, g);
    }
    // progress ring around the cradle pocket
    const rr = C.pr + T.ringGap;
    this._ringLen = 100;
    const rg = el('g', { class: 'ringg', 'data-r': 'ringg' }, g);
    el('circle', { class: 'ring-bg', cx: pcx, cy: C.cy, r: rr }, rg);
    this._ring = el('circle', { class: 'ring', cx: pcx, cy: C.cy, r: rr, pathLength: 100, 'stroke-dasharray': '0 100' }, rg);
    this._ringG = rg;
    // face buttons: X top, Y left, A right, B bottom
    const F = L.face;
    const pos = { x: [0, -1], y: [-1, 0], a: [1, 0], b: [0, 1] };
    for (const n of ['x', 'y', 'a', 'b']) {
      const px = F.cx + pos[n][0] * F.spread, py = F.cy + pos[n][1] * F.spread;
      this._button(g, n, n.toUpperCase(), () => {
        el('circle', { class: 'cap', cx: px, cy: py, r: F.r }, this._pressG);
        const t = el('text', { class: 'lbl', x: px, y: py + 1 }, this._pressG); t.textContent = n.toUpperCase();
      }, { accent: FACE[n], hit: { cx: px, cy: py, r: F.r + 6 }, under: { cx: px, cy: py + 4, r: F.r } });
    }
    // d-pad: four capsule arms + hub
    const D = L.dpad;
    const arms = {
      up: { x: D.cx - D.w / 2, y: D.cy - D.off - D.h, width: D.w, height: D.h, tri: [[D.cx, D.cy - D.off - D.h + 14], [D.cx - 8, D.cy - D.off - D.h + 28], [D.cx + 8, D.cy - D.off - D.h + 28]] },
      down: { x: D.cx - D.w / 2, y: D.cy + D.off, width: D.w, height: D.h, tri: [[D.cx, D.cy + D.off + D.h - 14], [D.cx - 8, D.cy + D.off + D.h - 28], [D.cx + 8, D.cy + D.off + D.h - 28]] },
      left: { x: D.cx - D.off - D.h, y: D.cy - D.w / 2, width: D.h, height: D.w, tri: [[D.cx - D.off - D.h + 14, D.cy], [D.cx - D.off - D.h + 28, D.cy - 8], [D.cx - D.off - D.h + 28, D.cy + 8]] },
      right: { x: D.cx + D.off, y: D.cy - D.w / 2, width: D.h, height: D.w, tri: [[D.cx + D.off + D.h - 14, D.cy], [D.cx + D.off + D.h - 28, D.cy - 8], [D.cx + D.off + D.h - 28, D.cy + 8]] },
    };
    for (const n of ['up', 'down', 'left', 'right']) {
      const a = arms[n];
      this._button(g, n, n[0].toUpperCase() + n.slice(1), () => {
        el('rect', { class: 'cap', x: a.x, y: a.y, width: a.width, height: a.height, rx: D.w / 2 }, this._pressG);
        el('polygon', { class: 'tri', points: a.tri.map((p) => p.join(',')).join(' ') }, this._pressG);
      }, { accent: '--rabble-violet', hit: { x: a.x - 4, y: a.y - 4, width: a.width + 8, height: a.height + 8 }, under: { x: a.x, y: a.y + 4, width: a.width, height: a.height, rx: D.w / 2 } });
    }
    el('circle', { class: 'hubc', cx: D.cx, cy: D.cy, r: D.hub }, g);
    // start / select pills under the screen
    const SS = L.startSel;
    for (const [n, dx] of [['select', -1], ['start', 1]]) {
      const x = SS.cx + dx * SS.gap - SS.w / 2, y = SS.cy - SS.h / 2;
      this._button(g, n, n[0].toUpperCase() + n.slice(1), () => {
        el('rect', { class: 'cap', x, y, width: SS.w, height: SS.h, rx: SS.h / 2 }, this._pressG);
        const t = el('text', { class: 'small', x: x + SS.w / 2, y: y + SS.h / 2 + 1 }, this._pressG); t.textContent = n.toUpperCase();
      }, { cls: 'pill', accent: '--rabble-cyan', hit: { x: x - 4, y: y - 4, width: SS.w + 8, height: SS.h + 8 }, under: { x, y: y + 3, width: SS.w, height: SS.h, rx: SS.h / 2 } });
    }
    // power button: a recessed round key in a socket, top right of the bezel
    const PW = L.power;
    el('circle', { class: 'sock', cx: PW.cx, cy: PW.cy, r: PW.r + 5 }, g);
    this._button(g, 'power', 'Power', () => {
      el('circle', { class: 'cap pw', cx: PW.cx, cy: PW.cy, r: PW.r }, this._pressG);
      el('path', { class: 'glyph', d: `M${PW.cx},${PW.cy - 6.5} V${PW.cy - 0.5} M${PW.cx - 5},${PW.cy - 3.5} A6.4,6.4 0 1 0 ${PW.cx + 5},${PW.cy - 3.5}` }, this._pressG);
    }, { cls: 'pwr', accent: '--rabble-cyan', hit: { cx: PW.cx, cy: PW.cy, r: PW.r + 6 }, under: { cx: PW.cx, cy: PW.cy + 2, r: PW.r } });
    // slot rectangles (percent of the view box)
    const pct = (r, W, H) => `left:${(r.x / W) * 100}%;top:${(r.y / H) * 100}%;width:${(r.w / W) * 100}%;height:${(r.h / H) * 100}%`;
    const sl = this._slots;
    sl.status.style.cssText = pct(L.status, L.w, L.h);
    sl.screen.style.cssText = pct(L.screen, L.w, L.h);
    sl.drawer.style.cssText = pct(L.drawer, L.w, L.h);
    const side = 2 * C.pr * PM;
    sl.cradle.style.cssText = pct({ x: pcx - side / 2, y: C.cy - side / 2, w: side, h: side }, L.w, L.h);
    this._geom = { pcx, cy: C.cy };
    // restore held visual state
    for (const n of this._held) this._visual(n, true);
  }

  /** Build one pressable group. `shapes()` draws into this._pressG. */
  _button(parent, name, label, shapes, o) {
    const g = el('g', { class: 'b ' + (o.cls || ''), 'data-b': name, role: 'button', 'aria-label': label }, parent);
    if (o.accent) g.style.setProperty('--accent', `var(${o.accent})`);
    const u = o.under; el(u.r ? 'circle' : 'rect', Object.assign({ class: 'under' }, u), g);
    this._pressG = el('g', { class: 'press' }, g);
    shapes();
    el(o.hit.r ? 'circle' : 'rect', Object.assign({ class: 'hit' }, o.hit), g);
    return g;
  }

  /** Thumb wheel: ridges scroll with input; each 9 units of drag or a wheel notch emits vol_up / vol_down. */
  _wheel(parent, V) {
    const cx = V.x + V.w / 2, id = 'dk-wclip' + Math.round(V.y);
    const defs = el('defs', {}, parent);
    el('rect', { x: V.x, y: V.y, width: V.w, height: V.h, rx: 6 }, el('clipPath', { id }, defs));
    const w = el('g', { class: 'wheel', 'data-w': 'vol', role: 'slider', 'aria-label': 'Volume', tabindex: 0 }, parent);
    el('rect', { class: 'wbody', x: V.x, y: V.y, width: V.w, height: V.h, rx: 6 }, w);
    const ridges = el('g', { 'clip-path': `url(#${id})` }, w);
    this._ridges = el('g', {}, ridges);
    for (let y = V.y - 12; y < V.y + V.h + 12; y += 6) el('line', { class: 'ridge', x1: V.x, y1: y, x2: V.x + V.w, y2: y }, this._ridges);
    el('rect', { class: 'wshade', x: V.x, y: V.y, width: V.w, height: V.h, rx: 6 }, w);
    this._wOff = 0; this._wV = V;
    const step = (dir) => {
      this._wOff = (this._wOff + (dir === 'vol_up' ? -3 : 3) + 600) % 6;
      this._ridges.setAttribute('transform', `translate(0,${this._wOff})`);
      this._set(dir, 'down'); setTimeout(() => this._set(dir, 'up'), 60);
    };
    w.addEventListener('wheel', (e) => { e.preventDefault(); step(e.deltaY < 0 ? 'vol_up' : 'vol_down'); }, { passive: false });
    let y0 = null;
    w.addEventListener('pointerdown', (e) => { e.preventDefault(); y0 = e.clientY; try { w.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ } });
    w.addEventListener('pointermove', (e) => {
      if (y0 === null) return;
      const k = this._svg.getBoundingClientRect().width / (this._svg.viewBox.baseVal.width || 1);
      while (Math.abs(e.clientY - y0) >= 9 * k) { const up = e.clientY < y0; step(up ? 'vol_up' : 'vol_down'); y0 += (up ? -1 : 1) * 9 * k; }
    });
    const end = () => { y0 = null; };
    w.addEventListener('pointerup', end); w.addEventListener('pointercancel', end);
    w.addEventListener('keydown', (e) => { if (e.key === 'ArrowUp') { step('vol_up'); e.preventDefault(); } if (e.key === 'ArrowDown') { step('vol_down'); e.preventDefault(); } e.stopPropagation(); });
  }

  _visual(name, on) {
    const g = this._art.querySelector(`[data-b="${name}"]`);
    if (g) g.classList.toggle('on', on);
  }

  _set(name, phase) {
    const down = phase === 'down';
    if (down) { if (this._held.has(name)) return; this._held.add(name); }
    else { if (!this._held.has(name)) return; this._held.delete(name); }
    this._visual(name, down);
    const last = [...this._held].pop();
    if (last) this.setAttribute('pressed', last); else this.removeAttribute('pressed');
    this.dispatchEvent(new CustomEvent('deck-button', { bubbles: true, composed: true, detail: { button: name, phase } }));
  }

  _releaseAll() { for (const n of [...this._held]) this._set(n, 'up'); }

  _key(e, phase) {
    if (this.getAttribute('keyboard') === 'false') return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const name = KEYS[e.key];
    if (!name) return;
    const t = (e.composedPath && e.composedPath()[0]) || e.target;
    if (t && t.nodeType === 1) {
      const tag = t.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable) return;
      if (e.key === 'Enter' && (tag === 'BUTTON' || tag === 'A' || tag === 'SUMMARY')) return;
    }
    if (phase === 'down' && e.repeat) { e.preventDefault(); return; }
    if (name === 'up' || name === 'down' || name === 'left' || name === 'right') e.preventDefault();
    this._set(name, phase);
  }

  /** Programmatic tap: down, then up after `ms`. */
  press(button, ms = 120) {
    this._set(button, 'down');
    return new Promise((res) => setTimeout(() => { this._set(button, 'up'); res(); }, ms));
  }

  /**
   * Animate a Pocket from `fromRect` (viewport DOMRect, e.g. a drawer thumbnail) into the cradle.
   * Sets `docked`, resolves when the animation settles (immediately under reduced motion or no rect).
   */
  dock(fromRect) {
    const slot = this._slots.cradle;
    this.setAttribute('docked', '');
    const done = () => { this.dispatchEvent(new CustomEvent('deck-dock', { bubbles: true, composed: true, detail: { docked: true } })); };
    if (this._reduced || !fromRect || !slot.animate) { done(); return Promise.resolve(); }
    const r = slot.getBoundingClientRect();   // one read, outside any frame loop
    const dx = fromRect.left + fromRect.width / 2 - (r.left + r.width / 2);
    const dy = fromRect.top + fromRect.height / 2 - (r.top + r.height / 2);
    const s = Math.max(0.05, fromRect.width / (r.width || 1));
    const a = slot.animate([
      { transform: `translate(${dx}px,${dy}px) scale(${s})`, opacity: 0.85 },
      { transform: 'translate(0,0) scale(1)', opacity: 1 },
    ], { duration: 650, easing: 'cubic-bezier(.16,1,.3,1)' });
    return a.finished.then(done, done);
  }

  /** Remove the Pocket from the cradle (fades out). Resolves when `docked` is cleared. */
  undock() {
    const slot = this._slots.cradle;
    const finish = () => {
      this.removeAttribute('docked');
      this.dispatchEvent(new CustomEvent('deck-dock', { bubbles: true, composed: true, detail: { docked: false } }));
    };
    if (!this.hasAttribute('docked')) return Promise.resolve();
    if (this._reduced || !slot.animate) { finish(); return Promise.resolve(); }
    const a = slot.animate([
      { transform: 'translate(0,0) scale(1)', opacity: 1 },
      { transform: 'translate(10%,0) scale(.9)', opacity: 0 },
    ], { duration: 350, easing: 'ease-in' });
    return a.finished.then(finish, finish);
  }

  /** Progress ring around the cradle. 0 or less hides it; 1 turns it green and hides it after a beat. */
  flash(progress) {
    const p = Math.max(0, Math.min(1, +progress || 0));
    clearTimeout(this._ringTimer);
    if (!this._ring) return;
    if (p <= 0) { this._ringG.classList.remove('on'); this._ring.classList.remove('done'); this._ring.setAttribute('stroke-dasharray', '0 100'); return; }
    this._ringG.classList.add('on');
    this._ring.setAttribute('stroke-dasharray', `${p * 100} 100`);
    this._ring.classList.toggle('done', p >= 1);
    if (p >= 1) this._ringTimer = setTimeout(() => this.flash(0), 1600);
  }
}

if (!customElements.get('nebula-deck')) customElements.define('nebula-deck', NebulaDeckElement);
export { NebulaDeckElement as Deck };
