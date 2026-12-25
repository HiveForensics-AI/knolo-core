import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { KnoloPluginError } from '@knolo/tools';
import {
  configPathFromArgs,
  loadKnoloMcpConfigFile,
  parseKnoloMcpConfig,
} from '../dist/config.js';

function makeValidConfig() {
  const root = path.resolve('knolo-mcp-root');
  return {
    agentId: 'mcp',
    auditDir: path.join(root, 'audit'),
    mounts: [
      {
        id: 'docs',
        path: path.join(root, 'docs.v5'),
        sha256: 'a'.repeat(64),
        stateRoot: `sha256-${'b'.repeat(64)}`,
        policyPath: path.join(root, 'policy.json'),
        agents: ['mcp'],
        principal: 'agent:mcp',
      },
    ],
  };
}

test('configPathFromArgs and loadKnoloMcpConfigFile reject non-array/sparse/non-string argv, revoked Proxies, non-string filePath, and NUL bytes', async () => {
  const revokedArgv = Proxy.revocable([], {});
  revokedArgv.revoke();
  for (const badArgv of [null, undefined, 'not-array', {}, revokedArgv.proxy]) {
    assert.throws(
      () => configPathFromArgs(badArgv, {}),
      (err) =>
        err instanceof KnoloPluginError &&
        err.code === 'QUERY_INVALID' &&
        /Arguments must be an array of strings/.test(err.message)
    );
  }
  const revokedEnv = Proxy.revocable({}, {});
  revokedEnv.revoke();
  assert.throws(
    () => configPathFromArgs([], revokedEnv.proxy),
    (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
  );
  const sparseArgv = new Array(2);
  sparseArgv[0] = '--config';
  assert.throws(
    () => configPathFromArgs(sparseArgv, {}),
    (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
  );
  assert.throws(
    () => configPathFromArgs(['--config', 123], {}),
    (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
  );
  assert.throws(
    () => configPathFromArgs(['--config', `${path.resolve('cfg')}\0.json`], {}),
    (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
  );
  assert.throws(
    () =>
      configPathFromArgs([], {
        KNOLO_MCP_CONFIG: `${path.resolve('cfg')}\0.json`,
      }),
    (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
  );

  for (const badPath of [
    null,
    undefined,
    42,
    '   ',
    `${path.resolve('cfg')}\0.json`,
  ]) {
    await assert.rejects(
      () => loadKnoloMcpConfigFile(badPath),
      (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
    );
  }
});

test('parseKnoloMcpConfig rejects whitespace-only principals/sessionIds and NUL bytes in paths or autoRebuild args', () => {
  const base = makeValidConfig();
  assert.equal(parseKnoloMcpConfig(base).agentId, 'mcp');

  assert.throws(
    () =>
      parseKnoloMcpConfig({
        ...base,
        mounts: [{ ...base.mounts[0], principal: '   ' }],
      }),
    (err) => err instanceof KnoloPluginError && err.code === 'IMAGE_INVALID'
  );
  assert.throws(
    () => parseKnoloMcpConfig({ ...base, sessionId: ' \t ' }),
    (err) => err instanceof KnoloPluginError && err.code === 'IMAGE_INVALID'
  );
  assert.throws(
    () =>
      parseKnoloMcpConfig({
        ...base,
        auditDir: `${base.auditDir}\0evil`,
      }),
    (err) => err instanceof KnoloPluginError && err.code === 'IMAGE_INVALID'
  );
  assert.throws(
    () =>
      parseKnoloMcpConfig({
        ...base,
        autoRebuild: { command: 'node', args: ['build.mjs', 'bad\0arg'] },
      }),
    (err) => err instanceof KnoloPluginError && err.code === 'IMAGE_INVALID'
  );
});
