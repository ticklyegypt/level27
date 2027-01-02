// Read the first sheet of an Excel file (.xlsx) into rows of text, on the device, with no library and no upload.
// An .xlsx file is a zip of XML files; this reads the zip with the browser's own decompression, then the sheet's
// cells, shared text and date formats. Old .xls files (before 2007) and password-protected files aren't read.
const td = new TextDecoder();
export const MAX_UNZIPPED = 40e6; // a real statement sheet is far smaller; this stops a file built to expand without end
async function inflateRaw(bytes, max = MAX_UNZIPPED) {
  const r = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await r.read(); if (done) break; n += value.length;
    if (n > max) { await r.cancel(); throw new Error('This Excel file is too large to read here. Export a shorter period.'); } parts.push(value); }
  const out = new Uint8Array(n); let o = 0; for (const v of parts) { out.set(v, o); o += v.length; } return out;
}
/** The files inside a zip, as {name: Uint8Array}. Only what's needed here: stored and deflated entries. */
export async function unzip(buf, want = () => true) {
  const u8 = new Uint8Array(buf), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1; for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('This isn\u2019t an Excel file (.xlsx).');
  const n = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true); const out = {};
  for (let k = 0; k < n; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('The file is damaged.');
    const flags = dv.getUint16(p + 8, true), method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = td.decode(u8.subarray(p + 46, p + 46 + nlen)); p += 46 + nlen + xlen + clen;
    if (!want(name)) continue;
    if (flags & 1) throw new Error('This Excel file is password-protected. Save a copy without a password, then try again.');
    const lh = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true), data = u8.subarray(lh, lh + csize);
    out[name] = method === 0 ? data : method === 8 ? await inflateRaw(data) : (() => { throw new Error('This Excel file uses an unusual compression.'); })();
  }
  return out;
}
const ent = s => s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[e.toLowerCase()]);
const texts = xml => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m => ent(m[1])).join('');
const col = ref => { let n = 0; for (const ch of ref.replace(/\d+/g, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
const DATE_FMT = new Set([14, 15, 16, 17, 22, 27, 30, 36, 45, 46, 47, 50, 57]);
/** Excel counts days from 1899-12-30 (this absorbs its 1900 leap-year mistake for every date after Feb 1900). */
export const serialToISO = v => { const d = new Date(Date.UTC(1899, 11, 30) + Math.round(+v * 864e5)); return d.toISOString().slice(0, 10); };

/** Rows of the first sheet as arrays of text. Dates come out as YYYY-MM-DD; numbers as written. */
export async function readXlsx(buf) {
  const files = await unzip(buf, n => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|styles\.xml|worksheets\/[^/]+\.xml)$/.test(n));
  const get = n => files[n] ? td.decode(files[n]) : '';
  const wb = get('xl/workbook.xml'); if (!wb) throw new Error('This isn\u2019t an Excel file (.xlsx).');
  const first = /<sheet\b[^>]*\br:id="([^"]+)"/.exec(wb)?.[1], rels = get('xl/_rels/workbook.xml.rels');
  const target = first && new RegExp(`<Relationship\\b[^>]*Id="${first}"[^>]*Target="([^"]+)"`).exec(rels)?.[1] || new RegExp(`Target="([^"]+)"[^>]*Id="${first}"`).exec(rels)?.[1];
  const path = target ? (target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.\//, '')) : Object.keys(files).find(n => n.startsWith('xl/worksheets/'));
  const sheet = get(path); if (!sheet) throw new Error('The workbook has no sheet to read.');
  const shared = [...get('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => texts(m[1]));
  const st = get('xl/styles.xml'), custom = new Map([...st.matchAll(/<numFmt\b[^>]*numFmtId="(\d+)"[^>]*formatCode="([^"]*)"/g)].map(m => [+m[1], ent(m[2])]));
  const xfs = [...(/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(st)?.[1] || '').matchAll(/<xf\b[^>]*numFmtId="(\d+)"/g)].map(m => +m[1]);
  const isDate = s => { const f = xfs[s]; if (f == null) return false; if (DATE_FMT.has(f)) return true; const c = custom.get(f); return !!c && /[dy]/i.test(c.replace(/\[[^\]]*\]|"[^"]*"/g, '')) && !/^[#0.,%]+$/.test(c); };
  const rows = [];
  for (const rm of sheet.matchAll(/<row\b[^>]*?(?:\br="(\d+)")?[^>]*>([\s\S]*?)<\/row>/g)) {
    const row = [];
    for (const cm of rm[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const a = cm[1], inner = cm[2] || '', ref = /\br="([A-Z]+\d+)"/.exec(a)?.[1], t = /\bt="(\w+)"/.exec(a)?.[1], s = +(/\bs="(\d+)"/.exec(a)?.[1] ?? -1);
      const v = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1];
      let val = t === 's' ? shared[+v] ?? '' : t === 'inlineStr' ? texts(inner) : t === 'b' ? (v === '1' ? 'TRUE' : 'FALSE') : v != null ? ent(v) : '';
      if ((!t || t === 'n') && v != null && isDate(s)) val = serialToISO(v);
      row[ref ? col(ref) : row.length] = val;
    }
    rows.push(Array.from(row, x => x ?? ''));
  }
  return rows.filter(r => r.some(x => String(x).trim()));
}
