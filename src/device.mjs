import { ScanAtlas } from './scan-matching.mjs';
import { SimWorld, DOCK, DROP_MAT, distance } from './simulation.mjs';
import { DynamicBody, VirtualIMU } from './physics.mjs';
import { RGBDDetector, VisualTracks } from './vision.mjs';
import { VirtualRGBDCamera } from './virtual-camera.mjs';
import { SimSensors } from './sensors.mjs';
import { WorldBelief } from './world-model.mjs';
import { BeliefNavigator } from './navigation.mjs';
import {
  PlanarLocalizer,
  VirtualMotionSensor,
  localRelative,
  localProject,
} from './localization.mjs';
export const DEVICE_PROFILES = {
  mobile: {
    name: 'Mobile',
    model: 'biped',
    environment: 'room-a',
    capabilities: [
      'perception.locate',
      'mobility.approach',
      'communication.speech',
      'energy.dock',
      'perception.inspect',
      'mobility.explore',
      'perception.range',
      'perception.semantic',
      'mobility.searchTarget',
      'manipulation.pick',
      'manipulation.place',
    ],
    speed: 1.25,
    position: { x: -2.8, z: 1.628 },
  },
  desktop: {
    name: 'Desktop',
    model: 'fixed',
    environment: 'room-b',
    capabilities: [
      'communication.notification',
      'communication.speech',
      'perception.inspect',
      'perception.range',
      'perception.semantic',
      'perception.scanTarget',
    ],
    speed: 0,
    position: { x: 2.1, z: 0.45 },
  },
  pet: {
    name: 'Pet',
    model: 'quadruped',
    environment: 'room-c',
    capabilities: [
      'perception.locate',
      'mobility.approach',
      'communication.confirmedSignal',
      'energy.dock',
      'mobility.explore',
      'perception.range',
      'perception.semantic',
      'mobility.searchTarget',
    ],
    speed: 1.55,
    position: { x: -2.8, z: 1.628 },
  },
};
const running = () => ({ status: 'running' }),
  fail = (reason) => ({ ok: false, reason });
