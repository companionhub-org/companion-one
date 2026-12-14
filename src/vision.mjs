// Device-neutral RGB-D processing. No simulator imports. Camera convention: +z forward,
// +x right, +y up; equirectangular horizontal field of view, bounded vertical field.
// These are calibrated colored-object prototypes, NOT a general-purpose vision model.
export const VISION_CLASSES = Object.freeze({
  desk: { rgb: [166, 122, 91], w: 2.45, d: 1.1, solid: true },
  shelf: { rgb: [105, 92, 76], w: 0.83, d: 1.15, solid: true },
  plant: { rgb: [51, 137, 72], w: 0.57, d: 0.57, solid: true },
  crate: { rgb: [190, 101, 44], w: 0.78, d: 0.98, solid: true },
  user: { rgb: [77, 111, 184], w: 0.48, d: 0.38, solid: false },
  cube: { rgb: [235, 190, 48], w: 0.25, d: 0.25, solid: false },
  mat: { rgb: [41, 166, 156], w: 0.62, d: 0.62, solid: false },
  dock: { rgb: [165, 68, 177], w: 0.7, d: 0.7, solid: false },
});
export function visionRay(u, v, width, height, verticalMin, verticalMax) {
  const az = ((u + 0.5) / width) * 2 * Math.PI - Math.PI,
    el = verticalMax - ((v + 0.5) / height) * (verticalMax - verticalMin),
    c = Math.cos(el);
  return { x: Math.sin(az) * c, y: Math.sin(el), z: Math.cos(az) * c };
}
const visionFinite = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.z);
export class RGBDDetector {
  constructor({ classes = VISION_CLASSES, minPixels = 3, maxColorDistance = 32 } = {}) {
    this.classes = Object.entries(classes);
    this.minPixels = minPixels;
    this.maxColorDistance = maxColorDistance;
  }
  detect(f) {
    const { width: w, height: h, rgb, depth, verticalMin, verticalMax, maxRange } = f ?? {};
    if (
      !Number.isSafeInteger(w) ||
      !Number.isSafeInteger(h) ||
      w < 1 ||
      h < 1 ||
      w * h > 1e6 ||
      !(rgb instanceof Uint8Array) ||
      rgb.length !== 3 * w * h ||
      !(depth instanceof Float32Array) ||
      depth.length !== w * h ||
      ![verticalMin, verticalMax, maxRange].every(Number.isFinite) ||
      verticalMin < -Math.PI / 2 ||
      verticalMax > Math.PI / 2 ||
      verticalMin >= verticalMax ||
      maxRange <= 0 ||
      maxRange > 30
    )
      throw Error('Invalid RGB-D frame');
    const groups = new Map();
    for (let i = 0; i < depth.length; i++) {
      const d = depth[i];
      if (!Number.isFinite(d) || d <= 0 || d > maxRange) continue;
      let label = null,
        best = this.maxColorDistance ** 2;
      for (const [id, c] of this.classes) {
        const e =
          (rgb[3 * i] - c.rgb[0]) ** 2 +
          (rgb[3 * i + 1] - c.rgb[1]) ** 2 +
          (rgb[3 * i + 2] - c.rgb[2]) ** 2;
        if (e < best) {
          best = e;
          label = id;
        }
      }
      if (!label) continue;
      const ray = visionRay(i % w, Math.floor(i / w), w, h, verticalMin, verticalMax);
      const p = { x: ray.x * d, y: ray.y * d, z: ray.z * d };
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label).push(p);
    }
    // Single instance per calibrated class in this test room. Infer a coarse center from visible depth surfaces.
    // For a body-relative cloud, assume the target orientation is unknown. The world-aligned fit below
    // uses the estimated camera heading (not simulator truth) provided by the consumer.
    return [...groups]
      .filter(([, p]) => p.length >= this.minPixels)
      .map(([id, points]) => ({
        id,
        points,
        pixels: points.length,
        confidence: Math.min(0.95, 0.52 + points.length * 0.012),
        solid: this.classes.find(([k]) => k === id)[1].solid,
      }));
  }
  estimate(detections, heading) {
    if (!Number.isFinite(heading)) throw Error('Invalid heading');
    const c = Math.cos(heading),
      s = Math.sin(heading);
    return detections.map((d) => {
      const spec = this.classes.find(([id]) => id === d.id)?.[1];
      if (!spec || !d.points.length) throw Error('Unknown detection');
      const pts = d.points.map((p) => ({ x: c * p.x + s * p.z, z: -s * p.x + c * p.z }));
      const center = (key, size) => {
        let lo = Infinity,
          hi = -Infinity;
        for (const p of pts) {
          lo = Math.min(lo, p[key]);
          hi = Math.max(hi, p[key]);
        }
        const span = hi - lo;
        if (d.id === 'mat' || span >= size * 0.72 || (lo <= 0 && hi >= 0)) return (lo + hi) / 2;
        if (lo > 0) return lo + size / 2;
        if (hi < 0) return hi - size / 2;
        return (hi + lo) / 2;
      };
      return {
        id: d.id,
        offset: { x: center('x', spec.w), z: center('z', spec.d) },
        confidence: d.confidence,
        solid: d.solid,
        pixels: d.pixels,
      };
    });
  }
}
// Bounded class tracks, using observations only. No prediction ever becomes a fresh detection.
export class VisualTracks {
  constructor({ ttl = 3, maxTracks = 32 } = {}) {
    this.ttl = ttl;
    this.maxTracks = maxTracks;
    this.tracks = new Map();
    this.time = -Infinity;
    this.sequence = -1;
  }
  update(entities, time, sequence) {
    if (
      !Number.isFinite(time) ||
      !Number.isSafeInteger(sequence) ||
      !Array.isArray(entities) ||
      entities.some((e) => typeof e.id !== 'string' || !visionFinite(e.position))
    )
      throw Error('Invalid tracks observation');
    if (sequence <= this.sequence || time < this.time) return this.snapshot();
    this.time = time;
    this.sequence = sequence;
    const seen = new Set();
    for (const e of entities) {
      seen.add(e.id);
      const old = this.tracks.get(e.id),
        dt = old ? time - old.lastSeen : 0;
      const velocity =
        old && dt > 0 && dt <= this.ttl
          ? { x: (e.position.x - old.position.x) / dt, z: (e.position.z - old.position.z) / dt }
          : { x: 0, z: 0 };
      this.tracks.delete(e.id);
      this.tracks.set(e.id, {
        id: e.id,
        position: { ...e.position },
        velocity,
        lastSeen: time,
        status: 'visible',
      });
    }
    for (const [id, t] of this.tracks) {
      if (time - t.lastSeen > this.ttl) this.tracks.delete(id);
      else if (!seen.has(id)) t.status = 'lost';
    }
    while (this.tracks.size > this.maxTracks) this.tracks.delete(this.tracks.keys().next().value);
    return this.snapshot();
  }
  snapshot() {
    return [...this.tracks.values()].map((t) => ({
      ...t,
      position: { ...t.position },
      velocity: { ...t.velocity },
    }));
  }
}
