// Number and text formatting shared by every screen.
export const fmt = n => Math.round(+n || 0).toLocaleString('en-US');
export const egp = n => `${fmt(n)} EGP`;
export const pct = x => `${Math.round((+x || 0) * 100)}%`;
export const plural = (n, one, many = one + 's') => `${fmt(n)} ${n === 1 ? one : many}`;
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const sum = a => a.reduce((s, x) => s + (+x || 0), 0);
export const avg = a => { const v = a.filter(x => x != null && !Number.isNaN(+x)); return v.length ? sum(v) / v.length : null; };
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
