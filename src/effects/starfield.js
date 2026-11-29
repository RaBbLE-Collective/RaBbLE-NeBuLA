/**
 * effects/starfield.js: nebula.effects.starfield
 *
 * The Collective sky. Fixed seeded stars above the outrun horizon, cyan and magenta poles
 * (violet minor), and six organ anchor stars on the entity diagonal with their names.
 * `activity` (0..1, default 0.4) sets how many field stars are live and how bright the
 * anchors burn; feed it commit or session counts. The cursor only brightens the nearest anchor.
 *
 * Usage:
 *   const sf = NeBuLA.effects.starfield(targetEl, { count: 180, activity: 0.6 });
 *   sf.start();
 *   sf.setParams({ activity: 0.9 });
 *   sf.stop();
 *
 * @param {HTMLElement} target  Element to append the canvas into.
 * @param {object}      opts
 * @param {number}      [opts.count=180]     Field star count. Mobile auto-caps at 100.
 * @param {number}      [opts.drift=1.0]     Drift speed multiplier.
 * @param {number}      [opts.activity=0.4]  0..1: live star share and anchor brightness.
 * @param {string[]}    [opts.anchors]       Organ names for the anchor stars.
 * @param {object}      [opts.palette]       Override palette; keys: magenta/cyan/violet/muted/border.
 * @returns {{ start(), stop(), setParams(opts) }}
 */

import { resolvePalette as _resolvePalette, hexSolid as _hexSolid, hexAlpha as _hexAlpha, seeded } from './_palette.js';
import { HORIZON, ORGANS, anchorLayout, monoFont } from './_sky.js';

