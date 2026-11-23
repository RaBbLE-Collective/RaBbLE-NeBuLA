/**
 * elements/orbit-glass.js: the Orbit (Settings / Applets dial) drawn on the Pocket's 466 glass, Canvas2D.
 *
 * A mirror of the device Orbit (RaBbLE-Pocket firmware: rabble_orbit_logic.h view, nebula_lite orbit.c draw,
 * rabble_orbit_logic.c orbit_step springs). The host sends the Orbit's VIEW as data (`@orbit_view`, the shape is in
 * RaBbLE-Grimoire/log/plans/Pocket-Flasher/Pocket-Flasher-Plan.md); this class animates slide, dial, fan, fades and
 * the arc end with the device's springs and draws the frame. Colours are numbers from the view (the device palette);
 * only the few the view does not carry (track, chip pill, muted text) come from Aether tokens.
 *
 * Display only. No layout reads: tokens are handed in by the host, draw() touches nothing but the 2D context.
 *
 * View fields used: page, from_left, slide (target px 0..466), dial (target rad), fan, items_k, arc_v, arc_opa,
 * accent, track_r, value_mode, text_page, bars, lock, chip, chip_right, title, value, hint, big, unit, clock, dots,
 * chosen, items[{ang, glyph, font, opa, ring, disc_r, disc_rgb, glyph_rgb, text, label}].
 * Firmware 0.1.4 also sends: ring_rgb, rim_lit, title_rgb, value_rgb, hint_rgb, face_ring_r/w/a/b. Older views lack them (defaults: text, accent, muted).
 * Optional: label_full, label_r.
 */

export const ORBIT = {
  W: 466, C: 233,
  slideOmega: 18, slideBackOmega: 10, dialOmega: 25,   // orbit_step: SLIDE_OMEGA, SLIDE_BACK_OMEGA, DIAL_OMEGA
  fanFrom: 0.6, fanS: 0.2, fadeS: 0.15, snapS: 0.9, snapBackS: 0.6,
  ringR: 186, labelR: 140, arcW: 10, arcA1: 2.0943951, orbFromR: 175, orbSettleOut: 22,
  titleY: 205, valueY: 240, barsY: 268, hintY: 284, bigTitleY: 166, bigY: 228,
  pomoTitleY: 168, pomoClockY: 222, pomoDotsY: 262, chipY: 324, chipPad: 28, chipH: 26,
  textMaxW: 190, hintMaxW: 250, weight: 400,
};

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const toward = (x, t, step) => (x < t ? Math.min(x + step, t) : Math.max(x - step, t));
const FONT_PX = [20, 14, 16, 32];   // OF_SYMBOL, OF_LABEL, OF_KEY, OF_KEY_BIG
const GLYPHS = ['NONE', 'TEXT', 'VOLUME', 'EYE', 'WIFI', 'POWER', 'REFRESH', 'TRASH', 'OK', 'SETTINGS', 'BACKSPACE', 'AUDIO', 'CRESCENT', 'BRACKET', 'PLAY', 'PAUSE'];

/** Critically damped spring, exact for any dt (orbit_step spring()). Returns [x, v]. */
function spring(x, v, target, omega, dt, epsX, epsV) {
  const e = x - target, k = Math.exp(-omega * dt), c = v + omega * e;
  x = target + (e + c * dt) * k; v = (v - omega * c * dt) * k;
  if (Math.abs(x - target) < epsX && Math.abs(v) < epsV) { x = target; v = 0; }
  return [x, v];
}

const rgbCss = (n, a = 1) => `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${clamp(a, 0, 1)})`;

export class OrbitGlass {
  constructor() {
    this.view = null;
    this.s = { slide: 0, slideV: 0, dial: 0, dialV: 0, arcV: 0, arcVV: 0, itemsK: 0, arcOpa: 0, pageFan: 1, snap: 0, wasOpen: false, closing: false, fan: 0, flick: 0 };
    this.page = null; this.fromLeft = false; this._started = false;
    this.intent = null;   // true: target fully in; false: target out; null: follow view.slide (legacy)
    this.text = true;   // false: skip text and glyphs (geometry-only parity)
  }

