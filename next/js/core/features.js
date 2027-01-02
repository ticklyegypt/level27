// V8 switches: one per version that lives on a test branch today. Each hides its screen and its entry button when
// off, and its records stay (they come back when it is on again). In the account every switch is off and can't be
// turned on until that version's checks pass on your own devices and the release config allows it (gates below).
// In the demo they start on, so each part can be tried on sample data, and can be switched off in You > Features.
export const FEATURES = [
  { key: 'ask', screen: 'intel', version: 'V3', name: 'Ask Level 27', about: 'Questions about your own records, answered on this device first.' },
  { key: 'connections', screen: 'connect', version: 'V4', name: 'Connections and imports', about: 'Statement imports and, later, calendar and backups you connect yourself.' },
  { key: 'agent', screen: 'agent', version: 'V5', name: 'Automations', about: 'Routines that ask before they act, with undo and an emergency stop.' },
  { key: 'whatIf', screen: 'sim', version: 'V6', name: 'What-ifs', about: 'Read-only what-if plans for money, time and career.' },
  { key: 'adapt', screen: 'adapt', version: 'V7', name: 'Fit it to me', about: 'Suggestions from your own patterns, applied only when you confirm.' },
];
const BY_SCREEN = Object.fromEntries(FEATURES.map(f => [f.screen, f]));
/** Whether the release allows a switch in the account at all. Nothing is allowed until a gate is opened in config. */
export const gateOpen = (key, cfg = globalThis.window?.L27_CONFIG) => cfg?.features?.[key] === true;
/** Is this part on? account: only when its gate is open and you turned it on; demo: on unless you turned it off. */
export function featureOn(key, { settings = {}, account = false, cfg } = {}) {
  const v = settings.features?.[key];
  return account ? gateOpen(key, cfg) && v === true : v !== false;
}
/** For the router: false when the screen belongs to a part that is off. Screens of no part are always shown. */
export function screenOn(screen, ctx) { const f = BY_SCREEN[screen]; return !f || featureOn(f.key, ctx); }
