import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  appendKnowledgeQueryHistoryV5,
  canonicalCbor,
  createKnowledgeImageV5,
  createKnowledgeQueryIndexV5,
  createKnowledgeQueryHistoryV5,
  deserializeKnowledgeQueryHistoryV1,
  digestDomain,
  evaluateKnowledgeQueryPolicyV5,
  mountKnowledgeImageV5,
  queryKnowledgeImageV5,
  serializeKnowledgeQueryHistoryV1,
  verifyKnowledgeQueryHistoryV5,
  verifyKnowledgeQueryResultV5,
  verifyKnoloReceiptBundleV1,
} from '../dist/index.js';
import { assertWithinSerializationBudget } from '../dist/cbor.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');

function makeV2Image() {
  return createKnowledgeImageV5({
    actor: 'test',
    objects: [
      {
        kind: 'chunk',
        bytes: Buffer.from('café\n'),
        meta: {
          tag: '\uFFFD',
          emoji: '\uD83D\uDE00',
          name: '\u1C89',
        },
      },
    ],
  });
}

function makeBaseV2Plan(overrides = {}) {
  return {
    version: 2,
    source: 'knowledge-image-v5',
    kind: 'chunk',
    filters: [],
    search: null,
    limit: 8,
    textQuery: {
      mode: 'all',
      rank: 'id',
      matcher: 'unicode-nfkc-v2',
      terms: [{ text: 'café', phrase: false }],
    },
    ...overrides,
  };
}

test('v2 plans reject lone UTF-16 surrogates in filters, kind, orderBy, joins, and direct history append; U+FFFD and valid pairs replay identically', () => {
  const image = makeV2Image();

  // Lone high surrogate (U+D800) and lone low surrogate (U+DC00) must fail before producing any result.
  const badPlans = [
    makeBaseV2Plan({
      filters: [{ field: 'meta.tag', op: '=', value: '\uD800' }],
    }),
    makeBaseV2Plan({
      filters: [{ field: 'meta.tag', op: '=', value: '\uDC00' }],
    }),
    makeBaseV2Plan({
      filters: [{ field: 'meta.\uD800', op: '=', value: 'x' }],
    }),
    makeBaseV2Plan({ kind: 'chunk\uD800' }),
    makeBaseV2Plan({ orderBy: { field: 'meta.\uDC00', direction: 'asc' } }),
    makeBaseV2Plan({
      joins: [{ kind: 'chunk\uD800', leftField: 'id', rightField: 'id' }],
    }),
  ];

  for (const badPlan of badPlans) {
    assert.throws(
      () => queryKnowledgeImageV5(image, badPlan),
      /well-formed UTF-16/
    );
    const forgedResult = {
      version: 1,
      stateRoot: image.stateRoot,
      plan: badPlan,
      planRoot: digestDomain('query-plan', canonicalCbor(badPlan)),
      hits: [],
      resultRoot: digestDomain('query-result', canonicalCbor([])),
    };
    assert.throws(
      () =>
        appendKnowledgeQueryHistoryV5(
          createKnowledgeQueryHistoryV5(),
          forgedResult,
          1
        ),
      /well-formed UTF-16/
    );
  }

  // U+FFFD and valid surrogate pairs (😀 U+1F600) must execute and round-trip through history identically.
  for (const [field, value] of [
    ['meta.tag', '\uFFFD'],
    ['meta.emoji', '\uD83D\uDE00'],
  ]) {
    const goodPlan = makeBaseV2Plan({
      filters: [{ field, op: '=', value }],
    });
    const res1 = queryKnowledgeImageV5(image, goodPlan);
    assert.equal(res1.hits.length, 1);
    const history = appendKnowledgeQueryHistoryV5(
      createKnowledgeQueryHistoryV5(),
      res1,
      1
    );
    const bytes = serializeKnowledgeQueryHistoryV1(history);
    const decoded = deserializeKnowledgeQueryHistoryV1(bytes);
    const res2 = queryKnowledgeImageV5(image, decoded.entries[0].plan);
    assert.equal(res2.planRoot, res1.planRoot);
    assert.equal(res2.resultRoot, res1.resultRoot);
    assert.deepEqual(res2.hits, res1.hits);
  }
});

