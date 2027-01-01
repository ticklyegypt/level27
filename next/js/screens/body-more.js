// Body views beyond the program: training calendar, exercise library, recovery center, food and energy journal, progress.
import { state, update } from '../core/store.js';
import { today, addDays, lastN, shortDate, niceDate, dow, DOW3, monthKey, prevMonth, nextMonth, daysInMonth, monthName, diffDays } from '../core/time.js';
import { fmt, plural, avg } from '../core/format.js';
import { esc } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { card, empty, stat, banner, seg } from '../ui/components.js';
import { bars, line, groupedBars } from '../ui/charts.js';
import { openSheet, closeSheet, toast } from '../ui/sheet.js';
import { figure } from '../ui/figures.js';
import { EX, SLOTS, SESSIONS, STAGES, training, programOn, upcoming, fits, readiness, info, ladderOf, searchEx, slotSeries, sessionList, doneSessions, setsDone, setsPlanned, duration, personalBests, weekCounts, monthReport, dayMarks, withSchedule, undoSchedule, historyCSV, isStrength } from '../calc/training.js';
import { openReadiness } from '../flows/session.js';
import { ADAPTERS, PENDING, planImport } from '../import/health.js';
import { day, putDay, xpAdd, isLong } from './shared.js';
import { moveSheet, when, gateCard, watchCard } from './body.js';

export const view = { tab: 'history', slot: null, cal: 'week', off: 0, month: null };
const weekStart = x => addDays(x, -((dow(x) + 1) % 7)); // Saturday
const MARK = { completed: ['Done', 'ok'], partial: ['Partly done', 'warn'], stopped: ['Stopped early', ''], scheduled: ['Planned', 'info'], 'recovery-plan': ['Easy day planned', 'body'], recovery: ['Easy day done', 'ok'], postponed: ['Moved', ''], unavailable: ['Unavailable', ''], activity: ['Activity', 'body'], running: ['In progress', 'info'] };
const marksText = ms => ms.map(m => `${MARK[m.kind][0]}${m.label && !['unavailable'].includes(m.kind) ? `: ${m.label}` : ''}`).join('; ');

