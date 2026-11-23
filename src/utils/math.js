/** utils/math.js: the one copy of the scalar helpers the backends share. Everything clamps to 0..1 unless told otherwise. */
export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;

/** smoothstep and smootherstep, input clamped */
export const smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
export const smoother = (x) => { x = clamp(x); return x * x * x * (x * (6 * x - 15) + 10); };

/** quadratic ease in and out, input not clamped (callers pass 0..1) */
export const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
