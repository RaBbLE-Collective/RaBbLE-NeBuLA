/**
 * effects/deepfield.js: streaks / constellation / haze
 *
 * Real Canvas2D ports of the Chrysalis liminal deep-field effects.
 * Source: RaBbLE-Chrysalis/Chrysalis-Web/ep1/world/js/RaBbLE-liminal.js
 *   - streaks:       drawSpace signal-streak block (:367–387)
 *   - constellation: drawSpace constellation-reach block (:348–365)
 *   - haze:          drawHaze + 1/8-res offscreen canvas (:306–322, :279–284)
 *
 * Frozen API: NeBuLA.effects.<name>(target, opts) -> { start(), stop(), setParams(opts) }
 * Palette resolved from Aether CSS vars at runtime (no raw hex in logic).
 * Streaks, constellation and haze share the organ anchors and horizon from _sky.js.
 */

import { resolvePalette, hexSolid, hexAlpha } from './_palette.js';
import { HORIZON, anchorLayout } from './_sky.js';

/* ─────────────────────────────────────────────────────────────────────────
   helpers shared by the three effects
   ───────────────────────────────────────────────────────────────────────── */

function _mkCanvas(target, extraCss) {
  const c = document.createElement('canvas');
  // width/height:100% is load-bearing: a canvas is a replaced element, so
  // inset:0 alone does NOT stretch it: it displays at its intrinsic
  // (attribute) size, which is dpr-scaled. Without the explicit 100% the
  // drawing renders oversized whenever dpr > 1 and pointer-anchored drawing
  // (constellation) lands past the real cursor.
  c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;' + (extraCss || '');
  // Only force a positioning context when the host has none: never clobber
  // a stylesheet-positioned (fixed/absolute) host with inline 'relative'.
  if (getComputedStyle(target).position === 'static') target.style.position = 'relative';
  target.appendChild(c);
  return c;
}

function _size(target) {
  return {
    w: target.clientWidth  || window.innerWidth,
    h: target.clientHeight || window.innerHeight,
  };
}

/* ═════════════════════════════════════════════════════════════════════════
   streaks: rare passing signal transmissions (velocity + decay segments)
   ═════════════════════════════════════════════════════════════════════════ */

export function streaks(target, opts) {
  opts = opts || {};
  let params = {
    spawnProb: opts.spawnProb != null ? opts.spawnProb : 0.008,
    decay:     opts.decay     != null ? opts.decay     : 0.016,
    palette:   opts.palette   || null,
    glitch:    !!opts.glitch,
  };

  let canvas = null, ctx = null, w = 0, h = 0, dpr = 1;
  let list = [], anchors = anchorLayout(), pal = {}, rafId = null, running = false, _onResize = null;

  function _resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 1.25);
    const s = _size(target); w = s.w; h = s.h;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function _frame() {
    if (!running) return;
    ctx.clearRect(0, 0, w, h);
    const glitching = params.glitch;
    const spawn = glitching ? Math.max(params.spawnProb, 0.02) : params.spawnProb;
    if (Math.random() < spawn) {
      // A signal leaves one organ anchor for another; the head travels, the tail fades.
      const A = anchors[Math.floor(Math.random() * anchors.length)];
      let B = anchors[Math.floor(Math.random() * anchors.length)];
      if (B === A) B = anchors[(anchors.indexOf(A) + 1) % anchors.length];
      list.push({ a: A, b: B, p: 0, life: 1, tint: pal[A.pole] });
    }
    for (let k = list.length - 1; k >= 0; k--) {
      const sk = list[k];
      sk.p += 0.012; sk.life -= params.decay * 0.5;
      if (sk.p >= 1.15 || sk.life <= 0) { list.splice(k, 1); continue; }
      const hp = Math.min(1, sk.p), tp = Math.max(0, sk.p - 0.18);
      const ax = sk.a.x * w, ay = sk.a.y * h, bx = sk.b.x * w, by = sk.b.y * h;
      ctx.strokeStyle = hexAlpha(sk.tint, Math.min(1, sk.life) * 0.85);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(ax + (bx - ax) * tp, ay + (by - ay) * tp);
      ctx.lineTo(ax + (bx - ax) * hp, ay + (by - ay) * hp);
      ctx.stroke();
    }
    rafId = requestAnimationFrame(_frame);
  }

  return {
    start() {
      if (running) return;
      canvas = _mkCanvas(target); ctx = canvas.getContext('2d');
      pal = params.palette || resolvePalette(target);
      _resize();
      _onResize = () => _resize();
      window.addEventListener('resize', _onResize);
      running = true; rafId = requestAnimationFrame(_frame);
    },
    stop() {
      running = false;
      if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
      if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
      canvas = null; ctx = null; list = [];
      if (_onResize) { window.removeEventListener('resize', _onResize); _onResize = null; }
    },
    setParams(o) {
      Object.assign(params, o);
      if (running && (o.palette)) pal = params.palette || resolvePalette(target);
    },
  };
}

