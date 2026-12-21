import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  BUDGETS,
  DEPTHS,
  prepareCorpus,
  alignRanking,
  unionByScore,
  poolRecall,
  oppositionRanks,
  ndcgAtK,
  metricCell,
  evaluatePrepared,
  sensitivityOracle,
} from '../src/evaluate.mjs';

function makeInstance() {
  return {
    id: 'inst-1',
    asOf: '2025-01-01',
    required: { support: ['s1'], opposition: ['o1'], qualifiers: [] },
    passages: [
      {
        id: 'p1',
        text: 'support fact alpha',
        relation: 'support',
        facts: ['s1'],
        sourceId: 'src-a',
      },
      {
        id: 'p2',
        text: 'contradict fact beta',
        relation: 'contradict',
        facts: ['o1'],
        sourceId: 'src-b',
      },
    ],
  };
}

function makePool() {
  return [
    {
      id: 'p1',
      blockId: 0,
      score: 0.9,
      text: 'support fact alpha',
      relation: 'support',
      sourceId: 'src-a',
      authority: 1,
      tokens: new Set(['support', 'fact', 'alpha']),
      mask: { s: 1, o: 0, q: 0, applicable: true },
    },
    {
      id: 'p2',
      blockId: 1,
      score: 0.5,
      text: 'contradict fact beta',
      relation: 'contradict',
      sourceId: 'src-b',
      authority: 1,
      tokens: new Set(['contradict', 'fact', 'beta']),
      mask: { s: 0, o: 1, q: 0, applicable: true },
    },
  ];
}

test('BUDGETS and DEPTHS are frozen and ndcgAtK/sensitivityOracle validate numeric bounds and dedupe IDs', () => {
  assert.equal(Object.isFrozen(BUDGETS), true);
  assert.equal(Object.isFrozen(DEPTHS), true);

  const pool = makePool();
  const instance = makeInstance();

  assert.throws(() => ndcgAtK(['p1'], pool, -1), RangeError);
  assert.throws(() => ndcgAtK(['p1'], pool, Number.NaN), RangeError);
  assert.throws(() => ndcgAtK(['p1'], pool, 1.5), RangeError);
  assert.equal(ndcgAtK(['p1'], pool, 0), null);
  assert.equal(ndcgAtK(['p1', 'p2'], pool, 2), 1);

  // Duplicate IDs in idsInRankOrder must be deduplicated so NDCG never exceeds 1.0
  const poolSkewed = [
    { ...pool[0], mask: { s: 7, o: 0, q: 0, applicable: true } }, // gain 3
    { ...pool[1], mask: { s: 0, o: 1, q: 0, applicable: true } }, // gain 1
  ];
  const ndcgDup = ndcgAtK(['p1', 'p1', 'p2'], poolSkewed, 2);
  assert.ok(ndcgDup <= 1.0 + 1e-12);
  assert.equal(ndcgDup, 1);

  // 32-bit mask boundary: 0x80000000 allowed, >= 2**32 rejected with RangeError
  const highBitPool = [
    { ...pool[0], mask: { s: 0x80000000, o: 0, q: 0, applicable: true } },
  ];
  assert.equal(ndcgAtK(['p1'], highBitPool, 1), 1);
  const overflowPool = [
    { ...pool[0], mask: { s: 0x1_0000_0000, o: 0, q: 0, applicable: true } },
  ];
  assert.throws(() => ndcgAtK(['p1'], overflowPool, 1), RangeError);
  assert.throws(
    () =>
      oppositionRanks(
        [{ ...pool[1], mask: { s: 0, o: 2 ** 32, q: 0, applicable: true } }],
        instance
      ),
    RangeError
  );

  // sensitivityOracle rejects negative/NaN/Infinity bounds
  assert.throws(() => sensitivityOracle(pool, instance, -2, 1, 1), RangeError);
  assert.throws(
    () => sensitivityOracle(pool, instance, 2, -0.1, 1),
    RangeError
  );
  assert.throws(
    () => sensitivityOracle(pool, instance, 2, 1, -0.5),
    RangeError
  );
  assert.throws(
    () => sensitivityOracle(pool, instance, 2, Number.NaN, 1),
    RangeError
  );
  assert.throws(
    () => sensitivityOracle(pool, instance, 2, 1, Number.POSITIVE_INFINITY),
    RangeError
  );
});

