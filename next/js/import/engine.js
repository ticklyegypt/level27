// V4 Financial Import Engine. Works on what you paste (a table copied from Excel or a bank page) or a CSV file, with
// columns you choose yourself. It sorts rows into spending, income, refunds and transfers between your own accounts,
// checks the total against the statement's balances, shows everything before saving, and keeps each import as a
// batch you can undo. It reuses the V2 statement rules (duplicates, "already imported"), so a row is never counted twice.
// It never connects to a bank. Excel files (.xlsx) and PDF statements are not read here yet: see docs/v4/README.md.
import { cells, amount, date, planStatement, keyOf } from './bank.js';
import { sum } from '../core/format.js';

/** The rows of a pasted table or CSV, as arrays of cells. Tabs (from Excel), semicolons or commas. */
export function table(text) {
  const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim());
  if (!lines.length) return [];
  const l0 = lines[0], sep = l0.includes('\t') ? '\t' : (l0.match(/;/g) || []).length > (l0.match(/,/g) || []).length ? ';' : ',';
  return lines.map(l => cells(l, sep).map(c => String(c ?? '').trim()));
}
/** Rows read with your column choice: {header: row index, date, desc, amount | debit + credit, balance} (cell numbers). */
export function readRows(grid, map, order = 'dmy') {
  const out = [], skipped = [];
  if (!(map.date >= 0) || !(map.amount >= 0 || map.debit >= 0 || map.credit >= 0)) return { ok: false, why: 'Choose the date column and an amount column (or debit and credit).' };
  grid.slice((map.header ?? 0) + 1).forEach((c, i) => {
    const line = (map.header ?? 0) + i + 2, d = date(c[map.date], order);
    if (!d) { skipped.push({ line, why: 'No readable date' }); return; }
    let a; if (map.amount >= 0 && c[map.amount]) a = amount(c[map.amount]);
    else { const db = map.debit >= 0 ? amount(c[map.debit]) : null, cr = map.credit >= 0 ? amount(c[map.credit]) : null; a = db ? -Math.abs(db) : cr ? Math.abs(cr) : null; }
    if (a == null || Number.isNaN(a)) { skipped.push({ line, why: 'No readable amount' }); return; }
    if (!a) return;
    const bal = map.balance >= 0 ? amount(c[map.balance]) : null;
    out.push({ line, date: d, desc: String((map.desc >= 0 && c[map.desc]) || 'Bank transaction').slice(0, 80), a: Math.round(Math.abs(a) * 100) / 100, dir: a < 0 ? 'out' : 'in', balance: Number.isFinite(bal) ? bal : null });
  });
  return { ok: true, rows: out, skipped };
}
const REFUND = /refund|reversal|reversed|chargeback|cashback|returned|استرداد|مرتجع/i;
const TRANSFER = /own account|to savings|from savings|internal transfer|between accounts|transfer to my|transfer from my|تحويل (بين|لحسابي|من حسابي)/i;
const SALARY = /salary|payroll|راتب|مرتب/i;
/** What kind of money each row is. You can change any of them before importing. */
export function classify(r) {
  if (TRANSFER.test(r.desc)) return 'transfer';
  if (r.dir === 'in') return REFUND.test(r.desc) ? 'refund' : SALARY.test(r.desc) ? 'salary' : 'income';
  return 'expense';
}
/** The full preview: V2's duplicate checks plus the kind of money. Only new spending and new refunds are ticked at first. */
export function preview(S, rows) {
  return planStatement(S, rows).map(r => { const cls = classify(r); return { ...r, cls, pick: r.kind === 'new' && (cls === 'expense' || cls === 'refund') }; });
}
/** Does the statement add up? With the first and last balance, opening + money in − money out must equal closing. */
export function reconcile(rows) {
  const withBal = rows.filter(r => r.balance != null); if (withBal.length < 2) return { checked: false };
  const sorted = [...rows].sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.line - b.line), first = sorted.find(r => r.balance != null), last = [...sorted].reverse().find(r => r.balance != null);
  const opening = Math.round((first.balance - (first.dir === 'in' ? first.a : -first.a)) * 100) / 100;
  const net = sum(sorted.map(r => r.dir === 'in' ? r.a : -r.a)), expected = Math.round((opening + net) * 100) / 100;
  return { checked: true, opening, closing: last.balance, expected, ok: Math.abs(expected - last.balance) < 0.01, difference: Math.round((last.balance - expected) * 100) / 100 };
}
/**
 * Save the ticked rows as one batch. Spending becomes spends, refunds and income become money in (refunds marked as
 * refunds so they don't look like earnings), and transfers between your own accounts are never counted as income or
 * spending. Returns {batch, added}. A row imported before (same key) is never added again.
 */
export function importBatch(S, plan, picks, { id, at = Date.now(), source = 'paste' }) {
  const known = new Set(); for (const d of Object.values(S.days || {})) for (const x of [...(d.spends || []), ...(d.incomes || [])]) if (x.src) known.add(x.src);
  let added = 0; const skipped = [];
  for (const [i, r] of plan.entries()) {
    if (!picks.includes(i)) continue;
    if (known.has(r.key)) { skipped.push({ line: r.line, why: 'Already imported' }); continue; }
    if (r.cls === 'transfer') { skipped.push({ line: r.line, why: 'Transfer between your own accounts' }); continue; }
    known.add(r.key);
    const d = S.days[r.date] ||= { date: r.date, xp: {}, prayers: [], spends: [], habits: {}, water: 0 };
    const rec = { id: id + '-' + i, a: r.a, n: r.desc, src: r.key, batch: id, t: at + i };
    if (r.dir === 'out') (d.spends ||= []).push({ ...rec, c: r.c }); else (d.incomes ||= []).push({ ...rec, kind: r.cls === 'refund' ? 'refund' : 'income' });
    added++;
  }
  S.importBatches ||= {};
  S.importBatches[id] = { id, at, source, rows: plan.length, added, skipped: skipped.length, total_out: sum(plan.filter((r, i) => picks.includes(i) && r.dir === 'out' && r.cls !== 'transfer').map(r => r.a)), undone: null };
  return { batch: S.importBatches[id], added, skipped };
}
/** Undo a batch: removes exactly the rows it added. The batch stays in the history, marked as undone. */
export function undoBatch(S, id, at = Date.now()) {
  const b = S.importBatches?.[id]; if (!b || b.undone) return 0;
  let n = 0; for (const d of Object.values(S.days || {})) for (const k of ['spends', 'incomes']) if (d[k]) { const before = d[k].length; d[k] = d[k].filter(x => x.batch !== id); n += before - d[k].length; }
  b.undone = at; return n;
}
export { keyOf };
