// Layout test: loads the preview at four widths and checks that nothing is wider than the screen
// and that every button and field has a name. Same origin, so it reads the frames directly.
const AUTO = new URLSearchParams(location.search).has('it');
const W = AUTO ? [1280] : [360, 390, 768, 1280, 1600], box = document.getElementById('frames'), out = document.getElementById('out'), sel = document.getElementById('route');
if (AUTO) { box.setAttribute('aria-hidden', 'true'); box.style.cssText = 'position:absolute;left:-3000px;top:0'; }
box.innerHTML = W.map(w => `<div class="f"><b>${w} px</b><iframe style="width:${w}px" title="Preview at ${w} pixels"></iframe></div>`).join('');
const frames = [...box.querySelectorAll('iframe')];
const errors = [];
frames.forEach((f, i) => f.addEventListener('load', () => { f.contentWindow.addEventListener('error', e => errors.push(`${W[i]}px: ${e.message}`)); f.contentWindow.addEventListener('unhandledrejection', e => errors.push(`${W[i]}px: ${e.reason}`)); }));
const wait = ms => new Promise(r => setTimeout(r, ms));
function check(f) {
  const d = f.contentDocument, w = f.contentWindow.innerWidth, probs = [];
  if (d.documentElement.scrollWidth > w + 1) probs.push(`page is ${d.documentElement.scrollWidth - w}px wider than the screen`);
  for (const el of d.querySelectorAll('main *, .nav *, .top *')) { const r = el.getBoundingClientRect(); if (r.width && r.right > w + 1 && !el.closest('.tabs,.seg,.steps,[style*="overflow"]')) { probs.push(`${el.tagName.toLowerCase()}.${[...el.classList].join('.')} sticks out ${Math.round(r.right - w)}px`); if (probs.length > 6) break; } }
  for (const el of d.querySelectorAll('button, a[href], input, select, textarea')) { const name = el.getAttribute('aria-label') || el.textContent.trim() || el.title || (el.id && d.querySelector(`label[for="${el.id}"]`)) || el.closest('label') || el.placeholder; if (!name) probs.push(`${el.tagName.toLowerCase()} without a name`); }
  for (const el of d.querySelectorAll('main button, .nav a')) { const r = el.getBoundingClientRect(); if (r.width && (r.width < 24 || r.height < 24)) probs.push(`small tap target ${Math.round(r.width)}x${Math.round(r.height)}: ${el.getAttribute('aria-label') || el.textContent.trim().slice(0, 20)}`); }
  if (errors.length) probs.push('script error: ' + errors.splice(0).join(', '));
  return [...new Set(probs)];
}
async function show(route) { frames.forEach(f => { if (!f.src) f.src = 'index.html' + route; else f.contentWindow.location.hash = route; }); await wait(700); return frames.map((f, i) => ({ w: W[i], probs: check(f) })); }
function report(rows, route) { const bad = rows.filter(r => r.probs.length); out.className = bad.length ? 'bad' : 'good'; out.textContent = bad.length ? `${route}: ${bad.map(r => `${r.w}px: ${r.probs.join('; ')}`).join(' | ')}` : `${route}: no problems at 360, 390, 768, 1280 and 1600 px`; return bad; }
sel.onchange = async () => report(await show(sel.value), sel.value);
document.getElementById('all').onclick = async () => { const res = []; for (const o of sel.options) { const rows = await show(o.value); res.push([o.value, rows.filter(r => r.probs.length)]); } const bad = res.filter(r => r[1].length); out.className = bad.length ? 'bad' : 'good'; out.textContent = bad.length ? bad.map(([r, b]) => `${r}: ${b.map(x => `${x.w}px: ${x.probs.join('; ')}`).join(' | ')}`).join(' || ') : `All ${res.length} screens pass at 360, 390, 768, 1280 and 1600 px`; window.RESULT = out.textContent; };
frames.forEach(f => f.src = 'index.html' + sel.value);
if (!AUTO) setTimeout(async () => report(frames.map((f, i) => ({ w: W[i], probs: check(f) })), sel.value), 1500);

document.getElementById('it').onclick = async () => { const { runInteractionTests } = await import('./selftest.js?v=16'); const ol = document.getElementById('itout'); const show = rs => { ol.innerHTML = rs.map(([p, n]) => `<li class="${p ? 'good' : 'bad'}">${p ? 'Pass' : 'FAIL'}: ${n.replace(/</g, '&lt;')}</li>`).join(''); }; const rs = await runInteractionTests(frames.at(-1), show); const f = rs.filter(r => !r[0]).length; out.className = f ? 'bad' : 'good'; out.textContent = `Interaction tests: ${rs.length - f} of ${rs.length} pass`; window.IT = out.textContent; };

if (AUTO) setTimeout(async () => { await document.getElementById('it').onclick(); }, 1500);