/* ═════════════════════════════════════════════════════════════════════════
   constellation: lines reaching from cursor to nearby seeded points
   (self-contained: seeds its own point set; or accepts a shared one)
   ═════════════════════════════════════════════════════════════════════════ */

export function constellation(target, opts) {
  opts = opts || {};
  let params = {
    maxDist:    opts.maxDist    != null ? opts.maxDist    : 130,
    alphaScale: opts.alphaScale != null ? opts.alphaScale : 0.28,
    palette:    opts.palette    || null,
    points:     opts.points     || null,   // optional shared [{x,y}] in 0..1 space
    glitch:     !!opts.glitch,
  };

  let canvas = null, ctx = null, w = 0, h = 0, dpr = 1;
  let pts = [], pal = {}, rafId = null, running = false;
  let pointerX = 0, pointerY = 0, pointerSeen = false;
  let _onResize = null, _onPointer = null;

  function _resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 1.25);
    const s = _size(target); w = s.w; h = s.h;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function _seed() {
    if (params.points && params.points.length) { pts = params.points; return; }
    // Nodes are the organ anchors, not random points.
    pts = anchorLayout();
  }

  function _frame() {
    if (!running) return;
    ctx.clearRect(0, 0, w, h);
    const tint = params.glitch ? pal.magenta : pal.cyan;
    // The standing chain: each organ linked to the next along the diagonal, dim and hard
    ctx.lineWidth = 1;
    ctx.strokeStyle = hexAlpha(pal.violet, 0.28);
    ctx.beginPath();
    for (let j = 0; j < pts.length; j++) {
      const sx = pts[j].x * w, sy = pts[j].y * h;
      if (j === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
    }
    ctx.stroke();
    if (pointerSeen) {
      const cx = pointerX, cy = pointerY;
      const max = params.maxDist * 2, max2 = max * max;
      ctx.lineWidth = 0.8;
      for (let j = 0; j < pts.length; j++) {
        const sx = pts[j].x * w, sy = pts[j].y * h;
        const dx = sx - cx, dy = sy - cy, d2 = dx * dx + dy * dy;
        if (d2 < max2) {
          const a = (1 - Math.sqrt(d2) / max) * Math.min(1, params.alphaScale * 3);
          ctx.strokeStyle = hexAlpha(tint, a);
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(sx, sy);
          ctx.stroke();
        }
      }
    }
    rafId = requestAnimationFrame(_frame);
  }

  return {
    start() {
      if (running) return;
      canvas = _mkCanvas(target); ctx = canvas.getContext('2d');
      pal = params.palette || resolvePalette(target);
      _resize(); _seed();
      _onPointer = (e) => {
        const rect = canvas.getBoundingClientRect();
        const clientX = e.touches ? e.touches[0].clientX : e.clientX;
        const clientY = e.touches ? e.touches[0].clientY : e.clientY;
        pointerX = clientX - rect.left; pointerY = clientY - rect.top;
        pointerSeen = true;
      };
      window.addEventListener('mousemove', _onPointer, { passive: true });
      window.addEventListener('touchmove', _onPointer, { passive: true });
      _onResize = () => _resize();
      window.addEventListener('resize', _onResize);
      running = true; rafId = requestAnimationFrame(_frame);
    },
    stop() {
      running = false;
      if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
      if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
      canvas = null; ctx = null; pointerSeen = false;
      if (_onPointer) {
        window.removeEventListener('mousemove', _onPointer);
        window.removeEventListener('touchmove', _onPointer);
        _onPointer = null;
      }
      if (_onResize) { window.removeEventListener('resize', _onResize); _onResize = null; }
    },
    setParams(o) {
      Object.assign(params, o);
      if (running) {
        if (o.palette) pal = params.palette || resolvePalette(target);
        if (o.count != null || o.points) _seed();
      }
    },
  };
}

