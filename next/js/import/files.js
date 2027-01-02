// V4: statements as Excel (.xlsx) or text PDF, read on this device and turned into the same comma-separated text
// the bank import already checks. So Excel and PDF rows go through exactly the same rules as a CSV: the same
// columns, duplicate checks, unticked money in, preview and undo. Nothing is uploaded; the PDF reader loads only
// when you pick a PDF.
// A line break inside a cell becomes a space, because the statement reader takes one line per row.
const q = v => { const s = String(v ?? '').replace(/\s*[\r\n]+\s*/g, ' '); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
/** Rows of cells as CSV text. */
export const toCsv = rows => rows.map(r => r.map(q).join(',')).join('\n');
/** The kind of statement file from its name: 'csv' | 'xlsx' | 'pdf' | null. */
export function kindOf(name = '') { const n = String(name).toLowerCase(); return /\.(csv|txt)$/.test(n) ? 'csv' : n.endsWith('.xlsx') ? 'xlsx' : n.endsWith('.pdf') ? 'pdf' : null; }
/** Statement text from a picked file, or throws with a plain reason. */
export async function statementText(file, { readXlsx, readPdf } = {}) {
  const kind = kindOf(file.name);
  if (kind === 'csv' || kind === null) return file.text();
  const buf = new Uint8Array(await file.arrayBuffer());
  if (kind === 'xlsx') { const rx = readXlsx || (await import('./xlsx.js')).readXlsx; return toCsv(await rx(buf)); }
  const rp = readPdf || (await import('./pdf.js')).readPdf, g = await rp(buf);
  if (!g.rows.length || g.header < 0) throw new Error('No table was found in this PDF. A scanned PDF (a picture of the pages) has no text to read; a CSV or Excel file from your bank works instead.');
  return toCsv(g.rows);
}
