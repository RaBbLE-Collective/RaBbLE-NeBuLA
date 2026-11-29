/**
 * high-entropy/_app.js: runs a page-shaped experiment as a custom element.
 *
 * The experiment gets a stand-in for the page: `document` looks things up in this element's shadow root,
 * and every frame, timer, listener and audio context it starts is tracked and stopped on disconnect.
 */
import { ensureThree } from '../utils/three-loader.js';
import { withOrbit } from './_three-compat.js';

const loadedFonts = new Set();
function loadFonts(list) {
  for (const href of list) {
    if (loadedFonts.has(href)) continue;
    loadedFonts.add(href);
    document.head.appendChild(Object.assign(document.createElement('link'), { rel: 'stylesheet', href }));
  }
}

function makeEnv(host, root, app, THREE) {
  const stops = new Set();
  let live = true;
  const listen = (target) => (type, fn, opt) => { target.addEventListener(type, fn, opt); stops.add(() => target.removeEventListener(type, fn, opt)); };
  const frames = new Set(), timers = new Set(), audio = new Set();
  const raf = (fn) => { if (!live) return 0; const id = requestAnimationFrame((t) => { frames.delete(id); if (live) fn(t); }); frames.add(id); return id; };
  const caf = (id) => { frames.delete(id); cancelAnimationFrame(id); };
  const later = (start) => (fn, ms, ...a) => { const id = start(() => { if (live) fn(...a); }, ms); timers.add(id); return id; };
  const watchers = new Set();
  const watched = (Base) => class extends Base { constructor(fn, ...a) { super((...x) => { if (live) fn(...x); }, ...a); watchers.add(this); } };
  const Audio = window.AudioContext && class extends window.AudioContext { constructor(...a) { super(...a); audio.add(this); } };

  const own = {
    getElementById: (id) => root.getElementById(id),
    querySelector: (s) => root.querySelector(s),
    querySelectorAll: (s) => root.querySelectorAll(s),
    addEventListener: listen(document),
    removeEventListener: (...a) => document.removeEventListener(...a),
    body: app, documentElement: host, activeElement: null,
  };
  const proxy = (real, over) => new Proxy(over, {
    get(o, k) {
      if (k === 'activeElement' && 'activeElement' in o) return root.activeElement;
      if (k in o) return o[k];
      const v = real[k];
      // methods need their real receiver; constructors (ResizeObserver...) must stay constructors
      return typeof v === 'function' && !/^[A-Z]/.test(String(k)) ? v.bind(real) : v;
    },
    set(_o, k, v) { over[k] = v; return true; },
    has: (o, k) => k in o || k in real,
  });
  const doc = proxy(document, own);
  const win = proxy(window, {
    document: doc, THREE, AudioContext: Audio, webkitAudioContext: Audio, claude: undefined,
    ResizeObserver: watched(ResizeObserver), IntersectionObserver: watched(IntersectionObserver), MutationObserver: watched(MutationObserver),
    addEventListener: listen(window), removeEventListener: (...a) => window.removeEventListener(...a),
    requestAnimationFrame: raf, cancelAnimationFrame: caf,
    get innerWidth() { return host.clientWidth; }, get innerHeight() { return host.clientHeight; },
  });
  // an experiment that listens for window resize must also hear its element resize
  const resized = new ResizeObserver(() => window.dispatchEvent(new Event('resize')));
  resized.observe(host);

  return {
    env: {
      document: doc, window: win, THREE, AudioContext: Audio,
      requestAnimationFrame: raf, cancelAnimationFrame: caf,
      addEventListener: win.addEventListener, removeEventListener: win.removeEventListener,
      ResizeObserver: win.ResizeObserver, IntersectionObserver: win.IntersectionObserver, MutationObserver: win.MutationObserver,
      setTimeout: later(setTimeout), setInterval: later(setInterval), clearTimeout, clearInterval,
    },
    stop() {
      live = false;
      resized.disconnect();
      watchers.forEach((w) => w.disconnect());
      stops.forEach((f) => f());
      frames.forEach((id) => cancelAnimationFrame(id));
      timers.forEach((id) => { clearTimeout(id); clearInterval(id); });
      audio.forEach((a) => a.close().catch(() => {}));
      for (const cv of root.querySelectorAll('canvas')) {
        const gl = cv.getContext('webgl2') || cv.getContext('webgl');   // null for a 2D canvas
        gl?.getExtension('WEBGL_lose_context')?.loseContext();
      }
    },
  };
}

/** @param {string} tag  @param {{css:string, html:string, run:(env)=>void, three?:boolean, fonts?:string[], data?:Record<string,string>}} app */
export function defineApp(tag, { css, html, run, three = false, fonts = [], data = {} }) {
  if (typeof customElements === 'undefined' || customElements.get(tag)) return;
  customElements.define(tag, class extends HTMLElement {
    async connectedCallback() {
      loadFonts(fonts);
      const root = this.shadowRoot || this.attachShadow({ mode: 'open' });
      const blobs = Object.entries(data).map(([id, json]) => `<script type="application/json" id="${id}">${json}</script>`).join('');
      root.innerHTML = `<style>
:host { display: block; position: relative; overflow: hidden; contain: strict; container-type: size; width: 100%; height: 100%; }
.he-page { position: absolute; inset: 0; overflow: auto; }
[hidden]:not([hidden=until-found i]) { display: none !important; }
${css}</style><div class="he-page">${html}</div>${blobs}`;
      const THREE = three ? withOrbit(await ensureThree()) : undefined;
      if (!this.isConnected) return;
      this._page = makeEnv(this, root, root.querySelector(".he-page"), THREE);
      run(this._page.env);
      this.dispatchEvent(new CustomEvent('nebula-ready', { bubbles: true, composed: true }));
    }
    disconnectedCallback() { this._page?.stop(); this._page = null; if (this.shadowRoot) this.shadowRoot.innerHTML = ''; }
  });
}
