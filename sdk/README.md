# Companion One external embodiment guide

V3 is a local UTF-8 JSON Lines wire protocol. No Virtual One modules or JavaScript required on the adapter side. See `../docs/wire-protocol-v3.md` and `../src/protocol.mjs`. Start with `terminal_device.py` (notification-only, Python standard library). It creates a local JSONL receipt representing a simulated inbox; it does not notify a person. Use a fresh disposable file.

```sh
node tools/check-adapter.mjs -- python3 sdk/terminal_device.py --receipts ./sdk-test-receipts.jsonl
```

The checker actually sends a synthetic notification. Never target physical hardware or real messaging systems. It checks advertised/allowed capability, observed goal completion and restart with identity, semantic fact and completed goal intact. Adapter assertions are trusted; the reference demo separately verifies the receipt file. For negative tests run `npm run qualify:engineering` (permissions, disconnects, cancellation, incompatible capability, corruption and recovery). Existing `tests/portability.test.mjs` exercises additional V3 faults.

## Implement from scratch

1. Read stdin line by line; reserve stdout for responses, stderr for logs. Validate `v:3`, positive increasing request ID, supported method and bounded frame (262144 bytes). Use explicit errors, not unsolicited messages.
2. Return a manifest with stable device/environment/session IDs and capability and permission lists, plus a strictly increasing frame sequence. Host permissions are separately allowlisted. `hello` must have no side effects.
3. Implement `poll` with `goals` containing ID and payload; return boolean observations and goal-specific evidence. Report running, succeeded or failed correlated operation; do not fabricate evidence. Unknown semantics are not learned from a manifest: Core must already have matching action descriptors.
4. `execute` starts one bounded operation using `operation`, `action`, `capability`, `goal:{id,payload}`. Verify permission and action locally. `cancel` clears the specified operation only after cancellation or terminal cleanup. A fresh session requires new operation IDs; avoid replay of uncertain effects.
5. Run the conformance checker against your executable. For notification, `communication.notification` maps to `notify`, evidence `{goalID:{delivered:true}}`. For inspection, `perception.inspect` maps to `inspect`, `inspected:true`. See `DEFAULT_ACTIONS` for existing semantic vocabulary. Implement simulated receipt storage independently; do not claim real delivery from a boolean.

Host usage from the repository (Node ESM):

```js
import {CompanionCore} from './src/core.mjs';
import {PortableCheckpointHost} from './src/portable-checkpoint.mjs';
import {RemotePort} from './src/remote-port.mjs';
import {StdioTransport} from './src/stdio-transport.mjs';
import {randomUUID} from 'node:crypto';
const core = new CompanionCore({id:randomUUID()});
const host = new PortableCheckpointHost('./portable-state', {initialState:core.snapshot()});
try {
  await host.attach(new RemotePort(new StdioTransport('python3', ['sdk/terminal_device.py','--receipts','./test-receipts.jsonl']), {allow:['communication.notification']}));
  host.core.rememberFact('channel','text');
  host.core.addGoal({label:'Test',desired:{delivered:true},payload:{text:'Hello'}});
  host.save();
  for(let i=0;i<5;i++) await host.step();
  console.log(host.core.goals);
} finally { await host.close(); }
```

Use a new directory on first run. To resume existing clean state use `new PortableCheckpointHost('./portable-state')`; never overwrite. Attach a newly started trusted adapter. At idle boundaries `host.migrate(nextPort)` switches compatible embodiments. Check `host.idle()` and `host.record.dirty` before saving/migrating; do not directly mutate Core during an operation. Dirty restore refuses to resume; see engineering preview recovery section. Public wire contract is the independent language boundary; host-side JS API is preview-level and may change. No network, physical safety, discovery or universal capability certification.

## Ecosystem profiles and JavaScript starter

`sdk/embodiments.json` is the catalog; `sdk/simulated_body.py PROFILE` implements eight synthetic profiles; Python standard library only. Run `npm run test:ecosystem` for actual per-profile goal tests, not just manifest checks. For a truly independent JavaScript example:

