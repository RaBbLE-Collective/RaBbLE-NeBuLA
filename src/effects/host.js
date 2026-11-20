/**
 * effects/host.js: the effect host of the unified web backend (W2-6, S354).
 *
 * An effect is one module, src/effects/<name>.js, exporting
 *   { id, layer, priority, cost, init(ctx), drive(state, dt), draw(g), dispose() }
 * The host takes everything declarative from the generated registry (params, priority, cost tier, per-surface
 * support, the layer's enabled flag, blend, opacity and drives) and the module only supplies behaviour. See README.md.
 *
 *   const host = createEffectHost({ profile: 'pocket_web', modules });
 *   host.drive(state, dt);        // once per frame, before drawing
 *   host.draw(g, 'behind');       // g: 2D context in entity world coordinates; slot 'behind' | 'front'
 *   host.frameDone(ms);           // feeds the yield ladder
 */
import { REGISTRY, resolveProfile } from '../registry/entity.generated.js';
import { YieldLadder } from '../backends/canvas2d/frame-budget.js';

const cl = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const smooth = (x) => { x = cl(x); return x * x * (3 - 2 * x); };
const CURVES = { linear: (x) => x, smoothstep: smooth, smootherstep: (x) => { x = cl(x); return x * x * x * (x * (6 * x - 15) + 10); } };
const BLEND = { 'source-over': 'source-over', lighter: 'lighter', screen: 'screen', multiply: 'multiply' };
const CORE = 'portal.back'; // layers before the core group draw behind the entity, after it in front
const MODES = ['full', 'reduced', 'none'];

function checkModule(m) {
  for (const k of ['id', 'layer']) if (typeof m[k] !== 'string') throw new Error('effect module: missing string `' + k + '`');
  for (const k of ['init', 'drive', 'draw', 'dispose']) if (typeof m[k] !== 'function') throw new Error('effect ' + m.id + ': missing function `' + k + '`');
}

export function createEffectHost({ profile, modules = [], budgetMs, ladder: ladderOpts, util = {}, palette = {}, warn = (m) => console.warn('[effect-host] ' + m) }) {
  const RP = resolveProfile(profile);
  const byLayer = new Map(modules.map((m) => { checkModule(m); return [m.layer, m]; })); // a per-mount instance is made below
  const ladder = new YieldLadder({ budgetMs: budgetMs || RP.frame.budget_ms, ...ladderOpts });
  const coreAt = RP.layers.findIndex((l) => l.effect === CORE);
  const entries = [];

  RP.layers.forEach((layer, idx) => {
    const mod = byLayer.get(layer.id);
    if (!mod) return;
    const def = REGISTRY.base.effects[layer.effect];
    if (!def || mod.id !== layer.effect) { warn('module ' + mod.id + ' does not match layer ' + layer.id + ' (' + layer.effect + '), skipped'); return; }
    if (mod.priority !== undefined && mod.priority !== def.priority) warn(mod.id + ': module priority ' + mod.priority + ' differs from the registry (' + def.priority + '); the registry wins');
    if (mod.cost !== undefined && mod.cost !== def.cost.tier) warn(mod.id + ': module cost ' + mod.cost + ' differs from the registry (' + def.cost.tier + '); the registry wins');
    const support = RP.support[layer.effect];
    if (layer.enabled === false || support === 'none') return;
    const defaults = {};
    for (const k of Object.keys(def.params)) defaults[k] = def.params[k].default;
    Object.assign(defaults, layer.params || {});
    const e = { mod: Object.create(mod), layer, def, support, defaults, params: { ...defaults }, opacity: layer.opacity ?? 1, slot: coreAt >= 0 && idx > coreAt ? 'front' : 'behind', inited: false, ms: 0, ectx: null };
    entries.push(e);
    ladder.add(layer.effect + '#' + layer.id, { priority: def.priority, tier: def.cost.tier, ceiling: support === 'reduced' ? 1 : 0 });
    e.key = layer.effect + '#' + layer.id;
  });

  const modeOf = (e) => MODES[ladder.items.length ? Math.max(e.support === 'reduced' ? 1 : 0, ladder.level(e.key)) : (e.support === 'reduced' ? 1 : 0)];
  const resolve = (e, mode, sources) => {
    const p = e.params, d = e.defaults, defs = e.def.params;
    for (const k in d) p[k] = d[k];
    if (mode === 'reduced' && e.def.reduced) Object.assign(p, e.def.reduced);
    let opacity = e.layer.opacity ?? 1;
    for (const dr of e.layer.drives || []) {
      const v = (CURVES[dr.curve] || CURVES.linear)(sources[dr.from] || 0) * dr.gain;
      if (dr.param === 'opacity') opacity += v;
      else if (defs[dr.param]) { const pd = defs[dr.param]; p[dr.param] = cl(p[dr.param] + v, pd.min ?? -Infinity, pd.max ?? Infinity); }
    }
    e.opacity = cl(opacity);
  };

  const host = {
    profile,
    /** the modes in force right now: { '<effect>#<layer>': 'full' | 'reduced' } for the effects that draw */
    get modes() { const o = {}; for (const e of entries) o[e.key] = modeOf(e); return o; },
    get shed() { return ladder.shed; },
    get entries() { return entries.map((e) => ({ id: e.mod.id, layer: e.layer.id, mode: modeOf(e), ms: e.ms, slot: e.slot })); },
    ladder,
    /** one frame of drives: state is the entity state (see README), state.sources maps drive source names to numbers */
    drive(state, dt) {
      const sources = state.sources || {};
      for (const e of entries) {
        const mode = modeOf(e);
        if (mode === 'none') continue;
        resolve(e, mode, sources);
        if (!e.inited) {
          e.ectx = { params: e.params, defaults: e.defaults, def: e.def, layer: e.layer, util, palette, profile };
          e.mod.init(e.ectx); e.inited = true;
        }
        e.mod.drive(state, dt);
      }
    },
    /** draw one slot; each effect is wrapped in save/restore with the layer's blend and opacity applied */
    draw(g, slot = 'behind') {
      for (const e of entries) {
        if (e.slot !== slot || !e.inited || modeOf(e) === 'none' || e.opacity <= 0) continue;
        const t0 = performance.now();
        g.save(); g.globalAlpha = e.opacity; g.globalCompositeOperation = BLEND[e.layer.blend] || 'source-over';
        e.mod.draw(g); g.restore();
        e.ms += (performance.now() - t0 - e.ms) * 0.1;
      }
    },
    /** feed the measured frame time (draw plus simulate, ms); returns the ladder steps taken */
    frameDone(ms, dt = 1 / 60) { return ladder.update(ms, dt); },
    dispose() { for (const e of entries) if (e.inited) { e.mod.dispose(); e.inited = false; } },
  };
  return host;
}
