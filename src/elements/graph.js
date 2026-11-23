/**
 * elements/graph.js: <rabble-graph>, the Grimoire knowledge graph around the canonical entity body.
 *
 * Canvas2D, no Three.js. Owner decides colour (nearest palette pole) and sector, weight decides size, kind decides
 * shape; the layout is seeded, so the same data gives the same picture. It stops simulating and painting once it settles.
 * Replaces <rabble-floor> and the old Three.js graph (S358, frozen in RaBbLE-Chrysalis entity-renders/).
 *
 *   el.setData({ docs:[{id,name,owner,kind,weight?,seal?}], kinds:[{id}], seals:{}, memberUV?, edges:[[idA,idB]] });
 *
 * Methods: setData, owners, focusOwner, traceOwner, narrateRandom, ownerScreenPos, centerScreenPos, resetView, zoomIn, zoomOut
 * Attributes: zoom
 * Events (bubbling, composed): rabble-graph-ready, rabble-graph-select {doc, kind, seal, col}, rabble-graph-deselect
 */
import { resolvePalette, seeded, hexAlpha } from '../effects/_palette.js';
import { createEntityBody } from '../ui/entity-body.js';

const DEFAULT_UV = {
  self: [0.5, 0.5], grimoire: [0.5, 1], aether: [0.95, 0.9], nebula: [0.1, 0.95], sCoRE: [0.05, 0.05],
  os: [0.9, 0.1], pocket: [0.95, 0.4], world: [0.5, 0.1], collective: [0.15, 0.6],
};
const EXCLUSION = 180, BODY = 280;                     // world px kept clear around the entity; its drawn width
const REPULSION = 5000, SPRING = 0.028, REST = 140, GRAVITY = 0.001, COHESION = 0.0025, DAMPING = 0.84, MAX_V = 12;
const ZOOM = [0.25, 4], SETTLED = 0.1;
const clampTo = (v, [a, b]) => Math.max(a, Math.min(b, v));

class RaBbLEGraphElement extends HTMLElement {
  static get observedAttributes() { return ['zoom']; }

  connectedCallback() {
    if (this._cv) return;
    this.style.display = this.style.display || 'block';
    this.style.position = this.style.position || 'relative';
    this.style.overflow = 'hidden';
    this._cv = document.createElement('canvas');
    this._cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none';
    this._ctx = this._cv.getContext('2d');
    this._body = createEntityBody({ size: BODY, animate: true });
    this._body.el.style.cssText += ';position:absolute;pointer-events:none;transform-origin:0 0;left:0;top:0';
    this.append(this._cv, this._body.el);
    this._cam = { x: 0, y: 0, z: clampTo(parseFloat(this.getAttribute('zoom')) || 1, ZOOM) };
    this._nodes = []; this._edges = [];
    this._bind();
    this._ro = new ResizeObserver(() => this._resize());
    this._ro.observe(this);
    this._resize();
    if (this._data) this._build();
  }

  disconnectedCallback() {
    cancelAnimationFrame(this._raf); this._raf = 0;
    this._ro?.disconnect(); this._body?.destroy(); this._cv?.remove();
    this._cv = this._body = null;
  }

  attributeChangedCallback(_n, _o, v) { const z = parseFloat(v); if (this._cam && z) { this._cam.z = clampTo(z, ZOOM); this._wake(); } }

  // ---- public

  setData(data) { this._data = data || {}; if (this._cv) this._build(); }
  owners() { return [...new Set(this._nodes.map((n) => n.doc.owner))]; }
  focusOwner(k) { const c = this._centroid(k); if (!c) return false; Object.assign(this._cam, { x: c.x, y: c.y, z: 2.2 }); this._pulse(k); return true; }
  traceOwner(k) { const ns = this._of(k), n = ns.find((x) => String(x.doc.id).toLowerCase().includes(String(k).toLowerCase())) || ns[0]; if (!n) return null; this._select(n); this._pulse(k); return n.doc; }
  narrateRandom(k) { const ns = k ? this._of(k) : this._nodes, n = ns[Math.floor(Math.random() * ns.length)]; if (!n) return null; this._select(n); return n.doc; }
  ownerScreenPos(k) { const c = this._centroid(k); return c && this._toScreen(c.x, c.y); }
  centerScreenPos() { return this._cam ? this._toScreen(0, 0) : null; }
  resetView() { if (!this._cam) return; Object.assign(this._cam, { x: 0, y: 0, z: 1 }); this._deselect(); this._wake(); }
  zoomIn() { this._zoom(1.25); }
  zoomOut() { this._zoom(1 / 1.25); }

  // ---- data

