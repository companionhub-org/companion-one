// Device-neutral memory: explicit user assertions, contextual recall and bounded experience.
// No inferred facts, automatic promotion of memories to live observations, or learned control policy.
const memCopy = (value) => JSON.parse(JSON.stringify(value));
const memNorm = (value) =>
  String(value).normalize('NFKC').toLowerCase().trim().replace(/\s+/gu, ' ');
const memTokens = (value) => new Set(memNorm(value).match(/[\p{L}\p{N}]+/gu) ?? []);
const MEM_EPISODES = 256,
  MEM_PROCEDURES = 128;
const memOutcome = ['succeeded', 'failed'];
const memGoalEvents = ['goal.added', 'goal.complete', 'goal.cancelled', 'goal.expired'];
const memString = (v, n = 300) => typeof v === 'string' && v.length > 0 && v.length <= n;
const memTime = (v, now) => Number.isFinite(v) && v >= 0 && v <= now;
export function memoryKind(record) {
  return record.entityId !== undefined
    ? 'spatial'
    : (record.kind ?? (record.scope === 'portable' ? 'note' : 'contextual'));
}
export function semanticKey(key) {
  if (!memString(key, 100) || !memString(memNorm(key), 100))
    throw Error('Fact key must contain 1–100 characters');
  return memNorm(key);
}
export function validateSemanticMemory(records) {
  const active = new Set();
  for (const r of records) {
    if (r.kind === undefined) continue;
    if (r.kind === 'note') {
      if (r.key !== undefined || r.value !== undefined) throw Error('Malformed note');
      continue;
    }
    if (
      r.kind !== 'semantic' ||
      r.entityId !== undefined ||
      r.scope !== 'portable' ||
      r.context !== null ||
      r.source !== 'user_assertion' ||
      !memString(r.key, 100) ||
      r.key !== semanticKey(r.key) ||
      !memString(r.value, 300) ||
      !r.value.trim() ||
      r.content !== `${r.key} = ${r.value}` ||
      !['valid', 'superseded'].includes(r.validity)
    )
      throw Error('Malformed semantic memory');
    if (r.validity === 'valid') {
      if (active.has(r.key)) throw Error('Conflicting current facts');
      active.add(r.key);
    }
  }
}
export function recallMemory(
  records,
  query,
  { environment = null, device = null, now = 0, limit = 5, history = false } = {},
) {
  const tokens = memTokens(query);
  if (!tokens.size) return [];
  const eligible = records.filter(
    (r) =>
      (history || ['valid', 'last_known'].includes(r.validity)) &&
      (r.scope === 'portable' ||
        (r.scope === 'environment' && r.context === environment) ||
        (r.scope === 'device' && r.context === device)),
  );
  return eligible
    .map((r) => {
      const terms = memTokens(r.content);
      const matched = [...tokens].filter((t) => terms.has(t)).length;
      const coverage = matched / tokens.size;
      const exact = memNorm(r.content).includes(memNorm(query)) ? 1 : 0;
      const recency = 1 / (1 + Math.max(0, now - r.time) / 60);
      return {
        record: r,
        matched,
        score: 4 * coverage + exact + 0.25 * r.confidence + 0.1 * recency,
      };
    })
    .filter((r) => r.matched > 0)
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.record.time - a.record.time ||
        Number(b.record.id.slice(1)) - Number(a.record.id.slice(1)),
    )
    .slice(0, Math.max(0, Math.min(20, limit)))
    .map((r) => ({
      ...memCopy(r.record),
      kind: memoryKind(r.record),
      score: Number(r.score.toFixed(4)),
    }));
}
export class ExperienceMemory {
  constructor() {
    this.episodes = [];
    this.procedures = [];
    this.droppedEpisodes = 0;
    this.droppedProcedures = 0;
  }
  push(episode) {
    this.episodes.push(episode);
    if (this.episodes.length > MEM_EPISODES) {
      this.episodes.shift();
      this.droppedEpisodes++;
    }
  }
  record(time, type, detail, manifest, actions) {
    // Only structural metadata: no copied user messages, labels, coordinates or raw sensor feeds.
    if (!manifest || !memString(manifest.id) || !memString(manifest.environment)) return;
    const context = { device: manifest.id, environment: manifest.environment };
    if (memGoalEvents.includes(type)) {
      if (memString(detail.id, 64)) this.push({ time, type, goal: detail.id, ...context });
      return;
    }
    if (type === 'embodiment.attached') {
      this.push({ time, type, ...context });
      return;
    }
    if (type !== 'action.result' || !memOutcome.includes(detail.status)) return;
    const action = actions.find((a) => a.id === detail.action);
    if (
      !action ||
      !memString(action.id) ||
      !memString(action.capability) ||
      !memString(detail.goal, 64)
    )
      return;
    const reason = detail.status === 'failed' ? 'execution_failed' : null;
    this.push({
      time,
      type,
      goal: detail.goal,
      action: action.id,
      capability: action.capability,
      outcome: detail.status,
      reason,
      ...context,
    });
    // Evidence is stratified by device + environment + action + capability, never assumed transferable as a success rate.
    let p = this.procedures.find(
      (x) =>
        x.device === context.device &&
        x.environment === context.environment &&
        x.action === action.id &&
        x.capability === action.capability,
    );
    if (!p) {
      p = {
        ...context,
        action: action.id,
        capability: action.capability,
        successes: 0,
        failures: 0,
        lastTime: time,
      };
      this.procedures.push(p);
    }
    if (detail.status === 'succeeded') p.successes++;
    else p.failures++;
    p.lastTime = time;
    if (this.procedures.length > MEM_PROCEDURES) {
      this.procedures.sort((a, b) => a.lastTime - b.lastTime);
      this.procedures.shift();
      this.droppedProcedures++;
    }
  }
  snapshot() {
    return memCopy({
      schema: 1,
      episodes: this.episodes,
      procedures: this.procedures,
      droppedEpisodes: this.droppedEpisodes,
      droppedProcedures: this.droppedProcedures,
    });
  }
  static restore(state, now) {
    const e = new ExperienceMemory();
    if (state === undefined) return e;
    if (
      !state ||
      state.schema !== 1 ||
      !Array.isArray(state.episodes) ||
      state.episodes.length > MEM_EPISODES ||
      !Array.isArray(state.procedures) ||
      state.procedures.length > MEM_PROCEDURES ||
      ![state.droppedEpisodes, state.droppedProcedures].every(
        (x) => Number.isSafeInteger(x) && x >= 0,
      )
    )
      throw Error('Invalid experience snapshot');
    const ctx = (x) => x && memString(x.device) && memString(x.environment);
    let last = -1;
    for (const x of state.episodes) {
      if (
        !ctx(x) ||
        !memTime(x.time, now) ||
        x.time < last ||
        !(
          memGoalEvents.includes(x.type) ||
          ['action.result', 'embodiment.attached'].includes(x.type)
        )
      )
        throw Error('Invalid episode');
      last = x.time;
      if (x.type !== 'embodiment.attached' && !memString(x.goal, 64))
        throw Error('Invalid episode goal');
      if (
        x.type === 'action.result' &&
        (!memString(x.action) ||
          !memString(x.capability) ||
          !memOutcome.includes(x.outcome) ||
          x.reason !== (x.outcome === 'failed' ? 'execution_failed' : null))
      )
        throw Error('Invalid episode outcome');
      const clean = { time: x.time, type: x.type, device: x.device, environment: x.environment };
      if (x.type !== 'embodiment.attached') clean.goal = x.goal;
      if (x.type === 'action.result')
        Object.assign(clean, {
          action: x.action,
          capability: x.capability,
          outcome: x.outcome,
          reason: x.reason,
        });
      e.episodes.push(clean);
    }
    const keys = new Set();
    for (const x of state.procedures) {
      if (
        !ctx(x) ||
        !memString(x.action) ||
        !memString(x.capability) ||
        !memTime(x.lastTime, now) ||
        ![x.successes, x.failures].every((v) => Number.isSafeInteger(v) && v >= 0) ||
        !Number.isSafeInteger(x.successes + x.failures) ||
        x.successes + x.failures === 0
      )
        throw Error('Invalid procedure summary');
      const key = JSON.stringify([x.device, x.environment, x.action, x.capability]);
      if (keys.has(key)) throw Error('Duplicate procedure summary');
      keys.add(key);
      e.procedures.push({
        device: x.device,
        environment: x.environment,
        action: x.action,
        capability: x.capability,
        successes: x.successes,
        failures: x.failures,
        lastTime: x.lastTime,
      });
    }
    e.droppedEpisodes = state.droppedEpisodes;
    e.droppedProcedures = state.droppedProcedures;
    return e;
  }
  report(manifest) {
    return this.procedures
      .map((p) => ({
        ...p,
        currentContext:
          !!manifest &&
          p.device === manifest.id &&
          p.environment === manifest.environment &&
          manifest.capabilities.includes(p.capability),
        successRate: p.successes / (p.successes + p.failures),
      }))
      .sort(
        (a, b) => Number(b.currentContext) - Number(a.currentContext) || b.lastTime - a.lastTime,
      );
  }
}
export function prospectiveMemory(goals, now, manifest) {
  return goals
    .filter((g) => !['complete', 'expired', 'cancelled'].includes(g.status))
    .map((g) => ({
      id: g.id,
      label: g.label,
      status: g.status,
      reason: g.reason,
      notBefore: g.notBefore,
      deadline: g.deadline,
      requires: [...(g.requires ?? [])],
      when: g.when ? { ...g.when } : null,
      scope: g.scope,
      context: g.context,
      availability:
        g.deadline !== null && now > g.deadline
          ? 'overdue'
          : (g.scope === 'environment' && g.context !== manifest?.environment) ||
              (g.scope === 'device' && g.context !== manifest?.id)
            ? 'out_of_context'
            : now < g.notBefore
              ? 'scheduled'
              : g.status === 'blocked'
                ? 'blocked'
                : 'due',
    }))
    .sort((a, b) => a.notBefore - b.notBefore || Number(a.id.slice(1)) - Number(b.id.slice(1)));
}
