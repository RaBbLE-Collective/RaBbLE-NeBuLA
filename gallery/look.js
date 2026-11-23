/**
 * gallery/look.js: a "look" is a set of Aether token overrides plus the theme. Reads the tokens from the loaded
 * stylesheet, so a token added to rabble-palette.css shows up here with no edit.
 *
 * Colour values are never typed in: a colour role points at a palette token (RaBbLE-Palette.md is locked).
 */

const KEY = 'rabble.gallery.look', SAVED = 'rabble.gallery.saved', STYLE_ID = 'rabble-look';

/** Groups in panel order: [title, test]. The first match wins; anything unmatched is not a look control. */
const GROUPS = [
  ['Neon and poles', /^--aether-|^--rabble-accent$/],
  ['Shape', /^--rabble-(radius|edge)-/],
  ['Type', /^--rabble-(font|fs|tracking|lh)-/],
  ['Space', /^--rabble-space-/],
  ['Motion', /^--rabble-t-/],
];
const ROLES = /^--(aether-grad-(a|b|mid)|rabble-accent)$/;
const COLOURS = ['magenta', 'cyan', 'violet', 'pink', 'green', 'yellow', 'red', 'text', 'muted', 'raised', 'bg'];
const FACES = ['font-mono', 'font-ui', 'font-hero'];
const SPAN = { px: [0, 24, 1], em: [-0.05, 0.5, 0.01], ms: [0, 1200, 20], '%': [0, 48, 1], '': [0, 2, 0.05] };
const NEON = [0, 1, 0.05];

/** `unread`: no Aether rule uses the token, so only pages that read it themselves will change.
 *  @returns {{title, controls:[{name, label, kind:'range'|'pick', source, unread, min?, max?, step?, unit?, options?}]}[]} */
export function readControls(doc = document) {
  const src = new Map();
  for (const sheet of doc.styleSheets) {
    let rules;
    try { rules = sheet.cssRules; } catch { continue; }   // a cross-origin sheet (fonts)
    for (const r of rules) {
      if (!r.selectorText || !r.selectorText.split(',').some((s) => s.trim() === ':root')) continue;
      for (const p of r.style) if (p.startsWith('--')) src.set(p, r.style.getPropertyValue(p).trim());
    }
  }
  const all = [...doc.styleSheets].map((s) => { try { return [...s.cssRules].map((r) => r.cssText).join('\n'); } catch { return ''; } }).join('\n');
  const groups = GROUPS.map(([title]) => ({ title, controls: [] }));
  for (const [name, source] of src) {
    const g = GROUPS.findIndex(([, re]) => re.test(name));
    const c = g >= 0 && control(name, source);
    if (c) groups[g].controls.push({ ...c, unread: !all.includes(`var(${name})`) && !all.includes(`var(${name},`) });
  }
  return groups.filter((g) => g.controls.length);
}

function control(name, source) {
  const label = name.replace(/^--(rabble|aether)-/, '');
  if (ROLES.test(name)) return { name, label, source, kind: 'pick', options: COLOURS.map((c) => [c, `var(--rabble-${c})`]) };
  if (name.startsWith('--rabble-font-')) return { name, label, source, kind: 'pick', options: FACES.filter((f) => !name.endsWith(f)).map((f) => [f.slice(5), `var(--rabble-${f})`]) };
  const m = /^(-?[\d.]+)(px|em|ms|%)?$/.exec(source);
  if (!m || +m[1] > 1500) return null;                    // clamp(), gradients, the pill radius
  const unit = m[2] || '', v = +m[1];
  const [min, max, step] = name === '--aether-neon' ? NEON : SPAN[unit];
  return { name, label, source, kind: 'range', unit, min: Math.min(min, v), max: Math.max(max, v * 2 || 0, name === '--aether-neon' ? 1 : 0), step, ...(name === '--aether-neon' && { max: 1 }) };
}

const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window: the look lasts this visit */ } };

/** Only known-safe shapes get into a stylesheet: an imported file is data, not CSS. */
const NAME = /^--(rabble|aether)-[a-z0-9-]+$/, VALUE = /^(-?[\d.]+(px|em|ms|%)?|var\(--rabble-[a-z0-9-]+\))$/;
export function cleanLook(o) {
  const tokens = {};
  for (const [k, v] of Object.entries(o?.tokens || {})) if (NAME.test(k) && typeof v === 'string' && VALUE.test(v)) tokens[k] = v;
  return { theme: o?.theme === 'muted' ? 'muted' : '', tokens };
}

export const loadLook = () => cleanLook(read(KEY, {}));
export const storeLook = (look) => write(KEY, look);
export const savedLooks = () => Object.fromEntries(Object.entries(read(SAVED, {})).map(([n, l]) => [n, cleanLook(l)]));
export function saveLook(name, look) { write(SAVED, { ...read(SAVED, {}), [name]: look }); }
export function deleteLook(name) { const all = read(SAVED, {}); delete all[name]; write(SAVED, all); }

export function toCSS(look, selector = ':root') {
  const lines = Object.entries(look.tokens).map(([k, v]) => `  ${k}: ${v};`);
  return lines.length ? `${selector} {\n${lines.join('\n')}\n}\n` : '';
}

/** Put a look on a document (the stage or a real app page). An empty look restores the source. */
export function applyLook(doc, look) {
  if (!doc?.head) return;
  let st = doc.getElementById(STYLE_ID);
  if (!st) { st = doc.createElement('style'); st.id = STYLE_ID; doc.head.appendChild(st); }
  // doubled :root outranks the theme scopes and whatever sheet the page loads later
  st.textContent = toCSS(look, ':root:root');
  const root = doc.documentElement;
  if (look.theme) root.dataset.aether = look.theme;
  else if (root.dataset.aether === 'muted') delete root.dataset.aether;
}
