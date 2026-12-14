// Reduced-order articulated leg controller; no dependency on environment or cognition.
// SI units, sagittal hinge angles measured from the downward vertical.
const limbClamp = (v, a, b) => Math.max(a, Math.min(b, v));
const TAU_LIMB = 2 * Math.PI;
const leg = (id, x, z, phase) => ({ id, x, z, phase });
export const ARTICULATED_PROFILES = {
  biped: {
    upper: 0.32,
    lower: 0.27,
    height: 0.55,
    step: 0.28,
    lift: 0.065,
    stance: 0.65,
    mass: 5.2,
    torque: 13,
    inertia: [0.045, 0.027],
    limits: [
      [-1.5, 1.5],
      [0, 2.5],
    ],
    legs: [leg('left', -0.19, 0, 0), leg('right', 0.19, 0, 0.5)],
  },
  quadruped: {
    upper: 0.22,
    lower: 0.2,
    height: 0.385,
    step: 0.24,
    lift: 0.055,
    stance: 0.65,
    mass: 4,
    torque: 9,
    inertia: [0.03, 0.018],
    limits: [
      [-1.5, 1.5],
      [0, 2.5],
    ],
    legs: [
      leg('front-left', -0.25, 0.28, 0),
      leg('front-right', 0.25, 0.28, 0.5),
      leg('rear-left', -0.25, -0.28, 0.5),
      leg('rear-right', 0.25, -0.28, 0),
    ],
  },
  fixed: { legs: [] },
};
export function validateBodyDescription(p) {
  if (!p || !Array.isArray(p.legs) || p.legs.length > 8) throw Error('Invalid legs');
  if (!p.legs.length) return;
  for (const k of ['upper', 'lower', 'height', 'step', 'lift', 'mass', 'torque'])
    if (!Number.isFinite(p[k]) || p[k] <= 0 || p[k] > 100)
      throw Error('Invalid body parameter ' + k);
  if (
    p.height >= p.upper + p.lower ||
    p.lift >= p.height ||
    !Number.isFinite(p.stance) ||
    p.stance <= 0.5 ||
    p.stance >= 1 ||
    !Array.isArray(p.inertia) ||
    p.inertia.length !== 2 ||
    p.inertia.some((x) => !Number.isFinite(x) || x <= 0) ||
    !Array.isArray(p.limits) ||
    p.limits.length !== 2 ||
    p.limits.some(
      (x) => !Array.isArray(x) || x.length !== 2 || !x.every(Number.isFinite) || x[0] >= x[1],
    )
  )
    throw Error('Invalid joint parameters');
  const ids = new Set();
  for (const l of p.legs) {
    if (
      !l ||
      typeof l.id !== 'string' ||
      !l.id ||
      ids.has(l.id) ||
      ![l.x, l.z, l.phase].every(Number.isFinite) ||
      l.phase < 0 ||
      l.phase >= 1
    )
      throw Error('Invalid leg');
    ids.add(l.id);
  }
}
export function legForward(p, q) {
  const a = q[0],
    b = a + q[1];
  return {
    knee: { y: -p.upper * Math.cos(a), z: p.upper * Math.sin(a) },
    foot: {
      y: -p.upper * Math.cos(a) - p.lower * Math.cos(b),
      z: p.upper * Math.sin(a) + p.lower * Math.sin(b),
    },
  };
}
export function legInverse(p, y, z) {
  const d = limbClamp(
    Math.hypot(y, z),
    Math.abs(p.upper - p.lower) + 1e-5,
    p.upper + p.lower - 1e-5,
  );
  const b = Math.acos(
    limbClamp((d * d - p.upper * p.upper - p.lower * p.lower) / (2 * p.upper * p.lower), -1, 1),
  );
  const a = Math.atan2(z, -y) - Math.atan2(p.lower * Math.sin(b), p.upper + p.lower * Math.cos(b));
  return [a, b].map((v, i) => limbClamp(v, ...p.limits[i]));
}
export class ArticulatedLegs {
  constructor(description) {
    validateBodyDescription(description);
    this.p = structuredClone(description);
    this.reset();
  }
  reset() {
    const p = this.p;
    this.height = p.height ?? 0;
    this.verticalSpeed = 0;
    this.unsupported = 0;
    this.work = 0;
    this.normalForce = p.mass ? p.mass * 9.81 : 0;
    this.legs = p.legs.map((l) => ({
      ...l,
      q: legInverse(p, -p.height - 0.008, 0),
      v: [0, 0],
      torque: [0, 0],
      normal: this.normalForce / p.legs.length,
      contact: true,
      target: { y: -p.height - 0.008, z: 0 },
    }));
  }
  step(dt, { phase = 0, speed = 0, enabled = true } = {}) {
    if (
      !Number.isFinite(dt) ||
      dt <= 0 ||
      dt > 1 / 120 + 1e-9 ||
      ![phase, speed].every(Number.isFinite)
    )
      throw Error('Invalid articulation step');
    const p = this.p;
    if (!this.legs.length) return;
    let force = 0;
    const moving = speed > 0.015;
    const ratio = limbClamp(speed / 1.25, 0, 1);
    for (const l of this.legs) {
      const cycle = (((phase / TAU_LIMB + l.phase) % 1) + 1) % 1;
      let z = 0,
        lift = 0;
      if (moving) {
        const stride = p.step * (0.35 + 0.65 * ratio);
        if (cycle < p.stance) z = stride * (0.5 - cycle / p.stance);
        else {
          const u = (cycle - p.stance) / (1 - p.stance);
          z = stride * (-0.5 + u);
          lift = p.lift * Math.sin(Math.PI * u);
        }
      }
      // Nominal reference is independent of actual root height; actual contact changes that height.
      l.target = { y: -p.height - 0.008 + lift, z };
      const desired = legInverse(p, l.target.y, z);
      const fk = legForward(p, l.q);
      const a = l.q[0],
        b = a + l.q[1];
      const jy = [p.upper * Math.sin(a) + p.lower * Math.sin(b), p.lower * Math.sin(b)];
      const footY = this.height + fk.foot.y;
      const footV = this.verticalSpeed + jy[0] * l.v[0] + jy[1] * l.v[1];
      const normal = footY <= 0 ? limbClamp(-footY * 1800 - footV * 35, 0, p.mass * 9.81 * 2) : 0;
      for (let i = 0; i < 2; i++) {
        const torque = enabled
          ? limbClamp(85 * (desired[i] - l.q[i]) - 3.4 * l.v[i], -p.torque, p.torque)
          : 0;
        l.torque[i] = torque;
        const acceleration = (torque + normal * jy[i] - 0.35 * l.v[i]) / p.inertia[i];
        l.v[i] = limbClamp(l.v[i] + acceleration * dt, -12, 12);
        const q = l.q[i] + l.v[i] * dt;
        l.q[i] = limbClamp(q, ...p.limits[i]);
        if (l.q[i] !== q) l.v[i] = 0;
        this.work += Math.abs(torque * l.v[i]) * dt;
      }
      l.normal = normal;
      l.contact = normal > 0;
      force += normal;
    }
    this.normalForce = force;
    this.verticalSpeed = limbClamp(this.verticalSpeed + (force / p.mass - 9.81) * dt, -2, 2);
    this.height += this.verticalSpeed * dt;
    const min = p.height * 0.58,
      max = p.height * 1.12;
    if (this.height < min || this.height > max) {
      this.height = limbClamp(this.height, min, max);
      this.verticalSpeed = 0;
    }
    this.unsupported = force < p.mass * 9.81 * 0.12 ? this.unsupported + dt : 0;
  }
  get supported() {
    return !this.legs.length || (this.unsupported < 0.35 && this.height > this.p.height * 0.64);
  }
  snapshot() {
    return {
      height: this.height,
      verticalSpeed: this.verticalSpeed,
      normalForce: this.normalForce,
      contacts: this.legs.filter((l) => l.contact).length,
      supported: this.supported,
      work: this.work,
      legs: this.legs.map((l) => ({
        id: l.id,
        x: l.x,
        z: l.z,
        q: [...l.q],
        torque: [...l.torque],
        contact: l.contact,
        normal: l.normal,
        ...legForward(this.p, l.q),
      })),
    };
  }
}
