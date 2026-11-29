/**
 * high-entropy/fourier/run.js: moved from RaBbLE-Xperimental (drop 20261013-fourier-redraw), body unchanged (S358).
 * `env` stands in for the page: document is the element's shadow root, and timers, listeners and audio stop with it.
 */
export function run({ document, window, requestAnimationFrame, cancelAnimationFrame, addEventListener, removeEventListener, setTimeout, setInterval, clearTimeout, clearInterval, THREE, AudioContext, ResizeObserver, IntersectionObserver, MutationObserver }) {
(() => {
  const SETS = JSON.parse(document.getElementById('fdata').textContent);
  const P = { magenta: [255,45,155], violet: [191,95,255], cyan: [0,245,255], pink: [255,121,198], text: [232,230,240], muted: [107,104,128], border: [42,40,64] };
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  const mix = (a, b, u) => [a[0] + (b[0]-a[0])*u, a[1] + (b[1]-a[1])*u, a[2] + (b[2]-a[2])*u].map(Math.round);
  const inkCol = u => u < 0.5 ? mix(P.magenta, P.violet, u*2) : mix(P.violet, P.cyan, (u-0.5)*2);
  // flag: 0 pen-up, 1 sketch, 2 ink, 3 ink magenta pole, 4 ink cyan pole, 5 ink violet
  const strokeCol = (f, u) => f === 3 ? P.magenta : f === 4 ? P.cyan : f === 5 ? P.violet : f === 2 ? inkCol(u) : P.violet;

  let D, N, FL, AX, AY, CO, TOT, amp, cumE, STK, BASE;
  function loadSet(i) {
    D = SETS[i]; N = D.N; FL = D.flags; AX = D.aspect[0]; AY = D.aspect[1]; CO = D.coef; TOT = CO.length;
    amp = CO.map(c => Math.hypot(c[1], c[2]));
    cumE = []; { let s = 0, t = amp.reduce((a, b) => a + b * b, 0); for (const a of amp) { s += a * a; cumE.push(s / t); } }
    STK = D.strokes.map(([a, b, f], j) => ({ a, b: Math.min(b, N), f, seed: j * 7.31, col: strokeCol(f, ((a + b) / 2) / N) }));
    BASE = N / 36; // ~36 s per period at 1x
    LX = new Float64Array(N + 2); LY = new Float64Array(N + 2); RXs = new Float64Array(N + 2); RYs = new Float64Array(N + 2); CXs = new Float64Array(N + 2); CYs = new Float64Array(N + 2);
  }
  let LX, LY, RXs, RYs, CXs, CYs;
  loadSet(0);

  // ---------- FFT (radix-2, in place) ----------
  function fft(re, im, inv) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit;
      if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = 2 * Math.PI / len * (inv ? 1 : -1), wr = Math.cos(ang), wi = Math.sin(ang);
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let k = 0; k < len / 2; k++) {
          const a = i + k, b = a + len / 2;
          const xr = re[b]*cr - im[b]*ci, xi = re[b]*ci + im[b]*cr;
          re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
          const t = cr*wr - ci*wi; ci = cr*wi + ci*wr; cr = t;
        }
      }
    }
  }
  let K = 0, RX = new Float64Array(N), RY = new Float64Array(N);
  function reconstruct() {
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let i = 0; i < K; i++) { const [k, r, m] = CO[i]; const j = ((k % N) + N) % N; re[j] = r; im[j] = m; }
    fft(re, im, true); RX = re; RY = im;
  }

  // ---------- canvas setup ----------
  const stage = document.getElementById('stage');
  const cv = document.getElementById('cv'), ctx = cv.getContext('2d');
  const ink = document.createElement('canvas'), ictx = ink.getContext('2d');
  const bloom = document.createElement('canvas'), bctx = bloom.getContext('2d');
  let W = 0, H = 0, DPR = 1, SC = 1, CX = 0, CY = 0;
  const map = (x, y) => [CX + x * SC, CY + y * SC];

  let stars = [];
  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    const r = stage.getBoundingClientRect();
    W = Math.max(1, Math.round(r.width * DPR)); H = Math.max(1, Math.round(r.height * DPR));
    cv.width = ink.width = W; cv.height = ink.height = H;
    bloom.width = Math.max(1, W >> 2); bloom.height = Math.max(1, H >> 2);
    SC = Math.min(W / (2 * AX), H / (2 * AY)) * 0.86; CX = W / 2; CY = H / 2;
    stars = Array.from({ length: Math.round(W * H / (9000 * DPR)) }, () => ({
      x: Math.random() * W, y: Math.random() * H, r: (Math.random() * 1.1 + 0.3) * DPR,
      p: Math.random() * 6.28, s: 0.5 + Math.random() * 1.5, c: [P.text, P.violet, P.cyan, P.pink][Math.random() * 4 | 0]
    }));
    replayInk();
    drawSignal(); drawSpectrum();
  }

  // ---------- state ----------
  const st = { s: 0, drawn: 0, playing: !matchMedia('(prefers-reduced-motion: reduce)').matches, speed: 1, phase: 'trace', hold: 0, fade: 0 };
  const opt = { epi: true, sketch: true, travel: false, grid: true, loop: true, fil: true, flowAmt: 1 };
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- Perlin 2D noise ----------
  const PERM = new Uint8Array(512); { const p = [...Array(256).keys()]; let r = 1337; for (let i = 255; i > 0; i--) { r = (r * 16807) % 2147483647; const j = r % (i + 1); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) PERM[i] = p[i & 255]; }
  const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
  const grad = (h, x, y) => ((h & 1) ? -x : x) + ((h & 2) ? -y : y);
  function noise(x, y) {
    const X = Math.floor(x) & 255, Y = Math.floor(y) & 255; x -= Math.floor(x); y -= Math.floor(y);
    const u = fade(x), v = fade(y), a = PERM[X] + Y, b = PERM[X + 1] + Y;
    const l1 = grad(PERM[a], x, y) + u * (grad(PERM[b], x - 1, y) - grad(PERM[a], x, y));
    const l2 = grad(PERM[a + 1], x, y - 1) + u * (grad(PERM[b + 1], x - 1, y - 1) - grad(PERM[a + 1], x, y - 1));
    return l1 + v * (l2 - l1); // ~[-1,1]
  }

  // ---------- ribbon renderer ----------
  function ribbon(c, s, end, t, alphaMul, live) {
    const n = end - s.a; if (n < 2) return;
    const ink = s.f >= 2, flow = opt.flowAmt;
    const base = (ink ? 1.55 : 0.75) * DPR, amp = (ink ? 1.8 : 1.4) * DPR * flow;
    const full = s.b - s.a;
    for (let k = 0; k < n; k++) {
      const i = s.a + k, ip = Math.max(s.a, i - 1), inx = Math.min(end - 1, i + 1);
      const [x, y] = map(RX[i], RY[i]);
      const [xp, yp] = map(RX[ip], RY[ip]), [xn, yn] = map(RX[inx], RY[inx]);
      let tx = xn - xp, ty = yn - yp; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
      const nx = -ty, ny = tx;
      const q = k * 0.045 + s.seed;
      const d = noise(q, t * 0.45 + s.seed) * amp + noise(q * 3.1, t * 0.9) * amp * 0.35;
      const u = k / Math.max(1, full - 1);
      // pressure-like taper: soft start, swell, thin tail (head stays open while live)
      const head = live ? Math.min(1, (n - 1 - k) / 6 + 0.55) : Math.min(1, (n - 1 - k) / 10);
      const taper = Math.min(1, k / 8) * head;
      const press = 0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, u * 1.1)) + 0.35 * noise(q * 1.7 + 40, t * 0.3);
      const w = Math.max(0.15 * DPR, base * taper * press);
      const cx = x + nx * d, cy = y + ny * d;
      CXs[k] = cx; CYs[k] = cy; LX[k] = cx + nx * w; LY[k] = cy + ny * w; RXs[k] = cx - nx * w; RYs[k] = cy - ny * w;
    }
    c.fillStyle = rgba(s.col, (ink ? 0.95 : 0.4) * alphaMul);
    c.beginPath(); c.moveTo(LX[0], LY[0]);
    for (let k = 1; k < n; k++) c.lineTo(LX[k], LY[k]);
    for (let k = n - 1; k >= 0; k--) c.lineTo(RXs[k], RYs[k]);
    c.closePath(); c.fill();
    // hot core
    if (ink) { c.strokeStyle = rgba(P.text, 0.28 * alphaMul); c.lineWidth = 0.5 * DPR; c.beginPath(); c.moveTo(CXs[0], CYs[0]); for (let k = 1; k < n; k++) c.lineTo(CXs[k], CYs[k]); c.stroke(); }
    // filaments: thin strands drifting on their own noise
    if (opt.fil) {
      const strands = ink ? 3 : 1;
      for (let h = 0; h < strands; h++) {
        const off = (h - (strands - 1) / 2) * 2.4 * DPR + (ink ? 0 : 1.5 * DPR), sd = s.seed + 100 + h * 17;
        c.strokeStyle = rgba(h === 1 ? P.pink : s.col, (ink ? 0.32 : 0.22) * alphaMul); c.lineWidth = 0.6 * DPR;
        c.beginPath();
        for (let k = 0; k < n; k++) {
          const i = s.a + k, inx = Math.min(end - 1, i + 1), ip = Math.max(s.a, i - 1);
          const [xp, yp] = map(RX[ip], RY[ip]), [xn, yn] = map(RX[inx], RY[inx]);
          let tx = xn - xp, ty = yn - yp; const tl = Math.hypot(tx, ty) || 1;
          const nx = -ty / tl, ny = tx / tl;
          const e = Math.min(1, k / 10, (n - 1 - k) / 10 + (live ? 1 : 0));
          const dd = (off + noise(k * 0.07 + sd, t * 0.6 + sd) * 3.2 * DPR * flow) * e;
          const X = CXs[k] + nx * dd, Y = CYs[k] + ny * dd;
          k ? c.lineTo(X, Y) : c.moveTo(X, Y);
        }
        c.stroke();
      }
    }
  }
  function renderArt(t, upto, alphaMul) {
    ictx.clearRect(0, 0, W, H);
    ictx.lineCap = 'round'; ictx.lineJoin = 'round';
    for (const s of STK) {
      if (s.a >= upto) break;
      if (s.f === 1 && !opt.sketch) continue;
      const end = Math.min(s.b, upto + 1), live = upto < s.b;
      ribbon(ictx, s, end, t, alphaMul, live);
    }
    if (opt.travel) {
      ictx.strokeStyle = rgba(P.muted, 0.4 * alphaMul); ictx.lineWidth = 0.8 * DPR; ictx.setLineDash([2 * DPR, 4 * DPR]);
      ictx.beginPath(); let on = false;
      for (let i = 0; i < Math.min(upto, N - 1); i++) {
        if (FL.charCodeAt(i) !== 48) { on = false; continue; }
        const [x, y] = map(RX[i], RY[i]), [x2, y2] = map(RX[i + 1], RY[i + 1]);
        if (!on) { ictx.moveTo(x, y); on = true; } ictx.lineTo(x2, y2);
      }
      ictx.stroke(); ictx.setLineDash([]);
    }
    // bloom: downsample + blur at quarter resolution
    bctx.clearRect(0, 0, bloom.width, bloom.height);
    bctx.filter = `blur(${2.5}px)`; bctx.drawImage(ink, 0, 0, bloom.width, bloom.height); bctx.filter = 'none';
  }
  function replayInk() {}

  // ---------- particles ----------
  const parts = [];
  function spawn(x, y, col, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, v = (0.2 + Math.random() * 1.2) * DPR;
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.15 * DPR, life: 1, d: 0.012 + Math.random() * 0.02, col });
    }
    if (parts.length > 500) parts.splice(0, parts.length - 500);
  }

  // ---------- background ----------
  function drawBg(t) {
    const g = ctx.createRadialGradient(W/2, H*0.42, 0, W/2, H*0.42, Math.max(W, H) * 0.7);
    g.addColorStop(0, '#1a0030'); g.addColorStop(0.55, '#0a0010'); g.addColorStop(1, '#03000b');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    for (const s of stars) {
      const a = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(t * s.s + s.p));
      ctx.fillStyle = rgba(s.c, a * 0.7); ctx.fillRect(s.x, s.y, s.r, s.r);
    }
    if (opt.grid) {
      const hz = H * 0.8, vx = W / 2;
      ctx.save(); ctx.lineWidth = 1 * DPR;
      const hg = ctx.createLinearGradient(0, hz - 30 * DPR, 0, hz + 6 * DPR);
      hg.addColorStop(0, rgba(P.magenta, 0)); hg.addColorStop(1, rgba(P.magenta, 0.16));
      ctx.fillStyle = hg; ctx.fillRect(0, hz - 30 * DPR, W, 36 * DPR);
      ctx.strokeStyle = rgba(P.pink, 0.55); ctx.shadowColor = rgba(P.pink, 0.8); ctx.shadowBlur = 6 * DPR;
      ctx.beginPath(); ctx.moveTo(0, hz); ctx.lineTo(W, hz); ctx.stroke();
      ctx.shadowBlur = 0;
      for (let i = -14; i <= 14; i++) {
        ctx.strokeStyle = rgba(P.pink, 0.13);
        ctx.beginPath(); ctx.moveTo(vx + i * W * 0.012, hz); ctx.lineTo(vx + i * W * 0.11, H); ctx.stroke();
      }
      const off = (t * 0.35) % 1;
      for (let i = 0; i < 9; i++) {
        const u = (i + off) / 9, y = hz + (H - hz) * u * u;
        ctx.strokeStyle = rgba(P.pink, 0.05 + 0.18 * u);
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
      }
      ctx.restore();
    }
  }

  // ---------- epicycles ----------
  function drawEpicycles(sf) {
    const w = 2 * Math.PI * sf / N;
    let x = 0, y = 0;
    const lim = Math.min(K, 220);
    ctx.save(); ctx.lineWidth = 1 * DPR;
    const pts = [[x, y]];
    for (let i = 0; i < K; i++) {
      const [k, r, m] = CO[i], a = w * k, c = Math.cos(a), s = Math.sin(a);
      const nx = x + r * c - m * s, ny = y + r * s + m * c;
      if (i < lim) {
        const R = amp[i] * SC;
        if (R > 1.2 * DPR) {
          const [px, py] = map(x, y);
          const u = i / lim;
          ctx.strokeStyle = rgba(mix(P.violet, P.cyan, u), 0.22 * (1 - u * 0.6));
          ctx.beginPath(); ctx.arc(px, py, R, 0, 6.2832); ctx.stroke();
        }
      }
      x = nx; y = ny; pts.push([x, y]);
    }
    // arms
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = rgba(P.cyan, 0.55); ctx.shadowColor = rgba(P.cyan, 0.9); ctx.shadowBlur = 6 * DPR;
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) { const [px, py] = map(pts[i][0], pts[i][1]); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
    ctx.stroke();
    // joints for the biggest
    ctx.shadowBlur = 0;
    for (let i = 1; i < Math.min(pts.length, 40); i++) {
      const [px, py] = map(pts[i][0], pts[i][1]);
      ctx.fillStyle = rgba(P.magenta, 0.7 * (1 - i / 40)); ctx.fillRect(px - DPR, py - DPR, 2 * DPR, 2 * DPR);
    }
    ctx.restore();
    // center anchor
    const [ax, ay] = map(0, 0);
    ctx.save(); ctx.fillStyle = rgba(P.magenta, 0.9); ctx.shadowColor = rgba(P.magenta, 1); ctx.shadowBlur = 12 * DPR;
    ctx.beginPath(); ctx.arc(ax, ay, 2.5 * DPR, 0, 6.2832); ctx.fill(); ctx.restore();
    return map(x, y);
  }

  function drawTip(x, y, i, t) {
    const f = FL.charCodeAt(i % N) - 48;
    const col = f >= 2 ? strokeCol(f, i / N) : f === 1 ? P.violet : P.muted;
    const R = (f >= 2 ? 16 : f === 1 ? 10 : 6) * DPR * (1 + 0.15 * Math.sin(t * 9));
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(x, y, 0, x, y, R);
    g.addColorStop(0, rgba(P.text, f ? 0.95 : 0.4)); g.addColorStop(0.25, rgba(col, 0.7)); g.addColorStop(1, rgba(col, 0));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, R, 0, 6.2832); ctx.fill();
    if (f >= 2) { // lens streak
      ctx.strokeStyle = rgba(col, 0.35); ctx.lineWidth = 1 * DPR;
      ctx.beginPath(); ctx.moveTo(x - R * 2.2, y); ctx.lineTo(x + R * 2.2, y); ctx.moveTo(x, y - R * 1.2); ctx.lineTo(x, y + R * 1.2); ctx.stroke();
    }
    ctx.restore();
    return { f, col };
  }

  function drawParticles() {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.x += p.vx; p.y += p.vy; p.vx *= 0.97; p.vy *= 0.97; p.life -= p.d;
      if (p.life <= 0) { parts.splice(i, 1); continue; }
      ctx.fillStyle = rgba(p.col, p.life * 0.8);
      const r = (0.6 + p.life * 1.4) * DPR; ctx.fillRect(p.x - r / 2, p.y - r / 2, r, r);
    }
    ctx.restore();
  }

  // ---------- signal + spectrum panels ----------
  const sig = document.getElementById('sig'), sctx = sig.getContext('2d');
  const spec = document.getElementById('spec'), pctx = spec.getContext('2d');
  function sizePanel(c) { const r = c.getBoundingClientRect(); c.width = Math.max(1, r.width * DPR); c.height = Math.max(1, r.height * DPR); }
  let sigBase = null;
  function drawSignal() {
    sizePanel(sig); const w = sig.width, h = sig.height, pad = 6 * DPR;
    sctx.clearRect(0, 0, w, h);
    sctx.strokeStyle = rgba(P.border, 1); sctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) { const y = pad + (h - 2 * pad) * i / 4; sctx.beginPath(); sctx.moveTo(0, y); sctx.lineTo(w, y); sctx.stroke(); }
    // pen-state band
    const bh = 3 * DPR;
    for (let i = 0; i < N; i += 4) {
      const f = FL.charCodeAt(i) - 48; if (!f) continue;
      sctx.fillStyle = f >= 2 ? rgba(strokeCol(f, i / N), 0.55) : rgba(P.violet, 0.3);
      sctx.fillRect(i / N * w, h - bh, Math.ceil(4 / N * w) + 1, bh);
    }
    const line = (arr, col, a, lim, yoff) => {
      sctx.strokeStyle = rgba(col, a); sctx.lineWidth = 1.3 * DPR; sctx.beginPath();
      for (let i = 0; i <= lim; i += 2) { const x = i / N * w, y = h / 2 - yoff + arr[i] / Math.max(AX, AY) * (h / 2 - pad) * 0.5; i ? sctx.lineTo(x, y) : sctx.moveTo(x, y); }
      sctx.stroke();
    };
    line(RX, P.cyan, 0.16, N - 1, h * 0.2); line(RY, P.magenta, 0.16, N - 1, -h * 0.2);
    sigBase = sctx.getImageData(0, 0, w, h);
  }
  function updateSignal(i) {
    if (!sigBase) return;
    const w = sig.width, h = sig.height, pad = 6 * DPR;
    sctx.putImageData(sigBase, 0, 0);
    const lim = Math.min(i, N - 1);
    const line = (arr, col, yoff) => {
      sctx.save(); sctx.strokeStyle = rgba(col, 0.95); sctx.shadowColor = rgba(col, 0.9); sctx.shadowBlur = 6 * DPR; sctx.lineWidth = 1.4 * DPR; sctx.beginPath();
      for (let k = 0; k <= lim; k += 2) { const x = k / N * w, y = h / 2 - yoff + arr[k] / Math.max(AX, AY) * (h / 2 - pad) * 0.5; k ? sctx.lineTo(x, y) : sctx.moveTo(x, y); }
      sctx.stroke(); sctx.restore();
    };
    line(RX, P.cyan, h * 0.2); line(RY, P.magenta, -h * 0.2);
    const x = lim / N * w;
    sctx.strokeStyle = rgba(P.text, 0.6); sctx.lineWidth = 1 * DPR; sctx.beginPath(); sctx.moveTo(x, 0); sctx.lineTo(x, h); sctx.stroke();
  }
  const KMAX = 192;
  function drawSpectrum() {
    sizePanel(spec); const w = spec.width, h = spec.height;
    pctx.clearRect(0, 0, w, h);
    const mag = new Float64Array(2 * KMAX + 1), active = new Uint8Array(2 * KMAX + 1);
    for (let i = 0; i < TOT; i++) { const k = CO[i][0]; if (Math.abs(k) <= KMAX) { mag[k + KMAX] = amp[i]; if (i < K) active[k + KMAX] = 1; } }
    const lo = Math.log10(1e-5), hi = Math.log10(amp[0]);
    const bw = w / mag.length;
    for (let j = 0; j < mag.length; j++) {
      const v = Math.max(0, (Math.log10(mag[j] + 1e-12) - lo) / (hi - lo));
      const bh = v * (h - 14 * DPR), x = j * bw, k = j - KMAX;
      const col = k < 0 ? P.magenta : k > 0 ? P.cyan : P.text;
      pctx.fillStyle = rgba(active[j] ? col : P.muted, active[j] ? 0.85 : 0.25);
      pctx.fillRect(x, h - 12 * DPR - bh, Math.max(1, bw - 0.5), bh);
    }
    pctx.fillStyle = rgba(P.muted, 1); pctx.font = `${10 * DPR}px "Share Tech Mono", monospace`; pctx.textAlign = 'center';
    for (const k of [-192, -96, 0, 96, 192]) pctx.fillText(String(k), (k + KMAX + 0.5) * bw, h - 1 * DPR);
  }

  // ---------- HUD + controls ----------
  const $ = id => document.getElementById(id);
  const harm = $('harm'), speed = $('speed');
  const sliderToK = v => Math.max(2, Math.round(Math.exp(Math.log(2) + (Math.log(TOT) - Math.log(2)) * v / 1000)));
  function setK(v, keep) {
    K = sliderToK(v); $('harmO').textContent = K; $('hK').textContent = K; $('hN').textContent = TOT;
    $('hE').textContent = (cumE[K - 1] * 100).toFixed(cumE[K - 1] > 0.999 ? 3 : 2);
    reconstruct(); replayInk(); drawSignal(); drawSpectrum();
  }
  let kTimer = 0;
  harm.addEventListener('input', () => { $('harmO').textContent = sliderToK(+harm.value); clearTimeout(kTimer); kTimer = setTimeout(() => setK(+harm.value), 60); });
  speed.addEventListener('input', () => { st.speed = Math.pow(2, +speed.value); $('speedO').textContent = st.speed.toFixed(st.speed < 1 ? 2 : 1) + 'x'; });
  const setPill = (s, t) => { $('pill').dataset.s = s; $('pillTxt').textContent = t; };
  function setPlaying(p) { st.playing = p; $('play').textContent = p ? 'Pause' : 'Play'; if (!p) setPill('paused', 'Paused'); }
  $('play').addEventListener('click', () => setPlaying(!st.playing));
  function restart() { st.s = 0; st.drawn = 0; st.phase = 'trace'; st.fade = 0; setPlaying(true); }
  $('restart').addEventListener('click', restart);
  const bindT = (id, key, redraw) => $(id).addEventListener('change', e => { opt[key] = e.target.checked; if (redraw) replayInk(); });
  bindT('tEpi', 'epi'); bindT('tSketch', 'sketch', true); bindT('tTravel', 'travel', true); bindT('tGrid', 'grid'); bindT('tLoop', 'loop');
  document.addEventListener('keydown', e => { if (e.code === 'Space' && e.target === document.body) { e.preventDefault(); setPlaying(!st.playing); } });
  const LBL = ['Travel', 'Sketch', 'Ink', 'Ink · magenta', 'Ink · cyan', 'Ink · violet'];
  $('flow').addEventListener('input', e => { opt.flowAmt = +e.target.value; $('flowO').textContent = opt.flowAmt.toFixed(1); });
  bindT('tFil', 'fil');

  // tabs
  const tabs = [...document.querySelectorAll('.tab')];
  function selectTab(i) {
    tabs.forEach((b, j) => { b.setAttribute('aria-selected', j === i ? 'true' : 'false'); b.tabIndex = j === i ? 0 : -1; });
    loadSet(i);
    $('srcNote').textContent = SETS[i].src; $('nVal').textContent = N; $('sCount').textContent = SETS[i].strokes.length;
    parts.length = 0;
    st.s = 0; st.drawn = 0; st.phase = 'trace'; st.fade = 0;
    resize(); setK(+harm.value);
    if (RM) { st.s = N; st.phase = 'hold'; }
    try { localStorage.setItem('rabble-fourier-tab', String(i)); } catch (e) {}
  }
  tabs.forEach((b, i) => {
    b.addEventListener('click', () => selectTab(i));
    b.addEventListener('keydown', e => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const j = (i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length; tabs[j].focus(); selectTab(j); } });
  });

  // ---------- loop ----------
  let last = performance.now(), T0 = last;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const t = RM ? 0 : (now - T0) / 1000;
    let artAlpha = 1;
    if (st.playing) {
      if (st.phase === 'trace') {
        setPill('run', 'Tracing');
        st.s = Math.min(N, st.s + BASE * st.speed * dt);
        if (st.s >= N) { st.phase = 'hold'; st.hold = 0; }
      } else if (st.phase === 'hold') {
        setPill('done', 'Complete');
        st.hold += dt;
        if (st.hold > 4 && opt.loop) { st.phase = 'fade'; st.fade = 0; }
      } else if (st.phase === 'fade') {
        st.fade += dt;
        if (st.fade > 1.6) { st.s = 0; st.phase = 'trace'; }
      }
    }
    if (st.phase === 'fade') artAlpha = Math.max(0, 1 - st.fade / 1.6);
    const upto = st.phase === 'trace' ? Math.floor(st.s) : N;
    renderArt(t, upto, artAlpha);
    drawBg(t);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const pulse = st.phase === 'hold' ? 1.1 + 0.5 * Math.sin(st.hold * 3) : 0.85;
    ctx.globalAlpha = Math.min(1, pulse); ctx.drawImage(bloom, 0, 0, W, H);
    if (pulse > 1) { ctx.globalAlpha = pulse - 1; ctx.drawImage(bloom, 0, 0, W, H); }
    ctx.globalAlpha = 0.16; ctx.drawImage(ink, -1 * DPR, 0); ctx.drawImage(ink, 1 * DPR, 0);
    ctx.globalAlpha = 1; ctx.drawImage(ink, 0, 0);
    ctx.restore();
    const si = Math.floor(st.s) % N;
    if (st.phase === 'trace') {
      let tx, ty;
      if (opt.epi) [tx, ty] = drawEpicycles(st.s); else [tx, ty] = map(RX[si], RY[si]);
      const { f, col } = drawTip(tx, ty, si, t);
      if (st.playing && f >= 2) spawn(tx, ty, col, 2); else if (st.playing && f === 1 && Math.random() < 0.4) spawn(tx, ty, col, 1);
      $('hL').textContent = LBL[f]; $('hL').className = 'lyr-' + Math.min(f, 2);
    } else { $('hL').textContent = 'Rest'; $('hL').className = 'lyr-0'; }
    drawParticles();
    $('hT').textContent = (st.s / N).toFixed(4); $('hS').textContent = Math.floor(st.s);
    updateSignal(st.phase === 'trace' ? Math.floor(st.s) : N - 1);
    requestAnimationFrame(frame);
  }

  let startTab = 0; try { const v = +localStorage.getItem('rabble-fourier-tab'); if (v >= 0 && v < SETS.length) startTab = v; } catch (e) {}
  setPlaying(st.playing);
  selectTab(startTab);
  new ResizeObserver(() => resize()).observe(stage);
  requestAnimationFrame(frame);
})();
}
