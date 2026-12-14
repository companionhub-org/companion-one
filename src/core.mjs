// Portable cognition. No DOM, clocks, filesystem or device-specific branches.
import { HabitModel } from './habits.mjs';
import { RoutineScheduler } from './routines.mjs';
import { LearningModel } from './learning.mjs';
import { BehaviorModel } from './behavior.mjs';
import { CognitiveSession, dependencyState, rankGoal, compareRanks } from './cognition.mjs';
import {
  ExperienceMemory,
  semanticKey,
  validateSemanticMemory,
  recallMemory,
  prospectiveMemory,
} from './memory.mjs';
export const VERSION = 1;
const clone = (x) => JSON.parse(JSON.stringify(x));
const matches = (state, required) => Object.entries(required).every(([k, v]) => state[k] === v);
const keyOf = (state) =>
  JSON.stringify(Object.entries(state).sort(([a], [b]) => a.localeCompare(b)));
const assert = (ok, message) => {
  if (!ok) throw new Error(message);
};
export const DEFAULT_ACTIONS = Object.freeze(
  [
    {
      id: 'find',
      capability: 'perception.locate',
      cost: 1,
      pre: {},
      effects: { userLocated: true },
    },
    {
      id: 'approach',
      capability: 'mobility.approach',
      cost: 2,
      pre: { userLocated: true },
      effects: { userNear: true },
    },
    {
      id: 'speak',
      capability: 'communication.speech',
      cost: 1,
      pre: { userNear: true },
      effects: { delivered: true },
    },
    {
      id: 'notify',
      capability: 'communication.notification',
      cost: 3,
      pre: {},
      effects: { delivered: true },
    },
    {
      id: 'signal',
      capability: 'communication.confirmedSignal',
      cost: 1,
      pre: { userNear: true },
      effects: { delivered: true },
    },
    { id: 'dock', capability: 'energy.dock', cost: 2, pre: {}, effects: { charged: true } },
    {
      id: 'inspect',
      capability: 'perception.inspect',
      cost: 2,
      pre: {},
      effects: { inspected: true },
    },
    {
      id: 'explore',
      capability: 'mobility.explore',
      cost: 3,
      pre: {},
      effects: { explored: true },
    },
    {
      id: 'scan_target',
      capability: 'perception.scanTarget',
      cost: 1,
      pre: {},
      effects: { targetObserved: true },
    },
    {
      id: 'search_target',
      capability: 'mobility.searchTarget',
      cost: 4,
      pre: {},
      effects: { targetObserved: true },
    },
    {
      id: 'pick_object',
      capability: 'manipulation.pick',
      cost: 3,
      pre: { targetObserved: true },
      effects: { objectHeld: true },
    },
    {
      id: 'place_object',
      capability: 'manipulation.place',
      cost: 3,
      pre: { objectHeld: true },
      effects: { objectPlaced: true, objectHeld: false },
    },
  ].map((a) =>
    Object.freeze({ ...a, pre: Object.freeze(a.pre), effects: Object.freeze(a.effects) }),
  ),
);

