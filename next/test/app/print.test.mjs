// Command Book and Print Center, on made-up records only (the demo player plus made-up wallets and tasks).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import * as W from '../../js/calc/wallets.js';
import { monthMoney } from '../../js/calc/money.js';
import { addDays } from '../../js/core/time.js';
import { dayModel, appLink, dayKind, whenOf } from '../../js/print/model.js';
import * as F from '../../js/print/facts.js';
import { pack, section, table, sect } from '../../js/print/layout.js';
import { dailyBook, weeklyBook, monthlyReport, rangeReport, customBook, DAILY, WEEKLY, REPORT, MODES, DEFAULT_PAGES, PAGES } from '../../js/print/render.js';
import { qrSvg } from '../../js/print/qr.js';
import { sampleState } from '../../tools/print-samples.mjs';

const T = '2027-01-02', lib = createRequire(import.meta.url)('../../vendor/qrcode/qrcode.js');
const at = (d, t) => Date.parse(`${d}T${t}:00+02:00`);
const S0 = () => sampleState(T);
const text = html => html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
const ALL_DAY = DAILY.map(x => x[0]), ALL_WEEK = WEEKLY.map(x => x[0]), ALL_REPORT = REPORT.map(x => x[0]);

// ---------- A. accuracy
test('A1: each money entry prints once; the day’s total is the app’s own total', () => {
  const S = S0(), t = text(dailyBook(S, T, T, { sections: ['wallets'] }).html), f = W.dayFigures(S, T);
  assert.equal((t.match(/Phone credit/g) || []).length, 1, 'the entry with no wallet is listed once, not twice');
  assert.equal(F.dayEntries(S, T, T).spends.length, f.spends.length);
  assert.match(t, new RegExp(`Total spent ${f.spent.toLocaleString('en-US')} EGP`));
  assert.match(t, /Phone credit Bills Not specified/, 'an older entry with no wallet says so');
});
test('A2: task counts never show more done than planned; each task is counted in one row', () => {
  const S = S0(), D = '2027-01-05';
  S.tasks = {
    a: { title: 'Planned', date: D, first: D, created: 0, done: true, doneDate: D },
    b: { title: 'Carried 1', date: D, first: '2027-01-03', created: 0, done: true, doneDate: D },
    c: { title: 'Carried 2', date: D, first: '2027-01-01', created: 0, done: true, doneDate: D },
    d: { title: 'Added that day', date: D, first: D, created: at(D, '10:00'), done: false },
    e: { title: 'Done ahead', date: '2027-01-09', first: '2027-01-09', created: 0, done: true, doneDate: D },
    f: { title: 'Done later', date: D, first: D, created: 0, done: true, doneDate: '2027-01-06' },
  };
  const s = F.taskStats(S, D, D, '2027-01-10'), by = k => s.rows.find(r => r.key === k);
  for (const r of s.rows) assert.ok(r.done <= r.count, `${r.key}: ${r.done} done of ${r.count}`);
  assert.equal(by('scheduled').count, 2); assert.equal(by('scheduled').done, 1, 'a task done the next day was not done that day');
  assert.equal(by('carried').count, 2); assert.equal(by('carried').done, 2);
  assert.equal(by('added').count, 1); assert.equal(by('ahead').count, 1);
  assert.equal(s.count, 6); assert.equal(s.done, 4);
  const t = text(dailyBook(S, D, '2027-01-10', { sections: ['tasks'] }).html);
  assert.match(t, /Planned for this period 2 1 1/); assert.match(t, /Carried over from earlier 2 2 0/); assert.match(t, /In all 6 4/);
});
test('A3: balances say whether they were counted, reconciled, calculated or estimated', () => {
  const S = S0();
  assert.equal(F.walletBalance(S, 'cash-me', T, T).kind, 'reconciled', 'today’s count matched');
  assert.equal(F.walletBalance(S, 'instapay', T, T).kind, 'calculated', 'never counted: opening balance plus entries');
  assert.equal(F.walletBalance(S, 'cash-me', '2026-12-27', T).kind, 'counted', 'a count left with a difference');
  assert.equal(F.walletBalance(S, 'cash-me', '2027-01-05', T).kind, 'estimated', 'a future date');
  assert.equal(F.walletBalance(S, 'cash-me', '2026-11-01', T).kind, 'unknown', 'before the wallet was set up');
  assert.match(text(dailyBook(S, T, T, { sections: ['wallets'] }).html), /Balance marks: .*calculated: .*reconciled/);
  assert.match(text(dailyBook(S, '2027-01-03', T, { sections: ['wallets'] }).html), /E estimated: the latest known balance, for a date that hasn’t happened yet; not a forecast/);
});
test('A4: future dates show unknown values, never zeros', () => {
  const S = S0();
  const t = text(dailyBook(S, '2027-01-04', T, { sections: ['wallets', 'tasks', 'rest'] }).html);
  assert.match(t, /Opening \(start of day\) .*unknown/); assert.doesNotMatch(t, /Total spent/); assert.match(t, /Spending \(write it in\)/);
  assert.match(t, /Planned only: nothing can be done yet/);
  const wk = text(weeklyBook(S, '2027-01-20', T, { sections: ['w-money', 'w-results'] }).html);
  assert.match(wk, /The week hasn’t started yet: spending and closing balances are unknown/); assert.doesNotMatch(wk, /Spent 0/);
  const rep = text(monthlyReport(S, '2027-03', T, { sections: ['r-summary', 'r-money'] }).html);
  assert.match(rep, /hasn’t started yet/); assert.match(rep, /Spending unknown/);
  const P = F.periodFacts(S, '2027-01-01', '2027-01-31', T);
  assert.ok(P.perDay.filter(p => p.date > T).every(p => p.spent === null && p.done === null), 'days after today are unknown, not 0');
});
test('A5: past dates use what was true then; what isn’t kept is labelled', () => {
  const S = S0(), D = '2026-12-20';
  const lv = F.levelAt(S, D), now = F.levelAt(S, T);
  assert.ok(lv.xp < now.xp, 'XP as it stood then');
  assert.match(text(dailyBook(S, D, T, { sections: [] }).html), new RegExp(`Level ${lv.level} · ${lv.xp.toLocaleString('en-US')} XP at the end of that day`));
  const g = Object.values(S.goals).find(x => (x.moves || []).length), move = g.moves[0];
  assert.equal(F.goalAt(g, addDays(move.date, -1)).v, g.opening, 'a goal as it stood before its later move');
  S.months['2027-01'].paid = { ...S.months['2027-01'].paid, d2: 'own' }; S.months['2027-01'].paidDetails = { d2: { a: 800, date: '2027-01-10' } };
  assert.equal(F.paymentsAt(S, '2027-01-05').find(x => x.id === 'd2').state, 'open', 'settled after that date, so still open then');
  assert.equal(F.paymentsAt(S, '2027-01-12').find(x => x.id === 'd2').state, 'settled');
  assert.match(text(dailyBook(S, D, T, { sections: ['career'] }).html), /shown as they are now; past progress isn’t kept/);
});
test('A6: every money total matches the app’s own calculation', () => {
  const S = S0();
  for (const [a, b] of [['2026-12-01', '2026-12-31'], ['2027-01-01', '2027-01-31'], ['2026-12-20', '2027-01-02'], [T, T]]) assert.deepEqual(F.verifyMoney(S, a, b, T), [], `${a} to ${b}`);
  assert.equal(F.periodMoney(S, '2026-12-01', '2026-12-31', T).spent, monthMoney(S, '2026-12').spent, 'the report’s spending is the Money screen’s');
  assert.match(text(monthlyReport(S, '2026-12', T, { sections: ['r-data'] }).html), /every money total on these pages matched the app’s own calculation/);
});
test('A7: hidden amounts cannot be read back from the page, its labels or the QR code', () => {
  const S = S0(), L = W.ledger(S);
  const amounts = new Set([...L.spends, ...L.incomes, ...L.moves].map(x => x.a).concat(Object.values(S.goals).flatMap(g => [g.target, g.opening])).concat((S.settings.debts || []).map(d => d.monthly))
    .concat(W.activeWallets(S).map(w => W.walletState(S, w.id, L).current)).filter(v => v >= 100));
  const books = [dailyBook(S, T, T, { hideAmounts: true, sections: ALL_DAY, qr: true, qrSvg: t => qrSvg(t, lib), base: 'https://level27.ticklyegypt.com/next/live.html' }),
    weeklyBook(S, '2026-12-26', T, { hideAmounts: true, sections: ALL_WEEK }), monthlyReport(S, '2026-12', T, { hideAmounts: true, sections: ALL_REPORT })];
  for (const b of books) {
    assert.doesNotMatch(b.html, /\d[\d,.]*\s?EGP/, 'no amount with a currency anywhere in the HTML');
    assert.doesNotMatch(b.html, /aria-label="(Spent|Balance)/, 'no money chart at all');
    const page = b.html.replace(/<svg class="cb-chart"[\s\S]*?<\/svg>/g, '').replace(/<span class="v">[\d,]+ (XP|tasks|% done)<\/span>/g, ''); // leave out the charts and bars of tasks, XP, sleep and prayers
    for (const v of amounts) for (const f of [v.toLocaleString('en-US'), String(v)]) assert.ok(!page.includes(`>${f}<`) && !page.includes(` ${f} `) && !page.includes(`>${f} `), `${f} appears`);
    assert.doesNotMatch(b.html, /aria-label="[^"]*\d{3}/, 'no figures in chart labels');
  }
  assert.doesNotMatch(books[2].html.replace(/<div class="r"><span class="k">[^<]*<\/span><span class="b"><i style="width:\d+%"><\/i><\/span><span class="v">[\d,]+ (XP|tasks|% done)<\/span><\/div>/g, ''), /<div class="r">/, 'no money bars whose widths would give the amounts away');
});

