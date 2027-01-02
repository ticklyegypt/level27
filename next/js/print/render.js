// Level 27 Command Book: the printed books, in A4 portrait, English, black and white. No DOM here, so the tests and
// the PDF samples use the same HTML the app prints.
//   - Daily book: sections you pick, in the order you pick, packed onto as many pages as they need.
//   - Weekly book: the seven days, plans against results, money, habits and next week.
//   - Reports: a month, or any range of dates, as an analytical report with charts and the data behind them.
// Every figure is worked out by print/facts.js from the same engine the app uses. A figure that is not known (a date
// that hasn't happened, a record that was never kept) prints as unknown or not recorded, never as zero.
// Hidden amounts are left out of the page itself (text, labels and charts alike), not just covered.
import { esc } from '../ui/dom.js';
import { hm, shortDate, niceDate, DOW3, addDays, monthName, prevMonth, daysInMonth, diffDays, dow } from '../core/time.js';
import { prayerTimes } from '../calc/prayers.js';
import { service } from '../calc/service.js';
import { dayModel, dayKind, weekStart, appLink, SPACES } from './model.js';
import * as F from './facts.js';
import { el, cat, note, none, para, blank, line, kv, ul, table, sect, cols, raw, section, tableBlocks, pack, frame, MM } from './layout.js';

// ---------- what can be printed
export const DAILY = [
  ['checkin', 'Morning check-in'], ['schedule', 'Time-block planner (hourly)'], ['priorities', 'Personal and work priorities'], ['tasks', 'Task execution'],
  ['wallets', 'Wallets: balances, transfers, spending and evening check'], ['faith', 'Faith and habits'], ['rest', 'Rest, recovery and well-being'],
  ['career', 'Career and learning'], ['ideas', 'Ideas and project brainstorming'], ['review', 'Evening review'], ['tomorrow', 'Tomorrow preparation'],
  ['notes-lined', 'Notes page: lined'], ['notes-blank', 'Notes page: blank'], ['notes-grid', 'Notes page: grid'],
];
export const WEEKLY = [
  ['w-calendar', 'Seven-day calendar'], ['w-days', 'Daily priorities and commitments'], ['w-projects', 'Project milestones'], ['w-results', 'Planned and completed tasks'],
  ['w-unfinished', 'Unfinished tasks and rescheduling'], ['w-money', 'Wallets and spending'], ['w-habits', 'Faith, habits and rest'],
  ['w-career', 'Career and learning'], ['w-reflect', 'Weekly reflection and next week’s plan'], ['notes-lined', 'Notes page: lined'],
];
export const REPORT = [
  ['r-summary', 'Executive summary and achievements'], ['r-compare', 'Compared with the period before'], ['r-productivity', 'Productivity by area, week and day'],
  ['r-tasks', 'Planned and completed tasks'], ['r-done', 'Completed tasks, listed'], ['r-projects', 'Project progress'], ['r-money', 'Income, spending and wallets'],
  ['r-recon', 'Wallet checks and reconciliation'], ['r-entries', 'Every money entry, listed'], ['r-savings', 'Savings and payments'], ['r-patterns', 'Spending patterns and differences'],
  ['r-faith', 'Faith and habits'], ['r-rest', 'Rest and well-being'], ['r-career', 'Career and learning'], ['r-level', 'XP, level, badges and olive tree'],
  ['r-countdown', 'Countdown progress'], ['r-data', 'Data completeness and how figures are worked out'], ['r-observe', 'Observations and next priorities'], ['r-reflect', 'Reflection pages'],
];
export const MODES = {
  compact: { daily: ['priorities', 'tasks', 'wallets', 'review'], weekly: ['w-calendar', 'w-results', 'w-money', 'w-reflect'], report: ['r-summary', 'r-compare', 'r-tasks', 'r-money', 'r-data'], lines: 0.5 },
  standard: { daily: ['checkin', 'priorities', 'tasks', 'wallets', 'faith', 'rest', 'career', 'review', 'tomorrow'], weekly: WEEKLY.map(x => x[0]).filter(k => k !== 'notes-lined'),
    report: REPORT.map(x => x[0]).filter(k => !['r-entries', 'r-done'].includes(k)), lines: 1 },
  comprehensive: { daily: DAILY.map(x => x[0]).filter(k => k !== 'schedule' && k !== 'notes-blank' && k !== 'notes-grid'), weekly: WEEKLY.map(x => x[0]), report: REPORT.map(x => x[0]), lines: 1.5 },
};
// Older choices (the first Print Center) still work.
const OLD = { command: ['priorities'], execution: ['tasks'], money: ['wallets'], faith: ['faith', 'rest'], career: ['career'], review: ['review'], ideas: ['ideas'] };
export const PAGES = DAILY, DEFAULT_PAGES = MODES.standard.daily;
const pickSections = (want, all, def) => { const k = (want?.length ? want : def).flatMap(x => OLD[x] || [x]); const known = new Set(all.map(x => x[0])); return [...new Set(k)].filter(x => known.has(x)); };

// ---------- small helpers
const n0 = v => Math.round(+v || 0).toLocaleString('en-US');
const n2 = v => (Math.round((+v || 0) * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });
const UNK = '<span class="cb-miss">unknown</span>', NR = '<span class="cb-miss">not recorded</span>', HID = '••••', NOCMP = '<span class="cb-miss">no comparison</span>';
/** Money as printed. Hidden amounts never reach the page; unknown ones say so. */
export function money(o) { return v => o.hideAmounts ? HID : v == null ? UNK : `${n2(v)} EGP`; }
const box = (on = null) => `<span class="cb-box${on === true ? ' on' : on === false ? ' off' : ''}">${on === true ? '✓' : on === false ? '–' : ''}</span>`;
const fill = () => '<span class="cb-fill"></span>';
const pct = (a, b) => b ? `${Math.round(a / b * 100)}%` : '—';
const dens = o => MODES[o.mode || 'standard']?.lines ?? 1;
const bl = (o, n) => blank(n ? Math.max(1, Math.round(n * dens(o))) : 0);
const mark = k => `<span class="cb-k">${F.KIND_MARK[k] || ''}</span>`;
const bal = (o, b) => !b || b.kind === 'unknown' ? UNK : `${money(o)(b.v)} ${mark(b.kind)}`;
const legend = kinds => note(`Balance marks: ${[...new Set(kinds)].filter(k => k && k !== 'unknown').map(k => `<b>${F.KIND_MARK[k]}</b> ${F.KIND_LABEL[k].toLowerCase()}: ${esc(F.KIND_HELP[k])}`).join('. ')}.`);
const hiddenNote = o => o.hideAmounts ? note('<b>Amounts are hidden in this print.</b> They are left out of the page, not covered.') : null;
const wellHidden = o => !!o.hideWellbeing;
const catName = x => ({ food: 'Food', transport: 'Transport', shopping: 'Shopping', fun: 'Fun', bills: 'Bills', other: 'Other', unsorted: 'Not sorted yet' })[x.c] || x.c;
const dayLabel = p => +p.date.slice(8);

