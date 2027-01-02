# V8 intelligence: interchangeable AI providers, voice and automations (design, Jan 2, 2027)

This plan lets Level 27 use more than one AI service (Cloudflare Workers AI today, a local Ollama model on your
computer later) through one small contract, and prepares voice input, spoken answers and automations, with no new
dependencies. **Nothing here needs you to install anything yet.** Cloudflare Workers AI stays the default and keeps
working as it does now. The built-in rules stay the answer whenever anything is off.

Status words used below: **designed** (in this file only), **written** (code on `claude/v8-architecture`),
**tested** (automated checks on made-up data, no network), **unverified** (not tried against a real service or device;
check at install time).

| Piece | Status |
|---|---|
| Provider contract, registry, selection, privacy gate, budget, router (`next/js/intel/providers.js`) | written, tested (11 checks) |
| Workers AI adapter (wraps the existing `endpointProvider` call to the `level27-ai` Worker) | written, tested with a stand-in fetch |
| Ollama adapter (off by default, this computer only) | written, tested with a stand-in fetch; unverified against a real Ollama |
| Voice support check and opt-in rule (`voiceSupport`, `voiceMode`) | written, tested; no microphone code |
| Ask screen using the router (every AI call passes the privacy gate and the daily count) | written, tested (1 source check; the Chrome V3 tests still pass) |
| Settings show where each service runs, and each answer says which service answered (step 2) | written, tested (1 source check) |
| Spoken answers (step 3): off by default, a Read aloud button per answer, a voice on this device only, answer text only (`pickLocalVoice`, `speechText`) | written, tested (3 checks); unverified on your phone and PC voices |
| Voice input (step 4): off by default; on-device listening when the browser offers it; the browser's speech service only after its own tick; the words only fill the question box | written, tested (1 source check); unverified on your devices |
| Automation rewording | designed |
| The Worker, its budget and caps | unchanged |

## 1. What stays exactly as it is
- `engine.js` makes every answer first, on the device, from your records. A provider may only **reword** it.
- `contracts.js` (request, evidence bundle, response) is the payload for every provider.
- `assistant.js` `validate()` checks every reply: no numbers that are not in your records, only evidence it was given,
  no medical or body advice, no claims of having paid or changed anything, no actions of its own. A reply that fails is
  replaced by the built-in answer with a note.
- The `level27-ai` Worker (`@cf/ibm-granite/granite-4.0-h-micro`), its sign-in check (preview key or your verified
  Supabase sign-in), its Durable Object budget (6,000 Neurons, 150 calls a day, 10 a minute) and fail-closed behaviour.
- Local-only mode is on by default. Health, transaction, wallet and unsupported questions, wallet rows and imported bank
  rows never go to an AI service. V5 automations still ask before any change to your records, and nothing moves money.

The only change to existing code on this branch: `assistant.js` now passes `intent`, `purpose` and `imported` to the
provider call (so the router can re-check privacy), shows which provider actually answered, allows a provider to ask for
a longer timeout (a local model loading), and treats a router refusal as the built-in answer. The Ask screen is not
changed yet, so the app behaves as before. All 28 test files pass.

## 2. The provider contract
Every provider is one plain object (`defineProvider` fills the defaults and refuses a malformed one):

```
{ id, name,
  scope: 'device' | 'computer' | 'cloud',          // where your records go when it is used
  capabilities: { chat, stream, json, vision, speechIn, speechOut },
  limits: { timeoutMs, perDay, maxEvidence },
  enabled,                                           // false unless you switched it on
  available(),                                       // can it be reached now (address set, model named...)
  complete({ system, question, local, bundle, signal, intent, purpose }) -> { answer, evidence_refs, assumptions, warnings } }
```
- The payload is the existing contract: the system rules, your question, the built-in answer (`draft`) and the
  evidence bundle (only `source_id, timestamp, excerpt, computed_facts` of each item are sent).
