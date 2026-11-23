/**
 * gallery/gallery.js: the shell. Picks a specimen, frames it (or a real app page), and keeps one look applied to it.
 * Deep link: /gallery/#<id>. Docs: RaBbLE-Grimoire/RaBbLE-NeBuLA/RaBbLE-NeBuLA-Gallery.md
 */
import { SPECIMENS, TIER_LABEL, byId } from './specimens.js';
import { readControls, effectsOf, loadLook, storeLook, savedLooks, saveLook, deleteLook, cleanLook, toCSS, applyLook, snapshot, changedSince } from './look.js';
import { REDS } from './trial.js';

const $ = (id) => document.getElementById(id);
const make = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const frame = $('frame');
const EMPTY = { theme: '', tokens: {} };
let look = loadLook(), current = null, showSource = false, comparing = false;

const say = (t) => { $('note').textContent = t; };
const changed = () => Object.keys(look.tokens).length + (look.theme ? 1 : 0);

// ---- specimens

const groups = [...new Set(SPECIMENS.map((s) => s.group))];
for (const g of groups) {
  $('list').append(make('h2', { textContent: g }));
  const og = make('optgroup', { label: g });
  for (const s of SPECIMENS.filter((x) => x.group === g)) {
    const b = make('button', { type: 'button', textContent: s.title, onclick: () => { location.hash = s.id; } });
    b.dataset.id = s.id;
    if (s.tier) b.append(make('span', { className: 'gal-tier is-' + s.tier, textContent: TIER_LABEL[s.tier] }));
    $('list').append(b);
    og.append(make('option', { value: s.id, textContent: s.title }));
  }
  $('jump').append(og);
}
$('jump').onchange = (e) => { location.hash = e.target.value; };

function show(id) {
  current = byId(id) || SPECIMENS[0];
  for (const b of $('list').querySelectorAll('button')) b.setAttribute('aria-current', String(b.dataset.id === current.id));
  $('jump').value = current.id;
  mount();
}
function mount() {
  $('knobs').hidden = true;
  const code = current.html || current.code || '';
  $('markup').hidden = !code;
  $('markup-code').textContent = code.replace(/></g, '>\n<');
  const url = current.src || `stage.html?c=${current.id}${showSource ? '&plain' : ''}`;
  // replace() so Back walks specimens, not frame loads
  try { frame.contentWindow.location.replace(new URL(url, location.href)); } catch { frame.src = url; }
  if (comparing) $('frame-before').contentWindow.location.replace(new URL(current.src || `stage.html?c=${current.id}&plain`, location.href));
}
$('frame-before').addEventListener('load', () => { try { applyLook($('frame-before').contentDocument, EMPTY); } catch { /* cross-origin */ } });
frame.addEventListener('load', async () => {
  const win = frame.contentWindow;
  if (!win || win.location.href === 'about:blank') return;
  paint();
  if (current.src) return;
  for (let i = 0; i < 100 && !win.__ready; i++) await new Promise((r) => setTimeout(r, 50));
  if (frame.contentWindow === win) drawKnobs(win.__knobs || []);
});

// ---- look

function paint() {
  try { applyLook(frame.contentDocument, showSource ? EMPTY : look); } catch { say('This page cannot be reached by the look panel.'); }
}
let flashTimer = 0;
/** Outline what a change touched, and say how much of this page it touched. */
function showChange(c, before) {
  const doc = frame.contentDocument;
  const hits = changedSince(doc, before);
  if (!doc.getElementById('rabble-flash')) doc.head.appendChild(Object.assign(doc.createElement('style'), { id: 'rabble-flash', textContent: '.rabble-flash{outline:2px dashed var(--rabble-cyan)!important;outline-offset:3px!important}' }));
  doc.querySelectorAll('.rabble-flash').forEach((e) => e.classList.remove('rabble-flash'));
  hits.forEach((e) => e.classList.add('rabble-flash'));
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => hits.forEach((e) => e.classList.remove('rabble-flash')), 900);
  if (hits.length) return say(`${c.label}: changed ${hits.length} part${hits.length > 1 ? 's' : ''} here`);
  const on = effectsOf(c.name).map(byId).filter((s) => s && s.id !== current.id);
  say(on.length ? `${c.label} shows on ${on.slice(0, 3).map((s) => s.title).join(', ')}, not on this page` : `${c.label}: nothing on this page uses it`);
}
function setToken(c, value) {
  let before = null;
  try { before = snapshot(frame.contentDocument); } catch { /* a page that cannot be read */ }
  if (value === null) delete look.tokens[c.name]; else look.tokens[c.name] = value;
  commit();
  if (before) showChange(c, before);
}
function commit(remount = false) {
  storeLook(look);
  say(changed() ? `${changed()} changed from source` : 'Source look');
  if (remount && !current.html) mount(); else paint();   // NeBuLA reads palette tokens at mount
}