export function starfield(target, opts) {
  opts = opts || {};

  let params = {
    count:    opts.count    != null ? opts.count    : 180,
    drift:    opts.drift    != null ? opts.drift    : 1.0,
    activity: opts.activity != null ? opts.activity : 0.4,
    anchors:  opts.anchors  || ORGANS,
    palette:  opts.palette  || null,
  };

  let canvas = null, ctx = null;
  let w = 0, h = 0, dpr = 1;
  let stars = [], anchors = [];
  let pal   = {};
  let rafId = null;
  let running = false;
  let pointerX = 0.5, pointerY = 0.5, pointerSeen = false;
  let _onPointer = null, _onResize = null;
  let font = '10px monospace';

  function _buildCanvas() {
    canvas = document.createElement('canvas');
    // width/height:100% is load-bearing: a canvas is a replaced element, so inset:0 alone does
    // NOT stretch it; it would display at its dpr-scaled attribute size.
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;';
    // Only force a positioning context when the host has none.
    if (getComputedStyle(target).position === 'static') target.style.position = 'relative';
    target.appendChild(canvas);
    ctx = canvas.getContext('2d');
  }

  function _resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 1.25);
    w = target.clientWidth  || window.innerWidth;
    h = target.clientHeight || window.innerHeight;
    canvas.width  = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function _seedStars() {
    pal = params.palette || _resolvePalette(target);
    font = monoFont(target, 10);
    const compact = (typeof window !== 'undefined' && window.innerWidth <= 700);
    const count   = compact ? Math.min(params.count, 100) : params.count;
    // Poles dominate: cyan and magenta opposed, violet is the minor tint.
    const tints = [pal.cyan, pal.cyan, pal.cyan, pal.magenta, pal.magenta, pal.magenta, pal.violet].map(_hexSolid);
    const rnd = seeded(1109);
    stars = [];
    for (let i = 0; i < count; i++) {
      stars.push({
        x: rnd(), y: rnd() * HORIZON,        // sky only: nothing below the horizon
        z: 0.15 + rnd() * 0.85,              // depth: 0=far, 1=near
        tw: rnd() * Math.PI * 2,
        solid: tints[Math.floor(rnd() * tints.length)],
        rank: rnd(),                         // activity reveals stars in this order
      });
    }
    anchors = anchorLayout(params.anchors).map((a) => ({ ...a, solid: _hexSolid(pal[a.pole]), sx: 0, sy: 0 }));
  }

  function _drawFrame(t) {
    ctx.clearRect(0, 0, w, h);
    const px = pointerX - 0.5, py = pointerY - 0.5;
    const act = Math.max(0, Math.min(1, params.activity));
    const driftSpeed = 0.0000045 * params.drift;

    // Field stars: hard squares, revealed by activity, brighter when nearer
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      if (s.rank > 0.3 + 0.7 * act) continue;
      const sx = ((s.x + t * driftSpeed * s.z) % 1) * w - px * 20 * s.z;
      const sy = s.y * h - py * 12 * s.z;
      const size = s.z > 0.7 ? 2 : 1;
      ctx.globalAlpha = 0.25 + 0.55 * s.z * (0.7 + 0.3 * Math.abs(Math.sin(s.tw + t * 0.0009 * s.z)));
      ctx.fillStyle = s.solid;
      ctx.fillRect(Math.round(sx), Math.round(sy), size, size);
    }
    ctx.globalAlpha = 1;

    // Anchor stars: a plus-shaped cell per organ, name beside it; nearest to the cursor burns hottest
    let hot = -1, hotD = 1e9;
    for (let i = 0; i < anchors.length; i++) {
      const a = anchors[i];
      a.sx = a.x * w - px * 8;
      a.sy = a.y * h - py * 5;
      if (pointerSeen) {
        const d = (a.sx - pointerX * w) ** 2 + (a.sy - pointerY * h) ** 2;
        if (d < hotD) { hotD = d; hot = i; }
      }
    }
    ctx.font = font; ctx.textBaseline = 'middle';
    for (let i = 0; i < anchors.length; i++) {
      const a = anchors[i];
      const lit = i === hot && hotD < 150 * 150;
      const base = 0.7 + 0.3 * act;
      ctx.globalAlpha = lit ? 1 : base;
      ctx.fillStyle = a.solid;
      const r = lit ? 4 : 3;
      ctx.fillRect(a.sx - 1, a.sy - r, 2, r * 2);   // vertical bar
      ctx.fillRect(a.sx - r, a.sy - 1, r * 2, 2);   // horizontal bar
      ctx.globalAlpha = lit ? 0.95 : 0.8;
      ctx.fillStyle = lit ? _hexSolid(pal.text) : _hexSolid(pal.muted);
      ctx.fillText(a.name, a.sx + r + 6, a.sy);
    }
    ctx.globalAlpha = 1;

    // The horizon: one hard magenta line the sky sits on
    const hy = Math.round(h * HORIZON) + 0.5;
    ctx.strokeStyle = _hexAlpha(pal.magenta, 0.35);
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, hy); ctx.lineTo(w, hy); ctx.stroke();
  }

  function _frame() {
    if (!running) return;
    _drawFrame(performance.now());
    rafId = requestAnimationFrame(_frame);
  }

  function _init() {
    _buildCanvas();
    _resize();
    _seedStars();

    _onPointer = (e) => {
      const rect = canvas.getBoundingClientRect();
      const clientX = e.touches ? e.touches[0].clientX : e.clientX;
      const clientY = e.touches ? e.touches[0].clientY : e.clientY;
      pointerX    = w > 0 ? (clientX - rect.left) / w : 0.5;
      pointerY    = h > 0 ? (clientY - rect.top)  / h : 0.5;
      pointerSeen = true;
    };
    window.addEventListener('mousemove', _onPointer, { passive: true });
    window.addEventListener('touchmove', _onPointer, { passive: true });

    _onResize = () => { _resize(); _seedStars(); };
    window.addEventListener('resize', _onResize);
  }

  return {
    start() {
      if (running) return;
      _init();
      running = true;
      rafId   = requestAnimationFrame(_frame);
    },

    stop() {
      running = false;
      if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
      if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
      canvas = null; ctx = null;
      if (_onPointer) {
        window.removeEventListener('mousemove', _onPointer);
        window.removeEventListener('touchmove', _onPointer);
        _onPointer = null;
      }
      if (_onResize) {
        window.removeEventListener('resize', _onResize);
        _onResize = null;
      }
    },

    setParams(newOpts) {
      Object.assign(params, newOpts);
      if (running && canvas) { _resize(); _seedStars(); }
    },
  };
}
