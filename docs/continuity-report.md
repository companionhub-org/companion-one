# Companion One — Agent Continuity, Recovery & Efficiency

**12 December 2026 | Private engineering candidate, not published.**

One Intelligence. Many Bodies. Continuous Identity.

## 1. Baseline and scope

Continues the exact `Companion-One-RC-Cross-Platform.zip` (SHA-256 `8c6306940213dd972b742c94226d9841dadec769eea76fd82261e2ca0a5ece8a`). The outer archive digest matched the 11 December physical qualification report. Seven stale internal manifest entries were compared against the previous Ecosystem RC: their differences were exactly the documented Windows interpreter fallback edits (eight call sites). The original manifest is retained; the new manifest is regenerated. Baseline regression 357/357; final 367/367, no failures or skipped tests; build passed. Current tests: Linux x64, Node 22.16.0, Python 3.13.5. Prior physical evidence is recorded in [physical cross-platform evidence](physical-cross-platform-2026-12-11.md): 357/357 on each physical macOS ARM64 and Windows x64 machine; 2,200/2,200 local simulated transfers across both hosts, two offline intercomputer handoffs and a one-hour simulated macOS run. These do not certify the current source. No new physical, network or independent external tests.

## 2. Architecture and modifications

The agent Core remains independent of embodiment; portable snapshots contain identity, preferences, goals, semantic facts, bounded episodes/procedural summaries, reliability learning, behavior, routines and habits. Working perception, local physical state, active RPC and device-scoped records are not blindly carried across bodies. Observations are reacquired, unresolved goals can be blocked rather than discarded. The existing V3 SDK and action semantics are retained.

- `src/core.mjs` and `src/cognition.mjs`: index validated goal IDs for dependency/branch lookup in restore and tick. Preserve scope, ordering, missing/forward dependency checks. Fresh index after routine/initiative changes; goal status updates remain visible through references. Avoid repeated linear scans in dependency-rich workloads, not a claim that the entire planner is linear-time.
- `src/portable-checkpoint.mjs`: reuse the Core constructed during verified disk parse rather than reconstructing it again when opening an existing checkpoint. Integrity/semantic validation and durable dirty markers remain mandatory. Whole-goal resolution is bound to dirty generation/identity, checks complete desired facts/dependencies and requires operator attestation of all uncertain effects. Not automatic receipt verification.
- `src/portable-bundle.mjs`, `release/transfer.mjs`: optional level-1 gzip transport of standalone canonical JSON, bounded decompression, strict UTF-8, SHA-256 and semantic validation, dirty refusal, atomic canonical destination write. Plain JSON default, compatible with prior importer. New importer reads both formats. Local durable writes remain full JSON; codec does not discard state.
- `src/remote-port.mjs` and `src/core.mjs`: consume correlated terminal V3 result before replanning; verified eligible outcomes enter learning/experience even when observed effects already satisfy the goal or change the next action. No new wire RPC. Terminal cleanup acknowledged. An additional scheduler tick may be required for intermediate actions. Synchronous scheduler benchmark does not measure that timing cost. Initial V3 mission failure is preserved: prior behavior completed inspection without adding learning evidence. Corrected mission and final regression passed.
- `tools/reconcile-portable.mjs`, updated SDK, tests, benchmarks, README, operational docs and publication drafts. No new version or license assigned.

Incremental checkpointing considered but not integrated: it requires atomic base/patch ordering, version checks, compaction, dirty-marker coordination and standalone recovery. No measured delta advantage claimed. Canonical 2 MB decoded cap, full durable writes, bounded episodic/procedure retention, and 262,144-byte RPC frame limits remain. Compression preserves captured state, not historical episodes already dropped by memory policy.

## 3. Scale experiment

`benchmarks/continuity.mjs`: deterministic 32/32, 256/256 and 1,500/2,000 semantic facts/chain goals. Values include deterministic SHA-256 tokens. Goals are future-scheduled and dependency-blocked: one tick stresses dependency logic, not difficult plan search. Original/current snapshot equality and post-tick equality verified. Two warmups then 15 paired trials per size, alternating order. Core restore excludes serialization. Host open/close includes read, lock creation/fsync, digest/semantic validation, Core construction and lock removal, not body process startup. Encode/decode includes validation. Linux same-process warmed measurements.

| Facts / goals | Raw bytes | Gzip bytes | Reduction | Restore old → new ms | Tick old → new ms | Host open/close old → new ms |
|---|---:|---:|---:|---:|---:|---:|
| 32 / 32 | 21,559 | 3,162 | 85.3% | 0.24 → 0.26 | 0.17 → 0.16 | 2.53 → 2.17 |
| 256 / 256 | 168,370 | 19,434 | 88.5% | 1.25 → 1.25 | 0.62 → 0.51 | 5.98 → 4.66 |
| 1,500 / 2,000 | 1,123,621 | 111,107 | 90.1% | 13.83 → 8.26 | 7.95 → 1.37 | 41.22 → 20.83 |

