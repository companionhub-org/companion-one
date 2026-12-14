// Device-neutral planar range-scan matching. No access to world geometry or truth pose.
// Local coordinates use +z forward and yaw positive toward +x.
import { localProject } from './localization.mjs';
const smAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const smDist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const smPoint = (p) =>
  p && Number.isFinite(p.x) && Number.isFinite(p.z) && Math.abs(p.x) <= 100 && Math.abs(p.z) <= 100;
export function relativeScan(frame) {
  return frame.rays.map((r) =>
    r.hit && r.distance >= 0.08 && r.distance <= 30
      ? {
          x: Math.cos(r.angle + frame.heading) * r.distance,
          z: Math.sin(r.angle + frame.heading) * r.distance,
        }
      : null,
  );
}
function scanSegments(points, pose, heading) {
  const p = points.map((q) => q && localProject(q, pose, heading));
  const segments = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[i],
      b = p[(i + 1) % p.length];
    if (!a) continue;
    const end = b && smDist(a, b) < 0.65 ? b : a;
    segments.push({ a, b: end, dx: end.x - a.x, dz: end.z - a.z });
  }
  return segments;
}
function scanScore(points, pose, heading, segments) {
  let error = 0,
    inliers = 0;
  const c = Math.cos(heading),
    s = Math.sin(heading);
  for (const p of points) {
    const x = pose.x + c * p.x + s * p.z,
      z = pose.z - s * p.x + c * p.z;
    let best = 0.25 ** 2;
    for (const t of segments) {
      const dx = x - t.a.x,
        dz = z - t.a.z;
      const n = t.dx * t.dx + t.dz * t.dz;
      const u = n ? Math.max(0, Math.min(1, (dx * t.dx + dz * t.dz) / n)) : 0;
      const d = (dx - u * t.dx) ** 2 + (dz - u * t.dz) ** 2;
      if (d < best) best = d;
    }
    error += best;
    if (best < 0.1 ** 2) inliers++;
  }
  return { loss: error / points.length, overlap: inliers / points.length };
}
export class ScanAtlas {
  constructor(environment) {
    this.environment = environment;
    this.frames = [];
    this.lastSequence = -1;
    this.lastAttempt = -Infinity;
    this.corrections = 0;
    this.status = 'collecting';
    this.maxFrames = 12;
  }
  remember(frame) {
    if (frame.environment !== this.environment) return false;
    const points = relativeScan(frame);
    if (
      points.filter(Boolean).length < 20 ||
      this.frames.some(
        (f) =>
          smDist(f.pose, frame.pose) < 0.65 && Math.abs(smAngle(f.heading - frame.heading)) < 0.45,
      )
    )
      return false;
    this.frames.push({ pose: { ...frame.pose }, heading: frame.heading, points });
    if (this.frames.length > this.maxFrames) this.frames.splice(1, 1);
    return true;
  }
  match(frame, { recovery = false } = {}) {
    if (frame.environment !== this.environment) return { ok: false, reason: 'wrong_environment' };
    const points = relativeScan(frame).filter(Boolean);
    if (points.length < 20 || !this.frames.length)
      return { ok: false, reason: 'insufficient_scan_history' };
    const segments = this.frames.flatMap((f) => scanSegments(f.points, f.pose, f.heading));
    // Reject a single dominant line: it cannot constrain all three planar degrees of freedom.
    let xx = 0,
      zz = 0,
      xz = 0;
    for (const t of segments) {
      const n = Math.hypot(t.dx, t.dz);
      if (n < 0.03) continue;
      xx += (t.dx * t.dx) / n;
      zz += (t.dz * t.dz) / n;
      xz += (t.dx * t.dz) / n;
    }
    if (xx + zz < 1 || (xx * zz - xz * xz) / (xx + zz) ** 2 < 0.035)
      return { ok: false, reason: 'degenerate_geometry' };
    const starts = recovery
      ? [{ pose: frame.pose, heading: frame.heading }, ...this.frames]
      : [{ pose: frame.pose, heading: frame.heading }];
    const candidates = [],
      seen = new Set();
    const evaluate = (x, z, h) => {
      h = smAngle(h);
      const key = [x, z, h].map((v) => Math.round(v * 1000)).join(',');
      if (seen.has(key)) return;
      seen.add(key);
      const pose = { x, z };
      const q = { pose, heading: h, ...scanScore(points, pose, h, segments) };
      candidates.push(q);
    };
    for (const f of starts)
      for (let i = -2; i <= 2; i++)
        for (let j = -2; j <= 2; j++)
          for (let k = -2; k <= 2; k++)
            evaluate(f.pose.x + i * 0.15, f.pose.z + j * 0.15, f.heading + k * 0.12);
    candidates.sort((a, b) => a.loss - b.loss);
    const seeds = candidates.slice(0, 6);
    for (const step of [0.05, 0.015]) {
      const prior = step === 0.05 ? seeds : candidates.sort((a, b) => a.loss - b.loss).slice(0, 3);
      for (const f of prior)
        for (let i = -1; i <= 1; i++)
          for (let j = -1; j <= 1; j++)
            for (let k = -1; k <= 1; k++)
              evaluate(f.pose.x + i * step, f.pose.z + j * step, f.heading + k * step * 0.8);
    }
    candidates.sort((a, b) => a.loss - b.loss);
    const best = candidates[0];
    if (best.overlap < 0.72 || best.loss > 0.009)
      return { ok: false, reason: 'weak_match', overlap: best.overlap };
    const rival = candidates.find(
      (q) => smDist(q.pose, best.pose) > 0.18 || Math.abs(smAngle(q.heading - best.heading)) > 0.14,
    );
    if (rival && rival.loss - best.loss < 0.0012)
      return { ok: false, reason: 'ambiguous_match', overlap: best.overlap };
    const original = scanScore(points, frame.pose, frame.heading, segments);
    if (!recovery && best.loss > original.loss - 0.00015)
      return { ok: false, reason: 'no_material_improvement', overlap: best.overlap };
    return {
      ok: true,
      pose: best.pose,
      heading: best.heading,
      overlap: best.overlap,
      loss: best.loss,
    };
  }
  snapshot() {
    return {
      environment: this.environment,
      frames: JSON.parse(JSON.stringify(this.frames)),
      corrections: this.corrections,
    };
  }
  restore(data) {
    if (
      !data ||
      data.environment !== this.environment ||
      !Array.isArray(data.frames) ||
      data.frames.length > this.maxFrames ||
      !Number.isSafeInteger(data.corrections) ||
      data.corrections < 0 ||
      data.frames.some(
        (f) =>
          !f ||
          !smPoint(f.pose) ||
          !Number.isFinite(f.heading) ||
          Math.abs(f.heading) > Math.PI ||
          !Array.isArray(f.points) ||
          f.points.length > 720 ||
          f.points.filter(Boolean).length < 20 ||
          f.points.some((p) => p !== null && (!smPoint(p) || Math.hypot(p.x, p.z) > 30.01)),
      )
    )
      throw Error('Invalid scan atlas');
    this.frames = JSON.parse(JSON.stringify(data.frames));
    this.corrections = data.corrections;
    this.status = 'restored';
  }
}
