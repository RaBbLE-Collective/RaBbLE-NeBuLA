// Playwright check of <nebula-deck> + <nebula-pocket> via examples/deck.html (headless only).
// Needs dev-serve.sh on http://localhost:8080 and a built dist/nebula.iife.js.
// Run: PLAYWRIGHT=<playwright package dir> SHOTS=<out dir> node test/deck.playwright.mjs
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');
const URL_ = process.env.URL || 'http://localhost:8080/examples/deck.html';
const OUT = (process.env.SHOTS || new URL('./shots/', import.meta.url).pathname).replace(/\/?$/, '/'); mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let fails = 0;
const check = (n, ok, info = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info ? '  · ' + info : ''}`); };

async function open(width, height) {
  const page = await (await browser.newContext({ viewport: { width, height } })).newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(URL_);
  await page.waitForFunction(() => customElements.get('nebula-deck') && document.getElementById('pocket').backendName);
  await page.waitForFunction(() => { const s = document.getElementById('pocket')._entity.api.getSnapshot(); return s.boot.done; }, null, { timeout: 120000 }); await page.waitForTimeout(1500);
  return { page, errors };
}

for (const [w, h, name] of [[1440, 900, 'deck-1440.png'], [390, 844, 'deck-390.png']]) {
  const { page, errors } = await open(w, h);
  const mode = await page.evaluate(() => document.getElementById('deck').layoutMode);
  check(`${w}px layout`, mode === (w < 720 ? 'tall' : 'wide'), mode);
  const noScroll = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  check(`${w}px no horizontal scroll`, noScroll);
  if (w === 1440) {
    // keyboard mapping
    await page.evaluate(() => { window.__ev = []; document.getElementById('deck').addEventListener('deck-button', e => window.__ev.push(e.detail.button + ':' + e.detail.phase)); });
    for (const k of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Escape', '`', 'p', 'd', 'e', 'z', 'x']) await page.keyboard.press(k);
    const ev = await page.evaluate(() => window.__ev);
    const want = ['up', 'down', 'left', 'right', 'a', 'b', 'x', 'y', 'shoulder', 'shoulder_r', 'select', 'start'].flatMap(b => [b + ':down', b + ':up']);
    check('keyboard fires deck-button (12 keys, down+up)', JSON.stringify(ev) === JSON.stringify(want), ev.join(','));
    // pointer press shows the pressed state
    const box = await page.evaluate(() => { const d = document.getElementById('deck'); const g = d.shadowRoot.querySelector('[data-b=a] .hit').getBoundingClientRect(); return { x: g.x + g.width / 2, y: g.y + g.height / 2 }; });
    await page.mouse.move(box.x, box.y); await page.mouse.down();
    const on = await page.evaluate(() => document.getElementById('deck').shadowRoot.querySelector('[data-b=a]').classList.contains('on') && document.getElementById('deck').getAttribute('pressed'));
    check('pointer press depresses A', on === 'a', String(on));
    await page.screenshot({ path: OUT + 'deck-1440-pressed.png' });
    await page.mouse.up();
    // dock / undock
    const r = await page.evaluate(async () => {
      const d = document.getElementById('deck');
      await d.undock(); const u = d.hasAttribute('docked');
      const from = document.getElementById('puck').getBoundingClientRect();
      d.setAttribute('drawer-open', '');
      await d.dock(from);
      return { undocked: !u, docked: d.hasAttribute('docked') };
    });
    check('undock() then dock(rect) resolve', r.undocked && r.docked, JSON.stringify(r));
    await page.evaluate(() => { document.getElementById('deck').removeAttribute('drawer-open'); document.getElementById('deck').flash(0.6); });
  }
  const snap = await page.evaluate(() => { const s = document.getElementById('pocket').snapshot(); let nz = 0; for (let i = 0; i < s.data.length; i += 4 * 97) if (s.data[i] || s.data[i + 1] || s.data[i + 2]) nz++; return { w: s.width, h: s.height, nz, cls: s.constructor.name, backend: document.getElementById('pocket').backendName }; });
  check(`${w}px snapshot 466x466 ImageData`, snap.w === 466 && snap.h === 466 && snap.cls === 'ImageData', `${snap.cls} nonzero-samples=${snap.nz} backend=${snap.backend}`);
  const cmp = await page.evaluate(() => { const p = document.getElementById('pocket'); const a = p.snapshot(); const same = p.compare(a); const z = new ImageData(466, 466); const vs = p.compare(z); return { same: same.score, vs: vs.score, dw: vs.diff.width, dcls: vs.diff.constructor.name }; });
  check('compare(): identical ~0, vs black >= 0, diff is 466 ImageData', cmp.same < 2 && cmp.vs >= 0 && cmp.dw === 466 && cmp.dcls === 'ImageData', JSON.stringify(cmp));
  await page.screenshot({ path: OUT + name });
  check(`${w}px no page errors`, errors.length === 0, errors.slice(0, 3).join(' | '));
  await page.close();
}
await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
