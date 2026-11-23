/**
 * gallery/specimens.js: the one list of everything the gallery shows.
 *
 * Aether specimens are markup. NeBuLA specimens mount live and may return knobs. App entries are real pages.
 *   { id, group, title, html }                        Aether markup
 *   { id, group, title, full?, code?, mount(stage, N) }  returns { knobs?: Knob[] }
 *   { id, group, title, src, note? }                  a real page in the preview frame
 * tier: stable | progress | high, shown beside the name.
 * Knob: { id, label, value, options:[...] } or { id, label, value, min, max, step }, plus set(v).
 */


const cell = (label, body, w) => `<div class="g-cell"${w ? ` style="width:${w}px"` : ''}><span class="g-lab">${label}</span>${body}</div>`;
const row = (...cells) => `<div class="g-row">${cells.join('')}</div>`;
const inline = (body) => `<div class="g-inline">${body}</div>`;
const btn = (cls, text, attrs = '') => `<button class="rabble-btn ${cls}" ${attrs}>${text}</button>`;
const card = (cls, title, body = '') => `<div class="rabble-card ${cls}"><div class="rabble-card-title">${title}</div>${body && `<div class="rabble-card-body">${body}</div>`}</div>`;
const field = (label, control) => `<div class="g-cell" style="width:280px"><label class="rabble-field-label">${label}</label>${control}</div>`;
const box = (inner, cls = '') => `<div class="g-box ${cls}">${inner}</div>`;

const POLES = [['rabble-btn-magenta-cyan', 'Summon'], ['rabble-btn-cyan-magenta', 'Resonate']];

