// Belief-only route planning. No simulator/world imports; coordinates are metres.
// Unknown/uncertain centre cells are not traversable. Inflate observed occupied cells.
const navDistance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const navFinite = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.z);
const navNeighbors = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
];
export class BeliefNavigator {
  constructor(belief, { radius = 0.43 } = {}) {
    if (!Number.isFinite(radius) || radius <= 0 || radius > 2) throw Error('Invalid footprint');
    this.belief = belief;
    this.radius = radius;
    this.frame = null;
    this.free = new Set();
    this.occupied = new Set();
    this.target = null;
    this.mode = 'idle';
    this.plans = 0;
    this.graph = null;
    this.grid = belief.cell / 2;
    this.clearCache = new Map();
  }
  refresh() {
    const b = this.belief;
    if (this.frame === b.lastFrame) return;
    this.frame = b.lastFrame;
    this.free = new Set();
    this.occupied = new Set();
    for (const k of b.cells.keys()) {
      const s = b.cellState(k);
      if (s === 'free') this.free.add(k);
      else if (s === 'occupied') this.occupied.add(k);
    }
    this.graph = null;
    this.clearCache.clear();
  }
  center(k) {
    const [x, z] = k.split(',').map(Number);
    return { x: (x + 0.5) * this.grid, z: (z + 0.5) * this.grid };
  }
  nodeClear(k) {
    if (!this.clearCache.has(k)) this.clearCache.set(k, this.clear(this.center(k)));
    return this.clearCache.get(k);
  }
  // Footprint clearance against measured occupied cells, conservative square-cell geometry.
  clear(p) {
    this.refresh();
    if (!navFinite(p) || !this.free.has(this.belief.key(p))) return false;
    const s = this.belief.cell,
      r = this.radius,
      n = Math.ceil(r / s) + 1,
      i = Math.floor(p.x / s),
      j = Math.floor(p.z / s);
    for (let x = i - n; x <= i + n; x++)
      for (let z = j - n; z <= j + n; z++) {
        if (!this.occupied.has(`${x},${z}`)) continue;
        const dx = Math.max(x * s - p.x, 0, p.x - (x + 1) * s),
          dz = Math.max(z * s - p.z, 0, p.z - (z + 1) * s);
        if (Math.hypot(dx, dz) < r - 1e-9) return false;
      }
    return true;
  }
  segment(a, b) {
    if (!navFinite(a) || !navFinite(b) || !this.clear(b)) return false;
    const n = Math.max(1, Math.ceil(navDistance(a, b) / (this.belief.cell * 0.25)));
    for (let i = 1; i <= n; i++) {
      const q = { x: a.x + ((b.x - a.x) * i) / n, z: a.z + ((b.z - a.z) * i) / n };
      if (!this.clear(q)) return false;
    }
    return true;
  }
  // Dijkstra over the observed free component; direct edges and diagonal checks are swept.
  reachable(start) {
    this.refresh();
    const b = this.belief,
      s = this.grid;
    if (this.graph && navDistance(this.graph.start, start) < 1e-8) return this.graph;
    const nodes = new Map(),
      queue = [];
    const add = (k, g, prev) => {
      if ((nodes.get(k)?.g ?? Infinity) <= g) return;
      nodes.set(k, { g, prev });
      queue.push({ k, g });
    };
    const ix = Math.floor(start.x / s),
      iz = Math.floor(start.z / s);
    for (let x = ix - 2; x <= ix + 2; x++)
      for (let z = iz - 2; z <= iz + 2; z++) {
        const k = `${x},${z}`,
          p = this.center(k);
        if (navDistance(start, p) <= s * 2 && this.nodeClear(k) && this.segment(start, p))
          add(k, navDistance(start, p), null);
      }
    while (queue.length) {
      queue.sort((a, b) => b.g - a.g);
      const { k, g } = queue.pop();
      if (g !== nodes.get(k).g) continue;
      const [i, j] = k.split(',').map(Number),
        p = this.center(k);
      for (const [di, dj] of navNeighbors) {
        const key = `${i + di},${j + dj}`;
        if (!this.nodeClear(key)) continue;
        if (di && dj && (!this.nodeClear(`${i + di},${j}`) || !this.nodeClear(`${i},${j + dj}`)))
          continue;
        const q = this.center(key),
          cost = g + navDistance(p, q);
        if (cost >= (nodes.get(key)?.g ?? Infinity) || !this.segment(p, q)) continue;
        add(key, cost, k);
      }
    }
    return (this.graph = { start: { ...start }, nodes });
  }
  path(start, key, nodes, end) {
    const out = [];
    for (let k = key; k !== null; k = nodes.get(k).prev) out.push(this.center(k));
    out.reverse();
    if (end) out.push({ ...end });
    let p = start;
    const smooth = [];
    while (out.length) {
      let j = out.length - 1;
      while (j > 0 && !this.segment(p, out[j])) j--;
      p = out[j];
      smooth.push(p);
      out.splice(0, j + 1);
    }
    return smooth;
  }
  plan(start, target, { partial = true } = {}) {
    if (!navFinite(start) || !navFinite(target)) return null;
    this.refresh();
    if (this.segment(start, target)) return { route: [{ ...target }], partial: false };
    const { nodes } = this.reachable(start),
      b = this.belief;
    let best = null,
      progress = null;
    const initial = navDistance(start, target);
    for (const [k, n] of nodes) {
      const p = this.center(k),
        d = navDistance(p, target);
      if (d < b.cell * 2.2 && this.segment(p, target) && (!best || n.g + d < best.score))
        best = { k, score: n.g + d };
      if (d < initial - 0.25 && (!progress || d + 0.08 * n.g < progress.score))
        progress = { k, score: d + 0.08 * n.g };
    }
    if (best) return { route: this.path(start, best.k, nodes, target), partial: false };
    if (partial && progress) return { route: this.path(start, progress.k, nodes), partial: true };
    return null;
  }
  // Choose a reachable observation viewpoint, not a preconfigured room waypoint.
  viewpoint(start, visited = [], hint = null) {
    const { nodes } = this.reachable(start),
      b = this.belief;
    let best = null;
    for (const [k, n] of nodes) {
      const p = this.center(k),
        d = navDistance(start, p);
      if (d < 1.05 || visited.some((v) => navDistance(v, p) < 1.15)) continue;
      const [i, j] = b.key(p).split(',').map(Number);
      let unseen = 0;
      for (let x = i - 4; x <= i + 4; x++)
        for (let z = j - 4; z <= j + 4; z++) {
          if (Math.hypot(x - i, z - j) > 4) continue;
          if (b.cellState(`${x},${z}`) === 'unknown') unseen++;
        }
      const score =
        (hint ? -navDistance(p, hint) * 2 : 0) + unseen * 0.1 + Math.min(d, 3) * 0.45 - n.g * 0.13;
      if (!best || score > best.score) best = { p, score };
    }
    return best?.p ?? null;
  }
  routeValid(body) {
    let prev = body.pose;
    return (
      body.route.length > 0 &&
      body.route.every((p) => {
        const ok = this.segment(prev, p);
        prev = p;
        return ok;
      })
    );
  }
  // Route execution consumes only observation-derived path. Collision interlock belongs to body.
  drive(body, target, { rangeAvailable = true } = {}) {
    if (!rangeAvailable) {
      body.cancel();
      this.mode = 'range_unavailable';
      return this.mode;
    }
    if (!navFinite(target)) {
      body.cancel();
      this.mode = 'invalid_target';
      return this.mode;
    }
    if (body.energy <= 0) {
      body.cancel();
      return 'depleted';
    }
    if (body.fallen) return 'body_unstable';
    if (body.actuatorFault) return 'actuator_fault';
    if (body.model === 'fixed') return 'immobile';
    if (navDistance(body.pose, target) < 0.1) {
      body.cancel();
      this.mode = 'arrived';
      return 'arrived';
    }
    const unchanged = this.target && navDistance(this.target, target) < 0.1;
    const valid = this.routeValid(body);
    if (unchanged && valid) return 'moving';
    const plan = this.plan(body.pose, target);
    body.cancel();
    this.target = { ...target };
    this.plans++;
    if (!plan) {
      this.mode = 'no_route';
      return 'no_route';
    }
    body.route = plan.route;
    body.target = { ...target };
    this.mode = plan.partial ? 'partial' : 'mapped';
    return 'moving';
  }
}
