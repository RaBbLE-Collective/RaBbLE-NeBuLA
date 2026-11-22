/**
 * elements/doors.js: <rabble-doors> custom element (orbit engine)
 *
 * N threshold doors on elliptical paths around a central core, passing behind
 * and in front of it (squashed cosmic disc). Ported from Chrysalis
 * RaBbLE-liminal.js: buildPortals() (:400–429) + layoutOrbits() (:431–457).
 *
 * Self-contained: builds its own DOM doors and animates them. Accent colors
 * come from Aether palette CSS vars (--rabble-magenta/-cyan/-violet/-pink): the
 * door's accent is applied as `var(<accent>)`, never raw hex.
 *
 * Usage:
 *   <rabble-doors count="6" speed="1"></rabble-doors>
 *   el.setDoors([{ id, name, url, glyph, accent, organ }]);
 *   el.setSpeed(0.2);
 *   el.setEntityState('glitch');  // 'idle' | 'resonant' | 'glitch'
 *
 * Attributes (reactive):
 *   count  : number of doors (default 6; ignored once setDoors() supplies a set)
 *   speed  : orbit speed factor (default 1.0)
 *
 * Events (bubbles + composed):
 *   rabble-doors-enter : pointer/focus enters a door; detail: { id, name, url }
 *   rabble-doors-leave : pointer/focus leaves a door
 *   rabble-doors-trace : every door has been visited; detail: { count }
 *
 * Methods:
 *   setDoors(portals[])  : [{ id, name, url, glyph, accent, organ }]
 *   setSpeed(factor)
 *   setEntityState(state): 'idle' | 'resonant' | 'glitch'
 */

// One door per organ. Poles alternate cyan and magenta; violet is reserved for the active door.
const DEFAULT_ORGANS = ['Aether', 'NeBuLA', 'sCoRE', 'OS', 'Pocket', 'World'];
const POLES = ['--rabble-cyan', '--rabble-magenta'];

function defaultDoors(n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    out.push({
      id:     'door-' + i,
      name:   DEFAULT_ORGANS[i] || '',
      url:    '#',
      accent: POLES[i % POLES.length],
      organ:  DEFAULT_ORGANS[i] || '',
    });
  }
  return out;
}

import { REGISTRY } from '../registry/entity.generated.js';
const EYE_FILL = REGISTRY.base.colour.eye_fill;

class RaBbLEDoorsElement extends HTMLElement {
  static get observedAttributes() { return ['count', 'speed']; }

  connectedCallback() {
    if (this._connected) return;
    this._connected = true;

    this.style.display  = this.style.display || 'block';
    this.style.position = 'relative';
    this.style.overflow = this.style.overflow || 'visible';
    this.setAttribute('aria-label', 'rabble-doors orbit');

    this._slow       = 1;
    this._slowTarget = parseFloat(this.getAttribute('speed'));
    if (isNaN(this._slowTarget)) this._slowTarget = 1;
    this._entityState  = 'idle';
    this._visited      = {};
    this._traced       = false;
    this._lastTs       = performance.now();
    this._running      = true;
    this._prefersStill = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const n = parseInt(this.getAttribute('count'), 10);
    const portals = this._pendingDoors || defaultDoors(isNaN(n) ? 6 : n);
    this._pendingDoors = null;
    this._build(portals);
    this._animate(performance.now());
  }

  disconnectedCallback() {
    this._running = false;
    if (this._rafId) cancelAnimationFrame(this._rafId);
    this._connected = false;
    if (this._core) { this._core.remove(); this._core = null; }
  }

  attributeChangedCallback(name, _old, val) {
    if (name === 'speed') {
      const f = parseFloat(val);
      if (!isNaN(f)) this._slowTarget = f;
    } else if (name === 'count' && this._connected && !this._userDoors) {
      const n = parseInt(val, 10);
      if (!isNaN(n)) this._build(defaultDoors(n));
    }
  }

  _build(portals) {
    // Tear down any prior doors
    if (this._nodes) this._nodes.forEach(nd => nd.el.remove());
    this._nodes   = [];
    this._visited = {};
    this._traced  = false;

    if (!this._core) this._core = this._buildCore();
    const N = portals.length;
    portals.forEach((p, i) => {
      const a = document.createElement('a');
      a.className = 'rabble-door';
      a.href = p.url || '#';
      a.id = 'rabble-door-' + p.id;
      a.setAttribute('aria-label', p.name + (p.organ ? ': ' + p.organ : ''));
      a.style.cssText =
        'position:absolute;left:0;top:0;display:flex;flex-direction:column;' +
        'align-items:center;gap:6px;text-decoration:none;will-change:transform,opacity;';
      const accent = 'var(' + (p.accent || '--rabble-magenta') + ')';
      a.style.setProperty('--rabble-door-accent', accent);
      // A door is a portal slit like the entity's: flat ellipse, void fill, pole outline. No glyph, no glow at rest.
      a.innerHTML =
        '<span class="rabble-door-orb" aria-hidden="true" style="display:block;width:54px;height:18px;' +
        'border-radius:50%;box-sizing:border-box;border:1.5px solid ' + accent + ';' +
        'background:var(--rabble-bg);transition:border-color .2s,box-shadow .2s;"></span>' +
        '<span class="rabble-door-label" style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;' +
        'color:var(--rabble-text);white-space:nowrap;font-family:var(--rabble-font-mono,ui-monospace,monospace);">' +
        (p.name || '') + '</span>';
      const orb = a.firstChild;
      const light = (on) => {
        // Violet marks the active door; the glow exists only while it is active.
        orb.style.borderColor = on ? 'var(--rabble-violet)' : accent;
        orb.style.boxShadow = on ? '0 0 14px color-mix(in srgb, var(--rabble-violet) 55%, transparent)' : 'none';
      };

      const onIn = () => {
        light(true);
        this._slowTarget = 0.08;
        this.dispatchEvent(new CustomEvent('rabble-doors-enter', {
          bubbles: true, composed: true, detail: { id: p.id, name: p.name, url: p.url },
        }));
        if (!this._visited[p.id]) { this._visited[p.id] = true; this._checkTrace(N); }
      };
      const onOut = () => {
        light(false);
        this._slowTarget = parseFloat(this.getAttribute('speed'));
        if (isNaN(this._slowTarget)) this._slowTarget = 1;
        this.dispatchEvent(new CustomEvent('rabble-doors-leave', { bubbles: true, composed: true }));
      };
      a.addEventListener('mouseenter', onIn);
      a.addEventListener('focus', onIn);
      a.addEventListener('mouseleave', onOut);
      a.addEventListener('blur', onOut);

      this.appendChild(a);
      this._nodes.push({
        el: a,
        portal: p,
        theta: (Math.PI * 2 / N) * i - Math.PI / 2,
        omega: 0.05 + 0.011 * (N - i),  // inner doors move faster
        ring:  0.55 + 0.085 * i,        // radius ladder
        _zi: null, _op: null,
      });
    });
  }

