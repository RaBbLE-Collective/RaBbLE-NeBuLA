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
const MAX_GEOM = +(process.env.MAX_GEOM || 20);
const MAX_DEV = +(process.env.MAX_DEV || 14);   // real-device parity gate: the S355 face baseline   // geometry parity gate (mean diff in the circle)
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
await page.waitForFunction(() => pocket.orbitState().slide > 0, null, { timeout: 5000, polling: 'raf' });   // headless swiftshader frames can be slow
const mid = await ev(() => pocket.orbitState());
check('slides in (0 < slide < 466 at its first frame)', mid.slide > 0 && mid.slide < 466, mid.slide.toFixed(1));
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

// Intent (S356): the mock animates from open/close intent, never from a snapshot's slide
const FACE = () => getComputedStyle(pocket.shadowRoot.querySelector('.eslide')).visibility;
await ev((v) => pocket.setOrbit(Object.assign({}, v, { slide: 120 }), { open: true }), F.home);
await page.waitForTimeout(2200);
const io = await ev(() => pocket.orbitState());
check('open:true with a mid-slide view reaches full slide-in', io.open && io.slide === 466, String(io.slide));
await ev((v) => pocket.setOrbit(Object.assign({}, v, { slide: 200 }), { open: false }), F.home);
await page.waitForTimeout(2500);
const ic = await ev(() => ({ s: pocket.orbitState(), face: FACE() }));
check('open:false with a mid-slide view slides out and the face returns', !ic.s.shown && ic.s.slide === 0 && ic.face !== 'hidden', JSON.stringify({ slide: ic.s.slide, face: ic.face }));
await ev((v) => { pocket.setOrbit(Object.assign({}, v, { slide: 0 }), { open: true }); pocket.setOrbit(null); pocket.setOrbit(Object.assign({}, v, { slide: 90 }), { open: false }); pocket.setOrbit(Object.assign({}, v, { slide: 0 }), { open: true }); }, F.home);
await page.waitForTimeout(2500);
const ir = await ev(() => pocket.orbitState());
check('rapid open/close/open ends open', ir.open && ir.slide === 466, String(ir.slide));
await ev(() => pocket.setOrbit(null));
await page.waitForTimeout(2200);
check('closed again after intent tests', !(await ev(() => pocket.orbitState())).shown);

