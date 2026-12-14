// Model output is untrusted data, never JavaScript, raw device actions or direct memory mutations.
const LP_TARGETS = Object.freeze([
  'desk',
  'shelf',
  'plant',
  'crate',
  'dock',
  'user',
  'cube',
  'mat',
]);
const lpAssert = (ok, msg) => {
  if (!ok) throw Error(msg);
};
const lpObject = (o) =>
  o !== null &&
  typeof o === 'object' &&
  !Array.isArray(o) &&
  Object.getPrototypeOf(o) === Object.prototype;
const lpKeys = (o, keys) =>
  lpObject(o) && Object.keys(o).length === keys.length && keys.every((k) => Object.hasOwn(o, k));
const lpText = (s, max = 300) =>
  typeof s === 'string' &&
  s.trim().length > 0 &&
  s.length <= max &&
  !/[\u0000-\u001f\u007f]/u.test(s);
const lpCaps = (a) =>
  a
    .describe()
    .capabilities.filter((capability) => a.authorize({ capability }))
    .sort();
export function languageContext(runtime, input) {
  const text = String(input).trim();
  lpAssert(lpText(text), 'Enter 1–300 characters.');
  const last = runtime.core.preferences.dialogue?.lastTarget;
  return {
    input: text,
    lastTarget: LP_TARGETS.includes(last) ? last : null,
    capabilities: lpCaps(runtime.adapter),
  };
}
export function validateLanguageRequest(x) {
  const contextual = lpKeys(x, ['input', 'lastTarget', 'capabilities', 'history']);
  lpAssert(
    (contextual || lpKeys(x, ['input', 'lastTarget', 'capabilities'])) &&
      lpText(x.input) &&
      (x.lastTarget === null || LP_TARGETS.includes(x.lastTarget)) &&
      Array.isArray(x.capabilities) &&
      x.capabilities.length <= 64 &&
      x.capabilities.every((s) => typeof s === 'string' && /^[a-zA-Z][a-zA-Z0-9.]{0,79}$/.test(s)),
    'Invalid language request',
  );
  if (contextual) {
    lpAssert(
      Array.isArray(x.history) &&
        x.history.length <= 8 &&
        x.history.length % 2 === 0 &&
        x.history.every(
          (m, i) =>
            lpKeys(m, ['role', 'text']) &&
            m.role === (i % 2 ? 'assistant' : 'user') &&
            lpText(m.text, i % 2 ? 1200 : 300),
        ),
      'Invalid conversation history',
    );
  }
  return structuredClone(x);
}
export function validateLanguageProposal(p) {
  lpAssert(lpObject(p), 'Model must return a JSON object.');
  if (p.kind === 'reply' || p.kind === 'clarify') {
    lpAssert(lpKeys(p, ['kind', 'text']) && lpText(p.text, 1200), 'Invalid model reply');
    return { kind: p.kind, text: p.text.trim() };
  }
  if (p.kind === 'recall') {
    lpAssert(lpKeys(p, ['kind', 'query']) && lpText(p.query, 120), 'Invalid recall request');
    return { kind: 'recall', query: p.query.trim() };
  }
  if (p.kind === 'workflow') {
    lpAssert(
      lpKeys(p, ['kind', 'nodes']) &&
        Array.isArray(p.nodes) &&
        p.nodes.length >= 1 &&
        p.nodes.length <= 8,
      'Invalid workflow: expected 1–8 nodes.',
    );
    const nodes = p.nodes.map((n) => {
      lpAssert(
        lpObject(n) &&
          ['id', 'step', 'after'].every((k) => Object.hasOwn(n, k)) &&
          Object.keys(n).every((k) => ['id', 'step', 'after', 'when', 'timeout'].includes(k)),
        'Invalid workflow node',
      );
      const idOK = (id) => typeof id === 'string' && /^[a-z][a-z0-9_-]{0,23}$/.test(id);
      lpAssert(
        idOK(n.id) &&
          Array.isArray(n.after) &&
          n.after.length <= 7 &&
          n.after.every(idOK) &&
          new Set(n.after).size === n.after.length,
        'Invalid node ID or prerequisites',
      );
      const step = lpStep(n.step);
      if (Object.hasOwn(n, 'when'))
        lpAssert(
          lpKeys(n.when, ['node', 'outcome']) &&
            idOK(n.when.node) &&
            ['complete', 'expired'].includes(n.when.outcome),
          'Invalid outcome guard',
        );
      if (Object.hasOwn(n, 'timeout'))
        lpAssert(
          Number.isSafeInteger(n.timeout) &&
            n.timeout >= 1 &&
            n.timeout <= 86400 &&
            (step.type !== 'remind' || step.delay <= n.timeout),
          'Invalid workflow timeout',
        );
      return structuredClone({ ...n, step });
    });
    const ids = new Set(nodes.map((n) => n.id));
    lpAssert(ids.size === nodes.length, 'Duplicate node ID');
    for (const n of nodes)
      lpAssert(
        [...n.after, ...(n.when ? [n.when.node] : [])].every((id) => ids.has(id) && id !== n.id),
        'Unknown or self-referencing dependency',
      );
    const sorted = [],
      ready = new Set();
    while (sorted.length < nodes.length) {
      const n = nodes.find(
        (x) =>
          !ready.has(x.id) &&
          x.after.every((id) => ready.has(id)) &&
          (!x.when || ready.has(x.when.node)),
      );
      lpAssert(n, 'Cyclic workflow');
      sorted.push(n);
      ready.add(n.id);
    }
    // Propagate conjunctive completion requirements; no node may require both
    // completion and expiration of the same predecessor. No OR-joins in this contract.
    const conditions = new Map();
    for (const n of sorted) {
      const needed = new Map();
      const demand = (id, outcome) => {
        lpAssert(!needed.has(id) || needed.get(id) === outcome, 'Contradictory workflow outcomes');
        needed.set(id, outcome);
      };
      for (const id of n.after) {
        demand(id, 'complete');
        for (const [dep, v] of conditions.get(id)) demand(dep, v);
      }
      if (n.when) {
        demand(n.when.node, n.when.outcome);
        const parent = nodes.find((x) => x.id === n.when.node);
        if (n.when.outcome === 'complete')
          for (const [dep, v] of conditions.get(parent.id)) demand(dep, v);
        else
          lpAssert(parent.timeout !== undefined, 'Expiration branch requires an explicit timeout');
      }
      conditions.set(n.id, needed);
    }
    return { kind: 'workflow', nodes: sorted };
  }
  lpAssert(
    lpKeys(p, ['kind', 'steps']) &&
      p.kind === 'plan' &&
      Array.isArray(p.steps) &&
      p.steps.length >= 1 &&
      p.steps.length <= 8,
    'Invalid plan: expected 1–8 typed steps.',
  );
  return { kind: 'plan', steps: p.steps.map(lpStep) };
}
function lpStep(s) {
  lpAssert(lpObject(s), 'Invalid step');
  switch (s.type) {
    case 'find':
      lpAssert(
        lpKeys(s, ['type', 'target']) && LP_TARGETS.includes(s.target),
        'Unknown search target',
      );
      break;
    case 'say':
      lpAssert(lpKeys(s, ['type', 'text']) && lpText(s.text), 'Invalid message');
      break;
    case 'remind':
      lpAssert(
        lpKeys(s, ['type', 'text', 'delay']) &&
          lpText(s.text) &&
          Number.isSafeInteger(s.delay) &&
          s.delay >= 0 &&
          s.delay <= 86400,
        'Invalid reminder',
      );
      break;
    case 'move_cube':
    case 'inspect':
      lpAssert(lpKeys(s, ['type']), 'Unexpected step fields');
      break;
    default:
      throw Error('Unsupported step type');
  }
  return structuredClone(s);
}
const lpDescribeStep = (s) =>
  s.type === 'find'
    ? `Find ${s.target}`
    : s.type === 'say'
      ? `Say: ${s.text}`
      : s.type === 'remind'
        ? `Remind after ${s.delay} simulation seconds: ${s.text}`
        : s.type === 'move_cube'
          ? 'Move cube to mat'
          : 'Inspect surroundings';