// --- Calendar ---
function calendarView(S, T) {
  const t = training(S), on = programOn(S), up = on ? upcoming(S, T, 24, isLong) : [], last = (t.schedLog || []).at(-1);
  const nav = `<div class="row between" style="margin-bottom:10px">${seg('Calendar view', [['week', 'Week'], ['month', 'Month']], view.cal)}<div class="row" style="gap:6px"><button class="btn sm" data-act="cal-nav" data-dir="-1" aria-label="Earlier">${icon('back')}</button><button class="btn ghost sm" data-act="cal-nav" data-dir="0">${view.cal === 'week' ? 'This week' : 'This month'}</button><button class="btn sm" data-act="cal-nav" data-dir="1" aria-label="Later">${icon('chev')}</button></div></div>`;
  let h = '';
  if (view.cal === 'week') {
    const from = addDays(weekStart(T), 7 * view.off);
    h = `<h4 style="margin:0 0 6px">${esc(shortDate(from))} to ${esc(shortDate(addDays(from, 6)))}</h4><div class="list">${Array.from({ length: 7 }, (_, i) => addDays(from, i)).map(d => { const ms = dayMarks(S, d, up);
      return `<button class="item cal-row ${d === T ? 'today' : ''}" data-act="cal-day" data-d="${d}" aria-label="${esc(niceDate(d))}${ms.length ? ': ' + esc(marksText(ms)) : ''}"><div class="grow" style="text-align:start"><div class="t">${esc(when(d))}${isLong(d) ? ' <span class="xs mute">long day</span>' : ''}</div><div class="meta">${ms.length ? ms.map(m => `<span class="chip ${MARK[m.kind][1]}">${esc(MARK[m.kind][0])}</span>${m.label && m.kind !== 'unavailable' ? `<span>${esc(m.label)}</span>` : ''}`).join('') : `<span>${d < T ? 'Nothing logged' : 'Rest'}</span>`}</div></div></button>`; }).join('')}</div>`;
  } else {
    const mk = view.month || monthKey(T), first = mk + '-01', lead = (dow(first) + 1) % 7, n = daysInMonth(mk);
    h = `<h4 style="margin:0 0 6px">${esc(monthName(mk))}</h4><div class="cal-head">${['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map(d => `<span>${d}</span>`).join('')}</div><div class="cal-grid">${Array.from({ length: lead }, () => '<span class="cal-cell empty"></span>').join('')}${Array.from({ length: n }, (_, i) => { const d = `${mk}-${String(i + 1).padStart(2, '0')}`, ms = dayMarks(S, d, up), k = ms[0]?.kind;
      return `<button class="cal-cell mk-${k || 'none'} ${d === T ? 'today' : ''}" data-act="cal-day" data-d="${d}" aria-label="${esc(niceDate(d))}${ms.length ? ': ' + esc(marksText(ms)) : ''}"><span class="d">${i + 1}</span>${k ? `<span class="mk-dot" aria-hidden="true"></span>` : ''}</button>`; }).join('')}</div>
      <div class="legend">${[['completed', 'Done'], ['partial', 'Partly done'], ['scheduled', 'Planned'], ['recovery-plan', 'Easy day'], ['postponed', 'Moved'], ['unavailable', 'Unavailable']].map(([k, l]) => `<span><i class="mk-${k}"></i>${l}</span>`).join('')}</div>`;
  }
  return `${last ? banner('refresh', 'Last schedule change', last.note, '<button class="btn sm" data-act="cal-undo">Undo</button>', 'info') : ''}<div class="grid"><div>${card('Training calendar', nav + h + `<p class="note">${on ? 'Tap a day to mark it unavailable, or to move the next session there. The order of sessions always stays the same, and a day is only offered if it keeps your recovery time.' : 'The program is off, so only what you did shows here. Planned sessions appear once medical clearance is recorded.'}</p>`, { icon: 'calendar', area: 'body' })}</div><div>${on ? nextList(S, T, up) : gateCard(S)}</div></div>`;
}
function nextList(S, T, up) { return card('Coming up', `<div class="list">${up.slice(0, 6).map(u => `<div class="kv"><span>${esc(SESSIONS[u.key].name)}</span><b>${esc(when(u.date))}</b></div>`).join('') || '<p class="sm mute">No day fits in the next weeks.</p>'}</div><p class="note">Days you can train: ${esc(training(S).days.map(i => DOW3[i]).join(', '))}. ${training(S).off.filter(d => d >= T).length ? `Unavailable: ${esc(training(S).off.filter(d => d >= T).sort().map(shortDate).join(', '))}.` : ''}</p>`, { icon: 'list', area: 'body' }); }
function calDay(d) {
  const S = state(), T = today(), on = programOn(S), t = training(S), up = on ? upcoming(S, T, 24, isLong) : [], ms = dayMarks(S, d, up), nx = up[0], off = t.off.includes(d);
  const f = on && nx && d >= T && d !== nx.date ? fits(S, nx.key, d, { T, long: isLong }) : null, startable = on && d === T && nx?.date === T && !sessionList(S).some(x => x.date === T && x.key !== 'log');
  openSheet({ title: niceDate(d), body: `${ms.length ? `<div class="list">${ms.map(m => `<div class="kv"><span>${esc(MARK[m.kind][0])}</span><b>${esc(m.label || '')}</b></div>`).join('')}</div>` : `<p class="sm mute">${d < T ? 'Nothing logged this day.' : 'Nothing planned.'}</p>`}
    ${d >= T ? `<div class="col" style="gap:8px;margin-top:12px">${startable ? `<button class="btn pri block" data-act="start" data-key="${nx.key}">${icon('play')} Start ${esc(SESSIONS[nx.key].name)}</button>` : ''}
      ${f ? (f.ok || f.soft ? `<button class="btn block" data-cd="move">Move ${esc(SESSIONS[nx.key].name)} here</button>${f.soft ? `<p class="xs mute">${esc(f.why)}</p>` : ''}` : `<p class="xs mute">${esc(SESSIONS[nx.key].name)} can\u2019t move here: ${esc(f.why)}</p>`) : ''}
      <button class="btn ${off ? '' : 'ghost'} block" data-cd="off">${off ? 'Mark as available again' : 'Mark as unavailable'}</button></div>` : ''}`,
    init: el => { el.querySelector('[data-cd=move]')?.addEventListener('click', () => { closeSheet(true); moveSheet(d); });
      el.querySelector('[data-cd=off]')?.addEventListener('click', () => { update(st => { const t0 = training(st), offs = off ? t0.off.filter(x => x !== d) : [...t0.off, d].sort(); st.training = withSchedule(t0, { off: offs, moved: t0.moved?.date === d && !off ? null : t0.moved }, `${shortDate(d)} marked ${off ? 'available' : 'unavailable'}`); }); closeSheet(true); toast(off ? 'Available again' : 'Marked unavailable. Sessions move to the next day that fits'); }); } });
}