  /**
   * The newest view (null: close). opts.snap: jump to rest at once (a page joining an Orbit already open).
   * opts.open true|false: the slide TARGET is intent (in / out), whatever view.slide says; view.slide is then only the first frame
   * (with snap). No opts.open: view.slide is the target (slide > 0 means open).
   */
  setView(view, opts) {
    const s = this.s;
    const open = opts && typeof opts.open === 'boolean' ? opts.open : null;
    if (!view) {   // close: keep the last view so the slide-out still draws; step() drops it at rest
      this.intent = false;
      if (s.slide <= 0) { this.view = null; this._started = false; }
      return;
    }
    this.intent = open;
    const v = this.view = view;
    this.fromLeft = !!v.from_left;
    if (this.page !== null && v.page !== this.page) { s.pageFan = ORBIT.fanFrom; s.dial = this._dialT(); s.dialV = 0; }   // a new page: the fan opens from 0.6, the dial is already there
    this.page = v.page;
    if (!this._started || (opts && opts.snap)) {
      this._started = true;
      s.dial = this._dialT(); s.arcV = v.arc_v || 0; s.itemsK = v.items_k == null ? 1 : v.items_k; s.arcOpa = v.arc_opa || 0;
      if (opts && opts.snap) {
        s.slide = this.intent === true ? clamp(v.slide == null ? ORBIT.W : v.slide, 0, ORBIT.W) : this._slideT();
        s.wasOpen = this._slideT() >= ORBIT.W; s.snap = s.slide >= ORBIT.W ? 1 : s.wasOpen && this.intent === true ? 0 : 1;
        s.pageFan = 1; s.slideV = s.dialV = 0;
      }
    }
  }

  _slideT() {
    const v = this.view;
    if (!v || this.intent === false) return 0;
    if (this.intent === true) return ORBIT.W;
    return clamp(v.slide == null ? ORBIT.W : v.slide, 0, ORBIT.W);
  }
  _dialT() { const v = this.view; return v && v.dial ? v.dial : 0; }

  /** True while something still moves (the host keeps its frame loop on). */
  get active() {
    const s = this.s;
    if (!this.view) return s.slide > 0;
    const v = this.view;
    return s.slide !== this._slideT() || s.dial !== this._dialT() || s.pageFan < 1 || (s.wasOpen && s.snap < 1 && this._slideT() >= ORBIT.W) || s.slideV !== 0 || s.dialV !== 0
      || s.arcV !== (v.arc_v || 0) || s.itemsK !== (v.items_k == null ? 1 : v.items_k) || s.arcOpa !== (v.arc_opa || 0);
  }

  /** The face's yield: px (logical) the entity stage and the glass rows move aside, signed (negative: left). */
  yieldPx() { return -(this.fromLeft ? -1 : 1) * Math.min(this.s.slide, ORBIT.W); }

  /** The Orbit is drawn at all. */
  get shown() { return this.s.slide > 0; }

  state() {
    const s = this.s, v = this.view;
    return { open: !!v && this._slideT() >= ORBIT.W, shown: s.slide > 0, slide: s.slide, dial: s.dial, fan: s.fan, snap: s.snap, closing: s.closing, from_left: this.fromLeft,
      page: v ? v.page : null, chosen: v ? v.chosen : null, items: v && v.items ? v.items.length : 0, view: v };
  }

