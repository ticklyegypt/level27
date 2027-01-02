// Sample data for the preview. Made-up values only: nothing here comes from a real account.
import { today, addDays, dow, monthKey, prevMonth, isoWeek } from '../core/time.js';
import { waitDays, monthMoney } from '../calc/money.js';
function rng(seed) { let h = seed >>> 0; return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; }; }
export function seed() {
  const T = today(), r = rng(2027), pick = a => a[Math.floor(r() * a.length)], n = (a, b) => Math.round(a + r() * (b - a));
  const created = addDays(T, -74), longDays = [6, 0, 1], trainDays = [2, 3, 4, 5];
  const settings = { created, name: 'Sample player', city: 'Cairo', habits: { a: 'Read a few pages', b: 'Screens off by midnight' }, pin: '', pinLock: false,
    debts: [{ id: 'd1', name: 'Phone instalment', monthly: 1200, total: 14400, start: monthKey(addDays(T, -300)), end: monthKey(addDays(T, 60)), dueDay: 5 }, { id: 'd2', name: 'Course fees', monthly: 800, total: 4800, start: monthKey(addDays(T, -90)), end: monthKey(addDays(T, 120)), dueDay: 10 }],
    longDays, longLabel: 'Long day', workName: 'Work', trainDays, waterGoal: 8,
    countdown: { label: 'Sample countdown', date: addDays(T, 150), from: addDays(T, -210), started: true, extra: [{ from: addDays(T, -160), to: addDays(T, -131) }] },
    reminders: { check: { on: true, at: '18:00' }, review: { on: true, at: '16:00', day: 5 }, prayers: { on: true }, month: { on: true, at: '10:00' }, ice: { on: true, at: '10:00' }, payments: { on: true, at: '10:00', before: 1 }, goals: { on: false, at: '10:00' }, career: { on: false, at: '19:00', day: 0 } },
    path: { rate: { ops: 3, data: 5, finance: 2, product: 4 }, track: 'data', done: [0, 1, 2] } };
  const days = {};
  for (let i = 74; i >= 0; i--) {
    const x = addDays(T, -i), w = dow(x), isToday = i === 0, long = longDays.includes(w), train = trainDays.includes(w);
    const d = { date: x, xp: {}, prayers: [], spends: [], habits: {}, water: 0 };
    const add = (a, v) => d.xp[a] = (d.xp[a] || 0) + v;
    const pr = isToday ? ['Fajr', 'Dhuhr'] : ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'].filter(() => r() > 0.22); d.prayers = pr; add('faith', pr.length * 4);
    d.water = isToday ? 4 : n(3, 8); add('body', d.water);
    if (!isToday) { d.sleep = Math.round((long ? 5.6 : 6.9) * 2 + (r() - 0.5) * 3) / 2; d.steps = long ? n(9000, 15000) : n(3500, 9500); if (r() > 0.6) d.rhr = n(58, 68); add('body', 10); }
    if (train && !isToday && r() > 0.25) { const wk = Math.floor((74 - i) / 7); d.workout = { done: true, push: 10 + wk + n(0, 3), pull: 4 + Math.floor(wk / 2) + n(0, 2), type: ['', '', 'Push day', 'Legs and core', 'Pull day', 'Full body and test'][w] }; add('body', 30); }
    if (!isToday) { ['a', 'b'].forEach(k => { if (r() > 0.12) { d.habits[k] = r() > 0.27 ? 'yes' : 'no'; if (d.habits[k] === 'yes') add('mind', 10); } }); }
    if (!isToday && r() > 0.3) { d.checked = true; add('mind', 15); }
    if (w === 5 && !isToday && i < 70 && r() > 0.2) { d.review = true; add('mind', 50); }
    const sp = isToday ? 1 : n(0, 3); for (let j = 0; j < sp; j++) { const c = pick(['food', 'food', 'food', 'transport', 'transport', 'shopping', 'fun', 'bills', 'other']); const a = { food: n(60, 260), transport: n(30, 120), shopping: n(150, 500), fun: n(80, 300), bills: n(300, 700), other: n(50, 300) }[c]; d.spends.push({ id: x + j, a, n: { food: pick(['Lunch', 'Groceries', 'Coffee', 'Dinner out']), transport: pick(['Bus', 'Ride', 'Fuel']), shopping: pick(['T-shirt', 'Headphones', 'Shoes']), fun: pick(['Cinema', 'Match tickets', 'Games']), bills: pick(['Internet', 'Phone credit', 'Electricity']), other: pick(['Gift', 'Haircut', 'Pharmacy']) }[c], c, t: isToday ? new Date(x + 'T11:00:00').getTime() : 0 }); add('money', 2); }
    if (!isToday && +x.slice(8) % 6 === 0) { d.moneyLeft = null; }
    if (i <= 12) d.pod = 1200 + (12 - i) * 0 + Math.round((12 - i) * 118 + r() * 20);
    days[x] = d;
  }
  // a money report a few days ago, so "Money left" has an actual figure
  // keep the report inside this month
  const rep = monthKey(addDays(T, -3)) === monthKey(T) ? addDays(T, -3) : T;
  if (days[rep]) { days[rep].moneyLeft = 5400; days[rep].xp.money = (days[rep].xp.money || 0) + 10; }
  const mk = monthKey(T), pm = prevMonth(mk), ppm = prevMonth(pm);
  const months = { [ppm]: { start: 11000, setAt: ppm + '-01', paid: { d1: 'own' } }, [pm]: { start: 11500, setAt: pm + '-01', paid: { d1: 'own', d2: 'own' } }, [mk]: { start: 12000, setAt: mk + '-01', paid: { d1: 'own' } } };
  const t = (id, o) => [id, { title: '', space: 'personal', area: 'mind', date: T, first: T, created: 0, main: false, done: false, priority: 'normal', status: 'open', ...o, first: 'first' in o ? o.first : 'date' in o ? o.date : T }]; // first: the date it was first planned for
  const tasks = Object.fromEntries([
    t('t1', { title: 'Finish the Power BI module 3', area: 'career', main: true, priority: 'high', project: 'p1', description: 'Modules 3 and 4 of the learning path.' }),
    t('t2', { title: '20 minutes reading', area: 'mind' }), t('t3', { title: 'Walk after lunch', area: 'body', done: true, doneDate: T, status: 'done' }),
    t('t4', { title: 'Send the weekly report', space: 'work', area: 'career', priority: 'high', second: true, rankAt: 1, reminder: '16:00' }), t('t5', { title: 'Call the bank about the card', area: 'money', date: addDays(T, -3), first: addDays(T, -5) }),
    t('t6', { title: 'Book a dentist check-up', area: 'body', date: addDays(T, -2), first: addDays(T, -12) }), t('t7', { title: 'Plan next month\u2019s budget', area: 'money', date: addDays(T, 1), project: 'p2' }),
    t('t8', { title: 'Update CV summary', area: 'career', date: addDays(T, 2), project: 'p1' }), t('t9', { title: 'Clean the desk', area: 'mind', date: addDays(T, 5) }),
    t('t10', { title: 'Look into a running club', area: 'body', date: null, first: null }), t('t11', { title: 'Gift idea for Mom', area: 'mind', date: null, first: null }),
    t('t12', { title: 'Build a spending dashboard', area: 'career', date: addDays(T, 9), project: 'p1' }), t('t13', { title: 'Review last week\u2019s spending', area: 'money', date: addDays(T, -1), done: true, doneDate: addDays(T, -1), status: 'done', project: 'p2' }),
    t('t14', { title: 'Prepare for the team meeting', space: 'work', area: 'career', date: addDays(T, -1), done: true, doneDate: addDays(T, -1), status: 'done' }),
    t('t15', { title: 'Renew gym card', area: 'body', date: addDays(T, -6), done: true, doneDate: addDays(T, -6), status: 'done' }),
    t('t16', { title: 'Fix the bike light', area: 'mind', date: addDays(T, -4), first: addDays(T, -14) })]);
  const projects = { p1: { name: 'Data analyst path', description: 'Learn Power BI and SQL, then build two portfolio projects.', start: addDays(T, -40), target: addDays(T, 80), status: 'active', priority: 'high', notes: 'Finish one module a week.' }, p2: { name: 'Savings plan', description: 'Get spending under control and save for the laptop.', start: addDays(T, -20), target: addDays(T, 60), status: 'active', priority: 'normal', notes: '' }, p3: { name: 'Move the room around', description: 'Desk by the window, new shelf.', start: addDays(T, -60), target: addDays(T, -10), status: 'done', priority: 'low', notes: 'Done and it works well.' } };
  // Goals: what was saved before tracking (opening) plus a ledger of transfers. Today's transfers happen around midday.
  const noon = new Date(T + 'T12:00:00').getTime();
  const goals = { g1: { name: 'New laptop', target: 30000, opening: 24000, moves: [{ id: 'mv1', date: T, t: noon, a: 500, note: 'From this month' }], date: addDays(T, 120), priority: 'high', order: 0 }, g2: { name: 'Emergency fund', target: 20000, opening: 6000, moves: [], date: addDays(T, 300), priority: 'normal', order: 1 }, g3: { name: 'Trip to Dahab', target: 8000, opening: 2000, moves: [{ id: 'mv2', date: T, t: noon + 60000, a: -500, note: 'Taken out for a bus ticket' }], date: null, priority: 'low', order: 2 } };
  const ice = { i1: { name: 'Smart watch strap', price: 350, similar: 'The strap it came with', added: addDays(T, -1), until: addDays(T, -1 + waitDays(350)), status: 'wait' }, i2: { name: 'New sneakers', price: 2400, similar: 'My white running shoes', added: addDays(T, -8), until: addDays(T, -1), status: 'wait' }, i3: { name: 'Gaming chair', price: 6500, similar: '', added: addDays(T, -40), until: addDays(T, -10), status: 'dropped', done: addDays(T, -9) }, i4: { name: 'Book set', price: 450, similar: '', added: addDays(T, -20), until: addDays(T, -18), status: 'bought', done: addDays(T, -17) } };
  const vision = { v1: { title: 'A stronger body', description: 'Fit enough to run 5 km without stopping.', why: 'Energy for work and family.', obstacle: "I'm tired after long days", plan: "If I'm tired on a training day, then I do just 10 minutes", target: addDays(T, 150), goal: '', img: '', order: 0 }, v2: { title: 'A job I grow in', description: 'A data analyst role with room to learn.', why: 'Better pay and work I enjoy.', obstacle: 'I put off learning', plan: 'If I open my phone at 9 PM, then I do one lesson first', target: addDays(T, 240), goal: 'p1', img: '', order: 1 } };
  const career = { c1: { week: isoWeek(T), step: 'Build one chart that answers a real question from your own numbers', done: false }, c0: { week: isoWeek(addDays(T, -7)), step: 'Install Power BI Desktop and load one Excel sheet', done: true, doneDate: addDays(T, -5), learned: 'How to clean a column before charting it.' } };
  const careerItems = [
    { id: 'k1', kind: 'skill', name: 'Excel', level: 3 }, { id: 'k2', kind: 'skill', name: 'Power BI', level: 2 }, { id: 'k3', kind: 'skill', name: 'SQL', level: 1 },
    { id: 'k4', kind: 'certificate', name: 'Power BI learning path', status: 'in progress' },
    { id: 'k5', kind: 'application', name: 'Junior data analyst, sample company', status: 'applied', date: addDays(T, -6) }, { id: 'k6', kind: 'application', name: 'Reporting assistant, sample bank', status: 'interview', date: addDays(T, -12) },
    { id: 'k7', kind: 'milestone', name: 'First dashboard shared', date: addDays(T, 20), done: false }, { id: 'k8', kind: 'interview', name: 'Practise 10 common questions', progress: 0.4 }];
  const learning = [{ id: 'l1', kind: 'course', name: 'Get started with Power BI', status: 'in progress', progress: 0.6, goal: 'data' }, { id: 'l2', kind: 'book', name: 'Storytelling with Data', status: 'in progress', progress: 0.3, goal: 'data' }, { id: 'l3', kind: 'course', name: 'SQL basics', status: 'done', progress: 1, goal: 'data' }, { id: 'l4', kind: 'lesson', name: 'Label every chart axis', status: 'done', progress: 1, note: 'A chart without units confuses people.' }, { id: 'l5', kind: 'course', name: 'Excel pivot tables', status: 'done', progress: 1, goal: 'data' }];
  const timeline = [{ id: 'e1', title: 'Started Level 27', date: created, kind: 'personal', done: true }, { id: 'e2', title: 'Finished SQL basics', date: addDays(T, -30), kind: 'career', done: true }, { id: 'e3', title: 'Laptop fund reaches 80%', date: addDays(T, -4), kind: 'money', done: true }, { id: 'e4', title: 'Submit first portfolio project', date: addDays(T, 25), kind: 'career', done: false }, { id: 'e5', title: 'Sample countdown ends', date: settings.countdown.date, kind: 'countdown', done: false }, { id: 'e6', title: 'Emergency fund at 50%', date: addDays(T, 180), kind: 'money', done: false }];
  // This week's three priorities, as if planned last Friday (weeks run Saturday to Friday).
  const ws = addDays(T, -((dow(T) + 1) % 7)), weeks = { [ws]: { start: ws, priorities: ['Finish the Power BI module 3', 'Send the weekly report', 'Walk after lunch 4 days'], setOn: addDays(ws, -1) } };
  const out = { schema: 2, settings, days, tasks, projects, ice, goals, vision, career, careerItems, learning, timeline, months, weeks, ui: { dismissed: [] } };
  // The sample report sits a little under the expected figure, like a real month with a few unlogged spends.
  // It is reported before today's spends and transfers, so those come off it, and it ends up a little under expected.
  if (days[rep]) { days[rep].moneyLeftAt = new Date(rep + 'T07:00:00').getTime(); const mm = monthMoney(out, monthKey(T)), later = x => x.date > rep || (x.date === rep && (x.t || 0) > days[rep].moneyLeftAt); days[rep].moneyLeft = Math.max(0, Math.round((mm.expected + mm.spends.filter(later).reduce((a, x) => a + x.a, 0) + mm.transfers.filter(later).reduce((a, x) => a + x.a, 0) - 180) / 10) * 10); }
  return out;
}
