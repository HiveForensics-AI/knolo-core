import assert from 'node:assert/strict';
import test from 'node:test';
import { coversPlan, selectCover } from '../dist/experimental/kar/cover.js';

function makePlan(profile, requirements = ['r1', 'r2']) {
  return {
    version: 'kar-plan-1',
    profile,
    anchor: { mode: 'recompute', procedure: 'member-id-v1' },
    depth: 1,
    frontierMap: {},
    coverageMode: 'requirements',
    requirements: {
      F_S: requirements,
      F_O: [],
      F_Q: [],
      F_T: [],
      F_A: [],
    },
    floors: {
      F_S: '1',
      F_O: '0',
      F_Q: '0',
      F_T: '0',
      F_A: '0',
    },
    cardinalityBound: 2,
    bounds: {
      maxClosureNodes: 64,
      maxClosureEdges: 64,
      maxCoverVisits: 1024,
    },
  };
}

test('selectCover tie-breaks tuples element-by-element without NUL-byte delimiter inversion in exp1-lexicographic and minimum-cover-redundancy-v1', () => {
  // Each candidate covers a disjoint pair of requirements so ONLY {a, z} and {a\0, b}
  // cover {r1, r2, r3, r4}. With join('\0'), 'a\0\0b' < 'a\0z' wrongly picked ['a\0', 'b']
  // ahead of ['a', 'z'], even though element 0 satisfies 'a' < 'a\0'.
  const exactPairAdmissions = [
    {
      evidenceId: 'a',
      frontier: 'F_S',
      anchorId: 'n1',
      applicable: true,
      requirements: ['r1', 'r3'],
      path: [],
    },
    {
      evidenceId: 'z',
      frontier: 'F_S',
      anchorId: 'n1',
      applicable: true,
      requirements: ['r2', 'r4'],
      path: [],
    },
    {
      evidenceId: 'a\0',
      frontier: 'F_S',
      anchorId: 'n1',
      applicable: true,
      requirements: ['r1', 'r4'],
      path: [],
    },
    {
      evidenceId: 'b',
      frontier: 'F_S',
      anchorId: 'n1',
      applicable: true,
      requirements: ['r2', 'r3'],
      path: [],
    },
  ];
  // Disjoint texts give identical 0 redundancy for both pairs.
  const texts = new Map([
    ['a', 'alpha'],
    ['z', 'zeta'],
    ['a\0', 'gamma'],
    ['b', 'delta'],
  ]);

  // Exact join('\0') collision pair: ['a', 'b\0c'] and ['a\0b', 'c'] both join to 'a\0b\0c'.
  const exactCollisionA = [
    {
      evidenceId: 'a',
      frontier: 'F_S',
      anchorId: 'n1',
      applicable: true,
      requirements: ['r1', 'r3'],
      path: [],
    },
    {
      evidenceId: 'b\0c',
      frontier: 'F_S',
      anchorId: 'n1',
      applicable: true,
      requirements: ['r2', 'r4'],
      path: [],
    },
    {
      evidenceId: 'a\0b',
      frontier: 'F_S',
      anchorId: 'n1',
      applicable: true,
      requirements: ['r1', 'r4'],
      path: [],
    },
    {
      evidenceId: 'c',
      frontier: 'F_S',
      anchorId: 'n1',
      applicable: true,
      requirements: ['r2', 'r3'],
      path: [],
    },
  ];
  const exactCollisionB = [...exactCollisionA].reverse();
  const collisionTexts = new Map([
    ['a', 'one'],
    ['b\0c', 'two'],
    ['a\0b', 'three'],
    ['c', 'four'],
  ]);

  for (const profile of ['exp1-lexicographic', 'minimum-cover-redundancy-v1']) {
    const plan = makePlan(profile, ['r1', 'r2', 'r3', 'r4']);
    const inversionOut = selectCover(plan, exactPairAdmissions, texts);
    assert.equal(inversionOut.status, 'SATISFIED');
    assert.deepEqual(inversionOut.evidenceIds, ['a', 'z']);

    const resA = selectCover(plan, exactCollisionA, collisionTexts);
    const resB = selectCover(plan, exactCollisionB, collisionTexts);
    assert.deepEqual(resA.evidenceIds, ['a', 'b\0c']);
    assert.deepEqual(resB.evidenceIds, ['a', 'b\0c']);
  }
});

test('coversPlan snapshots evidenceIds once and rejects non-arrays, sparse holes, non-strings, and mutating length', () => {
  const plan = makePlan('minimum-cover');
  const admissions = [
    {
      evidenceId: 'e1',
      frontier: 'F_S',
      anchorId: 'n1',
      applicable: true,
      requirements: ['r1'],
      path: [],
    },
    {
      evidenceId: 'e2',
      frontier: 'F_S',
      anchorId: 'n1',
      applicable: true,
      requirements: ['r2'],
      path: [],
    },
  ];
  const texts = new Map([
    ['e1', 'alpha'],
    ['e2', 'beta'],
  ]);

  assert.equal(coversPlan(plan, admissions, texts, ['e1', 'e2']), true);
  assert.equal(coversPlan(plan, admissions, texts, ['e1']), false);

  assert.throws(
    () => coversPlan(plan, admissions, texts, null),
    /must be an array/i
  );
  assert.throws(
    () => coversPlan(plan, admissions, texts, 'e1'),
    /must be an array/i
  );

  const sparse = [];
  sparse[1] = 'e1';
  assert.throws(
    () => coversPlan(plan, admissions, texts, sparse),
    /sparse holes/i
  );
  assert.throws(
    () => coversPlan(plan, admissions, texts, ['e1', 42]),
    /only strings/i
  );

  let reads = 0;
  const singleReadIds = ['placeholder', 'e2'];
  Object.defineProperty(singleReadIds, 0, {
    enumerable: true,
    get() {
      reads += 1;
      return reads === 1 ? 'e1' : 'forged';
    },
  });
  assert.equal(coversPlan(plan, admissions, texts, singleReadIds), true);
  assert.equal(reads, 1);
});
