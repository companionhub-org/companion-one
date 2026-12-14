# V0.9: independent device process protocol (V3)

## Boundary and status

The unchanged JavaScript Core still uses the synchronous V2 in-process port. `RemotePort` bridges this contract to asynchronous framed calls, and `PortableHost` serializes refresh, Core tick, and dispatch. `StdioTransport` launches a trusted local executable using a fixed argument array (no shell). The reference Python adapter is a simulated inbox/inspection service, not a robot driver. Browser Virtual uses its existing in-process adapter; its new manifest export is a descriptor preview, not a live V3 endpoint. No networking, device discovery or authentication is implemented.

## Quick start

Requirements: Node.js 20+ and Python 3.8+ (`python3` on PATH). No dependency install required.

```
npm test
npm run demo:device
npm run build
```

The demo creates a Python inspection-only process, completes an inspection, migrates the same identity and dependent unfinished reporting goal to an inbox-only process, and completes it. The conformance tests also restore a Virtual snapshot into an independent process. The host may take a Core state directly with `new PortableHost(CompanionCore.restore(saved.state))`. Stop the original runtime first; this is offline transfer, not replicated multi-device execution. Never use untrusted snapshot files. No encryption or distributed handoff is provided.

## Framing

UTF-8 JSON, one message per line, maximum frame size 262,144 bytes (host), monotonically increasing integer request IDs. One request outstanding. Response: `{ "v":3, "id":1, "ok":true, "result":{...} }`. Error: `{ "v":3, "id":1, "ok":false, "error":"..." }`. Unknown/invalid/late responses fault the host; a timeout (default 1500 ms) terminates the reference child process, not physical motors. Adapter stdout is reserved for protocol; logs go to stderr.

| Method | Parameters | Semantics |
| --- | --- | --- |
| hello | `{}` | Return initial frame, no operation |
| poll | `{goals:[{id,payload}]}` | Fresh observation and evidence for requested goals; current operation state |
| execute | `{operation,action,capability,goal:{id,payload}}` | Start an operation; acknowledge matching ID, goal and action |
| cancel | `{operation,reason}` | Cancel pending operation or clear terminal one; return `operation:null` only after acknowledgement |

Frame example:

```json
{"seq":0,"manifest":{"protocol":3,"id":"device-a","environment":"room-a","session":"boot-abc","capabilities":["communication.notification"],"permissions":["communication.notification"]},"observation":{"facts":{}},"evidence":{},"operation":null}
```

Each response contains a new increasing frame sequence. Device, environment and session IDs are fixed until reattachment. Capability and permission sets are separate. Host allowlist is empty by default; effective capabilities are their intersection with host permission. Goal-specific evidence is a map from goal ID to boolean fact map. Operation is null or `{id,goal,action,status}` with status `running`, `succeeded`, `failed`; a failure has a reason. A success assertion without corresponding observations/evidence does not complete a goal. The host validates shape and correlation, not truthfulness of a sensor or receipt. Telemetry is optional; current validation covers the shape and energy range, not all sensor formats. Evidence from an adapter is trusted only within the local demonstration.

## Lifecycle and migration

`attach` negotiates manifest before Core attachment. `step` checks prior action's cancellation/deadline/permission, flushes cancellations before polling, receives a fresh frame, ticks Core, then flushes pending RPCs. A host step cannot overlap another. `migrate` validates a candidate snapshot and destination connection, then requests source cancellation; only after acknowledgement does it commit the destination. Failure faults the source host; a new target is closed. `close` clears attachment. There is no automatic replay after a transport fault. A completed external side effect can still be uncertain if acknowledgement was lost. To safely reconnect actual equipment, reconcile receipts with the source first; do not simply restore and rerun an ambiguous goal. This is a single-host proof of concept, not a distributed transactional protocol or exactly-once delivery system.

## Implementing another device

Implement the four methods, stable IDs, explicit permission enforcement, evidence semantics for each supported action, bounded operation execution, and cancellation. Unknown semantic capabilities need action descriptors; a manifest alone cannot teach Core new action meaning. The supplied Python service demonstrates only simulated notifications and inspections, without real sensors or actuators. For physical deployment independent device-side watchdogs, authenticated communications, actual sensor schemas and unit calibration, durable receipts, timeout/cancellation semantics, hardware interlocks and real validation are required. Killing a child process is not evidence of physical stopping. This release supplies no hardware motion driver and makes no claim of safety certification.
