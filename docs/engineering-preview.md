# Companion One — Engineering Preview candidate (unreleased)

**One Intelligence. Many Bodies. Continuous Identity.**

## Scope and quick start

An offline, single-owner, symbolic agent platform with capability-aware execution across virtual and independent process embodiments. This is an engineering preview candidate, not a production release or a claim of consciousness. No license or public distribution has been authorized. Run with Node.js 22 and Python 3.8+; no npm dependencies required for this profile. Tested on Linux x86-64, Node 22.16.0, Python 3.13.5; Apple Silicon not tested.

From `companion-one/`:

```sh
npm test
npm run build
npm run demo:engineering
npm run qualify:engineering
npm run bench:engineering
```

Open `index.html` in a modern browser for Virtual One standalone, or `npm run live -- --dir ./one-state-preview` then open http://127.0.0.1:8790/ for the authoritative local simulator. The browser is a separate demo path; the new cross-process demonstration uses the very same ProductRuntime and Core headlessly, not a live browser transfer. The two local state directory formats are not interchangeable. No model or Rapier is required. `npm run physics:qualify` still requires the separately installed real WASM package; prior stage was blocked.

## Architecture

```
portable Core (identity, facts, goals, behavior, learning, routines, habits)
  | synchronous capability-aware port: describe/observe/goalFacts/authorize/execute/cancel
  +-- ProductRuntime -> SimDevice -> planar physics, perception, navigation -> Virtual One UI
  +-- PortableHost -> RemotePort -> StdioTransport -> V3 JSON Lines -> external process
      +-- PortableCheckpointHost -> FileStorage -> portable-agent-0.json (checksum + dirty marker)
```

`src/core.mjs` is byte-identical to Physics Foundation (SHA256 23b80d454f2c2f41fe2c2241a9df48a64d000c151ef18c14f30238caf19311cb). Core selects a plan through bounded symbolic search and checks capability/permission, current observations, goal dependencies and effects. The port abstracts device-specific actions, not general skill learning. Automatic intrinsic goals in Virtual One are opt-in/host-enabled; the portable host by default executes authorized user goals and scheduled routines without enabling device-scoped intrinsic initiatives. The demonstration disables intrinsic initiatives to isolate the transfer. A separate test verifies routine-created goals after restore. `sdk/terminal_device.py` is an independent implementation using Python stdlib, with actual local JSONL simulated receipt output. The previous Python reference remains unchanged.

## Primary demonstration

`npm run demo:engineering` creates a unique UUID and disposable state directory. Mobile observes the environment and completes an inspection. A user assertion, experience, context-bound note, device calibration, dependent report, high-priority unsupported exploration and delayed reminder are created. A portable snapshot is restored in the external host; the original simulation is no longer stepped. The independent terminal only supports notification; it writes the report receipt. The goal requiring exploration remains unreachable. Device-local memory is omitted, environmental note is out of context, retained experience contains the Mobile completion, and identity/behavior/learning are checked. The host closes and releases its writer lock. A new Node subprocess restores the on-disk state, asserts unchanged identity, remembered fact, logical time, completed report, behavior and learning, then attaches a newly started terminal and completes the delayed reminder. Exactly two distinct simulated receipt goal IDs are externally checked. The original demo driver remains alive as an orchestrator; there is no shared Core object with the new process. Output includes a temp directory with synthetic checkpoint and receipts; inspect or delete after review. This is sequential handoff, not a distributed exclusive identity or live migration.

## Durability and recovery

New `PortableCheckpointHost` uses existing exclusive FileStorage with a dedicated directory, atomically replaced single checkpoint and SHA-256 integrity verification, no fallback to an older state that could hide uncertain effects. SHA is an accidental corruption check, not authentication. A dirty marker is written and fsynced before a potentially effectful host step; stays dirty across asynchronous operations, is cleared only after quiescence (no active operation, plan, queued RPC). A migration also marks dirty before attachment/cancellation; requires quiescent boundary. Save explicit user edits before operation; avoid edits during active operations. No external action on a failed pre-RPC write. On failure, halt, do not continue or retry automatically. Restoring dirty state is refused; `reconciled:true` is an explicit operator assertion that the old action did NOT happen or is safe to repeat, with no automatic verification. If an effect did happen or is unknown, do not set it: preserve files and manually reconcile externally; there is no general durable external receipt reconciliation API. The 12 December continuity update adds explicit, operator-verified whole-goal resolution (not automatic receipt verification); see [continuity operations](continuity-operations.md). The dirty snapshot can lag multiple in-flight steps. A checksum failure refuses restoration; backups are manual and must not bypass an unknown effect. No encryption, signature, real-time or exactly-once guarantee. User can create copies of state; identity ID is not an authenticated unique identity. Default Core ID in historical code is shared; demo and new SDK check explicitly generate UUIDs.

Offline maintenance after stopping all hosts and preventing concurrent starts:

```sh
npm run recover -- --dir ./portable-state --portable
npm run recover -- --dir ./portable-state --portable --recover-lock
```

The latter only renames a lock with a provably absent local PID and valid checkpoint. Dirty status is not cleared. Never run concurrently or on network/shared filesystem; PID reuse conservatively prevents recovery. Physical equipment may remain active after software exit; this is not safety-rated.

## External developers

See `sdk/README.md`, `docs/wire-protocol-v3.md` and `src/protocol.mjs` for public protocol and conformance. The notification profile is tested, not certification of arbitrary capabilities. No need to import any simulator code. The host remains local and trusted; no automatic discovery/authentication or ROS bridge.

## Physical architecture

Existing simulated mobile, desktop and pet profiles demonstrate capability differences. Mobile has reduced-order planar dynamics, virtual balance/IMU, simplified sensing, kinematic cube grasp and placement, no torque-controlled whole-body humanoid. Rapier integration is optional crate-only and unqualified with actual WASM in this environment. No actual robot control, battery verification, sensor calibration, motor watchdog, hardware interlock or physical safety validation. Future hardware adapter should own low-level bounded control, local watchdog, authenticated channel, durable action receipts, calibration, independent emergency stop. Physical robot and model are outside this preview gate.

## Evidence and limitations

Raw results in `reports/engineering/`. Benchmark: three 100-tick runs with 0/5/20 ms additional delay per RPC; 1200 ticks with 25ms pacing, 300 logical seconds, 36.683 wall seconds, 48/48 completed notification goals and distinct receipts, 42.28 MiB maximum sampled host RSS (not child or graphics). Delay percentile is tick time including checkpoint operations; no real-time claim, no repeated randomized samples, concurrent regression run may influence latency; no baseline comparison to other platforms. Goals/semantic notes can grow, checkpoint max 2 MB; no demonstrated multi-hour durability. No cryptographic proof of identity, no distributed lease, no security audit, no compatibility across arbitrary software versions, no third-party adapter author or external reviewer. Existing browser verification was from previous stage, build rerun only; no fresh native browser check. No physical robot, real model or audio verification. Stable public release remains conditional on clean-room developer reproduction, Mac validation, longer soak, authorization of license/publication, and review. Personal contributions require separate verification. This public engineering excerpt is not the complete research record; the original report is preserved separately.

Final ordinary regression: 347/347 (337 baseline + 10 new); build, SDK checker, end-to-end demonstration passed. The added actual SIGKILL portable lock test uses an injected dirty marker (not a real power cut); separate real Python process exits before and after simulated effects cover the RPC failure cases. Raw final logs are included. The benchmark preceded the last two negative/routine tests and used the same host code and default adapter behavior.
