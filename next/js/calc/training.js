// Phase 5: the adaptive home training system. Pure functions only (no screen code), so they can be tested in Node.
// Built on: WHO 2020 guidelines (strength work for all major muscle groups on 2 or more days a week), the ACSM 2009
// position stand on progression (novices: 1 to 3 sets, 8 to 12 reps, learn technique first, progress only after the
// target is beaten in two sessions in a row), ACSM 2015 screening and its advice to stop and get medical clearance
// when warning symptoms appear, and studies on sleep loss and effort ratings (reps in reserve). See docs in /next.
import { addDays, diffDays, dow } from '../core/time.js';

/** Exercises. kind: reps, hold (seconds) or mins. side: counted for each side. pose: key of the drawing. */
export const EX = {
  wallpush: { name: 'Wall push-up', kind: 'reps', how: 'Hands on a wall at chest height, a step away. Lower your chest toward the wall, then push back.', cues: ['Body in one straight line', 'Elbows about 45 degrees from your sides'] },
  inclinepush: { name: 'Incline push-up', kind: 'reps', how: 'Hands on a sturdy table or bed edge. Lower your chest to the edge, then push up.', cues: ['Squeeze your belly and glutes', 'Full range: chest close to the edge'] },
  kneepush: { name: 'Knee push-up', kind: 'reps', how: 'On your knees, hands under shoulders. Lower your chest to a fist above the floor, then push up.', cues: ['Straight line from knees to head', 'Slow on the way down'] },
  pushup: { name: 'Push-up', kind: 'reps', how: 'Hands under shoulders, body straight from heels to head. Lower to a fist above the floor, then push up.', cues: ['Hips don\u2019t sag or lift', 'Breathe out as you push'] },
  declinepush: { name: 'Feet-up push-up', kind: 'reps', how: 'Feet on a low, steady step or chair, hands on the floor. Lower with control, then push up.', cues: ['Keep your belly tight', 'Stop if your lower back arches'] },
  pike: { name: 'Pike push-up', kind: 'reps', how: 'Hips high like an upside-down V. Bend your elbows to bring your head toward the floor, then press up.', cues: ['Head goes just in front of your hands', 'Small range first'] },
  rowbent: { name: 'Table row, knees bent', kind: 'reps', how: 'Lie under a sturdy table, grip the edge, knees bent, feet flat. Pull your chest up to the table.', cues: ['Test the table first: it must not tip', 'Squeeze your shoulder blades together'] },
  row: { name: 'Table row', kind: 'reps', how: 'As above, with your legs straight and heels on the floor. Pull your chest to the table.', cues: ['Body straight like a plank', 'Lower slowly'] },
  rowfeet: { name: 'Feet-up table row', kind: 'reps', how: 'Legs straight, heels on a chair. Pull your chest to the table.', cues: ['Only when the table row feels easy', 'Lower slowly'] },
  hang: { name: 'Dead hang', kind: 'hold', how: 'Hold the pull-up bar with straight arms, feet off the floor or lightly touching a box.', cues: ['Shoulders slightly pulled down', 'Step down before your grip gives out'] },
  scap: { name: 'Scapular pull', kind: 'reps', how: 'Hang with straight arms. Pull your shoulders down and back so your body rises a little, then relax.', cues: ['Arms stay straight', 'Small, slow movement'] },
  negative: { name: 'Slow lowering pull-up', kind: 'reps', how: 'Step up so your chin is over the bar. Lower yourself slowly, taking 3 to 5 seconds, then step up again.', cues: ['Use a steady box or chair to get up', 'Control the whole way down'] },
  chinup: { name: 'Chin-up', kind: 'reps', how: 'Palms facing you. From a hang, pull until your chin is over the bar, then lower with control.', cues: ['No swinging', 'Full hang at the bottom'] },
  pullup: { name: 'Pull-up', kind: 'reps', how: 'Palms facing away. From a hang, pull until your chin is over the bar, then lower with control.', cues: ['No swinging', 'Full hang at the bottom'] },
  kneeraise: { name: 'Hanging knee raise', kind: 'reps', how: 'Hang from the bar and lift your knees to hip height, then lower slowly.', cues: ['No swinging', 'Breathe out as you lift'] },
  chairsquat: { name: 'Sit to stand', kind: 'reps', how: 'Sit on the front of a chair, feet flat. Stand up without using your hands, then sit down slowly.', cues: ['Knees follow your toes', 'Chest up'] },
  squat: { name: 'Squat', kind: 'reps', how: 'Feet shoulder width. Sit back and down until your thighs are about level, then stand.', cues: ['Heels stay down', 'Knees follow your toes'] },
  revlunge: { name: 'Reverse lunge', kind: 'reps', side: true, how: 'Step one foot back and lower the back knee toward the floor. Push through the front heel to stand.', cues: ['Hold a wall if you wobble', 'Front knee over the ankle'] },
  splitsquat: { name: 'Split squat', kind: 'reps', side: true, how: 'Stand in a long stride. Lower the back knee toward the floor and rise, without moving your feet.', cues: ['Upright body', 'Slow and steady'] },
  bridge: { name: 'Glute bridge', kind: 'reps', how: 'Lie on your back, knees bent. Push through your heels to lift your hips, squeeze, then lower.', cues: ['Ribs down', 'Pause for a second at the top'] },
  singlebridge: { name: 'Single-leg bridge', kind: 'reps', side: true, how: 'As a glute bridge, with one leg held straight in the air.', cues: ['Hips stay level', 'Switch legs each set'] },
  deadbug: { name: 'Dead bug', kind: 'reps', side: true, how: 'On your back, arms up, knees over hips. Lower the opposite arm and leg slowly, then switch.', cues: ['Lower back stays on the floor', 'Move slowly'] },
  kneeplank: { name: 'Knee plank', kind: 'hold', how: 'On forearms and knees, body in a straight line from knees to head. Hold and breathe.', cues: ['Elbows under shoulders', 'Breathe normally'] },
  plank: { name: 'Plank', kind: 'hold', how: 'On forearms and toes, body in one straight line. Hold and breathe.', cues: ['Squeeze glutes and belly', 'Stop before your hips sag'] },
  hollow: { name: 'Hollow hold', kind: 'hold', how: 'On your back, lift shoulders and legs, lower back pressed to the floor. Hold.', cues: ['Bend your knees to make it easier', 'Stop if your back lifts'] },
  kneeside: { name: 'Knee side plank', kind: 'hold', side: true, how: 'On one forearm and the side of your knees, hips lifted. Hold, then switch sides.', cues: ['Hips forward', 'Elbow under the shoulder'] },
  sideplank: { name: 'Side plank', kind: 'hold', side: true, how: 'On one forearm and the side of your feet, body straight. Hold, then switch sides.', cues: ['Hips up and forward', 'Breathe'] },
  walk: { name: 'Easy walk', kind: 'mins', how: 'Walk at a pace where you can still talk in full sentences.', cues: ['Easy pace', 'Comfortable shoes'] },
  briskwalk: { name: 'Brisk walk', kind: 'mins', how: 'Walk a little faster than easy: you can still talk, but not sing.', cues: ['Warm up with 3 easy minutes', 'Slow down if you get out of breath'] },
  mobility: { name: 'Mobility routine', kind: 'mins', how: 'Arm circles, hip circles, cat and cow, a hip flexor stretch and a chest stretch, slowly.', cues: ['No bouncing', 'Gentle stretch, never pain'] },
};
/** Each slot is a ladder of versions, easiest first. The program only ever suggests a step; you make it. */
export const SLOTS = {
  push: { name: 'Push', ladder: ['wallpush', 'inclinepush', 'kneepush', 'pushup', 'declinepush'] },
  row: { name: 'Row', ladder: ['rowbent', 'row', 'rowfeet'] },
  bar: { name: 'Pull-up bar', ladder: ['hang', 'scap', 'negative', 'chinup', 'pullup'] },
  squat: { name: 'Legs', ladder: ['chairsquat', 'squat', 'revlunge', 'splitsquat'] },
  hinge: { name: 'Hips', ladder: ['bridge', 'singlebridge'] },
  core: { name: 'Core', ladder: ['deadbug', 'kneeplank', 'plank', 'hollow'] },
  side: { name: 'Side core', ladder: ['kneeside', 'sideplank'] },
  shoulder: { name: 'Shoulders', ladder: ['inclinepush', 'pike'] },
  hangcore: { name: 'Hanging core', ladder: ['deadbug', 'kneeraise'] },
  walk: { name: 'Walk', ladder: ['walk', 'briskwalk'] }, mobility: { name: 'Mobility', ladder: ['mobility'] },
};
export const START_LEVELS = { push: 1, row: 0, bar: 0, squat: 1, hinge: 0, core: 0, side: 0, shoulder: 0, hangcore: 0, walk: 0, mobility: 0 };

