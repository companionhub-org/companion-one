import { CompanionCore, DEFAULT_ACTIONS } from './core.mjs';
import { SimDevice } from './device.mjs';
import { captureEmbodiment, restoreEmbodiment } from './embodiment-state.mjs';
const STEP = 0.25;
const open = (g) => !['complete', 'expired', 'cancelled'].includes(g.status);
export class ProductRuntime {
  constructor({ seed = true, visionMode = 'reference', scanMatching = false } = {}) {
    this.core = new CompanionCore();
    this.ledger = new Map();
    this.dormant = new Map();
    this.adapter = new SimDevice('mobile', { ledger: this.ledger, visionMode, scanMatching });
    this.core.attach(this.adapter);
    this.history = [];
    this.autonomy = true;
    this.lastVisible = false;
    if (seed) this.seed();
  }
  seed() {
    this.core.addGoal({
      label: 'Welcome the user',
      desired: { delivered: true },
      priority: 70,
      payload: { text: 'Hello! I am ONE.' },
    });
  }
  addReminder(text, delay = 0) {
    return this.core.addGoal({
      label: text,
      desired: { delivered: true },
      priority: 70,
      notBefore: this.core.time + delay,
      payload: { text },
    });
  }
  step() {
    const c = this.core,
      a = this.adapter; // advance under previous validated action, then re-observe/replan.
    // Prevent one extra motion interval after a deadline or cancellation.
    const activeGoal = c.goals.find((g) => g.id === c.session.active?.goal);
    if (
      activeGoal &&
      (!open(activeGoal) ||
        (activeGoal.initiative &&
          (!this.autonomy ||
            (activeGoal.initiative === 'social' &&
              !c.behavior.socialAllowed(a.observe().facts)))) ||
        (activeGoal.deadline !== null && c.time + STEP > activeGoal.deadline))
    ) {
      a.cancel('goal_no_longer_active');
      c.session.active = null;
    }
    a.advance(STEP);
    const obs = a.observe(),
      caps = a.describe().capabilities;
    if (obs.facts.userLocated && !this.lastVisible) {
      c.log('perception.user_detected');
    }
    this.lastVisible = obs.facts.userLocated;
    // Upsert structured contextual memories from observed entities, not simulator truth.
    const environment = a.describe().environment;
    if (a.spatialRevision !== a.lastMemoryRevision) {
      if (a.spatialRevision > 0)
        for (const m of c.memory)
          if (m.scope === 'environment' && m.context === environment && m.entityId)
            m.validity = 'needs_observation';
      a.lastMemoryRevision = a.spatialRevision;
    }
    for (const entity of a.belief.entities.values()) {
      const existing = c.memory.find(
        (m) => m.scope === 'environment' && m.context === environment && m.entityId === entity.id,
      );
      if (entity.status === 'visible') {
        const text = `Observed ${entity.id} at (${entity.position.x.toFixed(2)}, ${entity.position.z.toFixed(2)}) m`;
        if (existing) {
          if (
            Math.hypot(
              existing.position.x - entity.position.x,
              existing.position.z - entity.position.z,
            ) > 0.25
          )
            c.log('memory.position_changed', {
              entity: entity.id,
              previous: existing.position,
              current: entity.position,
            });
          existing.content = text;
          existing.position = { ...entity.position };
          existing.validity = 'valid';
          existing.time = c.time;
          existing.confidence = entity.confidence;
        } else {
          const id = c.remember(text, {
            scope: 'environment',
            context: environment,
            confidence: entity.confidence,
          });
          Object.assign(
            c.memory.find((m) => m.id === id),
            { entityId: entity.id, position: { ...entity.position } },
          );
        }
      } else if (existing) {
        const validity =
          entity.status === 'contradicted'
            ? 'contradicted'
            : entity.status === 'stale'
              ? 'needs_observation'
              : 'last_known';
        if (existing.validity !== validity && validity === 'contradicted')
          c.log('memory.contradicted', { entity: entity.id });
        existing.validity = validity;
      }
    }
    for (const m of c.memory) {
      if (
        m.scope === 'environment' &&
        m.context === environment &&
        ['valid', 'last_known'].includes(m.validity) &&
        c.time - m.time > 15
      )
        m.validity = 'needs_observation';
    }

    // Bound completed ephemeral history; never discard user tasks or portable memory here.
    c.goals = c.goals.filter(
      (g) =>
        g.scope !== 'device' ||
        open(g) ||
        g.id === c.goals.at(-1)?.id ||
        c.goals.some((other) => (other.requires ?? []).includes(g.id)) ||
        Number(g.id.slice(1)) > c.seq - 100,
    );
    const goalIds = new Set(c.goals.map((g) => g.id));
    for (const id of this.ledger.keys()) if (!goalIds.has(id)) this.ledger.delete(id);
    const result = c.tick(c.time + STEP, { autonomy: this.autonomy });
    const retained = new Set(c.goals.map((g) => g.id));
    for (const id of this.ledger.keys()) if (!retained.has(id)) this.ledger.delete(id);
    for (const set of [a.inspections, a.explored])
      for (const id of set) if (!retained.has(id)) set.delete(id);
    for (const id of Object.keys(c.session.failures))
      if (!retained.has(id)) delete c.session.failures[id];
    return result;
  }
  migrate(kind) {
    if (kind === this.adapter.kind) return;
    const next = CompanionCore.restore(this.core.snapshot(), { actions: this.core.actions });
    const ledger = new Map([...this.ledger].filter(([id]) => next.goals.some((g) => g.id === id)));
    const adapter = new SimDevice(kind, {
      ledger,
      visionMode: this.adapter.visionMode,
      scanMatching: this.adapter.scanMatching,
    });
    adapter.time = next.time;
    adapter.resetLocalization();
    const dormant = new Map(this.dormant);
    if (dormant.has(kind)) restoreEmbodiment(adapter, dormant.get(kind), next.time);
    const previous = captureEmbodiment(this.adapter); // validate before committing migration
    restoreEmbodiment(new SimDevice(this.adapter.kind), previous, next.time);
    dormant.set(this.adapter.kind, previous);
    dormant.delete(kind);
    next.attach(adapter);
    next.log('migration.committed', {
      from: this.adapter.kind,
      to: kind,
      retainedGoals: next.goals.length,
    });
    this.adapter.cancel('migration');
    this.history = [...this.history, ...this.core.trace].slice(-500);
    this.core = next;
    this.adapter = adapter;
    this.ledger = ledger;
    this.dormant = dormant;
    this.lastVisible = false;
  }

