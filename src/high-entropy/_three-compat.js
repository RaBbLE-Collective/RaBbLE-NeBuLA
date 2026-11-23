/**
 * high-entropy/_three-compat.js: lets code written for Three r128 to r149 run on NeBuLA's single pinned copy (0.160).
 *
 * Those versions had no colour management and older light units, so a hex renders exactly as written. OrbitControls is
 * no longer in the UMD build; the small one here covers what the experiments use: drag, wheel, pinch, damping, limits.
 */
let compat = null;

export function withOrbit(THREE) {
  if (compat) return compat;
  THREE.ColorManagement.enabled = false;

  class WebGLRenderer extends THREE.WebGLRenderer {
    constructor(p) { super(p); this.outputColorSpace = THREE.LinearSRGBColorSpace; this.useLegacyLights = true; }
  }

  class OrbitControls {
    constructor(camera, dom) {
      Object.assign(this, { camera, dom, target: new THREE.Vector3(), enableDamping: false, dampingFactor: 0.05, enablePan: true, minDistance: 0, maxDistance: Infinity, minPolarAngle: 0, maxPolarAngle: Math.PI });
      this._d = new THREE.Spherical(0, 0, 0); this._zoom = 1; this._s = new THREE.Spherical(); this._o = new THREE.Vector3();
      const pts = new Map(); let pinch = 0;
      dom.style.touchAction = 'none';
      dom.addEventListener('pointerdown', (e) => { dom.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); pinch = 0; });
      dom.addEventListener('pointermove', (e) => {
        const p = pts.get(e.pointerId);
        if (!p) return;
        const dx = e.clientX - p[0], dy = e.clientY - p[1];
        pts.set(e.pointerId, [e.clientX, e.clientY]);
        if (pts.size === 2) {
          const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
          if (pinch) this._zoom *= pinch / d;
          pinch = d;
        } else {
          const k = 2 * Math.PI / (dom.clientHeight || 1);
          this._d.theta -= dx * k; this._d.phi -= dy * k;
        }
      });
      const up = (e) => { pts.delete(e.pointerId); pinch = 0; };
      dom.addEventListener('pointerup', up); dom.addEventListener('pointercancel', up);
      dom.addEventListener('wheel', (e) => { e.preventDefault(); this._zoom *= e.deltaY > 0 ? 1.05 : 0.95; }, { passive: false });
    }
    update() {
      const s = this._s, o = this._o.copy(this.camera.position).sub(this.target);
      s.setFromVector3(o);
      const k = this.enableDamping ? this.dampingFactor : 1;
      s.theta += this._d.theta * k; s.phi += this._d.phi * k;
      s.phi = Math.max(this.minPolarAngle + 1e-4, Math.min(this.maxPolarAngle, s.phi));
      s.radius = Math.max(this.minDistance, Math.min(this.maxDistance, s.radius * this._zoom));
      this._zoom = 1;
      this._d.theta *= 1 - k; this._d.phi *= 1 - k;
      this.camera.position.copy(this.target).add(o.setFromSpherical(s));
      this.camera.lookAt(this.target);
    }
  }

  compat = { ...THREE, WebGLRenderer, OrbitControls };
  return compat;
}
