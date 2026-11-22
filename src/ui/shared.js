let _uid = 0;

export function nextUid(prefix) {
  return `${prefix}${_uid++}`;
}

/** Add a stylesheet once per document. The ui components carry their own CSS: nothing else defines their classes. */
export function injectStyle(id, css) {
  if (typeof document === 'undefined' || document.getElementById(id)) return;
  const st = document.createElement('style');
  st.id = id;
  st.textContent = css;
  document.head.appendChild(st);
}
