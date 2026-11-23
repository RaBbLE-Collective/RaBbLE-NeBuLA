/**
 * elements/_graph-shared.js: what <rabble-floor> and <rabble-graph> have in common.
 *
 * Owner colour poles, seeded layout, node size and shape, label style: everything that
 * decides how a node looks. The scene around them (camera, forces, pointer) is _graph-scene.js.
 */
import { resolvePalette, seeded } from '../effects/_palette.js';
import { REGISTRY } from '../registry/entity.generated.js';

export const PAL = resolvePalette();
export const N = (hex) => parseInt(hex.slice(1), 16);
const RGB = (hex) => [N(hex) >> 16, (N(hex) >> 8) & 255, N(hex) & 255];
export const EYE_FILL = N(REGISTRY.base.colour.eye_fill);

// Palette corners for the bilinear colour field: magenta (0,0), pink (1,0), cyan (0,1), violet (1,1)
const C00 = RGB(PAL.magenta), C10 = RGB(PAL.pink), C01 = RGB(PAL.cyan), C11 = RGB(PAL.violet);

/** Owners take the nearest palette pole, not a blend: a cyan-violet mix lands on an off-palette blue. */
export function bilinearRGB(u, v) {
  const c = [[C00, 0, 0], [C10, 1, 0], [C01, 0, 1], [C11, 1, 1]]
    .map(([rgb, cu, cv]) => [rgb, (u - cu) ** 2 + (v - cv) ** 2])
    .sort((a, b) => a[1] - b[1])[0][0];
  return { hex: (c[0] << 16) | (c[1] << 8) | c[2], css: `rgb(${c[0]},${c[1]},${c[2]})` };
}

/** Idle halo is off: glow belongs to the hovered, selected or traced node only. */
export const HALO_IDLE = 0;

/** Shape by kind: circle, square, diamond. Kind order comes from data.kinds. */
const SHAPES = [{ segs: 24, rot: 0 }, { segs: 4, rot: Math.PI / 4 }, { segs: 4, rot: 0 }];

/** Degree per doc id from the edge list: the weight when a doc carries none. */
export function degrees(edges) {
  const d = {};
  for (const [a, b] of edges) { d[a] = (d[a] || 0) + 1; d[b] = (d[b] || 0) + 1; }
  return d;
}

/**
 * One node: seeded position (owner sector plus a fixed jitter), size by weight, shape by kind.
 * @returns {{x,y,r,haloR,mesh,hMesh,col}}
 */
export function makeNode(THREE, scene, doc, i, ctx) {
  const { rnd, memberUV, ownerColor, exclusion, weightOf, maxW, kindIndex } = ctx;
  const uv = memberUV[doc.owner] || [0.5, 0.5];
  const sector = Math.atan2(uv[1] - 0.5, uv[0] - 0.5);
  const angle = sector + (rnd() - 0.5) * 0.9;
  const spread = exclusion + 70 + rnd() * 160;
  const x = Math.cos(angle) * spread, y = Math.sin(angle) * spread;
  const col = ownerColor(doc.owner);
  const w = Math.max(0, weightOf(doc)) / (maxW || 1);
  const r = 6 + 10 * Math.pow(Math.min(1, w), 0.7);
  const haloR = r * 2;
  const sh = SHAPES[kindIndex(doc.kind) % SHAPES.length];
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(r, sh.segs, sh.rot),
    new THREE.MeshBasicMaterial({ color: col.hex, transparent: true, opacity: 0.95 }),
  );
  mesh.position.set(x, y, 0); mesh.renderOrder = 1; scene.add(mesh);
  const hMesh = new THREE.Mesh(
    new THREE.CircleGeometry(haloR, 24),
    new THREE.MeshBasicMaterial({ color: col.hex, transparent: true, opacity: HALO_IDLE, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  hMesh.position.set(x, y, 0); hMesh.renderOrder = 0; scene.add(hMesh);
  return { x, y, r, haloR, mesh, hMesh, col };
}

export function seededLayout(seed = 356) { return seeded(seed); }

/** Label rules, zero specificity so a host stylesheet (World) still wins. */
export function injectLabelStyle(base, visible, hover) {
  const id = 'rbl-graph-label-style-' + base;
  if (typeof document === 'undefined' || document.getElementById(id)) return;
  const st = document.createElement('style');
  st.id = id;
  st.textContent =
    `:where(.${base}){position:absolute;transform:translateX(-50%);white-space:nowrap;` +
    `font:11px/1 var(--rabble-font-mono,ui-monospace,monospace);letter-spacing:.08em;text-transform:uppercase;` +
    `color:var(--rabble-muted);opacity:0;transition:opacity .4s,color .2s}` +
    `:where(.${visible}){opacity:.85}:where(.${hover}){color:var(--rabble-text);opacity:1}`;
  document.head.appendChild(st);
}
