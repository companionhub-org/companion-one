# Companion One: device contract v2 with v0.3 perception extension (in-process)

This is a software boundary, **not a network wire protocol or a hardware safety certification**. The core imports no device or graphics modules. An adapter can be implemented in JS or bridged to another process by a future host. A physical implementation must independently enforce motion limits, emergency stop, sensor validity, timeouts, authentication and safe cancellation. The provided simulator is not a hardware driver.

## Interface

`describe()` → `{id: string, environment: string, capabilities: string[], protocol?: 2}`. `id` and `environment` must be stable during attachment. Capability list may change each tick. Legacy synchronous v1 adapters remain supported. Capabilities are semantic, not motor names.

`observe()` → `{facts: Record<string, boolean>, telemetry?: object}`. Core planning consumes boolean observations. The cognitive self-model additionally reads optional finite energy and observed entity IDs from telemetry; they are diagnostic, not action-completion evidence. Do not expose the simulator's ground truth to cognition. The simulator host consumes telemetry for energy scheduling and contextual memory. See `perception.md` for optional frame schema; existing adapters can omit frames.

`goalFacts(goalId, goal?)` → goal-specific evidence. A prediction or claimed successful reply does not establish completion. `delivered` is a receipt from a simulated output channel, not proof a human understood it. A pet signal requires UI acknowledgement; it does not transmit arbitrary text through a physical beep.

`authorize(action, goal)` → `true` only if capability and permission allow the action. The adapter must also recheck on execution and continued motion.

`execute(action, goal)` → `{status:'running'}` for a continuing operation, `{ok:true}` when finished, or `{ok:false, reason:string}` on failure. Repeated calls for the same action/goal poll or advance the operation without starting duplicate side effects. Use stable goal IDs for receipts. The core rechecks observed effects and cancels running operations on replanning, goal cancellation or permission denial. Old v1 immediate returns are supported.

`cancel(reason)` → stop queued actions and return promptly. Required for continuing operations. The core's in-process cancellation is not a real-world emergency stop.

Host simulation hook: `advance(dtSeconds)` progresses a fixed simulation step. Physical adapters must instead use real device feedback and nonblocking bridges; JS tick must not block waiting for motion. The provided host is simulator-specific; the core contract is portable.

## Standard actions (v0.3)

| Action | Capability | Preconditions | Evidence |
|---|---|---|---|
| find | perception.locate | none | userLocated |
| approach | mobility.approach | userLocated | userNear |
| speak | communication.speech | userNear | delivered |
| notify | communication.notification | none | delivered |
| signal | communication.confirmedSignal | userNear | delivered |
| dock | energy.dock | none | charged |
| inspect | perception.inspect | none | inspected |
| explore | mobility.explore | none | explored |
| scan_target | perception.scanTarget | none | targetObserved for goal.payload.target |
| search_target | mobility.searchTarget | none | targetObserved for goal.payload.target |

A new capability with new semantics requires declarative action descriptors passed into `CompanionCore({actions})`. Existing capabilities require only an adapter, as illustrated by `examples/independent-device.mjs`. Core search is bounded to 512 expanded symbolic states. There is no universal automatic discovery of unknown semantics.

## State and migration

The portable snapshot stores identity, preferences, goal records, contextual memories, logical time and sequence counter. v0.4 adds optional goal creation timestamps and prerequisite IDs; old snapshots remain accepted. v0.5 adds optional experience schema 1 and user-asserted semantic revisions (see `memory.md`); earlier snapshots are accepted. Historical procedure outcomes retain their source device and environment identifiers and are never used as live action evidence. Session-local working memory, attention and failure backoff are rebuilt after attachment. Device-only records, motion paths, permissions, battery and calibration are not transferred. Environmental memories are invalidated on attachment until reobserved. v0.6 adds optional behavior schema 1 (profile, soft channel preference, explicit social opt-in, appraisal and last check-in time); see `behavior.md`. Call `core.tick(now,{autonomy:true})` to enable intrinsic goal generation. Device-local initiative goals and cooldowns are session-local, while the check-in cooldown is portable. A missing or unsupported optional observation must not be treated as evidence. The simulator host retains portable goal delivery receipts and cancels old motion before swapping to the validated new instance. This is single-process migration, not distributed transactional handoff. JSON is local and unencrypted; snapshots are trusted user data, not authenticated or confidential backup files. No exactly-once guarantee across crashes or real external systems.

## Future physical validation

Implement a read-only adapter first, then a simulator/conformance test for each capability. Connect real equipment only after implementing independent safety interlocks and obtaining suitable hardware. Replace the simulator's idealized pose and range observations with actual localization and mapping; validate sensor uncertainty and real action completion. Do not use the simulator's ground-truth coordinates as physical sensor data.


## V0.7 learning extension

No new adapter methods are required. Stable device and environment IDs and action descriptors determine the learning context. Use new identifiers when relevant hardware or context changes; old evidence does not automatically transfer. The optional Core snapshot learning record is independent of the adapter and is not retroactively populated from diagnostic statistics. See `learning.md` for the rules, limits, and critical-action exclusions.

## Integrated manipulation extension
Current Core also defines `pick_object` (`manipulation.pick`, requires `targetObserved`, predicts `objectHeld`) and `place_object` (`manipulation.place`, requires `objectHeld`, predicts `objectPlaced` and not `objectHeld`). These predictions require goal-specific execution evidence. The only included manipulator is a kinematic virtual cube/mat operation; no actual gripper or physical driver. The optional physics/articulation telemetry is adapter-local diagnostic data; not required for a compatible device.
