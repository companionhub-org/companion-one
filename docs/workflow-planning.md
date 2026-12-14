# Functional foundation — planning and compound tasks

Status: unreleased development; no product version. Base: runtime communication build. The 3D model, rendering, sensors, physics, device protocol, voice and model provider trust boundary remain unchanged. The Core is deliberately updated to improve generic symbolic search and batch goal admission.

## Search algorithm

The prior uniform-cost search enumerated full fact maps, including facts no action in the desired goal depended on. It sorted the whole frontier repeatedly and queued duplicate paths. This could consume its 512-state expansion budget on irrelevant states.

`src/core.mjs::plan` now filters allowed actions by capability and temporary action blocklist, computes the backward closure of goal-relevant fact keys, and projects the state onto that set. If an action writes any relevant key (including writing false), include the action and all its precondition keys; repeat to a fixed point. Keep the relevant portions of its effects. Use a binary min-heap ordered by accumulated cost, then path length, then insertion order. A best-entry map rejects dominated candidate paths; stale heap entries do not consume the expansion budget. Missing facts remain distinct from explicit false. For the existing positive-cost, finite symbolic assignment model, this projection preserves reachability and optimal cost if the expansion budget is sufficient; it is not a general continuous-world planner. Predictions never certify execution. Existing action permissions and verification remain in place.

## Atomic task admission

`CompanionCore.addGoalBatch(specs)` stages 1–32 goals, validates each against existing and staged predecessors, and commits only after all specifications pass. Invalid later goals do not consume sequence IDs, create trace events or insert partial tasks. `addGoal` delegates to the batch method. Built-in linear tasks, conditional search, trusted hierarchy templates and model proposals all use it. This is in-memory admission atomicity, not distributed exactly-once execution. Existing local host checkpoints remain responsible for durable command acknowledgement.

## Grouped offline tasks

The new explicit `group:` / `группа:` prefix enables ` && ` to separate independent tasks inside a stage; `then` / `затем` / `потом` separates stages. Example:

```
группа: осмотрись && скажи Проверка затем скажи Готово
```

The first two goals have no dependencies; the last goal requires both to complete. The same Core chooses and executes one action at a time; there is no concurrent actuator dispatch. Ordinary commands retain the previous grammar, including literal ampersands. The 8-step and 300-character limits remain.

## Model workflow contract

In addition to the existing sequential `plan`, the optional language provider can propose a bounded DAG:

```json
{"kind":"workflow","nodes":[
 {"id":"look","step":{"type":"find","target":"plant"},"after":[],"timeout":30},
 {"id":"yes","step":{"type":"say","text":"Found"},"after":[],"when":{"node":"look","outcome":"complete"}},
 {"id":"no","step":{"type":"say","text":"Not found in time"},"after":[],"when":{"node":"look","outcome":"expired"}}
]}
```

`src/language-provider.mjs` validates 1–8 unique named nodes, exact typed actions, dependencies and optional guards, then topologically orders the graph. `after` requires all listed predecessors to complete. `when` tests one node's terminal outcome: complete or expired. An expiration branch needs an explicit timeout on its predecessor. Cycles, unknown references, contradictory completion/expiry requirements and unknown fields are rejected. Timeouts are absolute offsets from confirmation on simulation time; for dependent tasks they are checked once prerequisites and guards allow execution. A dependent waiting indefinitely on unresolved or failed prerequisites does not produce a false expiration report. A branch that is not taken is cancelled before considering its deadline. Cancellation does not imply failure by expiration. No OR-joins, loops, arbitrary predicates or arbitrary new action semantics. The model still proposes only; approval is explicit, bound to the current runtime/body/capabilities, expires, and is consumed once. The model schema maps to existing Core goals, so no new snapshot or wire format is required. The existing live client displays the detailed graph proposal as text, then approves it through the same endpoint.

## Verification

Node 22.16.0: `npm test` 323/323 passing (309 prior + 14 new). New tests include comparison of optimal costs with an exhaustive reference in 160 deterministic small domains, negative effects, unknown facts, search limits, atomic rollback, graph validation, independent tasks/joins, exclusive branches, nested timeout exclusion, and migration/checkpoint restoration. `npm run build` passed. `npm run demo:device` passed sequentially. `python tools/workflow-ui-smoke.py` passed with the Chromium test bridge to the actual local HTTP service, mock model and mock audio. Native browser network navigation, real model inference, real audio and hardware remain unvalidated.

`node benchmarks/planning-search.mjs` produces the saved JSON. With four irrelevant actions the previous planner expanded 33 states and the new one 3; with eight, twelve or eighteen the previous planner exhausted 512 expansions while the new one found the cost-5 plan in 3. Both use the same expansion limit. This constructed example demonstrates removal of irrelevant-state combinatorics; not a claim of general speedup or hardware performance.

## Remaining blockers

Full rigid-body/contact-driven physics, physical locomotion/manipulation, real language model/audio validation, general perception/SLAM, sustained reliability/security checks and full audit remain unfinished. No physics package is installed in this environment (checked local Python modules/npm cache; no full engine integrated). A new network installation was not attempted in this change. Product design deferred. The previously intermittent transport timeout is not considered conclusively fixed. The program remains a functional engineering prototype, not a product release.
