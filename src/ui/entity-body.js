/**
 * ui/entity-body.js: the canonical body alone (eyes, portals, infinity flow), at any camera elevation.
 *
 * Drawn by rig-face.js, the same code the full entity uses, on one small canvas: no field, mesh or boot.
 * Proportions come from the registry. A still body draws once and runs no loop.
 *
 *   const body = createEntityBody({ size: 320, elevation: 35, animate: true });
 *   host.appendChild(body.el);  body.setElevation(60);  body.swap();  body.turn();
 *
 *   const mini = createEntityMini('quibble', { size: 48 });    // a Crew member, its own colours
 */
import { createRigFace, mixHex } from '../backends/rig-face.js';
import { bodyGeometry } from '../registry/entity-geometry.js';
import { CREW } from '../registry/crew.generated.js';
import { resolvePalette } from '../effects/_palette.js';

/** framing: canvas width in portal radii, height / width. `full` has room for the infinity loops at any angle; `mark` is the head-on face, `live` the same with room for its glow */
const FRAME = { full: [4.8, 0.95], mark: [3.8, 0.84], live: [4.8, 0.95] };
const G = bodyGeometry('web', bodyGeometry('web', 1).unitFu);

/** rest geometry of both sides for the role each portal is in */
function restBase(up, blink) {
  return [0, 1].map((i) => {
    const s = i ? 1 : -1;
    const side = (isUp) => ({
      eye: { x: s * G.eyeX, y: 0, rx: G.eyeRx, ery0: G.eyeRy, rot: 0 },
      por: { x: s * G.eyeX, y: isUp ? -G.porOff : G.porOff, rx: G.porRx, sy: 1, rot: 0 },
    });
    return { cur: side(up[i]), alt: side(!up[i]), bl: blink };
  });
}

/**
 * @param {object} [opts]
 * @param {number} [opts.size=160]         width in CSS px
 * @param {[string,string]} [opts.poles]   left and right colour, #rrggbb (default: cyan, magenta)
 * @param {number} [opts.elevation=0]      camera elevation in degrees, -90..90 (90 looks straight down)
 * @param {boolean} [opts.animate=false]   blink, infinity flow and moves; off draws one still frame
 * @param {'full'|'mark'|'live'} [opts.frame='full']  mark: cropped to the head-on face
 * @param {boolean} [opts.glow=animate]    soft glow (a still mark has none)
 */
export function createEntityBody(opts = {}) {
  const pal = resolvePalette();
  const { size = 160, poles = [pal.cyan, pal.magenta], animate = false, glow = animate } = opts;
  const [span, aspect] = FRAME[opts.frame] || FRAME.full;
  const el = document.createElement('canvas');
  el.className = 'rbl-body';
  el.setAttribute('aria-hidden', 'true');
  const dpr = Math.min(window.devicePixelRatio || 1, 2), h = Math.round(size * aspect);
  el.width = Math.round(size * dpr); el.height = Math.round(h * dpr);
  el.style.cssText = `display:inline-block;width:${size}px;height:${h}px`;
  const ctx = el.getContext('2d');
  const rig = createRigFace('web', { poles });
  rig.setElevationDeg(opts.elevation || 0);
  const k = el.width / (span * G.porRx);
  let slick = 0, home = poles;
  const inks = [pal.cyan, pal.violet, pal.magenta, pal.yellow, pal.green];
  /** the colour at phase u (0..1) around the ink loop: an oil film */
  const film = (u) => { const f = ((u % 1) + 1) % 1 * inks.length, i = Math.floor(f); return mixHex(inks[i], inks[(i + 1) % inks.length], f - i); };
  let raf = 0, t0 = null, now = 0, nextBlink = 2.5, blinkAt = -1;

  function blinkAmount() {
    if (blinkAt < 0 && now > nextBlink) blinkAt = now;
    if (blinkAt < 0) return 0;
    const f = (now - blinkAt) / 0.16;
    if (f >= 1) { blinkAt = -1; nextBlink = now + 2.5 + Math.random() * 4; return 0; }
    return Math.sin(Math.PI * f);
  }
  function draw() {
    rig.tick(now);
    if (slick) rig.setPoles(mixHex(home[0], film(now * 0.11), slick), mixHex(home[1], film(now * 0.11 + 0.5), slick));
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, el.width, el.height);
    ctx.setTransform(k, 0, 0, k, el.width / 2, el.height / 2);
    rig.draw(ctx, restBase(rig.up, animate ? blinkAmount() : 0), now, now, { flat: !glow, time: now, energy: 0, portalFlow: animate });
  }
  function frame(ts) {
    raf = requestAnimationFrame(frame);
    if (t0 === null) t0 = ts;
    now = (ts - t0) / 1000;
    draw();
  }
  if (animate) raf = requestAnimationFrame(frame); else draw();

  return {
    el,
    setElevation(deg) { rig.setElevationDeg(Math.max(-90, Math.min(90, +deg || 0))); if (!animate) draw(); },
    setPoles(a, b) { home = [a, b]; rig.setPoles(a, b); if (!animate) draw(); },
    /** 0 the plain colours, 1 an oil slick of the inks (GoBbLE as it ingests). Moves only when animated. */
    setSlick(k) { slick = Math.max(0, Math.min(1, +k || 0)); if (!slick) rig.setPoles(...home); if (!animate) draw(); },
    /** Moves need a running clock (animate: true); false while one is already running. */
    swap: () => animate && rig.startSwap(now),
    turn: () => animate && rig.startTurn(now),
    destroy() { cancelAnimationFrame(raf); el.remove(); },
  };
}

const bySlug = Object.fromEntries(CREW.map((c) => [c.slug, c]));
/** A face is two colours, in no order: a turn or a portal swap moves them between sides. */
const polesOf = (c) => c.face;

/** Left and right colour per Crew slug. */
export const ENTITY_PALETTES = Object.fromEntries(CREW.map((c) => [c.slug, { left: c.face[0], right: c.face[1] }]));

/**
 * One Crew member as a small mark. Unknown ids (and the retired member ids 'e-aether', 'e-scribble'...) draw RaBbLE.
 * @param {string} [slug='rabble']  a Crew slug: rabble, gobble, quibble, cobble, crumble, nibble, archivist, babble, dabble
 * @param {{size?:number, active?:boolean, elevation?:number}} [opts]  active: animated, with glow (GoBbLE: the oil slick)
 */
export function createEntityMini(slug = 'rabble', opts = {}) {
  const c = bySlug[slug] || bySlug.rabble;
  const body = createEntityBody({ size: opts.size || 34, elevation: opts.elevation || 0, frame: opts.elevation ? 'full' : opts.active ? 'live' : 'mark', poles: polesOf(c), animate: !!opts.active });
  body.el.removeAttribute('aria-hidden');
  body.el.setAttribute('role', 'img');
  body.el.setAttribute('aria-label', c.name);
  if (opts.active && c.slug === 'gobble') body.setSlick(1);
  return { ...body, member: c };
}

export { CREW };