// Uniform-cost search over declarative facts. Effects are predictions, never proof of execution.
export function plan(facts, desired, actions, capabilities, blocked = [], limit = 512) {
  // Backward relevance closure: every action that writes a relevant fact and
  // every fact needed by its preconditions. Include negative effects as writes.
  const allowed = actions.filter(
    (a) => capabilities.includes(a.capability) && !blocked.includes(a.id),
  );
  const relevant = new Set(Object.keys(desired)),
    useful = new Set();
  let changed = true;
  while (changed) {
    changed = false;
    for (const a of allowed) {
      if (useful.has(a) || !Object.keys(a.effects).some((k) => relevant.has(k))) continue;
      useful.add(a);
      for (const k of Object.keys(a.pre)) relevant.add(k);
      changed = true;
    }
  }
  const project = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => relevant.has(k)));
  const candidates = allowed
    .filter((a) => useful.has(a))
    .map((a) => ({ ...a, effects: project(a.effects) }));
  const root = project(facts),
    rootKey = keyOf(root);
  const queue = [],
    best = new Map();
  let expanded = 0,
    order = 0;
  const compare = (a, b) => a.cost - b.cost || a.steps.length - b.steps.length || a.order - b.order;
  const push = (node) => {
    let i = queue.length;
    queue.push(node);
    while (i) {
      const p = (i - 1) >> 1;
      if (compare(queue[p], node) <= 0) break;
      queue[i] = queue[p];
      i = p;
    }
    queue[i] = node;
  };
  const pop = () => {
    const first = queue[0],
      last = queue.pop();
    if (queue.length) {
      let i = 0;
      while (i * 2 + 1 < queue.length) {
        let j = i * 2 + 1;
        if (j + 1 < queue.length && compare(queue[j + 1], queue[j]) < 0) j++;
        if (compare(last, queue[j]) <= 0) break;
        queue[i] = queue[j];
        i = j;
      }
      queue[i] = last;
    }
    return first;
  };
  const offer = (state, key, steps, cost) => {
    const old = best.get(key);
    if (old && (old.cost < cost || (old.cost === cost && old.steps.length <= steps.length))) return;
    const node = { facts: state, key, steps, cost, order: order++ };
    best.set(key, node);
    push(node);
  };
  offer(root, rootKey, [], 0);
  while (queue.length) {
    const node = pop();
    if (best.get(node.key) !== node) continue;
    if (expanded >= limit) return { steps: null, cost: null, expanded, reason: 'search_limit' };
    expanded++;
    if (matches(node.facts, desired)) return { steps: node.steps, cost: node.cost, expanded };
    for (const a of candidates) {
      if (!matches(node.facts, a.pre)) continue;
      const next = { ...node.facts, ...a.effects },
        key = keyOf(next);
      if (key !== node.key) offer(next, key, [...node.steps, a.id], node.cost + a.cost);
    }
  }
  return { steps: null, cost: null, expanded, reason: 'unreachable' };
}

function appendMemory(core, content, { scope = 'portable', context = null, confidence = 1 } = {}) {
  assert(['portable', 'environment', 'device'].includes(scope), 'Unknown memory scope');
  assert(scope === 'portable' || (typeof context === 'string' && context), 'Context required');
  assert(Number.isFinite(confidence) && confidence >= 0 && confidence <= 1, 'Invalid confidence');
  const m = {
    id: `m${++core.seq}`,
    content: String(content),
    scope,
    context,
    confidence,
    time: core.time,
    validity: 'valid',
  };
  core.memory.push(m);
  return m;
}

