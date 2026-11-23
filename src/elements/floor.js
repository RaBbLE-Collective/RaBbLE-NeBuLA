/**
 * elements/floor.js: <rabble-floor> custom element
 *
 * Three.js Grimoire floor: entity eye (ellipse meshes), portal arcs (ring lines),
 * knowledge-graph edges, bilinear color field (magenta→pink→cyan→violet).
 * Three.js r160 lazy-loaded from CDN.
 *
 * Usage:
 *   <rabble-floor zoom="1" pan-x="0" pan-y="0"></rabble-floor>
 *   el.setData({ docs, kinds, seals, memberUV });
 *
 * Events (bubbles + composed):
 *   rabble-floor-ready      : emitted after Three.js scene mounts
 *   rabble-floor-select     : emitted on node selection; detail: { owner }
 *
 * Public methods (proxied from internal scene API):
 *   setData(data)           : { docs[], kinds[], seals{}, memberUV{} }
 *   focusOwner(ownerKey)
 *   traceOwner(ownerKey)
 *   narrateRandom(ownerKey?)
 *   ownerScreenPos(ownerKey)
 *   resetView()
 *   owners()
 *   centerScreenPos()
 *   onSelect(cb)            : cb(ownerKey) on node selection
 */
import { GraphSceneElement } from './_graph-scene.js';

class RaBbLEFloorElement extends GraphSceneElement {
  static get observedAttributes() { return ['zoom', 'pan-x', 'pan-y']; }

  get names() { return { label: 'floor-graph-label', visible: 'floor-label-visible', hover: 'floor-label-hover' }; }

  onEmit(type, node) {
    if (type !== 'select') return;
    try { this._selectCb?.(node.doc.owner); } catch { /* a host callback must not break the scene */ }
    this._fire('select', { owner: node.doc.owner });
  }

  onMount() { for (const n of RaBbLEFloorElement.observedAttributes) this._applyView(n, this.getAttribute(n)); }

  attributeChangedCallback(name, _old, val) { this._applyView(name, val); }

  _applyView(name, val) {
    const f = parseFloat(val);
    if (!this._api || isNaN(f)) return;
    if (name === 'zoom')  this._api.setZoom(f);
    if (name === 'pan-x') this._api.setPan(f, null);
    if (name === 'pan-y') this._api.setPan(null, f);
  }

  onSelect(cb)     { this._selectCb = cb; }
  traceOwner(k)    { return super.traceOwner(k)?.owner ?? null; }
  narrateRandom(k) { const d = super.narrateRandom(k); return d ? d.summary || d.name : null; }
}

if (typeof customElements !== 'undefined' && !customElements.get('rabble-floor')) {
  customElements.define('rabble-floor', RaBbLEFloorElement);
}
