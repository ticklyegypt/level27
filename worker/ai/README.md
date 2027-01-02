# Level 27 AI Worker (V3, not deployed)

Rewords the Ask screen's built-in answer with Cloudflare Workers AI (IBM Granite 4.0 H Micro; Llama 3.2 3B was retired by Cloudflare on 2026-11-20). The app checks every reply
(numbers, cited records, no actions, no health advice) and shows its own answer whenever anything is off, so the
built-in rules stay available at all times.

## Who may use it
Origin is only a filter, not a lock. Every request needs one of these, or it is refused before any AI call:
- **Previews:** your own key (Worker secret `PREVIEW_KEY`, 24+ characters), typed once into the preview's Ask
  settings ("Your AI key"). It is never in the page's code, so a copy of the page can't use your allowance.
- **Your account (later, after your yes):** your Supabase sign-in token. The Worker checks its signature against your
  project's published keys (or the legacy HS256 secret), its expiry, that it is for signed-in users of your project,
  and that the user id is yours (`ALLOWED_USER_ID`).
With neither set up, everything is refused.

## Hard $0
1. **Free plan only.** On the Workers Free plan, Workers AI allows 10,000 Neurons a day and refuses use beyond that.
   Don't add a payment method. To check: dashboard, Workers & Pages, Plans shows "Free", and Manage Account,
   Billing, Subscriptions lists nothing paid.
2. **Its own budget.** One Durable Object (SQLite, Free plan) counts each day. It handles requests one at a time, so a
   burst can't pass the limit. It reserves a worst-case cost before each call and settles to the real cost after.
   Limits: 6,000 Neurons and 150 calls a day, 10 calls a minute; the code never allows more than 9,000 Neurons.
3. **`GET /usage`** (with your key) shows today's calls, Neurons and average time.

## Tests
- `node --test next/test/app/ai-worker.test.mjs`: 16 checks: keys and tokens (expired, other user, other project,
  anon key, changed after signing, unsigned, unknown key), a 200-request burst against a 150-call day (exactly 150 pass;
  a plain read-then-write counter goes over), Neuron and per-minute caps, outages, quota, bad replies.
- `node --test next/test/app/ai-e2e.test.mjs`: 6 checks of the Ask assistant against this Worker code: accuracy
  against the built-in answers, invented numbers and claimed actions replaced, what is sent (no health fields or day
  notes, turned-off sources left out), local-only sends nothing.
The Durable Object is stood in by code that handles one call at a time; a burst test on Cloudflare itself is still due.