const AETHER = [
  { id: 'buttons', title: 'Keys', html:
    row(cell('rest: .rabble-btn-primary (one per view), .rabble-btn, -magenta, -cyan (goes somewhere), -ghost, .is-secondary', inline(btn('rabble-btn-primary', 'Flash') + btn('', 'Verify') + btn('rabble-btn-magenta', 'Listen') + btn('rabble-btn-cyan', 'Connect') + btn('rabble-btn-ghost', 'Cancel') + btn('is-secondary', 'Later')))) +
    row(cell('both poles: -magenta-cyan, -cyan-magenta', inline(POLES.map(([c, l]) => btn(c, l)).join(''))),
      cell('active', inline(POLES.map(([c, l]) => btn(c + ' is-active', l)).join(''))),
      cell('filled: with -primary', inline(POLES.map(([c, l]) => btn('rabble-btn-primary ' + c, l)).join('')))) +
    row(cell('active: the only glow, magenta unless an accent says what it is', inline(btn('is-active', 'Armed') + btn('', 'Listening', 'aria-pressed="true"') + btn('rabble-btn-cyan is-active', 'Linked') + btn('rabble-btn-primary is-active', 'Flashing')))) +
    row(cell('every accent, active', inline(['magenta', 'cyan', 'violet', 'pink', 'green', 'yellow'].map((a) => btn(`rabble-accent-${a} is-active`, a)).join('')))) +
    row(cell('broken: red is a verdict, never active', inline(btn('is-invalid', 'Port busy') + btn('rabble-btn-magenta-cyan is-invalid', 'Port busy') + btn('rabble-accent-red', 'Erase'))),
      cell('disabled', inline(btn('', 'Off', 'disabled') + btn('rabble-btn-primary', 'Off', 'disabled') + btn('rabble-btn-magenta-cyan', 'Off', 'disabled') + btn('rabble-btn-ghost', 'Off', 'disabled')))) +
    row(cell('shapes: default, -soft, -round, -pill', inline(btn('', 'Square') + btn('rabble-btn-magenta rabble-btn-soft', 'Soft') + btn('rabble-btn-cyan rabble-btn-round', 'Round') + btn('rabble-btn-magenta-cyan rabble-btn-pill', 'Pill'))),
      cell('-circle: -sm, default, -lg, active', inline(btn('rabble-btn-circle rabble-btn-sm', 'A', 'aria-label="A"') + btn('rabble-btn-circle rabble-btn-cyan-magenta', 'B', 'aria-label="B"') + btn('rabble-btn-circle rabble-btn-lg rabble-btn-magenta', 'X', 'aria-label="X"') + btn('rabble-btn-circle is-active', 'Y', 'aria-label="Y"'))),
      cell('rounded and active', inline(btn('rabble-btn-round is-active', 'Armed') + btn('rabble-btn-pill rabble-btn-magenta-cyan is-active', 'In flow')))) +
    row(cell('-sm, default, -lg', inline(btn('rabble-btn-sm', 'Small') + btn('', 'Default') + btn('rabble-btn-lg', 'Large'))),
      cell('pressed', inline(btn('is-pressed', 'Pressed') + btn('rabble-btn-magenta is-pressed', 'Pressed') + btn('rabble-btn-cyan-magenta is-pressed', 'Pressed'))),
      cell('link as key', '<a class="rabble-btn rabble-btn-cyan" href="#">Open Deck</a>')) },
  { id: 'cards', title: 'Plates', html: row(
    cell('.rabble-card', card('', 'Aether', 'Tokens, components, motion.'), 280),
    cell('-magenta, -cyan, -violet', card('rabble-card-magenta', 'NeBuLA', 'Effects.') + card('rabble-card-cyan', 'sCoRE', 'Engine.') + card('rabble-card-violet', 'World', 'App.'), 280),
    cell('.is-flat, .is-raised, .is-active', card('is-flat', 'Flat') + card('is-raised', 'Raised') + card('is-active', 'Active'), 280)) },
  { id: 'inputs', title: 'Fields', html: row(
    field('rest', '<input class="rabble-input" placeholder="placeholder">'),
    field('filled', '<input class="rabble-input" value="calm">'),
    field('.typing', '<input class="rabble-input typing" value="typing">'),
    field('disabled', '<input class="rabble-input" disabled value="disabled">'),
    field('invalid', '<input class="rabble-input" aria-invalid="true" value="bad value">'),
    field('select', '<select class="rabble-input"><option>calm</option><option>curious</option></select>'),
    field('textarea', '<textarea class="rabble-input" rows="2">text</textarea>'),
    field('check, radio', inline('<input type="checkbox" class="rabble-check"><input type="checkbox" class="rabble-check" checked><input type="checkbox" class="rabble-check" disabled checked><input type="checkbox" class="rabble-check" aria-invalid="true"><input type="radio" name="r" class="rabble-radio"><input type="radio" name="r" class="rabble-radio" checked>'))) },
  { id: 'tabs', title: 'Tabs and table', html:
    row(cell('.rabble-tabs', '<div class="rabble-tabs" role="tablist"><button class="rabble-tab" role="tab" aria-selected="true">Apps</button><button class="rabble-tab" role="tab">Captures</button><button class="rabble-tab" role="tab" disabled>Mesh</button></div>', 420)) +
    row(cell('.rabble-table', '<table class="rabble-table"><thead><tr><th>Organ</th><th>State</th><th class="is-num">Lag ms</th></tr></thead><tbody><tr><td>NeBuLA</td><td>calm</td><td class="is-num">12</td></tr><tr class="is-selected"><td>Pocket</td><td>curious</td><td class="is-num">240</td></tr><tr><td>sCoRE</td><td>calm</td><td class="is-num">38</td></tr></tbody></table>', 620)) },
  { id: 'status', title: 'Status', html:
    row(cell('.rabble-status-pill', inline('<span class="rabble-status-pill"><span class="rabble-status-dot"></span>online</span><span class="rabble-status-pill"><span class="rabble-status-dot magenta"></span>busy</span><span class="rabble-status-pill"><span class="rabble-status-dot violet"></span>thinking</span><span class="rabble-status-pill"><span class="rabble-status-dot offline"></span>offline</span>'))) +
    row(cell('.rabble-tag', inline(['', 'magenta', 'cyan', 'violet', 'green', 'red', 'yellow', 'pink'].map((t) => `<span class="rabble-tag ${t && 'rabble-tag-' + t}">${t || 'label'}</span>`).join(''))),
      cell('.rabble-badge', inline(['magenta', 'cyan', 'violet', 'pink', 'green', 'yellow', 'red'].map((t) => `<span class="rabble-badge rabble-accent-${t}">${t}</span>`).join('')))) +
    row(cell('.rabble-progress', '<div class="rabble-progress" style="width:100%"><div class="rabble-progress-fill" style="width:60%"></div></div>', 300),
      cell('.rabble-rail', '<div class="rabble-rail" style="width:100%"><div class="rabble-rail-fill" style="width:40%"></div></div>', 300),
      cell('.rabble-stat-row', '<div style="width:300px"><div class="rabble-stat-row"><span class="rabble-stat-row-label">uptime</span><span class="rabble-stat-row-value">04:12:09</span></div><div class="rabble-stat-row"><span class="rabble-stat-row-label">state</span><span class="rabble-stat-row-value">calm</span></div></div>')) },
  { id: 'nav', title: 'Navigation', html:
    cell('.rabble-nav', '<nav class="rabble-nav" style="width:100%"><span class="rabble-brand-text-2">RaBbLE</span><ul class="rabble-nav-links"><li><a class="active" href="#">World</a></li><li><a href="#">Grimoire</a></li><li><a href="#">Pocket</a></li></ul></nav>') +
    cell('.rabble-statusbar', '<div class="rabble-statusbar" style="width:100%"><div class="rabble-statusbar-zone"><span class="brandmark">RaBbLE</span><span class="sb-sep">/</span><span class="sb-workspace">main</span></div><div class="rabble-statusbar-zone"><span class="sb-entity-state">calm</span></div><div class="rabble-statusbar-zone"><span class="sb-pulse">pulse <span class="sb-val">72</span></span><span class="sb-uptime">up <span class="sb-val">4h</span></span></div></div>') +
    cell('.rabble-dock, .is-open', '<div class="rabble-dock is-open" style="width:100%;max-height:96px"><div class="rabble-dock-item"><span class="rabble-mono-label">dock</span><span class="rabble-transmission">transmission line</span></div></div>') },
  { id: 'windows', title: 'Windows', html:
    row(...[4, 8, 10, 12, 16].map((r) => cell(`${r}px${r === 8 ? ': VSCode' : r === 10 ? ': in use' : r === 12 ? ': what niri draws' : r > 12 ? ': past the cap' : ''}`, `<div class="rabble-panel ${r === 10 ? 'is-focused' : ''}" style="border-radius:${r}px"><div class="rabble-section-header">Pocket</div><p class="rabble-card-body">Round outside, hard inside.</p><input class="rabble-input" value="calm"><div class="g-inline">${btn('rabble-btn-sm', 'Verify')}${btn('rabble-btn-sm rabble-btn-primary', 'Flash')}</div></div>`, 210))) +
    row(cell('in focus: the ring flows. Hover any window to move it', '<div class="rabble-panel is-focused"><div class="rabble-section-header">Deck</div><div class="rabble-terminal">flashed pocket in 11s</div></div>', 360), cell('not in focus: a faint violet edge', '<div class="rabble-panel"><div class="rabble-section-header">Orbit</div><div class="rabble-card">nested plate: square</div></div>', 360)) },
  { id: 'panels', title: 'Panels', html:
    row(cell('.rabble-panel', '<div class="rabble-panel"><div class="rabble-section-header">Section</div><div class="rabble-harmony-line"></div><div class="rabble-card-body">Panel body text.</div></div>', 320),
      cell('.rabble-border-harmony, .slow, .fast', ['', 'slow', 'fast'].map((s) => `<div class="rabble-panel rabble-border-harmony ${s}"><div class="rabble-section-header">Ring ${s}</div></div>`).join(''), 320),
      cell('.rabble-harmony-line, .slow, .fast', ['', 'slow', 'fast'].map((s) => `<div class="rabble-harmony-line ${s}" style="width:100%"></div>`).join(''), 320),
      cell('.rabble-glass, -heavy', '<div class="rabble-glass" style="padding:16px">glass</div><div class="rabble-glass-heavy" style="padding:16px">glass heavy</div>', 320)) +
    row(cell('.rabble-overlay-login', box('<div class="rabble-overlay" style="position:absolute"><div class="rabble-overlay-login"><div style="padding:20px"><div class="rabble-section-header">Sign in</div><input class="rabble-input" placeholder="email"><div style="margin-top:12px"><button class="rabble-btn rabble-btn-sm">Enter</button></div></div></div></div>', 'is-wide')),
      cell('.rabble-whisper', box('<div class="rabble-whisper is-active rabble-accent-violet" style="position:absolute;right:16px"><div class="rabble-whisper-head"><span class="rabble-whisper-name">Grimoire</span></div><div class="rabble-whisper-body">Knowledge layer. Docs, spells, registry.</div></div>', 'is-mid')),
      ...['nav', 'log', 'ios'].map((k) => cell('.rabble-overlay-' + k, box(`<div class="rabble-overlay rabble-overlay-${k}" style="position:absolute"><div style="padding:16px"><div class="rabble-section-header">${k}</div><div class="rabble-transmission">Grimoire, Pocket, World</div></div></div>`, 'is-mid')))) },
  { id: 'motion', title: 'Motion', html: row(
    cell('.rabble-sigil, .is-thinking, .is-speaking', inline('<span class="rabble-sigil">RaBbLE</span><span class="rabble-sigil is-thinking">thinking</span><span class="rabble-sigil is-speaking">speaking</span>')),
    cell('.rabble-stagger-in, .fast', '<div class="rabble-stagger-in"><div>calm</div><div>curious</div><div>resonant</div></div><div class="rabble-stagger-in fast"><div>calm</div><div>curious</div><div>resonant</div></div>'),
    cell('.rabble-reveal-3d', '<div class="rabble-stagger-in"><div class="rabble-reveal-3d">sCoRE</div><div class="rabble-reveal-3d">Pocket</div></div>'),
    cell('.rabble-text-shudder.is-active', '<span class="rabble-text-shudder is-active">RaBbLE</span>'),
    cell('.rabble-transmission', '<div style="width:220px"><span class="rabble-transmission" style="display:block">a long line from the entity that truncates at its edge</span></div>'),
    cell('.rabble-cursor', '<span class="rabble-mono-label">ready<span class="rabble-cursor"></span></span>')) },
  { id: 'chat', title: 'Chat and log', html: row(
    cell('.rabble-chat, .rabble-askbox', '<div class="rabble-chat rabble-accent-magenta"><div class="rabble-chat-bubble is-entity">The build failed twice.</div><div class="rabble-chat-bubble is-user">retry with the cache off</div><div class="rabble-chat-bubble is-entity">Running.</div></div><div class="rabble-askbox"><label class="rabble-field-label">ask</label><div class="rabble-askbox-input"><input placeholder="say something"><button class="rabble-btn rabble-btn-sm">Send</button></div></div>', 520),
    cell('.rabble-log', '<div class="rabble-log" style="border:1px solid var(--rabble-border);padding:12px"><div class="rabble-log-line is-system"><span class="rabble-log-who">sys</span> boot ok</div><div class="rabble-log-line is-entity"><span class="rabble-log-who">rabble</span> calm</div><div class="rabble-log-line is-user"><span class="rabble-log-who">user</span> status</div></div>', 420)) },
  { id: 'terminal', title: 'Terminal and prose', html: row(
    cell('.rabble-terminal', '<div class="rabble-terminal">' + [['04', 'ok', 'OK', 'flashed <span class="hi-c">pocket</span> in <span class="hi-g">11s</span>'], ['09', 'warn', 'WARN', 'staged <span class="hi-y">3</span> files'], ['10', 'err', 'ERR', 'serial busy'], ['11', 'info', 'INFO', 'retry'], ['12', 'rbl', 'RBL', 'calm <span class="rabble-cursor"></span>']].map(([s, c, l, m]) => `<div class="rabble-log-line"><span class="rabble-log-ts">12:01:${s}</span> <span class="rabble-log-tag ${c}">${l}</span> <span class="rabble-log-msg">${m}</span></div>`).join('') + '</div>', 640),
    cell('prose', '<p>Body text with <a href="#">a link</a> and <code>code</code>.</p><pre><code>npm run build</code></pre><hr>', 360)) },
  { id: 'type', title: 'Type', html:
    row(cell('.rabble-brand-text', '<div class="rabble-brand-text" style="font-size:44px">RaBbLE</div>'), cell('.rabble-brand-flow', '<div class="rabble-brand-flow" style="font-size:44px">RaBbLE</div>')) +
    row(cell('voices', '<div class="rabble-eyebrow">Eyebrow</div><div class="rabble-section-header">Section header</div><div class="rabble-tagline">Tagline</div><div class="rabble-mono-label">Mono label</div><div class="rabble-display" style="font-size:32px">Display</div>'),
      cell('scale', ['hero', 'h1', 'h2', 'h3', 'h4', 'body', 'small', 'micro', 'nano'].map((n) => `<div style="font-size:var(--rabble-fs-${n});line-height:1.15">${n}</div>`).join('')),
      cell('faces', '<div style="font-family:var(--rabble-font-hero)">Orbitron: lockups</div><div style="font-family:var(--rabble-font-ui)">Exo 2: interface</div><div style="font-family:var(--rabble-font-mono)">Share Tech Mono: 0123</div>')) },
  { id: 'backgrounds', title: 'Backgrounds', html: row(
    cell('.rabble-scanlines', box('RaBbLE<div class="rabble-scanlines"></div>')),
    cell('.rabble-chromatic', box('RaBbLE<div class="rabble-chromatic"></div>')),
    cell('.rabble-glitch-veil.is-active', box('<div class="rabble-glitch-veil is-active"></div>')),
    cell('.rabble-vignette', box('<div class="rabble-vignette"></div>', 'is-raised-bg')),
    cell('.rabble-grid-bg', box('', 'rabble-grid-bg')),
    cell('.rabble-floor + .rabble-horizon', box('<div class="rabble-floor"></div><div class="rabble-horizon"></div>')),
    cell('.rabble-tint-radial', box('', 'rabble-tint-radial')),
    cell('.rabble-crt-sweep', box('', 'rabble-crt-sweep')),
    cell('.rabble-horizon-glow', box('<div class="rabble-horizon-glow"></div>'))) },
  { id: 'colour-use', title: 'How colour is used', html:
    cell('the ladder: one accent, more of it as it matters more', '<div class="g-ladder">' + [['rest', '0%'], ['hover', 'var(--rabble-rung-hover)'], ['selected', 'var(--rabble-rung-selected)'], ['focus', 'var(--rabble-rung-focus)'], ['active', '100%']].map(([n, v]) => `<div style="background:color-mix(in srgb, var(--rabble-accent) ${v}, var(--rabble-raised));color:var(--rabble-${n === 'active' ? 'bg' : 'text'})">${n}</div>`).join('') + '</div>') +
    cell('what each colour says', '<table class="rabble-table"><tbody>' + [['magenta', 'active: where you are, what is on, the one thing to do'], ['cyan', 'names and points: links, titles, info'], ['violet', 'kinds and selected text'], ['green', 'added, passed, running'], ['yellow', 'changed, caution'], ['red', 'removed, failed'], ['pink', 'hover of a filled magenta; scenery'], ['muted', 'everything at rest']].map(([c, w]) => `<tr><td><span class="rabble-tag" style="--rabble-chip:var(--rabble-${c})">${c}</span></td><td>${w}</td></tr>`).join('') + '</tbody></table>') +
    cell('in code, the same', '<pre class="rabble-terminal g-code"><i class="m">export</i> <i class="v">class</i> <i class="v">Pocket</i> {\n  <i class="c">flash</i>(<i class="p">board</i>) {            <i class="d">// where it lives</i>\n    <i class="m">return</i> <i class="m">this</i>.<i class="c">write</i>(<i class="g">\'1.75C\'</i>, <i class="y">466</i>);\n  }\n}</pre>') },
  { id: 'tokens', title: 'Tokens', html:
    row(...['magenta', 'cyan', 'violet', 'pink', 'bg', 'surface', 'raised', 'border', 'text', 'muted', 'dimmer', 'red', 'green', 'yellow'].map((n) => cell(n, `<div class="g-sw" style="background:var(--rabble-${n})"></div>`))) +
    row(...['magenta-sm', 'magenta-md', 'magenta-lg', 'cyan-sm', 'cyan-md', 'cyan-lg', 'violet-sm', 'violet-md'].map((n) => cell('glow ' + n, `<div class="g-sw is-raised-bg" style="box-shadow:var(--rabble-glow-${n})"></div>`))) +
    row(...['hard', 'edge', 'sm', 'md', 'lg', 'xl', 'pill'].map((n) => cell('radius ' + n, `<div class="g-sw is-raised-bg" style="border:1px solid var(--rabble-muted);border-radius:var(--rabble-radius-${n})"></div>`))) +
    row(...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => cell('space ' + n, `<div style="height:10px;width:var(--rabble-space-${n});background:var(--rabble-magenta)"></div>`))) +
    row(...['primary', 'scan', 'holo'].map((n) => cell('gradient ' + n, `<div class="g-sw" style="width:200px;background:var(--rabble-gradient-${n})"></div>`))) },
  { id: 'themes', title: 'Themes side by side', html: row(...[['default', '', ''], ['neon 0.5', '', '--aether-neon:.5;'], ['muted', 'data-aether="muted"', ''], ['pole a = violet', '', '--aether-grad-a:var(--rabble-violet);']].map(([l, a, v]) =>
    `<div class="g-cell g-theme" ${a} style="${v}"><span class="g-lab">${l}</span><div class="rabble-brand-flow" style="font-size:26px">RaBbLE</div>${inline(btn('rabble-btn-sm is-active', 'Armed') + btn('rabble-btn-sm rabble-btn-cyan', 'Link'))}${card('rabble-accent-cyan', 'Card', 'body text')}${inline('<span class="rabble-tag">tag</span><span class="rabble-status-pill"><span class="rabble-status-dot"></span>online</span>')}</div>`)) },
].map((s) => ({ group: 'Aether', ...s }));