export function describeLanguagePlan(p) {
  const v = validateLanguageProposal(p);
  lpAssert(['plan', 'workflow'].includes(v.kind), 'Not a plan');
  if (v.kind === 'plan') return v.steps.map((s, i) => `${i + 1}. ${lpDescribeStep(s)}`).join('\n');
  return v.nodes
    .map(
      (n) =>
        `${n.id}: ${lpDescribeStep(n.step)}${n.after.length ? ' | after ALL: ' + n.after.join(', ') : ''}${n.when ? ' | only if ' + n.when.node + ' ' + n.when.outcome : ''}${n.timeout !== undefined ? ' | deadline ' + n.timeout + 's after confirmation (simulation time; checked when eligible)' : ''}`,
    )
    .join('\n');
}
// Confirmed goals go through the existing planner, capability checks and verified feedback.
function lpSpecs(proposal, environment, time) {
  return proposal.steps.map((s) => {
    switch (s.type) {
      case 'find':
        return {
          label: `Locate ${s.target}`,
          desired: { targetObserved: true },
          payload: { target: s.target },
        };
      case 'say':
        return {
          label: `Report: ${s.text}`,
          desired: { delivered: true },
          payload: { text: s.text },
        };
      case 'remind':
        return {
          label: `Reminder: ${s.text}`,
          desired: { delivered: true },
          payload: { text: s.text },
          notBefore: time + s.delay,
        };
      case 'move_cube':
        return {
          label: 'Move cube to mat',
          desired: { objectPlaced: true },
          scope: 'environment',
          context: environment,
          payload: { target: 'cube', destination: 'mat' },
        };
      case 'inspect':
        return {
          label: 'Inspect surroundings',
          desired: { inspected: true },
          scope: 'environment',
          context: environment,
        };
    }
  });
}
export class LanguageSession {
  constructor(getRuntime, provider, { now = () => Date.now(), ttl = 120000 } = {}) {
    this.getRuntime = getRuntime;
    this.provider = provider;
    this.now = now;
    this.ttl = ttl;
    this.generation = 0;
    this.pending = null;
  }
  discard() {
    this.generation++;
    this.pending = null;
  }
  binding() {
    const runtime = this.getRuntime();
    return {
      runtime,
      core: runtime.core,
      adapter: runtime.adapter,
      caps: JSON.stringify(lpCaps(runtime.adapter)),
      target: runtime.core.preferences.dialogue?.lastTarget ?? null,
    };
  }
  current(b) {
    const n = this.binding();
    return (
      n.runtime === b.runtime &&
      n.core === b.core &&
      n.adapter === b.adapter &&
      n.caps === b.caps &&
      n.target === b.target
    );
  }
  async interpret(input, { history } = {}) {
    this.discard();
    const generation = this.generation,
      b = this.binding();
    const request = languageContext(b.runtime, input);
    if (history !== undefined) request.history = history;
    validateLanguageRequest(request);
    const proposal = validateLanguageProposal(await this.provider(request));
    lpAssert(
      generation === this.generation && this.current(b),
      'Interpretation expired: companion context changed.',
    );
    if (['plan', 'workflow'].includes(proposal.kind)) {
      this.pending = { b, proposal, expires: this.now() + this.ttl };
      return { kind: 'plan', preview: describeLanguagePlan(proposal) };
    }
    if (proposal.kind === 'recall') {
      const hits = b.core.recall(proposal.query).slice(0, 5);
      return {
        kind: 'recall',
        text: hits.length
          ? hits.map((m) => `${m.content} [${m.validity}]`).join(' | ')
          : 'No matching local memory.',
      };
    }
    return proposal;
  }
  confirm() {
    const p = this.pending;
    this.discard();
    lpAssert(
      p && this.now() <= p.expires && this.current(p.b),
      'No current proposal. Interpret again.',
    );
    const c = p.b.core,
      a = p.b.adapter;
    // Construct and validate all steps before adding any goal. No model-controlled priority/scope/facts.
    const proposal = validateLanguageProposal(p.proposal);
    const nodes =
      proposal.kind === 'workflow'
        ? proposal.nodes
        : proposal.steps.map((step, i) => ({ id: `n${i}`, step, after: i ? [`n${i - 1}`] : [] }));
    const environment = a.describe().environment,
      idsByName = new Map(nodes.map((n, i) => [n.id, `g${c.seq + i + 1}`]));
    const specs = nodes.map((n) => ({
      ...lpSpecs({ steps: [n.step] }, environment, c.time)[0],
      priority: 75,
      requires: n.after.map((id) => idsByName.get(id)),
      when: n.when ? { goal: idsByName.get(n.when.node), outcome: n.when.outcome } : null,
      deadline: n.timeout === undefined ? null : c.time + n.timeout,
    }));
    const ids = c.addGoalBatch(specs);
    let lastTarget = c.preferences.dialogue?.lastTarget ?? null;
    for (const { step: s } of nodes) {
      if (s.type === 'find') lastTarget = s.target;
      if (s.type === 'move_cube') lastTarget = 'cube';
    }
    c.preferences.dialogue = { lastTarget, lastGoals: ids };
    return ids;
  }
}
