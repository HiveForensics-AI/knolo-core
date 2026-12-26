import assert from 'node:assert/strict';
import test from 'node:test';
import { runResearchCli } from '../bin/research.mjs';

test('runResearchCli rejects non-array, sparse, non-string, and NUL-byte argument lists', async () => {
  await assert.rejects(() => runResearchCli(null), TypeError);
  await assert.rejects(() => runResearchCli('verify'), TypeError);
  const sparse = new Array(2);
  sparse[0] = 'verify';
  await assert.rejects(() => runResearchCli(sparse), TypeError);
  await assert.rejects(() => runResearchCli(['verify', 99]), TypeError);
  await assert.rejects(() => runResearchCli(['verify', 'img\0.knolo']), TypeError);
});