test('v2 plans enforce one shared language across execution, verification, and history (op, join.kind, closed keys)', () => {
  const image = makeV2Image();

  const invalidPlans = [
    [
      'non-= filter op',
      makeBaseV2Plan({
        filters: [{ field: 'meta.tag', op: '!=', value: '\uFFFD' }],
      }),
    ],
    [
      'numeric join.kind',
      makeBaseV2Plan({
        joins: [{ kind: 123, leftField: 'id', rightField: 'id' }],
      }),
    ],
    [
      'null joins',
      makeBaseV2Plan({
        joins: null,
      }),
    ],
    [
      'unknown top-level extension key',
      makeBaseV2Plan({
        extension: 1,
      }),
    ],
    [
      'unknown filter key',
      makeBaseV2Plan({
        filters: [{ field: 'meta.tag', op: '=', value: '\uFFFD', extra: 1 }],
      }),
    ],
  ];

  for (const [label, badPlan] of invalidPlans) {
    assert.throws(
      () => queryKnowledgeImageV5(image, badPlan),
      /Malformed V5 (version 2 query|query history)/,
      `execute must reject ${label}`
    );
    const forgedResult = {
      version: 1,
      stateRoot: image.stateRoot,
      plan: badPlan,
      planRoot: digestDomain('query-plan', canonicalCbor(badPlan)),
      hits: [],
      resultRoot: digestDomain('query-result', canonicalCbor([])),
    };
    assert.throws(
      () => verifyKnowledgeQueryResultV5(image, forgedResult),
      /Malformed V5 (version 2 query|query history)/,
      `verify must reject ${label}`
    );
    assert.throws(
      () =>
        appendKnowledgeQueryHistoryV5(
          createKnowledgeQueryHistoryV5(),
          forgedResult,
          1
        ),
      /Malformed V5 (version 2 query|query history)/,
      `history append must reject ${label}`
    );
  }
});

test('unicode-nfkc-v2 textQuery matching on Unicode 17.0 casefold pair U+1C89/U+1C8A is deterministic', () => {
  const image = createKnowledgeImageV5({
    actor: 'test',
    objects: [
      {
        kind: 'chunk',
        bytes: Buffer.from('\u1C89\n'),
        meta: {},
      },
    ],
  });
  const res = queryKnowledgeImageV5(
    image,
    makeBaseV2Plan({
      textQuery: {
        mode: 'all',
        rank: 'id',
        matcher: 'unicode-nfkc-v2',
        terms: [{ text: '\u1C8A', phrase: false }],
      },
    })
  );
  assert.equal(res.hits.length, 1);
});

test('assertWithinSerializationBudget rejects DAG expansion above configured work/byte limits before serialization', () => {
  // Small payload just below and just above configurable limits.
  const ok = assertWithinSerializationBudget(
    { a: 'hello', b: [1, 2] },
    { maxWork: 10, maxBytes: 256 }
  );
  assert.ok(ok.work <= 10);
  assert.ok(ok.bytes <= 256);

  assert.throws(
    () =>
      assertWithinSerializationBudget(
        { a: 'hello', b: [1, 2] },
        { maxWork: ok.work - 1, maxBytes: 256 }
      ),
    /serialization work budget exceeded/
  );
  assert.throws(
    () =>
      assertWithinSerializationBudget(
        { a: 'hello', b: [1, 2] },
        { maxWork: 100, maxBytes: ok.bytes - 1 }
      ),
    /serialization byte budget exceeded/
  );

  // 30-level binary DAG: 31 unique objects, 2^30 expanded leaves.
  // Must be rejected in milliseconds without exponential traversal or OOM.
  let dag = { v: 1 };
  for (let i = 0; i < 30; i += 1) {
    dag = { a: dag, b: dag };
  }
  const t0 = Date.now();
  assert.throws(
    () => assertWithinSerializationBudget(dag),
    /serialization (work|byte) budget exceeded/
  );
  assert.throws(
    () => canonicalCbor(dag),
    /serialization (work|byte) budget exceeded/
  );
  assert.ok(Date.now() - t0 < 500, 'DAG budget rejection must be O(V+E) fast');
});

test('conformance/v5 query-v1 (unchanged) and query-v2-text-matcher reference fixtures match core execution', () => {
  const imageBytes = Buffer.from(
    readFileSync(
      path.join(repoRoot, 'conformance/v5/knowledge-image-v5.fixture.base64'),
      'utf8'
    ).trim(),
    'base64'
  );
  const image = mountKnowledgeImageV5(imageBytes);

  const v1Fixture = JSON.parse(
    readFileSync(
      path.join(repoRoot, 'conformance/v5/query-v1.fixture.json'),
      'utf8'
    )
  );
  const v1Res = queryKnowledgeImageV5(image, v1Fixture.expression);
  assert.equal(v1Res.plan.version, 1);
  assert.equal(v1Res.stateRoot, v1Fixture.stateRoot);
  assert.equal(v1Res.planRoot, v1Fixture.planRoot);
  assert.equal(v1Res.resultRoot, v1Fixture.resultRoot);
  assert.deepEqual(
    v1Res.hits.map((h) => h.objectId),
    v1Fixture.objectIds
  );

  const v2Fixture = JSON.parse(
    readFileSync(
      path.join(repoRoot, 'conformance/v5/query-v2-text-matcher.fixture.json'),
      'utf8'
    )
  );
  const v2Res = queryKnowledgeImageV5(image, v2Fixture.plan);
  assert.equal(v2Res.plan.version, 2);
  assert.equal(v2Res.stateRoot, v2Fixture.stateRoot);
  assert.equal(v2Res.planRoot, v2Fixture.planRoot);
  assert.equal(v2Res.resultRoot, v2Fixture.resultRoot);
  assert.deepEqual(
    v2Res.hits.map((h) => h.objectId),
    v2Fixture.objectIds
  );
});

