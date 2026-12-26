import assert from 'node:assert/strict';
import test from 'node:test';
import { runKarAuthoring } from '../bin/kar-graph.mjs';

test('runKarAuthoring validates command, dense NUL-free positionals, and flags object', async () => {
  await assert.rejects(() => runKarAuthoring(null, [], {}), TypeError);
  await assert.rejects(() => runKarAuthoring('graph\0', [], {}), TypeError);
  await assert.rejects(() => runKarAuthoring('graph', null, {}), TypeError);
  const sparse = new Array(1);
  await assert.rejects(() => runKarAuthoring('graph', sparse, {}), TypeError);
  await assert.rejects(() => runKarAuthoring('graph', ['lint\0'], {}), TypeError);
  await assert.rejects(() => runKarAuthoring('graph', ['help'], null), TypeError);
  await assert.rejects(() => runKarAuthoring('graph', ['help'], []), TypeError);
});
