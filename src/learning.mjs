// Bounded contextual reliability learning; never grants capabilities or changes action effects.
const LEARN_MAX = 128,
  LEARN_WEIGHT = 64,
  LEARN_HALF = 300,
  LEARN_MIN = 3;
// Explicit opt-in: only information gathering and ordinary message delivery.
// Identical action contracts do not imply identical physical dynamics.
const SHARED_SKILLS = new Set([
  'communication.speech',
  'communication.notification',
  'perception.scanTarget',
  'perception.inspect',
]);
const SHARED_WEIGHT = 8,
  SHARED_PRIOR = 6,
  SHARED_MIN = 6,
  SHARED_PROBE = 8;
const learnCopy = (x) => JSON.parse(JSON.stringify(x));
const learnText = (x, n = 300) => typeof x === 'string' && x.length > 0 && x.length <= n;
const learnAssert = (ok, msg) => {
  if (!ok) throw Error(msg);
};
const learnSorted = (o) => Object.entries(o).sort(([a], [b]) => a.localeCompare(b));
const learnSignature = (a) =>
  JSON.stringify([a.id, a.capability, a.cost, learnSorted(a.pre), learnSorted(a.effects)]);
const learnKey = (m, a) => JSON.stringify([m.id, m.environment, learnSignature(a)]);
const learnEligible = (a, g) => g.priority < 95 && a.capability !== 'energy.dock';
const learnWeights = (r, now) => {
  const d = 2 ** (-Math.max(0, now - r.at) / LEARN_HALF);
  return { success: r.success * d, failure: r.failure * d };
};
export class LearningModel {
  constructor() {
    this.enabled = true;
    this.transfer = false;
    this.crossBody = false;
    this.records = [];
  }
  setEnabled(value) {
    learnAssert(typeof value === 'boolean', 'Learning setting must be boolean');
    this.enabled = value;
  }
  setTransfer(value) {
    learnAssert(typeof value === 'boolean', 'Transfer setting must be boolean');
    this.transfer = value;
  }
  setCrossBody(value) {
    learnAssert(typeof value === 'boolean', 'Cross-body learning setting must be boolean');
    this.crossBody = value;
  }
  clear() {
    this.records = [];
  }
  record(manifest, action, goal, now, status) {
    if (
      !this.enabled ||
      !learnEligible(action, goal) ||
      !['succeeded', 'failed'].includes(status) ||
      !manifest.capabilities.includes(action.capability)
    )
      return;
    const signature = learnSignature(action),
      key = learnKey(manifest, action);
    if (
      ![manifest.id, manifest.environment, action.id, action.capability].every((x) =>
        learnText(x),
      ) ||
      !learnText(signature, 4096)
    )
      return;
    let r = this.records.find((x) => x.key === key);
    if (!r) {
      r = {
        key,
        device: manifest.id,
        environment: manifest.environment,
        action: action.id,
        capability: action.capability,
        signature,
        success: 0,
        failure: 0,
        at: now,
      };
      this.records.push(r);
    }
    const w = learnWeights(r, now);
    w[status === 'succeeded' ? 'success' : 'failure']++;
    const scale = Math.max(
      1,
      (w.success + w.failure) /
        (this.crossBody && SHARED_SKILLS.has(action.capability) ? SHARED_WEIGHT : LEARN_WEIGHT),
    );
    r.success = w.success / scale;
    r.failure = w.failure / scale;
    r.at = now;
    if (this.records.length > LEARN_MAX) {
      this.records.sort((a, b) => a.at - b.at || a.key.localeCompare(b.key));
      this.records.shift();
    }
  }
  estimate(manifest, action, now) {
    const r = this.records.find((x) => x.key === learnKey(manifest, action));
    const w = r ? learnWeights(r, now) : { success: 0, failure: 0 };
    const evidence = w.success + w.failure;
    // Prior: two successful pseudo-observations. No penalty before minimum evidence.
    let failureRisk = w.failure / (evidence + 2),
      multiplier = evidence >= LEARN_MIN ? Math.min(4, 1 + 5 * failureRisk) : 1,
      source = r ? 'local' : 'none',
      transferEvidence = 0;
    // Only a weak prior for notification transport on the same device; not physical skills or other bodies.
    if (
      this.enabled &&
      this.transfer &&
      evidence < 1 &&
      action.capability === 'communication.notification'
    ) {
      const others = this.records.filter(
        (x) =>
          x.device === manifest.id &&
          x.environment !== manifest.environment &&
          x.signature === learnSignature(action),
      );
      const sum = others.reduce(
        (a, x) => {
          const v = learnWeights(x, now);
          return { success: a.success + v.success, failure: a.failure + v.failure };
        },
        { success: 0, failure: 0 },
      );
      transferEvidence = sum.success + sum.failure;
      if (transferEvidence >= 6) {
        failureRisk = sum.failure / (transferEvidence + 2);
        multiplier = Math.min(1.75, 1 + failureRisk);
        source = 'transfer';
      }
    }
    let probe = false,
      priorWeight = 0;
    if (this.enabled && this.crossBody && SHARED_SKILLS.has(action.capability)) {
      // Transfer only exact action contracts from other bodies. Treat the prior as
      // weak, bounded evidence, not as an observed fact about the destination.
      const signature = learnSignature(action);
      const foreign = this.records.filter(
        (x) => x.device !== manifest.id && x.signature === signature,
      );
      const aggregate = foreign.reduce(
        (a, x) => {
          const v = learnWeights(x, now);
          return {
            success: a.success + v.success,
            failure: a.failure + v.failure,
            at: Math.max(a.at, x.at),
          };
        },
        { success: 0, failure: 0, at: 0 },
      );
      const foreignEvidence = aggregate.success + aggregate.failure;
      const localWeight = Math.min(evidence, SHARED_WEIGHT),
        localFailure = evidence ? (w.failure * localWeight) / evidence : 0;
      if (foreignEvidence >= SHARED_MIN) priorWeight = SHARED_PRIOR * Math.max(0, 1 - evidence / 2);
      if (priorWeight > 0 || evidence >= 2) {
        transferEvidence = foreignEvidence;
        failureRisk =
          (localFailure + (priorWeight ? (priorWeight * aggregate.failure) / foreignEvidence : 0)) /
          (localWeight + priorWeight + 2);
        multiplier = Math.min(5, 1 + 6 * failureRisk);
        source = priorWeight > 0 ? 'cross-body' : 'local';
        // Reconsider a previously avoided action after a bounded logical interval.
        // This never dispatches by itself, grants permission, or repeats a goal.
        const anchor = r?.at ?? aggregate.at;
        if (multiplier > 1 && now - anchor >= SHARED_PROBE) {
          multiplier = 1;
          probe = true;
        }
      }
    }
    return {
      action: action.id,
      capability: action.capability,
      evidence,
      failureRisk,
      multiplier,
      known: !!r || source === 'transfer' || source === 'cross-body',
      source,
      transferEvidence,
      ...(this.crossBody ? { probe, priorWeight } : {}),
    };
  }
  costs(actions, baseActions, goal, manifest, now, channel = 'auto', estimates = null) {
    if (!this.enabled || goal.priority >= 95) return actions;
    return actions.map((a) => {
      if (
        !learnEligible(a, goal) ||
        !manifest.capabilities.includes(a.capability) ||
        (channel !== 'auto' && a.capability.startsWith('communication.'))
      )
        return a;
      const base = baseActions.find((b) => b.id === a.id);
      if (!base) return a;
      let estimate = estimates?.get(base);
      if (!estimate) {
        estimate = this.estimate(manifest, base, now);
        estimates?.set(base, estimate);
      }
      return { ...a, cost: a.cost * estimate.multiplier };
    });
  }
  report(manifest, actions, now) {
    return actions
      .filter((a) => manifest.capabilities.includes(a.capability))
      .map((a) => ({
        ...this.estimate(manifest, a, now),
        applied: this.enabled && a.capability !== 'energy.dock',
      }));
  }
  snapshot() {
    return learnCopy({
      schema: 1,
      enabled: this.enabled,
      transfer: this.transfer,
      ...(this.crossBody ? { crossBody: true } : {}),
      records: this.records,
    });
  }
  static restore(state, now) {
    const m = new LearningModel();
    if (state === undefined) return m;
    learnAssert(
      state &&
        state.schema === 1 &&
        typeof state.enabled === 'boolean' &&
        Array.isArray(state.records) &&
        state.records.length <= LEARN_MAX,
      'Invalid learning snapshot',
    );
    m.enabled = state.enabled;
    learnAssert(
      state.transfer === undefined || typeof state.transfer === 'boolean',
      'Invalid transfer setting',
    );
    m.transfer = state.transfer ?? false;
    learnAssert(
      state.crossBody === undefined || typeof state.crossBody === 'boolean',
      'Invalid cross-body learning setting',
    );
    m.crossBody = state.crossBody ?? false;
    const seen = new Set();
    for (const r of state.records) {
      learnAssert(
        r &&
          [r.device, r.environment, r.action, r.capability].every((x) => learnText(x)) &&
          learnText(r.signature, 4096) &&
          Number.isFinite(r.at) &&
          r.at >= 0 &&
          r.at <= now &&
          [r.success, r.failure].every((v) => Number.isFinite(v) && v >= 0) &&
          r.success + r.failure > 0 &&
          r.success + r.failure <= LEARN_WEIGHT + 1e-8,
        'Invalid learning evidence',
      );
      let sig;
      try {
        sig = JSON.parse(r.signature);
      } catch {
        throw Error('Invalid learning signature');
      }
      learnAssert(
        Array.isArray(sig) &&
          sig.length === 5 &&
          sig[0] === r.action &&
          sig[1] === r.capability &&
          Number.isFinite(sig[2]) &&
          sig[2] > 0 &&
          Array.isArray(sig[3]) &&
          Array.isArray(sig[4]),
        'Invalid learning signature',
      );
      const key = JSON.stringify([r.device, r.environment, r.signature]);
      learnAssert(r.key === key && !seen.has(key), 'Invalid or duplicate learning context');
      seen.add(key);
      m.records.push({
        key,
        device: r.device,
        environment: r.environment,
        action: r.action,
        capability: r.capability,
        signature: r.signature,
        success: r.success,
        failure: r.failure,
        at: r.at,
      });
    }
    return m;
  }
}