test('public TypeScript consumer compatibility: parseKnowledgeQueryV5 returns literal version 1 (no TS2322)', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-ts-compat-'));
  try {
    writeFileSync(
      path.join(dir, 'consumer.ts'),
      [
        "import { parseKnowledgeQueryV5, queryKnowledgeImageV5, type KnowledgeQueryPlanV1, type KnowledgeQueryPlanV2 } from '@knolo/core';",
        "const plan: KnowledgeQueryPlanV1 = parseKnowledgeQueryV5('FROM chunk');",
        'const version: 1 = plan.version;',
        'const v2Plan: KnowledgeQueryPlanV2 = {',
        '  version: 2,',
        "  source: 'knowledge-image-v5',",
        "  kind: 'chunk',",
        '  filters: [],',
        '  search: null,',
        '  limit: 10,',
        "  textQuery: { mode: 'all', rank: 'relevance', matcher: 'unicode-nfkc-v2', terms: [{ text: 'café', phrase: false }] },",
        '};',
        'void version; void v2Plan; void queryKnowledgeImageV5;',
        '',
      ].join('\n')
    );
    writeFileSync(
      path.join(dir, 'tsconfig.json'),
      JSON.stringify(
        {
          compilerOptions: {
            strict: true,
            noEmit: true,
            target: 'ES2022',
            module: 'NodeNext',
            moduleResolution: 'NodeNext',
            paths: {
              '@knolo/core': [
                path.join(repoRoot, 'packages/core/dist/index.d.ts'),
              ],
            },
          },
          include: ['consumer.ts'],
        },
        null,
        2
      )
    );
    const require = createRequire(import.meta.url);
    const tscScript = require.resolve('typescript/bin/tsc');
    execFileSync(
      process.execPath,
      [tscScript, '-p', path.join(dir, 'tsconfig.json')],
      {
        stdio: 'pipe',
      }
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('v2 query plans reject -0 and non-safe-integer filter values consistently with query history', () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('hello world'),
        meta: { n: 0 },
      },
    ],
    events: [],
  });
  for (const badValue of [-0, 1.5, Number.MAX_SAFE_INTEGER + 2]) {
    assert.throws(
      () =>
        queryKnowledgeImageV5(image, {
          version: 2,
          source: 'knowledge-image-v5',
          kind: null,
          filters: [{ field: 'meta.n', op: '=', value: badValue }],
          search: null,
          limit: 10,
          textQuery: {
            mode: 'all',
            rank: 'id',
            matcher: 'unicode-nfkc-v2',
            terms: [{ text: 'hello', phrase: false }],
          },
        }),
      /Malformed V5 version 2 query filter/
    );
  }
});

test('valid legacy images larger than 16 MiB still create and mount under the serialization byte budget', () => {
  const payload = new Uint8Array(17 * 1024 * 1024);
  payload[0] = 0x4b;
  payload[payload.length - 1] = 0x5a;
  const created = createKnowledgeImageV5({
    objects: [{ kind: 'source', bytes: payload, meta: { label: 'large' } }],
    events: [],
  });
  const mounted = mountKnowledgeImageV5(created.bytes);
  assert.equal(mounted.stateRoot, created.stateRoot);
  assert.equal(mounted.objects.length, 1);
  assert.equal(mounted.objects[0].bytes.length, payload.length);
});

test('mixed-case metadata filter returns identical hits with and without a query index', () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('hello world'),
        meta: { Owner: 'Alice' },
      },
    ],
    events: [],
  });
  const index = createKnowledgeQueryIndexV5(image);
  const plan = {
    version: 2,
    source: 'knowledge-image-v5',
    kind: null,
    filters: [{ field: 'meta.Owner', op: '=', value: 'alice' }],
    search: null,
    limit: 10,
    textQuery: {
      mode: 'all',
      rank: 'id',
      matcher: 'unicode-nfkc-v2',
      terms: [{ text: 'hello', phrase: false }],
    },
  };
  const unindexed = queryKnowledgeImageV5(image, plan);
  const indexed = queryKnowledgeImageV5(image, plan, index);
  assert.equal(unindexed.hits.length, 1);
  assert.equal(indexed.hits.length, 1);
  assert.deepEqual(indexed.hits, unindexed.hits);
  assert.equal(indexed.resultRoot, unindexed.resultRoot);
});

