// XP, levels, area stats and the olive tree. Formulas are kept exactly as in V1.
import { isoWeek } from '../core/time.js';
export const AREAS = { body: 'Body', money: 'Money', faith: 'Faith', mind: 'Mind', career: 'Career' };
export const AREA_KEYS = Object.keys(AREAS);
export function totals(days) { const t = { body: 0, money: 0, faith: 0, mind: 0, career: 0 }; for (const d of Object.values(days)) for (const k in t) t[k] += d.xp?.[k] || 0; return t; }
export const totalXP = days => Object.values(totals(days)).reduce((a, b) => a + b, 0);
export const statOf = x => Math.min(99, 45 + Math.floor(3 * Math.sqrt(Math.max(0, x) / 5)));
export function levelOf(total) { const l = Math.floor(Math.sqrt(Math.max(0, total) / 40)) + 1; const base = (l - 1) ** 2 * 40, next = l ** 2 * 40; return { l, p: (total - base) / (next - base), toNext: next - total, base, next }; }
export function overall(days) { const t = totals(days); const s = AREA_KEYS.map(k => statOf(t[k])); return Math.round(s.reduce((a, b) => a + b, 0) / s.length); }
/** Weeks with a 6 PM check or a Friday review. The tree only ever grows. */
export function keptWeeks(days) { const w = new Set(); for (const d of Object.values(days)) if (d.checked || d.review) w.add(isoWeek(d.date)); return [...w].sort(); }
export const treeStage = n => n < 1 ? 'Seed' : n < 4 ? 'Sprout' : n < 12 ? 'Sapling' : n < 26 ? 'Young olive' : n < 52 ? 'Olive tree' : 'Old olive';
/** The XP each action is worth, in one table so the rules are easy to check. */
export const XP_RULES = [
  ['Finish a task', 10, 'its area'], ['Plan an Inbox item or let a task go', 2, 'mind'], ['Quick capture', 1, 'mind'], ['Mark a prayer', 4, 'faith'],
  ['Each glass of water', 1, 'body'], ['Finish a workout', 30, 'body'], ['First sleep or steps entry for a day', 5, 'body'], ['Habit kept', 10, 'mind'],
  ['6 PM check', 15, 'mind'], ['Friday check-in', 50, 'mind'], ['Breathing break', 5, 'mind'], ['Report money left', 10, 'money'], ['Log a spend', 2, 'money'],
  ['Pay now', 5, 'money'], ['Add to a goal', 5, 'money'], ['Ice box: bought', 15, 'money'], ['Ice box: dropped', 20, 'money'], ['New vision', 5, 'mind'],
  ['Weekly career step done', 40, 'career'], ['Career path step done', 20, 'career']];