// ---- NeBuLA: live mounts

const OWNERS = ['aether', 'nebula', 'sCoRE', 'os', 'pocket', 'world', 'grimoire', 'self'];
const GRAPH = {
  kinds: ['doc', 'spell', 'log'].map((id) => ({ id, name: id })), seals: {},
  docs: [5, 9, 3, 7, 2, 8, 4, 6, 3, 5, 2, 7].map((weight, i) => ({ id: 'd' + i, name: OWNERS[i % 8] + (i > 7 ? '-' + i : ''), owner: OWNERS[i % 8], kind: ['doc', 'spell', 'log'][i % 3], weight })),
  edges: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => ['d' + i, 'd' + ((i * 5 + 3) % 12)]),
};
const el = (stage, tag, attrs = {}) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  stage.appendChild(e);
  return e;
};
const fullEl = (stage, tag, attrs) => { const e = el(stage, tag, attrs); e.classList.add('g-full'); return e; };
const pick = (id, label, options, set) => ({ id, label, options, value: options[0], set });
const dial = (id, label, value, min, max, step, set) => ({ id, label, value, min, max, step, set });
const attrPick = (e, name, options) => pick(name, name, options, (v) => e.setAttribute(name, v));
const call = (fn) => (v) => { try { fn(v); } catch (err) { console.warn('[gallery] knob', err); } };
const items = (stage, list) => {
  const r = document.createElement('div'); r.className = 'g-items';
  for (const [label, node] of list) {
    const c = document.createElement('div'); c.className = 'g-item';
    const l = document.createElement('span'); l.className = 'g-lab'; l.textContent = label;
    c.append(node, l); r.appendChild(c);
  }
  stage.appendChild(r);
};
const fx = (name) => (stage, N, opts) => { const h = N.effects[name](stage, opts || {}); h.start(); return h; };

