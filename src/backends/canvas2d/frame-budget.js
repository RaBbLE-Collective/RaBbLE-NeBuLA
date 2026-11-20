/**
 * FrameBudget — EMA-smoothed time-slice allocator with priority ordering.
 *
 * Target: 14ms (leaves ~2.7ms browser overhead at 60fps).
 * Priority: eyes > portals > connections > particles > ambient.
 * Eyes and portals always draw. Connections are budgeted (binary skip).
 * Particles always draw — glow (shadowBlur) is degraded instead of skipping.
 *
 * All skip/allow decisions are made in beginFrame() from EMA predicted costs,
 * BEFORE any system draws. This prevents volatile per-frame remaining from
 * causing oscillation (e.g. connections getting starved by glow frames).
 *
 * Usage:
 *   budget.beginFrame()                // at start of _draw()
 *   budget.canGlow()                   // false when particles predicted over budget
 *   budget.canDraw('connections')      // stable pre-frame decision
 *   budget.record('particles', ms)     // after each system draws
 */

const TARGET_MS = 14;
const EMA_ALPHA = 0.15;  // ~7-frame smoothing window

export class FrameBudget {
  constructor(targetMs = TARGET_MS) {
    this._target             = targetMs;
    this._costs              = {};     // EMA draw cost per named system (ms)
    this._skips              = {};     // consecutive skip count per system
    this._remaining          = targetMs;
    this._glowAllowed        = true;
    this._connectionsAllowed = true;
  }

  // Call at the start of each _draw().
  // Pre-computes all skip/allow decisions from EMA predicted costs.
  // Using predicted rather than actual-this-frame prevents volatile remaining
  // from causing connections to get starved on glow-on frames.
  beginFrame() {
    const reservedAlways     = (this._costs['eyes'] ?? 0) + (this._costs['portals'] ?? 0);
    const predictedParticles = this._costs['particles'] ?? 0;
    this._remaining          = Math.max(0, this._target - reservedAlways);

    // Glow: hysteresis prevents oscillation at the boundary.
    // Turn off when particles predicted over budget; turn back on at 75% of budget.
    if (this._glowAllowed) {
      if (predictedParticles > this._remaining) this._glowAllowed = false;
    } else {
      if (predictedParticles < this._remaining * 0.75) this._glowAllowed = true;
    }

    // Connections: stable decision using no-glow particle estimate.
    // When glow is off, particles run ~3-4ms regardless of EMA history.
    // This prevents glow oscillation from starving connections.
    const flatParticles       = this._glowAllowed ? predictedParticles : Math.min(predictedParticles, 4);
    const predictedConns      = this._costs['connections'] ?? 0;
    this._connectionsAllowed  = (reservedAlways + flatParticles + predictedConns) <= this._target;
  }

  // Returns false when predicted particle cost exceeds the frame budget.
  // Caller skips shadowBlur — particles still draw every frame (no flicker).
  canGlow() { return this._glowAllowed; }

  // True when the field was skipped last frame — caller should also skip the
  // physics update so particle sin/cos never burns the eyes' frame budget.
  shouldSkipFieldUpdate() { return (this._skips['field'] ?? 0) > 0; }

  // Returns false when connections + everything else is predicted to exceed budget.
  // Uses a stable pre-frame decision so connections aren't starved by glow frames.
  canDraw(name, maxSkips = Infinity) {
    if (name === 'connections') {
      if ((this._skips[name] ?? 0) >= maxSkips) return true;
      if (!this._connectionsAllowed) {
        this._skips[name] = (this._skips[name] ?? 0) + 1;
        return false;
      }
      this._skips[name] = 0;
      return true;
    }
    // Generic path for future budgeted systems
    if ((this._skips[name] ?? 0) >= maxSkips) return true;
    if ((this._costs[name] ?? 0) > this._remaining) {
      this._skips[name] = (this._skips[name] ?? 0) + 1;
      return false;
    }
    return true;
  }

