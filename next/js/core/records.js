// How the app's data maps to records and back. Each record is one row: (col, id) -> data object.
// Maps (days, tasks, projects ...) give one record per entry, so two devices changing different days never clash.
// Settings is one record; the few other top-level values are kept as col 'meta', wrapped as { v: value }.
export const MAPS = ['days', 'tasks', 'projects', 'goals', 'months', 'vision', 'ice', 'career', 'weeks', 'sessions', 'templates', 'careerPrep'];
export const COLS = [...MAPS, 'settings', 'meta'];
export const keyOf = (col, id) => col + '/' + id;

/** Every record of the app's state, as a Map key -> { col, id, data }. */
export function toRecords(S) {
  const out = new Map(), add = (col, id, data) => out.set(keyOf(col, id), { col, id: String(id), data });
  for (const col of MAPS) for (const [id, v] of Object.entries(S[col] || {})) if (v && typeof v === 'object') add(col, id, v);
  if (S.settings) add('settings', 'settings', S.settings);
  for (const [k, v] of Object.entries(S)) if (!MAPS.includes(k) && k !== 'settings' && v !== undefined) add('meta', k, { v });
  return out;
}

/** The app's state rebuilt from records (the device's copy). Maps that have no records yet start empty. */
export function fromRecords(list) {
  const S = Object.fromEntries(MAPS.map(m => [m, {}]));
  for (const r of list) {
    if (r.deleted || r.data == null) continue;
    if (MAPS.includes(r.col)) S[r.col][r.id] = r.data;
    else if (r.col === 'settings' && (r.id === 'settings' || !S.settings)) S.settings = r.data;
    else if (r.col === 'meta') S[r.id] = r.data.v;
  }
  S.settings ||= {};
  const st = S.settings;
  st.habits ||= {}; st.debts ||= []; st.longDays ||= []; st.trainDays ||= []; st.path ||= { rate: {}, track: null, done: [] };
  st.reminders ||= {}; st.name ||= 'You'; st.city ||= 'Cairo';
  for (const key of ['check','review','prayers','month','ice','payments','goals','career']) {
    const old = st.reminders[key];
    if (typeof old === 'boolean') st.reminders[key] = { on: old };
  }
  for (const [id,d] of Object.entries(S.days)) { d.date ||= id; d.xp ||= {}; d.prayers ||= []; d.spends ||= []; d.habits ||= {}; }
  for (const g of Object.values(S.goals)) if (g.opening == null) { g.opening = +g.saved || 0; g.moves ||= []; }
  S.learning ||= []; S.careerItems ||= []; S.timeline ||= [];
  S.ui ||= { dismissed: [] }; S.ui.dismissed ||= []; S.schema ||= 2;
  return S;
}

/** What changed since the last snapshot (a Map key -> JSON text). Returns puts, removes and the new snapshot. */
export function diff(prev, S) {
  const next = new Map(), puts = [], removes = [];
  for (const [k, r] of toRecords(S)) { const j = JSON.stringify(r.data); next.set(k, j); if (prev.get(k) !== j) puts.push(r); }
  for (const k of prev.keys()) if (!next.has(k)) { const i = k.indexOf('/'); removes.push({ col: k.slice(0, i), id: k.slice(i + 1) }); }
  return { puts, removes, next };
}
export const snapshot = S => new Map([...toRecords(S)].map(([k, r]) => [k, JSON.stringify(r.data)]));
