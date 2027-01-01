// The sync engine's transport for the real database, through the Supabase client of the signed-in account.
// Not connected to the preview yet: the preview keeps using demo data until V2 is ready to replace V1.
export function supabaseTransport(sb) {
  const fail = e => { const err = new Error(e?.message || 'The account could not be reached.'); err.code = e?.code; return err; };
  return {
    async put(op) {
      const { data, error } = await sb.rpc('l27_put', { p_col: op.col, p_id: op.id, p_data: op.data, p_base_rev: op.base_rev, p_op: op.op_id, p_delete: !!op.delete });
      if (error) throw fail(error);
      return Array.isArray(data) ? data[0] : data;
    },
    async pull(since) {
      const rows = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await sb.from('l27_docs').select('col,id,data,rev,deleted_at,server_seq').gt('server_seq', since).order('server_seq').range(from, from + 999);
        if (error) throw fail(error);
        rows.push(...data); if (data.length < 1000) break;
      }
      return rows;
    },
  };
}