  // The core is the entity's portal pair: cyan portal above the left eye, magenta below the right, white eyes, no pupils.
  _buildCore() {
    const c = document.createElement('div');
    c.setAttribute('aria-hidden', 'true');
    c.style.cssText = 'position:absolute;left:50%;top:50%;width:144px;height:96px;transform:translate(-50%,-50%);z-index:20;pointer-events:none;';
    c.innerHTML =
      '<svg viewBox="0 0 96 64" width="144" height="96">' +
      '<ellipse cx="38" cy="14" rx="17" ry="4.5" style="fill:var(--rabble-bg);stroke:var(--rabble-cyan)" stroke-width="1.2"/>' +
      '<ellipse cx="58" cy="50" rx="17" ry="4.5" style="fill:var(--rabble-bg);stroke:var(--rabble-magenta)" stroke-width="1.2"/>' +
      '<ellipse cx="38" cy="32" rx="6" ry="16" fill="' + EYE_FILL + '" style="stroke:var(--rabble-cyan)" stroke-width="1.4"/>' +
      '<ellipse cx="58" cy="32" rx="6" ry="16" fill="' + EYE_FILL + '" style="stroke:var(--rabble-magenta)" stroke-width="1.4"/>' +
      '</svg>';
    this.appendChild(c);
    return c;
  }

  _checkTrace(N) {
    if (this._traced) return;
    if (Object.keys(this._visited).length < N) return;
    this._traced = true;
    this.dispatchEvent(new CustomEvent('rabble-doors-trace', {
      bubbles: true, composed: true, detail: { count: N },
    }));
  }

  _layout(dt) {
    const w  = this.clientWidth  || window.innerWidth;
    const h  = this.clientHeight || window.innerHeight;
    const cx = w / 2, cy = h / 2;
    const base = Math.min(w * 0.40, h * 0.55);

    this._slow += (this._slowTarget - this._slow) * 0.06;
    const glitching = this._entityState === 'glitch';

    for (let i = 0; i < this._nodes.length; i++) {
      const n = this._nodes[i];
      if (!this._prefersStill) {
        const wob = glitching ? Math.sin(performance.now() * 0.02 + i) * 0.06 : 0;
        n.theta += (n.omega * this._slow + wob) * dt;
      }
      const r = base * n.ring;
      const x = cx + Math.cos(n.theta) * r;
      const y = cy + Math.sin(n.theta) * r * 0.42;   // squashed plane: cosmic disc
      const depth = (Math.sin(n.theta) + 1) / 2;       // 0 = behind, 1 = in front
      const scale = 0.78 + depth * 0.30;

      n.el.style.transform =
        'translate3d(' + (x | 0) + 'px,' + (y | 0) + 'px,0) translate(-50%,-50%) scale(' + scale.toFixed(3) + ')';
      const zi = depth > 0.5 ? 30 : 10;
      if (n._zi !== zi) { n._zi = zi; n.el.style.zIndex = zi; }
      const op = (0.55 + depth * 0.45).toFixed(2);
      if (n._op !== op) { n._op = op; n.el.style.opacity = op; }
    }
  }

  _animate(ts) {
    if (!this._running) return;
    this._rafId = requestAnimationFrame((t) => this._animate(t));
    const dt = Math.min((ts - this._lastTs) / 16.6667, 3);  // frames elapsed, capped
    this._lastTs = ts;
    this._layout(dt);
  }

  /** @param {Array<{id:string,name:string,url:string,glyph:string,accent:string,organ:string}>} portals */
  setDoors(portals) {
    if (!Array.isArray(portals) || !portals.length) return;
    this._userDoors = true;
    if (this._connected) this._build(portals);
    else this._pendingDoors = portals;
  }

  /** @param {number} factor */
  setSpeed(factor) {
    const f = parseFloat(factor);
    if (!isNaN(f)) { this._slowTarget = f; this.setAttribute('speed', String(f)); }
  }

  /** @param {'idle'|'resonant'|'glitch'} state */
  setEntityState(state) {
    this._entityState = String(state || 'idle').toLowerCase();
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('rabble-doors')) {
  customElements.define('rabble-doors', RaBbLEDoorsElement);
}
