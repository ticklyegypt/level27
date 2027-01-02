// The optional QR code on a printed page: an SVG of an app address only (see model.js appLink).
// The QR library is loaded from the app itself the first time it's needed.
export function qrSvg(text, lib = globalThis.qrcode) {
  if (!lib) return '';
  if (!/^https:\/\/[A-Za-z0-9.-]+(:\d+)?(\/[A-Za-z0-9._\/-]*)?#\/plan\/(day\/\d{4}-\d{2}-\d{2}|week|month)$/.test(text)) throw new Error('Only an app address can go in the QR code.');
  const q = lib(0, 'M'); q.addData(text); q.make();
  return q.createSvgTag({ cellSize: 2, margin: 0, scalable: true, alt: 'Opens this page in Level 27' });
}
export function loadQr() {
  if (globalThis.qrcode) return Promise.resolve(globalThis.qrcode);
  return new Promise((ok, no) => { const s = document.createElement('script'); s.src = new URL('../../vendor/qrcode/qrcode.js', import.meta.url).href; s.onload = () => ok(globalThis.qrcode); s.onerror = () => no(new Error('The QR code could not load.')); document.head.append(s); });
}
