// Prayer times, Egyptian General Authority method (Fajr 19.5°, Isha 17.5°). Same maths as V1, in one shared place.
export const CITIES = { 'Cairo': [30.0444, 31.2357], 'New Cairo': [30.03, 31.47], 'Sherouk City': [30.1266, 31.605], 'Nasr City': [30.0561, 31.3301], 'Giza': [30.0131, 31.2089], '6th of October': [29.9285, 30.9188], 'Alexandria': [31.2001, 29.9187] };
export const PRAYERS = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
const R = Math.PI / 180, sn = d => Math.sin(d * R), cs = d => Math.cos(d * R), tn = d => Math.tan(d * R), asn = x => Math.asin(x) / R, acs = x => Math.acos(x) / R, at2 = (y, x) => Math.atan2(y, x) / R, act = x => Math.atan(1 / x) / R, fa = a => ((a % 360) + 360) % 360, fh = h => ((h % 24) + 24) % 24;
function cairoOffset(d) { try { const s = new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Cairo', timeZoneName: 'shortOffset' }).formatToParts(d).find(p => p.type === 'timeZoneName').value; const m = s.match(/GMT([+-]\d+)/); return m ? +m[1] : 2; } catch { return 2; } }
const cache = new Map();
/** Minutes after midnight (Cairo time) for each prayer on date s in the given city. */
export function prayerTimes(city, s) {
  const key = city + s; if (cache.has(key)) return cache.get(key);
  const [lat, lng] = CITIES[city] || CITIES.Cairo; const [y, m, d] = s.split('-').map(Number);
  let Y = y, M = m; if (M <= 2) { Y--; M += 12; } const A = Math.floor(Y / 100), B = 2 - A + Math.floor(A / 4);
  const jd0 = Math.floor(365.25 * (Y + 4716)) + Math.floor(30.6001 * (M + 1)) + d + B - 1524.5 - lng / 360;
  const sun = t => { const D = jd0 + t - 2451545, g = fa(357.529 + 0.98560028 * D), q = fa(280.459 + 0.98564736 * D), L = fa(q + 1.915 * sn(g) + 0.02 * sn(2 * g)), e = 23.439 - 0.00000036 * D, RA = at2(cs(e) * sn(L), cs(L)) / 15; return { decl: asn(sn(e) * sn(L)), eqt: q / 15 - fh(RA) }; };
  const mid = t => fh(12 - sun(t).eqt);
  const ang = (a, t, ccw) => { const so = sun(t), n = mid(t), x = acs((-sn(a) - sn(so.decl) * sn(lat)) / (cs(so.decl) * cs(lat))) / 15; return n + (ccw ? -x : x); };
  const asr = t => { const so = sun(t); return ang(-act(1 + tn(Math.abs(lat - so.decl))), t); };
  const tz = cairoOffset(new Date(Date.UTC(y, m - 1, d, 10)));
  const raw = { Fajr: ang(19.5, 5 / 24, true), Dhuhr: mid(0.5) + 1 / 60, Asr: asr(13 / 24), Maghrib: ang(0.833, 0.75), Isha: ang(17.5, 0.75) };
  const o = {}; for (const k in raw) o[k] = Math.round(fh(raw[k] + tz - lng / 15) * 60);
  cache.set(key, o); return o;
}
