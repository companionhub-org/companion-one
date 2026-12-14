# Behavioral intelligence — development specification (unreleased)

## Scope and architecture

The existing `BehaviorModel` in `src/behavior.mjs` separates stable user-configured traits (`curiosity`, `sociability`, `caution`), transient mathematical appraisal (`valence`, `frustration`), explicit channel choice and social consent from newly acquired preference scores. No consciousness, psychological inference or autonomous personality rewriting is claimed. `src/core.mjs` still owns goal selection, action costs and dispatch checks. The device adapter owns execution and receipts; physical safety remains an independent requirement. No new dependencies or device-specific branches were introduced. The visual design is unchanged.

## Preference algorithm

The opt-in flag `preferenceEnabled` defaults to false. The six bounded integer scores (`speech`, `notification`, `signal`, `explore`, `inspect`, `social`) start at zero. Explicit feedback changes only the named score, `s <- clamp(s + d, -4, 4)`, with d = +1 for like or -1 for dislike. There is no implicit inference from user text, presence, failed tasks or sensor data. Feedback is deliberately repeated and can saturate. In automatic channel mode and for noncritical delivery goals, the cost of the relevant communication action is multiplied by `f = 2^(-s/4)` (range 0.5 to 2). Manual channel preference retains its previous behavior and supersedes this adjustment. The existing reliability-based learning layer subsequently applies its own contextual cost calculation. No action effects, permission checks or capabilities change. Other actions and critical goals retain previous costs. Optional initiative scores are divided by the corresponding f; recharge is returned before this adjustment. Feedback cannot enable exploration when curiosity is zero, bypass consent, or override the scheduler's user-task priority. Ratings are soft, not a prohibition. Disable pauses both collection and use; reset zeroes scores without altering traits, explicit settings, routines or reliability evidence.

## Explicit context

`quiet` defaults to false. When true, it suppresses only autonomous social check-ins (including already pending check-ins); explicit user messages, reminders and routine tasks are unaffected. `socialAllowed(facts)` requires consent, nonzero sociability, non-signal explicit channel setting, observed user proximity and no quiet mode. It is checked at generation, cancellation and immediately before core dispatch; product runtime checks before advancing a previously running social action. The command cancels pending social goals immediately. No inference of user availability is made; no automatic expiry or calendar integration. An already delivered message cannot be retracted.

## API and state

`BehaviorModel.setPreferenceLearning(boolean)`, `ratePreference(key, +1|-1)`, `clearPreferences()`, `setQuiet(boolean)`, `socialAllowed(facts)`, `preferenceFactor(key)`; existing methods remain. The behavior snapshot stores `quiet`, `preferenceEnabled` and `feedbackScores` as optional additive fields with strict validation when present; legacy snapshots default to false/zero. Existing protocol and snapshot schema identifiers are retained for compatibility, not release numbers. User preferences migrate with identity; they are not claims about physical skill or device reliability. No raw feedback history is retained. Local snapshots are not encrypted; old exports/checkpoints may contain prior scores. Commands are parsed by `Dialogue`, not by the external model proposal grammar. The state is a local model of explicitly expressed preferences, not authenticated multi-user feedback. Independent applications must authenticate and authorize users before exposing mutation methods.

## Commands

| Russian | English | Effect |
|---|---|---|
| `предпочтения вкл` | `preferences on` | Enable ratings |
| `оценка голос не нравится` | `feedback speech dislike` | Decrement score |
| `оценка уведомление нравится` | `feedback notification like` | Increment score |
| `оценка осмотр нравится` | `feedback inspect like` | Favor optional inspection |
| `предпочтения` | `preferences` | Show scores and quiet mode |
| `предпочтения выкл` | `preferences off` | Pause feedback and application |
| `сбрось предпочтения` | `reset preferences` | Clear scores |
| `занят вкл` / `занят выкл` | `quiet on` / `quiet off` | Suppress/resume eligible check-ins |

Other accepted targets: `signal` / `сигнал`, `explore` / `исследование`, `social` / `общение`. Manual channel configuration remains `канал голос`, `канал авто`, etc. Social consent remains `общение вкл/выкл`.

## Verification and limitations

Reproduce with `npm run build`, `npm test`, `node benchmarks/preference-feedback.mjs`, `python tools/behavior-browser-smoke.py`, `npm run demo:device`. Regression: 287/287 (13 new). Browser smoke passed with in-memory storage only; independent Python process demo passed sequentially. Controlled desktop experiment (20 messages per policy, healthy simulated channels, notification +4, speech -4) selected notification for 20/20 with preference learning enabled and 0/20 disabled; both completed 20/20. This is a policy demonstration, not evidence of increased human satisfaction or general learning. See `benchmarks/preference-feedback-results.json`, `tests/preferences.test.mjs`, `test-results.txt`, `behavior-browser-results.txt`, `docs/external-device-behavior-output.txt`.

Remaining work: free-form preference interpretation, context-specific preference histories, actual model validation, richer social reasoning, realistic physical dynamics/contacts, general vision and mapping, real hardware, true browser persistence, stress/security/endurance audit and design. Prior concurrent adapter timeout is unresolved; this run was sequential. No release number assigned.