  /** Move every spring and fade dt seconds towards the view (orbit_step). */
  step(dt) {
    const s = this.s, v = this.view, O = ORBIT;
    dt = clamp(dt, 0, 0.1);
    const slideT = this._slideT();
    const om = s.wasOpen && slideT < O.W ? O.slideBackOmega : O.slideOmega;
    [s.slide, s.slideV] = spring(s.slide, s.slideV, slideT, om, dt, 0.25, 2);
    if (slideT >= O.W) { s.snap = toward(s.snap, 1, dt / O.snapS); s.wasOpen = true; }
    else if (s.wasOpen) s.snap = toward(s.snap, 0, dt / O.snapBackS);
    if (s.slide <= 0) {
      s.snap = 0; s.wasOpen = false;
      if (slideT <= 0 && this.intent === false) { this.view = null; this._started = false; }   // closed for good
    }
    s.closing = s.wasOpen && slideT < O.W;
    [s.dial, s.dialV] = spring(s.dial, s.dialV, this._dialT(), O.dialOmega, dt, 0.0005, 0.005);
    const itemsT = v && v.items_k != null ? v.items_k : 1, arcT = v ? (v.arc_opa || 0) : 0;
    s.itemsK = toward(s.itemsK, itemsT, dt / O.fadeS);
    const unseen = s.arcOpa <= 0;
    s.arcOpa = toward(s.arcOpa, arcT, 255 * dt / O.fadeS);
    if (unseen) { s.arcV = v ? v.arc_v || 0 : 0; s.arcVV = 0; } else [s.arcV, s.arcVV] = spring(s.arcV, s.arcVV, v ? v.arc_v || 0 : 0, O.dialOmega, dt, 0.0005, 0.005);
    s.pageFan = toward(s.pageFan, 1, dt * (1 - O.fanFrom) / O.fanS);
    s.fan = clamp(s.slide / O.W, 0, 1) * s.pageFan;
    return this.active;
  }