test('alignRanking and unionByScore reject invalid/NaN/out-of-bounds/prototype-polluted inputs and handle null-proto docIds', () => {
  const pool = makePool();
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();

  assert.throws(
    () => alignRanking(pool, [{ blockId: -1, score: 1 }], ['p1', 'p2']),
    RangeError
  );
  assert.throws(
    () => alignRanking(pool, [{ blockId: 'toString', score: 1 }], ['p1', 'p2']),
    TypeError
  );
  assert.throws(
    () => alignRanking(pool, [{ blockId: 0, score: Number.NaN }], ['p1', 'p2']),
    RangeError
  );
  assert.throws(() => alignRanking(revoked.proxy, [], ['p1']), TypeError);

  // Null-prototype and Symbol docIds must not crash error formatting
  const nullProtoId = Object.create(null);
  assert.throws(
    () => alignRanking(pool, [{ blockId: 0, score: 1 }], [nullProtoId]),
    /no fixture passage/
  );
  assert.throws(
    () => alignRanking(pool, [{ blockId: 0, score: 1 }], [Symbol('missing')]),
    /no fixture passage/
  );

  // Invalid blockId in unranked rest items must throw
  assert.throws(
    () =>
      alignRanking(
        [
          { id: 'p1', blockId: -1 },
          { id: 'p2', blockId: 1 },
        ],
        [],
        ['p1', 'p2']
      ),
    RangeError
  );

  // __proto__ own key must not mutate prototype on cloned records
  const protoItem = JSON.parse(
    '{"__proto__":{"polluted":true},"id":"p1","blockId":0,"score":0.5}'
  );
  const mergedProto = unionByScore([[protoItem]]);
  assert.equal(Object.getPrototypeOf(mergedProto[0]), Object.prototype);
  assert.equal(mergedProto[0].polluted, undefined);
  assert.equal(
    Object.prototype.hasOwnProperty.call(mergedProto[0], '__proto__'),
    true
  );

  // unionByScore with NaN score or revoked Proxy
  assert.throws(
    () => unionByScore([[{ id: 'p1', blockId: 0, score: Number.NaN }]]),
    RangeError
  );
  assert.throws(() => unionByScore([revoked.proxy]), TypeError);

  // Sparse arrays and mid-read length mutation
  const sparse = new Array(2);
  sparse[0] = { id: 'p1', blockId: 0, score: 1 };
  assert.throws(() => unionByScore([sparse]), TypeError);

  const mutating = [1, 2];
  Object.defineProperty(mutating, 0, {
    enumerable: true,
    get() {
      mutating.length = 1;
      return { id: 'p1', blockId: 0, score: 1 };
    },
  });
  assert.throws(() => unionByScore([mutating]), TypeError);

  // MAX_ARRAY_ITEMS length cap and cumulative sub-pool cap
  const fakeHuge = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return 1_000_001;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(() => unionByScore([fakeHuge]), RangeError);

  const merged = unionByScore([
    [{ id: 'p2', blockId: 1, score: 0.4 }],
    [
      { id: 'p2', blockId: 1, score: 0.8 },
      { id: 'p1', blockId: 0, score: 0.8 },
    ],
  ]);
  assert.deepEqual(
    merged.map((x) => x.id),
    ['p1', 'p2']
  );
});

