// Account mode is a separate entry point. The demo never loads this module or contacts Supabase.
import { supabaseTransport } from '../sync/transport-supabase.js';
import { boot, setNet, settle, pending, state } from './store.js';
import { startReminders } from './reminders.js';
import { esc } from '../ui/dom.js';
let sb, account, starting = false, unlocked = false;
export const accountUnlocked = () => unlocked;
export const accountMode = () => document.body.dataset.mode === 'account';
export const client = () => sb;
export const currentAccount = () => account;
function shell(html) {
  document.getElementById('top').innerHTML = '<div class="in"><span class="brand">LEVEL <b>27</b></span></div>';
  document.getElementById('nav').innerHTML = '';
  document.getElementById('fab').hidden = true;
  document.getElementById('main').innerHTML = '<section class="card" style="max-width:480px;margin:48px auto">'+html+'</section>';
}
function login(message='', email='') {
  shell('<h1>Sign in to Level 27</h1><p class="mute sm">Use the email from your existing account. If the password has changed, request a secure email sign-in instead.</p><form id="account-form" class="col" style="margin-top:16px"><label class="field"><span>Email</span><input class="input" type="email" name="email" autocomplete="username" required value="'+esc(email)+'"></label><label class="field"><span>Password</span><input class="input" type="password" name="password" autocomplete="current-password" required></label><button class="btn pri block">Sign in</button><button type="button" id="email-login" class="btn block">Email me a sign-in link</button>'+(linkOn()?'<button type="button" id="link-login" class="btn block">Use a signed-in device</button>':'')+'<p class="sm err" role="alert">'+esc(message)+'</p></form><a class="btn ghost block" href="./#demo">Open isolated demo</a>');
  const f=document.getElementById('account-form');
  f.onsubmit = async e => {
    e.preventDefault(); const address=f.elements.email.value.trim(); const buttons=[...f.querySelectorAll('button')]; buttons.forEach(b=>b.disabled=true);
    try {const {data,error}=await sb.auth.signInWithPassword({email:address,password:f.elements.password.value}); if(error) throw error; await start(data.session);}
    catch(e){ login(e.message || 'Could not sign in.',address);}
  };
  const lb=f.querySelector('#link-login'); if(lb) lb.onclick=()=>linkScreen(email);
  f.querySelector('#email-login').onclick=async()=>{
    const field=f.elements.email; if(!field.reportValidity())return;
    const address=field.value.trim(); const buttons=[...f.querySelectorAll('button')]; buttons.forEach(b=>b.disabled=true);
    f.querySelector('[role=alert]').textContent='Requesting email sign-in…';
    try {
      const {error}=await sb.auth.signInWithOtp({email:address,options:{shouldCreateUser:false,emailRedirectTo:new URL('../',location.href).href}});
      if(error)throw error;
      emailSent(address);
    } catch(e){login(e.message||'Could not send the email. Try again later.',address);}
  };
}
// Device linking stays hidden until its database part and server function are in place and checked (config linkV2).
export const linkOn=()=>!!(typeof window!=='undefined'&&window.L27_CONFIG?.linkV2);
async function linkScreen(email=''){
  if(!linkOn()) return login('',email);
  const link=await import('./link.js');
  shell('<h1>Use a signed-in device</h1><p class="mute sm">Getting a code…</p>');
  let req; try { req=await link.requestCode(sb); } catch(e) { return login(e.message,email); }
  const ctl=new AbortController();
  shell('<h1>Use a signed-in device</h1><p class="mute sm">On a device where Level 27 is already open, go to You, then Devices and sign-in, and type this code:</p><p style="font:700 40px/1.2 var(--font-head,inherit);letter-spacing:6px;margin:16px 0" aria-label="Code '+esc(req.code.split('').join(' '))+'">'+esc(req.code)+'</p><p class="sm" role="status" id="link-left"></p><button class="btn block" id="link-cancel">Cancel</button>');
  const left=document.getElementById('link-left'), tick=setInterval(()=>{const s=Math.max(0,Math.round((req.expiresAt-Date.now())/1000));left.textContent='Waiting for approval. The code works for '+Math.floor(s/60)+':'+String(s%60).padStart(2,'0')+' more.';},1000);
  document.getElementById('link-cancel').onclick=()=>{ctl.abort();clearInterval(tick);login('',email);};
  const out=await link.waitAndSignIn(sb,req,{signal:ctl.signal}); clearInterval(tick);
  if(ctl.signal.aborted) return;
  if(out.ok) return start(out.session);
  login(out.why,email);
}
function emailSent(email){
  shell('<h1>Check your email</h1><p class="mute sm">If your existing account can receive email, Supabase will send a one-time sign-in link or code. Open the link on this device, then open V2 again. If you received a code instead, enter it below.</p><form id="otp-form" class="col" style="margin-top:16px"><label class="field"><span>One-time code (if received)</span><input class="input" name="token" inputmode="numeric" autocomplete="one-time-code" required pattern="[0-9]{6,10}"></label><button class="btn pri block">Verify code</button><p class="sm err" role="alert"></p></form><button id="email-back" class="btn ghost block">Back to sign in</button>');
  document.getElementById('email-back').onclick=()=>login('',email);
  document.getElementById('otp-form').onsubmit=async e=>{
    e.preventDefault();const f=e.target,btn=f.querySelector('button');btn.disabled=true;
    try {const {data,error}=await sb.auth.verifyOtp({email,token:f.elements.token.value.trim(),type:'email'});if(error)throw error;await start(data.session);}
    catch(err){f.querySelector('[role=alert]').textContent=err.message||'Verification failed.';btn.disabled=false;}
  };
}
async function start(session) {
  if(starting) return; starting=true; account=session.user;
  shell('<h1>Loading your account</h1><p class="mute">Retrieving your records from Supabase.</p>');
  try {
    await boot({transport:supabaseTransport(sb),prefix:'l27v2-account-'+account.id});
    const st = state().settings;
    if (st.pinLock && st.pin) {
      shell('<h1>App locked</h1><p class="mute">Enter your existing Level 27 PIN.</p><form id="pin-form" class="col"><input class="input" name="pin" type="password" inputmode="numeric" autocomplete="off" required aria-label="PIN"><button class="btn pri">Unlock</button><p role="alert" class="err"></p></form>');
      await new Promise(resolve=>{document.getElementById('pin-form').onsubmit=e=>{e.preventDefault();if(e.target.pin.value===String(st.pin))resolve();else e.target.querySelector('[role=alert]').textContent='Incorrect PIN.';};});
    }
    unlocked=true; document.getElementById('fab').hidden=false;
    startReminders();
    dispatchEvent(new Event('l27-account-ready'));
    addEventListener('online',()=>setNet('online')); addEventListener('offline',()=>setNet('offline'));
    sb.auth.onAuthStateChange((event,s)=>{ if(event==='SIGNED_OUT'||(s&&s.user.id!==account.id)) location.reload(); });
  } catch(e) {
    shell('<h1>Unable to load your account</h1><p class="mute">'+esc(e.message)+'</p><button id="account-retry" class="btn pri block">Try again</button><button id="account-signout" class="btn block">Sign out</button>');
    document.getElementById('account-retry').onclick=()=>location.reload();
    document.getElementById('account-signout').onclick=()=>sb.auth.signOut({scope:'local'}).then(()=>location.reload());
    throw e;
  } finally {starting=false;}
}
export async function connectAccount() {
  if(!window.supabase || !window.L27_CONFIG) throw new Error('The account client could not load. Reconnect to the internet and try again.');
  const {url,key}=window.L27_CONFIG; sb=window.supabase.createClient(url,key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  const {data,error}=await sb.auth.getSession(); if(error) throw error;
  if(data.session) await start(data.session); else login();
}
export async function signOut() {
  await settle();
  if((await pending()).length) throw new Error('Unsynced changes are still on this device. Reconnect before signing out.');
  const {error}=await sb.auth.signOut({scope:'local'}); if(error) throw error;
  location.reload();
}