// ---------- charts: grayscale SVG with a labelled scale, units and a legend; never relying on colour
const W_ = 640, GR = ['#000', '#666', '#aaa'], DASH = ['', '6 3', '2 3'];
const niceStep = x => { if (!(x > 0)) return 1; const p = 10 ** Math.floor(Math.log10(x)), f = x / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; };
const ticks = max => { const step = niceStep(max / 3), out = []; for (let v = 0; v <= max + step / 2; v += step) out.push(+v.toFixed(6)); if (out.at(-1) < max) out.push(+(out.at(-1) + step).toFixed(6)); return out; };
const mmOf = h => h * MM.width / W_;
/** Bars: one per point, with a y scale, the unit, and x labels. A missing value is a thin line, not a zero bar. */
export function bars(pts, { h = 120, unit = '', yTitle = '', xTitle = '', fmt = n0, label = p => p.label, missing = 'no record' } = {}) {
  const vals = pts.map(p => p.v == null ? null : +p.v), tk = ticks(Math.max(1, ...vals.filter(v => v != null))), max = tk.at(-1);
  const L = 46, B = 28, top = 20, ph = h - B - top, bw = (W_ - L) / Math.max(1, pts.length), step = Math.ceil(pts.length / 16), y = v => top + ph - (v / max) * ph;
  const grid = tk.map(v => `<line x1="${L}" x2="${W_}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" class="gl"/><text x="${L - 5}" y="${(y(v) + 3).toFixed(1)}" text-anchor="end" font-size="9">${esc(fmt(v))}</text>`).join('');
  const out = pts.map((p, i) => { const x = L + i * bw + 1.5, v = vals[i], bh = v ? Math.max(0.8, (v / max) * ph) : 0;
    return (v == null ? `<line x1="${x.toFixed(1)}" x2="${(x + bw - 3).toFixed(1)}" y1="${top + ph}" y2="${top + ph}" class="m"/>` : `<rect x="${x.toFixed(1)}" y="${(top + ph - bh).toFixed(1)}" width="${Math.max(1, bw - 3).toFixed(1)}" height="${bh.toFixed(1)}"/>`)
      + (i % step === 0 ? `<text x="${(x + (bw - 3) / 2).toFixed(1)}" y="${top + ph + 11}" text-anchor="middle" font-size="9">${esc(label(p))}</text>` : ''); }).join('');
  const titles = `${yTitle ? `<text x="0" y="10" class="ax" font-size="9.5">${esc(yTitle)}${unit ? ` (${esc(unit)})` : ''}</text>` : ''}${xTitle ? `<text x="${(L + W_) / 2}" y="${h - 3}" text-anchor="middle" class="ax" font-size="9.5">${esc(xTitle)}</text>` : ''}`;
  const miss = pts.some(p => p.v == null);
  return el(`<svg class="cb-chart" viewBox="0 0 ${W_} ${h}" role="img" aria-label="${esc(yTitle || 'Bar chart')}">${grid}${out}<line x1="${L}" x2="${W_}" y1="${top + ph}" y2="${top + ph}" class="base"/><line x1="${L}" x2="${L}" y1="${top}" y2="${top + ph}" class="base"/>${titles}</svg>${miss ? `<p class="cb-note">A thin line on the axis means ${esc(missing)}, not zero.</p>` : ''}`, mmOf(h) + (miss ? 5 : 1));
}
/** Lines: several series on one scale, each with its own dash pattern, named in a legend. */
export function linesChart(series, { h = 130, unit = '', yTitle = '', xTitle = '', fmt = n0, labels = [] } = {}) {
  const all = series.flatMap(s => s.pts.map(p => p.v).filter(v => v != null)), max0 = Math.max(0, ...all), min0 = Math.min(0, ...all), tk = ticks(Math.max(1, max0 - min0)), span = tk.at(-1);
  const L = 50, B = 28, top = 20, ph = h - B - top, n = Math.max(1, (series[0]?.pts.length || 1) - 1), x = j => L + j / n * (W_ - L), y = v => top + ph - ((v - min0) / span) * ph;
  const grid = tk.map(t => t + min0).map(v => `<line x1="${L}" x2="${W_}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" class="gl"/><text x="${L - 5}" y="${(y(v) + 3).toFixed(1)}" text-anchor="end" font-size="9">${esc(fmt(v))}</text>`).join('');
  const paths = series.map((s, i) => `<polyline fill="none" stroke="${GR[i % 3]}" stroke-width="1.6" ${DASH[i % 3] ? `stroke-dasharray="${DASH[i % 3]}"` : ''} points="${s.pts.map((p, j) => p.v == null ? null : `${x(j).toFixed(1)},${y(p.v).toFixed(1)}`).filter(Boolean).join(' ')}"/>`).join('');
  const xl = labels.map((t, j) => t == null ? '' : `<text x="${x(j).toFixed(1)}" y="${top + ph + 11}" text-anchor="middle" font-size="9">${esc(t)}</text>`).join('');
  const lg = series.map((s, i) => `<span class="lg"><svg width="26" height="8"><line x1="0" x2="26" y1="4" y2="4" stroke="${GR[i % 3]}" stroke-width="1.6" ${DASH[i % 3] ? `stroke-dasharray="${DASH[i % 3]}"` : ''}/></svg>${esc(s.name)}</span>`).join('');
  return el(`<svg class="cb-chart" viewBox="0 0 ${W_} ${h}" role="img" aria-label="${esc(yTitle || 'Line chart')}">${grid}${paths}${xl}<line x1="${L}" x2="${W_}" y1="${top + ph}" y2="${top + ph}" class="base"/><line x1="${L}" x2="${L}" y1="${top}" y2="${top + ph}" class="base"/>${yTitle ? `<text x="0" y="10" class="ax" font-size="9.5">${esc(yTitle)}${unit ? ` (${esc(unit)})` : ''}</text>` : ''}${xTitle ? `<text x="${(L + W_) / 2}" y="${h - 3}" text-anchor="middle" class="ax" font-size="9.5">${esc(xTitle)}</text>` : ''}</svg><div class="cb-legend">${lg}</div>`, mmOf(h) + 5);
}
export const lines = linesChart;
/** Horizontal bars with the value written at the end; with hidden amounts only the names print, in order. */
export function hbars(items, { fmt = n0, hide = false, unit = '' } = {}) {
  if (hide) return el(`<ol class="cb-ol">${items.map(x => `<li>${esc(x.name)}</li>`).join('')}</ol>`, items.length * MM.li);
  const max = Math.max(1, ...items.map(x => +x.v || 0));
  return el(`<div class="cb-hb">${items.map(x => `<div class="r"><span class="k">${esc(x.name)}</span><span class="b"><i style="width:${Math.round((+x.v || 0) / max * 100)}%"></i></span><span class="v">${esc(fmt(x.v))}${unit ? ' ' + esc(unit) : ''}</span></div>`).join('')}</div>`, items.length * 4.8 + 1);
}

// ---------- the daily book
function hero(m, o) {
  const h = m.head, cd = h.countdown, lv = h.when === 'future' ? null : F.levelAt(o.S, h.date);
  return el(`<div class="cb-hero"><div><h1>${esc(h.nice)}</h1><p class="cb-sub">${esc(h.kind.label)}${h.when === 'future' ? ' · planned ahead: actual figures are unknown until the day' : h.when === 'past' ? ' · as recorded' : ' · so far today'}</p>
    ${lv ? `<p class="cb-meta">Level ${esc(lv.level)} · ${n0(lv.xp)} XP${h.when === 'past' ? ` at the end of that day · ${n0(lv.that)} XP that day` : ''}</p>` : ''}</div>
    ${cd ? `<div class="cb-cd"><b>${esc(cd.left)}</b><span>days left · ${esc(cd.label)}</span><span>${esc(cd.pc)}% · ${esc(cd.blocksLeft)} blocks left${cd.next ? ` · ${esc(cd.next.p)}% on ${esc(shortDate(cd.next.date))}` : ''}</span></div>` : ''}</div>`
    + `<p class="cb-adapt">${h.kind.key === 'long' ? 'Long day: keep it to the essentials. One main priority is enough.' : h.kind.key === 'free' ? 'Free day: rest, family and faith come first. Anything else is optional.' : 'SpaceCo day: work tasks first, personal tasks in the gaps.'}</p>`, 36);
}
const ratings = label => el(`<div class="cb-rate"><span>${esc(label)}</span><span class="cb-dots">${[1, 2, 3, 4, 5].map(n => `<i>${n}</i>`).join('')}</span><span class="cb-note">1 low · 5 high</span></div>`, 15);

