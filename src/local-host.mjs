// Single authoritative local simulation; browser clients are projections, not agents.
import { randomUUID, createHash } from 'node:crypto';
import { FileStorage } from './file-storage.mjs';
import { CheckpointJournal, captureCheckpoint, restoreCheckpoint } from './checkpoint.mjs';
import { ProductRuntime } from './product.mjs';
import { Dialogue } from './dialogue.mjs';
import { LanguageSession } from './language-provider.mjs';
const KEY = 'companion-one-development';
const check = (ok, message) => {
  if (!ok) throw Error(message);
};
const fields = (x, keys) =>
  x &&
  typeof x === 'object' &&
  !Array.isArray(x) &&
  Object.keys(x).length === keys.length &&
  keys.every((k) => Object.hasOwn(x, k));
const durableOps = new Set([
  'command',
  'body',
  'autonomy',
  'presence',
  'obstacle',
  'cancel',
  'confirm',
]);
const input = (x) => typeof x === 'string' && x.trim() && x.length <= 300;
export class LocalHost {
  constructor({
    directory,
    provider = null,
    paused = false,
    autonomy = true,
    tickMs = 250,
    saveEvery = 20,
    propPhysicsFactory = null,
  } = {}) {
    check(typeof directory === 'string' && directory.length, 'State directory required');
    check(
      Number.isInteger(tickMs) &&
        tickMs >= 25 &&
        tickMs <= 1000 &&
        Number.isInteger(saveEvery) &&
        saveEvery >= 1 &&
        saveEvery <= 240,
      'Invalid timer settings',
    );
    check(
      propPhysicsFactory === null || typeof propPhysicsFactory === 'function',
      'Invalid physics factory',
    );
    this.propPhysicsFactory = propPhysicsFactory;
    this.physicsWorld = null;
    this.storage = new FileStorage(directory);
    this.journal = new CheckpointJournal(this.storage, KEY);
    this.provider = provider;
    this.tickMs = tickMs;
    this.saveEvery = saveEvery;
    this.running = !paused;
    this.fault = null;
    this.closed = false;
    this.ticks = 0;
    this.pendingToken = null;
    this.interpreting = false;
    this.timer = null;
    this.conversation = [];
    try {
      const saved = this.journal.restore();
      check(
        saved || !this.storage.hasCheckpoints(KEY),
        'No valid checkpoint; preserve files and recover backup',
      );
      this.runtime =
        saved?.runtime ??
        new ProductRuntime({ seed: false, visionMode: 'rgbd', scanMatching: true });
      if (!saved) this.runtime.autonomy = autonomy;
      this.syncPhysics();
      this.session = new LanguageSession(
        () => this.runtime,
        async (x) => {
          check(this.provider, 'No language model configured');
          return this.provider(x);
        },
      );
      this.save();
    } catch (e) {
      try {
        this.releasePhysics();
      } finally {
        this.storage.close();
      }
      throw e;
    }
  }
  releasePhysics() {
    const old = this.physicsWorld;
    this.physicsWorld = null;
    old?.detachPropPhysics();
  }
  syncPhysics() {
    if (!this.propPhysicsFactory) return;
    const world = this.runtime.adapter.world;
    if (world === this.physicsWorld) return;
    this.releasePhysics();
    const backend = this.propPhysicsFactory();
    try {
      world.attachPropPhysics(backend);
      this.physicsWorld = world;
    } catch (e) {
      backend?.close?.();
      throw e;
    }
  }
  rollback(record) {
    this.runtime = restoreCheckpoint(record);
    try {
      this.syncPhysics();
    } catch (e) {
      this.fail(e);
      throw e;
    }
  }
  save() {
    this.generation = this.journal.write(this.runtime);
    this.ticks = 0;
    return this.generation;
  }
  discard() {
    this.pendingToken = null;
    this.session.discard();
  }
  fail(e) {
    this.running = false;
    this.fault = String(e.message ?? e);
    this.discard();
    this.runtime.adapter.cancel('host_fault');
  }
  start() {
    check(!this.closed, 'Host closed');
    if (this.timer === null)
      this.timer = setInterval(() => {
        if (this.running && !this.fault) {
          try {
            this.tick();
          } catch (e) {
            this.fail(e);
          }
        }
      }, this.tickMs);
  }
  tick() {
    check(!this.closed && !this.fault, 'Host stopped after a fault');
    try {
      this.runtime.step();
      if (++this.ticks >= this.saveEvery) this.save();
    } catch (e) {
      this.fail(e);
      throw e;
    }
  }
  // A successful state-changing command is committed before acknowledging it to a client.
  // On any error, recover the pre-command state; storage errors stop further execution.
  change(fn, receipt = null) {
    const before = captureCheckpoint(this.runtime);
    let result;
    try {
      result = fn();
      this.syncPhysics();
      if (receipt) {
        this.runtime.requestReceipts = [
          ...(this.runtime.requestReceipts ?? []),
          { ...receipt, result: structuredClone(result) },
        ].slice(-128);
        while (
          this.runtime.requestReceipts.length > 1 &&
          JSON.stringify(this.runtime.requestReceipts).length > 192000
        )
          this.runtime.requestReceipts.shift();
      }
    } catch (e) {
      this.rollback(before);
      this.discard();
      throw e;
    }
    try {
      this.save();
      return result;
    } catch (e) {
      this.rollback(before);
      this.fail(e);
      throw Error(
        'Checkpoint write failed; host stopped. Restart and verify saved state before retrying.',
      );
    }
  }
  view() {
    const r = this.runtime,
      a = r.adapter,
      b = a.body,
      c = r.core;
    return {
      running: this.running && !this.fault,
      fault: this.fault,
      generation: this.generation,
      model: !!this.provider,
      propPhysics: this.physicsWorld ? 'external' : 'planar',
      conversationTurns: this.conversation.length / 2,
      identity: c.identity.id,
      time: c.time,
      energy: a.energy,
      autonomy: r.autonomy,
      ack: a.active?.action === 'signal' && !a.active.ack,
      goals: c.goals
        .slice(-100)
        .map(({ id, label, status, reason }) => ({ id, label, status, reason })),
      last: c.session.last
        ? {
            action: c.session.last.action,
            status: c.session.last.status,
            reason: c.session.last.reason ?? null,
          }
        : null,
      messages: [...r.ledger.values()].slice(-10),
      signal:
        a.messages.at(-1)?.receipt === 'awaiting_ack' && a.active?.action === 'signal'
          ? a.messages.at(-1)
          : null,
      scene: {
        kind: a.kind,
        position: a.position,
        present: a.present,
        obstacle: a.obstacle,
        profile: { capabilities: [...a.profile.capabilities] },
        world: {
          user: { ...a.world.user },
          crate: { x: a.world.crate.x, z: a.world.crate.z },
          cube: { ...a.world.cube },
        },
        body: {
          heading: b.heading,
          velocity: b.velocity,
          gaitPhase: b.gaitPhase,
          pitch: b.pitch,
          roll: b.roll,
          articulation: {
            p: { upper: b.articulation.p.upper, lower: b.articulation.p.lower },
            data: b.articulation.snapshot(),
          },
        },
      },
    };
  }
  async control(request, { requestId = null } = {}) {
    check(!this.closed && !this.fault, 'Host unavailable; restart after inspecting the fault');
    const op = request?.op;
    const r = this.runtime;
    let receipt = null;
    if (requestId !== null) {
      check(
        typeof requestId === 'string' &&
          /^[a-zA-Z0-9_-]{16,80}$/.test(requestId) &&
          durableOps.has(op) &&
          Object.values(request).every((v) => typeof v === 'string' || typeof v === 'boolean'),
        'Invalid request identifier or unsupported operation',
      );
      const digest = createHash('sha256')
        .update(JSON.stringify(request, Object.keys(request).sort()))
        .digest('hex');
      const old = (r.requestReceipts ?? []).find((x) => x.id === requestId);
      if (old) {
        check(old.digest === digest, 'Request identifier already used for different input');
        return structuredClone(old.result);
      }
      receipt = { id: requestId, digest };
    }
    const mutate = (fn) => this.change(fn, receipt);
    if (op === 'interpret' || op === 'conversation') {
      check(fields(request, ['op', 'text']) && input(request.text), 'Invalid input');
      check(this.provider, 'No language model configured; use built-in commands');
      check(!this.interpreting, 'Interpretation already in progress');
      this.discard();
      this.interpreting = true;
      try {
        const contextual = op === 'conversation';
        const result = await this.session.interpret(
          request.text,
          contextual ? { history: structuredClone(this.conversation) } : {},
        );
        check(!this.closed && !this.fault, 'Host unavailable');
        if (result.kind === 'plan') {
          this.pendingToken = randomUUID();
          return { ...result, token: this.pendingToken };
        }
        if (contextual && ['reply', 'clarify'].includes(result.kind)) {
          this.conversation.push(
            { role: 'user', text: request.text.trim() },
            { role: 'assistant', text: result.text },
          );
          this.conversation = this.conversation.slice(-8);
        }
        return result;
      } finally {
        this.interpreting = false;
      }
    }
    if (op === 'clear_conversation') {
      check(fields(request, ['op']), 'Invalid control request');
      this.discard();
      this.conversation = [];
      return {
        kind: 'reply',
        text: 'Temporary model conversation cleared; long-term memory unchanged.',
      };
    }
    if (op === 'confirm') {
      check(
        fields(request, ['op', 'token']) &&
          typeof request.token === 'string' &&
          this.pendingToken &&
          request.token === this.pendingToken,
        'No matching proposal',
      );
      this.pendingToken = null;
      return mutate(() => ({ kind: 'accepted', ids: this.session.confirm() }));
    }
    if (op === 'discard') {
      check(
        fields(request, ['op', 'token']) &&
          request.token === this.pendingToken &&
          this.pendingToken,
        'No matching proposal',
      );
      this.discard();
      return { kind: 'discarded' };
    }
    // User commands invalidate outstanding model proposals, including in-flight requests.
    if (op === 'command') {
      check(fields(request, ['op', 'text']) && input(request.text), 'Invalid input');
      this.discard();
      return mutate(() => ({ kind: 'reply', text: new Dialogue(r).respond(request.text) }));
    }
    if (op === 'body') {
      check(
        fields(request, ['op', 'body']) && ['mobile', 'desktop', 'pet'].includes(request.body),
        'Unknown body',
      );
      this.discard();
      const result = mutate(() => {
        r.migrate(request.body);
        return { kind: 'reply', text: 'Embodiment selected; same identity.' };
      });
      this.conversation = [];
      return result;
    }
    if (op === 'autonomy' || op === 'presence' || op === 'obstacle') {
      check(
        fields(request, ['op', 'value']) && typeof request.value === 'boolean',
        'Invalid setting',
      );
      this.discard();
      return mutate(() => {
        if (op === 'autonomy') r.autonomy = request.value;
        else if (op === 'presence') r.adapter.setPresence(request.value);
        else {
          r.adapter.obstacle = request.value;
          check(r.adapter.obstacle === request.value, 'Obstacle cannot be placed here');
        }
        return { kind: 'reply', text: 'Setting saved.' };
      });
    }
    if (op === 'cancel') {
      check(
        fields(request, ['op', 'id']) &&
          typeof request.id === 'string' &&
          /^g\d+$/.test(request.id),
        'Invalid goal',
      );
      this.discard();
      return mutate(() => ({
        kind: 'reply',
        text: r.core.cancelGoal(request.id) ? 'Goal cancelled.' : 'No unfinished matching goal.',
      }));
    }
    check(fields(request, ['op']), 'Invalid control request');
    if (op === 'pause') {
      this.running = false;
      return { kind: 'reply', text: 'Paused.' };
    }
    if (op === 'run') {
      this.running = true;
      return { kind: 'reply', text: 'Running.' };
    }
    if (op === 'step') {
      check(!this.running, 'Pause before stepping');
      this.tick();
      return { kind: 'reply', text: 'Step executed.' };
    }
    if (op === 'save') {
      try {
        this.save();
      } catch (e) {
        this.fail(e);
        throw e;
      }
      return { kind: 'reply', text: 'Checkpoint saved.' };
    }
    if (op === 'ack') {
      this.discard();
      check(r.adapter.active?.action === 'signal', 'No active signal');
      r.adapter.acknowledge();
      return { kind: 'reply', text: 'Signal acknowledged in simulation.' };
    }
    throw Error('Unknown control operation');
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    this.conversation = [];
    clearInterval(this.timer);
    this.timer = null;
    this.running = false;
    this.discard();
    try {
      if (!this.fault) this.save();
    } finally {
      try {
        this.releasePhysics();
      } finally {
        this.storage.close();
      }
    }
  }
}
