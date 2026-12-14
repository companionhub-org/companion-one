// Three simulated embodiments behind a single synchronous port. Not hardware drivers.
const profiles = {
  mobile: {
    name: 'Mobile',
    environment: 'room-a',
    capabilities: [
      'perception.locate',
      'mobility.approach',
      'communication.speech',
      'energy.dock',
      'perception.inspect',
    ],
  },
  desktop: {
    name: 'Desktop',
    environment: 'room-b',
    capabilities: ['communication.notification', 'communication.speech', 'perception.inspect'],
  },
  pet: {
    name: 'Pet',
    environment: 'room-c',
    capabilities: [
      'perception.locate',
      'mobility.approach',
      'communication.confirmedSignal',
      'energy.dock',
    ],
  },
};
export const BODIES = Object.keys(profiles);
export class VirtualAdapter {
  constructor(kind) {
    if (!profiles[kind]) throw Error('Unknown body');
    this.kind = kind;
    this.profile = profiles[kind];
    this.present = true;
    this.obstacle = false;
    this.disabled = new Set();
    this.denied = new Set();
    this.deliveries = new Set();
    this.inspections = new Set();
    this.energy = 72;
    this.located = false;
    this.near = false;
    this.charged = false;
    this.position = kind === 'desktop' ? { x: 30, y: 30 } : { x: 22, y: 72 };
    this.calls = [];
    this.messages = [];
  }
  describe() {
    return {
      id: this.kind,
      environment: this.profile.environment,
      capabilities: this.profile.capabilities.filter((c) => !this.disabled.has(c)),
    };
  }
  observe() {
    return {
      facts: {
        userLocated: this.present && this.located,
        userNear: this.present && (this.near || this.kind === 'desktop'),
        charged: this.charged,
      },
    };
  }
  goalFacts(id) {
    return { delivered: this.deliveries.has(id), inspected: this.inspections.has(id) };
  }
  authorize(action) {
    return !this.denied.has(action.capability);
  }
  execute(action, goal) {
    this.calls.push({ action: action.id, goal: goal.id });
    if (!this.describe().capabilities.includes(action.capability) || !this.authorize(action))
      return { ok: false, reason: 'not_allowed' };
    switch (action.id) {
      case 'find':
        if (!this.present) return { ok: false, reason: 'user_absent' };
        this.located = true;
        break;
      case 'approach':
        if (this.obstacle) return { ok: false, reason: 'obstacle' };
        if (!this.present || !this.located) return { ok: false, reason: 'target_lost' };
        this.near = true;
        this.position = { x: 72, y: 48 };
        this.energy = Math.max(0, this.energy - 4);
        break;
      case 'speak':
      case 'signal':
        if (!this.observe().facts.userNear) return { ok: false, reason: 'user_not_near' };
        this.deliveries.add(goal.id);
        this.messages.push({ channel: action.id, text: goal.payload?.text ?? goal.label });
        break;
      case 'notify':
        this.deliveries.add(goal.id);
        this.messages.push({ channel: 'notification', text: goal.payload?.text ?? goal.label });
        break;
      case 'dock':
        this.position = { x: 15, y: 18 };
        this.near = false;
        this.energy = 100;
        this.charged = true;
        break;
      case 'inspect':
        this.inspections.add(goal.id);
        break;
      default:
        return { ok: false, reason: 'unknown_action' };
    }
    return { ok: true };
  }
  setPresence(p) {
    this.present = p;
    if (!p) {
      this.located = false;
      this.near = false;
    }
  }
}
