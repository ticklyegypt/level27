// Simple, original line drawings of each exercise: a start and an end position (one for holds), seen from the side.
// Points: h head, s shoulder, e elbow, w hand, p hip, k knee, f foot; a 2 marks the far arm or leg when it differs.
import { esc } from './dom.js';
const STAND = { h: [60, 12], s: [60, 20], e: [60, 30], w: [60, 39], p: [60, 40], k: [60, 53], f: [60, 66] };
const HANG = { h: [60, 23], s: [60, 29], e: [60, 22], w: [60, 14], p: [60, 47], k: [59, 57], f: [63, 64] };
const TOP = { h: [60, 9], s: [60, 17], e: [52, 19], w: [60, 14], p: [60, 36], k: [58, 47], f: [63, 55] };
const P = {
  wallpush: { prop: 'wall', poses: [{ h: [85, 15], s: [81, 21], e: [88, 24], w: [95, 25], p: [68, 42], k: [62, 54], f: [56, 66] }, { h: [89, 16], s: [85, 23], e: [84, 30], w: [95, 25], p: [70, 42], k: [63, 54], f: [56, 66] }] },
  inclinepush: { prop: 'table', poses: [{ h: [93, 26], s: [86, 30], e: [87, 37], w: [88, 44], p: [54, 48], k: [38, 57], f: [22, 66] }, { h: [93, 35], s: [86, 38], e: [78, 40], w: [88, 44], p: [54, 52], k: [38, 59], f: [22, 66] }] },
  kneepush: { poses: [{ h: [97, 41], s: [90, 45], e: [90, 55], w: [90, 66], p: [62, 53], k: [40, 66], f: [27, 59] }, { h: [97, 54], s: [88, 56], e: [80, 58], w: [90, 66], p: [62, 60], k: [40, 66], f: [27, 59] }] },
  pushup: { poses: [{ h: [97, 43], s: [90, 46], e: [90, 56], w: [90, 66], p: [58, 52], k: [40, 58], f: [22, 65] }, { h: [97, 56], s: [88, 58], e: [80, 60], w: [90, 66], p: [56, 61], k: [40, 63], f: [22, 66] }] },
  declinepush: { prop: 'step', poses: [{ h: [97, 45], s: [90, 48], e: [90, 57], w: [90, 66], p: [54, 49], k: [36, 48], f: [18, 47] }, { h: [97, 56], s: [88, 58], e: [80, 61], w: [90, 66], p: [54, 54], k: [36, 50], f: [18, 47] }] },
  pike: { poses: [{ h: [76, 56], s: [72, 50], e: [76, 58], w: [80, 66], p: [55, 32], k: [45, 49], f: [38, 66] }, { h: [80, 62], s: [74, 56], e: [69, 60], w: [80, 66], p: [57, 36], k: [46, 51], f: [38, 66] }] },
  rowbent: { prop: 'table-low', poses: [{ h: [85, 52], s: [78, 50], e: [78, 40], w: [78, 31], p: [52, 58], k: [38, 48], f: [30, 66] }, { h: [85, 37], s: [78, 37], e: [70, 34], w: [78, 31], p: [54, 50], k: [38, 46], f: [30, 66] }] },
  row: { prop: 'table-low', poses: [{ h: [85, 52], s: [78, 50], e: [78, 40], w: [78, 31], p: [50, 57], k: [32, 62], f: [14, 66] }, { h: [85, 37], s: [78, 37], e: [70, 34], w: [78, 31], p: [50, 47], k: [32, 56], f: [14, 65] }] },
  rowfeet: { prop: 'table-low+step', poses: [{ h: [85, 52], s: [78, 50], e: [78, 40], w: [78, 31], p: [50, 52], k: [32, 50], f: [14, 48] }, { h: [85, 37], s: [78, 37], e: [70, 34], w: [78, 31], p: [50, 43], k: [32, 45], f: [14, 48] }] },
  hang: { prop: 'bar', poses: [HANG] },
  scap: { prop: 'bar', poses: [HANG, { ...HANG, h: [60, 20], s: [60, 26], e: [60, 20], p: [60, 44], k: [59, 54], f: [63, 61] }] },
  negative: { prop: 'bar+step', poses: [TOP, HANG] },
  chinup: { prop: 'bar', poses: [HANG, TOP] }, pullup: { prop: 'bar', poses: [HANG, TOP] },
  kneeraise: { prop: 'bar', poses: [HANG, { ...HANG, k: [72, 44], f: [73, 57] }] },
  chairsquat: { prop: 'chair', poses: [{ h: [50, 19], s: [48, 27], e: [56, 34], w: [65, 35], p: [42, 46], k: [60, 48], f: [60, 66] }, { h: [54, 11], s: [53, 19], e: [60, 26], w: [68, 27], p: [53, 39], k: [56, 52], f: [60, 66] }] },
  squat: { poses: [STAND, { h: [60, 21], s: [56, 28], e: [66, 32], w: [76, 32], p: [46, 46], k: [62, 48], f: [58, 66] }] },
  revlunge: { poses: [STAND, { h: [59, 16], s: [59, 24], e: [59, 33], w: [59, 42], p: [58, 44], k: [72, 50], f: [72, 66], k2: [50, 64], f2: [36, 62] }] },
  splitsquat: { poses: [{ ...STAND, p: [58, 38], k: [66, 52], f: [72, 66], k2: [50, 53], f2: [40, 66] }, { h: [59, 16], s: [59, 24], e: [59, 33], w: [59, 42], p: [57, 45], k: [71, 50], f: [72, 66], k2: [48, 63], f2: [40, 66] }] },
  bridge: { poses: [{ h: [22, 61], s: [30, 62], e: [40, 64], w: [50, 65], p: [56, 63], k: [70, 51], f: [79, 66] }, { h: [22, 61], s: [30, 62], e: [40, 64], w: [50, 65], p: [56, 50], k: [71, 49], f: [79, 66] }] },
  singlebridge: { poses: [{ h: [22, 61], s: [30, 62], e: [40, 64], w: [50, 65], p: [56, 63], k: [70, 51], f: [79, 66], k2: [72, 52], f2: [88, 46] }, { h: [22, 61], s: [30, 62], e: [40, 64], w: [50, 65], p: [56, 50], k: [71, 49], f: [79, 66], k2: [73, 46], f2: [90, 40] }] },
  deadbug: { poses: [{ h: [36, 61], s: [45, 62], e: [45, 53], w: [45, 43], p: [70, 62], k: [71, 50], f: [83, 50] }, { h: [36, 61], s: [45, 62], e: [45, 53], w: [45, 43], e2: [37, 58], w2: [28, 56], p: [70, 62], k: [71, 50], f: [83, 50], k2: [83, 59], f2: [97, 62] }] },
  kneeplank: { poses: [{ h: [94, 51], s: [86, 54], e: [86, 66], w: [96, 66], p: [60, 58], k: [40, 66], f: [27, 60] }] },
  plank: { poses: [{ h: [94, 51], s: [86, 54], e: [86, 66], w: [96, 66], p: [58, 57], k: [40, 61], f: [22, 65] }] },
  hollow: { poses: [{ h: [39, 56], s: [46, 58], e: [37, 54], w: [27, 52], p: [62, 64], k: [76, 60], f: [90, 56] }] },
  kneeside: { poses: [{ h: [92, 47], s: [86, 53], e: [86, 66], w: [96, 66], p: [62, 57], k: [44, 66], f: [32, 63], e2: [78, 52], w2: [68, 55] }] },
  sideplank: { poses: [{ h: [92, 47], s: [86, 53], e: [86, 66], w: [96, 66], p: [58, 58], k: [40, 62], f: [22, 66], e2: [78, 52], w2: [66, 56] }] },
  walk: { poses: [{ h: [60, 12], s: [60, 20], e: [56, 30], w: [52, 38], e2: [64, 30], w2: [70, 36], p: [60, 40], k: [66, 52], f: [72, 66], k2: [56, 53], f2: [48, 66] }] },
  mobility: { poses: [{ h: [60, 13], s: [60, 21], e: [53, 13], w: [50, 4], e2: [67, 13], w2: [70, 4], p: [60, 41], k: [57, 53], f: [54, 66], k2: [63, 53], f2: [66, 66] }] },
};
const PROPS = {
  wall: '<path d="M96 2v64"/>',
  table: '<path d="M78 44h34M82 44v22M108 44v22"/>',
  'table-low': '<path d="M68 31h44M72 31v35M108 31v35"/>',
  step: '<rect x="6" y="48" width="22" height="18" rx="2"/>',
  chair: '<path d="M26 48h22M28 48v18M46 48v18M28 48V26"/>',
  bar: '<path d="M30 14h60M34 14V2M86 14V2"/>',
};
const L = (a, b, o = 1) => a && b ? `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"${o < 1 ? ` opacity="${o}"` : ''}/>` : '';
function body(p) {
  const far = (k, d) => p[k] || p[d];
  return L(p.s, p.e2 || p.e, 0.45) + L(p.e2 || p.e, p.w2 || p.w, 0.45) + L(p.p, far('k2', 'k'), 0.45) + L(far('k2', 'k'), far('f2', 'f'), 0.45)
    + L(p.s, p.p) + L(p.p, p.k) + L(p.k, p.f) + L(p.s, p.e) + L(p.e, p.w) + `<circle cx="${p.h[0]}" cy="${p.h[1]}" r="5" fill="var(--card)"/>`;
}
function frame(id, pose, label) {
  const d = P[id], props = (d.prop || '').split('+').filter(Boolean).map(k => PROPS[k] || (k === 'step' ? PROPS.step : '')).join('');
  return `<figure class="fig"><svg viewBox="0 0 120 70" aria-hidden="true"><g fill="none" stroke="var(--ink-2)" stroke-width="1.6" stroke-linecap="round">${props}<path d="M2 66.5h116" opacity=".5"/></g><g fill="none" stroke="var(--body-ink)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${body(pose)}</g></svg>${label ? `<figcaption>${esc(label)}</figcaption>` : ''}</figure>`;
}
export const hasFigure = id => !!(P[id] || P[ALIAS[id]]);
/** The drawing for an exercise: start and end side by side, or one position for a hold. */
const ALIAS = { briskwalk: 'walk' };
export function figure(id0, name, kind) {
  const id = P[id0] ? id0 : ALIAS[id0], d = P[id]; if (!d) return '';
  const two = d.poses.length > 1, lower = id === 'negative';
  return `<div class="figs" role="img" aria-label="${esc(name)}: ${two ? 'start and end position' : kind === 'hold' ? 'the position to hold' : 'how it looks'}">${frame(id, d.poses[0], two ? 'Start' : kind === 'hold' ? 'Hold' : '')}${two ? `<span class="fig-arrow" aria-hidden="true">\u2192</span>${frame(id, d.poses[1], lower ? 'Lower slowly' : 'End')}` : ''}</div>`;
}
