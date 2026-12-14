# Advanced memory — v0.5

## Design and invariants

The memory module has no simulator, renderer, browser or hardware imports. The same core records experiences with any adapter implementing the existing contract. There are three distinct sources of truth: explicit user assertions, historical experience, and current observations from the adapter. Neither saved facts nor past successful actions are promoted into live world facts. They cannot bypass permission checks or prove goal completion.

| Memory type | Representation | Portability |
| --- | --- | --- |
| Free-form notes | Existing scoped records | Portable by default |
| Semantic | Explicit key/value assertion, normalized key, source, time, confidence, revision status | Portable; earlier values remain superseded |
| Episodic | Attachment, goal lifecycle and terminal action events | Historical context tagged with device/environment IDs |
| Procedural | Counts of verified successful and failed attempts by device, environment, action, capability | Historical evidence; no automatic policy update |
| Spatial | Existing observed entity, position, environment and validity | Same environment only, re-observation required after attachment |
| Prospective | Read-only projection of unfinished goals including schedule and dependencies | Goal scope determines portability; no duplicate tasks |

Semantic assertions are explicitly attributed to the user, not independently verified facts. A correction supersedes the old value; identical assertions are idempotent. Deleting a current value does not reactivate an older one. Delete by key removes all revisions. Legacy notes are kept without guessing their semantics. Spatial records retain the v0.3 evidence reconciliation rules.

## Retrieval

Normalize text with Unicode NFKC, lowercase and whitespace normalization. Tokenize into Unicode letters/numbers. Require at least one matching token. By default recall excludes superseded, stale, contradicted and unverified records, and filters context-scoped records by the currently attached device/environment. Explicit history mode includes historical validity states but still respects context. Rank by `4 * query_token_coverage + exact_phrase_match + 0.25 * confidence + 0.1 / (1 + age_seconds/60)`. Deterministic ties use recency then record ID. Return copies of at most 5 records by default (20 maximum). This is lexical retrieval, not embeddings, stemming, LLM inference or a factuality classifier.

## Experience and consolidation

On terminal action results, only verified effects count as successes. Running ticks do not count; failures include unsuccessful execution and denied preflight. Cancellations do not count as failures. Store bounded structural events (no copied reminder text or sensor frames) and increment context-specific aggregate counts online. Keep the latest 256 episodes and 128 procedure summaries; counters report evictions. Older individual episodes can be lost while aggregate action counts survive. Aggregates are diagnostic, not transferable estimates of success probability; device/environment identifiers must represent meaningful stable contexts. No automatic learning or changes to planner costs yet. Goal IDs may refer to old, removed device-local tasks; these are historical references only.

## Snapshot and privacy

Existing core snapshot version 1/product format `one-v2` are retained for backward compatibility, with an optional `experience` extension schema 1 and semantic fields in `memory`. v0.4 snapshots load with no experience history. Restore validates the extension and active semantic uniqueness. Snapshots preserve historical episodes and contextual procedure summaries; device-specific active state, capabilities, motor calibration and live maps remain excluded. This is one-process migration, not synchronization across multiple devices. Old readers should not be used to modify new snapshots (they may discard new fields or reset validity flags).

Memory commands allow explicit deletion by record ID or semantic key, and clearing recorded experience. Experience will be recorded again on subsequent actions. Deleting a spatial record does not prevent fresh sensor observations from recreating it. Deleting memory does not erase independent goal payloads, receipts, browser backups, exported files or previous versions' saved snapshots. Local data is plaintext, with no encryption, authentication, biometric identity or secure deletion. Explicit notes and semantic revisions currently have no global retention cap; browser quota and the existing 2 MB import limit may be reached. Use JSON exports and manage records. No external calls are made by this application.

## Try it

- `remember fact favorite color = blue` / `запомни факт любимый цвет = синий`
- `remember fact favorite color = green` / `запомни факт любимый цвет = зелёный`
- `fact favorite color` / `факт любимый цвет`
- `recall favorite color` / `вспомни любимый цвет` — current matches
- `recall history favorite color` / `вспомни историю любимый цвет` — includes superseded versions
- `forget m6` / `забудь m6` — use the actual memory ID shown in the inspector
- `forget fact favorite color` / `забудь факт любимый цвет` — all revisions
- `experience` / `опыт` — action summaries for current context
- `intentions` / `намерения` — unfinished goals
- `clear experience` / `очисти опыт` — clear episodes and procedure statistics

Switch bodies between assertions and retrieval. Schedule a reminder, switch body, and verify the same goal ID and schedule survive. The inspector exposes recent episodes, current/historical procedure statistics and prospective memory. All commands use the existing finite grammar.

## Validation

`npm test` runs 75 tests: 60 inherited and 15 new memory tests. Cases cover revisions, Unicode retrieval, context isolation, deletion, verified outcomes, running actions, migration, bounded retention, invalid snapshot rejection, legacy import, prospective memory and commands. Chromium smoke testing used injected HTML: fact revisions, current/history recall, body change, inspector and deletion worked without page JavaScript errors. File/HTTP navigation was blocked by this environment's browser policy; origin-based persistence is not independently verified. There is no evidence of physical-robot portability beyond the software interface.