  /**
   * Draw one frame in 466 logical px. tok: {text, muted, border, raised, cyan, magenta, font}.
   * Everything the device draws under the colour ring; the host draws the ring after.
   */
  draw(g, tok) {
    const v = this.view, s = this.s, O = ORBIT;
    if (!v || s.slide <= 0) return;
    const kin = clamp((clamp(s.slide, 0, O.W) / O.W - 0.6) * 2.5, 0, 1);
    const x0 = (this.fromLeft ? -1 : 1) * (O.W - clamp(s.slide, 0, O.W));
    const C = O.C, accent = v.accent == null ? 0xffffff : v.accent, font = tok.font || 'sans-serif';
    g.save(); g.translate(x0, 0);
    g.lineCap = 'round'; g.lineJoin = 'round';
    const ring = (cx, cy, r, w, col, a, a0 = 0, a1 = TAU, cap = 'butt') => {
      if (a <= 0 || r <= 0) return;
      g.lineCap = cap; g.lineWidth = w; g.strokeStyle = col; g.globalAlpha = clamp(a, 0, 1);
      g.beginPath(); g.arc(cx, cy, r, a0 - Math.PI / 2, a1 - Math.PI / 2); g.stroke(); g.globalAlpha = 1;
    };
    const disc = (cx, cy, r, col, a, stroke, sw, sa) => {
      if (a > 0) { g.globalAlpha = clamp(a, 0, 1); g.fillStyle = col; g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.fill(); }
      if (stroke && sw > 0) { g.globalAlpha = clamp(sa == null ? a : sa, 0, 1); g.lineWidth = sw; g.strokeStyle = stroke; g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.stroke(); }
      g.globalAlpha = 1;
    };
    const nItems = v.items ? v.items.length : 0;

    // 1. the track (the peek), lit while the rim is held
    if (v.track_r > 0) {
      ring(C, C, v.track_r, 1.5, tok.border, 1);
      const lit = Number(v.rim_lit) || 0;
      if (lit > 0) ring(C, C, v.track_r, 3, rgbCss(v.ring_rgb != null ? v.ring_rgb : accent), 200 / 255 * clamp(lit, 0, 1) * kin);
    }
    // 2. the value arc, its filled part and the knob
    const arcA = (s.arcOpa / 255) * kin;
    if (s.arcOpa > 0 && kin > 0) {
      const a0 = -O.arcA1, a1 = O.arcA1, val = clamp(s.arcV, a0, a1);
      ring(C, C, O.ringR, O.arcW, tok.border, arcA, a0, a1, 'round');
      if (val - a0 > 0.002) ring(C, C, O.ringR, O.arcW, rgbCss(accent), arcA, a0, val, 'round');
      disc(C + O.ringR * Math.sin(val), C - O.ringR * Math.cos(val), O.arcW, rgbCss(accent), arcA, tok.text, 2, arcA);
    }

    // 2c. the orbs: while the Orbit settles in, one orb per item travels round the rim onto its item (the mesh gathering is not mirrored)
    const sn = s.snap, tint = this.fromLeft ? tok.cyan : tok.magenta, dir = this.fromLeft ? -1 : 1;
    const orbT = (i) => { const d = nItems > 1 ? 0.25 * i / (nItems - 1) : 0; return clamp((sn - d) / 0.75, 0, 1); };
    const aAll = 1 - clamp((sn - 0.9) * 10, 0, 1);
    const itemPos = (it) => { const ang = ((it.ang || 0) + s.dial) * s.fan; return [C + O.ringR * Math.sin(ang), C - O.ringR * Math.cos(ang), ang]; };
    if (!s.closing && sn > 0 && sn < 1 && nItems) {
      for (let i = 0; i < nItems; i++) {
        const it = v.items[i], t = orbT(i), [ix, iy] = itemPos(it);
        const a0 = dir * Math.PI / 2 + ((i % 5) - 2) * 0.35, d0 = 140;
        let e = clamp((t - 0.1) / 0.55, 0, 1); e = 1 - (1 - e) ** 3;
        let da = Math.atan2(ix - C, -(iy - C)) - a0; da -= TAU * Math.floor(da / TAU + 0.5);
        const ri = Math.hypot(ix - C, iy - C), rr = d0 + (ri - d0) * e + O.orbSettleOut * Math.sin(Math.PI * e), aa = a0 + da * e;
        const ox = C + rr * Math.sin(aa), oy = C - rr * Math.cos(aa);
        const full = it.disc_r > 0 ? it.disc_r : 12, pop = smooth(t / 0.1), sw = smooth((t - 0.35) / 0.35), land = clamp((t - 0.62) / 0.3, 0, 1);
        const r = (3.5 * pop + sw * (full - 3.5)) * (1 + 0.3 * Math.sin(Math.PI * land) * (1 - land));
        const a = pop * aAll * (1 - smooth((t - 0.85) / 0.15));
        if (a < 0.002) continue;
        if (land > 0 && land < 1) ring(ox, oy, full + 2 + 18 * land, 2.5 * (1 - land) + 0.5, tint, 220 / 255 * (1 - land) * aAll);
        disc(ox, oy, r + 7, rgbCss(0xf8faff), 0.28 * a);
        disc(ox, oy, r, rgbCss(0xf8faff), a, tint, 2, a);
      }
    }

    // 3. the items: disc, chosen ring, glyph, label
    const k = clamp(s.itemsK, 0, 1) * kin;
    const spread = nItems >= 2 ? Math.abs(v.items[1].ang - v.items[0].ang) : 0;
    const labelFull = v.label_full != null ? v.label_full : (nItems >= 2 ? 1.15 * spread : 0), labelR = v.label_r || O.labelR;
    for (let i = 0; i < nItems; i++) {
      const it = v.items[i];
      let ia = it.ang || 0;
      if (s.fan < 1 && nItems >= 8) { const q = (ia + s.dial) / TAU; ia -= TAU * Math.floor(q + 0.5); }   // spread the short way while fanning
      const ang = (ia + s.dial) * s.fan, sa = Math.sin(ang), ca = Math.cos(ang);
      const x = C + O.ringR * sa, y = C - O.ringR * ca;
      const opa = ((it.opa == null ? 255 : it.opa) / 255) * k * (sn >= 1 ? 1 : smooth((orbT(i) - 0.62) / 0.3));
      if (opa < 0.002) continue;
      if (x < -60 || x > O.W + 60 || y < -60 || y > O.W + 60) continue;
      if (it.disc_r > 0) disc(x, y, it.disc_r, rgbCss(it.disc_rgb || 0), opa);
      if (it.ring && it.disc_r > 0) ring(x, y, it.disc_r + 4, 2, rgbCss(v.ring_rgb != null ? v.ring_rgb : accent), opa * 200 / 255);
      if (this.text && it.glyph && it.glyph !== 'NONE') this._glyph(g, tok, font, it, x, y, opa);
      if (this.text && it.label && labelFull > 0) {
        const d = Math.abs(ang - TAU * Math.floor(ang / TAU + 0.5));
        const lopa = opa * clamp(3 - 2 * d / labelFull, 0, 1) * (it.ring ? 1 : 200 / 255);
        if (lopa >= 0.002) this._text(g, font, it.label, C + labelR * sa, C - labelR * ca, 14, it.ring ? tok.text : tok.muted, lopa);
      }
    }

    // 3b. the back chip's pill
    const chipText = v.chip ? v.chip : '';
    if (chipText && kin > 0) this._chip(g, tok, font, v, kin);

    // 4. centre texts
    if (this.text) this._centre(g, tok, font, v, accent, kin);
    g.restore();
  }