// --- Exercise library ---
function libraryView(S) {
  const t = training(S), on = programOn(S), ids = Object.keys(EX);
  return card('Exercise library', `<label class="field"><span>Search by name, muscle or equipment</span><input class="input" id="lib-q" type="search" placeholder="For example: grip, chair, core" autocomplete="off"></label><p class="xs mute" id="lib-n" aria-live="polite">${ids.length} exercises</p>
    <div id="lib-list">${ids.map(id => { const x = EX[id], I = info(id), L = ladderOf(id), cur = on && SLOTS[L.slot].ladder[t.levels[L.slot] ?? 0] === id;
      return `<details class="lib ex-item" data-id="${id}"><summary><b>${esc(x.name)}</b> <span class="mute sm">${esc(SLOTS[L.slot].name)} \u00b7 step ${L.step} of ${L.of}${cur ? ' \u00b7 yours now' : ''}</span></summary><div class="lib-item ${cur ? 'on' : ''}" style="padding:8px 0">${figure(id, x.name, x.kind)}
        <p class="sm">${esc(x.how)}</p><ul class="xs">${x.cues.map(q => `<li>${esc(q)}</li>`).join('')}</ul>
        <div class="kv"><span>Muscles</span><b>${esc(I.muscles)}</b></div><div class="kv"><span>Equipment</span><b>${esc(I.equip)}</b></div>
        <div class="kv"><span>Easier</span><b>${L.easier ? esc(EX[L.easier].name) : 'This is the easiest'}</b></div><div class="kv"><span>Harder</span><b>${L.harder ? esc(EX[L.harder].name) : 'This is the hardest here'}</b></div>
        <p class="xs" style="margin-top:6px"><b>Common mistakes:</b> ${esc(I.mistakes.join('; '))}.</p><p class="xs"><b>Safety:</b> ${esc(I.safety)}</p>
        ${on && !cur && !['walk', 'mobility'].includes(L.slot) ? `<button class="btn ghost sm" data-act="level" data-slot="${L.slot}" data-to="${id}">Use this version</button>` : ''}</div></details>`; }).join('')}</div>
    <p class="note">Bodyweight and pull-up bar only. ${on ? 'Changing a version is always your choice.' : 'Versions can be chosen once medical clearance is recorded.'}</p>`, { icon: 'book', area: 'body' });
}

