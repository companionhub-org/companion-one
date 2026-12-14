// Local physical state only; no identity, memory, goals or permissions of other bodies.
import { SimWorld, distance } from './simulation.mjs';
const cpCheck = (ok, msg) => {
  if (!ok) throw Error(msg);
};
const cpNum = (x, min, max) => Number.isFinite(x) && x >= min && x <= max;
const cpPoint = (p) => p && cpNum(p.x, -4.7, 4.7) && cpNum(p.z, -3.4, 3.4);
const cpBool = (x) => typeof x === 'boolean';
export function captureEmbodiment(a) {
  const b = a.body,
    w = a.world;
  return {
    world: {
      user: { ...w.user },
      present: w.present,
      obstacle: w.obstacle,
      crate: { x: w.crate.x, z: w.crate.z },
      cube: { ...w.cube },
    },
    body: {
      pose: { ...b.pose },
      heading: b.heading,
      energy: b.energy,
      fallen: b.fallen,
      pitch: b.pitch,
      roll: b.roll,
      actuatorFault: b.actuatorFault,
    },
    localization: a.localizer.snapshot(),
    atlas: a.atlas.snapshot(),
    settings: {
      visionMode: a.visionMode,
      scanMatching: a.scanMatching,
      sensorNoise: a.sensorNoise,
      speechFault: a.speechFault,
      disabled: [...a.disabled],
      denied: [...a.denied],
    },
  };
}
export function restoreEmbodiment(a, record, time) {
  const b = a.body,
    w = record?.world,
    p = record?.body,
    s = record?.settings;
  cpCheck(
    w &&
      p &&
      s &&
      cpPoint(w.user) &&
      cpPoint(w.crate) &&
      cpPoint(w.cube) &&
      cpBool(w.cube.held) &&
      cpBool(w.present) &&
      cpBool(w.obstacle),
    'Invalid saved environment',
  );
  cpCheck(
    cpPoint(p.pose) &&
      cpNum(p.energy, 0, 100) &&
      cpNum(p.heading, -Math.PI, Math.PI) &&
      cpNum(p.pitch, -1.3, 1.3) &&
      cpNum(p.roll, -1.3, 1.3) &&
      cpBool(p.fallen) &&
      cpBool(p.actuatorFault),
    'Invalid saved body',
  );
  cpCheck(
    (s.visionMode === undefined || ['reference', 'rgbd'].includes(s.visionMode)) &&
      (s.scanMatching === undefined || cpBool(s.scanMatching)) &&
      cpBool(s.sensorNoise) &&
      cpBool(s.speechFault) &&
      [s.disabled, s.denied].every(
        (l) =>
          Array.isArray(l) &&
          l.every((x) => a.profile.capabilities.includes(x)) &&
          new Set(l).size === l.length,
      ),
    'Invalid saved settings',
  );
  cpCheck(
    !w.cube.held || (a.kind === 'mobile' && distance(w.cube, p.pose) < 0.001),
    'Invalid held object',
  );
  const world = new SimWorld();
  world.user = { x: w.user.x, z: w.user.z };
  world.present = w.present;
  world.obstacle = w.obstacle;
  Object.assign(world.crate, { x: w.crate.x, z: w.crate.z, vx: 0, vz: 0 });
  world.cube = { x: w.cube.x, z: w.cube.z, held: w.cube.held };
  cpCheck(
    world.clear(p.pose) && world.clear(w.cube, 0.13) && world.clear(w.user, 0.24),
    'Invalid saved geometry',
  );
  a.world = world;
  b.world = world;
  Object.assign(b, {
    pose: { x: p.pose.x, z: p.pose.z },
    heading: p.heading,
    energy: p.energy,
    fallen: p.fallen,
    pitch: p.pitch,
    roll: p.roll,
    actuatorFault: p.actuatorFault,
  });
  b.cancel();
  a.disabled = new Set(s.disabled);
  a.denied = new Set(s.denied);
  a.sensorNoise = s.sensorNoise;
  a.visionMode = s.visionMode ?? a.visionMode;
  a.scanMatching = s.scanMatching ?? false;
  a.speechFault = s.speechFault;
  a.time = time;
  a.resetLocalization();
  if (record.localization !== undefined) a.localizer.restore(record.localization, time);
  if (record.atlas !== undefined) a.atlas.restore(record.atlas);
  // Rebuild transient route, velocity, action and sensor evidence.
  return a;
}
