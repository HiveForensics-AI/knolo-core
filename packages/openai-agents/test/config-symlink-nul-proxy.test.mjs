import assert from 'node:assert/strict';
import { mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { KnoloPluginError } from '@knolo/tools';
import {
  knoloOpenAIAgentsConfigSchema,
  knoloPluginConfig,
  loadKnoloOpenAIAgentsConfigFile,
  parseKnoloOpenAIAgentsConfig,
} from '../dist/config.js';

const HASH = 'a'.repeat(64);
const ROOT = `sha256-${HASH}`;

function validConfig(root, overrides = {}) {
  return {
    agentId: 'mcp',
    auditDir: path.join(root, 'audit'),
    mounts: [
      {
        id: 'docs',
        path: path.join(root, 'docs.v5'),
        sha256: HASH,
        stateRoot: ROOT,
        policyPath: path.join(root, 'policy.json'),
        agents: ['mcp'],
        principal: 'reader',
      },
    ],
    ...overrides,
  };
}

function isPluginError(code, pattern) {
  return (error) => {
    assert.ok(
      error instanceof KnoloPluginError,
      `expected KnoloPluginError, got ${error?.constructor?.name}: ${error?.message}`
    );
    assert.equal(error.code, code);
    if (pattern) assert.match(error.message, pattern);
    return true;
  };
}

test('W10-BUG-12: loadKnoloOpenAIAgentsConfigFile rejects symlinks, directories, oversized files, NUL paths, and __proto__ JSON', async () => {
  const dir = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-openai-agents-cfg-sec-')
  );
  try {
    const realFile = path.join(dir, 'knolo.json');
    const linkFile = path.join(dir, 'link.json');
    const danglingLink = path.join(dir, 'dangling.json');
    const hugeFile = path.join(dir, 'huge.json');
    const protoFile = path.join(dir, 'proto.json');
    const multiChunkFile = path.join(dir, 'multichunk.json');

    await writeFile(realFile, JSON.stringify(validConfig(dir)));
    await symlink(realFile, linkFile, 'file');
    await symlink(path.join(dir, 'missing.json'), danglingLink, 'file');
    await writeFile(hugeFile, Buffer.alloc(1024 * 1024 + 16, 0x20));

    const validJson = JSON.stringify(validConfig(dir));
    await writeFile(
      protoFile,
      `{"__proto__":{"polluted":true},${validJson.slice(1)}`
    );

    const largeValid = validConfig(dir);
    largeValid.mounts[0].sourceRoots = Array.from({ length: 1500 }, (_, i) =>
      path.join(
        dir,
        `source-root-segment-${String(i).padStart(4, '0')}-${'x'.repeat(40)}`
      )
    );
    const largeText = JSON.stringify(largeValid);
    assert.ok(Buffer.byteLength(largeText, 'utf8') > 65536);
    await writeFile(multiChunkFile, largeText);

    await assert.rejects(
      () => loadKnoloOpenAIAgentsConfigFile(linkFile),
      isPluginError('IMAGE_INVALID', /symbolic link/i)
    );
    await assert.rejects(
      () => loadKnoloOpenAIAgentsConfigFile(danglingLink),
      isPluginError('IMAGE_INVALID', /symbolic link/i)
    );
    await assert.rejects(
      () => loadKnoloOpenAIAgentsConfigFile(dir),
      isPluginError('IMAGE_INVALID', /regular file/i)
    );
    await assert.rejects(
      () => loadKnoloOpenAIAgentsConfigFile(hugeFile),
      isPluginError('IMAGE_INVALID', /exceeds/i)
    );
    await assert.rejects(
      () => loadKnoloOpenAIAgentsConfigFile(path.join(dir, 'bad\0.json')),
      isPluginError('QUERY_INVALID', /NUL/i)
    );

    const revokedPath = Proxy.revocable({}, {});
    revokedPath.revoke();
    await assert.rejects(
      () => loadKnoloOpenAIAgentsConfigFile(revokedPath.proxy),
      isPluginError('QUERY_INVALID')
    );

    await assert.rejects(
      () => loadKnoloOpenAIAgentsConfigFile(protoFile),
      isPluginError('IMAGE_INVALID', /__proto__/)
    );
    assert.equal({}.polluted, undefined);

    const loaded = await loadKnoloOpenAIAgentsConfigFile(realFile);
    assert.equal(loaded.agentId, 'mcp');
    const loadedLarge = await loadKnoloOpenAIAgentsConfigFile(multiChunkFile);
    assert.equal(loadedLarge.mounts[0].sourceRoots.length, 1500);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('W10-BUG-12: parseKnoloOpenAIAgentsConfig and schema reject embedded NUL bytes in all path fields', () => {
  const root = path.resolve(os.tmpdir(), 'knolo-openai-agents-nul');
  const cases = [
    () => validConfig(root, { auditDir: path.join(root, 'audit\0x') }),
    () => validConfig(root, { grokHome: path.join(root, 'home\0x') }),
    () => {
      const cfg = validConfig(root);
      cfg.mounts[0].path = path.join(root, 'docs\0x.v5');
      return cfg;
    },
    () => {
      const cfg = validConfig(root);
      cfg.mounts[0].policyPath = path.join(root, 'policy\0x.json');
      return cfg;
    },
    () => {
      const cfg = validConfig(root);
      cfg.mounts[0].kar = {
        graphPath: path.join(root, 'graph\0x.kar.json'),
        graphSha256: HASH,
      };
      return cfg;
    },
    () => {
      const cfg = validConfig(root);
      cfg.mounts[0].sourceRoots = [path.join(root, 'src\0x')];
      return cfg;
    },
  ];

  for (const build of cases) {
    const input = build();
    assert.equal(knoloOpenAIAgentsConfigSchema.safeParse(input).success, false);
    assert.throws(
      () => parseKnoloOpenAIAgentsConfig(input),
      isPluginError('IMAGE_INVALID', /NUL/)
    );
  }
});

test('W10-BUG-12: parseKnoloOpenAIAgentsConfig guards revoked Proxies, throwing getters, TOCTOU, sparse arrays, -0, and exotics', () => {
  const root = path.resolve(os.tmpdir(), 'knolo-openai-agents-proxy');
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    const revokedTop = Proxy.revocable({}, {});
    revokedTop.revoke();
    assert.throws(
      () => parseKnoloOpenAIAgentsConfig(revokedTop.proxy),
      isPluginError('IMAGE_INVALID')
    );

    const revokedMounts = Proxy.revocable([], {});
    revokedMounts.revoke();
    assert.throws(
      () =>
        parseKnoloOpenAIAgentsConfig(
          validConfig(root, { mounts: revokedMounts.proxy })
        ),
      isPluginError('IMAGE_INVALID')
    );

    const revokedMount = Proxy.revocable({}, {});
    revokedMount.revoke();
    const cfgRevMount = validConfig(root);
    cfgRevMount.mounts[0] = revokedMount.proxy;
    assert.throws(
      () => parseKnoloOpenAIAgentsConfig(cfgRevMount),
      isPluginError('IMAGE_INVALID')
    );

    const throwingGetter = validConfig(root);
    Object.defineProperty(throwingGetter, 'auditDir', {
      enumerable: true,
      get() {
        throw new Error('getter-boom');
      },
    });
    assert.throws(
      () => parseKnoloOpenAIAgentsConfig(throwingGetter),
      isPluginError('IMAGE_INVALID')
    );

    let reads = 0;
    const toctou = validConfig(root);
    const safeAudit = path.join(root, 'audit-once');
    Object.defineProperty(toctou, 'auditDir', {
      enumerable: true,
      get() {
        reads += 1;
        return reads === 1 ? safeAudit : path.join(root, 'evil\0');
      },
    });
    const snapped = parseKnoloOpenAIAgentsConfig(toctou);
    assert.equal(reads, 1);
    assert.equal(snapped.auditDir, safeAudit);

    const sparseBig = [];
    sparseBig.length = 20_000_000;
    const start = performance.now();
    assert.throws(
      () =>
        parseKnoloOpenAIAgentsConfig(validConfig(root, { mounts: sparseBig })),
      isPluginError('IMAGE_INVALID')
    );
    assert.ok(performance.now() - start < 500);

    const sparseSmall = [];
    sparseSmall[3] = 'mcp';
    const cfgSparseAgents = validConfig(root);
    cfgSparseAgents.mounts[0].agents = sparseSmall;
    assert.throws(
      () => parseKnoloOpenAIAgentsConfig(cfgSparseAgents),
      isPluginError('IMAGE_INVALID')
    );

    let lenReads = 0;
    const mutatingLen = new Proxy(['mcp'], {
      get(target, prop, receiver) {
        if (prop === 'length') {
          lenReads += 1;
          return lenReads === 1 ? 1 : 0;
        }
        return Reflect.get(target, prop, receiver);
      },
    });
    const cfgMutLen = validConfig(root);
    cfgMutLen.mounts[0].agents = mutatingLen;
    assert.throws(
      () => parseKnoloOpenAIAgentsConfig(cfgMutLen),
      isPluginError('IMAGE_INVALID')
    );

    let zeroLenReads = 0;
    const zeroToNegZeroLen = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') {
          zeroLenReads += 1;
          return zeroLenReads === 1 ? 0 : -0;
        }
        return Reflect.get(target, prop, receiver);
      },
    });
    const cfgZeroToNegZero = validConfig(root);
    cfgZeroToNegZero.mounts[0].agents = zeroToNegZeroLen;
    assert.throws(
      () => parseKnoloOpenAIAgentsConfig(cfgZeroToNegZero),
      isPluginError('IMAGE_INVALID')
    );

    const negZeroLen = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') return -0;
        return Reflect.get(target, prop, receiver);
      },
    });
    const cfgNegZeroLen = validConfig(root);
    cfgNegZeroLen.mounts[0].agents = negZeroLen;
    assert.throws(
      () => parseKnoloOpenAIAgentsConfig(cfgNegZeroLen),
      isPluginError('IMAGE_INVALID')
    );

    assert.throws(
      () => parseKnoloOpenAIAgentsConfig(validConfig(root, { maxHits: -0 })),
      isPluginError('IMAGE_INVALID')
    );

    const nonEnumProto = validConfig(root);
    Object.defineProperty(nonEnumProto, '__proto__', {
      value: { polluted: true },
      enumerable: false,
      configurable: true,
    });
    assert.throws(
      () => parseKnoloOpenAIAgentsConfig(nonEnumProto),
      isPluginError('IMAGE_INVALID')
    );

    const cyclic = validConfig(root);
    cyclic.self = cyclic;
    assert.throws(
      () => parseKnoloOpenAIAgentsConfig(cyclic),
      isPluginError('IMAGE_INVALID')
    );

    const rejectedPromise = Promise.reject(new Error('probe'));
    rejectedPromise.catch(() => {});
    const rawStrippedPromise = Promise.reject(new Error('stripped'));
    rawStrippedPromise.catch(() => {});
    const strippedPromise = Object.setPrototypeOf(rawStrippedPromise, null);
    const exotics = [
      new Date(),
      new Map(),
      new Set(),
      new URL('https://example.com'),
      new URLSearchParams('a=1'),
      new WeakRef({}),
      new FinalizationRegistry(() => {}),
      new DOMException('bad'),
      rejectedPromise,
      strippedPromise,
      Object.setPrototypeOf(new Date(), null),
      Object.setPrototypeOf(new URL('https://example.com'), null),
      Object.setPrototypeOf(new URL('https://example.com'), Object.prototype),
      Object.setPrototypeOf(new URLSearchParams('a=1'), null),
      Object.setPrototypeOf(new URLSearchParams('a=1'), Object.prototype),
      Object.setPrototypeOf(new WeakRef({}), null),
      Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
      Object.setPrototypeOf(new DOMException('bad'), null),
      Object.setPrototypeOf(new DOMException('bad'), Object.prototype),
      vm.runInNewContext('new WeakRef({})'),
      vm.runInNewContext('new FinalizationRegistry(() => {})'),
      Object.create({ inherited: true }),
      { [Symbol.toStringTag]: 'Map' },
    ];
    for (const exotic of exotics) {
      assert.throws(
        () => parseKnoloOpenAIAgentsConfig(exotic),
        isPluginError('IMAGE_INVALID')
      );
      const cfgKite = validConfig(root);
      cfgKite.mounts[0].kite = exotic;
      assert.throws(
        () => parseKnoloOpenAIAgentsConfig(cfgKite),
        isPluginError('IMAGE_INVALID')
      );
    }

    const nullProtoCfg = Object.assign(Object.create(null), validConfig(root));
    const parsedNull = parseKnoloOpenAIAgentsConfig(nullProtoCfg);
    assert.equal(parsedNull.agentId, 'mcp');

    const pluginCfg = knoloPluginConfig(parsedNull);
    pluginCfg.mounts[0].agents.push('extra');
    assert.deepEqual(parsedNull.mounts[0].agents, ['mcp']);
    assert.equal(unhandled.length, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