test('assertWithinSerializationBudget checks maxDepth for a shared DAG node reused deeper and rejects a huge sparse array in O(present entries)', () => {
  const shared = { a: { b: { c: 1 } } };
  const dag = { x: shared, y: { p: { q: shared } } };
  const tree = {
    x: { a: { b: { c: 1 } } },
    y: { p: { q: { a: { b: { c: 1 } } } } },
  };
  // Deepest container sits at depth 6 on both the tree and the shared DAG.
  for (const value of [tree, dag]) {
    assert.throws(
      () => assertWithinSerializationBudget(value, { maxDepth: 5 }),
      /serialization depth budget exceeded/
    );
    assert.doesNotThrow(() =>
      assertWithinSerializationBudget(value, { maxDepth: 6 })
    );
  }

  let reads = 0;
  const sparse = new Proxy(new Array(10_000_000), {
    getOwnPropertyDescriptor(target, key) {
      reads += 1;
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  const started = Date.now();
  // Its 10,000,000 holes are charged from length in O(1) (for dictionary-mode
  // sparse arrays) and exceed the work budget, without inspecting the indices.
  assert.throws(
    () => assertWithinSerializationBudget(sparse),
    /V5 serialization work budget exceeded\./
  );
  assert.ok(reads <= 2, `sparse array inspected ${reads} indices`);
  assert.ok(Date.now() - started < 5000);
  assert.throws(
    () => canonicalCbor(new Array(10_000_000)),
    /V5 serialization work budget exceeded\./
  );
  const smallSparse = [];
  smallSparse.length = 1;
  assert.throws(
    () => canonicalCbor(smallSparse),
    /Sparse arrays are not supported/
  );
});

test('assertWithinSerializationBudget measures array entries after a sparse hole', () => {
  let dag = { v: 1 };
  for (let i = 0; i < 30; i++) dag = { a: dag, b: dag };
  const nonEnumerable = [];
  Object.defineProperty(nonEnumerable, '0', {
    value: dag,
    enumerable: false,
    configurable: true,
    writable: true,
  });
  for (const [label, value] of [
    ['[, dag30]', [, dag]],
    ['[dag30]', [dag]],
    ['[1, , dag30]', [1, , dag]],
    ['{ nested: [[, dag30]] }', { nested: [[, dag]] }],
    ['non-enumerable index', nonEnumerable],
  ]) {
    const started = Date.now();
    assert.throws(
      () => assertWithinSerializationBudget(value),
      /V5 serialization work budget exceeded\./,
      label
    );
    assert.ok(Date.now() - started < 5000, label + ' must be rejected fast');
  }
  // Huge sparse arrays are rejected in O(present entries): their holes are
  // charged from length, because JSON serialization walks every index.
  const oneHole = [];
  oneHole[100_000_000] = 1;
  for (const sparse of [
    new Array(0xffffffff),
    new Array(10_000_000),
    oneHole,
  ]) {
    const started = Date.now();
    assert.throws(
      () => assertWithinSerializationBudget(sparse),
      /V5 serialization work budget exceeded\./
    );
    assert.ok(Date.now() - started < 5000);
  }
  // Small sparse arrays stay within the budget; each hole costs 1 work and 5 bytes.
  const trailingHole = [1, 2, ,];
  const dense = assertWithinSerializationBudget([1, 2]);
  assert.deepEqual(assertWithinSerializationBudget(trailingHole), {
    work: dense.work + 1,
    bytes: dense.bytes + 5,
    height: dense.height,
  });
  // Depth tracking still counts containers below arrays with holes.
  assert.throws(
    () => assertWithinSerializationBudget([, [[[[1]]]]], { maxDepth: 3 }),
    /serialization depth budget exceeded/
  );
});

test('verifyKnoloReceiptBundleV1 rejects an evidence receipt with [, dag30] in returned immediately', () => {
  const image = createKnowledgeImageV5({
    actor: 'serialization-budget',
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('billing note'),
        meta: { path: 'billing.md' },
      },
    ],
  });
  const byteSha256 = createHash('sha256').update(image.bytes).digest('hex');
  let dag = { v: 1 };
  for (let i = 0; i < 30; i++) dag = { a: dag, b: dag };
  const bundle = {
    version: 'knolo-receipt-bundle-v1',
    type: 'knolo-mcp-evidence-receipt-v1',
    pack: { byteSha256, stateRoot: image.stateRoot },
    principal: 'box:reader',
    policy: { version: 1, default: 'deny', rules: [] },
    redacted: null,
    receipt: {
      version: 'knolo-mcp-evidence-receipt-v1',
      receiptId: 'er_0123456789abcdef01234567',
      createdAt: '2026-12-01T00:00:00.000Z',
      imageId: 'skills',
      byteSha256,
      stateRoot: image.stateRoot,
      caller: { agentId: 'mcp' },
      tool: 'knolo_kite_verify',
      graphSha256: null,
      outcome: { ok: true, status: 'SATISFIED', code: 'ok' },
      returned: [, dag],
      recordDigest: 'a'.repeat(64),
    },
  };
  const started = Date.now();
  assert.throws(
    () => verifyKnoloReceiptBundleV1(bundle, image.bytes),
    /Query receipt returned entries are invalid\.|V5 serialization work budget exceeded\./
  );
  assert.ok(Date.now() - started < 5000);
});
test('sparse array length bombs are rejected immediately by the serialization budget and by verifyKnoloReceiptBundleV1', () => {
  const oneHole = [];
  oneHole[100_000_000] = 1;
  for (const [label, sparse] of [
    ['new Array(0xffffffff)', new Array(0xffffffff)],
    ['a[100_000_000] = 1', oneHole],
    ['new Array(50_000_000)', new Array(50_000_000)],
  ]) {
    const started = performance.now();
    assert.throws(
      () => assertWithinSerializationBudget(sparse),
      /V5 serialization (work|byte) budget exceeded\./,
      label
    );
    assert.ok(
      performance.now() - started < 500,
      label + ' must be rejected in < 500 ms'
    );
  }

  const image = createKnowledgeImageV5({
    actor: 'serialization-budget',
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('billing note'),
        meta: { path: 'billing.md' },
      },
    ],
  });
  const byteSha256 = createHash('sha256').update(image.bytes).digest('hex');
  const evidenceBundle = (returned) => ({
    version: 'knolo-receipt-bundle-v1',
    type: 'knolo-mcp-evidence-receipt-v1',
    pack: { byteSha256, stateRoot: image.stateRoot },
    principal: 'box:reader',
    policy: { version: 1, default: 'deny', rules: [] },
    redacted: null,
    receipt: {
      version: 'knolo-mcp-evidence-receipt-v1',
      receiptId: 'er_0123456789abcdef01234567',
      createdAt: '2026-12-01T00:00:00.000Z',
      imageId: 'skills',
      byteSha256,
      stateRoot: image.stateRoot,
      caller: { agentId: 'mcp' },
      tool: 'knolo_kite_verify',
      graphSha256: null,
      outcome: { ok: true, status: 'SATISFIED', code: 'ok' },
      returned,
      recordDigest: 'a'.repeat(64),
    },
  });
  const returnedHole = [];
  returnedHole[100_000_000] = 1;
  let dag = { v: 1 };
  for (let i = 0; i < 30; i++) dag = { a: dag, b: dag };
  for (const [label, returned] of [
    ['new Array(0xffffffff)', new Array(0xffffffff)],
    ['a[100_000_000] = 1', returnedHole],
    ['[, dag30]', [, dag]],
  ]) {
    const started = performance.now();
    assert.throws(
      () => verifyKnoloReceiptBundleV1(evidenceBundle(returned), image.bytes),
      (error) => {
        assert.ok(error instanceof Error, label);
        assert.ok(!(error instanceof RangeError), label + ': ' + error.message);
        assert.match(
          error.message,
          /Query receipt returned entries are invalid\.|Receipt bundle must be a plain object|V5 serialization (work|byte) budget exceeded\./,
          label
        );
        return true;
      },
      label
    );
    assert.ok(
      performance.now() - started < 500,
      label + ' must be rejected in < 500 ms'
    );
  }
});

