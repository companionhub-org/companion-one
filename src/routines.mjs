// Device-neutral, explicit recurring goals on logical time. Never calls actuators.
const rtTerminal = (g) => ['complete', 'expired', 'cancelled'].includes(g.status);
const rtCopy = (x) => JSON.parse(JSON.stringify(x));
const rtAssert = (ok, msg = 'Invalid routine') => {
  if (!ok) throw Error(msg);
};
const rtName = (n) =>
  typeof n === 'string' && /^[a-zа-яё0-9_-]{1,32}$/iu.test(n) && n === n.toLowerCase();
const rtPeriod = (n) => Number.isSafeInteger(n) && n >= 10 && n <= 86400;
const rtCount = (n) => Number.isSafeInteger(n) && n >= 0;
const rtKeys = ['complete', 'expired', 'cancelled', 'missed'];
const rtSpec = (r) =>
  r.kind === 'say'
    ? { desired: { delivered: true }, scope: 'portable', context: null, payload: { text: r.text } }
    : { desired: { inspected: true }, scope: 'environment', context: r.environment, payload: {} };
const rtValidSpec = (r) =>
  rtName(r.id) &&
  rtPeriod(r.period) &&
  ['say', 'inspect'].includes(r.kind) &&
  (r.kind === 'say'
    ? typeof r.text === 'string' && r.text.trim() && r.text.length <= 200 && r.environment === null
    : r.text === null &&
      typeof r.environment === 'string' &&
      r.environment.length > 0 &&
      r.environment.length <= 300);
export class RoutineScheduler {
  constructor() {
    this.rows = [];
  }
  add(core, { id, period, kind, text = null, environment = null }) {
    const r = {
      id,
      period,
      kind,
      text,
      environment,
      enabled: true,
      next: core.time + period,
      active: null,
      counts: { complete: 0, expired: 0, cancelled: 0, missed: 0 },
      last: null,
    };
    rtAssert(
      rtValidSpec(r),
      'Routine needs unique name, interval 10–86400s and inspect or say TEXT (up to 200 characters)',
    );
    rtAssert(
      this.rows.length < 16 && !this.rows.some((x) => x.id === id),
      'Duplicate routine or 16-routine limit',
    );
    this.rows.push(r);
    return id;
  }
  row(id) {
    const r = this.rows.find((x) => x.id === id);
    rtAssert(r, 'Unknown routine');
    return r;
  }
  settle(core, r) {
    if (r.active === null) return;
    const g = core.goals.find((x) => x.id === r.active);
    rtAssert(g, 'Missing active routine goal');
    if (!rtTerminal(g)) return;
    r.counts[g.status]++;
    r.last = { goal: g.id, status: g.status, time: core.time };
    r.active = null;
    core.log('routine.outcome', { routine: r.id, goal: g.id, outcome: g.status });
    // Retain a goal only if another task explicitly depends on it. Receipts are pruned by host.
    if (
      !core.goals.some(
        (x) => x.id !== g.id && ((x.requires ?? []).includes(g.id) || x.when?.goal === g.id),
      )
    ) {
      core.goals = core.goals.filter((x) => x.id !== g.id);
      if (core.session) {
        delete core.session.failures[g.id];
        delete core.session.plans[g.id];
      }
    }
  }
  enable(core, id, enabled) {
    const r = this.row(id);
    if (r.enabled === enabled) return;
    if (!enabled && r.active) core.cancelGoal(r.active, 'routine_paused');
    this.settle(core, r);
    r.enabled = enabled;
    r.next = core.time + r.period;
  }
  remove(core, id) {
    const r = this.row(id);
    this.enable(core, id, false);
    this.rows = this.rows.filter((x) => x !== r);
  }
  advance(core) {
    const now = core.time;
    for (const r of this.rows) {
      this.settle(core, r);
      if (!r.enabled || now < r.next) continue;
      const slots = Math.floor((now - r.next) / r.period) + 1;
      const due = r.next + (slots - 1) * r.period;
      const next = due + r.period;
      rtAssert(Number.isFinite(next) && next > now && rtCount(slots), 'Routine clock overflow');
      r.next = next;
      const deadline = due + Math.min(r.period, 60);
      const spec = rtSpec(r);
      const contextOK =
        spec.scope === 'portable' || core.session.manifest.environment === spec.context;
      if (r.active || !contextOK || now >= deadline) {
        r.counts.missed += slots;
        continue;
      }
      r.counts.missed += slots - 1;
      const id = core.addGoal({
        ...spec,
        label: `Routine ${r.id}: ${r.kind}`,
        priority: 20,
        notBefore: due,
        deadline,
        routineId: r.id,
      });
      r.active = id;
      core.log('routine.issued', { routine: r.id, goal: id, due, deadline });
    }
  }
  snapshot() {
    return rtCopy({ schema: 1, rows: this.rows });
  }
  static restore(record, core) {
    const s = new RoutineScheduler();
    if (record === undefined) {
      rtAssert(
        core.goals.every((g) => !g.routineId),
        'Missing routine snapshot',
      );
      return s;
    }
    rtAssert(
      record?.schema === 1 && Array.isArray(record.rows) && record.rows.length <= 16,
      'Invalid routine snapshot',
    );
    const ids = new Set(),
      active = new Set();
    for (const r of record.rows) {
      rtAssert(
        r &&
          rtValidSpec(r) &&
          !ids.has(r.id) &&
          typeof r.enabled === 'boolean' &&
          Number.isFinite(r.next) &&
          r.next >= 0 &&
          r.next <= core.time + r.period &&
          r.counts &&
          rtKeys.every((k) => rtCount(r.counts[k])),
        'Invalid routine record',
      );
      ids.add(r.id);
      rtAssert(
        r.last === null ||
          (r.last &&
            /^g\d+$/.test(r.last.goal) &&
            Number(r.last.goal.slice(1)) <= core.seq &&
            ['complete', 'expired', 'cancelled'].includes(r.last.status) &&
            Number.isFinite(r.last.time) &&
            r.last.time >= 0 &&
            r.last.time <= core.time),
        'Invalid routine outcome',
      );
      if (r.active !== null) {
        const g = core.goals.find((x) => x.id === r.active),
          spec = rtSpec(r);
        rtAssert(
          r.enabled &&
            g &&
            !active.has(g.id) &&
            g.routineId === r.id &&
            g.priority === 20 &&
            g.scope === spec.scope &&
            g.context === spec.context &&
            JSON.stringify(g.desired) === JSON.stringify(spec.desired) &&
            JSON.stringify(g.payload) === JSON.stringify(spec.payload) &&
            g.deadline === g.notBefore + Math.min(r.period, 60) &&
            g.notBefore <= core.time,
          'Invalid active routine goal',
        );
        active.add(g.id);
      }
      s.rows.push(
        rtCopy({
          id: r.id,
          period: r.period,
          kind: r.kind,
          text: r.text,
          environment: r.environment,
          enabled: r.enabled,
          next: r.next,
          active: r.active,
          counts: Object.fromEntries(rtKeys.map((k) => [k, r.counts[k]])),
          last: r.last,
        }),
      );
    }
    rtAssert(
      core.goals.every((g) => !g.routineId || rtTerminal(g) || active.has(g.id)),
      'Untracked routine goal',
    );
    return s;
  }
}