  save({ local = false } = {}) {
    const state = this.core.snapshot({ localDevice: local ? this.adapter.kind : null });
    const ids = new Set(state.goals.map((g) => g.id));
    return {
      format: 'one-v2',
      ...(local ? { localOnly: true } : {}),
      kind: this.adapter.kind,
      state,
      receipts: [...this.ledger.values()].filter((m) => ids.has(m.id)),
      autonomy: this.autonomy,
    };
  }
  load(record, { local = false } = {}) {
    if (
      !record ||
      !record.state ||
      (record.localOnly !== undefined && (!local || record.localOnly !== true))
    )
      throw Error('Invalid snapshot or local-only state');
    const c = CompanionCore.restore(record.state, {
      actions: this.core.actions,
      localDevice: local && record.localOnly === true ? record.kind : null,
    });
    if (record.format && record.format !== 'one-v2') throw Error('Unsupported product snapshot');
    const receipts = record.receipts ?? [];
    if (!Array.isArray(receipts) || receipts.length > 10000) throw Error('Invalid receipts');
    const ledger = new Map();
    for (const m of receipts) {
      if (
        !m ||
        typeof m.id !== 'string' ||
        typeof m.text !== 'string' ||
        !c.goals.some((g) => g.id === m.id && g.desired.delivered) ||
        ledger.has(m.id)
      )
        throw Error('Invalid receipt');
      ledger.set(m.id, { ...m });
    }
    const a = new SimDevice(record.kind, {
      ledger,
      visionMode: this.adapter.visionMode,
      scanMatching: this.adapter.scanMatching,
    });
    a.time = c.time;
    a.resetLocalization();
    c.attach(a);
    this.adapter.cancel('restore');
    this.core = c;
    this.adapter = a;
    this.ledger = ledger;
    this.dormant = new Map();
    this.history = [];
    this.autonomy = record.autonomy !== false;
    this.lastVisible = false;
  }
  command(input) {
    const t = input.trim();
    if (!t || t.length > 300) throw Error('Enter 1–300 characters');
    let m;
    const c = this.core;
    if ((m = t.match(/^(?:learning cross-body|межтелесный опыт)\s+(on|off|вкл|выкл)$/iu))) {
      c.learning.setCrossBody(['on', 'вкл'].includes(m[1].toLowerCase()));
      return `Cross-body experience ${c.learning.crossBody ? 'on' : 'off'} (bounded information-action prior).`;
    }
    if ((m = t.match(/^(?:learning transfer|перенос опыта)\s+(on|off|вкл|выкл)$/iu))) {
      c.learning.setTransfer(['on', 'вкл'].includes(m[1].toLowerCase()));
      return `Context transfer ${c.learning.transfer ? 'on' : 'off'} (same-device notification only).`;
    }
    if ((m = t.match(/^(?:learning|обучение)\s+(on|off|вкл|выкл)$/iu))) {
      c.learning.setEnabled(['on', 'вкл'].includes(m[1].toLowerCase()));
      return `Adaptive learning ${c.learning.enabled ? 'on' : 'off'} (recording and cost adjustment).`;
    }
    if (/^(?:reset learning|сбрось обучение)$/iu.test(t)) {
      c.learning.clear();
      return 'Learned cost evidence cleared; memory and personality retained.';
    }
    if (/^(?:learning|обучение)$/iu.test(t)) {
      const rows = c.learning.report(c.session.manifest, c.actions, c.time);
      return (
        `Learning ${c.learning.enabled ? 'on' : 'off'}; ${c.learning.records.length} contextual records; transfer ${c.learning.transfer ? 'on' : 'off'}; cross-body ${c.learning.crossBody ? 'on' : 'off'}. ` +
        rows
          .filter((x) => x.known)
          .map(
            (x) =>
              `${x.action}: evidence ${x.evidence.toFixed(1)}, potential cost ×${x.multiplier.toFixed(2)} (${x.source})`,
          )
          .join(' | ')
      );
    }

    if (
      (m = t.match(
        /^(?:personality|личность)\s+(curiosity|sociability|caution|любопытство|общительность|осторожность)\s+(\S+)$/iu,
      ))
    ) {
      const names = {
        любопытство: 'curiosity',
        общительность: 'sociability',
        осторожность: 'caution',
      };
      const trait = names[m[1].toLowerCase()] ?? m[1].toLowerCase();
      c.behavior.setTrait(trait, Number(m[2]));
      c.log('behavior.profile_changed', { trait, value: c.behavior.profile[trait] });
      return `Personality: ${trait} = ${c.behavior.profile[trait]}`;
    }
    if (
      (m = t.match(
        /^(?:channel|канал)\s+(auto|speech|notification|signal|авто|голос|уведомление|сигнал)$/iu,
      ))
    ) {
      const names = {
        авто: 'auto',
        голос: 'speech',
        уведомление: 'notification',
        сигнал: 'signal',
      };
      c.behavior.setChannel(names[m[1].toLowerCase()] ?? m[1].toLowerCase());
      return `Preferred communication channel: ${c.behavior.communication} (soft preference, fallback allowed).`;
    }
    if ((m = t.match(/^(?:social|общение)\s+(on|off|вкл|выкл)$/iu))) {
      c.behavior.setSocial(['on', 'вкл'].includes(m[1].toLowerCase()));
      return `Optional autonomous check-ins: ${c.behavior.socialEnabled ? 'on' : 'off'}.`;
    }
    if (/^(?:personality|личность|behavior|поведение)$/iu.test(t)) {
      const b = c.behavior.view(this.adapter.observe().telemetry.energy);
      return `Curiosity ${b.profile.curiosity}; sociability ${b.profile.sociability}; caution ${b.profile.caution}; channel ${b.communication}; check-ins ${b.socialEnabled ? 'on' : 'off'}; modeled state ${b.mode}; recharge below ${b.rechargeThreshold}%.`;
    }
    if ((m = t.match(/^(?:remember fact|запомни факт)\s+([^=]+?)\s*=\s*(.+)$/iu))) {
      const id = c.rememberFact(m[1].trim(), m[2]);
      return `Saved user-asserted fact ${id}. Previous values are superseded.`;
    }
    if ((m = t.match(/^(?:fact|факт)\s+(.+)$/iu))) {
      const fact = c.fact(m[1]);
      return fact
        ? `${fact.id}: ${fact.content} (user assertion, not independently verified)`
        : 'No current fact with that key.';
    }
    if ((m = t.match(/^(?:recall history|вспомни историю|recall|вспомни)\s+(.+)$/iu))) {
      const history = /^(?:recall history|вспомни историю)\s/i.test(t);
      const hits = c.recall(m[1], { history });
      return hits.length
        ? hits.map((x) => `${x.id}: ${x.content} [${x.kind}, ${x.validity}]`).join(' | ')
        : 'No matching memory in current context.';
    }
    if ((m = t.match(/^(?:forget fact|забудь факт)\s+(.+)$/iu))) {
      return `Deleted ${c.forgetFact(m[1])} fact revision(s).`;
    }
    if ((m = t.match(/^(?:forget|забудь)\s+(m\d+)$/iu))) {
      return c.forget(m[1].toLowerCase()) ? 'Memory record deleted.' : 'Memory ID not found.';
    }
    if (/^(?:experience|опыт)$/iu.test(t)) {
      const rows = c.experience.report(c.session.manifest).filter((p) => p.currentContext);
      return rows.length
        ? rows
            .slice(0, 6)
            .map((p) => `${p.action}: ${p.successes} verified successes, ${p.failures} failures`)
            .join(' | ')
        : 'No action outcomes for the current context yet.';
    }
    if (/^(?:clear experience|очисти опыт)$/iu.test(t)) {
      c.clearExperience();
      return 'Recorded episodes, procedure statistics and learned cost evidence cleared. Future outcomes will be recorded.';
    }
    if (/^(?:intentions|намерения)$/iu.test(t)) {
      const rows = c.intentions();
      return rows.length
        ? rows
            .slice(0, 8)
            .map((g) => `${g.id}: ${g.label} [${g.availability}; t≥${g.notBefore}]`)
            .join(' | ')
        : 'No unfinished intentions.';
    }
    const names = {
      cube: 'cube',
      mat: 'mat',
      кубик: 'cube',
      куб: 'cube',
      коврик: 'mat',
      desk: 'desk',
      shelf: 'shelf',
      plant: 'plant',
      crate: 'crate',
      dock: 'dock',
      user: 'user',
      стол: 'desk',
      полка: 'shelf',
      растение: 'plant',
      ящик: 'crate',
      зарядка: 'dock',
      пользователь: 'user',
    };
    if ((m = t.match(/^(?:find|найди)\s+(.+?)\s+(?:then say|затем скажи)\s+(.+)$/i))) {
      const key = m[1].toLowerCase();
      if (!Object.hasOwn(names, key)) throw Error('Unknown search target');
      const target = names[key];
      const first = this.core.addGoal({
        label: `Locate ${target} in current environment`,
        desired: { targetObserved: true },
        priority: 75,
        payload: { target },
      });
      const second = this.core.addGoal({
        label: `Report: ${m[2]}`,
        desired: { delivered: true },
        priority: 75,
        payload: { text: m[2] },
        requires: [first],
      });
      return `Workflow added: ${first} → ${second}. Message waits for a verified observation.`;
    }
    if (/^(why|почему)$/i.test(t)) {
      const cog = this.core.session.cognition;
      return cog.focus
        ? `Focus: ${cog.focus.label}; score ${cog.focus.rank.score.toFixed(1)}; plan ${cog.focus.plan.join(' → ')}; preferred channel ${c.behavior.communication}.`
        : 'No feasible goal selected yet.';
    }
    if ((m = t.match(/^(find|найди|where|где)\s+(.+)$/i))) {
      const target = names[m[2].toLowerCase()];
      if (!Object.hasOwn(names, m[2].toLowerCase()))
        throw Error(
          'Known targets: desk, shelf, plant, crate, dock, user / стол, полка, растение, ящик, зарядка, пользователь',
        );
      if (/^(find|найди)$/i.test(m[1])) {
        this.core.addGoal({
          label: `Locate ${target} in current environment`,
          desired: { targetObserved: true },
          priority: 75,
          payload: { target },
        });
        return `Search goal added: ${target}. Only a fresh observation can complete it.`;
      }
      const e = this.adapter.belief.get(target);
      if (e) {
        if (e.status === 'contradicted')
          return `${target}: previous position contradicted; current position unknown.`;
        return `${target}: ${e.status}, (${e.position.x.toFixed(2)}, ${e.position.z.toFixed(2)}) m; last seen ${Math.max(0, this.adapter.time - e.lastSeen).toFixed(1)} simulation seconds ago.`;
      }
      const remembered = this.core.memory.find(
        (x) => x.entityId === target && x.context === this.adapter.describe().environment,
      );
      return remembered
        ? `${target}: saved observation only; needs re-observation. ${remembered.content}`
        : `${target}: not observed in this environment.`;
    }
    if ((m = t.match(/^(?:remember|запомни)\s+(.+)$/i))) {
      this.core.remember(m[1]);
      return 'Saved to portable memory.';
    }
    if (
      (m = t.match(/^(?:remind in|напомни через)\s+(\d+)\s*(?:s|sec|сек(?:унд[уы]?)?)\s+(.+)$/i))
    ) {
      let delay = Number(m[1]);
      if (delay > 86400) throw Error('Delay exceeds one simulation day');
      this.addReminder(m[2], delay);
      return `Reminder scheduled in ${delay} simulation seconds.`;
    }
    if ((m = t.match(/^(?:say|скажи|remind|напомни)\s+(.+)$/i))) {
      this.addReminder(m[1]);
      return 'Communication goal added.';
    }
    if (/^(charge|зарядись|зарядка)$/i.test(t)) {
      this.core.addGoal({
        label: 'Recharge',
        desired: { charged: true },
        priority: 100,
        scope: 'device',
        context: this.adapter.kind,
      });
      return 'Charge goal added.';
    }
    if (/^(explore|исследуй)$/i.test(t)) {
      this.core.addGoal({
        label: 'Explore',
        desired: { explored: true },
        priority: 70,
        scope: 'device',
        context: this.adapter.kind,
      });
      return 'Exploration goal added.';
    }
    if (/^(inspect|осмотрись)$/i.test(t)) {
      this.core.addGoal({
        label: 'Inspect surroundings',
        desired: { inspected: true },
        priority: 70,
        scope: 'device',
        context: this.adapter.kind,
      });
      return 'Inspection goal added.';
    }
    if (/^(status|статус)$/i.test(t))
      return `${this.adapter.kind}: battery ${this.adapter.energy}%, ${this.core.goals.filter(open).length} active goals.`;
    throw Error(
      'Supported commands: say TEXT, remind in 10s TEXT, remember TEXT, find TARGET, where TARGET, find TARGET then say TEXT, remember fact KEY = VALUE, recall QUERY, fact KEY, forget ID, forget fact KEY, experience, intentions, clear experience, why, charge, explore, inspect, status, personality, personality curiosity 0.8, channel notification, social on/off, learning on/off, learning, reset learning (English or Russian).',
    );
  }
}
