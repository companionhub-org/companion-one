> Historical baseline physics specification. Current articulated-leg extension: [articulation.md](articulation.md). Horizontal locomotion still uses the reduced-order planar controller.

# V0.8 — Reduced-order physical simulation

## Scope and design

The device adapter now instantiates `DynamicBody`, a ground-plane motion controller with 120 Hz substeps under the existing 4 Hz product scheduler. The Core, planner, memory, learning and portable snapshot remain unchanged. The legacy `KinematicBody` remains for older regression coverage and route bookkeeping; `DynamicBody` replaces its movement integration. This is not a full 3D rigid-body engine or articulated robot controller.

| Body model | Mass (kg) | Max speed (m/s) | Acceleration (m/s²) | Braking (m/s²) | Yaw limit (rad/s) |
|---|---:|---:|---:|---:|---:|
| Biped / Mobile | 5.2 | 1.25 | 1.8 | 2.6 | 3.2 |
| Quadruped / Pet | 4.0 | 1.55 | 2.6 | 3.2 | 4.5 |
| Fixed / Desktop | 3.2 | 0 | 0 | 0 | 0 |

Values are illustrative software parameters, not calibrated physical robot specifications. Each path segment uses a speed target capped by configured speed and the stopping-distance expression sqrt(2 * braking * remaining distance). Motion is constrained along the chosen path; turns are rate-limited and generally occur at rest. The safety interlock stops motion immediately if the next swept segment is obstructed, on cancellation, or on an actuator fault. This is intentionally not an inertia-preserving collision solver. No collision forces are transferred between bodies. Battery drain still uses the previous simplified distance and idle consumption model.

A reduced-order damped pitch/roll response models a torso's reaction to acceleration and externally applied angular disturbances. A threshold sets a simulated instability latch; the adapter rejects subsequent mobility actions until manually righted. There is no modeled center-of-mass support polygon, contact-foot solver, self-righting or true fall dynamics. Gait phase is now derived from simulated travel rather than display frame time. The rendered limbs are still kinematic illustrations, not physical joints.

## Dynamic environment

A crate can receive an external impulse, move with planar friction, and stop against boundaries, static fixtures or the robot's conservative collision envelope. A position change increments the world revision and can trigger a fresh route calculation. The user controls these disturbances through the inspector; the companion has no grasp/push capability. The human avatar is not a dynamic collision body. The integrated route planner now uses the observed belief map; fixture geometry is used by simulated sensing and the independent collision interlock. See `navigation.md`.

## Sensors

`VirtualIMU` provides ideal or deterministic bounded-noise samples of approximate specific force, angular velocity and tilt. The range scanner optionally adds up to ±0.025 m error to hit distances. Semantic labels, localization and hit classification remain idealized. Noise is off by default for compatibility with previous experiments. The IMU is diagnostic telemetry; it does not feed a pose estimator or physical balance controller. Repeated reads of the same sample do not advance the noise generator.

## Integration boundary

`SimDevice.observe().telemetry` adds optional `physics` and `imu` records. Physical state, fault injection and sensor noise settings are device-local, not part of the portable companion identity. Migration cancels old motion and reconstructs a new body. The unchanged Core can still attach to the independent non-simulation adapter. A real robot would require its own local motion controller, sensors, calibration, safety mechanisms and conformance testing. No hardware drivers or physical validation are supplied.

## Reproducible validation

`npm test` runs the previous 105 tests and 16 added physical simulation tests. Scenarios cover acceleration, turn rate, gait phase, perturbation/recovery, distinct body profiles, swept collision, crate friction/contact, repeatable sensor noise, actuator fault, migration and reminder completion with a moving obstacle. `npm run build` produces a single self-contained HTML. The browser smoke test uses injected HTML because this environment blocks file URLs; local storage is not verified. Results: `test-results.txt`, `browser-results.txt`.
