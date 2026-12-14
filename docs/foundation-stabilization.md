# Companion One — stabilization of the functional foundation

Status: In Development, no new product version. Parent: Behavioral Intelligence. No changes to the robot appearance, 3D scene, animation style or physics model. Small engineering-inspector controls are functional backup tools only.

## Decisions and implemented fixes

1. **Same-body recovery versus migration.** Previously `captureCheckpoint()` called `ProductRuntime.save()` which discarded device-scoped tasks and memories even when restoring the same virtual robot. The checkpoint now explicitly requests local-only state. `CompanionCore.snapshot({localDevice})` retains records belonging to the named body; `restore()` checks their scope, identity, dependency constraints and initiative type. `ProductRuntime.load()` refuses local-only data on the portable import path. Old checkpoints still restore, but cannot recover device goals that older software already omitted. Current-body local tasks are not transferred to a different body. Transient routes, action locks, sensor frames and session failures are rebuilt, not resumed as motor commands. Dormant rooms retain their prior physical checkpoint semantics; device-specific tasks are not preserved across migration. See `src/core.mjs`, `src/product.mjs`, `src/checkpoint.mjs`.
2. **Disk checkpoint backend.** `src/file-storage.mjs` supplies the existing two-slot journal with synchronous files, single-writer exclusive lock, temporary file + file fsync + atomic rename, directory fsync on Unix, bounded size and fixed checkpoint keys. The newest valid generation is recovered; if both files are invalid, headless startup refuses to overwrite them. Directory must be privately controlled by the user; storage is not encrypted, authenticated or protected against malicious local modification. Windows directory fsync is skipped; crash/power-loss behavior is not guaranteed on all filesystems. After forced kill a stale `.one-writer.lock` may remain; remove it manually only after verifying that no process owns the state directory. Keep backups. A checkpoint is a simulator state, not a physical hardware restore or an exactly-once guarantee for external side effects.
3. **Browser-independent runtime.** `tools/headless.mjs` runs the same `ProductRuntime`, accepts existing command grammar, supports body selection, finite steps or a live 250 ms timer, and saves on normal termination and every 20 live ticks. Failure during a tick leaves the last successful checkpoint rather than saving partial state. Logical time is advanced only by executed ticks; offline wall-clock catch-up is not implemented. Headless and browser run separate local instances, not a synchronized shared agent. The CLI does not control hardware, perform model inference, emit real speech, or provide an OS background service. `npm run headless -- --help` describes usage.
4. **Transport reliability.** `src/stdio-transport.mjs`: separate configurable default startup budget (15 s) and ordinary request budget (5 s), both strictly bounded; explicit `timeout` still applies to both unless a separate startup override is provided. Timeout reports include the RPC method. Invalid requests reject as promises; write errors close transport; failed local child receives termination and, if still alive, forced termination after 1 s. The transport remains single in-flight and does not replay uncertain operations. This is a mitigation, not proof of the root cause of historical timeouts. Larger limits also mean slower failure detection; do not use these timeouts as physical safety controls.
5. **Manual full-state backup.** Existing Engineering Inspector now distinguishes portable JSON from full checkpoint backup/import. Import validates a candidate before replacing runtime, requires explicit confirmation, pauses simulation and discards pending model proposals. Plaintext snapshots contain user data. New download/upload controls are not a redesign. Native file picker/download path has not been validated in this restricted environment.

## Reproduce

```sh
npm run build
npm test
npm run demo:device
npm run headless -- --dir ./one-state --body desktop --no-autonomy --command 'remember fact color = green' --command 'say Hello' --steps 16
npm run headless -- --dir ./one-state --command 'fact color' --steps 4
npm run headless -- --dir ./one-state --run
```

Last command runs until Ctrl+C; logical simulation, no real reminders while stopped. Use a separate directory for a separate instance. In the browser, open Engineering Inspector → State transfer → Export full checkpoint / Import full checkpoint. `Export JSON` remains portable.

## Intermediate verification (not final audit)

- 294/294 automated tests pass (287 historical + 7 new) in regular execution; `test-results.txt`.
- Concurrent execution of regression suite, Python device demonstration and Chromium smoke: all three exit code 0; regression 294/294; `foundation-concurrent-results.txt`. A single concurrent run does not establish that the intermittent defect is eliminated.
- Chromium smoke with storage shim passed, no uncaught JavaScript errors; `foundation-ui-results.txt`. Direct native profile/file navigation was attempted and blocked by browser policy (`ERR_BLOCKED_BY_ADMINISTRATOR`); `foundation-browser-results.txt` contains the actual failure. No native browser persistence claim.
- Node disk storage verified with actual files, separate processes, corrupt newest checkpoint, writer lock, local task recovery, portable scope rejection and delayed startup/ordinary timeout tests in `tests/foundation.test.mjs`. Live timer and graceful SIGINT/restart confirmed in `foundation-headless-results.txt`.
- Existing device migration demo: `foundation-device-demo.txt`; software only.

## Remaining functional priorities — frozen scope proposal

To finish the basis promptly, target a usable Virtual One first rather than adding speculative cognitive modules. Preserve the existing body-independent interfaces. Choose a supported physics backend and integrate one reference body, with real contact-driven motion and manipulation instead of replacing animations with another approximation. Do not require perfect humanoid agility, unrestricted scene recognition, general intelligence, or compatibility with every robot. Demonstrate ordinary natural-language dialogue through a real model and verified task dispatch, real browser audio where supported, stable perception and navigation in the supported scene, restart and migration, and meaningful autonomous tasks. Establish measurable acceptance scenarios, then audit and fix defects. The appearance and decorative UX are explicitly deferred by the project owner. A real physical adapter requires equipment; keep that validation separate from the first virtual product. No release number until the agreed functional scope, audit and stabilization are complete.

Dependency blocker: `npm view @dimforge/rapier3d-compat version --fetch-retries=0 --fetch-timeout=5000` returned `EAI_AGAIN` (registry DNS unavailable). MuJoCo/PyBullet are not installed. A full physics engine was not integrated in this step. No real language model, hardware, voice or camera was tested. General SLAM, physical locomotion and manipulation remain unfinished. Full security, endurance, distribution, user testing and release audit remain outstanding.
