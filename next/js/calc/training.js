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
  walk: { name: 'Walk', ladder: ['walk'] }, mobility: { name: 'Mobility', ladder: ['mobility'] },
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
  return { cleared: null, paused: null, stage: 0, stageFrom: null, seq: 0, levels: { ...START_LEVELS }, days: S.settings?.trainDays || [2, 3, 4, 5], avoidLong: true, sound: false, vibrate: false, moved: null, baseline: null, ...t, levels: { ...START_LEVELS, ...(t.levels || {}) } };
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
export function lastDone(S) { const d = doneSessions(S); return { any: d.at(-1)?.date || null, strength: d.filter(x => SESSIONS[x.key]?.strength).at(-1)?.date || null }; }
/** Days a session can go on. Strength needs 2 days after the last strength session (about 48 hours), any session 1 day. */
export function fits(S, key, date, { T, long = () => false, ignoreDay = false } = {}) {
  const t = training(S), s = SESSIONS[key], L = lastDone(S);
  if (T && date < T) return { ok: false, why: 'That day has passed.' };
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
  const t = training(S), st = STAGES[t.stage], inStage = doneSessions(S).filter(x => x.stage === t.stage), checks = [];
  checks.push({ k: 'sessions', label: `${st.minDone} sessions in this stage`, ok: inStage.length >= st.minDone, have: `${inStage.length} of ${st.minDone}` });
  if (st.weeks) { const wk = [0, 1, 2].map(i => inStage.filter(x => diffDays(x.date, T) >= i * 7 && diffDays(x.date, T) < i * 7 + 7).length); checks.push({ k: 'weeks', label: `At least 2 sessions in each of the last ${st.weeks} weeks`, ok: wk.every(n => n >= 2), have: wk.reverse().join(', ') }); }
  const mains = ['push', 'squat', 'row', 'bar', 'core'].filter(s => inStage.some(x => x.ex?.some(e => e.slot === s)));
  const techOk = mains.filter(s => { const l = slotLog(S, s).filter(y => y.x.stage === t.stage).at(-1); return l?.e.tech === 'good'; });
  checks.push({ k: 'tech', label: 'Technique rated good on each main movement', ok: mains.length > 0 && techOk.length === mains.length, have: `${techOk.length} of ${mains.length || 5}` });
  const recent = doneSessions(S).filter(x => diffDays(x.date, T) <= 14), pain = recent.some(x => x.feel?.pain), sore = recent.slice(-3).filter(x => x.recovery === 'very').length;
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