// ---------- B. daily sections
test('B: every daily section prints, in the order chosen, with the time blocks off unless picked', () => {
  const S = S0();
  assert.ok(!MODES.standard.daily.includes('schedule') && !MODES.comprehensive.daily.includes('schedule'), 'no hourly schedule unless picked');
  const b = dailyBook(S, T, T, { sections: ALL_DAY, notesPages: 2 }), keys = b.pages.flatMap(p => p.keys);
  for (const k of ALL_DAY) assert.ok(keys.includes(k), `${k} printed`);
  assert.equal(b.pages.filter(p => p.own).length, 6, 'two of each notes page, each a whole page');
  const t = text(b.html);
  for (const w of ['Morning check-in', 'Time-block planner', 'Personal priorities', 'Task count', 'Wallet balances', 'Moves between wallets', 'Evening check', 'Prayers \\(Cairo times\\)', 'General well-being', 'Career tasks', 'Problems to solve', 'Accomplishments', 'Top three for tomorrow']) assert.match(t, new RegExp(w));
  assert.match(t, /Dhuhr 12:00 PM/, 'prayer times are marked in the time blocks');
  const order = dailyBook(S, T, T, { sections: ['review', 'tasks'] }).pages.flatMap(p => p.keys).filter(k => k !== 'head');
  assert.deepEqual(order.slice(0, 2), ['review', 'tasks']);
});
test('B: long, SpaceCo and free days get their own wording', () => {
  const S = S0(); S.settings.longDays = [6, 0, 1];
  assert.deepEqual(['2027-01-02', '2027-01-05', '2027-01-08'].map(d => dayKind(S, d).key), ['long', 'work', 'free']);
  assert.match(text(dailyBook(S, '2027-01-08', T, { sections: ['priorities'] }).html), /Free day: rest, family and faith come first/);
});

