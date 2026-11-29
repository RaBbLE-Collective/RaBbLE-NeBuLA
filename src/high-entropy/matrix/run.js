/**
 * high-entropy/matrix/run.js: moved from RaBbLE-Xperimental (drop 20261106-rabble-matrix-builder), body unchanged (S358), poles on the palette (S359).
 * `env` stands in for the page: document is the element's shadow root, and timers, listeners and audio stop with it.
 */
export function run({ document, window, requestAnimationFrame, cancelAnimationFrame, addEventListener, removeEventListener, setTimeout, setInterval, clearTimeout, clearInterval, THREE, AudioContext, ResizeObserver, IntersectionObserver, MutationObserver }) {
(function () {
  'use strict';

  /* Cell word, 5 bits: S bracket, EL / ER eye colors (1 = magenta), PL / PR portal heights (1 = on top).
     With the Unstable switch off, the right slot is always the complement of the left slot in each pair.
     The low 4 bits read directly as the digits EL ER PL PR. */
  var S = 16, EL = 8, ER = 4, PL = 2, PR = 1;
  var INTERIOR = EL | ER | PL | PR;
  var REST = ER | PL; /* cyan left, magenta right, left portal on top: interior label 01 */
  var MAXN = 255;
  var PREV_R = 24, PREV_C = 40;
  var PAL = { ink: '#0A0A0F', paper: '#FFFFFF', cyan: '#00f5ff', mag: '#ff2d9b' };
  var PX = 230, PY = 188;
  var RATIO = PY / PX;
  var KEY = 'rabble-matrix-builder-v3';
  var NAMES = { '01': 'Rest', '11': 'Swap', '00': 'Mirror', '10': 'Swap-Mirror' };
  var WORKING = { 0: 'cold, very sad', 3: 'odd state', 12: 'odd state?', 15: 'angry, alarmed' };

  /* ---- the one shared dataset ---- */
  var rows = 8, cols = 8, rules = 'balanced';
  var words = new Uint8Array(64);
  var sel = 0, tool = 'gesture', fmt = 'words', view = 'matrix';
  var locks = { set: true, eyes: true, portals: true };
  var hist = [];

  var $ = function (id) { return document.getElementById(id); };
  var canvas = $('stage');

  /* ---------- cell model ---------- */
  function bit(w, m) { return (w & m) ? 1 : 0; }
  function eyeSev(w) { return bit(w, EL) === bit(w, ER) ? 1 : 0; }
  function portalSev(w) { return bit(w, PL) === bit(w, PR) ? 1 : 0; }
  function severity(w) { return eyeSev(w) + portalSev(w); }
  function isUnstable(w) { return severity(w) > 0; }
  function snap(w) { /* nearest stable form: keep the left slot of each pair */
    return (w & S) | (w & EL ? EL : ER) | (w & PL ? PL : PR);
  }
  function allowed() {
    return (locks.set ? S : 0) | (locks.eyes ? (EL | ER) : 0) | (locks.portals ? (PL | PR) : 0);
  }
  function expand3(w3) { /* 3-bit label (set, color, orientation) to a stable 5-bit word */
    return ((w3 & 4) ? S : 0) | ((w3 & 2) ? EL : ER) | ((w3 & 1) ? PL : PR);
  }
  function defaultWords() {
    var w = new Uint8Array(rows * cols);
    for (var r = 0; r < rows; r++) for (var c = 0; c < cols; c++) {
      w[r * cols + c] = (((r + c) % 2 === 0) ? S : 0) | ((r % 2) ? (EL | PL) : REST);
    }
    return w;
  }

  function cellMarkup(w) {
    var frame = (w & S)
      ? '<path d="M-64 -66H-88V66H-64M64 -66H88V66H64" fill="none" stroke="' + PAL.ink + '" stroke-width="6" stroke-linejoin="miter"/>'
      : '<path d="M-72 -66Q-104 0 -72 66M72 -66Q104 0 72 66" fill="none" stroke="' + PAL.ink + '" stroke-width="6" stroke-linecap="round"/>';
    var ly = (w & PL) ? -27 : 27, ry = (w & PR) ? -27 : 27;
    var portals = '<g fill="' + PAL.ink + '"><ellipse cx="-30" cy="' + ly + '" rx="40" ry="15"/><ellipse cx="30" cy="' + ry + '" rx="40" ry="15"/></g>';
    /* each eye hangs from its own portal: down from a top portal, up from a bottom portal */
    var le = (w & PL) ? 7 : -7, re = (w & PR) ? 7 : -7;
    var eyes = '<g fill="' + PAL.paper + '" stroke-width="6">' +
      '<ellipse cx="-29" cy="' + le + '" rx="14" ry="37" stroke="' + ((w & EL) ? PAL.mag : PAL.cyan) + '"/>' +
      '<ellipse cx="29" cy="' + re + '" rx="14" ry="37" stroke="' + ((w & ER) ? PAL.mag : PAL.cyan) + '"/></g>';
    return frame + portals + eyes;
  }

  /* ---------- sprites (one small image per word, cached by size) ---------- */
  var spriteMap = {};
  function loadSprite(word, sw, sh) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.width = sw; img.height = sh;
      img.onload = function () { resolve(img); };
      img.onerror = reject;
      var svgText = '<svg xmlns="http://www.w3.org/2000/svg" width="' + sw + '" height="' + sh + '" viewBox="-115 -94 230 188">' + cellMarkup(word) + '</svg>';
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgText);
    });
  }
  function getSprites(sw, sh) {
    var key = sw + 'x' + sh;
    if (spriteMap[key]) return spriteMap[key];
    var keys = Object.keys(spriteMap);
    if (keys.length > 8) delete spriteMap[keys[0]];
    var ps = [];
    for (var w = 0; w < 32; w++) ps.push(loadSprite(w, sw, sh));
    spriteMap[key] = Promise.all(ps);
    return spriteMap[key];
  }

  /* ---------- canvas stage: draws only the visible cells, with zoom and pan ---------- */
  var vw = { cw: 40, ox: 0, oy: 0, fit: true, W: 300, H: 300, dpr: 1 };
  var spr = { want: 0, cur: null };
  var hud = null, drawQueued = false;
  var BUCKETS = [8, 12, 16, 24, 32, 48, 64, 96, 128, 192, 256];
  function chOf() { return vw.cw * RATIO; }
  function fitCw() { return Math.min(vw.W / cols, vw.H / (rows * RATIO)); }
  function clampPan() {
    var gw = cols * vw.cw, gh = rows * chOf();
    vw.ox = gw <= vw.W ? (vw.W - gw) / 2 : Math.min(0, Math.max(vw.W - gw, vw.ox));
    vw.oy = gh <= vw.H ? (vw.H - gh) / 2 : Math.min(0, Math.max(vw.H - gh, vw.oy));
  }
  function fitView() { vw.cw = fitCw(); vw.fit = true; clampPan(); }
  function layoutStage() {
    var box = $('stageBox'), W = Math.max(120, box.clientWidth);
    var maxH = Math.max(280, Math.min(760, window.innerHeight * 0.72));
    var gridH = rows * (W / cols) * RATIO;
    var H = Math.max(120, Math.round(Math.min(gridH, maxH)));
    vw.W = W; vw.H = H; vw.dpr = window.devicePixelRatio || 1;
    canvas.style.height = H + 'px';
    canvas.width = Math.round(W * vw.dpr); canvas.height = Math.round(H * vw.dpr);
    if (vw.fit) fitView(); else { vw.cw = Math.max(vw.cw, fitCw()); clampPan(); }
    queueDraw();
  }
  function zoomAt(factor, ax, ay) {
    var f = fitCw(), cw0 = vw.cw, cw1 = Math.max(f, Math.min(160, cw0 * factor));
    var gx = (ax - vw.ox) / cw0, gy = (ay - vw.oy) / (cw0 * RATIO);
    vw.cw = cw1; vw.ox = ax - gx * cw1; vw.oy = ay - gy * cw1 * RATIO;
    vw.fit = Math.abs(cw1 - f) < 0.01;
    clampPan(); queueDraw(); renderZoomInfo();
  }
  function renderZoomInfo() {
    var vis = Math.min(cols, Math.ceil(vw.W / vw.cw)), visR = Math.min(rows, Math.ceil(vw.H / chOf()));
    $('zFit').setAttribute('aria-pressed', vw.fit ? 'true' : 'false');
    $('zOut').disabled = vw.fit; $('zIn').disabled = vw.cw >= 160;
    $('zFit').title = 'Showing about ' + vis + ' columns and ' + visR + ' rows';
  }
  function ensureVisible(i) {
    var c = i % cols, r = Math.floor(i / cols), cw = vw.cw, ch = chOf();
    var x = vw.ox + c * cw, y = vw.oy + r * ch;
    if (x < 0) vw.ox -= x; else if (x + cw > vw.W) vw.ox -= x + cw - vw.W;
    if (y < 0) vw.oy -= y; else if (y + ch > vw.H) vw.oy -= y + ch - vw.H;
    clampPan();
  }
  function queueDraw() {
    if (drawQueued) return;
    drawQueued = true;
    requestAnimationFrame(function () { drawQueued = false; draw(); });
  }
  function needSprites() {
    var need = vw.cw * vw.dpr, bucket = BUCKETS[BUCKETS.length - 1];
    for (var k = 0; k < BUCKETS.length; k++) if (BUCKETS[k] >= need) { bucket = BUCKETS[k]; break; }
    if (spr.want === bucket) return;
    spr.want = bucket;
    getSprites(bucket, Math.round(bucket * RATIO)).then(function (imgs) {
      if (spr.want === bucket) { spr.cur = { size: bucket, imgs: imgs }; queueDraw(); }
    });
  }
  function dashedRect(ctx, x, y, w, h, color, lw, fill) {
    ctx.save();
    ctx.lineWidth = lw; ctx.strokeStyle = color; ctx.setLineDash([lw * 3, lw * 1.8]);
    if (fill) { ctx.fillStyle = fill; ctx.fillRect(x, y, w, h); }
    ctx.strokeRect(x, y, w, h); ctx.restore();
  }
  function draw() {
    var ctx = canvas.getContext('2d'), d = vw.dpr;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.fillStyle = PAL.paper; ctx.fillRect(0, 0, vw.W, vw.H);
    var cw = vw.cw, ch = chOf();
    needSprites();
    var imgs = spr.cur ? spr.cur.imgs : null;
    var c0 = Math.max(0, Math.floor(-vw.ox / cw)), c1 = Math.min(cols - 1, Math.floor((vw.W - vw.ox) / cw));
    var r0 = Math.max(0, Math.floor(-vw.oy / ch)), r1 = Math.min(rows - 1, Math.floor((vw.H - vw.oy) / ch));
    var r, c, w, x, y;
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    if (imgs) {
      for (r = r0; r <= r1; r++) for (c = c0; c <= c1; c++) {
        w = words[r * cols + c];
        ctx.drawImage(imgs[w], vw.ox + c * cw, vw.oy + r * ch, cw, ch);
      }
    }
    if (cw >= 16) {
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = '700 ' + Math.round(19 / 230 * cw) + 'px "DM Mono", monospace';
      for (r = r0; r <= r1; r++) for (c = c0; c <= c1; c++) {
        w = words[r * cols + c];
        var s = severity(w);
        if (!s) continue;
        x = vw.ox + (c + 0.5) * cw - 102 / 230 * cw; y = vw.oy + (r + 0.5) * ch - 80 / 188 * ch;
        ctx.fillStyle = '#A84A00'; ctx.beginPath(); ctx.arc(x, y, 12 / 230 * cw, 0, 6.2832); ctx.fill();
        ctx.fillStyle = '#FFFFFF'; ctx.fillText(String(s), x, y + 0.5);
      }
    }
    var inset = 10 / 230 * cw, lw = Math.max(1.5, cw * 0.026);
    var sc = sel % cols, sr = Math.floor(sel / cols);
    dashedRect(ctx, vw.ox + sc * cw + inset, vw.oy + sr * ch + inset, cw - 2 * inset, ch - 2 * inset, '#ff2d9b', lw);
    if (hud) {
      var hc = hud.i % cols, hr = Math.floor(hud.i / cols), hx = vw.ox + hc * cw + inset, hw = cw - 2 * inset;
      if (hud.scope === 'left') hw = hw / 2;
      if (hud.scope === 'right') { hw = hw / 2; hx += hw; }
      dashedRect(ctx, hx, vw.oy + hr * ch + inset, hw, ch - 2 * inset, hud.color, lw * 1.4, 'rgba(255,45,155,0.08)');
    }
  }
  function buildGrid() {
    spr.want = 0;
    if (sel >= rows * cols) sel = rows * cols - 1;
    vw.fit = true;
    layoutStage();
    renderZoomInfo();
  }
  function refreshCell() { queueDraw(); }
  function updateSel() { queueDraw(); }

  function pointIn(e) {
    var rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }
  function cellAt(e) {
    var p = pointIn(e), c = Math.floor((p.x - vw.ox) / vw.cw), r = Math.floor((p.y - vw.oy) / chOf());
    if (c < 0 || r < 0 || c >= cols || r >= rows) return -1;
    return r * cols + c;
  }
  function cellFrac(e) {
    var p = pointIn(e), g = (p.x - vw.ox) / vw.cw;
    return g - Math.floor(g);
  }
  function showHud(i, scope, color) { hud = { i: i, scope: scope, color: color }; queueDraw(); }
  function hideHud() { hud = null; queueDraw(); }

  /* ---------- history, status, persistence ---------- */
  function snapshot() { return { rows: rows, cols: cols, rules: rules, words: new Uint8Array(words) }; }
  function pushHist() {
    hist.push(snapshot());
    if (hist.length > 60) hist.shift();
    $('undo').disabled = false;
  }
  function say(msg) { $('status').textContent = msg || ''; }
  function packWords(w) {
    var out = [], i;
    for (i = 0; i < w.length; i += 4096) out.push(String.fromCharCode.apply(null, Array.prototype.map.call(w.subarray(i, i + 4096), function (v) { return v + 48; })));
    return out.join('');
  }
  function unpackWords(s) {
    var w = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) w[i] = (s.charCodeAt(i) - 48) & 31;
    return w;
  }
  var saveTimer = null;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try {
        localStorage.setItem(KEY, JSON.stringify({ rows: rows, cols: cols, rules: rules, w: packWords(words), locks: locks, fmt: fmt, view: view }));
      } catch (e) { /* storage can be unavailable or full; the page still works */ }
    }, 400);
  }
  function load() {
    try {
      var o = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!o || o.rows < 1 || o.cols < 1 || o.rows > MAXN || o.cols > MAXN || typeof o.w !== 'string' || o.w.length !== o.rows * o.cols) return false;
      rows = o.rows | 0; cols = o.cols | 0;
      rules = o.rules === 'free' ? 'free' : 'balanced';
      words = unpackWords(o.w);
      if (rules === 'balanced') for (var i = 0; i < words.length; i++) words[i] = snap(words[i]);
      if (o.locks) locks = { set: o.locks.set !== false, eyes: o.locks.eyes !== false, portals: o.locks.portals !== false };
      if (o.fmt === 'planes' || o.fmt === 'interior' || o.fmt === 'words') fmt = o.fmt;
      if (o.view === 'states' || o.view === 'lab' || o.view === 'matrix') view = o.view;
      return true;
    } catch (e) { return false; }
  }

  /* ---------- output text ---------- */
  function b(v) { return v ? '1' : '0'; }
  function wordStr(w) {
    return rules === 'balanced'
      ? b(w & S) + b(w & EL) + b(w & PL)
      : b(w & S) + '.' + b(w & EL) + b(w & ER) + '.' + b(w & PL) + b(w & PR);
  }
  function interiorStr(w) {
    return rules === 'balanced' ? b(w & EL) + b(w & PL) : b(w & EL) + b(w & ER) + '/' + b(w & PL) + b(w & PR);
  }
  function grid(fn, full) {
    var lines = [], rl = full ? rows : Math.min(rows, PREV_R), cl = full ? cols : Math.min(cols, PREV_C);
    for (var r = 0; r < rl; r++) {
      var row = [];
      for (var c = 0; c < cl; c++) row.push(fn(words[r * cols + c]));
      lines.push(row.join(' '));
    }
    return lines.join('\n');
  }
  function outputText(full) {
    var t;
    if (fmt === 'planes') {
      if (rules === 'balanced') {
        t = 'set\n' + grid(function (w) { return b(w & S); }, full) +
          '\n\ncolor\n' + grid(function (w) { return b(w & EL); }, full) +
          '\n\norientation\n' + grid(function (w) { return b(w & PL); }, full);
      } else {
        t = 'set\n' + grid(function (w) { return b(w & S); }, full) +
          '\n\neyes (L R)\n' + grid(function (w) { return b(w & EL) + b(w & ER); }, full) +
          '\n\nportals (L R)\n' + grid(function (w) { return b(w & PL) + b(w & PR); }, full);
      }
    } else {
      t = grid(fmt === 'interior' ? interiorStr : wordStr, full);
    }
    return t;
  }
  function previewNote() {
    return (rows > PREV_R || cols > PREV_C)
      ? 'Preview: the first ' + Math.min(rows, PREV_R) + ' rows and ' + Math.min(cols, PREV_C) + ' columns of ' + rows + '×' + cols + '. Copy matrix or Save JSON gives the whole thing.'
      : '';
  }
  function legendText() {
    var bal = rules === 'balanced';
    if (fmt === 'words') return bal
      ? 'Word = set, color, orientation. Set 1 is [ ]. Color 1 is a magenta eye on the left. Orientation 1 is the left portal on top.'
      : 'Word = set . eyes (L R) . portals (L R). Set 1 is [ ]. Eye 1 is magenta. Portal 1 is on top.';
    if (fmt === 'planes') return bal
      ? 'Three binary matrices. Each one is a single bit of the word.'
      : 'Set is one bit. Eyes and portals are two digits per cell, left slot first.';
    return bal
      ? 'Interior label = left eye color, left portal height. 01 Rest, 11 Swap, 00 Mirror, 10 Swap-Mirror.'
      : 'Interior = eyes (L R) / portals (L R). A pair is balanced when its digits differ.';
  }
  function jsonObj() {
    function plane(fn) {
      var out = [];
      for (var r = 0; r < rows; r++) { var row = []; for (var c = 0; c < cols; c++) row.push(fn(words[r * cols + c])); out.push(row); }
      return out;
    }
    return {
      format: 'rabble-matrix', version: 1, rows: rows, cols: cols, rules: rules,
      set: plane(function (w) { return w & S ? 1 : 0; }),
      eyes: plane(function (w) { return b(w & EL) + b(w & ER); }),
      portals: plane(function (w) { return b(w & PL) + b(w & PR); })
    };
  }
  function svgString() {
    var W = cols * PX + 60, H = rows * PY + 60, used = {}, i, w;
    for (i = 0; i < words.length; i++) used[words[i]] = 1;
    var out = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ' + W + ' ' + H + '" width="' + Math.round(W / 2) + '" height="' + Math.round(H / 2) + '"><defs>';
    Object.keys(used).forEach(function (k) { out += '<g id="w' + k + '">' + cellMarkup(+k) + '</g>'; });
    out += '</defs>';
    if ($('optBg').checked) out += '<rect width="' + W + '" height="' + H + '" fill="' + PAL.paper + '"/>';
    for (i = 0; i < words.length; i++) {
      w = words[i];
      out += '<use href="#w' + w + '" xlink:href="#w' + w + '" x="' + (30 + (i % cols) * PX + PX / 2) + '" y="' + (30 + Math.floor(i / cols) * PY + PY / 2) + '"/>';
    }
    return out + '</svg>';
  }

  /* ---------- inspector and summary ---------- */
  var SLOTS = [
    { key: 'S', mask: S, name: 'Set', val: function (w) { return (w & S) ? '[ ]' : '( )'; } },
    { key: 'EL', mask: EL, name: 'Eye L', val: function (w) { return (w & EL) ? 'magenta' : 'cyan'; } },
    { key: 'ER', mask: ER, name: 'Eye R', val: function (w) { return (w & ER) ? 'magenta' : 'cyan'; } },
    { key: 'PL', mask: PL, name: 'Portal L', val: function (w) { return (w & PL) ? 'top' : 'bottom'; } },
    { key: 'PR', mask: PR, name: 'Portal R', val: function (w) { return (w & PR) ? 'top' : 'bottom'; } }
  ];
  function buildSlots() {
    $('slots').innerHTML = SLOTS.map(function (s, k) {
      return '<button type="button" class="slot" data-k="' + k + '" aria-pressed="false"><b></b><span></span></button>';
    }).join('');
  }
  function imbalanceText(w) {
    var de = bit(w, EL) + bit(w, ER) - 1, dp = bit(w, PL) + bit(w, PR) - 1;
    function name(d, lo, hi) { return d < 0 ? 'both ' + lo : d > 0 ? 'both ' + hi : 'balanced'; }
    return 'eyes ' + name(de, 'cyan', 'magenta') + ', portals ' + name(dp, 'bottom', 'top');
  }
  function renderInspector() {
    var w = words[sel], r = Math.floor(sel / cols), c = sel % cols;
    $('cellName').textContent = 'Row ' + (r + 1) + ', column ' + (c + 1);
    $('cellWord').textContent = wordStr(w);
    var sev = severity(w), key = b(w & EL) + b(w & PL), lab = WORKING[w & INTERIOR];
    $('cellInterior').innerHTML = sev
      ? '<b>Unstable.</b> ' + imbalanceText(w) + '.' + (lab ? ' Working name: ' + lab + '.' : '')
      : 'Stable form: ' + NAMES[key] + ' (interior ' + key + ').';
    var btns = $('slots').children;
    for (var k = 0; k < SLOTS.length; k++) {
      var s = SLOTS[k], el = btns[k], on = !!(w & s.mask);
      el.setAttribute('aria-pressed', on ? 'true' : 'false');
      el.querySelector('b').textContent = on ? '1' : '0';
      el.querySelector('span').textContent = s.name + ' ' + s.val(w);
      el.disabled = rules === 'balanced' && (s.key === 'ER' || s.key === 'PR');
      el.title = el.disabled ? 'This slot always mirrors the other one in its pair. Turn on the Unstable switch to set it on its own.' : '';
    }
  }
  function renderSummary() {
    var n = rows * cols, u = 0;
    for (var i = 0; i < n; i++) if (isUnstable(words[i])) u++;
    $('summary').innerHTML = rows + '×' + cols + ' · ' + n + ' cells · ' + (u ? '<b>' + u + ' unstable</b>' : 'all stable');
    $('subline').textContent = rows + '×' + cols + ' · ' + (rules === 'balanced' ? 'balanced · 3 bits per cell' : 'unstable on · 5 bits per cell');
  }

  var HINTS = {
    gesture: 'Tap, swipe, long swipe, or tap and hold on any cell. The Gestures panel lists what each one does.',
    move: 'Drag to pan the view. Use + and − or the Fit button to change the zoom.',
    set: 'Tap or drag over cells to switch their brackets.',
    eyes: 'Tap or drag over cells to swap the eye colors.',
    portals: 'Tap or drag over cells to flip the portals.',
    stamp: 'Press a cell to pick up its look, then drag over other cells to copy it onto them. Locked planes are skipped.',
    eyeL: 'Flip the left eye on its own. This can make a cell unstable.',
    eyeR: 'Flip the right eye on its own. This can make a cell unstable.',
    portalL: 'Flip the left portal on its own. This can make a cell unstable.',
    portalR: 'Flip the right portal on its own. This can make a cell unstable.'
  };
  var TOOLS = [
    ['gesture', 'Gestures', false], ['move', 'Move', false], ['set', 'Set', false], ['eyes', 'Eyes', false], ['portals', 'Portals', false], ['stamp', 'Stamp', false],
    ['eyeL', 'Eye L', true], ['eyeR', 'Eye R', true], ['portalL', 'Portal L', true], ['portalR', 'Portal R', true]
  ];
  function isSlotTool(t) { return TOOLS.some(function (x) { return x[2] && x[0] === t; }); }
  function buildTools() {
    $('tools').innerHTML = TOOLS.map(function (t) {
      return '<button type="button" class="tool" data-tool="' + t[0] + '" aria-pressed="false"' + (t[2] ? ' data-free="1"' : '') + '>' + t[1] + '</button>';
    }).join('');
  }
  function renderControls() {
    $('rows').value = rows; $('cols').value = cols;
    [].forEach.call($('presets').children, function (p) {
      p.setAttribute('aria-pressed', (p.dataset.r == rows && p.dataset.c == cols) ? 'true' : 'false');
    });
    var free = rules === 'free';
    $('entropy').setAttribute('aria-checked', free ? 'true' : 'false');
    $('entropyNote').textContent = free ? 'On: unstable states allowed' : 'Off: stable forms only';
    $('rulesNote').textContent = free
      ? 'The Unstable switch is on. Any slot can be set on its own. A cell that breaks balance shows a number: how many pairs are out of balance.'
      : 'Each pair stays balanced: one eye magenta and one cyan, one portal on top and one on the bottom. 4 stable forms.';
    [].forEach.call($('tools').children, function (t) {
      if (t.dataset.free) t.hidden = !free;
      t.setAttribute('aria-pressed', t.dataset.tool === tool ? 'true' : 'false');
    });
    canvas.classList.toggle('move', tool === 'move');
    $('hint').textContent = HINTS[tool];
    $('lockSet').checked = locks.set; $('lockEyes').checked = locks.eyes; $('lockPortals').checked = locks.portals;
    [].forEach.call(document.querySelectorAll('.plane[data-plane] .pbtn'), function (btn) {
      btn.disabled = !locks[btn.closest('.plane').dataset.plane];
    });
    [].forEach.call($('fmt').children, function (p) { p.setAttribute('aria-pressed', p.dataset.fmt === fmt ? 'true' : 'false'); });
  }
  function renderOutputs() {
    $('outText').textContent = outputText(false);
    $('legend').textContent = (previewNote() ? previewNote() + ' ' : '') + legendText();
    renderSummary();
    renderInspector();
    if (view === 'states') renderStates();
  }
  function renderAll() {
    queueDraw();
    renderControls();
    renderOutputs();
    renderZoomInfo();
    save();
  }
  var outTimer = null;
  function commit() { /* cheap path for painting: redraw now, refresh text soon */
    queueDraw(); renderSummary(); renderInspector();
    clearTimeout(outTimer);
    outTimer = setTimeout(function () { $('outText').textContent = outputText(false); if (view === 'states') renderStates(); }, 120);
    save();
  }

  /* ---------- views ---------- */
  function setView(v) {
    view = v;
    $('viewMatrix').hidden = v !== 'matrix';
    $('viewStates').hidden = v !== 'states';
    $('viewLab').hidden = v !== 'lab';
    [].forEach.call($('tabs').children, function (t) { t.setAttribute('aria-selected', t.dataset.view === v ? 'true' : 'false'); });
    if (v === 'matrix') layoutStage();
    if (v === 'states') renderStates();
    if (v === 'lab') queueLab();
    save();
  }

  /* ---------- editing ---------- */
  function setSize(r, c) {
    r = Math.max(1, Math.min(MAXN, r | 0)); c = Math.max(1, Math.min(MAXN, c | 0));
    if (r === rows && c === cols) { renderControls(); return; }
    pushHist();
    var nw = new Uint8Array(r * c);
    for (var i = 0; i < r; i++) for (var j = 0; j < c; j++) {
      nw[i * c + j] = (i < rows && j < cols) ? words[i * cols + j] : REST;
    }
    rows = r; cols = c; words = nw;
    sel = Math.min(sel, rows * cols - 1);
    buildGrid(); renderAll();
    say('Grid is now ' + rows + '×' + cols + '. New cells start as ( ) with the Rest interior.');
  }
  function setRules(rl) {
    if (rl === rules) return;
    pushHist();
    var n = 0;
    if (rl === 'balanced') {
      for (var i = 0; i < words.length; i++) { var s = snap(words[i]); if (s !== words[i]) { n++; words[i] = s; } }
    }
    rules = rl;
    if (rl === 'balanced' && isSlotTool(tool)) tool = 'gesture';
    renderAll();
    if (view === 'lab') queueLab();
    say(rl === 'balanced'
      ? (n ? n + ' unstable cells snapped to the nearest stable form, keeping the left slot of each pair.' : 'Unstable off. Every cell was already stable.')
      : 'Unstable on. Unstable states are allowed.');
  }
  function flipBits(i, mask, done) {
    var m = mask & allowed();
    if (!m) { say('That plane is locked.'); return false; }
    pushHist();
    words[i] ^= m; commit();
    if (done) say(done);
    return true;
  }
  function toolMask(t) {
    return { set: S, eyes: EL | ER, portals: PL | PR, eyeL: EL, eyeR: ER, portalL: PL, portalR: PR }[t] || 0;
  }
  function applyAt(i, srcWord) {
    var a = allowed();
    if (srcWord !== undefined) { words[i] = (words[i] & ~a) | (srcWord & a); }
    else { words[i] ^= (toolMask(tool) & a); }
    queueDraw();
  }

  /* ---------- gestures ---------- */
  var SHORT = 14, LONG = 80, HOLD_MS = 420, SLOP = 10;
  var PINK = '#ff2d9b', AMBER = '#A84A00';
  function classify(dx, dy, fx) {
    var ax = Math.abs(dx), ay = Math.abs(dy), d = Math.hypot(dx, dy);
    if (d < SHORT) return { kind: 'tap', mask: S, scope: 'cell', color: PINK, label: 'Release to switch the bracket', done: '' };
    var diag = Math.min(ax, ay) >= 0.5 * Math.max(ax, ay), horiz = !diag && ax > ay;
    var long = d >= LONG, free = rules === 'free', right = fx >= 0.5;
    if (long && free) {
      var side = right ? 'right' : 'left', eye = right ? ER : EL, portal = right ? PR : PL;
      if (diag) return { kind: 'slot', mask: eye | portal, scope: side, color: AMBER, label: 'Release to flip the ' + side + ' eye and portal', done: 'Flipped the ' + side + ' eye and portal.' };
      if (horiz) return { kind: 'slot', mask: eye, scope: side, color: AMBER, label: 'Release to flip the ' + side + ' eye alone', done: 'Flipped the ' + side + ' eye alone.' };
      return { kind: 'slot', mask: portal, scope: side, color: AMBER, label: 'Release to flip the ' + side + ' portal alone', done: 'Flipped the ' + side + ' portal alone.' };
    }
    var tail = long && !free ? ' (single slots need the Unstable switch)' : '';
    if (diag) return { kind: 'pair', mask: EL | ER | PL | PR, scope: 'cell', color: PINK, label: 'Release to swap the eyes and flip the portals' + tail, done: 'Swapped the eyes and flipped the portals.' };
    if (horiz) return { kind: 'pair', mask: EL | ER, scope: 'cell', color: PINK, label: 'Release to swap both eye colors' + tail, done: 'Swapped both eye colors.' };
    return { kind: 'pair', mask: PL | PR, scope: 'cell', color: PINK, label: 'Release to flip both portals' + tail, done: 'Flipped both portals.' };
  }

  var drag = null, ptrs = {}, nav = null, navLock = false;
  function ptrCount() { return Object.keys(ptrs).length; }
  function beginCarry() {
    if (!drag || drag.mode !== 'pending') return;
    if (!allowed()) { say('All planes are locked.'); drag = null; return; }
    drag.mode = 'carry'; drag.seen[drag.i] = 1;
    pushHist();
    showHud(drag.i, 'cell', PINK);
    say('Holding this look. Drag over cells to paint it.');
    try { if (navigator.vibrate) navigator.vibrate(12); } catch (e) { /* haptics are optional */ }
  }
  function startNav() {
    var ids = Object.keys(ptrs), a = ptrs[ids[0]], b2 = ptrs[ids[1]], r = canvas.getBoundingClientRect();
    var mx = (a.x + b2.x) / 2 - r.left, my = (a.y + b2.y) / 2 - r.top;
    nav = { dist: Math.max(10, Math.hypot(a.x - b2.x, a.y - b2.y)), cw0: vw.cw, gx: (mx - vw.ox) / vw.cw, gy: (my - vw.oy) / chOf() };
  }
  function updateNav() {
    var ids = Object.keys(ptrs);
    if (ids.length < 2 || !nav) return;
    var a = ptrs[ids[0]], b2 = ptrs[ids[1]], r = canvas.getBoundingClientRect();
    var mx = (a.x + b2.x) / 2 - r.left, my = (a.y + b2.y) / 2 - r.top;
    var dist = Math.max(10, Math.hypot(a.x - b2.x, a.y - b2.y)), f = fitCw();
    vw.cw = Math.max(f, Math.min(160, nav.cw0 * dist / nav.dist));
    vw.ox = mx - nav.gx * vw.cw; vw.oy = my - nav.gy * vw.cw * RATIO;
    vw.fit = Math.abs(vw.cw - f) < 0.01;
    clampPan(); queueDraw(); renderZoomInfo();
  }
  canvas.addEventListener('pointerdown', function (e) {
    ptrs[e.pointerId] = { x: e.clientX, y: e.clientY };
    try { canvas.setPointerCapture(e.pointerId); } catch (x) { /* capture is optional */ }
    if (ptrCount() >= 2) {
      if (drag) { clearTimeout(drag.timer); drag = null; hideHud(); }
      navLock = true; startNav(); e.preventDefault();
      return;
    }
    if (navLock) return;
    e.preventDefault();
    canvas.focus({ preventScroll: true });
    if (tool === 'move' || e.button === 1) {
      drag = { mode: 'pan', x: e.clientX, y: e.clientY, ox: vw.ox, oy: vw.oy, seen: {} };
      return;
    }
    var i = cellAt(e);
    if (i < 0) return;
    sel = i; queueDraw(); renderInspector();
    drag = { x: e.clientX, y: e.clientY, i: i, fx: cellFrac(e), mode: 'pending', seen: {}, src: words[i], timer: null };
    if (tool === 'gesture') {
      drag.timer = setTimeout(beginCarry, HOLD_MS);
      return;
    }
    var m = tool === 'stamp' ? allowed() : (toolMask(tool) & allowed());
    if (!m) { say('That plane is locked.'); drag = null; return; }
    pushHist(); drag.mode = 'paint'; drag.seen[i] = 1;
    if (tool !== 'stamp') applyAt(i);
    commit();
  });
  canvas.addEventListener('pointermove', function (e) {
    if (ptrs[e.pointerId]) ptrs[e.pointerId] = { x: e.clientX, y: e.clientY };
    if (nav) { updateNav(); return; }
    if (!drag) return;
    if (drag.mode === 'pan') {
      vw.ox = drag.ox + (e.clientX - drag.x); vw.oy = drag.oy + (e.clientY - drag.y);
      vw.fit = false; clampPan(); queueDraw();
      return;
    }
    if (drag.mode === 'pending') {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) <= SLOP) return;
      clearTimeout(drag.timer); drag.mode = 'swipe';
    }
    if (drag.mode === 'swipe') {
      var c = classify(e.clientX - drag.x, e.clientY - drag.y, drag.fx);
      showHud(drag.i, c.scope, c.color); say(c.label);
      return;
    }
    var j = cellAt(e);
    if (j < 0 || drag.seen[j]) return;
    drag.seen[j] = 1; sel = j;
    if (drag.mode === 'carry') applyAt(j, drag.src); else applyAt(j, tool === 'stamp' ? drag.src : undefined);
    showHud(j, 'cell', PINK);
    commit();
  });
  function endDrag(e, cancelled) {
    delete ptrs[e.pointerId];
    if (nav && ptrCount() < 2) nav = null;
    if (ptrCount() === 0) navLock = false;
    var d = drag; drag = null;
    if (!d) return;
    if (d.mode === 'pan') { renderZoomInfo(); return; }
    clearTimeout(d.timer); hideHud();
    if (cancelled) { if (d.mode === 'carry' || d.mode === 'paint') commit(); return; }
    if (d.mode === 'pending') { sel = d.i; flipBits(d.i, S, 'Switched the bracket.'); return; }
    if (d.mode === 'swipe') {
      var c = classify(e.clientX - d.x, e.clientY - d.y, d.fx);
      sel = d.i;
      if (c.kind === 'tap') flipBits(d.i, S, 'Switched the bracket.');
      else flipBits(d.i, c.mask, c.done);
      return;
    }
    if (d.mode === 'carry') say('Painted ' + Object.keys(d.seen).length + ' cells.');
    commit();
  }
  canvas.addEventListener('pointerup', function (e) { endDrag(e, false); });
  canvas.addEventListener('pointercancel', function (e) { endDrag(e, true); });
  canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  canvas.addEventListener('wheel', function (e) {
    var p = pointIn(e);
    if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoomAt(Math.exp(-e.deltaY * 0.01), p.x, p.y); return; }
    var big = cols * vw.cw > vw.W + 1 || rows * chOf() > vw.H + 1;
    if (!big) return;
    e.preventDefault();
    vw.ox -= e.deltaX; vw.oy -= e.deltaY; vw.fit = false; clampPan(); queueDraw();
  }, { passive: false });

  canvas.addEventListener('keydown', function (e) {
    var r = Math.floor(sel / cols), c = sel % cols, handled = true;
    if (e.key === 'ArrowLeft') c = Math.max(0, c - 1);
    else if (e.key === 'ArrowRight') c = Math.min(cols - 1, c + 1);
    else if (e.key === 'ArrowUp') r = Math.max(0, r - 1);
    else if (e.key === 'ArrowDown') r = Math.min(rows - 1, r + 1);
    else if (e.key === 'Enter' || e.key === ' ') { flipBits(sel, S); e.preventDefault(); return; }
    else if (e.key === 'e' || e.key === 'E') { flipBits(sel, EL | ER); return; }
    else if (e.key === 'p' || e.key === 'P') { flipBits(sel, PL | PR); return; }
    else if (e.key === '+' || e.key === '=') { zoomAt(1.4, vw.W / 2, vw.H / 2); return; }
    else if (e.key === '-' || e.key === '_') { zoomAt(1 / 1.4, vw.W / 2, vw.H / 2); return; }
    else if (e.key === '0') { fitView(); queueDraw(); renderZoomInfo(); return; }
    else if (rules === 'free' && e.key >= '1' && e.key <= '4') { flipBits(sel, [EL, ER, PL, PR][+e.key - 1]); return; }
    else handled = false;
    if (handled) { e.preventDefault(); sel = r * cols + c; ensureVisible(sel); queueDraw(); renderInspector(); }
  });

  /* ---------- plane resets and changes ---------- */
  var PLANE_MASK = { set: S, eyes: EL | ER, portals: PL | PR };
  function rnd() { return Math.random() < 0.5; }
  var ACTS = {
    set: [
      ['Identity', function (r, c) { return r === c ? S : 0; }],
      ['Dither', function (r, c) { return (r + c) % 2 === 0 ? S : 0; }],
      ['Clear', function () { return 0; }],
      ['Fill', function () { return S; }],
      ['Invert', function (r, c, w) { return (w & S) ^ S; }]
    ],
    eyes: [
      ['Identity', function () { return ER; }],
      ['Dither', function (r) { return r % 2 ? EL : ER; }],
      ['Random', function () { return rules === 'balanced' ? (rnd() ? EL : ER) : (rnd() ? EL : 0) | (rnd() ? ER : 0); }],
      ['Invert', function (r, c, w) { return (w & (EL | ER)) ^ (EL | ER); }]
    ],
    portals: [
      ['Identity', function () { return PL; }],
      ['Dither', function (r) { return r % 2 ? PR : PL; }],
      ['Random', function () { return rules === 'balanced' ? (rnd() ? PL : PR) : (rnd() ? PL : 0) | (rnd() ? PR : 0); }],
      ['Invert', function (r, c, w) { return (w & (PL | PR)) ^ (PL | PR); }]
    ]
  };
  function buildActs() {
    var host = { set: $('pSet'), eyes: $('pEyes'), portals: $('pPortals') };
    Object.keys(ACTS).forEach(function (p) {
      host[p].innerHTML = ACTS[p].map(function (a, k) {
        return '<button type="button" class="pbtn" data-plane="' + p + '" data-k="' + k + '">' + a[0] + '</button>';
      }).join('');
    });
  }
  function runAct(plane, k) {
    if (!locks[plane]) { say('That plane is locked.'); return; }
    var m = PLANE_MASK[plane], fn = ACTS[plane][k][1];
    pushHist();
    for (var r = 0; r < rows; r++) for (var c = 0; c < cols; c++) {
      var i = r * cols + c;
      words[i] = (words[i] & ~m) | (fn(r, c, words[i]) & m);
    }
    renderAll();
    say(plane.charAt(0).toUpperCase() + plane.slice(1) + ' plane: ' + ACTS[plane][k][0].toLowerCase() + '. The other planes were not touched.');
  }
  function shift(dr, dc) {
    var a = allowed();
    if (!a) { say('All planes are locked.'); return; }
    pushHist();
    var old = words.slice();
    for (var r = 0; r < rows; r++) for (var c = 0; c < cols; c++) {
      var src = ((r - dr + rows) % rows) * cols + ((c - dc + cols) % cols), i = r * cols + c;
      words[i] = (old[i] & ~a) | (old[src] & a);
    }
    renderAll();
    say('Shifted the editable planes. Locked planes stayed in place.');
  }
  function undo() {
    var s = hist.pop();
    if (!s) return;
    var resized = s.rows !== rows || s.cols !== cols;
    rows = s.rows; cols = s.cols; rules = s.rules; words = new Uint8Array(s.words);
    if (resized) buildGrid();
    $('undo').disabled = hist.length === 0;
    renderAll();
    say('Undone.');
  }

  /* ---------- states view ---------- */
  var DIM_LABELS = {
    eyes: { '-1': 'Eyes both cyan', '0': 'Eyes balanced', '1': 'Eyes both magenta' },
    portals: { '-1': 'Portals both bottom', '0': 'Portals balanced', '1': 'Portals both top' }
  };
  function renderStates() {
    var w = words[sel], r = Math.floor(sel / cols), c = sel % cols, cur = w & INTERIOR;
    $('stSel').textContent = 'Selected cell: row ' + (r + 1) + ', column ' + (c + 1) + ' · interior ' + b(w & EL) + b(w & ER) + b(w & PL) + b(w & PR);
    var html = '<div></div>';
    [-1, 0, 1].forEach(function (dp) { html += '<div class="hd">' + DIM_LABELS.portals[dp] + '</div>'; });
    [-1, 0, 1].forEach(function (de) {
      html += '<div class="hd">' + DIM_LABELS.eyes[de] + '</div>';
      [-1, 0, 1].forEach(function (dp) {
        html += '<div class="cellbox">';
        for (var i = 0; i < 16; i++) {
          if (bit(i, EL) + bit(i, ER) - 1 !== de || bit(i, PL) + bit(i, PR) - 1 !== dp) continue;
          var unst = severity(i) > 0, name = unst ? (WORKING[i] || '') : NAMES[b(i & EL) + b(i & PL)];
          var off = unst && rules === 'balanced';
          html += '<button type="button" class="tile' + (unst ? ' unst' : '') + (off ? ' dim' : '') + '" data-i="' + i + '" aria-pressed="' + (cur === i ? 'true' : 'false') + '"' + (off ? ' aria-disabled="true" title="Turn on the Unstable switch to use this state."' : '') + '>' +
            '<svg viewBox="-115 -94 230 188" aria-hidden="true">' + cellMarkup((w & S) | i) + '</svg>' +
            '<b>' + (i + 16).toString(2).slice(1) + '</b><span>' + name + '</span></button>';
        }
        html += '</div>';
      });
    });
    $('smap').innerHTML = html;
    $('stNote').textContent = rules === 'balanced'
      ? 'The middle square holds the 4 stable forms. The other 12 states are unstable and unlock with the Unstable switch. They are shown dimmed until then.'
      : 'The Unstable switch is on, so all 16 states can be applied. Only the middle square is stable.';
  }
  function applyInterior(i4) {
    var a = allowed() & INTERIOR;
    if (!a) { say('Eyes and portals are locked.'); return; }
    pushHist();
    words[sel] = (words[sel] & ~a) | (i4 & a);
    commit(); renderStates();
    say('Applied interior ' + (i4 + 16).toString(2).slice(1) + ' to the selected cell.');
  }

  /* ---------- import, copy, save ---------- */
  function importJSON(txt) {
    try {
      var o = JSON.parse(txt), r = o.rows | 0, c = o.cols | 0;
      if (r < 1 || c < 1 || r > MAXN || c > MAXN) return 'Rows and columns must be between 1 and ' + MAXN + '.';
      var rl = o.rules === 'free' ? 'free' : 'balanced', nw = new Uint8Array(r * c), fixed = 0;
      function pair(v, hi, lo) {
        var s = String(v);
        if (!/^[01]{1,2}$/.test(s)) throw new Error('digits');
        return s.length === 1 ? (s === '1' ? hi : lo) : ((s[0] === '1' ? hi : 0) | (s[1] === '1' ? lo : 0));
      }
      for (var i = 0; i < r; i++) for (var j = 0; j < c; j++) {
        var sv = o.set[i][j];
        if (sv !== 0 && sv !== 1) throw new Error('set');
        var w = (sv ? S : 0) | pair(o.eyes[i][j], EL, ER) | pair(o.portals[i][j], PL, PR);
        if (rl === 'balanced' && severity(w)) { w = snap(w); fixed++; }
        nw[i * c + j] = w;
      }
      pushHist();
      rows = r; cols = c; rules = rl; words = nw; sel = 0;
      if (rl === 'balanced' && isSlotTool(tool)) tool = 'gesture';
      buildGrid(); renderAll();
      return fixed ? 'Loaded ' + r + '×' + c + '. ' + fixed + ' unstable cells were snapped to stable forms.' : 'Loaded ' + r + '×' + c + '.';
    } catch (e) {
      return 'That JSON does not match the matrix format: rows, cols, set, eyes and portals as rows of cells.';
    }
  }
  function selectPre() {
    var range = document.createRange();
    range.selectNodeContents($('outText'));
    var s = window.getSelection(); s.removeAllRanges(); s.addRange(range);
  }
  function copyOut(text, what, fallback) {
    var p = (navigator.clipboard && navigator.clipboard.writeText) ? navigator.clipboard.writeText(text) : Promise.reject();
    p.then(function () { say(what + ' copied.'); }, function () { fallback(); });
  }
  var downloads = null;
  function offer(filename, data, what) {
    if (!downloads) {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([data], { type: /\.svg$/.test(filename) ? 'image/svg+xml' : 'application/json' }));
      a.download = filename;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      say(what + ' saved.');
      return;
    }
    downloads.save({ filename: filename, data: data }).then(function () { say(what + ' saved.'); }, function (err) {
      say(err && err.code === 'declined' ? 'Save cancelled.' : 'Could not save the file here.');
    });
  }

  /* ---------- filter lab: signals into glyphs, reading the shared matrix as the kernel ---------- */
  /* Balanced: 8 levels over the 8 stable words. Unstable on: 32 levels over all 32 words (5-bit binary or 5-bit Gray). */
  function levelCount() { return rules === 'free' ? 32 : 8; }
  function orderWord(key, l) {
    var v = key === 'gray' ? (l ^ (l >> 1)) : l;
    return rules === 'free' ? v : expand3(v);
  }
  function popcount(v) { var n = 0; while (v) { n += v & 1; v >>= 1; } return n; }
  function stepStats(key) {
    var n = levelCount(), steps = [], total = 0;
    for (var i = 1; i < n; i++) { var d = popcount(orderWord(key, i) ^ orderWord(key, i - 1)); steps.push(d); total += d; }
    return { steps: steps, avg: total / (n - 1), max: Math.max.apply(null, steps) };
  }
  var BAYER = (function () {
    var m = [[0, 2], [3, 1]], add = [[0, 2], [3, 1]];
    while (m.length < 8) {
      var n = m.length, o = [];
      for (var y = 0; y < 2 * n; y++) {
        o.push([]);
        for (var x = 0; x < 2 * n; x++) o[y].push(4 * m[y % n][x % n] + add[Math.floor(y / n)][Math.floor(x / n)]);
      }
      m = o;
    }
    return m;
  })();

  var lab = { img: null, aspect: 0.75, token: 0, queued: false, last: {}, stripRules: '' };
  var L$ = {
    src: $('src'), cols: $('labCols'), colsOut: $('colsOut'), file: $('file'), fileField: $('fileField'),
    dither: $('optDither'), stretch: $('optStretch'), invert: $('optInvert'),
    kernel: $('optKernel'), kSet: $('kSet'), kEyes: $('kEyes'), kPortals: $('kPortals'),
    status: $('labStatus')
  };
  var PANES = [
    { key: 'binary', canvas: $('cvBinary'), strip: $('stripBinary'), stat: $('statBinary') },
    { key: 'gray', canvas: $('cvGray'), strip: $('stripGray'), stat: $('statGray') }
  ];

  function usingImage() { return L$.src.value === 'image' && !!lab.img; }
  function gridRows(lc) { return Math.min(MAXN, Math.max(1, Math.round(lc * (usingImage() ? lab.aspect : 0.75) * PX / PY))); }

  function fieldFor(lc, lr) {
    var f = new Float32Array(lc * lr), i, R, C;
    if (usingImage()) {
      var off = document.createElement('canvas');
      off.width = lc; off.height = lr;
      var c2 = off.getContext('2d', { willReadFrequently: true });
      c2.imageSmoothingEnabled = true; c2.imageSmoothingQuality = 'high';
      c2.fillStyle = '#fff'; c2.fillRect(0, 0, lc, lr);
      c2.drawImage(lab.img, 0, 0, lc, lr);
      var d = c2.getImageData(0, 0, lc, lr).data;
      for (i = 0; i < f.length; i++) f[i] = (0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]) / 255;
      return f;
    }
    var kind = L$.src.value, Wp = lc * PX, Hp = lr * PY;
    for (R = 0; R < lr; R++) for (C = 0; C < lc; C++) {
      var u = (C + 0.5) / lc, v = (R + 0.5) / lr, x;
      if (kind === 'vramp') x = v;
      else if (kind === 'radial') x = 1 - Math.hypot((u - 0.5) * Wp, (v - 0.5) * Hp) / (0.5 * Math.min(Wp, Hp));
      else if (kind === 'chirp') x = 0.5 + 0.5 * Math.sin(2 * Math.PI * (u + 7 * u * u));
      else if (kind === 'blobs') x = 0.5 + 0.27 * Math.sin(6.1 * u + 2.0 * v + 0.4) + 0.2 * Math.sin(11 * v - 4.3 * u + 1.2) + 0.13 * Math.sin(17 * u + 13 * v + 2.1);
      else x = u;
      f[R * lc + C] = Math.min(1, Math.max(0, x));
    }
    return f;
  }
  function levelsFor(lc, lr) {
    var f = fieldFor(lc, lr), n = f.length, lo = 1, hi = 0, i, N = levelCount();
    for (i = 0; i < n; i++) { if (f[i] < lo) lo = f[i]; if (f[i] > hi) hi = f[i]; }
    var stretch = L$.stretch.checked && hi - lo > 1e-6, dith = L$.dither.checked, inv = L$.invert.checked;
    var L = new Uint8Array(n);
    for (var R = 0; R < lr; R++) for (var C = 0; C < lc; C++) {
      var x = f[R * lc + C];
      if (stretch) x = (x - lo) / (hi - lo);
      if (inv) x = 1 - x;
      var t = dith ? (BAYER[R & 7][C & 7] + 0.5) / 64 : 0.5;
      L[R * lc + C] = Math.max(0, Math.min(N - 1, Math.floor(x * (N - 1) + t)));
    }
    return L;
  }
  /* kernel: entity planes compose as flips (Rest is neutral), the set plane combines by XOR */
  function applyKernel(w, k) {
    var o = w;
    if (L$.kSet.checked) o = (o & ~S) | ((w ^ k) & S);
    if (L$.kEyes.checked) o = (o & ~(EL | ER)) | ((w ^ k ^ ER) & (EL | ER));
    if (L$.kPortals.checked) o = (o & ~(PL | PR)) | ((w ^ k ^ PL) & (PL | PR));
    return o;
  }
  function mosaicWords(key, lv, lc, lr) {
    var out = new Uint8Array(lc * lr), useK = L$.kernel.checked, N = levelCount(), table = [], l;
    for (l = 0; l < N; l++) table.push(orderWord(key, l));
    for (var R = 0; R < lr; R++) for (var C = 0; C < lc; C++) {
      var w = table[lv[R * lc + C]];
      if (useK) w = applyKernel(w, words[(R % rows) * cols + (C % cols)]);
      out[R * lc + C] = w;
    }
    return out;
  }
  function drawMosaic(cv, mw, lc, lr, sprites, sw, sh) {
    cv.width = lc * sw; cv.height = lr * sh;
    var ctx = cv.getContext('2d');
    ctx.fillStyle = PAL.paper; ctx.fillRect(0, 0, cv.width, cv.height);
    for (var R = 0; R < lr; R++) for (var C = 0; C < lc; C++) ctx.drawImage(sprites[mw[R * lc + C]], C * sw, R * sh);
  }

  function buildStrips() {
    lab.stripRules = rules;
    var N = levelCount();
    $('thumbLabel').textContent = 'Input at ' + N + ' levels';
    PANES.forEach(function (p) {
      var st = stepStats(p.key), html = '';
      for (var i = 0; i < N; i++) {
        var w = orderWord(p.key, i);
        html += '<div><svg viewBox="-115 -94 230 188" role="img" aria-label="Level ' + i + ', word ' + wordStr(w) + '">' + cellMarkup(w) + '</svg>' +
          '<span>L' + i + '</span><span>' + wordStr(w) + '</span></div>';
      }
      p.strip.innerHTML = html;
      p.stat.textContent = 'bits changed per step: avg ' + st.avg.toFixed(2) + ' · max ' + st.max + (N === 8 ? ' · ' + st.steps.join(' ') : '');
    });
    $('labHint').textContent = rules === 'free'
      ? 'The Unstable switch is on, so each cell reads one value, quantizes it to 32 levels, and looks the level up in an ordering of all 32 words: 8 stable and 24 unstable. Binary and Gray are 5-bit orders. Gray changes one slot per step, so a smooth gradient walks through the unstable states one flip at a time.'
      : 'Each cell reads one value, quantizes it to 8 levels, and looks the level up in an ordering of the 8 stable words. Both sides get the same input and only the ordering differs. Turn on the Unstable switch to use all 32 words.';
  }
  function renderLab() {
    if ($('viewLab').hidden) return;
    if (lab.stripRules !== rules) buildStrips();
    var tok = ++lab.token;
    var lc = Number(L$.cols.value);
    L$.colsOut.textContent = lc;
    var wantImage = L$.src.value === 'image';
    L$.fileField.hidden = !wantImage;
    L$.status.textContent = (wantImage && !lab.img) ? 'Choose an image file to use it. A ramp is showing until then.' : '';
    ['kSet', 'kEyes', 'kPortals'].forEach(function (k) { L$[k].disabled = !L$.kernel.checked; });
    var lr = gridRows(lc), lv = levelsFor(lc, lr), N = levelCount();
    var th = $('cvInput');
    th.width = lc; th.height = lr;
    var tctx = th.getContext('2d'), tdata = tctx.createImageData(lc, lr);
    for (var k = 0; k < lv.length; k++) {
      var g = Math.round(lv[k] / (N - 1) * 255);
      tdata.data[k * 4] = g; tdata.data[k * 4 + 1] = g; tdata.data[k * 4 + 2] = g; tdata.data[k * 4 + 3] = 255;
    }
    tctx.putImageData(tdata, 0, 0);
    var avail = PANES[0].canvas.parentElement.clientWidth - 24;
    if (avail < 60) return;
    var dpr = window.devicePixelRatio || 1;
    var sw = Math.max(4, Math.min(96, Math.round(avail / lc * dpr))), sh = Math.round(sw * PY / PX);
    $('sendNote').textContent = lc + '×' + lr + ' cells.';
    getSprites(sw, sh).then(function (sprites) {
      if (tok !== lab.token) return;
      PANES.forEach(function (p) {
        var mw = mosaicWords(p.key, lv, lc, lr);
        lab.last[p.key] = { words: mw, cols: lc, rows: lr };
        drawMosaic(p.canvas, mw, lc, lr, sprites, sw, sh);
      });
    }, function () { L$.status.textContent = 'The mosaic could not be drawn in this view.'; });
  }
  function queueLab() {
    if (lab.queued) return;
    lab.queued = true;
    requestAnimationFrame(function () { lab.queued = false; renderLab(); });
  }
  function sendToMatrix(key) {
    var m = lab.last[key];
    if (!m) { $('sendNote').textContent = 'The mosaic is not drawn yet. Try again in a moment.'; return; }
    pushHist();
    rows = m.rows; cols = m.cols; words = new Uint8Array(m.words); sel = 0;
    var unstable = false;
    for (var i = 0; i < words.length; i++) if (isUnstable(words[i])) { unstable = true; break; }
    if (unstable) rules = 'free';
    setView('matrix'); buildGrid(); renderAll();
    say('Sent the ' + key + ' mosaic to the matrix: ' + rows + '×' + cols + '.' + (unstable ? ' It has unstable cells, so the Unstable switch was turned on.' : ''));
  }

  /* ---------- wiring ---------- */
  function init() {
    buildTools(); buildSlots(); buildActs();
    var presets = [[2, 2], [4, 4], [8, 8], [16, 16], [32, 32], [64, 64], [128, 128], [255, 255], [4, 8], [8, 4]];
    $('presets').innerHTML = presets.map(function (p) {
      return '<button type="button" class="chip" data-r="' + p[0] + '" data-c="' + p[1] + '" aria-pressed="false">' + p[0] + '×' + p[1] + '</button>';
    }).join('');
    if (!load()) { rows = 8; cols = 8; rules = 'balanced'; words = defaultWords(); }
    buildStrips(); buildGrid(); renderAll(); setView(view);

    $('entropy').addEventListener('click', function () { setRules(rules === 'free' ? 'balanced' : 'free'); });
    $('tabs').addEventListener('click', function (e) {
      var t = e.target.closest('button[data-view]'); if (t) setView(t.dataset.view);
    });
    $('presets').addEventListener('click', function (e) {
      var t = e.target.closest('.chip'); if (t) setSize(+t.dataset.r, +t.dataset.c);
    });
    $('rows').addEventListener('change', function () { setSize(+$('rows').value || rows, cols); });
    $('cols').addEventListener('change', function () { setSize(rows, +$('cols').value || cols); });
    $('tools').addEventListener('click', function (e) {
      var t = e.target.closest('.tool'); if (!t) return;
      tool = t.dataset.tool; renderControls(); say('');
    });
    [['lockSet', 'set'], ['lockEyes', 'eyes'], ['lockPortals', 'portals']].forEach(function (p) {
      $(p[0]).addEventListener('change', function () { locks[p[1]] = $(p[0]).checked; renderControls(); save(); });
    });
    document.querySelector('.rail').addEventListener('click', function (e) {
      var a = e.target.closest('.pbtn[data-plane]');
      if (a) { runAct(a.dataset.plane, +a.dataset.k); return; }
      var s = e.target.closest('.shift .pbtn');
      if (s) { shift(+s.dataset.dr, +s.dataset.dc); return; }
      var sl = e.target.closest('.slot');
      if (sl && !sl.disabled) {
        var slot = SLOTS[+sl.dataset.k];
        var mask = rules === 'balanced' ? ((slot.mask & (EL | ER)) ? (EL | ER) : (slot.mask & (PL | PR)) ? (PL | PR) : S) : slot.mask;
        flipBits(sel, mask);
      }
    });
    $('smap').addEventListener('click', function (e) {
      var t = e.target.closest('.tile'); if (!t) return;
      if (t.classList.contains('dim')) { say('That state is unstable. Turn on the Unstable switch at the top to use it.'); return; }
      applyInterior(+t.dataset.i);
    });
    $('undo').addEventListener('click', undo);
    $('zIn').addEventListener('click', function () { zoomAt(1.5, vw.W / 2, vw.H / 2); });
    $('zOut').addEventListener('click', function () { zoomAt(1 / 1.5, vw.W / 2, vw.H / 2); });
    $('zFit').addEventListener('click', function () { fitView(); queueDraw(); renderZoomInfo(); });
    $('fmt').addEventListener('click', function (e) {
      var t = e.target.closest('button'); if (!t) return;
      fmt = t.dataset.fmt; renderControls(); renderOutputs(); save();
    });
    $('copyText').addEventListener('click', function () {
      copyOut(outputText(true), 'Matrix', function () { $('outText').textContent = outputText(true); selectPre(); say('Copy was blocked here. The full matrix text is selected, so use your device copy command.'); });
    });
    $('copyJson').addEventListener('click', function () {
      var t = JSON.stringify(jsonObj());
      copyOut(t, 'JSON', function () {
        $('loadBox').open = true; $('loadText').value = t; $('loadText').focus(); $('loadText').select();
        say('Copy was blocked here. The JSON is selected in the box below.');
      });
    });
    $('saveJson').addEventListener('click', function () { offer('rabble-matrix-' + rows + 'x' + cols + '.json', JSON.stringify(jsonObj(), null, 1), 'JSON'); });
    $('saveSvg').addEventListener('click', function () { offer('rabble-matrix-' + rows + 'x' + cols + '.svg', svgString(), 'SVG'); });
    $('loadBtn').addEventListener('click', function () { say(importJSON($('loadText').value)); });

    [L$.src, L$.cols, L$.dither, L$.stretch, L$.invert, L$.kernel, L$.kSet, L$.kEyes, L$.kPortals].forEach(function (el) {
      el.addEventListener('input', queueLab); el.addEventListener('change', queueLab);
    });
    L$.file.addEventListener('change', function () {
      var f = L$.file.files && L$.file.files[0];
      if (!f) return;
      var url = URL.createObjectURL(f), img = new Image();
      img.onload = function () {
        lab.img = img; lab.aspect = img.naturalHeight / Math.max(1, img.naturalWidth);
        URL.revokeObjectURL(url); queueLab();
      };
      img.onerror = function () { URL.revokeObjectURL(url); L$.status.textContent = 'That file could not be read as an image.'; };
      img.src = url;
    });
    [].forEach.call(document.querySelectorAll('.send'), function (btn) {
      btn.addEventListener('click', function () { sendToMatrix(btn.dataset.order); });
    });
    if (window.ResizeObserver) {
      new ResizeObserver(function () { queueLab(); }).observe(PANES[0].canvas.parentElement);
      new ResizeObserver(function () { if (!$('viewMatrix').hidden) layoutStage(); }).observe($('stageBox'));
    }

    $('saveJson').hidden = false; $('saveSvg').hidden = false;
    if (window.claude && window.claude.use) {
      window.claude.use('downloads').then(function (d) {
        downloads = d;
      }, function () { /* plain browser download is the fallback */ });
    }
  }
  init();
})();
}
