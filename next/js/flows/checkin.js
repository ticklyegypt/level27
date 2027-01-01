// The evening check-in: 7 short steps, each saves as you go, so closing half-way loses nothing.
import { state, update } from '../core/store.js';
import { today, addDays, niceDate, monthKey } from '../core/time.js';
import { fmt, egp, plural } from '../core/format.js';
import { esc } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet, closeSheet, toast } from '../ui/sheet.js';
import { PRAYERS } from '../calc/prayers.js';
import { CATS, monthMoney, moneyLeft } from '../calc/money.js';
import { day, putDay, xpAdd, todayList, toggleTask, newTask } from '../screens/shared.js';
const STEPS = ['Tasks', 'Prayers', 'Body', 'Habits', 'Money', 'Pod', 'Tomorrow'];
export function openCheckin(start = 0) {
  let i = start;
  const el = openSheet({ title: 'Evening check-in', wide: true, body: '<div id="ci"></div>', foot: '<button class="btn ghost" id="ci-back">Back</button><button class="btn pri grow" id="ci-next">Next</button>', init: root => {
    root.querySelector('#ci-back').onclick = () => { if (i > 0) { i--; draw(); } };
    root.querySelector('#ci-next').onclick = () => { if (i < STEPS.length) { i++; draw(); } else closeSheet(); };
  } });
  const box = el.querySelector('#ci'), back = el.querySelector('#ci-back'), next = el.querySelector('#ci-next');
  function draw() {
    const S = state(), T = today(), d = day(T);
    const steps = `<ol class="steps" aria-label="Step ${Math.min(i + 1, 7)} of 7">${STEPS.map((s, k) => `<li class="${k < i ? 'done' : k === i ? 'now' : ''}">${esc(s)}</li>`).join('')}</ol>`;
    back.disabled = i === 0; back.hidden = i === STEPS.length; next.textContent = i === STEPS.length ? 'Close' : i === STEPS.length - 1 ? 'Finish' : 'Next';
    let h = '';
    if (i === 0) { const list = todayList(); h = `<h3>What did you get done?</h3><p class="mute sm">Tick what's done. What's left moves to tomorrow by itself.</p><div class="list">${list.map(t => `<div class="item ${t.done ? 'done' : ''}"><button class="tick" role="checkbox" aria-checked="${t.done}" data-t="${esc(t.id)}" aria-label="${esc(t.title)}">${icon('check')}</button><div class="grow t">${esc(t.title)}</div></div>`).join('') || '<p class="mute sm">No tasks today.</p>'}</div>`; }
    if (i === 1) h = `<h3>Prayers today</h3><div class="prayers" style="margin-top:10px">${PRAYERS.map(k => `<button data-p="${k}" aria-pressed="${(d.prayers || []).includes(k)}"><span>${k}</span></button>`).join('')}</div>`;
    if (i === 2) h = `<h3>Water and sleep</h3><label class="field"><span>Glasses of water</span><div class="row nowrap"><button class="btn icon-btn" data-w="-1" aria-label="One less">${icon('minus')}</button><b class="num" style="font-size:28px;min-width:60px;text-align:center" aria-live="polite">${d.water || 0}</b><button class="btn icon-btn" data-w="1" aria-label="One more">${icon('plus')}</button><span class="mute sm">of ${S.settings.waterGoal || 8}</span></div></label><label class="field"><span>Hours slept last night</span><input class="input" id="ci-sleep" inputmode="decimal" value="${d.sleep ?? ''}" placeholder="For example 7.5"></label><small class="err" id="ci-serr" hidden>Type hours between 0 and 16.</small>`;
    if (i === 3) h = `<h3>Habits</h3>${Object.entries(S.settings.habits || {}).map(([k, n]) => `<div class="item"><div class="grow t">${esc(n)}</div><div class="seg" role="group" aria-label="${esc(n)}"><button data-h="${k}" data-v="yes" aria-pressed="${d.habits?.[k] === 'yes'}">Kept</button><button data-h="${k}" data-v="no" aria-pressed="${d.habits?.[k] === 'no'}">Not today</button></div></div>`).join('') || '<p class="mute sm">No habits set. You can add them in You.</p>'}`;
    if (i === 4) { const mm = monthMoney(S, monthKey(T)), ml = moneyLeft(mm); h = `<h3>Money today</h3><p class="mute sm">Spent today: <b>${egp((d.spends || []).reduce((a, x) => a + x.a, 0))}</b> in ${plural((d.spends || []).length, 'item')}.</p><form id="ci-sp" class="row nowrap" style="margin-top:8px"><input class="input" name="a" inputmode="decimal" placeholder="Amount" aria-label="Amount" style="max-width:110px"><input class="input" name="n" placeholder="What for" aria-label="What for"><select class="input" name="c" aria-label="Category" style="max-width:130px">${CATS.map(c => `<option value="${c[0]}">${c[1]}</option>`).join('')}</select><button class="btn">Add</button></form><small class="err" id="ci-sperr" hidden>Type an amount above 0.</small><label class="field" style="margin-top:14px"><span>Money left right now (optional)</span><input class="input" id="ci-ml" inputmode="decimal" placeholder="${fmt(ml.value)}" value="${d.moneyLeft ?? ''}"><small class="mute xs">Your last figure: ${fmt(ml.value)} (${ml.kind === 'actual' ? 'reported' : 'expected'}). Reporting keeps Money left true.</small></label>`; }
    if (i === 5) h = `<h3>Pod reading (optional)</h3><p class="mute sm">Type the number your pod shows now, if you'd like to keep the log. Skip any day you want.</p><input class="input" id="ci-pod" inputmode="numeric" value="${d.pod ?? ''}" placeholder="Number on the pod" aria-label="Number on the pod" style="margin-top:8px">`;
    if (i === 6) { const tm = Object.entries(S.tasks).find(([, t]) => t.main && t.date === addDays(T, 1)); h = `<h3>Tomorrow's main thing</h3><p class="mute sm">${esc(niceDate(addDays(T, 1)))}</p><input class="input" id="ci-main" maxlength="140" value="${esc(tm?.[1].title || '')}" placeholder="The one thing that matters most" style="margin-top:8px" aria-label="Tomorrow's main thing"><label class="field" style="margin-top:12px"><span>One line about today (optional)</span><input class="input" id="ci-note" maxlength="200" value="${esc(d.note || '')}"></label>`; }
    if (i === 7) { const dd = day(T), done = todayList().filter(t => t.done).length; h = `<div class="empty" style="padding-top:8px"><div class="ic" style="color:var(--body-ink)">${icon('check')}</div><h4>Check-in done</h4><p class="sm">+15 Mind for today's check-in.</p></div><div class="stats s4">${[['Tasks done', done], ['Prayers', `${(dd.prayers || []).length} of 5`], ['Water', `${dd.water || 0} glasses`], ['Spent', egp((dd.spends || []).reduce((a, x) => a + x.a, 0))]].map(([k, v]) => `<div class="stat"><span class="k">${k}</span><span class="v" style="font-size:20px">${v}</span></div>`).join('')}</div>`; }
    box.innerHTML = steps + h; bind();
  }
  function saveStep() {
    const T = today(); const q = s => box.querySelector(s);
    if (i === 2) { const v = q('#ci-sleep').value.trim(); if (v !== '') { const n = +v; if (!(n >= 0 && n <= 16)) { q('#ci-serr').hidden = false; return false; } putDay(T, d => { if (d.sleep == null) xpAdd(d, 'body', 5); d.sleep = Math.round(n * 2) / 2; }); } }
    if (i === 4) { const v = q('#ci-ml').value.trim(); if (v !== '' && +v >= 0) putDay(T, d => { if (d.moneyLeft == null) xpAdd(d, 'money', 10); d.moneyLeft = Math.round(+v); d.moneyLeftAt = Date.now(); }); }
    if (i === 5) { const v = q('#ci-pod').value.trim(); if (v !== '' && +v >= 0) putDay(T, d => { d.pod = Math.round(+v); }); }
    if (i === 6) { const v = q('#ci-main').value.trim(), note = q('#ci-note').value.trim(), tmr = addDays(T, 1); if (v) { const ex = Object.entries(state().tasks).find(([, t]) => t.main && t.date === tmr); if (ex) update(st => { st.tasks[ex[0]].title = v; }); else newTask({ title: v, date: tmr, main: true }); }
      putDay(T, d => { d.note = note; if (!d.checked) { d.checked = true; xpAdd(d, 'mind', 15); } }); }
    return true;
  }
  function bind() {
    const T = today();
    box.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { toggleTask(b.dataset.t); draw(); });
    box.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { const k = b.dataset.p; putDay(T, d => { d.prayers ||= []; if (d.prayers.includes(k)) { d.prayers = d.prayers.filter(x => x !== k); xpAdd(d, 'faith', -4); } else { d.prayers.push(k); xpAdd(d, 'faith', 4); } }); draw(); });
    box.querySelectorAll('[data-w]').forEach(b => b.onclick = () => { putDay(T, d => { const o = d.water || 0, n = Math.max(0, Math.min(20, o + +b.dataset.w)); d.water = n; xpAdd(d, 'body', n - o); }); draw(); });
    box.querySelectorAll('[data-h]').forEach(b => b.onclick = () => { const k = b.dataset.h, v = b.dataset.v; putDay(T, d => { d.habits ||= {}; const o = d.habits[k]; if (o === 'yes') xpAdd(d, 'mind', -10); d.habits[k] = o === v ? undefined : v; if (d.habits[k] === 'yes') xpAdd(d, 'mind', 10); }); draw(); });
    const f = box.querySelector('#ci-sp'); if (f) f.onsubmit = e => { e.preventDefault(); const a = +f.a.value; if (!(a > 0)) { box.querySelector('#ci-sperr').hidden = false; return; } putDay(T, d => { d.spends ||= []; d.spends.push({ id: Date.now().toString(36), a: Math.round(a), n: f.n.value.trim() || CATS.find(c => c[0] === f.c.value)[1], c: f.c.value, t: Date.now() }); xpAdd(d, 'money', 2); }); toast('Spending added'); draw(); };
  }
  next.onclick = () => { if (i < STEPS.length) { if (!saveStep()) return; i++; draw(); } else closeSheet(); };
  draw();
}
