/**
 * catalog-parser.js: Studio's palette, read from the gallery's one specimen list (gallery/specimens.js).
 * Returns { sections: [{ id, label, entries: [{ sectionId, name, kind, html, previewHtml }] }] }.
 *   kind 'markup'   one Aether component, straight from a specimen cell
 *   kind 'element'  a live NeBuLA custom element
 */
import { SPECIMENS } from '../gallery/specimens.js';

const isElement = (code) => /^<(rabble|nebula)-[a-z-]+/.test(code || '');

function markupEntries(spec) {
  const doc = new DOMParser().parseFromString(spec.html, 'text/html');
  const entries = [];
  for (const cell of doc.querySelectorAll('.g-cell')) {
    const label = cell.querySelector('.g-lab, .rabble-field-label')?.textContent.trim() || spec.title;
    const parts = [...cell.children].filter((c) => !c.matches('.g-lab'));
    for (const el of parts.flatMap((c) => (c.matches('.g-inline, .g-box') ? [...c.children] : [c]))) {
      if (el.matches('.rabble-field-label') || /(^|\s)g-/.test(el.className)) continue;
      const own = [...el.classList].filter((c) => /^(rabble|is)-/.test(c)).join('.');
      entries.push({ sectionId: spec.id, name: own ? '.' + own : label, kind: 'markup', html: el.outerHTML, previewHtml: el.outerHTML });
    }
  }
  return entries;
}

export async function parseCatalog() {
  const sections = SPECIMENS.filter((s) => s.html).map((s) => ({ id: s.id, label: s.title, entries: markupEntries(s) }));
  const live = SPECIMENS.filter((s) => isElement(s.code));
  sections.push({ id: 'nebula', label: 'NeBuLA', entries: live.map((s) => ({ sectionId: 'nebula', name: s.title, kind: 'element', html: s.code, previewHtml: '' })) });
  return { sections: sections.filter((s) => s.entries.length) };
}
export const refreshCatalog = parseCatalog;