  // Call after a system actually draws with its real elapsed ms.
  record(name, ms) {
    this._costs[name] = EMA_ALPHA * ms + (1 - EMA_ALPHA) * (this._costs[name] ?? ms);
    this._skips[name] = 0;
    if (name !== 'eyes' && name !== 'portals') {
      this._remaining = Math.max(0, this._remaining - ms);
    }
  }

  get metrics() {
    return {
      costs:            { ...this._costs },
      remaining:        this._remaining,
      target:           this._target,
      glowAllowed:      this._glowAllowed,
      connectionsAllowed: this._connectionsAllowed,
    };
  }
}

/**
 * YieldLadder: the runtime yield ladder of the entity registry (schema section 7, "Runtime yield ladder").
 *
 * The static profile is the plan; this is the safety. When the frame time exceeds the budget for
 * `overFrames` consecutive frames, the next effect steps down one level (0 full, 1 reduced, 2 none); after
 * `calmS` seconds of frames inside the budget it climbs back one step. The order is the demotion order of
 * section 7: the highest priority NUMBER first (decor before ambient before expressive), then the higher cost
 * tier, then the later layer. Every effect goes full to reduced before any goes to none. Priority 0 (eyes,
 * portals) never enters the ladder. An effect whose profile support is `reduced` starts at level 1 (its ceiling).
 * If the effects alone cannot fix the frame, the web frame governor (60/45/30/20) stays as the last resort.
 *
 *   const lad = new YieldLadder({ budgetMs: 14 });
 *   lad.add('backdrop.stars', { priority: 3, tier: 'low', ceiling: 0 });
 *   lad.update(frameMs, dtSeconds) -> [{ id, from, to }] steps taken this call
 *   lad.level('backdrop.stars') -> 0 | 1 | 2
 */
const TIER_RANK = { trivial: 0, low: 1, medium: 2, high: 3 };

export class YieldLadder {
  constructor({ budgetMs = TARGET_MS, overFrames = 30, calmS = 3, maxCalmS = 30 } = {}) {
    this.budgetMs = budgetMs; this.overFrames = overFrames; this.calmBase = calmS; this.maxCalmS = maxCalmS;
    this.items = []; this._over = 0; this._calm = 0; this._calmNeed = calmS; this._since = Infinity; this._stack = [];
  }

  /** priority 0 never yields, so it is ignored here. ceiling: the level the profile support starts at (0 full, 1 reduced). */
  add(id, { priority, tier = 'low', ceiling = 0 }) {
    if (priority === 0) return;
    this.items.push({ id, priority, rank: TIER_RANK[tier] ?? 1, ceiling, level: ceiling, order: this.items.length });
    this.items.sort((a, b) => b.priority - a.priority || b.rank - a.rank || b.order - a.order);
  }

  level(id) { const it = this.items.find((x) => x.id === id); return it ? it.level : 0; }

  _next() { return this.items.find((x) => x.level < 1) || this.items.find((x) => x.level < 2) || null; }

  /** feed one frame; returns the steps taken (empty most frames) */
  update(frameMs, dt = 1 / 60) {
    const steps = [];
    this._since += dt;
    if (frameMs > this.budgetMs) {
      this._calm = 0; this._over++;
      if (this._over >= this.overFrames) {
        this._over = 0;
        const it = this._next();
        if (it) {
          steps.push({ id: it.id, from: it.level, to: it.level + 1 }); it.level++; this._stack.push(it);
          if (this._since < 10) this._calmNeed = Math.min(this.maxCalmS, this._calmNeed * 2); // flapping: wait longer to climb back
        }
      }
    } else {
      this._over = 0; this._calm += dt;
      if (this._calm >= this._calmNeed && this._stack.length) {
        this._calm = 0;
        const it = this._stack.pop();
        steps.push({ id: it.id, from: it.level, to: it.level - 1 }); it.level--; this._since = 0;
      }
      if (!this._stack.length && this._calm > 60) this._calmNeed = this.calmBase;
    }
    return steps;
  }

  get shed() { return this.items.filter((x) => x.level > x.ceiling).map((x) => ({ id: x.id, level: x.level })); }
}