test('prepareCorpus, poolRecall, oppositionRanks, and metricCell guard revoked Proxies, prototype inheritance, null defaults, and causes', () => {
  const instance = makeInstance();
  const pool = makePool();
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  const revokedFn = Proxy.revocable(() => [], {});
  revokedFn.revoke();

  assert.throws(
    () =>
      prepareCorpus(
        revoked.proxy,
        () => [],
        () => ({ s: 0, o: 0, q: 0 })
      ),
    TypeError
  );
  assert.throws(
    () => prepareCorpus(instance, null, () => ({ s: 0, o: 0, q: 0 })),
    TypeError
  );
  assert.throws(
    () =>
      prepareCorpus(instance, revokedFn.proxy, () => ({ s: 0, o: 0, q: 0 })),
    TypeError
  );
  // Non-plain object types rejected
  assert.throws(
    () =>
      prepareCorpus(
        new Date(),
        () => [],
        () => ({ s: 0, o: 0, q: 0 })
      ),
    TypeError
  );
  assert.throws(() => poolRecall(revoked.proxy, instance), TypeError);
  assert.throws(() => oppositionRanks(revoked.proxy, instance), TypeError);
  assert.throws(
    () =>
      metricCell(
        revoked.proxy,
        pool,
        instance,
        { K: 2, tau: 1, gamma: 1, qTau: 1 },
        'kar'
      ),
    TypeError
  );

  // authority: null defaults to 0 (origin/main parity)
  const nullAuthPrepared = prepareCorpus(
    {
      ...instance,
      passages: [{ id: 'p1', text: 'hello world', authority: null }],
    },
    (t) => t.split(' ').map((term) => ({ term })),
    () => ({ s: 0, o: 0, q: 0, applicable: true })
  );
  assert.equal(nullAuthPrepared[0].authority, 0);

  // Preserve { cause } when tokenize or factMask throws
  const tokErr = new Error('boom-tok');
  assert.throws(
    () =>
      prepareCorpus(
        instance,
        () => {
          throw tokErr;
        },
        () => ({ s: 0, o: 0, q: 0 })
      ),
    (err) => err instanceof TypeError && err.cause === tokErr
  );
  const maskErr = new Error('boom-mask');
  assert.throws(
    () =>
      prepareCorpus(
        instance,
        () => [{ term: 'ok' }],
        () => {
          throw maskErr;
        }
      ),
    (err) => err instanceof TypeError && err.cause === maskErr
  );

  // Non-array, malformed, or revoked-Proxy tokens must be rejected
  assert.throws(
    () =>
      prepareCorpus(
        instance,
        () => 'not-an-array',
        () => ({ s: 0, o: 0, q: 0 })
      ),
    TypeError
  );
  assert.throws(
    () =>
      prepareCorpus(
        instance,
        () => [revoked.proxy],
        () => ({ s: 0, o: 0, q: 0 })
      ),
    TypeError
  );
  assert.throws(
    () =>
      prepareCorpus(
        instance,
        () => [{ term: 123 }],
        () => ({ s: 0, o: 0, q: 0 })
      ),
    TypeError
  );

  // Prototype-inherited authority / mask must not leak
  const protoPassage = Object.create({ authority: 99, text: 'inherited' });
  protoPassage.id = 'p3';
  protoPassage.text = 'own text';
  const prepared = prepareCorpus(
    { ...instance, passages: [protoPassage] },
    (t) => t.split(' ').map((term) => ({ term })),
    () => ({ s: 0, o: 0, q: 0, applicable: true })
  );
  assert.equal(prepared[0].authority, 0);

  // selection.ids: null defaults to [] (origin/main parity)
  const nullIdsCell = metricCell(
    { ids: null, status: 'EMPTY' },
    pool,
    instance,
    { K: 2, tau: 1, gamma: 1, qTau: 1 },
    'baseline'
  );
  assert.deepEqual(nullIdsCell.ids, []);
  assert.equal(nullIdsCell.size, 0);

  // metricCell snapshots pool items once (no TOCTOU on item.id)
  let idReads = 0;
  const toctouItem = { ...pool[0] };
  Object.defineProperty(toctouItem, 'id', {
    enumerable: true,
    get() {
      idReads += 1;
      return idReads === 1 ? 'p1' : 'mutated';
    },
  });
  const toctouCell = metricCell(
    { ids: ['p1', 'p2'], status: 'SATISFIED' },
    [toctouItem, pool[1]],
    instance,
    { K: 2, tau: 1, gamma: 1, qTau: 1 },
    'kar'
  );
  assert.equal(idReads, 1);
  assert.equal(toctouCell.dual, 1);

  const ranks = oppositionRanks(pool, instance);
  assert.deepEqual(ranks, { first: 2, full: 2 });

  const cell = metricCell(
    { ids: ['p1', 'p2'], status: 'SATISFIED' },
    pool,
    instance,
    { K: 2, tau: 1, gamma: 1, qTau: 1 },
    'kar'
  );
  assert.equal(cell.dual, 1);
  assert.equal(cell.falseSufficient, false);
});

