// Preview service worker. Its scope is /next/ only, so it never touches the live app at the root,
// its push reminders or its data. It keeps the preview's own files (fonts included) for offline use.
// It makes no requests of its own to any other site and stores nothing but copies of these files.
const CACHE = 'l27v2-preview-57';
const SHELL = ["./vendor/supabase/supabase.js", "./js/intel/contracts.js", "./js/intel/engine.js", "./js/intel/assistant.js", "./js/intel/insights.js", "./js/screens/intel.js", "./index.html", "./js/core/push.js", "./js/core/features.js", "./js/flows/trial.js", "./js/core/link.js", "./js/flows/devices.js", "./live.html", "./manifest.json", "./js/test.js", "./js/main.js", "./js/selftest.js", "./js/backup/crypt.js", "./js/flows/review.js", "./js/flows/breathe.js", "./js/flows/restore.js", "./js/flows/session.js", "./js/flows/paper.js", "./js/flows/taskform.js", "./js/flows/taskmenu.js", "./js/calc/taskops.js", "./js/flows/checkin.js", "./js/flows/quickadd.js", "./js/flows/settings.js", "./js/import/bank.js", "./js/import/health.js", "./js/ui/components.js", "./js/ui/sheet.js", "./js/ui/charts.js", "./js/ui/figures.js", "./js/ui/dom.js", "./js/ui/icons.js", "./js/core/account.js", "./js/core/records.js", "./js/core/restore.js", "./js/core/time.js", "./js/core/format.js", "./js/core/reminders.js", "./js/core/store.js", "./js/demo/seed.js", "./js/screens/career-more.js", "./js/screens/system.js", "./js/screens/money.js", "./js/screens/shared.js", "./js/screens/reports.js", "./js/screens/you.js", "./js/screens/body-more.js", "./js/screens/today.js", "./js/screens/plan.js", "./js/screens/body.js", "./js/sync/transport-demo.js", "./js/sync/engine.js", "./js/sync/transport-supabase.js", "./js/calc/checkins.js", "./js/calc/prayers.js", "./js/calc/insights.js", "./js/calc/service.js", "./js/calc/daysum.js", "./js/calc/pod.js", "./js/calc/money.js", "./js/calc/legacy-career.js", "./js/calc/suggestions.js", "./js/calc/reports.js", "./js/calc/workouts.js", "./js/calc/career-prep.js", "./js/calc/plan.js", "./js/calc/stats.js", "./js/calc/training.js", "./js/calc/xp.js", "./css/screens.css", "./css/base.css", "./css/tokens.css", "./css/fonts.css", "./css/components.css", "./js/print/model.js", "./js/print/render.js", "./js/print/qr.js", "./js/print/facts.js", "./js/print/layout.js", "./js/flows/printcenter.js", "./css/print.css", "./vendor/qrcode/qrcode.js", "./js/calc/wallets.js", "./js/flows/wallets.js", "./js/agent/engine.js", "./js/sim/engine.js", "./js/screens/sim.js", "./js/adapt/engine.js", "./js/screens/adapt.js", "./js/screens/agent.js", "./js/intel/providers.js", "./js/screens/connect.js", "./js/connect/core.js", "./js/connect/google-calendar.js", "./js/connect/synthetic.js", "./js/import/engine.js", "./js/import/xlsx.js", "./js/import/pdf.js", "./js/backup/drive.js"];
const FONTS = ['inter-latin-400-normal', 'inter-latin-500-normal', 'inter-latin-600-normal', 'inter-latin-700-normal',
  'plus-jakarta-sans-latin-600-normal', 'plus-jakarta-sans-latin-700-normal', 'plus-jakarta-sans-latin-800-normal'].map(f => `./fonts/${f}.woff2`);

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(['./', '../config.js', ...SHELL, ...FONTS])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  // Only this preview's own old caches are removed.
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('l27v2-preview-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  const scope = new URL(self.registration.scope);
  if (e.request.method !== 'GET' || u.origin !== location.origin || (!u.pathname.startsWith(scope.pathname) && u.href !== new URL('../config.js',scope).href)) return;
  if (u.pathname.includes('/fonts/')) {
    // Fonts never change at the same address: cache first.
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return r; })));
    return;
  }
  // Everything else: the network first, checked with the server each time (no stale copy from the browser's cache,
  // so a new version never mixes with old files), and the saved copy when offline.
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return r; }).catch(() => caches.match(e.request,{ignoreSearch:true}).then(hit => hit || (e.request.mode === 'navigate' ? (u.pathname.endsWith('/live.html') ? caches.match('./live.html') : caches.match('./')) : Response.error()))));
});

// Existing reminders can be delivered to installed V2 devices once subscribed.
// After showing a reminder, tell the reminder service it was shown here (time only), so Reminders can say
// "shown on this device" and not only "accepted by the push service". Only to the reminder service's own address.
const ackOk=u=>{try{const x=new URL(u);return x.protocol==='https:'&&/\.supabase\.co$/.test(x.hostname)&&x.pathname==='/functions/v1/l27-push'&&!x.search&&!x.username;}catch{return false;}};
self.addEventListener('push',e=>{ let d={};try{d=e.data?.json()||{}}catch{};e.waitUntil((async()=>{await self.registration.showNotification(d.title||'Level 27',{body:d.body||'',icon:'../icon-192.png',tag:d.tag||'l27',data:{url:'./live.html'}});if(typeof d.rid==='string'&&/^[0-9a-f]{32}$/.test(d.rid)&&ackOk(d.ack)){try{const sub=await self.registration.pushManager.getSubscription();if(sub)await fetch(d.ack,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'seen',endpoint:sub.endpoint,rid:d.rid})});}catch{}}})()); });
// The browser renewed this device's subscription: make the new one with the same service key, then tell any open
// Level 27 page, which saves it to your account (the worker has no sign-in of its own).
self.addEventListener('pushsubscriptionchange',e=>{e.waitUntil((async()=>{const k=e.oldSubscription?.options?.applicationServerKey;if(k&&!e.newSubscription){try{await self.registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:k});}catch{}}const cs=await self.clients.matchAll({type:'window',includeUncontrolled:true});for(const c of cs)c.postMessage({type:'l27-push-changed'});})());});
self.addEventListener('notificationclick',e=>{e.notification.close();const url=new URL('./live.html',self.registration.scope).href;e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(cs=>{const c=cs.find(c=>c.url.startsWith(url));return c?c.focus():self.clients.openWindow(url);}));});
