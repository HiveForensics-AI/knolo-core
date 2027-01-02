import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import { compileCegSource, parseCegSource } from '@knolo/core/kar/authoring';
import { KnoloOpenClawService, KnoloPluginError } from '@knolo/tools';
import { pinConfiguredGraphs } from '../dist/graphs.js';
import { knoloTools } from '../dist/index.js';

function hash(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function makeRevokedProxy(target = {}) {
  const pair = Proxy.revocable(target, {});
  pair.revoke();
  return pair.proxy;
}

function assertImageInvalidPluginError(error) {
  assert.equal(error instanceof TypeError, false);
  assert.equal(error instanceof KnoloPluginError, true);
  assert.equal(error.code, 'IMAGE_INVALID');
  return true;
}

function strippedExotics() {
  const makeList = () => {
    const settled = Promise.resolve(1);
    const rejected = Promise.reject(new Error('ignore'));
    rejected.catch(() => {});
    return [
      new Date(),
      /abc/,
      new Map(),
      new Set(),
      new WeakMap(),
      new WeakSet(),
      new Error('e'),
      new DOMException('d'),
      settled,
      rejected,
      new ArrayBuffer(4),
      new Uint8Array(4),
      new DataView(new ArrayBuffer(4)),
      new Number(1),
      new String('a'),
      new Boolean(true),
      new WeakRef({}),
      new FinalizationRegistry(() => {}),
      new URL('https://example.com'),
      new URLSearchParams('a=1'),
      new AbortController().signal,
      new Blob(['a']),
      new TextEncoder(),
      new TextDecoder(),
      new ReadableStream(),
      [][Symbol.iterator](),
      ''[Symbol.iterator](),
      ''.matchAll(/a/g),
      (async function* () {})(),
    ];
  };
  return [
    ...makeList().map((item) => Object.setPrototypeOf(item, null)),
    ...makeList().map((item) => Object.setPrototypeOf(item, Object.prototype)),
  ];
}

async function createGraphFixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-oa-graphs-'));
  const policy = {
    version: 1,
    default: 'deny',
    rules: [
      {
        effect: 'allow',
        action: 'query',
        principal: 'mcp:reader',
        kind: 'chunk',
      },
      {
        effect: 'allow',
        action: 'read',
        principal: 'mcp:reader',
        kind: 'chunk',
      },
    ],
  };
  const image = createKnowledgeImageV5({
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Alpha policy clause.'),
        meta: { source: 'policy.md' },
      },
    ],
  });
  const imagePath = path.join(root, 'image.v5');
  const policyPath = path.join(root, 'policy.json');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));

  const parsed = parseCegSource(
    JSON.stringify({
      format: 'ceg-source-1',
      concepts: { alpha: {} },
      evidence: { e1: { source: 'policy.md' } },
      relations: [],
      bindings: [{ concept: 'alpha', evidence: 'e1', requirements: ['r1'] }],
      requirements: ['r1'],
    })
  );
  assert.equal(parsed.ok, true);
  const compiled = compileCegSource({
    source: parsed.source,
    image: image.bytes,
  });
  assert.equal(compiled.ok, true);

  const graphPath = path.join(root, 'graph.kar.json');
  const graphBytes = Buffer.from(`${JSON.stringify(compiled.sidecar)}\n`);
  await writeFile(graphPath, graphBytes);

  const baseMount = {
    id: 'policy',
    path: imagePath,
    sha256: hash(image.bytes),
    stateRoot: image.stateRoot,
    policyPath,
    agents: ['mcp'],
    principal: 'mcp:reader',
    kar: { graphPath, graphSha256: hash(graphBytes) },
  };
  const config = {
    agentId: 'mcp',
    auditDir: path.join(root, 'audit'),
    maxImageBytes: 1024 * 1024,
    mounts: [baseMount],
  };
  const service = await KnoloOpenClawService.create({
    auditDir: config.auditDir,
    mounts: [
      {
        id: baseMount.id,
        path: baseMount.path,
        sha256: baseMount.sha256,
        stateRoot: baseMount.stateRoot,
        policyPath: baseMount.policyPath,
        agents: baseMount.agents,
        principal: baseMount.principal,
      },
    ],
  });
  return {
    root,
    config,
    service,
    graphPath,
    graphBytes,
    sidecar: compiled.sidecar,
  };
}

