# Companion One — Runtime communication integration

Unreleased development work. No new product version. Parent: Local Runtime. No design, body-model, planning, or Core changes. Goal: close the communication gap in the single persistent runtime rather than introduce another agent or rewrite the existing intelligence.

## Launch and configuration

Node.js 20+ (tested with 22.16.0):

```sh
npm run build
npm run live -- --dir ./one-state
```

Open `http://127.0.0.1:8790/`. Built-in commands remain available without a model or network. The old standalone `index.html` is a separate mode, not a client of the persistent agent.

For model conversation, configure an existing **trusted local** OpenAI-compatible chat-completions HTTP service. Example POSIX shell:

```sh
ONE_MODEL_URL=http://127.0.0.1:1234/v1/chat/completions ONE_MODEL=your-installed-model npm run live -- --dir ./one-state
```

No model or weights are shipped. The endpoint must be loopback HTTP, not a remote URL. Model integration was exercised with a test double, not actual inference. The model service may have its own logging/network behavior; only use a trusted service.

## Contextual conversation

`Interpret with model` retains stateless behavior by default. The user may select `Include recent conversation with model` to use the new `conversation` operation. The server keeps at most four successful user/reply or user/clarification pairs in RAM (user text ≤300 characters, assistant text ≤1200); the next explicit contextual request sends these pairs with the existing input, last target and capability list. Plans and local recall results are **not** added to this history. No full memory, identity, observations or permissions beyond authorized capability names are exported automatically. Any personal information the user types into the model request is still transmitted to that model service. This history belongs to the single local user/host, not individual browser tabs. It is not checkpointed, and clears on restart, body selection or `Clear conversation`. Unchecking the context option prevents sending history but does not delete it. Clearing also invalidates pending/in-flight proposals; it does not delete long-term memory or logs held by the external model service.

`src/language-provider.mjs` extends the request schema with an optional validated `history` field. It accepts only alternating user/assistant entries, even length ≤8, known keys and bounded printable text. The provider's instructions explicitly treat past messages as untrusted conversational references, not facts, grants, or evidence of task execution. `src/local-host.mjs` owns ephemeral history, invalidates stale approvals and exposes only the count (`conversationTurns`) in state. `server/language-server.mjs` supports the bounded extension, while original stateless callers remain compatible. `POST /api/control` accepts the new exact shapes `{op:'conversation',text:...}` and `{op:'clear_conversation'}`. All requests retain existing local-origin checks. Model plans are still validated and require a one-shot approval token; the model cannot write memory, invoke hardware or grant itself new capabilities. The existing fixed typed vocabulary is unchanged: find named supported object, say, remind, move cube to mat, inspect. Natural-language model replies are not independently verified facts. No model-driven auto-execution.

## Voice in the live 3D client

- `Dictate / review text`: user starts/stops browser speech recognition and chooses Russian or English. Only final transcripts, at most 300 characters, fill the editable field. The transcript is never submitted automatically. The browser's recognition may use an online service; not guaranteed offline. If unsupported/denied, type commands instead.
- `Play new speech locally`: disabled by default, per browser tab. Plays validated model replies/clarifications and newly observed simulated `speak` receipts only. No notifications, signal prompts, or local recall results are automatically spoken. Choose a browser-reported `localService` voice matching Russian/English; no remote-voice fallback. If none is installed, output stays text. Disable to cancel playback. On disconnect or page hide cancel audio; do not replay old receipts on reconnect. It does not implement audio delivery confirmation or microphone monitoring. The display polls the last ten receipts; speech can be missed if the client is disconnected or the receipt is no longer present. Different tabs with playback enabled may each read the same message. Voice playback is a presentation layer, not a physical capability added to Core. Simulated delivery remains simulated, even if audio plays.
- `web/voice.mjs` contains pure receipt-deduplication, local voice selection and transcript-review helpers. `web/live.mjs` handles browser APIs. `web/live-template.html` adds functional controls only; existing renderer, robot and room unchanged. `build.mjs` bundles the helpers into `live.html`.

## Verified behavior (development regression, not release audit)

- `npm test`: 309/309 tests passed (300 previous + 9 new). Tests exercise bounded history and opt-in, invalid schemas, local recall isolation, plan approval, reset/stale responses, memory/checkpoint isolation, actual local HTTP flow through a mock model, receipt deduplication, local voice selection and final transcript handling.
- `npm run build`: passed. `npm run demo:device`: passed separately. Core source unchanged.
- `python tools/live-ui-bridge-smoke.py`: existing live runtime task, reconnection and identity smoke passed.
- `python tools/communication-ui-smoke.py`: built Chromium client + real Node HTTP service through test-only Python fetch bridge, mock chat-completions service and mock browser audio APIs. Verified reviewed dictation without sending, clarification/history, approval before goals, real simulated task, playback callbacks once and context reset; no JS errors. Real browser network path, actual microphone, audible playback and genuine model inference were not verified. The bridge/mocks are test tools, not product dependencies.

## Open blockers and next work

Registry resolution failed (`curl: (6) Could not resolve host: registry.npmjs.org`); no installed full rigid-body engine or local model weights were found. Full contact-driven locomotion, realistic manipulation, real model inference, microphone/audio device verification, improved general perception and SLAM, generalized planning, physical robot integration, security/endurance audit and comprehensive product acceptance remain open. No new hardware or runtime dependencies added. Do not call this a completed conversational intelligence or physical simulation. Focus on these existing capability gaps, not cosmetic design or additional experimental modules. No release number assigned.
