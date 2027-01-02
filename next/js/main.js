// App shell: header, navigation, router and one shared click handler for every screen.
import { state, ready, boot, onChange, sync, view, setNet, clearConflict, testHooks, conflictList, resolveConflict } from './core/store.js';
import { accountMode, accountUnlocked, connectAccount } from './core/account.js';
import { startReminders } from './core/reminders.js';
import { $, esc } from './ui/dom.js';
import { icon } from './ui/icons.js';
import { openSheet, closeSheet, sheetOpen, toast } from './ui/sheet.js';
import { levelOf, totalXP } from './calc/xp.js';
import { skeleton, banner } from './ui/components.js';
import * as today from './screens/today.js';
import * as plan from './screens/plan.js';
import * as body from './screens/body.js';
import * as money from './screens/money.js';
import * as you from './screens/you.js';
import * as system from './screens/system.js';
import * as intel from './screens/intel.js';
import * as connect from './screens/connect.js';
import * as agent from './screens/agent.js';
import * as sim from './screens/sim.js';
import * as adapt from './screens/adapt.js';
import { quickAdd } from './flows/quickadd.js';

const SCREENS = { today, plan, body, money, you, system, intel, connect, agent, sim, adapt };
const NAV = [['today', 'Today', 'today'], ['plan', 'Plan', 'plan'], ['body', 'Body', 'body'], ['money', 'Money', 'money'], ['you', 'You', 'you']];
export const route = () => { const [name = 'today', ...rest] = location.hash.replace(/^#\/?/, '').split('/'); return { name: SCREENS[name] && !(['system', 'intel', 'connect', 'agent', 'sim', 'adapt'].includes(name) && accountMode()) ? name : 'today', rest }; };
export const go = h => { location.hash = h; };

function syncPill() {
  const t = { saved: 'Saved', saving: 'Saving…', offline: `Offline${sync.queued ? ` · ${sync.queued} waiting` : ''}`, error: `Not synced${sync.queued ? ` · ${sync.queued} waiting` : ''}` }[sync.state];
  return `<button class="sync ${sync.state}" data-act="sync-details" aria-label="Sync status: ${esc(t)}"><span class="dot"></span>${esc(t)}</button>`;
}
function header(S) {
  const L = levelOf(totalXP(S.days));
  $('#top').innerHTML = `<div class="in"><a href="#/today" class="brand" style="text-decoration:none;color:inherit" aria-label="Level 27, Today">LEVEL <b>27</b></a>${accountMode() ? '<span class="demo-tag">Account</span>' : '<span class="demo-tag" title="Sample data only. Your real account is not connected.">Demo</span>'}<div class="right row nowrap" style="gap:10px">${syncPill()}<span class="lvl" aria-label="Level ${L.l}, ${Math.round(L.p * 100)}% to the next">LVL ${L.l}<span class="bar"><i style="width:${Math.round(L.p * 100)}%"></i></span></span></div></div>`;
}
function nav(r) {
  $('#nav').innerHTML = NAV.map(([k, l, ic]) => `<a href="#/${k}" ${r.name === k ? 'aria-current="page"' : ''}>${icon(ic)}<span>${l}</span></a>`).join('') + (accountMode() ? '' : `<hr class="extra"><a class="extra" href="#/system" ${r.name === 'system' ? 'aria-current="page"' : ''}>${icon('palette')}<span>Design system</span></a>`);
}
let lastRoute = '';
export function render() {
  const r = route(), main = $('#main'), key = location.hash;
  if (accountMode() && !accountUnlocked()) return;
  if (!ready()) { nav(r); main.innerHTML = `<div class="page-head"><div class="skel" style="height:34px;width:45%"></div></div>${skeleton(2)}${skeleton(4)}${skeleton(3)}`; return; }
  const S = state(); header(S); nav(r);
  if (view.loading) { main.innerHTML = `<div class="page-head"><div class="skel" style="height:34px;width:45%"></div></div>${skeleton(2)}${skeleton(4)}${skeleton(3)}`; return; }
  if (view.failed) { main.innerHTML = `<div style="padding-top:40px">${banner('cloudOff', "Can't reach your account right now", 'Everything on this device is safe and still works. Changes you make wait here and are sent when the connection is back.', '<button class="btn pri sm" data-act="retry-load">Try again</button>', 'warn')}</div>` + SCREENS[r.name].render(S, r); bindScreen(r); return; }
  const y = scrollY; let top = '';
  if (sync.state === 'offline') top += banner('cloudOff', "You're offline", `Level 27 keeps working. ${sync.queued ? `${sync.queued} change${sync.queued === 1 ? '' : 's'} will be sent` : 'Changes will be sent'} when you're back online.`, '', 'warn');
  if (sync.state === 'error') top += banner('alert', 'Some changes are not in your account yet', `They're saved on this device (${sync.queued} waiting). Reason: ${sync.error}`, '<button class="btn sm" data-act="sync-retry">Send again</button>', 'danger');
  if (sync.conflict || sync.conflicts) top += banner('info', sync.conflict ? `${sync.conflict.what} was changed on two devices` : `${sync.conflicts} change${sync.conflicts === 1 ? '' : 's'} from two devices to look at`, sync.conflict?.note || 'Both versions are kept until you pick.', `${sync.conflicts ? '<button class="btn sm" data-act="conflict-review">Review</button>' : ''}<button class="btn ghost sm" data-act="conflict-ok">OK</button>`, 'ok');
  main.innerHTML = top + SCREENS[r.name].render(S, r);
  bindScreen(r); if (key === lastRoute) scrollTo(0, y); else { scrollTo(0, 0); lastRoute = key; main.focus({ preventScroll: true }); }
  document.title = `${SCREENS[r.name].title || 'Level 27'} · Level 27`;
}
function bindScreen(r) { SCREENS[r.name].bind?.($('#main'), r); }

// One click handler for the whole app: any element with data-act="name" runs ACTIONS[name].
export const ACTIONS = {
  'sync-details': () => openSheet({ title: 'Sync', body: `<p>${esc({ saved: 'Everything is saved to the account.', saving: 'Sending your latest change.', offline: "You're offline. Changes are kept on this device and sent when you're back.", error: "Some changes haven't reached your account. They're kept on this device." }[sync.state])}</p><div style="margin-top:12px">${[['Status', esc(sync.state === 'saved' ? 'Saved' : sync.state === 'saving' ? 'Saving' : sync.state === 'offline' ? 'Offline' : 'Not synced')], ['Changes waiting', sync.queued], ['Last saved', new Date(sync.lastSaved).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })]].map(([k, v]) => `<div class="kv"><span>${k}</span><b>${v}</b></div>`).join('')}</div><p class="note">${accountMode() ? 'This device synchronizes with your signed-in account. Pending changes remain on this device until sent.' : 'In the demo, the account is a stand-in kept in this browser. Nothing leaves this device.'}</p>`, foot: sync.queued ? '<button class="btn pri block" data-act="sync-retry">Send now</button>' : '' }),
  'sync-retry': () => { setNet('online'); closeSheet(true); toast('Sending your changes'); },
  'retry-load': () => { view.failed = false; render(); },
  'conflict-ok': () => clearConflict(),
  'conflict-review': async () => { const cs = await conflictList(); const show = v => esc(typeof v === 'object' ? JSON.stringify(v) : String(v ?? 'empty')).slice(0, 80);
    openSheet({ title: 'Changes from two devices', wide: true, body: cs.length ? cs.map(c => `<section class="card flat" style="margin-bottom:10px"><b>${esc(c.col === 'days' ? 'The day ' + c.id : c.col + ' ' + c.id)}</b><p class="xs mute">Saved on ${new Date(c.at).toLocaleString('en-GB', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' })}</p>${c.fields.map(f => `<div class="kv"><span>${esc(f)}</span><b>This device: ${show(c.device?.[f])} · Account: ${show(c.server?.[f])}</b></div>`).join('')}<div class="row" style="margin-top:10px"><button class="btn sm" data-keep="device" data-op="${esc(c.op_id)}">Keep this device’s</button><button class="btn ghost sm" data-keep="account" data-op="${esc(c.op_id)}">Keep the account’s</button></div></section>`).join('') : '<p class="mute sm">Nothing to look at. Everything was combined.</p>',
      init: el => el.querySelectorAll('[data-keep]').forEach(b => b.onclick = async () => { try { await resolveConflict(b.dataset.op, b.dataset.keep); closeSheet(true); toast('Kept'); } catch(e) { toast(e.message); } }) }); },
  'quick-add': () => quickAdd(),
};
document.addEventListener('click', e => { if (!ready() || (accountMode() && !accountUnlocked())) return; const el = e.target.closest('[data-act]'); if (!el) return; const f = ACTIONS[el.dataset.act] || SCREENS[route().name].actions?.[el.dataset.act]; if (f) { e.preventDefault(); f(el, e); } });
document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-open][role=button]')) { e.preventDefault(); e.target.click(); } });
document.addEventListener('click', e => { if (!ready() || (accountMode() && !accountUnlocked())) return; const el = e.target.closest('[data-open]'); if (!el) return; const inner = e.target.closest('button,input,select,textarea,a,label,summary,[data-act]'); if (inner && inner !== el && el.contains(inner)) return; const [k, arg] = el.dataset.open.split(':'); const f = SCREENS[route().name].open?.[k]; if (f) { e.preventDefault(); f(el, arg); } });
addEventListener('hashchange', () => { closeSheet(true); render(); });
onChange(render);
addEventListener('l27-account-ready',render);
$('#fab').innerHTML = icon('plus'); $('#fab').onclick = () => { if (ready() && (!accountMode() || accountUnlocked())) quickAdd(); };
render();
(accountMode() ? connectAccount() : boot()).then(() => { if (ready()) { render(); if(!accountMode()) { startReminders(); agent.agentTick(); setInterval(agent.agentTick, 60000); } } else if(accountMode()) addEventListener('online',()=>{if(ready()) render();}); }).catch(e => { view.failed = true; $('#main').innerHTML = banner('alert', 'Level 27 could not open its storage', `This browser refused it (${String(e?.message || e)}). Private windows sometimes do this.`, '', 'danger'); });
// Hooks for the layout test page (same preview, demo data only).
if (!accountMode()) window.L27_TEST = testHooks();

// Keeps the preview's own files and bundled fonts for offline use. Scope is this folder only, never the live app.
if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
