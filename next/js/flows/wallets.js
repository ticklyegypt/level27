// Wallet forms: set up, spend, money in, transfer, count balances, explain a difference, and the reconciliation center.
// Every form makes its entry's id once, when it opens, so a double tap or a resend can't save it twice.
import { state, update } from '../core/store.js';
import { today, cairoNow, monthKey, monthName, shortDate } from '../core/time.js';
import { egp, fmt, uid, plural } from '../core/format.js';
import { esc } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet, closeSheet, toast } from '../ui/sheet.js';
import { PICK_CATS, catOf, incomeMonthFor } from '../calc/money.js';
import * as W from '../calc/wallets.js';

const hm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const nowParts = () => { const c = cairoNow(); return { date: c.date, time: hm(c.mins) }; };
const num = v => { const n = +String(v ?? '').replace(/[, ]/g, '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)); return String(v ?? '').trim() === '' ? NaN : Number.isFinite(n) ? n : NaN; };
const amt = (name, label, val = '', ph = '') => `<label class="field"><span>${esc(label)}</span><div class="input-unit"><input class="input big-num" name="${name}" inputmode="decimal" autocomplete="off" value="${esc(val)}" placeholder="${esc(ph)}"><span>EGP</span></div></label>`;
const LAST = 'l27-last-wallet';
const lastWallet = () => { try { return localStorage.getItem(LAST); } catch { return null; } };
const rememberWallet = w => { try { localStorage.setItem(LAST, w); } catch {} };
const pickWallet = (name, S, cur, label = 'Wallet') => { const ws = W.activeWallets(S), sel = ws.some(w => w.id === cur) ? cur : ws[0]?.id;
  return `<fieldset><legend class="sm"><b>${esc(label)}</b></legend><div class="row" style="gap:6px">${ws.map(w => `<label class="chip pick"><input type="radio" name="${name}" value="${esc(w.id)}" ${w.id === sel ? 'checked' : ''}> ${esc(w.name)}</label>`).join('')}</div></fieldset>`; };
const whenFields = (p = nowParts()) => `<details class="when"><summary class="sm">When: <b data-when>now</b></summary><div class="grid2" style="margin-top:8px"><label class="field"><span>Day</span><input class="input" type="date" name="d" value="${p.date}" max="${today()}"></label><label class="field"><span>Time</span><input class="input" type="time" name="tm" value="${p.time}"></label></div></details>`;
const readWhen = f => { const p = nowParts(), d = f.d?.value || p.date, t = f.tm?.value || p.time; return d === p.date && t === p.time ? Date.now() : W.cairoAt(d, t); };
const watchWhen = f => { const lab = f.querySelector('[data-when]'); if (!lab) return; const upd = () => { const p = nowParts(); lab.textContent = f.d.value === p.date && f.tm.value === p.time ? 'now' : `${shortDate(f.d.value)}, ${f.tm.value}`; }; f.d?.addEventListener('change', upd); f.tm?.addEventListener('change', upd); };
// Try a change on a copy first, so a refused change (a wrong amount, a missing wallet) never leaves half a change behind.
function apply(fn, err) { try { fn(structuredClone(state())); } catch (e) { if (err) { err.textContent = e.message; err.hidden = false; } return false; } let r; update(S => { r = fn(S); }); return r ?? true; }

export function setupSheet() {
  const S = state(), have = W.wallets(S).map(w => w.id), todo = W.DEFAULT_WALLETS.filter(w => !have.includes(w.id));
  openSheet({ title: 'Set up your wallets', body: `<form id="ws" class="col" novalidate><p class="sm">Count what's in each place right now. These become your opening balances. Leave one empty to skip it.</p>${todo.map(w => amt(w.id, w.name)).join('')}<small class="err" role="alert" hidden></small></form><p class="note">Your older spending stays as it is, labelled "Not specified". Nothing is moved or guessed. You can add, rename and archive wallets later.</p>`, foot: '<button class="btn pri block" form="ws">Save opening balances</button>',
    init: el => { const f = el.querySelector('#ws'), err = f.querySelector('.err'); f.onsubmit = e => { e.preventDefault(); const o = {}; for (const w of todo) { const v = f[w.id].value.trim(); if (v === '') continue; const n = num(v); if (!(n >= 0)) { err.textContent = `Type a number for ${w.name}, or leave it empty.`; err.hidden = false; return; } o[w.id] = n; }
      if (!Object.keys(o).length) { err.textContent = 'Type at least one balance.'; err.hidden = false; return; }
      if (apply(s => W.setupWallets(s, o, Date.now()), err)) { closeSheet(true); toast(`Wallets set up: ${egp(Object.values(o).reduce((a, b) => a + b, 0))} in all`); } }; } });
}
export function addWalletSheet() {
  const nid = 'w' + uid();
  openSheet({ title: 'Add a wallet', body: `<form id="wa" class="col" novalidate><label class="field"><span>Name</span><input class="input" name="n" maxlength="40" placeholder="For example: Vodafone Cash" autofocus></label><fieldset><legend class="sm"><b>Kind</b></legend><div class="row" style="gap:6px"><label class="chip pick"><input type="radio" name="k" value="cash" checked> Cash</label><label class="chip pick"><input type="radio" name="k" value="bank"> Bank or app</label></div></fieldset>${amt('o', 'What it holds now', '', '0')}<small class="err" role="alert" hidden></small></form>`, foot: '<button class="btn pri block" form="wa">Add</button>',
    init: el => { const f = el.querySelector('#wa'), err = f.querySelector('.err'); f.onsubmit = e => { e.preventDefault(); const o = f.o.value.trim() === '' ? 0 : num(f.o.value); if (!(o >= 0)) { err.textContent = 'Type what it holds, 0 or more.'; err.hidden = false; return; } if (apply(s => W.addWallet(s, { id: nid, name: f.n.value, kind: f.k.value, opening: o }, Date.now()), err)) { closeSheet(true); toast('Wallet added'); } }; } });
}
export function walletSheet(wid) {
  const S = state(), w = W.walletState(S, wid), L = W.ledger(S), mv = W.movements(L, wid).slice(-12).reverse();
  const label = m => m.kind === 'spend' ? esc(m.x.n) : m.kind === 'income' ? esc(m.x.n) : m.kind === 'in' ? `From ${esc(W.walletName(S, m.x.from))}` : m.kind === 'out' ? `To ${esc(W.walletName(S, m.x.to))}` : m.kind === 'payment' ? 'Payment' : 'Correction';
  openSheet({ title: w.name, wide: true, body: `<div class="stats s3">${[['Now', w.current], ['Opening', w.opening], ['Last counted', w.lastCheck?.v ?? null]].map(([k, v]) => `<div class="stat"><span class="k">${k}</span><span class="v">${v == null ? '—' : egp(v)}</span></div>`).join('')}</div>
    <p class="sm mute">${w.lastCheck ? `Counted ${esc(shortDate(w.lastCheck.date))} at ${hm(cairoNow(new Date(w.lastCheck.at)).mins)}.` : 'Not counted yet.'}</p>
    <div class="kv"><span>Money in</span><b>${egp(w.income)}</b></div><div class="kv"><span>Spent</span><b>${egp(w.expenses)}</b></div><div class="kv"><span>Payments</span><b>${egp(w.payments)}</b></div><div class="kv"><span>Transfers in</span><b>${egp(w.transfersIn)}</b></div><div class="kv"><span>Transfers out</span><b>${egp(w.transfersOut)}</b></div><div class="kv"><span>Not explained yet</span><b>${egp(Math.abs(w.pending))}</b></div>
    <h3 style="margin:14px 0 6px">Latest</h3>${mv.length ? `<div class="list">${mv.map(m => `<div class="item"><div class="grow"><div class="t">${label(m)}</div><div class="meta">${esc(shortDate(W.dayOf(m.at)))} · ${hm(cairoNow(new Date(m.at)).mins)}${m.x.for ? ' · explains a difference' : ''}</div></div><b class="num ${m.p < 0 ? 'neg' : ''}">${m.p < 0 ? '−' : '+'}${egp(Math.abs(m.p) / 100)}</b></div>`).join('')}</div>` : '<p class="mute sm">Nothing yet.</p>'}
    <form id="wr" class="row nowrap" style="margin-top:14px"><label class="sr" for="wr-n">New name</label><input class="input" id="wr-n" name="n" maxlength="40" value="${esc(w.name)}"><button class="btn sm">Rename</button></form><small class="err" role="alert" hidden></small>`,
    foot: `<button class="btn ghost" data-arch>${w.archived ? 'Bring back' : 'Archive'}</button><button class="btn pri grow" data-count>Count it now</button>`,
    init: el => { const err = el.querySelector('.err');
      el.querySelector('#wr').onsubmit = e => { e.preventDefault(); if (apply(s => W.renameWallet(s, wid, e.target.n.value), err)) { closeSheet(true); toast('Renamed'); } };
      el.querySelector('[data-arch]').onclick = () => { if (apply(s => W.archiveWallet(s, wid, !w.archived), err)) { closeSheet(true); toast(w.archived ? 'Wallet back' : 'Wallet archived. Its history stays.'); } };
      el.querySelector('[data-count]').onclick = () => checkSheet('any', [wid]); } });
}

/** Log spending: amount, what for, category, wallet. Three taps for the usual case: amount, category, Save. */
export function expenseSheet(o = {}) {
  const S = state(), sid = uid();
  openSheet({ title: 'Log spending', body: `<form id="we" class="col" novalidate>${amt('a', 'Amount', o.a ?? '')}<label class="field"><span>What for</span><input class="input" name="n" maxlength="60" placeholder="For example: Uber"></label><fieldset><legend class="sm"><b>Category</b></legend><div class="row" style="gap:6px">${PICK_CATS.map(([k, l], i) => `<label class="chip pick"><input type="radio" name="c" value="${k}" ${(o.c ? o.c === k : i === 0) ? 'checked' : ''}> ${l}</label>`).join('')}</div></fieldset>${pickWallet('w', S, o.w || lastWallet(), 'Paid from')}${whenFields()}<label class="field"><span>Note (optional)</span><input class="input" name="note" maxlength="200"></label><small class="err" role="alert" hidden></small></form>`, foot: '<button class="btn pri block" form="we">Save</button>',
    init: el => { const f = el.querySelector('#we'), err = f.querySelector('.err'); setTimeout(() => f.a.focus(), 50); watchWhen(f);
      f.onsubmit = e => { e.preventDefault(); const a = num(f.a.value); if (!(a > 0)) { err.textContent = 'Type an amount above 0.'; err.hidden = false; f.a.focus(); return; }
        const c = f.c.value, w = f.w.value, at = readWhen(f);
        if (apply(s => W.addSpend(s, { id: sid, a, n: f.n.value.trim() || PICK_CATS.find(x => x[0] === c)[1], c, w, at, note: f.note.value.trim() }), err)) { rememberWallet(w); closeSheet(true); toast(`${egp(a)} from ${W.walletName(state(), w)}`, { label: 'Undo', run: () => update(s => { W.removeEntry(s, 'spends', sid); }) }); } }; } });
}
/** Money in: amount, where it came from, which wallet. A salary can also set the month's money, by the 25th rule. */
export function incomeSheet(o = {}) {
  const S = state(), iid = uid();
  openSheet({ title: 'Money in', body: `<form id="wi" class="col" novalidate>${amt('a', 'Amount')}<label class="field"><span>Source</span><select class="input" name="k">${W.INCOME_KINDS.map(([k, l]) => `<option value="${k}" ${o.kind === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label><label class="field"><span>From (optional)</span><input class="input" name="n" maxlength="60" placeholder="For example: Freelance job"></label>${pickWallet('w', S, o.w || 'instapay', 'Into')}${whenFields()}<label class="chip pick" data-sal hidden><input type="checkbox" name="setm"> <span data-sal-t></span></label><label class="field"><span>Note (optional)</span><input class="input" name="note" maxlength="200"></label><small class="err" role="alert" hidden></small></form><p class="note">Salary is your month's money: it isn't counted again as extra. Money from the 25th on counts for the next month.</p>`, foot: '<button class="btn pri block" form="wi">Save</button>',
    init: el => { const f = el.querySelector('#wi'), err = f.querySelector('.err'); setTimeout(() => f.a.focus(), 50); watchWhen(f);
      const sal = () => { const mk = incomeMonthFor(f.d.value || today()), m = state().months[mk], show = f.k.value === 'salary' && m?.start == null; el.querySelector('[data-sal]').hidden = !show; el.querySelector('[data-sal-t]').textContent = `Also set it as your money for ${monthName(mk)}`; f.setm.checked = show; };
      f.k.onchange = sal; f.d.addEventListener('change', sal); sal();
      f.onsubmit = e => { e.preventDefault(); const a = num(f.a.value); if (!(a > 0)) { err.textContent = 'Type an amount above 0.'; err.hidden = false; return; }
        const at = readWhen(f), kind = f.k.value, mk = incomeMonthFor(W.dayOf(at)), setm = f.setm.checked && kind === 'salary';
        if (apply(s => { const r = W.addIncome(s, { id: iid, a, n: f.n.value.trim() || W.INCOME_KINDS.find(x => x[0] === kind)[1], kind, w: f.w.value, at, note: f.note.value.trim() }); if (r && setm) { s.months[mk] ||= {}; if (s.months[mk].start == null) { s.months[mk].start = Math.round(a); s.months[mk].setAt = W.dayOf(at); } } return r; }, err)) { closeSheet(true); toast(`${egp(a)} into ${W.walletName(state(), f.w.value)}${setm ? `, set for ${monthName(mk)}` : ''}`); } }; } });
}
/** Move money between wallets. Shortcuts for the ones you use most. */
export function transferSheet(o = {}) {
  const S = state(), mid = uid(), cuts = W.transferShortcuts(S);
  openSheet({ title: 'Move money', body: `<form id="wt" class="col" novalidate>${cuts.length ? `<div class="row" style="gap:6px">${cuts.map(([a, b], i) => `<button type="button" class="btn sm" data-cut="${i}">${esc(W.walletName(S, a))} → ${esc(W.walletName(S, b))}</button>`).join('')}</div>` : ''}${pickWallet('from', S, o.from || cuts[0]?.[0], 'From')}${pickWallet('to', S, o.to || cuts[0]?.[1], 'To')}${amt('a', 'Amount', o.a ?? '')}${whenFields()}<small class="err" role="alert" hidden></small></form><p class="note">A transfer moves money: your total, spending and income don't change.</p>`, foot: '<button class="btn pri block" form="wt">Move it</button>',
    init: el => { const f = el.querySelector('#wt'), err = f.querySelector('.err'); setTimeout(() => f.a.focus(), 50); watchWhen(f);
      el.querySelectorAll('[data-cut]').forEach(b => b.onclick = () => { const [a, c] = cuts[+b.dataset.cut]; f.querySelector(`[name=from][value="${a}"]`).checked = true; f.querySelector(`[name=to][value="${c}"]`).checked = true; f.a.focus(); });
      f.onsubmit = e => { e.preventDefault(); const a = num(f.a.value); if (!(a > 0)) { err.textContent = 'Type an amount above 0.'; err.hidden = false; return; }
        const from = f.from.value, to = f.to.value;
        if (apply(s => W.addTransfer(s, { id: mid, from, to, a, at: readWhen(f) }), err)) { closeSheet(true); toast(`${egp(a)}: ${W.walletName(state(), from)} to ${W.walletName(state(), to)}`, { label: 'Undo', run: () => update(s => { W.removeEntry(s, 'moves', mid); }) }); } }; } });
}

/** Count your wallets. Each field starts at what the wallet should hold now; confirm them all, or change any. */
export function checkFields(S, only) {
  const ws = W.activeWallets(S).filter(w => !only || only.includes(w.id)), sm = W.walletsSummary(S);
  return ws.map(w => { const st = sm.list.find(x => x.id === w.id); return `<label class="field"><span>${esc(w.name)} <small class="mute">should hold ${egp(st.current)}</small></span><div class="input-unit"><input class="input big-num" name="wc-${esc(w.id)}" inputmode="decimal" value="${st.current}" data-wc="${esc(w.id)}" data-exp="${st.current}"><span>EGP</span></div></label>`; }).join('');
}
/** Save what was counted, as checks. Returns the checks that show a difference. */
export function saveChecks(root, when) {
  const inputs = [...root.querySelectorAll('[data-wc]')], vals = inputs.map(i => ({ w: i.dataset.wc, v: num(i.value), id: uid() }));
  const bad = vals.find(x => !(x.v >= 0)); if (bad) throw new Error(`Type what ${W.walletName(state(), bad.w)} holds, 0 or more.`);
  const at = Date.now(); let ok = true;
  ok = apply(s => { for (const x of vals) W.addCheck(s, { id: x.id, w: x.w, v: x.v, at, when }); });
  if (!ok) throw new Error('Those balances could not be saved.');
  return vals.map(x => W.diffOf(state(), x.id)).filter(d => d && d.diff !== 0);
}
export function checkSheet(when = 'any', only) {
  const S = state(); if (!W.walletsOn(S)) return setupSheet();
  openSheet({ title: when === 'morning' ? 'Money this morning' : when === 'evening' ? 'Money tonight' : 'Count your wallets', body: `<form id="wk" class="col" novalidate><p class="sm">Each amount starts at what the wallet should hold now. Change any that's different.</p>${checkFields(S, only)}<small class="err" role="alert" hidden></small></form>`, foot: '<button class="btn pri block" form="wk">These are right</button>',
    init: el => { const f = el.querySelector('#wk'), err = f.querySelector('.err'), btn = el.querySelector('[form=wk]');
      f.addEventListener('input', () => { btn.textContent = [...f.querySelectorAll('[data-wc]')].some(i => num(i.value) !== +i.dataset.exp) ? 'Save what I counted' : 'These are right'; });
      f.onsubmit = e => { e.preventDefault(); try { const diffs = saveChecks(f, when); closeSheet(true); if (diffs.length) explainSheet(diffs[0].check.id, diffs.slice(1).map(d => d.check.id)); else toast('Counted. Everything matches.'); } catch (x) { err.textContent = x.message; err.hidden = false; } }; } });
}

/** One difference, with the ways to explain it. Nothing is assumed: until you pick, it stays pending. */
export function explainSheet(checkId, next = []) {
  const S = state(), d = W.diffOf(S, checkId); if (!d) return;
  const L = W.ledger(S), w = W.walletState(S, d.w, L), i = w.diffs.findIndex(x => x.check.id === checkId), prevAt = i > 0 ? w.diffs[i - 1].at : (W.wallets(S).find(x => x.id === d.w)?.since || 0);
  const shown = W.movements(L, d.w).filter(m => m.at >= prevAt && m.at <= d.at);
  const gap = Math.abs(d.diff), missing = d.diff < 0, others = W.activeWallets(S).filter(x => x.id !== d.w), goOn = () => next.length ? explainSheet(next[0], next.slice(1)) : null;
  if (d.diff === 0) { toast('This one is explained'); return goOn(); }
  const opts = missing ? [['one', 'It was one spend'], ['split', 'It was several spends'], ['unsorted', 'Spent, but I don\u2019t know on what'], ['later', 'I\u2019ll sort it later'], ['transfer', 'I moved it to another wallet'], ['count', 'I counted wrong'], ['fix', 'An earlier figure was wrong']]
    : [['income', 'Money came in'], ['transfer', 'It came from another wallet'], ['later', 'I\u2019ll sort it later'], ['count', 'I counted wrong'], ['fix', 'An earlier figure was wrong']];
  const row = (k, n = '', c = 'food', a = '') => `<div class="row nowrap" data-part="${k}" style="gap:6px;margin-top:6px"><input class="input" name="pa" inputmode="decimal" placeholder="Amount" value="${a}" aria-label="Amount" style="max-width:100px"><input class="input" name="pn" placeholder="What for" value="${esc(n)}" aria-label="What for">${missing ? `<select class="input" name="pc" aria-label="Category" style="max-width:120px">${PICK_CATS.map(([v, l]) => `<option value="${v}" ${v === c ? 'selected' : ''}>${l}</option>`).join('')}</select>` : ''}</div>`;
  openSheet({ title: `${d.name || W.walletName(S, d.w)}: ${missing ? egp(gap) + ' missing' : egp(gap) + ' extra'}`, wide: true, body: `<div class="stats s3"><div class="stat"><span class="k">Expected</span><span class="v">${egp(d.expected)}</span></div><div class="stat"><span class="k">You counted</span><span class="v">${egp(d.actual)}</span></div><div class="stat"><span class="k">Difference</span><span class="v ${missing ? 'neg' : ''}">${missing ? '−' : '+'}${egp(gap)}</span></div></div>
    <p class="xs mute">Counted ${esc(shortDate(d.date))} at ${hm(cairoNow(new Date(d.at)).mins)}. Your balance is now what you counted, so whatever you pick below won't take this money off again.</p>
    <details><summary class="sm">What was logged before this count (${shown.length})</summary><div class="list">${shown.map(m => `<div class="item"><div class="grow"><div class="t">${esc(m.x.n || (m.kind === 'in' ? 'Transfer in' : m.kind === 'out' ? 'Transfer out' : m.kind))}</div><div class="meta">${esc(shortDate(W.dayOf(m.at)))} · ${hm(cairoNow(new Date(m.at)).mins)}</div></div><b class="num ${m.p < 0 ? 'neg' : ''}">${m.p < 0 ? '−' : '+'}${egp(Math.abs(m.p) / 100)}</b></div>`).join('') || '<p class="mute sm">Nothing.</p>'}</div></details>
    <fieldset style="margin-top:10px"><legend class="sm"><b>What happened?</b></legend><div class="col" style="gap:6px">${opts.map(([k, l], j) => `<label class="chip pick block"><input type="radio" name="how" value="${k}" ${j === 0 ? 'checked' : ''}> ${l}</label>`).join('')}</div></fieldset>
    <form id="wx" class="col" novalidate style="margin-top:10px"><div data-for="one split income">${row('p', '', 'food', gap)}<button type="button" class="btn text sm" data-add-row>${icon('plus')} Another one</button><p class="xs mute" data-left></p></div>
    <div data-for="transfer"><label class="field"><span>${missing ? 'Moved to' : 'Came from'}</span><select class="input" name="ow">${others.map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}</select></label>${amt('ta', 'Amount', gap)}</div>
    <div data-for="count">${amt('cv', 'What it really held', d.actual)}</div>
    <div data-for="fix"><label class="field"><span>What was wrong</span><input class="input" name="why" maxlength="120" placeholder="For example: opening balance"></label><p class="xs mute">A correction is neither spending nor money in.</p></div>
    <div data-for="unsorted"><p class="sm">${egp(gap)} counts as spending under "Not sorted yet". You can split it into real spends any time in the reconciliation center.</p></div>
    <div data-for="later"><p class="sm">It stays in the reconciliation center until you sort it.</p></div><small class="err" role="alert" hidden></small></form>`,
    foot: `${next.length ? `<button class="btn ghost" data-skip>Next (${next.length} more)</button>` : ''}<button class="btn pri grow" form="wx">Save</button>`,
    init: el => { const f = el.querySelector('#wx'), err = f.querySelector('.err'), how = () => el.querySelector('[name=how]:checked').value;
      const show = () => { const h = how(); f.querySelectorAll('[data-for]').forEach(x => x.hidden = !x.dataset.for.split(' ').includes(h)); const rows = f.querySelectorAll('[data-part]'); if (h === 'one' && rows.length > 1) [...rows].slice(1).forEach(r => r.remove()); f.querySelector('[data-add-row]').hidden = h === 'one'; left(); };
      const left = () => { const s = [...f.querySelectorAll('[name=pa]')].reduce((a, x) => a + (num(x.value) || 0), 0), l = Math.round((gap - s) * 100) / 100; f.querySelector('[data-left]').textContent = l > 0 ? `${egp(l)} stays pending.` : l < 0 ? `That's ${egp(-l)} more than the difference.` : 'That explains all of it.'; };
      el.querySelectorAll('[name=how]').forEach(r => r.onchange = show); f.addEventListener('input', left);
      f.querySelector('[data-add-row]').onclick = () => { f.querySelector('[data-add-row]').insertAdjacentHTML('beforebegin', row('p')); f.querySelector('[data-part]:last-of-type [name=pa]')?.focus(); };
      el.querySelector('[data-skip]')?.addEventListener('click', () => { closeSheet(true); goOn(); });
      const parts = () => [...f.querySelectorAll('[data-part]')].map(r => ({ id: uid(), a: num(r.querySelector('[name=pa]').value), n: r.querySelector('[name=pn]').value, c: r.querySelector('[name=pc]')?.value, kind: 'income' })).filter(p => p.a > 0 || String(p.n).trim());
      show();
      f.onsubmit = e => { e.preventDefault(); const h = how(); let ok, msg;
        if (h === 'one' || h === 'split') { const ps = parts(); if (!ps.length || ps.some(p => !(p.a > 0))) { err.textContent = 'Type an amount for each spend.'; err.hidden = false; return; } ok = apply(s => W.explainAsSpends(s, checkId, ps), err); msg = 'Spending added'; }
        else if (h === 'income') { const ps = parts(); if (!ps.length || ps.some(p => !(p.a > 0))) { err.textContent = 'Type an amount.'; err.hidden = false; return; } ok = apply(s => W.explainAsIncome(s, checkId, ps), err); msg = 'Money in added'; }
        else if (h === 'unsorted') { const uidv = uid(); ok = apply(s => W.explainAsUnsorted(s, checkId, uidv), err); msg = `${egp(gap)} marked as not sorted yet`; }
        else if (h === 'later') { ok = apply(s => W.leaveForLater(s, checkId), err); msg = 'Left for later'; }
        else if (h === 'transfer') { const a = num(f.ta.value); if (!(a > 0)) { err.textContent = 'Type an amount above 0.'; err.hidden = false; return; } const mid = uid(); ok = apply(s => W.explainAsTransfer(s, checkId, { id: mid, other: f.ow.value, a }), err); msg = 'Transfer added'; }
        else if (h === 'count') { const v = num(f.cv.value); if (!(v >= 0)) { err.textContent = 'Type what it held, 0 or more.'; err.hidden = false; return; } ok = apply(s => W.fixCount(s, checkId, v, Date.now()), err); msg = 'Count corrected'; }
        else if (h === 'fix') { const fid = uid(); ok = apply(s => W.explainAsCorrection(s, checkId, { id: fid, why: f.why.value.trim() }), err); msg = 'Correction saved'; }
        if (!ok) return; closeSheet(true); const still = W.diffOf(state(), checkId); toast(still && still.diff !== 0 && h !== 'later' ? `${msg}. ${egp(Math.abs(still.diff))} still to explain.` : msg); goOn(); }; } });
}

/** Split spending that wasn't sorted yet into real spends. Balances don't move: only the labels change. */
export function sortSheet(spendId) {
  const x = W.ledger(state()).spends.find(s => s.id === spendId); if (!x) return;
  const row = () => `<div class="row nowrap" data-part style="gap:6px;margin-top:6px"><input class="input" name="pa" inputmode="decimal" placeholder="Amount" aria-label="Amount" style="max-width:100px"><input class="input" name="pn" placeholder="What for" aria-label="What for"><select class="input" name="pc" aria-label="Category" style="max-width:120px">${PICK_CATS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></div>`;
  openSheet({ title: `Sort ${egp(x.a)} from ${W.walletName(state(), x.w)}`, body: `<form id="wso" class="col" novalidate><p class="sm">From ${esc(shortDate(x.date))}. Whatever you don't sort stays as "Not sorted yet".</p>${row()}<button type="button" class="btn text sm" data-add-row>${icon('plus')} Another one</button><small class="err" role="alert" hidden></small></form>`, foot: '<button class="btn pri block" form="wso">Save</button>',
    init: el => { const f = el.querySelector('#wso'), err = f.querySelector('.err'); f.querySelector('[data-add-row]').onclick = () => f.querySelector('[data-add-row]').insertAdjacentHTML('beforebegin', row());
      f.onsubmit = e => { e.preventDefault(); const ps = [...f.querySelectorAll('[data-part]')].map(r => ({ id: uid(), a: num(r.querySelector('[name=pa]').value), n: r.querySelector('[name=pn]').value, c: r.querySelector('[name=pc]').value })).filter(p => p.a > 0 || p.n.trim());
        if (!ps.length || ps.some(p => !(p.a > 0))) { err.textContent = 'Type an amount for each spend.'; err.hidden = false; return; }
        if (apply(s => W.splitUnsorted(s, spendId, ps), err)) { closeSheet(true); toast('Sorted'); } }; } });
}

/** The reconciliation center: what's unexplained, what's unsorted, and what was already explained. */
export function reconCenter() {
  const S = state(), r = W.reconciliation(S), t = x => `${esc(shortDate(x.date))} · ${hm(cairoNow(new Date(x.at)).mins)}`;
  const diffRow = d => `<div class="item"><div class="grow"><div class="t">${esc(d.name)}${d.later ? ' <span class="chip">Later</span>' : ''}</div><div class="meta">${t(d)} · expected ${egp(d.expected)}, counted ${egp(d.actual)}</div></div><b class="num ${d.diff < 0 ? 'neg' : ''}">${d.diff < 0 ? '−' : '+'}${egp(Math.abs(d.diff))}</b><button class="btn sm" data-x="${esc(d.check.id)}">Explain</button></div>`;
  openSheet({ title: 'Reconciliation', wide: true, body: `<div class="stats s3"><div class="stat"><span class="k">Not explained</span><span class="v">${egp(r.pendingTotal)}</span></div><div class="stat"><span class="k">Not sorted yet</span><span class="v">${egp(r.unsortedTotal)}</span></div><div class="stat"><span class="k">Corrections</span><span class="v">${egp(Math.abs(r.correctionsTotal))}</span></div></div>
    <h3 style="margin:14px 0 6px">Missing money</h3>${r.missing.length ? `<div class="list">${r.missing.map(diffRow).join('')}</div>` : '<p class="mute sm">Nothing missing.</p>'}
    <h3 style="margin:14px 0 6px">Extra money</h3>${r.extra.length ? `<div class="list">${r.extra.map(diffRow).join('')}</div>` : '<p class="mute sm">Nothing extra.</p>'}
    <h3 style="margin:14px 0 6px">Spent, not sorted yet</h3>${r.unsorted.length ? `<div class="list">${r.unsorted.map(x => `<div class="item"><div class="grow"><div class="t">${esc(W.walletName(S, x.w))}</div><div class="meta">${t(x)}</div></div><b class="num">${egp(x.a)}</b><button class="btn sm" data-sort="${esc(x.id)}">Sort</button></div>`).join('')}</div>` : '<p class="mute sm">Nothing to sort.</p>'}
    <details style="margin-top:14px"><summary class="sm"><b>Already explained (${r.explained.length})</b></summary><div class="list">${r.explained.slice(-20).reverse().map(d => `<div class="item"><div class="grow"><div class="t">${esc(d.name)}</div><div class="meta">${t(d)} · counted ${egp(d.actual)}</div></div><span class="chip ok">Explained</span></div>`).join('') || '<p class="mute sm">None yet.</p>'}</div></details>
    <p class="note">Explaining a difference adds the entries just before the count, so your balance stays what you counted and nothing comes off twice.</p>`,
    init: el => { el.querySelectorAll('[data-x]').forEach(b => b.onclick = () => explainSheet(b.dataset.x)); el.querySelectorAll('[data-sort]').forEach(b => b.onclick = () => sortSheet(b.dataset.sort)); } });
}

/** "Pay now" with wallets on: pick the wallet it was paid from. */
export function payFromSheet(debt, onPick) {
  const S = state();
  openSheet({ title: `Pay ${debt.name}`, body: `<form id="wp" class="col" novalidate><p class="sm">${egp(+(debt.monthly ?? debt.amount) || 0)} for ${esc(monthName(monthKey(today())))}.</p>${pickWallet('w', S, 'instapay', 'Paid from')}</form>`, foot: '<button class="btn pri block" form="wp">Mark as paid</button>',
    init: el => { const f = el.querySelector('#wp'); f.onsubmit = e => { e.preventDefault(); closeSheet(true); onPick(f.w.value); }; } });
}
export const catLabel = c => catOf({ c })[1];
export { plural, fmt };