function dCheckin(m, o) {
  const f = m.faith, got = m.head.when !== 'future' && !wellHidden(o), y = o.S.days?.[addDays(m.head.date, -1)];
  return section('checkin', 'Morning check-in', [sect('Morning check-in',
    cols(cat(kv([['Sleep last night', got ? (f.sleep != null ? `${esc(f.sleep)} h` : NR) : fill()], ['Steps yesterday', got ? (y?.steps != null ? n0(y.steps) : NR) : fill()]]), ratings('Energy this morning')),
      cat(ratings('Mood this morning'), ratings('How rested do you feel?'))),
    el('<p class="cb-label">Today’s intention</p>', 5), bl(o, 2), el('<p class="cb-label">Grateful for</p>', 5), bl(o, 2))]);
}
function dSchedule(m, o) {
  const T = m.head.date, p = prayerTimes(o.S.settings?.city, T), step = (o.mode || 'standard') === 'comprehensive' ? 30 : 60, marks = new Map(), put = (k, s) => marks.set(k, [...(marks.get(k) || []), s]);
  for (const [k, v] of Object.entries(p)) if (v != null && k !== 'Sunrise') put(Math.floor(v / step) * step, `${k} ${hm(v)}`);
  for (const t of m.tasks.list.filter(t => t.reminder && !t.done)) { const [hh, mm] = t.reminder.split(':').map(Number); put(Math.floor((hh * 60 + mm) / step) * step, `Reminder: ${t.title}`); }
  const rows = []; for (let t = 5 * 60; t < 23 * 60; t += step) rows.push([`<b>${esc(hm(t))}</b>`, esc((marks.get(t) || []).join(' · ')), '']);
  return section('schedule', 'Time-block planner', [sect('Time-block planner', note(`Optional. Prayer times and reminders are marked; the rest is yours to fill in.${m.head.kind.key === 'long' ? ' Long day: leave room between blocks.' : ''}`)), ...tableBlocks(['Time', 'Fixed', 'Plan'], rows, 'sched', { first: 34, more: 38, title: 'Time blocks' })]);
}
function dPriorities(m, o) {
  const t = m.tasks, h = m.head, w = h.when, k = h.kind.key, st = x => box(x.done ? true : w === 'past' ? false : null);
  const bySpace = sp => t.list.filter(x => (x.space || 'personal') === sp && !x.main && (x.priority === 'high' || x.second)).slice(0, 3);
  const reminders = [...t.list.filter(x => x.reminder && !x.done).map(x => `${esc(x.reminder)} · ${esc(x.title)}`),
    ...F.paymentsAt(o.S, h.date).filter(d => d.state === 'open' && d.dueDay && +d.dueDay - +h.date.slice(8) <= 3 && +d.dueDay >= +h.date.slice(8)).map(d => `Payment due on day ${esc(d.dueDay)}: ${esc(d.name)}`)];
  const p = sp => cat(bySpace(sp).map(x => line(`${st(x)} ${esc(x.title)}`)), bl(o, Math.max(0, (k === 'long' ? 1 : 2) - bySpace(sp).length)));
  return section('priorities', 'Priorities', [
    sect('Main priority', line(`${box(t.main?.done ? true : w === 'past' && t.main ? false : null)} ${esc(t.main?.title || '')}`, true)),
    sect('Secondary priorities', cat(t.second.slice(0, 3).map(x => line(`${st(x)} ${esc(x.title)}`)), bl(o, Math.max(0, (k === 'long' ? 1 : 3) - t.second.length)))),
    cols(sect('Personal priorities', p('personal')), sect(SPACES.work + ' priorities', p('work'))),
    h.week.length ? sect('This week’s priorities', el(`<ol class="cb-ol">${h.week.map(x => `<li>${esc(x)}</li>`).join('')}</ol>`, h.week.length * MM.li)) : null,
    cols(sect('Reminders and payments', reminders.length ? ul(reminders.slice(0, 6)) : cat(none('None set for this day.'), bl(o, 1))),
      sect('Deadlines in the next 7 days', t.upcoming.length ? ul(t.upcoming.slice(0, 6).map(x => `${esc(shortDate(x.date))} · ${esc(x.title)}`)) : none('Nothing due.'))),
    sect('Meetings and events', o.events?.length ? ul(o.events.map(e => `${esc(e.time || '')} ${esc(e.title)}`)) : cat(none('No calendar is connected. Write them in:'), bl(o, 2))),
  ]);
}
function statsTable(s, o, when) {
  const rows = s.rows.filter(r => r.count || r.key === 'scheduled' || r.key === 'carried');
  const label = r => when === 'future' && r.key === 'carried' ? 'Open now, from earlier (carried over if not done)' : r.label;
  if (when === 'future') return table(['Tasks', 'Count'], rows.map(r => [esc(label(r)), String(r.count)]).concat([['<b>Planned in all</b>', `<b>${s.count}</b>`]]), 'stats');
  return table(['Tasks', 'Count', 'Done', 'Still open', 'Moved later'], rows.map(r => [esc(label(r)), String(r.count), String(r.done), String(r.open), String(r.movedOut)])
    .concat([['<b>In all</b>', `<b>${s.count}</b>`, `<b>${s.done}</b>`, `<b>${s.open}</b>`, `<b>${s.movedOut}</b>`]]), 'stats');
}
function dTasks(m, o) {
  const w = m.head.when, T = m.head.date, proj = Object.fromEntries(m.tasks.projects.map(p => [p.id, p.name]));
  const s = F.taskStats(o.S, T, T, o.today), doneBy = t => t.done && t.doneDate && t.doneDate <= (w === 'past' ? T : '9999');
  const row = t => [box(doneBy(t) ? true : w === 'past' ? false : null), `${esc(t.title)}${t.main ? ' <b>(main)</b>' : ''}`, esc(t.priority || ''), t.date ? esc(shortDate(t.date)) : '', esc(proj[t.project] || '')];
  const groups = o.combine ? [['Tasks', m.tasks.list]] : [['Personal', m.tasks.list.filter(t => (t.space || 'personal') === 'personal')], [SPACES.work, m.tasks.list.filter(t => t.space === 'work')]];
  const rows = groups.flatMap(([g, xs]) => [[`<b>${esc(g)}</b>`, '', '', '', ''], ...(xs.length ? xs.map(row) : [['', '<span class="cb-none">No tasks planned.</span>', '', '', '']])]);
  if (o.unfinished !== false && m.tasks.overdue.length) rows.push([`<b>${w === 'future' ? 'Open now' : 'From earlier'}</b>`, '', '', '', ''], ...m.tasks.overdue.map(row));
  for (let i = 0; i < Math.round(4 * dens(o)); i++) rows.push([box(), '', '', '', '']);
  return section('tasks', 'Task execution', [
    sect('Task count', statsTable(s, o, w), note(w === 'past' ? 'Counted at the end of that day. Each task is counted once, in one row.' : w === 'future' ? 'Planned only: nothing can be done yet. Tasks still open now may be finished before then.' : 'So far today. Each task is counted once, in one row.')),
    ...tableBlocks([w === 'past' ? 'Done' : '', 'Task', 'Priority', 'Due', 'Project'], rows, 'tasks', { first: 26, more: 36, title: 'Tasks' }),
    w === 'past' ? note('✓ done by the end of that day · – not done then.') : null,
    o.upcoming !== false && m.tasks.upcoming.length ? sect('Due in the next 7 days', ul(m.tasks.upcoming.slice(0, 10).map(t => `${esc(shortDate(t.date))} · ${esc(t.title)}`), 'cols2')) : null,
  ]);
}
function dWallets(m, o) {
  const S = o.S, T = m.head.date, w = m.head.when, $ = money(o), ws = (S.settings?.wallets || []).filter(x => !x.archived);
  const blanks = (n, k) => Array.from({ length: Math.round(n * dens(o)) }, () => Array(k).fill(''));
  if (!ws.length) return section('wallets', 'Money', [sect('Money', none('Wallets are not set up.'), kv([['Money left this month', m.money.left && w !== 'future' ? `${$(m.money.left.value)} (${esc(m.money.left.kind)})` : UNK]])), sect('Spending (write it in)', table(['Description', 'Category', 'Amount'], blanks(8, 3), 'exp'))]);
  const open = F.openingBalances(S, T, o.today), close = ws.map(x => F.walletBalance(S, x.id, T, o.today));
  const kinds = [...(open || []).map(b => b.kind), ...close.map(b => b.kind)];
  const balRows = ws.map((x, i) => [esc(x.name), w === 'future' ? UNK : bal(o, open[i]), bal(o, close[i]), esc(close[i].countedOn ? shortDate(close[i].countedOn) : 'never')]);
  const openTotal = w === 'future' || open.some(b => b.kind === 'unknown') ? UNK : `<b>${$(open.reduce((a, b) => a + b.v, 0))}</b>`;
  const totRow = ['<b>Total</b>', openTotal, close.some(b => b.kind === 'unknown') ? UNK : `<b>${$(close.reduce((a, b) => a + (b.v || 0), 0))}</b>`, ''];
  const e = F.dayEntries(S, T, o.today);
  const spendRows = e ? e.spends.map(x => [esc(x.n), esc(x.cat), esc(x.wallet), $(x.a)]).concat([['<b>Total spent</b>', '', '', `<b>${$(e.spent)}</b>`]]).concat(blanks(4, 4)) : blanks(10, 4);
  const moveRows = e ? e.moves.map(x => [esc(x.from), esc(x.to), $(x.a)]).concat(blanks(2, 3)) : blanks(3, 3);
  const incRows = e ? e.incomes.map(x => [esc(x.n), esc(x.wallet), $(x.a)]).concat(blanks(1, 3)) : blanks(2, 3);
  const checks = S.days?.[T]?.checks || [];
  const recon = ws.map((x, i) => { const c = checks.filter(k => k.w === x.id).sort((a, b) => a.at - b.at).at(-1);
    if (w !== 'future' && c) { const d = F.walletBalance(S, x.id, T, o.today); const diff = (F.walletStateDiff(S, x.id, c.id)); return [esc(x.name), $(diff?.expected), $(c.v), $(diff?.diff ?? 0), diff && diff.diff === 0 ? 'Matches' : diff?.later ? 'Left for later' : 'Not explained yet']; }
    return [esc(x.name), w === 'future' ? '' : bal(o, close[i]), '', '', '']; });
  const pay = F.paymentsAt(S, T), goals = Object.values(S.goals || {}).map(g => F.goalAt(g, T));
  return section('wallets', 'Wallets and money', [
    hiddenNote(o),
    sect('Wallet balances', table(['Wallet', 'Opening (start of day)', w === 'future' ? 'Latest known' : w === 'past' ? 'Closing (end of day)' : 'Now', 'Last counted'], balRows.concat([totRow]), 'bal'),
      w === 'future' ? note('A future date: the latest known balances are printed with the date they were counted; they are not a forecast. Write the real figures on the day.') : null, legend(kinds)),
    sect(w === 'future' ? 'Spending (write it in)' : 'Spending', table(['Description', 'Category', 'Paid from', 'Amount'], spendRows, 'exp'), e && e.unsorted ? note(`${$(e.unsorted)} of it is not sorted into a category yet.`) : null),
    cols(sect('Moves between wallets (not spending)', table(['From', 'To', 'Amount'], moveRows, 'exp')), sect('Money in', table(['What', 'Into', 'Amount'], incRows, 'exp'))),
    sect('Evening check', table(['Wallet', 'Expected', 'Counted', 'Difference', 'State'], recon, 'exp'), note(w === 'future' ? 'Count each wallet that evening and write the difference; explain it in the app later.' : 'Where you already counted, the count and its difference are printed. Otherwise count tonight and write them in.')),
    cols(sect('Payments this month', pay.length ? ul(pay.map(d => `${d.dueDay ? `Day ${esc(d.dueDay)} · ` : ''}${esc(d.name)} · ${$(d.amount)} · ${d.state === 'settled' ? `settled ${esc(shortDate(d.on))}` : d.state === 'settled-undated' ? 'settled (date not recorded)' : 'not settled'}`)) : none('No payments this month.')),
      sect('Savings goals', goals.length ? ul(goals.map(g => `${esc(g.name)} · ${$(g.v)} of ${$(g.target)}${o.hideAmounts ? '' : ` (${pct(g.v, g.target)})`}`)) : none('No goals.'))),
  ]);
}
function dFaith(m, o) {
  const f = m.faith, hide = wellHidden(o);
  const prayers = f.times.map(p => line(`${box(hide ? null : p.done)} <b>${esc(p.name)}</b> <span class="cb-time">${esc(hm(p.at))}</span>`));
  const habits = f.habits.length ? f.habits.map(h => line(`${box(hide ? null : h.value === 'yes' ? true : h.value === 'no' ? false : null)} ${esc(h.name)}`)) : [none('No habits set.')];
  return section('faith', 'Faith and habits', [cols(sect('Prayers (Cairo times)', ...prayers, note('Calculated times can differ from your mosque by a few minutes.')), sect('Habits', ...habits)), sect('Faith reflection', bl(o, 3))]);
}
function dRest(m, o) {
  const f = m.faith, w = m.head.when, hide = wellHidden(o), got = w !== 'future' && !hide;
  const drops = el(`<div class="cb-drops">${Array.from({ length: f.waterGoal }, (_, i) => `<span class="cb-drop${got && f.water != null && i < f.water ? ' on' : ''}"></span>`).join('')}</div>`, 7);
  return section('rest', 'Rest and well-being', [
    cols(sect('Sleep and rest', kv([['Hours slept', got ? (f.sleep != null ? `${esc(f.sleep)} h` : NR) : fill()], ['Rest or nap', fill()]])), sect('Water (optional)', drops, got && f.water != null ? note(`${esc(f.water)} of ${esc(f.waterGoal)} recorded.`) : null)),
    cols(sect('Activity', got && f.workout ? para(`${esc(f.workout.type || 'Workout')}${f.workout.done ? ' · done' : ''}`) : w === 'future' ? note(f.trainDay ? 'A training day in your plan.' : 'A rest day in your plan.') : none(hide ? 'Left out of this print.' : 'No activity recorded.'), got && f.steps != null ? para(`${n0(f.steps)} steps`) : null, bl(o, 1)),
      sect('Recovery', ratings('How recovered do you feel?'))),
    sect('General well-being', ratings('How do you feel overall?'), bl(o, 2)),
    note('Everything here is optional and only for you. Nothing here scores how you look.'),
  ]);
}
function dCareer(m, o) {
  const c = m.career, past = m.head.when === 'past', list = xs => xs.length ? ul(xs) : none('Nothing recorded yet.');
  return section('career', 'Career and learning', [
    sect('Career and learning', kv([['Career path', esc(c.track || 'Not chosen yet')], ['This week’s step', c.step ? `${box(c.step.done ? true : null)} ${esc(c.step.step)}` : 'Not set']]),
      past ? note('Course progress and skills are shown as they are now; past progress isn’t kept.') : null),
    c.learning.length ? sect('Courses and learning', table(['Course', 'Kind', 'Progress now'], c.learning.map(l => [esc(l.name), esc(l.kind || ''), l.progress != null ? `${Math.round(l.progress * 100)}%` : '']))) : null,
    cols(sect('Skills', list(c.skills.map(s => `${esc(s.name)}${s.level ? ` · level ${esc(s.level)}` : ''}`))), sect('Applications', list(c.applications.map(s => `${esc(s.name)}${s.status ? ` · ${esc(s.status)}` : ''}`)))),
    sect('Career tasks', c.tasks.length ? cat(c.tasks.map(t => line(`${box()} ${esc(t.title)}${t.date ? ` <span class="cb-time">${esc(shortDate(t.date))}</span>` : ''}`))) : none('No open career tasks.')),
    sect('What I learned today', bl(o, 3)),
  ]);
}
function dIdeas(m, o) {
  const p = t => sect(t, bl(o, 4));
  return section('ideas', 'Ideas and projects', [cols(p('Ideas'), p('Problems to solve')), cols(p('Project thoughts'), p('Improvements')), cols(p('Business thoughts'), p('Add to my Inbox'))]);
}
function dReview(m, o) {
  const w = m.head.when, T = m.head.date, r = m.review;
  const done = r ? r.done.filter(t => t.doneDate <= (w === 'past' ? T : '9999')) : [], open = r ? r.open.concat(w === 'past' ? r.done.filter(t => t.doneDate > T) : []) : [];
  const lst = (xs, on) => cat(xs.slice(0, 10).map(t => line(`${box(on)} ${esc(t.title)}`)));
  return section('review', 'Evening review', [
    sect('Accomplishments', bl(o, 3)),
    cols(sect('Completed', done.length ? lst(done, true) : w === 'future' ? bl(o, 4) : none('None recorded.')), sect('Unfinished', open.length ? lst(open, w === 'past' ? false : null) : w === 'future' ? bl(o, 4) : none('None left open.'))),
    cols(sect('Challenges', bl(o, 2)), sect('Lessons learned', bl(o, 2))),
    sect('Reflection', bl(o, 3)),
  ]);
}
function dTomorrow(m, o) {
  const T = addDays(m.head.date, 1), S = o.S, k = dayKind(S, T), p = prayerTimes(S.settings?.city, T);
  const next = Object.values(S.tasks || {}).filter(t => t && !t.deleted && !t.done && !t.dropped && !t.archived && t.date === T);
  const pay = F.paymentsAt(S, T).filter(d => d.state === 'open' && +d.dueDay >= +T.slice(8) && +d.dueDay <= +T.slice(8) + 2);
  return section('tomorrow', 'Tomorrow preparation', [sect(`Tomorrow: ${niceDate(T)}`, kv([['Kind of day', esc(k.label)], ['Fajr', esc(hm(p.Fajr))], ['Planned tasks', String(next.length)]])),
    cols(sect('Already planned', next.length ? cat(next.slice(0, 6).map(t => line(`${box()} ${esc(t.title)}`)), next.length > 6 ? note(`and ${next.length - 6} more`) : null) : none('Nothing planned yet.')), sect('Top three for tomorrow', bl(o, 3))),
    cols(sect('Prepare tonight', bl(o, 3)), sect('Payments in the next days', pay.length ? ul(pay.map(d => `Day ${esc(d.dueDay)} · ${esc(d.name)}`)) : none('None due.'))),
  ]);
}
const notesPage = (kind, title) => section('notes-' + kind, title, [raw(`<div class="cb-notes ${kind}"><h3>${esc(title)}</h3>${kind === 'lined' ? blank(36).html : '<div class="cb-paper"></div>'}</div>`, 250)], { own: true });

