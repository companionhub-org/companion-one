# Cognitive architecture v0.4

The device-neutral core uses a symbolic goal graph and bounded uniform-cost action search, not an LLM. The host still simulates energy and decides when to propose idle exploration/charging goals.

## Decision cycle

1. Read the device manifest and observation. Keep the current facts, up to 32 observed entity IDs, available capabilities and optional energy in the session. Changes to facts, capabilities, energy threshold and selected goal enter a 64-event buffer. These are observations, not durable facts about the world.
2. Expire overdue goals. Check prerequisite goal IDs: all must be completed; a cancelled/expired/missing prerequisite blocks the successor. Dependencies point only to existing earlier goals, so cycles cannot be introduced through creation or accepted snapshots. Portable goals cannot depend on device-only goals. Prior completed observations are historical completion evidence, not a claim that the object remains visible after migration.
3. Rank open goals. Critical class (priority >= 95) precedes ordinary class. Score = base priority + min(8, eligible waiting seconds / 10) + deadline bonus (0–10, linear over last 20 seconds) + 0.5 if already active. Break ties by earlier deadline then numeric creation ID. These are configurable-in-source heuristics, not a learned policy or formal safety guarantee. Aging is based on time since eligible creation, not exclusive time spent waiting. A feasible high-ranked goal can preempt another. Blocked goals do not monopolize attention.
4. Search for a feasible action sequence under available capabilities and temporary failure exclusions (bounded 512 expansions per goal). Select highest-ranked feasible goal, retain up to 64 option summaries for inspection. Fresh preconditions and permission must hold before dispatch; observed effects, not predicted effects, establish success.
5. Reflect on verified or failed actions, retaining 64 results. Repeated failure of a goal/action pair excludes that action for 4, 8, then up to 16 logical seconds. A successful action clears its failure entry. Capability changes clear retry history; alternative actions can run during backoff. No learning or automatic policy modification is performed.

## Workflow example

`find plant then say Found it` creates two portable goals: observe the plant (fresh evidence), then deliver the report, depending on the first goal. Mobile can search; Desktop can scan a visible target. If the body changes mid-search, both goals and their dependency survive; the old action is cancelled and a new plan is computed from new observations. If the search is cancelled/expired, the message remains blocked. The command means a historical successful detection followed by a report, not continuous visibility or the same physical object in two environments. Delivery is a simulated receipt, not actual spoken audio. Pet requires acknowledgement.

`why` displays the selected goal and action plan after the first tick. The inspector shows scores, alternatives, recent observations and action outcomes. `status` remains available. JSON export/import retains the goal graph; local runtime state is not migrated. No general-purpose workflow compiler, HTN domain language, probabilistic inference or arbitrary user-command execution is implemented.

## Validation

Run `npm test`: regression tests plus 14 cognition tests (dependencies, invalid/cyclic snapshot, urgency, critical precedence, bounded aging, migration and JSON roundtrip, cancellation, self-model and bounded event buffers, retry backoff, deadline motion stop). Run `npm run build` to recreate the standalone HTML. See `test-results.txt`. The independent non-simulator adapter still runs against the same core; physical adapters, calibrated sensors and independent safety interlocks are not implemented.