test('exact CBOR byte budget accepts realistic 300k events, 600k objects, and TypedArrays while rejecting bombs', () => {
  const digest = 'sha256-' + 'a'.repeat(64);
  // 300,000 realistic document.put events with 71-char digests (~158 MiB exact CBOR, < 520 MiB cap).
  const events = new Array(300_000);
  for (let i = 0; i < events.length; i++) {
    events[i] = {
      id: digest,
      version: 1,
      type: 'document.put',
      actor: 'box',
      actorCounter: i + 1,
      parentIds: [digest],
      objectId: digest,
      payloadDigest: digest,
      prevDigest: digest,
      rootDigest: digest,
    };
  }
  const eventBudget = assertWithinSerializationBudget(events);
  assert.ok(eventBudget.work > 5_000_000);
  assert.ok(eventBudget.bytes < 200 * 1024 * 1024);

  // 600,000 realistic objects with 200-byte payloads (~180 MiB exact CBOR).
  const payload = new Uint8Array(200);
  const objects = new Array(600_000);
  for (let i = 0; i < objects.length; i++) {
    objects[i] = { id: digest, kind: 'chunk', bytes: payload, meta: { n: i } };
  }
  const objBudget = assertWithinSerializationBudget(objects);
  assert.ok(objBudget.work > 5_000_000);
  assert.ok(objBudget.bytes < 260 * 1024 * 1024);
  assert.equal(objBudget.height, 2);

  // TypedArrays are accounted in O(1) via byteLength rather than Object.keys.
  const startedTyped = performance.now();
  const typedBudget = assertWithinSerializationBudget(
    new Int32Array(2_000_000)
  );
  assert.equal(typedBudget.work, 1);
  assert.ok(typedBudget.bytes >= 8_000_000 && typedBudget.bytes < 8_000_016);
  assert.ok(performance.now() - startedTyped < 100);

  // Sparse length bombs (>5M holes) are still rejected even inside a huge payload.
  const hugeSparse = new Array(10_000_000);
  assert.throws(
    () => assertWithinSerializationBudget({ big: objects, bomb: hugeSparse }),
    /V5 serialization work budget exceeded\./
  );
});

