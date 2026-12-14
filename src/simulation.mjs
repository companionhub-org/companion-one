// Ground-plane kinematic environment in metres. No cognition dependencies.
export const ROOM_BOUNDS = { minX: -4.7, maxX: 4.7, minZ: -3.4, maxZ: 3.4 };
export const FIXTURES = [
  { id: 'desk', x: -1.6, z: -2.45, w: 2.45, d: 1.1 },
  { id: 'shelf', x: -4.48, z: -0.8, w: 0.83, d: 1.15 },
  { id: 'plant', x: 4.35, z: -2.8, w: 0.57, d: 0.57 },
];
export const BARRIER = { id: 'crate', x: -0.15, z: 0.1, w: 0.78, d: 0.98 };
export const DROP_MAT = { x: 1.8, z: 2.45 };
export const DOCK = { x: -3.5, z: -2.368 };
export const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const R = 0.43;
const copy = (p) => ({ ...p });
export class SimWorld {
  constructor() {
    this.user = { x: 3, z: -0.148 };
    this.present = true;
    this.obstacle = false;
    this.revision = 0;
    this.crate = { ...BARRIER, vx: 0, vz: 0, mass: 2.4 };
    this.cube = { x: -1.15, z: 1.5, held: false };
    this.propPhysics = null;
  }
  attachPropPhysics(backend) {
    if (this.propPhysics) throw Error('Physics backend already attached');
    if (!backend || !['step', 'reset', 'close'].every((k) => typeof backend[k] === 'function'))
      throw Error('Invalid prop physics backend');
    this.propPhysics = backend;
  }
  detachPropPhysics() {
    const backend = this.propPhysics;
    this.propPhysics = null;
    backend?.close();
  }
  get obstacles() {
    return this.obstacle ? [...FIXTURES, this.crate] : FIXTURES;
  }
  clear(p, r = R) {
    const b = ROOM_BOUNDS;
    return (
      p.x >= b.minX + r &&
      p.x <= b.maxX - r &&
      p.z >= b.minZ + r &&
      p.z <= b.maxZ - r &&
      !this.obstacles.some(
        (o) => Math.abs(p.x - o.x) < o.w / 2 + r && Math.abs(p.z - o.z) < o.d / 2 + r,
      )
    );
  }
  segment(a, b, r = R) {
    const n = Math.max(1, Math.ceil(distance(a, b) / 0.06));
    for (let i = 0; i <= n; i++)
      if (!this.clear({ x: a.x + ((b.x - a.x) * i) / n, z: a.z + ((b.z - a.z) * i) / n }, r))
        return false;
    return true;
  }
  visible(a, b, range = 4.2) {
    return distance(a, b) <= range && this.segment(a, b, 0.015);
  }
  landmarks(p) {
    return this.obstacles
      .filter((o) => {
        const d = distance(p, o);
        if (d > 4.2 || d === 0) return false; // cast towards the first visible surface, not through the object.
        const dx = p.x - o.x,
          dz = p.z - o.z,
          edge = 1 / Math.max(Math.abs(dx) / (o.w / 2 + 0.04), Math.abs(dz) / (o.d / 2 + 0.04));
        const q = { x: o.x + dx * edge, z: o.z + dz * edge };
        return this.segment(p, q, 0.015);
      })
      .map((o) => ({ id: o.id, x: o.x, z: o.z }));
  }