- Errors carry a code: `auth`, `quota`, `unavailable`, `timeout`. Any error means the built-in answer.
- A provider never returns actions. If it tries, `validate()` refuses the reply.
- Speech providers (later) use the same object with `speechIn`/`speechOut` and `transcribe()` / `speak()` in place of
  `complete()`, under the same scope rules.

## 3. Registry and selection order
`createRegistry()` holds the providers (`workers`, later `ollama`; `local` is the built-in engine and cannot be
replaced). `selectProvider()` decides, in this order:
1. **Privacy gate** (below). If it refuses, the built-in engine answers and nothing is sent.
2. **Your choice** (`prefs.choice`). No choice, or "built-in rules", means the engine.
3. **Fallbacks you listed** (`prefs.fallbacks`, empty by default). A fallback may never be wider in scope than your
   choice: if you chose Ollama on this computer, the app will not quietly fall back to the cloud.
4. Each candidate must be **switched on**, **available**, have the **capabilities** needed (`chat` and `json` for Ask),
   and be within its **daily budget**.
5. If none qualifies: the **built-in engine**.

`createRouter()` wraps this as one provider, so the Ask screen can pass it to `createAssistant` exactly where it passes
a provider today. The router applies the picked provider's own timeout and evidence cap, counts its use, and turns every
failure into a coded error.

**Workers AI stays the default** because it is the only provider registered with `enabled` when its Worker address is
set, and the Ask screen's existing choice (`workers`) maps onto it one to one. Ollama is registered only if you switch
it on, on that computer.

## 4. Privacy, enforced once for every provider
`privacyGate()` runs inside the router for every provider, in addition to the assistant's own earlier checks:
- local-only mode on;
- intents `medical`, `transaction`, `unsupported`, `wallets` (answered on the device only);
- evidence of kinds `wallet`, `import`, `health`, `body` (the part of `source_id` before `:`);
- an answer resting on imported bank rows (`imported`, from `restsOnImported`);
- an automation run, unless you allowed AI for automations (`allowInAutomations`, off by default).

This list applies to the local Ollama provider too. A model on your computer is more private than the cloud, but the
rule you set ("imports and wallet figures stay on the device") is kept as written; widening it for a local model would
be a separate yes from you later.

Keys: the app never holds an AI key for the cloud. The Worker holds Workers AI access; the app sends your sign-in token
(account) or your own preview key (previews). Ollama needs no key; it is protected by listening on this computer only,
by `OLLAMA_ORIGINS` and by the browser's local-network permission.

## 5. Budgets and failures
- Per provider, per day, counted on the device (`createBudget`): Workers 20 Ask answers a day (as today), Ollama 200
  (no cost, the cap only keeps the computer from running hot). The Worker's own server-side caps stay the real limit
  for the cloud.
- Timeouts: Workers 8 s (as today); Ollama 30 s, because the first answer loads the model into memory.
- Every failure (error, refusal, timeout, limit, a reply that fails the checks) shows the built-in answer with a short
  note. There is no retry loop and nothing is queued to send later.

## 6. Local Ollama: how it would plug in (not needed yet)
Ollama serves an HTTP API on `http://localhost:11434` (it binds `127.0.0.1:11434` by default). The adapter calls
`POST /api/chat` with `stream: false`, a JSON schema in `format` for the reply shape, `temperature 0.2`, at most 300
output tokens and the same `{question, draft, evidence}` payload the Worker receives. `GET /api/version` and
`GET /api/tags` are used only by a manual "Test connection" check. The adapter refuses any address that is not this
computer (`localhost`, `127.0.0.1`, `[::1]`), so a mistake cannot send your records across the network.

### The problem: an https app talking to a program on http://localhost
1. **Cross-origin (CORS).** Ollama accepts browser requests only from its own local origins by default; other origins
   must be added with `OLLAMA_ORIGINS`. Without it, Ollama answers 403 and the app shows the built-in answer.
2. **Mixed content.** The app is served over https. Chrome, Edge and Firefox generally treat `http://localhost` /
   `http://127.0.0.1` as trustworthy, so the call is allowed (check at install time); **Safari has historically blocked it** (check at install
   time). So the local model is for Chrome or Edge on a computer.