export class CompanionCore {
  constructor({ id = 'one-001', name = 'ONE', actions = DEFAULT_ACTIONS } = {}) {
    this.identity = { id, name };
    this.preferences = {};
    this.goals = [];
    this.memory = [];
    this.habits = new HabitModel();
    this.routines = new RoutineScheduler();
    this.experience = new ExperienceMemory();
    this.learning = new LearningModel();
    this.behavior = new BehaviorModel();
    this.actions = clone(actions);
    this.time = 0;
    this.seq = 0;
    this.trace = [];
    this.session = null;
    for (const a of this.actions)
      assert(
        typeof a.id === 'string' &&
          typeof a.capability === 'string' &&
          Number.isFinite(a.cost) &&
          a.cost > 0 &&
          a.pre &&
          a.effects,
        'Invalid action descriptor',
      );
    assert(
      new Set(this.actions.map((a) => a.id)).size === this.actions.length,
      'Duplicate action IDs',
    );
  }
  log(type, detail = {}) {
    this.trace.push({ time: this.time, type, ...clone(detail) });
    if (this.trace.length > 400) this.trace.shift();
    this.experience.record(this.time, type, detail, this.session?.manifest, this.actions);
  }
  remember(content, options) {
    return appendMemory(this, content, options).id;
  }
  rememberFact(key, value) {
    key = semanticKey(key);
    assert(
      typeof value === 'string' && value.trim() && value.length <= 300,
      'Fact value must contain 1–300 characters',
    );
    value = value.trim();
    const current = this.memory.find(
      (m) => m.kind === 'semantic' && m.key === key && m.validity === 'valid',
    );
    if (current?.value === value) return current.id;
    if (current) current.validity = 'superseded';
    const record = appendMemory(this, `${key} = ${value}`);
    Object.assign(record, { kind: 'semantic', key, value, source: 'user_assertion' });
    return record.id;
  }
  fact(key) {
    const k = semanticKey(key);
    const m = this.memory.find(
      (m) => m.kind === 'semantic' && m.key === k && m.validity === 'valid',
    );
    return m ? clone(m) : null;
  }
  recall(query, options = {}) {
    return recallMemory(this.memory, query, {
      ...options,
      environment: this.session?.manifest.environment,
      device: this.session?.manifest.id,
      now: this.time,
    });
  }
  forget(id) {
    const length = this.memory.length;
    this.memory = this.memory.filter((m) => m.id !== id);
    return this.memory.length !== length;
  }
  forgetFact(key) {
    const k = semanticKey(key),
      length = this.memory.length;
    this.memory = this.memory.filter((m) => m.kind !== 'semantic' || m.key !== k);
    return length - this.memory.length;
  }
  clearExperience() {
    this.experience = new ExperienceMemory();
    this.learning.clear();
    this.habits.clear();
  }
  actionCosts(goal, manifest, estimates = null) {
    return this.learning.costs(
      this.behavior.costs(
        this.actions.filter(
          (a) => goal.desired.objectPlaced === true || !a.capability.startsWith('manipulation.'),
        ),
        goal,
      ),
      this.actions,
      goal,
      manifest,
      this.time,
      this.behavior.communication,
      estimates,
    );
  }
  intentions() {
    return prospectiveMemory(this.goals, this.time, this.session?.manifest);
  }
  prepareGoal(
    {
      label,
      desired,
      priority = 50,
      notBefore = 0,
      deadline = null,
      scope = 'portable',
      context = null,
      payload = {},
      requires = [],
      initiative = null,
      when = null,
      routineId = null,
      habitSample = false,
    },
    goals,
    seq,
  ) {
    assert(
      typeof label === 'string' && label.trim() && desired && Object.keys(desired).length,
      'Goal needs label and desired facts',
    );
    assert(
      Object.values(desired).every((v) => typeof v === 'boolean'),
      'Goal facts must be boolean',
    );
    assert(
      Number.isFinite(priority) &&
        Number.isFinite(notBefore) &&
        (deadline === null || (Number.isFinite(deadline) && deadline >= notBefore)),
      'Invalid scheduling',
    );
    assert(
      ['portable', 'environment', 'device'].includes(scope) &&
        (scope === 'portable' || (typeof context === 'string' && context)),
      'Invalid goal scope',
    );
    assert(
      Array.isArray(requires) &&
        new Set(requires).size === requires.length &&
        requires.every((id) => {
          const dep = goals.find((g) => g.id === id);
          return dep && (dep.scope !== 'device' || (scope === 'device' && dep.context === context));
        }),
      'Invalid goal dependencies',
    );
    assert(
      when === null ||
        (when &&
          ['complete', 'expired'].includes(when.outcome) &&
          goals.some((g) => g.id === when.goal && g.scope !== 'device')),
      'Invalid branch condition',
    );
    assert(
      initiative === null ||
        (scope === 'device' && ['explore', 'inspect', 'social', 'recharge'].includes(initiative)),
      'Invalid initiative',
    );
    assert(
      routineId === null ||
        (typeof routineId === 'string' &&
          /^[a-zа-яё0-9_-]{1,32}$/iu.test(routineId) &&
          scope !== 'device' &&
          priority === 20 &&
          initiative === null),
      'Invalid routine goal',
    );
    const g = {
      id: `g${seq}`,
      label,
      desired: clone(desired),
      priority,
      notBefore,
      deadline,
      scope,
      context,
      payload: clone(payload),
      requires: [...requires],
      initiative,
      when: when ? clone(when) : null,
      createdAt: this.time,
      status: 'pending',
      reason: null,
    };
    if (routineId !== null) g.routineId = routineId;
    if (habitSample) {
      assert(
        scope === 'environment' &&
          desired.inspected === true &&
          Object.keys(desired).length === 1 &&
          initiative === null &&
          routineId === null &&
          !requires.length &&
          !when,
        'Invalid habit sample goal',
      );
      g.habitSample = true;
    }
    return g;
  }
  // Validate every dependency and goal before making any batch visible to the scheduler.
  addGoalBatch(specs) {
    assert(Array.isArray(specs) && specs.length >= 1 && specs.length <= 32, 'Invalid goal batch');
    assert(Number.isSafeInteger(this.seq + specs.length), 'Goal sequence exhausted');
    const staged = [];
    for (const spec of specs)
      staged.push(this.prepareGoal(spec, [...this.goals, ...staged], this.seq + staged.length + 1));
    this.seq += staged.length;
    this.goals.push(...staged);
    for (const g of staged) this.log('goal.added', { id: g.id, label: g.label });
    return staged.map((g) => g.id);
  }
  addGoal(spec) {
    return this.addGoalBatch([spec])[0];
  }

