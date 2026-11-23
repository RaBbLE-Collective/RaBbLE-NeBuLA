/**
 * rig-face.js: the unified entity body mechanics for the 2D web backend (W2-5, S354).
 *
 * Ported from the live rig (RaBbLE-Grimoire/log/plans/Unified-Entity/live/live.js) and driven by
 * the generated registry (entity.generated.js): colour volume, portal tilt (EPS0/EPSK), the
 * opening_clip cut, white eyes with a pole outline and rim fade, the 1.45 s portal swap with its depth
 * arc, the eye-trading turn, and the infinity flow. nimbus-backend.js owns expression, springs, blink
 * and aura; it hands this module a per-side base geometry each frame and asks it to compose and draw.
 *
 * Face units (fu): x right, y down, z toward the camera. Everything is drawn in the caller's face
 * transform (the same one renderFaceCore always had).
 *
 * Ruling 25 (no z-order change mid-move): the portal order is chosen once from the swap's mid-move
 * geometry and held for the whole swap. The turn orders by depth every frame (the faces really
 * rotate), and its role flip happens at the edge-on moment. An eye changes layer only at the swap's
 * plateau (flip), where it is squashed to nothing and hidden.
 */
import { REGISTRY, resolveProfile } from '../registry/entity.generated.js';
import { clamp as cl, lerp, smooth, smoother } from '../utils/math.js';

const TAU = Math.PI * 2;
const sstep = (a, b, x) => smooth((x - a) / (b - a));
const CURVES = { smoothstep: smooth, smootherstep: smoother, linear: (x) => cl(x) };
const curve = (name) => CURVES[name] || smooth;

/** profile names: 'base' (and 'nimbus', 'alive') resolve to the registry `web` profile */
export function profileName(name) {
  return !name || name === 'base' || name === 'nimbus' || name === 'alive' ? 'web' : name;
}

