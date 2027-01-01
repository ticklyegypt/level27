// Importing watch and health data from files. Each source is an adapter with one job: turn a file into rows of
// { date, steps, sleep, rhr }. Nothing here talks to a watch, an app or a website: data only comes in from a file
// the person picks, and nothing is saved until they confirm. New adapters (a verified Mi Fitness export, a future
// Health Connect bridge) plug in here without changing the screens. Only the generic spreadsheet format is built now.

const norm = h => h.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const COLS = {
  date: ['date', 'day', 'calendar date'],
  steps: ['steps', 'step count', 'total steps'],
  sleep: ['sleep', 'sleep hours', 'sleep h', 'hours slept', 'total sleep hours'],
  sleepMin: ['sleep minutes', 'sleep min', 'total sleep minutes', 'sleep duration minutes'],
  rhr: ['resting hr', 'resting heart rate', 'rhr', 'resting bpm', 'resting heart rate bpm'],
};
/** Split one CSV line, with quoted cells. */
function cells(line, sep) { const out = []; let cur = '', q = false; for (let i = 0; i < line.length; i++) { const c = line[i]; if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; } else if (c === '"') q = true; else if (c === sep) { out.push(cur); cur = ''; } else cur += c; } out.push(cur); return out.map(x => x.trim()); }
const isoDate = v => { const m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(v || ''); if (!m) return null; const d = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`; return Number.isNaN(Date.parse(d + 'T00:00:00Z')) ? null : d; };
const num = v => { if (v == null || v === '') return null; const n = +String(v).replace(/,/g, ''); return Number.isFinite(n) ? n : NaN; };

/** The generic spreadsheet format: one row a day, a date column (year first) and any of steps, sleep and resting heart rate. */
export function parseCSV(text) {
  const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim());
  if (lines.length < 2) return { ok: false, why: 'The file has no rows.' };
  const sep = (lines[0].match(/;/g) || []).length > (lines[0].match(/,/g) || []).length ? ';' : ',', head = cells(lines[0], sep).map(norm);
  const at = k => head.findIndex(h => COLS[k].includes(h)), idx = Object.fromEntries(Object.keys(COLS).map(k => [k, at(k)]));
  if (idx.date < 0) return { ok: false, why: 'No date column. The first row needs a column called date.' };
  if (idx.steps < 0 && idx.sleep < 0 && idx.sleepMin < 0 && idx.rhr < 0) return { ok: false, why: 'No steps, sleep or resting heart rate column.' };
  const rows = [], skipped = [];
  lines.slice(1).forEach((l, i) => { const c = cells(l, sep), date = isoDate(c[idx.date]);
    if (!date) { skipped.push({ line: i + 2, why: 'The date isn\u2019t year-month-day' }); return; }
    const steps = idx.steps >= 0 ? num(c[idx.steps]) : null, sl = idx.sleep >= 0 ? num(c[idx.sleep]) : idx.sleepMin >= 0 ? (num(c[idx.sleepMin]) == null ? null : num(c[idx.sleepMin]) / 60) : null, rhr = idx.rhr >= 0 ? num(c[idx.rhr]) : null;
    const bad = [Number.isNaN(steps) || (steps != null && !(steps >= 0 && steps <= 100000)) ? 'steps' : '', Number.isNaN(sl) || (sl != null && !(sl >= 0 && sl <= 16)) ? 'sleep' : '', Number.isNaN(rhr) || (rhr != null && !(rhr >= 30 && rhr <= 200)) ? 'resting heart rate' : ''].filter(Boolean);
    if (bad.length) { skipped.push({ line: i + 2, why: `Out of range: ${bad.join(', ')}` }); return; }
    if (steps == null && sl == null && rhr == null) return;
    rows.push({ date, steps: steps == null ? null : Math.round(steps), sleep: sl == null ? null : Math.round(sl * 2) / 2, rhr: rhr == null ? null : Math.round(rhr) }); });
  const seen = new Map(); for (const r of rows) seen.set(r.date, r); // the last row for a day wins
  return { ok: true, rows: [...seen.values()].sort((a, b) => a.date.localeCompare(b.date)), skipped, columns: Object.keys(idx).filter(k => k !== 'date' && idx[k] >= 0) };
}

export const ADAPTERS = [
  { id: 'csv', name: 'Spreadsheet file (CSV)', accept: '.csv,text/csv', parse: parseCSV, verified: true, about: 'One row a day: date (year-month-day), steps, sleep hours or sleep minutes, resting heart rate. Any of the last three can be left out.' },
];
/** Sources that are planned but not built, so the screen can say so honestly. */
export const PENDING = [
  { name: 'Mi Fitness export files', why: 'No real Mi Fitness export has been checked yet, so the app doesn\u2019t read them. Once one is checked, it gets its own adapter here.' },
  { name: 'Health Connect (Android)', why: 'A web app can\u2019t read Health Connect. A small Android companion is written (it shares a spreadsheet file you import here), but it hasn\u2019t been built or tried on your phone yet.' },
  { name: 'Direct watch sync', why: 'There is no official way for a web app to read a Redmi Watch directly. Nothing unofficial is used.' },
];
/** What an import would change, field by field. Only empty fields are filled unless you choose to replace. */
export function planImport(days, rows, { replace = false } = {}) {
  const changes = [];
  for (const r of rows) for (const f of ['steps', 'sleep', 'rhr']) { if (r[f] == null) continue; const cur = days[r.date]?.[f];
    const kind = cur == null || cur === 0 && f === 'steps' ? 'new' : cur === r[f] ? 'same' : replace ? 'replace' : 'keep';
    changes.push({ date: r.date, field: f, from: cur ?? null, to: r[f], kind }); }
  return { changes, apply: changes.filter(c => c.kind === 'new' || c.kind === 'replace') };
}
