// Design gallery: every specimen mounts without page errors, looks apply to specimens and real app pages,
// imported looks cannot inject CSS, knobs drive the specimen.
// Needs dev-serve.sh and a built dist.  Run: PLAYWRIGHT=<pkg dir> [BASE=http://localhost:8080] node test/gallery.playwright.mjs [shots dir]
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { SPECIMENS } from '../gallery/specimens.js';
import { cleanLook, toCSS } from '../gallery/look.js';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');
const BASE = process.env.BASE || 'http://localhost:8080', shots = process.argv[2];
if (shots) fs.mkdirSync(shots, { recursive: true });
let fails = 0;
const check = (name, ok, extra = '') => { if (!ok) fails++; console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (extra ? '  · ' + extra : '')); };

check('ids are unique', new Set(SPECIMENS.map((s) => s.id)).size === SPECIMENS.length);
const bad = cleanLook({ theme: 'x"', tokens: { '--rabble-space-1': '4px}body{display:none', '--evil': '1px', '--rabble-radius-edge': '6px', '--aether-neon': 'url(http://x)' } });
check('an imported look keeps only plain values', toCSS(bad) === ':root {\n  --rabble-radius-edge: 6px;\n}\n' && bad.theme === '', JSON.stringify(bad));

const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = async (opts = {}) => { const p = await b.newPage({ viewport: { width: 1280, height: 800 }, ...opts }); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message)); return p; };

for (const s of SPECIMENS.filter((x) => !x.src)) {
  const p = await page();
  await p.goto(`${BASE}/gallery/stage.html?c=${s.id}`);
  await p.waitForFunction('window.__ready', null, { timeout: 15000 }).catch(() => {});
  await p.waitForTimeout(s.html ? 150 : s.bundle ? 3000 : 1500);
  const n = await p.evaluate(() => document.querySelector('#stage').childElementCount + document.querySelectorAll('body > canvas').length);
  check(`${s.id} mounts`, n > 0 && !p.errs.length, p.errs.join(' | '));
  if (shots) await p.screenshot({ path: `${shots}/${s.id}.png` });
  await p.close();
}

const p = await page();
await p.goto(`${BASE}/gallery/#buttons`);
const frame = () => p.frames().find((f) => f !== p.mainFrame() && f.name() !== 'before' && !/about:blank|[?&]plain/.test(f.url()) ) || p.frames()[1];
const ready = async () => { await p.waitForTimeout(300); await frame().waitForFunction('window.__ready || !location.pathname.startsWith("/gallery")'); await p.waitForTimeout(200); };
const tok = (n) => frame().evaluate((k) => getComputedStyle(document.documentElement).getPropertyValue(k).trim(), n);
const slide = (name, v) => p.evaluate(([n, x]) => { const i = document.querySelector(`.gal-ctl[title^="${n}:"] input`); i.value = x; i.dispatchEvent(new Event('input')); }, [name, v]);
await ready();
check('panel lists the measured controls', (await p.locator('#controls .gal-ctl').count()) >= 20, String(await p.locator('#controls .gal-ctl').count()));
const radius = () => frame().evaluate(() => getComputedStyle(document.querySelector('.rabble-btn')).borderTopLeftRadius);
const r0 = await radius();
await slide('--rabble-radius-edge', '12');
check('a token change reaches the specimen', r0 === '2px' && (await radius()) === '12px', `${r0} -> ${await radius()}`);
check('a change says what it changed and outlines it', /changed \d+ part/.test(await p.locator('#note').textContent()) && (await frame().locator('.rabble-flash').count()) > 5, await p.locator('#note').textContent());
await slide('--rabble-ring-w', '5');
check('a change with no effect here says where it shows', /shows on /.test(await p.locator('#note').textContent()), await p.locator('#note').textContent());
await slide('--rabble-ring-w', '2');
check('a look cannot type in a colour', JSON.stringify(cleanLook({ tokens: { '--rabble-magenta': '#123456' } }).tokens) === '{}');   // design-lint: ok
check('every control explains itself', (await p.locator('.gal-help').count()) === (await p.locator('#controls .gal-ctl').count()));
await p.click('#compare'); await p.waitForTimeout(1500);
const radii = await Promise.all(p.frames().slice(1).map((f) => f.evaluate(() => getComputedStyle(document.querySelector('.rabble-btn')).borderTopLeftRadius)));
check('Compare shows source and yours side by side', radii.sort().join() === '12px,2px', radii.join());
if (shots) await p.screenshot({ path: `${shots}/_compare.png` });
await p.click('#compare'); await p.waitForTimeout(800); await ready();
check('the shell keeps the source look', (await p.evaluate(() => getComputedStyle(document.querySelector('#save')).borderTopLeftRadius)) === '2px');
await p.click('#source'); check('Source shows the original', (await radius()) === '2px');
await p.click('#source'); check('and back again', (await radius()) === '12px');
if (shots) await p.screenshot({ path: `${shots}/_shell.png` });
await p.evaluate(() => { location.hash = 'app-account'; }); await p.waitForTimeout(1500);
check('the look reaches a real app page', (await tok('--rabble-radius-edge')) === '12px', frame().url());
if (shots) await p.screenshot({ path: `${shots}/_app-account.png` });
await p.evaluate(() => { location.hash = 'app-pocket'; }); await p.waitForTimeout(3500);
check('Pocket page loads with local NeBuLA and the look', (await tok('--rabble-radius-edge')) === '12px' && await frame().evaluate(() => !!customElements.get('nebula-deck') && window.POCKET_NEBULA.mode === 'local'));
if (shots) await p.screenshot({ path: `${shots}/_app-pocket.png` });
await p.selectOption('#theme', 'muted'); await p.evaluate(() => { location.hash = 'cards'; }); await ready();
check('theme reaches the stage', (await frame().evaluate(() => document.documentElement.dataset.aether)) === 'muted');
check('derived tokens follow the theme', (await tok('--rabble-cyan')) !== '#00f5ff' && (await tok('--rabble-glow-cyan-md')).includes(await tok('--rabble-cyan')), await tok('--rabble-glow-cyan-md'));
await p.reload(); await ready();
check('the look survives a reload', (await tok('--rabble-radius-edge')) === '12px');
await p.click('#reset'); await ready();
check('Reset returns to source', (await tok('--rabble-radius-edge')) === '2px' && !(await frame().evaluate(() => document.documentElement.dataset.aether)));
await p.evaluate(() => { location.hash = 'entity-body'; }); await ready(); await p.waitForSelector('#knobs:not([hidden])');
check('knobs are drawn for a live specimen', (await p.locator('#knobs .gal-ctl').count()) === 3);
const still = async (v) => { await p.evaluate((x) => { const i = document.querySelector('#knobs input'); i.value = x; i.dispatchEvent(new Event('input')); }, v); await p.waitForTimeout(150); return frame().evaluate(() => document.querySelector('.rbl-body').toDataURL()); };
check('the angle knob changes the body', (await still(0)) !== (await still(60)));
check('markup is shown', (await p.locator('#markup-code').textContent()).includes('createEntityBody'));
await p.evaluate(() => { location.hash = 'entity-nimbus'; }); await p.waitForTimeout(400); await ready(); await p.waitForFunction(() => document.querySelectorAll('#knobs .gal-ctl').length === 8);
await p.locator('#knobs select').nth(2).selectOption('joy');
check('a knob drives the entity', (await frame().evaluate(() => document.querySelector('rabble-entity').getAttribute('emotion'))) === 'joy');
check('no shell page errors', !p.errs.length, p.errs.join(' | '));

