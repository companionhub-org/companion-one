# Advanced cognitive reasoning — development record (unreleased)

## Motivation and boundaries

The existing Core already performs uniform-cost action planning over Boolean facts and verifies actual effects through a device adapter. This change adds a separate, device-neutral reasoning layer: explicit propositional knowledge, nested task templates, progress tracking and counterfactual plan previews. It does not introduce general intelligence, automatic rule discovery, new robot permissions, or a new product version. The 3D scene and existing Core dispatch loop are unchanged.

## Implementation map

| File | Responsibility |
|---|---|
| `src/reasoning.mjs` | Rule parsing and inference, nested task decomposition, workflow progress, alternative plan preview |
| `src/dialogue.mjs` | English/Russian commands through the existing text interface |
| `build.mjs` | Includes reasoning in the offline HTML bundle |
| `tests/reasoning.test.mjs` | 17 new tests, including an RGB-D workflow with embodiment migration and restore |
| `tools/reasoning-browser-smoke.py` | Built-HTML interaction with Chromium and in-memory storage |

## Knowledge representation and inference

User assertions are stored via the existing semantic memory API under `logic fact <atom>` (value `true` or `false`). Named rules use `logic rule <name>` and a normalized value such as `a & !b -> c`. A literal is an atom or its explicit negation; atoms and rule names use 1–48 Unicode letters/digits/underscores/hyphens, with a letter or digit first. `!` is explicit negation, not negation-as-failure. Rule premises are 1–8 distinct noncontradictory literals; existing semantic values and commands retain the 300-character limit. The existing fact-revision API supersedes a previous value for the same key; deletion removes the relevant memory revisions.

`inferKnowledge(memory, atom)` reads only active portable semantic user assertions. It computes monotone forward closure in simultaneous rounds. Each new literal remembers its assertion ID or rule ID/name and premises. It identifies atoms for which both signs are derivable. A queried conflicting atom produces `conflict`; a second closure excludes all conflicting atoms and all rules depending on them. A query then returns `true`, `false`, or `unknown` with a bounded proof and reason. Cycles without explicit evidence do not create conclusions. Proofs are reconstructed in dependency order from the first available consistent derivation. The procedure is conservative: a conflict derived via another conflict may suppress otherwise reasonable conclusions; it is not a complete paraconsistent logic or probabilistic reasoner. There is no confidence calibration. Maximum 128 active explicit logic facts, 128 active rules, and 32 rounds per closure; malformed reserved records or limits produce `unknown`, not an incomplete proof. The existing general semantic memory is not size-bounded by these inference limits.

Derived conclusions are computed on demand, not written back into memory, and never injected into live action facts, permissions or success conditions. Correcting or deleting an assertion invalidates dependent conclusions on the next query. The asserted facts/rules travel in existing portable semantic snapshots; no snapshot schema or wire protocol change is necessary. As with ordinary user assertions, `true` means entailed under the supplied knowledge, not independently verified real-world truth. The local language model does not acquire new write access.

Examples (one line per command):

```text
логический факт занят = нет
правило доступ: !занят -> свободен
правило помощь: свободен -> доступен_для_помощи
выведи доступен_для_помощи
логический факт занят = да
выведи доступен_для_помощи
забудь факт logic rule доступ
```

English equivalents: `logic fact busy = false`, `logic rule availability: !busy -> available`, `infer available`. The final inference becomes `unknown` after revising the premise. To remove an assertion use `forget fact logic fact busy` or `забудь факт logic fact занят`.

## Hierarchical task templates

`decomposeTask(name, environment)` expands a trusted nested method registry into a tree and a sequence of standard Core goals before insertion. `scheduleCompound` submits each goal with the previous leaf as a dependency. Maximum eight leaves and five nesting levels; cyclic or unknown methods are rejected. The current methods are deliberately few: `room_check` (inspect, locate plant, locate dock, report), and `room_prepare` (room_check, nested tidy_cube [locate cube, place cube], final report). Room observations and object handling are environment-scoped; reports are portable but depend on completion of preceding work. A different environment does not silently replace the original target; a task waits for the right context. Only the existing action executor verifies completion; no simulated success is inferred from the tree.

The most recent compound tree and IDs are saved in `preferences.dialogue.lastCompound`, with ordinary goals and dependencies preserved through existing snapshots. `compoundProgress` calculates status from leaf goals (`pending`, `complete`, `interrupted`). Earlier compound leaves remain in goal history, but the dedicated summary covers only the most recent compound. The existing cancellation command cancels the latest submitted workflow. No unrestricted user-created methods, general HTN search or automatic method discovery is implemented. No automatic recurring or background tasks were added.

Commands: `проверь комнату` / `check room`, `подготовь комнату` / `prepare room`, `ход поручения` / `workflow status`.

## Counterfactual plan preview

`previewGoal(core, id, {without})` uses last observed session facts, adapter-reported goal-specific facts, current capabilities, learned costs and temporary action failure exclusions. It checks terminal state, dependency, environment/device scope, time restrictions, and availability of a prior observation. Optionally it removes a named capability from a copied capability list. It runs the existing bounded uniform-cost search for the best predicted path, then repeats with each distinct action in that path excluded (at most eight) to find different feasible predicted sequences. Deduplicates sequences and sorts alternatives by modeled cost. This is not exhaustive top-k search, does not predict actual durations or permission changes, and does not automatically feed alternative plans into the existing runtime planner. No dispatch, authorizations or snapshot modifications are performed by preview. The underlying adapter is assumed to implement a side-effect-free `goalFacts` query. Actual execution still revalidates fresh preconditions and permissions.

Commands: `план g3`, `план g3 без communication.speech` / `plan g3 without communication.speech`. Use a real active goal ID from the inspector after a step has populated observations. Capability spelling is case-sensitive. If the capability is already absent the hypothetical list is unchanged. `predicted` is not actual completion. Model costs are dimensionless.

## Reproduction and evidence

Node >=20, no new runtime dependencies:

```sh
npm run build
node --test tests/reasoning.test.mjs
npm test
npm run demo:device
python tools/reasoning-browser-smoke.py
```

248/248 automated tests passed (231 existing + 17 new). The new tests cover inference chains, explicit negative evidence, conflicts, independent support, cycles, revision/deletion, snapshot transfer, limits, malformed knowledge, separation from execution facts, task decomposition, cancellation, successful room inspection, environment scoping, plan alternatives, command routing and migration/recovery of the seven-leaf RGB-D preparation workflow. Browser smoke passed, no JS errors. Storage was mocked; actual disk storage and direct local-file launch are not verified. The independent Python adapter demo timed out when launched concurrently with tests and Chromium (`Device timeout`); a sequential rerun passed. Cause is not established; scheduling/transport timeout sensitivity must be investigated during reliability work. Both raw logs are retained. No claim of reliable concurrent operation. Actual LLM inference, full rigid-body physics, arbitrary perception, and physical hardware remain unverified/incomplete.

## Remaining work

General multi-method decomposition and recovery, structured world knowledge with provenance and calibrated uncertainty, longer autonomous routines, resource/energy-aware scheduling, full 3D physics integration, real model/provider testing, retention/privacy policies and transport load/recovery testing. This is an intermediate implementation, not a release or completed technical audit.
