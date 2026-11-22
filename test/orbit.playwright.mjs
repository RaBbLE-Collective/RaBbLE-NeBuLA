// Playwright check of the Orbit on <nebula-pocket> (setOrbit / orbitState) and Parity against the host-rendered device scenes.
// Needs dev-serve.sh on http://localhost:8080 and a built dist/nebula.iife.js (examples/deck.html).
// Run: PLAYWRIGHT=<playwright package dir> SHOTS=<out dir> [HOST=<dir from orbit-host-render.sh>] node test/orbit.playwright.mjs
// Parity: mean abs RGB diff inside the 466 circle, mock vs sim/orbit_scenes.c output (text scenes carry the scene's 5x7 font, so the
// "geometry" rows, with text and glyphs off on both sides, are the fair number; the S355 face baseline is 14).
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync, mkdtempSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');
const URL_ = process.env.URL || 'http://localhost:8080/examples/deck.html';
const OUT = (process.env.SHOTS || new URL('./shots/', import.meta.url).pathname).replace(/\/?$/, '/'); mkdirSync(OUT, { recursive: true });
const fx = (n) => JSON.parse(readFileSync(new URL(`./fixtures/orbit-${n}.json`, import.meta.url)));
const F = { home: fx('home'), value: fx('value'), text: fx('text') };
const MAX_GEOM = +(process.env.MAX_GEOM || 20);   // geometry parity gate (mean diff in the circle)
let fails = 0;
const check = (n, ok, info = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info ? '  · ' + info : ''}`); };

const ppm = (p) => {   // P6 -> {w,h,rgb}
  const b = readFileSync(p); let i = 0, tok = [];
  while (tok.length < 4) { while (b[i] <= 32) i++; let s = i; while (b[i] > 32) i++; tok.push(b.toString('latin1', s, i)); }
  i++; return { w: +tok[1], h: +tok[2], rgb: b.subarray(i) };
};
const circleDiff = (rgba, ref, N = 466) => {
  let sum = 0, n = 0; const R = N / 2;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = x + 0.5 - R, dy = y + 0.5 - R; if (dx * dx + dy * dy > R * R) continue;
    const a = (y * N + x) * 4, b = (y * N + x) * 3;
    sum += Math.abs(rgba[a] - ref.rgb[b]) + Math.abs(rgba[a + 1] - ref.rgb[b + 1]) + Math.abs(rgba[a + 2] - ref.rgb[b + 2]); n += 3;
  }
  return sum / n;
};

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await (await browser.newContext({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 1 })).newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(URL_);
await page.waitForFunction(() => customElements.get('nebula-pocket') && document.getElementById('pocket') && document.getElementById('pocket').backendName);
await page.waitForFunction(() => document.getElementById('pocket')._entity.api.getSnapshot().boot.done, null, { timeout: 120000 });
await page.waitForTimeout(1000);
const ev = (fn, arg) => page.evaluate(fn, arg);

// API surface
check('setOrbit and orbitState exist', await ev(() => typeof pocket.setOrbit === 'function' && typeof pocket.orbitState === 'function'));
check('closed: orbitState.shown false', (await ev(() => pocket.orbitState())).shown === false);

// slide in with the device's springs: partway, then at rest
await ev((v) => pocket.setOrbit(v), F.home);
await page.waitForTimeout(120);
const mid = await ev(() => pocket.orbitState());
check('slides in (0 < slide < 466 at 120 ms)', mid.slide > 0 && mid.slide < 466, mid.slide.toFixed(1));
await page.waitForTimeout(1800);
const rest = await ev(() => pocket.orbitState());
check('settles open at rest', rest.open && rest.slide === 466 && rest.snap === 1 && rest.items === 9 && rest.page === 'home', JSON.stringify({ slide: rest.slide, snap: rest.snap, items: rest.items }));
const faceGone = await ev(() => getComputedStyle(pocket.shadowRoot.querySelector('.eslide')).visibility);
check('face yields (entity hidden while the Orbit is fully in)', faceGone === 'hidden', faceGone);
await page.screenshot({ path: OUT + 'orbit-home.png', clip: await ev(() => { const r = pocket.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; }) });

// applets come from the left
await ev((v) => pocket.setOrbit(Object.assign({}, v, { from_left: true, page: 'applets' }), { snap: true }), F.home);
await page.waitForTimeout(200);
check('from_left: face yields to the right', await ev(() => pocket._orbit.yieldPx()) > 0);

// a page change reopens the fan from 0.6
await ev((v) => pocket.setOrbit(v, { snap: true }), F.home);
await ev((v) => pocket.setOrbit(Object.assign({}, v, { page: 'more' })), F.home);
await page.waitForTimeout(40);
const fan = await ev(() => pocket._orbit.s.pageFan);
check('page change restarts the fan (pageFan < 1)', fan < 1 && fan >= 0.6, fan.toFixed(2));

// value page: arc visible
await ev((v) => pocket.setOrbit(v, { snap: true }), F.value);
await page.waitForTimeout(300);
check('value page state', (await ev(() => pocket.orbitState())).page === 'value');

// close
await ev(() => pocket.setOrbit(null));
await page.waitForTimeout(2000);
const closed = await ev(() => pocket.orbitState());
check('setOrbit(null) closes and the face returns', !closed.shown && closed.slide === 0 && await ev(() => getComputedStyle(pocket.shadowRoot.querySelector('.eslide')).visibility) !== 'hidden');

// Parity
let host = process.env.HOST;
try { if (!host) { host = mkdtempSync(tmpdir() + '/orbit-host-'); execFileSync('bash', [new URL('./orbit-host-render.sh', import.meta.url).pathname, host], { stdio: 'pipe' }); } } catch (e) { console.log('SKIP  parity: host render failed', String(e.message).slice(0, 200)); host = null; }
if (host) {
  const scenes = [['home', 'orbit_01_home'], ['value', 'orbit_02_value'], ['text', 'orbit_03_text']];
  for (const [text, label] of [[false, 'geometry'], [true, 'full']]) {
    for (const [name, file] of scenes) {
      const ref = ppm(`${host}${text ? '' : '/notext'}/out/${file}.ppm`);
      await ev(({ v, t }) => { pocket.orbitText = t; pocket.setOrbit(v, { snap: true }); }, { v: F[name], t: text });
      await page.waitForTimeout(500);
      const px = await ev(() => Array.from(pocket.snapshot().data));
      const d = circleDiff(px, ref);
      if (text) { const can = await ev(() => { const c = document.createElement('canvas'); c.width = c.height = 466; c.getContext('2d').putImageData(pocket.snapshot(), 0, 0); return c.toDataURL('image/png'); }); writeFileSync(`${OUT}orbit-parity-${name}.png`, Buffer.from(can.split(',')[1], 'base64')); }
      console.log(`      parity ${label.padEnd(8)} ${name.padEnd(6)} mean diff ${d.toFixed(2)}`);
      if (!text) check(`parity geometry ${name} <= ${MAX_GEOM}`, d <= MAX_GEOM, d.toFixed(2));
    }
  }
}
check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
process.exit(fails ? 1 : 0);