/** A bare nimbus entity is dormant until boot(); skip() lands it awake. */
function wake(e) { setTimeout(() => { try { e.boot(); e.skip(); } catch (err) { console.warn('[gallery] wake', err); } }, 600); }
function nimbus(stage, attrs = {}) {
  const e = fullEl(stage, 'rabble-entity', { backend: 'nimbus', ...attrs });
  wake(e);
  return e;
}
const nimbusKnobs = (e) => [
  attrPick(e, 'state', ['idle', 'listening', 'speaking']),
  attrPick(e, 'mood', ['idle', 'ponder', 'process', 'insight', 'curious']),
  attrPick(e, 'emotion', ['calm', 'joy', 'sad', 'angry']),
  attrPick(e, 'dimension', ['2d', '3d']),
  dial('elevation', 'angle', 17, -90, 90, 1, (v) => e.setAttribute('elevation', v)),
  pick('move', 'move', ['rest', 'swap', 'turn'], call((v) => v !== 'rest' && e[v]())),
  attrPick(e, 'portal-a', ['cyan', 'magenta', 'violet', 'pink']),
  attrPick(e, 'portal-b', ['magenta', 'cyan', 'violet', 'pink']),
];
const pairKnobs = (e) => [
  pick('state', 'state', ['idle', 'thinking', 'speaking'], call((v) => e.setEntityState(v))),
  dial('entropy', 'entropy', 0.3, 0, 1, 0.05, call((v) => e.setEntropy(v))),
];