```
npm run check:adapter -- node sdk/minimal-notify.mjs ./disposable-receipt.jsonl
```

Use a fresh receipt filename and inspect the result. The checker certifies only its simulated notification scenario. To create your own body: choose one existing action from `DEFAULT_ACTIONS`, implement meaningful local state and evidence, implement all four V3 RPCs, use a host capability allowlist, then exercise a goal and negative cases in an isolated local test. A third-party adapter is arbitrary executable code: review it and do not run untrusted code. See CONTRIBUTING and physical protocol. Community catalog submissions require owner review, stable name, explicit permissions, reproducible tests, and license provenance; do not share credentials, personal data or real actuator endpoints.

## Continuity update (12 December 2026)

The V3 wire format is unchanged. `RemotePort.consumeTerminal(action, goal)` is an internal host-side hook; independent adapters need not implement a new RPC. Ensure successful actions supply correlated terminal status **and** fresh goal-specific or observable evidence of declared effects. The host now consumes the terminal result before replanning, records eligible success/failure once, and flushes terminal cleanup. This can consume a separate scheduler tick before the next action. Do not infer success from a claimed status without evidence; adapter evidence is only as trustworthy as the adapter.

Transfer uses the existing canonical checkpoint; `src/portable-bundle.mjs` exposes `writePortableBundle(raw,{gzip:true})` and `readPortableBundle(buffer)` for Node-only trusted tools. Both return or accept complete standalone state. JSON stays the default; gzip is optional transport compression. The decoded canonical size cap remains 2,000,000 bytes. `npm run transfer -- export DIR FILE --gzip` and `npm run transfer -- import NEW_DIR FILE` are the recommended commands. A prior importer can read JSON, not gzip. No changes to independent adapter implementations are required.

For a dirty checkpoint, stop all hosts and investigate **all** possible effects. If an external goal really completed, a trusted operator can supply `resolution` to `PortableCheckpointHost` (exact checkpoint generation and identity, complete goal evidence, explicit `verifiedAllEffects:true`). This is an operator assertion, not a signed receipt verifier. It must never be used to guess or to bypass a dirty checkpoint. See [continuity operations](../docs/continuity-operations.md) for CLI syntax, limitations, and a reproducible lost-acknowledgement test.

Use `process.env.ONE_PYTHON || (process.platform === 'win32' ? 'python' : 'python3')` in host examples for cross-platform Python selection. New code was tested in Linux; physical cross-platform requalification is pending.

## Cross-body reliability learning (Intelligence candidate)

A trusted host can explicitly opt in before saving/starting a synthetic agent:

```js
const core = new CompanionCore();
core.learning.setCrossBody(true); // default false
// Create a PortableCheckpointHost with core.snapshot(), then attach a trusted V3 port.
```

In Virtual One use `learning cross-body on` / `learning cross-body off` and `learning` to inspect the setting. Call `core.learning.report(manifest, core.actions, core.time)` to inspect local evidence, bounded foreign prior, cost multiplier and reconsideration status. Do not edit records to fabricate outcomes. Only ordinary speech, notification, scanning and inspection with identical action signatures can receive cross-body reliability priors. No new RPC or adapter field is required. Provide correlated terminal status and fresh goal-specific evidence; never claim success merely because dispatch returned OK. The new setting persists in the current snapshot reader; older readers ignore it. Review applicability to differing environments; negative transfer and probe errors are possible. Explicit communication choices, priority ≥95, and host authorization are not bypassed. No physical skill transfer is claimed.

Run `npm run demo:intelligence` to see an independent standard-library Node adapter (`sdk/learning-lab.mjs`) learn, move to a different body, continue pending work and restore from disk. It uses synthetic messages only. `npm run build` creates `learning-lab.html` for the interactive offline Core lab. `npm run test:learning-lab` tests the generated JS with a DOM shim, not native browser rendering. See `docs/intelligence-report.md` for raw evidence and limitations.
