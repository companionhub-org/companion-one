// Device-neutral planar dead reckoning. Heading: +z forward, positive toward +x.
// No simulator imports. Translation is expressed in the previous body frame.
const locAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const locPoint = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.z);
const locRound = (v) => Math.round(v * 1e12) / 1e12;
export function localRotate(p, h) {
  const c = Math.cos(h),
    s = Math.sin(h);
  return { x: c * p.x + s * p.z, z: -s * p.x + c * p.z };
}
export function localRelative(p, origin, h) {
  return localRotate({ x: p.x - origin.x, z: p.z - origin.z }, -h);
}
export function localProject(p, origin, h) {
  const q = localRotate(p, h);
  return { x: locRound(origin.x + q.x), z: locRound(origin.z + q.z) };
}
export class PlanarLocalizer {
  constructor({ maxPositionSigma = 0.3, maxHeadingSigma = 0.2 } = {}) {
    this.maxPositionSigma = maxPositionSigma;
    this.maxHeadingSigma = maxHeadingSigma;
    this.reset({ x: 0, z: 0 }, 0, 0);
  }
  reset(pose, heading, time) {
    if (!locPoint(pose) || !Number.isFinite(heading) || !Number.isFinite(time))
      throw Error('Invalid localization anchor');
    this.pose = { ...pose };
    this.heading = locAngle(heading);
    this.time = time;
    this.positionVariance = 0;
    this.headingVariance = 0;
    this.valid = true;
    this.samples = 0;
  }
  // Variances are engineering uncertainty proxies, not a calibrated probabilistic filter.
  ingest(m) {
    if (
      !m ||
      !Number.isFinite(m.time) ||
      m.time <= this.time ||
      !locPoint(m.translation) ||
      ![m.encoderYaw, m.gyroYaw, m.translationSigma, m.encoderSigma, m.gyroSigma].every(
        Number.isFinite,
      ) ||
      [m.translationSigma, m.encoderSigma, m.gyroSigma].some((x) => x < 0)
    )
      throw Error('Invalid motion observation');
    const dt = m.time - this.time;
    if (dt > 1.001) {
      this.valid = false;
      this.time = m.time;
      return this.snapshot();
    }
    const d = Math.hypot(m.translation.x, m.translation.z);
    if (d > 3 * dt + 0.05 || Math.abs(m.encoderYaw) > Math.PI || Math.abs(m.gyroYaw) > Math.PI) {
      this.valid = false;
      this.time = m.time;
      return this.snapshot();
    }
    const ve = m.encoderSigma ** 2,
      vg = m.gyroSigma ** 2;
    const w = ve + vg > 0 ? ve / (ve + vg) : 0.5;
    const disagreement = locAngle(m.gyroYaw - m.encoderYaw);
    if (Math.abs(disagreement) > 0.2) {
      this.valid = false;
      this.time = m.time;
      return this.snapshot();
    }
    this.pose = localProject(m.translation, this.pose, this.heading);
    this.positionVariance += m.translationSigma ** 2 + d * d * this.headingVariance;
    this.headingVariance += (ve + vg > 0 ? (ve * vg) / (ve + vg) : 0) + disagreement ** 2 * 0.25;
    this.heading = locAngle(this.heading + m.encoderYaw + w * disagreement);
    this.time = m.time;
    this.samples++;
    return this.snapshot();
  }
  snapshot() {
    const positionSigma = Math.sqrt(this.positionVariance),
      headingSigma = Math.sqrt(this.headingVariance);
    return {
      pose: { ...this.pose },
      heading: this.heading,
      time: this.time,
      samples: this.samples,
      valid: this.valid,
      positionSigma,
      headingSigma,
      usable:
        this.valid &&
        positionSigma <= this.maxPositionSigma &&
        headingSigma <= this.maxHeadingSigma,
    };
  }
  restore(record, time) {
    if (
      !record ||
      !locPoint(record.pose) ||
      Math.abs(record.pose.x) > 100 ||
      Math.abs(record.pose.z) > 100 ||
      !Number.isFinite(record.heading) ||
      Math.abs(record.heading) > Math.PI ||
      !Number.isFinite(record.positionSigma) ||
      record.positionSigma < 0 ||
      record.positionSigma > 100 ||
      !Number.isFinite(record.headingSigma) ||
      record.headingSigma < 0 ||
      record.headingSigma > 100 ||
      !Number.isSafeInteger(record.samples) ||
      record.samples < 0 ||
      typeof record.valid !== 'boolean'
    )
      throw Error('Invalid saved localization');
    this.reset(record.pose, record.heading, time);
    this.positionVariance = record.positionSigma ** 2;
    this.headingVariance = record.headingSigma ** 2;
    this.samples = record.samples;
    this.valid = record.valid;
  }
  // Scan samples already expressed relative to the sensor pose. Project into belief frame.
  projectFrame(frame) {
    return {
      ...frame,
      pose: { ...this.pose },
      heading: this.heading,
      localization: this.snapshot(),
      rays: frame.rays.map((r) => ({
        ...r,
        angle: locAngle(r.angle + frame.heading - this.heading),
      })),
      entities: frame.entities.map((e) => ({
        ...e,
        position: localProject(
          localRelative(e.position, frame.pose, frame.heading),
          this.pose,
          this.heading,
        ),
      })),
    };
  }
}
// Simulated encoder and integrated gyro: only relative increments cross the boundary.
export class VirtualMotionSensor {
  constructor() {
    this.sequence = 0;
  }
  sample(before, after, time, noise = false) {
    const translation = localRelative(after.pose, before.pose, before.heading),
      yaw = locAngle(after.heading - before.heading),
      d = Math.hypot(translation.x, translation.z),
      n = ++this.sequence;
    const tSigma = noise ? d * 0.012 : 0,
      eSigma = noise ? Math.abs(yaw) * 0.018 + d * 0.001 : 0,
      gSigma = noise ? Math.abs(yaw) * 0.008 + d * 0.001 : 0;
    const jitter = (s, k) => s * Math.sin(n * k);
    return {
      time,
      translation: {
        x: translation.x + jitter(tSigma, 7.31),
        z: translation.z + jitter(tSigma, 12.7),
      },
      encoderYaw: yaw + jitter(eSigma, 8.17),
      gyroYaw: yaw + jitter(gSigma, 11.3),
      translationSigma: tSigma,
      encoderSigma: eSigma,
      gyroSigma: gSigma,
    };
  }
}
