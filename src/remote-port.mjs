import { validateFrame } from './protocol.mjs';
// Cached synchronous Core port; async host serializes refresh, cancellation and dispatch.
// A disconnected port is never reused. No automatic replay of uncertain side effects.
export class RemotePort {
  constructor(transport, { allow = [] } = {}) {
    this.transport = transport;
    this.allow = new Set(allow);
    this.frame = null;
    this.operation = null;
    this.counter = 0;
    this.queue = [];
    this.failed = false;
  }
  async rpc(method, params = {}) {
    try {
      const f = validateFrame(await this.transport.call(method, params), this.frame);
      if (
        f.operation &&
        (!this.operation ||
          f.operation.id !== this.operation.id ||
          f.operation.goal !== this.operation.goal ||
          f.operation.action !== this.operation.action)
      )
        throw Error('Uncorrelated operation result');
      this.frame = f;
      return f;
    } catch (e) {
      this.failed = true;
      this.queue = [];
      this.transport.close();
      throw e;
    }
  }
  async connect() {
    if (this.frame || this.failed) throw Error('Port already used');
    await this.rpc('hello');
    return this;
  }
  describe() {
    const m = this.frame.manifest;
    return {
      ...m,
      capabilities: this.failed
        ? []
        : m.capabilities.filter((c) => m.permissions.includes(c) && this.allow.has(c)),
    };
  }
  observe() {
    return this.failed ? { facts: {} } : structuredClone(this.frame.observation);
  }
  goalFacts(id) {
    return this.failed ? {} : structuredClone(this.frame.evidence[id] ?? {});
  }
  authorize(action) {
    return !this.failed && this.describe().capabilities.includes(action.capability);
  }
  // Consume only a correlated terminal reply; no new dispatch. Core can settle
  // the old result even if its observed effects make a new plan unnecessary.
  consumeTerminal(action, goal) {
    const op = this.operation,
      result = this.frame?.operation;
    if (
      this.failed ||
      !op ||
      op.goal !== goal.id ||
      op.action !== action.id ||
      result?.id !== op.id ||
      result.status === 'running'
    )
      return null;
    this.operation = null;
    this.queue.push({ method: 'cancel', params: { operation: op.id, reason: 'terminal_cleanup' } });
    return result.status === 'succeeded' ? { ok: true } : { ok: false, reason: result.reason };
  }
  execute(action, goal) {
    if (!this.authorize(action)) return { ok: false, reason: 'not_allowed' };
    const op = this.operation;
    if (op && op.goal === goal.id && op.action === action.id)
      return this.consumeTerminal(action, goal) ?? { status: 'running' };
    if (op) this.cancel('replace');
    const next = { id: `op-${++this.counter}`, goal: goal.id, action: action.id };
    this.operation = next;
    this.queue.push({
      method: 'execute',
      params: {
        operation: next.id,
        action: action.id,
        capability: action.capability,
        goal: { id: goal.id, payload: structuredClone(goal.payload ?? {}) },
      },
    });
    return { status: 'running' };
  }
  cancel(reason = 'cancelled') {
    if (this.operation) {
      const id = this.operation.id;
      this.queue = this.queue.filter((x) => x.method !== 'execute' || x.params.operation !== id);
      this.queue.push({ method: 'cancel', params: { operation: id, reason } });
      this.operation = null;
    }
  }
  async flush() {
    while (this.queue.length) {
      const q = this.queue.shift();
      if (q.method === 'execute' && q.params.operation !== this.operation?.id) continue;
      const frame = await this.rpc(q.method, q.params);
      if (q.method === 'cancel' && frame.operation !== null)
        throw this.fault('Cancellation not acknowledged');
      if (q.method === 'execute' && frame.operation?.id !== q.params.operation)
        throw this.fault('Missing action acknowledgement');
    }
  }
  fault(reason) {
    this.failed = true;
    this.queue = [];
    this.transport.close();
    return Error(reason);
  }
  async refresh(goals) {
    if (this.failed) throw Error('Device disconnected');
    await this.flush();
    return this.rpc('poll', {
      goals: goals
        .filter((g) => !['complete', 'expired', 'cancelled'].includes(g.status))
        .map((g) => ({ id: g.id, payload: g.payload ?? {} })),
    });
  }
  async close() {
    try {
      this.cancel('detach');
      if (!this.failed) await this.flush();
    } finally {
      this.failed = true;
      this.transport.close();
    }
  }
}