  _text(g, font, s, x, y, px, col, a, align = 'center') {
    if (!s || a <= 0) return 0;
    g.font = `${ORBIT.weight} ${px}px ${font}`; g.textAlign = align; g.textBaseline = 'middle';
    g.globalAlpha = clamp(a, 0, 1); g.fillStyle = col; g.fillText(s, x, y); g.globalAlpha = 1;
  }

  _fit(g, font, s, px, maxW) {
    g.font = `${ORBIT.weight} ${px}px ${font}`;
    if (!s || g.measureText(s).width <= maxW) return s || '';
    let n = s.length;
    while (n > 0 && g.measureText(s.slice(0, n) + '...').width > maxW) n--;
    return s.slice(0, n) + '...';
  }

  _centre(g, tok, font, v, accent, kin) {
    const O = ORBIT, C = O.C, a = kin;
    const tcol = v.title_rgb != null ? rgbCss(v.title_rgb) : tok.text, vcol = v.value_rgb != null ? rgbCss(v.value_rgb) : rgbCss(accent), hcol = v.hint_rgb != null ? rgbCss(v.hint_rgb) : tok.muted;
    if (v.value_mode) {
      this._text(g, font, this._fit(g, font, v.title, 20, O.textMaxW), C, O.bigTitleY, 20, tcol, a);
      this._big(g, font, v.big || '', v.unit || '', vcol, a);
    } else if (v.clock) {
      this._text(g, font, this._fit(g, font, v.title, 20, O.textMaxW), C, O.pomoTitleY, 20, tcol, a);
      this._text(g, font, v.clock, C, O.pomoClockY, 48, vcol, a);
      this._dots(g, v.dots || 0, C, O.pomoDotsY, vcol, a);
    } else {
      this._text(g, font, this._fit(g, font, v.title, 20, O.textMaxW), C, O.titleY, 20, tcol, a);
      this._text(g, font, this._fit(g, font, v.value, 16, O.textMaxW), C, O.valueY, 16, vcol, a);
    }
    if (v.bars != null && v.bars !== 255) this._bars(g, tok, v.bars, v.lock, rgbCss(accent), a);
    this._text(g, font, this._fit(g, font, v.hint, 14, v.value_mode ? O.hintMaxW : O.textMaxW), C, O.hintY, 14, hcol, a);
  }

  _big(g, font, digits, unit, col, a) {
    const O = ORBIT, C = O.C;
    g.font = `500 48px ${font}`; const dw = g.measureText(digits).width;
    g.font = `500 20px ${font}`; const uw = unit ? g.measureText(unit).width + 4 : 0;
    const left = C - (dw + uw) / 2;
    this._text(g, font, digits, left, O.bigY, 48, col, a, 'left');
    if (unit) this._text(g, font, unit, left + dw + 4, O.bigY + 12, 20, col, a, 'left');
  }

  _dots(g, n, cx, cy, col, a) {
    g.globalAlpha = clamp(a, 0, 1);
    for (let i = 0; i < 4; i++) {
      const x = cx - 32 + i * 18 + 5, y = cy;
      g.beginPath(); g.arc(x, y, i < n ? 5 : 4.2, 0, TAU);
      if (i < n) { g.fillStyle = col; g.fill(); } else { g.lineWidth = 1.6; g.strokeStyle = col; g.stroke(); }
    }
    g.globalAlpha = 1;
  }

