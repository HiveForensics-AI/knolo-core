import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import { compileCegSource, parseCegSource } from '@knolo/core/kar/authoring';
import { knoloMastraTools } from '../dist/index.js';

const executeOptions = { toolCallId: 't-guard', messages: [] };

function hash(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function makeRevokedProxy(target = {}) {
  const pair = Proxy.revocable(target, {});
  pair.revoke();
  return pair.proxy;
}

function assertQueryInvalid(error) {
  assert.equal(error instanceof TypeError, false);
  assert.equal(error instanceof Error, true);
  assert.match(error.message, /^QUERY_INVALID: /);
  return true;
}

function assertToolFailure(error) {
  assert.equal(error instanceof TypeError, false);
  assert.equal(error instanceof Error, true);
  assert.match(error.message, /^(QUERY_INVALID|IMAGE_UNAVAILABLE): /);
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

async function createToolsFixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-mastra-guard-'));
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
        bytes: new TextEncoder().encode('Alpha policy clause for refunds.'),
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

  const config = {
    agentId: 'mcp',
    auditDir: path.join(root, 'audit'),
    mounts: [
      {
        id: 'policy',
        path: imagePath,
        sha256: hash(image.bytes),
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['mcp'],
        principal: 'mcp:reader',
        kite: {},
        kar: { graphPath, graphSha256: hash(graphBytes) },
      },
    ],
  };
  const tools = await knoloMastraTools(config);
  return { root, image, tools };
}

test('W10-BUG-14: mastra tool execute routes revoked Proxy, hostile getters/contexts, and stripped exotics through toolFailure', async () => {
  const { root, tools } = await createToolsFixture();
  try {
    const toolNames = [
      'knolo_search',
      'knolo_get',
      'knolo_verify',
      'knolo_status',
      'knolo_kite_evaluate',
      'knolo_kite_verify',
      'knolo_kar_evaluate',
      'knolo_kar_verify',
      'knolo_cortex_verify',
    ];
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
    const nonEnumProto = {};
    Object.defineProperty(nonEnumProto, '__proto__', {
      value: { polluted: true },
      enumerable: false,
    });

    for (const name of toolNames) {
      for (const bad of [
        undefined,
        null,
        42,
        'text',
        [],
        revoked,
        throwingObj,
        JSON.parse('{"__proto__":{"polluted":true}}'),
        nonEnumProto,
      ]) {
        await assert.rejects(
          () => tools[name].execute(bad, executeOptions),
          assertQueryInvalid,
          `${name} must fail closed via toolFailure`
        );
      }
    }

    for (const exotic of strippedExotics()) {
      await assert.rejects(
        () => tools.knolo_verify.execute(exotic, executeOptions),
        assertQueryInvalid
      );
    }

    // Revoked Proxy context must also route through toolFailure without raw TypeError.
    await assert.rejects(
      () => tools.knolo_verify.execute({}, revoked),
      assertToolFailure
    );

    // Resuming context skips Mastra input validation; inner execute must still reject safely.
    await assert.rejects(
      () => tools.knolo_verify.execute(undefined, { resumeData: 1 }),
      assertQueryInvalid
    );

    // Throwing getter on own field must route through QUERY_INVALID.
    const getterHostile = {};
    Object.defineProperty(getterHostile, 'imageId', {
      enumerable: true,
      get() {
        throw new Error('hostile-getter');
      },
    });
    await assert.rejects(
      () => tools.knolo_verify.execute(getterHostile, executeOptions),
      assertQueryInvalid
    );

    // Nested revoked Proxy, cycles, sparse arrays, and mutating 0 -> -0 length fail cleanly.
    await assert.rejects(
      () =>
        tools.knolo_kar_evaluate.execute(
          { mountId: 'policy', proposition: 'alpha', plan: revoked },
          executeOptions
        ),
      assertQueryInvalid
    );
    await assert.rejects(
      () =>
        tools.knolo_kar_verify.execute(
          {
            mountId: 'policy',
            proposition: 'alpha',
            plan: {},
            dossier: { manifest: revoked, certificate: {} },
          },
          executeOptions
        ),
      assertQueryInvalid
    );
    await assert.rejects(
      () =>
        tools.knolo_cortex_verify.execute(
          { mountId: 'policy', answer: revoked },
          executeOptions
        ),
      assertQueryInvalid
    );
    await assert.rejects(
      () =>
        tools.knolo_kite_evaluate.execute(
          { mountId: 'policy', contract: revoked, rules: {} },
          executeOptions
        ),
      assertQueryInvalid
    );
    const cyclic = {};
    cyclic.self = cyclic;
    await assert.rejects(
      () =>
        tools.knolo_kar_evaluate.execute(
          { mountId: 'policy', proposition: 'alpha', plan: cyclic },
          executeOptions
        ),
      assertQueryInvalid
    );

    const sparse = new Array(10_000_000);
    sparse[0] = 'policy';
    const started = performance.now();
    await assert.rejects(
      () =>
        tools.knolo_search.execute(
          { query: 'alpha', imageIds: sparse },
          executeOptions
        ),
      assertQueryInvalid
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
        tools.knolo_search.execute(
          { query: 'alpha', imageIds: negZeroMutatingArray },
          executeOptions
        ),
      assertQueryInvalid
    );

    // Single-read TOCTOU getter protection on kiteRequest optional fields.
    let reads = 0;
    const toctouKite = {
      mountId: 'policy',
      contract: {},
      rules: {},
      get completeness() {
        reads += 1;
        return reads === 1 ? undefined : revoked;
      },
    };
    try {
      await tools.knolo_kite_evaluate.execute(toctouKite, executeOptions);
    } catch (error) {
      assertToolFailure(error);
    }
    assert.equal(reads, 1);

    // inputSchema safeParse must reject revoked Proxy and stripped exotics without throwing.
    assert.equal(
      tools.knolo_kar_evaluate.inputSchema.safeParse({
        mountId: 'policy',
        proposition: 'alpha',
        plan: revoked,
      }).success,
      false
    );
    assert.equal(
      tools.knolo_kite_evaluate.inputSchema.safeParse({
        mountId: 'policy',
        contract: Object.setPrototypeOf(new URL('https://example.com'), null),
        rules: {},
      }).success,
      false
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('W10-BUG-14: knolo_get rejects -0 in inputSchema and execute while accepting 0', async () => {
  const { root, image, tools } = await createToolsFixture();
  try {
    const search = await tools.knolo_search.execute(
      { query: 'Alpha' },
      executeOptions
    );
    assert.ok(search.hits.length >= 1);
    const objectId = search.hits[0].objectId;
    const baseArgs = {
      imageId: 'policy',
      objectId,
      stateRoot: image.stateRoot,
    };

    assert.equal(
      tools.knolo_get.inputSchema.safeParse({ ...baseArgs, start: -0 }).success,
      false
    );
    assert.equal(
      tools.knolo_get.inputSchema.safeParse({ ...baseArgs, end: -0 }).success,
      false
    );
    assert.equal(
      tools.knolo_get.inputSchema.safeParse({ ...baseArgs, start: 0, end: 5 })
        .success,
      true
    );

    const negStartRes = await tools.knolo_get.execute(
      { ...baseArgs, start: -0 },
      executeOptions
    );
    assert.equal(negStartRes?.error, true);

    const negEndRes = await tools.knolo_get.execute(
      { ...baseArgs, end: -0 },
      executeOptions
    );
    assert.equal(negEndRes?.error, true);

    // When Mastra validation is bypassed via resumeData, inner execute still rejects -0.
    await assert.rejects(
      () =>
        tools.knolo_get.execute(
          { ...baseArgs, start: -0 },
          { resumeData: { bypassed: true } }
        ),
      assertQueryInvalid
    );
    await assert.rejects(
      () =>
        tools.knolo_get.execute(
          { ...baseArgs, end: -0 },
          { resumeData: { bypassed: true } }
        ),
      assertQueryInvalid
    );

    const got = await tools.knolo_get.execute(
      { ...baseArgs, start: 0, end: 5 },
      executeOptions
    );
    assert.equal(got.content, 'Alpha');
    assert.equal(got.start, 0);
    assert.equal(got.end, 5);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