3. **Local Network Access.** Since Chrome 142, a public site reaching your computer's own addresses (loopback) needs
   your permission; Chrome shows a prompt the first time. You allow it once for the Level 27 address.
4. **Phone.** `localhost` on the phone is the phone, not your PC. Reaching the PC over Wi-Fi would mean opening Ollama
   to your network, so it is not offered. The Ollama choice is kept per device and not synced; the phone keeps Workers
   AI or the built-in rules.

### Options considered
| Option | Extra software | Works from the live https app | Risk | Verdict |
|---|---|---|---|---|
| A. Ollama direct, `OLLAMA_ORIGINS` set to the Level 27 address only, Chrome/Edge, allow the local-network prompt once | none beyond Ollama | yes (Chrome/Edge) | any page on the Level 27 address can ask the model; no other site can | **chosen** |
| B. A tiny local helper (a small server in front of Ollama that adds CORS and a secret) | one more program to install, start and update | yes | more moving parts; a second thing that listens | only if A fails on your browser |
| C. A desktop wrapper (Electron/Tauri) around the app | a large new dependency and build | yes | new code to sign and update | rejected: the PC app is an installed PWA in Chrome, which follows the same rules as A |
| D. `OLLAMA_ORIGINS=*` or binding Ollama to `0.0.0.0` | none | yes | any website, or anyone on the Wi-Fi, could use your model | never |

Option A adds nothing to the app and nothing to maintain, keeps the model reachable only from this computer and only
from the Level 27 address, and fails safely (403 or no permission means the built-in answer).

### Which models fit
The job is small: reword a short built-in answer into JSON, keeping every number. A small instruct model is enough.
Sizes are Ollama download sizes (4-bit by default), read from ollama.com/library on Jan 2, 2027; **exact tags and
versions must be checked at install time**, newer families may exist (Gemma 4 and Qwen 3.6 are already listed).

| Family | Tag | Download | Fits |
|---|---|---|---|
| Gemma 3 (Google) | `gemma3:1b` | 0.8 GB | any laptop; weak at keeping JSON |
| Gemma 3 | `gemma3:4b` | 3.4 GB | ordinary laptop, 8 GB RAM, CPU only is fine for short answers |
| Qwen 3.5 (Alibaba) | `qwen3.5:4b` | 3.3 to 4.0 GB | ordinary laptop, 8 GB RAM; has a thinking mode, send `think: false` |
| DeepSeek-R1 (distilled on Qwen/Llama) | `deepseek-r1:1.5b` / `:8b` | 1.1 / 5.2 GB | reasoning models: slower, long thinking output, not suited to rewording; for experiments only |
| Qwen 3.5 | `qwen3.5:9b` | 6.6 to 7.6 GB | 16 GB RAM, or a GPU with 8 GB VRAM |
| Gemma 3 | `gemma3:12b` | 8.2 GB | 16 GB RAM (tight) or a GPU with 12 GB VRAM |
| DeepSeek-R1 | `deepseek-r1:14b` | 9.0 GB | 16 GB+ RAM or 12 GB VRAM |
| Gemma 3 / Qwen 3.5 / DeepSeek-R1 | `gemma3:27b`, `qwen3.5:27b`, `deepseek-r1:32b` | 17 to 20 GB | a GPU with 24 GB VRAM, or 32 GB+ RAM (Apple unified memory counts); not needed for Level 27 |

Recommendation when the time comes: start with **one 4B model** (`gemma3:4b` or `qwen3.5:4b`) and keep the one that
passes more of the existing made-up question set (`ai-e2e` samples) through `validate()`.

### Hardware (estimates; check at install time)
- Memory: roughly the download size plus 1 to 2 GB for the conversation and the program. 8 GB RAM for a 4B model,
  16 GB for 8 to 14B. With a GPU, the model should fit in its VRAM to be fast.
