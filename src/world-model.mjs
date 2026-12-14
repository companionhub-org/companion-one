// Device-neutral ground-plane observation contract and belief map. No simulator imports.
// Coordinates are in a locally registered environment frame, metres. No claim of SLAM.
const wmFinite = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.z);
export class WorldBelief {
  constructor({ environment, cell = 0.25, ttl = 15, maxCells = 12000 } = {}) {
    if (
      typeof environment !== 'string' ||
      !Number.isFinite(cell) ||
      cell <= 0 ||
      !Number.isFinite(ttl) ||
      ttl <= 0 ||
      !Number.isSafeInteger(maxCells) ||
      maxCells < 1
    )
      throw Error('Invalid belief settings');
    this.environment = environment;
    this.cell = cell;
    this.ttl = ttl;
    this.maxCells = maxCells;
    this.cells = new Map();
    this.entities = new Map();
    this.lastFrame = null;
    this.pose = null;
    this.visibleIds = new Set();
    this.time = 0;
  }
  key(p) {
    return `${Math.floor(p.x / this.cell)},${Math.floor(p.z / this.cell)}`;
  }
  center(key) {
    const [x, z] = key.split(',').map(Number);
    return { x: (x + 0.5) * this.cell, z: (z + 0.5) * this.cell };
  }
  ingest(frame) {
    if (
      !frame ||
      frame.environment !== this.environment ||
      !wmFinite(frame.pose) ||
      !Number.isFinite(frame.time) ||
      frame.time < this.time ||
      !Number.isSafeInteger(frame.sequence) ||
      frame.sequence < 0 ||
      !Array.isArray(frame.rays) ||
      !Array.isArray(frame.entities) ||
      frame.rays.length > 720 ||
      frame.entities.length > 200 ||
      frame.entities.some(
        (e) =>
          !e ||
          typeof e.id !== 'string' ||
          !wmFinite(e.position) ||
          !Number.isFinite(e.confidence) ||
          e.confidence < 0 ||
          e.confidence > 1,
      ) ||
      frame.rays.some(
        (r) =>
          !r ||
          !Number.isFinite(r.angle) ||
          !Number.isFinite(r.distance) ||
          r.distance < 0 ||
          r.distance > 30 ||
          typeof r.hit !== 'boolean',
      )
    )
      throw Error('Invalid observation frame');
    if (this.lastFrame !== null && frame.sequence <= this.lastFrame) return false;
    this.lastFrame = frame.sequence;
    this.time = frame.time;
    this.pose = { ...frame.pose };
    this.visibleIds = new Set(frame.entities.map((e) => e.id));
    const evidence = new Map();
    const mark = (p, occupied) => {
      const k = this.key(p);
      if (occupied || !evidence.has(k)) evidence.set(k, occupied);
    };
    for (const r of frame.rays) {
      const dx = Math.cos(r.angle),
        dz = Math.sin(r.angle);
      const at = (d) => ({ x: frame.pose.x + dx * d, z: frame.pose.z + dz * d });
      const freeEnd = Math.max(0, r.distance - (r.hit ? this.cell * 0.8 : 0));
      for (let d = 0; d < freeEnd; d += this.cell * 0.4) mark(at(d), false);
      if (r.hit) mark(at(r.distance + 0.015), true);
    }
    for (const [k, occupied] of evidence) {
      const prev = this.cells.get(k);
      let odds = prev?.odds ?? 0; // recent contradictory evidence can overturn an earlier map cell.
      if (prev && Math.sign(odds) !== (occupied ? 1 : -1)) odds *= 0.25;
      odds = Math.max(-4, Math.min(4, odds + (occupied ? 1.4 : -0.85)));
      this.cells.delete(k);
      this.cells.set(k, { odds, time: frame.time });
    }
    while (this.cells.size > this.maxCells) this.cells.delete(this.cells.keys().next().value);
    for (const e of frame.entities) {
      const prev = this.entities.get(e.id);
      this.entities.set(e.id, {
        id: e.id,
        position: { ...e.position },
        confidence: e.confidence,
        solid: e.solid === true,
        lastSeen: frame.time,
        status: 'visible',
        observations: (prev?.observations ?? 0) + 1,
        changes:
          (prev?.changes ?? 0) +
          (prev && Math.hypot(prev.position.x - e.position.x, prev.position.z - e.position.z) > 0.25
            ? 1
            : 0),
      });
    }
    for (const e of this.entities.values())
      if (!this.visibleIds.has(e.id)) {
        // Do not infer absence just because a detector missed a target. Require explicit free-space evidence.
        // Only solid object centres are tested; a non-solid user/dock may not appear in range returns.
        if (
          e.status === 'contradicted' ||
          (e.solid && evidence.get(this.key(e.position)) === false)
        ) {
          e.status = 'contradicted';
        } else e.status = frame.time - e.lastSeen > this.ttl ? 'stale' : 'remembered';
      }
    return true;
  }
  get(id) {
    const e = this.entities.get(id);
    return e ? { ...e, position: { ...e.position } } : null;
  }
  cellState(key) {
    const c = this.cells.get(key);
    if (!c || this.time - c.time > this.ttl * 4) return 'unknown';
    return c.odds >= 0.65 ? 'occupied' : c.odds <= -0.65 ? 'free' : 'uncertain';
  }
  snapshot() {
    return {
      environment: this.environment,
      time: this.time,
      pose: this.pose ? { ...this.pose } : null,
      cell: this.cell,
      cells: [...this.cells.keys()].map((k) => ({
        key: k,
        ...this.center(k),
        state: this.cellState(k),
      })),
      entities: [...this.entities.keys()].map((k) => this.get(k)),
    };
  }
}