Largest fixture: 90.1% fewer bytes (10.11× size ratio), 40.2% lower median isolated restore, 82.8% lower tick duration, 49.5% lower host open/close. Small Core restore is slightly slower; medium about equal. Large median gzip export+validation 22.01 ms, gzip decode+validation 20.38 ms, plain decode+validation 19.84 ms. Compression reduces transport bytes, does not guarantee faster local restore. Workload-specific medians, not general speedup guarantees. Raw records contain p95/min/max; at 15 observations p95 is the maximum.

## 4. Mission comparison

Same initial assignment, source simulator, action semantics, target tasks, and deterministic observations. Phase A: N synchronous simulated inspections, each followed by a recorded explicit observation/fact. Phase B: report, destination-room inspection, final report, independent recharge in third profile. Goals depend on historical work; recharge is blocked on desktop and finishes on pet. Replay reconstructs from compact structured events and correlated synthetic receipts without a live external effect. Fresh restart receives briefing and can revisit source simulator to recover facts, a favorable baseline that cannot always be reproduced in real conditions. It gets no history by definition. Replay baseline uses shared task templates, not a general V3 event sourcing implementation. Both plain and compressed logs are tested. Full checkpoint uses original decoder/Core, optimized plain uses updated decoder/Core, gzip adds decompression. All reconstruct equal canonical state before continuation (including bounded experience, learning, facts, goals); restart obtains it only after repeated inspection. All complete the same four new tasks. Payloads prepared before recovery timing; encoding separately measured in scale test. Recovery is local decode/reconstruction excluding filesystem/network/process startup. Total includes continuation. Seven timed trials per method at each of 16, 128, 512 inspections; one warmup, alternating order. 126/126 timed mission completions; not physical trials.

| History inspections | Method | Median recovery ms | Median total ms | Payload bytes | Repeat simulated inspections | Replayed historical transitions |
|---|---|---:|---:|---:|---:|---:|
| 16 | restart-reacquire | 1.355 | 1.941 | 66 | 16 | 0 |
| 16 | event-replay | 1.075 | 1.750 | 4,368 | 0 | 16 |
| 16 | gzip-event-replay | 1.149 | 1.827 | 1,092 | 0 | 16 |
| 16 | full-checkpoint | 0.564 | 1.095 | 18,511 | 0 | 0 |
| 16 | optimized-plain | 0.636 | 1.293 | 18,511 | 0 | 0 |
| 16 | gzip-checkpoint | 0.889 | 1.442 | 2,838 | 0 | 0 |
| 128 | restart-reacquire | 5.082 | 6.716 | 67 | 128 | 0 |
| 128 | event-replay | 6.555 | 7.454 | 34,407 | 0 | 128 |
| 128 | gzip-event-replay | 6.626 | 8.614 | 6,959 | 0 | 128 |
| 128 | full-checkpoint | 2.879 | 3.820 | 111,992 | 0 | 0 |
| 128 | optimized-plain | 2.549 | 3.628 | 111,992 | 0 | 0 |
| 128 | gzip-checkpoint | 2.702 | 4.009 | 12,597 | 0 | 0 |
| 512 | restart-reacquire | 19.578 | 22.933 | 67 | 512 | 0 |
| 512 | event-replay | 19.162 | 22.512 | 138,100 | 0 | 512 |
| 512 | gzip-event-replay | 22.771 | 27.756 | 26,881 | 0 | 512 |
| 512 | full-checkpoint | 9.595 | 15.086 | 351,099 | 0 | 0 |
| 512 | optimized-plain | 9.311 | 13.854 | 351,099 | 0 | 0 |
| 512 | gzip-checkpoint | 9.649 | 13.245 | 39,812 | 0 | 0 |

All approaches recovered 512 facts and completed 516 goals at largest mission. Replay computed 512 historical transitions; checkpoint none. Gzip checkpoint ~88.7% smaller than full checkpoint; gzip event log is still smaller (26,881 vs 39,812 bytes). Optimized plain recovery 9.31 ms vs replay 19.16 ms; gzip checkpoint 9.65 ms vs gzip replay 22.77 ms. Full checkpoint already provides most of the recovery benefit at this mission size. Reacquisition sends 67 bytes but repeats 512 actions; real-world action costs not represented by deterministic simulator. 256 episodes retained and 1,285 dropped at 512-inspection source stage. No unlimited history or human-like learning claim.

## 5. Isolated memory experiment

Three fresh Node child processes per method at 512 inspections. Peak RSS is Node resourceUsage maxRSS (KiB / 1024 = MiB), including module imports, input read and runtime, excluding browser/Python/OS cache. Same final success checks.

