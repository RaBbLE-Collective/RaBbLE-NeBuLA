/**
 * gallery/trial.js: "polarity", a colour idea on trial (Mark, S358). Lives only in the gallery.
 * Cyan is good and stable. Magenta is unstable. Deep red is broken. Green is not a UI signal. Delete or move to Aether once ruled.
 */
export const REDS = ['#ff0000', '#f00000', '#d60000', '#c00000'];
export const polarityCSS = (red) => `
:root:root { --rabble-accent: var(--rabble-cyan); --rabble-red: ${red}; }
:focus-visible, .rabble-btn:focus-visible, .rabble-tab:focus-visible, .rabble-radio:focus-visible { outline-color: var(--rabble-cyan) !important; }
a:hover { color: var(--rabble-text); }
.rabble-status-pill, .pill { --rabble-chip: var(--rabble-cyan); }
.pill .dot { background: var(--rabble-cyan); }
.rabble-status-dot.violet { background: var(--rabble-muted); }
.rabble-log-tag.ok { color: var(--rabble-cyan); }
.rabble-log-tag.warn { color: var(--rabble-magenta); }
.rabble-log-tag.err { color: var(--rabble-text); background: var(--rabble-red); }   /* a deep red is too dark for small words */
.sb-uptime .sb-val { color: var(--rabble-text); }
.rabble-input.typing { border-bottom-color: var(--rabble-cyan); }
`;
