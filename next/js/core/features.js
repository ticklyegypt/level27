// Switches for the parts that arrive after V2. This release has one: Ask (V3). Switching it off hides its screen and
// its entry buttons; its records (insight choices) stay and come back when it is on.
// In the account a part is on only when the release config opens its gate (config.js: features.ask = true); you can
// then switch it off and on again in You > Features. In the demo it starts on.
export const FEATURES = [
  { key: 'ask', screen: 'intel', version: 'V3', name: 'Ask Level 27', about: 'Questions about your own records, answered on this device. Nothing is sent unless you turn on the AI.' },
];
const BY_SCREEN = Object.fromEntries(FEATURES.map(f => [f.screen, f]));
export const gateOpen = (key, cfg = globalThis.window?.L27_CONFIG) => cfg?.features?.[key] === true;
/** account: on when its gate is open and you haven't switched it off; demo: on unless you switched it off. */
export function featureOn(key, { settings = {}, account = false, cfg } = {}) {
  const v = settings.features?.[key];
  return account ? gateOpen(key, cfg) && v !== false : v !== false;
}
export function screenOn(screen, ctx) { const f = BY_SCREEN[screen]; return !f || featureOn(f.key, ctx); }
