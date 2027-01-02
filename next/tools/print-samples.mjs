// Builds sample Command Book pages from made-up records, as standalone HTML files, for PDF samples and review.
// Use: node next/tools/print-samples.mjs <out-dir> [today]
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { seed } from '../js/demo/seed.js';
import * as W from '../js/calc/wallets.js';
import { dailyBook, weeklyBook, monthlyReport, customBook } from '../js/print/render.js';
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
  W.setupWallets(S, { instapay: 4200, 'cash-home': 1500, 'cash-me': 300 }, at(start, '08:00'));
  let k = 0; const id = p => `${p}-${++k}`;
  for (let i = 19; i >= 0; i--) {
    const d = addDays(T, -i);
    W.addSpend(S, { id: id('s'), a: 40 + (i * 7) % 60, n: ['Coffee', 'Lunch', 'Taxi', 'Groceries'][i % 4], c: ['food', 'food', 'transport', 'food'][i % 4], w: i % 3 ? 'cash-me' : 'instapay', at: at(d, '13:00') });
    if (i % 5 === 0) W.addTransfer(S, { id: id('m'), from: 'cash-home', to: 'cash-me', a: 200, at: at(d, '09:00') });
    if (i % 6 === 0) { W.addCheck(S, { id: id('c'), w: 'cash-me', v: Math.max(0, W.walletState(S, 'cash-me', W.ledger(S)).current - 20), at: at(d, '21:00') }); }
  }
  for (let i = 0; i < 26; i++) S.tasks['big' + i] = { title: `Made-up task number ${i + 1}`, space: i % 2 ? 'work' : 'personal', area: 'mind', date: addDays(T, 1), first: addDays(T, 1), created: 0, main: false, done: false, priority: i % 3 ? 'medium' : 'high', status: 'open' };
  return S;
}
if (main) {
mkdirSync(out, { recursive: true });
const page = (title, html) => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>body{margin:0;background:#fff}${css}</style></head><body>${html}</body></html>`;
const S = sampleState(), o = { printedAt: today, qr: true, qrSvg: t => qrSvg(t, lib), base: 'https://level27.ticklyegypt.com/next/live.html' };
const files = {
  'today': dailyBook(S, today, today, o),
  'tomorrow': dailyBook(S, addDays(today, 1), today, { ...o, pages: ['command', 'execution', 'money', 'faith', 'career', 'review', 'ideas'] }),
  'past-day': dailyBook(S, addDays(today, -3), today, o),
  'today-amounts-hidden': dailyBook(S, today, today, { ...o, hideAmounts: true, pages: ['money'] }),
  'week-plan': weeklyBook(S, addDays(today, 7), today, o),
  'week-review': weeklyBook(S, addDays(today, -7), today, o),
  'month-report': monthlyReport(S, prevMonth(monthKey(today)), today, o),
};
for (const [k, b] of Object.entries(files)) writeFileSync(`${out}/${k}.html`, page(k, b.html));
console.log(Object.entries(files).map(([k, b]) => `${k}: ${b.pages.length} pages`).join('\n'));
}
