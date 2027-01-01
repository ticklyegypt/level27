// Root entry point. Keep the original URL and PWA shortcut working.
// Never forward the old password-bearing link or setup payload.
(() => {
  const hash = location.hash;
  const target = new URL(hash === '#demo' ? './next/#demo' : './next/live.html', location.href);
  // Supabase email links may return the implicit auth callback to the allowed root URL.
  // Hand it to the same-origin authenticated SDK, not to any third party.
  if (hash !== '#demo') {
    const params = new URLSearchParams(hash.slice(1));
    if (params.has('access_token') && params.has('refresh_token') || params.has('error_description') && params.has('error')) target.hash = hash;
    else if (/^#\/(today|plan|body|money|you)(\/[^#?]*)?$/.test(hash)) target.hash = hash;
  }
  location.replace(target.href);
})();
