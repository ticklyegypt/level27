// Level 27 Command Book: building blocks that know their own printed height (in mm), and the packer that puts them
// on A4 pages. Sections are packed one after another, so a page is never left nearly empty; a section that is too
// tall for one page is split between rows, and pages meant for handwriting are whole pages on purpose.
// In the app the Print Center measures each block in the browser first, so the packing follows the real layout;
// the estimates here are used for the PDF samples and the tests. No DOM here.
import { esc } from '../ui/dom.js';

export const MM = { line: 6.4, row: 7.3, head: 6.6, h3: 5.8, gap: 3, note: 4.2, kv: 4.7, li: 4.9, charW: 1.55, width: 178 };
export const PAGE = { body: 252, qrBody: 240 };

/** A piece of a page: its HTML and its height in mm. */
export const el = (html, h) => ({ html, h });
const join = xs => xs.filter(Boolean);
export const cat = (...xs) => { const ys = join(xs.flat()); return el(ys.map(x => x.html).join(''), ys.reduce((a, x) => a + x.h, 0)); };
/** Lines of text at the note size, wrapped to the page width (or a column). */
export const textH = (s, width = MM.width, lh = MM.note) => Math.max(1, Math.ceil(String(s).replace(/<[^>]+>/g, '').length * MM.charW / width)) * lh;
export const note = (s, w) => el(`<p class="cb-note">${s}</p>`, textH(s, w) + 1);
export const none = (s, w) => el(`<p class="cb-none">${esc(s)}</p>`, textH(s, w) + 1);
export const para = (s, w) => el(`<p class="cb-p">${s}</p>`, textH(s, w, 4.9) + 1.5);
export const blank = n => el(Array.from({ length: Math.max(0, n) }, () => '<div class="cb-line blank">&nbsp;</div>').join(''), Math.max(0, n) * MM.line);
export const line = (html, big = false) => el(`<div class="cb-line${big ? ' big' : ''}">${html}</div>`, big ? 9 : MM.line);
export const lines = xs => cat(xs.map(x => line(x)));
export const kv = rows => { const r = join(rows); return el(`<dl class="cb-kv">${r.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('')}</dl>`, r.length * MM.kv + 3); };
export const ul = (items, cls = '') => el(items.length ? `<ul class="cb-ul ${cls}">${items.map(x => `<li>${x}</li>`).join('')}</ul>` : '', cls.includes('cols2') ? Math.ceil(items.length / 2) * MM.li : items.length * MM.li);
/** A table's height: each row as tall as its tallest cell (line breaks and wrapping counted), at least one row. */
const cellLines = (c, w) => String(c).split(/<br\s*\/?>/).reduce((n, part) => n + Math.max(1, Math.ceil(part.replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, 'x').length * 1.45 / w)), 0);
export const rowH = (r, n) => Math.max(MM.row, Math.max(...r.map(c => cellLines(c, MM.width / Math.max(1, n)))) * 4.1 + 3.2);
export const table = (head, rows, cls = '') => {
  const html = rs => `<table class="cb-t ${cls}"><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rs.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const hs = rows.map(r => rowH(r, head.length)), keep = rows.map(r => /^<b>/.test(String(r[0])) && r.slice(1).every(c => c === '')); // a group heading stays with its first row
  return { html: html(rows), h: MM.head + hs.reduce((a, b) => a + b, 0) + 1, split: { rows, hs, keep, part: (rs) => html(rs), over: () => MM.head + 1 } };
};
export const sect = (title, ...body) => {
  const parts = join(body.flat()), b = cat(parts), out = el(`<section class="cb-sec"><h3>${esc(title)}</h3>${b.html}</section>`, MM.h3 + MM.gap + b.h);
  const ti = parts.findIndex(x => x.split);
  if (ti >= 0 && parts.filter(x => x.split).length === 1) { // the section's table can continue on the next page
    const pre = cat(parts.slice(0, ti)), post = cat(parts.slice(ti + 1)), t = parts[ti].split;
    out.split = { rows: t.rows, hs: t.hs, keep: t.keep,
      part: (rs, pos) => `<section class="cb-sec"><h3>${esc(title)}${pos.first ? '' : ' (continued)'}</h3>${pos.first ? pre.html : ''}${t.part(rs, pos)}${pos.last ? post.html : ''}</section>`,
      over: pos => MM.h3 + MM.gap + (pos.first ? pre.h : 0) + t.over(pos) + (pos.last ? post.h : 0) };
  }
  return out;
};
export const cols = (a, b) => el(`<div class="cb-cols">${a.html}${b.html}</div>`, Math.max(a.h, b.h));
export const raw = (html, h) => el(html, h);

/**
 * A section of a book: a title for the page header and its blocks. Blocks of one section stay together where they
 * fit. `own` makes a whole page of its own (handwriting pages); `rows` lets a long table continue on the next page
 * with its header repeated.
 */
export const section = (key, title, blocks, opt = {}) => ({ key, title, blocks: join([].concat(blocks)), ...opt });

/** A long table as one block; the packer continues it on later pages with its header and a "continued" line. */
export function tableBlocks(head, rows, cls = '', { title } = {}) {
  if (!rows.length) return [];
  const t = table(head, rows, cls), sp = t.split;
  t.split = { ...sp, part: (rs, pos) => (pos.first || !title ? '' : `<p class="cb-cont">${esc(title)} (continued)</p>`) + sp.part(rs, pos), over: pos => sp.over(pos) + (pos.first || !title ? 0 : 5) };
  return [t];
}

/**
 * Packs sections onto pages. Each page has `PAGE.body` mm of room (less on the first page when it carries a QR code).
 * `measure(html)` can replace the estimates with real heights. A block taller than a page is split by the caller
 * (tableBlocks); here it is given a page of its own so nothing is ever placed over it.
 */
export function pack(sections, { qr = false, measure = null, pad = null, scale = 1 } = {}) {
  const pages = [], room = i => (i === 0 && qr ? PAGE.qrBody : PAGE.body);
  let cur = null;
  const open = (chapter = false) => { cur = { parts: [], used: 0, titles: [], keys: [], own: false, chapter }; pages.push(cur); };
  const H = b => (measure ? measure(b.html) ?? b.h * scale : b.h * scale);
  for (const s of sections) {
    if (s.own) { open(true); cur.own = true; cur.titles.push(s.title); cur.keys.push(s.key); cur.parts.push(s.blocks.map(b => b.html).join('')); cur.used = room(pages.length - 1); cur = null; continue; }
    const total = s.blocks.reduce((a, b) => a + H(b), 0);
    // Start a section on a fresh page when it would fit there whole but not in what is left here, unless that leaves
    // the current page mostly empty (then it is split between blocks instead).
    if (cur && s.newPage && cur.used > room(pages.length - 1) * 0.6) open(true);
    if (!cur || (cur.used + total > room(pages.length - 1) && total <= room(pages.length) && cur.used > room(pages.length - 1) * 0.65)) open();
    for (let b of s.blocks) {
      let h = H(b);
      if (b.split && b.h > 0 && Math.abs(h - b.h) > 0.5) { const r = h / b.h, sp0 = b.split, over0 = sp0.over; b = { ...b, split: { ...sp0, hs: sp0.hs.map(x => x * r), over: pos => over0(pos) * r } }; } // keep the old split: the new one must not call itself
      // A table that doesn't fit in what is left continues on the next page, its header repeated.
      let first = true;
      while (b.split && cur.used + h > room(pages.length - 1) && b.split.rows.length > 1) {
        const sp = b.split, mid = { first, last: false }, left = room(pages.length - 1) - cur.used - sp.over(mid); let k = 0, acc = 0;
        while (k < sp.rows.length - 1 && acc + sp.hs[k] <= left) acc += sp.hs[k++];
        while (k > 0 && sp.keep?.[k - 1]) acc -= sp.hs[--k]; // never end a page on a group heading
        const leftShare = left / room(pages.length - 1);
        if (k >= 3 && leftShare > 0.18) { if (!cur.keys.includes(s.key)) { cur.keys.push(s.key); cur.titles.push(s.title); } cur.parts.push(sp.part(sp.rows.slice(0, k), mid)); cur.used += sp.over(mid) + acc; first = false; }
        else if (cur.used === 0) break;
        open();
        const rest = { ...sp, rows: sp.rows.slice(k), hs: sp.hs.slice(k), keep: sp.keep?.slice(k) }, pos = { first, last: true };
        b = { html: rest.part(rest.rows, pos), h: rest.over(pos) + rest.hs.reduce((a, x) => a + x, 0), split: rest }; h = b.h;
      }
      if (cur.used + h > room(pages.length - 1) && cur.used > 0) open();
      if (!cur.keys.includes(s.key)) { cur.keys.push(s.key); cur.titles.push(s.title); }
      cur.parts.push(b.html); cur.used += h;
    }
  }
  // A page left short (the last one, or one before a new chapter or a handwriting page) gets lines to write on,
  // marked as notes, when the book asks for it, so no page is left mostly empty by accident.
  if (pad) pages.forEach((p, i) => {
    const next = pages[i + 1];
    if (p.own || !(i === pages.length - 1 || next.own || next.chapter) || p.used > room(i) * 0.75) return;
    const left = room(i) - p.used - 8, n = Math.floor((left - MM.h3 - MM.gap) / MM.line);
    if (n >= 4) { p.parts.push(sect(pad, blank(n)).html); p.used += MM.h3 + MM.gap + n * MM.line; p.padded = true; }
  });
  return pages.map((p, i) => ({ key: p.keys[0], keys: p.keys, title: p.titles.length > 2 ? `${p.titles[0]}, ${p.titles[1]} and more` : p.titles.join(' · '), body: p.parts.join(''), fill: Math.min(1, p.used / room(i)), own: p.own, padded: !!p.padded }));
}

/** The page frame: a header, the body, and a footer with the page number; the QR code only on the first page. */
export function frame(pages, { book, subtitle, qr }) {
  const N = pages.length;
  return `<div class="cb-book">${pages.map((p, i) => `<section class="cb-page${p.own ? ' own' : ''}" data-page="${esc(p.key || '')}">
    <header class="cb-head"><span class="cb-brand">LEVEL 27 · COMMAND BOOK</span><span class="cb-ptitle">${esc(book)} · ${esc(p.title)}</span></header>
    <div class="cb-body">${p.body}</div>
    <footer class="cb-foot"><span>${esc(subtitle)}</span>${i === 0 && qr ? `<span class="cb-qr">${qr}</span>` : ''}<span>Page ${i + 1} of ${N}</span></footer></section>`).join('')}</div>`;
}
