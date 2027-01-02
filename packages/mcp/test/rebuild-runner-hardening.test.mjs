import assert from 'node:assert/strict';
import test from 'node:test';
import { createRebuildRunner } from '../dist/rebuild-runner.js';

test('createRebuildRunner rejects malformed specs and sparse args before starting a process', async () => {
  const run = createRebuildRunner();
  assert.throws(() => run(null), TypeError);
  assert.throws(() => run({ command: '   ', args: [] }), TypeError);
  assert.throws(() => run({ command: 'node', args: 'bad' }), TypeError);
  const sparse = new Array(1);
  assert.throws(() => run({ command: 'node', args: sparse }), TypeError);
  assert.throws(() => run({ command: 'node', args: [], timeoutMs: -0 }), RangeError);
  assert.throws(() => run({ command: 'node', args: [], timeoutMs: 0 }), RangeError);
  await run({ command: process.execPath, args: ['-e', 'process.exit(0)'], timeoutMs: 5000 });
});