  cancelGoal(id, reason = 'user_cancelled') {
    const g = this.goals.find((g) => g.id === id);
    if (!g || ['complete', 'expired', 'cancelled'].includes(g.status)) return false;
    g.status = 'cancelled';
    g.reason = reason;
    if (this.session?.active?.goal === id) {
      this.session.adapter.cancel?.(reason);
      this.session.active = null;
    }
    this.log('goal.cancelled', { id, reason });
    return true;
  }
  // Portable migration excludes device records. Explicit same-device checkpoints retain them, never active plans or transient facts.
  snapshot({ localDevice = null } = {}) {
    const retain = (r) =>
      r.scope !== 'device' || (localDevice !== null && r.context === localDevice);
    return clone({
      version: VERSION,
      identity: this.identity,
      preferences: this.preferences,
      goals: this.goals.filter(retain),
      memory: this.memory.filter(retain),
      time: this.time,
      seq: this.seq,
      experience: this.experience.snapshot(),
      behavior: this.behavior.snapshot(),
      learning: this.learning.snapshot(),
      routines: this.routines.snapshot(),
      habits: this.habits.snapshot(),
    });
  }
  static restore(state, { actions = DEFAULT_ACTIONS, localDevice = null } = {}) {
    assert(state && state.version === VERSION, 'Unsupported snapshot version');
    assert(
      typeof state.identity?.id === 'string' &&
        typeof state.identity?.name === 'string' &&
        Array.isArray(state.goals) &&
        Array.isArray(state.memory) &&
        Number.isFinite(state.time) &&
        state.time >= 0 &&
        Number.isSafeInteger(state.seq) &&
        state.seq >= 0,
      'Malformed snapshot',
    );
    assert(
      state.preferences &&
        typeof state.preferences === 'object' &&
        !Array.isArray(state.preferences),
      'Malformed preferences',
    );
    const ids = new Set();
    for (const r of [...state.goals, ...state.memory]) {
      assert(
        r &&
          typeof r.id === 'string' &&
          /^[gm]\d+$/.test(r.id) &&
          Number(r.id.slice(1)) <= state.seq &&
          !ids.has(r.id) &&
          (['portable', 'environment'].includes(r.scope) ||
            (r.scope === 'device' && localDevice !== null && r.context === localDevice)) &&
          (r.scope === 'portable' || typeof r.context === 'string'),
        'Malformed record',
      );
      ids.add(r.id);
    }
    for (const g of state.goals)
      assert(
        typeof g.label === 'string' &&
          g.desired &&
          Object.keys(g.desired).length &&
          Object.values(g.desired).every((v) => typeof v === 'boolean') &&
          Number.isFinite(g.priority) &&
          Number.isFinite(g.notBefore) &&
          (g.deadline === null || (Number.isFinite(g.deadline) && g.deadline >= g.notBefore)) &&
          ['pending', 'blocked', 'complete', 'expired', 'cancelled'].includes(g.status),
        'Malformed goal',
      );
    for (const m of state.memory)
      assert(
        typeof m.content === 'string' &&
          Number.isFinite(m.confidence) &&
          m.confidence >= 0 &&
          m.confidence <= 1 &&
          Number.isFinite(m.time) &&
          (m.entityId === undefined ||
            (typeof m.entityId === 'string' &&
              m.scope === 'environment' &&
              Number.isFinite(m.position?.x) &&
              Number.isFinite(m.position?.z))),
        'Malformed memory',
      );
    const goalsById = new Map(state.goals.map((g) => [g.id, g]));
    for (const g of state.goals) {
      const branch = g.when == null ? null : goalsById.get(g.when.goal);
      assert(
        g.when == null ||
          (['complete', 'expired'].includes(g.when.outcome) &&
            branch &&
            branch.scope !== 'device' &&
            Number(branch.id.slice(1)) < Number(g.id.slice(1))),
        'Invalid branch condition',
      );
      assert(
        g.habitSample === undefined ||
          (g.habitSample === true &&
            g.scope === 'environment' &&
            g.desired.inspected === true &&
            Object.keys(g.desired).length === 1 &&
            !g.initiative &&
            !g.routineId &&
            !g.requires?.length &&
            !g.when),
        'Invalid habit sample goal',
      );
      assert(
        g.initiative === undefined ||
          g.initiative === null ||
          (g.scope === 'device' &&
            ['explore', 'inspect', 'social', 'recharge'].includes(g.initiative)),
        'Unexpected portable initiative',
      );
      assert(
        g.createdAt === undefined ||
          (Number.isFinite(g.createdAt) && g.createdAt >= 0 && g.createdAt <= state.time),
        'Invalid creation time',
      );
      assert(
        g.requires === undefined ||
          (Array.isArray(g.requires) &&
            new Set(g.requires).size === g.requires.length &&
            g.requires.every((id) => {
              const dep = goalsById.get(id);
              return (
                typeof id === 'string' &&
                Number(id.slice(1)) < Number(g.id.slice(1)) &&
                dep &&
                (dep.scope !== 'device' || (g.scope === 'device' && dep.context === g.context))
              );
            })),
        'Invalid goal dependencies',
      );
    }
    validateSemanticMemory(state.memory);
    const c = new CompanionCore({ id: state.identity.id, name: state.identity.name, actions });
    c.preferences = clone(state.preferences);
    c.goals = clone(state.goals);
    c.memory = clone(state.memory);
    c.time = state.time;
    c.seq = state.seq;
    c.experience = ExperienceMemory.restore(state.experience, state.time);
    c.behavior = BehaviorModel.restore(state.behavior, state.time);
    c.learning = LearningModel.restore(state.learning, state.time);
    c.routines = RoutineScheduler.restore(state.routines, c);
    c.habits = HabitModel.restore(state.habits, state.time);
    c.log('state.restored');
    return c;
  }
  attach(adapter) {
    const manifest = adapter.describe();
    assert(
      typeof manifest.id === 'string' &&
        typeof manifest.environment === 'string' &&
        Array.isArray(manifest.capabilities) &&
        manifest.capabilities.every((x) => typeof x === 'string'),
      'Invalid capability manifest',
    );
    this.session?.adapter.cancel?.('reattach');
    this.session = {
      adapter,
      manifest: clone(manifest),
      facts: {},
      plans: {},
      failures: {},
      last: null,
      active: null,
      cognition: new CognitiveSession(),
      initiativeCooldowns: {},
    };
    for (const m of this.memory) {
      // Unverified environmental observations are not restored as current facts, even in same environment.
      if (m.kind === 'semantic' && m.validity === 'superseded') continue;
      m.validity =
        m.scope === 'portable'
          ? 'valid'
          : (m.scope === 'environment' && m.context === manifest.environment) ||
              (m.scope === 'device' && m.context === manifest.id)
            ? 'needs_observation'
            : 'out_of_context';
    }
    for (const g of this.goals)
      if (!['complete', 'expired', 'cancelled'].includes(g.status)) {
        g.status = 'pending';
        g.reason = null;
      }
    this.log('embodiment.attached', { id: manifest.id, capabilities: manifest.capabilities });
  }
  tick(now = this.time + 1, { autonomy = false } = {}) {
    assert(this.session, 'Attach an adapter first');
    assert(Number.isFinite(now) && now >= this.time, 'Time must be monotonic');
    this.time = now;
    const s = this.session;
    const next = s.adapter.describe();
    assert(
      next.id === s.manifest.id && next.environment === s.manifest.environment,
      'Device/environment changed; reattach required',
    );
    const changed =
      JSON.stringify([...next.capabilities].sort()) !==
      JSON.stringify([...s.manifest.capabilities].sort());
    if (changed) {
      s.failures = {};
      this.log('capabilities.changed', { capabilities: next.capabilities });
    }
    s.manifest = clone(next);
    const obs = s.adapter.observe();
    s.facts = { ...obs.facts };
    s.last = null;
    s.cognition.perceive(now, next, obs);
    this.behavior.advance(now);
    this.routines.advance(this);
    // Only opt-in, host-enabled initiative may create device-scoped goals. User tasks are never removed.
    for (const g of this.goals)
      if (g.initiative && !['complete', 'expired', 'cancelled'].includes(g.status)) {
        if (!autonomy) this.cancelGoal(g.id, 'autonomy_disabled');
        else if (g.initiative === 'social' && !this.behavior.socialAllowed(obs.facts))
          this.cancelGoal(g.id, 'social_context_changed');
      }
    if (autonomy) {
      const initiatives = this.behavior.initiatives(
        now,
        next,
        obs,
        this.goals,
        s.initiativeCooldowns,
      );
      const choice = initiatives.find(
        (i) =>
          plan(
            obs.facts,
            i.desired,
            this.actionCosts({ ...i, initiative: i.kind }, next),
            next.capabilities,
          ).steps !== null,
      );
      if (choice) {
        const id = this.addGoal({
          label: choice.label,
          desired: choice.desired,
          priority: choice.priority,
          payload: choice.payload ?? {},
          deadline: choice.deadline ?? null,
          scope: 'device',
          context: next.id,
          initiative: choice.kind,
        });
        this.behavior.issued(choice.kind, now, s.initiativeCooldowns);
        this.log('behavior.initiative', {
          id,
          kind: choice.kind,
          reason: choice.reason,
          score: choice.score,
        });
      }
    }
    // An asynchronous result may already satisfy the goal (or change the next plan).
    // Settle that dispatched operation exactly once before ordinary goal selection.
    // Only adapters with a non-dispatching terminal-result hook use this path.
    if (s.active && typeof s.adapter.consumeTerminal === 'function') {
      const g = this.goals.find((x) => x.id === s.active.goal),
        action = this.actions.find((x) => x.id === s.active.action);
      if (g && action && !['complete', 'expired', 'cancelled'].includes(g.status)) {
        const reply = s.adapter.consumeTerminal(action, g);
        if (reply) {
          const actual = { ...s.adapter.observe().facts, ...s.adapter.goalFacts(g.id, g) },
            verified = reply.ok === true && matches(actual, action.effects);
          s.active = null;
          s.last = {
            goal: g.id,
            action: action.id,
            plan: s.previous?.plan ?? [action.id],
            ok: verified,
            status: verified ? 'succeeded' : 'failed',
            reason: verified ? null : (reply.reason ?? 'unverified_effect'),
          };
          this.log('action.result', s.last);
          s.previous = s.last;
          if (verified) {
            s.failures[g.id] = (s.failures[g.id] ?? []).filter((f) => f.action !== action.id);
            s.cognition.reflect(now, s.last);
          } else {
            const history = s.failures[g.id] ?? [],
              attempts = (history.find((f) => f.action === action.id)?.attempts ?? 0) + 1,
              retryAt = now + Math.min(16, 4 * 2 ** (attempts - 1));
            s.failures[g.id] = [
              ...history.filter((f) => f.action !== action.id),
              { action: action.id, until: retryAt, attempts },
            ];
            s.cognition.reflect(now, s.last, attempts, retryAt);
          }
          this.behavior.feedback(now, s.last.status);
          if (
            next.capabilities.includes(action.capability) &&
            s.adapter.authorize(action, g) === true &&
            ![
              'adapter_exception',
              'not_allowed',
              'permission_changed',
              'preflight_denied',
            ].includes(reply.reason)
          )
            this.learning.record(next, action, g, now, s.last.status);
          if (matches(actual, g.desired)) {
            g.status = 'complete';
            g.reason = null;
            this.log('goal.complete', { id: g.id, evidence: 'observed' });
            this.habits.observe(g, next, now);
          }
          return clone(s.last);
        }
      }
    }
    // Evaluate every pending goal; a blocked high-priority goal cannot starve feasible lower-priority goals.
    const candidates = this.goals
      .filter((g) => !['complete', 'expired', 'cancelled'].includes(g.status))
      .map((g) => ({ g, rank: rankGoal(g, now, s.active?.goal) }))
      .sort(compareRanks);
    const goalsById = new Map(this.goals.map((g) => [g.id, g]));
    let selected = null;
    const options = [];
    s.plans = {};
    // A tick has one manifest, one logical time and no outcome updates until dispatch.
    // Cache only reliability estimates, never goal-specific costs or authorization.
    const learningEstimates = new Map();
    // Evaluate dependency/branch outcomes before expiry, in creation order.
    // An unchosen branch must never become an expired task and trigger its fallback.
    // A dependent task's absolute deadline is checked once its prerequisites resolve.
    for (const { g } of [...candidates].sort(
      (a, b) => Number(a.g.id.slice(1)) - Number(b.g.id.slice(1)),
    )) {
      const dependency = dependencyState(g, this.goals, goalsById);
      if (dependency === 'branch_not_taken') {
        this.cancelGoal(g.id, dependency);
        continue;
      }
      if (!dependency && g.deadline !== null && now > g.deadline) {
        g.status = 'expired';
        g.reason = 'deadline';
        this.log('goal.expired', { id: g.id });
      }
    }
    for (const { g, rank } of candidates) {
      const report = (status, reason = null, result = null) =>
        options.push({
          id: g.id,
          label: g.label,
          rank,
          status,
          reason,
          plan: result?.steps ?? null,
          cost: result?.cost ?? null,
        });
      if (g.status === 'expired') {
        report('expired', 'deadline');
        continue;
      }
      if (g.status === 'cancelled') {
        report('cancelled', g.reason);
        continue;
      }
      const dependency = dependencyState(g, this.goals, goalsById);
      if (dependency === 'branch_not_taken') {
        this.cancelGoal(g.id, dependency);
        report('cancelled', dependency);
        continue;
      }
      if (dependency) {
        g.status = 'blocked';
        g.reason = dependency;
        report('blocked', dependency);
        continue;
      }
      if (now < g.notBefore) {
        report('scheduled', 'not_before');
        continue;
      }
      if (
        (g.scope === 'environment' && g.context !== next.environment) ||
        (g.scope === 'device' && g.context !== next.id)
      ) {
        g.status = 'blocked';
        g.reason = 'context_mismatch';
        report('blocked', g.reason);
        continue;
      }
      const facts = { ...obs.facts, ...s.adapter.goalFacts(g.id, g) };
      if (matches(facts, g.desired)) {
        g.status = 'complete';
        g.reason = null;
        this.log('goal.complete', { id: g.id, evidence: 'observed' });
        this.habits.observe(g, next, now);
        report('complete');
        continue;
      }
      const blocked = (s.failures[g.id] ?? []).filter((f) => f.until > now).map((f) => f.action);
      const result = plan(
        facts,
        g.desired,
        this.actionCosts(g, next, learningEstimates),
        next.capabilities,
        blocked,
      );
      s.plans[g.id] = result;
      if (!result.steps) {
        if (g.reason !== result.reason)
          this.log('goal.blocked', { id: g.id, reason: result.reason });
        g.status = 'blocked';
        g.reason = result.reason;
        report('blocked', g.reason, result);
        continue;
      }
      g.status = 'pending';
      g.reason = null;
      report('feasible', null, result);
      if (!selected) selected = { g, result, facts, rank };
    }
    s.cognition.select(now, options, selected);
    if (!selected) {
      if (s.active) {
        s.adapter.cancel?.('no_feasible_goal');
        s.active = null;
      }
      return null;
    }
    const { g, result, facts } = selected;
    const action = this.actions.find((a) => a.id === result.steps[0]);
    if (!action) return null;
    if (s.active && (s.active.goal !== g.id || s.active.action !== action.id)) {
      s.adapter.cancel?.('replanned');
      s.active = null;
    }
    // Revalidate capability + permission + fresh preconditions immediately before dispatch.
    const latest = s.adapter.describe();
    const fresh = { ...s.adapter.observe().facts, ...s.adapter.goalFacts(g.id, g) };
    const permitted =
      latest.id === next.id &&
      latest.environment === next.environment &&
      latest.capabilities.includes(action.capability) &&
      matches(fresh, action.pre) &&
      (!g.initiative || g.initiative !== 'social' || this.behavior.socialAllowed(fresh)) &&
      s.adapter.authorize(action, g) === true;
    let reply;
    if (!permitted) {
      s.adapter.cancel?.('preflight_denied');
      reply = { ok: false, reason: 'preflight_denied' };
    } else {
      try {
        reply = s.adapter.execute(action, g);
      } catch (e) {
        s.adapter.cancel?.('adapter_exception');
        reply = { ok: false, reason: 'adapter_exception' };
      }
    }
    const actual = { ...s.adapter.observe().facts, ...s.adapter.goalFacts(g.id, g) };
    s.facts = { ...s.adapter.observe().facts };
    const pending = reply?.status === 'running' && permitted;
    const verified = !pending && reply?.ok === true && matches(actual, action.effects);
    s.active = pending ? { goal: g.id, action: action.id } : null;
    const previous = s.previous;
    s.last = {
      goal: g.id,
      action: action.id,
      plan: result.steps,
      ok: verified,
      status: pending ? 'running' : verified ? 'succeeded' : 'failed',
      reason: pending ? null : verified ? null : (reply?.reason ?? 'unverified_effect'),
    };
    if (
      !pending ||
      previous?.goal !== g.id ||
      previous?.action !== action.id ||
      previous?.status !== 'running'
    )
      this.log('action.result', s.last);
    s.previous = s.last;
    if (!verified && !pending) {
      const history = s.failures[g.id] ?? [];
      const attempts = (history.find((f) => f.action === action.id)?.attempts ?? 0) + 1;
      const retryAt = now + Math.min(16, 4 * 2 ** (attempts - 1));
      s.failures[g.id] = [
        ...history.filter((f) => f.action !== action.id),
        { action: action.id, until: retryAt, attempts },
      ];
      s.cognition.reflect(now, s.last, attempts, retryAt);
    }
    if (!pending) {
      this.behavior.feedback(now, s.last.status);
      // Only actually dispatched, terminal outcomes; denial, cancellation and running polls are not training data.
      if (
        permitted &&
        !['adapter_exception', 'not_allowed', 'permission_changed', 'preflight_denied'].includes(
          reply?.reason,
        )
      )
        this.learning.record(next, action, g, now, s.last.status);
    }
    if (verified) {
      s.failures[g.id] = (s.failures[g.id] ?? []).filter((f) => f.action !== action.id);
      s.cognition.reflect(now, s.last);
    }
    if (!pending && matches(actual, g.desired)) {
      g.status = 'complete';
      g.reason = null;
      this.log('goal.complete', { id: g.id, evidence: 'observed' });
      this.habits.observe(g, next, now);
    }
    return clone(s.last);
  }
}
