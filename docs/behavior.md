# Personality and behavior — v0.6

## Scope

The model is a deterministic software policy, not consciousness, subjective emotion, general natural-language reasoning or reinforcement learning. It has no dependency on a renderer, room layout, product runtime or specific device identifier. It changes real decisions in the symbolic planner; it does not merely animate a face. No physical device is connected or certified.

## Persistent model

`BehaviorModel.snapshot()` (version 1) is embedded in Core snapshot version 1 as an optional `behavior` object. Older snapshots without the field receive defaults. All trait values must be finite in [0,1]. Default values are 0.5. The model contains:

- **Curiosity:** scales the score and issuance interval of voluntary exploration; at 0 exploration is not generated. Inspection is an alternative if supported.
- **Sociability:** controls the score and minimum interval of opt-in check-ins. Zero suppresses them; default consent is off independently of the trait.
- **Caution:** raises the simulated recharge threshold from 30% to at most 40%; it cannot lower the default threshold.
- **Communication preference:** `auto`, `speech`, `notification`, `signal`. For noncritical delivery goals, preferred channel action cost is multiplied by 0.5 and other channel costs by 3. Noncommunication costs, capabilities, preconditions, permissions and verification remain unchanged. The result is a soft preference; a usable alternative can win or be chosen after failure. This is not a privacy/consent restriction on explicit communication tasks.
- **Appraisal:** valence in [-1,1], frustration in [0,1]. At each tick multiply both by exp(-dt/60). Verified action success adds 0.08 to valence and subtracts 0.10 from frustration; terminal failure subtracts 0.12 and adds 0.18. Clamp after update. Running results do not count as outcomes. This state is a heuristic, not a learned emotional model. Resetting episode history does not reset it.

Profile, consent, channel preference, appraisal and last check-in issuance timestamp survive save/restore and migration. The actual energy reading is not portable. Device-local activity, plans, sensing, permissions and exploration/inspection cooldowns are reconstructed. A device-scoped check-in receipt does not survive migration as a portable task; user goal receipts remain. The rate limit persists even when a check-in failed or was cancelled.

## Decision loop

The host calls `core.tick(now,{autonomy:true})` with monotonic logical time. Autonomy defaults to false for independent callers; the browser host enables it by default and offers a toggle. Core reads the adapter manifest and current observations. It advances appraisal, cancels disallowed intrinsic goals, and considers compatible new goals. Optional activity is issued only when no device-local initiative is unfinished and no relevant explicit user goal is already due. Critical recharge can be generated regardless of other activity. The symbolic planner checks capability availability; immediately before execution it rechecks authorization and preconditions. For the simulated product, disabling autonomy cancels pending autonomous motion before the next simulation step. Explicit user tasks are not cancelled.

| Initiative | Condition / score | Timing |
| --- | --- | --- |
| Recharge | `energy.dock`, known energy below `30 + 20*max(0,caution-0.5)`; critical priority 100 | Until verified charged; no duplicate outstanding charge goal |
| Explore | `mobility.explore`, curiosity > 0, not low energy, known energy if charge capability exists; `2*curiosity*(1-0.65*frustration)` | Minimum issuance interval `max(6,18-12*curiosity)` seconds; 35 s deadline |
| Inspect | `perception.inspect`, not low energy; `1-curiosity+0.5*frustration` | Minimum issuance interval 20 s; 15 s deadline |
| Social check-in | Explicit opt-in, nearby user, speech or notification, sociability > 0, not low energy; `2*sociability+0.1` | Minimum issuance interval `max(60,180-120*sociability)` seconds; 10 s deadline |

Only one highest-scoring reachable candidate is issued per tick. Noncritical initiative cannot outrank a feasible explicit user goal (even if the latter has lower numerical priority). Among critical goals, explicit user goals precede intrinsic goals; then prior rank logic applies. A critical goal is not modified by the communication preference. Recharge behavior is a simulation heuristic, not independent battery protection or emergency stop; disabling autonomy disables autonomous recharge too. A real robot must have separate hardware safeguards.

Social check-in plans are limited to compatible speech/notification actions (no movement or signals); presence is rechecked and the goal cancelled when opt-in, sociability or nearby-user condition is lost. It sends only a fixed simulated message. Choosing signal preference suppresses optional check-ins. No unsolicited communication is sent outside this local simulated environment. The `behavior.initiative` decision trace shows the selected activity, score and reason. Inspector displays profile and appraisal; `why` reports current goal and plan. Personality values are deliberately set by the user, not inferred from private data.

## Reproduce

1. Open `index.html`, pause if needed, remove the welcome goal via Inspector. Set `personality curiosity 0` and allow the mobile body to observe rather than initiate exploration (an already-issued goal can finish or be cancelled). Compare to `personality curiosity 1` in a fresh run.
2. Switch to Desktop, enter `channel notification` and `say test`. Step until the simulated NOTIFY receipt appears. Switch to Mobile, use `say test again`; supported speech is the fallback.
3. Enter `social on`, `personality sociability 1` in Desktop with user present. Allow optional activity when no explicit task is due. It can initiate a check-in; it is rate-limited and can be disabled by `social off`. The same logical cooldown survives body migration.
4. Open the engineering inspector, export JSON, import it, and compare the behavior panel. Verify the same identity and trait values. Use `npm test` to check the independent device example, preference fallback, denied authorization, low-battery behavior, migration, malformed states, and the previous version's regression suite.

## Limitations

These are hand-authored scores and fixed policies, not evidence of psychological fidelity or scientific originality. Communication channels remain local simulations, not audio or OS notifications; logical time runs only while simulation runs. No general LLM, contextual natural-language personality, user modeling, learned action costs, physical joint dynamics or actual hardware transfer exists yet. Sensors and navigation retain earlier simulation limitations. Data is local plaintext; stored snapshots and earlier exports can retain previous state.
