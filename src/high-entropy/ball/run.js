/**
 * high-entropy/ball/run.js: moved from RaBbLE-Xperimental (drop 20261020-rabble-ball), body unchanged (S358), poles on the palette (S359).
 * `env` stands in for the page: document is the element's shadow root, and timers, listeners and audio stop with it.
 */
export function run({ document, window, requestAnimationFrame, cancelAnimationFrame, addEventListener, removeEventListener, setTimeout, setInterval, clearTimeout, clearInterval, THREE, AudioContext, ResizeObserver, IntersectionObserver, MutationObserver }) {
(function () {
  if (!window.THREE) { document.getElementById('err').hidden = false; return; }
  const CYAN = new THREE.Color('#00f5ff');
  const MAG = new THREE.Color('#ff2d9b');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const stage = document.getElementById('stage');
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false }); }
  catch (e) { document.getElementById('err').hidden = false; return; }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setClearColor(0x07080d);
  renderer.localClippingEnabled = true;
  // No color conversion: every hex in this file renders exactly as written, so the poles match the live
  // entity (#00f5ff, #ff2d9b). Lighting is set for this.
  renderer.outputEncoding = THREE.LinearEncoding;
  stage.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x07080d, 6, 14);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 50);
  camera.position.set(1.0, 1.3, 4.4);
  const controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0.05, 0);
  controls.enableDamping = true;
  controls.minDistance = 2.2; controls.maxDistance = 9;
  controls.maxPolarAngle = Math.PI * 0.62;
  controls.enablePan = false;

  // Lights
  scene.add(new THREE.HemisphereLight(0xdfe6ff, 0x2a2030, 0.75));
  const key = new THREE.DirectionalLight(0xffffff, 0.7); key.position.set(3, 5, 4); scene.add(key);
  const rim = new THREE.DirectionalLight(0x9fdcff, 0.5); rim.position.set(-4, 2, -3); scene.add(rim);
  const glowC = new THREE.PointLight(0x00f5ff, 0.9, 2.2); glowC.position.set(0.6, -0.75, 0.4); scene.add(glowC);
  const glowM = new THREE.PointLight(0xff2d9b, 0.9, 2.2); glowM.position.set(-0.6, -0.75, -0.4); scene.add(glowM);

  // Fresnel shader (shell + dome)
  function fresnelMat(color, power, intensity, opts) {
    opts = opts || {};
    return new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: color.clone() }, uColor2: { value: (opts.color2 || color).clone() },
        uPow: { value: power }, uInt: { value: intensity }, uTime: { value: 0 },
        uScan: { value: opts.scan ? 1 : 0 }, uFade: { value: 1 }
      },
      vertexShader: `
        varying vec3 vN; varying vec3 vV; varying float vY;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position,1.0);
          vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vY = position.y;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform vec3 uColor; uniform vec3 uColor2; uniform float uPow; uniform float uInt;
        uniform float uTime; uniform float uScan; uniform float uFade;
        varying vec3 vN; varying vec3 vV; varying float vY;
        void main(){
          float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), uPow);
          vec3 c = mix(uColor2, uColor, smoothstep(0.0, 0.6, vY));
          float s = uScan * (0.02 + 0.05 * step(0.82, fract(vY * 34.0 - uTime * 0.6)));
          float a = (f * uInt + s) * uFade;
          gl_FragColor = vec4(c * a, a);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
    });
  }

  const root = new THREE.Group(); scene.add(root);

  // ---------- Outer rolling sphere ----------
  const shellGroup = new THREE.Group(); root.add(shellGroup);
  // two hemispheres, so the exploded view can split the shell open
  const shellFres = fresnelMat(new THREE.Color('#cfe8ff'), 2.6, 0.75);
  const shellGloss = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0, roughness: 0.05, transparent: true, opacity: 0.07, depthWrite: false });
  const shellTop = new THREE.Group(), shellBot = new THREE.Group(); shellGroup.add(shellTop, shellBot);
  [[shellTop, 0], [shellBot, Math.PI / 2]].forEach(([g, th]) => {
    const geo = new THREE.SphereGeometry(1, 72, 24, 0, Math.PI * 2, th, Math.PI / 2);
    g.add(new THREE.Mesh(geo, shellFres)); g.add(new THREE.Mesh(geo, shellGloss));
    const lip = new THREE.Mesh(new THREE.TorusGeometry(1, 0.006, 6, 128), new THREE.MeshBasicMaterial({ color: 0xbfd6ff, transparent: true, opacity: 0.35, depthWrite: false }));
    lip.rotation.x = Math.PI / 2; g.add(lip);
  });
  // faint seam lines so rolling reads (no depth writes, or they cut lines through the entity inside)
  const seams = [];
  const seamMat = new THREE.LineBasicMaterial({ color: 0xbfd6ff, transparent: true, opacity: 0.14, depthWrite: false });
  for (let i = 0; i < 3; i++) {
    const pts = []; for (let a = 0; a <= 128; a++) { const t = a / 128 * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(t), Math.sin(t), 0).multiplyScalar(1.002)); }
    const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), seamMat);
    l.rotation.y = i * Math.PI / 3; shellGroup.add(l); seams.push(l);
  }

  // ---------- Inner chassis ----------
  const inner = new THREE.Group(); root.add(inner);
  const LEAN = 0.34; // max chassis lean (about 20 degrees) at top speed
  let leanX = 0;
  const white = new THREE.MeshStandardMaterial({ color: 0xf2f3f7, roughness: 0.38, metalness: 0.05 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x15161c, roughness: 0.5, metalness: 0.3 });
  // Proportions follow the sketch: the plate sits high (about 30% of the radius
  // above center), the body below fills most of the shell, the dome is a cap on top.
  const R = 0.93;            // body sphere radius
  const PB = 0.28;           // plate underside height
  const PT = PB + 0.05;      // plate top height
  const PR = 0.93;           // plate radius: nearly the shell's width, as in the sketch
  const th0 = Math.acos(PB / R);
  const bowl = new THREE.Mesh(new THREE.SphereGeometry(R, 72, 40, 0, Math.PI * 2, th0, Math.PI - th0), white);
  inner.add(bowl);

  // equator plate (holds the OLED ring and dome)
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(PR, PR * 0.97, PT - PB, 96), white);
  plate.position.y = (PB + PT) / 2; inner.add(plate);
  const plateEdge = new THREE.Mesh(new THREE.TorusGeometry(PR, 0.012, 10, 128), new THREE.MeshStandardMaterial({ color: 0x2a2b34, roughness: .4 }));
  plateEdge.rotation.x = Math.PI / 2; plateEdge.position.y = PT; inner.add(plateEdge);

  // Circular OLED ring (animated canvas)
  const oc = document.createElement('canvas'); oc.width = oc.height = 512;
  const og = oc.getContext('2d');
  const oledTex = new THREE.CanvasTexture(oc); 
  const OUT = 0.86, IN = 0.61;
  const oled = new THREE.Mesh(new THREE.RingGeometry(IN, OUT, 128, 1), new THREE.MeshBasicMaterial({ map: oledTex, transparent: true }));
  oled.rotation.x = -Math.PI / 2; oled.position.y = PT + 0.0015; inner.add(oled);
  const oledBezel = new THREE.Mesh(new THREE.RingGeometry(IN - 0.012, OUT + 0.01, 128, 1), new THREE.MeshStandardMaterial({ color: 0x0b0c10, roughness: 0.2 }));
  oledBezel.rotation.x = -Math.PI / 2; oledBezel.position.y = PT + 0.001; inner.add(oledBezel);
  function drawOLED(t) {
    const c = 256, ro = 256, ri = 256 * IN / OUT;
    og.clearRect(0, 0, 512, 512);
    og.fillStyle = '#04050a'; og.beginPath(); og.arc(c, c, ro, 0, Math.PI * 2); og.arc(c, c, ri, 0, Math.PI * 2, true); og.fill();
    // ticks
    for (let i = 0; i < 96; i++) {
      const a = i / 96 * Math.PI * 2 + t * 0.15;
      const long = i % 8 === 0;
      og.strokeStyle = long ? 'rgba(233,234,242,.55)' : 'rgba(233,234,242,.18)';
      og.lineWidth = long ? 3 : 2;
      og.beginPath();
      og.moveTo(c + Math.cos(a) * (ro - 10), c + Math.sin(a) * (ro - 10));
      og.lineTo(c + Math.cos(a) * (ro - (long ? 30 : 20)), c + Math.sin(a) * (ro - (long ? 30 : 20)));
      og.stroke();
    }
    // opposed sweeps: cyan and magenta always 180 deg apart
    const rm = (ro + ri) / 2 - 6, w = 14;
    const base = t * 0.9;
    [[CYAN, 0], [MAG, Math.PI]].forEach(([col, off]) => {
      const g = og.createConicGradient ? og.createConicGradient(base + off - 1.1, c, c) : null;
      og.lineWidth = w; og.lineCap = 'round';
      og.strokeStyle = '#' + col.getHexString();
      og.shadowColor = og.strokeStyle; og.shadowBlur = 18;
      og.beginPath(); og.arc(c, c, rm, base + off - 1.0, base + off); og.stroke();
      og.shadowBlur = 0;
    });
    // inner hairline
    og.strokeStyle = 'rgba(92,200,236,.35)'; og.lineWidth = 2;
    og.beginPath(); og.arc(c, c, ri + 8, 0, Math.PI * 2); og.stroke();
    oledTex.needsUpdate = true;
  }

  // Gutter + roller balls + underglow
  const gutterY = -0.44;
  const gutterR = Math.sqrt(R * R - gutterY * gutterY);
  const groove = new THREE.Mesh(new THREE.TorusGeometry(gutterR, 0.05, 16, 160), dark);
  groove.rotation.x = Math.PI / 2; groove.position.y = gutterY; inner.add(groove);
  const balls = new THREE.Group(); balls.position.y = gutterY; inner.add(balls);
  const ballMat = new THREE.MeshStandardMaterial({ color: 0xd9dbe3, roughness: 0.15, metalness: 0.9 });
  const N = 36, ballR = 0.042;
  const ballGeo = new THREE.SphereGeometry(ballR, 20, 14);
  const ledGeo = new THREE.SphereGeometry(0.016, 10, 8);
  const ledC = new THREE.MeshBasicMaterial({ color: CYAN }), ledM = new THREE.MeshBasicMaterial({ color: MAG });
  const ballMeshes = [];
  for (let i = 0; i < N; i++) {
    const a = i / N * Math.PI * 2;
    const b = new THREE.Mesh(ballGeo, ballMat);
    b.position.set(Math.cos(a) * (gutterR + 0.02), 0, Math.sin(a) * (gutterR + 0.02));
    balls.add(b); ballMeshes.push(b);
    const a2 = a + Math.PI / N;
    const led = new THREE.Mesh(ledGeo, i % 2 ? ledM : ledC);
    led.position.set(Math.cos(a2) * (gutterR + 0.03), -0.035, Math.sin(a2) * (gutterR + 0.03));
    balls.add(led);
  }
  // underglow halo
  const halo = new THREE.Mesh(new THREE.TorusGeometry(gutterR + 0.03, 0.05, 12, 160),
    fresnelMat(CYAN, 0.6, 0.5, { color2: MAG }));
  halo.rotation.x = Math.PI / 2; halo.position.y = gutterY - 0.03; inner.add(halo);

  // Equator trim band (where the cameras sit)
  const bandY = 0;      // camera ring centered on the sphere's equator
  const bandR = Math.sqrt(R * R - bandY * bandY);
  // Camera ring: a light band whose color flows cyan to magenta around the body,
  // with two glowing orbs (one per pole) chasing each other along it.
  const bandU = { uTime: { value: 0 }, uA: { value: CYAN.clone() }, uB: { value: MAG.clone() } };
  const bandShader = (alpha) => new THREE.ShaderMaterial({
    uniforms: Object.assign({ uAlpha: { value: alpha } }, bandU),
    vertexShader: 'varying float vAng; void main(){ vAng = atan(position.y, position.x); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uTime; uniform vec3 uA; uniform vec3 uB; uniform float uAlpha; varying float vAng;
      void main(){
        float f = 0.5 + 0.5 * sin(vAng * 2.0 - uTime * 1.6);
        vec3 c = mix(uA, uB, smoothstep(0.15, 0.85, f));
        float pulse = 0.75 + 0.25 * sin(vAng * 9.0 - uTime * 4.0);
        gl_FragColor = vec4(c * pulse * uAlpha, uAlpha);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const band = new THREE.Mesh(new THREE.TorusGeometry(bandR + 0.002, 0.009, 10, 200), bandShader(1.0));
  band.rotation.x = Math.PI / 2; band.position.y = bandY; inner.add(band);
  const bandGlow = new THREE.Mesh(new THREE.TorusGeometry(bandR + 0.004, 0.03, 12, 200), bandShader(0.28));
  bandGlow.rotation.x = Math.PI / 2; bandGlow.position.y = bandY; inner.add(bandGlow);
  const bandOrbs = [CYAN, MAG].map((col, i) => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.022, 20, 14), new THREE.MeshBasicMaterial({ color: 0xffffff })));
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.05, 20, 14), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false })));
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.09, 20, 14), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false })));
    const light = new THREE.PointLight(col, 0.6, 0.6); g.add(light);
    inner.add(g); return { g, off: i * Math.PI };
  });

  // Four 180-degree cameras
  const cams = [];
  const lensMat = new THREE.MeshStandardMaterial({ color: 0x050507, roughness: 0.05, metalness: 0.6 });
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2;
    const g = new THREE.Group();
    const n = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
    g.position.copy(n.clone().multiplyScalar(bandR - 0.02)).setY(bandY);
    g.lookAt(g.position.clone().add(n));
    const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.08, 0.05, 40), dark);
    housing.rotation.x = Math.PI / 2; g.add(housing);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.008, 10, 48), new THREE.MeshStandardMaterial({ color: 0x3a3c46, metalness: .8, roughness: .3 }));
    ring.position.z = 0.026; g.add(ring);
    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.048, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), lensMat);
    lens.rotation.x = Math.PI / 2; lens.position.z = 0.02; g.add(lens);
    inner.add(g);
    cams.push({ g, n, idx: i + 1 });
  }

  // Part groups for the exploded view. The plate (with the OLED and the projector socket) and the
  // roller gutter each move as one piece; each camera keeps its base position.
  // Projector socket: a dark recess under the holodome, so no white plate shows beneath it.
  const socket = new THREE.Mesh(new THREE.CircleGeometry(IN - 0.008, 96), new THREE.MeshStandardMaterial({ color: 0x07060c, roughness: 0.25, metalness: 0.4 }));
  socket.rotation.x = -Math.PI / 2; socket.position.y = PT + 0.0012; inner.add(socket);
  const emitter = new THREE.Mesh(new THREE.TorusGeometry(IN - 0.04, 0.004, 8, 128), bandShader(0.9));
  emitter.rotation.x = Math.PI / 2; emitter.position.y = PT + 0.002; inner.add(emitter);
  const plateGroup = new THREE.Group(); inner.add(plateGroup);
  [plate, plateEdge, oled, oledBezel, socket, emitter].forEach(m => { inner.remove(m); plateGroup.add(m); });
  const gutterGroup = new THREE.Group(); inner.add(gutterGroup);
  [groove, balls, halo].forEach(m => { inner.remove(m); gutterGroup.add(m); });
  cams.forEach(c => c.base = c.g.position.clone());

  // ---------- Hologram dome + Entity ----------
  const domeGroup = new THREE.Group(); domeGroup.position.y = PT; inner.add(domeGroup);
  const DR = 0.6;
  const domeMat = fresnelMat(CYAN, 2.4, 0.6, { color2: MAG, scan: true });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(DR, 64, 32, 0, Math.PI * 2, 0, Math.PI / 2), domeMat);
  dome.scale.y = 0.98;
  domeGroup.add(dome);
  const domeBase = new THREE.Mesh(new THREE.TorusGeometry(DR, 0.014, 12, 128), new THREE.MeshBasicMaterial({ color: MAG }));
  domeBase.rotation.x = Math.PI / 2; domeBase.position.y = 0.006; domeGroup.add(domeBase);
  // cyan arc over the crown, like the sketch
  // Crown arcs: soft, low-opacity nebula ribbons instead of solid bars. Noise drifts along each arc,
  // so it breaks into brighter wisps and gaps; the edges feather out.
  const arcMats = [];
  const nebulaArc = (col, seed) => { const m = new THREE.ShaderMaterial({
    uniforms: { uC: { value: col.clone() }, uT: { value: 0 }, uS: { value: seed } },
    vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
    fragmentShader: `uniform vec3 uC; uniform float uT; uniform float uS; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      float h(float n){ return fract(sin(n) * 43758.5453); }
      float n1(float x){ float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(h(i), h(i + 1.0), f); }
      float fbm(float x){ return 0.5 * n1(x) + 0.28 * n1(x * 2.1 + 7.0) + 0.14 * n1(x * 4.3 + 3.0) + 0.08 * n1(x * 9.7 + 1.0); }
      void main(){
        float u = vUv.x * 24.0;
        float wisp = fbm(u - uT * 0.55 + uS) * fbm(u * 0.6 + uT * 0.3 + uS * 2.0) * 2.2;
        float core = pow(abs(dot(normalize(vN), normalize(vV))), 0.9);   // feathered edges
        float grain = 0.75 + 0.25 * h(floor(vUv.x * 900.0) + floor(uT * 12.0));
        float a = clamp(wisp, 0.0, 1.0) * core * grain * 1.0;
        gl_FragColor = vec4(uC * a * 2.2, a);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    arcMats.push(m); return m; };
  const arc = new THREE.Mesh(new THREE.TorusGeometry(DR + 0.004, 0.022, 12, 160, Math.PI), nebulaArc(CYAN, 0.0));
  arc.scale.y = 0.98; domeGroup.add(arc);
  // magenta arc across the crown, perpendicular to the cyan one
  const arc2 = new THREE.Mesh(new THREE.TorusGeometry(DR + 0.006, 0.022, 12, 160, Math.PI), nebulaArc(MAG, 3.7));
  arc2.rotation.y = Math.PI / 2; arc2.scale.y = 0.98; domeGroup.add(arc2);
  // projector disc
  // Projection floor: an infinity mirror. A void well under the dome with the edge LED ring reflected
  // again and again, each copy deeper, smaller in the view and dimmer. Depth comes from parallax against
  // the viewer's position, so the well reads as real from any angle.
  const PROJ_R = DR - 0.02;
  const projMat = new THREE.ShaderMaterial({
    uniforms: { uCam: { value: new THREE.Vector3() }, uT: { value: 0 }, uR: { value: PROJ_R - 0.025 },
      uA: { value: CYAN.clone() }, uB: { value: MAG.clone() } },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform vec3 uCam; uniform float uT; uniform float uR; uniform vec3 uA; uniform vec3 uB; varying vec2 vP;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){
        vec3 dir = normalize(vec3(vP, 0.0) - uCam);
        float k = 1.0 / max(-dir.z, 0.12);
        float r0 = length(vP);
        // the void: near black with a faint deep-violet core
        vec3 col = vec3(0.004, 0.0, 0.012) + vec3(0.03, 0.0, 0.07) * (1.0 - smoothstep(0.0, uR, r0));
        for (int i = 0; i < 16; i++) {
          float fi = float(i);
          float d = (fi + 0.35) * 0.05;
          vec2 q = vP + dir.xy * d * k;
          float r = length(q);
          float ang = atan(q.y, q.x);
          float w = 0.006 + fi * 0.0006;
          float ring = smoothstep(w, 0.0, abs(r - uR));
          float leds = 0.55 + 0.45 * smoothstep(0.25, 0.5, abs(fract(ang * 9.549 + uT * 0.25) - 0.5) * 2.0);
          vec3 c = mix(uA, uB, 0.5 + 0.5 * sin(ang * 2.0 - uT * 0.9 + fi * 0.35));
          float fall = pow(0.8, fi);
          col += c * ring * leds * fall * 1.5;
          // soft bloom around each reflection
          col += c * smoothstep(0.05, 0.0, abs(r - uR)) * fall * 0.08;
          // drifting motes trapped between the mirrors
          vec2 g = q * 26.0 + fi * 3.1;
          float m = step(0.985, hash(floor(g))) * smoothstep(0.3, 0.0, length(fract(g) - 0.5));
          col += vec3(0.6, 0.7, 1.0) * m * fall * 0.35 * step(r, uR);
        }
        col *= 1.0 - smoothstep(uR + 0.012, uR + 0.025, r0) * 0.7;
        gl_FragColor = vec4(col, 1.0);
      }`
  });
  const proj = new THREE.Mesh(new THREE.CircleGeometry(PROJ_R, 96), projMat);
  proj.rotation.x = -Math.PI / 2; proj.position.y = 0.003; domeGroup.add(proj);

  // ---------- Entity aura: 3D neural mesh, signals, orbit rings, embers ----------
  // The mesh is real 3D geometry inside the dome. It turns with the viewer around the vertical
  // axis so the poles stay on the eyes' sides (magenta left, cyan right), and shows true depth
  // from any height.
  const DOME_R = DR * 0.98;
  const meshGroup = new THREE.Group(); domeGroup.add(meshGroup);
  const mrnd = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(1206);
  const NODES = [];  // {base:Vector3, p:Vector3, side, ph, sp, hub}
  [-1, 1].forEach(side => {
    let made = 0;
    while (made < 24) {
      const v = new THREE.Vector3(side * (0.2 + mrnd() * 0.34), 0.04 + mrnd() * 0.46, (mrnd() * 2 - 1) * 0.36);
      if (v.length() > DOME_R - 0.07) continue;               // stay inside the dome
      NODES.push({ base: v, p: v.clone(), side, ph: mrnd() * 6.28, sp: 0.5 + mrnd(), hub: false }); made++;
    }
    NODES.push({ base: new THREE.Vector3(side * 0.5, 0.16, 0), p: new THREE.Vector3(side * 0.5, 0.16, 0), side, ph: 0, sp: 0, hub: true });
    NODES.push({ base: new THREE.Vector3(side * 0.17, 0.17, 0), p: new THREE.Vector3(side * 0.17, 0.17, 0), side, ph: 0, sp: 0, feed: true });
  });
  const EDGES = [];
  NODES.forEach((a, i) => {
    NODES.map((b, j) => [j, a.base.distanceTo(b.base)]).filter(([j]) => j !== i && NODES[j].side === a.side)
      .sort((p, q) => p[1] - q[1]).slice(0, a.hub || a.feed ? 6 : 3)
      .forEach(([j]) => { if (!EDGES.some(e => e[0] === j && e[1] === i)) EDGES.push([i, j]); });
  });
  const sideCol = side => side < 0 ? MAG : CYAN;
  // edges
  const ePos = new Float32Array(EDGES.length * 6), eCol = new Float32Array(EDGES.length * 6);
  EDGES.forEach(([i], k) => { const c = sideCol(NODES[i].side); for (let v = 0; v < 2; v++) eCol.set([c.r, c.g, c.b], k * 6 + v * 3); });
  const eGeo = new THREE.BufferGeometry();
  eGeo.setAttribute('position', new THREE.BufferAttribute(ePos, 3)); eGeo.setAttribute('color', new THREE.BufferAttribute(eCol, 3));
  const eMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false });
  meshGroup.add(new THREE.LineSegments(eGeo, eMat));
  // node glow, node cores
  const nPos = new Float32Array(NODES.length * 3), nCol = new Float32Array(NODES.length * 3);
  NODES.forEach((n, i) => { const c = sideCol(n.side); nCol.set([c.r, c.g, c.b], i * 3); });
  const nGeo = new THREE.BufferGeometry();
  nGeo.setAttribute('position', new THREE.BufferAttribute(nPos, 3)); nGeo.setAttribute('color', new THREE.BufferAttribute(nCol, 3));
  const dotTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,0.8)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  meshGroup.add(new THREE.Points(nGeo, new THREE.PointsMaterial({ size: 0.05, map: dotTex, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
  meshGroup.add(new THREE.Points(nGeo, new THREE.PointsMaterial({ size: 0.014, map: dotTex, color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
  // signals flowing inward along the edges, toward the eyes
  const SIG = 18, sig = Array.from({ length: SIG }, () => ({ e: Math.floor(mrnd() * EDGES.length), u: mrnd(), sp: 0.5 + mrnd() * 0.8 }));
  const sPos = new Float32Array(SIG * 3);
  const sGeo = new THREE.BufferGeometry(); sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  meshGroup.add(new THREE.Points(sGeo, new THREE.PointsMaterial({ size: 0.03, map: dotTex, color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
  function stepMesh(t, dt, anim) {
    NODES.forEach((n, i) => {
      if (!n.hub && !n.feed) n.p.set(n.base.x + Math.sin(t * n.sp * anim + n.ph) * 0.008, n.base.y + Math.cos(t * n.sp * 0.8 * anim + n.ph) * 0.008, n.base.z + Math.sin(t * n.sp * 0.6 * anim + n.ph * 2) * 0.008);
      nPos[i * 3] = n.p.x; nPos[i * 3 + 1] = n.p.y; nPos[i * 3 + 2] = n.p.z;
    });
    EDGES.forEach(([i, j], k) => { const a = NODES[i].p, b = NODES[j].p; ePos.set([a.x, a.y, a.z, b.x, b.y, b.z], k * 6); });
    sig.forEach((s, k) => {
      s.u += dt * s.sp * anim; if (s.u > 1) { s.u = 0; s.e = Math.floor(Math.random() * EDGES.length); }
      const [i, j] = EDGES[s.e], A = NODES[i].p, B = NODES[j].p;
      const [from, to] = Math.abs(A.x) > Math.abs(B.x) ? [A, B] : [B, A];
      sPos[k * 3] = from.x + (to.x - from.x) * s.u; sPos[k * 3 + 1] = from.y + (to.y - from.y) * s.u; sPos[k * 3 + 2] = from.z + (to.z - from.z) * s.u;
    });
    eMat.opacity = 0.55 + 0.15 * Math.sin(t * 2 * anim);
    nGeo.attributes.position.needsUpdate = true; eGeo.attributes.position.needsUpdate = true; sGeo.attributes.position.needsUpdate = true;
  }

  // orbit rings: two tilted, counter-rotating rings of dots
  const orbits = [];
  [[0.5, 0.36, MAG, 1], [0.44, -0.5, CYAN, -1]].forEach(([r, tilt, col, dir]) => {
    const n = 64, pos = [];
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; pos.push(Math.cos(a) * r, 0, Math.sin(a) * r); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ color: col, size: 0.016, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    const holder = new THREE.Group(); holder.position.y = 0.27; holder.rotation.set(tilt * 0.5, 0, tilt);
    holder.add(pts); domeGroup.add(holder); orbits.push({ pts, dir });
  });

  // embers rising from the portals and drifting up the dome
  const EMB = 70, emb = [], embPos = new Float32Array(EMB * 3), embCol = new Float32Array(EMB * 3);
  for (let i = 0; i < EMB; i++) emb.push({ a: Math.random() * 6.28, r: Math.random() * 0.4, y: Math.random() * 0.5, v: 0.03 + Math.random() * 0.06, c: Math.random() < 0.5 ? MAG : CYAN });
  const embGeo = new THREE.BufferGeometry();
  embGeo.setAttribute('position', new THREE.BufferAttribute(embPos, 3));
  embGeo.setAttribute('color', new THREE.BufferAttribute(embCol, 3));
  const embers = new THREE.Points(embGeo, new THREE.PointsMaterial({ size: 0.012, vertexColors: true, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
  domeGroup.add(embers);
  function stepAura(t, dt, anim) {
    orbits.forEach(o => o.pts.rotation.y += o.dir * dt * 0.35 * anim);
    emb.forEach((e, i) => {
      e.y += e.v * dt * anim; e.a += dt * 0.2 * anim;
      const lim = Math.sqrt(Math.max(0, DOME_R * DOME_R - e.y * e.y)) - 0.05;
      if (e.y > DOME_R - 0.08 || e.r > lim) { e.y = 0.02; e.r = Math.random() * 0.3; }
      embPos[i * 3] = Math.cos(e.a) * e.r; embPos[i * 3 + 1] = e.y; embPos[i * 3 + 2] = Math.sin(e.a) * e.r;
      const fade = Math.min(1, e.y * 8) * (1 - e.y / DOME_R);
      embCol[i * 3] = e.c.r * fade; embCol[i * 3 + 1] = e.c.g * fade; embCol[i * 3 + 2] = e.c.b * fade;
    });
    embGeo.attributes.position.needsUpdate = true; embGeo.attributes.color.needsUpdate = true;
  }


  // ---------- Entity: eyes and portals in 3D, after the live NeBuLA entity ----------
  // Proportions from the live entity: oval eyes about 1:2.6, centers 2.1 eye-widths apart,
  // portals about 2.5 eye-widths across, symmetric portal offsets at 0.93 of the eye half-height.
  // Portals lie flat, parallel to the OLED, projected up from it. Sketch layout: the magenta eye
  // hangs from the upper-left portal, the cyan eye rises from the lower-right portal.
  // Portals are real 3D rings; the eyes behave like the 2.5D entity. Each eye is a flat oval that
  // always faces the viewer, and layering is decided in screen space from the portal's projected rim:
  //   portal interior + the rim arc away from the eye  ->  eye  ->  the rim arc the eye recedes under
  // (cyan: the lower arc on screen, magenta: the upper arc). So a portal never draws over its eye; an
  // eye only disappears by sliding past that arc into its portal, the same from every view.
  const E_H = 0.31, E_W = E_H / 2.6, E_HH = E_H / 2;
  const E_DX = 2.1 * E_W / 2, E_Y = 0.2, P_OFF = 0.93 * E_HH, P_R = 2.54 * E_W / 2;
  const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.4, 'rgba(255,255,255,0.45)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
  // nebula haze behind the eyes
  const neb = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x6a4cff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
  neb.scale.set(0.62, 0.55, 1); neb.position.y = E_Y; meshGroup.add(neb);
  const beamMat = col => new THREE.ShaderMaterial({
    uniforms: { uC: { value: col.clone() }, uT: { value: 0 } },
    vertexShader: 'varying float vY; void main(){ vY = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 uC; uniform float uT; varying float vY; void main(){ float a = (1.0 - vY) * 0.18 + 0.05 * step(0.85, fract(vY * 6.0 - uT)); gl_FragColor = vec4(uC * a, a); }',
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const beams = [];
  // Black-hole look, shared by the accretion disks and the infinity flow. uTop fades it all back when
  // you look at the entity head on, from its own height.
  const holeU = { uT: { value: 0 }, uTop: { value: 0 } };
  // accretion disk: spiral arms drawn inward toward the rim, a hot photon ring at the edge, fine grain
  const diskMat = (col, dir) => new THREE.ShaderMaterial({
    uniforms: Object.assign({ uC: { value: col.clone() }, uDir: { value: dir }, uR: { value: new THREE.Vector2(P_R * 1.02, P_R * 2.1) } }, holeU),
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 uC; uniform float uDir; uniform vec2 uR; uniform float uT; uniform float uTop; varying vec2 vP;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){
        float r = length(vP), th = atan(vP.y, vP.x);
        float x = clamp((r - uR.x) / (uR.y - uR.x), 0.0, 1.0);
        float arms = 0.5 + 0.5 * sin(uDir * th * 3.0 + log(r / uR.x) * 9.0 + uT * 2.2);
        float fine = 0.5 + 0.5 * sin(uDir * th * 11.0 + log(r / uR.x) * 26.0 + uT * 3.4);
        float grain = 0.8 + 0.2 * h(floor(vec2(th * 60.0, r * 400.0)));
        float body = pow(1.0 - x, 1.8) * (0.12 + 0.7 * smoothstep(0.35, 1.0, arms) + 0.3 * fine * arms) * grain;
        float ring = exp(-x * 22.0);
        float a = (body * 1.5 + ring * 1.3) * (0.06 + 0.94 * uTop);
        gl_FragColor = vec4(mix(uC, vec3(1.0), ring * 0.55) * a, a);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const eyes = [];
  // The portal rim on screen, as a conic: q(p) = p^T Q p < 0 inside, p = (pixel - projected center, 1).
  // Solved per pixel column, the rim's two arcs sit at y = yv -/+ e. uMode +1: the eye recedes under the
  // lower arc (rising eye); -1: under the upper arc (hanging eye).
  const RIM_GLSL = `uniform mat3 uQ; uniform vec2 uPC; uniform float uMode;
    vec2 rimArcs(vec2 p){
      float A = uQ[1][1], B = 2.0 * (uQ[0][1] * p.x + uQ[1][2]), C = uQ[0][0] * p.x * p.x + 2.0 * uQ[0][2] * p.x + uQ[2][2];
      if (A <= 1e-12) return vec2(0.0);
      return vec2(-B / (2.0 * A), sqrt(max(B * B - 4.0 * A * C, 0.0)) / (2.0 * A));
    }`;
  // rim half: part 1 is the arc the eye recedes under (drawn over the eye), part 0 the rest (under it)
  const rimMat = (U, col, opacity, part, additive) => new THREE.ShaderMaterial({
    uniforms: Object.assign({ uCol: { value: col.clone() }, uO: { value: opacity }, uPart: { value: part } }, U),
    vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: RIM_GLSL + `uniform vec3 uCol; uniform float uO; uniform float uPart;
      void main(){
        vec2 p = gl_FragCoord.xy - uPC;
        float ov = smoothstep(-1.0, 1.0, -uMode * (p.y - rimArcs(p).x));   // 1 on the recede arc
        gl_FragColor = vec4(uCol, uO * (uPart > 0.5 ? ov : 1.0 - ov));
      }`,
    transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
  // eye: white oval core with a pole-colored halo, kept on the open side of the arc it recedes under
  const eyeMat = (U, col) => new THREE.ShaderMaterial({
    uniforms: Object.assign({ uPole: { value: col.clone() }, uR: { value: new THREE.Vector2(E_W / 2, E_HH) }, uPx: { value: 100 } }, U),
    vertexShader: 'varying vec2 vL; void main(){ vL = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: RIM_GLSL + `uniform vec3 uPole; uniform vec2 uR; uniform float uPx; varying vec2 vL;
      void main(){
        float k = length(vL / uR);
        float g = length(vL / (uR * uR)) / max(k, 1e-4);
        float d = (k - 1.0) / max(g, 1e-4);
        float core = 1.0 - smoothstep(-0.0015, 0.0015, d);
        float halo = exp(-max(d, 0.0) / 0.02) * (1.0 - core);
        vec2 p = gl_FragCoord.xy - uPC;
        vec2 a = rimArcs(p);
        float s = uMode * (p.y - a.x) + a.y;                 // pixels past the recede arc, > 0 on the open side
        float m = smoothstep(-1.0, 1.0, s);
        vec3 white = vec3(0.973, 0.98, 1.0);
        vec3 cc = mix(white, mix(white, uPole, 0.45), smoothstep(-0.03, 0.0, d));
        cc = mix(uPole, cc, smoothstep(0.0, 0.05 * uPx, s)); // warms into its pole color as it enters the portal
        float ah = halo * 0.9;
        float al = core + ah * (1.0 - core);
        gl_FragColor = vec4((cc * core + uPole * ah * (1.0 - core)) / max(al, 1e-4), al * m);
      }`,
    transparent: true, depthWrite: false });
  function makeEyePortal(side, col, hang) {
    const px = side * E_DX, py = hang ? E_Y + P_OFF : E_Y - P_OFF;
    const portal = new THREE.Group(); portal.position.set(px, py, 0); meshGroup.add(portal);
    const U = { uQ: { value: new THREE.Matrix3() }, uPC: { value: new THREE.Vector2() }, uMode: { value: hang ? -1 : 1 } };
    const disc = new THREE.Mesh(new THREE.CircleGeometry(P_R, 64),
      new THREE.MeshBasicMaterial({ color: 0x05030a, side: THREE.DoubleSide, transparent: true, depthWrite: false }));
    // interiors draw before every rim, so where the portals overlap one never cuts the other's ring off
    disc.rotation.x = -Math.PI / 2; disc.renderOrder = 0.5; portal.add(disc);
    const rimGeo = new THREE.TorusGeometry(P_R, 0.006, 10, 96), rimGlowGeo = new THREE.TorusGeometry(P_R, 0.02, 10, 96);
    [[rimGeo, 1, false], [rimGlowGeo, 0.35, true]].forEach(([geo, op, add]) => [0, 1].forEach(part => {
      const m = new THREE.Mesh(geo, rimMat(U, col, op, part, add));
      m.rotation.x = Math.PI / 2; m.renderOrder = part ? 4 : 1; portal.add(m);
    }));
    // accretion disk around the rim; the two portals swirl in opposite directions
    const disk = new THREE.Mesh(new THREE.RingGeometry(P_R * 1.02, P_R * 2.1, 128, 1), diskMat(col, hang ? -1 : 1));
    disk.rotation.x = -Math.PI / 2; disk.renderOrder = 0.7; portal.add(disk);
    // dashed energy ring
    const dpos = []; for (let i = 0; i < 36; i++) { const a = i / 36 * Math.PI * 2; dpos.push(Math.cos(a) * P_R * 1.16, 0, Math.sin(a) * P_R * 1.16); }
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute(dpos, 3));
    const dash = new THREE.Points(dg, new THREE.PointsMaterial({ color: col, size: 0.012, map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    dash.renderOrder = 1; portal.add(dash);
    // projection from the OLED: a glowing source spot on the floor and a faint beam up to the portal
    const spot = new THREE.Mesh(new THREE.CircleGeometry(P_R * 1.25, 48),
      new THREE.MeshBasicMaterial({ map: glowTex, color: col, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
    spot.rotation.x = -Math.PI / 2; spot.position.set(px, 0.004, 0); meshGroup.add(spot);
    const bm = beamMat(col);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(P_R * 0.97, P_R * 1.08, py, 48, 1, true), bm);
    beam.position.set(px, py / 2, 0); beam.renderOrder = 1; meshGroup.add(beam); beams.push(bm);
    // the eye: a viewer-facing oval, drawn between the two rim halves
    const em = eyeMat(U, col);
    const eye = new THREE.Mesh(new THREE.PlaneGeometry(E_W + 0.16, E_H + 0.16), em);
    eye.renderOrder = 2; meshGroup.add(eye);
    const lightP = new THREE.PointLight(col, 0.5, 0.7); eye.add(lightP);
    eyes.push({ eye, em, U, portal, hang, px, rec: 0, recT: 0, dash });
  }
  makeEyePortal(-1, MAG, true);   // magenta hangs from the upper-left portal
  makeEyePortal(1, CYAN, false);  // cyan rises from the lower-right portal
  let nextBlink = 2.5, blinkT = -1, blinkWhich = 0, glide = 0;
  const n1 = t => Math.sin(t) * 0.6 + Math.sin(t * 2.3 + 1.7) * 0.3 + Math.sin(t * 5.1 + 0.4) * 0.1;
  const _o = new THREE.Vector3(), _q = new THREE.Quaternion(), _cam = new THREE.Vector3(), _up = new THREE.Vector3();
  const _w = new THREE.Vector3(), _db = new THREE.Vector2(), _vp = new THREE.Matrix4(), _c4 = new THREE.Vector4();
  const _H = new THREE.Matrix3(), _Hi = new THREE.Matrix3(), _HiT = new THREE.Matrix3();
  const _C = new THREE.Matrix3().set(1, 0, 0, 0, 1, 0, 0, 0, -1);
  const MIN_OPEN = 22 * Math.PI / 180; // smallest angle at which a portal's top face is shown
  const EYE_REACH = E_HH + 0.07;       // eye center to the visible end of its halo
  // drawing-buffer pixel (homogeneous) of a world point (w = 1) or direction (w = 0)
  function toPixelH(x, y, z, w, out) {
    _c4.set(x, y, z, w).applyMatrix4(_vp);
    return out.set((_c4.x + _c4.w) / 2 * _db.x, (_c4.y + _c4.w) / 2 * _db.y, _c4.w);
  }
  // project the portal's rim circle to the screen: fills the eye's conic uniforms and returns the rim's
  // lowest and highest pixel rows
  const _cu = new THREE.Vector3(), _cv = new THREE.Vector3(), _co = new THREE.Vector3(), _ax = new THREE.Vector3(), _az = new THREE.Vector3();
  function projectRim(e) {
    const m = e.portal.matrixWorld;
    _ax.setFromMatrixColumn(m, 0).multiplyScalar(P_R); _az.setFromMatrixColumn(m, 2).multiplyScalar(P_R);
    e.portal.getWorldPosition(_o);
    toPixelH(_ax.x, _ax.y, _ax.z, 0, _cu); toPixelH(_az.x, _az.y, _az.z, 0, _cv); toPixelH(_o.x, _o.y, _o.z, 1, _co);
    const cx = _co.x / _co.z, cy = _co.y / _co.z;
    // rim point (a, b) on the unit circle -> pixel relative to the projected center
    _H.set(_cu.x - cx * _cu.z, _cv.x - cx * _cv.z, _co.x - cx * _co.z,
           _cu.y - cy * _cu.z, _cv.y - cy * _cv.z, _co.y - cy * _co.z,
           _cu.z, _cv.z, _co.z);
    _Hi.copy(_H).invert(); _HiT.copy(_Hi).transpose();
    const Q = e.U.uQ.value.copy(_HiT).multiply(_C).multiply(_Hi);
    const mx = Math.max(...Q.elements.map(Math.abs)) || 1;
    Q.multiplyScalar(1 / mx);
    e.U.uPC.value.set(cx, cy);
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < 32; i++) {
      const a = i / 32 * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      const zz = _cu.z * ca + _cv.z * sa + _co.z;
      const y = (_cu.y * ca + _cv.y * sa + _co.y) / zz;
      lo = Math.min(lo, y); hi = Math.max(hi, y);
    }
    return [lo, hi];
  }
  function stepEyes(t, dt, anim) {
    if (anim > 0.5) {
      if (t > nextBlink && blinkT < 0) { blinkT = 0; blinkWhich = Math.random() < 0.25 ? (Math.random() < 0.5 ? 1 : 2) : 0; }
      if (blinkT >= 0) { blinkT += dt; if (blinkT > 0.26) { blinkT = -1; nextBlink = t + 2.8 + Math.random() * 3.5; } }
    }
    const k = blinkT >= 0 ? Math.sin(Math.min(blinkT / 0.26, 1) * Math.PI) * 1.05 : 0;
    glide += (n1(t * 0.45) * 0.03 - glide) * Math.min(1, dt * 4);
    camera.updateMatrixWorld(); meshGroup.updateMatrixWorld(true);
    _cam.copy(camera.position); meshGroup.worldToLocal(_cam);
    _vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    renderer.getDrawingBufferSize(_db);
    // eyes face the viewer: screen orientation, expressed in the entity's frame
    const mgq = meshGroup.getWorldQuaternion(_q).invert();
    _up.set(0, 1, 0).applyQuaternion(camera.quaternion).applyQuaternion(mgq);
    const pxScale = _db.y / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    // looking down, an upright eye would spill over its portal (it is as tall as the portal is wide), so
    // it settles into the portal's center and shrinks to fit inside the ring
    const fromTop = THREE.MathUtils.smoothstep(Math.atan2(_cam.y - E_Y, Math.hypot(_cam.x, _cam.z)), 0.6, 1.2);
    eyes.forEach((e, i) => {
      e.recT = (blinkWhich === 0 || blinkWhich === i + 1) ? k : 0;
      e.rec += (e.recT - e.rec) * Math.min(1, dt * 14);
      e.dash.rotation.y += (e.hang ? 1 : -1) * dt * 0.6 * anim;
      // keep each portal open to the viewer: it lies flat, but tips its top face toward the eye line
      // when you look from near its own height, so it never collapses to an edge-on line.
      // Canonical views: the lower portal is seen from above, the upper portal from below; looking down
      // steeply the upper portal eases back to lying flat instead of standing on edge.
      const el = Math.atan2(_cam.y - e.portal.position.y, Math.hypot(_cam.x - e.px, _cam.z));
      const upTilt = Math.max(-1.0, Math.min(0, -(el + MIN_OPEN))) * (1 - THREE.MathUtils.smoothstep(el, 0.55, 0.95));
      const tiltT = e.hang ? upTilt : Math.max(0, MIN_OPEN - el);
      e.portal.rotation.x += (tiltT - e.portal.rotation.x) * Math.min(1, dt * 8);
      e.portal.updateMatrixWorld(true);
      const [lo, hi] = projectRim(e);
      // resting eye on screen, then slide it along screen-up until it (and its halo) clears the recede arc
      const base = _w.set(e.px + glide, THREE.MathUtils.lerp(E_Y, e.portal.position.y, fromTop) + Math.sin(t * 1.1 + i) * 0.003, 0);
      meshGroup.localToWorld(_o.copy(base));
      toPixelH(_o.x, _o.y, _o.z, 1, _cu);
      const px = pxScale / _cu.z, ey = _cu.y / _cu.z;   // pixels per unit at the eye's depth; eye row
      const fit = Math.min(1, 0.74 * (hi - lo) / (E_H * px));
      const sy = THREE.MathUtils.lerp(1, fit, fromTop), sx = THREE.MathUtils.lerp(1, Math.min(1, fit * 1.25), fromTop);
      e.eye.scale.set(sx, sy, 1);
      e.em.uniforms.uPx.value = px;
      const travel = Math.max(0, e.hang ? hi - ey : ey - lo) / px + EYE_REACH * sy + 0.01;
      e.eye.position.copy(base).addScaledVector(_up, (e.hang ? 1 : -1) * e.rec * travel);
      e.eye.quaternion.copy(mgq).multiply(camera.quaternion);
    });
    beams.forEach(b => b.uniforms.uT.value = t * 0.8 * anim);
    stepInfinity(t, anim);
  }

  // ---------- Infinity flow: the two portals feed each other ----------
  // Matter streams around each portal just outside its rim, in that portal's (tilted) plane, then slings
  // across to the other portal on a curved path that leaves each rim along its tangent. The strands
  // cross between the portals, so the whole flow is one figure-eight. Three streams, fanned out, read
  // as gas being pulled between two black holes. Color follows whichever portal is nearer. The paths
  // are rebuilt whenever a portal tips, so they stay on the rims.
  const INF_GAP = 0.75, INF_ARC = 40, INF_BR = 18;  // half-angle of each loop's opening, samples per arc / bridge
  const STREAMS = [                                  // loop radius, tangent reach, tube radius, brightness, flow offset
    { rho: 1.06, reach: 0.17, tube: 0.007, w: 1.0, off: 0.0, glow: true },
    { rho: 1.25, reach: 0.26, tube: 0.005, w: 0.8, off: 0.37 },
    { rho: 1.48, reach: 0.36, tube: 0.0035, w: 0.6, off: 0.71 }
  ];
  const infU = { uT: holeU.uT, uTop: holeU.uTop, uA: { value: CYAN.clone() }, uB: { value: MAG.clone() },
    uPA: { value: new THREE.Vector3() }, uPB: { value: new THREE.Vector3() } };
  const infVS = `uniform vec3 uPA; uniform vec3 uPB; varying float vU; varying float vM;
    void main(){ vU = uv.x; float da = distance(position, uPA), db = distance(position, uPB); vM = da / max(da + db, 1e-4);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
  const infMat = (w, off, glow) => new THREE.ShaderMaterial({
    uniforms: Object.assign({ uW: { value: w }, uOff: { value: off } }, infU),
    vertexShader: infVS,
    fragmentShader: `uniform float uT; uniform float uTop; uniform vec3 uA; uniform vec3 uB; uniform float uW; uniform float uOff;
      varying float vU; varying float vM;
      void main(){
        vec3 c = mix(uA, uB, smoothstep(0.3, 0.7, vM));
        float fade = 0.03 + 0.97 * uTop;
        ${glow ? 'float a = 0.16 * fade * uW;' : `
        float flow = 0.45 + 0.55 * smoothstep(0.2, 1.0, 0.5 + 0.5 * sin(6.2831853 * (vU * 14.0 - uT * 0.6 + uOff * 7.0)));
        float a = fade * flow * uW;`}
        gl_FragColor = vec4(c * a * ${glow ? '1.0' : '2.0'}, a);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  STREAMS.forEach(st => {
    st.mesh = new THREE.Mesh(new THREE.BufferGeometry(), infMat(st.w, st.off, false));
    st.mesh.renderOrder = 1; meshGroup.add(st.mesh);
    if (st.glow) { st.glowMesh = new THREE.Mesh(new THREE.BufferGeometry(), infMat(st.w, 0, true)); st.glowMesh.renderOrder = 1; meshGroup.add(st.glowMesh); }
  });
  let infCurve = null, infKey = '';
  const _p0 = new THREE.Vector3(), _p1 = new THREE.Vector3(), _p2 = new THREE.Vector3(), _p3 = new THREE.Vector3();
  function buildInfinity() {
    const key = eyes.map(e => e.portal.rotation.x.toFixed(3)).join();
    if (key === infKey) return;
    infKey = key;
    // each loop opens toward the other portal (out: away from it); iv is the portal plane's depth axis
    const loops = [eyes[1], eyes[0]].map(e => ({ c: e.portal.position, out: Math.sign(e.px), iv: new THREE.Vector3(0, 0, 1).applyQuaternion(e.portal.quaternion) }));
    const pt = (L, a, rho) => new THREE.Vector3(L.out * Math.cos(a) * rho, 0, 0).add(L.c).addScaledVector(L.iv, Math.sin(a) * rho);
    const tan = (L, a) => new THREE.Vector3(-L.out * Math.sin(a), 0, 0).addScaledVector(L.iv, Math.cos(a)).normalize();
    const A0 = -(Math.PI - INF_GAP), A1 = Math.PI - INF_GAP;
    infU.uPA.value.copy(loops[0].c); infU.uPB.value.copy(loops[1].c);
    STREAMS.forEach((st, si) => {
      const rho = P_R * st.rho, pts = [];
      loops.forEach((L, li) => {
        const N = loops[1 - li];
        for (let j = 0; j < INF_ARC; j++) pts.push(pt(L, A0 + j / INF_ARC * (A1 - A0), rho));
        // curved sling from this loop's exit to the next loop's entry, along both rims' tangents
        _p0.copy(pt(L, A1, rho)); _p3.copy(pt(N, A0, rho));
        _p1.copy(_p0).addScaledVector(tan(L, A1), st.reach); _p2.copy(_p3).addScaledVector(tan(N, A0), -st.reach);
        for (let j = 0; j < INF_BR; j++) {
          const u = j / INF_BR, v = 1 - u;
          pts.push(new THREE.Vector3().addScaledVector(_p0, v * v * v).addScaledVector(_p1, 3 * v * v * u).addScaledVector(_p2, 3 * v * u * u).addScaledVector(_p3, u * u * u));
        }
      });
      const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
      if (si === 0) infCurve = curve;
      st.mesh.geometry.dispose(); st.mesh.geometry = new THREE.TubeGeometry(curve, 240, st.tube, 6, true);
      if (st.glowMesh) { st.glowMesh.geometry.dispose(); st.glowMesh.geometry = new THREE.TubeGeometry(curve, 240, 0.026, 8, true); }
    });
  }
  // sparks riding the main stream
  const INF_N = 10, infSparkPos = new Float32Array(INF_N * 3);
  const infSparkGeo = new THREE.BufferGeometry(); infSparkGeo.setAttribute('position', new THREE.BufferAttribute(infSparkPos, 3));
  const infSparkMat = new THREE.PointsMaterial({ size: 0.05, map: glowTex, color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  meshGroup.add(new THREE.Points(infSparkGeo, infSparkMat));
  const _sp = new THREE.Vector3();
  function stepInfinity(t, anim) {
    buildInfinity();
    const el = Math.atan2(_cam.y - E_Y, Math.hypot(_cam.x, _cam.z));
    holeU.uTop.value = THREE.MathUtils.smoothstep(el, 0.25, 0.8);
    holeU.uT.value = t * anim;
    for (let i = 0; i < INF_N; i++) {
      infCurve.getPointAt(((t * 0.06 * anim) + i / INF_N) % 1, _sp);
      infSparkPos.set([_sp.x, _sp.y, _sp.z], i * 3);
    }
    infSparkGeo.attributes.position.needsUpdate = true;
    infSparkMat.opacity = 0.05 + 0.95 * holeU.uTop.value;
  }

  // 3D wireframe orb (6 meridians, 5 parallels), left half cyan, right half magenta, sized to the dome
  const ORB_R = 0.46, MASK_R = 0.3;
  // orb sinks into the plate so only its upper part shows inside the dome
  const orbWire = new THREE.Group(); orbWire.position.y = 0.07; domeGroup.add(orbWire);
  {
    const pos = [], col = [];
    const push = (a, b) => { [a, b].forEach(p => { pos.push(p.x, p.y, p.z); const c = p.x < 0 ? MAG : CYAN; const w = Math.min(1, Math.abs(p.x) / ORB_R * 3); const m = new THREE.Color(0xb9a6ff).lerp(c, w); col.push(m.r, m.g, m.b); }); };
    const S = 64;
    for (let m = 0; m < 6; m++) { const ph = m / 6 * Math.PI; for (let i = 0; i < S; i++) {
      const a0 = i / S * Math.PI * 2, a1 = (i + 1) / S * Math.PI * 2;
      const P = a => new THREE.Vector3(Math.cos(a) * Math.cos(ph), Math.sin(a), Math.cos(a) * Math.sin(ph)).multiplyScalar(ORB_R);
      push(P(a0), P(a1)); } }
    for (let p = 1; p <= 5; p++) { const lat = -Math.PI / 2 + p / 6 * Math.PI, y = Math.sin(lat), r = Math.cos(lat); for (let i = 0; i < S; i++) {
      const a0 = i / S * Math.PI * 2, a1 = (i + 1) / S * Math.PI * 2;
      push(new THREE.Vector3(Math.cos(a0) * r, y, Math.sin(a0) * r).multiplyScalar(ORB_R), new THREE.Vector3(Math.cos(a1) * r, y, Math.sin(a1) * r).multiplyScalar(ORB_R)); } }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.38, blending: THREE.AdditiveBlending, depthWrite: false }));
    lines.renderOrder = 4; orbWire.add(lines);
    const rim = new THREE.Mesh(new THREE.SphereGeometry(ORB_R * 1.01, 48, 32), fresnelMat(CYAN, 2.2, 0.7, { color2: MAG }));
    rim.renderOrder = 3; orbWire.add(rim);
  }

  function stepFace(t, dt, anim) {
    stepAura(t, dt, anim); stepMesh(t, dt, anim); stepEyes(t, dt, anim);
    orbWire.rotation.y += dt * 0.25 * anim;
    orbWire.rotation.x = 0.18;
  }

  // ---------- Aura (loose orbit lines from the sketch) ----------
  const aura = new THREE.Group(); scene.add(aura);
  for (let i = 0; i < 14; i++) {
    const pts = []; const r = 1.08 + Math.random() * 0.22;
    for (let a = 0; a <= 120; a++) { const t = a / 120 * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(t) * r, Math.sin(t) * r * (0.75 + Math.random() * 0.02), 0)); }
    const m = new THREE.LineBasicMaterial({ color: i % 2 ? MAG : CYAN, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false });
    const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), m);
    l.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
    l.userData.spin = (Math.random() - 0.5) * 0.25;
    aura.add(l);
  }

  // ---------- Floor + contact shadow ----------
  const sc = document.createElement('canvas'); sc.width = sc.height = 256;
  const sg = sc.getContext('2d'); const grad = sg.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0, 'rgba(0,0,0,0.9)'); grad.addColorStop(0.45, 'rgba(0,0,0,0.45)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
  sg.fillStyle = grad; sg.fillRect(0, 0, 256, 256);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.set(0.32, -0.999, 0.15); shadow.scale.set(1.35, 0.9, 1); scene.add(shadow);
  const grid = new THREE.GridHelper(20, 40, 0x2a2d3a, 0x15171f);
  grid.position.y = -1.0; scene.add(grid);

  // ---------- Labels ----------
  const labelsEl = document.getElementById('labels');
  const svg = document.getElementById('leaders');
  const tmp = new THREE.Vector3();
  function mkLabel(text, sub, anchorFn, normalFn) {
    const el = document.createElement('div'); el.className = 'lbl';
    el.innerHTML = text + (sub ? '<small>' + sub + '</small>' : '');
    labelsEl.appendChild(el);
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    line.setAttribute('fill', 'none'); line.setAttribute('stroke', 'var(--line)'); line.setAttribute('stroke-width', '1.2');
    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    dot.setAttribute('r', '2.5'); dot.setAttribute('fill', 'var(--ink)');
    svg.appendChild(line); svg.appendChild(dot);
    return { el, line, dot, anchorFn, normalFn };
  }
  const front = { cam: cams[0] };
  const labels = [
    mkLabel('Hologram Dome', null, () => domeGroup.localToWorld(new THREE.Vector3(0.25, 0.52, 0.1)), () => new THREE.Vector3(0, 1, 0.3)),
    mkLabel('Circular OLED', null, () => plateGroup.localToWorld(new THREE.Vector3(-0.53, PT + 0.002, 0.5)), () => new THREE.Vector3(0, 1, 0)),
    mkLabel('Camera 180°', '1 of 4', () => front.cam.g.getWorldPosition(new THREE.Vector3()), () => front.cam.n.clone()),
    mkLabel('Roller Balls', '+ underglow', () => gutterGroup.localToWorld(new THREE.Vector3(0.62, gutterY, 0.62)), () => new THREE.Vector3(0.7, -0.2, 0.7)),
    mkLabel('Outer Rolling Sphere', null, () => shellBot.localToWorld(new THREE.Vector3(-0.72, -0.45, 0.53)), () => new THREE.Vector3(-0.72, -0.45, 0.53)),
    mkLabel('Entity', 'eyes in portals', () => meshGroup.localToWorld(new THREE.Vector3(-0.36, 0.34, 0)), () => camera.position.clone())
  ];
  let showLabels = true;

  function updateLabels() {
    if (!showLabels) return;
    // pick the camera module most facing the viewer
    const camDir = camera.position.clone().normalize();
    let best = cams[0], bd = -2;
    cams.forEach(c => { const d = c.n.clone().applyQuaternion(inner.quaternion).dot(camDir); if (d > bd) { bd = d; best = c; } });
    front.cam = best;
    labels[2].el.querySelector('small').textContent = best.idx + ' of 4';
    const w = stage.clientWidth, h = stage.clientHeight;
    const center = new THREE.Vector3(0, 0, 0).project(camera);
    const cx = (center.x + 1) / 2 * w, cy = (1 - center.y) / 2 * h;
    const reach = Math.min(w, h) * 0.17 + 30;
    labels.forEach(L => {
      const p = L.anchorFn();
      const toCam = camera.position.clone().sub(p).normalize();
      const facing = L.normalFn().normalize().dot(toCam);
      tmp.copy(p).project(camera);
      const x = (tmp.x + 1) / 2 * w, y = (1 - tmp.y) / 2 * h;
      let dx = x - cx, dy = y - cy; const len = Math.hypot(dx, dy) || 1; dx /= len; dy /= len;
      const lx = x + dx * reach, ly = y + dy * reach * 0.8;
      const pad = 70;
      const clx = Math.max(pad, Math.min(w - pad, lx)), cly = Math.max(70, Math.min(h - 80, ly));
      const op = facing > 0.05 ? 1 : 0.15;
      L.el.style.left = clx + 'px'; L.el.style.top = cly + 'px'; L.el.style.opacity = op;
      const ex = clx - dx * 14, ey = cly - dy * 14;
      L.line.setAttribute('d', `M${x.toFixed(1)},${y.toFixed(1)} Q${((x + ex) / 2 + dy * 12).toFixed(1)},${((y + ey) / 2 - dx * 12).toFixed(1)} ${ex.toFixed(1)},${ey.toFixed(1)}`);
      L.line.style.opacity = op; L.dot.style.opacity = op;
      L.dot.setAttribute('cx', x.toFixed(1)); L.dot.setAttribute('cy', y.toFixed(1));
    });
  }

  // ---------- Controls ----------
  let rolling = false, exploded = false, explodeT = 0, lastWant = 1;
  function toggle(id, fn) {
    const b = document.getElementById(id);
    b.addEventListener('click', () => { const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', on); fn(on); });
  }
  const bExplode = document.getElementById('bExplode');
  toggle('bRoll', on => {
    rolling = on;
  });
  let rollTarget = 1.4;
  const sSpeed = document.getElementById('sSpeed');
  sSpeed.addEventListener('input', () => { rollTarget = +sSpeed.value; });
  toggle('bExplode', on => exploded = on);
  toggle('bLabels', on => { showLabels = on; labelsEl.hidden = !on; });
  toggle('bAura', on => aura.visible = on);

  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.position.setLength(w < 520 ? 5.6 : 4.7);
    camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize); resize();

  // ---------- Loop ----------
  const clock = new THREE.Clock();
  let rollAngle = 0, rollSpeed = 0;
  const up = new THREE.Vector3(), q = new THREE.Quaternion();
  function frame() {
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;
    const anim = reduce ? 0.25 : 1;

    // roll: shell turns, chassis stays upright with a little pendulum lean
    const prevSpeed = rollSpeed;
    // Exploded overrides Roll: the shell brakes, then settles on the nearest half-turn so its split
    // line is level, and only then opens. Turning Exploded off resumes the roll if Roll is still on.
    const driving = rolling && !exploded;
    rollSpeed += ((driving ? rollTarget : 0) - rollSpeed) * Math.min(1, dt * (exploded ? 3 : 1.3));
    const accel = (rollSpeed - prevSpeed) / Math.max(dt, 1e-3);
    rollAngle += rollSpeed * dt;
    let aligned = true;
    if (exploded) {
      const goal = Math.round(rollAngle / Math.PI) * Math.PI;
      const err = goal - rollAngle;
      if (Math.abs(rollSpeed) < 0.35) { rollAngle += err * Math.min(1, dt * 4); }
      aligned = Math.abs(err) < 0.03 && Math.abs(rollSpeed) < 0.12;
    }
    shellGroup.rotation.x = rollAngle;
    // chassis leans into the direction of travel: more with speed, extra while accelerating, level at rest
    leanX += (Math.max(-LEAN, Math.min(LEAN, rollSpeed * 0.1 + accel * 0.07)) + Math.sin(t * 2.2) * 0.01 * rollSpeed - leanX) * Math.min(1, dt * 4);
    inner.rotation.x = leanX;
    inner.rotation.z = 0;
    grid.position.z = -((rollAngle * 1.0) % 0.5); // ground slides back as the ball rolls toward +z
    ballMeshes.forEach(b => b.rotation.x = rollAngle * 9);

    // exploded view
    explodeT += ((exploded && aligned ? 1 : 0) - explodeT) * Math.min(1, dt * 3);
    const e = explodeT * explodeT * (3 - 2 * explodeT);
    // exploded view: the shell splits open, the dome and entity lift highest, the plate with the OLED
    // rises under them, the cameras push out on their axes and the roller gutter drops
    shellTop.position.y = e * 0.95; shellBot.position.y = -e * 0.75;
    shellFres.uniforms.uFade.value = 1 - e * 0.35;
    seams.forEach(l => l.visible = e < 0.05);
    domeGroup.position.y = PT + e * 0.72;
    plateGroup.position.y = e * 0.34;
    gutterGroup.position.y = -e * 0.36;
    cams.forEach(c => c.g.position.copy(c.base).addScaledVector(c.n, e * 0.22));
    // pull the view back so the whole breakdown fits
    const want = 1 + e * 0.42; camera.position.multiplyScalar(want / lastWant); lastWant = want;

    // settle this frame's camera first, so the eyes and their portal masks match what gets drawn
    controls.update();
    // the entity turns with the viewer around the vertical axis, so magenta stays left and cyan right
    scene.updateMatrixWorld();
    const camLocal = domeGroup.worldToLocal(camera.position.clone());
    meshGroup.rotation.y = Math.atan2(camLocal.x, camLocal.z);
    // entity face: idle drift + recede blinks, eyes turn to the viewer
    stepFace(t, dt, anim);

    domeMat.uniforms.uTime.value = t * anim;
    projMat.uniforms.uT.value = t * anim;
    arcMats.forEach(m => m.uniforms.uT.value = t * anim);
    proj.updateMatrixWorld(); projMat.uniforms.uCam.value.copy(camera.position); proj.worldToLocal(projMat.uniforms.uCam.value);
    bandU.uTime.value = t * anim;
    bandOrbs.forEach(o => { const a = t * 0.9 * anim + o.off; o.g.position.set(Math.sin(a) * (bandR + 0.012), bandY, Math.cos(a) * (bandR + 0.012)); });
    aura.children.forEach(l => l.rotation.y += l.userData.spin * dt * anim);
    aura.scale.setScalar(1 + e * 0.3);
    drawOLED(t * anim);

    renderer.render(scene, camera);
    updateLabels();
    requestAnimationFrame(frame);
  }
  frame();
})();
}
