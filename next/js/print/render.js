// Level 27 Command Book: A4 pages in black and white, from print/model.js. No DOM here, so tests and the PDF samples
// use the same HTML the app prints. Each page has a fixed amount of room; long lists continue on extra pages, so
// nothing is cut off. Amounts can be hidden before printing. Facts and blanks are never mixed: a blank line is a blank.
import { esc } from '../ui/dom.js';
import { hm, shortDate, niceDate, DOW3, addDays, monthName } from '../core/time.js';
import { catOf } from '../calc/money.js';
import { dayModel, weekModel, monthModel, appLink, SPACES } from './model.js';

export const PAGES = [
  ['command', 'Daily command center'], ['execution', 'Personal and work execution'], ['money', 'Financial command center'],
  ['faith', 'Faith, habits and well-being'], ['career', 'Career and learning'], ['review', 'Evening review'], ['ideas', 'Ideas and brainstorming'],
];
export const DEFAULT_PAGES = ['command', 'execution', 'money', 'faith', 'career', 'review'];
const ROWS = { first: 22, more: 34 }; // task rows on the execution page, then on each continuation page

const n0 = v => Math.round(+v || 0).toLocaleString('en-US');
const n2 = v => (Math.round((+v || 0) * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });
export function money(o) { return v => o.hideAmounts ? '••••' : v == null ? '' : `${n2(v)} EGP`; }
const box = (on = null) => `<span class="cb-box${on === true ? ' on' : on === false ? ' off' : ''}">${on === true ? '✓' : on === false ? '–' : ''}</span>`;
const blank = (n, cls = '') => Array.from({ length: n }, () => `<div class="cb-line blank ${cls}">&nbsp;</div>`).join('');
const sect = (title, body, cls = '') => `<section class="cb-sec ${cls}"><h3>${esc(title)}</h3>${body}</section>`;
const kv = (rows) => `<dl class="cb-kv">${rows.filter(Boolean).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('')}</dl>`;
const none = t => `<p class="cb-none">${esc(t)}</p>`;
const table = (head, rows, cls = '') => `<table class="cb-t ${cls}"><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
const chunk = (xs, first, more) => { const out = [xs.slice(0, first)]; for (let i = first; i < xs.length; i += more) out.push(xs.slice(i, i + more)); return out; };
const pct = (a, b) => b ? `${Math.round(a / b * 100)}%` : '—';
const val = (v, unit = '') => v == null ? '<span class="cb-miss">not recorded</span>' : esc(String(v)) + unit;

// ---------- charts: grayscale SVG, labelled, never relying on colour
const GRAY = ['#000', '#555', '#999', '#ccc'];
export function bars(pts, { h = 90, w = 640, label = x => x, fmt = n0, missing = 'no record' } = {}) {
  const max = Math.max(1, ...pts.map(p => +p.v || 0)), bw = w / Math.max(1, pts.length), step = Math.ceil(pts.length / 16);
  const out = pts.map((p, i) => { const x = i * bw + 2, v = p.v == null ? null : +p.v, bh = v ? Math.max(1, (v / max) * (h - 24)) : 0;
    return (v == null ? `<line x1="${x}" x2="${x + bw - 4}" y1="${h - 14}" y2="${h - 14}" class="m"/>` : `<rect x="${x}" y="${h - 14 - bh}" width="${Math.max(1, bw - 4)}" height="${bh}" fill="#777"/>`)
      + (i % step === 0 ? `<text x="${x + (bw - 4) / 2}" y="${h - 3}" text-anchor="middle">${esc(label(p))}</text>` : ''); });
  return `<svg class="cb-chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="Bar chart, highest ${esc(fmt(max))}"><text x="0" y="9" class="ax">max ${esc(fmt(max))}</text>${out.join('')}<line x1="0" x2="${w}" y1="${h - 14}" y2="${h - 14}" class="base"/></svg>${pts.some(p => p.v == null) ? `<p class="cb-note">A thin line means ${esc(missing)}, not zero.</p>` : ''}`;
}
export function hbars(items, { fmt = n0, w = 640 } = {}) {
  const max = Math.max(1, ...items.map(x => +x.v || 0));
  return `<div class="cb-hb">${items.map(x => `<div class="r"><span class="k">${esc(x.name)}</span><span class="b"><i style="width:${Math.round((+x.v || 0) / max * 100)}%"></i></span><span class="v">${esc(fmt(x.v))}</span></div>`).join('')}</div>`;
}
export function lines(series, { h = 120, w = 640, fmt = n0 } = {}) {
  const all = series.flatMap(s => s.pts.map(p => +p.v || 0)), max = Math.max(1, ...all), min = Math.min(0, ...all), n = Math.max(1, (series[0]?.pts.length || 1) - 1);
  const y = v => h - 16 - ((v - min) / (max - min || 1)) * (h - 26), dash = ['', '6 3', '2 3', '10 3 2 3'];
  const paths = series.map((s, i) => `<polyline fill="none" stroke="${GRAY[Math.min(i, 2)]}" stroke-width="1.6" ${dash[i % 4] ? `stroke-dasharray="${dash[i % 4]}"` : ''} points="${s.pts.map((p, j) => `${(j / n * w).toFixed(1)},${y(+p.v || 0).toFixed(1)}`).join(' ')}"/>`);
  const legend = series.map((s, i) => `<span class="lg"><svg width="26" height="8"><line x1="0" x2="26" y1="4" y2="4" stroke="${GRAY[Math.min(i, 2)]}" stroke-width="1.6" ${dash[i % 4] ? `stroke-dasharray="${dash[i % 4]}"` : ''}/></svg>${esc(s.name)}</span>`).join('');
  return `<svg class="cb-chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="Line chart"><text x="0" y="9" class="ax">max ${esc(fmt(max))}</text>${paths.join('')}<line x1="0" x2="${w}" y1="${h - 16}" y2="${h - 16}" class="base"/></svg><div class="cb-legend">${legend}</div>`;
}

