// Tiny DOM helpers. All text that comes from data goes through esc() before it reaches innerHTML.
export const $ = (s, root = document) => root.querySelector(s);
export const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ESC[c]);
/** Tagged template that escapes every value unless it is wrapped in raw(). */
export const raw = s => ({ __raw: String(s ?? '') });
export function html(strings, ...vals) {
  let out = strings[0];
  vals.forEach((v, i) => {
    const one = x => x == null || x === false ? '' : x.__raw != null ? x.__raw : esc(x);
    out += (Array.isArray(v) ? v.map(one).join('') : one(v)) + strings[i + 1];
  });
  return raw(out);
}
export const join = parts => raw(parts.map(p => p?.__raw ?? esc(p)).join(''));
export const str = x => x?.__raw ?? String(x ?? '');
