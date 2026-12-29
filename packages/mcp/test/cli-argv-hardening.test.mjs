import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { KnoloPluginError } from '@knolo/tools';
import { startKnoloMcpCli } from '../dist/cli.js';

const isQueryInvalid = (pattern) => (err) =>
  err instanceof KnoloPluginError &&
  err.code === 'QUERY_INVALID' &&
  pattern.test(err.message);

test('startKnoloMcpCli rejects malformed argv shapes with QUERY_INVALID instead of native TypeErrors', async () => {
  await assert.rejects(
    () => startKnoloMcpCli(null, {}),
    isQueryInvalid(/argv/i)
  );
  await assert.rejects(
    () => startKnoloMcpCli('--help', {}),
    isQueryInvalid(/argv/i)
  );
  await assert.rejects(
    () => startKnoloMcpCli(['--config', 123], {}),
    isQueryInvalid(/--config requires an absolute path\./)
  );
  const sparse = new Array(2);
  sparse[1] = '--help';
  await assert.rejects(
    () => startKnoloMcpCli(sparse, {}),
    isQueryInvalid(/Unknown argument/)
  );
});

test('startKnoloMcpCli rejects a malformed env only after --help handling', async () => {
  await assert.doesNotReject(() => startKnoloMcpCli(['--help'], null));
  await assert.rejects(
    () => startKnoloMcpCli(['--config', path.resolve('knolo.json')], null),
    isQueryInvalid(/environment/i)
  );
  await assert.rejects(
    () => startKnoloMcpCli([], []),
    isQueryInvalid(/environment/i)
  );
});
