// A 2-minute breathing break: 4 seconds in, 4 hold, 6 out. Gives 5 Mind XP once a day.
import { today } from '../core/time.js';
import { openSheet, closeSheet, toast } from '../ui/sheet.js';
import { putDay, xpAdd, day } from '../screens/shared.js';
export function openBreath() {
  let t0 = 0, raf = 0, done = false; const total = 120, phases = [['Breathe in', 4], ['Hold', 4], ['Breathe out', 6]], cyc = 14;
  openSheet({ title: 'Breathe', body: `<div class="breath"><div class="orb" aria-hidden="true"></div><p class="phase" aria-live="polite">Ready when you are</p><p class="mute sm timer">2:00</p></div>`, foot: '<button class="btn pri block" id="br-go">Start</button>',
    close: () => cancelAnimationFrame(raf),
    init: el => { const orb = el.querySelector('.orb'), ph = el.querySelector('.phase'), tm = el.querySelector('.timer'), go = el.querySelector('#br-go');
      const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const tick = () => { const s = (performance.now() - t0) / 1000, left = Math.max(0, total - s), c = s % cyc; let acc = 0, name = '', p = 0;
        for (const [n, d] of phases) { if (c < acc + d) { name = n; p = (c - acc) / d; break; } acc += d; }
        const scale = name === 'Breathe in' ? .6 + .4 * p : name === 'Hold' ? 1 : 1 - .4 * p; if (!reduce) orb.style.transform = `scale(${scale})`;
        if (ph.textContent !== name) ph.textContent = name; tm.textContent = `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
        if (left <= 0) { finish(); return; } raf = requestAnimationFrame(tick); };
      const finish = (early) => { if (done) return; done = true; ph.textContent = 'Nicely done'; tm.textContent = ''; go.textContent = 'Close'; go.onclick = () => closeSheet();
        if (!early && !day(today()).breathed) { putDay(today(), d => { d.breathed = true; xpAdd(d, 'mind', 5); }); toast('+5 Mind'); } };
      go.onclick = () => { if (t0) { finish(true); return; } t0 = performance.now(); go.textContent = 'Finish early'; tick(); }; } });
}