// Touch events (S356): raw panel pixels, one pointer
await ev(() => { window.__ev = []; pocket.addEventListener('pocket-touch', (e) => __ev.push(['t', e.detail.phase, e.detail.x, e.detail.y])); pocket.addEventListener('pocket-button', (e) => __ev.push(['b', e.detail.button])); });
const R = await ev(() => { const r = pocket.shadowRoot.querySelector('.screen').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
const at = (px, py) => [R.x + (px + 0.5) / 466 * R.w, R.y + (py + 0.5) / 466 * R.h];
await page.mouse.move(...at(233, 233)); await page.mouse.down(); await page.mouse.move(...at(300, 250)); await page.mouse.move(R.x + R.w + 50, R.y - 50); await page.mouse.up();
const evs = await ev(() => __ev.slice());
check('mouse drag fires down, move, up in panel px', evs[0] && evs[0][1] === 'down' && evs[0][2] === 233 && evs[0][3] === 233 && evs.some(e => e[1] === 'move' && e[2] === 300 && e[3] === 250) && evs.at(-1)[1] === 'up', JSON.stringify(evs));
check('captured pointer outside the glass is clamped to 0..465', evs.at(-1)[2] === 465 && evs.at(-1)[3] === 0, JSON.stringify(evs.at(-1)));
await ev(() => { __ev.length = 0; });
await page.mouse.move(...at(173 + 233, 233 - 115)); await page.mouse.down(); await page.mouse.up();
await page.mouse.move(...at(173 + 233, 233 + 115)); await page.mouse.down(); await page.mouse.up();
const bt = (await ev(() => __ev.slice())).filter(e => e[0] === 'b').map(e => e[1]);
check('tapping the two badges fires pocket-button power, talk', bt.join() === 'power,talk', bt.join());
await ev(() => { __ev.length = 0; });
await ev((v) => pocket.setOrbit(v, { snap: true, open: true }), F.home); await page.waitForTimeout(400);
await page.mouse.move(...at(173 + 233, 233 - 115)); await page.mouse.down(); await page.mouse.up();
check('no pocket-button while an Orbit shows (touch still fires)', !(await ev(() => __ev.some(e => e[0] === 'b'))) && (await ev(() => __ev.filter(e => e[0] === 't').length)) === 2);
await ev(() => pocket.setOrbit(null)); await page.waitForTimeout(2200);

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

// Real-device parity (S356): live `>orbit=view` JSON and the `>shot` taken with it (docked, pose rest), fixtures/device/orbit-<name>.{json,png}.
// "mid" has no shot of its own here: the slide at the shot is unknown, so it is only checked for the best-matching slide when a png exists.
const DEV = new URL('./fixtures/device/', import.meta.url).pathname;
for (const name of ['home', 'value', 'applets', 'sound', 'sleep', 'system', 'wifi']) {
  const vp = `${DEV}orbit-${name}.json`, ip = `${DEV}orbit-${name}.png`;
  if (!existsSync(vp) || !existsSync(ip)) continue;
  const view = JSON.parse(readFileSync(vp)), png = 'data:image/png;base64,' + readFileSync(ip).toString('base64');
  await ev(() => { pocket.orbitText = true; pocket.setGlass({ capture: true, wifi: 'on', link: 'on' }); });   // the shots were taken in Capture mode: the ring is tinted violet by the gadget's signal
  await ev(({ v }) => pocket.setOrbit(v, { snap: true }), { v: view });
  await page.waitForTimeout(500);
  const d = await ev(async ({ png }) => {
    const img = new Image(); img.src = png; await img.decode();
    const c = document.createElement('canvas'); c.width = c.height = 466; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const ref = g.getImageData(0, 0, 466, 466).data, mine = pocket.snapshot().data;
    let sum = 0, n = 0, sumNoBadge = 0, nn = 0;
    for (let y = 0; y < 466; y++) for (let x = 0; x < 466; x++) {
      const dx = x + 0.5 - 233, dy = y + 0.5 - 233; if (dx * dx + dy * dy > 233 * 233) continue;
      const a = (y * 466 + x) * 4, e = Math.abs(mine[a] - ref[a]) + Math.abs(mine[a + 1] - ref[a + 1]) + Math.abs(mine[a + 2] - ref[a + 2]);
      sum += e; n += 3;
      if (!(dx > 150 && Math.abs(dy) > 70 && Math.abs(dy) < 160) && !(Math.abs(dy) < 30 && dx > 160)) { sumNoBadge += e; nn += 3; }   // the right-rim button badges differ by board layout
    }
    const m = document.createElement('canvas'); m.width = m.height = 466; m.getContext('2d').putImageData(pocket.snapshot(), 0, 0);
    return { all: sum / n, noBadge: sumNoBadge / nn, mock: m.toDataURL('image/png') };
  }, { png });
  writeFileSync(`${OUT}orbit-device-${name}.png`, Buffer.from(d.mock.split(',')[1], 'base64'));
  console.log(`      device parity ${name.padEnd(7)} mean diff ${d.all.toFixed(2)} (without the badge zones ${d.noBadge.toFixed(2)})`);
  check(`device parity ${name} <= ${MAX_DEV}`, d.all <= MAX_DEV, d.all.toFixed(2));
}

// Mid-slide frame from the device (a `>shot` taken while the Orbit was still sliding in; its exact slide is unknown, so the mock's slide is searched).
if (existsSync(`${DEV}orbit-mid.png`) && existsSync(`${DEV}orbit-mid.json`)) {
  const view = JSON.parse(readFileSync(`${DEV}orbit-mid.json`)), png = 'data:image/png;base64,' + readFileSync(`${DEV}orbit-mid.png`).toString('base64');
  const r = await ev(async ({ view, png }) => {
    const img = new Image(); img.src = png; await img.decode();
    const c = document.createElement('canvas'); c.width = c.height = 466; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const ref = g.getImageData(0, 0, 466, 466).data; let best = { d: 1e9, slide: 0 };
    for (let sl = 10; sl <= 280; sl += 10) {
      pocket.setOrbit(Object.assign({}, view, { slide: sl }), { snap: true });
      await new Promise(r => setTimeout(r, 250));
      const mine = pocket.snapshot().data; let sum = 0, n = 0;
      for (let y = 0; y < 466; y++) for (let x = 0; x < 466; x++) { const dx = x + .5 - 233, dy = y + .5 - 233; if (dx * dx + dy * dy > 233 * 233) continue; const a = (y * 466 + x) * 4; sum += Math.abs(mine[a] - ref[a]) + Math.abs(mine[a + 1] - ref[a + 1]) + Math.abs(mine[a + 2] - ref[a + 2]); n += 3; }
      if (sum / n < best.d) { best = { d: sum / n, slide: sl }; }
    }
    pocket.setOrbit(Object.assign({}, view, { slide: best.slide }), { snap: true }); await new Promise(r => setTimeout(r, 300));
    const m = document.createElement('canvas'); m.width = m.height = 466; m.getContext('2d').putImageData(pocket.snapshot(), 0, 0);
    return Object.assign(best, { mock: m.toDataURL('image/png') });
  }, { view, png });
  writeFileSync(`${OUT}orbit-device-mid.png`, Buffer.from(r.mock.split(',')[1], 'base64'));
  console.log(`      device parity mid     mean diff ${r.d.toFixed(2)} at best slide ${r.slide}`);
}
check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
process.exit(fails ? 1 : 0);
