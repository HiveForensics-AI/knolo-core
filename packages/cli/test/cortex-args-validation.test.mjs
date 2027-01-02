import assert from 'node:assert/strict';
import test from 'node:test';
import { runCortexCli } from '../bin/cortex.mjs';

test('runCortexCli rejects non-array, sparse, non-string, and NUL-byte argument lists', async () => {
  await assert.rejects(() => runCortexCli(null), TypeError);
  await assert.rejects(() => runCortexCli('find'), TypeError);

  const sparse = new Array(2);
  sparse[0] = 'find';
  await assert.rejects(() => runCortexCli(sparse), TypeError);
  await assert.rejects(() => runCortexCli(['find', 123]), TypeError);
  await assert.rejects(() => runCortexCli(['find', 'img\0.v5']), TypeError);
});
