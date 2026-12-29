import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { KnoloPluginError } from '@knolo/tools';
import { startKnoloMcpCli } from '../dist/cli.js';

test('startKnoloMcpCli rejects -h, blank, and relative --config paths even when --help is present', async () => {
  for (const argv of [
    ['--config', '-h', '--help'],
    ['--config', '   ', '--help'],
    ['--config', 'relative/knolo.json', '--help'],
    ...(process.platform === 'win32'
      ? [
          ['--config', '\\knolo-demo\\knolo-mcp.json', '--help'],
          ['--config', '/knolo-demo/knolo-mcp.json', '--help'],
        ]
      : []),
    ['--config', path.resolve('knolo.json'), '--config', '-h'],
  ]) {
    await assert.rejects(
      () => startKnoloMcpCli(argv, {}),
      (error) =>
        error instanceof KnoloPluginError &&
        error.code === 'QUERY_INVALID' &&
        /--config/.test(error.message),
      `expected QUERY_INVALID for ${JSON.stringify(argv)}`
    );
  }
});

test('startKnoloMcpCli reports QUERY_INVALID instead of raw TypeError for null-prototype and sparse argv entries', async () => {
  const nullProto = Object.create(null);
  await assert.rejects(
    () => startKnoloMcpCli([nullProto], {}),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
  );

  const sparse = new Array(2);
  sparse[1] = '--help';
  await assert.rejects(
    () => startKnoloMcpCli(sparse, {}),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
  );
});
