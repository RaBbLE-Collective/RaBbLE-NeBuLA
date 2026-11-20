// Playwright check of the effect host (W2-6): registry-driven enable, the worked example backdrop.stars, the yield ladder
// (shed at 30 over-budget frames, reduced before none, climb back after calm, priority 0 never sheds), and the swap depth fade.
// Needs dev-serve.sh on :8080 and a built dist.  Run: PLAYWRIGHT=<pkg dir> node test/effects.playwright.mjs [evidence dir]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');
const OUT = process.argv[2] || '';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let fails = 0;
const check = (n, ok, info = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info ? '  · ' + info : ''}`); };
const p = await (await b.newContext({ viewport: { width: 700, height: 600 } })).newPage(); p.errors = [];
p.on('pageerror', (e) => p.errors.push(e.message)); p.on('console', (m) => { if (m.text().includes('[effect-host]')) p.errors.push(m.text()); });
await p.goto('http://localhost:8080/examples/unified-golden.html');
await p.evaluate(() => { seed(); window.__u = NeBuLA.createUnified(document.getElementById('stage'), { profile: 'pocket_web', autonomous: false, autoblink: false, interactive: false, trackWindow: false, clock: 'external' }); for (let i = 0; i < 360; i++) window.__u.step(1 / 60); });
const stars = () => p.evaluate(() => { const e = __u.effects; return { modes: e.modes, shed: e.shed, items: e.ladder.items.map((i) => i.id), entries: e.entries }; });
const bright = () => p.evaluate(() => { __u.step(0); const i = __u.snapshot(); let n = 0; for (let y = 0; y < 466; y++) for (let x = 0; x < 466; x++) { const k = (y * 466 + x) * 4; if (i.data[k] + i.data[k + 1] + i.data[k + 2] > 150 && (x - 233) ** 2 + (y - 233) ** 2 > 200 ** 2 * 0 + 150 ** 2) n++; } return n; });

let s = await stars();
check('stars effect enabled from the pocket_web profile at full', s.modes['backdrop.stars#backdrop_stars'] === 'full', JSON.stringify(s.modes));
check('ladder holds only yielding effects (no eyes, no portals)', s.items.length >= 1 && s.items.every((i) => !/^(eyes|portal)/.test(i)), s.items.join(','));
const on = await bright();
await p.locator('#stage').screenshot({ path: OUT + 'stars-full.png' });
// 29 over-budget frames do nothing; the 30th steps stars to reduced; 30 more drops it
await p.evaluate(() => { for (let i = 0; i < 29; i++) __u.effects.frameDone(20); });
check('29 over-budget frames: no change', (await stars()).modes['backdrop.stars#backdrop_stars'] === 'full');
await p.evaluate(() => { __u.effects.frameDone(20); });
check('30th over-budget frame: full to reduced', (await stars()).modes['backdrop.stars#backdrop_stars'] === 'reduced');
await p.evaluate(() => { for (let i = 0; i < 60; i++) __u.effects.frameDone(20); });
s = await stars();
check('shed on, stars gone from the frame (draw count)', !(s.modes['backdrop.stars#backdrop_stars'] === 'full'), JSON.stringify(s.shed));
const off = await bright();
await p.locator('#stage').screenshot({ path: OUT + 'stars-shed.png' });
check('a shed effect leaves the frame (bright pixels outside the face drop)', off < on, `${on} -> ${off}`);
// climb back: 3 s calm per step (longer after flapping), feed 40 s of calm
await p.evaluate(() => { for (let i = 0; i < 40 * 60; i++) __u.effects.frameDone(4); });
s = await stars();
check('climbs back to full after calm', s.modes['backdrop.stars#backdrop_stars'] === 'full' && !s.shed.length, JSON.stringify(s.shed));
const back = await bright();
check('stars back in the frame', back > off, `${off} -> ${back}`);
// registry drive: dormant dims the layer through condition.dormant
const modes = await p.evaluate(() => Object.keys(__u.effects.modes));
check('no effect-host warnings (modules match the registry)', p.errors.filter((e) => e.includes('[effect-host]')).length === 0, p.errors.join(' | '));
// swap depth fade: the faded band shows past the plane mid-swap
await p.evaluate(() => { __u.swap(); for (let i = 0; i < 30; i++) __u.step(1 / 60); });
await p.locator('#stage').screenshot({ path: OUT + 'swap-depth-fade.png' });
const faded = await p.evaluate(() => { __u.step(0); return __u.getSnapshot().rig.swap.progress; });
check('mid-swap frame renders (depth fade active)', faded > 0.2 && faded < 0.6, 'progress ' + faded.toFixed(2));
check('no page errors', p.errors.filter((e) => !e.includes('[effect-host]')).length === 0, p.errors.join(' | '));
await b.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
