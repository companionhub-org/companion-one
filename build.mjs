import { readFileSync, writeFileSync } from 'node:fs';
import { DROP_MAT } from './src/simulation.mjs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

// These pages inline a fixed set of modules with named imports only.
function bundle(paths) {
  return paths
    .map((path) =>
      read(path)
        .replace(/^import\s*\{[^}]*\}\s*from\s*['"][^'"\n]+['"];?/gm, '')
        .replace(/^export /gm, ''),
    )
    .join('\n');
}

function render(page, template, code, marker = '/*__BUNDLE__*/') {
  if (!template.includes(marker)) throw Error('Missing script marker in ' + page);
  writeFileSync(
    new URL(page, import.meta.url),
    template.replace(marker, () => code),
  );
}

const coreModules = [
  'src/learning.mjs',
  'src/behavior.mjs',
  'src/cognition.mjs',
  'src/memory.mjs',
  'src/routines.mjs',
  'src/habits.mjs',
  'src/core.mjs',
];

const modules = [
  'src/protocol.mjs',
  ...coreModules,
  'src/simulation.mjs',
  'src/articulation.mjs',
  'src/physics.mjs',
  'src/world-model.mjs',
  'src/navigation.mjs',
  'src/vision.mjs',
  'src/virtual-camera.mjs',
  'src/sensors.mjs',
  'src/localization.mjs',
  'src/scan-matching.mjs',
  'src/device.mjs',
  'src/embodiment-state.mjs',
  'src/product.mjs',
  'src/reasoning.mjs',
  'src/dialogue.mjs',
  'src/language-provider.mjs',
  'src/checkpoint.mjs',
  'web/world3d.mjs',
  'web/ui.mjs',
];
const template = read('web/template.html');
render('index.html', template, bundle(modules));

// The live page gets its state from the server.
const style = template.match(/<style>([\s\S]*?)<\/style>/)[1];
const live = read('web/live-template.html').replace('/*__STYLE__*/', () => style);
render(
  'live.html',
  live,
  'const DROP_MAT = ' +
    JSON.stringify(DROP_MAT) +
    ';\n' +
    bundle(['web/world3d.mjs', 'web/voice.mjs', 'web/live.mjs']),
);

const lab = [...coreModules, 'web/learning-lab-ui.mjs'];
render('learning-lab.html', read('web/learning-lab-template.html'), bundle(lab), '/*__LAB__*/');