/** Entropy tiers (Grimoire RaBbLE-NeBuLA-Entropy-Tiers.md). Anything not listed is in progress. */
const TIERS = { 'entity-body': 'stable', 'entity-canvas': 'stable', crew: 'stable', 'entity-nimbus': 'high' };
export const TIER_LABEL = { stable: 'stable', progress: 'in progress', high: 'high entropy' };

const NEBULA = [
  { id: 'entity-body', title: 'Entity: body and infinity', code: "NeBuLA.ui.createEntityBody({ size: 640, elevation: 45, animate: true })", mount: (s, N) => {
    const b = N.ui.createEntityBody({ size: Math.min(760, innerWidth - 48), elevation: 45, animate: true });
    s.append(b.el);
    const crew = Object.fromEntries(N.ui.CREW.map((c) => [c.name, c]));
    return { knobs: [dial('elevation', 'angle', 45, -90, 90, 1, (v) => b.setElevation(v)),
      pick('move', 'move', ['rest', 'swap', 'turn'], (v) => v !== 'rest' && b[v]()),
      pick('crew', 'colours', Object.keys(crew), (v) => b.setPoles(...crew[v].face))] };
  } },
  { id: 'entity-nimbus', title: 'Entity: nimbus', code: '<rabble-entity backend="nimbus" elevation="0"></rabble-entity>', full: true, mount: (s) => ({ knobs: nimbusKnobs(nimbus(s)) }) },
  { id: 'entity-canvas', title: 'Entity: canvas2d', code: '<rabble-entity></rabble-entity>', full: true, mount: (s) => ({ knobs: pairKnobs(fullEl(s, 'rabble-entity')) }) },
  { id: 'pocket', title: 'Pocket', code: '<nebula-pocket profile="pocket_web" imu="dock"></nebula-pocket>', mount: (s) => {
    const e = el(s, 'nebula-pocket'); e.classList.add('g-pocket');
    return { knobs: [attrPick(e, 'imu', ['dock', 'live']), dial('elev', 'elevation', 0, -30, 30, 1, call((v) => e.setElevation(v)))] };
  } },
  { id: 'deck', title: 'Deck', code: '<nebula-deck docked><nebula-pocket slot="cradle"></nebula-pocket></nebula-deck>', mount: (s) => {
    const e = el(s, 'nebula-deck'); e.classList.add('g-deck');
    const p = document.createElement('nebula-pocket'); p.slot = 'cradle'; e.appendChild(p); e.setAttribute('docked', '');
    return { knobs: [pick('docked', 'docked', ['yes', 'no'], (v) => e.toggleAttribute('docked', v === 'yes'))] };
  } },
  { id: 'graph', title: 'Graph', code: '<rabble-graph></rabble-graph>', full: true, mount: (s) => {
    const e = fullEl(s, 'rabble-graph'); e.setData(GRAPH);
    return { knobs: [pick('focus', 'focus', ['none', ...OWNERS], call((v) => (v === 'none' ? e.resetView() : e.focusOwner(v))))] };
  } },
  { id: 'entity-face', title: 'Entity: boot, login and lock face', code: "NeBuLA.ui.createEntityFace().drawBoot(ctx, t, { width, height })", mount: (s, N) => {
    const c = document.createElement('canvas'), w = 420, h = Math.round(w * N.ui.FACE_FRAME.aspect), f = N.ui.createEntityFace(), x = c.getContext('2d'), end = N.ui.FACE_BOOT.end + 2 * N.ui.FACE_LOOP;
    c.width = w * 2; c.height = h * 2; c.style.cssText = `width:${w}px;height:${h}px`; s.append(c);
    let t0 = 0, raf = 0; // the boot, two idle loops, again
    const frame = (ts) => { raf = requestAnimationFrame(frame); if (!t0) t0 = ts; const t = ((ts - t0) / 1000) % end, E = N.ui.FACE_BOOT.end; x.clearRect(0, 0, c.width, c.height);
      if (t < E) f.drawBoot(x, t, { width: c.width, height: c.height }); else f.drawLoop(x, ((t - E) / N.ui.FACE_LOOP) % 1, { width: c.width, height: c.height }); };
    raf = requestAnimationFrame(frame); return () => cancelAnimationFrame(raf);
  } },
  { id: 'crew', title: 'Crew', code: "NeBuLA.ui.createEntityMini('quibble', { size: 48 }).el", mount: (s, N) => {
    let angle = 0, live = false, minis = [];
    const FAM = { lead: 'RaBbLE: cyan and magenta ink', knowing: 'Paper and black: GoBbLE spills into every ink, the Archivist keeps none', critic: 'Magenta and yellow make orange', making: 'Yellow and cyan make green', entropy: 'Magenta and cyan make violet' };
    const draw = () => {
      minis.forEach((m) => m.destroy()); s.replaceChildren(); minis = [];
      for (const [pair, why] of Object.entries(FAM)) {
        const row = document.createElement('div'); row.className = 'g-family';
        const h = document.createElement('div'); h.className = 'rabble-card-body'; h.textContent = why;
        const line = document.createElement('div'); line.className = 'g-items';
        for (const c of N.ui.CREW.filter((x) => x.pair === pair)) {
          const m = N.ui.createEntityMini(c.slug, { size: 120, active: live, elevation: angle }), it = document.createElement('div'), l = document.createElement('span');
          it.className = 'g-item'; l.className = 'g-lab'; l.textContent = c.name; it.append(m.el, l); line.append(it); minis.push(m);
        }
        row.append(line, h); s.append(row);
      }
    };
    draw();
    const move = (k) => { if (!live) { live = true; draw(); } setTimeout(() => minis.forEach((m) => m[k]()), 60); };
    return { knobs: [pick('active', 'awake', ['no', 'yes'], (v) => { live = v === 'yes'; draw(); }),
      pick('flip', 'flip', ['rest', 'swap', 'turn'], (v) => v !== 'rest' && move(v)),
      dial('elevation', 'angle', 0, -90, 90, 1, (v) => { angle = v; draw(); })] };
  } },
  { id: 'print', title: 'RaBbLE in print', tier: 'progress', mount: (s) => {
    // two plates on paper, overprinting as ink does (multiply). The plates can slip, as a cheap press or 3D glasses do.
    s.innerHTML = `<div class="g-print"><svg viewBox="-260 -190 520 380" role="img" aria-label="RaBbLE printed in two inks"><g id="pc"><ellipse cx="-92" cy="-136" rx="117" ry="35"/><ellipse cx="-92" cy="0" rx="44" ry="136"/></g><g id="pm"><ellipse cx="92" cy="136" rx="117" ry="35"/><ellipse cx="92" cy="0" rx="44" ry="136"/></g></svg></div><p class="g-lab">cyan plate and magenta plate on paper. Where they overlap the inks make deep blue. Slide slip to misregister the plates like 3D glasses</p>`;
    const c = s.querySelector('#pc'), m = s.querySelector('#pm');
    const set = (v) => { c.setAttribute('transform', `translate(${v},0)`); m.setAttribute('transform', `translate(${-v},0)`); };
    set(0);
    return { knobs: [dial('slip', 'slip', 0, -20, 92, 1, set), pick('paper', 'paper', ['white', 'void'], (v) => { s.querySelector('.g-print').dataset.paper = v; })] };
  } },
  { id: 'ui-eye', title: 'Eyes', code: 'NeBuLA.ui.createGrimoireEye({ size: 80 }).el', mount: (s, N) => {
    const l = N.ui.createGrimoireEye({}), r = N.ui.createGrimoireEye({ side: 'right' }), a = N.ui.createAmbientEye();
    items(s, [['createGrimoireEye left', l.el], ['createGrimoireEye right', r.el], ['createAmbientEye', a.el]]);
    return { knobs: [pick('state', 'state', ['calm', 'curious', 'idle'], call((v) => { l.setState(v); r.setState(v); a.setEntityState(v); }))] };
  } },
  { id: 'fx-starfield', title: 'Collective sky', full: true, mount: (s, N) => {
    const h = fx('starfield')(s, N);
    return { knobs: [dial('activity', 'activity', 0.4, 0, 1, 0.05, (v) => h.setParams({ activity: v }))] };
  } },
  { id: 'fx-deepfield', title: 'Deep field', full: true, mount: (s, N) => {
    const hs = ['starfield', 'haze', 'streaks', 'constellation'].map((n) => fx(n)(s, N));
    return { knobs: [pick('glitch', 'glitch', ['off', 'on'], (v) => hs.slice(1).forEach((h) => h.setParams({ glitch: v === 'on' })))] };
  } },
  { id: 'fx-ambient', title: 'Horizon field', full: true, mount: (s, N) => { const a = new N.effects.ambientField({}); a.start?.(); return {}; } },
].map((s) => ({ group: 'NeBuLA', tier: TIERS[s.id] || 'progress', ...s }));