/** The six stages. Each lasts as long as it takes: you move on when the checks are met, never by date. */
export const STAGES = [
  { key: 'foundation', name: 'Foundation', aim: 'Learn each movement on an easy version and get used to training twice a week.', sets: 2, reps: [6, 10], hold: [15, 20], rest: 90, rir: '3 or 4', perWeek: 2, minDone: 6, about: 'about 4 weeks' },
  { key: 'consistency', name: 'Consistency', aim: 'Train three times a week for three weeks in a row, with the same movements.', sets: 2, reps: [8, 12], hold: [20, 30], rest: 90, rir: '3', perWeek: 3, minDone: 9, weeks: 3, about: 'about 4 weeks' },
  { key: 'endurance', name: 'Endurance', aim: 'More reps and longer holds with shorter rest.', sets: 3, reps: [12, 15], hold: [30, 45], rest: 60, rir: '2 or 3', perWeek: 3, minDone: 9, topTwice: true, about: 'about 4 weeks' },
  { key: 'strength', name: 'Strength', aim: 'Harder versions for fewer reps, with longer rest. Pull-up bar work grows here.', sets: 3, reps: [6, 10], hold: [20, 30], rest: 120, rir: '1 to 3', perWeek: 3, minDone: 9, topTwice: true, about: 'about 5 weeks' },
  { key: 'technique', name: 'Movement technique', aim: 'Slow lowering, pauses and full range on every movement.', sets: 2, reps: [6, 10], hold: [20, 30], rest: 90, rir: '3', tempo: '3 seconds down, 1 second up', perWeek: 3, minDone: 6, about: 'about 4 weeks' },
  { key: 'review', name: 'Performance review', aim: 'Repeat the first tests, compare with where you started, then choose what comes next.', sets: 2, reps: [8, 12], hold: [20, 30], rest: 90, rir: '3', perWeek: 2, minDone: 2, about: 'about 2 weeks' },
];
/** Sessions. A and B work the whole body (strength), C is light. T is the test in the review stage. */
export const SESSIONS = {
  A: { name: 'Session A', focus: 'Push, legs, row, core', strength: true, slots: s => ['push', 'squat', 'row', 'core', ...(s >= 3 ? ['shoulder'] : [])] },
  B: { name: 'Session B', focus: 'Pull-up bar, hips, push, side core', strength: true, slots: s => ['bar', 'hinge', 'push', 'side', ...(s >= 3 ? ['hangcore'] : [])] },
  C: { name: 'Easy day', focus: 'Walk and mobility', strength: false, slots: () => ['walk', 'mobility'] },
  T: { name: 'Test session', focus: 'Best set on push, bar hold, plank and legs', strength: true, test: true, slots: () => ['push', 'bar', 'core', 'squat'] },
};
export const SEQUENCE = s => s === 0 ? ['A', 'B'] : s === 5 ? ['T', 'A', 'B'] : ['A', 'B', 'C'];