// ---------- C. weekly book
test('C: the weekly book has the seven days, plans against results, money and next week', () => {
  const S = S0(), b = weeklyBook(S, '2026-12-26', T, { sections: ALL_WEEK }), t = text(b.html);
  for (const w of ['Seven-day calendar', 'Daily priorities and commitments', 'Project milestones', 'Planned and completed tasks', 'Unfinished tasks and rescheduling', 'Wallets and spending', 'Prayers', 'Career tasks done', 'Next week’s plan']) assert.match(t, new RegExp(w));
  assert.ok((b.html.match(/<table class="cb-t cal">/g) || []).length >= 2);
  for (const d of ['Sat 26', 'Sun 27', 'Mon 28', 'Tue 29', 'Wed 30', 'Thu 31', 'Fri 1']) assert.match(t, new RegExp(d));
  for (const r of F.periodFacts(S, '2026-12-26', '2027-01-01', T).tasks.rows) assert.ok(r.done <= r.count);
});

// ---------- D. reports
test('D: the monthly report covers every part, with labelled charts, and grows with the mode', () => {
  const S = S0();
  const std = monthlyReport(S, '2026-12', T), full = monthlyReport(S, '2026-12', T, { mode: 'comprehensive' }), small = monthlyReport(S, '2026-12', T, { mode: 'compact' });
  assert.ok(small.pages.length < std.pages.length && std.pages.length < full.pages.length, `${small.pages.length} < ${std.pages.length} < ${full.pages.length}`);
  const t = text(full.html);
  for (const w of ['Executive summary', 'At a glance', 'Compared with November 2026', 'By area: tasks done', 'By weekday', 'Project progress', 'Income and spending', 'Wallet checks and reconciliation', 'Every money entry', 'Savings goals', 'Largest expenses', 'Each prayer', 'Sleep each night', 'Courses and learning', 'XP earned', 'Countdown progress', 'Data completeness', 'How figures are worked out', 'Observations', 'Suggested priorities', 'What worked']) assert.match(t, new RegExp(w), w);
  for (const svg of full.html.match(/<svg class="cb-chart"[\s\S]*?<\/svg>/g) || []) { assert.match(svg, /class="ax"/, 'every chart names its scale'); assert.match(svg, /class="base"/); }
  assert.match(full.html, /Spent \(EGP\)/); assert.match(full.html, /Sleep \(hours\)/);
  assert.match(t, /Based on:/, 'observations say what they rest on');
});
test('D: observations are made only with enough records', () => {
  const S = S0();
  const o = F.observations({ tasks: F.taskStats(S, '2026-12-01', '2026-12-31', T), sleep: { days: 3, avg: 7 }, prayers: { days: 2 } }, null, 31);
  assert.ok(!o.list.some(x => /sleep|prayers/i.test(x.text))); assert.ok(o.short.some(x => /Sleep/.test(x)));
});
test('D: a report for any dates compares with the same number of days before it', () => {
  const S = S0(), t = text(rangeReport(S, '2026-12-20', '2027-01-02', T, { sections: ['r-summary', 'r-compare'] }).html);
  assert.match(t, /Dec 20 to Jan 2, 2027/); assert.match(t, /Compared with the period before/);
  assert.throws(() => rangeReport(S, '2027-01-05', '2027-01-01', T), /start date/);
});

