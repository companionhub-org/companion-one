// Device-neutral, deterministic model. No claim of felt emotion or machine consciousness.
const behaviorClamp = (n, min = 0, max = 1) => Math.max(min, Math.min(max, n));
const behaviorAssert = (ok, message) => {
  if (!ok) throw Error(message);
};
const behaviorCopy = (x) => JSON.parse(JSON.stringify(x));
export const DEFAULT_PERSONALITY = Object.freeze({
  curiosity: 0.5,
  sociability: 0.5,
  caution: 0.5,
});
const CHANNEL_CAPS = Object.freeze({
  speech: 'communication.speech',
  notification: 'communication.notification',
  signal: 'communication.confirmedSignal',
});
const PROFILE_KEYS = Object.keys(DEFAULT_PERSONALITY);
const BEHAVIOR_CHANNELS = ['auto', ...Object.keys(CHANNEL_CAPS)];
const FEEDBACK_KEYS = ['speech', 'notification', 'signal', 'explore', 'inspect', 'social'];
const emptyFeedback = () => Object.fromEntries(FEEDBACK_KEYS.map((k) => [k, 0]));
export class BehaviorModel {
  constructor() {
    this.profile = { ...DEFAULT_PERSONALITY };
    this.communication = 'auto';
    this.socialEnabled = false;
    this.affect = { valence: 0, frustration: 0, at: 0 };
    this.lastSocialAt = null;
    this.preferenceEnabled = false;
    this.feedbackScores = emptyFeedback();
    this.quiet = false;
  }
  setTrait(key, value) {
    behaviorAssert(
      PROFILE_KEYS.includes(key) && Number.isFinite(value) && value >= 0 && value <= 1,
      'Trait must be curiosity, sociability or caution; value 0–1',
    );
    this.profile[key] = value;
  }
  setChannel(channel) {
    behaviorAssert(
      BEHAVIOR_CHANNELS.includes(channel),
      'Channel must be auto, speech, notification or signal',
    );
    this.communication = channel;
  }
  setSocial(enabled) {
    behaviorAssert(typeof enabled === 'boolean', 'Social setting must be boolean');
    this.socialEnabled = enabled;
  }
  setPreferenceLearning(enabled) {
    behaviorAssert(typeof enabled === 'boolean', 'Preference setting must be boolean');
    this.preferenceEnabled = enabled;
  }
  ratePreference(key, direction) {
    behaviorAssert(this.preferenceEnabled, 'Enable preference learning first');
    behaviorAssert(
      FEEDBACK_KEYS.includes(key) && (direction === 1 || direction === -1),
      'Invalid preference feedback',
    );
    this.feedbackScores[key] = behaviorClamp(this.feedbackScores[key] + direction, -4, 4);
    return this.feedbackScores[key];
  }
  clearPreferences() {
    this.feedbackScores = emptyFeedback();
  }
  setQuiet(enabled) {
    behaviorAssert(typeof enabled === 'boolean', 'Quiet setting must be boolean');
    this.quiet = enabled;
  }
  socialAllowed(facts) {
    return (
      this.socialEnabled &&
      !this.quiet &&
      this.profile.sociability > 0 &&
      this.communication !== 'signal' &&
      facts.userNear === true
    );
  }
  preferenceFactor(key) {
    return this.preferenceEnabled ? 2 ** (-this.feedbackScores[key] / 4) : 1;
  }
  advance(now) {
    behaviorAssert(Number.isFinite(now) && now >= this.affect.at, 'Invalid behavior time');
    const decay = Math.exp(-(now - this.affect.at) / 60);
    this.affect.valence *= decay;
    this.affect.frustration *= decay;
    this.affect.at = now;
  }
  feedback(now, status) {
    this.advance(now);
    if (status === 'succeeded') {
      this.affect.valence = behaviorClamp(this.affect.valence + 0.08, -1, 1);
      this.affect.frustration = behaviorClamp(this.affect.frustration - 0.1);
    } else if (status === 'failed') {
      this.affect.valence = behaviorClamp(this.affect.valence - 0.12, -1, 1);
      this.affect.frustration = behaviorClamp(this.affect.frustration + 0.18);
    }
  }
  get rechargeThreshold() {
    return 30 + 20 * Math.max(0, this.profile.caution - 0.5);
  }
  // A soft preference changes only communication cost. It never grants capabilities or permissions.
  costs(actions, goal) {
    if (goal.initiative === 'social')
      actions = actions.filter((a) =>
        ['communication.speech', 'communication.notification'].includes(a.capability),
      );
    if (goal.priority >= 95 || goal.desired.delivered !== true) return actions;
    if (this.communication === 'auto')
      return this.preferenceEnabled
        ? actions.map((a) => {
            const key = Object.keys(CHANNEL_CAPS).find((k) => CHANNEL_CAPS[k] === a.capability);
            return key ? { ...a, cost: a.cost * this.preferenceFactor(key) } : a;
          })
        : actions;
    const preferred = CHANNEL_CAPS[this.communication];
    return actions.map((a) =>
      Object.values(CHANNEL_CAPS).includes(a.capability)
        ? { ...a, cost: a.cost * (a.capability === preferred ? 0.5 : 3) }
        : a,
    );
  }
  initiatives(now, manifest, obs, goals, cooldowns) {
    const caps = manifest.capabilities,
      energy = obs.telemetry?.energy,
      known = Number.isFinite(energy),
      can = (c) => caps.includes(c);
    const outstanding = goals.filter(
      (g) =>
        !['complete', 'expired', 'cancelled'].includes(g.status) &&
        (g.scope === 'portable' ||
          (g.scope === 'device' && g.context === manifest.id) ||
          (g.scope === 'environment' && g.context === manifest.environment)),
    );
    const has = (key) => outstanding.some((g) => g.desired[key] === true);
    const low = known && energy < this.rechargeThreshold;
    if (can('energy.dock') && low && !has('charged'))
      return [
        {
          kind: 'recharge',
          label: 'Autonomous recharge',
          desired: { charged: true },
          priority: 100,
          score: 100,
          reason: `energy ${energy.toFixed(1)} < threshold ${this.rechargeThreshold.toFixed(1)}`,
        },
      ];
    if (
      low ||
      has('charged') ||
      outstanding.some((g) => !g.initiative && g.notBefore <= now) ||
      outstanding.some((g) => g.initiative)
    )
      return [];
    const out = [];
    const curiosity = this.profile.curiosity,
      sociability = this.profile.sociability;
    // Unknown energy is not permission to move when the body exposes a charging capability.
    if (
      can('mobility.explore') &&
      (!can('energy.dock') || known) &&
      now >= (cooldowns.explore ?? 0) &&
      !has('explored') &&
      curiosity > 0
    ) {
      out.push({
        kind: 'explore',
        label: 'Explore surroundings',
        desired: { explored: true },
        priority: 10,
        score: curiosity * 2 * (1 - 0.65 * this.affect.frustration),
        reason: 'curiosity / available mobility',
        deadline: now + 35,
      });
    }
    if (can('perception.inspect') && now >= (cooldowns.inspect ?? 0) && !has('inspected')) {
      out.push({
        kind: 'inspect',
        label: 'Observe surroundings',
        desired: { inspected: true },
        priority: 10,
        score: 1 - curiosity + 0.5 * this.affect.frustration,
        reason: 'observation / available sensing',
        deadline: now + 15,
      });
    }
    if (
      this.socialAllowed(obs.facts) &&
      (can('communication.speech') || can('communication.notification')) &&
      this.communication !== 'signal' &&
      (this.lastSocialAt === null ||
        now - this.lastSocialAt >= Math.max(60, 180 - 120 * sociability))
    ) {
      out.push({
        kind: 'social',
        label: 'Optional check-in',
        desired: { delivered: true },
        payload: { text: 'I am available if you need help.' },
        priority: 10,
        score: 2 * sociability + 0.1,
        reason: 'opt-in check-in / nearby user',
        deadline: now + 10,
      });
    }
    return out
      .map((i) => ({
        ...i,
        score: i.score / this.preferenceFactor(i.kind),
        reason:
          i.reason +
          (this.preferenceEnabled && this.feedbackScores[i.kind]
            ? ` / explicit feedback ${this.feedbackScores[i.kind]}`
            : ''),
      }))
      .sort((a, b) => b.score - a.score || a.kind.localeCompare(b.kind));
  }
  issued(kind, now, cooldowns) {
    if (kind === 'explore') cooldowns.explore = now + Math.max(6, 18 - 12 * this.profile.curiosity);
    if (kind === 'inspect') cooldowns.inspect = now + 20;
    if (kind === 'social') this.lastSocialAt = now;
  }
  view(energy) {
    const known = Number.isFinite(energy);
    return {
      profile: { ...this.profile },
      communication: this.communication,
      socialEnabled: this.socialEnabled,
      rechargeThreshold: this.rechargeThreshold,
      energy: known ? energy : null,
      affect: { ...this.affect },
      mode:
        known && energy < this.rechargeThreshold
          ? 'low energy'
          : this.affect.frustration > 0.45
            ? 'recovering'
            : this.affect.valence > 0.25
              ? 'positive appraisal'
              : 'neutral',
      lastSocialAt: this.lastSocialAt,
      quiet: this.quiet,
      preferenceEnabled: this.preferenceEnabled,
      feedbackScores: { ...this.feedbackScores },
    };
  }
  snapshot() {
    return behaviorCopy({
      version: 1,
      profile: this.profile,
      communication: this.communication,
      socialEnabled: this.socialEnabled,
      affect: this.affect,
      lastSocialAt: this.lastSocialAt,
      quiet: this.quiet,
      preferenceEnabled: this.preferenceEnabled,
      feedbackScores: this.feedbackScores,
    });
  }
  static restore(record, now) {
    const b = new BehaviorModel();
    if (record === undefined) {
      b.advance(now);
      return b;
    }
    behaviorAssert(
      record &&
        record.version === 1 &&
        record.profile &&
        Object.keys(record.profile).length === PROFILE_KEYS.length,
      'Invalid behavior snapshot',
    );
    for (const k of PROFILE_KEYS) b.setTrait(k, record.profile[k]);
    b.setChannel(record.communication);
    b.setSocial(record.socialEnabled);
    if (record.quiet !== undefined) b.setQuiet(record.quiet);
    if (record.preferenceEnabled !== undefined) b.setPreferenceLearning(record.preferenceEnabled);
    if (record.feedbackScores !== undefined) {
      const scores = record.feedbackScores;
      behaviorAssert(
        scores &&
          typeof scores === 'object' &&
          !Array.isArray(scores) &&
          Object.keys(scores).length === FEEDBACK_KEYS.length &&
          FEEDBACK_KEYS.every(
            (k) =>
              Object.hasOwn(scores, k) && Number.isInteger(scores[k]) && Math.abs(scores[k]) <= 4,
          ),
        'Invalid preference scores',
      );
      b.feedbackScores = { ...scores };
    }
    const a = record.affect;
    behaviorAssert(
      a &&
        Number.isFinite(a.valence) &&
        a.valence >= -1 &&
        a.valence <= 1 &&
        Number.isFinite(a.frustration) &&
        a.frustration >= 0 &&
        a.frustration <= 1 &&
        Number.isFinite(a.at) &&
        a.at >= 0 &&
        a.at <= now,
      'Invalid appraisal state',
    );
    behaviorAssert(
      record.lastSocialAt === null ||
        (Number.isFinite(record.lastSocialAt) &&
          record.lastSocialAt >= 0 &&
          record.lastSocialAt <= now),
      'Invalid social cooldown',
    );
    b.affect = { valence: a.valence, frustration: a.frustration, at: a.at };
    b.lastSocialAt = record.lastSocialAt;
    b.advance(now);
    return b;
  }
}