test('realistic multi-entry history exceeding 1,000,000 object references passes verify, append, serialize, and deserialize', () => {
  const img = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('alpha beta gamma delta epsilon'),
        meta: { path: 'a.md' },
      },
    ],
  });
  const res = queryKnowledgeImageV5(img, {
    version: 2,
    source: 'knowledge-image-v5',
    kind: 'chunk',
    filters: [],
    search: null,
    limit: 10,
    textQuery: {
      mode: 'all',
      rank: 'relevance',
      matcher: 'unicode-nfkc-v2',
      terms: [
        { text: 'alpha', phrase: false },
        { text: 'beta', phrase: false },
        { text: 'gamma', phrase: false },
        { text: 'delta', phrase: false },
        { text: 'epsilon', phrase: false },
      ],
    },
  });
  const one = appendKnowledgeQueryHistoryV5(
    createKnowledgeQueryHistoryV5(),
    res,
    1
  );
  const tmpl = one.entries[0];
  // 105,000 entries x 5 terms = 1,050,000+ object references (> 1,000,000 old cap).
  const N = 105_000;
  let entries = new Array(N);
  for (let i = 0; i < N; i++) {
    const seq = i + 1;
    const plan = {
      version: 2,
      source: 'knowledge-image-v5',
      kind: 'chunk',
      filters: [],
      search: null,
      limit: 10,
      textQuery: {
        mode: 'all',
        rank: 'relevance',
        matcher: 'unicode-nfkc-v2',
        terms: [
          { text: 'alpha', phrase: false },
          { text: 'beta', phrase: false },
          { text: 'gamma', phrase: false },
          { text: 'delta', phrase: false },
          { text: 'epsilon', phrase: false },
        ],
      },
    };
    const body = {
      version: 1,
      sequence: seq,
      at: seq,
      stateRoot: tmpl.stateRoot,
      planRoot: tmpl.planRoot,
      resultRoot: tmpl.resultRoot,
      plan,
    };
    entries[i] = {
      ...body,
      entryRoot: digestDomain('query-history-entry', canonicalCbor(body)),
    };
  }
  const historyRoot = digestDomain(
    'query-history',
    canonicalCbor({ version: 1, entries })
  );
  let history = { version: 1, entries, historyRoot };
  entries = null;
  assert.doesNotThrow(() => verifyKnowledgeQueryHistoryV5(history));
  const bytes = serializeKnowledgeQueryHistoryV1(history);
  history = null;
  const roundtrip = deserializeKnowledgeQueryHistoryV1(bytes);
  assert.equal(roundtrip.entries.length, N);
  const appended = appendKnowledgeQueryHistoryV5(roundtrip, res, N + 1);
  assert.equal(appended.entries.length, N + 1);
});

