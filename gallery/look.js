/**
 * gallery/look.js: a "look" is a set of Aether token overrides plus the theme.
 *
 * A control is offered only if it has a plain-language entry in META and a measured effect in effects.json
 * (written by test/gallery-effects.mjs). Values are read from the loaded stylesheet. Colour values are never typed in:
 * a colour role points at a palette token, because RaBbLE-Palette.md is locked.
 */
import EFFECTS from './effects.js';

const KEY = 'rabble.gallery.look', SAVED = 'rabble.gallery.saved', STYLE_ID = 'rabble-look';

/** group -> { token: [label, what you will see, min?, max?, step?] }. Order is panel order. */
const META = {
  'Glow and colour': {
    '--aether-neon': ['Glow strength', 'How far active things glow. 0 turns glow off', 0, 1, 0.05],
    '--rabble-rung-hover': ['Hover strength', 'How much accent a hovered row or key takes', 0, 40, 1],
    '--rabble-rung-selected': ['Selected strength', 'How much accent a selected row takes', 0, 60, 1],
    '--rabble-accent': ['Active accent', 'Colour of everything active: focus, pressed, selected, progress'],
    '--aether-grad-b': ['Wordmark start', 'Left end of the RaBbLE wordmark'],
    '--aether-grad-a': ['Wordmark end', 'Right end of the RaBbLE wordmark'],
  },
  'Corners': {
    '--rabble-radius-window': ['Windows', 'Panels, cards, terminals, dialogs. Yours: VSCode 8, niri 12 at the outer edge', 0, 24, 1],
    '--rabble-radius-edge': ['Everything inside', 'Keys, fields, chips, nested boxes', 0, 20, 1],
    '--rabble-radius-sm': ['Soft keys', 'The -soft key shape', 0, 20, 1],
    '--rabble-radius-lg': ['Round keys', 'The -round key shape', 0, 28, 1],
  },
  'Edges': {
    '--rabble-ring-w': ['Window ring', 'Thickness of the ring on the window in focus', 0, 6, 0.5],
    '--rabble-edge-w': ['Outline width', 'Border around keys, cards, fields and chips', 0, 6, 0.5],
    '--rabble-edge-press': ['Key depth', 'The thick bottom edge of a key', 1, 10, 1],
  },
  'Text size': {
    '--rabble-fs-body': ['Body text', 'Paragraphs, navigation and panel text', 12, 24, 1],
    '--rabble-fs-small': ['Key labels', 'Key and tab labels', 10, 22, 1],
    '--rabble-fs-micro': ['Small labels', 'Field labels, table heads, small keys', 9, 18, 1],
    '--rabble-fs-nano': ['Chips', 'Tags, badges and status chips', 8, 16, 1],
    '--rabble-fs-h4': ['Smallest heading', 'The h4 step of the type scale', 14, 32, 1],
    '--rabble-lh-body': ['Line height', 'Space between lines of body text', 1, 2.2, 0.05],
  },
  'Letter spacing': {
    '--rabble-tracking-ui': ['Labels', 'Keys, tabs, chips', 0, 0.3, 0.01],
    '--rabble-tracking-display': ['Display titles', 'Large capital titles and the tagline', 0, 0.5, 0.01],
    '--rabble-tracking-mono': ['Field values', 'Text typed into fields', 0, 0.2, 0.01],
  },
  'Typefaces': {
    '--rabble-font-ui': ['Interface', 'Everything that is not a label or a lockup'],
    '--rabble-font-mono': ['Labels and logs', 'Field labels, chips, terminal'],
    '--rabble-font-hero': ['Wordmark', 'The RaBbLE wordmark and tagline'],
  },
  'Spacing': {
    '--rabble-space-2': ['Tight', 'Small gaps inside panels, forms and tabs', 0, 24, 1],
    '--rabble-space-3': ['Inside tabs', 'Padding of tabs', 0, 32, 1],
    '--rabble-space-4': ['Inside panels', 'Panel and field padding', 0, 48, 1],
    '--rabble-space-5': ['Inside cards', 'Card padding', 0, 64, 1],
  },
};
/** Colours under consideration (Mark, S358): magenta leaning too red, and a red that is clearly not magenta. Candidates only. */
export const CANDIDATES = {
  '--rabble-magenta': ['Magenta', 'Further from red as you go down. Look at Keys, Windows and the entity', ['#ff2d8a', '#ff2d9b', '#ff2dac', '#ff2db9']],   // design-lint: ok (candidates)
  '--rabble-red': ['Broken red', 'Deeper is clearer from magenta, harder to read as words. Look at Terminal and How colour is used', ['#f00000', '#e60000', '#d60000']],   // design-lint: ok (candidates)
};
const HEXES = new Set(Object.values(CANDIDATES).flatMap((c) => c[2]));
const COLOURS = ['magenta', 'cyan', 'violet', 'pink', 'green', 'yellow', 'red', 'text', 'muted'];
const FACES = [['Exo 2', 'font-ui'], ['Share Tech Mono', 'font-mono'], ['Orbitron', 'font-hero']];