  _bars(g, tok, n, lock, col, a) {
    const O = ORBIT, bx = (lock ? O.C - 12 : O.C) - 14.5, by = O.barsY - 9;
    g.globalAlpha = clamp(a, 0, 1);
    for (let i = 0; i < 4; i++) {
      const h = 6 + 4 * i; g.fillStyle = i < n ? col : tok.border;
      g.beginPath(); g.roundRect(bx + i * 8, by + 18 - h, 5, h, 1); g.fill();
    }
    if (lock) {
      const lx = O.C + 26 - 7, ly = O.barsY - 9;
      g.fillStyle = tok.text; g.fillRect(lx, ly + 8, 14, 10);
      g.lineWidth = 2.4; g.strokeStyle = tok.text; g.beginPath(); g.arc(lx + 7, ly + 8, 4.6, Math.PI, TAU); g.stroke();
    }
    g.globalAlpha = 1;
  }

  _chip(g, tok, font, v, kin) {
    const O = ORBIT, C = O.C;
    g.font = `500 16px ${font}`;
    const tw = g.measureText(v.chip).width, arrow = 10, gap = 6, w = tw + arrow + gap, left = C - w / 2;
    const pw = w + O.chipPad;
    g.globalAlpha = kin; g.fillStyle = tok.raised;
    g.beginPath(); g.roundRect(C - pw / 2, O.chipY - O.chipH / 2, pw, O.chipH, O.chipH / 2); g.fill();
    g.globalAlpha = 1;
    if (!this.text) return;
    g.strokeStyle = tok.cyan; g.lineWidth = 2; g.globalAlpha = kin;
    g.beginPath();
    if (v.chip_right) { const ax = left + w - arrow; g.moveTo(ax, O.chipY - 5); g.lineTo(ax + 6, O.chipY); g.lineTo(ax, O.chipY + 5); }
    else { g.moveTo(left + 6, O.chipY - 5); g.lineTo(left, O.chipY); g.lineTo(left + 6, O.chipY + 5); }
    g.stroke(); g.globalAlpha = 1;
    this._text(g, font, v.chip, v.chip_right ? left : left + arrow + gap, O.chipY, 16, tok.cyan, kin, 'left');
  }

