# Portable state: transfer, recovery and operational boundaries

## Clean handoff

1. Reach a quiescent state: `host.idle()`, `record.dirty === false`; save explicit mutations. Stop the source process and prevent it from resuming. For the CLI, `init` creates a fresh synthetic state; `resume` acts on a selected trusted profile.
2. `npm run transfer -- export ./source ./handoff.bundle.gz --gzip` exports a standalone gzip stream containing the exact canonical JSON envelope. Omit `--gzip` for the prior-compatible JSON. Compression level 1 balances CPU and size; state schema stays unchanged. Both raw and gzip are accepted by the new importer, based on magic bytes, not filename.
3. Deliver the file through a trusted mechanism. Compare an independently shared SHA-256 of the file if needed (the inner digest is not authentication). Protect memory from unauthorized reading; compression does not encrypt.
4. `npm run transfer -- import ./new-destination ./handoff.bundle.gz` checks encoded size, bounded decompression, strict UTF-8, JSON, SHA-256 and semantic validity; dirty bundles are refused. The destination must not exist. The importer writes canonical JSON using FileStorage's atomic replace and fsync; an import error after directory creation may leave a directory to inspect manually. It never executes contents of the file.
5. `npm run transfer -- resume ./new-destination terminal`. The source must stay inactive: no distributed lease, signing, split-brain prevention, or exactly-once guarantee across computers.

## Dirty-state recovery

A dirty checkpoint marks potential external effects, not simply a crash. Never delete or bypass it. Stop all Companion processes and prevent concurrent starts. The existing maintenance tool reports lock/checkpoint state:

```sh
npm run recover -- --dir ./state --portable
npm run recover -- --dir ./state --portable --recover-lock
```

Lock recovery only permits a provably absent local PID with valid checkpoint; it leaves the dirty marker intact. Inspect the physical/simulated environment and trusted external logs independently. For the existing `reconciled:true` API, verify every uncertain effect did not occur or is safe to repeat. If effects are unknown, halt. Do not use this mode if a non-repeatable action might have happened.

New explicit completed-goal reconciliation: when **all** potential effects are reconciled and specific whole goals are independently verified complete, create a local `resolution.json` from the exact dirty checkpoint. Example (synthetic IDs; replace with actual values, never copy blindly):

```json
{
  "verifiedAllEffects": true,
  "identity": "example-agent",
  "generation": 7,
  "completed": [{"goalId":"g2","facts":{"delivered":true}}]
}
```

```sh
npm run reconcile:portable -- ./state ./resolution.json --confirm-all-effects-verified
```

The API equivalent is `new PortableCheckpointHost(dir,{resolution})`. The host checks identity/generation, dirty flag, explicit operator attestation, goal existence and pending/blocked status, complete desired facts, uniqueness, and satisfied dependencies/branch conditions in provided order. It marks the verified goals complete and persists a clean checkpoint atomically, with no adapter attached. The old `reconciled:true` and `resolution` cannot be combined. This operation is **not** receipt authentication or automatic verification. The operator must verify all effects, including partial and intermediate actions; the API is only for completed whole goals already present in the dirty checkpoint, not for reconstructing arbitrary intermediate actuator state or newly issued unsaved goals. Partial effects require external reconciliation. The source state can be older than multiple action effects. Do not apply to real equipment without qualified safety procedures.

The regression fixture disconnects after a simulated notification is durably recorded but before the host receives its acknowledgement. Default restore refuses; an explicit operator resolution with the actual verified goal then preserves one receipt after restart and further steps. This is a bounded example, not general exactly-once delivery.

## Limits

Canonical checkpoint max 2 MB (decimal), encoded bundle max 2,065,536 bytes, gunzip output max 2 MB. No compression of local checkpoint writes; no delta chain or incremental store in this candidate. Existing V3 frame bounds also apply; a large goal set tested in the synchronous scheduler is not evidence that arbitrary large pending RPC payloads will fit. No network-safe transport, cryptographic source identity, automatic physical safety, global agent uniqueness, or unlimited memory.