// High Entropy: every element stops completely when removed
for (const n of ['ball', 'rave', 'body-rig', 'fourier', 'matrix']) {
  const h = await page();
  await h.goto(`${BASE}/gallery/stage.html?c=he-${n}`); await h.waitForFunction('window.__ready'); await h.waitForTimeout(800);
  const left = await h.evaluate(async () => {
    const r = window.requestAnimationFrame; let k = 0;
    window.requestAnimationFrame = (f) => { k++; return r.call(window, f); };
    document.querySelector('#stage').replaceChildren();
    await new Promise((ok) => setTimeout(ok, 300)); k = 0; await new Promise((ok) => setTimeout(ok, 600));
    return k;
  });
  check(`nebula-${n} leaves nothing running`, left === 0 && !h.errs.length, `${left} ${h.errs.join(' | ')}`);
  await h.close();
}
const tg = await page(); await tg.goto(`${BASE}/gallery/`); await tg.waitForTimeout(600);
check('tiers are labelled', (await tg.locator('[data-id="entity-nimbus"] .gal-tier').textContent()) === 'high entropy' && (await tg.locator('[data-id="entity-body"] .gal-tier').textContent()) === 'stable');

// graph: settles, API, pointer
const gp = await page();
await gp.goto(`${BASE}/gallery/stage.html?c=graph`); await gp.waitForFunction('window.__ready'); await gp.waitForTimeout(2500);
const gr = await gp.evaluate(async () => {
  const e = document.querySelector('rabble-graph'), ev = [];
  for (const n of ['select', 'deselect']) e.addEventListener('rabble-graph-' + n, (x) => ev.push(n + ':' + Object.keys(x.detail).sort().join()));
  const out = { owners: e.owners().length, focus: e.focusOwner('aether'), bad: e.focusOwner('zzz'), trace: e.traceOwner('aether')?.owner, narr: e.narrateRandom('world')?.owner, sp: typeof e.ownerScreenPos('os').sx, three: !!window.THREE };
  e.resetView();
  await new Promise((r) => setTimeout(r, 6000));
  out.idle = !e._raf; out.ev = ev; out.clear = e._nodes.every((n) => Math.hypot(n.x, n.y) >= 179);
  const p = e._toScreen(e._nodes[0].x, e._nodes[0].y); out.p = p;
  return out;
});
check('graph API', gr.owners === 8 && gr.focus && !gr.bad && gr.trace === 'aether' && gr.narr === 'world' && gr.sp === 'number', JSON.stringify(gr));
check('graph needs no Three.js', !gr.three);
check('graph stops its loop once settled', gr.idle);
check('graph events carry the same detail', gr.ev[0] === 'select:col,doc,kind,seal' && gr.ev.at(-1) === 'deselect:');
check('nodes stay clear of the entity', gr.clear);
await gp.mouse.click(gr.p.sx, gr.p.sy); await gp.waitForTimeout(200);
check('a click selects the node under it', await gp.evaluate(() => { const e = document.querySelector('rabble-graph'); return e._sel === e._nodes[0]; }));

const m = await page({ viewport: { width: 390, height: 844 } });
await m.goto(`${BASE}/gallery/#buttons`); await m.waitForTimeout(800);
check('no sideways scroll at 390', await m.evaluate(() => document.documentElement.scrollWidth <= 390));
await m.locator('#controls summary').last().scrollIntoViewIfNeeded();
check('the look panel is reachable at 390', await m.locator('#controls summary').last().evaluate((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }));
if (shots) await m.screenshot({ path: `${shots}/_phone.png`, fullPage: true });
await b.close();
console.log(fails ? `${fails} failed` : 'all pass');
process.exit(fails ? 1 : 0);
