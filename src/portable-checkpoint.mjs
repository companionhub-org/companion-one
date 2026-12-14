// Durable portable Core state, separate from simulator checkpoints. Single writer, fail closed.
// A dirty marker is committed BEFORE an RPC that may have effects. No implicit replay.
import { createHash } from 'node:crypto';
import { FileStorage } from './file-storage.mjs';
import { CompanionCore } from './core.mjs';
import { PortableHost } from './portable-host.mjs';
const KEY = 'portable-agent:0';
const hash = (body) => createHash('sha256').update(JSON.stringify(body)).digest('hex');
export const MAX_PORTABLE_CHECKPOINT_BYTES = 2_000_000;
const max = MAX_PORTABLE_CHECKPOINT_BYTES;
function parsePortableCheckpoint(raw) {
  if (typeof raw !== 'string' || Buffer.byteLength(raw) > max)
    throw Error('Invalid portable checkpoint size');
  const { body, sha256 } = JSON.parse(raw);
  if (
    !body ||
    hash(body) !== sha256 ||
    body.format !== 'one-portable-checkpoint' ||
    !Number.isSafeInteger(body.generation) ||
    body.generation < 0 ||
    typeof body.dirty !== 'boolean'
  )
    throw Error('Invalid portable checkpoint integrity');
  return { body, core: CompanionCore.restore(body.state) };
}
export function decodePortableCheckpoint(raw) {
  return parsePortableCheckpoint(raw).body;
}
// Explicit offline operator reconciliation. Evidence is an assertion from a trusted
// operator, not an authenticated receipt from a device. Never run this automatically.
function applyResolution(record, core, resolution) {
  if (
    !record.dirty ||
    !resolution ||
    resolution.verifiedAllEffects !== true ||
    resolution.generation !== record.generation ||
    resolution.identity !== record.state.identity.id ||
    !Array.isArray(resolution.completed) ||
    resolution.completed.length < 1
  )
    throw Error(
      'Resolution must match dirty checkpoint identity and generation and attest verification of all uncertain effects',
    );
  const goals = new Map(core.goals.map((g) => [g.id, g])),
    seen = new Set();
  for (const entry of resolution.completed) {
    const g = goals.get(entry?.goalId),
      facts = entry?.facts;
    if (
      !g ||
      seen.has(g.id) ||
      !['pending', 'blocked'].includes(g.status) ||
      !facts ||
      typeof facts !== 'object' ||
      Array.isArray(facts) ||
      !Object.entries(g.desired).every(([k, v]) => Object.hasOwn(facts, k) && facts[k] === v)
    )
      throw Error('Resolution lacks complete goal evidence');
    if (
      (g.requires ?? []).some((id) => goals.get(id)?.status !== 'complete') ||
      (g.when && goals.get(g.when.goal)?.status !== g.when.outcome)
    )
      throw Error('Resolution violates goal dependencies');
    seen.add(g.id);
    g.status = 'complete';
    g.reason = null;
    core.log('goal.complete', { id: g.id, evidence: 'operator_reconciled' });
  }
}

export class PortableCheckpointHost {
  constructor(directory, { initialState, reconciled = false, resolution = null } = {}) {
    this.storage = new FileStorage(directory);
    this.busy = false;
    this.halted = false;
    this.closed = false;
    try {
      const raw = this.storage.getItem(KEY);
      let restoredCore;
      if (raw !== null) {
        if (initialState !== undefined) throw Error('Refusing to overwrite existing agent');
        const parsed = parsePortableCheckpoint(raw);
        this.record = parsed.body;
        restoredCore = parsed.core;
        if (resolution !== null) {
          if (reconciled) throw Error('Choose one reconciliation mode');
          applyResolution(this.record, restoredCore, resolution);
        } else if (this.record.dirty && !reconciled)
          throw Error('Uncertain external effects; reconcile before restoring');
      } else {
        if (resolution !== null) throw Error('No dirty checkpoint to reconcile');
        if (initialState === undefined) throw Error('No portable checkpoint');
        this.record = {
          format: 'one-portable-checkpoint',
          generation: -1,
          dirty: false,
          state: initialState,
        };
      }
      this.host = new PortableHost(restoredCore ?? CompanionCore.restore(this.record.state));
      if (raw === null || this.record.dirty) this.persist(false, this.host.core.snapshot());
    } catch (e) {
      this.storage.close();
      throw e;
    }
  }
  get core() {
    return this.host.core;
  }
  get port() {
    return this.host.port;
  }
  persist(dirty, state = this.record.state) {
    const body = {
      format: 'one-portable-checkpoint',
      generation: this.record.generation + 1,
      dirty,
      state,
    };
    const text = JSON.stringify({ body, sha256: hash(body) });
    decodePortableCheckpoint(text);
    this.storage.setItem(KEY, text);
    this.record = body;
  }
  async exclusive(fn) {
    if (this.closed || this.halted || this.busy)
      throw Error('Portable checkpoint host unavailable or busy');
    this.busy = true;
    try {
      return await fn();
    } catch (e) {
      this.halted = true;
      throw e;
    } finally {
      this.busy = false;
    }
  }
  idle() {
    return !this.port?.operation && !this.core.session?.active && !this.port?.queue.length;
  }
  async attach(port) {
    if (this.closed || this.halted || this.busy || this.port) {
      await port.close();
      throw Error('Portable checkpoint host unavailable or already attached');
    }
    return this.exclusive(async () => {
      await this.host.attach(port);
      this.persist(false, this.core.snapshot());
    });
  }
  // User-authored mutations must be checkpointed before running. No pending external operations allowed.
  save() {
    if (this.closed || this.halted || this.busy || !this.idle() || this.record.dirty)
      throw Error('Not at a clean checkpoint boundary');
    try {
      this.persist(false, this.core.snapshot());
    } catch (e) {
      this.halted = true;
      throw e;
    }
  }
  async step(dt = 0.25) {
    return this.exclusive(async () => {
      if (!this.port) throw Error('Attach device first');
      if (!this.record.dirty) this.persist(true, this.core.snapshot());
      const result = await this.host.step(dt);
      if (this.idle()) this.persist(false, this.core.snapshot());
      return result;
    });
  }
  async migrate(next) {
    if (
      this.closed ||
      this.halted ||
      this.busy ||
      !this.idle() ||
      this.record.dirty ||
      !this.port
    ) {
      await next.close();
      throw Error('Migration requires quiescent checkpoint');
    }
    return this.exclusive(async () => {
      try {
        this.persist(true, this.core.snapshot());
      } catch (e) {
        await next.close();
        throw e;
      }
      await this.host.migrate(next);
      this.persist(false, this.core.snapshot());
    });
  }
  async close() {
    if (this.busy) throw Error('Host operation already running');
    if (this.closed) return;
    try {
      await this.host.close();
    } finally {
      this.closed = true;
      this.storage.close();
    }
  }
}
