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
function login(message='') {
  shell('<h1>Sign in to Level 27</h1><p class="mute sm">Use the email and password from your existing account. This loads your own records, not demo data.</p><form id="account-form" class="col" style="margin-top:16px"><label class="field"><span>Email</span><input class="input" type="email" name="email" autocomplete="username" required></label><label class="field"><span>Password</span><input class="input" type="password" name="password" autocomplete="current-password" required></label><button class="btn pri block">Sign in</button><p class="sm err" role="alert">'+esc(message)+'</p></form><a class="btn ghost block" href="./#demo">Open isolated demo</a>');
  document.getElementById('account-form').onsubmit = async e => {
    e.preventDefault(); const f=e.target; const btn=f.querySelector('button'); btn.disabled=true;
    try {const {data,error}=await sb.auth.signInWithPassword({email:f.email.value.trim(),password:f.password.value}); if(error) throw error; await start(data.session);}
    catch(e){ login(e.message || 'Could not sign in.');}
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
  const {url,key}=window.L27_CONFIG; sb=window.supabase.createClient(url,key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
  const {data,error}=await sb.auth.getSession(); if(error) throw error;
  if(data.session) await start(data.session); else login();
}
export async function signOut() {
  await settle();
  if((await pending()).length) throw new Error('Unsynced changes are still on this device. Reconnect before signing out.');
  const {error}=await sb.auth.signOut({scope:'local'}); if(error) throw error;
  location.reload();
}
