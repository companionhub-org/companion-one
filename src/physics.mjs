import { ArticulatedLegs, ARTICULATED_PROFILES } from './articulation.mjs';
import { KinematicBody, distance } from './simulation.mjs';
// Local actuator and reduced-order dynamics. SI units, independent of cognition.
export const BODY_MODELS = Object.freeze({
  biped: Object.freeze({
    mass: 5.2,
    acceleration: 1.8,
    braking: 2.6,
    turnRate: 3.2,
    stepLength: 0.42,
    tiltGain: 0.065,
    supportLimit: 0.43,
  }),
  quadruped: Object.freeze({
    mass: 4.0,
    acceleration: 2.6,
    braking: 3.2,
    turnRate: 4.5,
    stepLength: 0.35,
    tiltGain: 0.04,
    supportLimit: 0.55,
  }),
  fixed: Object.freeze({
    mass: 3.2,
    acceleration: 0,
    braking: 0,
    turnRate: 0,
    stepLength: 1,
    tiltGain: 0,
    supportLimit: 0.6,
  }),
});
const physClamp = (v, min, max) => Math.max(min, Math.min(max, v));
const angleDelta = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const PHYS_DT = 1 / 120;
export class DynamicBody extends KinematicBody {
  constructor(world, { model = 'biped', ...opts } = {}) {
    super(world, opts);
    if (!Object.hasOwn(BODY_MODELS, model)) throw Error('Unknown body model');
    this.model = model;
    this.params = BODY_MODELS[model];
    this.linearSpeed = 0;
    this.acceleration = 0;
    this.yawRate = 0;
    this.pitch = 0;
    this.roll = 0;
    this.pitchRate = 0;
    this.rollRate = 0;
    this.gaitPhase = 0;
    this.contactCount = 0;
    this.lastContact = null;
    this.fallen = false;
    this.actuatorFault = false;
    this.motionTime = 0;
    this.peakSpeed = 0;
    this.articulation = new ArticulatedLegs(ARTICULATED_PROFILES[model]);
  }
  cancel() {
    super.cancel();
    this.linearSpeed = 0;
    this.acceleration = 0;
    this.yawRate = 0;
  }
  drive(target) {
    if (this.fallen) return 'body_unstable';
    if (this.actuatorFault) return 'actuator_fault';
    if (this.model === 'fixed') return 'immobile';
    if (!target || !Number.isFinite(target.x) || !Number.isFinite(target.z))
      return 'invalid_target';
    return super.drive(target);
  }
  // External perturbation is a virtual laboratory event, not an agent action.
  disturb(pitchRate, rollRate = 0) {
    if (this.model === 'fixed' || ![pitchRate, rollRate].every(Number.isFinite)) return false;
    this.pitchRate += physClamp(pitchRate, -12, 12);
    this.rollRate += physClamp(rollRate, -12, 12);
    return true;
  }
  rightBody() {
    if (!this.fallen) return false;
    if (!this.world.clear(this.pose)) return false;
    this.pitch = this.roll = this.pitchRate = this.rollRate = 0;
    this.fallen = false;
    this.articulation.reset();
    return true;
  }
  advance(dt) {
    if (!Number.isFinite(dt) || dt < 0 || dt > 1) throw Error('Invalid physics timestep');
    if (dt === 0) return;
    const n = Math.ceil(dt / PHYS_DT),
      h = dt / n;
    let travel = 0;
    for (let i = 0; i < n; i++) {
      travel += this.integrate(h);
    }
    this.velocity = travel / dt;
    this.motionTime += dt;
  }
  integrate(h) {
    const p = this.params;
    const oldSpeed = this.linearSpeed;
    let moved = 0;
    this.yawRate = 0;
    if (this.fallen || this.actuatorFault || this.energy <= 0 || this.model === 'fixed') {
      this.cancel();
    }
    if (this.route.length && !this.fallen && !this.actuatorFault) {
      const target = this.route[0],
        d = distance(this.pose, target);
      if (d < 1e-7) {
        this.route.shift();
        this.linearSpeed = 0;
      } else {
        const desired = Math.atan2(target.x - this.pose.x, target.z - this.pose.z),
          err = angleDelta(desired, this.heading),
          turn = physClamp(err, -p.turnRate * h, p.turnRate * h);
        this.heading = angleDelta(this.heading + turn, 0);
        this.yawRate = turn / h;
        // Stop before changing route segment; finite acceleration and braking on straight runs.
        const aligned = Math.abs(angleDelta(desired, this.heading)) < 1e-7;
        const targetSpeed = aligned ? Math.min(this.speed, Math.sqrt(2 * p.braking * d)) : 0;
        this.linearSpeed = physClamp(
          targetSpeed,
          Math.max(0, oldSpeed - p.braking * h),
          oldSpeed + p.acceleration * h,
        );
        if (aligned) {
          const step = Math.min(d, this.linearSpeed * h);
          const next = {
            x: this.pose.x + ((target.x - this.pose.x) * step) / d,
            z: this.pose.z + ((target.z - this.pose.z) * step) / d,
          };
          // Last-resort independent collision interlock; emergency stop need not honor comfort braking.
          if (!this.world.segment(this.pose, next)) {
            this.contactCount++;
            this.lastContact = { ...this.pose };
            this.cancel();
          } else {
            this.pose = next;
            moved = step;
            this.travel += step;
            this.energy = Math.max(0, this.energy - step * 0.85);
            this.gaitPhase = (this.gaitPhase + (step / p.stepLength) * 2 * Math.PI) % (2 * Math.PI);
            if (step >= d - 1e-7) {
              this.route.shift();
              this.linearSpeed = 0;
            }
          }
        } else this.linearSpeed = 0;
      }
    } else this.linearSpeed = 0;
    this.acceleration = physClamp((this.linearSpeed - oldSpeed) / h, -p.braking, p.acceleration);
    this.peakSpeed = Math.max(this.peakSpeed, this.linearSpeed);
    // Reduced-order support response, not a linked rigid-body solver. Damped tilt under acceleration.
    if (!this.fallen && this.model !== 'fixed') {
      const pitchTarget = -this.acceleration * p.tiltGain,
        rollTarget = this.yawRate * this.linearSpeed * p.tiltGain;
      this.pitchRate += (36 * (pitchTarget - this.pitch) - 8 * this.pitchRate) * h;
      this.rollRate += (36 * (rollTarget - this.roll) - 8 * this.rollRate) * h;
      this.pitch += this.pitchRate * h;
      this.roll += this.rollRate * h;
      if (Math.hypot(this.pitch, this.roll) > p.supportLimit) {
        this.fallen = true;
        this.cancel();
        this.pitch = physClamp(this.pitch, -1.3, 1.3);
        this.roll = physClamp(this.roll, -1.3, 1.3);
        this.pitchRate = this.rollRate = 0;
      }
    }
    this.articulation.step(h, {
      phase: this.gaitPhase,
      speed: this.linearSpeed,
      enabled: !this.actuatorFault && !this.fallen,
    });
    if (!this.articulation.supported && !this.fallen) {
      this.fallen = true;
      this.cancel();
    }
    return moved;
  }
  get physics() {
    return {
      model: this.model,
      mass: this.params.mass,
      speed: this.linearSpeed,
      acceleration: this.acceleration,
      yawRate: this.yawRate,
      pitch: this.pitch,
      roll: this.roll,
      gaitPhase: this.gaitPhase,
      fallen: this.fallen,
      actuatorFault: this.actuatorFault,
      contacts: this.contactCount,
      peakSpeed: this.peakSpeed,
      kineticEnergy: 0.5 * this.params.mass * this.linearSpeed ** 2,
      articulation: this.articulation.snapshot(),
    };
  }
}
// Deterministic noise for repeatable simulation tests. No dependencies, no truth access outside adapter.
export class VirtualIMU {
  constructor(seed = 2026) {
    this.seed = seed >>> 0;
    this.cache = null;
    this.key = null;
  }
  random() {
    this.seed = (Math.imul(1664525, this.seed) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }
  sample(body, time, noise = true) {
    const p = body.physics,
      key = JSON.stringify([time, p, noise]);
    if (key === this.key) return this.cache;
    const err = (s) => (noise ? (this.random() * 2 - 1) * s : 0);
    this.key = key;
    return (this.cache = {
      time,
      acceleration: {
        x: 9.81 * Math.sin(p.roll) + err(0.035),
        y: 9.81 * Math.cos(p.pitch) * Math.cos(p.roll) + err(0.035),
        z: p.acceleration - 9.81 * Math.sin(p.pitch) + err(0.035),
      },
      angularVelocity: {
        x: body.pitchRate + err(0.008),
        y: p.yawRate + err(0.008),
        z: body.rollRate + err(0.008),
      },
      orientation: { pitch: p.pitch + err(0.003), roll: p.roll + err(0.003) },
      noisy: noise,
    });
  }
}
