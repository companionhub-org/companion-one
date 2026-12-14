import { ROOM_BOUNDS, DOCK, DROP_MAT, distance } from './simulation.mjs';
// Idealized planar range scanner and semantic detector. Reads truth only at the sensor boundary.
function rayBox(p, dx, dz, o) {
  let lo = 0,
    hi = Infinity;
  for (const [v, d, min, max] of [
    [p.x, dx, o.x - o.w / 2, o.x + o.w / 2],
    [p.z, dz, o.z - o.d / 2, o.z + o.d / 2],
  ]) {
    if (Math.abs(d) < 1e-10) {
      if (v < min || v > max) return Infinity;
      continue;
    }
    let a = (min - v) / d,
      b = (max - v) / d;
    if (a > b) [a, b] = [b, a];
    lo = Math.max(lo, a);
    hi = Math.min(hi, b);
    if (hi < lo) return Infinity;
  }
  return lo;
}
export class SimSensors {
  constructor({ range = 4.2, beams = 72 } = {}) {
    this.range = range;
    this.beams = beams;
    this.sequence = 0;
    this.cached = null;
    this.key = null;
  }
  sample({
    world,
    pose,
    heading,
    time,
    environment,
    rangeEnabled = true,
    semanticEnabled = true,
    noise = false,
  }) {
    // Repeated reads within the same simulation step do not generate extra evidence.
    const key = JSON.stringify([
      time,
      environment,
      pose.x,
      pose.z,
      heading,
      world.revision,
      world.present,
      world.user.x,
      world.user.z,
      world.obstacle,
      rangeEnabled,
      semanticEnabled,
      noise,
    ]);
    if (key === this.key) return this.cached;
    const rays = [];
    const b = ROOM_BOUNDS;
    if (rangeEnabled)
      for (let i = 0; i < this.beams; i++) {
        const angle = heading + (i * 2 * Math.PI) / this.beams,
          dx = Math.cos(angle),
          dz = Math.sin(angle);
        let wall = Math.min(
          dx > 1e-10 ? (b.maxX - pose.x) / dx : dx < -1e-10 ? (b.minX - pose.x) / dx : Infinity,
          dz > 1e-10 ? (b.maxZ - pose.z) / dz : dz < -1e-10 ? (b.minZ - pose.z) / dz : Infinity,
        );
        let d = Math.min(wall, ...world.obstacles.map((o) => rayBox(pose, dx, dz, o)));
        const hit = d <= this.range;
        const jitter =
          noise && hit ? 0.025 * Math.sin((this.sequence + 1) * 91.713 + i * 19.31) : 0;
        rays.push({ angle, distance: Math.max(0, Math.min(this.range, d + jitter)), hit });
      }
    const entities = [];
    if (semanticEnabled) {
      for (const mark of world.landmarks(pose))
        entities.push({
          id: mark.id,
          position: { x: mark.x, z: mark.z },
          confidence: 0.9,
          solid: true,
        });
      if (world.present && world.visible(pose, world.user, this.range))
        entities.push({ id: 'user', position: { ...world.user }, confidence: 0.95 });
      if (world.cube && !world.cube.held && world.visible(pose, world.cube, this.range))
        entities.push({
          id: 'cube',
          position: { x: world.cube.x, z: world.cube.z },
          confidence: 0.95,
        });
      if (world.visible(pose, DROP_MAT, this.range))
        entities.push({ id: 'mat', position: { ...DROP_MAT }, confidence: 0.95 });
      if (world.visible(pose, DOCK, this.range))
        entities.push({ id: 'dock', position: { ...DOCK }, confidence: 0.95 });
    }
    // No rays cross occluders; semantic IDs/positions are idealized detections, not RGB recognition.
    this.key = key;
    this.cached = {
      environment,
      time,
      sequence: ++this.sequence,
      pose: { ...pose },
      heading,
      rays,
      entities,
    };
    return this.cached;
  }
}
