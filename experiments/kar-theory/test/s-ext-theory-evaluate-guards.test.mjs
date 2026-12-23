import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUDGETS,
  DEPTHS,
  alignRanking,
  metricCell,
  ndcgAtK,
  oppositionRanks,
  poolRecall,
  prepareCorpus,
  sensitivityOracle,
  unionByScore,
} from '../src/evaluate.mjs';
import { factMask } from '../src/selector.mjs';

function makeTokenize(text) {
  return text.toLowerCase().split(/\W+/).filter(Boolean).map((term) => ({ term }));
}

function makeInstance() {
  return {
    id: 'inst-1',
    asOf: '2026-06-01',
    required: { support: ['s1'], opposition: ['o1'], qualifiers: [] },
    passages: [
      { id: 'p1', relation: 'support', facts: ['s1'], text: 'alpha support text', sourceId: 'regulator-memo', authority: 5 },
      { id: 'p2', relation: 'contradict', facts: ['o1'], text: 'beta opposition text', sourceId: 'contract', authority: 3 },
    ],
  };
}

test('BUDGETS and DEPTHS are frozen and valid evaluation pipeline succeeds', () => {
  assert.equal(Object.isFrozen(BUDGETS), true);
  assert.equal(Object.isFrozen(DEPTHS), true);
  const instance = makeInstance();
  const corpus = prepareCorpus(instance, makeTokenize, factMask);
  assert.equal(corpus.length, 2);
  const { scored, ceiling } = alignRanking(corpus, [{ blockId: 0, score: 2.5 }], ['p1', 'p2']);
  assert.equal(scored.length, 1);
  assert.equal(ceiling.length, 2);

  const cell = metricCell({ ids: ['p1', 'p2'], status: 'SATISFIED' }, ceiling, instance, { K: 2, tau: 1, gamma: 1, qTau: 1 }, 'kar');
  assert.equal(cell.dual, 1);
  assert.equal(cell.independent, true);

  assert.equal(ndcgAtK(['p1', 'p2'], ceiling, 2), 1);
  assert.equal(ndcgAtK(['p1'], ceiling, 0), null);
  assert.deepEqual(oppositionRanks(ceiling, instance), { first: 2, full: 2 });
  assert.equal(sensitivityOracle(ceiling, instance, 2, 1, 1).dual, 1);
});

test('evaluate guards reject exotic built-ins, sparse arrays, negative/NaN bounds, and inherited fields', () => {
  const instance = makeInstance();
  const corpus = prepareCorpus(instance, makeTokenize, factMask);
  const { ceiling } = alignRanking(corpus, [{ blockId: 0, score: 1.5 }], ['p1', 'p2']);

  const strippedErr = new Error('boom');
  Object.setPrototypeOf(strippedErr, null);
  assert.throws(() => prepareCorpus(strippedErr, makeTokenize, factMask), TypeError);
  assert.throws(() => prepareCorpus(instance, 'not-fn', factMask), TypeError);

  const sparsePassages = new Array(2);
  sparsePassages[0] = instance.passages[0];
  assert.throws(() => prepareCorpus({ ...instance, passages: sparsePassages }, makeTokenize, factMask), TypeError);

  const inheritedAuthority = Object.assign(Object.create({ authority: 99 }), {
    id: 'p1', relation: 'support', facts: ['s1'], text: 'hello',
  });
  Object.setPrototypeOf(inheritedAuthority, Object.prototype);
  assert.throws(() => alignRanking(corpus, [{ blockId: 0, score: Number.NaN }], ['p1', 'p2']), RangeError);
  assert.throws(() => alignRanking(corpus, [{ blockId: -0, score: 1 }], ['p1', 'p2']), RangeError);

  assert.throws(() => ndcgAtK(['p1'], ceiling, -1), RangeError);
  assert.throws(() => ndcgAtK(['p1'], ceiling, -0), RangeError);
  assert.throws(() => ndcgAtK(['p1'], ceiling, 1.5), RangeError);

  assert.throws(() => unionByScore([[{ id: 'p1', score: Number.NaN, blockId: 0 }]]), RangeError);
  assert.throws(() => poolRecall(new Array(1), instance), TypeError);
  assert.throws(() => metricCell(strippedErr, ceiling, instance, { K: 2, tau: 1, gamma: 1, qTau: 1 }, 'kar'), TypeError);
  assert.throws(() => metricCell({ ids: ['p1'] }, ceiling, instance, { K: 2, tau: 1, gamma: 1, qTau: 1 }, 'unknown'), RangeError);

  assert.throws(() => sensitivityOracle(ceiling, instance, -1, 1, 1), RangeError);
  assert.throws(() => sensitivityOracle(ceiling, instance, 2, -0, 1), RangeError);
  assert.throws(() => sensitivityOracle(ceiling, instance, 2, 1.2, 1), RangeError);
  assert.throws(() => sensitivityOracle(ceiling, instance, 2, 1, Number.NaN), RangeError);
});
