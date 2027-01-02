// Level 27 sync settings. This is Supabase's public "publishable" key:
// it is meant to sit in a web page, and row level security keeps each person's rows private.
window.L27_CONFIG = {
  url: 'https://dzqomqvycernyvigxost.supabase.co',
  key: 'sb_publishable_MHsT31OQWaaohFRN9NjWsw_fy-P-ptD',
  // The updated reminder service (l27-push with V2 settings) is deployed, so reminder times and on/off are editable.
  pushV2: true,
  // V3: Ask Level 27 is open in the account (built-in answers on this device; no AI address is set, so nothing is sent).
  features: { ask: true }
};