// --- Recovery center ---
export function readinessToday(S, T) {
  const d = day(T, S), last = doneSessions(S).filter(isStrength).at(-1), sore = d.ready?.sore || (last && diffDays(last.date, T) <= 2 ? { very: 'alot', sore: 'some' }[last.recovery] : null) || 'none';
  const r = readiness({ sleep: d.sleep ?? null, energy: d.ready?.energy || d.food?.energy?.am && { low: 'tired', ok: 'ok', good: 'fresh' }[d.food.energy.am] || 'ok', sore, demanding: d.ready?.demanding ?? isLong(T, S), symptoms: d.ready?.symptoms ? [1] : [] });
  const from = [d.sleep != null ? 'last night\u2019s sleep' : null, d.ready ? 'today\u2019s check-in' : null, d.food?.energy?.am && !d.ready ? 'your morning energy' : null, last?.recovery && !d.ready ? 'how you felt after your last session' : null, isLong(T, S) ? 'today being a long day' : null].filter(Boolean);
  return { ...r, from };
}
function recoveryView(S, T) {
  const r = readinessToday(S, T), d14 = lastN(14, T), sl = d14.map(x => S.days[x]?.sleep ?? null), hr = lastN(30, T).map(x => S.days[x]?.rhr ?? null), checks = lastN(7, T).reverse().map(x => [x, S.days[x]?.ready]).filter(([, c]) => c);
  const recent = sessionList(S).filter(x => diffDays(x.date, T) <= 7 && x.date <= T && !['running', 'paused'].includes(x.status)).reverse(), aheadLong = lastN(7, addDays(T, 6)).filter(x => isLong(x, S));
  const SAY = { full: 'A full session fits today', light: 'A lighter session fits today', rest: 'Today looks like a day to rest', stop: 'Don\u2019t train today' };
  return `<div class="grid"><div>${card('Today', `${banner(r.advice === 'stop' ? 'alert' : r.advice === 'full' ? 'check' : 'info', SAY[r.advice], r.why.length ? `Because of: ${r.why.join(', ').toLowerCase()}.` : (r.from.length ? 'Sleep, energy and soreness look fine from what you entered.' : 'Nothing points to a lighter day so far.'), '', r.advice === 'stop' ? 'danger' : r.advice === 'full' ? 'ok' : 'info')}
      <p class="sm" style="margin-top:8px">${r.from.length ? `Based on ${esc(r.from.join(', '))}.` : 'Based on nothing entered yet today. A check-in makes it more useful.'} Rest and lighter days are always a fine choice and never cost XP.</p>
      <p class="xs mute">A guide from your own answers. It isn\u2019t a medical assessment and never replaces a doctor\u2019s clearance.</p><button class="btn pri block" data-act="checkin" style="margin-top:10px">Readiness check-in</button>`, { icon: 'heart', area: 'body' })}
    ${card('Check-ins this week', checks.length ? `<div class="list">${checks.map(([x, c]) => `<div class="kv"><span>${esc(shortDate(x))}</span><b>Energy ${esc({ fresh: 'fresh', ok: 'OK', tired: 'tired', very: 'very tired' }[c.energy] || 'OK')} \u00b7 ${esc({ none: 'not sore', some: 'a bit sore', alot: 'very sore' }[c.sore] || 'not sore')}${c.demanding ? ' \u00b7 demanding day' : ''}${c.symptoms ? ' \u00b7 warning sign noted' : ''}</b></div>`).join('')}</div>` : empty('heart', 'No check-ins yet', 'Each check-in, and the one before every session, shows here.'), { icon: 'list', area: 'body' })}
    ${card('Recent training', recent.length ? `<div class="list">${recent.map(x => `<div class="kv"><span>${esc(shortDate(x.date))} \u00b7 ${esc(x.name)}</span><b>${x.key === 'log' ? plural(x.mins || 0, 'minute') : `${setsDone(x)} of ${setsPlanned(x)} sets`}${x.feel?.effort ? ` \u00b7 effort ${x.feel.effort}` : ''}${x.recovery ? ` \u00b7 next day ${esc({ fresh: 'fresh', sore: 'a bit sore', very: 'very sore' }[x.recovery])}` : ''}</b></div>`).join('')}</div>` : empty('body', 'Nothing in the last week', 'Sessions and logged activities show here.'), { icon: 'body', area: 'body' })}</div>
    <div>${card('Sleep, last 14 days', sl.some(v => v != null) ? bars(sl, d14.map(shortDate), { label: 'Hours of sleep, last 14 days', goal: 7, color: 'var(--mind)', colorOf: v => v < 6 ? 'var(--money)' : 'var(--mind)', maxLabels: 5, fmt: v => `${v} h` }) + `<p class="note">Average ${avg(sl)?.toFixed(1) ?? '–'} h. Short sleep makes training feel harder, so the app suggests a lighter session after it.</p>` : empty('moon', 'No sleep entered yet', 'Enter it each morning from your watch, or import a file below.'), { icon: 'moon', area: 'mind' })}
    ${hr.some(v => v != null) ? card('Resting heart rate, last 30 days', line([{ vals: hr, color: 'var(--danger)' }], lastN(30, T).map(shortDate), { label: 'Resting heart rate, last 30 days', maxLabels: 5 }) + '<p class="note">Only a trend over weeks means something. A single high morning can come from poor sleep, stress or a cold.</p>', { icon: 'heart', area: 'body' }) : ''}
    ${card('Demanding days ahead', aheadLong.length ? `<div class="list">${aheadLong.map(x => `<div class="kv"><span>${esc(when(x))}</span><b>${esc(S.settings.longLabel || 'Long day')}</b></div>`).join('')}</div><p class="note">${training(S).avoidLong ? 'Sessions are not planned on these days.' : 'Sessions can land on these days. A lighter version is offered before you start.'}</p>` : '<p class="sm mute">No long days in the next week.</p>', { icon: 'calendar', area: 'body' })}
    ${importCard()}${watchCard(S, T)}</div></div>`;
}
function importCard() {
  return card('Import watch data from a file', `<p class="sm mute" style="margin-top:-6px">Steps, sleep and resting heart rate from a spreadsheet file. You see every change before anything is saved, and days you already entered are kept unless you choose to replace them.</p>
    ${ADAPTERS.map(a => `<label class="field" style="margin-top:8px"><span>${esc(a.name)}</span><input class="input" type="file" accept="${esc(a.accept)}" data-imp="${a.id}"></label><p class="xs mute">${esc(a.about)}</p>`).join('')}
    <details style="margin-top:8px"><summary class="sm"><b>Not available yet</b></summary><div class="list">${PENDING.map(p => `<div class="item" style="display:block"><b class="sm">${esc(p.name)}</b><p class="xs mute">${esc(p.why)}</p></div>`).join('')}</div></details>`, { icon: 'upload', area: 'body' });
}
function importSheet(a, file) {
  file.text().then(text => { const res = a.parse(text); if (!res.ok) { toast(res.why); return; }
    let replace = false; const S = state();
    openSheet({ title: 'Check before importing', wide: true, body: '<div id="imp"></div>', foot: '<button class="btn pri block" data-imp-go>Import</button>', init: el => {
      const box = el.querySelector('#imp'), draw = () => { const p = planImport(S.days, res.rows, { replace }), n = k => p.changes.filter(c => c.kind === k).length, F = { steps: 'Steps', sleep: 'Sleep', rhr: 'Resting HR' };
        box.innerHTML = `<p class="sm">${plural(res.rows.length, 'day')} in the file${res.skipped.length ? `, ${plural(res.skipped.length, 'row')} skipped` : ''}. ${n('new')} new entries${n('keep') ? `, ${n('keep')} different from what you have (kept as they are)` : ''}${n('replace') ? `, ${n('replace')} to replace` : ''}${n('same') ? `, ${n('same')} the same` : ''}.</p>
          <label class="row nowrap sm" style="margin-top:8px"><input type="checkbox" id="imp-rep" ${replace ? 'checked' : ''}><span>Replace entries that differ from the file</span></label>
          <div class="list" style="margin-top:8px;max-height:280px;overflow:auto">${p.changes.slice(0, 120).map(c => `<div class="kv"><span>${esc(shortDate(c.date))} \u00b7 ${F[c.field]}</span><b>${c.kind === 'new' ? `Add ${c.to}` : c.kind === 'same' ? 'Same' : c.kind === 'keep' ? `Keep ${c.from} (file: ${c.to})` : `${c.from} \u2192 ${c.to}`}</b></div>`).join('')}</div>
          ${res.skipped.length ? `<p class="xs mute">Skipped: ${esc(res.skipped.slice(0, 5).map(x => `line ${x.line} (${x.why})`).join(', '))}${res.skipped.length > 5 ? ' and more' : ''}.</p>` : ''}<p class="xs mute">Sleep goes on the date in the file, the morning you woke up. Imported numbers earn no XP.</p>`;
        box.querySelector('#imp-rep').onchange = e => { replace = e.target.checked; draw(); }; };
      draw(); el.querySelector('[data-imp-go]').onclick = () => { const p = planImport(state().days, res.rows, { replace });
        update(st => { for (const c of p.apply) { const d = st.days[c.date] ||= { date: c.date, xp: {}, prayers: [], spends: [], habits: {}, water: 0 }; d[c.field] = c.to; } });
        closeSheet(true); toast(`Imported ${plural(p.apply.length, 'entry', 'entries')}`); }; } }); });
}