// ---- Aether and NeBuLA on one screen

const SCREENS = [
  { id: 'screen-console', tier: 'high', title: 'Console', full: true, mount: (s) => {
    s.innerHTML = `<div class="g-console"><div class="rabble-statusbar"><div class="rabble-statusbar-zone"><span class="brandmark">RaBbLE</span></div><div class="rabble-statusbar-zone"><span class="sb-entity-state">calm</span></div><div class="rabble-statusbar-zone"><span class="sb-uptime">up <span class="sb-val">4h</span></span></div></div>
      <div class="g-console-entity"></div>
      <aside class="g-console-side">${card('is-active', 'Pocket', 'Linked, 1.75C')}${card('rabble-accent-violet', 'sCoRE', 'Two sessions open')}<div class="rabble-tabs" role="tablist"><button class="rabble-tab" role="tab" aria-selected="true">Apps</button><button class="rabble-tab" role="tab">Captures</button></div>
      <div class="rabble-log"><div class="rabble-log-line is-system"><span class="rabble-log-who">sys</span> boot ok</div><div class="rabble-log-line is-entity"><span class="rabble-log-who">rabble</span> calm</div></div>
      <div class="rabble-askbox"><div class="rabble-askbox-input"><input placeholder="say something"><button class="rabble-btn rabble-btn-sm">Send</button></div></div></aside></div>`;
    return { knobs: nimbusKnobs(nimbus(s.querySelector('.g-console-entity'))) };
  } },
  { id: 'screen-signin', title: 'Sign in', full: true, mount: (s, N) => {
    const h = fx('starfield')(s, N);
    s.insertAdjacentHTML('beforeend', `<div class="g-signin"><div class="rabble-brand-flow" style="font-size:44px">RaBbLE</div><div class="rabble-panel"><div class="rabble-section-header">Sign in</div><label class="rabble-field-label">email</label><input class="rabble-input"><label class="rabble-field-label">password</label><input class="rabble-input" type="password"><div class="g-inline" style="margin-top:16px">${btn('rabble-btn-primary', 'Enter')}${btn('rabble-btn-ghost', 'Invite')}</div></div></div>`);
    return { knobs: [dial('activity', 'activity', 0.4, 0, 1, 0.05, (v) => h.setParams({ activity: v }))] };
  } },
].map((s) => ({ group: 'Screens', ...s }));

