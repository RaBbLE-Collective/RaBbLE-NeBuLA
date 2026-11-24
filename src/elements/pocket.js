/**
 * elements/pocket.js: <nebula-pocket> custom element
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
 *   imu      'dock' (default: fixed pose, zero roll, no sway, head-on) | 'live' (IMU sway and setElevation)
 *   board    '1.75C' (default) | '1.75B' (bezel only)
 *
 * Orbit on the glass (display only; the Orbit logic lives in the Pocket firmware):
 *   pocket.setOrbit(view, {open:true|false, snap})  animates from INTENT: open:true slides fully in whatever view.slide says (the
 *     view's slide is only the first frame with snap); open:false (or setOrbit(null)) slides out even if a later view still
 *     reports slide>0; no option: view.slide>0 means open (old behaviour).
 *   pocket.orbitState()
 *
 * Events (bubbling, composed), the raw touches the real panel sees, for the page to forward (>orbit=touch:down|move|up:X:Y):
 *   'pocket-touch'  detail {phase:'down'|'move'|'up', x, y}  integers in the 466x466 panel pixel space, clamped 0..465,
 *                   one active pointer (pointer capture; mouse drag and touch both work)
 *   'pocket-button' detail {button:'power'|'talk'}  a tap on a glass badge while no Orbit shows
 * The mock stays passive for logic: it fires the events and the page decides.
 *
 * The element is sized by its host (width; it keeps a square aspect).
 * Colors come from Aether tokens only.
 */

import * as backends from '../backends/index.js';
import { OrbitGlass } from './orbit-glass.js';

