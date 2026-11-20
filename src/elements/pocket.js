/**
 * elements/pocket.js — <nebula-pocket> custom element
 *
 * A round Pocket device (bezel, side-button tabs) around a 466x466 logical
 * screen. The screen mounts the NeBuLA entity through the backend registry.
 * Display only: the host drives it with setState(); the Deck sends the same
 * state object to the real Pocket.
 *
 * Usage:
 *   <nebula-pocket profile="pocket_web" imu="dock" board="1.75C"></nebula-pocket>
 *   pocket.setState({ pose: 'state.listening', look: { x: 0.2, y: 0 } });
 *   const img = pocket.snapshot();                 // ImageData 466x466
 *   const { diff, score } = pocket.compare(other); // per-pixel abs diff, score = mean (0..255)
 *
 * Attributes:
 *   profile  registry profile (default 'pocket_web')
 *   imu      'dock' (default: fixed pose, zero roll, no sway) | 'live' (reserved)
 *   board    '1.75C' (default) | '1.75B' (bezel only)
 *
 * The element is sized by its host (width; it keeps a square aspect).
 * Colors come from Aether tokens only.
 */

import * as backends from '../backends/index.js';
import { createAlive } from '../backends/alive-backend.js';

// ---- layout table: every size in the module lives here (logical units, 600 box)
export const POCKET_LAYOUT = {
  box: 600,                 // viewBox edge
  screen: 466,              // logical screen edge
  body: 540,                // body diameter
  bezelRing: 18,            // inner bezel ring inset from the body edge
  tabs: [                   // side-button tabs on the rim: angle in degrees (0 = right, clockwise), length, thickness
    { id: 'top-right',    angle: -38, len: 34, thick: 56 },
    { id: 'left',         angle: 180, len: 30, thick: 64 },
    { id: 'bottom-right', angle: 38,  len: 34, thick: 56 },
  ],
  boards: { '1.75C': { notch: false }, '1.75B': { notch: true } },
};

const STYLE = `
:host{display:block;position:relative;width:100%;aspect-ratio:1/1;contain:layout paint}
.wrap{position:absolute;inset:0}
svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible;display:block}
.b-fill{fill:url(#pk-body)}
.b-out{fill:none;stroke:var(--rabble-border);stroke-width:3}
.b-out2{fill:none;stroke:var(--rabble-violet);stroke-opacity:.45;stroke-width:2}
.b-ring{fill:none;stroke:var(--rabble-void);stroke-width:10;stroke-opacity:.85}
.b-ring2{fill:none;stroke:var(--rabble-cyan);stroke-opacity:.22;stroke-width:1.5}
.tab{fill:url(#pk-tab);stroke:var(--rabble-border);stroke-width:2}
.tab-hi{fill:none;stroke:var(--rabble-pink);stroke-opacity:.35;stroke-width:1.5}
.notch{fill:var(--rabble-bg);stroke:var(--rabble-border);stroke-width:2}
.glow{filter:drop-shadow(0 0 10px color-mix(in srgb,var(--rabble-violet) 35%,transparent))}
:host([quality=low]) .glow{filter:none}
.screen{position:absolute;left:50%;top:50%;border-radius:50%;overflow:hidden;background:var(--rabble-bg);
  transform:translate(-50%,-50%);width:calc(100% * var(--pk-screen) / var(--pk-box));aspect-ratio:1/1;
  box-shadow:0 0 0 2px var(--rabble-border),inset 0 0 24px color-mix(in srgb,var(--rabble-void) 80%,transparent)}
.screen>*{pointer-events:none}
`;

const SVGNS = 'http://www.w3.org/2000/svg';

/**
 * The one place the entity renderer is chosen. Swapping to the unified web
 * backend is a one-line change here. Uses `createUnified(host, {profile})` when
 * src/backends exposes it (W2-5), otherwise mounts the existing alive backend.
 * @returns {{api: object, name: string}}
 */
function mountEntity(host, profile) {
  if (typeof backends.createUnified === 'function') {
    return { api: backends.createUnified(host, { profile }), name: 'unified' };
  }
  // snapshot() reads the GL canvas back after the frame has presented, so the GL context needs
  // preserveDrawingBuffer. Set it for contexts created during this synchronous mount only.
  const proto = HTMLCanvasElement.prototype, orig = proto.getContext;
  proto.getContext = function (type, attrs) {
    if (typeof type === 'string' && type.indexOf('webgl') === 0 && host.contains(this)) attrs = Object.assign({}, attrs, { preserveDrawingBuffer: true });
    return orig.call(this, type, attrs);
  };
  let api;
  try {
    api = createAlive(host, {
      autoboot: true, autonomous: false, interactive: false, trackWindow: false,
      holdToListen: false, skippable: false, renderer: 'webgl',
    });
  } finally { proto.getContext = orig; }
  return { api, name: 'alive' };
}

