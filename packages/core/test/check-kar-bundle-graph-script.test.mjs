import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';

const SCRIPT = path.resolve(
  import.meta.dirname,
  '../../../scripts/check-kar-bundle-graph.mjs'
);

test('check-kar-bundle-graph succeeds on built @knolo/core dist', () => {
  const out = execFileSync(process.execPath, [SCRIPT], { encoding: 'utf8' });
  assert.match(out, /KAR bundle graph has no Node builtin imports/);
});
