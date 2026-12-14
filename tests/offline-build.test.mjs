import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Script } from 'node:vm';
import assert from 'node:assert/strict';

test('offline pages compile with multiline imports and formatted constants', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'one-build-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  for (const path of ['src', 'web', 'build.mjs']) {
    cpSync(new URL('../' + path, import.meta.url), join(cwd, path), { recursive: true });
  }
  const edit = (file, pattern, value) => {
    const path = join(cwd, 'src', file);
    writeFileSync(path, readFileSync(path, 'utf8').replace(pattern, value));
  };
  edit('core.mjs', /import\s*\{/, 'import {\n');
  edit('simulation.mjs', /const DROP_MAT\s*=/, 'const DROP_MAT  = ');
  execFileSync(process.execPath, ['build.mjs'], { cwd });
  for (const page of ['index.html', 'live.html', 'learning-lab.html']) {
    const html = readFileSync(join(cwd, page), 'utf8');
    const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)];
    assert.ok(scripts.length);
    for (const [, code] of scripts) new Script(code, { filename: page });
  }
});
