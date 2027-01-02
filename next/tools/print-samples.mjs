// Builds sample Command Book pages from made-up records, as standalone HTML files, for PDF samples and review.
// Use: node next/tools/print-samples.mjs <out-dir> [today]
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { seed } from '../js/demo/seed.js';
import * as W from '../js/calc/wallets.js';
import { dailyBook, weeklyBook, monthlyReport, rangeReport, customBook, DAILY, WEEKLY, REPORT } from '../js/print/render.js';
import { qrSvg } from '../js/print/qr.js';
import { addDays, monthKey, prevMonth } from '../js/core/time.js';

const main = import.meta.url === `file://${process.argv[1]}`;
const out = process.argv[2] || './print-samples', today = main && process.argv[3] || '2027-01-02';
const lib = createRequire(import.meta.url)('../vendor/qrcode/qrcode.js');
const css = readFileSync(new URL('../css/print.css', import.meta.url), 'utf8');
const at = (d, t) => Date.parse(`${d}T${t}:00+02:00`);

// The demo's made-up player, plus made-up wallets and a few entries, so the money pages have something to show.
export function sampleState(T = today) {
  const S = seed();
  const start = addDays(T, -20);
  W.setupWallets(S, { instapay: 4200, 'cash-home': 1500, 'cash-me': 600 }, at(start, '08:00'));
  let k = 0; const id = p => `${p}-${++k}`;
  for (let i = 19; i >= 0; i--) {
    const d = addDays(T, -i);
    W.addSpend(S, { id: id('s'), a: 40 + (i * 7) % 60, n: ['Coffee', 'Lunch', 'Taxi', 'Groceries'][i % 4], c: ['food', 'food', 'transport', 'food'][i % 4], w: i % 3 ? 'cash-me' : 'instapay', at: at(d, '13:00') });
    if (i % 5 === 0) W.addTransfer(S, { id: id('m'), from: 'cash-home', to: 'cash-me', a: 300, at: at(d, '09:00') });
    if (i === 10) W.addIncome(S, { id: id('i'), a: 1500, n: 'Made-up freelance job', kind: 'income', w: 'instapay', at: at(d, '12:00') });
    // Made-up wallet counts: two a little short (left unexplained), and today's matching exactly (reconciled).
    if (i % 6 === 0) { const cur = W.walletState(S, 'cash-me', W.ledger(S)).current; W.addCheck(S, { id: id('c'), w: 'cash-me', v: i === 0 ? cur : Math.max(0, cur - 20), at: at(d, '21:00') }); }
  }
  // A made-up month of tasks before this one, so the report has something to count.
  const areas = ['career', 'mind', 'body', 'money', 'faith'], prev = addDays(T, -T.slice(8) + 0);
  for (let i = 0; i < 48; i++) {
    const d = addDays(T, -(T.slice(8) - 1) - 31 + (i % 31)), done = i % 4 !== 3, moved = i % 7 === 0;
    S.tasks['past' + i] = { title: `Made-up past task ${i + 1}`, space: i % 3 ? 'personal' : 'work', area: areas[i % 5], date: moved ? addDays(d, 2) : d, first: d, created: 0, main: i % 9 === 0, done, doneDate: done ? (moved ? addDays(d, 2) : d) : undefined, priority: i % 5 ? 'normal' : 'high', status: done ? 'done' : 'open', project: i % 6 === 0 ? 'p1' : undefined };
  }
  for (let i = 0; i < 26; i++) S.tasks['big' + i] = { title: `Made-up task number ${i + 1}`, space: i % 2 ? 'work' : 'personal', area: 'mind', date: addDays(T, 1), first: addDays(T, 1), created: 0, main: false, done: false, priority: i % 3 ? 'medium' : 'high', status: 'open' };
  return S;
}
if (main) {
mkdirSync(out, { recursive: true });
const page = (title, html) => `<!doctype html><html><head><meta charset="utf-8"><title>Level 27 Command Book · ${title}</title><style>body{margin:0;background:#fff}${css}</style></head><body>${html}</body></html>`;
const S = sampleState(), o = { printedAt: today, qr: true, qrSvg: t => qrSvg(t, lib), base: 'https://level27.ticklyegypt.com/next/live.html' };
const all = xs => xs.map(x => x[0]), lm = prevMonth(monthKey(today));
const files = {
  'day-today-standard': dailyBook(S, today, today, o),
  'day-today-every-section': dailyBook(S, today, today, { ...o, mode: 'comprehensive', sections: all(DAILY) }),
  'day-today-compact': dailyBook(S, today, today, { ...o, mode: 'compact' }),
  'day-tomorrow': dailyBook(S, addDays(today, 1), today, { ...o, sections: [...all(DAILY).filter(k => k !== 'schedule' && !k.startsWith('notes'))] }),
  'day-past': dailyBook(S, addDays(today, -3), today, o),
  'day-today-amounts-hidden': dailyBook(S, today, today, { ...o, hideAmounts: true, sections: all(DAILY) }),
  'week-plan': weeklyBook(S, addDays(today, 7), today, o),
  'week-current': weeklyBook(S, today, today, o),
  'week-review': weeklyBook(S, addDays(today, -7), today, { ...o, mode: 'comprehensive' }),
  'month-report-standard': monthlyReport(S, lm, today, o),
  'month-report-comprehensive': monthlyReport(S, lm, today, { ...o, mode: 'comprehensive' }),
  'month-report-compact': monthlyReport(S, lm, today, { ...o, mode: 'compact' }),
  'month-report-amounts-hidden': monthlyReport(S, lm, today, { ...o, mode: 'comprehensive', hideAmounts: true }),
  'range-report-dec20-jan2': rangeReport(S, addDays(today, -13), today, today, o),
  'custom-booklet-3-days-and-week': customBook(S, [0, 1, 2].map(i => ({ kind: 'day', date: addDays(today, i) })).concat([{ kind: 'week', date: today }]), today, o),
};
for (const [k, b] of Object.entries(files)) writeFileSync(`${out}/${k}.html`, page(k, b.html));
console.log(Object.entries(files).map(([k, b]) => `${k}: ${b.pages.length} pages`).join('\n'));
}
