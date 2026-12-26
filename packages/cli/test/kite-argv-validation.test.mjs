import assert from 'node:assert/strict';
import test from 'node:test';
import { runKiteCli } from '../bin/kite.mjs';

test('runKiteCli rejects non-array, sparse, non-string, and NUL-byte argument lists', async () => {
  await assert.rejects(() => runKiteCli(null), TypeError);
  await assert.rejects(() => runKiteCli('evaluate'), TypeError);
  const sparse = new Array(2);
  sparse[0] = 'evaluate';
  await assert.rejects(() => runKiteCli(sparse), TypeError);
  await assert.rejects(() => runKiteCli(['evaluate', 42]), TypeError);
  await assert.rejects(() => runKiteCli(['evaluate', '--image', 'a\0b']), TypeError);
});
