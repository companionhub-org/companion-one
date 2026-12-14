# v0.3 — Perception and world model

## Data flow

Simulator truth → SimSensors → timestamped observations → WorldBelief → contextual memory and current goal evidence → unchanged hardware-independent planning interface. The 3D renderer separately reads simulator state. The intelligence's perceived map is available in the optional engineering inspector.

## Frame contract

`{environment, sequence, time, pose:{x,z}, heading, rays:[{angle,distance,hit}], entities:[{id,position:{x,z},confidence,solid?}]}`.

- Coordinates are metres in a registered, local ground-plane frame; ray angles are in radians in that frame, measured from +X toward +Z. `heading` is optional body telemetry and follows the simulator's +Z-forward orientation convention. A physical adapter must transform its sensor coordinates and estimate pose before ingesting.
- `sequence` increases per sensor session; time is monotonic simulation/adapter seconds. A duplicate sequence is not integrated again. New environment means a new belief instance. Invalid frames are rejected.
- Simulated range: 72 rays over 360°, max 4.2 m. Rays intersect fixture rectangles and room walls. Semantic labels/positions are idealized, gated by range and occlusion. The classifier is not a trained vision model. Optional `solid` marks entities whose prior occupied position can be contradicted by observed free space.
- `perception.range` and `perception.semantic` can be independently removed or denied; neither creates new observations while disabled. Current capabilities for actions remain governed by the v2 contract.

## Belief algorithm

A sparse 25 cm grid accumulates bounded occupancy evidence: occupied +1.4, free −0.85, with previous contradictory evidence discounted by 0.25. Hits override free markings for the same cell in a frame. Unseen cells are unknown; evidence expires after 60 simulation seconds. This is a deterministic heuristic, not a probabilistically calibrated SLAM implementation. Map memory is bounded to 12,000 cells.

Entity states: `visible` (latest frame), `remembered` (not currently seen), `stale` (older than 15 s), `contradicted` (solid prior position has current free-space evidence). Absence of detection alone does not prove absence. Reobservation refreshes records, including moved entities. Negative evidence is approximate because cell resolution and beam spacing are finite.

The host keeps one structured contextual memory per entity and environment, with confidence, observed position and time. Legacy v0.2 textual memories still load, but may coexist with newly structured entries. On migration, portable goals/identity/memories survive, current pose, map, plans and device-local goals do not. Contextual records require re-observation. Snapshot format stays compatible with `one-v2`; browser storage uses new v3 keys with fallback to v2.

## Goal evidence

`find TARGET` creates a portable goal `desired:{targetObserved:true}`, `payload:{target}`. The semantic target identifier is interpreted by the adapter for the current environment. The goal can only succeed on a current detection, not an old memory. Mobile adapters can move through predetermined search points; a remembered position may reorder those points. The stationary adapter can observe without moving; unreachable targets remain unfinished. `where TARGET` reports current or last-known observations with validity status. The action descriptors are capability-based, not device-specific. Legacy adapters continue working with existing action types; the new optional goal argument enables goal-specific target evidence.

## What remains

The integrated navigator now uses the belief grid and selects search viewpoints from observed cells. The simulator still supplies perfect pose for sensing and ground-truth collision interlocks. Legacy A* is retained for regression tests; see `navigation.md`. There is no image-based recognition, camera pipeline, articulated physics, learning, real hardware or LLM. A future physical adapter needs independent collision safety and localization; the map cannot certify safe motion. A real device must independently validate semantics, timestamps, sensor uncertainty, authentication, cancellation, and action receipts.
