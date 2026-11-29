/**
 * ui/entity-face.js: the face on any Canvas2D-like context. No DOM, no window, no rAF: the host owns the surface and the clock.
 *
 * The same module draws three things:
 *   the boot splash   frames rendered once (RaBbLE-Aether/themes/boot/build.mjs), exact and repeatable
 *   login and lock    live, inside a QML Canvas (RaBbLE-Aether/themes/qml/RabbleEntity.qml)
 *   a web page        any <canvas>
 * The body is rig-face.js, the code the full entity uses; every proportion and pose comes from the registry.
 *
 *   const face = createEntityFace({ poles });
 *   face.step(dt); face.draw(ctx, { width, height });              live: springs, blinks, gaze
 *   face.drawBoot(ctx, t, { width, height });                       boot at t seconds: rims, then voids, then eyes
 *   face.drawLoop(ctx, u, { width, height });                       idle at u 0..1, seamless: frame(0) === frame(1)
 *   face.drawLight(ctx, 'portals' | 'eyes' | 'motes', box);         the light alone, for a host that layers it (glow: false)
 *
 * A QML context differs in one call (ellipse takes a box): pass it through adaptQmlContext once per paint.
 */
import { REGISTRY, PALETTE } from '../registry/entity.generated.js';
import { createRigFace, rgba } from '../backends/rig-face.js';
import { bodyGeometry } from '../registry/entity-geometry.js';
import { seeded } from '../effects/_palette.js';
import { version } from '../version.js';

const RB = REGISTRY.base, IDLE = RB.idle, BL = IDLE.blink, TAU = Math.PI * 2;
const G = bodyGeometry('web', bodyGeometry('web', 1).unitFu);
/** canvas width in portal radii, height / width: the face with room for its glow and motes */
export const FACE_FRAME = { span: 4.8, aspect: 1.06 };
export { version, PALETTE };

/**
 * The boot, in seconds. One phase after the other: the rims are drawn, the voids open, only then do the eyes emerge.
 */
export const FACE_BOOT = { rims: [0.15, 1.35], voids: [1.3, 1.75], eyes: [1.8, 2.95], blink: 3.25, end: 3.9 };
/** the idle loop's length: two whole cycles of the eye's own glow pulse, so it closes on itself */
export const FACE_LOOP = 2 * TAU / 2.6;

const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const seg = (t, r) => cl((t - r[0]) / (r[1] - r[0]), 0, 1);
const io = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const out = (t) => 1 - Math.pow(1 - t, 3);
const ease = (t) => t * t * (3 - 2 * t);

/**
 * Give a QML Context2D the web's behaviour where the two differ: ellipse takes a box, a dash is measured in line widths
 * and outlives restore(), and a clip is odd-even (rig-face reads clipOddEven). Its strokes are slow, so faint ones are left to the host's glow. Call once per paint, after reset().
 */
export function adaptQmlContext(ctx) {
  const P = Object.getPrototypeOf(ctx), stack = [];
  let dash = [], off = 0;
  ctx.fillRule = 1; // Qt.WindingFill: fills follow it, clip() does not
  ctx.clipOddEven = true;
  ctx.ellipse = (x, y, rx, ry, rot, a0, a1, ccw) => {
    P.save.call(ctx); P.translate.call(ctx, x, y); P.rotate.call(ctx, rot); P.scale.call(ctx, rx, ry); P.arc.call(ctx, 0, 0, 1, a0, a1, !!ccw); P.restore.call(ctx);
  };
  ctx.save = () => { stack.push([dash, ctx.lineDashOffset]); P.save.call(ctx); };
  ctx.restore = () => { P.restore.call(ctx); const t = stack.pop(); if (t) { dash = t[0]; off = t[1]; ctx.lineDashOffset = off; } };
  ctx.setLineDash = (d) => { dash = d; };
  ctx.stroke = () => {
    if (ctx.globalAlpha < 0.32) return; // the soft passes: the host's glow stands in for them, and they are most of the cost
    const w = ctx.lineWidth || 1, o = ctx.lineDashOffset;
    P.setLineDash.call(ctx, dash.map((v) => v / w)); if (dash.length) ctx.lineDashOffset = o / w;
    P.stroke.call(ctx);
    if (dash.length) ctx.lineDashOffset = o;
  };
  return ctx;
}

/** poses by name: the four emotions, and the states that have one */
const POSES = {};
for (const n of ['calm', 'joy', 'sad', 'angry']) POSES[n] = { pose: RB.expressions[n], tilt: RB.expressions[n].head_tilt_deg, k: RB.expressions[n].spring_k };
for (const n of ['listening', 'speaking']) POSES[n] = { pose: RB.states[n].pose, tilt: 0, k: 60 };
export const FACE_POSES = Object.keys(POSES);