const groupsOfControls = readControls();
function drawControls() {
  $('theme').value = look.theme;
  $('reds').hidden = look.theme !== 'polarity';
  $('red').replaceChildren(...REDS.map((r) => make('option', { value: r, textContent: r })));
  $('red').value = look.red || REDS[1];
  $('controls').replaceChildren(...groupsOfControls.map((g, i) => {
    const d = make('details', { open: i < 2 }, make('summary', { textContent: g.title }));
    for (const c of g.controls) d.append(controlRow(c));
    return d;
  }));
}
function controlRow(c) {
  const own = look.tokens[c.name];
  const rowEl = make('label', { className: 'gal-ctl', title: `${c.name}: ${c.source}` }, make('span', { textContent: c.label }));
  const mark = () => rowEl.classList.toggle('is-changed', c.name in look.tokens);
  if (c.kind === 'pick') {
    const sel = make('select', { className: 'rabble-input' }, make('option', { value: '', textContent: 'as designed' }),
      ...c.options.map(([t, v]) => make('option', { value: v, textContent: t })));
    sel.value = own || '';
    sel.onchange = () => { setToken(c, sel.value || null); mark(); };
    rowEl.append(sel);
  } else {
    const out = make('output', { textContent: own || c.source });
    const r = make('input', { type: 'range', min: c.min, max: c.max, step: c.step, value: parseFloat(own || c.source) });
    r.oninput = () => {
      const v = r.value + c.unit, same = parseFloat(r.value) === parseFloat(c.source);
      out.textContent = v;
      setToken(c, same ? null : v); mark();
    };
    rowEl.append(r, out);
  }
  mark();
  const see = byId(effectsOf(c.name)[0]);
  const help = make('span', { className: 'gal-help', textContent: c.help + '. ' });
  if (see) help.append(make('button', { type: 'button', textContent: 'See it on ' + see.title, onclick: () => { location.hash = see.id; } }));
  const box = make('div', {}, rowEl, help);
  return box;
}

function drawKnobs(knobs) {
  $('knobs').hidden = !knobs.length;
  $('knobs').replaceChildren(make('div', { className: 'rabble-section-header', textContent: current.title }), ...knobs.map((k) => {
    const rowEl = make('label', { className: 'gal-ctl' }, make('span', { textContent: k.label }));
    if (k.options) {
      const sel = make('select', { className: 'rabble-input' }, ...k.options.map((o) => make('option', { value: o, textContent: o })));
      sel.value = k.value; sel.onchange = () => k.set(sel.value);
      rowEl.append(sel);
    } else {
      const out = make('output', { textContent: k.value });
      const r = make('input', { type: 'range', min: k.min, max: k.max, step: k.step, value: k.value });
      r.oninput = () => { out.textContent = r.value; k.set(+r.value); };
      rowEl.append(r, out);
    }
    return rowEl;
  }));
}

function drawSaved(sel = '') {
  $('saved').replaceChildren(make('option', { value: '', textContent: 'none' }), ...Object.keys(savedLooks()).map((n) => make('option', { value: n, textContent: n })));
  $('saved').value = sel;
}
function use(next) { look = cleanLook(next); drawControls(); commit(true); }

$('theme').onchange = (e) => { look.theme = e.target.value; $('reds').hidden = look.theme !== 'polarity'; commit(true); };
$('red').onchange = (e) => { look.red = e.target.value; commit(); };
$('saved').onchange = (e) => { const l = savedLooks()[e.target.value]; if (l) use(structuredClone(l)); };
$('save').onclick = () => { const n = prompt('Name this look', $('saved').value || 'look-1')?.trim(); if (n) { saveLook(n, look); drawSaved(n); say(`Saved ${n}`); } };
$('del').onclick = () => { const n = $('saved').value; if (n) { deleteLook(n); drawSaved(); say(`Deleted ${n}`); } };
$('reset').onclick = () => { use(EMPTY); $('saved').value = ''; };
$('copy').onclick = async () => {
  const css = toCSS(look);
  if (!css) return say('Nothing changed from source.');
  try { await navigator.clipboard.writeText(css); say('Copied. Paste over the same tokens in RaBbLE-Aether/assets/palette/rabble-palette.css.'); } catch { say(css); }
};
$('export').onclick = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(look, null, 2)], { type: 'application/json' }));
  make('a', { href: url, download: ($('saved').value || 'look') + '.json' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
$('import').onclick = () => $('file').click();
$('file').onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  try { use(JSON.parse(await f.text())); say(`Imported ${f.name}`); } catch { say('That file is not a look.'); }
};
$('source').onclick = () => {
  showSource = !showSource;
  $('source').setAttribute('aria-pressed', String(showSource));
  if (current.html || current.src) paint(); else mount();
};
$('compare').onclick = () => {
  comparing = !comparing;
  $('compare').setAttribute('aria-pressed', String(comparing));
  $('before').hidden = $('tag-after').hidden = !comparing;
  mount();
};
$('reload').onclick = mount;

// ---- preview width

const WIDTHS = [['Full', 0], ['1280', 1280], ['768', 768], ['390', 390]];
for (const [label, w] of WIDTHS) {
  const b = make('button', { className: 'rabble-tab', type: 'button', textContent: label });
  b.onclick = () => {
    for (const t of $('widths').children) t.classList.toggle('is-active', t === b);
    $('frame-wrap').style.width = w ? w + 'px' : '';
    $('frame-wrap').classList.toggle('is-sized', !!w);
  };
  if (!w) b.classList.add('is-active');
  $('widths').append(b);
}

drawControls();
drawSaved();
say(changed() ? `${changed()} changed from source` : 'Source look');
addEventListener('hashchange', () => show(location.hash.slice(1)));
show(location.hash.slice(1));
