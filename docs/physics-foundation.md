# Physics Foundation — development continuation (unreleased)

## Baseline and scope
Original handoff: Companion-One-Transfer-Reliability.zip. ZIP integrity and all 165 manifest entries verified. Node 22.16.0 Linux x86_64 reproduced 331/331 tests. The original Core SHA256 is unchanged: `23b80d454f2c2f41fe2c2241a9df48a64d000c151ef18c14f30238caf19311cb`. No release number, design changes, or change to portable identity, checkpoint schema or device wire protocol.

This increment adds an opt-in Node-only Rapier 3D WASM **crate** backend, not full articulated physics. The legacy planar body still moves and balances as before. Cube pickup/place remains kinematic. The robot is represented in the prop solver by a conservative fixed collision proxy updated at each product tick; no robot contact feedback or reaction forces are computed. Crate rotation is locked to retain the existing axis-aligned navigation and rendering footprint. The solver uses gravity, a floor, wall/fixture colliders, friction, damping, mass, CCD and 120 Hz substeps. Parameters are provisional. External prop results are checked against existing geometry; on overlap/out-of-bounds the old position is retained and velocity reset, so that solver tolerance does not invalidate navigation or checkpoint geometry. This interlock is not physical contact resolution. Floor/fixture geometries are conservative proxy shapes. Dynamic crate impulse input retains its existing bounded velocity semantics. Only x,z and planar velocity are exposed; vertical state and rotations are not yet consumed by the renderer. No actual Rapier run has succeeded in the current environment.

`SimWorld` owns the optional backend boundary. `LocalHost` attaches an instance on startup, releases it on migration/rollback/shutdown, and attaches a new instance to the restored world. A backend fault stops runtime rather than silently changing solver. Explicit `--rapier-props` initialization fails before the local state writer is opened if the package is unavailable. Existing checkpoints freeze props and discard transient velocities on restore, as before; backend instances and solver state are not persisted. Backend selection is process-local. Standalone HTML and headless mode remain planar. Use a separate development state directory to avoid mixing solver behavior with existing local state.

## How to qualify on the target Mac (Node 22 ARM64)
The exact package is pinned in an explicit installation script. No dependency was installed and no npm lockfile was fabricated. The compat distribution embeds WASM; see https://www.rapier.rs/docs/user_guides/javascript/getting_started_js/ and https://www.rapier.rs/javascript3d/classes/RigidBodyDesc.html. Package API use was checked against public documentation, not executed with the genuine engine. The first required action is actual dependency installation and strict qualification; if any test fails, preserve output and do not use the new backend as qualified.

```sh
node -v
node -p 'process.platform + " " + process.arch'
npm run physics:install
npm run physics:qualify
npm test
npm run build
npm run live -- --dir ./one-state-physics --rapier-props
```
Open http://127.0.0.1:8790/ for the live client. GET /api/state reports `propPhysics: "external"` when attached and `"planar"` in default mode. This is configuration telemetry, not a qualification result. The existing live UI toggles the crate but does not expose a new impulse control; qualification invokes the existing world impulse method directly. The three strict real-engine scenarios check motion/settling, collision/bounds and integration with migration/restart; the third records elapsed time and RSS on the host. They fail at import if the package is absent; no skipping or mock substitutions. They are preliminary qualification, not endurance, full-physics, hardware or release tests. To use the proven previous mode omit `--rapier-props`.

## Actual verification, 2026-12-09
- Baseline: 331/331, 13.686 s.
- After changes: 337/337, 14.413 s. Six added tests exercise the backend boundary with a deliberately simple contract fixture, not Rapier. Lifecycle, rejection, fault and writer-lock tests passed.
- Build, independent Python device demo and standalone and live Chromium smoke tests passed. Browser tests use injected HTML, storage shim or test fetch bridge; native file/loopback navigation and disk storage not tested by browser smoke. No actual microphone or audio.
- Both npm registry lookup and installation attempt failed with DNS `EAI_AGAIN`. Strict qualification exited nonzero before any real-engine test scenario, `ERR_MODULE_NOT_FOUND`. No claims about actual Rapier simulation or Mac performance. Ollama/model not run.

## Files and next gate
`src/rapier-props.mjs`, `src/simulation.mjs`, `src/local-host.mjs`, `server/runtime-server.mjs`, `package.json`, `tests/prop-physics-boundary.test.mjs`, `qualification/rapier-props.test.mjs`, rebuilt `index.html`, docs and reports. Existing `live.html` rebuilt without design change. See handoff patch for exact source changes.
Next: install/qualify real Rapier on target, fix compatibility/contact defects if present, then move from crate backend to articulated robot dynamics and contact-driven locomotion/balance. General grasp constraints, real model/audio, robust perception and comprehensive integration/endurance/audit remain open. Status: In Development.
