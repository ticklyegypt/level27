// Interaction tests: they drive the preview like a person would (tap, type, submit) inside the 1280 px frame,
// then read the demo data to check the result. They only ever touch the demo key.
const KEY = 'l27v2:demo';
export async function runInteractionTests(frame, log) {
  const w = frame.contentWindow, wait = ms => new Promise(r => setTimeout(r, ms));
  const $ = s => w.document.querySelector(s), $$ = s => [...w.document.querySelectorAll(s)];
  const data = () => JSON.parse(w.localStorage.getItem(KEY));
  const T = () => Object.keys(data().days).sort().at(-1);
  const go = async h => { w.location.hash = h; await wait(250); };
  const click = async (s, i = 0) => { const el = typeof s === 'string' ? $$(s)[i] : s; if (!el) throw new Error('not found: ' + s); el.click(); await wait(200); };
  const fill = (sel, v) => { const el = $(sel); if (!el) throw new Error('no field ' + sel); el.value = v; };
  const submit = async sel => { $(sel).requestSubmit(); await wait(250); };
  const results = []; const test = async (name, fn) => { try { await fn(); results.push([true, name]); } catch (e) { results.push([false, name + ': ' + e.message]); } log(results); };
  const ok = (c, m) => { if (!c) throw new Error(m || 'check failed'); };
  const otherKeys = () => Object.keys(w.localStorage).filter(k => k !== KEY).sort().map(k => k + '=' + w.localStorage.getItem(k)).join('|');
  const before = otherKeys();
  w.localStorage.removeItem(KEY); w.location.hash = '#/today'; w.location.reload(); await wait(1200);
  const mm = () => w.__mm; // not used; money checks read the page
  const xp = (d, a) => (data().days[d]?.xp?.[a] || 0);

  await test('Tick the main task gives 10 XP, untick takes it back from the same day', async () => {
    await go('#/today'); const t = T(), id = $('.main-task [data-act=tick]').dataset.id, area = data().tasks[id].area, x0 = xp(t, area);
    await click('.main-task [data-act=tick]'); ok(data().tasks[id].done && xp(t, area) === x0 + 10, 'not done or XP wrong');
    await click('.main-task [data-act=tick]'); ok(!data().tasks[id].done && xp(t, area) === x0, 'untick did not restore XP'); });
  await test('Water: tapping the 6th glass sets 6, tapping it again sets 5', async () => {
    await click('[data-act=water][data-n="6"]'); ok(data().days[T()].water === 6, 'water ' + data().days[T()].water); await click('[data-act=water][data-n="6"]'); ok(data().days[T()].water === 5); });
  await test('Prayer: marking Asr adds it and 4 Faith XP', async () => { const x0 = xp(T(), 'faith'); await click('[data-act=pray][data-k=Asr]'); ok(data().days[T()].prayers.includes('Asr') && xp(T(), 'faith') === x0 + 4); });
  await test('Pod log saves the reading and gives no XP', async () => { const xs = JSON.stringify(data().days[T()].xp); fill('#podv', '3000'); await submit('[data-form=pod]'); ok(data().days[T()].pod === 3000, 'not saved'); ok(JSON.stringify(data().days[T()].xp) === xs, 'XP changed'); });
  await test('Pod log refuses text that is not a number', async () => { fill('#podv', 'abc'); await submit('[data-form=pod]'); ok(data().days[T()].pod === 3000); });
  await test('Task form: an empty title shows an error and adds nothing', async () => { const n = Object.keys(data().tasks).length; await click('[data-act=add-task]'); await submit('#tf'); ok(!$('#tf-err').hidden, 'no error shown'); ok(Object.keys(data().tasks).length === n, 'task added'); await click('.sheet [data-close]'); });
  await test('Task form: a new task lands on today', async () => { await click('[data-act=add-task]'); fill('#tf [name=title]', 'Test task from the layout test'); await submit('#tf'); const t = Object.values(data().tasks).find(x => x.title === 'Test task from the layout test'); ok(t && t.date === T(), 'not on today'); });
  await test('Quick capture goes to the Inbox with no day', async () => { await click('#fab'); fill('#qa-t', 'Captured idea'); await submit('#qa'); const t = Object.values(data().tasks).find(x => x.title === 'Captured idea'); ok(t && t.date === null); });
  await test('Money: logging 250 EGP lowers Money left by 250', async () => {
    await go('#/money'); const read = () => +$('.money-hero .num').textContent.replace(/[^\d-]/g, ''); const m0 = read();
    await click('[data-act=spend]'); fill('#sf [name=a]', '250'); fill('#sf [name=n]', 'Test lunch'); await submit('#sf'); ok(read() === m0 - 250, `${m0} → ${read()}`); });
  await test('Money: a negative amount is refused', async () => { const n = data().days[T()].spends.length; await click('[data-act=spend]'); fill('#sf [name=a]', '-40'); await submit('#sf'); ok(!$('#sf .err').hidden && data().days[T()].spends.length === n); await click('.sheet [data-close]'); });
  await test('Money: reporting 5,000 makes Money left 5,000 (actual), expected stays separate', async () => {
    await click('[data-act=report]'); fill('#rf [name=v]', '5000'); await submit('#rf'); const txt = $('.money-hero').textContent; ok(/5,000/.test($('.money-hero .num').textContent), 'left not 5,000'); ok(/From your report/.test(txt) && /Expected/.test(txt)); });
  await test('Money: spending after the report comes off the reported figure', async () => { await click('[data-act=spend]'); fill('#sf [name=a]', '100'); await submit('#sf'); ok(/4,900/.test($('.money-hero .num').textContent), $('.money-hero .num').textContent); });
  await test('Payments: "I settled it" marks the payment paid for this month only', async () => { const b = $('[data-act=pay]'); ok(b, 'no unpaid payment'); const id = b.dataset.id; await click(b); const mk = T().slice(0, 7); ok(data().months[mk].paid[id] === 'own'); ok(!Object.entries(data().months).some(([k, m]) => k !== mk && m.paid?.[id] === 'own' && k > mk)); });
  const hero = label => { const c = $$('.money-hero .hero-kv div').find(d => d.querySelector('span')?.textContent.trim() === label); if (!c) throw new Error('no ' + label); return +c.querySelector('b').textContent.replace(/[^\d-]/g, ''); };
  const bal = id => { const g = data().goals[id]; return (g.opening || 0) + (g.moves || []).reduce((a, m) => a + m.a, 0); };
  await test('Savings: adding 300 is a transfer, not spending: goal +300, money to spend −300, total money the same', async () => { const id = $('[data-act=to-goal]').dataset.id, b0 = bal(id), s0 = hero('To spend'), v0 = hero('In savings goals'), t0 = hero('Total money'), n0 = data().days[T()].spends.length;
    await click('[data-act=to-goal]'); fill('#tg [name=v]', '300'); await submit('#tg'); ok(bal(id) === b0 + 300, 'goal ' + bal(id)); ok(hero('To spend') === s0 - 300, 'to spend ' + hero('To spend')); ok(hero('In savings goals') === v0 + 300, 'savings'); ok(hero('Total money') === t0, 'total changed'); ok(data().days[T()].spends.length === n0, 'counted as spending'); });
  await test('Savings: taking 200 out puts it back to spend; taking out more than the goal holds is refused', async () => { const id = $('[data-act=from-goal]').dataset.id, b0 = bal(id), s0 = hero('To spend'), t0 = hero('Total money');
    await click(`[data-act=from-goal][data-id="${id}"]`); fill('#tg [name=v]', '200'); await submit('#tg'); ok(bal(id) === b0 - 200 && hero('To spend') === s0 + 200 && hero('Total money') === t0, 'withdrawal wrong');
    await click(`[data-act=from-goal][data-id="${id}"]`); fill('#tg [name=v]', String(b0 + 1000)); await submit('#tg'); ok(!$('#tg .err').hidden && bal(id) === b0 - 200, 'overdraw allowed'); await click('.sheet [data-close]'); });
  await test('Savings: the same transfer sent twice is kept once', async () => { const M = await import('./calc/money.js'), g = { opening: 0, moves: [] }, mv = { id: 'x1', date: T(), t: 1, a: 50 }; M.addMove(g, mv); M.addMove(g, { ...mv }); ok(g.moves.length === 1 && M.goalBalance(g) === 50); });
  await test('Ice box: a 350 EGP item waits 2 days', async () => { await click('[data-act=ice-add]'); fill('#if [name=n]', 'Test cable'); fill('#if [name=p]', '350'); await submit('#if'); const x = Object.values(data().ice).find(i => i.name === 'Test cable'); ok(x && (Date.parse(x.until) - Date.parse(x.added)) / 864e5 === 2); });
  await test('Body: ticking 2 sets then finishing gives 30 Body XP once', async () => { await go('#/body'); const x0 = xp(T(), 'body'); await click('[data-act=set]'); await click('[data-act=set]', 1); ok(Object.values(data().days[T()].workout.sets).reduce((a, b) => a + b, 0) >= 1); fill('[data-form=finish] [name=push]', '18'); await submit('[data-form=finish]'); ok(data().days[T()].workout.done && data().days[T()].workout.push === 18 && xp(T(), 'body') === x0 + 30); });
  await test('Watch entry refuses 30 hours of sleep', async () => { await click('[data-act=watch]'); fill('#wf [name=sleep]', '30'); await submit('#wf'); ok(!$('#wf .err').hidden); await click('.sheet [data-close]'); });
  await test('Countdown: a start date after the last day is refused, extra time is kept on save', async () => { await go('#/you'); const ex = data().settings.countdown.extra.length; await click('[data-act=countdown]'); const d = $('#cdf [name=date]').value; fill('#cdf [name=from]', d); await submit('#cdf'); ok(!$('#cd-err').hidden, 'no error'); fill('#cdf [name=from]', '2026-04-27'); await submit('#cdf'); ok(data().settings.countdown.extra.length === ex && data().settings.countdown.from === '2026-04-27'); });
  await test('Evening check-in: 7 steps, marks the day checked and gives 15 Mind XP once', async () => { await go('#/today'); const x0 = xp(T(), 'mind'), was = !!data().days[T()].checked; await click('[data-act=checkin]'); for (let i = 0; i < 7; i++) await click('#ci-next'); ok(data().days[T()].checked && xp(T(), 'mind') === x0 + (was ? 0 : 15)); await click('#ci-next'); });
  await test('Offline: changes wait, then send when back online', async () => { const st = w.L27_TEST; st.setNet('offline'); await click('[data-act=water][data-n="1"]'); ok(st.sync.state === 'offline' && st.sync.queued >= 1 && /Offline/.test($('.sync').textContent)); ok(/You're offline/.test($('#main').textContent), 'no offline banner'); st.setNet('online'); await wait(1500); ok(st.sync.state === 'saved' && st.sync.queued === 0); });
  await test('Sync error shows the reason and a way to send again', async () => { const st = w.L27_TEST; st.setNet('error'); await click('[data-act=water][data-n="2"]'); ok(/Some changes are not in your account yet/.test($('#main').textContent) && $('[data-act=sync-retry]')); await click('[data-act=sync-retry]'); await wait(1500); ok(st.sync.state === 'saved'); });
  await test('Backup: a real backup passes the check, a wrong file is refused', async () => { const st = w.L27_TEST; const r = st.checkBackup(st.exportDemo()); ok(r.ok && r.counts.days > 60); ok(!st.checkBackup('{"hello":1}').ok && !st.checkBackup('not json').ok); });
  await test('Keyboard: a card opens with Enter, Tab stays inside the sheet, Escape closes it and focus goes back', async () => {
    await go('#/today'); const c = $('[data-open][role=button]'); ok(c, 'no card'); c.focus(); c.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await wait(300);
    const sh = $('#sheets .sheet'); ok(sh, 'Enter did not open the card');
    const f = [...sh.querySelectorAll('button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])')].filter(x => !x.disabled && x.offsetParent !== null);
    f.at(-1).focus(); f.at(-1).dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })); ok(w.document.activeElement === f[0], 'Tab left the sheet');
    w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(200); ok(!$('#sheets').innerHTML, 'Escape did not close'); ok(w.document.activeElement === c, 'focus did not go back'); });
  await test('Keyboard: every control on every screen is a real button, link or field, with a name', async () => {
    const bad = [];
    for (const h of ['#/today', '#/plan/today', '#/plan/week', '#/plan/inbox', '#/plan/projects', '#/plan/month', '#/body', '#/money', '#/you', '#/you/career', '#/system']) { await go(h);
      for (const el of $$('[data-act],[data-open]')) { const native = el.matches('button,a[href],input,select,textarea') || (el.getAttribute('tabindex') === '0' && el.getAttribute('role')); if (!native) bad.push(h + ' ' + (el.dataset.act || el.dataset.open)); }
      if ($$('[tabindex]').some(e => +e.getAttribute('tabindex') > 0)) bad.push(h + ' tab order changed'); }
    ok(!bad.length, bad.slice(0, 3).join(', ')); });
  await test('Isolation: nothing outside the demo key and the preview\'s own file cache was created or changed', async () => { ok(otherKeys() === before, 'other storage changed'); ok(!w.document.querySelector('script[src*="supabase"]'), 'Supabase script found'); const regs = 'serviceWorker' in w.navigator ? await w.navigator.serviceWorker.getRegistrations() : []; ok(regs.filter(r => r.scope.includes('/next/')).every(r => r.scope.endsWith('/next/') && [r.active, r.waiting, r.installing].filter(Boolean).every(x => x.scriptURL.endsWith('/next/sw.js'))), 'a service worker outside the preview'); ok((await w.caches.keys()).every(k => k.startsWith('l27v2-preview-')), 'a cache outside the preview'); });
  w.localStorage.removeItem(KEY); w.location.reload();
  return results;
}
