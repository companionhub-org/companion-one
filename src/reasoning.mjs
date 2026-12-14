// Device-neutral reasoning over explicit user assertions, not live actuator facts.
import { plan } from './core.mjs';
import { dependencyState } from './cognition.mjs';
const R_FACT = 'logic fact ',
  R_RULE = 'logic rule ',
  R_MAX = 128,
  R_ROUNDS = 32;
const rAssert = (ok, msg) => {
  if (!ok) throw Error(msg);
};
const rNorm = (s) => String(s).normalize('NFKC').trim().toLowerCase();
const rAtom = (s) => {
  const a = rNorm(s);
  rAssert(
    /^[\p{L}\p{N}][\p{L}\p{N}_-]{0,47}$/u.test(a),
    'Use a single 1–48 character logic identifier.',
  );
  return a;
};
const rLiteral = (s) => {
  const t = rNorm(s);
  return t.startsWith('!') ? '!' + rAtom(t.slice(1)) : rAtom(t);
};
const rBase = (s) => (s.startsWith('!') ? s.slice(1) : s);
const rOpp = (s) => (s.startsWith('!') ? s.slice(1) : '!' + s);
export function parseRule(text) {
  const parts = String(text).split('->');
  rAssert(parts.length === 2, 'Rule format: a & !b -> c');
  const premises = parts[0].split('&').map(rLiteral),
    conclusion = rLiteral(parts[1]);
  rAssert(
    premises.length <= 8 && new Set(premises).size === premises.length,
    'Use 1–8 distinct premises',
  );
  rAssert(!premises.some((p) => premises.includes(rOpp(p))), 'Contradictory rule premises');
  return { premises, conclusion };
}
export function rememberLogicFact(core, atom, value) {
  const key = R_FACT + rAtom(atom);
  rAssert(value === true || value === false, 'Expected true or false');
  return core.rememberFact(key, String(value));
}
export function rememberLogicRule(core, name, text) {
  const key = R_RULE + rAtom(name),
    r = parseRule(text);
  return core.rememberFact(key, `${r.premises.join(' & ')} -> ${r.conclusion}`);
}
function rKnowledge(memory) {
  const facts = [],
    rules = [];
  let invalid = 0;
  for (const m of memory) {
    if (
      m.kind !== 'semantic' ||
      m.validity !== 'valid' ||
      m.scope !== 'portable' ||
      m.source !== 'user_assertion'
    )
      continue;
    try {
      if (m.key.startsWith(R_FACT)) {
        const atom = rAtom(m.key.slice(R_FACT.length));
        rAssert(['true', 'false'].includes(m.value), 'Invalid logic value');
        facts.push({ literal: m.value === 'true' ? atom : '!' + atom, id: m.id });
      } else if (m.key.startsWith(R_RULE)) {
        rAtom(m.key.slice(R_RULE.length));
        rules.push({ ...parseRule(m.value), id: m.id, name: m.key.slice(R_RULE.length) });
      }
    } catch {
      invalid++;
    }
  }
  return { facts, rules, invalid };
}
function rClosure(facts, rules, excluded = new Set()) {
  const known = new Map();
  for (const f of facts)
    if (!excluded.has(rBase(f.literal))) known.set(f.literal, { kind: 'assertion', id: f.id });
  for (let round = 0; round < R_ROUNDS; round++) {
    const additions = new Map();
    for (const r of rules) {
      if (
        excluded.has(rBase(r.conclusion)) ||
        r.premises.some((p) => excluded.has(rBase(p))) ||
        known.has(r.conclusion) ||
        additions.has(r.conclusion)
      )
        continue;
      if (r.premises.every((p) => known.has(p)))
        additions.set(r.conclusion, { kind: 'rule', id: r.id, name: r.name, premises: r.premises });
    }
    if (!additions.size) return { known, limited: false };
    for (const [k, v] of additions) known.set(k, v);
  }
  return { known, limited: true };
}
export function inferKnowledge(memory, query) {
  const atom = rAtom(query),
    { facts, rules, invalid } = rKnowledge(memory);
  if (invalid || facts.length > R_MAX || rules.length > R_MAX)
    return {
      atom,
      status: 'unknown',
      reason: invalid ? 'invalid_knowledge' : 'knowledge_limit',
      proof: [],
    };
  const first = rClosure(facts, rules);
  if (first.limited) return { atom, status: 'unknown', reason: 'inference_limit', proof: [] };
  const conflicts = new Set(
    [...first.known.keys()].filter((k) => first.known.has(rOpp(k))).map(rBase),
  );
  if (conflicts.has(atom))
    return {
      atom,
      status: 'conflict',
      reason: 'opposing_conclusions',
      proof: [],
      conflicts: [...conflicts],
    };
  // Recompute after excluding every contradictory atom: no downstream inference from a conflict.
  const clean = rClosure(facts, rules, conflicts);
  if (clean.limited) return { atom, status: 'unknown', reason: 'inference_limit', proof: [] };
  const literal = clean.known.has(atom) ? atom : clean.known.has('!' + atom) ? '!' + atom : null;
  if (!literal)
    return {
      atom,
      status: 'unknown',
      reason: 'insufficient_consistent_evidence',
      proof: [],
      conflicts: [...conflicts],
    };
  const proof = [],
    visited = new Set();
  function visit(l) {
    if (visited.has(l)) return;
    visited.add(l);
    const entry = clean.known.get(l);
    for (const p of entry.premises ?? []) visit(p);
    proof.push({ literal: l, ...entry });
  }
  visit(literal);
  return {
    atom,
    status: literal === atom ? 'true' : 'false',
    reason: 'explicit_knowledge',
    proof,
    conflicts: [...conflicts],
  };
}
// Declarative task methods. Only trusted host templates; arbitrary text never becomes code.
const R_METHODS = Object.freeze({
  room_check: { children: ['inspect_room', 'find_plant', 'find_dock', 'report_check'] },
  room_prepare: { children: ['room_check', 'tidy_cube', 'report_prepared'] },
  tidy_cube: { children: ['find_cube', 'place_cube'] },
});
const rLeaf = (name, environment) => {
  const scoped = { scope: 'environment', context: environment };
  switch (name) {
    case 'inspect_room':
      return { label: 'Inspect room', desired: { inspected: true }, ...scoped };
    case 'find_plant':
    case 'find_dock':
    case 'find_cube':
      return {
        label: `Locate ${name.slice(5)}`,
        desired: { targetObserved: true },
        payload: { target: name.slice(5) },
        ...scoped,
      };
    case 'place_cube':
      return {
        label: 'Move cube to mat',
        desired: { objectPlaced: true },
        payload: { target: 'cube', destination: 'mat' },
        ...scoped,
      };
    case 'report_check':
      return {
        label: 'Report room check',
        desired: { delivered: true },
        payload: { text: 'Room inspection, plant and charging station observations completed.' },
      };
    case 'report_prepared':
      return {
        label: 'Report room preparation',
        desired: { delivered: true },
        payload: { text: 'Room check and cube placement completed.' },
      };
    default:
      throw Error('Unknown task method');
  }
};
export function decomposeTask(name, environment) {
  rAssert(typeof environment === 'string' && environment.length > 0, 'Environment required');
  const leaves = [];
  function expand(n, depth, stack) {
    rAssert(depth <= 5 && !stack.includes(n), 'Invalid task hierarchy');
    if (Object.hasOwn(R_METHODS, n))
      return {
        name: n,
        children: R_METHODS[n].children.map((k) => expand(k, depth + 1, [...stack, n])),
      };
    rAssert(leaves.length < 8, 'Task leaf limit');
    const spec = { ...rLeaf(n, environment), priority: 75 };
    leaves.push(spec);
    return { name: n, leaf: leaves.length - 1 };
  }
  rAssert(Object.hasOwn(R_METHODS, name), 'Unknown compound task');
  return { tree: expand(name, 0, []), leaves };
}
export function scheduleCompound(core, name, environment) {
  const { tree, leaves } = decomposeTask(name, environment);
  const ids = core.addGoalBatch(
    leaves.map((spec, i) => ({ ...spec, requires: i ? [`g${core.seq + i}`] : [] })),
  );
  core.preferences.dialogue = {
    ...core.preferences.dialogue,
    lastGoals: ids,
    lastCompound: { name, tree, ids },
  };
  return { tree, ids };
}
export function compoundProgress(core) {
  const w = core.preferences.dialogue?.lastCompound;
  if (
    !w ||
    !Array.isArray(w.ids) ||
    w.ids.length < 1 ||
    w.ids.length > 8 ||
    !w.ids.every((id) => typeof id === 'string' && /^g\d+$/.test(id))
  )
    return null;
  const rows = w.ids.map((id) => {
    const g = core.goals.find((x) => x.id === id);
    return {
      id,
      label: g?.label ?? 'Missing',
      status: g?.status ?? 'missing',
      reason: g?.reason ?? null,
    };
  });
  const status = rows.every((x) => x.status === 'complete')
    ? 'complete'
    : rows.some(
          (x) =>
            ['cancelled', 'expired', 'missing'].includes(x.status) ||
            x.reason === 'dependency_failed',
        )
      ? 'interrupted'
      : 'pending';
  return { name: w.name, status, rows };
}
// Counterfactuals use a copy of last observed facts. Predicted effects never certify execution.
export function previewGoal(core, id, { without = null } = {}) {
  const g = core.goals.find((x) => x.id === id),
    s = core.session;
  rAssert(g && s, 'Unknown goal or no attached device');
  if (['complete', 'expired', 'cancelled'].includes(g.status))
    return { id, status: g.status, alternatives: [] };
  const m = s.adapter.describe();
  if (m.id !== s.manifest.id || m.environment !== s.manifest.environment)
    return { id, status: 'context_changed', alternatives: [] };
  const dependency = dependencyState(g, core.goals);
  if (dependency) return { id, status: dependency, alternatives: [] };
  if (
    (g.scope === 'environment' && g.context !== m.environment) ||
    (g.scope === 'device' && g.context !== m.id)
  )
    return { id, status: 'context_mismatch', alternatives: [] };
  if (core.time < g.notBefore) return { id, status: 'not_before', alternatives: [] };
  if (g.deadline !== null && core.time > g.deadline)
    return { id, status: 'deadline', alternatives: [] };
  if (!s.cognition.working) return { id, status: 'no_observation', alternatives: [] };
  const facts = { ...s.facts, ...s.adapter.goalFacts(g.id, g) },
    caps = m.capabilities.filter((c) => c !== without),
    actions = core.actionCosts(g, m);
  const blocked = (s.failures[g.id] ?? []).filter((f) => f.until > core.time).map((f) => f.action);
  const base = plan(facts, g.desired, actions, caps, blocked),
    alternatives = [],
    seen = new Set([JSON.stringify(base.steps)]);
  for (const excluded of [...new Set(base.steps ?? [])].slice(0, 8)) {
    const candidate = plan(facts, g.desired, actions, caps, [...blocked, excluded]);
    const key = JSON.stringify(candidate.steps);
    if (candidate.steps !== null && !seen.has(key)) {
      seen.add(key);
      alternatives.push({ ...candidate, excluded });
    }
  }
  alternatives.sort((a, b) => a.cost - b.cost);
  return {
    id,
    status: base.steps === null ? base.reason : 'predicted',
    without,
    base,
    alternatives,
    observedAt: s.cognition.working.time,
  };
}
