# Runtime reliability — development, unreleased

## Scope

Continue the existing Planning repository, without changing the intelligence core, robot design, sensors, physics or action semantics. Address two concrete failure modes: duplicate committed requests after a lost HTTP response, and stale writer locks after an ungraceful process exit.

## Durable request replay

`server/runtime-server.mjs` accepts an optional `X-One-Request-Id` header for `command`, `body`, `autonomy`, `presence`, `obstacle`, `cancel`, and `confirm`. A valid identifier consists of 16–80 ASCII letters, digits, underscores or hyphens. These operations accept flat primitive request fields. `src/local-host.mjs` computes a SHA-256 fingerprint over the request's sorted top-level fields. A reused identifier with a different fingerprint is rejected. A matching committed request returns its original response without executing it again. The normal request validation and language confirmation rules still apply to new requests. The identifier is not authentication.

The command result and its request receipt are saved in the same two-slot checkpoint, before the server returns success. The receipt includes the identifier, fingerprint and original structured response. On a failed write the in-memory runtime is rolled back and execution halted, as before. An error after an atomic rename may still leave a committed file; restart and inspect the durable state rather than assuming an error means no commit. After restoring a committed receipt the same identifier can be replayed. Concurrent HTTP requests are serialized by the synchronous mutation/checkpoint section of the Node process. `src/checkpoint.mjs` validates and restores receipts; old checkpoints without receipts remain readable. The receipts are local-only, not part of a portable identity export. The headless CLI preserves them when it reads and writes local checkpoints.

Receipts are bounded to the last 128 retained entries and 192,000 JSON characters in total; old entries are removed first. Each reply is bounded to 30,000 characters. Retention is not permanent exactly-once delivery. A new identifier, an evicted identifier, a fallback to a checkpoint before the original commit, or switching to old software can permit a repeat. Real actuator side effects and physical safety are outside this mechanism. The journal stores responses in plaintext (which may include personal information from read-only commands); do not share local state files. No new external network traffic or cloud service is introduced. Commands without the optional header remain compatible but do not receive replay protection. `step`, `run`, `pause`, `ack`, `save`, model interpretation and transient dialogue operations are intentionally outside the replay protocol. A simulated signal acknowledged but not yet committed as a delivery may need acknowledgement again after a crash.

`web/live.mjs` uses `crypto.randomUUID()` where available in the live client; on an ambiguous network or response-parsing error it makes one retry using the same ID. It does not retry explicit HTTP errors. If both attempts fail, the user must inspect state before repeating the request. A fresh manual submission has a new ID. No change to visual design. The standalone HTML does not use HTTP request replay.

## Offline crash recovery

The existing exclusive file lock intentionally prevents two writers. A process killed with SIGKILL cannot remove its lock in `close()`. `tools/recover-state.mjs` provides an offline maintenance command:

```sh
npm run recover -- --dir ./one-state
# Only after stopping all Companion processes and preventing concurrent starts:
npm run recover -- --dir ./one-state --recover-lock
npm run live -- --dir ./one-state
```

The diagnostic reads the existing lock and checks checkpoint validity without writing the journal. It reports the generation and identity. Recovery refuses a live or unknown owner and refuses recovery if no valid checkpoint is available. A provably absent local PID is required; an occupied reused PID leads to conservative refusal. The file identity and contents are checked again before it is renamed to a uniquely named backup in the same directory. Checkpoints are not modified. This is an operator-assisted offline procedure, not an automatically expiring distributed lease; it must not run concurrently with service startup or another recovery process, across PID namespaces or on shared/network storage. An unexpected empty/invalid lock requires manual inspection. No automatic stale lock stealing has been introduced.

## Verification

- 331/331 intermediate Node regression tests passed (323 prior + 8 new), including simultaneous duplicate HTTP submissions, committed replay after restart, confirmation replay, simulated write failure, invalid request IDs, headless receipt preservation, live-owner refusal, and recovery from an actual SIGKILL of a separate Node process. The SIGKILL test verifies the same identity and exactly one previously committed pending goal after recovery. This is a controlled software test, not a power-loss test.
- `npm run build` succeeded. Independent Python device demonstration passed sequentially. Chromium UI check via a test-only fetch bridge to the actual local HTTP server deliberately discarded the first response after commit, retried with the identical ID, and observed one goal and persistent identity on reconnect. No JavaScript errors in that check. Native browser navigation was not tested.
- No test of real hardware, real language model or audible speech. The historic sporadic transport timeout under load is not conclusively resolved. No formal security audit or long-duration test. Full rigid-body dynamics, physical locomotion, general manipulation and robust perception remain unfinished. Local recovery does not establish physical exactly-once execution. No release number assigned.

## Files

`src/checkpoint.mjs`, `src/local-host.mjs`, `server/runtime-server.mjs`, `web/live.mjs`, `tools/recover-state.mjs`, `tools/recovery-ui-smoke.py`, `tests/runtime-recovery.test.mjs`, `package.json`, generated HTML and documentation. No changes to `src/core.mjs` or physical simulation modules.