const DAILY_FN = { checkin: dCheckin, schedule: dSchedule, priorities: dPriorities, tasks: dTasks, wallets: dWallets, faith: dFaith, rest: dRest, career: dCareer, ideas: dIdeas, review: dReview, tomorrow: dTomorrow };
function daySections(S, T, today, o) {
  const m = dayModel(S, T, today), oo = { ...o, S, today }, keys = pickSections(o.sections || o.pages, DAILY, MODES[o.mode || 'standard'].daily);
  const out = [section('head', 'Day', [hero(m, oo)])];
  for (const k of keys) {
    if (k.startsWith('notes-')) { const kind = k.slice(6); for (let i = 0; i < Math.max(1, Math.min(10, +o.notesPages || 1)); i++) out.push(notesPage(kind, kind === 'lined' ? 'Notes' : kind === 'grid' ? 'Notes (grid)' : 'Notes (blank)')); continue; }
    out.push(DAILY_FN[k](m, oo));
  }
  return out;
}
export function dailyBook(S, T, today, o = {}) {
  const pages = pack(daySections(S, T, today, o), { qr: !!o.qr, measure: o.measure, scale: o.scale || 1, pad: o.mode === 'compact' ? null : 'Notes' });
  return { pages, html: frame(pages, { book: niceDate(T), subtitle: `${T} · printed ${o.printedAt || today}`, qr: o.qr ? o.qrSvg?.(appLink(o.base, 'day', T)) : '' }) };
}

