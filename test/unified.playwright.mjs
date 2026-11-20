// Playwright check of the unified 2D backend (createUnified) via examples/unified-golden.html: setState contract,
// profile elevation, IMU dock, swap/turn state machines, snapshot, square sizing. Headless only.
// Needs dev-serve.sh on :8080 and a built dist/nebula.iife.js.  Run: PLAYWRIGHT=<pkg dir> node test/unified.playwright.mjs
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let fails = 0;
const check = (n, ok, info = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info ? '  · ' + info : ''}`); };
const open = async (q) => {
  const p = await (await b.newContext({ viewport: { width: 700, height: 600 } })).newPage(); p.errors = [];
  p.on('pageerror', e => p.errors.push(e.message));
  await p.goto('http://localhost:8080/examples/unified-golden.html' + q);
  await p.evaluate(() => { window.__step = window.__step || (() => {}); });
  await p.evaluate(() => { seed(); window.__u = NeBuLA.createUnified(document.getElementById('stage'), { profile: new URLSearchParams(location.search).get('profile') || 'pocket_web', autonomous: false, autoblink: false, interactive: false, trackWindow: false, clock: 'external' }); });
  return p;
};
const p = await open('');
const snap = () => p.evaluate(() => window.__u.getSnapshot());
let s = await snap();
check('profile pocket_web, elevation fixed 0', s.profileName === 'pocket_web' && s.rig.elevation_deg === 0, JSON.stringify(s.rig));
check('imu dock by default', s.rig.imu === 'dock');
await p.evaluate(() => { window.__u.setElevation(40); window.__u.setImu({ roll: 1, swayX: 5 }); });
s = await snap(); check('fixed elevation ignores setElevation; dock ignores IMU', s.rig.elevation_deg === 0);
await p.evaluate(() => window.__u.setEntityState({ pose: 'state.listening', mode: 'listening', swap: true, turn: false, look: { x: 0.5, y: 0 }, audio: [0.3, 0.6], t: 1 }));
s = await snap(); check('setEntityState object: state, swap start, audio', s.state === 'listening' && !!s.rig.swap && Math.abs(s.energy - 0.45) < 1e-6, JSON.stringify({ st: s.state, sw: s.rig.swap, e: s.energy }));
await p.evaluate(() => window.__u.setState({ t: 2 }));
s = await snap(); check('external clock t advances', s.time > 0.9, 't=' + s.time.toFixed(2));
await p.evaluate(() => window.__u.step(2)); s = await snap();
check('swap completes and roles flip (1.45 s)', !s.rig.swap && s.rig.up[0] === false && s.rig.up[1] === true, JSON.stringify(s.rig.up));
await p.evaluate(() => window.__u.setState({ swap: false, turn: true }));
s = await snap(); check('turn starts on rising edge', !!s.rig.turn);
await p.evaluate(() => window.__u.step(2)); s = await snap();
check('turn completes and roles flip back', !s.rig.turn && s.rig.up[0] === true, JSON.stringify(s.rig.up));
const im = await p.evaluate(() => { const i = window.__u.snapshot(); let nz = 0; for (let k = 0; k < i.data.length; k += 97) if (i.data[k]) nz++; return { w: i.width, h: i.height, nz }; });
check('snapshot() ImageData, square, non-empty', im.w === im.h && im.nz > 100, JSON.stringify(im));
// square sizing from a non-square host
await p.evaluate(() => { const st = document.getElementById('stage'); st.style.width = '95px'; st.style.height = '300px'; });
await p.waitForTimeout(500);
const sz = await p.evaluate(() => { const c = document.querySelector('#stage canvas[data-r=cvg]'); return [c.width, c.height]; });
check('buffer square on a 95x300 host (min side)', sz[0] === sz[1] && sz[0] <= 95 * 2 && sz[0] >= 90, JSON.stringify(sz));
check('no page errors', p.errors.length === 0, p.errors.join(' | '));
// web (base) profile: elevated, infinity
const w = await open('?profile=web'); await w.evaluate(() => window.__u.setElevation(30));
const ws = await w.evaluate(() => window.__u.getSnapshot());
check('base/web profile accepts elevation', ws.rig.elevation_deg === 30 && ws.profileName === 'web');
await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
