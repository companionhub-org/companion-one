import { CompanionCore } from './core.mjs';
// Host for independent process adapters. No virtual environment dependency.
export class PortableHost {
  constructor(core = new CompanionCore()) {
    this.core = core;
    this.port = null;
    this.busy = false;
    this.fault = null;
  }
  async exclusive(fn) {
    if (this.busy) throw Error('Host operation already running');
    this.busy = true;
    try {
      return await fn();
    } finally {
      this.busy = false;
    }
  }
  async attach(port) {
    return this.exclusive(async () => {
      if (this.port) throw Error('Detach current device first');
      try {
        await port.connect();
        this.core.attach(port);
        this.port = port;
        this.fault = null;
      } catch (e) {
        await port.close();
        throw e;
      }
    });
  }
  async step(dt = 0.25) {
    return this.exclusive(async () => {
      if (!this.port || this.fault) throw Error('No healthy device attached');
      if (!Number.isFinite(dt) || dt < 0 || dt > 60) throw Error('Invalid time step');
      try {
        const op = this.port.operation;
        const goal = op && this.core.goals.find((g) => g.id === op.goal);
        const action = op && this.core.actions.find((a) => a.id === op.action);
        if (
          op &&
          (!goal ||
            ['complete', 'expired', 'cancelled'].includes(goal.status) ||
            (goal.deadline !== null && this.core.time + dt > goal.deadline) ||
            !action ||
            !this.port.authorize(action))
        )
          this.port.cancel('pre_poll_interlock');
        await this.port.refresh(this.core.goals);
        const result = this.core.tick(this.core.time + dt);
        await this.port.flush();
        return result;
      } catch (e) {
        this.fault = e.message;
        this.core.session.active = null;
        this.core.log('device.disconnected', { reason: e.message });
        this.port.fault(e.message);
        throw e;
      }
    });
  }
  async migrate(next) {
    return this.exclusive(async () => {
      if (!this.port || this.fault) throw Error('Healthy source required');
      const old = this.port;
      let candidate;
      try {
        candidate = CompanionCore.restore(this.core.snapshot(), { actions: this.core.actions });
        await next.connect();
        candidate.attach(next);
      } catch (e) {
        await next.close();
        throw e;
      }
      try {
        await old.close();
      } catch (e) {
        await next.close();
        this.fault = e.message;
        throw e;
      }
      candidate.log('migration.committed', { from: old.describe().id, to: next.describe().id });
      this.core = candidate;
      this.port = next;
      this.fault = null;
    });
  }
  async close() {
    return this.exclusive(async () => {
      try {
        if (this.port) await this.port.close();
      } finally {
        this.port = null;
        this.core.session = null;
      }
    });
  }
}