test('receipt bundle rejects oversize receipt.query and huge unknown-field primitive arrays before copying or folding', () => {
  const image = makeV2Image();
  const res = queryKnowledgeImageV5(image, {
    version: 2,
    source: 'knowledge-image-v5',
    kind: null,
    filters: [],
    search: null,
    limit: 10,
    textQuery: {
      mode: 'all',
      rank: 'relevance',
      matcher: 'unicode-nfkc-v2',
      terms: [{ text: 'cafe', phrase: false }],
    },
  });
  const policy = { version: 1, default: 'allow', rules: [] };
  const hugePrimitives = new Array(6_000_000).fill(0);
  const startedPrim = performance.now();
  assert.throws(
    () =>
      verifyKnoloReceiptBundleV1(
        {
          version: 'knolo-receipt-bundle-v1',
          type: 'openclaw-knolo-query-v2',
          pack: {
            byteSha256: createHash('sha256').update(image.bytes).digest('hex'),
            stateRoot: image.stateRoot,
          },
          principal: 'agent',
          policy,
          redacted: { caller: true },
          receipt: {
            version: 'openclaw-knolo-query-v2',
            receiptId: 'qr_0123456789abcdef01234567',
            createdAt: '2026-12-18T00:00:00Z',
            imageId: 'img-1',
            byteSha256: createHash('sha256').update(image.bytes).digest('hex'),
            stateRoot: image.stateRoot,
            query: 'cafe',
            queryResult: res,
            authorization: {
              version: 1,
              stateRoot: image.stateRoot,
              policyRoot: 'sha256-' + '0'.repeat(64),
              planRoot: res.planRoot,
              principal: 'agent',
              action: 'query',
              decision: 'allow',
              allowedHits: [],
              deniedHits: [],
              authorizationRoot: 'sha256-' + '0'.repeat(64),
            },
            returned: [],
          },
          extraHuge: hugePrimitives,
        },
        image.bytes
      ),
    /Receipt bundle has unknown field extraHuge\./
  );
  assert.ok(performance.now() - startedPrim < 500);

  // Hostile Proxy on bundle whose ownKeys trap throws must never leak its raw error.
  const hostileBundle = new Proxy(
    {},
    {
      ownKeys() {
        throw new Error('HOSTILE_OWN_KEYS_ERROR');
      },
    }
  );
  assert.throws(
    () => verifyKnoloReceiptBundleV1(hostileBundle, image.bytes),
    (err) => {
      assert.ok(err instanceof Error);
      assert.ok(!err.message.includes('HOSTILE_OWN_KEYS_ERROR'));
      assert.match(
        err.message,
        /Receipt bundle must be a plain object|Unsupported receipt bundle\./
      );
      return true;
    }
  );

  // M2: Oversize dense primitive array (6_000_000 elements) in a KNOWN field is
  // rejected in O(1) before Reflect.ownKeys allocates millions of index strings.
  const startedKnownHuge = performance.now();
  assert.throws(
    () =>
      queryKnowledgeImageV5(image, {
        version: 2,
        source: 'knowledge-image-v5',
        kind: 'chunk',
        filters: hugePrimitives,
        search: null,
        limit: 10,
        textQuery: {
          mode: 'all',
          rank: 'relevance',
          matcher: 'unicode-nfkc-v2',
          terms: [{ text: 'cafe', phrase: false }],
        },
      }),
    /V5 query plan must be a plain object/
  );
  assert.ok(performance.now() - startedKnownHuge < 500);

  const startedPolicyHuge = performance.now();
  assert.throws(
    () =>
      verifyKnoloReceiptBundleV1(
        {
          version: 'knolo-receipt-bundle-v1',
          type: 'openclaw-knolo-query-v2',
          pack: {
            byteSha256: createHash('sha256').update(image.bytes).digest('hex'),
            stateRoot: image.stateRoot,
          },
          principal: 'agent',
          policy: { version: 1, default: 'allow', rules: hugePrimitives },
          redacted: { caller: true },
          receipt: {
            version: 'openclaw-knolo-query-v2',
            receiptId: 'qr_0123456789abcdef01234567',
            createdAt: '2026-12-18T00:00:00Z',
            imageId: 'img-1',
            byteSha256: createHash('sha256').update(image.bytes).digest('hex'),
            stateRoot: image.stateRoot,
            query: 'cafe',
            queryResult: res,
            authorization: {
              version: 1,
              stateRoot: image.stateRoot,
              policyRoot: 'sha256-' + '0'.repeat(64),
              planRoot: res.planRoot,
              principal: 'agent',
              action: 'query',
              decision: 'allow',
              allowedHits: [],
              deniedHits: [],
              authorizationRoot: 'sha256-' + '0'.repeat(64),
            },
            returned: [],
          },
        },
        image.bytes
      ),
    /Receipt bundle must be a plain object/
  );
  assert.ok(performance.now() - startedPolicyHuge < 500);

  // M3: Oversize receipt.query (> 64 KiB) is rejected before Unicode folding on
  // an otherwise completely valid bundle (policy + authorization + image match).
  const policyImage = createKnowledgeImageV5({
    actor: 'test',
    policy,
    objects: [{ kind: 'chunk', bytes: Buffer.from('café\n'), meta: {} }],
  });
  const policyByteSha = createHash('sha256')
    .update(policyImage.bytes)
    .digest('hex');
  const policyRes = queryKnowledgeImageV5(policyImage, {
    version: 2,
    source: 'knowledge-image-v5',
    kind: 'chunk',
    filters: [],
    search: null,
    limit: 10,
    textQuery: {
      mode: 'all',
      rank: 'relevance',
      matcher: 'unicode-nfkc-v2',
      terms: [{ text: 'café', phrase: false }],
    },
  });
  assert.equal(policyRes.hits.length, 1);
  const policyAuth = evaluateKnowledgeQueryPolicyV5(
    policyImage,
    policyRes,
    policy,
    'agent',
    'query'
  );
  const makeValidRedactedBundle = (queryText) => ({
    version: 'knolo-receipt-bundle-v1',
    type: 'openclaw-knolo-query-v2',
    pack: {
      byteSha256: policyByteSha,
      stateRoot: policyImage.stateRoot,
    },
    principal: 'agent',
    policy,
    redacted: { caller: true },
    receipt: {
      version: 'openclaw-knolo-query-v2',
      receiptId: 'qr_0123456789abcdef01234567',
      createdAt: '2026-12-18T00:00:00Z',
      imageId: 'img-1',
      byteSha256: policyByteSha,
      stateRoot: policyImage.stateRoot,
      query: queryText,
      queryResult: policyRes,
      authorization: policyAuth,
      returned: [],
    },
  });
  assert.doesNotThrow(() =>
    verifyKnoloReceiptBundleV1(
      makeValidRedactedBundle('café'),
      policyImage.bytes
    )
  );
  const hugeQuery = 'café ' + '\uFDFA'.repeat(30_000);
  const startedQuery = performance.now();
  assert.throws(
    () =>
      verifyKnoloReceiptBundleV1(
        makeValidRedactedBundle(hugeQuery),
        policyImage.bytes
      ),
    /Receipt bundle query text exceeds maximum byte length\./
  );
  assert.ok(performance.now() - startedQuery < 500);
});

