import assert from 'node:assert/strict';
import test from 'node:test';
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

test('BUDGETS and DEPTHS are frozen and ndcgAtK/sensitivityOracle validate numeric bounds', () => {
  assert.equal(Object.isFrozen(BUDGETS), true);
  assert.equal(Object.isFrozen(DEPTHS), true);

  const pool = makePool();
  const instance = makeInstance();

  assert.throws(() => ndcgAtK(['p1'], pool, -1), RangeError);
  assert.throws(() => ndcgAtK(['p1'], pool, Number.NaN), RangeError);
  assert.throws(() => ndcgAtK(['p1'], pool, 1.5), RangeError);
  assert.equal(ndcgAtK(['p1'], pool, 0), null);
  assert.equal(ndcgAtK(['p1', 'p2'], pool, 2), 1);

  assert.throws(() => sensitivityOracle(pool, instance, -2, 1, 1), RangeError);
  assert.throws(
    () => sensitivityOracle(pool, instance, 2, Number.NaN, 1),
    RangeError
  );
  assert.throws(
    () => sensitivityOracle(pool, instance, 2, 1, Number.POSITIVE_INFINITY),
    RangeError
  );
});

test('alignRanking and unionByScore reject invalid/NaN/out-of-bounds/prototype-polluted inputs', () => {
  const pool = makePool();
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();

  // Out-of-bounds or prototype-key blockId in alignRanking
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

  // unionByScore with NaN score or revoked Proxy
  assert.throws(
    () => unionByScore([[{ id: 'p1', blockId: 0, score: Number.NaN }]]),
    RangeError
  );
  assert.throws(() => unionByScore([revoked.proxy]), TypeError);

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

test('prepareCorpus, poolRecall, oppositionRanks, and metricCell guard revoked Proxies and prototype inheritance', () => {
  const instance = makeInstance();
  const pool = makePool();
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();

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
