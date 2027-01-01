// V3 Personal Intelligence: the three contracts from the V3 spec, with checks. Everything the assistant takes in
// or gives back passes through these, so a bad request or a bad model reply is stopped at the edge.
export const SOURCES = ['tasks', 'money', 'savings', 'career', 'projects', 'checkins', 'notes', 'health'];
/** Sources that are never read by V3, whatever the settings say: health and body data (no medical or body advice). */
export const LOCKED_OUT = ['health'];
/** Sources off by default: free-text notes can hold anything, so you turn them on yourself. */
export const DEFAULT_SOURCES = ['tasks', 'money', 'savings', 'career', 'projects', 'checkins'];
export const DRAFT_TYPES = ['create_task', 'move_task', 'set_week_priority'];
const isDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

/** AssistantRequest {request_id, query, scope, period, allowed_sources, locale}. Returns a clean copy or throws. */
export function checkRequest(r) {
  if (!r || typeof r !== 'object') throw new Error('No request.');
  const query = String(r.query ?? '').trim();
  if (!query) throw new Error('Type a question.');
  if (query.length > 500) throw new Error('Keep the question under 500 characters.');
  const period = r.period && isDate(r.period.from) && isDate(r.period.to) && r.period.from <= r.period.to ? { from: r.period.from, to: r.period.to } : null;
  const allowed = (Array.isArray(r.allowed_sources) ? r.allowed_sources : DEFAULT_SOURCES).filter(s => SOURCES.includes(s) && !LOCKED_OUT.includes(s));
  return { request_id: String(r.request_id || Math.random().toString(36).slice(2)), query, scope: r.scope === 'all' ? 'all' : 'own', period, allowed_sources: [...new Set(allowed)], locale: r.locale || 'en-EG' };
}

/** ContextBundle item {source_id, revision, timestamp, excerpt, computed_facts}. */
export function bundleItem(source_id, record, timestamp, excerpt, computed_facts = {}) {
  return { source_id, revision: revisionOf(record), timestamp: timestamp || null, excerpt: String(excerpt ?? '').slice(0, 160), computed_facts };
}
/** A short, stable fingerprint of a record: it changes whenever the record changes, so old answers are known to be stale. */
export function revisionOf(x) {
  const s = JSON.stringify(x ?? null); let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}
export const bundleRevision = bundle => revisionOf(bundle.map(b => b.source_id + '@' + b.revision));

/** AssistantResponse {answer, evidence_refs, assumptions, warnings, draft_actions}. Drops anything malformed. */
export function cleanResponse(r) {
  const strs = (a, n = 12) => (Array.isArray(a) ? a : []).filter(x => typeof x === 'string' && x.trim()).map(x => x.slice(0, 300)).slice(0, n);
  return {
    answer: String(r?.answer ?? '').slice(0, 1500),
    evidence_refs: [...new Set(strs(r?.evidence_refs, 60))],
    assumptions: strs(r?.assumptions), warnings: strs(r?.warnings),
    draft_actions: (Array.isArray(r?.draft_actions) ? r.draft_actions : []).filter(d => d && DRAFT_TYPES.includes(d.type) && typeof d.id === 'string').slice(0, 10)
  };
}