// --- Food and energy journal ---
const MEALS = [['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner'], ['snacks', 'Snacks']], EN = [['am', 'Morning'], ['pm', 'Afternoon'], ['eve', 'Evening']];
function journalView(S, T) {
  const d = day(T), f = d.food || {}, g = S.settings.waterGoal || 8, past = lastN(7, addDays(T, -1)).reverse().map(x => [x, S.days[x]]).filter(([, y]) => y?.food || y?.water);
  return `<div class="grid"><div>${card('Today', `<div class="field"><span>Meals you had</span><div class="row" style="gap:6px">${MEALS.map(([k, l]) => `<button class="btn sm ${f.meals?.[k] ? 'pri' : ''}" data-act="meal" data-m="${k}" aria-pressed="${!!f.meals?.[k]}">${f.meals?.[k] ? icon('check') + ' ' : ''}${l}</button>`).join('')}</div></div>
      <div class="field" style="margin-top:12px"><span>Water</span><div class="row" style="gap:8px;align-items:center"><button class="btn" data-act="jwater" data-d="-1" aria-label="One glass less">\u2212</button><b class="num big" aria-live="polite">${d.water || 0}</b><span class="sm mute">of ${g} glasses</span><button class="btn" data-act="jwater" data-d="1" aria-label="One glass more">+</button></div></div>
      ${EN.map(([k, l]) => `<div class="field" style="margin-top:12px"><span>Energy, ${l.toLowerCase()}</span>${seg(`Energy ${l.toLowerCase()}`, [['low', 'Low'], ['ok', 'OK'], ['good', 'Good']], f.energy?.[k] || '')}</div>`).join('')}
      <label class="field" style="margin-top:12px"><span>How your body feels (optional)</span><input class="input" id="jn-note" maxlength="200" value="${esc(f.note || '')}" placeholder="Legs a bit heavy after yesterday"></label>`, { icon: 'drop', area: 'body' })}</div>
    <div>${card('Last 7 days', past.length ? `<div class="list">${past.map(([x, y]) => `<div class="kv"><span>${esc(shortDate(x))}</span><b>${MEALS.filter(([k]) => y.food?.meals?.[k]).map(([, l]) => l).join(', ') || 'No meals noted'} \u00b7 ${y.water || 0} glasses${y.food?.energy ? ` \u00b7 energy ${EN.map(([k]) => y.food.energy[k]).filter(Boolean).join(', ')}` : ''}</b></div>`).join('')}</div>` : empty('drop', 'Nothing noted yet', 'What you note each day shows here, so you can see how meals and water line up with your energy.'), { icon: 'list', area: 'body' })}
      ${card('About this journal', '<p class="sm">It\u2019s optional and only for you. There are no calories, no weighing, no body-fat numbers and no meal plans, and it earns no XP. Regular meals and enough water help training and recovery. For advice on food, ask a doctor or a registered dietitian.</p>', { icon: 'info', area: 'body' })}</div></div>`;
}