test('W10-BUG-16: pinConfiguredGraphs refuses symlinked .kar.json, directories, oversized files, invalid UTF-8, and __proto__ JSON', async (t) => {
  const { root, config, service, graphPath, graphBytes, sidecar } =
    await createGraphFixture();
  try {
    // 1. Symlinked .kar.json must be rejected both directly and via knoloTools().
    const linkPath = path.join(root, 'linked.kar.json');
    let symlinkCreated = false;
    try {
      await symlink(graphPath, linkPath, 'file');
      symlinkCreated = true;
    } catch (error) {
      if (error?.code !== 'EPERM' && error?.code !== 'EACCES') throw error;
    }
    if (symlinkCreated) {
      const symlinkConfig = {
        ...config,
        mounts: [
          {
            ...config.mounts[0],
            kar: { graphPath: linkPath, graphSha256: hash(graphBytes) },
          },
        ],
      };
      await assert.rejects(
        () => pinConfiguredGraphs(symlinkConfig, service),
        assertImageInvalidPluginError
      );
      await assert.rejects(
        () => knoloTools(symlinkConfig),
        (error) => {
          assert.equal(error instanceof Error, true);
          assert.match(error.message, /^IMAGE_INVALID: /);
          return true;
        }
      );
    } else {
      t.diagnostic('Skipping symlink assertion: OS denied symlink creation.');
    }

    // 2. Directory passed as graphPath must fail closed.
    const dirPath = path.join(root, 'graph-dir.kar.json');
    await mkdir(dirPath);
    await assert.rejects(
      () =>
        pinConfiguredGraphs(
          {
            ...config,
            mounts: [
              {
                ...config.mounts[0],
                kar: { graphPath: dirPath, graphSha256: hash(graphBytes) },
              },
            ],
          },
          service
        ),
      assertImageInvalidPluginError
    );

    // 3. Oversized .kar.json exceeding maxImageBytes must fail closed.
    await assert.rejects(
      () =>
        pinConfiguredGraphs(
          {
            ...config,
            maxImageBytes: Math.max(1, graphBytes.byteLength - 1),
          },
          service
        ),
      assertImageInvalidPluginError
    );

    // 4. Invalid UTF-8 bytes even with matching SHA-256 pin must fail closed.
    const badUtf8Path = path.join(root, 'bad-utf8.kar.json');
    const badUtf8Bytes = Buffer.from([0x7b, 0xff, 0x7d]);
    await writeFile(badUtf8Path, badUtf8Bytes);
    await assert.rejects(
      () =>
        pinConfiguredGraphs(
          {
            ...config,
            mounts: [
              {
                ...config.mounts[0],
                kar: {
                  graphPath: badUtf8Path,
                  graphSha256: hash(badUtf8Bytes),
                },
              },
            ],
          },
          service
        ),
      assertImageInvalidPluginError
    );

    // 5. JSON with own __proto__ key must fail closed.
    const protoJsonPath = path.join(root, 'proto.kar.json');
    const protoBytes = Buffer.from('{"__proto__":{"polluted":true},"ok":1}\n');
    await writeFile(protoJsonPath, protoBytes);
    await assert.rejects(
      () =>
        pinConfiguredGraphs(
          {
            ...config,
            mounts: [
              {
                ...config.mounts[0],
                kar: {
                  graphPath: protoJsonPath,
                  graphSha256: hash(protoBytes),
                },
              },
            ],
          },
          service
        ),
      assertImageInvalidPluginError
    );

    // 6. Multi-chunk (> 65536 bytes) valid .kar.json pins cleanly with owned-chunk copies.
    const paddedPath = path.join(root, 'padded-multi-chunk.kar.json');
    const paddedJson = `${JSON.stringify(sidecar)}${' '.repeat(75_000)}\n`;
    const paddedBytes = Buffer.from(paddedJson, 'utf8');
    assert.ok(paddedBytes.byteLength > 65_536);
    await writeFile(paddedPath, paddedBytes);
    const pinnedMulti = await pinConfiguredGraphs(
      {
        ...config,
        mounts: [
          {
            ...config.mounts[0],
            kar: { graphPath: paddedPath, graphSha256: hash(paddedBytes) },
          },
        ],
      },
      service
    );
    assert.equal(pinnedMulti.size, 1);
    assert.equal(pinnedMulti.get('policy').graphSha256, hash(paddedBytes));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('W10-BUG-16: pinConfiguredGraphs guards revoked Proxies, stripped exotics, sparse arrays, -0, NUL paths, and throwing getters', async () => {
  const { root, config, service, graphPath, graphBytes } =
    await createGraphFixture();
  try {
    const revoked = makeRevokedProxy();
    const throwingObj = new Proxy(
      {},
      {
        get() {
          throw new Error('boom-get');
        },
        getOwnPropertyDescriptor() {
          throw new Error('boom-desc');
        },
      }
    );

    // Top-level invalid config (including undefined/revoked Proxy that previously crashed default arg).
    for (const badConfig of [
      undefined,
      null,
      42,
      'x',
      [],
      revoked,
      throwingObj,
    ]) {
      await assert.rejects(
        () => pinConfiguredGraphs(badConfig, service),
        assertImageInvalidPluginError
      );
    }

    // All stripped built-in exotics rejected for config, mount, and kar.
    for (const exotic of strippedExotics()) {
      await assert.rejects(
        () => pinConfiguredGraphs(exotic, service),
        assertImageInvalidPluginError
      );
      await assert.rejects(
        () =>
          pinConfiguredGraphs(
            { ...config, mounts: [{ ...config.mounts[0], kar: exotic }] },
            service
          ),
        assertImageInvalidPluginError
      );
    }

    // Revoked/invalid service and service throwing a revoked Proxy must fail with IMAGE_INVALID.
    await assert.rejects(
      () => pinConfiguredGraphs(config, revoked),
      assertImageInvalidPluginError
    );
    await assert.rejects(
      () =>
        pinConfiguredGraphs(config, {
          readAuthorizedMount() {
            throw revoked;
          },
        }),
      assertImageInvalidPluginError
    );

    // -0 and invalid maxImageBytes must be rejected.
    for (const badMax of [
      -0,
      0,
      -5,
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      '1024',
    ]) {
      await assert.rejects(
        () =>
          pinConfiguredGraphs({ ...config, maxImageBytes: badMax }, service),
        assertImageInvalidPluginError
      );
    }

    // Sparse arrays rejected in O(1) and 0 -> -0 mutating length rejected.
    const sparse = new Array(10_000_000);
    sparse[0] = config.mounts[0];
    const started = performance.now();
    await assert.rejects(
      () => pinConfiguredGraphs({ ...config, mounts: sparse }, service),
      assertImageInvalidPluginError
    );
    assert.ok(performance.now() - started < 500);

    let lenReads = 0;
    const negZeroMutatingArray = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') {
          lenReads += 1;
          return lenReads === 1 ? 0 : -0;
        }
        return Reflect.get(target, prop, receiver);
      },
    });
    await assert.rejects(
      () =>
        pinConfiguredGraphs(
          { ...config, mounts: negZeroMutatingArray },
          service
        ),
      assertImageInvalidPluginError
    );

    // NUL byte in graphPath, mountId, agentId, or agents rejected.
    await assert.rejects(
      () =>
        pinConfiguredGraphs(
          {
            ...config,
            mounts: [
              {
                ...config.mounts[0],
                kar: {
                  graphPath: `${graphPath}\0.kar.json`,
                  graphSha256: hash(graphBytes),
                },
              },
            ],
          },
          service
        ),
      assertImageInvalidPluginError
    );
    await assert.rejects(
      () => pinConfiguredGraphs(config, service, 'mcp\0'),
      assertImageInvalidPluginError
    );

    // Duplicate mount IDs rejected.
    await assert.rejects(
      () =>
        pinConfiguredGraphs(
          { ...config, mounts: [config.mounts[0], config.mounts[0]] },
          service
        ),
      assertImageInvalidPluginError
    );

    // Throwing getter on mount.kar rejected cleanly.
    const hostileMount = { ...config.mounts[0] };
    Object.defineProperty(hostileMount, 'kar', {
      enumerable: true,
      get() {
        throw new Error('hostile-kar');
      },
    });
    await assert.rejects(
      () => pinConfiguredGraphs({ ...config, mounts: [hostileMount] }, service),
      assertImageInvalidPluginError
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