export class SimDevice {
  constructor(
    kind,
    {
      world = new SimWorld(),
      ledger = new Map(),
      visionMode = 'reference',
      scanMatching = false,
    } = {},
  ) {
    if (!Object.hasOwn(DEVICE_PROFILES, kind)) throw Error('Unknown body');
    this.scanMatching = scanMatching;
    this.kind = kind;
    this.profile = DEVICE_PROFILES[kind];
    this.world = world;
    this.body = new DynamicBody(world, {
      model: this.profile.model,
      position: this.profile.position,
      speed: this.profile.speed,
      energy: this.profile.speed ? 72 : 100,
    });
    this.speechFault = false;
    this.disabled = new Set();
    this.denied = new Set();
    this.ledger = ledger;
    this.inspections = new Set();
    this.explored = new Set();
    this.messages = [];
    this.active = null;
    this.calls = [];
    this.scanIndex = 0;
    this.sensed = null;
    this.docked = false;
    this.time = 0;
    this.sensors = new SimSensors();
    this.camera = new VirtualRGBDCamera();
    this.detector = new RGBDDetector();
    this.tracks = new VisualTracks();
    this.visionMode = visionMode;
    if (!['reference', 'rgbd'].includes(visionMode)) throw Error('Invalid vision mode');
    this.visualFrame = null;
    this.imu = new VirtualIMU();
    this.sensorNoise = false;
    this.motionSensor = new VirtualMotionSensor();
    this.localizer = new PlanarLocalizer();
    this.resetLocalization();
  }
  describe() {
    return {
      protocol: 2,
      id: this.kind,
      environment: this.profile.environment,
      capabilities: this.profile.capabilities.filter((c) => !this.disabled.has(c)),
    };
  }
  get position() {
    return { x: (this.body.pose.x / 10 + 0.5) * 100, y: (this.body.pose.z / 7.4 + 0.5) * 100 };
  }
  get energy() {
    return Math.round(this.body.energy);
  }
  get present() {
    return this.world.present;
  }
  get obstacle() {
    return this.world.obstacle;
  }
  set obstacle(v) {
    this.world.setBarrier(v, this.body.pose);
  }
  setPresence(p) {
    this.world.present = !!p;
    if (!p) this.sensed = null;
  }
  // Explicit initial registration / simulator laboratory repositioning, not runtime SLAM.
  resetLocalization() {
    this.body.cancel();
    this.visualFrame = null;
    this.tracks = new VisualTracks();
    this.camera.frame = null;
    this.sensors.key = null;
    this.localizer.reset(this.body.pose, this.body.heading, this.time);
    this.lastPhysicalPose = this.body.pose;
    this.lastPhysicalHeading = this.body.heading;
    this.belief = new WorldBelief({ environment: this.profile.environment });
    this.navigator = new BeliefNavigator(this.belief);
    this.atlas = new ScanAtlas(this.profile.environment);
    this.spatialRevision = 0;
  }
  ensureRegistration() {
    if (
      this.body.pose !== this.lastPhysicalPose ||
      this.body.heading !== this.lastPhysicalHeading
    ) {
      this.body.cancel();
      this.resetLocalization();
    }
  }
  setVisionMode(mode) {
    if (!['reference', 'rgbd'].includes(mode)) throw Error('Invalid vision mode');
    if (mode === this.visionMode) return;
    this.cancel('vision_mode_changed');
    this.visionMode = mode;
    this.visualFrame = null;
    this.camera.frame = null;
    this.tracks = new VisualTracks();
    this.sensors.key = null;
    this.belief = new WorldBelief({ environment: this.profile.environment });
    this.navigator = new BeliefNavigator(this.belief);
  }
  get estimatedPose() {
    return this.localizer.pose;
  }
  // Virtual actuator boundary: convert between estimated global route and body-relative targets.
  get navigationBody() {
    const d = this,
      b = d.body,
      l = d.localizer;
    return {
      get pose() {
        return l.pose;
      },
      get route() {
        return b.route.map((p) =>
          localProject(localRelative(p, b.pose, b.heading), l.pose, l.heading),
        );
      },
      set route(points) {
        b.route = points.map((p) =>
          localProject(localRelative(p, l.pose, l.heading), b.pose, b.heading),
        );
      },
      set target(p) {
        b.target = localProject(localRelative(p, l.pose, l.heading), b.pose, b.heading);
      },
      get energy() {
        return b.energy;
      },
      get fallen() {
        return b.fallen;
      },
      get actuatorFault() {
        return b.actuatorFault;
      },
      get model() {
        return b.model;
      },
      cancel() {
        b.cancel();
      },
    };
  }
  observe() {
    this.ensureRegistration();
    const caps = this.describe().capabilities,
      enabled = (c) => caps.includes(c) && !this.denied.has(c);
    const semanticAllowed = enabled('perception.semantic');
    if (this.lastSemanticAllowed !== semanticAllowed) {
      this.sensors.key = null;
      this.lastSemanticAllowed = semanticAllowed;
    }
    const raw = this.sensors.sample({
      world: this.world,
      pose: this.body.pose,
      heading: this.body.heading,
      time: this.time,
      environment: this.profile.environment,
      rangeEnabled: enabled('perception.range'),
      semanticEnabled: this.visionMode === 'reference' && enabled('perception.semantic'),
      noise: this.sensorNoise,
    });
    let frame = this.localizer.projectFrame(raw);
    if (
      this.scanMatching &&
      raw.sequence !== this.atlas.lastSequence &&
      frame.rays.length &&
      this.localizer.time === this.time
    ) {
      this.atlas.lastSequence = raw.sequence;
      const l = frame.localization;
      if (
        (!l.usable || l.positionSigma > 0.025 || l.headingSigma > 0.025) &&
        this.time - this.atlas.lastAttempt >= 1
      ) {
        this.atlas.lastAttempt = this.time;
        const match = this.atlas.match(frame, { recovery: !l.usable });
        this.atlas.status = match.ok ? 'corrected' : match.reason;
        if (match.ok) {
          this.body.cancel();
          if (this.active) {
            this.active.target = null;
            this.active.visited = [];
          }
          this.localizer.reset(match.pose, match.heading, this.time);
          this.localizer.positionVariance = 0.025 ** 2;
          this.localizer.headingVariance = 0.015 ** 2;
          this.atlas.corrections++;
          this.spatialRevision++;
          this.belief = new WorldBelief({ environment: this.profile.environment });
          this.navigator = new BeliefNavigator(this.belief);
          this.tracks = new VisualTracks();
          this.visualFrame = null;
          frame = this.localizer.projectFrame(raw);
        }
      }
      if (
        frame.localization.usable &&
        frame.localization.positionSigma <= 0.025 &&
        frame.localization.headingSigma <= 0.025
      )
        this.atlas.remember(frame);
    }
    const pose = frame.pose;
    if (this.visionMode === 'rgbd' && enabled('perception.semantic')) {
      if (this.visualFrame?.sequence !== raw.sequence) {
        const image = this.camera.capture({
          world: this.world,
          pose: this.body.pose,
          heading: this.body.heading,
          time: this.time,
          sequence: raw.sequence,
          noise: this.sensorNoise,
          dockEnabled: this.profile.capabilities.includes('energy.dock'),
        });
        const detections = this.detector.estimate(this.detector.detect(image), frame.heading);
        this.visualFrame = {
          sequence: raw.sequence,
          entities: detections.map(({ offset, ...d }) => ({
            ...d,
            position: { x: pose.x + offset.x, z: pose.z + offset.z },
          })),
        };
      }
      frame.entities = frame.localization.usable ? this.visualFrame.entities : [];
    } else {
      this.visualFrame = null;
      this.camera.frame = null;
    }
    if (this.visionMode === 'rgbd')
      this.tracks.update(
        frame.localization.usable ? frame.entities : [],
        frame.time,
        frame.sequence,
      );
    if (!frame.localization.usable) frame.entities = [];
    if (frame.localization.usable) this.belief.ingest(frame);
    else {
      this.belief.visibleIds.clear();
      for (const e of this.belief.entities.values())
        if (e.status !== 'contradicted') e.status = 'stale';
    }
    const user = frame.entities.find((e) => e.id === 'user');
    this.sensed = user ? { ...user.position } : null;
    return {
      facts: {
        userLocated: !!user,
        userNear: !!user && distance(pose, user.position) <= 1.25,
        charged: this.body.energy >= 99.99,
      },
      telemetry: {
        energy: this.body.energy,
        pose: { ...pose },
        heading: frame.heading,
        localization: frame.localization,
        velocity: this.body.velocity,
        visibleUser: this.sensed ? { ...this.sensed } : null,
        active: this.active?.action ?? null,
        physics: this.body.physics,
        imu: this.imu.sample(this.body, this.time, this.sensorNoise),
        docked: this.docked,
        landmarks: frame.localization.usable
          ? frame.entities.filter((e) => e.id !== 'user').map((e) => ({ id: e.id, ...e.position }))
          : [],
        frame,
      },
    };
  }
  // Update localization from measured increments; stationary intervals also advance its clock.
  updateMotion(before) {
    const after = { pose: this.body.pose, heading: this.body.heading };
    if (this.time > this.localizer.time)
      this.localizer.ingest(this.motionSensor.sample(before, after, this.time, this.sensorNoise));
    this.lastPhysicalPose = this.body.pose;
    this.lastPhysicalHeading = this.body.heading;
  }

