import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { KnoloPluginError } from '@knolo/tools';
import {
  configPathFromArgs,
  knoloPluginConfig,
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

  // Verify exact MAX_MCP_CONFIG_BYTES multi-chunk read (final want < 4096 bytes) preserves all bytes cleanly.
  const exactJson = JSON.stringify(validConfig);
  const padLen = 1024 * 1024 - Buffer.byteLength(exactJson, 'utf8');
  const exactPath = path.join(dir, 'exact-max.json');
  writeFileSync(exactPath, `${' '.repeat(padLen)}${exactJson}`, 'utf8');
  const loadedExact = await loadKnoloMcpConfigFile(exactPath);
  assert.equal(loadedExact.agentId, 'mcp');
  assert.equal(loadedExact.mounts[0].id, 'docs');
});

test('parseKnoloMcpConfig rejects own __proto__ keys, NUL bytes, exotic built-ins, revoked Proxies, sparse arrays, and clones arrays in knoloPluginConfig', () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const dir = path.resolve('knolo-mcp-proto-test');
    const valid = {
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
          sourceRoots: [path.join(dir, 'src')],
        },
      ],
    };

    const withRootProto = JSON.parse(
      `${JSON.stringify(valid).slice(0, -1)},"__proto__":{"polluted":true}}`
    );
    assert.throws(
      () => parseKnoloMcpConfig(withRootProto),
      (err) =>
        err instanceof KnoloPluginError &&
        err.code === 'IMAGE_INVALID' &&
        /__proto__/.test(err.message)
    );

    const withMountProto = JSON.parse(JSON.stringify(valid));
    withMountProto.mounts[0] = JSON.parse(
      `${JSON.stringify(valid.mounts[0]).slice(0, -1)},"__proto__":{"x":1}}`
    );
    assert.throws(
      () => parseKnoloMcpConfig(withMountProto),
      (err) =>
        err instanceof KnoloPluginError &&
        err.code === 'IMAGE_INVALID' &&
        /__proto__/.test(err.message)
    );

    const withNulPath = JSON.parse(JSON.stringify(valid));
    withNulPath.auditDir = path.join(dir, 'audit\0evil');
    assert.throws(
      () => parseKnoloMcpConfig(withNulPath),
      (err) =>
        err instanceof KnoloPluginError &&
        err.code === 'IMAGE_INVALID' &&
        /NUL/.test(err.message)
    );

    const { proxy: revokedInput, revoke: revokeInput } = Proxy.revocable(
      valid,
      {}
    );
    revokeInput();
    const hugeSparse = [];
    hugeSparse[10_000_000] = valid.mounts[0];
    const rejected = Promise.reject(new Error('silent'));
    rejected.catch(() => {});
    const exotics = [
      revokedInput,
      { ...valid, mounts: hugeSparse },
      { ...valid, maxHits: -0 },
      Object.setPrototypeOf(new Error('boom'), null),
      Object.setPrototypeOf(new WeakRef({}), null),
      Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
      Object.setPrototypeOf(rejected, null),
      Object.setPrototypeOf(new URL('https://example.com'), null),
      {
        get mounts() {
          throw new Error('getter boom');
        },
      },
    ];
    for (const bad of exotics) {
      assert.throws(
        () => parseKnoloMcpConfig(bad),
        (err) => err instanceof KnoloPluginError && err.code === 'IMAGE_INVALID'
      );
    }

    const parsed = parseKnoloMcpConfig(valid);
    const pluginCfg = knoloPluginConfig(parsed);
    pluginCfg.mounts[0].agents.push('mutated');
    pluginCfg.mounts[0].sourceRoots.push(path.join(dir, 'other'));
    assert.deepEqual(parsed.mounts[0].agents, ['mcp']);
    assert.deepEqual(parsed.mounts[0].sourceRoots, [path.join(dir, 'src')]);
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('configPathFromArgs and loadKnoloMcpConfigFile reject sparse/symbol/revoked argv, exotic env, NUL bytes, and directories', async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-mcp-dir-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const sparse = [];
  sparse[1] = '--config';
  assert.throws(
    () => configPathFromArgs(sparse, {}),
    (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
  );
  const hugeSparse = [];
  hugeSparse[10_000_000] = '--config';
  assert.throws(
    () => configPathFromArgs(hugeSparse, {}),
    (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
  );
  assert.throws(
    () => configPathFromArgs([Symbol('bad')], {}),
    (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
  );
  assert.throws(
    () => configPathFromArgs([Object.create(null)], {}),
    (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
  );
  const { proxy: revokedArgv, revoke: revokeArgv } = Proxy.revocable([], {});
  revokeArgv();
  assert.throws(
    () => configPathFromArgs(revokedArgv, {}),
    (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
  );
  const { proxy: revokedEnv, revoke: revokeEnv } = Proxy.revocable({}, {});
  revokeEnv();
  assert.throws(
    () => configPathFromArgs([], revokedEnv),
    (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
  );
  const exoticEnv = Object.assign(
    Object.setPrototypeOf(new WeakRef({}), null),
    { KNOLO_MCP_CONFIG: path.join(dir, 'cfg.json') }
  );
  assert.throws(
    () => configPathFromArgs([], exoticEnv),
    (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
  );
  assert.throws(
    () => configPathFromArgs(['--config', path.join(dir, 'a\0b.json')], {}),
    (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
  );
  assert.throws(
    () => configPathFromArgs([], { KNOLO_MCP_CONFIG: `${dir}\0cfg.json` }),
    (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
  );
  await assert.rejects(
    () => loadKnoloMcpConfigFile(dir),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_UNAVAILABLE' &&
      /not a regular file/i.test(err.message)
  );
  await assert.rejects(
    () => loadKnoloMcpConfigFile(path.join(dir, 'a\0b.json')),
    (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
  );
});
