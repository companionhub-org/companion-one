import { CompanionCore } from './core.mjs';
import { VirtualAdapter } from './adapters.mjs';
// Device host owns attachment, persistence and time; core only sees the port.
export class Runtime {
  constructor() {
    this.core = new CompanionCore();
    this.adapter = new VirtualAdapter('mobile');
    this.core.attach(this.adapter);
    this.history = [];
  }
  step() {
    return this.core.tick();
  }
  migrate(kind) {
    const old = this.core;
    const snapshot = old.snapshot();
    const next = CompanionCore.restore(snapshot, { actions: old.actions });
    const adapter = new VirtualAdapter(kind);
    next.attach(adapter);
    next.log('migration.committed', {
      from: this.adapter.kind,
      to: kind,
      retainedGoals: next.goals.length,
      retainedMemories: next.memory.length,
    });
    this.history.push(...old.trace);
    this.core = next;
    this.adapter = adapter;
    return snapshot;
  }
  save() {
    return { kind: this.adapter.kind, state: this.core.snapshot() };
  }
  load(record) {
    const next = CompanionCore.restore(record.state, { actions: this.core.actions });
    const adapter = new VirtualAdapter(record.kind);
    next.attach(adapter);
    this.history.push(...this.core.trace);
    this.core = next;
    this.adapter = adapter;
  }
  seed() {
    this.core.remember('User prefers concise reminders.');
    this.core.remember('The book is on the table in room A.', {
      scope: 'environment',
      context: 'room-a',
    });
    this.core.remember('Battery calibration for the current body.', {
      scope: 'device',
      context: this.adapter.kind,
    });
    this.core.addGoal({
      label: 'Deliver project reminder',
      desired: { delivered: true },
      priority: 90,
      payload: { text: 'Time to review Companion One.' },
    });
    this.core.addGoal({
      label: 'Deliver evening reminder',
      desired: { delivered: true },
      priority: 60,
      notBefore: 8,
      deadline: 25,
      payload: { text: 'Review today’s progress.' },
    });
    this.core.addGoal({
      label: 'Inspect room A',
      desired: { inspected: true },
      priority: 20,
      scope: 'environment',
      context: 'room-a',
    });
  }
}
