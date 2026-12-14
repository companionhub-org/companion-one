# Three-computer offline handoff — protocol, NOT a completed experiment

Use synthetic data only. Label computers A (M1), B, C; record OS/version, architecture, CPU, RAM, available disk, power mode, Node and Python versions. Node 22 and Python 3.11+ recommended (protocol examples require standard library only). Copy the same verified release source to each computer. Install no LLM, Rapier, npm dependencies or graphical renderer for the experiment. On Windows use PowerShell and `python3` if available, or set `$env:ONE_PYTHON='python'` for the new release commands; existing full regression suite expects `python3` on PATH. On Unix `export ONE_PYTHON=python3`. Use local disks, not a shared/synced folder. Run `node -v`, `python3 --version`, `node -p 'process.platform+" "+process.arch'`, `npm run test:ecosystem` and record output. `npm test` for full suite where Python alias is available.

## One-way, clean transfer (no concurrent copies)

At A, in `companion-one/`:
```
npm run transfer -- init ./state-A
npm run transfer -- export ./state-A ./A-to-B.bundle
```
Inspect JSON: first goal complete, report pending/blocked, memoryVerified true. Record identity, bundle bytes, duration and RSS. Copy only bundle file to B by USB; time copying separately. Keep A offline/stopped; never continue both copies. Archive A state read-only. This is an operator-controlled offline transfer, NOT exclusive distributed identity enforcement.

At B (a new state directory):
```
npm run transfer -- import ./state-B ./A-to-B.bundle
npm run transfer -- resume ./state-B terminal
npm run transfer -- inspect ./state-B
npm run transfer -- export ./state-B ./B-to-C.bundle
```
Expect same identity, synthetic fact unchanged, report complete. Stop B and copy bundle to C. At C:
```
npm run transfer -- import ./state-C ./B-to-C.bundle
npm run transfer -- resume ./state-C arm add
npm run transfer -- inspect ./state-C
```
Expect same identity, both previous goals complete, arm placement complete. Re-run `inspect` after reboot (or after closing all processes and starting again). Each CLI invocation is a separate process; `resume` starts a new external body. Reverse transfer optionally with a new destination and new bundle. Never overwrite a directory/bundle. Import rejects dirty/corrupt state. Do not use a copied lock or a shared filesystem.

## Fault trials (disposable copies only)

1. Run `npm run qualify:engineering` on each host: existing automated loss-before-effect, loss-after-effect, corruption and SIGKILL checks. Save actual log. Windows SIGKILL/lock semantics may differ; record skip/failure.
2. Copy an exported synthetic bundle, alter one character in the copy and attempt import into nonexistent directory; expect refusal. Never modify live checkpoint. Recover by verified clean backup; latest work may be lost. Integrity hash is not authentication.
3. Close a clean process, reboot, inspect and resume. For a live process kill test use supplied automated test in disposable directory; never recover a lock while owner might live. Dirty checkpoint requires reconciliation before any resume. Do not claim exactly-once effects.
4. For each laptop run 100 transfers first; then only if healthy run duration trials as below. Do not run 72h unattended without monitoring disk, temperature, battery/charging and OS sleep. Stop if resources or temperature become unsafe.

## Record one row per actual attempt

`computer, OS, architecture, RAM_GiB, Node, Python, trial, agent_id_local_only, profile, outcome, import_ms, attach_and_resume_ms, export_ms, USB_copy_ms, bundle_bytes, node_RSS_MiB, python_RSS_MiB, browser_RSS_MiB, wall_s, failure_reason`. Collect OS process RSS including Python and browser with Activity Monitor (macOS), Task Manager (Windows), or `ps` (Linux); CLI RSS is Node only. Record median and nearest-rank p95 across at least 10 repeats (fresh synthetic states). Do not compare different conditions as if identical. CLI elapsed times include validation/disk, not copying; retain raw JSON. No physical robot involved. No results yet from A/B/C.

## Duration trials
```
npm run qualify:release -- --transfers 100 --out transfers-100.json
npm run qualify:release -- --transfers 1000 --out transfers-1000.json
npm run qualify:release -- --transfers 0 --hours 1 --out soak-1h.json
npm run qualify:release -- --transfers 0 --hours 6 --out soak-6h.json
npm run qualify:release -- --transfers 0 --hours 24 --out soak-24h.json
npm run qualify:release -- --transfers 0 --hours 72 --out soak-72h.json
```
Every duration includes initial eight actions and then real wall-clock timed ticks, one simulated goal per minute, new terminal session after each, persisted checkpoints. The harness runs in temporary state, writes cumulative JSON report periodically, fails on errors (no silent skip). 72h may hit the checkpoint size / growing goal history limit; retain failure and treat as release evidence. Does not certify power-loss durability or physical effects. No full-hour trial executed in this delivery.
