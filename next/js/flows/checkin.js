// The evening check-in: seven short steps, about three minutes. Each step saves as you go, so closing half-way
// loses nothing. 1 tasks, 2 money left, 3 the two habits, 4 sleep, 5 watch numbers (optional), 6 one line about
// today, 7 one thing to do better tomorrow. Then the day's summary. It never scolds an unfinished day.
import { state, update } from '../core/store.js';
import { today, addDays, niceDate, monthKey } from '../core/time.js';
import { fmt, egp, plural } from '../core/format.js';
import { esc } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet, closeSheet, toast } from '../ui/sheet.js';
import { ring } from '../ui/charts.js';
import { bar } from '../ui/components.js';
import { PRAYERS } from '../calc/prayers.js';
import { CATS, monthMoney, moneyLeft } from '../calc/money.js';
import { AREAS } from '../calc/xp.js';
import { daySummary, summaryLine } from '../calc/daysum.js';
import { day, putDay, xpAdd, todayList, toggleTask, newTask, setRank } from '../screens/shared.js';
export const STEPS = ['Tasks', 'Money left', 'Habits', 'Sleep', 'Watch', 'Today', 'Tomorrow'];
export function openCheckin(start = 0) {
  let i = start; const t0 = Date.now();
  const el = openSheet({ title: 'Evening check-in', wide: true, body: '<div id="ci"></div>', foot: '<button class="btn ghost" id="ci-back">Back</button><button class="btn ghost" id="ci-skip">Skip</button><button class="btn pri grow" id="ci-next">Next</button>' });
  const box = el.querySelector('#ci'), back = el.querySelector('#ci-back'), next = el.querySelector('#ci-next'), skip = el.querySelector('#ci-skip');
  function draw() {
    const S = state(), T = today(), d = day(T), n = STEPS.length;
    const head = `<div class="row between xs mute"><span>Step ${i + 1} of ${n} · ${esc(STEPS[i])}</span><span>About 3 minutes</span></div><div style="margin:6px 0 14px">${bar((i + 1) / n)}</div>`;
    back.disabled = i === 0; skip.hidden = i !== 4; next.textContent = i === n - 1 ? 'Finish' : 'Next';
    let h = '';
    if (i === 0) { const list = todayList(), open = list.filter(t => !t.done); h = `<h3>What did you get done?</h3><p class="mute sm">Tick what's done. What's left moves to tomorrow by itself, or let it go.</p><div class="list">${list.map(t => `<div class="item ${t.done ? 'done' : ''}"><button class="tick" role="checkbox" aria-checked="${t.done}" data-t="${esc(t.id)}" aria-label="${esc(t.title)}">${icon('check')}</button><div class="grow t">${t.main ? '<span class="chip info" style="margin-inline-end:6px">Main</span>' : ''}${esc(t.title)}</div>${t.done ? '' : `<button class="btn ghost sm" data-drop="${esc(t.id)}">Let go</button>`}</div>`).join('') || '<p class="mute sm">No tasks today.</p>'}</div>${open.length ? `<p class="note">${plural(open.length, 'task')} will show tomorrow.</p>` : ''}`; }
    if (i === 1) { const mm = monthMoney(S, monthKey(T)), ml = moneyLeft(mm), spent = (d.spends || []).reduce((a, x) => a + x.a, 0);
      h = `<h3>How much money do you have left?</h3><p class="mute sm">The real figure from your wallet and account. Expected now: <b>${egp(mm.expected)}</b>.</p><div class="input-unit" style="margin-top:10px;max-width:240px"><input class="input" id="ci-ml" inputmode="decimal" value="${d.moneyLeft ?? ''}" placeholder="${fmt(ml.value)}" aria-label="Money left"><span>EGP</span></div><small class="err" id="ci-mlerr" hidden>Type an amount of 0 or more.</small>
      <p class="sm" style="margin-top:14px">Spent today: <b>${egp(spent)}</b> in ${plural((d.spends || []).length, 'item')}. Forgot one?</p><form id="ci-sp" class="row nowrap" style="margin-top:8px"><input class="input" name="a" inputmode="decimal" placeholder="Amount" aria-label="Amount" style="max-width:110px"><input class="input" name="n" placeholder="What for" aria-label="What for"><select class="input" name="c" aria-label="Category" style="max-width:130px">${CATS.map(c => `<option value="${c[0]}">${c[1]}</option>`).join('')}</select><button class="btn">Add</button></form><small class="err" id="ci-sperr" hidden>Type an amount above 0.</small>`; }
    if (i === 2) h = `<h3>Your two habits</h3>${Object.entries(S.settings.habits || {}).map(([k, nm]) => `<div class="item"><div class="grow t">${esc(nm)}</div><div class="seg" role="group" aria-label="${esc(nm)}"><button data-h="${k}" data-v="yes" aria-pressed="${d.habits?.[k] === 'yes'}">Kept</button><button data-h="${k}" data-v="no" aria-pressed="${d.habits?.[k] === 'no'}">Not today</button></div></div>`).join('') || '<p class="mute sm">No habits set. You can add them in You.</p>'}<h3 style="margin-top:16px">Prayers today</h3><div class="prayers" style="margin-top:8px">${PRAYERS.map(k => `<button data-p="${k}" aria-pressed="${(d.prayers || []).includes(k)}"><span>${k}</span></button>`).join('')}</div>`;
    if (i === 3) h = `<h3>Sleep</h3><label class="field"><span>Hours slept last night</span><input class="input" id="ci-sleep" inputmode="decimal" value="${d.sleep ?? ''}" placeholder="For example 7.5" style="max-width:200px"></label><small class="err" id="ci-serr" hidden>Type hours between 0 and 16.</small><h3 style="margin-top:16px">Water</h3><div class="row nowrap"><button class="btn icon-btn" data-w="-1" aria-label="One glass less">${icon('minus')}</button><b class="num" style="font-size:28px;min-width:60px;text-align:center" aria-live="polite">${d.water || 0}</b><button class="btn icon-btn" data-w="1" aria-label="One glass more">${icon('plus')}</button><span class="mute sm">of ${S.settings.waterGoal || 8} glasses</span></div>`;
    if (i === 4) h = `<h3>Watch numbers (optional)</h3><p class="mute sm">From your watch app, if you'd like to keep them. Skip any of them.</p><div class="grid2" style="margin-top:10px"><label class="field"><span>Steps today</span><input class="input" id="ci-steps" inputmode="numeric" value="${d.steps ?? ''}"></label><label class="field"><span>Resting heart rate</span><input class="input" id="ci-rhr" inputmode="numeric" value="${d.rhr ?? ''}"></label></div><label class="field" style="margin-top:8px"><span>Pod reading</span><input class="input" id="ci-pod" inputmode="numeric" value="${d.pod ?? ''}" placeholder="Number on the pod" style="max-width:200px"></label><small class="err" id="ci-werr" hidden>Use whole numbers: steps up to 100,000, heart rate 30 to 220.</small>`;
    if (i === 5) h = `<h3>One line about today</h3><p class="mute sm">Anything: how it went, what you noticed. Optional.</p><input class="input" id="ci-note" maxlength="200" value="${esc(d.note || '')}" style="margin-top:8px" aria-label="One line about today">`;
    if (i === 6) { const tm = Object.entries(S.tasks).find(([, t]) => t.main && !t.done && t.date === addDays(T, 1));
      h = `<h3>One thing to do better tomorrow</h3><input class="input" id="ci-imp" maxlength="140" value="${esc(d.improve || '')}" placeholder="For example: sleep by 11" style="margin-top:8px" aria-label="One thing to do better tomorrow"><label class="field" style="margin-top:14px"><span>Tomorrow's main priority (optional)</span><input class="input" id="ci-main" maxlength="140" value="${esc(tm?.[1].title || '')}" placeholder="The one thing that matters most" aria-label="Tomorrow's main priority"></label><p class="note">${esc(niceDate(addDays(T, 1)))}</p>`; }
    box.innerHTML = head + h; bind();
  }
  function saveStep() {
    const T = today(), q = s => box.querySelector(s), num = v => v === '' ? null : +v;
    if (i === 1) { const v = q('#ci-ml').value.trim(); if (v !== '') { if (!(+v >= 0)) { q('#ci-mlerr').hidden = false; return false; } putDay(T, d => { if (d.moneyLeft == null) xpAdd(d, 'money', 10); d.moneyLeft = Math.round(+v); d.moneyLeftAt = Date.now(); }); } }
    if (i === 3) { const v = q('#ci-sleep').value.trim(); if (v !== '') { const n = +v; if (!(n >= 0 && n <= 16)) { q('#ci-serr').hidden = false; return false; } putDay(T, d => { if (d.sleep == null) xpAdd(d, 'body', 5); d.sleep = Math.round(n * 2) / 2; }); } }
    if (i === 4) { const st = num(q('#ci-steps').value.trim()), rhr = num(q('#ci-rhr').value.trim()), pod = num(q('#ci-pod').value.trim());
      if ((st != null && !(Number.isInteger(st) && st >= 0 && st <= 100000)) || (rhr != null && !(Number.isInteger(rhr) && rhr >= 30 && rhr <= 220)) || (pod != null && !(pod >= 0))) { q('#ci-werr').hidden = false; return false; }
      putDay(T, d => { if (st != null) { if (d.steps == null) xpAdd(d, 'body', 5); d.steps = st; } if (rhr != null) d.rhr = rhr; if (pod != null) d.pod = Math.round(pod); }); }
    if (i === 5) { const v = q('#ci-note').value.trim(); putDay(T, d => { d.note = v; }); }
    if (i === 6) { const imp = q('#ci-imp').value.trim(), v = q('#ci-main').value.trim(), tmr = addDays(T, 1);
      if (v) { const ex = Object.entries(state().tasks).find(([, t]) => t.main && !t.done && t.date === tmr); if (ex) update(st => { st.tasks[ex[0]].title = v; }); else newTask({ title: v, date: tmr, main: true }); }
      putDay(T, d => { d.improve = imp; d.checkinSecs = Math.round((Date.now() - t0) / 1000); if (!d.checked) { d.checked = true; xpAdd(d, 'mind', 15); } }); }
    return true;
  }
  function bind() {
    const T = today();
    box.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { toggleTask(b.dataset.t); draw(); });
    box.querySelectorAll('[data-drop]').forEach(b => b.onclick = () => { update(st => { Object.assign(st.tasks[b.dataset.drop], { dropped: true, status: 'dropped', main: false, second: false }); }); draw(); });
    box.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { const k = b.dataset.p; putDay(T, d => { d.prayers ||= []; if (d.prayers.includes(k)) { d.prayers = d.prayers.filter(x => x !== k); xpAdd(d, 'faith', -4); } else { d.prayers.push(k); xpAdd(d, 'faith', 4); } }); draw(); });
    box.querySelectorAll('[data-w]').forEach(b => b.onclick = () => { putDay(T, d => { const o = d.water || 0, n = Math.max(0, Math.min(20, o + +b.dataset.w)); d.water = n; xpAdd(d, 'body', n - o); }); draw(); });
    box.querySelectorAll('[data-h]').forEach(b => b.onclick = () => { const k = b.dataset.h, v = b.dataset.v; putDay(T, d => { d.habits ||= {}; const o = d.habits[k]; if (o === 'yes') xpAdd(d, 'mind', -10); d.habits[k] = o === v ? undefined : v; if (d.habits[k] === 'yes') xpAdd(d, 'mind', 10); }); draw(); });
    const f = box.querySelector('#ci-sp'); if (f) f.onsubmit = e => { e.preventDefault(); const a = +f.a.value; if (!(a > 0)) { box.querySelector('#ci-sperr').hidden = false; return; } putDay(T, d => { d.spends ||= []; d.spends.push({ id: Date.now().toString(36), a: Math.round(a), n: f.n.value.trim() || CATS.find(c => c[0] === f.c.value)[1], c: f.c.value, t: Date.now() }); xpAdd(d, 'money', 2); }); toast('Spending added'); draw(); };
  }
  back.onclick = () => { if (i > 0) { i--; draw(); } };
  skip.onclick = () => { i++; draw(); };
  next.onclick = () => { if (!saveStep()) return; if (i === STEPS.length - 1) { closeSheet(true); openSummary(today(), true); return; } i++; draw(); };
  draw();
}
/** The day's summary: XP, tasks, habits, prayers, money and how complete the day is. */
export function openSummary(T, fresh = false) {
  const S = state(), s = daySummary(S, T, todayList());
  const st = (k, v, n = '') => `<div class="stat"><span class="k">${k}</span><span class="v" style="font-size:20px">${v}</span>${n ? `<span class="n">${n}</span>` : ''}</div>`;
  openSheet({ title: fresh ? 'Check-in done' : 'Today\u2019s summary', wide: true, body: `<div class="row nowrap" style="gap:18px">${ring(s.pc, 110, { w: 10, color: 'var(--body)', label: `Day ${Math.round(s.pc * 100)}% complete`, center: `<b class="num" style="font-size:26px">${Math.round(s.pc * 100)}%</b><br><span class="xs mute">of today</span>` })}<div class="grow"><h3>${esc(summaryLine(s))}</h3><p class="sm mute" style="margin-top:4px">${esc(niceDate(T))}${fresh ? ' · +15 Mind for the check-in' : ''}</p></div></div>
    <div class="stats s3" style="margin-top:16px">${st('XP earned', '+' + fmt(s.xpTotal), Object.entries(s.xp).filter(([, v]) => v).map(([k, v]) => `${AREAS[k]} ${v}`).join(' · '))}${st('Tasks done', `${s.tasksDone} of ${s.tasksTotal}`)}${st('Habits kept', `${s.habits.kept} of ${s.habits.of}`)}${st('Prayers', `${s.prayers} of 5`)}${st('Spent today', egp(s.spent), plural(s.spendCount, 'item'))}${st('Money left', s.moneyLeft != null ? egp(s.moneyLeft) : 'Not reported')}</div>
    ${s.note ? `<p class="sm" style="margin-top:14px"><b>Today:</b> ${esc(s.note)}</p>` : ''}${s.improve ? `<p class="sm" style="margin-top:6px"><b>Tomorrow:</b> ${esc(s.improve)}</p>` : ''}
    <p class="note">The percentage is the share done of each part that applies today: tasks, prayers, habits, water and the check-in. It's a picture of the day, not a grade.</p>`,
    foot: `<button class="btn pri block" data-close>Close</button>` });
}
