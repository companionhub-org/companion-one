# Pluggable language interpretation — development record

**Unreleased. No product version assigned.** The purpose is to decouple natural-language interpretation from the deterministic cognition and device interface. The existing Russian/English command grammar remains usable without any model, API key, network or installation. This change adds an optional real HTTP integration contract; a model must be installed/configured by the operator. No model weights are bundled.

## Runtime and trust boundary

`web/ui.mjs` → `LanguageSession` (`src/language-provider.mjs`) → optional local HTTP bridge (`server/language-server.mjs`) → operator-provided chat-completions-compatible model service. The reply is parsed as untrusted JSON and validated on both server and client. The model has no access to `CompanionCore`, the device port, filesystem, raw actuators, credentials, or permission editing through this interface. The session gets only current request text (1–300 chars), last named object if known and currently authorized capability names. It does not send identity, goals, memory, history, coordinates or sensor frames. The typed request may itself contain personal data; review before using. The configured service may log or forward prompts; loopback alone does not prove private inference. Use a trusted local model and no sensitive inputs.

The model has four possible output forms:

| Kind | Fields | Effect |
|---|---|---|
| reply | text | Unverified text displayed only |
| clarify | text | Unverified clarification displayed only |
| recall | query | Local lexical retrieval of up to five matching records; no result sent to model |
| plan | steps | Exact validated preview, zero goals until explicit approval |

Steps are `find` (known target), `say` (text), `remind` (text and integer delay 0–86400 simulation seconds), `move_cube` (cube to mat), `inspect`. Maximum eight steps, exact field sets, bounded text, no arbitrary facts, code, priorities or scope supplied by the model. Unknown operations, extra fields, non-JSON, invalid types and values fail closed. Model replies cannot be recursively interpreted as commands. Model semantic accuracy is not guaranteed; the operator must check that every proposed step reflects the original intent. Plans do not guarantee feasibility or execution. Existing goal planner, capability authorization and verified action results determine what can actually be executed.

`LanguageSession` binds preview to current runtime object, core, adapter, permitted capability set and last object reference. A new request, discard, input edit, dictation update or built-in command invalidates pending interpretation. Changed binding or expired approval (120 seconds from preview) prevents confirmation. Late responses are rejected. Successful confirmation consumes the proposal once, builds all goal specifications before adding a sequential prerequisite chain, and sets `lastGoals` for the existing cancellation command. Environment-specific tasks remain environment-scoped; portable tasks can replan. Reminder delay starts at confirmation in simulation time, not wall time. Pending proposals are not persisted or migrated. Scope is the virtual product only; no physical connection is introduced. Core source and device protocol are unchanged. This is a boundary on model output, not a complete security audit or guarantee against incorrect user-approved intentions.

## Running

Node.js 20+; no extra npm dependencies. In the repository:

```sh
npm run build
npm run serve
```

Open `http://127.0.0.1:8787/` on your computer. With no provider, the model button reports it is unconfigured. For optional inference, first run a trusted local service implementing the request/response format below and set the actual installed model name. Example for a service listening on loopback port 11434 (endpoint and model are examples, not bundled or verified against a specific product):

```sh
ONE_MODEL_URL=http://127.0.0.1:11434/v1/chat/completions ONE_MODEL=YOUR_INSTALLED_MODEL npm run serve
```

PowerShell:

```powershell
$env:ONE_MODEL_URL='http://127.0.0.1:11434/v1/chat/completions'
$env:ONE_MODEL='YOUR_INSTALLED_MODEL'
npm run serve
```

The local model endpoint must be an HTTP URL with literal `127.0.0.1` or `[::1]`; no redirects, remote endpoints or credentials. The request sends `{model,messages:[{role:'system',content:...},{role:'user',content:...}],temperature:0,max_tokens:700,stream:false}`. Expected response contains `choices[0].message.content` as a JSON string, not Markdown. No particular model/service compatibility is asserted. The server binds only `127.0.0.1`, validates Host, Origin, method, JSON content type and custom request header, accepts one interpretation at a time, caps request at 8192 bytes and model response at 65536 bytes; timeout 30 s for local inference. It serves only the bundled HTML and the interpretation endpoint. This is not an authenticated multi-user or public service; do not expose the port, and do not assume protection against other local processes. `ONE_PORT` optionally changes the server port. Standalone HTML retains offline built-in commands; the model button is disabled outside HTTP loopback.

Example: enter a free-form request asking the companion to locate the plant and report success, click **Interpret with model**, inspect the exact preview, then **Confirm proposed goals** or **Discard**. The quality of translation depends on the configured model; these are supported intents, not demonstrated free-form model performance. To retrieve saved facts, the model can suggest a local recall query, which the UI displays without giving memories back to the model. This is intentionally limited contextual dialogue, not multi-turn LLM memory or a universal conversational agent.

## Reproduction and evidence

`npm test`: 231/231 PASS (219 existing + 12 new). `tests/language-provider.test.mjs` covers strict parsing, invalid proposals without partial mutation, approval, privacy boundary, read-only replies, recall, stale binding, expiry, late replies, delayed goals and verified actual planner execution, loopback HTTP adapter and origin rejection, disabled provider/error behavior. HTTP tests use a mock chat-completions server; no real LLM inference tested. `npm run demo:device` completed. `python tools/browser-smoke.py` passes on injected HTML with storage shim. `python tools/language-browser-smoke.py` attempted actual loopback browser navigation but was blocked by the environment (ERR_BLOCKED_BY_ADMINISTRATOR). `python tools/language-ui-shim.py` then passed preview/confirm/discard/input-change checks with injected HTML, mock fetch and an availability guard override in the test only. See raw `language-browser-results.txt` and `test-results.txt`. Actual browser networking, storage, real microphone/speech, local model quality and hardware remain unverified. The code does not bundle an LLM or install a model. Full physics, universal perception, general planning, autonomous learning, privacy hardening, comprehensive audit and real hardware testing remain open. No release readiness claim.