// ---------- page frame
const page = (key, title, body) => ({ key, title, body });
function frame(pages, { book, subtitle, qr, o }) {
  const N = pages.length;
  return `<div class="cb-book">${pages.map((p, i) => `<section class="cb-page" data-page="${esc(p.key)}">
    <header class="cb-head"><span class="cb-brand">LEVEL 27 · COMMAND BOOK</span><span class="cb-ptitle">${esc(book)} · ${esc(p.title)}</span></header>
    <div class="cb-body">${p.body}</div>
    <footer class="cb-foot"><span>${esc(subtitle)}</span>${i === 0 && qr ? `<span class="cb-qr">${qr}</span>` : ''}<span>Page ${i + 1} of ${N}</span></footer></section>`).join('')}</div>`;
}

// ---------- the daily book
function taskRow(t, when) {
  const state = when === 'past' ? box(t.done ? true : false) : box(t.done ? true : null);
  return [state, `${esc(t.title)}${t.main ? ' <b>(main)</b>' : ''}`, esc(t.priority || ''), t.date ? esc(shortDate(t.date)) : '', esc(t.projectName || '')];
}
function pCommand(m, o, M) {
  const h = m.head, k = h.kind.key, t = m.tasks, cd = h.countdown;
  const adapt = k === 'long' ? '<p class="cb-adapt">Long day: keep it to the essentials. One main priority is enough.</p>'
    : k === 'free' ? '<p class="cb-adapt">Free day: rest, family and faith come first. Anything else is optional.</p>'
    : '<p class="cb-adapt">SpaceCo day: work tasks first, personal tasks in the gaps.</p>';
  const reminders = [...t.list.filter(x => x.reminder && !x.done).map(x => `${esc(x.reminder)} · ${esc(x.title)}`), ...m.money.unpaid.filter(d => d.dueDay && +d.dueDay - +h.date.slice(8) <= 3).map(d => `Payment due on day ${esc(d.dueDay)}: ${esc(d.name)}`)];
  const dead = t.upcoming.slice(0, 6).map(x => `${esc(shortDate(x.date))} · ${esc(x.title)}`);
  return page('command', 'Daily command center', `
    <div class="cb-hero"><div><h1>${esc(h.nice)}</h1><p class="cb-sub">${esc(h.kind.label)}${h.when === 'future' ? ' · planned ahead' : h.when === 'past' ? ' · as recorded' : ''}</p></div>
      ${cd ? `<div class="cb-cd"><b>${esc(cd.left)}</b><span>days left · ${esc(cd.label)}</span><span>${esc(cd.pc)}% · ${esc(cd.blocksLeft)} blocks left${cd.next ? ` · ${esc(cd.next.p)}% on ${esc(shortDate(cd.next.date))}` : ''}</span></div>` : ''}</div>
    ${adapt}
    ${h.level ? `<p class="cb-meta">Level ${esc(h.level.level)} · ${n0(h.level.xp)} XP${h.when === 'past' ? ` · ${n0(h.level.today)} XP that day` : ''}</p>` : ''}
    ${sect('Main priority', `<div class="cb-line big">${box(t.main?.done ? true : h.when === 'past' && t.main ? false : null)} ${esc(t.main?.title || '')}</div>`)}
    ${sect('Secondary priorities', (t.second.length ? t.second.slice(0, 3).map(x => `<div class="cb-line">${box(x.done ? true : h.when === 'past' ? false : null)} ${esc(x.title)}</div>`).join('') : '') + blank(Math.max(0, (k === 'long' ? 1 : 3) - t.second.length)))}
    ${h.week.length ? sect('This week’s priorities', `<ol class="cb-ol">${h.week.map(x => `<li>${esc(x)}</li>`).join('')}</ol>`) : ''}
    <div class="cb-cols">${sect('Important reminders', reminders.length ? `<ul class="cb-ul">${reminders.slice(0, 6).map(x => `<li>${x}</li>`).join('')}</ul>` : none('None set for this day.') + blank(2))}
    ${sect('Upcoming deadlines (7 days)', dead.length ? `<ul class="cb-ul">${dead.map(x => `<li>${x}</li>`).join('')}</ul>` : none('Nothing due in the next 7 days.'))}</div>
    ${sect('Meetings and events', (o.events?.length ? `<ul class="cb-ul">${o.events.map(e => `<li>${esc(e.time || '')} ${esc(e.title)}</li>`).join('')}</ul>` : none('No calendar is connected yet. Write them in:')) + blank(3))}
    ${sect('Notes', blank(k === 'long' ? 6 : 5))}
    ${o.suggestions?.length ? sect('Suggestions (optional, not facts)', `<ul class="cb-ul">${o.suggestions.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`) : ''}`);
}
function pExecution(m, o) {
  const w = m.head.when, proj = Object.fromEntries(m.tasks.projects.map(p => [p.id, p.name]));
  const withP = xs => xs.map(t => ({ ...t, projectName: proj[t.project] || '' }));
  const groups = o.combine ? [['Tasks', withP(m.tasks.list)]] : [['Personal', withP(m.tasks.list.filter(t => (t.space || 'personal') === 'personal'))], [SPACES.work, withP(m.tasks.list.filter(t => t.space === 'work'))]];
  const rows = groups.flatMap(([g, xs]) => [{ head: g }, ...(xs.length ? xs : [{ empty: true }])]);
  if (o.unfinished !== false && m.tasks.overdue.length) rows.push({ head: w === 'future' ? 'Still open as of now (may be done before then)' : 'Still open from earlier days' }, ...withP(m.tasks.overdue));
  const cells = r => r.head ? `<tr class="g"><th colspan="5">${esc(r.head)}</th></tr>` : r.empty ? `<tr><td colspan="5" class="cb-none">No tasks planned.</td></tr>` : `<tr>${taskRow(r, w).map(c => `<td>${c}</td>`).join('')}</tr>`;
  const parts = chunk(rows, ROWS.first, ROWS.more), pages = [];
  parts.forEach((part, i) => {
    const last = i === parts.length - 1, room = (i ? ROWS.more : ROWS.first) - part.length;
    const blanks = last ? Math.max(3, Math.min(8, room)) : 0;
    const up = last && o.upcoming !== false && m.tasks.upcoming.length ? sect('Due in the next 7 days', `<ul class="cb-ul cols2">${m.tasks.upcoming.slice(0, 10).map(t => `<li>${esc(shortDate(t.date))} · ${esc(t.title)}</li>`).join('')}</ul>`) : '';
    const proj2 = last && i === 0 && m.tasks.projects.length ? sect('Projects', `<ul class="cb-ul">${m.tasks.projects.slice(0, 5).map(p => `<li>${esc(p.name)}${p.target ? ` · target ${esc(shortDate(p.target))}` : ''}</li>`).join('')}</ul>`) : '';
    pages.push(page('execution', i ? 'Execution (continued)' : 'Personal and work execution', `
      <table class="cb-t tasks"><thead><tr><th class="c">${w === 'past' ? 'Done' : ''}</th><th>Task</th><th>Priority</th><th>Due</th><th>Project</th></tr></thead><tbody>
      ${part.map(cells).join('')}${Array.from({ length: blanks }, () => `<tr class="blank"><td>${box()}</td><td></td><td></td><td></td><td></td></tr>`).join('')}</tbody></table>
      ${w === 'past' ? '<p class="cb-note">✓ done that day · – not done.</p>' : ''}${up}${proj2}`));
  });
  return pages;
}
function pMoney(m, o) {
  const $ = money(o), mw = m.money.wallets, w = m.head.when;
  const walletsTable = !mw ? none('Wallets are not set up. Money left this month: ' + (m.money.left ? $(m.money.left.value) : 'not set') + '.')
    : table(['Wallet', w === 'future' ? 'Latest known' : 'Opening', w === 'past' ? 'Closing (recorded)' : 'Expected closing', 'Actual closing', w === 'future' ? 'Counted on' : 'Last counted'],
      mw.list.map(x => [esc(x.name), w === 'future' ? $(x.current) : $(x.opening), w === 'future' ? '' : $(x.current), w === 'past' && x.counted != null ? $(x.counted) : '<span class="cb-fill"></span>', esc(x.lastCounted ? shortDate(x.lastCounted) : 'never')])
      .concat([['<b>Total</b>', w === 'future' ? `<b>${$(mw.total)}</b>` : '', w === 'future' ? '' : `<b>${$(mw.total)}</b>`, '<span class="cb-fill"></span>', '']]));
  const futureNote = mw && w === 'future' ? `<p class="cb-note">Future date: these are the latest balances you counted${mw.latestCount ? ` (last count ${esc(shortDate(mw.latestCount))})` : ''}, not a forecast. Write the real figures on the day.</p>` : '';
  const spends = w === 'future' ? [] : [...(mw?.day?.spends || []), ...m.money.legacy.map(s => ({ ...s, legacy: true }))];
  const wName = id => mw?.list.find(x => x.id === id)?.name || 'Not specified';
  const expRows = spends.map(s => [esc(s.n || ''), esc(catOf(s)[1]), esc(s.legacy ? 'Not specified' : wName(s.w)), $(s.a)]).concat(Array.from({ length: 10 }, () => ['', '', '', '']));
  const recon = mw ? table(['Wallet', 'Expected', 'Counted', 'Difference', 'Explained as'], mw.list.map(x => [esc(x.name), w === 'past' ? $(x.current) : '', w === 'past' && x.counted != null ? $(x.counted) : '', '', ''])) : '';
  return page('money', 'Financial command center', `
    ${o.hideAmounts ? '<p class="cb-note"><b>Amounts hidden for this print.</b></p>' : ''}
    ${sect('Wallets', walletsTable + futureNote)}
    <div class="cb-cols">${sect('Today', mw && w !== 'future' ? kv([['Spent', $(mw.day.spent)], ['Money in', $(mw.day.income)], ['Moved between wallets', $(mw.day.moved)], ['Not sorted yet', $(mw.day.unsorted)]]) : kv([['Spent', '<span class="cb-fill"></span>'], ['Money in', '<span class="cb-fill"></span>'], ['Moved', '<span class="cb-fill"></span>']]))}
      ${sect('This month', kv([['Daily allowance', m.money.allowance != null ? $(m.money.allowance) : '—'], ['Kept for goals', mw ? $(mw.reserved) : '—'], ['Not explained yet', mw ? $(mw.pendingTotal) : '—'], ['Not sorted yet', mw ? $(mw.unsortedTotal) : '—']]))}</div>
    <div class="cb-cols">${sect('Payments still due this month', m.money.unpaid.length ? `<ul class="cb-ul">${m.money.unpaid.map(d => `<li>${d.dueDay ? `Day ${esc(d.dueDay)} · ` : ''}${esc(d.name)} · ${$(d.amount)}</li>`).join('')}</ul>` : none('Nothing left to pay.'))}
      ${sect('Savings goals', m.money.goals.length ? `<ul class="cb-ul">${m.money.goals.map(g => `<li>${esc(g.name)} · ${$(g.balance)} of ${$(g.target)} (${Math.round((g.pc || 0) * 100)}%)</li>`).join('')}</ul>` : none('No goals.'))}</div>
    ${sect(w === 'future' ? 'Expenses (write them in)' : 'Expenses', table(['Description', 'Category', 'Paid from', 'Amount'], expRows, 'exp'))}
    ${mw ? sect('Evening reconciliation', recon) : ''}`);
}
function pFaith(m, o) {
  const f = m.faith, w = m.head.when, prayers = f.times.map(p => `<div class="cb-line">${box(p.done)} <b>${esc(p.name)}</b> <span class="cb-time">${esc(hm(p.at))}</span></div>`).join('');
  const habits = f.habits.length ? f.habits.map(h => `<div class="cb-line">${box(h.value === 'yes' ? true : h.value === 'no' ? false : null)} ${esc(h.name)}</div>`).join('') : none('No habits set.');
  const drops = Array.from({ length: f.waterGoal }, (_, i) => `<span class="cb-drop${f.water != null && i < f.water ? ' on' : ''}"></span>`).join('');
  const scale = label => `<div class="cb-rate"><span>${esc(label)}</span><span class="cb-dots">${[1, 2, 3, 4, 5].map(n => `<i>${n}</i>`).join('')}</span><span class="cb-note">1 low · 5 high</span></div>`;
  return page('faith', 'Faith, habits and well-being', `
    <div class="cb-cols">${sect('Prayers (Cairo times)', prayers + '<p class="cb-note">Calculated times can differ from your mosque by a few minutes.</p>')}${sect('Habits', habits)}</div>
    ${sect('Faith reflection', blank(3))}
    <div class="cb-cols">${sect('Water (optional)', `<div class="cb-drops">${drops}</div>${f.water != null ? `<p class="cb-note">${esc(f.water)} of ${esc(f.waterGoal)} recorded.</p>` : ''}`)}
      ${sect('Sleep', w === 'future' ? '<div class="cb-line">Hours slept: <span class="cb-fill"></span></div>' + blank(1) : kv([['Hours slept', val(f.sleep, ' h')]]) + blank(1))}</div>
    <div class="cb-cols">${sect('Energy', scale('How was your energy?') + blank(1))}${sect('Activity', (f.workout ? `<p>${esc(f.workout.type || 'Workout')}${f.workout.done ? ' · done' : ''}</p>` : w === 'future' ? `<p class="cb-note">${f.trainDay ? 'A training day in your plan.' : 'A rest day in your plan.'}</p>` : none('No activity recorded.')) + (f.steps != null ? `<p>${n0(f.steps)} steps</p>` : '') + blank(2))}</div>
    ${sect('Recovery notes', blank(2))}${sect('General well-being', scale('How do you feel overall?') + blank(2))}
    <p class="cb-note">Everything on this page is optional and only for you. Nothing here scores how you look.</p>`);
}
function pCareer(m) {
  const c = m.career, list = xs => xs.length ? `<ul class="cb-ul">${xs.map(x => `<li>${x}</li>`).join('')}</ul>` : none('Nothing recorded yet.');
  return page('career', 'Career and learning', `
    ${kv([['Career path', esc(c.track || 'Not chosen yet')], ['This week’s step', c.step ? `${box(c.step.done ? true : null)} ${esc(c.step.step)}` : 'Not set']])}
    ${sect('Courses and learning', c.learning.length ? table(['Course', 'Kind', 'Progress'], c.learning.map(l => [esc(l.name), esc(l.kind || ''), l.progress != null ? `<span class="cb-prog"><i style="width:${Math.round(l.progress * 100)}%"></i></span> ${Math.round(l.progress * 100)}%` : ''])) : none('No courses in progress.'))}
    <div class="cb-cols">${sect('Skills being developed', list(c.skills.map(s => `${esc(s.name)}${s.level ? ` · level ${esc(s.level)}` : ''}`)))}${sect('Certificates', list(c.certificates.map(s => esc(s.name))))}</div>
    <div class="cb-cols">${sect('Portfolio', list(c.portfolio.map(s => esc(s.name))))}${sect('Job applications', list(c.applications.map(s => `${esc(s.name)}${s.status ? ` · ${esc(s.status)}` : ''}`)))}</div>
    ${sect('Career tasks', c.tasks.length ? c.tasks.map(t => `<div class="cb-line">${box()} ${esc(t.title)}${t.date ? ` <span class="cb-time">${esc(shortDate(t.date))}</span>` : ''}</div>`).join('') : none('No open career tasks.'))}
    ${sect('What I learned today', blank(3))}${sect('Next career action', blank(1))}`);
}
function pReview(m) {
  const r = m.review, w = m.head.when, nxt = m.tasks.upcoming.filter(t => t.date === addDays(m.head.date, 1));
  const lst = xs => xs.map(t => `<div class="cb-line">${box(t.done ? true : w === 'past' ? false : null)} ${esc(t.title)}</div>`).join('');
  return page('review', 'Evening review', `
    ${sect('Accomplishments', blank(3))}
    <div class="cb-cols">${sect('Completed tasks', r && r.done.length ? lst(r.done) : w === 'future' ? blank(4) : none('None recorded.'))}${sect('Unfinished tasks', r && r.open.length ? lst(r.open) : w === 'future' ? blank(4) : none('None left open.'))}</div>
    ${sect('Challenges', blank(2))}${sect('Lessons learned', blank(2))}
    ${sect('Wallet check tonight', '<div class="cb-line">Counted every wallet? ' + box() + '</div><div class="cb-line">Anything not explained or not sorted yet: <span class="cb-fill"></span></div>')}
    ${sect('Reflection', blank(3))}
    ${sect('Tomorrow’s priorities', (nxt.length ? nxt.slice(0, 3).map(t => `<div class="cb-line">${box()} ${esc(t.title)} <span class="cb-note">(already planned)</span></div>`).join('') : '') + blank(Math.max(1, 3 - nxt.length)))}`);
}
function pIdeas() {
  const part = t => sect(t, blank(4));
  return page('ideas', 'Ideas and brainstorming', `<div class="cb-cols">${part('Ideas')}${part('Problems to solve')}</div><div class="cb-cols">${part('Projects')}${part('Improvements')}</div><div class="cb-cols">${part('Business thoughts')}${part('Add to my Inbox')}</div>`);
}

export function dailyBook(S, T, today, o = {}) {
  const m = dayModel(S, T, today), want = new Set(o.pages || DEFAULT_PAGES), pages = [];
  if (want.has('command')) pages.push(pCommand(m, o));
  if (want.has('execution')) pages.push(...pExecution(m, o));
  if (want.has('money')) pages.push(pMoney(m, o));
  if (want.has('faith')) pages.push(pFaith(m, o));
  if (want.has('career')) pages.push(pCareer(m));
  if (want.has('review')) pages.push(pReview(m));
  if (want.has('ideas')) pages.push(pIdeas());
  return { pages, html: frame(pages, { book: niceDate(T), subtitle: `${T} · printed ${o.printedAt || today}`, qr: o.qr ? o.qrSvg?.(appLink(o.base, 'day', T)) : '', o }) };
}

// ---------- the weekly book
export function weeklyBook(S, T, today, o = {}) {
  const w = weekModel(S, T, today), $ = money(o), days = w.days, pages = [];
  const tlist = xs => xs.length ? xs.map(t => `<div class="cb-line">${box(w.kind === 'plan' ? null : !!t.done)} ${esc(t.title)} <span class="cb-time">${esc(shortDate(t.date))}</span></div>`).join('') : none('None.');
  pages.push(page('w-overview', 'Weekly overview', `
    <div class="cb-hero"><div><h1>${esc(w.label)}</h1><p class="cb-sub">${esc(shortDate(w.from))} to ${esc(shortDate(w.to))} · ${w.kind === 'plan' ? 'plan for the week' : w.kind === 'review' ? 'review of the week' : 'this week so far'}</p></div></div>
    ${sect('Main objectives', (w.priorities.length ? `<ol class="cb-ol">${w.priorities.map(x => `<li>${esc(x)}</li>`).join('')}</ol>` : '') + blank(Math.max(0, 3 - w.priorities.length)))}
    <div class="cb-cols">${sect('Personal tasks', tlist(w.personal.slice(0, 14)))}${sect(SPACES.work + ' tasks', tlist(w.work.slice(0, 14)))}</div>
    ${w.kind !== 'plan' ? kv([['Tasks done', `${w.tasks.done} of ${w.tasks.planned} planned`], ['Unfinished', String(w.unfinished.length)]]) : ''}`));
  pages.push(page('w-money', 'Money, career and learning', `
    ${sect('Money this week', w.money.wallets ? kv([['Spent', $(w.money.wallets.spending.total)], ['Money in', $(w.money.wallets.income)], ['Moved between wallets (not spending)', $(w.money.wallets.transfers)], ['Not sorted yet', $(w.money.wallets.unsorted)]]) + table(['Wallet', 'Start of week', 'End of week'], w.money.wallets.opening.map((x, i) => [esc(x.name), $(x.v), w.kind === 'plan' ? '' : $(w.money.wallets.closing[i].v)])) : kv([['Spent', $(w.money.spent)]]))}
    <div class="cb-cols">${sect('Payments this month', w.money.debts.length ? `<ul class="cb-ul">${w.money.debts.map(d => `<li>${esc(d.name)} · ${$(d.monthly)}${d.paid ? ' · settled' : ''}</li>`).join('')}</ul>` : none('None.'))}
      ${sect('Savings progress', w.money.goals.length ? `<ul class="cb-ul">${w.money.goals.map(g => `<li>${esc(g.name)} · ${$(g.balance)} of ${$(g.target)}${g.added ? ` · +${$(g.added)} this week` : ''}</li>`).join('')}</ul>` : none('No goals.'))}</div>
    ${sect('Career objective', (w.career.open.slice(0, 5).map(t => `<div class="cb-line">${box()} ${esc(t.title)}</div>`).join('')) + blank(2))}
    ${sect('Learning priorities', w.career.learning.filter(l => l.status !== 'done').slice(0, 5).map(l => `<div class="cb-line">${box()} ${esc(l.name)}${l.progress != null ? ` · ${Math.round(l.progress * 100)}%` : ''}</div>`).join('') + blank(1))}`));
  const grid = rows => `<table class="cb-t grid"><thead><tr><th></th>${days.map(d => `<th>${DOW3[new Date(d + 'T12:00:00Z').getUTCDay()]}<br>${+d.slice(8)}</th>`).join('')}</tr></thead><tbody>${rows.map(([k, f]) => `<tr><th>${esc(k)}</th>${days.map(d => `<td>${f(d)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const rec = d => d <= today ? S.days?.[d] : null;
  pages.push(page('w-habits', 'Prayer, habits and well-being', `
    ${sect('Prayers', grid(['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'].map(p => [p, d => box(rec(d) ? (rec(d).prayers || []).includes(p) : null)])))}
    ${sect('Habits', Object.entries(S.settings?.habits || {}).length ? grid(Object.entries(S.settings.habits).map(([k, n]) => [n, d => box(rec(d)?.habits?.[k] === 'yes' ? true : rec(d)?.habits?.[k] === 'no' ? false : null)])) : none('No habits set.'))}
    ${sect('Sleep and activity', grid([['Sleep (h)', d => rec(d)?.sleep != null ? esc(rec(d).sleep) : ''], ['Steps', d => rec(d)?.steps != null ? n0(rec(d).steps) : ''], ['Workout', d => rec(d) ? box(!!rec(d).workout?.done) : box()]]))}
    <p class="cb-note">Empty boxes mean nothing was recorded yet, not a miss.</p>
    <div class="cb-cols">${sect('Achievements', blank(3))}${sect('Unfinished', tlist(w.unfinished.slice(0, 8)))}</div>
    ${sect('Next week’s priorities', (w.nextWeek.slice(0, 3).map(t => `<div class="cb-line">${box()} ${esc(t.title)} <span class="cb-note">(planned)</span></div>`).join('')) + blank(3))}`));
  return { pages, html: frame(pages, { book: w.label, subtitle: `${w.from} to ${w.to} · printed ${o.printedAt || today}`, qr: o.qr ? o.qrSvg?.(appLink(o.base, 'week', w.from)) : '', o }) };
}

// ---------- the monthly report
const delta = (a, b, fmt = n0) => b == null || a == null ? '' : a === b ? ' (same as last month)' : ` (${a > b ? '+' : '−'}${fmt(Math.abs(a - b))} vs last month)`;
export function monthlyReport(S, mk, today, o = {}) {
  const m = monthModel(S, mk, today), p = m.prev, $ = money(o), c = m.coverage, pages = [], mw = m.money.wallets;
  const cov = [['Prayers', c.prayers], ['Sleep', c.sleep], ['Steps', c.steps], ['Evening check-ins', c.checkins], ['Habits', c.habits], ['Water', c.water]];
  const spentNow = mw ? mw.spending.total : m.money.spent, spentPrev = p.money.wallets ? p.money.wallets.spending.total : p.money.spent;
  pages.push(page('m-summary', 'Executive summary', `
    <div class="cb-hero"><div><h1>${esc(m.label)}</h1><p class="cb-sub">Monthly report · ${esc(m.from)} to ${esc(m.to)}</p></div></div>
    ${sect('At a glance', kv([['Tasks completed', `${m.tasks.done}${delta(m.tasks.done, p.tasks.done)}`], ['Main priorities done', `${m.tasks.mainsDone} of ${m.tasks.mains}`],
      ['Level', m.progress.levelFrom === m.progress.levelTo ? `${m.progress.levelTo}` : `${m.progress.levelFrom} → ${m.progress.levelTo}`], ['XP earned', `${n0(m.progress.xp)}${delta(m.progress.xp, p.progress.xp)}`],
      ['Spending', `${$(spentNow)}${o.hideAmounts ? '' : delta(spentNow, spentPrev, n2)}`], ['Prayers recorded', `${m.faith.prayed} on ${m.faith.recordedDays} days`],
      ['Olive tree', `${esc(m.progress.tree)} · ${m.progress.keptWeeks} weeks kept`]]))}
    ${sect('Major accomplishments', (m.tasks.doneList.filter(t => t.main || t.priority === 'high').slice(0, 6).map(t => `<div class="cb-line">✓ ${esc(t.title)}</div>`).join('') || none('No high-priority task was finished this month.')) + blank(2))}
    ${sect('Goals reached', m.money.goals.filter(g => g.target && g.balance >= g.target).map(g => `<div class="cb-line">✓ ${esc(g.name)}</div>`).join('') || none('No savings goal reached this month.'))}
    ${sect('Data completeness', `${table(['Record', 'Days with a record', 'Share'], cov.map(([k, v]) => [esc(k), `${v} of ${c.days}`, pct(v, c.days)]))}<p class="cb-note">Days without a record are shown as missing, never as zero.</p>`)}
    ${sect('Key observations', blank(3))}`));
  pages.push(page('m-tasks', 'Productivity', `
    ${kv([['Tasks created', String(m.tasks.created)], ['Planned this month', String(m.tasks.planned)], ['Completed', `${m.tasks.done}${delta(m.tasks.done, p.tasks.done)}`],
      ['Personal', `${m.tasks.personal.done} of ${m.tasks.personal.planned}`], [SPACES.work, `${m.tasks.work.done} of ${m.tasks.work.planned}`],
      ['Carried over to a later day', String(m.tasks.carried)], ['Still open at month end', String(m.tasks.overdue)], ['Main priorities done', `${m.tasks.mainsDone} of ${m.tasks.mains}`]])}
    ${sect('Tasks completed each day', bars(m.tasks.perDay, { label: x => +x.date.slice(8) }))}
    ${sect('By week', table(['Week', 'Tasks done', 'Prayers recorded'], m.weeks.map(x => [`${esc(shortDate(x.from))} to ${esc(shortDate(x.to))}`, String(x.tasksDone), x.prayerDays ? `${x.prayers} on ${x.prayerDays} days` : '<span class="cb-miss">not recorded</span>'])))}`));
  const done = m.tasks.doneList.sort((a, b) => a.doneDate < b.doneDate ? -1 : 1);
  chunk(done, 30, 36).forEach((part, i, all) => { if (!part.length && i) return; pages.push(page('m-done', i ? 'Completed tasks (continued)' : 'Completed tasks', part.length ? table(['Done on', 'Task', 'Area'], part.map(t => [esc(shortDate(t.doneDate)), esc(t.title), esc(t.space === 'work' ? SPACES.work : 'Personal')])) : none('No task was completed this month.'))); });
  const cats = (mw ? mw.spending.byCategory.map(x => ({ name: catOf(x)[1], v: x.v })) : m.money.byCategory);
  pages.push(page('m-money1', 'Finance: balances and spending', `
    ${o.hideAmounts ? '<p class="cb-note"><b>Amounts hidden for this print.</b></p>' : ''}
    ${mw ? sect('Wallets', table(['Wallet', 'Opening', 'Closing'], mw.opening.map((x, i) => [esc(x.name), $(x.v), $(mw.closing[i].v)]))) : none('Wallets were not set up this month; figures come from the month’s money.')}
    <div class="cb-cols">${sect('Money in and out', kv([['Income', $(m.money.months[0]?.income)], ['Other money in', $(mw ? mw.income : m.money.months[0]?.extra)], ['Spending', $(spentNow)], ['Payments settled', $(m.money.months[0]?.payments)], ['Saved to goals', $(m.money.months[0]?.saved)]]))}
      ${sect('Reconciliation', mw ? kv([['Confirmed spending', $(mw.spending.confirmed)], ['Not sorted yet', $(mw.unsorted)], ['Not explained yet (all time)', $(mw.pending)], ['Corrections', $(mw.corrections)], ['Moved between wallets', `${$(mw.transfers)} in ${mw.transferCount} moves (not spending)`]]) : none('Needs wallets.'))}</div>
    ${sect('Spending by category', cats.length ? hbars(cats, { fmt: o.hideAmounts ? () => '••••' : n0 }) : none('No spending recorded.'))}
    ${mw ? `<div class="cb-cols">${sect('By wallet', hbars(mw.spending.byWallet.map(x => ({ name: x.name, v: x.v })), { fmt: o.hideAmounts ? () => '••••' : n0 }))}${sect('Cash and digital', kv([['Cash', $(mw.spending.cash)], ['InstaPay / bank', $(mw.spending.digital)], ['Not specified', $(mw.spending.unspecified)]]))}</div>` : ''}`));
  pages.push(page('m-money2', 'Finance: patterns and commitments', `
    ${sect('Spending each day', o.hideAmounts ? none('Hidden for this print.') : bars(m.money.perDay, { label: x => +x.date.slice(8) }))}
    ${mw && !o.hideAmounts ? sect('Wallet balances through the month', lines(mw.history.map(h => ({ name: h.name, pts: h.pts })))) : ''}
    <div class="cb-cols">${sect('Savings goals', m.money.goals.length ? `<ul class="cb-ul">${m.money.goals.map(g => `<li>${esc(g.name)} · ${$(g.balance)} of ${$(g.target)}${g.added ? ` · +${$(g.added)} this month` : ''}</li>`).join('')}</ul>` : none('No goals.'))}
      ${sect('Debts and instalments', m.money.debts.length ? `<ul class="cb-ul">${m.money.debts.map(d => `<li>${esc(d.name)} · ${$(d.monthly)} a month${d.end ? ` · until ${esc(d.end)}` : ''}${d.paid ? ' · settled' : ' · not settled'}</li>`).join('')}</ul>` : none('None.'))}</div>
    ${sect('Compared with ' + esc(m.prevLabel), table(['', esc(m.label), esc(m.prevLabel)], [['Spending', $(spentNow), $(spentPrev)], ['Income', $(m.money.months[0]?.income), $(p.money.months[0]?.income)], ['Saved to goals', $(m.money.months[0]?.saved), $(p.money.months[0]?.saved)]]))}
    ${sect('Coming up next month', m.next.payments.length ? `<ul class="cb-ul">${m.next.payments.map(d => `<li>${d.dueDay ? `Day ${esc(d.dueDay)} · ` : ''}${esc(d.name)} · ${$(d.monthly)}</li>`).join('')}</ul>` : none('No payments set.'))}`));
  const cr = m.career;
  pages.push(page('m-career', 'Career and learning', `
    ${sect('Courses and learning', cr.learning.length ? table(['Course', 'Status', 'Progress'], cr.learning.map(l => [esc(l.name), esc(l.status || ''), l.progress != null ? `${Math.round(l.progress * 100)}%` : ''])) : none('Nothing recorded.'))}
    <div class="cb-cols">${sect('Career steps done', cr.steps.length ? cr.steps.map(s => `<div class="cb-line">✓ ${esc(s.step)}</div>`).join('') : none('None recorded this month.'))}${sect('Career tasks done', cr.done.length ? cr.done.slice(0, 10).map(t => `<div class="cb-line">✓ ${esc(t.title)}</div>`).join('') : none('None.'))}</div>
    <div class="cb-cols">${sect('Skills', cr.items.filter(x => x.kind === 'skill').map(x => `<div class="cb-line">${esc(x.name)}${x.level ? ` · level ${esc(x.level)}` : ''}</div>`).join('') || none('None recorded.'))}${sect('Certificates and portfolio', cr.items.filter(x => x.kind !== 'skill').map(x => `<div class="cb-line">${esc(x.name)} · ${esc(x.kind)}</div>`).join('') || none('None recorded.'))}</div>
    ${sect('Still to do', cr.open.slice(0, 8).map(t => `<div class="cb-line">${box()} ${esc(t.title)}</div>`).join('') || none('Nothing open.'))}`));
  pages.push(page('m-faith', 'Faith and habits', `
    ${kv([['Days with prayers recorded', `${m.faith.recordedDays} of ${c.days}`], ['Prayers recorded', `${m.faith.prayed} of ${m.faith.possible} on those days (${pct(m.faith.prayed, m.faith.possible)})`]])}
    ${sect('Prayers recorded each day', bars(m.faith.perDay, { label: x => +x.date.slice(8), missing: 'no record that day' }))}
    ${sect('By week', table(['Week', 'Prayers', 'Days recorded'], m.weeks.map(x => [`${esc(shortDate(x.from))} to ${esc(shortDate(x.to))}`, x.prayerDays ? String(x.prayers) : '<span class="cb-miss">not recorded</span>', String(x.prayerDays)])))}
    ${sect('Habits', m.faith.habits.length ? table(['Habit', 'Kept', 'Days recorded'], m.faith.habits.map(h => [esc(h.name), `${h.yes}`, `${h.recorded} of ${c.days}`])) : none('No habits set.'))}
    ${sect('Reflections', blank(3))}`));
  pages.push(page('m-body', 'Activity and well-being', `
    ${kv([['Average sleep', m.body.sleepAvg != null ? `${m.body.sleepAvg} h on ${m.body.sleepDays} days` : '<span class="cb-miss">not recorded</span>'], ['Average steps', m.body.stepsAvg != null ? `${n0(m.body.stepsAvg)} on ${m.body.stepsDays} days` : '<span class="cb-miss">not recorded</span>'], ['Workouts recorded', String(m.body.workouts)]])}
    ${sect('Sleep each night', bars(m.body.perDaySleep, { label: x => +x.date.slice(8), fmt: v => `${v} h`, missing: 'no record that night' }))}
    ${sect('Data coverage', table(['Record', 'Days'], [['Sleep', `${c.sleep} of ${c.days}`], ['Steps', `${c.steps} of ${c.days}`], ['Check-ins', `${c.checkins} of ${c.days}`]]))}
    ${sect('Energy and recovery notes', blank(4))}
    <p class="cb-note">These are only the records you chose to keep. Nothing here is medical advice.</p>`));
  pages.push(page('m-level', 'Level 27 progression', `
    ${kv([['Level', m.progress.levelFrom === m.progress.levelTo ? `${m.progress.levelTo}` : `${m.progress.levelFrom} → ${m.progress.levelTo}`], ['XP earned this month', n0(m.progress.xp)], ['Olive tree', `${esc(m.progress.tree)} · ${m.progress.keptWeeks} weeks kept in all`]])}
    ${sect('XP by area', hbars(m.progress.byArea))}
    ${sect('Badges earned', o.badges?.length ? o.badges.map(b => `<div class="cb-line">✓ ${esc(b)}</div>`).join('') : none('None new this month.'))}
    ${sect('Countdown milestones', o.countdown ? kv([['Days left at month end', String(o.countdown.left)], ['Progress', `${o.countdown.pc}%`]]) : none('No countdown set.'))}`));
  if (o.reflection !== false) pages.push(page('m-next', 'Reflection and next month', `
    <div class="cb-cols">${sect('What worked', blank(4))}${sect('What needs improvement', blank(4))}</div>
    ${sect('Remaining objectives', blank(3))}
    ${sect('Upcoming commitments', m.next.tasks.slice(0, 8).map(t => `<div class="cb-line">${box()} ${esc(shortDate(t.date))} · ${esc(t.title)}</div>`).join('') + blank(2))}
    <div class="cb-cols">${sect('Career priorities for next month', blank(3))}${sect('Financial planning notes', blank(3))}</div>
    ${sect('Proposed personal goals', blank(3))}`));
  return { pages, html: frame(pages, { book: `${m.label} report`, subtitle: `${m.from} to ${m.to} · printed ${o.printedAt || today}`, qr: o.qr ? o.qrSvg?.(appLink(o.base, 'month', mk)) : '', o }) };
}

/** A custom booklet: several days, then optionally their week and the month report, in one numbered book. */
export function customBook(S, parts, today, o = {}) {
  const pages = []; for (const x of parts) {
    const b = x.kind === 'day' ? dailyBook(S, x.date, today, o) : x.kind === 'week' ? weeklyBook(S, x.date, today, o) : monthlyReport(S, x.mk, today, o);
    pages.push(...b.pages.map(p => ({ ...p, title: `${x.kind === 'day' ? shortDate(x.date) : x.kind === 'week' ? 'Week' : x.mk} · ${p.title}` })));
  }
  return { pages, html: frame(pages, { book: 'Custom booklet', subtitle: `printed ${o.printedAt || today}`, qr: '', o }) };
}
