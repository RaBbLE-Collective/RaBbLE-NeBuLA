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
check('swap completes and roles flip', !s.rig.swap && s.rig.up[0] === false && s.rig.up[1] === true, JSON.stringify(s.rig.up));
await p.evaluate(() => window.__u.step(2));
// swap length 0.4 s (Mark, S354 D5): midpoint at 0.2 s, still running at 0.35 s, done by 0.42 s; the eyes are hidden through the middle (pixel proxy; the golden swap_0.50 frames hold the detail)
{
  const q = await open('');
  const qs = () => q.evaluate(() => window.__u.getSnapshot());
  const white = () => q.evaluate(() => { const i = window.__u.snapshot(); let n = 0; for (let k = 0; k < i.data.length; k += 4) if (i.data[k] > 235 && i.data[k + 1] > 235 && i.data[k + 2] > 235) n++; return n; });
  await q.evaluate(() => { window.__u.setState({ t: 1 }); window.__u.step(0.01); });
  const restWhite = await white();
  await q.evaluate(() => window.__u.setEntityState({ swap: true, t: 1 }));
  await q.evaluate(() => window.__u.step(0.2)); let t = await qs();
  const midWhite = await white();
  check('swap midpoint at 0.2 s (progress 0.5)', !!t.rig.swap && Math.abs(t.rig.swap.progress - 0.5) < 0.08, JSON.stringify(t.rig.swap));
  check('eyes hidden through the middle of the swap', midWhite < restWhite * 0.8, 'white px rest ' + restWhite + ' mid ' + midWhite);
  await q.evaluate(() => window.__u.step(0.15)); t = await qs();
  check('swap still running at 0.35 s', !!t.rig.swap && t.rig.swap.progress > 0.8, JSON.stringify(t.rig.swap));
  await q.evaluate(() => window.__u.step(0.07)); t = await qs();
  check('swap completes and roles flip (0.4 s)', !t.rig.swap && t.rig.up[0] === false && t.rig.up[1] === true, JSON.stringify(t.rig.up));
}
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
// W2-6: docked rest is calm (boot-shock joy expires without the autonomous mind), level, head-on; Pocket page APIs
const q = await open('');
await q.evaluate(() => { for (let i = 0; i < 600; i++) window.__u.step(1 / 60); });
const rest = await q.evaluate(() => { const u = window.__u, g = u.getSnapshot(), i = u.snapshot(); const c = {}; for (const [n, x0, x1] of [['L', 0, 233], ['R', 233, 466]]) { let sy = 0, k = 0; for (let y = 0; y < 466; y++) for (let x = x0; x < x1; x++) { const o = (y * 466 + x) * 4; if (i.data[o] > 235 && i.data[o + 1] > 235 && i.data[o + 2] > 235) { sy += y; k++; } } c[n] = sy / k; } return { emotion: g.emotion, dy: Math.abs(c.L - c.R), elev: g.rig.elevation_deg }; });
check('docked rest: emotion calm after the boot shock (not stuck in joy)', rest.emotion === 'calm', JSON.stringify(rest));
check('docked rest: eyes level (centres within 8 px) and head-on', rest.dy < 8 && rest.elev === 0, JSON.stringify(rest));
const api = await q.evaluate(() => { const u = window.__u; u.look(0.5, 0, 1); u.audio([0.2, 0.6]); u.clock(Date.UTC(2026, 10, 20, 16, 20)); const m = u.meshSide('left'), r = u.meshSide('right'); const cv = u.backdrop(); const g = u.getSnapshot();
  let nz = 0; const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; for (let i = 0; i < d.length; i += 4 * 61) if (d[i] + d[i + 1] + d[i + 2] > 30) nz++;
  return { mn: m.nodes.length, me: m.edges.length, rn: r.nodes.length, side: [m.side, r.side], ok: m.edges.every((e) => e[0] < m.nodes.length && e[1] < m.nodes.length), lx: m.nodes[0].x < 233, rx: r.nodes[0].x > 233, nz, energy: g.energy, cw: cv.width }; });
check('meshSide(left|right): live nodes and edges in stage px', api.mn > 10 && api.me > 10 && api.rn > 10 && api.ok && api.lx && api.rx && api.side.join() === 'left,right', JSON.stringify(api));
check('backdrop() paints a canvas without the entity; audio() sets energy', api.nz > 100 && Math.abs(api.energy - 0.4) < 1e-6, `nz=${api.nz} energy=${api.energy}`);
await q.evaluate(() => { window.__u.setImu('live'); window.__u.setElevation(30); });
let qs = await q.evaluate(() => window.__u.getSnapshot());
check("imu 'live' unlocks the elevation on pocket_web", qs.rig.elevation_deg === 30, JSON.stringify(qs.rig));
await q.evaluate(() => window.__u.setImu('dock'));
qs = await q.evaluate(() => window.__u.getSnapshot());
check("imu 'dock' returns to head-on 0", qs.rig.elevation_deg === 0);
check('no page errors (W2-6 block)', q.errors.length === 0, q.errors.join(' | '));
await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