/** Training settings with defaults. Program stays off until medical clearance is recorded. */
export function training(S) {
  const t = S.training || {};
  return { cleared: null, paused: null, stage: 0, stageFrom: null, seq: 0, levels: { ...START_LEVELS }, days: S.settings?.trainDays || [2, 3, 4, 5], avoidLong: true, sound: false, vibrate: false, moved: null, baseline: null, off: [], postponed: [], schedLog: [], ...t, levels: { ...START_LEVELS, ...(t.levels || {}) } };
}
export const programOn = S => { const t = training(S); return !!t.cleared && !t.paused; };

/** Planned work for one slot in a stage: sets and target range. Light version: one set fewer. */
export function planSlot(slot, stage, level, o = {}) {
  const st = STAGES[stage], lad = SLOTS[slot].ladder, id = lad[Math.min(level ?? 0, lad.length - 1)], ex = EX[id];
  if (ex.kind === 'mins') return { slot, id, kind: 'mins', sets: 1, lo: slot === 'walk' ? (stage === 0 ? 15 : 20) : 8, hi: slot === 'walk' ? (stage === 0 ? 20 : 30) : 10, rest: 0 };
  const sets = o.test ? 1 : Math.max(1, st.sets - (o.light ? 1 : 0)), [lo, hi] = ex.kind === 'hold' ? st.hold : st.reps;
  return { slot, id, kind: ex.kind, side: !!ex.side, sets, lo: o.test ? 1 : lo, hi: o.test ? 99 : hi, rest: o.test ? 180 : st.rest };
}
export function planSession(S, key, o = {}) {
  const t = training(S), s = SESSIONS[key];
  return { key, name: s.name, focus: s.focus, strength: s.strength, stage: t.stage, light: !!o.light, ex: s.slots(t.stage).map(slot => { const p = planSlot(slot, t.stage, t.levels[slot], { light: o.light, test: s.test }); return { ...p, planned: p.sets, sets: [], status: '' }; }) };
}