export const effectsOf = (name) => EFFECTS[name] || [];

/** Token values declared on :root, from every readable stylesheet. */
function sources(doc) {
  const src = new Map();
  for (const sheet of doc.styleSheets) {
    let rules;
    try { rules = sheet.cssRules; } catch { continue; }   // a cross-origin sheet (fonts)
    for (const r of rules) {
      if (!r.selectorText || !r.selectorText.split(',').some((s) => s.trim() === ':root')) continue;
      for (const p of r.style) if (p.startsWith('--')) src.set(p, r.style.getPropertyValue(p).trim());
    }
  }
  return src;
}

/** @param {{all?:boolean}} o  all: also the controls with no measured effect (the measuring script uses this) */
export function readControls(doc = document, o = {}) {
  const src = sources(doc), groups = [];
  for (const [title, set] of Object.entries(META)) {
    const controls = [];
    for (const [name, [label, help, min, max, step]] of Object.entries(set)) {
      const source = src.get(name);
      if (source === undefined || (!o.all && !effectsOf(name).length)) continue;
      if (min === undefined) {
        const options = name.includes('-font-') ? FACES.filter(([, f]) => !name.endsWith(f)).map(([t, f]) => [t, `var(--rabble-${f})`]) : COLOURS.map((c) => [c, `var(--rabble-${c})`]);
        controls.push({ name, label, help, source, kind: 'pick', options });
      } else {
        const unit = (/^-?[\d.]+(px|em|ms|%)$/.exec(source) || [])[1] || '';
        controls.push({ name, label, help, source, kind: 'range', unit, min, max, step });
      }
    }
    if (controls.length) groups.push({ title, controls });
  }
  groups.unshift({ title: 'Colours on trial', controls: Object.entries(CANDIDATES).map(([name, [label, help, list]]) => ({ name, label, help, source: src.get(name), kind: 'pick', options: list.map((h) => [h, h]) })) });
  return groups;
}

const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window: the look lasts this visit */ } };

/** Only known-safe shapes get into a stylesheet: an imported file is data, not CSS. */
const NAME = /^--(rabble|aether)-[a-z0-9-]+$/, VALUE = /^(-?[\d.]+(px|em|ms|%)?|var\(--rabble-[a-z0-9-]+\))$/;
export function cleanLook(o) {
  const tokens = {};
  for (const [k, v] of Object.entries(o?.tokens || {})) if (NAME.test(k) && typeof v === 'string' && (VALUE.test(v) || HEXES.has(v))) tokens[k] = v;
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

const PROPS = ['borderTopLeftRadius', 'borderTopWidth', 'borderBottomWidth', 'borderBottomColor', 'borderTopColor', 'fontSize', 'fontFamily', 'letterSpacing', 'lineHeight', 'paddingTop', 'paddingLeft', 'columnGap', 'color', 'backgroundColor', 'backgroundImage', 'boxShadow', 'textShadow', 'textDecorationColor'];
/** What every visible element looks like now, for changedSince(). */
export function snapshot(doc) {
  const out = new Map();
  for (const el of doc.body.querySelectorAll('*')) {
    if (el.matches('script,style,canvas,.g-lab,.g-cell,.g-row,.g-inline,.g-box,#stage')) continue;
    const c = doc.defaultView.getComputedStyle(el);
    out.set(el, PROPS.map((p) => c[p]).join('|'));
    if (out.size > 1500) break;
  }
  return out;
}
/** Outermost elements whose look differs from the snapshot. */
export function changedSince(doc, before) {
  const now = snapshot(doc), hit = new Set();
  for (const [el, v] of now) if (before.has(el) && before.get(el) !== v) hit.add(el);
  return [...hit].filter((el) => { for (let p = el.parentElement; p; p = p.parentElement) if (hit.has(p)) return false; return el.getClientRects().length; });
}
