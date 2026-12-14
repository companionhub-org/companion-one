# Companion One — Intelligence, Learning & Continuity

**12 December 2026 | Historical engineering candidate**

One Intelligence. Many Bodies. Continuous Identity.

## 1. Baseline and scope

Exact input: `Companion-One-Agent-Continuity.zip`, SHA-256 `82ebedca373c61a1c77e3f77a0da0b3d2e67bd6627a03c41be8c95590bf2b1e6`. Manifest verified and original suite passed 367/367. Baseline benchmark source files were checked byte-for-byte against the archive. Final suite: 378/378, including 11 new regressions; Node.js 22.16.0, Linux x86-64. Existing simulator, V3 contract, portable state, dirty interlock, goal semantics and SDK retained. No version number or license assigned. Earlier physical results (357 tests per host, 2,200 successful local simulated transfers, two offline handoffs between macOS ARM64 and Windows x64, one-hour macOS run) belong to prior candidates, not this source. Earlier 90.1% compressed package, 5.81× dependency tick and 49.5% checkpoint-open/close measurements are documented in `continuity-report.md`; they are not newly remeasured here.

## 2. Engineering contribution

Previously, reliability learning stored decayed success/failure counts by device, environment and exact action signature; the optional transfer mechanism only supplied a weak same-device notification prior. New `LearningModel.setCrossBody(true)` enables an optional bounded transfer and adaptation policy. It is OFF by default and independent of the previous transfer switch. The Core records actual eligible terminal outcomes, not an answer table. Exact action signature includes ID, capability, nominal cost, preconditions and effects. Only speech, notification, target scanning and inspection receive cross-body priors; physical motion, manipulation and docking do not. Minimum effective foreign evidence 6; foreign weight at most 6; after two effective local observations the foreign prior vanishes. Local counts are bounded at 8 for shared skills in this mode and decay with the existing 300-logical-time half-life. Two success pseudo-observations regularize failure risk. New cost multiplier `min(5,1+6*risk)` applies when sufficient evidence exists. After eight logical units without a sample, a penalized action can regain nominal cost for reconsideration. No action is dispatched merely because the interval expires; ordinary planner, capability, fresh precondition, authorization and explicit user channel/priority checks still apply. Priors do not confer capabilities or guarantee true environment similarity. Learning remains statistical reliability estimation, not general-purpose skill discovery, reinforcement learning over arbitrary policies, or consciousness. Probes may cost failed actions; opt-in requires a trusted host/operator and suitable noncritical scenarios.

`crossBody:true` is an optional field in the existing learning snapshot; old snapshots default OFF. Current readers retain it; older readers ignore it and cannot reproduce the new behavior (backward read compatibility, not lossless downgrade). Canonical portable state and V3 schema unchanged. No new RPC; third-party adapters only need existing action contracts, observed effects and correlated terminal results. Current source requires new physical verification. Existing memory/experience retention limits, checkpoint size and no globally unique execution guarantee remain. Goal decomposition, arbitrary new skill discovery and long-term autonomy beyond existing implementation are not redesigned in this cycle.

A per-tick `Map` caches action reliability estimates by the original action object at the same manifest/logical time. No cross-tick caching, no cached permissions, no cached goal-specific costs. Goals still evaluated separately; priority and channel rules still apply. Terminal outcomes update learning only after goal evaluation. This removes repeated scans of reliability records without changing action selection in legacy mode.

## 3. Comparative learning experiment

