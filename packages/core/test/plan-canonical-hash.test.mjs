import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPack,
  createRetrievalPlan,
  mountPack,
  queryWithPlan,
} from '../dist/index.js';

function baseInput() {
  return {
    version: 'retrieval-v4.0',
    analyzer: { id: 'knolo-analyzer/default-v1', digest: 'sha256-abc' },
    normalize: 'unicode-nfkd-diacritic-fold-v1',
    scope: {
      namespace: ['docs'],
      source: ['a.md'],
      requiredPhrases: [['alpha', 'beta']],
    },
    generate: ['lexical-postings'],
    constrain: ['namespace', 'source'],
    expand: { enabled: true, graph: false },
    rescore: ['bm25l'],
    semantic: { enabled: false, grounded: true },
    diversify: 'stable-id-mmr-v1',
    options: {
      topK: 5,
      minScore: 0.1,
      nested: { b: 2, a: 1, 10: 'ten', 2: 'two' },
    },
  };
}

test('createRetrievalPlan produces identical planHash regardless of object key insertion order', () => {
  const first = createRetrievalPlan(baseInput());
  const reordered = createRetrievalPlan({
    options: {
      nested: { 2: 'two', a: 1, 10: 'ten', b: 2 },
      minScore: 0.1,
      topK: 5,
    },
    diversify: 'stable-id-mmr-v1',
    semantic: { grounded: true, enabled: false },
    rescore: ['bm25l'],
    expand: { graph: false, enabled: true },
    constrain: ['namespace', 'source'],
    generate: ['lexical-postings'],
    scope: {
      requiredPhrases: [['alpha', 'beta']],
      source: ['a.md'],
      namespace: ['docs'],
    },
    normalize: 'unicode-nfkd-diacritic-fold-v1',
    analyzer: { digest: 'sha256-abc', id: 'knolo-analyzer/default-v1' },
    version: 'retrieval-v4.0',
  });
  assert.equal(first.planHash, reordered.planHash);

  // Undefined optional fields and null-prototype objects match omitted plain objects.
  const withoutAnalyzer = baseInput();
  delete withoutAnalyzer.analyzer;
  const nullProtoOptions = Object.create(null);
  nullProtoOptions.minScore = 0.1;
  nullProtoOptions.topK = 5;
  nullProtoOptions.nested = { 2: 'two', 10: 'ten', a: 1, b: 2 };
  const withUndefinedAnalyzer = createRetrievalPlan({
    ...withoutAnalyzer,
    analyzer: undefined,
    options: nullProtoOptions,
  });
  const withoutUndefinedAnalyzer = createRetrievalPlan(withoutAnalyzer);
  assert.equal(
    withUndefinedAnalyzer.planHash,
    withoutUndefinedAnalyzer.planHash
  );
});

test('queryWithPlan produces identical planHash for semantically identical options with reordered provider keys', async () => {
  const pack = await mountPack({
    src: await buildPack([
      { id: 'doc-1', text: 'Canonical retrieval plan hashing.' },
    ]),
  });
  const a = queryWithPlan(pack, 'canonical', {
    semantic: {
      enabled: false,
      provider: {
        type: 'ollama',
        modelId: 'nomic-embed-text',
        endpoint: 'http://127.0.0.1:11434',
      },
    },
  });
  const b = queryWithPlan(pack, 'canonical', {
    semantic: {
      enabled: false,
      provider: {
        endpoint: 'http://127.0.0.1:11434',
        modelId: 'nomic-embed-text',
        type: 'ollama',
      },
    },
  });
  assert.equal(a.plan.planHash, b.plan.planHash);
});

