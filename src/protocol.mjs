// V3 wire contract. Data only; no transport, hardware or UI dependencies.
export const WIRE_VERSION = 3;
export const MAX_FRAME = 262144;
const obj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const require = (ok, msg) => {
  if (!ok) throw Error(msg);
};
const identifier = (x) =>
  typeof x === 'string' &&
  /^[a-zA-Z0-9_.:-]{1,100}$/.test(x) &&
  !['__proto__', 'constructor', 'prototype'].includes(x);
const bounded = (v, max = 100) => Array.isArray(v) && v.length <= max;
const boolMap = (x) =>
  obj(x) &&
  Object.keys(x).length <= 100 &&
  Object.entries(x).every(([k, v]) => identifier(k) && typeof v === 'boolean');
export function validateManifest(m) {
  require(obj(m) &&
    m.protocol === WIRE_VERSION &&
    identifier(m.id) &&
    identifier(m.environment) &&
    identifier(m.session), 'Invalid manifest / incompatible protocol');
  require(bounded(m.capabilities) &&
    m.capabilities.every(identifier) &&
    new Set(m.capabilities).size === m.capabilities.length, 'Invalid capabilities');
  require(bounded(m.permissions) &&
    m.permissions.every((c) => m.capabilities.includes(c)) &&
    new Set(m.permissions).size === m.permissions.length, 'Invalid permissions');
  return structuredClone(m);
}
export function validateFrame(frame, previous = null) {
  require(obj(frame) &&
    Number.isSafeInteger(frame.seq) &&
    frame.seq >= 0 &&
    (!previous || frame.seq > previous.seq), 'Invalid/stale frame sequence');
  const m = validateManifest(frame.manifest);
  require(!previous ||
    ['id', 'environment', 'session'].every(
      (k) => m[k] === previous.manifest[k],
    ), 'Device identity changed; reconnect required');
  require(obj(frame.observation) && boolMap(frame.observation.facts), 'Invalid observation');
  const t = frame.observation.telemetry ?? {};
  require(obj(t) &&
    (t.energy === undefined ||
      (Number.isFinite(t.energy) && t.energy >= 0 && t.energy <= 100)), 'Invalid telemetry');
  require(t.frame === undefined ||
    (obj(t.frame) &&
      (t.frame.entities === undefined ||
        (bounded(t.frame.entities, 100) &&
          t.frame.entities.every(
            (e) => obj(e) && identifier(e.id),
          )))), 'Invalid telemetry entities');
  require(obj(frame.evidence) &&
    Object.keys(frame.evidence).length <= 1000 &&
    Object.entries(frame.evidence).every(
      ([k, v]) => identifier(k) && boolMap(v),
    ), 'Invalid goal evidence');
  require(frame.operation === null ||
    (obj(frame.operation) &&
      identifier(frame.operation.id) &&
      identifier(frame.operation.goal) &&
      identifier(frame.operation.action) &&
      ['running', 'succeeded', 'failed'].includes(frame.operation.status) &&
      (frame.operation.status !== 'failed' ||
        (typeof frame.operation.reason === 'string' &&
          frame.operation.reason.length <= 200))), 'Invalid action result');
  return structuredClone(frame);
}
export function requestEnvelope(id, method, params = {}) {
  require(Number.isSafeInteger(id) &&
    id > 0 &&
    ['hello', 'poll', 'execute', 'cancel'].includes(method) &&
    obj(params), 'Invalid request');
  return { v: WIRE_VERSION, id, method, params };
}
export function responseEnvelope(value, id) {
  require(obj(value) &&
    value.v === WIRE_VERSION &&
    value.id === id &&
    typeof value.ok === 'boolean', 'Invalid response envelope');
  if (!value.ok) throw Error(`Device rejected request: ${String(value.error).slice(0, 200)}`);
  return value.result;
}
