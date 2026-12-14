# Companion One — Cross-platform engineering qualification
**Date:** 11 December 2026 (Tashkent)  
**Release status:** engineering release candidate; not yet approved or published as a public release.  
**Concept:** One Intelligence. Many Bodies. Continuous Identity.

## Executive summary
Companion One demonstrates portable agent state across simulated embodiments, independent processes and two physical computers. A single synthetic agent completed a three-stage mission on macOS ARM64 → Windows x64 → macOS ARM64. The consolidated cross-platform candidate passed the same 357-test regression suite in three environments. Results are developer-run, not independent certification.

## 1. Candidate and regression
Archive: `Companion-One-RC-Cross-Platform.zip`  
SHA-256 of the archive available for this report: `8c6306940213dd972b742c94226d9841dadec769eea76fd82261e2ca0a5ece8a`.

| Environment | Runtime | Tests passed | Failed / skipped | Wall time |
|---|---|---:|---:|---:|
| Physical MacBook Air M1, macOS ARM64 | Node 24.21.0; Python 3.11.7 | 357/357 | 0 / 0 | 4.47 s |
| Physical HP, Windows x64 | Node 24.15.0; Python 3.13.17 | 357/357 | 0 / 0 | 14.19 s |
| Linux container, x64 | Node 22.16.0; Python 3.13.5 | 357/357 | 0 / 0 | 20.39 s |

The same 357 tests were executed in each environment; this is 1,071 test executions, not 1,071 distinct tests. The Windows candidate was identified by the presence of the cross-platform update document and tested with `ONE_PYTHON` removed. The physical devices' archive hashes were not independently recorded. The Linux log is bundled in `docs/cross-platform-linux-regression.txt`. The Linux laptop was unavailable; no third physical computer is claimed.

### Compatibility defect ONE-WIN-001
The initial Windows launch failed with `spawn python3 ENOENT`. The consolidated candidate changes the Python fallback to `python` on Windows and `python3` elsewhere, retaining `ONE_PYTHON` override, across eight call sites in seven files. No core/protocol redesign was intended. Full regression passed; the separate engineering benchmark has not been rerun on physical Windows in the consolidated version.

## 2. Local transfer qualification (earlier candidate)
Each host executed a 100-transfer and a 1,000-transfer series using simulated adapter processes on that same host. The Windows series used an explicit interpreter override before the patch. These measurements predate the consolidated archive; do not present them as newly measured on that archive.

| Host | Series | Transfers | Restore events | Median transfer | p95 | Maximum | Peak Node RSS | Elapsed |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| macOS M1 | 100 | 100/100 | 4 | 32.90 ms | 36.85 ms | 104.13 ms | 61.52 MiB | 4.16 s |
| macOS M1 | 1,000 | 1,000/1,000 | 40 | 32.76 ms | 38.16 ms | 157.07 ms | 85.27 MiB | 36.48 s |
| Windows HP | 100 | 100/100 | 4 | 49.80 ms | 68.02 ms | 82.26 ms | 51.74 MiB | 6.01 s |
| Windows HP | 1,000 | 1,000/1,000 | 40 | 46.71 ms | 63.39 ms | 83.68 ms | 77.43 MiB | 52.29 s |

Total: 2,200/2,200 successful local transfers, no reported transfer failures, 88 recorded checkpoint restoration events. Eight simulated profiles passed their action checks. These are not physical device migrations, network latency measurements, or measurements of the total memory footprint including Python children. Repeated trials are not a statistical guarantee of future reliability.

## 3. Physical cross-platform offline transfer
The same agent ID and portable semantic fact were verified in three supplied checkpoint bundles. The internal SHA-256 digest of each body was independently recomputed using Node's `JSON.stringify` and matched its stored digest. This validates integrity, not signer authenticity or authorization.

| Stage | Physical host | Simulated embodiment | Completed goals | Experience episodes | Logical time | Bundle bytes |
|---|---|---|---:|---:|---:|---:|
| A | macOS ARM64 | Mobile Robot | 1 | 2 | 0.5 s | 1,851 |
| B | Windows x64 | Terminal Agent | 2 | 4 | 3.5 s | 2,030 |
| C | macOS ARM64 | Robotic Arm | 3 | 7 | 4.5 s | 2,614 |

All three bundles are clean (`dirty=false`). The inspection was completed on A, the pending report on B, and an additional robotic-arm goal on C. The Windows import and continuation took 11.21 ms and 184.71 ms; the return import and continuation took 8.89 ms and 106.03 ms. Export times were 11.20 ms and 10.15 ms respectively. These are operation timings from user-provided CLI output, excluding manual file delivery. There were two successful intercomputer transfers, not three computers. No physical robots or live network handoff were involved. A copied bundle is not a mechanism for enforcing globally unique agent execution; source copies must remain inactive for this experiment.

## 4. Autonomy and product demonstrations
The one-hour macOS run reported 3,503 cycles, 60 completed periodic goals, 3,601.38 s elapsed, 3,418.5 s logical time, 61.53 MiB peak Node RSS, and a 40,370-byte checkpoint. No failures were listed. This is a bounded simulated test, not proof of continuous real-world autonomy or absence of memory leaks. No transfers were requested during this run.

The browser ecosystem demonstration was exercised on macOS and Windows: Mobile → Terminal, two goals completed, explicit memory retained and host/adapter recreated from disk. The separate 3D Virtual One local runtime rendered on both physical hosts. Windows 3D launch was on the earlier manually patched candidate; consolidated Windows regression is verified but its 3D launch was not separately recorded. Manual 3D profile-switch/save/full-process-restart sequence has not been documented. Automated independent-process recovery and dirty-state refusal tests passed. This is not a full security audit.

## 5. Reproduction and evidence
From a clean candidate directory with compatible Node and Python on PATH:

```sh
npm test
npm run test:ecosystem
npm run demo:engineering
npm run qualify:engineering
npm run qualify:release -- --transfers 1000 --out transfers.json
npm run qualify:release -- --transfers 0 --hours 1 --out soak-1h.json
npm run demo:ecosystem
# Stop the demo with Ctrl+C before proceeding.
npm run build
npm run live -- --dir ./one-state-preview
```

Use loopback only for local demos; keep state directories private. The physical experiment evidence includes `transfers-m1-100.json`, `transfers-m1-1000.json`, `message.txt` (Windows transfer log), `regression-m1.txt`, `regression-win.txt`, `soak-m1-1h.json`, `A-to-B.bundle`, `B-to-C.bundle`, `C-final.bundle`, macOS consolidated regression/build log and the Windows consolidated regression console output, plus the supplied screenshots. Private machine logs are excluded. This edition omits administrative release steps.

