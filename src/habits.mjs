// Opt-in recognition of recurring manual inspections. No actuator access or automatic scheduling.
const hCheck = (ok, msg = 'Invalid habit state') => {
  if (!ok) throw Error(msg);
};
const hCopy = (x) => JSON.parse(JSON.stringify(x));
const hContext = (x) => typeof x === 'string' && x.length > 0 && x.length <= 300;
const hMedian = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
export class HabitModel {
  constructor() {
    this.enabled = false;
    this.since = 0;
    this.rows = [];
  }
  setEnabled(on, now) {
    hCheck(typeof on === 'boolean' && Number.isFinite(now) && now >= 0);
    if (on && !this.enabled) this.since = now;
    this.enabled = on;
  }
  clear() {
    this.rows = [];
  }
  observe(goal, manifest, now) {
    if (
      !this.enabled ||
      goal.habitSample !== true ||
      goal.status !== 'complete' ||
      goal.createdAt < this.since ||
      goal.scope !== 'environment' ||
      goal.context !== manifest.environment ||
      !hContext(goal.context) ||
      !Number.isFinite(goal.createdAt) ||
      goal.createdAt < 0 ||
      goal.createdAt > now ||
      now - goal.createdAt > 60
    )
      return;
    let r = this.rows.find((x) => x.environment === goal.context);
    if (!r) {
      r = { environment: goal.context, times: [] };
      this.rows.push(r);
    }
    const t = goal.createdAt;
    if (r.times.length && t - r.times.at(-1) < 10) return;
    r.times.push(t);
    r.times = r.times.slice(-8);
    if (this.rows.length > 16) {
      this.rows.sort(
        (a, b) => a.times.at(-1) - b.times.at(-1) || a.environment.localeCompare(b.environment),
      );
      this.rows.shift();
    }
  }
  suggest(core, environment) {
    if (
      !this.enabled ||
      core.routines.rows.some((r) => r.kind === 'inspect' && r.environment === environment)
    )
      return null;
    const times = this.rows.find((r) => r.environment === environment)?.times.slice(-4);
    if (!times || times.length < 4) return null;
    const gaps = times.slice(1).map((t, i) => t - times[i]);
    const period = Math.round(hMedian(gaps));
    if (
      period < 10 ||
      period > 86400 ||
      gaps.some((g) => Math.abs(g - period) > Math.max(1, 0.15 * period)) ||
      core.time - times.at(-1) > 2 * period
    )
      return null;
    return {
      environment,
      period,
      samples: 4,
      last: times.at(-1),
      maxDeviation: Math.max(...gaps.map((g) => Math.abs(g - period))),
    };
  }
  accept(core, id) {
    const env = core.session?.manifest.environment;
    const p = this.suggest(core, env);
    hCheck(p, 'No current habit proposal in this environment');
    return core.routines.add(core, { id, period: p.period, kind: 'inspect', environment: env });
  }
  snapshot() {
    return hCopy({ schema: 1, enabled: this.enabled, since: this.since, rows: this.rows });
  }
  static restore(s, now) {
    const h = new HabitModel();
    if (s === undefined) return h;
    hCheck(
      s?.schema === 1 &&
        typeof s.enabled === 'boolean' &&
        Number.isFinite(s.since) &&
        s.since >= 0 &&
        s.since <= now &&
        Array.isArray(s.rows) &&
        s.rows.length <= 16,
    );
    h.enabled = s.enabled;
    h.since = s.since;
    const seen = new Set();
    for (const r of s.rows) {
      hCheck(
        r &&
          hContext(r.environment) &&
          !seen.has(r.environment) &&
          Array.isArray(r.times) &&
          r.times.length >= 1 &&
          r.times.length <= 8 &&
          r.times.every(
            (t, i) => Number.isFinite(t) && t >= 0 && t <= now && (!i || t - r.times[i - 1] >= 10),
          ),
      );
      seen.add(r.environment);
      h.rows.push({ environment: r.environment, times: [...r.times] });
    }
    return h;
  }
}