test('evaluatePrepared validates Map, cross-realm arrays, throwing getters, and revoked elements', () => {
  const instance = makeInstance();
  const pool = makePool();
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();

  const prodMap = new Map(
    BUDGETS.map((K) => [
      K,
      pool.slice(0, K).map((p) => ({ blockId: p.blockId })),
    ])
  );
  const diversify = (hits, { k }) => hits.slice(0, k);

  // Valid call succeeds
  const res = evaluatePrepared(
    instance,
    pool,
    pool,
    pool,
    pool,
    prodMap,
    diversify
  );
  assert.equal(res.corpusSize, 2);
  assert.equal(res.scoredCount, 2);
  assert.equal(res.byK[2].ORACLE.dual, 1);
  assert.equal(res.byK[5].B1pool.size, 2);

  // Non-Map productionHitsByK must throw TypeError (never silent fallback)
  for (const badMap of [null, undefined, {}, { get: 123 }, { get: () => [] }]) {
    assert.throws(
      () =>
        evaluatePrepared(instance, pool, pool, pool, pool, badMap, diversify),
      TypeError
    );
  }

  // Revoked Proxy in ceiling must throw TypeError
  assert.throws(
    () =>
      evaluatePrepared(
        instance,
        pool,
        [revoked.proxy],
        pool,
        pool,
        prodMap,
        diversify
      ),
    TypeError
  );

  // Missing blockId with Symbol/null-proto instance.id formats safely
  const badProdMap = new Map([[BUDGETS[0], [{ blockId: 999 }]]]);
  assert.throws(
    () =>
      evaluatePrepared(
        { ...instance, id: Object.create(null) },
        pool,
        pool,
        pool,
        pool,
        badProdMap,
        diversify
      ),
    /missing from ceiling/
  );
  assert.throws(
    () =>
      evaluatePrepared(
        { ...instance, id: Symbol('inst') },
        pool,
        pool,
        pool,
        pool,
        badProdMap,
        diversify
      ),
    /missing from ceiling/
  );

  // Throwing getter on instance.tau or negative instance.tau must throw
  const throwingInst = { ...instance };
  Object.defineProperty(throwingInst, 'tau', {
    enumerable: true,
    get() {
      throw new Error('tau-boom');
    },
  });
  assert.throws(
    () =>
      evaluatePrepared(
        throwingInst,
        pool,
        pool,
        pool,
        pool,
        prodMap,
        diversify
      ),
    TypeError
  );
  assert.throws(
    () =>
      evaluatePrepared(
        { ...instance, tau: -0.5 },
        pool,
        pool,
        pool,
        pool,
        prodMap,
        diversify
      ),
    RangeError
  );

  // Cross-realm arrays work seamlessly
  const xrIds = vm.runInNewContext("['p1', 'p2']");
  assert.equal(ndcgAtK(xrIds, pool, 2), 1);
  const xrPools = vm.runInNewContext('[[{ id: "p1", blockId: 0, score: 1 }]]');
  assert.equal(unionByScore(xrPools).length, 1);
});
