// Morning and evening are separate: record completed overnight information on waking, review the day in the evening.
import { state, update } from '../core/store.js';
import { today, addDays, niceDate, monthKey } from '../core/time.js';
import { fmt, egp, plural } from '../core/format.js';
import { esc } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet, closeSheet, toast } from '../ui/sheet.js';
import { ring } from '../ui/charts.js';
import { bar } from '../ui/components.js';
import { PRAYERS } from '../calc/prayers.js';
import { CATS, PICK_CATS, monthMoney, moneyLeft } from '../calc/money.js';
import { AREAS } from '../calc/xp.js';
import { morningDates, parseMorning, saveMorning, wellbeingWeek, wellbeingWeeks, wellbeingFields, saveWellbeing } from '../calc/checkins.js';
import { daySummary, summaryLine } from '../calc/daysum.js';
import { day, putDay, xpAdd, todayList, toggleTask, newTask, setRank } from '../screens/shared.js';
import { isActive } from '../calc/taskops.js';
import * as W from '../calc/wallets.js';
import { checkFields, saveChecks, explainSheet, reconCenter } from './wallets.js';
export const STEPS = ['Tasks', 'Money left', 'Habits & prayers', 'Water', 'Today', 'Tomorrow'];
export function openMorningCheckin() {
  const max = today();
  const el = openSheet({ title: 'Morning check-in', body: `<form id="morning-form" class="col" novalidate>
    <label class="field"><span>Wake-up date</span><input class="input" type="date" name="date" value="${max}" max="${max}" required></label>
    <p class="note" id="morning-dates"></p>
    <label class="field"><span>Sleep last night (hours)</span><input class="input" name="sleep" inputmode="decimal"></label>
    <label class="field"><span>Steps yesterday</span><input class="input" name="steps" inputmode="numeric"></label>
    <label class="field"><span>Resting heart rate on waking (bpm)</span><input class="input" name="rhr" inputmode="numeric"></label>
    <p class="mute sm">All readings are optional. Leave an unknown reading blank; saved readings are not erased.</p>
    ${W.walletsOn(state()) ? `<fieldset class="col" style="margin-top:6px"><legend class="sm"><b>Money this morning</b></legend><p class="xs mute">Each amount starts at what the wallet held when you last closed it. Save to confirm them all, or change any that's different.</p><div data-wallets>${checkFields(state())}</div></fieldset>` : ''}<small class="err" role="alert" hidden></small>
    </form>`, foot: '<button class="btn pri block" form="morning-form">Save morning check-in</button>' });
  const f = el.querySelector('#morning-form'), field = name => f.elements.namedItem(name), err = f.querySelector('.err');
  const validDate = date => /^\d{4}-\d{2}-\d{2}$/.test(date) && date <= max && Number.isFinite(Date.parse(date));
  function load() {
    const date = field('date').value;
    if (!validDate(date)) return;
    const dates = morningDates(date), d = day(dates.wake), yd = day(dates.steps);
    field('sleep').value = d.sleep ?? ''; field('rhr').value = d.rhr ?? ''; field('steps').value = yd.steps ?? '';
    f.querySelector('#morning-dates').textContent = `Sleep and resting heart rate: ${niceDate(dates.wake)}. Steps: ${niceDate(dates.steps)}.`;
    err.hidden = true;
  }
  field('date').onchange = load;
  f.onsubmit = e => {
    e.preventDefault();
    const date = field('date').value;
    if (!validDate(date)) { err.textContent = 'Choose a valid wake-up date, not in the future.'; err.hidden = false; return; }
    const values = parseMorning(Object.fromEntries(['sleep', 'steps', 'rhr'].map(k => [k, field(k).value])));
    if (values.error) { err.textContent = values.error; err.hidden = false; return; }
    const wbox = f.querySelector('[data-wallets]'); let diffs = [];
    if (wbox) { if (date !== max) { err.textContent = 'Wallet balances are for this morning. Pick today, or save the readings first.'; err.hidden = false; return; }
      try { diffs = saveChecks(wbox, 'morning'); } catch (x) { err.textContent = x.message; err.hidden = false; return; } }
    update(S => saveMorning(S, date, values));
    closeSheet(true); toast(diffs.length ? `Morning check-in saved. ${diffs.length === 1 ? 'One wallet is' : diffs.length + ' wallets are'} different from expected.` : 'Morning check-in saved');
    if (diffs.length) explainSheet(diffs[0].check.id, diffs.slice(1).map(d => d.check.id));
  };
  load();
}

export function openWeeklyWellbeing(initial = wellbeingWeek(today())) {
  const choices = wellbeingWeeks(state(), today());
  const weekLabel = week => `${niceDate(week)} – ${niceDate(addDays(week, 6))}, ${addDays(week, 6).slice(0, 4)}`;
  const el = openSheet({ title: 'Weekly wellbeing check-in', body: `<form id="weekly-wellbeing" class="col">
    <label class="field"><span>Week (Saturday–Friday)</span><select class="input" name="week">${choices.map(week => `<option value="${week}" ${week === initial ? 'selected' : ''}>${esc(weekLabel(week))}${state().weeks?.[week]?.wellbeing?.savedAt ? ' · recorded' : ''}</option>`).join('')}</select></label>
    ${Object.entries(wellbeingFields).map(([key, [label, options]]) => `<label class="field"><span>${esc(label)}</span><select class="input" name="${key}"><option value="">Prefer not to answer</option>${options.map(value => `<option value="${esc(value)}">${esc(value)}</option>`).join('')}</select></label>`).join('')}
    <label class="field"><span>Anything you want to remember? (optional)</span><textarea class="input" name="note" maxlength="500" rows="3"></textarea></label>
    <p class="mute sm">Optional reflection, not a score. No XP, targets or streak penalties.</p><small class="err" role="alert" hidden></small></form>`,
    foot: '<button class="btn ghost" data-close>Later</button><button class="btn pri grow" form="weekly-wellbeing">Save check-in</button>' });
  const f = el.querySelector('#weekly-wellbeing'), field = key => f.elements.namedItem(key), err = f.querySelector('.err');
  const keys = [...Object.keys(wellbeingFields), 'note'], drafts = new Map();
  let selected = field('week').value;
  const read = () => Object.fromEntries(keys.map(key => [key, field(key).value]));
  function load() {
    const record = drafts.get(selected) || state().weeks?.[selected]?.wellbeing || {};
    for (const key of keys) field(key).value = record[key] || '';
    err.hidden = true;
  }
  field('week').onchange = () => { drafts.set(selected, read()); selected = field('week').value; load(); };
  f.onsubmit = e => {
    e.preventDefault();
    if (!choices.includes(selected)) return;
    try { update(S => saveWellbeing(S, selected, read())); }
    catch (e) { err.textContent = e.message; err.hidden = false; return; }
    closeSheet(true); toast('Weekly wellbeing check-in saved');
  };
  load();
}

export function openCheckin(start = 0) {
  let i = start; const t0 = Date.now(), T = today(), wasChecked = !!day(T).checked; const current = () => { if (today() === T) return true; closeSheet(); toast('A new day has started. Open the check-in again.'); return false; };
  const el = openSheet({ title: 'Evening check-in', wide: true, body: '<div id="ci"></div>', foot: '<button class="btn ghost" id="ci-back">Back</button><button class="btn ghost" id="ci-skip">Skip</button><button class="btn pri grow" id="ci-next">Next</button>' });
  const box = el.querySelector('#ci'), back = el.querySelector('#ci-back'), next = el.querySelector('#ci-next'), skip = el.querySelector('#ci-skip');
  function draw() {
    const S = state(), d = day(T), n = STEPS.length;
    const head = `<div class="row between xs mute"><span>Step ${i + 1} of ${n} · ${esc(STEPS[i])}</span><span>About 3 minutes</span></div><div style="margin:6px 0 14px">${bar((i + 1) / n)}</div>`;
    back.disabled = i === 0; skip.hidden = i !== 4; next.textContent = i === n - 1 ? 'Finish' : 'Next';
    let h = '';
    if (i === 0) { const list = todayList(), open = list.filter(t => !t.done); h = `<h3>What did you get done?</h3><p class="mute sm">Tick what's done. What's left moves to tomorrow by itself, or let it go.</p><div class="list">${list.map(t => `<div class="item ${t.done ? 'done' : ''}"><button class="tick" role="checkbox" aria-checked="${t.done}" data-t="${esc(t.id)}" aria-label="${esc(t.title)}">${icon('check')}</button><div class="grow t">${t.main ? '<span class="chip info" style="margin-inline-end:6px">Main</span>' : ''}${esc(t.title)}</div>${t.done ? '' : `<button class="btn ghost sm" data-drop="${esc(t.id)}">Let go</button>`}</div>`).join('') || '<p class="mute sm">No tasks today.</p>'}</div>${open.length ? `<p class="note">${plural(open.length, 'task')} will show tomorrow.</p>` : ''}`; }
    if (i === 1) { const mm = monthMoney(S, monthKey(T)), ml = moneyLeft(mm), spent = (d.spends || []).reduce((a, x) => a + x.a, 0);
      const wOn = W.walletsOn(S), counted = wOn && W.ledger(S).checks.some(c => c.when === 'evening' && c.date === T);
      h = (wOn ? `<h3>Your wallets tonight</h3>${counted ? `<p class="sm">Counted tonight. ${(r => r.pendingTotal ? `${egp(r.pendingTotal)} isn't explained yet. You can explain it after the check-in, or any time in Money.` : 'Everything matches.')(W.reconciliation(S))}</p>` : `<p class="mute sm">Each amount is what the wallet should hold now. Change any that's different; a difference is never guessed.</p><div data-wallets>${checkFields(S)}</div><small class="err" id="ci-werr" role="alert" hidden></small>`}<hr style="margin:16px 0">` : '') + `<h3>How much money do you have left?</h3><p class="mute sm">The real figure from your wallet and account. Expected now: <b>${egp(mm.expected)}</b>. Leave blank to keep your existing report.</p><div class="input-unit" style="margin-top:10px;max-width:240px"><input class="input" id="ci-ml" inputmode="decimal" placeholder="${fmt(ml.value)}" aria-label="Money left"><span>EGP</span></div><small class="err" id="ci-mlerr" hidden>Type an amount of 0 or more.</small>
      <p class="sm" style="margin-top:14px">Spent today: <b>${egp(spent)}</b> in ${plural((d.spends || []).length, 'item')}. Forgot one?</p><form id="ci-sp" class="row nowrap" style="margin-top:8px"><input class="input" name="a" inputmode="decimal" placeholder="Amount" aria-label="Amount" style="max-width:110px"><input class="input" name="n" placeholder="What for" aria-label="What for">${W.walletsOn(S) ? `<select class="input" name="w" aria-label="Paid from" style="max-width:140px">${W.activeWallets(S).map(w => `<option value="${esc(w.id)}">${esc(w.name)}</option>`).join('')}</select>` : ''}<select class="input" name="c" aria-label="Category" style="max-width:130px">${PICK_CATS.map(c => `<option value="${c[0]}">${c[1]}</option>`).join('')}</select><button class="btn">Add</button></form><small class="err" id="ci-sperr" hidden>Type an amount above 0.</small>`; }
    if (i === 2) h = `<h3>Your two habits</h3>${Object.entries(S.settings.habits || {}).map(([k, nm]) => `<div class="item"><div class="grow t">${esc(nm)}</div><div class="seg" role="group" aria-label="${esc(nm)}"><button data-h="${k}" data-v="yes" aria-pressed="${d.habits?.[k] === 'yes'}">Kept</button><button data-h="${k}" data-v="no" aria-pressed="${d.habits?.[k] === 'no'}">Not today</button></div></div>`).join('') || '<p class="mute sm">No habits set. You can add them in You.</p>'}<h3 style="margin-top:16px">Prayers today</h3><div class="prayers" style="margin-top:8px">${PRAYERS.map(k => `<button data-p="${k}" aria-pressed="${(d.prayers || []).includes(k)}"><span>${k}</span></button>`).join('')}</div>`;
    if (i === 3) h = `<h3 style="margin-top:16px">Water</h3><div class="row nowrap"><button class="btn icon-btn" data-w="-1" aria-label="One glass less">${icon('minus')}</button><b class="num" style="font-size:28px;min-width:60px;text-align:center" aria-live="polite">${d.water || 0}</b><button class="btn icon-btn" data-w="1" aria-label="One glass more">${icon('plus')}</button><span class="mute sm">of ${S.settings.waterGoal || 8} glasses</span></div>`;
    if (i === 4) h = `<h3>One line about today</h3><p class="mute sm">Anything: how it went, what you noticed. Optional.</p><input class="input" id="ci-note" maxlength="200" value="${esc(d.note || '')}" style="margin-top:8px" aria-label="One line about today">`;
    if (i === 5) { const tm = Object.entries(S.tasks).find(([, t]) => isActive(t) && t.main && !t.done && t.date === addDays(T, 1));
      h = `<h3>One thing to do better tomorrow</h3><input class="input" id="ci-imp" maxlength="140" value="${esc(d.improve || '')}" placeholder="For example: sleep by 11" style="margin-top:8px" aria-label="One thing to do better tomorrow"><label class="field" style="margin-top:14px"><span>Tomorrow's main priority (optional)</span><input class="input" id="ci-main" maxlength="140" value="${esc(tm?.[1].title || '')}" placeholder="The one thing that matters most" aria-label="Tomorrow's main priority"></label><p class="note">${esc(niceDate(addDays(T, 1)))}</p>`; }
    box.innerHTML = head + h; bind();
  }
  function saveStep() {
    if (!current()) return false;
    const q = s => box.querySelector(s);
    if (i === 1 && q('[data-wallets]')) { try { saveChecks(q('[data-wallets]'), 'evening'); } catch (x) { q('#ci-werr').textContent = x.message; q('#ci-werr').hidden = false; return false; } }
    if (i === 1) { const v = q('#ci-ml').value.trim(); if (v !== '') { if (!(Number.isFinite(+v) && +v >= 0)) { q('#ci-mlerr').hidden = false; return false; } putDay(T, d => { if (d.moneyLeft == null) xpAdd(d, 'money', 10); d.moneyLeft = Math.round(+v); d.moneyLeftAt = Date.now(); }); } }
    if (i === 4) { const v = q('#ci-note').value.trim(); putDay(T, d => { d.note = v; }); }
    if (i === 5) { const imp = q('#ci-imp').value.trim(), v = q('#ci-main').value.trim(), tmr = addDays(T, 1);
      if (v) { const ex = Object.entries(state().tasks).find(([, t]) => isActive(t) && t.main && !t.done && t.date === tmr); if (ex) update(st => { st.tasks[ex[0]].title = v; }); else newTask({ title: v, date: tmr, main: true }); }
      putDay(T, d => { d.improve = imp; d.checkinSecs = Math.round((Date.now() - t0) / 1000); if (!d.checked) { d.checked = true; xpAdd(d, 'mind', 15); } }); }
    return true;
  }
  function bind() {
    box.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { if (!current()) return; toggleTask(b.dataset.t); draw(); });
    box.querySelectorAll('[data-drop]').forEach(b => b.onclick = () => { if (!current()) return; update(st => { Object.assign(st.tasks[b.dataset.drop], { dropped: true, status: 'dropped', main: false, second: false }); }); draw(); });
    box.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { if (!current()) return; const k = b.dataset.p; putDay(T, d => { d.prayers ||= []; if (d.prayers.includes(k)) { d.prayers = d.prayers.filter(x => x !== k); xpAdd(d, 'faith', -4); } else { d.prayers.push(k); xpAdd(d, 'faith', 4); } }); draw(); });
    box.querySelectorAll('[data-w]').forEach(b => b.onclick = () => { if (!current()) return; putDay(T, d => { const o = d.water || 0, n = Math.max(0, Math.min(20, o + +b.dataset.w)); d.water = n; xpAdd(d, 'body', n - o); }); draw(); });
    box.querySelectorAll('[data-h]').forEach(b => b.onclick = () => { if (!current()) return; const k = b.dataset.h, v = b.dataset.v; putDay(T, d => { d.habits ||= {}; const o = d.habits[k]; if (o === 'yes') xpAdd(d, 'mind', -10); d.habits[k] = o === v ? undefined : v; if (d.habits[k] === 'yes') xpAdd(d, 'mind', 10); }); draw(); });
    const f = box.querySelector('#ci-sp'); if (f) f.onsubmit = e => { e.preventDefault(); if (!current()) return; const a = +f.a.value; if (!(Number.isFinite(a) && a > 0)) { box.querySelector('#ci-sperr').hidden = false; return; } putDay(T, d => { d.spends ||= []; const now = Date.now(); d.spends.push({ id: now.toString(36) + Math.random().toString(36).slice(2, 6), a: Math.round(a * 100) / 100, n: f.n.value.trim() || CATS.find(c => c[0] === f.c.value)[1], c: f.c.value, t: now, ...(f.w ? { w: f.w.value, at: now } : {}) }); xpAdd(d, 'money', 2); }); toast('Spending added'); draw(); };
  }
  back.onclick = () => { if (!current()) return; if (i > 0) { i--; draw(); } };
  skip.onclick = () => { if (!current()) return; i++; draw(); };
  next.onclick = () => { if (!saveStep()) return; if (i === STEPS.length - 1) { closeSheet(true); openSummary(T, true, !wasChecked); return; } i++; draw(); };
  draw();
}
/** The day's summary: XP, tasks, habits, prayers, money and how complete the day is. */
export function openSummary(T, fresh = false, earned = false) {
  const S = state(), s = daySummary(S, T, todayList());
  const st = (k, v, n = '') => `<div class="stat"><span class="k">${k}</span><span class="v" style="font-size:20px">${v}</span>${n ? `<span class="n">${n}</span>` : ''}</div>`;
  openSheet({ title: fresh ? 'Check-in done' : 'Today\u2019s summary', wide: true, body: `<div class="row nowrap" style="gap:18px">${ring(s.pc, 110, { w: 10, color: 'var(--body)', label: `Day ${Math.round(s.pc * 100)}% complete`, center: `<b class="num" style="font-size:26px">${Math.round(s.pc * 100)}%</b><br><span class="xs mute">of today</span>` })}<div class="grow"><h3>${esc(summaryLine(s))}</h3><p class="sm mute" style="margin-top:4px">${esc(niceDate(T))}${earned ? ' · +15 Mind for the check-in' : ''}</p></div></div>
    <div class="stats s3" style="margin-top:16px">${st('XP earned', '+' + fmt(s.xpTotal), Object.entries(s.xp).filter(([, v]) => v).map(([k, v]) => `${AREAS[k]} ${v}`).join(' · '))}${st('Tasks done', `${s.tasksDone} of ${s.tasksTotal}`)}${st('Habits kept', `${s.habits.kept} of ${s.habits.of}`)}${st('Prayers', `${s.prayers} of 5`)}${st('Spent today', egp(s.spent), plural(s.spendCount, 'item'))}${st('Money left', s.moneyLeft != null ? egp(s.moneyLeft) : 'Not reported')}</div>
    ${s.note ? `<p class="sm" style="margin-top:14px"><b>Today:</b> ${esc(s.note)}</p>` : ''}${s.improve ? `<p class="sm" style="margin-top:6px"><b>Tomorrow:</b> ${esc(s.improve)}</p>` : ''}
    <p class="note">The percentage is the share done of each part that applies today: tasks, prayers, habits, water and the check-in. It's a picture of the day, not a grade.</p>
    ${W.walletsOn(S) && W.reconciliation(S).pendingTotal ? `<div class="banner" style="margin-top:12px"><span class="ic">${icon('money')}</span><div class="grow sm">${egp(W.reconciliation(S).pendingTotal)} in your wallets isn't explained yet. No need to remember now.</div><button class="btn sm" data-recon>Explain</button></div>` : ''}`,
    foot: `<button class="btn pri block" data-close>Close</button>`, init: el => el.querySelector('[data-recon]')?.addEventListener('click', () => reconCenter()) });
}