// --- Sessions and the plan ahead ---
export const sessionList = S => Object.entries(S.sessions || {}).map(([id, x]) => ({ id, ...x })).sort((a, b) => (a.date + (a.startedAt || 0)).localeCompare(b.date + (b.startedAt || 0)));
const counted = x => x.key !== 'log' && (x.status === 'done' || x.status === 'partial') && setsDone(x) > 0;
export const setsDone = x => (x.ex || []).reduce((a, e) => a + (e.status === 'skipped' ? 0 : (e.sets || []).length), 0);
export const setsPlanned = x => (x.ex || []).reduce((a, e) => a + (e.planned ?? 0), 0);
export const doneSessions = S => sessionList(S).filter(counted);
export const running = S => sessionList(S).find(x => x.status === 'running' || x.status === 'paused') || null;
/** The last day a strength session was done, and any session. */
export const isStrength = x => x.strength ?? !!SESSIONS[x.key]?.strength;
export function lastDone(S) { const d = doneSessions(S); return { any: d.at(-1)?.date || null, strength: d.filter(isStrength).at(-1)?.date || null }; }
/** Days a session can go on. Strength needs 2 days after the last strength session (about 48 hours), any session 1 day. */
export function fits(S, key, date, { T, long = () => false, ignoreDay = false, strength } = {}) {
  const t = training(S), s = SESSIONS[key] || { strength: strength ?? true }, L = lastDone(S);
  if (T && date < T) return { ok: false, why: 'That day has passed.' };
  if (t.off.includes(date)) return { ok: false, why: 'You marked this day as unavailable.' };
  if (doneSessions(S).some(x => x.date === date)) return { ok: false, why: 'You already trained that day. One session a day at most.' };
  if (s.strength && L.strength && diffDays(L.strength, date) < 2) return { ok: false, why: `Your last strength session was ${diffDays(L.strength, date) === 0 ? 'that day' : 'the day before'}. Leave a day in between to recover.` };
  if (L.any && diffDays(L.any, date) < 1) return { ok: false, why: 'You already trained that day.' };
  if (!ignoreDay && !t.days.includes(dow(date))) return { ok: false, why: 'Not one of your training days.', soft: true };
  if (!ignoreDay && t.avoidLong && long(date)) return { ok: false, why: 'A long day. You can still move it here.', soft: true };
  return { ok: true };
}
/** The next sessions in order, laid on the days ahead. A missed session stays next: nothing is ever doubled. */
export function upcoming(S, T, n = 4, long = () => false) {
  const t = training(S), seq = SEQUENCE(t.stage), out = []; let k = t.seq, day = T;
  const doneToday = doneSessions(S).some(x => x.date === T);
  if (doneToday) day = addDays(T, 1);
  const shadow = { ...S, sessions: { ...(S.sessions || {}) } };
  for (let guard = 0; out.length < n && guard < 60; guard++, day = addDays(day, 1)) {
    const key = seq[k % seq.length], mv = t.moved && out.length === 0 && t.moved.key === key && t.moved.date >= T ? t.moved.date : null;
    if (mv && day < mv) continue;
    const f = fits(shadow, key, day, { T, long, ignoreDay: !!mv && day === mv });
    if (!f.ok) continue;
    out.push({ key, date: day, long: long(day) });
    shadow.sessions['plan' + out.length] = { key, date: day, status: 'done', ex: [{ sets: [1] }] };
    k++;
  }
  return out;
}

// --- Readiness before a session ---
export const SYMPTOMS = ['Chest pain, pressure or tightness', 'Pain in the neck, jaw or arm', 'Dizziness, or feeling you might faint', 'Shortness of breath that is unusual for you', 'A racing, pounding or uneven heartbeat', 'Unusual tiredness', 'Swollen ankles'];
/** A score from last night's sleep, energy, soreness and how demanding the day is. Advice: full, light, rest or stop. */
export function readiness({ sleep = null, energy = 'ok', sore = 'none', demanding = false, symptoms = [] } = {}) {
  if (symptoms.length) return { advice: 'stop', score: null, why: ['You noted a warning sign'] };
  let p = 0; const why = [];
  if (sleep != null && sleep < 5) { p += 2; why.push(`${sleep} h of sleep`); } else if (sleep != null && sleep < 6) { p += 1; why.push(`${sleep} h of sleep`); }
  if (energy === 'tired') { p += 1; why.push('Tired'); } if (energy === 'very') { p += 2; why.push('Very tired'); }
  if (sore === 'some') { p += 0.5; why.push('A bit sore'); } if (sore === 'alot') { p += 2; why.push('Very sore'); }
  if (demanding) { p += 1; why.push('A demanding day'); }
  return { advice: p >= 3 ? 'rest' : p >= 1.5 ? 'light' : 'full', score: p, why };
}