test('legacy-v1 body relevance scoring normalizes CRLF to LF for parity with main', () => {
  const crlfImage = createKnowledgeImageV5({
    actor: 'test',
    objects: [
      {
        kind: 'chunk',
        bytes: Buffer.from('header\r\nalpha\r\nbeta\r\n'),
        meta: { path: 'a.md' },
      },
      {
        kind: 'chunk',
        bytes: Buffer.from('header\r\nalpha\r\nbeta\r\nalpha\r\nbeta\r\n'),
        meta: { path: 'b.md' },
      },
    ],
  });
  const res = queryKnowledgeImageV5(crlfImage, {
    version: 1,
    source: 'knowledge-image-v5',
    kind: 'chunk',
    filters: [],
    search: null,
    limit: 10,
    textQuery: {
      mode: 'all',
      rank: 'relevance',
      terms: [{ text: 'alpha\nbeta', phrase: true }],
    },
  });
  // Candidate filtering in legacy-v1 uses wholeWordCount -> normalizeQueryText (collapsing \s+),
  // so both CRLF docs match; with CRLF normalized to LF in bodyText, b.md has 2 body occurrences vs 1 for a.md.
  assert.equal(res.hits.length, 2);
  const hitPaths = res.hits.map(
    (h) => crlfImage.objects.find((o) => o.id === h.objectId)?.meta?.path
  );
  assert.deepEqual(hitPaths, ['b.md', 'a.md']);
});

test('foldUnicodeNfkcCasefoldV2 and collapseUnicode17WhiteSpace stay bounded under a 256 MiB heap on multi-MB BMP, supplementary, Hangul, ignorable, and whitespace runs', () => {
  const coreEntry = path.join(repoRoot, 'packages/core/dist/index.js');
  const script = `
    import {
      foldUnicodeNfkcCasefoldV2,
      collapseUnicode17WhiteSpace,
    } from ${JSON.stringify(pathToFileURL(coreEntry).href)};

    const cases = [
      ['U+FDFA x 3.6M', '\uFDFA', 3_600_000],
      ['U+1D160 x 4M', '\u{1D160}', 4_000_000],
      ['U+1F600 x 10M', '\u{1F600}', 10_000_000],
      ['U+1161 x 4M', '\u1161', 4_000_000],
      ['U+00AD x 4M', '\u00AD', 4_000_000],
    ];
    for (const [label, ch, count] of cases) {
      const input = ch.repeat(count);
      const out = foldUnicodeNfkcCasefoldV2(input);
      const unit = foldUnicodeNfkcCasefoldV2(ch);
      if (out.length !== count * unit.length) {
        throw new Error(label + ' length mismatch: ' + out.length);
      }
      if (unit.length > 0 && (!out.startsWith(unit) || !out.endsWith(unit))) {
        throw new Error(label + ' content mismatch');
      }
    }

    // 20 MB ASCII whitespace + 28 MB mixed Unicode White_Space under 256 MiB.
    const ws1 = 'abcd '.repeat(4_000_000);
    const out1 = collapseUnicode17WhiteSpace(ws1);
    if (out1.length !== 20_000_000 - 1) throw new Error('ws1 len: ' + out1.length);
    const ws2 = 'abcd\\t\\n\\u00a0'.repeat(4_000_000);
    const out2 = collapseUnicode17WhiteSpace(ws2);
    if (out2.length !== 20_000_000 - 1) throw new Error('ws2 len: ' + out2.length);
    process.stdout.write('OK');
  `;
  const stdout = execFileSync(
    process.execPath,
    ['--max-old-space-size=256', '--input-type=module', '-e', script],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
  );
  assert.equal(stdout.trim(), 'OK');
});