// ---- layout table: every size in the module lives here (logical units, 600 box)
export const POCKET_LAYOUT = {
  box: 600,                 // viewBox edge
  screen: 466,              // logical screen edge
  body: 540,                // body diameter
  bezelRing: 18,            // inner bezel ring inset from the body edge
  tabs: [                   // the two side buttons on the right rim: angle in degrees (0 = right, clockwise), length, thickness
    { id: 'top-right',    angle: -22, len: 14, thick: 34 },
    { id: 'bottom-right', angle: 22,  len: 14, thick: 34 },
  ],
  usb: { angle: 180, depth: 14, width: 34 },   // the charger (USB-C) slot in the left rim, facing the Deck's cradle plug
  glass: { clockY: 70, modeY: 114, statusY: 424, ringR: 214, ringW: 3.4, badgeR: 17, badgeAt: [[173.4, -114.9], [173.4, 114.9]] },   // the glass UI rows, logical px (firmware rabble_entity.c CLOCK_Y, MODE_Y, STATUS_Y)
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
.usb{fill:var(--rabble-void);stroke:var(--rabble-border);stroke-width:2}
.usb-in{fill:var(--rabble-bg)}
.glow{filter:drop-shadow(0 0 10px color-mix(in srgb,var(--rabble-violet) 35%,transparent))}
:host([quality=low]) .glow{filter:none}
.screen{position:absolute;left:50%;top:50%;border-radius:50%;overflow:hidden;background:var(--rabble-bg);
  transform:translate(-50%,-50%);width:calc(100% * var(--pk-screen) / var(--pk-box));aspect-ratio:1/1;
  box-shadow:0 0 0 2px var(--rabble-border),inset 0 0 24px color-mix(in srgb,var(--rabble-void) 80%,transparent)}
.screen{touch-action:none;user-select:none;-webkit-user-select:none}
.screen>*{pointer-events:none}
.glass{position:absolute;inset:0;width:100%;height:100%}
.eslide{position:absolute;inset:0;will-change:transform}
`;

const SVGNS = 'http://www.w3.org/2000/svg';

/** The one place the entity renderer is chosen: the unified web backend (it keeps the GL drawing buffer for snapshot()). */
function mountEntity(host, profile, imu) {
  return { api: backends.createUnified(host, { profile, imu }), name: 'unified' };
}

class NebulaPocketElement extends HTMLElement {
  static get observedAttributes() { return ['profile', 'imu', 'board']; }

  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._entity = null;
    this._state = null;
    this._visible = true;
    this._glass = { capture: false, notes: 0, wifi: 'off', link: 'off', batt: null, saved: false };
    this._orbit = new OrbitGlass();
    this._tok = null;
    this._raf = 0;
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
    this._ptr = null;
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
    this._bindTouch();
  }

  // pointer -> 466 panel px (head-on, no roll), events out; one active pointer
  _panelXY(e) {
    const N = POCKET_LAYOUT.screen, r = this._screen.getBoundingClientRect();
    const f = (v, o, w) => Math.max(0, Math.min(N - 1, Math.floor((v - o) / (w || 1) * N)));
    return [f(e.clientX, r.left, r.width), f(e.clientY, r.top, r.height)];
  }

  _bindTouch() {
    const sc = this._screen, fire = (type, detail) => this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));
    const badgeAt = (x, y) => {
      const G = POCKET_LAYOUT.glass, C = POCKET_LAYOUT.screen / 2;
      for (let i = 0; i < G.badgeAt.length; i++) { const dx = x - (C + G.badgeAt[i][0]), dy = y - (C + G.badgeAt[i][1]); if (dx * dx + dy * dy <= (G.badgeR + 6) ** 2) return i; }
      return -1;
    };
    sc.addEventListener('pointerdown', (e) => {
      if (this._ptr !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
      this._ptr = e.pointerId;
      try { sc.setPointerCapture(e.pointerId); } catch (_) { /* synthetic pointer */ }
      const [x, y] = this._panelXY(e);
      this._badgeDown = this._orbit.shown ? -1 : badgeAt(x, y);
      fire('pocket-touch', { phase: 'down', x, y });
      e.preventDefault();
    });
    sc.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this._ptr) return;
      const [x, y] = this._panelXY(e);
      fire('pocket-touch', { phase: 'move', x, y });
    });
    const end = (e) => {
      if (e.pointerId !== this._ptr) return;
      this._ptr = null;
      const [x, y] = this._panelXY(e);
      fire('pocket-touch', { phase: 'up', x, y });
      if (e.type === 'pointerup' && this._badgeDown >= 0 && !this._orbit.shown && badgeAt(x, y) === this._badgeDown) fire('pocket-button', { button: this._badgeDown ? 'talk' : 'power' });
      this._badgeDown = -1;
    };
    sc.addEventListener('pointerup', end);
    sc.addEventListener('pointercancel', end);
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
    const u = L.usb;   // the charger slot: a dark recess cut into the rim, no protrusion
    const ug = el('g', { transform: `rotate(${u.angle} ${c} ${c})` });
    ug.appendChild(el('rect', { class: 'usb', x: c + R - u.depth - 3, y: c - u.width / 2, width: u.depth, height: u.width, rx: 6 }));
    ug.appendChild(el('rect', { class: 'usb-in', x: c + R - u.depth + 1, y: c - 5, width: u.depth - 8, height: 10, rx: 5 }));
    g.appendChild(ug);
  }

  _mount() {
    if (this._entity) return;
    try {
      if (!this._eslide) { this._eslide = document.createElement('div'); this._eslide.className = 'eslide'; this._screen.appendChild(this._eslide); }
      this._entity = mountEntity(this._eslide, this.profile, this.imu);
    } catch (err) {
      console.warn('[nebula-pocket] entity mount failed:', err && err.message);
      this._entity = null;
      return;
    }
    this._mountGlass();
    this._applyImu();
    if (this._state) this.setState(this._state);
    this.dispatchEvent(new CustomEvent('pocket-ready', { bubbles: true, composed: true, detail: { backend: this._entity.name } }));
  }

  _unmount() {
    clearInterval(this._glassTimer); this._glassTimer = 0;
    cancelAnimationFrame(this._raf); this._raf = 0;
    if (this._entity && this._entity.api.dispose) this._entity.api.dispose();
    this._entity = null;
  }

  // D1: docked = fixed pose, zero roll, no sway, head-on (the profile fixes the elevation); 'live' unlocks sway and elevation.
  _applyImu() {
    const a = this._entity && this._entity.api;
    if (a && typeof a.setImu === 'function') a.setImu(this.imu);
  }

  // ---- the glass: the clock, mode icon and status row the real Pocket draws over the entity (firmware rabble_entity.c build()).
  // One 466x466 canvas above the entity canvas, so snapshot() and Parity include it. Display only; the host feeds it with setGlass().
  _mountGlass() {
    const N = POCKET_LAYOUT.screen;
    if (!this._glassCv) {
      const cv = document.createElement('canvas'); cv.className = 'glass'; this._dpr = Math.min(window.devicePixelRatio || 1, 2); cv.width = Math.round(N * this._dpr); cv.height = Math.round(N * this._dpr); cv.setAttribute('aria-hidden', 'true');
      this._glassCv = cv;
    }
    this._screen.appendChild(this._glassCv);   // always last: above whatever the entity mounted
    this._drawGlass(true);
    clearInterval(this._glassTimer);
    this._glassTimer = setInterval(() => { if (this._visible) this._drawGlass(true); }, 1000);
  }

  /** The glass inputs: {capture, notes, wifi: 'on'|'off'|'bad', link: 'on'|'off'|'bad', batt: 87 (percent; a string such as '87%' is shown as given) | null, charging (green with a bolt; red under 15 %), saved, rows (false: no clock, mode or status row, for a still picture)}. */
  setGlass(o) { Object.assign(this._glass, o || {}); if (this._glassCv) this._drawGlass(); }

  _drawGlass(refresh) {
    const cv = this._glassCv, G = POCKET_LAYOUT.glass, N = POCKET_LAYOUT.screen, g = cv.getContext('2d');
    if (refresh || !this._tok) {   // style reads only on the 1 s timer, never in the Orbit's frame loop
      const cs = getComputedStyle(this);
      this._tok = { get: (n, d) => cs.getPropertyValue('--rabble-' + n).trim() || d };
      const t = {}; for (const n of ['magenta', 'text', 'cyan', 'violet', 'green', 'red', 'muted', 'void', 'border', 'raised']) t[n] = this._tok.get(n, '');
      t.font = cs.getPropertyValue('--rabble-font-ui').trim() || 'sans-serif'; t.bg = cs.getPropertyValue('--rabble-bg').trim() || '#000';
      this._tokv = t;
    }
    const tok = (n, d) => this._tokv[n] || d;
    const magenta = tok('magenta', '#f0a'), text = tok('text', '#fff'), cyan = tok('cyan', '#0ff'), violet = tok('violet', '#a6f'), green = tok('green', '#3f6'), red = tok('red', '#f44'), muted = tok('muted', '#889');
    const font = this._tokv.font, S = this._glass, C = N / 2, O = this._orbit;
    g.setTransform(this._dpr, 0, 0, this._dpr, 0, 0);
    g.clearRect(0, 0, N, N);
    // the rows that ride with the face (clock, mode icon, status) go aside with it while an Orbit shows; the Orbit, then the ring, over them
    const yx = O.shown ? O.yieldPx() : 0;
    g.save(); g.translate(yx, 0);
    if (S.rows !== false && (!O.shown || Math.abs(yx) < N)) this._glassRows(g, tok, font, S, C, N, G, magenta, text, cyan, violet, green, red, muted);
    g.restore();
    if (O.shown) O.draw(g, this._tokv);
    this._glassRing(g, tok, G, C, cyan, violet, magenta, muted);
  }

  _glassRing(g, tok, G, C, cyan, violet, magenta, muted) {
    // the ring: a cyan to magenta rim around the glass (the device's ring, tint and drain arc at rest)
    // the ring (compose.c): cyan on the left to magenta on the right by cos(angle), a 3.4 px core with a soft falloff; the gadget's signal tints it
    // (ring_signal in rabble_entity.c: error red 0.8, capture violet 0.7, translate green 0.7) and dims it while sCoRE or Wi-Fi is out of reach (0.45)
    const view = this._orbit.view, vr = this._orbit.shown && view && view.face_ring_r ? view : null;
    const rr = vr ? vr.face_ring_r : G.ringR, rw = vr ? vr.face_ring_w : G.ringW;
    const hex = (n) => `rgb(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255})`;
    const ca = vr ? hex(vr.face_ring_a) : cyan, cb = vr ? hex(vr.face_ring_b) : magenta;
    const S = this._glass, tintC = S.error ? tok('red', '#f44') : S.capture ? violet : S.translate ? tok('green', '#3f6') : null, tintK = S.error ? 80 : tintC ? 70 : 0;
    const mixc = (c) => tintC ? `color-mix(in srgb, ${tintC} ${tintK}%, ${c})` : c;
    const dim = S.wifi !== 'on' || S.link === 'bad' ? 0.45 : 0;
    const grad = g.createLinearGradient(C - rr, 0, C + rr, 0); grad.addColorStop(0, mixc(ca)); grad.addColorStop(0.5, mixc(`color-mix(in srgb, ${ca} 50%, ${cb})`)); grad.addColorStop(1, mixc(cb));
    g.strokeStyle = grad; g.lineCap = 'butt';
    for (const [w, a] of [[rw + 11, 0.06], [rw + 5, 0.16], [rw, 0.95]]) { g.globalAlpha = a * (1 - dim); g.lineWidth = w; g.beginPath(); g.arc(C, C, rr, 0, Math.PI * 2); g.stroke(); }
    g.globalAlpha = 1;
    if (this._orbit.shown) return;   // no button badges while an Orbit is in (the scene, which draws them, is covered)
    // the two button badges on the right rim: power (live, cyan) and music (idle, grey)
    G.badgeAt.forEach(([dx, dy], i) => {
      const bx = C + dx, by = C + dy, r = G.badgeR;
      g.fillStyle = tok('void', '#000'); g.strokeStyle = i ? muted : cyan; g.lineWidth = 2; g.beginPath(); g.arc(bx, by, r, 0, Math.PI * 2); g.fill(); g.stroke();
      g.lineCap = 'round'; g.lineWidth = 2.2;
      if (!i) { g.beginPath(); g.arc(bx, by + 1, 6.5, -Math.PI * 0.35, Math.PI * 1.35 + Math.PI); g.stroke(); g.beginPath(); g.moveTo(bx, by - 8); g.lineTo(bx, by); g.stroke(); }
      else { g.beginPath(); g.moveTo(bx - 3, by + 6); g.lineTo(bx - 3, by - 6); g.lineTo(bx + 6, by - 8); g.lineTo(bx + 6, by + 4); g.stroke(); g.fillStyle = muted; for (const ox of [-5, 4]) { g.beginPath(); g.ellipse(bx + ox, by + (ox < 0 ? 6 : 4), 3, 2.4, 0, 0, Math.PI * 2); g.fill(); } }
    });
  }

  _glassRows(g, tok, font, S, C, N, G, magenta, text, cyan, violet, green, red, muted) {
    g.textBaseline = 'middle'; g.textAlign = 'left';
    // clock: h:mm in the text colour, am/pm tucked after it in cyan (the device's 12 h lowercase)
    const d = this._state && this._state.clock != null ? new Date(this._state.clock) : new Date();
    const h = d.getHours() % 12 || 12, time = `${h}:${String(d.getMinutes()).padStart(2, '0')}`, ampm = d.getHours() < 12 ? 'am' : 'pm';
    g.font = `600 48px ${font}`; const tw = g.measureText(time).width;
    g.font = `600 20px ${font}`; const aw = g.measureText(ampm).width + 4;
    const left = C - (tw + aw) / 2;
    g.font = `600 48px ${font}`; g.fillStyle = text; g.fillText(time, left, G.clockY);
    g.font = `600 20px ${font}`; g.fillStyle = cyan; g.fillText(ampm, left + tw + 6, G.clockY + 11);
    // mode icon under the clock: a speech bubble for Converse, a record mark (and the notes kept) for Capture, a tick once saved
    const my = G.modeY; g.lineWidth = 2.4; g.lineCap = 'round'; g.lineJoin = 'round';
    if (S.saved) { g.strokeStyle = green; g.beginPath(); g.moveTo(C - 9, my); g.lineTo(C - 2, my + 7); g.lineTo(C + 10, my - 8); g.stroke(); }
    else if (S.capture) {
      g.strokeStyle = violet; g.fillStyle = violet; g.beginPath(); g.arc(C, my, 12, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.arc(C, my, 5.5, 0, Math.PI * 2); g.fill();
      if (S.notes) { g.font = `600 16px ${font}`; g.fillText(String(S.notes), C + 26, my); }
    } else {
      g.strokeStyle = cyan; g.beginPath(); g.roundRect(C - 13, my - 11, 26, 19, 6); g.moveTo(C - 4, my + 8); g.lineTo(C - 8, my + 14); g.lineTo(C + 2, my + 8); g.stroke();
    }
    // status row: Wi-Fi, sCoRE, battery
    const col = (v, on) => (v === 'on' ? on : v === 'bad' ? red : muted);
    g.font = `600 16px ${font}`;
    const items = [{ k: 'wifi', w: 17, c: col(S.wifi, cyan) }, { k: 'text', s: 'sCoRE', w: g.measureText('sCoRE').width, c: col(S.link, magenta) }];
    // battery as the device draws it: a bolt while charging (the whole item green), red under 15 %, else text; a string is shown as given
    if (S.batt !== undefined && S.batt !== null && S.batt !== '' && S.batt !== false) {
      const pct = typeof S.batt === 'number' ? `${Math.round(S.batt)}%` : String(S.batt), bolt = !!S.charging, w = g.measureText(pct).width + (bolt ? 14 : 0);
      items.push({ k: 'batt', s: pct, bolt, w, c: S.charging ? green : typeof S.batt === 'number' && S.batt < 15 ? red : text });
    }
    const total = items.reduce((a, it, i) => a + it.w + (i ? 12 : 0), 0);
    let x = C - total / 2; const y = G.statusY;
    for (const it of items) {
      g.strokeStyle = g.fillStyle = it.c;
      if (it.k === 'wifi') {   // three arcs and a dot
        for (let r = 4.5; r <= 13.5; r += 4.5) { g.beginPath(); g.arc(x + 8.5, y + 6, r, Math.PI * 1.25, Math.PI * 1.75); g.stroke(); }
        g.beginPath(); g.arc(x + 8.5, y + 6, 1.5, 0, Math.PI * 2); g.fill();
      } else if (it.k === 'batt') {
        let tx = x;
        if (it.bolt) { g.beginPath(); g.moveTo(x + 8, y - 8); g.lineTo(x + 2, y + 1); g.lineTo(x + 6, y + 1); g.lineTo(x + 4, y + 9); g.lineTo(x + 11, y - 1); g.lineTo(x + 7, y - 1); g.closePath(); g.fill(); tx = x + 14; }
        g.fillText(it.s, tx, y);
      } else g.fillText(it.s, x, y);
      x += it.w + 12;
    }
  }

  /**
   * Drive the entity. Same object the Deck sends to the real Pocket:
   * {pose, mode, swap, turn, look:{x,y}, audio:[levels], t}. Names accept the registry form
   * ('state.listening') or the bare leaf ('listening'). Unknown fields are ignored.
   */
  setState(state) {
    this._state = Object.assign({}, this._state, state || {});
    if (state && state.clock !== undefined && this._glassCv) this._drawGlass();
    const a = this._entity && this._entity.api;
    if (!a || !state) return;
    a.setEntityState(state);
  }

  /**
   * The Orbit (Settings / Applets dial) on the glass. Pass the device's `@orbit_view` object, or null to close it.
   * The Orbit slides in with the device's springs and the face and glass rows move aside; call again for every
   * `@orbit` / `>orbit=view` reply. opts.snap: show it at rest at once (joining an Orbit that is already open).
   * opts.open true|false: animate from intent, not from the snapshot: true slides fully in whatever view.slide says (it is only
   * the first frame with snap), false slides out even if a later view still reports slide>0. setOrbit(null) = open:false.
   * Without opts.open view.slide>0 means open (old callers).
   * Display only. See orbit-glass.js for the view fields.
   */
  setOrbit(view, opts) {
    this._orbit.setView(view, opts);
    if (opts && opts.snap) this._orbit.step(0);
    this._orbitKick();
  }

  /** @returns {{open, shown, slide, dial, fan, snap, closing, from_left, page, chosen, items, view}} the mirrored Orbit now. */
  orbitState() { return this._orbit.state(); }

  /** Geometry-only Orbit drawing for Parity against the host scenes (text and glyphs skipped). */
  set orbitText(v) { this._orbit.text = !!v; if (this._glassCv) this._drawGlass(); }

  _orbitKick() {
    if (this._raf || !this._glassCv) return;
    let last = performance.now();
    const frame = (now) => {
      this._raf = 0;
      const dt = (now - last) / 1000; last = now;
      const more = this._orbit.step(dt);
      this._applyYield();
      this._drawGlass();
      if (more && this._visible && this.isConnected) this._raf = requestAnimationFrame(frame);
    };
    this._raf = requestAnimationFrame(frame);
  }

  // the face goes aside as the Orbit comes in (a percentage of the screen's own width: no layout read)
  _applyYield() {
    const el = this._eslide; if (!el) return;
    const O = this._orbit, px = O.shown ? O.yieldPx() : 0;
    el.style.transform = px ? `translateX(${(px / POCKET_LAYOUT.screen * 100).toFixed(3)}%)` : '';
    el.style.visibility = Math.abs(px) >= POCKET_LAYOUT.screen ? 'hidden' : '';
  }

  /** Camera elevation in degrees; only takes effect with imu="live" (docked is head-on, ruling 27). */
  setElevation(deg) { if (this._entity) this._entity.api.setElevation(deg); }
  /** IMU input for imu="live": {roll (rad), swayX, swayY (fu)}; ignored while docked. */
  setImu(o) { if (this._entity) this._entity.api.setImu(o); }
  /** Live mesh nodes of one side in CSS px of the screen (for Orbit-style transitions). */
  meshSide(side) { return this._entity ? this._entity.api.meshSide(side) : null; }

  /** @returns {ImageData} the screen as 466x466 pixels (canvases composited, scaled to the logical size). */
  snapshot() {
    const N = POCKET_LAYOUT.screen;
    const out = document.createElement('canvas'); out.width = N; out.height = N;
    const ctx = out.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = getComputedStyle(this).getPropertyValue('--rabble-bg').trim() || '#000';   // snapshot is on demand, not a frame loop
    ctx.fillRect(0, 0, N, N);
    const yx = this._orbit.shown ? this._orbit.yieldPx() : 0;
    for (const cv of this._screen.querySelectorAll('canvas')) {
      if (cv.style.display === 'none' || !cv.width || !cv.height) continue;
      const slid = cv.closest('.eslide') ? yx : 0;
      if (Math.abs(slid) >= N) continue;
      try { ctx.drawImage(cv, slid, 0, N, N); } catch (_) { /* tainted or lost context: skip */ }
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