// --- Progress: harder or easier versions, and moving to the next stage ---
const slotLog = (S, slot) => doneSessions(S).filter(x => x.stage != null).map(x => ({ x, e: (x.ex || []).find(e => e.slot === slot && e.status !== 'skipped') })).filter(y => y.e);
const topHit = e => e.kind !== 'mins' && (e.sets || []).length >= (e.planned || 1) && e.sets.every(v => (v.v ?? 0) >= e.hi);
/** ACSM 2009: step up once you beat the target in two sessions in a row, with good technique and no pain. */
export function slotAdvice(S, slot) {
  const t = training(S), lad = SLOTS[slot].ladder, lvl = t.levels[slot] ?? 0, last = slotLog(S, slot).slice(-2);
  if (!last.length) return null;
  const pain = last.some(y => y.x.feel?.pain), poor = last.at(-1).e.tech === 'poor', low = last.length === 2 && last.every(y => (y.e.sets || []).some(v => (v.v ?? 0) < y.e.lo));
  if ((pain || poor || low) && lvl > 0) return { dir: -1, to: lad[lvl - 1], why: pain ? 'You noted pain' : poor ? 'Technique felt poor last time' : 'Below the target twice' };
  if (last.length === 2 && last.every(y => topHit(y.e) && y.e.id === lad[lvl] && y.e.tech !== 'poor' && (y.x.feel?.effort ?? 0) <= 8) && !pain && lvl < lad.length - 1) return { dir: 1, to: lad[lvl + 1], why: 'Top of the range in your last two sessions, with good technique' };
  return null;
}
/** The checks for moving on from the current stage. Nothing moves until you press the button. */
export function stageChecks(S, T) {
  const t = training(S), st = STAGES[t.stage], inStage = doneSessions(S).filter(x => x.stage === t.stage && isStrength(x)), checks = [];
  checks.push({ k: 'sessions', label: `${st.minDone} strength sessions in this stage`, ok: inStage.length >= st.minDone, have: `${inStage.length} of ${st.minDone}` });
  if (st.weeks) { const wk = [0, 1, 2].map(i => inStage.filter(x => diffDays(x.date, T) >= i * 7 && diffDays(x.date, T) < i * 7 + 7).length); checks.push({ k: 'weeks', label: `At least 2 sessions in each of the last ${st.weeks} weeks`, ok: wk.every(n => n >= 2), have: wk.reverse().join(', ') }); }
  const mains = ['push', 'squat', 'row', 'bar', 'core'].filter(s => inStage.some(x => x.ex?.some(e => e.slot === s)));
  const techOk = mains.filter(s => { const l = slotLog(S, s).filter(y => y.x.stage === t.stage).at(-1); return l?.e.tech === 'good'; });
  checks.push({ k: 'tech', label: 'Technique rated good on each main movement', ok: mains.length > 0 && techOk.length === mains.length, have: `${techOk.length} of ${mains.length || 5}` });
  const recent = doneSessions(S).filter(x => isStrength(x) && diffDays(x.date, T) <= 14), pain = recent.some(x => x.feel?.pain), sore = recent.slice(-3).filter(x => x.recovery === 'very').length;
  checks.push({ k: 'recovery', label: 'No pain in the last two weeks, recovering well', ok: !pain && sore < 2, have: pain ? 'Pain noted' : sore >= 2 ? 'Very sore after recent sessions' : 'Yes' });
  if (st.topTwice) { const top = mains.filter(s => slotLog(S, s).filter(y => y.x.stage === t.stage).slice(-2).filter(y => topHit(y.e)).length === 2); checks.push({ k: 'top', label: 'Top of the range twice on each main movement', ok: mains.length > 0 && top.length === mains.length, have: `${top.length} of ${mains.length || 5}` }); }
  return { stage: st, checks, ready: checks.every(c => c.ok), next: STAGES[t.stage + 1] || null };
}

