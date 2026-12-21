import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { KnoloPluginError } from '@knolo/tools';
import { configPathFromArgs, loadKnoloMcpConfigFile } from '../dist/config.js';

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

test('loadKnoloMcpConfigFile rejects non-regular paths, NUL bytes, and deeply nested JSON', async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-mcp-cfg-bound-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  await assert.rejects(
    () => loadKnoloMcpConfigFile(dir),
    (err) =>
      err instanceof KnoloPluginError &&
      (err.code === 'IMAGE_INVALID' || err.code === 'IMAGE_UNAVAILABLE')
  );

  await assert.rejects(
    () => loadKnoloMcpConfigFile(path.join(dir, 'bad\0.json')),
    (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
  );

  assert.throws(
    () => configPathFromArgs(['--config', path.join(dir, 'bad\0.json')], {}),
    (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
  );

  assert.throws(
    () =>
      configPathFromArgs([], { KNOLO_MCP_CONFIG: path.join(dir, 'x\0.json') }),
    (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
  );

  const deepPath = path.join(dir, 'deep.json');
  const deepJson = `${'{"a":'.repeat(40)}1${'}'.repeat(40)}`;
  writeFileSync(deepPath, deepJson, 'utf8');
  await assert.rejects(
    () => loadKnoloMcpConfigFile(deepPath),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /nesting depth/.test(err.message)
  );
});