| Method | Median peak RSS MiB | Min–max MiB |
|---|---:|---:|
| restart-reacquire | 46.88 | 44.70–47.09 |
| event-replay | 46.82 | 45.36–46.95 |
| gzip-event-replay | 47.24 | 46.55–47.36 |
| full-checkpoint | 38.49 | 38.38–38.57 |
| optimized-plain | 38.04 | 38.03–38.49 |
| gzip-checkpoint | 38.23 | 38.04–38.36 |

## 6. Actual local V3 process migration

Five paired transfers per size/version, two sizes (20/20 success; no failures). Different trusted local Python simulated processes, same Linux host. Includes destination startup, old close, canonical validation and two durable checkpoint writes. Invariants: goals, memory, identity, learning, behavior, preferences, habits, routines, logical time, seq. Attachment experience evolves intentionally. No actions or network transfer in this benchmark.

| Facts/goals | Original median ms | Updated median ms |
|---|---:|---:|
| 32/32 | 947.36 | 867.81 |
| 1,500/2,000 | 870.59 | 913.13 |

No consistent full local migration speedup; large case slightly slower, subprocess startup dominates, samples few. No inference about physical migration latency from these tests.

## 7. Independent V3 multi-mission and failure recovery

`examples/continuity-mission.mjs`: Mobile → compressed export/import to separate local directory and new Node CLI processes → Terminal → close/reopen and Exploration → Robotic Arm → Terminal recheck. Four completed goals, one unchanged agent ID, retained semantic fact, six learning records, 15 experience episodes, exactly one simulated report receipt in this scenario. Context/capability mismatch and dependencies keep unavailable tasks blocked. Initial attempt failed learned-evidence assertion; `v3-mission-initial-failure.json` preserved. Corrected run PASS. Local compressed bundle 1,210 vs 3,367 canonical bytes. Export/import internal CLI timing 7.69/13.59 ms; whole child process wall times 103.64/174.17 ms; canonical open 4.99 ms. Exploration restart+attach 1,493.69 ms, Arm migration 1,352.996 ms. Single run; excludes manual/network delivery, no physical device migration.

Ten new tests: compressed roundtrip, invalid gzip/UTF-8/digest/size rejection, dirty refusal, indexed dependency equivalence and negative validation, CLI roundtrip/overwrite refusal, real lost-acknowledgement fixture with explicit resolution and one receipt, stale/unsafe resolution refusal, one correlated terminal learning result counted once and persisted, multi-action V3 accounting. Existing SIGKILL, stale lock, cancellation, missing evidence, permission revocation and process-loss regression rerun. Offline reconciliation CLI also smoke-tested on disposable synthetic state (`reconciliation-cli.log`). Reconciliation requires trusted operator verification of all uncertain effects; no general exactly-once guarantee.

## 8. Reproduction

Extract exact baseline archive separately (included in private package history). Node 22+ and Python 3.11+; no npm install required. To preserve bundled evidence, use distinct output filenames.

```sh
npm test
npm run build
npm run test:continuity
npm run demo:continuity -- reports/continuity/v3-mission-reproduced.json
npm run bench:continuity -- --baseline /path/to/baseline/companion-one --out reports/continuity/benchmark-reproduced.json
npm run bench:continuity:memory -- --baseline /path/to/baseline/companion-one --out reports/continuity/memory-reproduced.json
npm run bench:continuity:migration -- --baseline /path/to/baseline/companion-one --out reports/continuity/migration-reproduced.json
```

`reports/continuity/` contains all raw trials, baseline/final regression, build, initial failed mission, targeted tests and exploratory run. Exploratory files predate final comparator and terminal fix, not primary results. Final comparative run used corrected source. Source/history bundled. Fresh macOS/Windows qualification and external review pending. No public push/deployment.

## 9. Remaining constraints and practical next direction

Prioritize independent reproduction, physical requalification, long-duration current-code workload and trusted cross-machine compressed transfer. Large explicit memory/goal accumulation still reaches canonical cap; full disk writes, frame cap, lack of incremental persistence, and uncertain effect handling outside bounded resolution example remain. No new 1/6/24/72-hour run, browser verification, independent developer adoption, hardware physics, LLM, cryptographic network transfer or production security audit. Old physical soak cannot certify current source. SDK remains preview. No consciousness, globally unique identity or generic exactly-once claim.

**Strongest evidence:** 90.1% reduction in standalone transport bytes at 1,500 facts/2,000 goals; 49.5% lower median canonical checkpoint open/close; 82.8% lower median dependency-heavy scheduler tick; V3 multi-mission retains completed work and learned outcomes. Bounded reproducible improvements, not general superiority.
