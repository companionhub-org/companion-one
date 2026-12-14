import { ROOM_BOUNDS, DOCK, DROP_MAT } from './simulation.mjs';
import { VISION_CLASSES, visionRay } from './vision.mjs';
// Simplified optical proxy scene. The output contains RGB and metric depth, never instance IDs.
// Geometric truth stays inside this renderer; no call to SimWorld.visible/landmarks.
const vcMin = -Math.PI * 0.44,
  vcMax = Math.PI * 0.28;
function vcBox(x, z, w, d, y0, y1, rgb) {
  return { lo: [x - w / 2, y0, z - d / 2], hi: [x + w / 2, y1, z + d / 2], rgb };
}
function vcHit(origin, dir, box, limit) {
  let lo = 0,
    hi = limit;
  for (let j = 0; j < 3; j++) {
    const v = origin[j],
      d = dir[j];
    if (Math.abs(d) < 1e-10) {
      if (v < box.lo[j] || v > box.hi[j]) return Infinity;
      continue;
    }
    let a = (box.lo[j] - v) / d,
      b = (box.hi[j] - v) / d;
    if (a > b) [a, b] = [b, a];
    lo = Math.max(lo, a);
    hi = Math.min(hi, b);
    if (hi < lo) return Infinity;
  }
  return lo > 1e-5 ? lo : Infinity;
}
export class VirtualRGBDCamera {
  constructor({ width = 240, height = 32, maxRange = 4.2, cameraHeight = 0.8 } = {}) {
    if (
      !Number.isInteger(width) ||
      !Number.isInteger(height) ||
      width < 32 ||
      height < 8 ||
      width * height > 100000 ||
      !Number.isFinite(maxRange) ||
      maxRange <= 0 ||
      maxRange > 30 ||
      !Number.isFinite(cameraHeight) ||
      cameraHeight <= 0
    )
      throw Error('Invalid camera settings');
    Object.assign(this, { width, height, maxRange, cameraHeight });
    this.rays = Array.from({ length: width * height }, (_, i) =>
      visionRay(i % width, Math.floor(i / width), width, height, vcMin, vcMax),
    );
    this.frame = null;
  }
  capture({ world, pose, heading, time, sequence, noise = false, dockEnabled = true }) {
    const b = ROOM_BOUNDS,
      objects = [],
      add = (id, x, z, w, d, y0, y1) =>
        objects.push(vcBox(x, z, w, d, y0, y1, VISION_CLASSES[id].rgb));
    for (const o of world.obstacles) {
      const h = { desk: 1.06, shelf: 1.3, plant: 1.2, crate: 0.7 }[o.id];
      if (h) add(o.id, o.x, o.z, o.w, o.d, 0, h);
      else objects.push(vcBox(o.x, o.z, o.w, o.d, 0, 1.5, [96, 104, 115]));
    }
    if (world.present) add('user', world.user.x, world.user.z, 0.48, 0.38, 0, 1.82);
    if (world.cube && !world.cube.held)
      add('cube', world.cube.x, world.cube.z, 0.25, 0.25, 0.015, 0.265);
    add('mat', DROP_MAT.x, DROP_MAT.z, 0.62, 0.62, 0, 0.028);
    if (dockEnabled) add('dock', DOCK.x, DOCK.z, 0.7, 0.7, 0, 0.24);
    const wall = [139, 151, 159];
    objects.push(
      vcBox(b.minX - 0.03, 0, 0.06, 7, 0, 2.8, wall),
      vcBox(b.maxX + 0.03, 0, 0.06, 7, 0, 2.8, wall),
      vcBox(0, b.minZ - 0.03, 9.4, 0.06, 0, 2.8, wall),
      vcBox(0, b.maxZ + 0.03, 9.4, 0.06, 0, 2.8, wall),
      vcBox(0, 0, 9.4, 6.8, -0.05, 0, [84, 105, 123]),
    );
    const n = this.width * this.height,
      rgb = new Uint8Array(n * 3),
      depth = new Float32Array(n),
      origin = [pose.x, this.cameraHeight, pose.z],
      c = Math.cos(heading),
      s = Math.sin(heading);
    for (let i = 0; i < n; i++) {
      const r = this.rays[i],
        dir = [c * r.x + s * r.z, r.y, -s * r.x + c * r.z];
      let best = this.maxRange,
        color = [34, 42, 54];
      for (const o of objects) {
        const d = vcHit(origin, dir, o, best);
        if (d < best) {
          best = d;
          color = o.rgb;
        }
      }
      const hit = best < this.maxRange;
      depth[i] = hit
        ? Math.max(
            0.001,
            Math.min(
              this.maxRange,
              best + (noise ? 0.012 * Math.sin(i * 13.37 + sequence * 8.13) : 0),
            ),
          )
        : NaN;
      for (let j = 0; j < 3; j++)
        rgb[3 * i + j] = Math.max(
          0,
          Math.min(
            255,
            Math.round(color[j] + (noise ? 4 * Math.sin(i * 7.37 + j * 2.9 + sequence) : 0)),
          ),
        );
    }
    return (this.frame = {
      width: this.width,
      height: this.height,
      rgb,
      depth,
      verticalMin: vcMin,
      verticalMax: vcMax,
      maxRange: this.maxRange,
      time,
      sequence,
    });
  }
}
