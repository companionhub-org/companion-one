// Local simulator checkpoints are distinct from portable identity exports.
import { ProductRuntime } from './product.mjs';
import { captureEmbodiment, restoreEmbodiment } from './embodiment-state.mjs';
import { SimDevice, DEVICE_PROFILES } from './device.mjs';
const journalCheck = (ok, msg) => {
  if (!ok) throw Error(msg);
};
const receiptCheck = (rows) => {
  journalCheck(
    Array.isArray(rows) && rows.length <= 128 && JSON.stringify(rows).length <= 192000,
    'Invalid request receipts',
  );
  const ids = new Set();
  for (const e of rows) {
    journalCheck(
      e &&
        typeof e.id === 'string' &&
        /^[a-zA-Z0-9_-]{16,80}$/.test(e.id) &&
        !ids.has(e.id) &&
        typeof e.digest === 'string' &&
        /^[a-f0-9]{64}$/.test(e.digest),
      'Invalid request receipt',
    );
    const v = e.result;
    journalCheck(
      v &&
        ((v.kind === 'reply' && typeof v.text === 'string' && v.text.length <= 30000) ||
          (v.kind === 'accepted' &&
            Array.isArray(v.ids) &&
            v.ids.length <= 64 &&
            v.ids.every((x) => typeof x === 'string' && /^g\d+$/.test(x)))),
      'Invalid request receipt result',
    );
    ids.add(e.id);
  }
  return JSON.parse(JSON.stringify(rows));
};
export function captureCheckpoint(r) {
  return {
    format: 'one-local-checkpoint',
    portable: r.save({ local: true }),
    ...captureEmbodiment(r.adapter),
    dormant: JSON.parse(JSON.stringify(Object.fromEntries(r.dormant))),
    ...(r.requestReceipts?.length ? { requestReceipts: receiptCheck(r.requestReceipts) } : {}),
  };
}
export function restoreCheckpoint(record) {
  journalCheck(record?.format === 'one-local-checkpoint', 'Invalid checkpoint format');
  const r = new ProductRuntime({ seed: false });
  r.load(record.portable, { local: true });
  restoreEmbodiment(r.adapter, record, r.core.time);
  const dormant = record.dormant ?? {};
  journalCheck(
    dormant && typeof dormant === 'object' && !Array.isArray(dormant),
    'Invalid dormant bodies',
  );
  for (const [kind, state] of Object.entries(dormant)) {
    journalCheck(
      Object.hasOwn(DEVICE_PROFILES, kind) && kind !== r.adapter.kind,
      'Invalid dormant body',
    );
    const a = new SimDevice(kind);
    restoreEmbodiment(a, state, r.core.time);
    r.dormant.set(kind, captureEmbodiment(a));
  }
  r.requestReceipts = receiptCheck(record.requestReceipts ?? []);
  r.core.attach(r.adapter);
  return r;
}
const cpMax = 2_000_000;
export class CheckpointJournal {
  constructor(storage, key = 'companion-one-development') {
    this.storage = storage;
    this.key = key;
  }
  entries() {
    const valid = [];
    for (let slot = 0; slot < 2; slot++) {
      try {
        const raw = this.storage.getItem(`${this.key}:${slot}`);
        if (!raw || raw.length > cpMax) continue;
        const e = JSON.parse(raw);
        if (Number.isSafeInteger(e.generation) && e.generation >= 0 && e.record)
          valid.push({ ...e, slot });
      } catch {}
    }
    return valid.sort((a, b) => b.generation - a.generation);
  }
  write(r) {
    const entries = this.entries(),
      generation = (entries[0]?.generation ?? -1) + 1;
    let lastValid = null;
    for (const e of entries) {
      try {
        restoreCheckpoint(e.record);
        lastValid = e;
        break;
      } catch {}
    }
    const slot = lastValid ? 1 - lastValid.slot : generation % 2;
    journalCheck(Number.isSafeInteger(generation), 'Checkpoint generation exhausted');
    const record = captureCheckpoint(r);
    restoreCheckpoint(record);
    const text = JSON.stringify({ generation, record });
    journalCheck(text.length <= cpMax, 'Checkpoint exceeds local limit');
    this.storage.setItem(`${this.key}:${slot}`, text);
    return generation;
  }
  restore() {
    for (const e of this.entries()) {
      try {
        return { runtime: restoreCheckpoint(e.record), generation: e.generation };
      } catch {}
    }
    return null;
  }
  clear() {
    for (let slot = 0; slot < 2; slot++) this.storage.removeItem(`${this.key}:${slot}`);
  }
}