// --- History and progress (for the charts) ---
/** Best set per session for one slot: reps or seconds, with the version done. V1 push-ups count as the push slot. */
export function slotSeries(S, slot) {
  const out = doneSessions(S).flatMap(x => { const e = (x.ex || []).find(e => e.slot === slot && e.status !== 'skipped' && (e.sets || []).length); return e ? [{ date: x.date, v: Math.max(...e.sets.map(s => s.v || 0)), id: e.id, kind: e.kind }] : []; });
  if (slot === 'push') Object.values(S.days || {}).filter(d => d.workout?.push != null).forEach(d => out.push({ date: d.date, v: d.workout.push, id: 'pushup', kind: 'reps', v1: true }));
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
export const duration = x => x.endedAt && x.startedAt ? Math.max(0, Math.round((x.endedAt - x.startedAt - (x.pausedMs || 0)) / 60000)) : null;
/** Days trained, from V2 sessions and V1 workouts. */
export const trainedOn = (S, date) => !!S.days?.[date]?.workout?.done || doneSessions(S).some(x => x.date === date);
export const exStatus = e => e.status === 'skipped' ? 'skipped' : (e.sets || []).length === 0 ? '' : (e.sets || []).length >= (e.planned || 1) ? (e.subFor ? 'substituted' : 'completed') : 'partial';

// --- Phase 5 refinements ---
/** Library details for every exercise: muscles, equipment, common mistakes and safety limits. */
const BAR = 'Check the bar is fixed firmly before each session. Step down, don\u2019t drop.';
export const INFO = {
  wallpush: ['Chest, shoulders, triceps', 'A wall', ['Hips sagging', 'Elbows flared straight out'], 'Stand on a floor that isn\u2019t slippery.'],
  inclinepush: ['Chest, shoulders, triceps', 'A sturdy table, counter or bed edge', ['Only going halfway down', 'Head pushing forward'], 'Check the surface can\u2019t slide or tip.'],
  kneepush: ['Chest, shoulders, triceps, core', 'A mat', ['Bending at the hips', 'Hands too far forward'], 'Pad your knees.'],
  pushup: ['Chest, shoulders, triceps, core', 'None', ['Hips sagging or lifting', 'Half reps'], 'Stop if your wrists or shoulders hurt.'],
  declinepush: ['Upper chest, shoulders, triceps, core', 'A low step or chair', ['Lower back arching', 'Feet too high too soon'], 'Use a step that can\u2019t move.'],
  pike: ['Shoulders, triceps', 'None', ['Elbows flaring out', 'Dropping fast toward your head'], 'Keep the range small at first. Skip it if your shoulders hurt.'],
  rowbent: ['Upper back, biceps, back of the shoulders', 'A sturdy table', ['Pulling with your neck', 'Hips dropping'], 'Test the table first: it must not tip or slide.'],
  row: ['Upper back, biceps, back of the shoulders, core', 'A sturdy table', ['Hips dropping', 'Jerking up'], 'Test the table first: it must not tip or slide.'],
  rowfeet: ['Upper back, biceps, core', 'A sturdy table and a chair', ['Hips dropping', 'Rushing the lowering'], 'Test the table and chair first.'],
  hang: ['Grip, shoulders, upper back', 'Pull-up bar', ['Shrugging up to the ears', 'Letting go suddenly'], BAR],
  scap: ['Lower trapezius, lats, grip', 'Pull-up bar', ['Bending the arms', 'Swinging'], BAR],
  negative: ['Lats, biceps, grip', 'Pull-up bar and a steady box or chair', ['Dropping fast instead of lowering', 'Jumping up to the top'], BAR + ' Stop if your elbows or shoulders hurt.'],
  chinup: ['Lats, biceps, grip', 'Pull-up bar', ['Swinging', 'Half reps'], BAR],
  pullup: ['Lats, upper back, grip', 'Pull-up bar', ['Swinging', 'Half reps'], BAR],
  kneeraise: ['Lower belly, hip flexors, grip', 'Pull-up bar', ['Swinging', 'Arching the back'], BAR],
  chairsquat: ['Thighs, glutes', 'A steady chair', ['Pushing up with your hands', 'Knees falling inward'], 'Use a chair that can\u2019t roll.'],
  squat: ['Thighs, glutes', 'None', ['Heels lifting', 'Knees falling inward'], 'Go only as low as feels comfortable.'],
  revlunge: ['Thighs, glutes, balance', 'None, or a wall for balance', ['Front knee falling inward', 'Leaning far forward'], 'Hold a wall if your balance is unsure.'],
  splitsquat: ['Thighs, glutes', 'None', ['Front heel lifting', 'Back knee dropping hard'], 'Lower gently.'],
  bridge: ['Glutes, back of the thighs', 'A mat', ['Arching the lower back', 'Pushing through the toes'], 'Stop if your back hurts.'],
  singlebridge: ['Glutes, back of the thighs', 'A mat', ['One hip dropping', 'Rushing'], 'Stop if your back hurts.'],
  deadbug: ['Deep core', 'A mat', ['Lower back lifting off the floor', 'Moving fast'], 'Keep breathing normally.'],
  kneeplank: ['Core, shoulders', 'A mat', ['Hips too high', 'Holding your breath'], 'Stop before your shape breaks.'],
  plank: ['Core, shoulders', 'A mat', ['Hips sagging', 'Holding your breath'], 'Stop before your hips sag.'],
  hollow: ['Core', 'A mat', ['Lower back lifting', 'Straining the neck'], 'Bend your knees to make it easier.'],
  kneeside: ['Side core, hips', 'A mat', ['Hips dropping', 'Rolling forward'], 'Stop if your shoulder hurts.'],
  sideplank: ['Side core, hips, shoulders', 'A mat', ['Hips dropping', 'Rolling forward'], 'Stop if your shoulder hurts.'],
  walk: ['Heart and lungs, legs', 'Comfortable shoes', ['Starting too fast'], 'Stop and rest if you feel unwell.'],
  briskwalk: ['Heart and lungs, legs', 'Comfortable shoes', ['A pace so fast you can\u2019t talk'], 'You should still be able to talk in sentences.'],
  mobility: ['Hips, shoulders and spine', 'A mat', ['Bouncing into a stretch', 'Stretching into pain'], 'Gentle only: a stretch, never pain.'],
};
export const info = id => { const [muscles, equip, mistakes, safety] = INFO[id] || ['', '', [], '']; return { muscles, equip, mistakes, safety }; };
/** Where an exercise sits: its movement, the easier and the harder version. */
export function ladderOf(id) { const k = Object.keys(SLOTS).find(s => SLOTS[s].ladder.includes(id) && !['shoulder', 'hangcore'].includes(s)) || Object.keys(SLOTS).find(s => SLOTS[s].ladder.includes(id)); const lad = SLOTS[k].ladder, i = lad.indexOf(id); return { slot: k, step: i + 1, of: lad.length, easier: lad[i - 1] || null, harder: lad[i + 1] || null }; }
/** Search the library by name, movement, muscle or equipment. */
export function searchEx(q) { const w = q.trim().toLowerCase(); return Object.keys(EX).filter(id => !w || [EX[id].name, SLOTS[ladderOf(id).slot].name, ...Object.values(info(id)).flat()].join(' ').toLowerCase().includes(w)); }

/** The last time you did this exercise (or, failing that, this movement): the date and each set. */
export function lastPerf(S, id, slot, before = '9999') {
  const rows = doneSessions(S).filter(x => x.date < before || x.status !== 'running').reverse();
  for (const want of [e => e.id === id, e => e.slot === slot]) for (const x of rows) { const e = (x.ex || []).find(y => want(y) && y.status !== 'skipped' && (y.sets || []).length); if (e) return { date: x.date, id: e.id, kind: e.kind, sets: e.sets.map(v => v.v) }; }
  return null;
}
/** Best single set for each exercise you have done, with the day. V1 push-ups count as push-ups. */
export function personalBests(S) {
  const best = {};
  for (const x of doneSessions(S)) for (const e of x.ex || []) { if (e.status === 'skipped' || e.kind === 'mins') continue; for (const v of e.sets || []) if (!best[e.id] || v.v > best[e.id].v) best[e.id] = { id: e.id, v: v.v, kind: e.kind, date: x.date }; }
  for (const d of Object.values(S.days || {})) if (d.workout?.push != null && (!best.pushup || d.workout.push > best.pushup.v)) best.pushup = { id: 'pushup', v: d.workout.push, kind: 'reps', date: d.date, v1: true };
  return Object.values(best).sort((a, b) => EX[a.id].name.localeCompare(EX[b.id].name));
}
/** Strength sessions, easy days and logged activities per week (Saturday to Friday), the last n weeks. */
export function weekCounts(S, T, n = 8) {
  const start = addDays(T, -((dow(T) + 1) % 7)), weeks = Array.from({ length: n }, (_, i) => addDays(start, -7 * (n - 1 - i)));
  return weeks.map(from => { const to = addDays(from, 6), inW = doneSessions(S).filter(x => x.date >= from && x.date <= to);
    return { from, strength: inW.filter(isStrength).length, easy: inW.filter(x => x.key === 'C').length, logged: sessionList(S).filter(x => x.key === 'log' && x.date >= from && x.date <= to).length,
      v1: Object.values(S.days || {}).filter(d => d.workout?.done && d.date >= from && d.date <= to).length }; });
}
/** Walking, mobility and logged activity, kept apart from strength progression. */
export function movementSummary(S, T, days = 28) {
  const from = addDays(T, -(days - 1)), mins = { walk: 0, mobility: 0, log: 0 };
  for (const x of sessionList(S).filter(x => x.date >= from && x.date <= T)) {
    if (x.key === 'log') { mins.log += x.mins || 0; continue; }
    if (!counted(x)) continue;
    for (const e of x.ex || []) if (e.kind === 'mins' && e.status !== 'skipped') mins[e.slot === 'mobility' ? 'mobility' : 'walk'] += (e.sets || []).reduce((a, v) => a + (v.v || 0), 0);
  }
  return { days, ...mins, easyDays: doneSessions(S).filter(x => x.key === 'C' && x.date >= from).length };
}
/** A month of training in numbers, for the monthly report. No targets, no scores. */
export function monthReport(S, mk) {
  const inM = x => x.date.slice(0, 7) === mk, all = sessionList(S).filter(inM), done = doneSessions(S).filter(inM), strength = done.filter(isStrength);
  const mins = done.map(duration).filter(v => v != null), pbs = personalBests(S).filter(p => p.date.slice(0, 7) === mk);
  return { mk, sessions: done.length, strength: strength.length, easy: done.filter(x => x.key === 'C').length, partial: done.filter(x => x.status === 'partial').length, stopped: all.filter(x => x.status === 'stopped').length, logged: all.filter(x => x.key === 'log').length,
    setsDone: strength.reduce((a, x) => a + setsDone(x), 0), setsPlanned: strength.reduce((a, x) => a + setsPlanned(x), 0), minutes: mins.reduce((a, v) => a + v, 0), pbs,
    effort: strength.map(x => x.feel?.effort).filter(Boolean), pain: strength.filter(x => x.feel?.pain).length, sore: strength.filter(x => x.recovery === 'very').length,
    v1: Object.values(S.days || {}).filter(d => d.date?.slice(0, 7) === mk && d.workout?.done).length };
}

// --- Custom templates: your own mix of the program's movements, inside its limits ---
export const TEMPLATE_SLOTS = ['push', 'row', 'bar', 'squat', 'hinge', 'core', 'side', 'shoulder', 'hangcore', 'walk', 'mobility'];
/** Checks a template against the program: only program movements, at most stage sets + 1 (and 4), 1 to 8 movements. */
export function checkTemplate(tpl) {
  if (!tpl?.name?.trim()) return 'Give the template a name.';
  if (!Array.isArray(tpl.slots) || !tpl.slots.length) return 'Pick at least one movement.';
  if (tpl.slots.length > 8) return 'Eight movements at most.';
  if (tpl.slots.some(x => !TEMPLATE_SLOTS.includes(x.slot))) return 'Only the program\u2019s movements can go in a template.';
  return '';
}
/** A template becomes a session on the version you're on now, with the stage's reps and rest. Never a harder version. */
export function planTemplate(S, tpl, o = {}) {
  const t = training(S), st = STAGES[t.stage], cap = Math.min(4, st.sets + 1);
  const ex = tpl.slots.map(({ slot, sets }) => { const p = planSlot(slot, t.stage, t.levels[slot], { light: o.light }); const n = p.kind === 'mins' ? 1 : Math.max(1, Math.min(cap, (sets || p.sets) - (o.light ? 1 : 0))); return { ...p, sets: [], planned: n, status: '' }; });
  return { key: 'X', tpl: tpl.id || null, name: tpl.name.trim(), focus: tpl.slots.map(x => SLOTS[x.slot].name).join(', '), strength: tpl.slots.some(x => !['walk', 'mobility'].includes(x.slot)), stage: t.stage, light: !!o.light, ex };
}

// --- Calendar ---
/** What a day looks like in the training calendar: done, partly done, stopped early, planned, easy day, moved away, unavailable. */
export function dayMarks(S, date, up = []) {
  const t = training(S), out = [];
  for (const x of sessionList(S).filter(x => x.date === date)) {
    if (x.key === 'log') out.push({ kind: 'activity', label: x.name });
    else if (x.status === 'running' || x.status === 'paused') out.push({ kind: 'running', label: x.name });
    else out.push({ kind: x.status === 'done' ? (x.key === 'C' ? 'recovery' : 'completed') : x.status === 'partial' ? 'partial' : 'stopped', label: x.name, id: x.id });
  }
  for (const u of up.filter(u => u.date === date)) out.push({ kind: u.key === 'C' ? 'recovery-plan' : 'scheduled', label: SESSIONS[u.key].name, key: u.key });
  for (const p of (t.postponed || []).filter(p => p.from === date && p.to !== date)) out.push({ kind: 'postponed', label: `${SESSIONS[p.key]?.name || 'Session'} moved to ${p.to.slice(5)}` });
  if (t.off.includes(date)) out.push({ kind: 'unavailable', label: 'Unavailable' });
  return out;
}
/** A change to the schedule, kept so it can be undone (the last 10). */
export function withSchedule(t, patch, note) {
  const before = { moved: t.moved || null, off: [...(t.off || [])], postponed: [...(t.postponed || [])] };
  return { ...t, ...patch, schedLog: [...(t.schedLog || []), { at: Date.now(), note, before }].slice(-10) };
}
export function undoSchedule(t) { const last = (t.schedLog || []).at(-1); if (!last) return t; return { ...t, ...last.before, schedLog: t.schedLog.slice(0, -1) }; }
/** What the next sessions would be if the next one moved to this day. Nothing changes until you confirm. */
export function previewMove(S, T, date, long = () => false, n = 4) {
  const nx = upcoming(S, T, 1, long)[0]; if (!nx) return null;
  const t = training(S), S2 = { ...S, training: { ...t, moved: { key: nx.key, date } } };
  return { from: nx, after: upcoming(S2, T, n, long) };
}

// --- XP for consistency and safe choices ---
/** Resting when the check says to, or stopping because you feel unwell, earns the same small thanks once a day. */
export const SAFE_XP = 10;
/** A steady week (two strength sessions, Saturday to Friday) earns a small bonus once a week. More sessions earn no more. */
export const STEADY_XP = 20;
/** The steady-week bonus for a session that was just saved: 20 once a week, from the second strength session on. */
export function steadyBonus(st, x) {
  if (!x.xp || !isStrength(x)) return 0; const T = x.date, from = addDays(T, -((dow(T) + 1) % 7)), t = training(st);
  const n = Object.values(st.sessions || {}).filter(y => y !== x && isStrength(y) && ['done', 'partial'].includes(y.status) && y.date >= from && y.date <= T).length + 1;
  if (n < 2 || (t.steady || []).includes(from)) return 0; st.training = { ...t, steady: [...(t.steady || []), from].slice(-60) }; return STEADY_XP;
}

// --- Export ---
const csvCell = v => { const x = v == null ? '' : String(v); return /[",\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x; };
/** Every workout and logged activity as rows: one row per set. Nothing is left out or rounded. */
export function historyCSV(S) {
  const rows = [['date', 'session', 'status', 'mode', 'stage', 'exercise', 'version', 'planned_sets', 'set', 'value', 'unit', 'exercise_status', 'easier_option_for', 'technique', 'effort', 'pain', 'minutes', 'recovery_next_day', 'note']];
  for (const x of sessionList(S)) {
    const base = [x.date, x.name, x.status, x.mode || '', x.key === 'log' ? '' : STAGES[x.stage ?? 0]?.name || ''];
    const tail = [x.feel?.effort ?? '', x.feel?.pain == null ? '' : x.feel.pain ? 'yes' : 'no', x.key === 'log' ? x.mins : duration(x) ?? '', x.recovery || '', x.feel?.note || ''];
    if (x.key === 'log' || !(x.ex || []).length) { rows.push([...base, '', '', '', '', '', '', '', '', '', ...tail]); continue; }
    for (const e of x.ex) { const u = e.kind === 'hold' ? 'seconds' : e.kind === 'mins' ? 'minutes' : 'reps', sets = (e.sets || []).length ? e.sets : [null];
      sets.forEach((v, j) => rows.push([...base, SLOTS[e.slot]?.name || e.slot, EX[e.id]?.name || e.id, e.planned ?? '', v ? j + 1 : '', v ? v.v : '', u, exStatus(e) || 'not done', e.subFor ? EX[e.subFor]?.name : '', e.tech || '', ...tail])); }
  }
  for (const d of Object.values(S.days || {}).filter(d => d.workout?.done).sort((a, b) => a.date.localeCompare(b.date))) rows.push([d.date, d.workout.type || 'Workout', 'done', 'first version', '', 'Push', 'Push-up', '', d.workout.push != null ? 1 : '', d.workout.push ?? '', 'reps', '', '', '', '', '', '', '', '']);
  return rows.map(r => r.map(csvCell).join(',')).join('\n') + '\n';
}