  setBarrier(on, body) {
    if (
      on &&
      Math.abs(body.x - this.crate.x) < this.crate.w / 2 + R &&
      Math.abs(body.z - this.crate.z) < this.crate.d / 2 + R
    )
      return false;
    this.obstacle = !!on;
    if (!on) {
      this.crate.vx = this.crate.vz = 0;
      this.propPhysics?.reset();
    }
    this.revision++;
    return true;
  }
  // Planar dynamic prop: impulse, friction, swept contact with static fixtures and robot.
  impulseCrate(ix, iz) {
    if (!this.obstacle || ![ix, iz].every(Number.isFinite)) return false;
    const mag = Math.hypot(ix, iz),
      scale = mag > 4 ? 4 / mag : 1;
    this.crate.vx = clamp(this.crate.vx + (ix * scale) / this.crate.mass, -2, 2);
    this.crate.vz = clamp(this.crate.vz + (iz * scale) / this.crate.mass, -2, 2);
    return true;
  }
  advanceProps(dt, body) {
    if (!Number.isFinite(dt) || dt < 0 || dt > 1) throw Error('Invalid prop timestep');
    if (!this.obstacle || dt === 0) return;
    if (this.propPhysics) {
      this.advanceExternalProps(dt, body);
      return;
    }
    const c = this.crate,
      n = Math.ceil(dt * 120),
      h = dt / n;
    const clear = (x, z) =>
      x - c.w / 2 >= ROOM_BOUNDS.minX &&
      x + c.w / 2 <= ROOM_BOUNDS.maxX &&
      z - c.d / 2 >= ROOM_BOUNDS.minZ &&
      z + c.d / 2 <= ROOM_BOUNDS.maxZ &&
      !FIXTURES.some(
        (o) => Math.abs(x - o.x) < (c.w + o.w) / 2 && Math.abs(z - o.z) < (c.d + o.d) / 2,
      ) &&
      (!body || Math.abs(x - body.x) >= c.w / 2 + R || Math.abs(z - body.z) >= c.d / 2 + R);
    for (let i = 0; i < n; i++) {
      const v = Math.hypot(c.vx, c.vz);
      if (v < 1e-5) {
        c.vx = c.vz = 0;
        break;
      }
      const k = Math.max(0, 1 - (1.15 * h) / v);
      c.vx *= k;
      c.vz *= k;
      const x = c.x + c.vx * h,
        z = c.z + c.vz * h;
      if (clear(x, z)) {
        if (x !== c.x || z !== c.z) {
          c.x = x;
          c.z = z;
          this.revision++;
        }
      } else {
        c.vx = c.vz = 0;
        break;
      }
    }
  }
  // External solver is authoritative for accepted prop motion. Keep the existing planar safety envelope.
  advanceExternalProps(dt, body) {
    const c = this.crate;
    const next = this.propPhysics.step({ crate: { ...c }, body: body ? { ...body } : null, dt });
    if (!next || !['x', 'z', 'vx', 'vz'].every((k) => Number.isFinite(next[k])))
      throw Error('Invalid prop physics result');
    const b = ROOM_BOUNDS,
      overlap = (p, r) =>
        p && Math.abs(next.x - p.x) < c.w / 2 + r && Math.abs(next.z - p.z) < c.d / 2 + r;
    const invalid =
      next.x - c.w / 2 < b.minX ||
      next.x + c.w / 2 > b.maxX ||
      next.z - c.d / 2 < b.minZ ||
      next.z + c.d / 2 > b.maxZ ||
      FIXTURES.some(
        (o) => Math.abs(next.x - o.x) < (c.w + o.w) / 2 && Math.abs(next.z - o.z) < (c.d + o.d) / 2,
      ) ||
      overlap(body, R) ||
      overlap(this.user, 0.24) ||
      overlap(this.cube, 0.13);
    // Solver tolerance must not invalidate the existing checkpoint/navigation geometry.
    if (invalid) {
      this.propPhysics.reset();
      c.vx = c.vz = 0;
      return;
    }
    if (next.x !== c.x || next.z !== c.z) this.revision++;
    Object.assign(c, { x: next.x, z: next.z, vx: next.vx, vz: next.vz });
  }
  setUser(p) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.z) || !this.clear(p, 0.24)) return false;
    this.user = copy(p);
    this.revision++;
    return true;
  }
  // A* on 25 cm occupancy grid, with swept collision checks and no diagonal corner cutting.
  route(start, target) {
    if (!this.clear(start) || !this.clear(target)) return null;
    if (this.segment(start, target)) return [copy(target)];
    const step = 0.25,
      origin = { x: -4.25, z: -2.95 },
      W = 35,
      H = 24;
    const point = (i, j) => ({ x: origin.x + i * step, z: origin.z + j * step });
    const id = (i, j) => j * W + i;
    const anchors = (p) => {
      let arr = [];
      for (let j = 0; j < H; j++)
        for (let i = 0; i < W; i++) {
          const q = point(i, j),
            d = distance(p, q);
          if (d < 0.6 && this.clear(q) && this.segment(p, q)) arr.push({ i, j, d });
        }
      return arr.sort((a, b) => a.d - b.d);
    };
    const starts = anchors(start),
      ends = anchors(target);
    if (!starts.length || !ends.length) return null;
    const dest = new Map(ends.map((e) => [id(e.i, e.j), e.d]));
    const open = starts.map((e) => ({
        ...e,
        g: e.d,
        f: e.d + distance(point(e.i, e.j), target),
        path: [point(e.i, e.j)],
      })),
      best = new Map();
    let bestEnd = null;
    while (open.length) {
      open.sort((a, b) => a.f - b.f);
      const n = open.shift(),
        k = id(n.i, n.j);
      if (bestEnd && n.f >= bestEnd.cost) break;
      if ((best.get(k) ?? Infinity) <= n.g) continue;
      best.set(k, n.g);
      if (dest.has(k)) {
        const cost = n.g + dest.get(k);
        if (!bestEnd || cost < bestEnd.cost) bestEnd = { cost, path: [...n.path, copy(target)] };
      }
      for (const [di, dj] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ]) {
        let i = n.i + di,
          j = n.j + dj;
        if (i < 0 || i >= W || j < 0 || j >= H) continue;
        const q = point(i, j),
          p = point(n.i, n.j),
          g = n.g + distance(p, q);
        if (g >= (best.get(id(i, j)) ?? Infinity) || !this.segment(p, q)) continue;
        open.push({ i, j, g, f: g + distance(q, target), path: [...n.path, q] });
      }
    }
    if (!bestEnd) return null;
    const result = [];
    let pos = start,
      remaining = bestEnd.path;
    while (remaining.length) {
      let j = remaining.length - 1;
      while (j > 0 && !this.segment(pos, remaining[j])) j--;
      pos = remaining[j];
      result.push(pos);
      remaining = remaining.slice(j + 1);
    }
    return result;
  }
}
export class KinematicBody {
  constructor(world, { position = { x: -2.8, z: 1.628 }, speed = 0.95, energy = 72 } = {}) {
    this.world = world;
    this.pose = copy(position);
    this.speed = speed;
    this.energy = energy;
    this.heading = 0;
    this.velocity = 0;
    this.route = [];
    this.target = null;
    this.routeRevision = -1;
    this.travel = 0;
  }
  cancel() {
    this.route = [];
    this.target = null;
    this.velocity = 0;
  }
  drive(target) {
    if (this.energy <= 0) {
      this.cancel();
      return 'depleted';
    }
    if (
      !this.target ||
      distance(this.target, target) > 0.12 ||
      this.routeRevision !== this.world.revision
    ) {
      this.route = this.world.route(this.pose, target);
      this.target = copy(target);
      this.routeRevision = this.world.revision;
      if (!this.route) {
        this.cancel();
        return 'no_route';
      }
    }
    if (!this.route.length) return distance(this.pose, target) < 0.13 ? 'arrived' : 'no_route';
    return 'moving';
  }
  advance(dt) {
    this.velocity = 0;
    if (!this.route.length || this.energy <= 0) return;
    let remaining = this.speed * dt;
    while (remaining > 1e-7 && this.route.length) {
      const q = this.route[0],
        d = distance(this.pose, q);
      if (d < 1e-7) {
        this.route.shift();
        continue;
      }
      const move = Math.min(d, remaining),
        dx = q.x - this.pose.x,
        dz = q.z - this.pose.z,
        next = { x: this.pose.x + (dx / d) * move, z: this.pose.z + (dz / d) * move };
      if (!this.world.segment(this.pose, next)) {
        this.cancel();
        return;
      }
      this.heading = Math.atan2(dx, dz);
      this.pose = next;
      remaining -= move;
      this.travel += move;
      this.energy = clamp(this.energy - move * 0.85, 0, 100);
      this.velocity = move / dt;
      if (move >= d - 1e-7) this.route.shift();
      if (this.energy <= 0) {
        this.cancel();
        return;
      }
    }
  }
}