`benchmarks/intelligence.mjs`: paired, seeded synchronous synthetic adapters. Two distinct task families: delivery (speech vs notification) and search (scan vs search). Bodies differ in ID, environment and an additional capability. Three conditions: matched (cheap method has probability 0.10 of success on both source and target), shifted (source 0.10, target 0.95), reversal (source and first eight target items 0.10, then 0.95). Backup succeeds with probability 0.97. Inspection prerequisite always succeeds. Probabilities are confined to the simulator; Core sees only outcomes, no assessment answers. Train on 64 separate task items; assess on 16 new items each consisting of a survey and a dependent processing goal. Independent keyed draws (seed, task family, phase, item, action, attempt) ensure assessment outcomes are reproducible and not leaked through training. Local training is in destination context but uses different phase draws, and in reversal it precedes the change. The source training budget is fixed, not stopped on successful learning. A clean in-memory snapshot reconstruction occurs halfway through each assessment. Complete training states transfer except in ablation, where only source reliability records are removed. The no-learning baseline uses nominal planning, and fixed fallback-first baseline prioritizes the backup via cost (can still use the cheap action if backup fails). Neither baseline is denied available capabilities. For methods without training the clock is advanced; full state differs because training itself is deliberately part of the comparison. Timings are local CPU/wall simulation, not physical action latency; training is excluded from assessment timing and reported separately.

Pilot seeds 1–2 used for implementation checks, not included in results. Final seeds 101–112, 9 methods × 2 task families × 3 conditions × 12 seeds = 648 paired runs (each method assessed on 192 new items per condition/family). All 10,368 assessment items and all 23,040 training items completed within bounds. These are repeated synthetic tasks, not users or robots. Raw per-attempt data, timing, training outcomes, first/last estimates and aggregate data are in `reports/intelligence/learning.json`. No claim of statistical independence across methods sharing seeds, or population-level significance.

Matched condition: totals over 192 assessment items per family/method (each item has two goals, 384 successful minimum actions). Errors are failed dispatched actions; nominal cost is sum of the original action costs across all attempts, not measured physical energy or latency.

| Method | Delivery actions | Delivery errors | Delivery nominal cost | Search actions | Search errors | Search nominal cost |
|---|---:|---:|---:|---:|---:|---:|
| Previous fresh | 447 | 63 | 1007 | 566 | 182 | 1295 |
| Previous local experience | 399 | 15 | 977 | 566 | 182 | 1295 |
| Previous source experience | 447 | 63 | 1007 | 566 | 182 | 1295 |
| New fresh | 456 | 72 | 1016 | 465 | 81 | 1221 |
| New local experience | 439 | 55 | 1009 | 440 | 56 | 1199 |
| New source experience | 444 | 60 | 1012 | 447 | 63 | 1209 |
| New source, prior ablated | 456 | 72 | 1016 | 465 | 81 | 1221 |
| No learning | 557 | 173 | 1089 | 566 | 182 | 1295 |
| Fixed fallback-first | 391 | 7 | 973 | 390 | 6 | 1167 |

Matched search: previous transferred experience 182 errors → 63 (65.4% fewer); total actions 566 → 447 (21.0% fewer). Compared with new fresh/ablated, 81 → 63 (22.2% fewer errors), 465 → 447 (3.9% fewer actions). Combined matched first-item errors 21 → 4 (81.0% fewer) versus previous transfer or prior-ablated. Delivery improvement against previous transfer is modest (63 → 60), and prior local delivery (15 errors) is substantially better than new local (55): deliberate reconsideration incurs avoidable failures in stable faults. Fixed fallback-first wins matched tasks in both families because it always prioritizes the reliable alternative; it is costly after recovery of the cheap method. No universal dominance.

| Combined two task families | Previous transferred errors | New prior-ablated errors | New transferred errors | New transferred nominal cost | Prior-ablated nominal cost |
|---|---:|---:|---:|---:|---:|
| Matched | 245 | 153 | 123 | 2221 | 2237 |
| Shifted | 8 | 8 | 6 | 1358 | 1181 |
| Reversal | 137 | 99 | 59 | 1818 | 1974 |

