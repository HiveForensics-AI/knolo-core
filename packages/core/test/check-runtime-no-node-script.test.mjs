import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';

const SCRIPT = path.resolve(
  import.meta.dirname,
  '../scripts/check-runtime-no-node.mjs'
);

test('check-runtime-no-node.mjs passes on built @knolo/core bundles', () => {
  const out = execFileSync(process.execPath, [SCRIPT], { encoding: 'utf8' });
  assert.match(out, /Runtime bundle contains no Node stdlib specifiers/);
});
