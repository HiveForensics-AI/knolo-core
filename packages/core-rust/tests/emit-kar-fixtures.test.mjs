import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';

const SCRIPT = path.resolve(import.meta.dirname, 'emit-kar-fixtures.mjs');

test('emit-kar-fixtures.mjs rejects unknown flags and passes --check', () => {
  const bad = spawnSync(process.execPath, [SCRIPT, '--chek'], {
    encoding: 'utf8',
  });
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /Unknown emit-kar-fixtures\.mjs arguments/);

  const ok = spawnSync(process.execPath, [SCRIPT, '--check'], {
    encoding: 'utf8',
  });
  assert.equal(ok.status, 0, ok.stderr || ok.stdout);
});
