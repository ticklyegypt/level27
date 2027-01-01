// Read a text PDF statement into table rows, on the device. It uses pdf.js (Mozilla, Apache 2.0), loaded only when
// you pick a PDF. Words are grouped into lines by height on the page, then into the columns set by the header line
// (Date, Details, Debit, Credit, Balance…), so an empty Debit or Credit cell stays empty instead of shifting.
// A scanned PDF (a picture of a page) has no text to read: you'll be told so. Nothing is uploaded.
const HEAD = /^(date|transaction date|posting date|value date|details|description|narrative|debit|credit|amount|balance|withdrawals?|deposits?|التاريخ|البيان|الوصف|مدين|دائن|المبلغ|الرصيد)$/i;

async function lib() {
  const m = await import('../../vendor/pdfjs/pdf.min.mjs');
  m.GlobalWorkerOptions.workerSrc = new URL('../../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  return m;
}
/** The words of every page as {page, x, y, w, s}, top of page first. */
export async function pdfWords(buf, pdfjs) {
  const L = pdfjs || await lib();
  const doc = await L.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, disableFontFace: true, useSystemFonts: false, stopAtErrors: false }).promise;
  if (doc.numPages > 60) throw new Error('This PDF has more than 60 pages. Split it by month, then import each part.');
  const words = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p), tc = await page.getTextContent();
    for (const it of tc.items) if (it.str && it.str.trim()) words.push({ page: p, x: it.transform[4], y: it.transform[5], w: it.width || 0, s: it.str.trim() });
  }
  await doc.destroy();
  if (!words.length) throw new Error('This PDF has no text to read (it may be a scan). Download a CSV or Excel statement instead.');
  return words;
}
/** Words grouped into lines (same page, height within 2.5 points), each line left to right. */
export function lines(words) {
  const sorted = [...words].sort((a, b) => a.page - b.page || b.y - a.y || a.x - b.x), out = [];
  for (const w of sorted) { const l = out.at(-1); if (l && l.page === w.page && Math.abs(l.y - w.y) <= 2.5) l.words.push(w); else out.push({ page: w.page, y: w.y, words: [w] }); }
  for (const l of out) l.words.sort((a, b) => a.x - b.x);
  return out;
}
/**
 * Table rows from the lines. The header line (the first with at least 3 header words) sets the columns; every later
 * word goes to the column its span overlaps most. Lines above the header are kept as one-cell rows, so the bank's
 * own lines stay visible. Returns {rows, header} where header is the row index of the column names.
 */
export function toGrid(ls) {
  const hi = ls.findIndex(l => l.words.filter(w => HEAD.test(w.s)).length >= 3);
  if (hi < 0) return { rows: ls.map(l => [l.words.map(w => w.s).join(' ')]), header: -1 };
  const hw = ls[hi].words, starts = hw.map(w => w.x), cols = hw.map((w, i) => [i === 0 ? -Infinity : (starts[i - 1] + hw[i - 1].w + w.x) / 2, i === hw.length - 1 ? Infinity : (w.x + w.w + starts[i + 1]) / 2]);
  const pick = w => { let best = 0, bo = -Infinity; cols.forEach(([a, b], i) => { const o = Math.min(b, w.x + w.w) - Math.max(a, w.x); if (o > bo) { bo = o; best = i; } }); return best; };
  const rows = ls.slice(0, hi).map(l => [l.words.map(w => w.s).join(' ')]);
  rows.push(hw.map(w => w.s));
  for (const l of ls.slice(hi + 1)) {
    if (l.words.filter(w => HEAD.test(w.s)).length >= 3) continue; // the header repeated on a later page
    const r = Array(hw.length).fill(''); for (const w of l.words) { const i = pick(w); r[i] = r[i] ? r[i] + ' ' + w.s : w.s; } rows.push(r);
  }
  return { rows, header: hi };
}
/** Everything in one step: PDF bytes to {rows, header}. */
export async function readPdf(buf, pdfjs) { return toGrid(lines(await pdfWords(buf, pdfjs))); }