// ---- colour helpers (hex in, hex out; the poles are palette values supplied by the host)
function hslOf(h) {
  const n = parseInt(h.slice(1), 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  let H = 0, S = 0;
  if (d) { S = d / (1 - Math.abs(2 * l - 1)); H = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; H *= 60; if (H < 0) H += 360; }
  return [H, S, l];
}
function hexOf(H, S, l) {
  const c = (1 - Math.abs(2 * l - 1)) * S, x = c * (1 - Math.abs((H / 60) % 2 - 1)), m = l - c / 2;
  let r, g, b;
  if (H < 60) { r = c; g = x; b = 0; } else if (H < 120) { r = x; g = c; b = 0; } else if (H < 180) { r = 0; g = c; b = x; }
  else if (H < 240) { r = 0; g = x; b = c; } else if (H < 300) { r = x; g = 0; b = c; } else { r = c; g = 0; b = x; }
  const f = (v) => Math.round((v + m) * 255);
  return '#' + ((1 << 24) | (f(r) << 16) | (f(g) << 8) | f(b)).toString(16).slice(1);
}
export function mixHex(a, b, t) {
  const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16);
  const c = (sh) => Math.round(((x >> sh) & 255) * (1 - t) + ((y >> sh) & 255) * t);
  return '#' + ((1 << 24) | (c(16) << 16) | (c(8) << 8) | c(0)).toString(16).slice(1);
}
export function rgba(col, a) { const n = parseInt(col.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }

/** effect params (registry defaults, overlaid by the profile's layer params for that effect) */
function paramsOf(RP, effect) {
  const out = {};
  const defs = REGISTRY.base.effects[effect].params;
  for (const k of Object.keys(defs)) out[k] = defs[k].default;
  for (const l of RP.layers) if (l.effect === effect && l.params) Object.assign(out, l.params);
  return out;
}

/**
 * @param {string} profile 'base' | 'web' | 'pocket_web' | any registry profile
 * @param {{poles:[string,string], imu?:'dock'|'live', halo?:Function}} opts
 */
export function createRigFace(profile, opts) {
  let flatBlur = false;   // deps.flat: no shadow blur (the device draws none)
  const pname = profileName(profile);
  const RP = resolveProfile(pname);
  const CAM = RP.camera, COL = RP.colour, CUT = RP.cut;
  const SW = REGISTRY.base.moves.portal_swap, SWP = SW.params, TN = REGISTRY.base.moves.turn, TNP = TN.params;
  const BLINK = REGISTRY.base.idle.blink;
  const EYE = paramsOf(RP, 'eyes'), PBACK = paramsOf(RP, 'portal.back'), PFRONT = paramsOf(RP, 'portal.front'), INF = paramsOf(RP, 'infinity');
  const infinityOn = RP.support.infinity !== 'none';
  const fixedElev = CAM.fixed_elevation_deg;
  const CAMD = CAM.camd_fu, EPS0 = CAM.tilt.eps0, EPSK = CAM.tilt.epsk, NPTS = CAM.rim_points;
  const TD = CAM.top_down, DF = SWP.depth_fade;
  const swapCurve = curve(SW.clock), plateauCurve = curve(SWP.plateau.ease), turnCurve = curve(TN.clock);

  const R = {
    profile: pname,
    imu: opts.imu || 'live',
    elevDeg: fixedElev != null ? fixedElev : CAM.elevation_deg.default,
    roll: 0, swayX: 0, swayY: 0, // IMU inputs, ignored in dock mode
    up: [true, false],           // is the portal of screen side 0 (left) / 1 (right) in the upper role
    sw: [null, null],            // swap: {t0, fromUp} per side
    tn: null,                    // turn: {t0, fromUp:[..], flipped}
    order: null,                 // held far-to-near portal order for a swap (ruling 25)
    onRoles: null,               // callback when the roles flip permanently
    poles: opts.poles,
  };
  let HC = hslOf(R.poles[0]), HM = hslOf(R.poles[1]);
  R.setPoles = (a, b) => { R.poles = [a, b]; HC = hslOf(a); HM = hslOf(b); };
  let locked = fixedElev != null; // a profile that fixes the elevation (pocket_web: docked, head-on) unlocks only for imu 'live'
  R.setElevationDeg = (d) => { if (!locked) R.elevDeg = d; };
  /** 'dock' (fixed pose: zero roll, no sway) | 'live' | {roll, swayX, swayY} (live only) */
  R.setImu = (o) => {
    if (o === 'dock') { R.imu = 'dock'; R.roll = R.swayX = R.swayY = 0; locked = fixedElev != null; if (locked) R.elevDeg = fixedElev; return; }
    if (o === 'live') { R.imu = 'live'; locked = false; return; }
    if (R.imu === 'dock' || !o) return;
    R.roll = o.roll || 0; R.swayX = o.swayX || 0; R.swayY = o.swayY || 0;
  };

  /** the YZ plane (x = 0) is a colour volume: pole A to its left, pole B to its right; the hue runs the short way round */
  function volCol(x) {
    const B = COL.blend_fu, t = smooth((x + B) / (2 * B)), dh = ((HM[0] - HC[0] + 540) % 360) - 180;
    return hexOf((HC[0] + dh * t + 360) % 360, lerp(HC[1], HM[1], t), lerp(HC[2], HM[2], t));
  }

  // ---------------------------------------------------------------- moves
  R.busy = () => !!(R.tn || R.sw[0] || R.sw[1]);
  R.startSwap = (now) => {
    if (R.busy()) return false;
    R.sw = [0, 1].map((i) => ({ t0: now, fromUp: R.up[i] }));
    R.order = null;
    return true;
  };
  R.startTurn = (now) => {
    if (R.busy()) return false;
    R.tn = { t0: now, fromUp: R.up.slice(), flipped: false };
    return true;
  };
  /** advance move state; call once per frame with the rig clock */
  R.tick = (now) => {
    let flipped = false;
    if (R.sw[0] && now - R.sw[0].t0 >= SW.duration) {
      R.up = [!R.sw[0].fromUp, !R.sw[1].fromUp]; R.sw = [null, null]; R.order = null; flipped = true;
    }
    if (R.tn && now - R.tn.t0 >= TN.duration) {
      R.up = [!R.tn.fromUp[0], !R.tn.fromUp[1]]; R.tn = null; flipped = true;
    }
    if (flipped && R.onRoles) R.onRoles();
  };
  /** effective role (is the portal upper) of each side at `now`, and how far the swap has got */
  function rolesAt(now) {
    if (R.tn) {
      const f = (now - R.tn.t0) / TN.duration;
      const flip = f >= TNP.flip_at;
      return R.tn.fromUp.map((u) => (flip ? !u : u));
    }
    return R.up;
  }
  function yawAt(now) {
    if (!R.tn) return 0;
    const f = cl((now - R.tn.t0) / TN.duration), th = (TNP.angle_deg * Math.PI / 180) * turnCurve(f);
    return f < TNP.flip_at ? th : th - (TNP.angle_deg * Math.PI / 180);
  }

  // ---------------------------------------------------------------- per-side composition
  /**
   * base[i] = { cur, alt, bl, col } for screen side i. cur is the geometry for the role the springs are in
   * (R.up[i]); alt is the same side in the opposite role. Each is { eye:{x,y,rx,ery0,rot}, por:{x,y,rx,sy,rot} }.
   * mOver forces a swap progress (used to sample the mid-move depth order).
   */
  function composeSide(sd, base, now, mOver) {
    const B = base[sd], s = sd ? 1 : -1, S = R.sw[sd];
    const roleUp = rolesAt(now)[sd];
    let fromG = B.cur, toG = B.cur, m = 0, pk = 0, zArc = 0, fromUp = R.up[sd], toUp = R.up[sd];
    if (R.tn) { fromG = toG = roleUp === R.up[sd] ? B.cur : B.alt; fromUp = toUp = roleUp; }
    if (S || mOver != null) {
      fromUp = R.up[sd]; toUp = !fromUp; fromG = B.cur; toG = B.alt;
      m = mOver != null ? mOver : swapCurve(cl((now - S.t0) / SW.duration));
      const pq = cl(Math.sin(Math.PI * m) * SWP.plateau.k);
      pk = plateauCurve(pq);
      zArc = SWP.arc_fu * pk * (fromUp ? 1 : -1);
    }
    const ev = { x: lerp(fromG.eye.x, toG.eye.x, m), y: lerp(fromG.eye.y, toG.eye.y, m), rx: lerp(fromG.eye.rx, toG.eye.rx, m), ery0: lerp(fromG.eye.ery0, toG.eye.ery0, m), rot: lerp(fromG.eye.rot, toG.eye.rot, m) };
    const pv = { x: lerp(fromG.por.x, toG.por.x, m), y: lerp(fromG.por.y, toG.por.y, m), rx: lerp(fromG.por.rx, toG.por.rx, m), sy: lerp(fromG.por.sy, toG.por.sy, m), rot: lerp(fromG.por.rot, toG.por.rot, m) };
    const uF = fromUp ? -1 : 1, uT = toUp ? -1 : 1, uCur = m < 0.5 ? uF : uT;
    // blink is the squash toward the portal (Pocket scene.c blink_at), never a screen-space cut
    const bs = (1 - BLINK.squash * B.bl) * (1 - pk);
    const ery0 = Math.max(1, ev.ery0), eyN = ev.y;
    const ey = eyN + lerp(uF, uT, m) * ery0 * (1 - bs), ery = Math.max(0.5, ery0 * bs);
    let hid = 0, dn = 2;
    if (pk < CUT.hide_below) {
      hid = uCur < 0 ? cl((pv.y - (eyN - ery0)) / (2 * ery0)) : cl(((eyN + ery0) - pv.y) / (2 * ery0));
      dn = uCur < 0 ? (eyN - pv.y) / ery0 : (pv.y - eyN) / ery0;
    }
    return {
      bsq: bs, dn, hid, pk, s, u: uCur, uv: lerp(uF, uT, m),
      eye: { x: ev.x, y: ey, rx: ev.rx * (1 + SWP.width_bulge * pk), ry: ery, rot: ev.rot },
      por: { x: pv.x, y: pv.y, z: zArc, rx: pv.rx, ry: pv.rx * 0.3, rot: pv.rot, sy: pv.sy },
    };
  }

  // ---------------------------------------------------------------- the 3D lift (body space -> screen)
  let persp = 0, elev = 0;
  const yawRot = (x, y, z, yaw) => { const c = Math.cos(yaw), s = Math.sin(yaw); return [x * c + z * s, y, -x * s + z * c]; };
  const view = (x1, y, z1, e) => { const ce = Math.cos(e), se = Math.sin(e), Y = y * ce + z1 * se, Z = z1 * ce - y * se, f = 1 / (1 - persp * Z / CAMD); return { x: x1 * f, y: Y * f, z: Z, f }; };
  const cam = (x, y, z, yaw, e) => { const q = yawRot(x, y, z, yaw); return view(q[0], q[1], q[2], e); };
  function covEllipse(a, b, d) {
    const m = (a + d) / 2, q = Math.sqrt(Math.max(0, ((a - d) / 2) * ((a - d) / 2) + b * b));
    return { A: Math.sqrt(Math.max(0.25, m + q)), B: Math.sqrt(Math.max(0.25, m - q)), ang: 0.5 * Math.atan2(2 * b, a - d) };
  }
  function eyeEllipse(E, yaw, e) {
    const c = cam(E.x, E.y, 0, yaw, e), r = E.rot, cr = Math.cos(r), sr = Math.sin(r);
    const axes = [[E.rx * cr, E.rx * sr, 0], [-E.ry * sr, E.ry * cr, 0], [0, 0, E.rx]];
    let a = 0, b = 0, d = 0;
    for (const v of axes) { // central difference, so perspective cannot skew the silhouette above and below the horizon
      const q = cam(E.x + v[0], E.y + v[1], v[2], yaw, e), r2 = cam(E.x - v[0], E.y - v[1], -v[2], yaw, e);
      const dx = (q.x - r2.x) / 2, dy = (q.y - r2.y) / 2; a += dx * dx; b += dx * dy; d += dy * dy;
    }
    return { x: c.x, y: c.y, z: c.z, f: c.f, cov: [a, b, d] };
  }
  /** one rule for both discs: opening sin(e + tau) = sin(eps), eps an even smooth floor of the elevation (never edge-on) */
  const portalTilt = (e) => { const a = Math.abs(e), eps = (a + EPS0 + Math.sqrt((a - EPS0) * (a - EPS0) + EPSK * EPSK)) / 2; return eps - e; };
  function portalRim(P, yaw, e) {
    const pts = [], r = P.rot, cr = Math.cos(r), sr = Math.sin(r), Rr = P.rx, pz = P.z || 0;
    let tau = portalTilt(e);
    const cw = yawRot(P.x, P.y, pz, yaw), c = view(cw[0], cw[1], cw[2], e);
    const dl = Math.atan2(c.y / c.f, CAMD - c.z); tau -= dl * persp; // take out the tip the sight line already gives
    const st = Math.sin(tau), ct = Math.cos(tau);
    for (let i = 0; i < NPTS; i++) {
      const a = TAU * i / NPTS, u = Rr * Math.cos(a), zz = Rr * Math.sin(a);
      const l = yawRot(u * cr, u * sr, zz, yaw), y3 = l[1] * ct + l[2] * st, z3 = -l[1] * st + l[2] * ct;
      const q = view(cw[0] + l[0], cw[1] + y3, cw[2] + z3, e);
      q.far = q.z < c.z; q.x = c.x + (q.x - c.x) / c.f; q.y = c.y + (q.y - c.y) / c.f; pts.push(q);
    }
    return { pts, c, R: Rr, e, tau };
  }
  function liftSide(g, yaw, yawE, e, gp) {
    const E = g.eye, ell = eyeEllipse(E, yawE, e), rim = portalRim(g.por, yaw, e);
    const cv0 = ell.cov, hh = Math.sqrt(cv0[2]);
    const ae = Math.abs(e), top = sstep(TD.settle_rad[0], TD.settle_rad[1], ae);
    let sx = 1, sy = 1;
    if (top > 0 || ae > TD.shrink_rad[0]) { // looking down: each eye settles into its ring and shrinks to fit (Ball)
      let lo = 1e9, hi = -1e9; for (const q of rim.pts) { lo = Math.min(lo, q.y); hi = Math.max(hi, q.y); }
      const fit = Math.min(1, TD.eye_fit * (hi - lo) / (2 * hh)), tf = sstep(TD.shrink_rad[0], TD.shrink_rad[1], ae);
      ell.x = lerp(ell.x, rim.c.x, top); ell.y = lerp(ell.y, rim.c.y, top); sy = lerp(1, fit, tf); sx = lerp(1, Math.min(1, fit * 1.25), tf);
    }
    const cutY = cam(E.x, g.por.y, 0, yawE, e).y;
    if (g.hid > 0 && top > 0.5) sy *= 1 - g.hid * top;
    if (gp) { // stretch along the motion
      const v = (g.eye.y - gp.eye.y) / SWP.motion_stretch.dt, st = 1 + Math.min(SWP.motion_stretch.max, Math.abs(v) / SWP.motion_stretch.v_div);
      sy *= Math.sqrt(st); sx /= Math.sqrt(st);
    }
    const tv = sstep(TD.squash_fade_rad[0], TD.squash_fade_rad[1], ae), qs = lerp(1, Math.max(0.02, g.bsq), tv); sx *= qs; sy *= qs; // from above the whole eye shrinks away
    const ce = covEllipse(cv0[0] * sx * sx, cv0[1] * sx * sy, cv0[2] * sy * sy); ell.A = ce.A; ell.B = ce.B; ell.ang = ce.ang;
    // opening ellipse: the portal's own projected opening
    let ox = 0, oy = 0; for (const q of rim.pts) { ox = Math.max(ox, Math.abs(q.x - rim.c.x)); oy = Math.max(oy, Math.abs(q.y - rim.c.y)); }
    return {
      hid: g.hid, pk: g.pk, cut: cutY, open: { x: rim.c.x, y: rim.c.y, rx: ox + 0.6, ry: oy + 0.6 },
      hide: g.eye.ry < 1.2 || g.hid > CUT.hide_above || ce.A * ce.B < 2, top, s: g.s, u: g.u,
      col: volCol(E.x * Math.cos(yawE)), ell, rim, z: rim.c.z,
    };
  }

  // ---------------------------------------------------------------- compose a whole frame of geometry
  function gpFor(base, sd, now) { return composeSide(sd, base, now - SWP.motion_stretch.dt); }
  /** the lifted geometry of both sides at `now` */
  R.lift = (base, now, withVelocity) => {
    const e = R.elevDeg * Math.PI / 180; elev = e; persp = smooth(Math.min(1, Math.abs(e) / CAM.persp_full_rad));
    const yaw = yawAt(now);
    return [0, 1].map((sd) => liftSide(composeSide(sd, base, now), yaw, yaw, e, withVelocity ? gpFor(base, sd, now) : null));
  };
  R.depthOrder = (Ls, base, now) => {
    if (R.sw[0]) { // swap: held from the mid-move geometry (ruling 25)
      if (!R.order) {
        const e = R.elevDeg * Math.PI / 180; elev = e; persp = smooth(Math.min(1, Math.abs(e) / CAM.persp_full_rad));
        const zs = [0, 1].map((sd) => liftSide(composeSide(sd, base, now, 0.5), 0, 0, e, null).z);
        R.order = zs[0] <= zs[1] ? [0, 1] : [1, 0];
      }
      return R.order;
    }
    return Ls[0].z <= Ls[1].z ? [0, 1] : [1, 0];
  };

  // ---------------------------------------------------------------- drawing
  /** how far round its rim the point i is drawn by a reveal sweep (0..1): each rim starts at its outer end, the two sweeps mirror */
  const sweepAt = (L, i, n) => { const u = L.s < 0 ? i / n + 0.5 : 1 - i / n; return u - Math.floor(u); };
  function rimHalf(ctx, L, far, alpha, wd) {
    const P = L.rim.pts, n = P.length, idx = [], arc = L.reveal ? L.reveal.arc : 1;
    for (let i = 0; i < n; i++) if (P[i].far === far && (arc >= 1 || sweepAt(L, i, n) <= arc)) idx.push(i);
    if (!idx.length) return;
    let start = idx[0];
    if (idx[0] === 0 && idx[idx.length - 1] === n - 1) for (let i = 1; i < idx.length; i++) if (idx[i] !== idx[i - 1] + 1) { start = idx[i]; break; }
    ctx.beginPath(); const c = idx.length;
    for (let k = 0; k < c; k++) { const q = P[(start + k) % n]; if (k) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); }
    if (arc >= 1) { const q2 = P[(start + c) % n]; ctx.lineTo(q2.x, q2.y); }
    const w = wd * L.rim.c.f; ctx.lineCap = 'round'; ctx.strokeStyle = L.col;
    if (alpha > 0.3) { // alive's triple stroke: two wide soft passes under the core line
      ctx.globalAlpha = alpha * 0.12; ctx.lineWidth = w * 3.7; ctx.stroke();
      ctx.globalAlpha = alpha * 0.3; ctx.lineWidth = w * 2.2; ctx.stroke();
    }
    ctx.globalAlpha = alpha; ctx.lineWidth = w; ctx.shadowColor = L.col; ctx.shadowBlur = flatBlur ? 0 : (far ? PBACK.shadow_blur_far : PFRONT.shadow_blur_near); ctx.stroke();
    ctx.shadowBlur = 0; ctx.globalAlpha = 1;
  }
  const ptsPath = (ctx, P) => { ctx.beginPath(); P.forEach((q, i) => { if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); }); ctx.closePath(); };
  function voidBack(ctx, L, ghost, X) {
    if (!ghost) { ptsPath(ctx, L.rim.pts); ctx.fillStyle = rgba(COL.void, COL.void_alpha * (L.reveal ? L.reveal.void : 1)); ctx.fill(); }
    rimHalf(ctx, L, true, ghost ? ghost * 0.5 : lerp(1, PBACK.rim_far_alpha_persp, persp), lerp(PBACK.rim_far_width_ortho, PBACK.rim_far_width_persp, persp));
  }
  function eyeBody(ctx, L, t, ghost) {
    const E = L.ell;
    ctx.save(); ctx.translate(E.x, E.y); ctx.rotate(E.ang);
    if (ghost) { ctx.beginPath(); ctx.ellipse(0, 0, E.A, E.B, 0, 0, TAU); ctx.globalAlpha = ghost; ctx.fillStyle = L.col; ctx.shadowColor = L.col; ctx.shadowBlur = 18; ctx.fill(); ctx.restore(); return; }
    const pulse = EYE.pulse_base + EYE.pulse_amp * Math.sin(t * 2.6 + L.s * 1.7);
    // white core to a pole edge: the device orb gradient, strength rim_fade (ruling 17)
    const fade = EYE.rim_fade, g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, EYE.fill); g.addColorStop(EYE.rim_fade_start, EYE.fill);
    g.addColorStop(EYE.rim_fade_mid, mixHex(EYE.fill, L.col, EYE.rim_fade_mid_mix * fade)); g.addColorStop(1, mixHex(EYE.fill, L.col, fade));
    ctx.shadowColor = L.col; ctx.shadowBlur = flatBlur ? 0 : EYE.glow_blur * pulse * E.f;
    ctx.save(); ctx.scale(E.A, E.B); ctx.beginPath(); ctx.arc(0, 0, 1, 0, TAU); ctx.fillStyle = g; ctx.fill(); ctx.restore();
    ctx.shadowBlur = 0;
    // catchlights: ellipses in fractions of the eye radii (registry eyes.catchlight_n_*)
    for (const n of [1, 2]) {
      ctx.beginPath(); ctx.ellipse(E.A * EYE['catchlight_' + n + '_x'], E.B * EYE['catchlight_' + n + '_y'], E.A * EYE['catchlight_' + n + '_rx'], E.B * EYE['catchlight_' + n + '_ry'], EYE['catchlight_' + n + '_rot'], 0, TAU);
      ctx.fillStyle = rgba(EYE.fill, EYE['catchlight_alpha_' + n]); ctx.fill();
    }
    ctx.beginPath(); ctx.ellipse(0, 0, E.A, E.B, 0, 0, TAU); ctx.lineWidth = EYE.outline_w * E.f; ctx.strokeStyle = L.col; ctx.stroke();
    ctx.restore();
  }
  /**
   * Swap depth fade (PROPOSED parameter, registry portal_swap.depth_fade): the part of an eye past the portal plane
   * is not cut dead, it fades out with its depth below the plane, in `bands` steps over `range_fu`.
   */
  function depthFade(ctx, L, t, R6, up) {
    const w = DF.range_fu / DF.bands;
    for (let k = 0; k < DF.bands; k++) {
      const d0 = k * w, y0 = up ? L.cut - d0 - w : L.cut + d0;
      ctx.save(); ctx.beginPath(); ctx.rect(-R6, y0, 2 * R6, w); ctx.clip();
      ctx.globalAlpha = DF.strength * (1 - k / DF.bands) * L.pk; eyeBody(ctx, L, t, 0); ctx.restore();
    }
  }
  /** opening_clip: the eye keeps the half-plane on its own side of the portal plane, plus the portal's opening */
  function drawEye(ctx, L, t, ghost) {
    if (L.hide) return;
    if (L.hid > CUT.hide_below && L.top < 0.5 && !ghost && CUT.mode === 'opening_clip') {
      const R6 = 6000, up = L.u < 0; ctx.save(); ctx.beginPath();
      if (up) ctx.rect(-R6, L.cut, 2 * R6, R6); else ctx.rect(-R6, L.cut - R6, 2 * R6, R6);
      if (ctx.clipOddEven) { // a context that clips odd-even (QML): only the part of the opening outside the half-plane, so nothing overlaps
        const sn = (L.cut - L.open.y) / Math.max(0.1, L.open.ry), as = Math.asin(cl(sn, -1, 1)), a0 = up ? Math.PI - as : as, a1 = up ? TAU + as : Math.PI - as;
        if (a1 - a0 > 1e-3) { ctx.moveTo(L.open.x + L.open.rx * Math.cos(a0), L.open.y + L.open.ry * Math.sin(a0)); ctx.ellipse(L.open.x, L.open.y, L.open.rx, L.open.ry, 0, a0, a1); ctx.closePath(); }
      } else { ctx.moveTo(L.open.x + L.open.rx, L.open.y); ctx.ellipse(L.open.x, L.open.y, L.open.rx, L.open.ry, 0, 0, TAU); }
      ctx.clip(); eyeBody(ctx, L, t, 0); ctx.restore();
      if (L.pk > 0 && DF && DF.strength > 0) depthFade(ctx, L, t, R6, up);
      return;
    }
    eyeBody(ctx, L, t, ghost);
  }
  /** Two passes: portals far to near (well, then near rim), then every orb, then the one exception: a lower-role portal's near rim over its own eye. */
  function drawScene(ctx, Ls, order, t, ghost, mid, deps) {
    const ra = ghost ? ghost * 0.7 : 1, nearW = lerp(PFRONT.rim_near_width_ortho, PFRONT.rim_near_width_persp, persp);
    order.forEach((i, k) => {
      const L = Ls[i];
      if (!ghost && deps.halo) { const r = L.rim; let ox = 0, oy = 0; for (const q of r.pts) { ox = Math.max(ox, Math.abs(q.x - r.c.x)); oy = Math.max(oy, Math.abs(q.y - r.c.y)); } deps.halo(r.c.x, r.c.y, ox * 1.5, oy * 2.6, 0, L.col, deps.portalGlow); }
      voidBack(ctx, L, ghost); rimHalf(ctx, L, false, ra, nearW);
      if (!ghost && deps.portalFlow) { // portal.back flow: dashed inner ring
        const r = L.rim, k2 = Math.max(0.1, 1 - PBACK.flow_inset / Math.max(1, r.R));
        ctx.save(); ctx.setLineDash([PBACK.flow_dash, PBACK.flow_gap]); ctx.lineDashOffset = -deps.time * (PBACK.flow_speed + deps.energy * PBACK.flow_speed_energy);
        ctx.strokeStyle = L.col; ctx.globalAlpha = PBACK.flow_alpha * (L.reveal ? L.reveal.flow : 1); ctx.lineWidth = EYE.outline_w;
        ctx.beginPath(); r.pts.forEach((q, j) => { const x = r.c.x + (q.x - r.c.x) * k2, y = r.c.y + (q.y - r.c.y) * k2; if (j) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); ctx.closePath(); ctx.stroke(); ctx.restore(); ctx.globalAlpha = 1;
      }
      if (k === 0 && mid) mid();
    });
    if (deps.reveal && !deps.reveal.eyes) return;
    for (const i of order) {
      const L = Ls[i];
      if (!ghost && !L.hide && deps.halo) deps.halo(L.ell.x, L.ell.y, L.ell.A * 2.6, L.ell.B * 1.55, L.ell.ang, L.col, deps.eyeGlow);
      drawEye(ctx, L, t, ghost);
    }
    for (const i of order) {
      const L = Ls[i];
      if (L.u > 0 && !L.hide && !ghost) {
        const E = L.ell; ctx.save(); ctx.beginPath(); ctx.ellipse(E.x, E.y, E.A + 1, E.B + 1, E.ang, 0, TAU); ctx.clip(); rimHalf(ctx, L, false, ra, nearW); ctx.restore();
      }
    }
  }

  // the infinity flow: loops just outside each rim, opening toward the other portal, slung across
  function drawInfinity(ctx, Ls, alpha, t) {
    if (alpha < 0.01) return;
    const STR = [1, 2, 3].map((n) => ({ rho: INF['rho_' + n], reach: INF['reach_' + n], wd: INF['width_' + n], a: INF['alpha_' + n] })), GAPA = INF.gap_half_angle;
    const gs = Ls.map((L) => { const e = elev; return { col: L.col, por: { x: L.rim.c.x, y: L.rim.c.y, rx: L.rim.R, ry: L.rim.R * Math.max(0.02, Math.abs(Math.sin(e))) } }; });
    const DIR = [1, -1];
    const phi = gs.map((g, i) => { const N = gs[1 - i]; return Math.atan2((N.por.y - g.por.y) / Math.max(1, g.por.ry), (N.por.x - g.por.x) / Math.max(1, g.por.rx)); });
    STR.forEach((st, si) => {
      const pts = [], pt = (i, a) => { const g = gs[i]; return [g.por.x + Math.cos(a) * g.por.rx * st.rho, g.por.y + Math.sin(a) * g.por.ry * st.rho]; };
      const tn = (i, a) => { const g = gs[i], x = -Math.sin(a) * g.por.rx * DIR[i], y = Math.cos(a) * g.por.ry * DIR[i], n = Math.hypot(x, y) || 1; return [x / n, y / n]; };
      const aS = (i) => phi[i] + DIR[i] * GAPA, aE = (i) => phi[i] - DIR[i] * GAPA;
      [0, 1].forEach((li) => {
        const N = 1 - li;
        for (let j = 0; j <= 40; j++) { const u = GAPA + (TAU - 2 * GAPA) * j / 40; pts.push(pt(li, phi[li] + DIR[li] * u)); }
        const p0 = pt(li, aE(li)), p3 = pt(N, aS(N)), t0 = tn(li, aE(li)), t3 = tn(N, aS(N)), r = Math.min(st.reach * gs[li].por.rx * 0.5, Math.hypot(p3[0] - p0[0], p3[1] - p0[1]) * 0.7);
        const p1 = [p0[0] + t0[0] * r, p0[1] + t0[1] * r], p2 = [p3[0] - t3[0] * r, p3[1] - t3[1] * r];
        for (let k = 1; k < 18; k++) { const uu = k / 18, v = 1 - uu; pts.push([v * v * v * p0[0] + 3 * v * v * uu * p1[0] + 3 * v * uu * uu * p2[0] + uu * uu * uu * p3[0], v * v * v * p0[1] + 3 * v * v * uu * p1[1] + 3 * v * uu * uu * p2[1] + uu * uu * uu * p3[1]]); }
      });
      const gr = ctx.createLinearGradient(gs[0].por.x, 0, gs[1].por.x + (gs[0].por.x === gs[1].por.x ? 1 : 0), 0); gr.addColorStop(0.3, gs[0].col); gr.addColorStop(0.7, gs[1].col);
      ctx.beginPath(); pts.forEach((p, i) => { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }); ctx.closePath();
      ctx.globalAlpha = alpha * st.a; ctx.strokeStyle = gr; ctx.lineWidth = st.wd; ctx.setLineDash([INF.dash, INF.dash_gap]); ctx.lineDashOffset = -t * INF.dash_speed * (1 + si * 0.3); ctx.stroke();
      if (si === 0) { ctx.setLineDash([]); ctx.globalAlpha = alpha * INF.under_glow_alpha; ctx.lineWidth = INF.under_glow_width; ctx.stroke(); }
      ctx.setLineDash([]); ctx.globalAlpha = 1;
    });
  }

  /**
   * Draw one face frame into `ctx` (already in face space, origin at the face centre).
   * deps: { flat (no soft glow: the device's look), time, energy, halo(x,y,rx,ry,rot,col,a), portalGlow, eyeGlow, portalFlow,
   *   reveal { arc 0..1 (how much of each rim is drawn), void 0..1, flow 0..1, eyes (bool) } (a boot: the portals before the eyes) }
   */
  R.draw = (ctx, base, now, t, deps) => {
    flatBlur = !!deps.flat;
    const Ls = R.lift(base, now, true), moving = R.busy(), order = R.depthOrder(Ls, base, now);
    for (const L of Ls) L.reveal = deps.reveal;
    if (moving) { // motion ghosts
      const G = SWP.ghosts;
      for (let gi = G.n; gi >= 1; gi--) {
        const dtp = G.dt * gi, yg = yawAt(now - dtp), e = elev;
        const Lg = [0, 1].map((sd) => liftSide(composeSide(sd, base, now - dtp), yg, yg, e, null));
        drawScene(ctx, Lg, order, t, G.alpha * (G.n + 1 - gi) / G.n, null, deps);
      }
    }
    const infAlpha = infinityOn ? sstep(INF.fade_in_start, INF.fade_in_end, Math.abs(elev)) : 0;
    drawScene(ctx, Ls, order, t, 0, () => drawInfinity(ctx, Ls, infAlpha, t), deps);
    return Ls;
  };

  /** state summary for snapshot() */
  R.describe = (now) => ({ up: R.up.slice(), swap: R.sw[0] ? { progress: cl((now - R.sw[0].t0) / SW.duration) } : null, turn: R.tn ? { progress: cl((now - R.tn.t0) / TN.duration) } : null, elevation_deg: R.elevDeg, imu: R.imu, profile: pname });
  R.profileDef = RP;
  return R;
}
