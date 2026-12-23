import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { startKnoloMcpCli } from '../dist/cli.js';

test('startKnoloMcpCli snapshots argv once and rejects NUL bytes in --config path', async () => {
  const validAbs = path.resolve('/nonexistent-knolo-mcp-test-config.json');
  await assert.rejects(
    () => startKnoloMcpCli(['--config', `${validAbs}\0evil`], {}),
    (err) =>
      err?.code === 'QUERY_INVALID' &&
      /--config requires an absolute path/.test(err.message)
  );

  let reads = 0;
  const mutableArgv = ['--config'];
  Object.defineProperty(mutableArgv, '1', {
    enumerable: true,
    configurable: true,
    get() {
      reads += 1;
      return reads === 1 ? validAbs : 'relative-escaped.json';
    },
  });
  mutableArgv.length = 2;

  await assert.rejects(
    () => startKnoloMcpCli(mutableArgv, {}),
    (err) => err?.code !== 'QUERY_INVALID'
  );
  assert.equal(reads, 1);
});
