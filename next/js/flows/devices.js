// Account only: add a device with a code, end other sessions, change the password, see which devices get reminders.
import { openSheet, closeSheet, toast } from '../ui/sheet.js';
import { esc } from '../ui/dom.js';
export async function devicesSheet() {
  const link = await import('../core/link.js'), push = await import('../core/push.js'), acc = await import('../core/account.js'), sb = acc.client();
  const devices = await push.listDevices({ sb }).catch(() => []);
  openSheet({ title: 'Devices and sign-in', wide: true, body: `
    ${window.L27_CONFIG?.linkV2 ? `    <section class="card flat"><b>Add a device</b><p class="sm mute">On the new device, open Level 27 and choose "Use a signed-in device". Type the 6-digit code it shows. Each code works once, for 5 minutes.</p>
      <form id="dv-add" class="row nowrap" style="gap:8px;margin-top:8px"><input class="input" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" aria-label="6-digit code" placeholder="123456" style="max-width:160px"><button class="btn pri">Approve</button></form><p class="sm" role="status" id="dv-add-msg"></p></section>` : ''}
    <section class="card flat"><b>Sign out other devices</b><p class="sm mute">Ends every session except this one. Each other device shows the sign-in screen within about an hour. Changes waiting on those devices are kept there until they sign in again.</p><button class="btn" id="dv-others">Sign out other devices</button><p class="sm" role="status" id="dv-others-msg"></p></section>
    <section class="card flat"><b>Change password</b><p class="sm mute">Type it here yourself. Level 27 never stores or shows it. Use a password manager.</p>
      <form id="dv-pw" class="col" style="gap:8px;margin-top:8px"><input class="input" type="password" name="p1" autocomplete="new-password" aria-label="New password" placeholder="New password"><input class="input" type="password" name="p2" autocomplete="new-password" aria-label="New password again" placeholder="New password again"><button class="btn">Change password</button></form><p class="sm" role="status" id="dv-pw-msg"></p></section>
    <section class="card flat"><b>Devices that get reminders</b>${devices.length ? `<ul class="sm">${devices.map(d => `<li>${esc(d.device || 'Device')}</li>`).join('')}</ul>` : '<p class="sm mute">None yet. Turn them on in Reminders.</p>'}</section>`,
    foot: '<button class="btn pri block" data-close>Done</button>',
    init: el => {
      const msg = (id, t) => { el.querySelector(id).textContent = t; };
      const add = el.querySelector('#dv-add'); if (add) add.onsubmit = async e => { e.preventDefault(); const r = await link.approveCode(sb, e.target.code.value); msg('#dv-add-msg', r === 'approved' ? 'Approved. The new device signs in within a few seconds.' : r === 'wrong code' ? 'That code didn\u2019t match a waiting device, or it ran out.' : r); if (r === 'approved') e.target.reset(); };
      el.querySelector('#dv-others').onclick = () => { const b = el.querySelector('#dv-others'); if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Yes, sign out the others'; b.classList.add('danger'); return; } link.signOutOthers(sb).then(r => msg('#dv-others-msg', r.ok ? 'Done. Other devices will need to sign in again.' : r.why)); };
      el.querySelector('#dv-pw').onsubmit = async e => { e.preventDefault(); const f = e.target, r = await link.changePassword(sb, f.p1.value, f.p2.value); f.reset(); msg('#dv-pw-msg', r.ok ? 'Password changed. You can now sign out other devices above.' : r.why); };
    } });
}
