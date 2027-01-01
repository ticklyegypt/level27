# Level 27 AI Worker (V3, not deployed)

Rewords the Ask screen's built-in answer with Cloudflare Workers AI (Llama 3.2 3B). The app checks every reply
(numbers, cited records, no actions, no health advice) and shows its own answer whenever anything is off, so the
built-in rules stay available at all times.

## Hard $0
1. **Free plan only.** On the Workers Free plan, Workers AI allows 10,000 Neurons a day and refuses use beyond
   that; more needs the paid plan (Cloudflare's pricing page, checked Jan 1, 2027). Don't add a payment method.
2. **Its own budget.** The Worker counts Neurons in KV with a worst-case estimate before each call and refuses past
   6,000 a day or 150 calls (settings in `wrangler.toml`). A typical question costs about 13 Neurons.
3. **Only your site.** Requests from any other website are refused.

## Your steps
1. Cloudflare dashboard → Workers & Pages → KV → create a namespace `level27-ai-budget`; put its id in `wrangler.toml`.
2. Deploy from this folder with `npx wrangler deploy` (signed in to your Cloudflare account), or paste `worker.js`
   into a new Worker in the dashboard and add the **AI** binding (`AI`) and the KV binding (`BUDGET`).
3. Send me the Worker's address. For the preview it goes in the Pages setting `PREVIEW_AI_URL`; for the account,
   in `config.js` as `aiUrl` (a production change, so it waits for your yes).

Tests: `node --test next/test/app/ai-worker.test.mjs` (10 checks with a fake AI and a fake KV).