test('queryWithPlan canonicalizes quoted phrases the same way query enforces them', async () => {
  const pack = await mountPack({
    src: await buildPack([
      { id: 'doc-1', text: "don't stop believing in hello, world examples" },
      { id: 'doc-2', text: 'unrelated filler about shipping invoices' },
    ]),
  });
  // Punctuation inside a quoted phrase normalizes to token boundaries when
  // the phrase is enforced, so the plan must record the enforced tokens and
  // semantically identical queries must share a planHash.
  const punctuated = queryWithPlan(pack, '"don\'t stop"');
  const plain = queryWithPlan(pack, '"don t stop"');
  assert.deepEqual(punctuated.plan.scope.requiredPhrases, [
    ['don', 't', 'stop'],
  ]);
  assert.equal(punctuated.plan.planHash, plain.plan.planHash);
  assert.deepEqual(
    punctuated.hits.map((h) => h.id ?? h.blockId),
    plain.hits.map((h) => h.id ?? h.blockId)
  );

  const comma = queryWithPlan(pack, '"hello, world"');
  const spaced = queryWithPlan(pack, '"hello world"');
  assert.deepEqual(comma.plan.scope.requiredPhrases, [['hello', 'world']]);
  assert.equal(comma.plan.planHash, spaced.plan.planHash);

  // A punctuation-only phrase enforces nothing and records nothing.
  const empty = queryWithPlan(pack, '"!!!"');
  assert.deepEqual(empty.plan.scope.requiredPhrases, []);
});

test('createRetrievalPlan ignores existing planHash, snapshots getters once, and isolates caller mutations', () => {
  const input = baseInput();
  const plan = createRetrievalPlan(input);
  const recomputed = createRetrievalPlan({ ...plan, planHash: 'sha256-stale' });
  assert.equal(recomputed.planHash, plan.planHash);

  // Mutating caller objects after creation must not alter the returned plan.
  input.generate.push('mutated');
  input.options.topK = 999;
  assert.deepEqual(plan.generate, ['lexical-postings']);
  assert.equal(plan.options.topK, 5);

  // A getter returning different values on consecutive reads must be sampled once.
  let reads = 0;
  const toctouOptions = {};
  Object.defineProperty(toctouOptions, 'topK', {
    enumerable: true,
    get() {
      reads += 1;
      return reads === 1 ? 7 : 99;
    },
  });
  const toctouPlan = createRetrievalPlan({
    ...baseInput(),
    options: toctouOptions,
  });
  assert.equal(reads, 1);
  assert.equal(toctouPlan.options.topK, 7);
  assert.equal(
    toctouPlan.planHash,
    createRetrievalPlan({ ...baseInput(), options: { topK: 7 } }).planHash
  );
});

test('createRetrievalPlan rejects non-finite numbers, sparse arrays, non-JSON values, and non-plain objects', () => {
  assert.throws(() => createRetrievalPlan(null), TypeError);
  assert.throws(
    () => createRetrievalPlan({ ...baseInput(), options: { x: Number.NaN } }),
    TypeError
  );
  assert.throws(
    () => createRetrievalPlan({ ...baseInput(), options: { x: Infinity } }),
    TypeError
  );
  assert.throws(
    () => createRetrievalPlan({ ...baseInput(), options: { x: -Infinity } }),
    TypeError
  );

  const sparse = [];
  sparse.length = 1;
  assert.throws(
    () => createRetrievalPlan({ ...baseInput(), options: { arr: sparse } }),
    TypeError
  );
  assert.throws(
    () =>
      createRetrievalPlan({ ...baseInput(), options: { arr: [undefined] } }),
    TypeError
  );
  assert.throws(
    () => createRetrievalPlan({ ...baseInput(), options: { id: 1n } }),
    TypeError
  );
  assert.throws(
    () => createRetrievalPlan({ ...baseInput(), options: { fn: () => 1 } }),
    TypeError
  );
  assert.throws(
    () =>
      createRetrievalPlan({ ...baseInput(), options: { sym: Symbol('x') } }),
    TypeError
  );
  assert.throws(
    () =>
      createRetrievalPlan({ ...baseInput(), options: { when: new Date(0) } }),
    TypeError
  );
  assert.throws(
    () =>
      createRetrievalPlan({
        ...baseInput(),
        options: { toJSON: () => ({ spoofed: true }) },
      }),
    TypeError
  );

  const circular = {};
  circular.self = circular;
  assert.throws(
    () => createRetrievalPlan({ ...baseInput(), options: circular }),
    TypeError
  );
});