const PARTS = ['dx', 'dy', 'rot', 'sx', 'sy'], REST = { dx: 0, dy: 0, rot: 0, sx: 1, sy: 1 };

/**
 * @param {object} [opts]
 * @param {[string,string]} [opts.poles]  left and right colour, #rrggbb (default: cyan, magenta)
 * @param {boolean} [opts.glow=true]      halos and shadow blur. Off in QML: the GPU blurs the whole face there
 * @param {number} [opts.motes=34]        nebula motes around the face
 * @param {number} [opts.seed=360]
 */
export function createEntityFace(opts = {}) {
  const poles = opts.poles || [PALETTE.cyan, PALETTE.magenta], glow = opts.glow !== false;
  const rig = createRigFace('web', { poles }), rnd = seeded(opts.seed || 360);
  const ink = [PALETTE.cyan, PALETTE.violet, PALETTE.magenta, PALETTE.pink];
  const motes = [];
  for (let i = 0; i < (opts.motes != null ? opts.motes : 34); i++) {
    const a = rnd() * TAU, r = 150 + 250 * Math.sqrt(rnd()), x = Math.cos(a) * r, hue = x < -60 ? rnd() < 0.7 ? 0 : 1 : x > 60 ? rnd() < 0.7 ? 2 : 1 : 1 + 2 * (rnd() < 0.3);
    motes.push({ x, y: Math.sin(a) * r * 0.8, r: 3 + 15 * rnd() * rnd(), c: ink[hue], a: 0.2 + 0.4 * rnd(), p: rnd() * TAU, w: 1 + (rnd() * 2 | 0), d: 8 + 16 * rnd() });
  }

  // ---- live state: one spring per part of each element, in the role frame of its side
  const F = [0, 1].map(() => ({ eye: {}, por: {} }));
  for (const s of F) for (const e of ['eye', 'por']) for (const p of PARTS) s[e][p] = { v: REST[p], vel: 0 };
  let pose = 'calm', time = 0, gx = 0, gy = 0, tx = 0, ty = 0, blinkAt = -1, dbl = false, nextBlink = 2.4, energy = 0, tilt = 0, shake = 0, shakeT = 0;

  function target(side, el, p) {
    const role = rig.up[side] ? 'upper' : 'lower', inw = side ? -1 : 1, q = POSES[pose].pose[role][el === 'eye' ? 'eye' : 'portal'];
    if (p === 'dx') return inw * q.dx_in;
    if (p === 'rot') return -inw * q.rot_m;
    return q[p];
  }
  const blinkShape = (x) => (x < 0 ? 0 : x < BL.dip ? Math.sin(Math.PI * x / BL.dip)
    : dbl && x >= BL.second_dip[0] && x < BL.second_dip[1] ? Math.sin(Math.PI * (x - BL.second_dip[0]) / (BL.second_dip[1] - BL.second_dip[0])) : 0);

  /** geometry of both sides. part(side, el, name) is the pose offset; rise 0..1 how far the eyes are out of their portals */
  function base(part, ph, rise, bl, look) {
    return [0, 1].map((i) => {
      const s = i ? 1 : -1;
      const side = (up) => {
        const e = (p) => part(i, 'eye', p), o = (p) => part(i, 'por', p), py = (up ? -1 : 1) * G.porOff + o('dy');
        const bob = s * IDLE.portal_bob.amp_fu * Math.sin(ph.bob + (i ? IDLE.portal_bob.phase : 0));
        const ey = e('dy') + look[1] + ph.wy[i], ery = G.eyeRy * e('sy') * (1 + ph.breathe);
        const op = rise >= 1 ? 1 : rise;
        return {
          eye: { x: s * G.eyeX + e('dx') + look[0] + ph.wx[i] + shake, y: py + (ey - py) * op, rx: G.eyeRx * e('sx') * (1 + 0.22 * bl) * (0.85 + 0.15 * op), ery0: ery * Math.max(0.02, op * op * (1.6 - 0.6 * op)), rot: (e('rot') + ph.wr[i]) * Math.PI / 180 },
          por: { x: s * G.eyeX + o('dx') + look[0] * 0.25 + shake * 0.4, y: py + bob, rx: G.porRx * o('sx'), sy: o('sy'), rot: o('rot') * Math.PI / 180 },
        };
      };
      return { cur: side(rig.up[i]), alt: side(!rig.up[i]), bl };
    });
  }
  /** slow drift from whole-number harmonics of one phase, so a loop closes */
  function drift(a, amt) {
    const e = IDLE.wander.eye, k = amt * 0.5;
    return {
      breathe: IDLE.breathe.amp * Math.sin(a) * amt, bob: a,
      wx: [0, 1].map((i) => k * e.dx_fu * Math.sin(a + 1.3 * i)), wy: [0, 1].map((i) => k * e.dy_fu * Math.sin(2 * a + 2.1 * i)),
      wr: [0, 1].map((i) => k * e.rot_deg * Math.sin(a + 0.7 + 2 * i)),
    };
  }

  let ctx = null;
  function halo(x, y, rx, ry, rot, col, a) {
    if (rx < 0.5 || ry < 0.5 || a <= 0) return;
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(rx, ry);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, rgba(col, 0.9)); g.addColorStop(0.45, rgba(col, 0.3)); g.addColorStop(1, rgba(col, 0));
    ctx.globalAlpha = Math.min(1, a); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 1, 0, TAU); ctx.fill(); ctx.restore();
  }
  /** the rig's halo runs far past an eye's ends (its long axis is rx); here it stays inside the frame */
  const halos = (x, y, rx, ry, rot, col, a) => { const eye = rx > ry * 2.8; halo(x, y, eye ? rx * 0.48 : rx, eye ? ry * 2.1 : ry, rot, col, a); };
  function drawMotes(a, on) {
    if (on <= 0) return;
    for (const m of motes) {
      const k = (0.65 + 0.35 * Math.sin(m.w * a + m.p)) * on, x = m.x + m.d * Math.sin(m.w * a + m.p), y = m.y + m.d * Math.cos(a + m.p);
      ctx.save(); ctx.translate(x, y); ctx.scale(m.r * 1.7, m.r * 1.7);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, rgba(m.c, 0.95)); g.addColorStop(0.3, rgba(m.c, 0.5)); g.addColorStop(1, rgba(m.c, 0));
      ctx.globalAlpha = m.a * k; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 1, 0, TAU); ctx.fill(); ctx.restore();
    }
    ctx.globalAlpha = 1;
  }
  function begin(c, box, deg) {
    ctx = c;
    const k = Math.min(box.width / (FACE_FRAME.span * G.porRx), box.height / (FACE_FRAME.span * FACE_FRAME.aspect * G.porRx));
    ctx.save(); ctx.translate(box.width / 2, box.height / 2); ctx.scale(k, k); ctx.rotate((deg || 0) * Math.PI / 180);
  }
  const deps = (t, flow, extra) => Object.assign({ flat: !glow, time: flow, energy, halo: glow ? halos : null, portalGlow: 0.42, eyeGlow: 0.3, portalFlow: true }, extra);
  const pb = (REGISTRY.base.effects['portal.back'] || {}).params || {}, num = (k, d) => (pb[k] ? pb[k].default : d);
  /** the portal flow's clock over a loop, rounded to whole dashes so the dashes meet */
  const flowClock = (u) => { const period = num('flow_dash', 30) + num('flow_gap', 30), sp = num('flow_speed', 80); return u * Math.max(1, Math.round(sp * FACE_LOOP / period)) * period / sp; };
  const calm = (i, el, p) => { const keep = pose; pose = 'calm'; const v = target(i, el, p); pose = keep; return v; };

  /** one layer of light on its own, at rest, for a host that composites (the boot splash): 'portals' | 'eyes' | 'motes' */
  function drawLight(c, which, box) {
    begin(c, box, 0);
    if (which === 'motes') drawMotes(0, 1);
    else for (const L of rig.lift(base(calm, drift(0, 1), 1, 0, [0, 0]), 0, false)) {
      const E = L.ell, R = L.rim;
      if (which === 'portals') {
        halo(R.c.x, R.c.y, R.R * 1.5, R.R * 0.78, 0, L.col, 0.42);
        ctx.strokeStyle = L.col; ctx.lineJoin = 'round';
        for (const w of [[34, 0.05], [22, 0.08], [13, 0.12]]) { ctx.globalAlpha = w[1]; ctx.lineWidth = w[0]; ctx.beginPath(); R.pts.forEach((q, i) => { if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); }); ctx.closePath(); ctx.stroke(); }
        ctx.globalAlpha = 1;
      } else { halo(E.x, E.y, E.A * 1.24, E.B * 3.4, E.ang, L.col, 0.3); halo(E.x, E.y, E.A * 1.08, E.B * 1.6, E.ang, L.col, 0.5); }
    }
    ctx.restore();
  }

  return {
    rig, drawLight,
    /** live: advance by dt seconds */
    step(dt) {
      dt = Math.min(0.05, Math.max(0, dt)); time += dt; rig.tick(time);
      const k = POSES[pose].k, c = 2 * Math.sqrt(k) * 0.72;
      for (let i = 0; i < 2; i++) for (const el of ['eye', 'por']) for (const p of PARTS) { const s = F[i][el][p]; s.vel += ((target(i, el, p) - s.v) * k - s.vel * c) * dt; s.v += s.vel * dt; }
      const q = 1 - Math.pow(0.002, dt); gx += (tx - gx) * q; gy += (ty - gy) * q; tilt += (POSES[pose].tilt - tilt) * q;
      energy = Math.max(0, energy - dt * 0.8); shakeT = Math.max(0, shakeT - dt); shake = shakeT > 0 ? Math.sin(shakeT * 46) * 26 * (shakeT / 0.55) : 0;
      if (blinkAt < 0 && time > nextBlink) { blinkAt = time; dbl = Math.random() < 1 / BL.double_every; }
      if (blinkAt >= 0 && time - blinkAt > BL.second_dip[1]) { blinkAt = -1; nextBlink = time + BL.period * (0.6 + Math.random() * 0.9); }
    },
    draw(c, box) {
      begin(c, box, tilt); drawMotes(time * TAU / (FACE_LOOP * 2.2), 1);
      rig.draw(ctx, base((i, el, p) => F[i][el][p].v, drift(time * TAU / (FACE_LOOP * 1.4), 1), 1, blinkAt < 0 ? 0 : blinkShape(time - blinkAt), [gx, gy]), time, time, deps(time, time));
      ctx.restore();
    },
    setPose(name) { if (POSES[name]) pose = name; },
    get pose() { return pose; },
    /** gaze, -1..1 each way */
    look(x, y) { tx = cl(x, -1, 1) * IDLE.gaze.range_fu[0]; ty = cl(y, -1, 1) * IDLE.gaze.range_fu[1]; },
    blink(double) { if (blinkAt < 0) { blinkAt = time; dbl = !!double; } },
    /** a no: the face shakes for half a second */
    shake() { shakeT = 0.55; },
    nudge(e) { energy = Math.min(1, energy + (e || 0.3)); },
    swap() { return rig.startSwap(time); },
    turn() { return rig.startTurn(time); },
    setPoles(a, b) { rig.setPoles(a, b); },

    /** the boot at t seconds (FACE_BOOT). At FACE_BOOT.end it is exactly drawLoop(0). */
    drawBoot(c, t, box) {
      const B = FACE_BOOT, arc = io(seg(t, B.rims)), vo = ease(seg(t, B.voids)), es = seg(t, B.eyes), rise = es <= 0 ? 0 : io(es);
      const settle = ease(seg(t, [B.eyes[1] - 0.2, B.end])), flare = seg(t, B.voids), kick = flare > 0 && flare < 1 ? Math.sin(Math.PI * flare) : 0;
      const bl = t > B.blink ? Math.sin(Math.PI * cl((t - B.blink) / 0.18, 0, 1)) : 0;
      begin(c, box, 0);
      drawMotes(TAU * (t - B.end) / FACE_LOOP, ease(seg(t, [B.voids[0], B.end])));
      if (arc > 0) {
        const reveal = { arc, void: vo, flow: vo, eyes: rise > 0.02 };
        const ph = drift(TAU * (t - B.end) / FACE_LOOP, 1); for (const k of ['wx', 'wy', 'wr']) ph[k] = ph[k].map((v) => v * settle); ph.breathe *= settle;
        const Ls = rig.draw(ctx, base(calm, ph, rise, bl, [0, 0]), 0, TAU * (t - B.end) / FACE_LOOP * 2 / 2.6, deps(0, flowClock((t - B.end) / FACE_LOOP), { reveal: t >= B.end ? null : reveal, portalGlow: 0.42 * (0.25 * arc + 0.75 * vo) + 0.5 * kick, eyeGlow: 0.3 * ease(es) }));
        if (arc < 1) for (const L of Ls) { // the bright head of each sweep
          const n = L.rim.pts.length, u = L.s < 0 ? arc + 0.5 : 1 - arc, q = L.rim.pts[Math.min(n - 1, Math.floor((u - Math.floor(u)) * n))];
          if (glow) halo(q.x, q.y, 44, 44, 0, L.col, 0.9); halo(q.x, q.y, 15, 15, 0, PALETTE.text, 1);
        }
        if (es > 0 && es < 1) for (const L of Ls) halo(L.rim.c.x, L.rim.c.y, L.rim.R * 0.75, L.rim.R * 0.3, 0, L.col, 0.75 * Math.sin(Math.PI * es)); // light where the eye comes through
      }
      ctx.restore();
    },
    /** idle at u of the loop. blink: 0..1 how far shut */
    drawLoop(c, u, box, blink) {
      begin(c, box, 0); drawMotes(TAU * u, 1);
      rig.draw(ctx, base(calm, drift(TAU * u, 1), 1, blink || 0, [0, 0]), 0, TAU * u * 2 / 2.6, deps(0, flowClock(u)));
      ctx.restore();
    },
  };
}
