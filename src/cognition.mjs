// Pure, device-neutral cognition. All time is supplied by the host.
const terminal = (g) => ['complete', 'expired', 'cancelled'].includes(g.status);
const copyCog = (v) => JSON.parse(JSON.stringify(v));
export function dependencyState(goal, goals, index = null) {
  const find = (id) => (index ? index.get(id) : goals.find((g) => g.id === id));
  if (goal.when) {
    const condition = find(goal.when.goal);
    if (!condition) return 'branch_not_taken';
    if (!terminal(condition)) return 'waiting_condition';
    if (condition.status !== goal.when.outcome) return 'branch_not_taken';
  }
  const prerequisites = (goal.requires ?? []).map(find);
  if (prerequisites.some((g) => !g || ['expired', 'cancelled'].includes(g.status)))
    return 'dependency_failed';
  return prerequisites.every((g) => g.status === 'complete') ? null : 'waiting_dependency';
}
export function rankGoal(goal, now, activeId = null) {
  // Critical goals (>=95) cannot be displaced by urgency/aging of ordinary tasks.
  const critical = goal.priority >= 95 ? 1 : 0;
  const age = Math.max(0, now - Math.max(goal.createdAt ?? 0, goal.notBefore));
  const aging = Math.min(8, age / 10);
  const remaining = goal.deadline === null ? Infinity : Math.max(0, goal.deadline - now);
  const urgency = remaining <= 20 ? 10 * (1 - remaining / 20) : 0;
  const continuity = activeId === goal.id ? 0.5 : 0;
  return {
    critical,
    base: goal.priority,
    aging,
    urgency,
    continuity,
    score: goal.priority + aging + urgency + continuity,
  };
}
export function compareRanks(a, b) {
  return (
    b.rank.critical - a.rank.critical ||
    (a.g.initiative ? 2 : a.g.routineId ? 1 : 0) - (b.g.initiative ? 2 : b.g.routineId ? 1 : 0) ||
    b.rank.score - a.rank.score ||
    (a.g.deadline ?? Infinity) - (b.g.deadline ?? Infinity) ||
    Number(a.g.id.slice(1)) - Number(b.g.id.slice(1))
  );
}
export class CognitiveSession {
  constructor() {
    this.events = [];
    this.previous = null;
    this.self = null;
    this.focus = null;
    this.options = [];
    this.reflections = [];
    this.working = null;
  }
  event(time, type, detail = {}) {
    this.events.push({ time, type, ...copyCog(detail) });
    if (this.events.length > 64) this.events.shift();
  }
  perceive(now, manifest, obs) {
    const caps = [...manifest.capabilities].sort(),
      facts = { ...obs.facts },
      energy = obs.telemetry?.energy;
    const previous = this.previous;
    if (!previous)
      this.event(now, 'context_entered', {
        device: manifest.id,
        environment: manifest.environment,
      });
    else {
      for (const k of new Set([...Object.keys(previous.facts), ...Object.keys(facts)]))
        if (previous.facts[k] !== facts[k])
          this.event(now, 'fact_changed', {
            fact: k,
            from: previous.facts[k] ?? null,
            to: facts[k] ?? null,
          });
      if (JSON.stringify(previous.caps) !== JSON.stringify(caps))
        this.event(now, 'capabilities_changed', {
          added: caps.filter((c) => !previous.caps.includes(c)),
          removed: previous.caps.filter((c) => !caps.includes(c)),
        });
      if (
        Number.isFinite(energy) &&
        Number.isFinite(previous.energy) &&
        energy < 30 !== previous.energy < 30
      )
        this.event(now, 'energy_threshold', { low: energy < 30 });
    }
    this.self = {
      device: manifest.id,
      environment: manifest.environment,
      capabilities: caps,
      energy: Number.isFinite(energy) ? energy : null,
    };
    this.previous = { facts, caps, energy };
    this.working = {
      time: now,
      facts,
      observedEntities: (obs.telemetry?.frame?.entities ?? []).slice(0, 32).map((e) => e.id),
    };
  }
  select(now, options, selected) {
    this.options = options.slice(0, 64).map((o) => copyCog(o));
    const next = selected
      ? {
          goal: selected.g.id,
          label: selected.g.label,
          rank: selected.rank,
          plan: selected.result.steps,
          cost: selected.result.cost,
        }
      : null;
    if (this.focus?.goal !== next?.goal) {
      this.event(now, 'attention_shift', {
        from: this.focus?.goal ?? null,
        to: next?.goal ?? null,
        reason: next ? 'highest_ranked_feasible_goal' : 'no_feasible_goal',
      });
    }
    this.focus = next;
  }
  reflect(now, result, attempt = 0, retryAt = null) {
    if (result.status === 'running') return;
    this.reflections.push({ time: now, ...copyCog(result), attempt, retryAt });
    if (this.reflections.length > 64) this.reflections.shift();
  }
  snapshot() {
    return copyCog({
      self: this.self,
      working: this.working,
      focus: this.focus,
      options: this.options,
      events: this.events,
      reflections: this.reflections,
    });
  }
}
