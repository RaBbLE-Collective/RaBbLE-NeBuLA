/**
 * elements/graph.js: <rabble-graph> custom element
 *
 * Cosmic Grimoire knowledge graph: entity eyes + portals + force-directed graph.
 * Self-contained: no external DOM hooks required. Three.js r160 lazy-loaded from CDN.
 *
 * Usage:
 *   <rabble-graph></rabble-graph>
 *   el.setData({ docs, kinds, seals, memberUV });
 *   el.zoomIn(); el.zoomOut(); el.resetView();
 *
 * Events (bubbles + composed):
 *   rabble-graph-ready   : after scene is mounted
 *   rabble-graph-select  : on node selection; detail: { doc, kind, seal, col }
 *   rabble-graph-deselect: on deselection
 *
 * Public methods:
 *   setData(data)        : { docs[], kinds[], seals{}, memberUV{} }
 *   zoomIn()
 *   zoomOut()
 *   resetView()
 *   focusOwner(ownerKey)
 *   narrateRandom(ownerKey?)
 *   owners()
 */
import { GraphSceneElement } from './_graph-scene.js';

class RaBbLEGraphElement extends GraphSceneElement {
  get names() { return { label: 'graph-label', visible: 'label-visible', hover: 'label-hover' }; }

  onEmit(type, node) {
    if (type === 'deselect') return this._fire('deselect', {});
    const { kinds, seals } = this._data, doc = node.doc;
    const kind = (Array.isArray(kinds) && kinds.find((k) => k.id === doc.kind)) || {};
    this._fire('select', { doc, kind, seal: seals?.[doc.seal] || {}, col: node.col });
  }

  zoomIn()  { this._api?.zoomBy(1.25); }
  zoomOut() { this._api?.zoomBy(1 / 1.25); }
}

if (typeof customElements !== 'undefined' && !customElements.get('rabble-graph')) {
  customElements.define('rabble-graph', RaBbLEGraphElement);
}
