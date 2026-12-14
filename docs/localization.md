# Companion One — development: localization

This is an internal development build, not a release. The new module `src/localization.mjs` is device-neutral and does not import simulation or rendering. The cognitive `src/core.mjs` is unchanged. The physical simulator, sensor and actuator adapter are separate from estimation and belief-only planning.

## Data flow

1. At registration the body receives a known initial position and heading. In the simulator this is provided by laboratory setup. No absolute position updates are required for normal motion estimation.
2. `VirtualMotionSensor` obtains relative translation in the previous body frame, encoder yaw increment and integrated gyro yaw increment. It emulates these measurements from the simulation's physical state; optional deterministic perturbation models imperfect measurements. No absolute position is included in the motion observation.
3. `PlanarLocalizer.ingest` integrates local translation and combines the two yaw measurements with weights based on their reported variance. Heading is measured from +z toward +x. A simple position/heading uncertainty proxy accumulates over movement. No covariance calibration or full Kalman filter is claimed.
4. `projectFrame` converts scanner directions and semantic detections into the estimated coordinate frame. The occupancy map and route planning consume this estimated frame. The virtual actuator boundary converts planned coordinates to relative requests; the physical controller executes them in the simulated world. The physical collision interlock remains independent.
5. Invalid, implausible or conflicting observations and uncertainty above 0.30 m or 0.20 rad block motion. Non-motion communication can still work. Map evidence is no longer refreshed while localization is invalid. A lab-only `Register known pose` button clears the map and registers a known simulator pose; this is not autonomous relocalization.

## Persistence and portability

Local checkpoints preserve pose estimate, heading, uncertainty, sample count and validity, including inactive bodies. Old checkpoints without localization data register the stored simulator pose. Portable exports do not contain the body-specific localization state. A newly attached device starts at a known registration point on the current simulation clock. Explicit laboratory repositioning resets the estimate and map. The virtual sensor and actuator are simulation-specific, while the estimator takes only relative motion observations. A future physical adapter would provide its own measurements, timing, registration and actuator implementation.

## Intermediate tests

Run `npm test` (Node.js >=20). 184 tests passed, including the 171 inherited tests and 13 localization tests. New tests cover coordinate transforms, weighted heading fusion, invalid observations, drift and uncertainty, navigation with noise, movement interlock, checkpoint validation and migration. Browser smoke test uses Chromium, injected HTML and an in-memory storage shim. It checks the existing interaction flow plus localization diagnostics and explicit registration. Real browser persistence, microphone, audio, real hardware and full safety validation remain untested.

## Remaining engineering gaps

- No SLAM, scan matching, loop closure, autonomous relocalization or absolute correction source. Dead reckoning can drift. Uncertainty thresholds are heuristic and not safety guarantees.
- Simulated gyro increments and encoders share the same underlying truth; they are not independent physical sensors. The diagnostic VirtualIMU is still separate. Noise is deterministic and simplified; no calibration, realistic bias drift or asynchronous multi-rate fusion.
- The world model is planar and semantic observations use simulated labels, not RGB computer vision. No sophisticated dynamic-object tracking or map correction.
- The actuator and collision/contact verification still use physical simulator truth at their boundaries. A real implementation requires independently verified controllers and sensors.
- Articulated physics, full conversational intelligence and real hardware integration remain unfinished. This is not a final audit or a product release; visual design was not revisited.