/* ═════════════════════════════════════════════════════════════════════════
   haze: slow-drifting radial nebula blobs on a 1/8-res offscreen canvas,
   CSS-upscaled (free blur). Repaints every Nth frame to stay cheap.
   ═════════════════════════════════════════════════════════════════════════ */

export function haze(target, opts) {
  opts = opts || {};
  let params = {
    blobs:       opts.blobs       != null ? opts.blobs       : 3,
    resScale:    opts.resScale    != null ? opts.resScale    : 0.125,
    repaintEvery:opts.repaintEvery!= null ? opts.repaintEvery: 4,
    palette:     opts.palette     || null,
    glitch:      !!opts.glitch,
  };

  let view = null, vctx = null;     // visible upscaled canvas
  let haze = null, hctx = null;     // low-res offscreen
  let w = 0, h = 0, blobs = [], pal = {};
  let rafId = null, running = false, frame = 0, _onResize = null;

  function _resize() {
    const s = _size(target); w = s.w; h = s.h;
    view.width = w; view.height = h;
    haze.width  = Math.max(2, Math.round(w * params.resScale));
    haze.height = Math.max(2, Math.round(h * params.resScale));
  }

  function _seedBlobs() {
    pal = params.palette || resolvePalette(target);
    // Horizon glow is the anchor; cyan and violet sit up the diagonal. Visible but low.
    const proto = [
      { x: 0.50, y: HORIZON, r: 0.70, tint: pal.magenta, a: 0.20, dx: 0.002,  dy: 0.0005 },
      { x: 0.80, y: 0.18,    r: 0.45, tint: pal.cyan,    a: 0.13, dx: -0.002, dy: 0.002 },
      { x: 0.16, y: 0.50,    r: 0.40, tint: pal.violet,  a: 0.11, dx: 0.003,  dy: -0.002 },
    ];
    blobs = [];
    const tints = [pal.violet, pal.magenta, pal.cyan, pal.pink];
    for (let i = 0; i < params.blobs; i++) {
      blobs.push(proto[i] || {
        x: Math.random(), y: Math.random(), r: 0.4 + Math.random() * 0.25,
        tint: tints[i % tints.length], a: 0.03 + Math.random() * 0.02,
        dx: (Math.random() - 0.5) * 0.008, dy: (Math.random() - 0.5) * 0.008,
      });
    }
  }

  function _drawHaze(t) {
    const cw = haze.width, ch = haze.height;
    const glitching = params.glitch;
    hctx.clearRect(0, 0, cw, ch);
    for (let b = 0; b < blobs.length; b++) {
      const blob = blobs[b];
      const bx = (blob.x + Math.sin(t * 0.00003 + b * 2.1) * 0.04 * blob.dx * 250) * cw;
      const by = (blob.y + Math.cos(t * 0.000024 + b * 1.7) * 0.04 * blob.dy * 250) * ch;
      const br = blob.r * Math.max(cw, ch);
      const grad = hctx.createRadialGradient(bx, by, 0, bx, by, br);
      grad.addColorStop(0, hexAlpha(blob.tint, glitching ? blob.a * 2.2 : blob.a));
      grad.addColorStop(1, hexAlpha(blob.tint, 0));
      hctx.fillStyle = grad;
      hctx.fillRect(0, 0, cw, ch);
    }
  }

  function _frame() {
    if (!running) return;
    if (frame % params.repaintEvery === 0) {
      _drawHaze(performance.now());
      vctx.clearRect(0, 0, w, h);
      vctx.imageSmoothingEnabled = true;
      vctx.drawImage(haze, 0, 0, w, h);  // upscale = free GPU blur
    }
    frame++;
    rafId = requestAnimationFrame(_frame);
  }

  return {
    start() {
      if (running) return;
      view = _mkCanvas(target); vctx = view.getContext('2d');
      haze = document.createElement('canvas'); hctx = haze.getContext('2d');
      _resize(); _seedBlobs();
      _onResize = () => { _resize(); };
      window.addEventListener('resize', _onResize);
      running = true; frame = 0; rafId = requestAnimationFrame(_frame);
    },
    stop() {
      running = false;
      if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
      if (view && view.parentNode) view.parentNode.removeChild(view);
      view = null; vctx = null; haze = null; hctx = null; blobs = [];
      if (_onResize) { window.removeEventListener('resize', _onResize); _onResize = null; }
    },
    setParams(o) {
      Object.assign(params, o);
      if (running) {
        if (o.resScale != null) _resize();
        if (o.palette || o.blobs != null) _seedBlobs();
      }
    },
  };
}
