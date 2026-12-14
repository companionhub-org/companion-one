# Long-term autonomy — recurring goals and bounded execution history

Development build, not a release. This increment introduces explicitly user-authorized recurring goals and bounded consolidation of their outcomes. It does not provide autonomous habit learning, wall-clock alarms or guaranteed delivery to a human.

## Implementation and rationale

- `src/routines.mjs`: device-neutral scheduler. It stores at most 16 routines; each has a unique name, kind, interval (integer 10–86400 logical seconds), enabled flag, next due time, one active goal ID, four outcome counters, and most recent terminal outcome. Only `say TEXT` (up to 200 characters) and `inspect` are supported. No arbitrary callbacks or executable code.
- `src/core.mjs`: owns the scheduler, advances it using the host's monotonic logical clock, stores it in the portable snapshot, validates restoration, and submits routine occurrences to the ordinary goal engine. Core was intentionally changed, but does not acquire simulator or DOM dependencies. The prior snapshots without routines still load. A malformed snapshot with an untracked open routine goal is rejected.
- `src/cognition.mjs`: critical objectives (priority >=95) remain first, then ordinary user goals, then recurring goals, then discretionary initiatives. Within each class the existing urgency, aging and continuity ranking applies. Permissions, capability checks, fresh preconditions and verified effects still apply.
- `src/dialogue.mjs`: bilingual explicit configuration commands. The optional model provider does not receive new authority to create routines.
- `src/product.mjs`, `src/device.mjs`: discard orphaned simulator receipts, inspection/exploration evidence and stale failure records; cap simulated message history at 256 entries. Completed routine goals are removed after consolidation unless another goal explicitly depends on them. Ordinary user goals are not removed. Older message text is not retained in the routine aggregate; last outcome is status/ID/time only. The local message display still shows recent in-session messages; after a checkpoint restore, an aggregated occurrence's old message is not necessarily available.

## Time and execution semantics

Adding a routine at logical time t sets its first due time to t+P. When now >= next, compute `slots = floor((now-next)/P)+1`, `due = next+(slots-1)*P`, then advance next to due+P. Older due slots are counted as missed, not replayed. The most recent due slot is eligible only before `due+min(P,60)` and if there is no previous active occurrence and the environment matches. Otherwise every elapsed slot is counted as missed. Deadline is `due+min(P,60)`; core expires a goal when now is strictly greater than its deadline. An outstanding occurrence can therefore cause a missed slot at the next boundary, intentionally avoiding overlap. A failed/unavailable action uses the existing planner and retry rules; no new control authority is granted.

Pause cancels active work and freezes the schedule; resume starts a fresh interval from current logical time. Remove cancels work and removes the aggregate. Paused intervals do not count as missed. These explicitly user-created routines run even with optional discretionary autonomy turned off. Pausing the simulation stops logical time. No background process, wall-clock catch-up, external alert or actual speech delivery is promised. Inspection is scoped to the original environment; communication is portable and adapts to the current adapter. Different physical rooms retain separate state. On an incompatible body a pending occurrence may expire. The scheduler survives migration and local checkpoint restore. The restored goal ID is reused, not recreated; this is not distributed exactly-once delivery across crashes or independent devices.

## Commands

| English | Russian |
|---|---|
| `routine add check every 10s say Check` | `режим добавь проверка каждые 10 сек скажи Проверка` |
| `routine add room every 30s inspect` | `режим добавь комната каждые 30 сек осмотрись` |
| `routines` | `режимы` |
| `routine pause check` | `режим пауза проверка` |
| `routine resume check` | `режим продолжи проверка` |
| `routine remove check` | `режим удали проверка` |

The list shows next due time, active goal and outcome counters. No design changes were requested. The existing command input is sufficient for this development build.

## Reproduction and measurements

Node 20+: `npm test`, `npm run build`, `node benchmarks/routines.mjs`, `node examples/external-device.mjs`. Browser smoke: `python tools/autonomy-browser-smoke.py` (requires Python Playwright and Chromium at `/usr/bin/chromium`). Actual regression log: `test-results.txt`, 262/262 passing, 14 new tests. Chromium smoke with in-memory storage verifies scheduling, delivery, checkpoint restore and pause; no JS errors. Independent Python-device demo passed on a separate run, but this does not establish scheduling support on real hardware or resolve the prior concurrent timeout.

`benchmarks/routines-results.json`: 1,000 scheduled simulated notifications on a mock adapter over 10,000.25 logical seconds, 1,000 completed, zero missed, peak one goal and zero retained after consolidation; 256 retained episodes, portable snapshot 32,222 bytes. A separate desktop simulation runs 450 ticks (112.5 logical seconds) with a checkpoint roundtrip at 50s: 11/11 completed notifications and 11/11 completed inspections, zero retained routine goals/receipts/inspection evidence at the end. These are controlled deterministic experiments, not wall-time endurance or production performance tests. No claims of general memory bounds: user goals, semantic memory, and explicitly referenced goal history may grow. External service persistence and idempotency remain unverified.

## Remaining work

Adaptive routine discovery (not implemented), general long-term goal decomposition, explicit deadline/energy budgeting and behavior evaluation, real-language model integration and validation, more general visual recognition and full SLAM, full 3D multibody contact locomotion and grasping, actual clock/background host, disk storage privacy and hardware validation. Final technical audit, release testing, corrections and visual design remain separate phases. No release number assigned.
