// Contrast check for Level 27 V2 (WCAG 2.1 AA). Run with: node contrast-check.mjs
// Each pair is a text colour on the background it really sits on, with see-through layers mixed in.
const hex = h => { h = h.replace('#', ''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255); };
const lin = c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
const L = rgb => 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
const over = (fg, bg, a) => fg.map((c, i) => c * a + bg[i] * (1 - a));
const ratio = (a, b) => { const [x, y] = [L(a), L(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const W = hex('#FFFFFF'), K = hex('#000000');
const T = { bg: '#F2F5FB', card: '#FFFFFF', soft: '#EAF0F9', ink: '#0B1B33', ink2: '#5A6A83', blue: '#2563EB', sky: '#0284C7' };
const blueHero = ['#1E40AF', '#2563EB', '#0369A1'], moneyHero = ['#78350F', '#9A3412', '#C2410C'];
const pairs = [
  ['Ink on background', hex(T.ink), hex(T.bg)], ['Ink on card', hex(T.ink), hex(T.card)],
  ['Secondary text on card', hex(T.ink2), hex(T.card)], ['Secondary text on background', hex(T.ink2), hex(T.bg)], ['Secondary text on soft', hex(T.ink2), hex(T.soft)],
  ['Blue link on card', hex(T.blue), hex(T.card)], ['White on blue button', W, hex(T.blue)],
  ['Body chip', hex('#047857'), hex('#E6F5EF')], ['Money chip', hex('#9A5306'), hex('#FDF1E1')], ['Faith chip', hex('#4F46E5'), hex('#ECEBFC')],
  ['Mind chip', hex('#7C3AED'), hex('#F1EAFD')], ['Career chip', hex('#B3420A'), hex('#FDEDE3')], ['Success chip', hex('#047857'), hex('#E7F6F0')],
  ['Warning chip', hex('#B45309'), hex('#FEF3E2')], ['Danger chip', hex('#B91C1C'), hex('#FDECEC')], ['Info chip', hex('#1D4ED8'), hex('#E8EFFD')],
  ['Danger text on card', hex('#DC2626'), hex(T.card)], ['Workout set numbers', hex('#047857'), hex(T.card)],
  ['Large coloured number, sky', hex(T.sky), hex(T.card), true], ['Large coloured number, money', hex('#D97706'), hex(T.card), true],
  ['Large coloured number, body', hex('#0F9D6E'), hex(T.card), true], ['Large coloured number, career', hex('#EA580C'), hex(T.card), true],
  ...blueHero.flatMap(c => [[`White on blue hero ${c}`, W, hex(c)], [`White 94% on blue hero ${c}`, over(W, hex(c), 0.94), hex(c)], [`White on dark chip, blue hero ${c}`, W, over(K, hex(c), 0.2)]]),
  ...moneyHero.flatMap(c => [[`White on money hero ${c}`, W, hex(c)], [`White on dark tile, money hero ${c}`, W, over(K, hex(c), 0.22)]]),
];
let fails = 0;
for (const [n, fg, bg, large] of pairs) { const r = ratio(fg, bg), need = large ? 3 : 4.5, pass = r >= need; if (!pass) fails++; console.log(`${pass ? 'pass' : 'FAIL'}  ${r.toFixed(2)}:1  needs ${need}  ${n}`); }
console.log(fails ? `${fails} of ${pairs.length} fail` : `All ${pairs.length} pairs pass`);
process.exitCode = fails ? 1 : 0;