- Disk: the model size, plus at least 4 GB for Ollama itself on Windows.
- Systems (from Ollama's docs): Windows 10 22H2 or newer (NVIDIA driver 551.61+ or a recent AMD driver for GPU use);
  macOS 14 Sonoma or newer (Apple M-series uses CPU and GPU; Intel Macs CPU only); Linux with systemd.
- Speed: a 4B model on a laptop CPU typically takes a few seconds for a short reply; the first reply after a pause is
  slower while the model loads (unverified on your machine).

### Expected costs
- Software: Ollama is free; the models are free to download. Each model has its own licence (Gemma's terms, Qwen's and
  DeepSeek's licences); read it at install time.
- No subscriptions, no accounts, no API charges.
- Electricity only. Estimate it yourself: extra watts while answering × seconds per answer × answers a day.
  Example: 45 W extra × 10 s × 50 answers a day ≈ 6 Wh a day ≈ 0.2 kWh a month. Multiply by your per-kWh tariff.
  The model stays loaded for 5 minutes after the last answer (`keep_alive`), then frees memory.

### Install steps (NOT NEEDED YET; only when you ask for local AI)
Replace the address below with the exact Level 27 address you use (and add a preview address, comma-separated, only if
you test there). Never use `*`.

**Windows**
1. Download `OllamaSetup.exe` from the official site, https://ollama.com/download, and run it (no administrator rights needed).
2. Quit Ollama from the system tray.
3. Start menu > "Edit environment variables for your account" > New: name `OLLAMA_ORIGINS`, value
   `https://level27.ticklyegypt.com` > OK.
4. Start Ollama again from the Start menu.
5. In PowerShell: `ollama pull gemma3:4b` (check the tag first).
6. Test: `curl.exe http://localhost:11434/api/version` then
   `curl.exe -i -H "Origin: https://level27.ticklyegypt.com" http://localhost:11434/api/tags` (expect 200 and an
   `Access-Control-Allow-Origin` header) and `curl.exe -i -H "Origin: https://example.com" http://localhost:11434/api/tags` (expect 403).

**macOS**
1. Download from https://ollama.com/download, open `Ollama.dmg`, drag Ollama to Applications, open it.
2. In Terminal: `launchctl setenv OLLAMA_ORIGINS "https://level27.ticklyegypt.com"`, then quit and reopen Ollama.
   (This setting may need repeating after a restart; check at install time.)
3. `ollama pull gemma3:4b`
4. Test with the same three `curl` commands (plain `curl`).

**Linux**
1. `curl -fsSL https://ollama.com/install.sh | sh` (the official installer; you can download and read it first).
2. `sudo systemctl edit ollama` and add:
   ```
   [Service]
   Environment="OLLAMA_ORIGINS=https://level27.ticklyegypt.com"
   ```
3. `sudo systemctl daemon-reload && sudo systemctl restart ollama`
4. `ollama pull gemma3:4b`, then the same `curl` tests.

**Then, in Level 27 on that computer (Chrome or Edge):** Ask settings > AI service > "Ollama on this computer", type
the model name, press Test connection, allow Chrome's local-network prompt, and try a sample question. To undo: switch
the choice back, or uninstall Ollama; nothing in your records changes.

## 7. Voice (designed; zero-dependency first step)
Both directions use the browser's built-in **Web Speech API**; nothing is added to the app.

**Spoken answers (speech out).** `speechSynthesis` reads the checked answer text only (never the evidence list). Off by
default, with a stop button. Prefer a voice marked `localService` (spoken on the device); some browser voices are
produced online. Available voices, including Arabic, differ by system (check on each device).

**Voice input (speech in).**
- Where recognition runs is the browser's choice. Chrome's standard recognition **sends your audio to Google's servers**
  and does not work offline. So it is off by default and needs its own yes ("the browser's speech service may send
  your audio to its maker"), separate from turning voice on (`voiceMode` enforces this; tested).
- On-device recognition: newer Chrome/Edge offer `processLocally = true` with a one-time language pack
  (`SpeechRecognition.available()` / `install()`); caniuse lists it from Chrome 139. Used without the extra yes when the
  pack is ready. Safari does not offer it (as listed).
- Support differs: Chrome, Edge and Safari have recognition (some only under the `webkitSpeechRecognition` name); caniuse lists Firefox
  support only from version 160, so older Firefox has none. The app checks for the feature and hides the microphone
  where it is missing.
- Same request path: the transcript fills the question box, you read or edit it, and you press Ask. It then goes through
  the engine, privacy gate, router and checks like typed text. Voice never confirms an action; drafts still need a tap.
- Later, fully on your computer: a local speech-to-text server such as whisper.cpp, or Piper for speech, plugged in as a
  provider with `speechIn`/`speechOut` and `scope: 'computer'` (future; check tools and install steps at that time).

## 8. Automations (V5) through the same interface
- V5 stays deterministic: briefings, reminders and plans are built from your records by `agent/engine.js`.
- Optionally (off by default, `allowInAutomations`), a briefing can be reworded by calling the same
  `assistant.ask({ query, purpose: 'automation' })`; the router refuses unless you allowed it, and the same checks apply.
- AI output in an automation is text inside the run's note only. A provider cannot add or change records: `validate()`
  drops any action it proposes, and V5's approval queue, undo, pause and emergency stop stay in charge.
- Future integrations (calendar writes, exports, webhooks) enter as V5 actions with a risk level; anything that
  changes a record or reaches outside the app is `changes` risk and waits for your approval. Nothing moves money.

## 9. Migration plan (each step small, testable, reversible)
| Step | Change | Check | Undo |
|---|---|---|---|
| 0 (this branch) | `providers.js` + tests; assistant passes intent/purpose; Ask screen unchanged | all 28 test files pass | revert one commit |
| 1 | Ask screen builds a registry (`workers` via `workersAiProvider`) and passes `createRouter` instead of the provider map; choices map one to one | V3 tests, screens at 5 widths, live Worker check from a preview | revert the screen file |
| 2 | Settings show each service's scope ("this device", "this computer", "cloud") and which one answered | screen tests | revert |
| 3 | Spoken answers behind flag `voiceOut` | feature check on phone and PC | flag off |
| 4 | Voice input behind `voiceIn`: on-device first; browser service only after its own yes | opt-in tests; real phone | flag off |
| 5 | Ollama row in settings, per device, only when you ask for local AI and after the install steps | the Ollama tests plus a real run on your computer | choose another service; uninstall Ollama |
| 6 | AI rewording in automations behind `allowInAutomations`, after V5 is live | V5 tests plus privacy gate tests | flag off |

No database change, no new service, no paid plan in any step. Each step is its own commit and needs your yes before it
reaches the live app.

## 10. What is unverified
- The Ollama adapter has not run against a real Ollama; its request and reply shapes follow Ollama's API docs.
- How Chrome's Local Network Access prompt behaves for `localhost` from the installed PWA, and Safari's mixed-content
  behaviour today: check at install time.
- Whether a given model keeps the JSON shape and numbers well enough to pass `validate()`: measure at install time.
- Whether `think: false` is accepted by every model (the adapter only sends it when set).
- Firefox's recognition support (caniuse lists 160+), Arabic on-device language packs, and which voices are local on
  your devices.

## Sources (checked Jan 2, 2027)
- Ollama FAQ (OLLAMA_ORIGINS, OLLAMA_HOST, model folders, environment variables): https://docs.ollama.com/faq
- Ollama API (`/api/chat`, `/api/tags`, `/api/version`): https://github.com/ollama/ollama/blob/main/docs/api.md
- Ollama on Windows, macOS, Linux: https://docs.ollama.com/windows, https://docs.ollama.com/macos, https://docs.ollama.com/linux
- Model sizes: https://ollama.com/library/gemma3, https://ollama.com/library/qwen3.5, https://ollama.com/library/deepseek-r1
- Chrome Local Network Access: https://developer.chrome.com/blog/local-network-access
- Web Speech API (server vs on-device recognition): https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API/Using_the_Web_Speech_API
- Browser support: https://caniuse.com/mdn-api_speechrecognition_speechrecognition, https://caniuse.com/mdn-api_speechrecognition_processlocally