  _build() {
    const d = this._data, docs = Array.isArray(d.docs) ? d.docs : [], uv = d.memberUV || DEFAULT_UV;
    const pal = this._pal = resolvePalette(this), rnd = seeded(356);
    const kinds = Array.isArray(d.kinds) ? d.kinds.map((k) => k.id) : [];
    const corners = [[pal.magenta, 0, 0], [pal.pink, 1, 0], [pal.cyan, 0, 1], [pal.violet, 1, 1]];
    const edges = Array.isArray(d.edges) ? d.edges : [], degree = {};
    for (const [a, b] of edges) { degree[a] = (degree[a] || 0) + 1; degree[b] = (degree[b] || 0) + 1; }
    const weight = (x) => x.weight ?? (degree[x.id] || 0) + 1;
    const top = Math.max(1, ...docs.map(weight));
    this._nodes = docs.map((doc) => {
      const [u, v] = uv[doc.owner] || [0.5, 0.5];
      const col = corners.map(([c, x, y]) => [c, (u - x) ** 2 + (v - y) ** 2]).sort((a, b) => a[1] - b[1])[0][0];
      const a = Math.atan2(v - 0.5, u - 0.5) + (rnd() - 0.5) * 0.9, R = EXCLUSION + 70 + rnd() * 160;
      return { doc, col, x: Math.cos(a) * R, y: -Math.sin(a) * R, vx: 0, vy: 0, r: 6 + 10 * Math.pow(Math.min(1, Math.max(0, weight(doc)) / top), 0.7), shape: Math.max(0, kinds.indexOf(doc.kind)) % 3 };
    });
    const by = new Map(this._nodes.map((n) => [n.doc.id, n]));
    this._edges = edges.map(([a, b]) => [by.get(a), by.get(b)]).filter(([a, b]) => a && b);
    this._hover = this._sel = this._drag = null;
    for (let i = Math.min(400, Math.floor(60000 / (docs.length + 1))); i > 0 && this._step(); i--);   // open settled
    this._wake();
    this._fire('ready');
  }
  _of(k) { return this._nodes.filter((n) => n.doc.owner === k); }
  _centroid(k) { const ns = this._of(k); return ns.length ? { x: ns.reduce((s, n) => s + n.x, 0) / ns.length, y: ns.reduce((s, n) => s + n.y, 0) / ns.length } : null; }
  _fire(type, detail) { this.dispatchEvent(new CustomEvent('rabble-graph-' + type, { bubbles: true, composed: true, detail })); }
  _select(n) {
    this._sel = n; this._wake();
    const kind = (Array.isArray(this._data.kinds) && this._data.kinds.find((k) => k.id === n.doc.kind)) || {};
    this._fire('select', { doc: n.doc, kind, seal: this._data.seals?.[n.doc.seal] || {}, col: n.col });
  }
  _deselect() { if (!this._sel) return; this._sel = null; this._wake(); this._fire('deselect', {}); }
  _pulse(k) { this._lit = k; this._wake(); clearTimeout(this._litT); this._litT = setTimeout(() => { this._lit = null; this._wake(); }, 520); }

  // ---- loop: runs while something moves, then stops