  goalFacts(id, goal) {
    return {
      delivered: this.ledger.has(id),
      inspected: this.inspections.has(id),
      explored: this.explored.has(id),
      targetObserved: !!goal?.payload?.target && this.belief.visibleIds.has(goal.payload.target),
      ...(goal?.desired?.objectPlaced
        ? {
            objectHeld: goal.payload?.target === 'cube' && this.world.cube.held,
            objectPlaced:
              goal.payload?.target === 'cube' &&
              goal.payload?.destination === 'mat' &&
              !this.world.cube.held &&
              this.belief.visibleIds.has('cube') &&
              this.belief.visibleIds.has('mat') &&
              distance(this.belief.get('cube').position, this.belief.get('mat').position) < 0.1,
          }
        : {}),
    };
  }
  authorize(a) {
    return !this.denied.has(a.capability) && this.describe().capabilities.includes(a.capability);
  }
  cancel(reason = 'cancelled') {
    this.body.cancel();
    this.active = null;
    this.docked = false;
    this.cancelReason = reason;
  }
  advance(dt) {
    this.ensureRegistration();
    const before = { pose: { ...this.body.pose }, heading: this.body.heading };
    this.time += dt;
    this.world.advanceProps(dt, this.body.pose); // No queued motion executes after permission or capability removal.
    if (this.active && !this.authorize(this.active)) {
      this.cancel('permission_changed');
      this.updateMotion(before);
      return;
    }
    if (this.body.route.length && !this.authorize({ capability: 'perception.range' })) {
      this.cancel('range_unavailable');
      this.updateMotion(before);
      return;
    }
    // Refresh range data after prop motion and before executing the next route interval.
    if (this.body.route.length) {
      const frame = this.observe().telemetry.frame;
      if (
        !frame.localization.usable ||
        !frame.rays.length ||
        !this.navigator.routeValid(this.navigationBody)
      ) {
        this.body.cancel();
        this.navigator.mode = 'reobserve';
      }
    }
    if (this.active && this.active.action === 'dock' && this.docked) {
      this.body.energy = Math.min(100, this.body.energy + dt * 18);
      this.updateMotion(before);
      return;
    }
    this.body.advance(dt);
    this.updateMotion(before);
    if (!this.localizer.snapshot().usable) this.body.cancel();
    if (this.world.cube.held) {
      this.world.cube.x = this.body.pose.x;
      this.world.cube.z = this.body.pose.z;
    }
    if (this.profile.speed && this.body.energy > 0)
      this.body.energy = Math.max(0, this.body.energy - dt * 0.035);
  }
  execute(action, goal) {
    if (!this.authorize(action)) {
      this.cancel('not_allowed');
      return fail('not_allowed');
    }
    if (!this.active || this.active.goal !== goal.id || this.active.action !== action.id) {
      this.cancel('new_action');
      this.active = {
        goal: goal.id,
        action: action.id,
        capability: action.capability,
        started: this.time,
        target: null,
        scans: 0,
      };
      this.calls.push({ action: action.id, goal: goal.id });
      if (this.calls.length > 500) this.calls.shift();
    }
    const a = this.active,
      obs = this.observe();
    const done = () => {
      this.cancel('finished');
      return { ok: true };
    };
    const stop = (reason) => {
      this.cancel(reason);
      return fail(reason);
    };
    const drive = (p) => {
      if (!this.localizer.snapshot().usable) {
        this.body.cancel();
        return 'localization_uncertain';
      }
      return this.navigator.drive(this.navigationBody, p, {
        rangeAvailable:
          this.authorize({ capability: 'perception.range' }) && obs.telemetry.frame.rays.length > 0,
      });
    };
    const search = (hint) => {
      if (!a.visited) a.visited = [];
      if (!a.target) {
        if (a.visited.length >= 24) return 'exhausted';
        a.target = this.navigator.viewpoint(this.estimatedPose, a.visited, hint);
        if (!a.target) return 'exhausted';
        a.visited.push({ ...a.target });
      }
      const state = drive(a.target);
      if (state === 'arrived' || state === 'no_route') {
        a.target = null;
        return 'moving';
      }
      return state;
    };
    const seek = (id) => {
      const e = this.belief.get(id);
      return e && ['visible', 'remembered'].includes(e.status) ? e.position : null;
    };
    if (
      [
        'find',
        'approach',
        'dock',
        'search_target',
        'explore',
        'pick_object',
        'place_object',
      ].includes(action.id) &&
      this.body.fallen
    )
      return stop('body_unstable');
    if (
      [
        'find',
        'approach',
        'dock',
        'search_target',
        'explore',
        'pick_object',
        'place_object',
      ].includes(action.id) &&
      this.body.actuatorFault
    )
      return stop('actuator_fault');
    if (
      [
        'find',
        'approach',
        'dock',
        'search_target',
        'explore',
        'pick_object',
        'place_object',
      ].includes(action.id) &&
      !this.localizer.snapshot().usable
    )
      return stop('localization_uncertain');
    switch (action.id) {
      case 'find': {
        if (obs.facts.userLocated) return done();
        if (!this.authorize({ capability: 'perception.semantic' }))
          return stop('semantic_sensor_unavailable');
        const state = search(seek('user'));
        return state === 'moving'
          ? running()
          : stop(state === 'exhausted' ? 'user_not_detected' : state);
      }
      case 'approach': {
        if (obs.facts.userNear) return done();
        if (!this.sensed) return stop('target_lost');
        const u = this.sensed,
          pose = this.estimatedPose;
        let candidates = [];
        const angle = Math.atan2(pose.z - u.z, pose.x - u.x);
        for (let i = 0; i < 8; i++) {
          let q = angle + (i * Math.PI) / 4;
          let p = { x: u.x + Math.cos(q) * 1.02, z: u.z + Math.sin(q) * 1.02 };
          if (this.navigator.clear(p)) candidates.push(p);
        }
        candidates.sort((a, b) => distance(pose, a) - distance(pose, b));
        for (const p of candidates) {
          const state = drive(p);
          if (state === 'moving' || state === 'arrived') return running();
          if (state === 'depleted' || state === 'range_unavailable') return stop(state);
        }
        return stop('no_route');
      }
      case 'speak':
      case 'notify':
      case 'signal': {
        if (action.id === 'speak' && this.speechFault) return stop('simulated_speech_fault');
        if (action.id !== 'notify' && !obs.facts.userNear) return stop('user_not_near');
        if (!this.ledger.has(goal.id)) {
          const m = {
            id: goal.id,
            channel: action.id,
            text: String(goal.payload?.text ?? goal.label),
            at: this.time,
            receipt:
              action.id === 'signal'
                ? 'acknowledged_in_simulation'
                : 'deposited_in_simulated_channel',
          };
          if (action.id === 'signal' && !a.ack) {
            if (!a.prompted) {
              this.messages.push({ ...m, receipt: 'awaiting_ack' });
              if (this.messages.length > 256) this.messages.shift();
              a.prompted = true;
            }
            if (this.time - a.started > 20) return stop('ack_timeout');
            return running();
          }
          this.ledger.set(goal.id, m);
          this.messages.push(m);
          if (this.messages.length > 256) this.messages.shift();
        }
        return done();
      }
      case 'dock': {
        if (this.body.energy >= 99.99) {
          this.body.energy = 100;
          return done();
        }
        const target = seek('dock');
        if (
          target &&
          distance(this.estimatedPose, target) < 0.13 &&
          distance(this.body.pose, DOCK) < 0.13
        ) {
          this.body.cancel();
          this.docked = true;
          return running();
        }
        if (!target) {
          if (!this.authorize({ capability: 'perception.semantic' }))
            return stop('semantic_sensor_unavailable');
          const state = search(null);
          return state === 'moving' ? running() : stop(state);
        }
        const state = drive(target);
        return state === 'moving' || state === 'arrived' ? running() : stop(state);
      }
      case 'scan_target': {
        if (this.goalFacts(goal.id, goal).targetObserved) return done();
        return this.time - a.started < 1 ? running() : stop('target_not_visible');
      }
      case 'search_target': {
        if (this.goalFacts(goal.id, goal).targetObserved) return done();
        if (!this.authorize({ capability: 'perception.semantic' }))
          return stop('semantic_sensor_unavailable');
        const state = search(seek(goal.payload?.target));
        return state === 'moving'
          ? running()
          : stop(state === 'exhausted' ? 'target_not_detected' : state);
      }
      case 'pick_object': {
        if (goal.payload?.target !== 'cube' || goal.payload?.destination !== 'mat')
          return stop('unsupported_object');
        if (this.world.cube.held) return done();
        if (!this.authorize({ capability: 'perception.semantic' }))
          return stop('semantic_sensor_unavailable');
        const seen = obs.telemetry.frame.entities.find((e) => e.id === 'cube');
        if (!seen) return stop('target_lost');
        if (distance(this.estimatedPose, seen.position) <= 0.55) {
          if (distance(this.body.pose, this.world.cube) > 0.55 || this.body.energy < 1)
            return stop('grasp_unverified');
          this.world.cube.held = true;
          this.world.cube.x = this.body.pose.x;
          this.world.cube.z = this.body.pose.z;
          this.world.revision++;
          this.body.energy -= 0.2;
          return done();
        }
        const state = drive(seen.position);
        return state === 'moving' || state === 'arrived' ? running() : stop(state);
      }
      case 'place_object': {
        if (
          goal.payload?.target !== 'cube' ||
          goal.payload?.destination !== 'mat' ||
          !this.world.cube.held
        )
          return stop('not_holding_object');
        const target = seek('mat');
        if (!target) {
          if (!this.authorize({ capability: 'perception.semantic' }))
            return stop('semantic_sensor_unavailable');
          const state = search(null);
          return state === 'moving' ? running() : stop(state);
        }
        if (distance(this.estimatedPose, target) <= 0.35) {
          if (
            distance(this.body.pose, DROP_MAT) > 0.35 ||
            !this.world.clear(DROP_MAT, 0.15) ||
            this.body.energy < 0.2
          )
            return stop('placement_blocked');
          Object.assign(this.world.cube, DROP_MAT, { held: false });
          this.world.revision++;
          this.body.energy -= 0.2;
          return done();
        }
        const state = drive(target);
        return state === 'moving' || state === 'arrived' ? running() : stop(state);
      }
      case 'inspect': {
        if (this.time - a.started < 1) return running();
        this.inspections.add(goal.id);
        return done();
      }
      case 'explore': {
        if (!a.target) a.target = this.navigator.viewpoint(this.estimatedPose);
        if (!a.target) return stop('no_exploration_target');
        const state = drive(a.target);
        if (state === 'arrived') {
          this.explored.add(goal.id);
          return done();
        }
        return state === 'moving' ? running() : stop(state);
      }
      default:
        return stop('unknown_action');
    }
  }
  acknowledge() {
    if (this.active?.action !== 'signal') return false;
    this.active.ack = true;
    return true;
  }
}