// --- Progress ---
function progressView(S, T) {
  const tab = view.tab, all = sessionList(S), done = doneSessions(S), prog = done.filter(x => x.key !== 'log'), v1 = Object.values(S.days).filter(d => d.workout?.done).sort((a, b) => a.date.localeCompare(b.date));
  const tabs = seg('Progress view', [['history', 'History'], ['exercise', 'Exercises'], ['sets', 'Sets'], ['time', 'Time'], ['recovery', 'Recovery'], ['records', 'Records'], ['consistency', 'Consistency']], tab);
  let h = '';
  if (tab === 'history') { const rows = [...all.filter(x => ['done', 'partial', 'stopped'].includes(x.status)).map(x => ({ date: x.date, x })), ...v1.map(d => ({ date: d.date, d }))].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 30);
    h = rows.length ? `<div class="list">${rows.map(r => r.x ? `<div class="item"><div class="grow"><div class="t">${esc(r.x.name)}</div><div class="meta"><span>${esc(shortDate(r.date))}</span>${r.x.key === 'log' ? `<span>${plural(r.x.mins || 0, 'minute')}</span>` : `<span>${setsDone(r.x)} of ${setsPlanned(r.x)} sets</span>${duration(r.x) != null ? `<span>${plural(duration(r.x), 'minute')}</span>` : ''}${r.x.feel?.effort ? `<span>Effort ${r.x.feel.effort}</span>` : ''}`}</div></div><span class="chip ${r.x.status === 'done' ? 'ok' : ''}">${esc({ done: 'Done', partial: 'Partly done', stopped: 'Stopped' }[r.x.status])}</span></div>` : `<div class="item"><div class="grow"><div class="t">${esc(r.d.workout.type || 'Workout')}</div><div class="meta"><span>${esc(shortDate(r.date))}</span>${r.d.workout.push != null ? `<span>Best push-up set ${r.d.workout.push}</span>` : ''}<span>From the first version</span></div></div><span class="chip ok">Done</span></div>`).join('')}</div>` : empty('trend', 'No workouts yet', 'Sessions you do or log show here, with what you actually did.'); }
  if (tab === 'exercise') { const slots = ['push', 'row', 'bar', 'squat', 'hinge', 'core', 'side'].filter(k => slotSeries(S, k).length), k = slots.includes(view.slot) ? view.slot : slots[0];
    if (!k) h = empty('trend', 'Nothing to show yet', 'Each exercise gets a line once you\u2019ve done it twice.');
    else { const ser = slotSeries(S, k).slice(-20), kind = ser.at(-1).kind;
      h = `${seg('Exercise', slots.map(s => [s, SLOTS[s].name]), k)}${ser.length >= 2 ? line([{ vals: ser.map(p => p.v), color: 'var(--body)' }], ser.map(p => shortDate(p.date)), { label: `${SLOTS[k].name}: best set each session`, maxLabels: 5, fmt: v => kind === 'hold' ? `${v} s` : `${v}` }) : '<p class="sm mute" style="margin:10px 0">One session so far. The line starts after the second.</p>'}<p class="xs mute">Best set each time: ${kind === 'hold' ? 'seconds held' : 'reps'}. Versions done: ${esc([...new Set(ser.map(p => EX[p.id]?.name || p.id))].join(', '))}. A change of version can make the number drop, which is expected.</p>`; } }
  if (tab === 'sets') { const last = prog.slice(-8); h = last.length ? groupedBars(last.map(x => ({ label: shortDate(x.date), vals: [setsPlanned(x), setsDone(x)] })), { label: 'Planned and completed sets, last 8 sessions', colors: ['var(--line)', 'var(--body)'], names: ['Planned', 'Done'] }) + '<div class="legend"><span><i style="background:var(--line)"></i>Planned</span><span><i style="background:var(--body)"></i>Done</span></div>' + `<p class="note">${(() => { const p = last.reduce((a, x) => a + setsPlanned(x), 0), d = last.reduce((a, x) => a + setsDone(x), 0); return `${d} of ${p} planned sets done in these sessions.`; })()}</p>` : empty('trend', 'No sessions yet', 'Planned and done sets show here after your first session.'); }
  if (tab === 'time') { const last = prog.filter(x => duration(x) != null).slice(-12); h = last.length ? bars(last.map(duration), last.map(x => shortDate(x.date)), { label: 'Minutes per session', color: 'var(--body)', maxLabels: 6, fmt: v => `${v} min` }) + `<p class="note">Average ${Math.round(avg(last.map(duration)))} minutes, pauses not counted.</p>` : empty('timer', 'No timed sessions yet', 'Session length shows here after your first session.'); }
  if (tab === 'recovery') { const last = prog.slice(-12); h = last.length ? `${line([{ vals: last.map(x => x.feel?.effort ?? null), color: 'var(--mind)' }], last.map(x => shortDate(x.date)), { label: 'Effort after each session, 1 to 10', maxLabels: 6 })}<div class="list" style="margin-top:8px">${last.slice(-5).reverse().map(x => `<div class="kv"><span>${esc(shortDate(x.date))} \u00b7 ${esc(x.name)}</span><b>${x.readiness ? `Before: ${esc({ fresh: 'fresh', ok: 'OK', tired: 'tired', very: 'very tired' }[x.readiness.energy] || 'OK')}` : ''}${x.recovery ? ` \u00b7 Next day: ${esc({ fresh: 'fresh', sore: 'a bit sore', very: 'very sore' }[x.recovery])}` : ''}</b></div>`).join('')}</div><p class="note">Effort you rated after each session. Aim for most sessions around 6 to 8: hard work, with reps left over.</p>` : empty('heart', 'No sessions yet', 'How sessions felt shows here.'); }
  if (tab === 'records') { const pb = personalBests(S); h = pb.length ? `<div class="list">${pb.map(p => `<div class="kv"><span>${esc(EX[p.id].name)}</span><b>${p.v}${p.kind === 'hold' ? ' s' : ' reps'} \u00b7 ${esc(shortDate(p.date))}${p.v1 ? ' \u00b7 first version' : ''}</b></div>`).join('')}</div><p class="note">Your best single set on each exercise, for interest. The program never asks you to beat it.</p>` : empty('award', 'No records yet', 'Your best set on each exercise shows here.'); }
  if (tab === 'consistency') { const wk = weekCounts(S, T, 8), months = [monthKey(T), prevMonth(monthKey(T)), prevMonth(prevMonth(monthKey(T)))].reverse().map(mk => [mk, monthReport(S, mk)]);
    h = `${groupedBars(wk.map(w => ({ label: shortDate(w.from), vals: [w.strength + w.v1, w.easy + w.logged] })), { label: 'Sessions per week, last 8 weeks', colors: ['var(--body)', 'var(--sky)'], names: ['Strength', 'Easy days and activities'] })}<div class="legend"><span><i style="background:var(--body)"></i>Strength, first version included</span><span><i style="background:var(--sky)"></i>Easy days and activities</span></div>
      <div class="list" style="margin-top:10px">${months.map(([mk, m]) => `<div class="kv"><span>${esc(monthName(mk))}</span><b>${plural(m.strength, 'strength session')}, ${plural(m.easy + m.logged, 'easy day or activity', 'easy days or activities')}${m.v1 ? `, ${m.v1} from the first version` : ''}</b></div>`).join('')}</div><p class="note">Weeks run Saturday to Friday. Two strength sessions a week is enough to make progress. Rest weeks are part of training.</p>`; }
  const tools = `<div class="row" style="gap:6px;margin-top:12px"><button class="btn sm" data-act="month-report">${icon('calendar')} Monthly report</button><button class="btn ghost sm" data-act="export" data-f="csv">${icon('download')} Export as a spreadsheet</button><button class="btn ghost sm" data-act="export" data-f="json">${icon('download')} Export as a backup file</button></div>`;
  return card('Progress', tabs + `<div style="margin-top:12px">${h}</div>` + tools, { icon: 'trend', area: 'body' });
}
function monthSheet(mk0) {
  let mk = mk0 || monthKey(today());
  openSheet({ title: 'Monthly report', wide: true, body: '<div id="mr"></div>', init: el => { const box = el.querySelector('#mr'), draw = () => { const S = state(), m = monthReport(S, mk), p = monthReport(S, prevMonth(mk)), T = today();
    box.innerHTML = `<div class="row between" style="margin-bottom:10px"><button class="btn sm" data-mr="-1" aria-label="Month before">${icon('back')}</button><b>${esc(monthName(mk))}</b><button class="btn sm" data-mr="1" aria-label="Month after" ${mk >= monthKey(T) ? 'disabled' : ''}>${icon('chev')}</button></div>
      <div class="stats s3">${stat('Strength sessions', m.strength, m.partial ? `${m.partial} partly done` : '')}${stat('Easy days and activities', m.easy + m.logged)}${stat('Time training', `${fmt(m.minutes)} min`)}</div>
      <div class="stats s3" style="margin-top:8px">${stat('Sets done', `${m.setsDone} of ${m.setsPlanned}`, 'planned')}${stat('Average effort', m.effort.length ? avg(m.effort).toFixed(1) : '–', 'out of 10')}${stat('New records', m.pbs.length)}</div>
      ${m.pbs.length ? `<div class="list" style="margin-top:10px">${m.pbs.map(x => `<div class="kv"><span>${esc(EX[x.id].name)}</span><b>${x.v}${x.kind === 'hold' ? ' s' : ' reps'}</b></div>`).join('')}</div>` : ''}
      <p class="sm" style="margin-top:10px">${m.pain ? `Pain was noted after ${plural(m.pain, 'session')}. The easier version is suggested for that movement, and a doctor or physiotherapist is the right person to ask if it stays.` : 'No pain noted this month.'}${m.stopped ? ` ${plural(m.stopped, 'session')} stopped early, which is always fine.` : ''}</p>
      <p class="xs mute">The month before: ${plural(p.strength, 'strength session')} and ${plural(p.easy + p.logged, 'easy day or activity', 'easy days or activities')}. Shown for context, not as a target.</p>`;
    box.querySelectorAll('[data-mr]').forEach(b => b.onclick = () => { mk = +b.dataset.mr < 0 ? prevMonth(mk) : nextMonth(mk); draw(); }); }; draw(); } });
}
export function exportText(S, f) {
  if (f === 'csv') return historyCSV(S);
  return JSON.stringify({ app: 'Level 27', kind: 'workout history', version: 2, saved: new Date().toISOString(), sessions: S.sessions || {}, templates: S.templates || {}, training: S.training || {}, firstVersion: Object.values(S.days || {}).filter(d => d.workout).map(d => ({ date: d.date, workout: d.workout })) }, null, 1);
}

