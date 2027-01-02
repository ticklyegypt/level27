// Hand-drawn SVG charts. Every chart has a text label for screen readers, shows gaps for missing days
// instead of zeros, and starts bars at zero so nothing looks bigger than it is.
import { esc } from './dom.js';
import { fmt } from '../core/format.js';
const W = 600;
export function bars(vals, labels, o = {}) {
  const H = o.h || 140, P = { t: 14, r: 8, b: 22, l: 8 }, n = vals.length, mx = Math.max(1, o.goal || 0, ...vals.filter(v => v != null)), iw = W - P.l - P.r, ih = H - P.t - P.b, bw = iw / n, every = Math.ceil(n / (o.maxLabels || 8));
  const y = v => P.t + ih - (v / mx) * ih;
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.label || 'Bar chart')}">`;
  s += `<line class="axis" x1="${P.l}" x2="${W - P.r}" y1="${P.t + ih}" y2="${P.t + ih}"/>`;
  if (o.goal) s += `<line class="goal" x1="${P.l}" x2="${W - P.r}" y1="${y(o.goal)}" y2="${y(o.goal)}"/><text x="${W - P.r}" y="${y(o.goal) - 4}" text-anchor="end">${esc(o.goalLabel || 'Goal ' + fmt(o.goal))}</text>`;
  vals.forEach((v, i) => { const x = P.l + i * bw + bw * 0.18, w = bw * 0.64;
    if (v == null) s += `<rect x="${x}" y="${P.t + ih - 2}" width="${w}" height="2" rx="1" fill="var(--line)"><title>${esc(labels[i])}: no entry</title></rect>`;
    else { const c = o.colorOf ? o.colorOf(v, i) : (o.color || 'var(--blue)'); s += `<rect x="${x}" y="${y(v)}" width="${w}" height="${Math.max(2, P.t + ih - y(v))}" rx="${Math.min(6, w / 3)}" fill="${c}"><title>${esc(labels[i])}: ${esc(o.fmt ? o.fmt(v) : fmt(v))}</title></rect>`; }
    if (i % every === 0 || i === n - 1) s += `<text x="${P.l + i * bw + bw / 2}" y="${H - 6}" text-anchor="middle">${esc(labels[i])}</text>`; });
  return s + '</svg>';
}
export function line(series, labels, o = {}) {
  const H = o.h || 160, P = { t: 16, r: 30, b: 22, l: 8 }, all = series.flatMap(s => s.vals).filter(v => v != null);
  const lo = o.zero ? 0 : Math.min(...all), hi = Math.max(...all), span = hi - lo || 1, n = labels.length, iw = W - P.l - P.r, ih = H - P.t - P.b, every = Math.ceil(n / (o.maxLabels || 8));
  const X = i => P.l + (n > 1 ? i / (n - 1) : .5) * iw, Y = v => P.t + ih - ((v - lo) / span) * ih;
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.label || 'Line chart')}"><line class="axis" x1="${P.l}" x2="${W - P.r}" y1="${P.t + ih}" y2="${P.t + ih}"/>`;
  if (o.goal != null) s += `<line class="goal" x1="${P.l}" x2="${W - P.r}" y1="${Y(o.goal)}" y2="${Y(o.goal)}"/>`;
  for (const sr of series) { const pts = sr.vals.map((v, i) => v == null ? null : [X(i), Y(v), v]); let d = '', pen = false; pts.forEach(p => { if (!p) { pen = false; return; } d += (pen ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1) + ' '; pen = true; });
    if (o.area && sr === series[0]) { const f = pts.filter(Boolean); if (f.length > 1) s += `<path d="M${f[0][0]} ${P.t + ih} ${f.map(p => 'L' + p[0] + ' ' + p[1]).join(' ')} L${f.at(-1)[0]} ${P.t + ih}Z" fill="${sr.color}" opacity=".12"/>`; }
    s += `<path d="${d}" fill="none" stroke="${sr.color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;
    const last = pts.filter(Boolean).at(-1); if (last) s += `<circle cx="${last[0]}" cy="${last[1]}" r="4" fill="${sr.color}"/><text x="${last[0] > W / 2 ? last[0] - 6 : last[0] + 6}" y="${last[0] > W / 2 ? last[1] - 8 : last[1] + 4}" text-anchor="${last[0] > W / 2 ? 'end' : 'start'}" style="fill:${sr.color};font-weight:700">${esc(o.fmt ? o.fmt(last[2]) : fmt(last[2]))}</text>`; }
  labels.forEach((l, i) => { if (i % every === 0 || i === n - 1) s += `<text x="${X(i)}" y="${H - 6}" text-anchor="middle">${esc(l)}</text>`; });
  return s + '</svg>';
}
/** Grouped bars: two series side by side (like money in and money out), each starting at zero. */
export function groupedBars(groups, o = {}) {
  const H = o.h || 160, P = { t: 14, r: 8, b: 22, l: 8 }, n = groups.length, mx = Math.max(1, ...groups.flatMap(g => g.vals)), iw = W - P.l - P.r, ih = H - P.t - P.b, gw = iw / n;
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.label || 'Chart')}"><line class="axis" x1="${P.l}" x2="${W - P.r}" y1="${P.t + ih}" y2="${P.t + ih}"/>`;
  groups.forEach((g, i) => { const k = g.vals.length, bw = gw * 0.7 / k; g.vals.forEach((v, j) => { const x = P.l + i * gw + gw * 0.15 + j * bw, h = (v / mx) * ih; s += `<rect x="${x}" y="${P.t + ih - h}" width="${bw - 3}" height="${Math.max(2, h)}" rx="5" fill="${o.colors[j]}"><title>${esc(g.label)}, ${esc(o.names[j])}: ${fmt(v)}</title></rect>`; }); s += `<text x="${P.l + i * gw + gw / 2}" y="${H - 6}" text-anchor="middle">${esc(g.label)}</text>`; });
  return s + '</svg>';
}
export function ring(p, size = 120, o = {}) {
  const r = size / 2 - (o.w || 10) / 2 - 1, C = 2 * Math.PI * r, v = Math.max(0, Math.min(1, p));
  return `<div class="ring" style="width:${size}px;height:${size}px" role="img" aria-label="${esc(o.label || Math.round(v * 100) + '%')}"><svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${o.track || 'var(--soft)'}" stroke-width="${o.w || 10}"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${o.color || 'var(--blue)'}" stroke-width="${o.w || 10}" stroke-linecap="round" stroke-dasharray="${(C * v).toFixed(1)} ${C.toFixed(1)}"/></svg><div class="c">${o.center || ''}</div></div>`;
}
/** Horizontal share bars for categories: each row's bar is its share of the largest. */
export function shares(rows, o = {}) { const mx = Math.max(1, ...rows.map(r => r.v)), tot = rows.reduce((a, r) => a + r.v, 0) || 1;
  return rows.map(r => `<div style="margin:10px 0"><div class="row nowrap sm"><span class="dot" style="background:${r.color}"></span><span class="grow">${esc(r.label)}</span><b class="num" style="font-size:14px">${fmt(r.v)}${o.unit ? ' ' + esc(o.unit) : ''}</b><span class="mute xs" style="min-width:36px;text-align:end">${Math.round(r.v / tot * 100)}%</span></div><div class="bar thin" style="margin-top:6px"><i style="width:${(r.v / mx * 100).toFixed(1)}%;background:${r.color}"></i></div></div>`).join(''); }