  _wake() { if (!this._raf && this._cv) this._raf = requestAnimationFrame(() => this._frame()); }
  _frame() {
    this._raf = 0;
    if (!this._cv) return;
    const moving = this._step();
    this._paint();
    if (moving || this._drag) this._wake();
  }
  _step() {
    const ns = this._nodes;
    for (let i = 0; i < ns.length; i++) for (let j = i + 1; j < ns.length; j++) {
      const a = ns[i], b = ns[j], dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy + 1, d = Math.sqrt(d2);
      const f = REPULSION / d2 / d - (a.doc.owner === b.doc.owner ? COHESION : 0);
      a.vx += dx * f; a.vy += dy * f; b.vx -= dx * f; b.vy -= dy * f;
    }
    for (const [a, b] of this._edges) {
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) + 0.01, f = SPRING * (d - REST) / d;
      a.vx += dx * f; a.vy += dy * f; b.vx -= dx * f; b.vy -= dy * f;
    }
    let peak = 0;
    for (const n of ns) {
      if (n === this._drag) { n.vx = n.vy = 0; continue; }
      n.vx = clampTo((n.vx - n.x * GRAVITY) * DAMPING, [-MAX_V, MAX_V]); n.vy = clampTo((n.vy - n.y * GRAVITY) * DAMPING, [-MAX_V, MAX_V]);
      const ox = n.x, oy = n.y;
      n.x += n.vx; n.y += n.vy;
      const dc = Math.hypot(n.x, n.y) || 0.01;
      if (dc < EXCLUSION) { n.x *= EXCLUSION / dc; n.y *= EXCLUSION / dc; }
      peak = Math.max(peak, Math.abs(n.x - ox), Math.abs(n.y - oy));
    }
    return peak > SETTLED;
  }

  // ---- paint

  _resize() {
    this._w = this.clientWidth || 1; this._h = this.clientHeight || 1;
    const dpr = this._dpr = Math.min(window.devicePixelRatio || 1, 2);
    this._cv.width = Math.round(this._w * dpr); this._cv.height = Math.round(this._h * dpr);
    this._paint();
    this._wake();
  }
  _toScreen(x, y) { const c = this._cam; return { sx: (x - c.x) * c.z + this._w / 2, sy: (y - c.y) * c.z + this._h / 2 }; }
  _toWorld(sx, sy) { const c = this._cam; return { x: (sx - this._w / 2) / c.z + c.x, y: (sy - this._h / 2) / c.z + c.y }; }
  _paint() {
    const g = this._ctx, c = this._cam, pal = this._pal || (this._pal = resolvePalette(this)), k = c.z * this._dpr;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this._cv.width, this._cv.height);
    g.setTransform(k, 0, 0, k, (this._w / 2 - c.x * c.z) * this._dpr, (this._h / 2 - c.y * c.z) * this._dpr);
    const focus = this._hover || this._sel;
    for (const [a, b] of this._edges) {
      const on = focus && (a === focus || b === focus);
      g.strokeStyle = on ? focus.col : pal.border; g.lineWidth = (on ? 1.5 : 1) / c.z;
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
    }
    for (const n of this._nodes) {
      const on = n === focus || n.doc.owner === this._lit;
      if (on) { g.fillStyle = hexAlpha(n.col, 0.28); g.beginPath(); g.arc(n.x, n.y, n.r * 2, 0, Math.PI * 2); g.fill(); }   // glow only on the active node
      g.fillStyle = n.col; g.beginPath();
      if (n.shape === 0) g.arc(n.x, n.y, n.r, 0, Math.PI * 2);
      else if (n.shape === 1) g.rect(n.x - n.r * 0.8, n.y - n.r * 0.8, n.r * 1.6, n.r * 1.6);
      else { g.moveTo(n.x, n.y - n.r); g.lineTo(n.x + n.r, n.y); g.lineTo(n.x, n.y + n.r); g.lineTo(n.x - n.r, n.y); g.closePath(); }
      g.fill();
    }
    g.textAlign = 'center'; g.textBaseline = 'top'; g.font = `${11 / c.z}px "Share Tech Mono", ui-monospace, monospace`;
    for (const n of this._nodes) { g.fillStyle = n === focus ? pal.text : pal.muted; g.fillText(n.doc.name || n.doc.id, n.x, n.y + n.r + 6 / c.z); }
    if (this._body) { const p = this._toScreen(0, 0); this._body.el.style.transform = `translate(${p.sx}px,${p.sy}px) scale(${c.z}) translate(-50%,-50%)`; }
  }

  // ---- pointer

  _zoom(f) { if (!this._cam) return; this._cam.z = clampTo(this._cam.z * f, ZOOM); this._wake(); }
  _at(e) {
    const r = this._cv.getBoundingClientRect(), p = this._toWorld(e.clientX - r.left, e.clientY - r.top);
    let hit = null, best = Infinity;
    for (const n of this._nodes) { const d = Math.hypot(n.x - p.x, n.y - p.y); if (d < n.r * 2 && d < best) { best = d; hit = n; } }
    return { p, hit };
  }
  _bind() {
    const cv = this._cv;
    let pan = null, moved = 0;
    cv.addEventListener('pointerdown', (e) => {
      cv.setPointerCapture(e.pointerId); moved = 0;
      const { hit } = this._at(e);
      if (hit) this._drag = hit; else pan = { x: e.clientX, y: e.clientY, cx: this._cam.x, cy: this._cam.y };
      this._wake();
    });
    cv.addEventListener('pointermove', (e) => {
      moved += Math.abs(e.movementX) + Math.abs(e.movementY);
      const { p, hit } = this._at(e);
      if (this._drag) { this._drag.x = p.x; this._drag.y = p.y; }
      else if (pan) { this._cam.x = pan.cx - (e.clientX - pan.x) / this._cam.z; this._cam.y = pan.cy - (e.clientY - pan.y) / this._cam.z; }
      else if (hit === this._hover) return;
      else { this._hover = hit; cv.style.cursor = hit ? 'grab' : ''; }
      this._wake();
    });
    const up = (e) => {
      const was = this._drag; this._drag = null; pan = null;
      if (e.type === 'pointerup' && moved < 5) { if (was) this._select(was); else this._deselect(); }
      this._wake();
    };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    cv.addEventListener('pointerleave', () => { if (this._hover) { this._hover = null; this._wake(); } });
    cv.addEventListener('wheel', (e) => { e.preventDefault(); this._zoom(e.deltaY < 0 ? 1.12 : 0.89); }, { passive: false });
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('rabble-graph')) customElements.define('rabble-graph', RaBbLEGraphElement);
