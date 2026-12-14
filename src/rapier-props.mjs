// Node-only optional WASM backend; no dependency from Core or the standalone browser.
import { ROOM_BOUNDS, FIXTURES } from './simulation.mjs';
const HEIGHT = 0.68,
  SKIN = 0.012;
export async function loadRapierPropFactory() {
  let R;
  try {
    const module = await import('@dimforge/rapier3d-compat');
    R = module.default ?? module;
    await R.init();
  } catch (e) {
    throw Error(
      'Rapier initialization failed. Install the pinned dependency with npm run physics:install; no fallback was selected.',
      { cause: e },
    );
  }
  return () => new RapierProps(R);
}
export class RapierProps {
  constructor(R) {
    this.R = R;
    this.closed = false;
    this.world = new R.World({ x: 0, y: -9.81, z: 0 });
    try {
      const b = ROOM_BOUNDS,
        cx = (b.minX + b.maxX) / 2,
        cz = (b.minZ + b.maxZ) / 2,
        hx = (b.maxX - b.minX) / 2,
        hz = (b.maxZ - b.minZ) / 2;
      this.box(cx, -0.1, cz, hx + 0.2, 0.1, hz + 0.2, 0.18);
      this.box(b.minX - 0.1, 1, cz, 0.1, 1, hz + 0.2);
      this.box(b.maxX + 0.1, 1, cz, 0.1, 1, hz + 0.2);
      this.box(cx, 1, b.minZ - 0.1, hx + 0.2, 1, 0.1);
      this.box(cx, 1, b.maxZ + 0.1, hx + 0.2, 1, 0.1);
      for (const f of FIXTURES) this.box(f.x, 1, f.z, f.w / 2 + SKIN, 1, f.d / 2 + SKIN);
      this.proxy = this.world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(0, 0.5, 0));
      this.world.createCollider(R.ColliderDesc.cuboid(0.43 + SKIN, 0.5, 0.43 + SKIN), this.proxy);
      this.crate = null;
    } catch (e) {
      this.close();
      throw e;
    }
  }
  box(x, y, z, hx, hy, hz, friction = 0.18) {
    this.world.createCollider(
      this.R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(friction),
    );
  }
  reset() {
    if (this.crate) {
      this.world.removeRigidBody(this.crate);
      this.crate = null;
    }
    this.last = null;
  }
  step({ crate, body, dt }) {
    if (this.closed) throw Error('Physics backend closed');
    const R = this.R;
    if (!this.crate) {
      this.crate = this.world.createRigidBody(
        R.RigidBodyDesc.dynamic()
          .setTranslation(crate.x, HEIGHT / 2, crate.z)
          .lockRotations()
          .setCcdEnabled(true)
          .setLinearDamping(0.1),
      );
      this.world.createCollider(
        R.ColliderDesc.cuboid(crate.w / 2, HEIGHT / 2, crate.d / 2)
          .setMass(crate.mass)
          .setFriction(0.18)
          .setRestitution(0),
        this.crate,
      );
    }
    // The planar controller still owns robot motion; it is a static conservative proxy for this interval.
    this.proxy.setTranslation({ x: body?.x ?? 100, y: 0.5, z: body?.z ?? 100 }, true);
    if (this.last && (crate.x !== this.last.x || crate.z !== this.last.z))
      this.crate.setTranslation({ x: crate.x, y: HEIGHT / 2, z: crate.z }, true);
    if (!this.last || crate.vx !== this.last.vx || crate.vz !== this.last.vz)
      this.crate.setLinvel({ x: crate.vx, y: 0, z: crate.vz }, true);
    const n = Math.ceil(dt * 120);
    this.world.timestep = dt / n;
    for (let i = 0; i < n; i++) this.world.step();
    const p = this.crate.translation(),
      v = this.crate.linvel();
    if (![p.x, p.y, p.z, v.x, v.y, v.z].every(Number.isFinite))
      throw Error('Non-finite Rapier state');
    if (Math.abs(p.y - HEIGHT / 2) > 0.08) throw Error('Crate left supported floor');
    return (this.last = { x: p.x, z: p.z, vx: v.x, vz: v.z });
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    this.world.free();
  }
}