// ---------- E. customisation and layout
test('E: modes, section order and page counts', () => {
  const S = S0();
  const c = dailyBook(S, T, T, { mode: 'compact' }), s = dailyBook(S, T, T), x = dailyBook(S, T, T, { mode: 'comprehensive' });
  assert.ok(c.pages.length <= s.pages.length && s.pages.length <= x.pages.length);
  for (const b of [c, s, x, weeklyBook(S, T, T), monthlyReport(S, '2026-12', T)]) assert.match(b.html, new RegExp(`Page ${b.pages.length} of ${b.pages.length}`));
  assert.deepEqual(DEFAULT_PAGES, MODES.standard.daily); assert.equal(PAGES, DAILY);
});
test('E: pages are never left nearly empty, except pages meant for handwriting', () => {
  const S = S0();
  for (const b of [dailyBook(S, T, T, { sections: ALL_DAY }), dailyBook(S, '2027-01-03', T), weeklyBook(S, '2026-12-26', T), monthlyReport(S, '2026-12', T, { mode: 'comprehensive' })])
    b.pages.slice(0, -1).forEach((p, i) => { if (!p.own && !b.pages[i + 1]?.own) assert.ok(p.fill > 0.45, `page ${i + 1} (${p.title}) is ${Math.round(p.fill * 100)}% full`); });
});
test('E: a long table continues on the next page with its header', () => {
  const rows = Array.from({ length: 80 }, (_, i) => [`row ${i}`, 'x']);
  const pages = pack([section('t', 'Long', [sect('A long table', table(['Name', 'Value'], rows))])]);
  assert.ok(pages.length >= 3); assert.equal(pages.reduce((n, p) => n + (p.body.match(/<tr><td>row /g) || []).length, 0), 80, 'every row once');
  assert.ok(pages.slice(1).every(p => /<thead>/.test(p.body) && /\(continued\)/.test(p.body)));
  assert.ok(pages.every(p => p.fill <= 1.001));
});
test('E: leaving out faith and well-being records prints blank boxes and no values', () => {
  const S = S0(), html = dailyBook(S, '2026-12-30', T, { sections: ['faith', 'rest', 'checkin'], hideWellbeing: true }).html;
  assert.doesNotMatch(html, /cb-box on|cb-box off/); assert.doesNotMatch(text(html), /\d+ h\b|\d steps/i);
  assert.match(text(monthlyReport(S, '2026-12', T, { hideWellbeing: true, sections: ['r-faith', 'r-rest'] }).html), /Left out of this print/);
});
test('the QR code holds only an app address, and refuses anything else', () => {
  assert.equal(appLink('https://level27.ticklyegypt.com/next/live.html#/today', 'day', '2027-01-03'), 'https://level27.ticklyegypt.com/next/live.html#/plan/day/2027-01-03');
  assert.throws(() => appLink('https://x.test/', 'day', 'not-a-date'));
  assert.match(qrSvg('https://level27.ticklyegypt.com/next/live.html#/plan/day/2027-01-03', lib), /^<svg/);
  for (const bad of ['https://x.test/?balance=3000#/plan/week', 'https://x.test/#/plan/day/2027-01-03&token=abc', 'javascript:alert(1)']) assert.throws(() => qrSvg(bad, lib), bad);
  const b = dailyBook(S0(), T, T, { qr: true, qrSvg: t => qrSvg(t, lib), base: 'https://level27.ticklyegypt.com/next/live.html' });
  assert.equal((b.html.match(/<svg version/g) || []).length, 1, 'one QR code, on the first page');
});
test('black and white: the print styles and pages use only greys', () => {
  const css = readFileSync(new URL('../../css/print.css', import.meta.url), 'utf8');
  const grey = c => { const h = c.length === 4 ? c.slice(1).split('').map(x => x + x).join('') : c.slice(1); return h.slice(0, 2) === h.slice(2, 4) && h.slice(2, 4) === h.slice(4, 6); };
  const print = (css.slice(0, css.indexOf('/* On screen')) + css.slice(css.indexOf('@media print'))).replace(/\/\*[\s\S]*?\*\//g, '');
  for (const c of print.match(/#[0-9a-fA-F]{3,6}\b/g) || []) assert.ok(grey(c), `${c} is not grey`);
  assert.match(css, /@page \{ size: A4 portrait/);
  const S = S0(), html = monthlyReport(S, '2026-12', T, { mode: 'comprehensive' }).html + dailyBook(S, T, T, { sections: ALL_DAY }).html + weeklyBook(S, T, T).html;
  for (const c of html.match(/#[0-9a-fA-F]{3,6}\b/g) || []) assert.ok(grey(c), `${c} in a page is not grey`);
});
test('deleted tasks never print, and archived open tasks stay off the planning pages', () => {
  const S = S0(); S.tasks.del = { title: 'Deleted made-up task', date: '2027-01-03', space: 'personal', deleted: true }; S.tasks.arc = { title: 'Archived made-up task', date: '2027-01-03', space: 'personal', archived: true };
  assert.doesNotMatch(text(dailyBook(S, '2027-01-03', T, { sections: ALL_DAY }).html + weeklyBook(S, '2027-01-03', T).html), /Deleted made-up task|Archived made-up task/);
});
test('open tasks print as empty boxes today and tomorrow; only a past day marks them not done', () => {
  const S = S0();
  assert.doesNotMatch(dailyBook(S, T, T, { sections: ['review', 'faith', 'priorities', 'tasks'] }).html, /cb-box off/);
  assert.doesNotMatch(dailyBook(S, '2027-01-03', T).html, /cb-box off/);
  assert.match(dailyBook(S, '2026-12-30', T, { sections: ['tasks'] }).html, /cb-box off|cb-box on/);
});
test('a custom booklet numbers all its pages as one book', () => {
  const S = S0(), b = customBook(S, [{ kind: 'day', date: T }, { kind: 'day', date: '2027-01-03' }, { kind: 'week', date: T }, { kind: 'report', from: '2026-12-20', to: T }], T);
  assert.ok(b.pages.length >= 10); assert.match(b.html, new RegExp(`Page ${b.pages.length} of ${b.pages.length}`));
});
test('printing reads records and changes nothing', () => {
  const S = S0(), before = JSON.stringify(S);
  dailyBook(S, T, T, { sections: ALL_DAY }); dailyBook(S, '2027-01-03', T); weeklyBook(S, T, T, { sections: ALL_WEEK }); monthlyReport(S, '2026-12', T, { mode: 'comprehensive' }); rangeReport(S, '2026-12-20', T, T);
  assert.equal(JSON.stringify(S), before);
});
test('today, tomorrow and past days use the right kind of record', () => {
  const S = S0();
  assert.equal(whenOf(T, T), 'today'); assert.equal(whenOf('2027-01-03', T), 'future'); assert.equal(whenOf('2026-12-30', T), 'past');
  const tm = dayModel(S, '2027-01-03', T);
  assert.equal(tm.review, null); assert.ok(tm.faith.times.every(p => p.done === null));
  assert.ok(tm.tasks.list.some(t => t.title === 'Made-up task number 1'));
  assert.equal(dayModel(S, '2027-03-01', T).head.countdown.left, 92);
});

test('measured heights: a long table that measures taller than its estimate still splits, in every mode and book', () => {
  const S = S0(), rows = Array.from({ length: 60 }, (_, i) => [`Row ${i + 1}`, 'x', 'y']);
  const t = table(['A', 'B', 'C'], rows), secs = [section('t', 'Long table', [t])];
  for (const r of [0.8, 1.1, 1.4]) {
    const measure = html => (html === t.html ? t.h * r : null); // the real layout differs from the estimate
    const pages = pack(secs, { measure }), body = pages.map(p => p.body).join('');
    assert.ok(pages.length >= 2, 'split across pages');
    for (const x of rows) assert.equal(body.split(`>${x[0]}<`).length - 1, 1, `${x[0]} printed once`);
    for (const mode of ['compact', 'standard', 'comprehensive']) {
      const m = html => html.replace(/<[^>]+>/g, '').length * 0.05 * r + 4;
      assert.ok(dailyBook(S, T, T, { mode, measure: m }).pages.length >= 1);
      assert.ok(weeklyBook(S, '2026-12-26', T, { mode, measure: m }).pages.length >= 1);
      assert.ok(monthlyReport(S, '2026-12', T, { mode, measure: m }).pages.length >= 1);
    }
  }
});

test('a group heading row (Personal, SpaceCo) never ends a page without its first task', () => {
  const rows = [];
  for (const g of ['Personal', 'SpaceCo']) { rows.push([`<b>${g}</b>`, '', '']); for (let i = 0; i < 20; i++) rows.push([`${g} task ${i + 1}`, 'x', 'y']); }
  const t = table(['Task', 'B', 'C'], rows);
  for (let pre = 0; pre < 240; pre += 7) {
    const pages = pack([section('p', 'Pre', [{ html: '<p>pre</p>', h: pre }]), section('t', 'Tasks', [t])]);
    for (const p of pages) assert.doesNotMatch(p.body, /<tr><td><b>[^<]+<\/b><\/td>(<td><\/td>)+<\/tr><\/tbody>/, `a heading left alone at the foot of a page (pre ${pre})`);
  }
});
