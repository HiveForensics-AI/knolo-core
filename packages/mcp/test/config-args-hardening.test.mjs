import assert from 'node:assert/strict';
import test from 'node:test';

import { KnoloPluginError } from '@knolo/tools';
import { configPathFromArgs, loadKnoloMcpConfigFile } from '../dist/config.js';

test('configPathFromArgs and loadKnoloMcpConfigFile reject non-arrays, sparse holes, and NUL paths', async () => {
  assert.throws(
    () => configPathFromArgs(null, {}),
    (e) => e instanceof KnoloPluginError && e.code === 'QUERY_INVALID'
  );
  const sparse = ['--config', ,];
  assert.throws(
    () => configPathFromArgs(sparse, {}),
    (e) => e instanceof KnoloPluginError && e.code === 'QUERY_INVALID'
  );
  assert.throws(
    () => configPathFromArgs(['--config', '/tmp/a\0b.json'], {}),
    (e) => e instanceof KnoloPluginError && e.code === 'QUERY_INVALID'
  );
  await assert.rejects(
    () => loadKnoloMcpConfigFile('/tmp/a\0b.json'),
    (e) => e instanceof KnoloPluginError && e.code === 'QUERY_INVALID'
  );
  await assert.rejects(
    () => loadKnoloMcpConfigFile(123),
    (e) => e instanceof KnoloPluginError && e.code === 'QUERY_INVALID'
  );
});
