/**
 * effects/backdrop-stars.js: backdrop.stars, the first effect on the effect host (W2-6 worked example).
 * Deep-space dots streaming sideways with parallax behind the entity. Ported from nimbus-backend.js drawStars;
 * every number is a registry param (backdrop.stars). Layer: backdrop_stars (blend lighter, opacity driven by
 * condition.dormant). Read src/effects/README.md for the contract.
 */
const TAU = Math.PI * 2;
const NEBULA = ['cyan', 'cyan', 'violet', 'violet', 'cyan', 'cyan', 'text', 'text']; // Palette names

// The host calls every method on a per-mount instance (Object.create(module)), so state lives on `this`.
export default {
  id: 'backdrop.stars',
  layer: 'backdrop_stars',
  priority: 3,
  cost: 'low',

  init(ctx) {
    this.c = ctx; this.t = 0; this.on = 0; this.speed = 0; this.dim = 1; this.view = null;
    const P = ctx.defaults, rnd = (a, b) => a + Math.random() * (b - a);
    this.stars = [];
    for (let i = 0; i < P.count; i++) this.stars.push({ x: Math.random(), y: Math.random(), z: rnd(P.z_min, 1), r: rnd(P.r_min, P.r_max), c: ctx.palette[NEBULA[(Math.random() * 8) | 0]], s: rnd(0, 900) });
  },

  drive(state, dt) {
    this.t = state.time; this.dim = state.dim; this.view = state.view;
    // the boot ramp (0.2 to 2 s); a dormant entity shows the stars at full here and the layer drive dims them
    this.on = state.boot.done || state.boot.dormant ? 1 : Math.min(1, Math.max(0, (state.boot.t - 0.2) / 1.8));
    this.speed = (this.c.params.speed_px_s + state.energy * this.c.params.speed_energy) * dt;
  },

  draw(g) {
    const v = this.view;
    if (this.on <= 0 || !v) return;
    const A = g.globalAlpha, w = v.right - v.left, h = v.bottom - v.top, n = Math.min(this.stars.length, this.c.params.count), noise = this.c.util.noise;
    for (let i = 0; i < n; i++) {
      const p = this.stars[i];
      p.x -= this.speed * p.z / w; if (p.x < -0.02) p.x += 1.04;
      g.globalAlpha = A * this.on * p.z * (0.35 + 0.65 * noise(this.t * 1.3 + p.s)) * 0.9 * this.dim;
      g.fillStyle = p.c; g.beginPath(); g.arc(v.left + p.x * w, v.top + p.y * h, p.r * (0.6 + p.z), 0, TAU); g.fill();
    }
  },

  dispose() { this.stars = []; this.c = null; },
};