Shifted transfer has 15.0% higher nominal cost than ablation despite completion; negative transfer is real. Reversal: 59 vs 99 errors (40.4% fewer) and 1818 vs 1974 nominal cost (7.9% less) versus new prior-ablated. Compared with previous transfer, 137 → 59 errors (56.9% fewer). Do not interpret cost units as measured time or energy. Actual median assessment times and training costs per method are in raw summary; small synthetic runs are noisy and previous/fresh/experienced states differ in length. No stable full mission wall-clock speedup claimed.

## 4. Scheduler scale

`benchmarks/intelligence-scale.mjs`: 128 unrelated contextual reliability records, 32/256/1,000 feasible pending report goals. Previous and current Core restore identical state, attach same synchronous simulated Desktop, and execute one tick. Transfer OFF. Action result and complete post-tick snapshot equality asserted each paired trial. Three warmups; 11 timed trials per size, alternating order, same-process local timings (no restore, disk or subprocess startup). Fixture intentionally stresses repeated reliability lookup, not arbitrary hard planning.

| Goals | Previous median ms | New median ms | Speedup | Reliability estimate calls old → new |
|---:|---:|---:|---:|---:|
| 32 | 8.396 | 1.248 | 6.73× | 96 → 3 |
| 256 | 51.973 | 3.440 | 15.11× | 768 → 3 |
| 1000 | 197.766 | 7.514 | 26.32× | 3000 → 3 |

The cache saves repeated signature/record lookup. In smaller workloads with less memory or blocked goals the gain may be much lower. This is not a 26× end-to-end migration, checkpoint, or hardware speedup. No new physical resource or long-soak measurements.

## 5. Live V3 demonstration and recovery

`examples/intelligence-mission.mjs` runs actual independent Node V3 adapter processes and canonical disk state. Source performs a survey and 40 training messages (12 failed attempts). A pending exploration+report chain is transferred in a standalone gzip bundle (2,960 bytes), with same identity, goal history, memory and learning. Three isolated counterfactual branches use the same source snapshot; they are not concurrent unique agent execution. Matched target finishes 12 messages with 3 failed actions; without prior, 5; shifted target finishes 12 with 0 failures and changes from notification first to speech last. Each branch closes/reopens the runtime and device after five new messages; snapshot equality, identity, memory, goal completion and exactly one successful synthetic receipt per message are verified. This is clean restart, not an unexpected crash at every point. Full existing suite re-exercised actual SIGKILL, dirty interlock, lost acknowledgement, malformed checkpoint, permission and protocol tests. No automatic exactly-once guarantee for unknown external effects. Raw `v3-learning.json` and log include all actions, including failures.

The standalone `learning-lab.html` runs the actual browser-bundled Core. Train, transfer into matched/repaired/no-prior branches, run tasks, reload state, inspect action evidence and costs. Node VM with minimal DOM shim passed generated JS self-test and button handlers (matched 2 errors vs 4 without prior, repaired channel returned to speech; different synchronous timing from V3). Native Chromium timed out (exit 124); no native browser/rendering pass claimed. Use local `file://` on target browsers for manual verification. No analytics/network, no external messages. The V3 CLI lab is the independently process-tested demonstration.

## 6. Reproduction

Node 22+, Python 3.11+ for legacy tests. No npm install for qualified profile. Extract exact Agent Continuity baseline separately from the private history archive. From updated repository root:

```sh
npm test
npm run build
npm run test:learning-lab
npm run demo:intelligence -- reports/intelligence/v3-learning-reproduced.json
npm run bench:intelligence -- --baseline /path/to/old/companion-one --seeds 12 --start-seed 101 --out learning-reproduced.json
npm run bench:intelligence:scale -- --baseline /path/to/old/companion-one --out scale-reproduced.json
npm run demo:continuity
```

The independent lab adapter is `sdk/learning-lab.mjs`; it imports no One code. See `sdk/README.md` for enabling policy in host code and `intelligence-physical-check.md` for physical requalification. No remote publishing or third-party communication performed. A public release still requires license/ownership review, human verification of packaging, physical requalification and independent evaluation. Current engineering candidate is frozen for feature expansion pending those gates.
