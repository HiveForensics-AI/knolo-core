import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const scriptPath = path.join(here, 'generate-seed.mjs');

test('generate-seed.mjs passes syntax check and enforces Windows-safe npm & non-empty pack check', () => {
  const check = spawnSync(process.execPath, ['--check', scriptPath], { encoding: 'utf8' });
  assert.equal(check.status, 0, check.stderr);
  const src = readFileSync(scriptPath, 'utf8');
  assert.match(src, /npm\.cmd/);
  assert.match(src, /statSync\(packPath\)\.isFile\(\)/);
});
