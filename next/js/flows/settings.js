// Settings sheets: countdown dates, habits, reminders and profile. All save only to the demo store.
import { isLive, state, update } from '../core/store.js';
import { today, addDays, DOW } from '../core/time.js';
import { esc } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet, closeSheet, toast } from '../ui/sheet.js';
import { field } from '../ui/components.js';
import { CITIES } from '../calc/prayers.js';
export function countdownSheet() {
  const cd = state().settings.countdown || { label: '', date: '', from: '', extra: [] };
  const exRow = (e, k) => `<div class="row nowrap ex" data-k="${k}"><input class="input" type="date" value="${esc(e.from || '')}" aria-label="Extra time from"><span class="mute">to</span><input class="input" type="date" value="${esc(e.to || '')}" aria-label="Extra time to"><button type="button" class="btn ghost icon-btn sm" data-rm aria-label="Remove this extra time">${icon('x')}</button></div>`;
  openSheet({ title: 'Countdown', body: `<form id="cdf" class="col" novalidate>${field('Name', `<input class="input" name="label" maxlength="60" value="${esc(cd.label || '')}" placeholder="For example: End of service">`)}<div class="grid2">${field('Start date', `<input class="input" type="date" name="from" value="${esc(cd.from || '')}">`, 'Used to count days served')}${field('Last day', `<input class="input" type="date" name="date" required value="${esc(cd.date || '')}">`)}</div><small class="err" id="cd-err" hidden></small><div><b class="sm">Extra time</b><p class="mute xs">Periods with every day but Friday counted as service.</p><div id="exs" class="col" style="gap:8px;margin-top:8px">${(cd.extra || []).map(exRow).join('')}</div><button type="button" class="btn ghost sm" id="ex-add" style="margin-top:8px">${icon('plus')} Add extra time</button></div></form><p class="note">Changing dates here keeps your extra time, and every earlier version is kept (${(cd.log || []).length} so far), so nothing you've served is lost.</p>${(cd.log || []).length ? `<details class="sm" style="margin-top:6px"><summary>Earlier versions</summary>${cd.log.slice().reverse().map((l, k) => `<div class="kv"><span>${new Date(l.at).toLocaleDateString('en-GB', { timeZone: 'Africa/Cairo' })}</span><b>${esc(l.was.from || 'no start')} to ${esc(l.was.date || '')} · ${(l.was.extra || []).length} extra <button type="button" class="btn text sm" data-back="${cd.log.length - 1 - k}">Use again</button></b></div>`).join('')}</details>` : ''}`,
    foot: '<button class="btn ghost" data-close>Cancel</button><button class="btn pri grow" form="cdf">Save</button>',
    init: el => { const f = el.querySelector('#cdf'), exs = el.querySelector('#exs');
      el.querySelector('#ex-add').onclick = () => { exs.insertAdjacentHTML('beforeend', exRow({}, exs.children.length)); };
      exs.addEventListener('click', e => { if (e.target.closest('[data-rm]')) e.target.closest('.ex').remove(); });
      el.querySelectorAll('[data-back]').forEach(b => b.onclick = () => { const w = cd.log[+b.dataset.back].was; f.label.value = w.label || ''; f.from.value = w.from || ''; f.date.value = w.date || ''; exs.innerHTML = (w.extra || []).map(exRow).join(''); toast('Filled in. Press Save to use these dates.'); });
      f.onsubmit = e => { e.preventDefault(); const err = el.querySelector('#cd-err'), date = f.date.value, from = f.from.value;
        const extra = [...exs.querySelectorAll('.ex')].map(r => { const [a, b] = r.querySelectorAll('input'); return { from: a.value, to: b.value }; }).filter(x => x.from && x.to);
        const bad = !date ? 'Pick the last day.' : from && from >= date ? 'The start date has to be before the last day.' : extra.some(x => x.from > x.to) ? 'Each extra time has to end after it starts.' : '';
        if (bad) { err.textContent = bad; err.hidden = false; return; }
        const prev = JSON.parse(JSON.stringify(state().settings.countdown || null));
        update(st => { const { log, ...was } = st.settings.countdown || {}; st.settings.countdown = { ...st.settings.countdown, label: f.label.value.trim() || 'Countdown', date, from: from || null, started: !!from, extra, log: [...(log || []), { at: Date.now(), was }].slice(-20) }; });
        closeSheet(true); toast('Countdown saved. Your earlier dates are kept.', prev ? { label: 'Undo', run: () => update(st => { st.settings.countdown = prev; }) } : undefined); }; } });
}
export function habitsSheet() {
  const h = state().settings.habits || {};
  openSheet({ title: 'Habits', body: `<form id="hf" class="col"><p class="mute sm">Up to three habits to mark each evening.</p>${['a', 'b', 'c'].map((k, i) => field(`Habit ${i + 1}`, `<input class="input" name="${k}" maxlength="60" value="${esc(h[k] || '')}">`)).join('')}</form><p class="note">Removing a habit keeps its history.</p>`, foot: '<button class="btn pri block" form="hf">Save</button>',
    init: el => { el.querySelector('#hf').onsubmit = e => { e.preventDefault(); const f = e.target; update(st => { st.settings.habits = Object.fromEntries(['a', 'b', 'c'].map(k => [k, f[k].value.trim()]).filter(x => x[1])); }); closeSheet(true); toast('Habits saved'); }; } });
}
export function profileSheet() {
  const s = state().settings;
  openSheet({ title: 'You and your week', body: `<form id="pf" class="col">${field('Name', `<input class="input" name="name" maxlength="40" value="${esc(s.name)}">`)}${field('City for prayer times', `<select class="input" name="city">${Object.keys(CITIES).map(c => `<option ${c === s.city ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>`)}<div class="grid2">${field('Long-day name', `<input class="input" name="longLabel" maxlength="30" value="${esc(s.longLabel || '')}">`)}${field('Work name', `<input class="input" name="workName" maxlength="30" value="${esc(s.workName || '')}">`)}</div><fieldset><legend class="sm"><b>Long days</b></legend><div class="row" style="gap:6px">${DOW.map((d, i) => `<label class="chip"><input type="checkbox" name="long" value="${i}" ${(s.longDays || []).includes(i) ? 'checked' : ''}> ${d.slice(0, 3)}</label>`).join('')}</div></fieldset><fieldset><legend class="sm"><b>Training days</b></legend><div class="row" style="gap:6px">${DOW.map((d, i) => `<label class="chip"><input type="checkbox" name="train" value="${i}" ${(s.trainDays || []).includes(i) ? 'checked' : ''}> ${d.slice(0, 3)}</label>`).join('')}</div></fieldset>${field('Water goal (glasses)', `<input class="input" name="water" type="number" min="1" max="20" value="${s.waterGoal || 8}">`)}</form>`, foot: '<button class="btn pri block" form="pf">Save</button>',
    init: el => { el.querySelector('#pf').onsubmit = e => { e.preventDefault(); const f = e.target, all = n => [...f.querySelectorAll(`[name=${n}]:checked`)].map(x => +x.value);
      update(st => Object.assign(st.settings, { name: f.name.value.trim() || 'You', city: f.city.value, longLabel: f.longLabel.value.trim() || 'Long day', workName: f.workName.value.trim() || 'Work', longDays: all('long'), trainDays: all('train'), waterGoal: Math.max(1, Math.min(20, +f.water.value || 8)) })); closeSheet(true); toast('Saved'); }; } });
}
const REM = [['check', 'Evening check-in', true], ['review', 'Friday check-in', true], ['prayers', 'Prayer times', false], ['month', 'New month: set your money', true], ['payments', 'Payments due', true], ['ice', 'Ice box: wait is over', true], ['goals', 'Savings goals', true], ['career', 'Career step', true]];
const remForm = r => `<form id="rf">${REM.map(([k, l, t]) => `<div class="item"><input type="checkbox" class="switch" name="${k}" ${(typeof r[k] === 'boolean' ? r[k] : r[k]?.on) ? 'checked' : ''} aria-label="${esc(l)}"><div class="grow t">${esc(l)}</div>${t ? `<input class="input" type="time" name="${k}-at" value="${esc(r[k]?.at || '')}" aria-label="${esc(l)} time" style="max-width:130px">` : '<span class="mute xs">At each prayer</span>'}</div>`).join('')}</form>`;
const saveRem = f => update(st => { for (const [k, , t] of REM) st.settings.reminders[k] = { ...(typeof st.settings.reminders[k] === 'object' ? st.settings.reminders[k] : {}), on: f[k].checked, ...(t && f[k + '-at'].value ? { at: f[k + '-at'].value } : {}) }; });
/** Account: this device's notifications (turn on, test, turn off), then the reminder list. The list becomes editable
 *  once the updated reminder service is in place (config pushV2), because the old one reads only on/off. */
async function liveReminders() {
  const push = await import('../core/push.js'), acc = await import('../core/account.js'), sb = acc.client(), userId = acc.currentAccount()?.id;
  const r = state().settings.reminders || {}, editable = !!window.L27_CONFIG?.pushV2;
  const word = { unsupported: 'This browser can\u2019t show notifications.', blocked: 'Blocked in this browser\u2019s site settings.', off: 'Off on this device.', on: 'On for this device.', broken: 'Not working on this device: the reminder service no longer has it. Turn it on again to reconnect.' };
  const devices = await push.listDevices({ sb }), mine = await push.thisEndpoint().catch(() => null); let st = await push.pushStatus();
  // On in the browser is not enough: the reminder service must still have this device.
  if (st === 'on' && mine && !devices.some(d => d.endpoint === mine) && (await push.serverHas(sb, mine)) === false) st = 'broken';
  const when = t => new Date(t).toLocaleString('en-GB', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });
  const me = devices.find(d => d.endpoint === mine), last = push.lastCheck();
  const health = [me?.last_ok_at ? `Last reminder accepted by the push service for this device: ${when(me.last_ok_at)}. That means it was sent, not that the device showed it.` : me && 'last_ok_at' in me ? 'No reminder accepted by the push service for this device yet, since these times started being kept.' : '',
    me?.last_seen_at ? `Last reminder shown on this device: ${when(me.last_seen_at)} (the device reported it).` : me && 'last_seen_at' in me && me.last_ok_at ? 'This device hasn\u2019t reported showing a reminder yet.' : '',
    me?.last_fail_at && (!me.last_ok_at || me.last_fail_at > me.last_ok_at) ? `The last try failed (${me.last_fail === 'error' ? 'no answer' : 'code ' + me.last_fail}) at ${when(me.last_fail_at)}.` : '',
    last?.repaired ? `Reconnected automatically at ${when(last.at)}.` : last?.state === 'broken' ? `Reconnecting failed at ${when(last.at)}: ${last.why}` : ''].filter(Boolean);
  const list = editable ? remForm(r) : REM.map(([k, l]) => `<div class="kv"><span>${esc(l)}</span><b>${(typeof r[k] === 'boolean' ? r[k] : r[k]?.on) !== false ? 'On' : 'Off'}</b></div>`).join('') + '<p class="note">Times and on or off become editable here once the updated reminder service is in place.</p>';
  openSheet({ title: 'Reminders', wide: true, body: `<section class="card flat"><b>Notifications on this device</b><p class="sm" id="pn-st">${esc(word[st])}</p>${health.map(h => `<p class="xs mute">${esc(h)}</p>`).join('')}<div class="row">${st === 'on' ? '<button class="btn" id="pn-test">Send a test</button>' + (editable ? '<button class="btn" id="pn-today">Today\u2019s reminders</button>' : '') + '<button class="btn ghost" id="pn-off">Turn off here</button>' : st === 'off' || st === 'broken' ? '<button class="btn pri" id="pn-on">Turn on here</button>' : ''}</div><p class="xs mute">${devices.length ? `${devices.length} device${devices.length === 1 ? '' : 's'} get reminders: ${devices.map(d => esc((d.device || 'device') + (d.endpoint === mine ? ' (this one)' : '') + (d.last_ok_at ? `, last accepted ${when(d.last_ok_at)}` : ''))).join('; ')}.` : 'No device gets reminders yet.'}</p></section>${list}`,
    foot: editable ? '<button class="btn ghost" data-close>Cancel</button><button class="btn pri grow" form="rf">Save</button>' : '<button class="btn pri block" data-close>Done</button>',
    init: el => {
      const say = t => { el.querySelector('#pn-st').textContent = t; };
      const btn = (id, fn) => { const b = el.querySelector(id); if (b) b.onclick = async () => { b.disabled = true; try { await fn(); } catch (e) { say(e.message || 'Something went wrong.'); } b.disabled = false; }; };
      btn('#pn-on', async () => { const o = await push.turnOn({ sb, userId }); if (!o.ok) return say(o.why); closeSheet(true); dispatchEvent(new Event('l27-push-changed')); toast(o.test?.sent ? 'Notifications are on. A test is on its way.' : 'Notifications are on.'); });
      btn('#pn-test', async () => { const o = await push.sendTest({ sb }); say(o.error || `Test sent to ${o.sent} of ${o.devices} device${o.devices === 1 ? '' : 's'}.`); });
      btn('#pn-today', async () => { const o = await push.todayPreview({ sb }); if (o.error) return say(o.error); say(o.reminders.length ? `Today: ${o.reminders.map(x => `${x.at}, ${x.body}`).join(' · ')}` : 'No reminders are due today.'); });
      btn('#pn-off', async () => { const o = await push.turnOff({ sb, userId }); if (!o.ok) return say(o.why); closeSheet(true); dispatchEvent(new Event('l27-push-changed')); toast('Notifications are off on this device.'); });
      const f = el.querySelector('#rf'); if (f) f.onsubmit = e => { e.preventDefault(); saveRem(e.target); closeSheet(true); toast('Reminders saved'); };
    } });
}
export function remindersSheet() {
  if (isLive()) { liveReminders().catch(e => toast(e.message || 'Reminders could not open.')); return; }
  const r = state().settings.reminders || {};
  openSheet({ title: 'Reminders', body: `<form id="rf">${REM.map(([k, l, t]) => `<div class="item"><input type="checkbox" class="switch" name="${k}" ${(typeof r[k] === 'boolean' ? r[k] : r[k]?.on) ? 'checked' : ''} aria-label="${esc(l)}"><div class="grow t">${esc(l)}</div>${t ? `<input class="input" type="time" name="${k}-at" value="${esc(r[k]?.at || '10:00')}" aria-label="${esc(l)} time" style="width:120px">` : '<span class="mute xs">At each prayer</span>'}</div>`).join('')}</form><p class="note">In this preview nothing is sent. V2 keeps your reminders working from the same server as today.</p>`, foot: '<button class="btn pri block" form="rf">Save</button>',
    init: el => { el.querySelector('#rf').onsubmit = e => { e.preventDefault(); const f = e.target; update(st => { for (const [k, , t] of REM) st.settings.reminders[k] = { ...st.settings.reminders[k], on: f[k].checked, ...(t ? { at: f[k + '-at'].value } : {}) }; }); closeSheet(true); toast('Reminders saved'); }; } });
}
/** V8 switches. In the account they stay off and can't be changed until each part passes its checks on your devices. */
export async function featuresSheet() {
  const { FEATURES, featureOn, gateOpen } = await import('../core/features.js');
  const S = state(), account = isLive();
  const row = f => { const allowed = !account || gateOpen(f.key), on = featureOn(f.key, { settings: S.settings, account });
    return `<div class="item"><input type="checkbox" class="switch" name="${f.key}" ${on ? 'checked' : ''} ${allowed ? '' : 'disabled'} aria-label="${esc(f.name)}"><div class="grow"><div class="t">${esc(f.name)} <span class="chip">${esc(f.version)}</span></div><div class="meta">${esc(allowed ? f.about : 'Not in your account yet: it comes after its checks pass on your own devices.')}</div></div></div>`; };
  openSheet({ title: 'Features', body: `<form id="ff">${FEATURES.map(row).join('')}<p class="note">Switching a part off hides it and stops it. Nothing it saved is removed, and it comes back when you switch it on.</p></form>`,
    foot: '<button class="btn ghost" data-close>Cancel</button><button class="btn pri grow" form="ff">Save</button>',
    init: el => { el.querySelector('#ff').onsubmit = e => { e.preventDefault(); const f = e.target;
      update(st => { st.settings.features = { ...(st.settings.features || {}) }; for (const x of FEATURES) if (!f[x.key].disabled) st.settings.features[x.key] = f[x.key].checked; });
      closeSheet(true); toast('Features saved'); }; } });
}
