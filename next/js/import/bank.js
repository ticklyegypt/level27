// Bank statement import. A statement comes in as a spreadsheet file (CSV) that the person downloads from their bank and picks.
// Nothing here talks to a bank. Every row is checked and shown before anything is saved, and duplicates are left unticked:
// a row already imported, a row that appears twice in the file, or a row that looks like spending typed in by hand.
import { CATS } from '../calc/money.js';
import { addDays } from '../core/time.js';

const norm = h => String(h || '').toLowerCase().replace(/[\u064B-\u065F]/g, '').replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ').trim();
const COLS = {
  date: ['date', 'transaction date', 'posting date', 'value date', 'booking date', 'trans date', 'التاريخ', 'تاريخ العملية', 'تاريخ الحركة'],
  desc: ['description', 'details', 'narrative', 'transaction details', 'merchant', 'reference', 'particulars', 'البيان', 'الوصف', 'التفاصيل'],
  amount: ['amount', 'transaction amount', 'amount egp', 'المبلغ'],
  debit: ['debit', 'withdrawal', 'withdrawals', 'money out', 'paid out', 'مدين', 'سحب'],
  credit: ['credit', 'deposit', 'deposits', 'money in', 'paid in', 'دائن', 'إيداع', 'ايداع'],
};
function cells(line, sep) { const out = []; let cur = '', q = false; for (let i = 0; i < line.length; i++) { const c = line[i]; if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; } else if (c === '"') q = true; else if (c === sep) { out.push(cur.trim()); cur = ''; } else cur += c; } out.push(cur.trim()); return out; }
/** A money value: "1,250.50", "-300", "(300)", "300 EGP", "EGP 300-". Empty stays null, anything else unreadable is NaN. */
export function amount(v) {
  let t = String(v ?? '').trim(); if (!t) return null;
  const neg = /^\(.*\)$/.test(t) || /-\s*$/.test(t) || /^-/.test(t.replace(/^[^\d(-]+/, ''));
  t = t.replace(/[^\d.,]/g, ''); if (!t) return NaN;
  if (/,\d{1,2}$/.test(t) && !/\./.test(t)) t = t.replace(/\./g, '').replace(',', '.'); else t = t.replace(/,/g, '');
  const n = +t; return Number.isFinite(n) ? (neg ? -n : n) : NaN;
}
/** A date in the file. Year first is always clear. With the year last, order says whether the day or the month comes first. */
export function date(v, order = 'dmy') {
  const s = String(v || '').trim(); let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s), y, mo, d;
  if (m) [y, mo, d] = [m[1], m[2], m[3]];
  else { m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/.exec(s); if (!m) return null; y = m[3].length === 2 ? '20' + m[3] : m[3]; [d, mo] = order === 'mdy' ? [m[2], m[1]] : [m[1], m[2]]; }
  const iso = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`; const t = Date.parse(iso + 'T00:00:00Z');
  return Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== iso ? null : iso;
}
/** Does the file use dates like 03/04/2026, where the day and the month could be either way round? */
export function ambiguousDates(text) { return /(^|[,;"\s])(0?[1-9]|1[0-2])[-/.](0?[1-9]|1[0-2])[-/.]\d{2,4}/m.test(String(text || '')); }

/** Read a statement: one row per transaction, money out as a positive spend and money in as income. */
export function parseStatement(text, order = 'dmy') {
  const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim());
  // Some banks put a few lines of account details above the table: find the first line that names a date column.
  const sepOf = l => (l.match(/;/g) || []).length > (l.match(/,/g) || []).length ? ';' : (l.includes('\t') ? '\t' : ',');
  const hi = lines.findIndex(l => cells(l, sepOf(l)).map(norm).some(h => COLS.date.includes(h)));
  if (hi < 0) return { ok: false, why: 'No date column. The statement needs a column called Date.' };
  const sep = sepOf(lines[hi]), head = cells(lines[hi], sep).map(norm), at = k => head.findIndex(h => COLS[k].includes(h));
  const ix = Object.fromEntries(Object.keys(COLS).map(k => [k, at(k)]));
  if (ix.amount < 0 && ix.debit < 0 && ix.credit < 0) return { ok: false, why: 'No amount column. It needs Amount, or Debit and Credit.' };
  const rows = [], skipped = [];
  lines.slice(hi + 1).forEach((l, i) => { const c = cells(l, sep), line = hi + i + 2, d = date(c[ix.date], order);
    if (!d) { skipped.push({ line, why: 'No readable date' }); return; }
    let a; if (ix.amount >= 0 && c[ix.amount] !== '' && c[ix.amount] != null) a = amount(c[ix.amount]); else { const db = ix.debit >= 0 ? amount(c[ix.debit]) : null, cr = ix.credit >= 0 ? amount(c[ix.credit]) : null; a = db ? -Math.abs(db) : cr ? Math.abs(cr) : (db === 0 || cr === 0 ? 0 : null); }
    if (a == null || Number.isNaN(a)) { skipped.push({ line, why: 'No readable amount' }); return; }
    if (a === 0) return;
    if (Math.abs(a) > 10000000) { skipped.push({ line, why: 'Amount too large' }); return; }
    const desc = (ix.desc >= 0 ? c[ix.desc] : '') || 'Bank transaction';
    rows.push({ line, date: d, desc: desc.slice(0, 80), a: Math.round(Math.abs(a) * 100) / 100, dir: a < 0 ? 'out' : 'in' }); });
  // A file with money out as plain positive numbers and no debit/credit columns can't tell in from out.
  const allIn = rows.length && ix.amount >= 0 && ix.debit < 0 && rows.every(r => r.dir === 'in');
  return { ok: true, rows, skipped, allIn };
}

const RULES = [
  ['transport', /uber|careem|indrive|didi|swvl|metro|taxi|fuel|petrol|benzin|total ?energies|wataniya|mobil|gas station|parking|بنزين|مترو|اوبر|كريم/],
  ['food', /talabat|elmenus|breadfast|rabbit|instashop|carrefour|spinneys|seoudi|gourmet|metro market|kazyon|hyper|market|restaurant|cafe|coffee|starbucks|cilantro|mcdonald|kfc|pizza|bakery|مطعم|كافيه|سوبر ماركت|طلبات/],
  ['bills', /vodafone|orange|etisalat|\bwe\b|telecom|electric|electricity|water|gas bill|internet|fawry|subscription|netflix|spotify|shahid|anghami|icloud|google|insurance|rent|كهرباء|مياه|فوري|فودافون|اورنج|اتصالات|ايجار/],
  ['shopping', /amazon|noon|jumia|zara|h ?& ?m|lc waikiki|defacto|ikea|pharmacy|صيدلية|نون|امازون|جوميا/],
  ['fun', /cinema|vox|ticket|steam|playstation|xbox|gym|club|tazkarti|سينما|نادي/],
];
/** A first guess at the category from the description. It's only a suggestion: each row can be changed before importing. */
export const guessCat = desc => (RULES.find(([, re]) => re.test(String(desc || '').toLowerCase())) || ['other'])[0];
export const keyOf = r => `bank:${r.date}|${r.dir}|${r.a}|${norm(r.desc)}`;

/** Sort every row into new, already imported, twice in this file, or maybe already typed in by hand. Only new money out is ticked at first. */
export function planStatement(S, rows) {
  const seen = new Set(), known = new Set(), byDay = new Map();
  for (const d of Object.values(S.days || {})) for (const x of [...(d.spends || []), ...(d.incomes || [])]) { if (x.src) known.add(x.src); if (!x.src) (byDay.get(d.date) || byDay.set(d.date, []).get(d.date)).push({ a: x.a, kind: (d.incomes || []).includes(x) ? 'in' : 'out' }); }
  return rows.map(r => { const key = keyOf(r), c = guessCat(r.desc);
    let kind = 'new';
    if (known.has(key)) kind = 'imported';
    else if (seen.has(key)) kind = 'twice';
    else if ([r.date, addDays(r.date, -1), addDays(r.date, 1)].some(x => (byDay.get(x) || []).some(y => y.kind === r.dir && Math.round(y.a) === Math.round(r.a)))) kind = 'maybe';
    seen.add(key);
    return { ...r, key, c, kind, pick: kind === 'new' && r.dir === 'out' }; });
}
export const KIND = { new: 'New', imported: 'Already imported', twice: 'Twice in this file', maybe: 'Maybe typed in already' };
export const catName = k => (CATS.find(c => c[0] === k) || CATS[5])[1];