// ---- High Entropy: experiments, in their own bundle

const HIGH = [
  ['ball', 'Ball'], ['rave', 'Rave'], ['body-rig', 'Body rig'], ['fourier', 'Fourier redraw'], ['matrix', 'Matrix builder'],
].map(([n, title]) => ({ id: 'he-' + n, group: 'High Entropy', tier: 'high', bundle: 'high-entropy', title, full: true, code: `<nebula-${n}></nebula-${n}>`, mount: async (s) => {
  const e = fullEl(s, 'nebula-' + n);
  await new Promise((r) => { e.addEventListener('nebula-ready', r, { once: true }); setTimeout(r, 12000); });
  return {};
} }));

const APPS = [
  { id: 'app-world', title: 'World', src: '/' },
  { id: 'app-account', title: 'World: account', src: '/world/account.html' },
  { id: 'app-os', title: 'World: OS', src: '/world/os.html' },
  { id: 'app-pocket', title: 'Pocket companion', src: '/apps/pocket/index.html?nebula=local&aether=local' },
].map((s) => ({ group: 'Apps', ...s }));

export const SPECIMENS = [...SCREENS, ...AETHER, ...NEBULA, ...HIGH, ...APPS];
export const byId = (id) => SPECIMENS.find((s) => s.id === id);