// ---------- the weekly book
function weekSections(S, T, today, o) {
  const from = weekStart(T), to = addDays(from, 6), P = F.periodFacts(S, from, to, today), $ = money(o);
  const kindW = from > today ? 'plan' : to < today ? 'review' : 'current', keys = pickSections(o.sections, WEEKLY, MODES[o.mode || 'standard'].weekly);
  const tasks = Object.values(S.tasks || {}).filter(t => t && !t.deleted && !t.dropped && !(t.archived && !t.done));
  const onDay = d => tasks.filter(t => (t.done && t.doneDate ? t.doneDate === d : t.date === d));
  const st = (t, d) => box(t.done && t.doneDate && t.doneDate <= today ? true : d < today ? false : null);
  const head = el(`<div class="cb-hero"><div><h1>Week of ${esc(niceDate(from))}</h1><p class="cb-sub">${esc(shortDate(from))} to ${esc(shortDate(to))} · ${kindW === 'plan' ? 'plan for the week: results are unknown until the days pass' : kindW === 'review' ? 'review of the week' : `this week so far, up to ${esc(shortDate(today))}`}</p></div></div>`, 18);
  const pri = S.weeks?.[from]?.priorities || [];
  const out = [section('w-head', 'Week', [head, sect('Main objectives', pri.length ? el(`<ol class="cb-ol">${pri.map(x => `<li>${esc(x)}</li>`).join('')}</ol>`, pri.length * MM.li) : null, bl(o, Math.max(0, 3 - pri.length)))])];
  const dayCell = d => `<b>${esc(DOW3[dow(d)])} ${+d.slice(8)}</b>`;
  const B = {
    'w-calendar': () => section('w-calendar', 'Seven-day calendar', [sect('Seven-day calendar', table(['Day', 'Kind', 'Tasks', 'Events and notes'], P.days.map(d => [dayCell(d), esc(dayKind(S, d).label), onDay(d).slice(0, 4).map(t => `${st(t, d)} ${esc(t.title)}`).join('<br>') + (onDay(d).length > 4 ? `<br><span class="cb-note">and ${onDay(d).length - 4} more</span>` : ''), '']), 'cal'))]),
    'w-days': () => section('w-days', 'Daily priorities', [sect('Daily priorities and commitments', table(['Day', 'Main priority', 'Also', 'Payments and reminders'], P.days.map(d => { const ts = onDay(d), main = ts.find(t => t.main), sec = ts.filter(t => (t.second || t.priority === 'high') && t !== main).slice(0, 2);
      const pay = F.paymentsAt(S, d).filter(x => +x.dueDay === +d.slice(8)).map(x => `Pay ${esc(x.name)}`), rem = ts.filter(t => t.reminder && !t.done).map(t => `${esc(t.reminder)} ${esc(t.title)}`);
      return [dayCell(d), main ? `${st(main, d)} ${esc(main.title)}` : '', sec.map(t => `${st(t, d)} ${esc(t.title)}`).join('<br>'), [...pay, ...rem].join('<br>')]; }), 'cal'))]),
    'w-projects': () => { const ps = P.projects.filter(p => p.status !== 'archived');
      return section('w-projects', 'Project milestones', [sect('Project milestones', ps.length ? table(['Project', 'Target date', 'Done this week', 'Done of all', 'Status'], ps.map(p => [esc(p.name), p.target ? esc(shortDate(p.target)) + (p.target >= from && p.target <= to ? ' <b>(this week)</b>' : '') : '—', from > today ? UNK : String(p.doneIn), `${p.done} of ${p.all}`, esc(p.status || '')])) : none('No projects.'), bl(o, 2))]); },
    'w-results': () => section('w-results', 'Planned and completed', [sect('Planned and completed tasks', statsTable(P.tasks, o, kindW === 'plan' ? 'future' : 'past'), note(kindW === 'plan' ? 'Planned only; nothing is done yet.' : 'Each task is counted once, in one row, so the done figure can never be larger than the tasks it comes from.')),
      kindW === 'plan' ? null : sect('Tasks done each day', bars(P.perDay.map(p => ({ ...p, v: p.done, label: DOW3[dow(p.date)] })), { unit: 'tasks', yTitle: 'Tasks done', xTitle: 'Day', missing: 'a day that hasn’t happened yet' }))]),
    'w-unfinished': () => { const un = tasks.filter(t => !t.done && t.date && t.date <= (to < today ? to : today) && (t.first || t.date) <= to);
      return section('w-unfinished', 'Unfinished tasks', [sect('Unfinished tasks and rescheduling', un.length ? table(['Task', 'Planned for', 'Waited', 'Move to'], un.slice(0, 30).map(t => [esc(t.title), esc(shortDate(t.date)), t.first && t.first < today ? `${diffDays(t.first, today)} days` : '', fill()])) : none(kindW === 'plan' ? 'The week hasn’t started yet.' : 'Nothing left unfinished.'), note('Write the new date, then move it in the app. Printing moves nothing.'))]); },
    'w-money': () => { const M = P.money, ws = (S.settings?.wallets || []).filter(x => !x.archived);
      if (!M.known) return section('w-money', 'Wallets and spending', [sect('Wallets and spending', none('The week hasn’t started yet: spending and closing balances are unknown.'), ws.length ? table(['Wallet', 'Latest known', 'Last counted'], ws.map(x => { const b = F.walletBalance(S, x.id, from, today); return [esc(x.name), bal(o, b), esc(b.countedOn ? shortDate(b.countedOn) : 'never')]; })) : null, ws.length ? legend(['estimated']) : null)]);
      const wl = M.wallets;
      return section('w-money', 'Wallets and spending', [hiddenNote(o), sect('Wallets and spending', kv([['Spent', $(M.spent) + (M.partial ? ` (up to ${esc(shortDate(M.end))})` : '')], ['Money in', $(M.income)], ['Moved between wallets (not spending)', wl ? $(wl.transfers.total) : '—']]),
        wl ? table(['Wallet', 'Start of week', M.partial ? 'Now' : 'End of week'], wl.closing.map((b, i) => [esc(b.name), bal(o, wl.opening?.[i]), bal(o, b)])) : null, wl ? legend([...(wl.opening || []), ...wl.closing].map(b => b.kind)) : null),
        o.hideAmounts ? null : sect('Spending each day', bars(P.perDay.map(p => ({ ...p, v: p.spent, label: DOW3[dow(p.date)] })), { unit: 'EGP', yTitle: 'Spent', xTitle: 'Day', missing: 'a day that hasn’t happened yet' })),
        wl && wl.spending.byCategory.length ? sect('By category', hbars(wl.spending.byCategory.map(x => ({ name: catName(x), v: x.v })), { hide: o.hideAmounts, unit: 'EGP' })) : null]); },
    'w-habits': () => { const rec = d => (d <= today && !wellHidden(o) ? S.days?.[d] : null), days = P.days;
      const grid = rows => table(['', ...days.map(d => `${DOW3[dow(d)]} ${+d.slice(8)}`)], rows.map(([k, f]) => [`<b>${esc(k)}</b>`, ...days.map(f)]), 'grid');
      return section('w-habits', 'Faith, habits and rest', [sect('Prayers', grid(['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'].map(p => [p, d => box(rec(d) ? (rec(d).prayers || []).includes(p) : null)]))),
        Object.keys(S.settings?.habits || {}).length ? sect('Habits', grid(Object.entries(S.settings.habits).map(([k, n]) => [n, d => box(rec(d)?.habits?.[k] === 'yes' ? true : rec(d)?.habits?.[k] === 'no' ? false : null)]))) : null,
        sect('Rest and activity', grid([['Sleep (h)', d => rec(d)?.sleep != null ? esc(rec(d).sleep) : ''], ['Steps', d => rec(d)?.steps != null ? n0(rec(d).steps) : ''], ['Workout', d => box(rec(d) ? !!rec(d).workout?.done : null)]])),
        note(wellHidden(o) ? 'Recorded values are left out of this print.' : 'An empty box means nothing was recorded (or the day hasn’t come), not a miss.')]); },
    'w-career': () => section('w-career', 'Career and learning', [cols(sect('Career tasks done', P.career.done.length ? cat(P.career.done.slice(0, 8).map(t => line(`✓ ${esc(t.title)}`))) : none(kindW === 'plan' ? 'The week hasn’t started yet.' : 'None this week.')), sect('Career steps done', P.career.steps.length ? cat(P.career.steps.map(s => line(`✓ ${esc(s.step)}`))) : none('None recorded.'))),
      sect('Learning', P.career.learning.filter(l => l.status !== 'done').length ? table(['Course', 'Progress now'], P.career.learning.filter(l => l.status !== 'done').map(l => [esc(l.name), l.progress != null ? `${Math.round(l.progress * 100)}%` : ''])) : none('Nothing in progress.'), bl(o, 1))]),
    'w-reflect': () => { const nxt = tasks.filter(t => !t.done && t.date > to && t.date <= addDays(to, 7));
      return section('w-reflect', 'Reflection and next week', [cols(sect('What went well', bl(o, 4)), sect('What to change', bl(o, 4))), sect('Next week’s plan', nxt.length ? cat(nxt.slice(0, 5).map(t => line(`${box()} ${esc(shortDate(t.date))} · ${esc(t.title)} <span class="cb-note">(already planned)</span>`))) : null, bl(o, 3)), sect('Main objectives for next week', bl(o, 3))]); },
  };
  for (const k of keys) out.push(k === 'notes-lined' ? notesPage('lined', 'Notes') : B[k]());
  return { out, from, to };
}
export function weeklyBook(S, T, today, o = {}) {
  const { out, from, to } = weekSections(S, T, today, o), pages = pack(out, { qr: !!o.qr, measure: o.measure, scale: o.scale || 1, pad: o.mode === 'compact' ? null : 'Notes' });
  return { pages, html: frame(pages, { book: `Week of ${shortDate(from)}`, subtitle: `${from} to ${to} · printed ${o.printedAt || today}`, qr: o.qr ? o.qrSvg?.(appLink(o.base, 'week', from)) : '' }) };
}

