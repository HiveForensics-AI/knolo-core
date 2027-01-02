import assert from 'node:assert/strict';
import test from 'node:test';

import { KnoloPluginError } from '@knolo/tools';
import { startKnoloMcpCli } from '../dist/cli.js';

test('startKnoloMcpCli rejects NUL bytes in --config and reparented exotic env objects', async () => {
  await assert.rejects(
    () => startKnoloMcpCli(['--config', '/tmp/bad\0cfg.json'], {}),
    (e) => e instanceof KnoloPluginError && e.code === 'QUERY_INVALID'
  );
  const stripped = new WeakRef({});
  Object.setPrototypeOf(stripped, Object.prototype);
  await assert.rejects(
    () => startKnoloMcpCli([], stripped),
    (e) =>
      e instanceof KnoloPluginError &&
      /environment must be an object/i.test(e.message)
  );
});
