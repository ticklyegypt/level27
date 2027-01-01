# Isolated previews on Cloudflare Pages (prepared, not set up)

Each development branch gets its own preview address, with **sample data only**. The account entry, the Supabase
settings and the server functions are left out of the build, and every page is served with `connect-src 'none'`, so a
preview can't reach your account or any other service. Search engines are told not to index it.

## Your steps (Cloudflare dashboard, free plan)
1. Workers & Pages → Create → Pages → **Connect to Git** → choose `ticklyegypt/level27`.
2. Production branch: **`preview-home`** (a branch that doesn't exist yet, so nothing is published as "production").
3. Build command: `node preview/build.mjs` · Build output directory: `preview-dist` · no environment variables.
4. Settings → Builds → Branch control: **Include** preview branches matching `claude/*` only.
5. Optional, to keep previews private: Zero Trust → Access → add an application for `*.<project>.pages.dev` allowing only your email (free for small teams).
6. Tell me the project's `pages.dev` name. I can then open each branch's preview and run the layout check at the 5 widths.

Branch addresses look like `claude-v3-intelligence.<project>.pages.dev` (Cloudflare turns `/` into `-`).

## Optional: Workers AI in the preview
Set the environment variable `PREVIEW_AI_URL` to your AI Worker's https address (see `worker/ai/README.md`). The build then
allows the preview to call that one address and nothing else. Without it, the Ask screen uses its built-in answers.

## Limits (Cloudflare's page, checked Jan 1, 2027)
Free plan: 500 builds a month, 1 at a time, up to 20,000 files per site, 25 MiB per file. This repo's preview is
under 100 files and each push is one build, so normal use stays far inside that. The page lists limits, not
prices; I couldn't confirm what happens past them, so the plan is to stay far below. Nothing here needs billing.

## What the build checks
It refuses to finish if any output file is `live.html` or `config.js`, or an HTML page mentions the Supabase address.
