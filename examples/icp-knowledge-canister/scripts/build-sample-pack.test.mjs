import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const SRC = readFileSync(path.resolve(import.meta.dirname, 'build-sample-pack.mjs'), 'utf8');

test('build-sample-pack.mjs uses Windows-safe npm command and checks non-empty regular file output', () => {
  assert.match(SRC, /process\.platform === 'win32' \? 'npm\.cmd' : 'npm'/);
  assert.match(SRC, /statSync\(outPath\)\.isFile\(\)/);
  assert.match(SRC, /statSync\(outPath\)\.size === 0/);
});
