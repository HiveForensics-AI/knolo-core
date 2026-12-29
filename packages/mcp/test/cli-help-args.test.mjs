import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { KnoloPluginError } from '@knolo/tools';
import { startKnoloMcpCli } from '../dist/cli.js';

test('startKnoloMcpCli validates arguments before handling --help / -h', async () => {
  await assert.doesNotReject(() => startKnoloMcpCli(['--help'], {}));
  await assert.doesNotReject(() => startKnoloMcpCli(['-h'], {}));
  await assert.doesNotReject(() =>
    startKnoloMcpCli(['--config', path.resolve('knolo.json'), '--help'], {})
  );

  await assert.rejects(
    () => startKnoloMcpCli(['--unknown', '--help'], {}),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'QUERY_INVALID' &&
      /Unknown argument --unknown\./.test(err.message)
  );

  await assert.rejects(
    () => startKnoloMcpCli(['--help', 'stray'], {}),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'QUERY_INVALID' &&
      /Unknown argument stray\./.test(err.message)
  );

  await assert.rejects(
    () => startKnoloMcpCli(['--config', '--help'], {}),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'QUERY_INVALID' &&
      /--config requires an absolute path\./.test(err.message)
  );

  await assert.rejects(
    () => startKnoloMcpCli(['--config', '-h'], {}),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'QUERY_INVALID' &&
      /absolute/i.test(err.message)
  );

  await assert.rejects(
    () => startKnoloMcpCli(['--help', '--config'], {}),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'QUERY_INVALID' &&
      /--config requires an absolute path\./.test(err.message)
  );

  await assert.rejects(
    () =>
      startKnoloMcpCli(
        [
          '--config',
          path.resolve('a.json'),
          '--config',
          path.resolve('b.json'),
          '--help',
        ],
        {}
      ),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'QUERY_INVALID' &&
      /--config may only be specified once\./.test(err.message)
  );
});