export const views = { calendar: calendarView, library: libraryView, recovery: recoveryView, journal: journalView, progress: progressView };
export function bind(root) {
  root.querySelectorAll('.seg').forEach(g => g.querySelectorAll('[data-seg]').forEach(b => b.addEventListener('click', () => { const n = g.getAttribute('aria-label'), v = b.dataset.v;
    if (n === 'Progress view') view.tab = v; else if (n === 'Exercise') view.slot = v; else if (n === 'Calendar view') { view.cal = v; view.off = 0; view.month = null; }
    else if (n.startsWith('Energy ')) { const k = EN.find(([, l]) => `Energy ${l.toLowerCase()}` === n)?.[0]; if (k) return putDay(today(), d => { d.food = { ...(d.food || {}), energy: { ...(d.food?.energy || {}), [k]: d.food?.energy?.[k] === v ? null : v } }; }); }
    else return; update(() => {}); })));
  const q = root.querySelector('#lib-q'); if (q) q.oninput = () => { const hit = new Set(searchEx(q.value)); let n = 0; root.querySelectorAll('.ex-item').forEach(x => { const on = hit.has(x.dataset.id); x.hidden = !on; n += on; }); root.querySelector('#lib-n').textContent = n ? plural(n, 'exercise') : 'Nothing matches. Try another word.'; };
  const note = root.querySelector('#jn-note'); if (note) note.onchange = () => putDay(today(), d => { d.food = { ...(d.food || {}), note: note.value.trim() }; });
  root.querySelectorAll('[data-imp]').forEach(i => i.onchange = () => { const a = ADAPTERS.find(x => x.id === i.dataset.imp), f = i.files?.[0]; if (a && f) importSheet(a, f); i.value = ''; });
}
export const actions = {
  'cal-nav': el => { const d = +el.dataset.dir, T = today(); if (view.cal === 'week') view.off = d === 0 ? 0 : view.off + d; else view.month = d === 0 ? null : d < 0 ? prevMonth(view.month || monthKey(T)) : nextMonth(view.month || monthKey(T)); update(() => {}); },
  'cal-day': el => calDay(el.dataset.d),
  'cal-undo': () => { update(st => { st.training = undoSchedule(training(st)); }); toast('Undone'); },
  checkin: () => openReadiness(null, today(), { checkin: true }),
  meal: el => putDay(today(), d => { const k = el.dataset.m; d.food = { ...(d.food || {}), meals: { ...(d.food?.meals || {}), [k]: !d.food?.meals?.[k] } }; }),
  jwater: el => putDay(today(), d => { const old = d.water || 0, nw = Math.max(0, Math.min(20, old + +el.dataset.d)); d.water = nw; xpAdd(d, 'body', nw - old); }),
  'month-report': () => monthSheet(),
  export: el => { const f = el.dataset.f, text = exportText(state(), f), blob = new Blob([text], { type: f === 'csv' ? 'text/csv' : 'application/json' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `level27-workouts-${today()}.${f}`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); toast('Saved to your downloads'); },
};
