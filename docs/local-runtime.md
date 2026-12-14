# Companion One — persistent local runtime integration

Status: In Development, unreleased. Parent: Foundation Stabilization. No new version number. Robot models, physics, planning algorithms and existing standalone browser build are unchanged. The purpose is to close the architectural gap between an autonomous local process and the 3D client, not add decorative features.

## Run

Node.js 20+ (tested on 22.16.0); unzip the source package, enter `companion-one`, then:

```sh
npm run build
npm run live -- --dir ./one-state
```

Open `http://127.0.0.1:8790/` in a normal browser. Close/reopen the tab: it should reconnect to the same local process. Ctrl+C stops the process and saves its latest state. No package installation, API key or internet is required for built-in commands. `--paused` starts paused, `--no-autonomy` disables autonomy for a fresh instance, `--port 8791` changes the loopback port. Use separate directories for separate agents. Do not run the older headless CLI simultaneously with this service against the same directory; the filesystem writer lock refuses this. The standalone `index.html` and earlier model server remain separate modes; they do not share live state with this service. The new 3D page `live.html` is served by the runtime; it is not a standalone file.

Optional local model (a trusted chat-completions-compatible service must already be running):

```sh
ONE_MODEL_URL=http://127.0.0.1:1234/v1/chat/completions ONE_MODEL=your-local-model npm run live -- --dir ./one-state
```

These are POSIX shell examples, not a model installer. Use the existing model provider configuration instructions for other shells. Model is disabled by default. No weights are bundled or tested. The request still sends only typed input, last target and authorized capability names to the configured model; no automatic export of memory. A model proposal must be confirmed explicitly. Existing built-in commands such as `запомни факт цвет = зелёный`, `факт цвет`, `найди растение затем скажи Нашёл` and `скажи Привет` use the existing Dialogue and planner.

## Architecture and decisions

```text
Browser (World3D + read-only scene projection + explicit controls)
      GET /api/state     POST /api/control
                        |
              LocalHost (single writer)
             /    |          |         \
        Dialogue  ProductRuntime   LanguageSession   Journal
                     |                 |               |
                  Core + Device      Local model    FileStorage
```

- `src/local-host.mjs`: owns exactly one runtime and logical clock. A timer invokes the same 0.25 simulation-second step every 250 ms while running. No browser sends ticks unless manually stepping while paused. No wall-clock catch-up if process stops or stalls. A periodic checkpoint is written after 20 ticks (about 5 real seconds under normal load), and successful state-changing commands are synchronously checkpointed before acknowledgement. The first initialization also writes a checkpoint. Explicit stop saves unless faulted. An invalid command restores the pre-command checkpoint, losing transient plans and sensor evidence (reconstructed). A write or tick failure halts the runtime, cancels simulated motion, rejects new controls, and exposes the fault. A failed write may have committed a file before the OS reports an error; inspect recovery before retrying. This is not an exactly-once protocol for external side effects. Manual stepping and acknowledgement of simulated signals use the periodic checkpoint unless saved explicitly; a crash can lose recent simulation progress. No automatic stale lock removal.
- `server/runtime-server.mjs`: local HTTP service on 127.0.0.1; GET `/` serves the page, GET `/api/state` returns bounded recent goals/receipts and a 3D scene projection, POST `/api/control` validates a fixed operation schema. Operations: `command`, `body`, `autonomy`, `presence`, `obstacle`, `cancel`, `pause`, `run`, `step`, `save`, `ack`, `interpret`, `confirm`, `discard`. POST requires exact Host, Origin, JSON content type and `X-One-Request: control`. No CORS or raw actuator endpoint. Body cap 4096 bytes. Language confirmations use a random single-use proposal token and existing context/expiry checks; user commands and changes of body/permissions invalidate stale proposals. One inference in flight. Tokens are shared for a single-user local process, not multi-user auth. Do not expose to LAN, untrusted local applications, or remote proxy. No TLS, encryption or production security audit.
- `web/live.mjs`, `web/live-template.html`: development client only; no localStorage, Core or simulation execution. Uses unchanged `World3D`, existing stylesheet, projected pose/articulation and recent goals. Polls at roughly 300 ms. Disconnection disables controls and explicitly shows last received state. This view intentionally contains fewer diagnostic controls than standalone inspector; the original full inspector remains in `index.html`. It does not yet provide voice controls or graphical backup import/export. Text command, model preview, migration, pause and basic simulator controls supported. No appearance redesign.
- `build.mjs`: produces `index.html` (identical to previous Foundation output) and `live.html`. Neither Core nor body/renderer source changed.

## Verification (development, not release)

300/300 automated regression tests passed, including six new host/integration tests. Tests use actual temporary disk storage, real local HTTP requests and a test provider. They verify two clients sharing state, timer advancement without clients, persisted task, identity and memory after host restart, rejected requests, one-shot confirmation and stale proposal rejection, and fail-closed response to simulated disk failure. Independent Python device demo passed sequentially. See `test-results.txt` and `local-host-device-demo.txt`.

Native Chromium navigation to the local service failed with `ERR_BLOCKED_BY_ADMINISTRATOR`; the real browser network path is unverified (see `local-host-browser-results.txt`). A separate Chromium test injected the same built HTML and used a test-only Python fetch bridge to the actual HTTP service. The UI executed a task, switched body, closed/reopened, kept identity and displayed the real simulated receipt; no uncaught JS errors. No mocked robot state. See `local-host-ui-results.txt`. The bridge is not part of the product. Browser security/origin enforcement was exercised with real Node HTTP requests, not real browser navigation. Reproduce via `python tools/live-browser-smoke.py` (requires Playwright/Chromium; fails in restricted environment) or `python tools/live-ui-bridge-smoke.py` (test harness only).

## Remaining work

No installed complete rigid-body physics engine or local model weights/runtime were found. The previous registry download blocker remains unaddressed. Current physical locomotion and grasping are reduced-order approximations; full contact physics and a real model integration still need implementation/verification. General perception, SLAM, general planning, actual audio, real hardware, final long-duration/security tests and production release remain unfinished. This change makes the existing autonomous foundation coherent across clients and restarts; it is not a release or a replacement for physics. Continue with bounded acceptance scenarios and a real physics backend when dependencies can be installed. No visual design until owner requests it. No release version assigned.
