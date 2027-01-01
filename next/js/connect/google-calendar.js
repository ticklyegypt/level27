// The real Google Calendar connector for the hub (read-only). It talks only to your own gateway (l27-calendar);
// Google's tokens never reach this page. Off until the gateway is deployed and you switch it on.
export function googleCalendarConnector({ gatewayUrl, sb, apikey, fetchImpl = fetch, go = u => { location.href = u; } }) {
  const call = async (action, extra = {}) => {
    const { data } = await sb.auth.getSession(), token = data?.session?.access_token;
    if (!token) throw Object.assign(new Error('Sign in again.'), { code: 'revoked' });
    const r = await fetchImpl(gatewayUrl, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey, Authorization: 'Bearer ' + token }, body: JSON.stringify({ action, ...extra }) });
    if (r.status === 401) throw Object.assign(new Error('Access was taken back. Connect again.'), { code: 'revoked' });
    if (r.status >= 500 || r.status === 429) throw Object.assign(new Error('Calendar busy. Trying again.'), { retryable: true });
    if (!r.ok) throw new Error('Calendar answered ' + r.status + '.');
    return r.json();
  };
  return { id: 'google-calendar', name: 'Google Calendar', kind: 'calendar', flag: 'calendar', readOnly: true, scopes: ['calendar.events.readonly'],
    // Connecting sends you to Google's own page; access is saved only when you come back from it.
    async authorize(ctx, grant = {}) { if (grant.returned) return { ok: true, scopes: ['calendar.events.readonly'] }; const { url } = await call('connect'); if (!/^https:\/\/accounts\.google\.com\//.test(url)) throw new Error('Unexpected sign-in address.'); go(url); return { ok: false, why: 'Finish on Google\u2019s page.' }; },
    async readChanges(ctx, cursor) { const r = await call('readChanges', { cursor: cursor || null }); return { changes: r.changes || [], cursor: r.cursor || cursor, full: !!r.full }; },
    async disconnect() { await call('disconnect'); },
    async status() { return call('status'); } };
}