// ---------- reports: a month, or any range of dates
const change = (a, b, fmt = n0) => a == null || b == null ? NOCMP : a === b ? 'same' : `${a > b ? '+' : '−'}${fmt(Math.abs(a - b))}`;
function balanceSeries(S, from, to, today) {
  const days = []; for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  return (S.settings?.wallets || []).filter(x => !x.archived).map(w => ({ name: w.name, pts: days.map(d => { const b = F.walletBalance(S, w.id, d, today); return { date: d, v: b.kind === 'unknown' ? null : b.v }; }) }));
}
function reportSections(S, from, to, today, o) {
  const len = diffDays(from, to) + 1, mk = from.slice(0, 7), isMonth = from.slice(8) === '01' && to === `${mk}-${String(daysInMonth(mk)).padStart(2, '0')}`;
  const pFrom = isMonth ? prevMonth(mk) + '-01' : addDays(from, -len), pTo = isMonth ? `${prevMonth(mk)}-${String(daysInMonth(prevMonth(mk))).padStart(2, '0')}` : addDays(from, -1);
  const P = F.periodFacts(S, from, to, today), Q = F.periodFacts(S, pFrom, pTo, today), $ = money(o), hide = !!o.hideAmounts, well = !wellHidden(o);
  const label = isMonth ? monthName(mk) : `${shortDate(from)} to ${shortDate(to)}, ${to.slice(0, 4)}`, prevLabel = isMonth ? monthName(pFrom.slice(0, 7)) : 'the period before';
  const keys = pickSections(o.sections, REPORT, MODES[o.mode || 'standard'].report), M = P.money, QM = Q.money, wl = M.wallets;
  const weeks = []; for (let d = weekStart(from); d <= to; d = addDays(d, 7)) weeks.push([d < from ? from : d, addDays(d, 6) > to ? to : addDays(d, 6)]);
  const obs = F.observations({ tasks: P.tasks, spendByDow: hide ? null : { days: P.spendByDow.days, avg: P.spendByDow.avg.map(x => ({ ...x, fmt: `${n0(x.v)} EGP` })) }, sleep: well ? P.sleep : null, prayers: well ? P.prayers : null, unexplained: P.unexplained }, { tasks: Q.tasks }, P.knownDays);
  const future = P.future ? note('This period hasn’t started yet, so there are no results to report. Planned tasks and payments are shown where they exist.') : P.partial ? note(`This period isn’t over: figures go up to ${esc(shortDate(today))}. Later days are unknown, not zero.`) : null;
  const cov = [['Days with tasks done', P.perDay.filter(p => p.done).length], ['Money entries', P.perDay.filter(p => p.spent).length], ['Prayers', P.prayers.days], ['Sleep', P.sleep.days], ['Steps', P.steps.days], ['Evening check-ins', P.checkins], ['Water', P.water.days]];
  const sumM = k => M.months.reduce((a, m) => a + (m[k] || 0), 0);
  const chartDay = xTitle => ({ xTitle, missing: 'a day with no record, or not reached yet' });
  const sec = {
    'r-summary': () => section('r-summary', 'Executive summary', [el(`<div class="cb-hero"><div><h1>${esc(label)}</h1><p class="cb-sub">${isMonth ? 'Monthly' : 'Period'} intelligence report · ${esc(from)} to ${esc(to)} · ${len} days</p></div></div>`, 18), future,
      sect('At a glance', kv([['Tasks done', P.future ? UNK : `${P.tasks.done} of ${P.tasks.count} (${pct(P.tasks.done, P.tasks.count)})`], ['Main priorities done', P.future ? UNK : String(P.tasks.doneTasks.filter(t => t.main).length)],
        ['Spending', M.known ? $(M.spent) : UNK], ['Other money in', M.known ? $(M.income) : UNK], ['XP earned', P.future ? UNK : n0(P.xp.total)], ['Level', P.xp.levelFrom === P.xp.levelTo ? String(P.xp.levelTo) : `${P.xp.levelFrom} → ${P.xp.levelTo}`],
        well ? ['Prayers recorded', P.prayers.days ? `${P.prayers.prayed} of ${P.prayers.possible} on ${P.prayers.days} days` : NR] : null, well ? ['Average sleep', P.sleep.avg != null ? `${P.sleep.avg} h on ${P.sleep.days} nights` : NR] : null, ['Olive tree', `${esc(P.xp.tree)} · ${P.xp.kept} weeks kept in all`]])),
      sect('Major achievements', P.tasks.doneTasks.filter(t => t.main || t.priority === 'high').length ? cat(P.tasks.doneTasks.filter(t => t.main || t.priority === 'high').slice(0, 8).map(t => line(`✓ ${esc(t.title)} <span class="cb-time">${esc(shortDate(t.doneDate))}</span>`))) : none('No main or high-priority task was finished in this period.'),
        cat(P.goals.filter(g => g.target && g.end >= g.target && g.start < g.target).map(g => line(`✓ Savings goal reached: ${esc(g.name)}`))))]),
    'r-compare': () => section('r-compare', 'Comparison', [sect(`Compared with ${prevLabel}`, table(['', label, prevLabel, 'Change'], [
      ['Tasks done', String(P.tasks.done), String(Q.tasks.done), change(P.tasks.done, Q.tasks.done)],
      ['Share of tasks done', pct(P.tasks.done, P.tasks.count), pct(Q.tasks.done, Q.tasks.count), P.tasks.count && Q.tasks.count ? `${Math.round((P.tasks.rate - Q.tasks.rate) * 100)} points` : NOCMP],
      ['XP earned', n0(P.xp.total), n0(Q.xp.total), change(P.xp.total, Q.xp.total)],
      ['Spending', M.known ? $(M.spent) : UNK, QM.known ? $(QM.spent) : UNK, hide ? HID : M.known && QM.known ? change(M.spent, QM.spent, n2) + ' EGP' : NOCMP],
      ['Other money in', M.known ? $(M.income) : UNK, QM.known ? $(QM.income) : UNK, hide ? HID : M.known && QM.known ? change(M.income, QM.income, n2) + ' EGP' : NOCMP],
      well ? ['Prayers recorded', P.prayers.days ? pct(P.prayers.prayed, P.prayers.possible) : '—', Q.prayers.days ? pct(Q.prayers.prayed, Q.prayers.possible) : '—', P.prayers.days && Q.prayers.days ? `${Math.round((P.prayers.prayed / P.prayers.possible - Q.prayers.prayed / Q.prayers.possible) * 100)} points` : NOCMP] : null,
      well ? ['Average sleep', P.sleep.avg != null ? `${P.sleep.avg} h` : '—', Q.sleep.avg != null ? `${Q.sleep.avg} h` : '—', P.sleep.avg != null && Q.sleep.avg != null ? `${change(P.sleep.avg, Q.sleep.avg, v => Math.round(v * 10) / 10)} h` : NOCMP] : null,
      well ? ['Average steps', P.steps.avg != null ? n0(P.steps.avg) : '—', Q.steps.avg != null ? n0(Q.steps.avg) : '—', P.steps.avg != null && Q.steps.avg != null ? change(P.steps.avg, Q.steps.avg) : NOCMP] : null,
      ['Workouts recorded', String(P.workouts), String(Q.workouts), change(P.workouts, Q.workouts)],
    ].filter(Boolean)), note('A dash means no record in that period; it is never counted as zero.'))]),
    'r-productivity': () => section('r-productivity', 'Productivity', [
      sect('Tasks done each day', bars(P.perDay.map(p => ({ ...p, v: p.done, label: dayLabel(p) })), { unit: 'tasks', yTitle: 'Tasks done', ...chartDay('Day of the month') })),
      cols(sect('By area: tasks done', hbars(P.byArea.map(a => ({ name: a.name, v: a.done })), { unit: 'tasks' })), sect('By area: XP earned', hbars(P.byArea.map(a => ({ name: a.name, v: a.xp })), { unit: 'XP' }))),
      cols(sect('By week', table(['Week', 'Tasks done'], weeks.map(([a, b]) => [`${esc(shortDate(a))}–${esc(shortDate(b))}`, a > today ? UNK : String(P.perDay.filter(p => p.date >= a && p.date <= b).reduce((s, p) => s + (p.done || 0), 0))]))),
        sect('By weekday', table(['Day', 'Tasks done', 'Days'], P.byDow.map(x => [esc(x.day), String(x.done), String(x.n)])))),
    ]),
    'r-tasks': () => section('r-tasks', 'Planned and completed', [sect('Planned and completed tasks', statsTable(P.tasks, o, P.future ? 'future' : 'past'), note('Each task is counted once, in one row: planned for the period, carried over from before it, added during it, done ahead of its date, or done with no date. “Moved later” means it was still open and its date is now after the period.')),
      sect('Personal and SpaceCo', table(['', 'Tasks', 'Done'], ['personal', 'work'].map(sp => { const xs = P.tasks.rows.flatMap(r => r.tasks).filter(t => (t.space || 'personal') === sp); return [sp === 'work' ? SPACES.work : 'Personal', String(xs.length), String(xs.filter(t => P.tasks.doneTasks.includes(t)).length)]; })))]),
    'r-done': () => section('r-done', 'Completed tasks', [sect('Completed tasks, listed'), ...(P.tasks.doneTasks.length ? tableBlocks(['Done on', 'Task', 'Area', 'Space'], [...P.tasks.doneTasks].sort((a, b) => a.doneDate < b.doneDate ? -1 : 1).map(t => [esc(shortDate(t.doneDate)), esc(t.title), esc(t.area || ''), esc(t.space === 'work' ? SPACES.work : 'Personal')]), '', { first: 34, more: 38, title: 'Completed tasks' }) : [none('No task was completed in this period.')])]),
    'r-projects': () => section('r-projects', 'Project progress', [sect('Project progress', P.projects.length ? table(['Project', 'Status', 'Target', 'Done in period', 'Done of all'], P.projects.map(p => [esc(p.name), esc(p.status || ''), p.target ? esc(shortDate(p.target)) : '—', String(p.doneIn), `${p.done} of ${p.all}${p.all ? ` (${pct(p.done, p.all)})` : ''}`])) : none('No projects.'),
      P.projects.some(p => p.all) ? hbars(P.projects.filter(p => p.all).map(p => ({ name: p.name, v: Math.round(p.done / p.all * 100) })), { unit: '% done' }) : null)]),
    'r-money': () => section('r-money', 'Income and spending', [hiddenNote(o), future,
      sect('Income and spending', M.known ? kv([['Month’s money (income set for the month)', $(sumM('income'))], ['Other money in', $(M.income)], ['Spending', $(M.spent)], ['Payments settled', $(sumM('paidOwn'))], ['Moved to savings', $(sumM('saved'))], wl ? ['Moved between wallets (not spending)', `${$(wl.transfers.total)} in ${wl.transfers.list.length} moves`] : null]) : none('Unknown until the period starts.'),
        M.known ? note('These come from the same calculation the Money screen uses. Moves between wallets and corrections are never counted as spending or income.') : null),
      wl && M.known ? sect('Wallets', table(['Wallet', 'Opening', M.partial ? 'Now' : 'Closing', 'Change'], wl.closing.map((b, i) => [esc(b.name), bal(o, wl.opening?.[i]), bal(o, b), hide ? HID : wl.opening?.[i]?.kind === 'unknown' || b.kind === 'unknown' ? UNK : `${change(b.v, wl.opening[i].v, n2)} EGP`])), legend([...wl.opening.map(b => b.kind), ...wl.closing.map(b => b.kind)])) : null,
      M.known && !hide && wl ? sect('Wallet balances through the period', linesChart(balanceSeries(S, from, M.end, today), { unit: 'EGP', yTitle: 'Balance at the end of each day', xTitle: `${shortDate(from)} to ${shortDate(M.end)}` })) : null,
      M.known && wl && wl.spending.byCategory.length ? sect('Spending by category', hbars(wl.spending.byCategory.map(x => ({ name: catName(x), v: x.v })), { hide, unit: 'EGP' })) : null]),
    'r-recon': () => section('r-recon', 'Reconciliation', [sect('Wallet checks and reconciliation', wl ? kv([['Wallet counts in the period', String(wl.checks.length)], ['Counts with a difference left open', String(P.unexplained.count)], ['Open difference in all', hide ? HID : `${n2(P.unexplained.total)} EGP`], ['Corrections entered', String(wl.fixes.length)], ['Spending not sorted yet', $(wl.spending.unsorted)]]) : none('Wallets are not set up.')),
      ...(wl && P.diffs.length ? tableBlocks(['Date', 'Wallet', 'Expected', 'Counted', 'Difference', 'State'], P.diffs.map(d => [esc(shortDate(d.date)), esc(d.name), $(d.expected), $(d.actual), $(d.diff), d.diff === 0 ? 'Matches' : d.later ? 'Left for later' : 'Not explained yet']), '', { first: 24, more: 36, title: 'Wallet counts' }) : [])]),
    'r-entries': () => { const ents = []; for (const d of P.days.filter(d => d <= today)) { const e = F.dayEntries(S, d, today); if (!e) continue; for (const x of e.spends) ents.push([esc(shortDate(d)), 'Spent', esc(x.n), esc(x.wallet), $(x.a)]); for (const x of e.incomes) ents.push([esc(shortDate(d)), 'Money in', esc(x.n), esc(x.wallet), $(x.a)]); for (const x of e.moves) ents.push([esc(shortDate(d)), 'Moved', `${esc(x.from)} → ${esc(x.to)}`, '', $(x.a)]); }
      return section('r-entries', 'Money entries', [sect('Every money entry'), ...(ents.length ? tableBlocks(['Date', 'Kind', 'What', 'Wallet', 'Amount'], ents, 'exp', { first: 34, more: 38, title: 'Money entries' }) : [none('No entries.')])]); },
    'r-savings': () => section('r-savings', 'Savings and payments', [sect('Savings goals', P.goals.length ? table(['Goal', 'Start', 'End', 'Added', 'Target'], P.goals.map(g => [esc(g.name), $(g.start), M.known ? $(g.end) : UNK, M.known ? $(g.added) : UNK, $(g.target)])) : none('No goals.'), P.goals.length ? note('Goal balances are worked out from the moves dated within the period.') : null),
      sect('Payments', P.paid.length ? table(['Month', 'Payment', 'Amount', 'State'], P.paid.map(x => [esc(x.mk), esc(x.name), $(x.amount), esc(x.state) + (x.on ? ` ${esc(shortDate(x.on))}` : '')])) : none('No payments in this period.'))]),
    'r-patterns': () => section('r-patterns', 'Spending patterns', [hiddenNote(o), hide ? none('Spending patterns are left out while amounts are hidden.') : null,
      !hide && M.known ? sect('Spending each day', bars(P.perDay.map(p => ({ ...p, v: p.spent, label: dayLabel(p) })), { unit: 'EGP', yTitle: 'Spent', ...chartDay('Day of the month') })) : null,
      !hide && M.known ? cols(sect('Average on each weekday', table(['Day', 'Average spent', 'Days'], P.spendByDow.avg.map(x => [esc(x.day), x.n ? `${n0(x.v)} EGP` : '—', String(x.n)]))), sect('Largest expenses', P.top.length ? table(['Date', 'What', 'Amount'], P.top.map(x => [esc(shortDate(x.date)), esc(x.n), `${n2(x.a)} EGP`])) : none('None.'))) : null,
      wl ? sect('Differences not explained yet', P.diffs.filter(d => d.diff !== 0).length ? ul(P.diffs.filter(d => d.diff !== 0).map(d => `${esc(shortDate(d.date))} · ${esc(d.name)} · ${$(d.diff)}${d.later ? ' · left for later' : ''}`)) : none('None: every count matched or was explained.')) : null]),
    'r-faith': () => section('r-faith', 'Faith and habits', !well ? [sect('Faith and habits', none('Left out of this print.'))] : [
      sect('Prayers recorded each day', bars(P.perDay.map(p => ({ ...p, v: p.prayers, label: dayLabel(p) })), { unit: 'of 5', yTitle: 'Prayers marked', ...chartDay('Day of the month') })),
      cols(sect('Each prayer', table(['Prayer', 'Marked', 'Days recorded'], P.prayers.perPrayer.map(x => [esc(x.name), String(x.n), String(x.of)]))), sect('Habits', P.habits.length ? table(['Habit', 'Kept', 'Not kept', 'Recorded'], P.habits.map(h => [esc(h.name), String(h.yes), String(h.no), `${h.recorded} of ${P.knownDays}`])) : none('No habits set.'))),
      note('Days with no record are left out, never counted as missed.')]),
    'r-rest': () => section('r-rest', 'Rest and well-being', !well ? [sect('Rest and well-being', none('Left out of this print.'))] : [
      kv([['Average sleep', P.sleep.avg != null ? `${P.sleep.avg} h on ${P.sleep.days} nights` : NR], ['Average steps', P.steps.avg != null ? `${n0(P.steps.avg)} on ${P.steps.days} days` : NR], ['Workouts recorded', String(P.workouts)], ['Water', P.water.avg != null ? `${P.water.avg} glasses a day on ${P.water.days} days` : NR], ['Evening check-ins', String(P.checkins)]]),
      sect('Sleep each night', bars(P.perDay.map(p => ({ ...p, v: p.sleep, label: dayLabel(p) })), { unit: 'hours', yTitle: 'Sleep', fmt: v => String(Math.round(v * 10) / 10), ...chartDay('Night (day of the month)') })),
      P.steps.days ? sect('Steps each day', bars(P.perDay.map(p => ({ ...p, v: p.steps, label: dayLabel(p) })), { unit: 'steps', yTitle: 'Steps', ...chartDay('Day of the month') })) : null,
      note('Only the records you chose to keep. Nothing here is medical advice, and nothing scores how you look.')]),
    'r-career': () => section('r-career', 'Career and learning', [cols(sect('Career tasks done', P.career.done.length ? cat(P.career.done.slice(0, 10).map(t => line(`✓ ${esc(t.title)}`))) : none('None in this period.')), sect('Career steps done', P.career.steps.length ? cat(P.career.steps.map(s => line(`✓ ${esc(s.step)}`))) : none('None recorded.'))),
      sect('Courses and learning', P.career.learning.length ? table(['Course', 'Status', 'Progress now'], P.career.learning.map(l => [esc(l.name), esc(l.status || ''), l.progress != null ? `${Math.round(l.progress * 100)}%` : ''])) : none('Nothing recorded.'), note('Course progress is shown as it is now; past progress isn’t kept.')),
      cols(sect('Skills', P.career.items.filter(x => x.kind === 'skill').length ? cat(P.career.items.filter(x => x.kind === 'skill').map(x => line(`${esc(x.name)}${x.level ? ` · level ${esc(x.level)}` : ''}`))) : none('None recorded.')), sect('Still to do', P.career.open.length ? cat(P.career.open.slice(0, 6).map(t => line(`${box()} ${esc(t.title)}`))) : none('Nothing open.')))]),
    'r-level': () => section('r-level', 'XP and level', [kv([['Level', P.xp.levelFrom === P.xp.levelTo ? String(P.xp.levelTo) : `${P.xp.levelFrom} → ${P.xp.levelTo}`], ['XP earned in the period', n0(P.xp.total)], ['Olive tree', `${esc(P.xp.tree)} · ${P.xp.kept} weeks kept in all`]]),
      sect('XP each day', bars(P.perDay.map(p => ({ ...p, v: p.xp, label: dayLabel(p) })), { unit: 'XP', yTitle: 'XP earned', ...chartDay('Day of the month') })),
      sect('Badges', o.badges?.length ? cat(o.badges.map(b => line(`✓ ${esc(b)}`))) : none('No badges listed for this print.'))]),
    'r-countdown': () => { const cd = S.settings?.countdown, a = cd ? service(cd, S.settings.longDays || [], from) : null, b = cd ? service(cd, S.settings.longDays || [], to) : null, nx = b?.milestones.find(m => m.date && m.date > to);
      return section('r-countdown', 'Countdown', [sect('Countdown progress', a && b ? kv([['Countdown', esc(cd.label || 'Countdown')], ['Days left at the start', String(a.left)], ['Days left at the end', String(b.left)], ['Progress', `${Math.round(a.pc * 100)}% → ${Math.round(b.pc * 100)}%`], ['Next milestone', nx ? `${nx.p}% on ${esc(shortDate(nx.date))}` : '—']]) : none('No countdown set.'))]); },
    'r-data': () => section('r-data', 'Data completeness', [sect('Data completeness', table(['Record', 'Days with a record', 'Share of days so far'], cov.map(([k, v]) => [esc(k), `${v} of ${P.knownDays}`, pct(v, P.knownDays)])), note(`${P.knownDays} of the ${len} days have happened. Missing records are shown as missing, never as zero.`)),
      sect('How figures are worked out', ul(['Spending, income and savings use the same calculation as the Money screen. Moves between wallets and corrections are never spending or income.',
        'Balances are marked C counted, R reconciled (matches or explained), K calculated (last count plus later entries), E estimated (latest known, for a date not reached).',
        'Each task is counted once, in one row, so the done figure can never exceed the tasks it comes from.', 'Averages use only the days with a record.', 'Level and XP are as they stood at the end of the period.', 'Amounts are in Egyptian pounds (EGP).'])),
      F.verifyMoney(S, from, to, today).length ? note('<b>Check:</b> some money figures did not match the app’s own calculation; look at them in the app before relying on this print.') : note('Check: every money total on these pages matched the app’s own calculation when this was printed.')]),
    'r-observe': () => { const sug = F.suggestions(S, to, today), list = obs.list.filter(x => !(hide && x.money));
      return section('r-observe', 'Observations', [sect('Observations', list.length ? cat(list.map(x => cat(para(esc(x.text)), note(`Based on: ${esc(x.evidence)}`)))) : none('Not enough records for observations.'), obs.short.length ? note(`Not enough records to say more about: ${esc(obs.short.join('; '))}.`) : null),
        sect('Suggested priorities for the next period', sug.length ? ul(sug.map(x => `${esc(x.text)} · <span class="cb-note">${esc(x.why)}${x.amount && !hide ? `; about ${n0(x.amount)} EGP ${esc(x.amountLabel)}` : ''}</span>`)) : none('No suggestions from the records.'), note('Suggestions come from your own records (open tasks, project dates and goals). They are not decisions.'))]); },
    'r-reflect': () => section('r-reflect', 'Reflection', [cols(sect('What worked', bl(o, 5)), sect('What needs to change', bl(o, 5))), sect('Remaining objectives', bl(o, 3)), cols(sect('Career priorities', bl(o, 3)), sect('Money plan', bl(o, 3))), sect('Personal goals for the next period', bl(o, 4))]),
  };
  const JOIN = new Set(['r-compare', 'r-projects', 'r-savings', 'r-countdown']);
  return { out: keys.map(k => ({ ...sec[k](), newPage: !JOIN.has(k) })), label };
}
export function rangeReport(S, from, to, today, o = {}) {
  if (!(from <= to)) throw new Error('Pick a start date on or before the end date.');
  if (diffDays(from, to) > 370) throw new Error('Pick a range of up to a year.');
  const r = reportSections(S, from, to, today, o), pages = pack(r.out, { qr: !!o.qr, measure: o.measure, scale: o.scale || 1, pad: o.mode === 'compact' ? null : 'Notes' });
  return { pages, html: frame(pages, { book: `${r.label} report`, subtitle: `${from} to ${to} · printed ${o.printedAt || today}`, qr: o.qr ? o.qrSvg?.(appLink(o.base, 'month', from.slice(0, 7))) : '' }) };
}
export function monthlyReport(S, mk, today, o = {}) { return rangeReport(S, mk + '-01', `${mk}-${String(daysInMonth(mk)).padStart(2, '0')}`, today, o); }

/** A custom booklet: days, optionally with their week and a report, in one numbered book. */
export function customBook(S, parts, today, o = {}) {
  const secs = [];
  for (const x of parts) {
    if (x.kind === 'day') secs.push(...daySections(S, x.date, today, o).map(s => ({ ...s, title: `${shortDate(x.date)} · ${s.title}` })));
    else if (x.kind === 'week') secs.push(...weekSections(S, x.date, today, o).out.map(s => ({ ...s, title: `Week · ${s.title}` })));
    else { const from = x.from || x.mk + '-01', to = x.to || `${x.mk}-${String(daysInMonth(x.mk)).padStart(2, '0')}`; secs.push(...reportSections(S, from, to, today, o).out.map(s => ({ ...s, title: `Report · ${s.title}` }))); }
  }
  const pages = pack(secs, { measure: o.measure, scale: o.scale || 1, pad: o.mode === 'compact' ? null : 'Notes' });
  return { pages, html: frame(pages, { book: 'Custom booklet', subtitle: `printed ${o.printedAt || today}`, qr: '' }) };
}