const STATES = ['idle', 'listening', 'speaking', 'thinking'];
const MOODS = ['ponder', 'process', 'insight', 'curious'];
const EMOTIONS = ['calm', 'joy', 'sad', 'angry'];
const leaf = (s) => String(s || '').split('.').pop();

class NebulaPocketElement extends HTMLElement {
  static get observedAttributes() { return ['profile', 'imu', 'board']; }

  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._entity = null;
    this._state = null;
    this._visible = true;
  }

  get profile() { return this.getAttribute('profile') || 'pocket_web'; }
  set profile(v) { this.setAttribute('profile', v); }
  get imu() { return this.getAttribute('imu') || 'dock'; }
  set imu(v) { this.setAttribute('imu', v); }
  get board() { return this.getAttribute('board') || '1.75C'; }
  set board(v) { this.setAttribute('board', v); }
  /** Name of the backend mounted on the screen ('alive' | 'unified'), null before connect. */
  get backendName() { return this._entity ? this._entity.name : null; }

  connectedCallback() {
    if (!this._built) this._build();
    // mount once the host has a size (inside a Deck the cradle is sized after layout); keep the renderer in step on resize
    this._ro = new ResizeObserver((es) => {
      const w = es[es.length - 1].contentRect.width;
      if (!w) return;
      if (!this._entity) this._mount();
      else if (this._entity.api.resize) this._entity.api.resize();
    });
    this._ro.observe(this);
    this._io = new IntersectionObserver((es) => {
      const vis = es[es.length - 1].isIntersecting && !document.hidden;
      this._setVisible(vis);
    });
    this._io.observe(this);
    this._onVis = () => this._setVisible(!document.hidden && this._visibleIO !== false);
    document.addEventListener('visibilitychange', this._onVis);
  }

  disconnectedCallback() {
    if (this._io) this._io.disconnect();
    if (this._ro) this._ro.disconnect();
    document.removeEventListener('visibilitychange', this._onVis);
    this._unmount();
  }

  attributeChangedCallback(name, _old, val) {
    if (!this._built) return;
    if (name === 'board') this._drawBody();
    if (name === 'profile' && this.isConnected && this._entity) { this._unmount(); this._mount(); }
    if (name === 'imu') this._applyImu();
    void val;
  }

  _setVisible(v) {
    this._visibleIO = v;
    if (!this._entity || this._visible === v) return;
    this._visible = v;
    const a = this._entity.api;
    if (v && a.resume) a.resume(); else if (!v && a.pause) a.pause();
  }

  _build() {
    this._built = true;
    const L = POCKET_LAYOUT;
    const root = this.shadowRoot;
    root.innerHTML = `<style>${STYLE}</style><div class="wrap" part="wrap" style="--pk-screen:${L.screen};--pk-box:${L.box}">
      <svg viewBox="0 0 ${L.box} ${L.box}" aria-hidden="true">
        <defs>
          <radialGradient id="pk-body" cx="38%" cy="30%" r="80%">
            <stop offset="0" style="stop-color:var(--rabble-elevation-3)"/>
            <stop offset=".55" style="stop-color:var(--rabble-raised)"/>
            <stop offset="1" style="stop-color:var(--rabble-surface)"/>
          </radialGradient>
          <linearGradient id="pk-tab" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" style="stop-color:var(--rabble-elevation-3)"/>
            <stop offset="1" style="stop-color:var(--rabble-surface)"/>
          </linearGradient>
        </defs>
        <g class="glow" data-r="body"></g>
      </svg>
      <div class="screen" data-r="screen" role="img" aria-label="Pocket screen"></div>
    </div>`;
    this._body = root.querySelector('[data-r=body]');
    this._screen = root.querySelector('[data-r=screen]');
    this._drawBody();
  }

  _drawBody() {
    const L = POCKET_LAYOUT, c = L.box / 2, R = L.body / 2;
    const el = (tag, attrs) => { const n = document.createElementNS(SVGNS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };
    const g = this._body; g.textContent = '';
    // side-button tabs sit behind the body so they read as protruding from the rim
    for (const t of L.tabs) {
      const grp = el('g', { transform: `rotate(${t.angle} ${c} ${c})` });
      const x = c + R - 6, y = c - t.thick / 2;
      grp.appendChild(el('rect', { class: 'tab', x, y, width: t.len + 6, height: t.thick, rx: 10 }));
      grp.appendChild(el('rect', { class: 'tab-hi', x: x + 6, y: y + 6, width: t.len - 6, height: t.thick - 12, rx: 6 }));
      g.appendChild(grp);
    }
    g.appendChild(el('circle', { class: 'b-fill', cx: c, cy: c, r: R }));
    g.appendChild(el('circle', { class: 'b-out', cx: c, cy: c, r: R - 1 }));
    g.appendChild(el('circle', { class: 'b-out2', cx: c, cy: c, r: R - 9 }));
    g.appendChild(el('circle', { class: 'b-ring', cx: c, cy: c, r: L.screen / 2 + 12 }));
    g.appendChild(el('circle', { class: 'b-ring2', cx: c, cy: c, r: L.screen / 2 + 20 }));
    if (L.boards[this.board] && L.boards[this.board].notch) {
      g.appendChild(el('rect', { class: 'notch', x: c - 16, y: c + R - 30, width: 32, height: 12, rx: 6 }));
    }
  }

  _mount() {
    if (this._entity) return;
    try {
      this._entity = mountEntity(this._screen, this.profile);
    } catch (err) {
      console.warn('[nebula-pocket] entity mount failed:', err && err.message);
      this._entity = null;
      return;
    }
    this._applyImu();
    if (this._state) this.setState(this._state);
    this.dispatchEvent(new CustomEvent('pocket-ready', { bubbles: true, composed: true, detail: { backend: this._entity.name } }));
  }

  _unmount() {
    if (this._entity && this._entity.api.dispose) this._entity.api.dispose();
    this._entity = null;
  }

  // D1: docked = fixed pose, zero roll, no sway. The alive backend has no IMU sway, nothing to turn off;
  // a backend that does exposes setImu('dock'|'live').
  _applyImu() {
    const a = this._entity && this._entity.api;
    if (a && typeof a.setImu === 'function') a.setImu(this.imu);
  }

  /**
   * Drive the entity. Same object the Deck sends to the real Pocket:
   * {pose, mode, swap, turn, look:{x,y}, audio:[levels], t}. Names accept the registry form
   * ('state.listening') or the bare leaf ('listening'). Unknown fields are ignored.
   */
  setState(state) {
    this._state = Object.assign({}, this._state, state || {});
    const a = this._entity && this._entity.api;
    if (!a || !state) return;
    if (typeof a.setEntityState === 'function' && this._entity.name === 'unified') { a.setEntityState(state); return; }
    const name = leaf(state.pose || state.mode);
    if (STATES.includes(name)) a.setState(name);
    else if (MOODS.includes(name)) a.setMood(name);
    else if (name === 'idle') a.setMood('idle');
    else if (EMOTIONS.includes(name)) a.setEmotion(name);
    if (state.look && a.attend) {
      const r = this._screen.getBoundingClientRect();
      a.attend(r.left + r.width * (0.5 + (state.look.x || 0) * 0.5), r.top + r.height * (0.5 + (state.look.y || 0) * 0.5), 1.2);
    }
    if (state.swap && a.pulse) a.pulse('ring');
  }

  /** @returns {ImageData} the screen as 466x466 pixels (canvases composited, scaled to the logical size). */
  snapshot() {
    const N = POCKET_LAYOUT.screen;
    const out = document.createElement('canvas'); out.width = N; out.height = N;
    const ctx = out.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = getComputedStyle(this).getPropertyValue('--rabble-bg').trim() || '#000';
    ctx.fillRect(0, 0, N, N);
    for (const cv of this._screen.querySelectorAll('canvas')) {
      if (cv.style.display === 'none' || !cv.width || !cv.height) continue;
      try { ctx.drawImage(cv, 0, 0, N, N); } catch (_) { /* tainted or lost context: skip */ }
    }
    return ctx.getImageData(0, 0, N, N);
  }

  /**
   * Per-pixel absolute difference against another ImageData (same size).
   * @returns {{diff: ImageData, score: number}} score = mean abs channel diff, 0..255 (RGB only)
   */
  compare(other) {
    const mine = this.snapshot();
    if (!other || other.width !== mine.width || other.height !== mine.height) throw new Error('compare: ImageData must be ' + mine.width + 'x' + mine.height);
    const diff = new ImageData(mine.width, mine.height);
    const a = mine.data, b = other.data, d = diff.data;
    let sum = 0;
    for (let i = 0; i < a.length; i += 4) {
      const r = Math.abs(a[i] - b[i]), g = Math.abs(a[i + 1] - b[i + 1]), bl = Math.abs(a[i + 2] - b[i + 2]);
      d[i] = r; d[i + 1] = g; d[i + 2] = bl; d[i + 3] = 255;
      sum += r + g + bl;
    }
    return { diff, score: sum / (mine.width * mine.height * 3) };
  }
}

if (!customElements.get('nebula-pocket')) customElements.define('nebula-pocket', NebulaPocketElement);
export { NebulaPocketElement as Pocket };