  /** An item's glyph at (x, y): text in the item's font, or a hand-drawn symbol (the device uses LVGL symbols). */
  _glyph(g, tok, font, it, x, y, opa) {
    const col = rgbCss(it.glyph_rgb == null ? 0xffffff : it.glyph_rgb), px = FONT_PX[it.font] || 20;
    const name = typeof it.glyph === 'number' ? GLYPHS[it.glyph] : String(it.glyph || '').replace(/^OG_/, '');
    if (name === 'TEXT') { this._text(g, font, it.text, x, y, px, col, opa); return; }
    const u = px / 20;   // symbols are drawn in a 20 box, scaled with the font
    g.save(); g.translate(x, y); g.scale(u, u); g.globalAlpha = clamp(opa, 0, 1);
    g.strokeStyle = g.fillStyle = col; g.lineWidth = 2; g.lineCap = 'round'; g.lineJoin = 'round';
    const P = (f) => { g.beginPath(); f(); };
    switch (name) {
      case 'VOLUME': P(() => { g.moveTo(-8, -3); g.lineTo(-4, -3); g.lineTo(1, -7); g.lineTo(1, 7); g.lineTo(-4, 3); g.lineTo(-8, 3); g.closePath(); g.fill(); });
        P(() => g.arc(1, 0, 5, -0.9, 0.9)); g.stroke(); P(() => g.arc(1, 0, 9, -0.9, 0.9)); g.stroke(); break;
      case 'EYE': P(() => { g.moveTo(-9, 0); g.quadraticCurveTo(0, -10, 9, 0); g.quadraticCurveTo(0, 10, -9, 0); }); g.stroke(); P(() => g.arc(0, 0, 3, 0, TAU)); g.fill(); break;
      case 'WIFI': for (const r of [4, 8, 12]) { P(() => g.arc(0, 6, r, Math.PI * 1.25, Math.PI * 1.75)); g.stroke(); } P(() => g.arc(0, 6, 1.6, 0, TAU)); g.fill(); break;
      case 'POWER': P(() => g.arc(0, 1, 7, -Math.PI * 0.35, Math.PI * 1.35 + Math.PI)); g.stroke(); P(() => { g.moveTo(0, -9); g.lineTo(0, 0); }); g.stroke(); break;
      case 'REFRESH': P(() => g.arc(0, 0, 7, 0.4, TAU - 0.5)); g.stroke(); P(() => { g.moveTo(7, -6); g.lineTo(7, 0); g.lineTo(2, -1); }); g.stroke(); break;
      case 'TRASH': P(() => { g.moveTo(-6, -4); g.lineTo(-5, 8); g.lineTo(5, 8); g.lineTo(6, -4); }); g.stroke(); P(() => { g.moveTo(-8, -5); g.lineTo(8, -5); g.moveTo(-3, -5); g.lineTo(-3, -8); g.lineTo(3, -8); g.lineTo(3, -5); }); g.stroke(); break;
      case 'OK': P(() => { g.moveTo(-8, 0); g.lineTo(-2, 6); g.lineTo(9, -7); }); g.lineWidth = 2.6; g.stroke(); break;
      case 'SETTINGS': for (let i = 0; i < 8; i++) { const a = i * TAU / 8; P(() => { g.moveTo(7 * Math.cos(a), 7 * Math.sin(a)); g.lineTo(10 * Math.cos(a), 10 * Math.sin(a)); }); g.lineWidth = 3; g.stroke(); }
        g.lineWidth = 2; P(() => g.arc(0, 0, 6.5, 0, TAU)); g.stroke(); P(() => g.arc(0, 0, 2.6, 0, TAU)); g.stroke(); break;
      case 'BACKSPACE': P(() => { g.moveTo(-9, 0); g.lineTo(-4, -7); g.lineTo(9, -7); g.lineTo(9, 7); g.lineTo(-4, 7); g.closePath(); }); g.stroke(); P(() => { g.moveTo(-1, -3); g.lineTo(5, 3); g.moveTo(5, -3); g.lineTo(-1, 3); }); g.stroke(); break;
      case 'AUDIO': P(() => { g.moveTo(-3, 7); g.lineTo(-3, -6); g.lineTo(6, -8); g.lineTo(6, 4); }); g.stroke();
        for (const [ox, oy] of [[-5, 7], [4, 4]]) { P(() => g.ellipse(ox, oy, 3, 2.4, 0, 0, TAU)); g.fill(); } break;
      case 'CRESCENT': {   // the outer disc less an offset disc, as two arcs
        const R = 9, r = 7.5, cx = 4.5, cy = -2.5, d = Math.hypot(cx, cy), phi = Math.atan2(cy, cx), al = Math.acos((R * R + d * d - r * r) / (2 * R * d));
        const p1 = phi - al, p2 = phi + al, a1 = Math.atan2(R * Math.sin(p1) - cy, R * Math.cos(p1) - cx), a2 = Math.atan2(R * Math.sin(p2) - cy, R * Math.cos(p2) - cx);
        P(() => { g.arc(0, 0, R, p2, p1 + TAU); g.arc(cx, cy, r, a1, a2, true); g.closePath(); g.fill(); }); break; }
      case 'BRACKET': P(() => { g.moveTo(-6, -3); g.lineTo(-6, 3); g.lineTo(6, 3); g.lineTo(6, -3); }); g.stroke(); break;
      case 'PLAY': P(() => { g.moveTo(-5, -8); g.lineTo(7, 0); g.lineTo(-5, 8); g.closePath(); g.fill(); }); break;
      case 'PAUSE': g.fillRect(-6, -8, 4.5, 16); g.fillRect(1.5, -8, 4.5, 16); break;
      default: break;
    }
    g.restore();
  }
}
