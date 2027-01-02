// Command Book and Print Center, on made-up records only (the demo player plus made-up wallets).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fromRecords } from '../../js/core/records.js';
import * as W from '../../js/calc/wallets.js';
import { dayModel, weekModel, monthModel, appLink, dayKind, whenOf } from '../../js/print/model.js';
import { dailyBook, weeklyBook, monthlyReport, customBook, DEFAULT_PAGES, PAGES } from '../../js/print/render.js';
import { qrSvg } from '../../js/print/qr.js';
import { sampleState } from '../../tools/print-samples.mjs';

const T = '2027-01-02', lib = createRequire(import.meta.url)('../../vendor/qrcode/qrcode.js');
const at = (d, t) => Date.parse(`${d}T${t}:00+02:00`);
const S0 = () => sampleState(T);
const text = html => html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');

test('today, tomorrow, a later date and a past date each use the right kind of record', () => {
  const S = S0();
  assert.equal(whenOf(T, T), 'today'); assert.equal(whenOf('2027-01-03', T), 'future'); assert.equal(whenOf('2026-12-30', T), 'past');
  const tm = dayModel(S, '2027-01-03', T);
  assert.equal(tm.head.level, null, 'no XP is shown for a day that has not happened');
  assert.equal(tm.review, null); assert.ok(tm.faith.times.every(p => p.done === null), 'future prayers are blank boxes');
  assert.equal(tm.faith.sleep, null); assert.equal(tm.money.wallets.day, null, 'no spending is made up for tomorrow');
  assert.ok(tm.tasks.list.some(t => t.title === 'Made-up task number 1'), 'tomorrow lists the tasks planned for it');
  const past = dayModel(S, '2026-12-30', T);
  assert.ok(past.faith.times.some(p => p.done !== null), 'a past day shows what was recorded');
  const far = dayModel(S, '2027-03-01', T);
  assert.equal(far.head.countdown.left, 92, 'the countdown is worked out for the printed date');
});
test('tomorrow’s money page shows the last counted balances with their date, never a made-up actual', () => {
  const S = S0(), html = dailyBook(S, '2027-01-03', T, { pages: ['money'] }).html, t = text(html);
  assert.match(t, /Latest known/); assert.match(t, /these are the latest balances you counted/);
  assert.match(t, /Counted on/); assert.doesNotMatch(t, /Closing \(recorded\)/);
  assert.match(t, /Expenses \(write them in\)/);
  assert.equal((html.match(/<tr><td><\/td><td><\/td><td><\/td><td><\/td><\/tr>/g) || []).length, 10, 'ten blank expense rows');
});
test('long, SpaceCo and free days get their own wording, and no hourly schedule', () => {
  const S = S0(); S.settings.longDays = [6, 0, 1];
  const kinds = ['2027-01-02', '2027-01-05', '2027-01-08'].map(d => dayKind(S, d).key);
  assert.deepEqual(kinds, ['long', 'work', 'free']);
  const t = d => text(dailyBook(S, d, T, { pages: ['command'] }).html);
  assert.match(t('2027-01-02'), /Long day: keep it to the essentials/);
  assert.match(t('2027-01-05'), /SpaceCo day/); assert.match(t('2027-01-08'), /Free day: rest, family and faith/);
  assert.doesNotMatch(t('2027-01-05'), /\b(7|8|9|10|11):00 (AM|PM)\b/, 'no hour-by-hour plan');
});
test('an empty account prints every page with blanks and no invented figures', () => {
  const S = fromRecords([]), b = dailyBook(S, T, T, { pages: PAGES.map(p => p[0]) });
  assert.equal(b.pages.length, 7);
  const t = text(b.html);
  assert.match(t, /Wallets are not set up/); assert.match(t, /No tasks planned/); assert.doesNotMatch(t, /NaN|undefined|null/);
  const m = monthlyReport(S, '2026-12', T); assert.doesNotMatch(text(m.html), /NaN|undefined|null/);
  assert.match(text(m.html), /Days without a record are shown as missing, never as zero/);
});
test('a long task list continues on extra pages, each within its room, with page numbers', () => {
  const S = S0(); for (let i = 0; i < 80; i++) S.tasks['x' + i] = { title: `Extra made-up task ${i}`, space: 'personal', date: '2027-01-03', first: '2027-01-03', done: false, priority: 'medium' };
  const b = dailyBook(S, '2027-01-03', T, { pages: ['execution'] });
  assert.ok(b.pages.length >= 4, `${b.pages.length} pages`);
  for (const [i, p] of b.pages.entries()) { const rows = (p.body.match(/<tr/g) || []).length - 1; assert.ok(rows <= (i ? 34 : 22) + 8, `page ${i + 1} holds ${rows} rows`); }
  assert.match(b.html, /Page 1 of \d+/); assert.match(b.html, new RegExp(`Page ${b.pages.length} of ${b.pages.length}`));
  const all = b.pages.map(p => p.body).join(''); for (let i = 0; i < 80; i++) assert.ok(all.includes(`Extra made-up task ${i}<`), `task ${i} printed`);
});
test('wallet scenarios: transfers are not spending, unexplained money shows, and the past shows recorded closings', () => {
  const S = fromRecords([]); W.setupWallets(S, { instapay: 1000, 'cash-home': 500, 'cash-me': 0 }, at('2026-12-20', '08:00'));
  W.addSpend(S, { id: 's1', a: 50, n: 'Taxi', c: 'transport', w: 'instapay', at: at('2026-12-21', '09:00') });
  W.addTransfer(S, { id: 'm1', from: 'cash-home', to: 'cash-me', a: 200, at: at('2026-12-21', '10:00') });
  W.addCheck(S, { id: 'c1', w: 'cash-me', v: 170, at: at('2026-12-21', '21:00') });
  const d = dayModel(S, '2026-12-21', T).money.wallets;
  assert.equal(d.day.spent, 50); assert.equal(d.day.moved, 200); assert.equal(d.total, 1420);
  assert.equal(d.list.find(x => x.id === 'cash-me').counted, 170); assert.equal(d.pendingTotal, 30);
  const m = monthModel(S, '2026-12', T).money.wallets;
  assert.equal(m.spending.total, 50, 'the 200 moved is not spending'); assert.equal(m.transfers, 200); assert.equal(m.income, 0);
  assert.match(text(monthlyReport(S, '2026-12', T).html), /200 EGP in 1 moves \(not spending\)/);
});
test('weekly plan and weekly review', () => {
  const S = S0(), plan = weekModel(S, '2027-01-10', T), rev = weekModel(S, '2026-12-26', T);
  assert.equal(plan.kind, 'plan'); assert.equal(rev.kind, 'review');
  const tp = text(weeklyBook(S, '2027-01-10', T).html), tr = text(weeklyBook(S, '2026-12-26', T).html);
  assert.match(tp, /plan for the week/); assert.doesNotMatch(tp, /Tasks done/);
  assert.match(tr, /review of the week/); assert.match(tr, /Empty boxes mean nothing was recorded yet/);
});
test('the monthly report: 8 or more pages, previous-month comparison, coverage, and missing kept apart from zero', () => {
  const S = S0(), r = monthlyReport(S, '2026-12', T), t = text(r.html);
  assert.ok(r.pages.length >= 8, `${r.pages.length} pages`);
  for (const h of ['Executive summary', 'Productivity', 'Finance: balances and spending', 'Finance: patterns and commitments', 'Career and learning', 'Faith and habits', 'Activity and well-being', 'Level 27 progression', 'Reflection and next month']) assert.ok(r.pages.some(p => p.title === h), h);
  assert.match(t, /Compared with November 2026/); assert.match(t, /vs last month/); assert.match(t, /Data completeness/);
  const S2 = S0(); delete S2.days['2026-12-10']; const c = monthModel(S2, '2026-12', T);
  assert.equal(c.faith.perDay.find(x => x.date === '2026-12-10').v, null, 'a day with no record is null, not 0');
  assert.match(monthlyReport(S2, '2026-12', T).html, /class="m"/, 'the chart marks it as missing');
  assert.equal(monthlyReport(S, '2026-12', T, { reflection: false }).pages.some(p => p.title === 'Reflection and next month'), false);
});
test('optional pages and sections can be left out, and Print everything adds the Ideas page', () => {
  const S = S0();
  assert.deepEqual(dailyBook(S, T, T).pages.map(p => p.key).filter((k, i, a) => a.indexOf(k) === i), DEFAULT_PAGES);
  assert.ok(dailyBook(S, T, T, { pages: PAGES.map(p => p[0]) }).pages.some(p => p.key === 'ideas'));
  assert.doesNotMatch(text(dailyBook(S, '2027-01-03', T, { pages: ['execution'], upcoming: false, unfinished: false }).html), /Due in the next 7 days|Still open/);
});
test('hiding amounts leaves no amount on any money page', () => {
  const S = S0();
  for (const b of [dailyBook(S, T, T, { hideAmounts: true, pages: ['money'] }), monthlyReport(S, '2026-12', T, { hideAmounts: true })]) {
    const money = b.pages.filter(p => /money|m-money/.test(p.key)).map(p => text(p.body)).join(' ');
    assert.doesNotMatch(money, /\d[\d,.]* EGP/, 'an amount is still printed'); assert.match(money, /••••/);
  }
});
test('the QR code holds only an app address, and refuses anything else', () => {
  assert.equal(appLink('https://level27.ticklyegypt.com/next/live.html#/today', 'day', '2027-01-03'), 'https://level27.ticklyegypt.com/next/live.html#/plan/day/2027-01-03');
  assert.throws(() => appLink('https://x.test/', 'day', 'not-a-date'));
  assert.match(qrSvg('https://level27.ticklyegypt.com/next/live.html#/plan/day/2027-01-03', lib), /^<svg/);
  for (const bad of ['https://x.test/?balance=3000#/plan/week', 'https://x.test/#/plan/day/2027-01-03&token=abc', 'javascript:alert(1)']) assert.throws(() => qrSvg(bad, lib), bad);
  const S = S0(), b = dailyBook(S, T, T, { qr: true, qrSvg: t => qrSvg(t, lib), base: 'https://level27.ticklyegypt.com/next/live.html' });
  assert.equal((b.html.match(/<svg version/g) || []).length, 1, 'one QR code, on the first page');
});
test('black and white: the print styles use only greys, and the pages hide the app around them', () => {
  const css = readFileSync(new URL('../../css/print.css', import.meta.url), 'utf8');
  const print = (css.slice(0, css.indexOf('/* On screen')) + css.slice(css.indexOf('@media print'))).replace(/\/\*[\s\S]*?\*\//g, ''); // the on-screen preview frame never prints
  for (const c of print.match(/#[0-9a-fA-F]{3,6}\b/g) || []) { const h = c.length === 4 ? c.slice(1).split('').map(x => x + x).join('') : c.slice(1); assert.ok(h.slice(0, 2) === h.slice(2, 4) && h.slice(2, 4) === h.slice(4, 6), `${c} is not grey`); }
  assert.match(css, /@page \{ size: A4 portrait/); assert.match(css, /body\.cb-printing > \*:not\(#print\) \{ display: none/);
  const S = S0(), html = monthlyReport(S, '2026-12', T).html + dailyBook(S, T, T).html;
  for (const c of html.match(/#[0-9a-fA-F]{3,6}\b/g) || []) { const h = c.length === 4 ? c.slice(1).split('').map(x => x + x).join('') : c.slice(1); assert.ok(h.slice(0, 2) === h.slice(2, 4) && h.slice(2, 4) === h.slice(4, 6), `${c} in a page is not grey`); }
});
test('a custom booklet numbers all its pages as one book', () => {
  const S = S0(), b = customBook(S, [{ kind: 'day', date: T }, { kind: 'day', date: '2027-01-03' }, { kind: 'week', date: T }], T);
  assert.ok(b.pages.length >= 12); assert.match(b.html, new RegExp(`Page ${b.pages.length} of ${b.pages.length}`));
});
test('printing reads records and changes nothing', () => {
  const S = S0(), before = JSON.stringify(S);
  dailyBook(S, T, T, { pages: PAGES.map(p => p[0]) }); dailyBook(S, '2027-01-03', T); weeklyBook(S, T, T); monthlyReport(S, '2026-12', T);
  assert.equal(JSON.stringify(S), before);
});
test('deleted tasks never print, and archived open tasks stay off the planning pages', () => {
  const S = S0(); S.tasks.del = { title: 'Deleted made-up task', date: '2027-01-03', space: 'personal', deleted: true }; S.tasks.arc = { title: 'Archived made-up task', date: '2027-01-03', space: 'personal', archived: true };
  const t = text(dailyBook(S, '2027-01-03', T, { pages: PAGES.map(p => p[0]) }).html);
  assert.doesNotMatch(t, /Deleted made-up task|Archived made-up task/);
});
test('open tasks print as empty boxes today and tomorrow; only a past day marks them not done', () => {
  const S = S0();
  const today = dailyBook(S, T, T, { pages: ['review'] }).html, past = dailyBook(S, '2026-12-30', T, { pages: ['review', 'execution'] }).html;
  assert.doesNotMatch(today, /cb-box off/, 'today shows no "not done" marks');
  assert.doesNotMatch(dailyBook(S, T, T, { pages: ['faith', 'command', 'execution'] }).html, /cb-box off/, 'prayers not yet prayed today are blank boxes');
  assert.doesNotMatch(dailyBook(S, '2027-01-03', T).html, /cb-box off/, 'tomorrow shows no "not done" marks');
  assert.match(past, /cb-box off|cb-box on|No tasks planned/);
});
