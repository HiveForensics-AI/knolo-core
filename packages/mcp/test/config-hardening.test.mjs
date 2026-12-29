import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { KnoloPluginError } from '@knolo/tools';
import {
  configPathFromArgs,
  loadKnoloMcpConfigFile,
  parseKnoloMcpConfig,
} from '../dist/config.js';

test('configPathFromArgs ignores inherited or whitespace-only KNOLO_MCP_CONFIG', () => {
  const inheritedEnv = Object.create({ KNOLO_MCP_CONFIG: '/etc/knolo.json' });
  assert.throws(
    () => configPathFromArgs([], inheritedEnv),
    (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
  );
  assert.throws(
    () => configPathFromArgs([], { KNOLO_MCP_CONFIG: '   ' }),
    (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
  );
  const abs = path.resolve('knolo.json');
  assert.equal(configPathFromArgs([], { KNOLO_MCP_CONFIG: abs }), abs);
});

function configWithPaths(pathValue) {
  return {
    agentId: 'mcp',
    auditDir: pathValue,
    grokHome: pathValue,
    mounts: [
      {
        id: 'docs',
        path: pathValue,
        sha256: 'a'.repeat(64),
        stateRoot: `sha256-${'b'.repeat(64)}`,
        policyPath: pathValue,
        agents: ['mcp'],
        principal: 'agent:mcp',
        kar: { graphPath: pathValue, graphSha256: 'c'.repeat(64) },
        sourceRoots: [pathValue],
      },
    ],
  };
}

test(
  'Windows config paths require a drive or UNC share root',
  { skip: process.platform !== 'win32' },
  async () => {
    for (const rooted of [
      '\\knolo-demo\\knolo-mcp.json',
      '/knolo-demo/knolo-mcp.json',
    ]) {
      assert.throws(
        () => configPathFromArgs(['--config', rooted], {}),
        (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
      );
      assert.throws(
        () => configPathFromArgs([], { KNOLO_MCP_CONFIG: rooted }),
        (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
      );
      await assert.rejects(
        () => loadKnoloMcpConfigFile(rooted),
        (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
      );
      assert.throws(
        () => parseKnoloMcpConfig(configWithPaths(rooted)),
        (err) => {
          assert.ok(err instanceof KnoloPluginError);
          assert.equal(err.code, 'IMAGE_INVALID');
          for (const field of [
            'auditDir',
            'grokHome',
            'mounts.0.path',
            'mounts.0.policyPath',
            'mounts.0.kar.graphPath',
            'mounts.0.sourceRoots.0',
          ]) {
            assert.ok(err.message.includes(`${field}:`), field);
          }
          return true;
        }
      );
    }
    const drivePath = 'C:\\knolo\\knolo-mcp.json';
    const uncPath = '\\\\server\\share\\knolo-mcp.json';
    for (const rooted of [drivePath, uncPath]) {
      assert.equal(configPathFromArgs(['--config', rooted], {}), rooted);
      assert.equal(configPathFromArgs([], { KNOLO_MCP_CONFIG: rooted }), rooted);
      assert.doesNotThrow(() => parseKnoloMcpConfig(configWithPaths(rooted)));
    }
  }
);

test('loadKnoloMcpConfigFile rejects oversized files and invalid UTF-8 while accepting UTF-8 BOM configs', async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-mcp-cfg-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const bigPath = path.join(dir, 'big.json');
  writeFileSync(bigPath, Buffer.alloc(1024 * 1024 + 1, 0x20));
  await assert.rejects(
    () => loadKnoloMcpConfigFile(bigPath),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /exceeds the maximum size limit/.test(err.message)
  );

  const badUtf8Path = path.join(dir, 'bad-utf8.json');
  writeFileSync(
    badUtf8Path,
    Buffer.from([0x7b, 0x22, 0xff, 0x22, 0x3a, 0x31, 0x7d])
  );
  await assert.rejects(
    () => loadKnoloMcpConfigFile(badUtf8Path),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /not valid UTF-8/.test(err.message)
  );

  const validConfig = {
    agentId: 'mcp',
    auditDir: path.join(dir, 'audit'),
    mounts: [
      {
        id: 'docs',
        path: path.join(dir, 'docs.v5'),
        sha256: 'a'.repeat(64),
        stateRoot: `sha256-${'b'.repeat(64)}`,
        policyPath: path.join(dir, 'policy.json'),
        agents: ['mcp'],
        principal: 'agent:mcp',
      },
    ],
  };
  const bomPath = path.join(dir, 'bom.json');
  writeFileSync(
    bomPath,
    Buffer.concat([
      Buffer.from([0xef, 0xbb, 0xbf]),
      Buffer.from(JSON.stringify(validConfig), 'utf8'),
    ])
  );
  const loaded = await loadKnoloMcpConfigFile(bomPath);
  assert.equal(loaded.agentId, 'mcp');
  assert.equal(loaded.mounts[0].id, 'docs');
});
