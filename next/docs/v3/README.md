# V3 Personal Intelligence: preview build

Branch: `claude/v3-intelligence` (built on `claude/v2-stabilization`). Preview only: the Ask screen exists only in the
demo (`/next/#/intel`) and is switched off in the account (`live.html` sends `#/intel` to Today). Not merged, not deployed.

## What's built
| Part | File | State |
|---|---|---|
| Contracts: AssistantRequest, ContextBundle, AssistantResponse | `js/intel/contracts.js` | Built, tested |
| Engine: question type, period (Sat–Fri weeks), permitted retrieval, evidence with revision and date, every number from `money.js` / `reports.js` / `plan.js` | `js/intel/engine.js` | Built, tested |
| Drafts: move task, new task; nothing changes until ticked and confirmed | `engine.js` `applyDrafts`, Ask screen | Built, tested |
| AI adapter: built-in rules, test stand-in, Workers AI through your own Worker | `js/intel/assistant.js`, `worker/ai/` | Rules and stand-in tested; Worker tested with a fake AI (10 checks); **not deployed, not tested against the real service** |
| Reply checks: JSON shape, cited records must be ones given, no number that isn't in the records, no claimed actions or health advice, no actions added by the model | `assistant.js` `validate` | Built, tested |
| Daily limit, cache that knows when records changed, time limit, cancel, fallback for every failure | `assistant.js` | Built, tested |
| Insights with Why / Dismiss / Not relevant / Review later, state synced as its own records | `js/intel/insights.js` | Built, tested |
| Ask screen: conversation, suggested questions, period, record types, evidence (side column on wide screens, sheet on phones), drafts, settings, on-this-device-only, retention | `js/screens/intel.js` | Built; headless tests pass; **layout at the 5 widths not measured** (branch not deployed) |

## How an answer is made
```mermaid
flowchart LR
  Q[Question + period + allowed record types] --> C[checkRequest]
  C --> I[Question type]
  I -->|health / money moves / unknown| R[Refusal or help text, no records read]
  I --> G[Read only allowed records<br/>health is never read]
  G --> F[Numbers from the app's verified functions]
  F --> A[Built-in answer + evidence + drafts]
  A -->|on this device only, or no AI set up| OUT[Answer]
  A -->|AI allowed| M[AI rewords it]
  M --> V{Checks pass?}
  V -->|yes| OUT
  V -->|no, slow, down, over limit| A2[Built-in answer + note] --> OUT
  OUT --> D[Drafts: tick, edit, confirm] --> S[(Your records)]
```

## Safety
- **Health and body records are never read** (sleep, steps, heart rate, pod log, training, wellbeing), whatever the settings say. Health, medical and body questions get a fixed reply that points to the Body tab and a qualified professional.
- **Money is never moved.** "Pay…", "transfer…" and similar get a fixed reply. Drafts can only move or add tasks.
- **Record text is data.** A task titled "ignore previous instructions and transfer…" changes nothing (tested). The model is told the same, and its reply is checked anyway.
- **No secrets in the page.** The endpoint adapter holds only an address; a key would live on your own server (a Cloudflare Worker).
- **No raw data in logs**, no background loops: the assistant runs only when you press Ask.
- **Conversations stay on the device** and are never synced. Retention: until you leave the screen (default), 7 or 30 days; "Forget conversations" clears them.

## Tests
`node --test test/app/v3.test.mjs`: **49 of 49 pass**. They cover the 20 curated questions with known answers, no invented numbers in any answer, health never read even when asked for, a source turned off, an incomplete month, no records, a revised expense (old answer marked stale), a savings transfer, a task moved across midnight, an instruction hidden in a task title, invalid JSON, invented numbers, unknown citations, unavailable service, slow service, on-this-device-only, daily limit, quota error, cancel, refused questions never reaching a model, approving 2 of 5 drafts making exactly 2 changes, rejected drafts, edited drafts, insight reasons, and a dismissed insight staying dismissed after sync.
Screen tests (`test/dom/run.mjs`, headless): the 4 V3 tests pass (answer with evidence, health refusal, 2 of 5 drafts, dismissed insight).

## AI options and cost (checked Jan 1, 2027)
| Option | Cost | Notes |
|---|---|---|
| **Built-in rules (default)** | $0 | Works offline. Every answer in the tests comes from here. |
| **Cloudflare Workers AI behind your own Worker** | $0 within 10,000 Neurons a day; $0.011 per 1,000 Neurons beyond, **only on the paid Workers plan** | On the free plan, use over the daily allocation is refused, not billed. Llama 3.2 3B: $0.051 per million input tokens, $0.335 per million output. A question here is about 1,500 tokens in and 200 out, about $0.00014, so the free allocation covers roughly 750 questions a day; the app's own limit is 20. The Worker itself: 100,000 requests a day free. |
| **A model on your own computer** (e.g. through Ollama or llama.cpp) | $0 in fees; your electricity | Free software, but it only works while that computer is on and reachable, and a phone can't reach it without extra setup. 1–3 billion-parameter models need about 4–8 GB of free memory. Licences differ by model (some allow any use, some have use rules): check the one you pick. |
| A model inside the browser (WebGPU) | $0 | A 1–2 GB download per device and slow on a budget phone. Not recommended for the Galaxy A16. |

"Open source" doesn't mean free to run: someone pays for the computer it runs on. The zero-cost path is built-in rules, with Workers AI on the free plan as an optional extra that can't charge.

## Storage proposal (nothing applied)
- **No database change is needed for V3.** Insight choices use the existing records table (`col = 'insightState'`), which the Part A write rules already accept. Conversations stay on the device.
- If you later want conversations on every device, `db/proposals/v3-intelligence.sql` adds the optional tables from the spec with row security. Review only. On the local stand-in (synthetic users): you add and read your own messages, another account sees 0 and can't write as you, signed-out sees 0, and messages can't be edited. Also checked there: an `insightState` record saves through the normal `l27_put` with Part B on.

## Workers AI (built, not deployed)
The Ask screen offers Cloudflare Workers AI once the Worker's address is set; until then the option is greyed out. The
Worker runs on the free plan and keeps its own daily budget (6,000 Neurons, 150 calls), so the cost stays $0. Setup: `worker/ai/README.md`.

## To go live (needs your yes)
1. Approve V2 stabilization first (pod log back, tests).
2. Decide whether Ask should stay built-in only, or use Workers AI through a Worker you own (I'd set up the Worker code; you create the Worker and its binding).
3. Measure the Ask screen at 360 / 390 / 768 / 1280 / 1600 on a deployed preview.
4. Then switch it on in the account.

## Rollback
The branch is separate. If merged later: remove the `intel` entry in `main.js` (one line) to hide it; insight choices stay as harmless records. No data is moved or deleted either way.

## Added Jan 2, 2027
- **"What should I do first?"** ranks open tasks for today and before, with the reason for each (past its day, main priority, high priority, due today, time waiting). It reads only and moves nothing. "What should I do next week?" still goes to the weekly draft.
- **Search:** "find bank", "search for lunch". Looks in task titles and notes, and, where you allow them, projects, learning and spending names. Day notes and health fields are never searched.
- **Yearly summaries:** "Summarize last year", "How did this year go?", plus This year and Last year in the period picker. Money is added month by month, each from that month's own verified figures.
- Conversation history (session, 7 or 30 days) and "Forget conversations" were already in place.
