import {
  rememberLogicFact,
  rememberLogicRule,
  inferKnowledge,
  scheduleCompound,
  compoundProgress,
  previewGoal,
} from './reasoning.mjs';
// Deterministic bilingual intent compiler. No arbitrary code or direct device commands.
const entities = {
  desk: 'desk',
  shelf: 'shelf',
  plant: 'plant',
  crate: 'crate',
  dock: 'dock',
  user: 'user',
  cube: 'cube',
  mat: 'mat',
  стол: 'desk',
  полку: 'shelf',
  полка: 'shelf',
  растение: 'plant',
  ящик: 'crate',
  зарядку: 'dock',
  зарядка: 'dock',
  пользователя: 'user',
  пользователь: 'user',
  кубик: 'cube',
  куб: 'cube',
  коврик: 'mat',
};
const contextTarget = (text, last) => {
  const key = text.trim().toLowerCase();
  if (['it', 'him', 'her', 'его', 'её', 'ее', 'это'].includes(key)) {
    if (!last) throw Error('Сначала назови объект / Name an object first.');
    return last;
  }
  if (!Object.hasOwn(entities, key)) throw Error('Unknown object / Неизвестный объект: ' + text);
  return entities[key];
};
export function compileWorkflow(input, { lastTarget = null, environment } = {}) {
  let clean = input.trim().replace(/^(?:please\s+|пожалуйста[,]?\s+)/iu, '');
  // Opt-in explicit grouped syntax: independent tasks within a stage; all prior
  // stage goals must succeed before the next stage. Ordinary speech unchanged.
  const grouped = /^(?:group|группа):\s*/iu.test(clean);
  if (grouped) clean = clean.replace(/^(?:group|группа):\s*/iu, '');
  const stages = clean
    .split(/\s+(?:then|затем|потом)\s+/iu)
    .map((s) => (grouped ? s.split(/\s+&&\s+/u) : [s]));
  const clauses = stages.flat();
  if (clauses.length > 8) throw Error('At most 8 steps / До 8 шагов.');
  const dependencies = [];
  let offset = 0,
    previous = [];
  for (const stage of stages) {
    for (const _ of stage) dependencies.push([...previous]);
    previous = stage.map((_, i) => offset + i);
    offset += stage.length;
  }
  let target = lastTarget;
  const specs = [];
  for (const raw of clauses) {
    const t = raw.trim();
    let m;
    if ((m = t.match(/^(?:find|locate|найди|отыщи)\s+(.+)$/iu))) {
      target = contextTarget(m[1], target);
      specs.push({
        label: `Locate ${target}`,
        desired: { targetObserved: true },
        priority: 75,
        payload: { target },
      });
    } else if ((m = t.match(/^(?:say|скажи|сообщи)\s+(.+)$/iu))) {
      specs.push({
        label: `Report: ${m[1]}`,
        desired: { delivered: true },
        priority: 75,
        payload: { text: m[1] },
      });
    } else if (
      /^(?:move (?:the )?cube to (?:the )?mat|перенеси кубик на коврик|положи кубик на коврик)$/iu.test(
        t,
      )
    ) {
      target = 'cube';
      specs.push({
        label: 'Move cube to mat',
        desired: { objectPlaced: true },
        priority: 75,
        scope: 'environment',
        context: environment,
        payload: { target: 'cube', destination: 'mat' },
      });
    } else if (/^(?:inspect|осмотрись)$/iu.test(t)) {
      specs.push({
        label: 'Inspect surroundings',
        desired: { inspected: true },
        priority: 75,
        scope: 'environment',
        context: environment,
      });
    } else if (clauses.length === 1 && !grouped) return null;
    else throw Error('Unsupported workflow step / Неподдерживаемый шаг: ' + t);
  }
  return { specs, dependencies, lastTarget: target };
}
export class Dialogue {
  constructor(runtime) {
    this.runtime = runtime;
  }
  respond(input) {
    const r = this.runtime,
      c = r.core;
    const t = String(input).trim();
    if (!t || t.length > 300) throw Error('Enter 1–300 characters');
    let m;
    const ru = /[а-яё]/iu.test(t);
    const reply = (en, rus) => (ru ? rus : en);
    const d = c.preferences.dialogue ?? {};
    if ((m = t.match(/^(?:preferences|предпочтения)\s+(on|off|вкл|выкл)$/iu))) {
      c.behavior.setPreferenceLearning(['on', 'вкл'].includes(m[1].toLowerCase()));
      return reply(
        `Preference learning ${c.behavior.preferenceEnabled ? 'on' : 'off'}.`,
        `Обучение предпочтениям ${c.behavior.preferenceEnabled ? 'включено' : 'выключено'}.`,
      );
    }
    if (/^(?:reset preferences|сбрось предпочтения)$/iu.test(t)) {
      c.behavior.clearPreferences();
      return reply(
        'Feedback scores cleared; personality and explicit settings unchanged.',
        'Оценки обратной связи очищены; личность и явные настройки сохранены.',
      );
    }
    if (
      (m = t.match(
        /^(?:feedback|оценка)\s+(speech|notification|signal|explore|inspect|social|голос|уведомление|сигнал|исследование|осмотр|общение)\s+(like|dislike|нравится|не нравится)$/iu,
      ))
    ) {
      const names = {
        голос: 'speech',
        уведомление: 'notification',
        сигнал: 'signal',
        исследование: 'explore',
        осмотр: 'inspect',
        общение: 'social',
      };
      const key = names[m[1].toLowerCase()] ?? m[1].toLowerCase();
      const score = c.behavior.ratePreference(key, /^(like|нравится)$/iu.test(m[2]) ? 1 : -1);
      return reply(`Feedback: ${key} = ${score}/4.`, `Оценка: ${key} = ${score}/4.`);
    }
    if ((m = t.match(/^(?:quiet|занят)\s+(on|off|вкл|выкл)$/iu))) {
      c.behavior.setQuiet(['on', 'вкл'].includes(m[1].toLowerCase()));
      if (c.behavior.quiet)
        for (const g of c.goals) if (g.initiative === 'social') c.cancelGoal(g.id, 'quiet_mode');
      return reply(
        `Quiet mode ${c.behavior.quiet ? 'on' : 'off'}; optional check-ins only.`,
        `Режим занятости ${c.behavior.quiet ? 'включен' : 'выключен'}; только необязательные обращения.`,
      );
    }
    if (/^(?:preferences|предпочтения)$/iu.test(t)) {
      const b = c.behavior;
      return (
        reply(
          `Preference learning ${b.preferenceEnabled ? 'on' : 'off'}; quiet ${b.quiet ? 'on' : 'off'}; `,
          `Обучение предпочтениям ${b.preferenceEnabled ? 'включено' : 'выключено'}; занятость ${b.quiet ? 'вкл' : 'выкл'}; `,
        ) +
        Object.entries(b.feedbackScores)
          .map(([k, v]) => `${k}: ${v}`)
          .join(' | ')
      );
    }
    if ((m = t.match(/^(?:habits|привычки)\s+(on|off|вкл|выкл)$/iu))) {
      c.habits.setEnabled(['on', 'вкл'].includes(m[1].toLowerCase()), c.time);
      return reply(
        `Habit observation ${c.habits.enabled ? 'on' : 'off'}.`,
        `Наблюдение привычек ${c.habits.enabled ? 'включено' : 'выключено'}.`,
      );
    }
    if (/^(?:reset habits|сбрось привычки)$/iu.test(t)) {
      c.habits.clear();
      return reply(
        'Habit evidence cleared; accepted routines unchanged.',
        'История привычек очищена; принятые расписания сохранены.',
      );
    }
    if ((m = t.match(/^(?:habit accept|привычка принять)\s+([\p{L}0-9_-]+)$/iu))) {
      const id = c.habits.accept(c, m[1].toLowerCase());
      return reply(`Routine ${id} authorized.`, `Расписание ${id} подтверждено.`);
    }
    if (/^(?:habits|привычки)$/iu.test(t)) {
      const p = c.habits.suggest(c, c.session.manifest.environment);
      return p
        ? reply(
            `Proposal: inspect every ${p.period}s, ${p.samples} samples. Accept with habit accept NAME.`,
            `Предложение: осмотр каждые ${p.period} сек, наблюдений ${p.samples}. Подтверди: привычка принять ИМЯ.`,
          )
        : reply(
            `Habit observation ${c.habits.enabled ? 'on' : 'off'}; no current proposal.`,
            `Наблюдение привычек ${c.habits.enabled ? 'включено' : 'выключено'}; нет актуального предложения.`,
          );
    }
    if (
      (m = t.match(
        /^(?:routine add|режим добавь)\s+([\p{L}0-9_-]+)\s+(?:every|каждые)\s+(\d+)\s*(?:s|sec|сек)\s+(inspect|осмотрись|say\s+.+|скажи\s+.+)$/iu,
      ))
    ) {
      const inspect = /^(inspect|осмотрись)$/iu.test(m[3]);
      const id = c.routines.add(c, {
        id: m[1].toLowerCase(),
        period: Number(m[2]),
        kind: inspect ? 'inspect' : 'say',
        text: inspect ? null : m[3].replace(/^\S+\s+/u, ''),
        environment: inspect ? r.adapter.describe().environment : null,
      });
      return reply(
        `Routine ${id} scheduled on simulation time.`,
        `Режим ${id} запланирован по времени симуляции.`,
      );
    }
    if (
      (m = t.match(
        /^(?:routine|режим)\s+(pause|resume|remove|пауза|продолжи|удали)\s+([\p{L}0-9_-]+)$/iu,
      ))
    ) {
      const id = m[2].toLowerCase(),
        op = m[1].toLowerCase();
      if (['remove', 'удали'].includes(op)) c.routines.remove(c, id);
      else c.routines.enable(c, id, ['resume', 'продолжи'].includes(op));
      return reply(`Routine ${id}: ${op}.`, `Режим ${id}: ${op}.`);
    }
    if (/^(?:routines|режимы)$/iu.test(t))
      return (
        c.routines.rows
          .map(
            (x) =>
              `${x.id}: ${x.enabled ? 'enabled' : 'paused'}, every ${x.period}s, next ${x.next.toFixed(1)}s, active ${x.active ?? '—'}, complete ${x.counts.complete}, expired ${x.counts.expired}, cancelled ${x.counts.cancelled}, missed ${x.counts.missed}`,
          )
          .join(' | ') || reply('No routines.', 'Нет повторяющихся занятий.')
      );
    if ((m = t.match(/^(?:logic fact|логический факт)\s+([^=]+?)\s*=\s*(true|false|да|нет)$/iu))) {
      const id = rememberLogicFact(c, m[1], /^(true|да)$/iu.test(m[2]));
      return reply(`Saved assertion ${id}.`, `Сохранено утверждение ${id}.`);
    }
    if ((m = t.match(/^(?:logic rule|правило)\s+([^:]+?)\s*:\s*(.+)$/iu))) {
      const id = rememberLogicRule(c, m[1], m[2]);
      return reply(`Saved rule ${id}.`, `Сохранено правило ${id}.`);
    }
    if ((m = t.match(/^(?:infer|выведи)\s+(.+)$/iu))) {
      const result = inferKnowledge(c.memory, m[1]);
      const proof = result.proof
        .map((p) => `${p.literal} [${p.id}${p.name ? ', ' + p.name : ''}]`)
        .join(' → ');
      return `${result.atom}: ${result.status}; ${result.reason}${proof ? ' | ' + proof : ''}. ${reply('User-provided knowledge, not a sensor observation.', 'Вывод из утверждений пользователя, не сенсорное наблюдение.')}`;
    }
    if (/^(?:check room|проверь комнату|prepare room|подготовь комнату)$/iu.test(t)) {
      const name = /^(?:check room|проверь комнату)$/iu.test(t) ? 'room_check' : 'room_prepare';
      const w = scheduleCompound(c, name, r.adapter.describe().environment);
      return reply(
        `Compound task accepted: ${w.ids.join(' → ')}.`,
        `Составная задача принята: ${w.ids.join(' → ')}.`,
      );
    }
    if (/^(?:workflow status|ход поручения)$/iu.test(t)) {
      const w = compoundProgress(c);
      return w
        ? `${w.name}: ${w.status} | ${w.rows.map((x) => `${x.id} ${x.label}: ${x.status}${x.reason ? ' (' + x.reason + ')' : ''}`).join(' | ')}`
        : reply('No compound task.', 'Нет составного поручения.');
    }
    if ((m = t.match(/^(?:plan|план)\s+(g\d+)(?:\s+(?:without|без)\s+([a-z][a-zA-Z0-9.]*))?$/iu))) {
      const p = previewGoal(c, m[1].toLowerCase(), { without: m[2] ?? null });
      return `${p.id}: ${p.status}${p.base?.steps ? ' | ' + (p.base.steps.join(' → ') || 'already satisfied') + ' (cost ' + p.base.cost.toFixed(2) + ')' : ''}${p.alternatives.length ? ' | ' + p.alternatives.map((a) => a.steps.join(' → ') + ' (cost ' + a.cost.toFixed(2) + ')').join(' / ') : ''}. ${reply('Prediction only; no actions executed.', 'Только прогноз; действия не выполнялись.')}`;
    }
    if (/^(?:hello|hi|привет|здравствуй|здравствуйте)[!.?]*$/iu.test(t))
      return reply(
        'Hello! I can search, move the cube, remember facts and perform tasks.',
        'Привет! Я могу искать предметы, переносить кубик, запоминать факты и выполнять поручения.',
      );
    if (/^(?:what can you do|help|что ты умеешь|помощь)\??$/iu.test(t))
      return reply(
        'Try: find cube then say Found it; move cube to mat; remember fact color = blue; what do you remember about color?; cancel last task; find user within 5 seconds then say Found otherwise say Timeout.',
        'Попробуй: найди кубик затем скажи Нашёл; перенеси кубик на коврик; запомни факт цвет = синий; что ты помнишь о цвете?; отмени последнее поручение; найди пользователя за 5 секунд затем скажи Нашёл иначе скажи Не нашёл.',
      );
    if (
      (m = t.match(
        /^(?:what do you remember about|что ты помнишь о|что ты знаешь про)\s+(.+?)\??$/iu,
      ))
    ) {
      const query = m[1];
      let hits = c.recall(query);
      if (!hits.length && /[а-яё]/iu.test(query)) {
        const variant = query.replace(
          /([а-яё]{3,}?)(?:ами|ями|ом|ем|ах|ях|е|у|ю|а|я)(?=\s|$)/giu,
          '$1',
        );
        if (variant !== query) hits = c.recall(variant);
      }
      return hits.length
        ? hits.map((x) => `${x.content} [${x.validity}]`).join(' | ')
        : reply('No matching memory.', 'Подходящих воспоминаний нет.');
    }
    if (/^(?:cancel last task|отмени последнее поручение|отмени последнюю задачу)$/iu.test(t)) {
      const ids = Array.isArray(d.lastGoals) ? d.lastGoals : [];
      const n = ids.filter((id) => c.cancelGoal(id)).length;
      return reply(`Cancelled ${n} unfinished steps.`, `Отменено незавершённых шагов: ${n}.`);
    }
    if ((m = t.match(/^(?:where is|где)\s+(.+?)\??$/iu))) {
      let target;
      try {
        target = contextTarget(m[1], d.lastTarget);
      } catch {
        return r.command(t);
      }
      const e = r.adapter.belief.get(target);
      c.preferences.dialogue = { ...d, lastTarget: target };
      if (!e || e.status === 'contradicted')
        return reply(
          `${target}: current location unknown.`,
          `${target}: текущее положение неизвестно.`,
        );
      return `${target}: ${e.status}, (${e.position.x.toFixed(2)}, ${e.position.z.toFixed(2)}) m`;
    }
    // Explicit bounded search with mutually exclusive, outcome-checked branches.
    if (
      (m = t.match(
        /^(?:find|найди)\s+(.+?)\s+(?:within|за)\s+(\d+)\s*(?:seconds?|secs?|сек(?:унд[уы]?)?)\s+(?:then say|затем скажи)\s+(.+?)\s+(?:otherwise say|иначе скажи)\s+(.+)$/iu,
      ))
    ) {
      const target = contextTarget(m[1], d.lastTarget),
        seconds = Number(m[2]);
      if (!Number.isSafeInteger(seconds) || seconds < 1 || seconds > 3600)
        throw Error('Timeout must be 1–3600 seconds');
      const first = `g${c.seq + 1}`;
      const [search, yes, no] = c.addGoalBatch([
        {
          label: `Locate ${target} within ${seconds}s`,
          desired: { targetObserved: true },
          priority: 75,
          deadline: c.time + seconds,
          payload: { target },
        },
        {
          label: `If found: ${m[3]}`,
          desired: { delivered: true },
          priority: 75,
          payload: { text: m[3] },
          when: { goal: first, outcome: 'complete' },
        },
        {
          label: `If expired: ${m[4]}`,
          desired: { delivered: true },
          priority: 75,
          payload: { text: m[4] },
          when: { goal: first, outcome: 'expired' },
        },
      ]);
      c.preferences.dialogue = { lastTarget: target, lastGoals: [search, yes, no] };
      return reply(
        `Conditional search accepted: ${search} → ${yes} or ${no}.`,
        `Условный поиск принят: ${search} → ${yes} или ${no}.`,
      );
    }
    const workflow = compileWorkflow(t, {
      lastTarget: d.lastTarget,
      environment: r.adapter.describe().environment,
    });
    if (workflow) {
      const ids = c.addGoalBatch(
        workflow.specs.map((spec, i) => ({
          ...spec,
          habitSample:
            c.habits.enabled && workflow.specs.length === 1 && spec.desired.inspected === true,
          requires: workflow.dependencies[i].map((j) => `g${c.seq + j + 1}`),
        })),
      );
      c.preferences.dialogue = { lastTarget: workflow.lastTarget, lastGoals: ids };
      return reply(
        `Accepted ${ids.length} step(s): ${ids.join(' → ')}.`,
        `Принято шагов: ${ids.length}. ${ids.join(' → ')}.`,
      );
    }
    const before = c.seq;
    const result = r.command(t);
    const ids = c.goals.filter((g) => Number(g.id.slice(1)) > before).map((g) => g.id);
    if (ids.length) c.preferences.dialogue = { ...d, lastGoals: ids };
    return result;
  }
}
