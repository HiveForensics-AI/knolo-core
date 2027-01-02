import assert from 'node:assert/strict';
import test from 'node:test';
import {
  enumerateReflexMRSSubsetsV1,
  optimizeMinimumReflexSetV1,
} from '../dist/optimizer.js';

function makeProblem(atomCount, overrides = {}) {
  const atoms = [];
  for (let i = 0; i < atomCount; i += 1) {
    const id = `atom-${String(i).padStart(2, '0')}`;
    const atom = {
      id,
      tokenCost: 15 + ((i * 17) % 85),
      contribution: i % 3 === 0 ? 0.55 : i % 3 === 1 ? 0.35 : -0.15,
    };
    if (i >= 4 && i % 4 === 0) {
      atom.requires = [`atom-${String(i - 4).padStart(2, '0')}`];
    }
    if (i >= 5 && i % 5 === 0) {
      atom.conflicts = [`atom-${String(i - 1).padStart(2, '0')}`];
    }
    atoms.push(atom);
  }
  const interactions = [];
  for (let i = 0; i + 2 < atomCount; i += 2) {
    interactions.push({
      atomIds: [
        `atom-${String(i).padStart(2, '0')}`,
        `atom-${String(i + 2).padStart(2, '0')}`,
      ],
      contribution: i % 4 === 0 ? 0.25 : -0.1,
    });
  }
  return {
    atoms,
    requiredAtomIds: ['atom-00', 'atom-01'],
    intercept: -1.4,
    successThreshold: 0.85,
    interactions,
    maxTokenCost: 360,
    maxSearchAtoms: 20,
    ...overrides,
  };
}

function referenceEnumerate(problem) {
  const encoder = new TextEncoder();
  const cmpBytes = (a, b) => {
    const ab = encoder.encode(a);
    const bb = encoder.encode(b);
    const len = Math.min(ab.length, bb.length);
    for (let i = 0; i < len; i += 1) {
      if (ab[i] !== bb[i]) return ab[i] - bb[i];
    }
    return ab.length - bb.length;
  };
  const atoms = problem.atoms.slice().sort((l, r) => cmpBytes(l.id, r.id));
  const required = problem.requiredAtomIds ?? [];
  const interactions = problem.interactions ?? [];
  const subsets = [];
  const count = 2 ** atoms.length;
  for (let mask = 0; mask < count; mask += 1) {
    const selected = atoms.filter((_, idx) => (mask & (1 << idx)) !== 0);
    const ids = new Set(selected.map((a) => a.id));
    if (required.some((id) => !ids.has(id))) continue;
    if (selected.some((a) => (a.requires ?? []).some((d) => !ids.has(d)))) {
      continue;
    }
    if (selected.some((a) => (a.conflicts ?? []).some((c) => ids.has(c)))) {
      continue;
    }
    const tokenCost = selected.reduce((sum, a) => sum + a.tokenCost, 0);
    if (
      problem.maxTokenCost !== undefined &&
      tokenCost > problem.maxTokenCost
    ) {
      continue;
    }
    let logit = problem.intercept;
    for (const a of selected) logit += a.contribution;
    for (const inter of interactions) {
      if (ids.has(inter.atomIds[0]) && ids.has(inter.atomIds[1])) {
        logit += inter.contribution;
      }
    }
    const predictedSuccess =
      logit >= 0
        ? 1 / (1 + Math.exp(-logit))
        : Math.exp(logit) / (1 + Math.exp(logit));
    if (predictedSuccess + Number.EPSILON < problem.successThreshold) continue;
    subsets.push({
      selectedAtomIds: selected.map((a) => a.id),
      tokenCost,
      predictedSuccess,
    });
  }
  return subsets;
}

test('MRS optimizer and enumerator match exhaustive reference on ties, transitive requires, conflicts, and non-ASCII IDs', () => {
  const tieProblem = {
    atoms: [
      { id: 'z-atom', tokenCost: 10, contribution: 1.5 },
      { id: '\u5E22-atom', tokenCost: 10, contribution: 1.5 },
      { id: 'a-atom', tokenCost: 10, contribution: 1.5 },
      { id: 'b-atom', tokenCost: 5, contribution: 0.9, requires: ['c-atom'] },
      { id: 'c-atom', tokenCost: 5, contribution: 0.9 },
      { id: 'd-atom', tokenCost: 5, contribution: 2.0, conflicts: ['d-atom'] },
    ],
    intercept: -0.5,
    successThreshold: 0.7,
    interactions: [{ atomIds: ['b-atom', 'c-atom'], contribution: 0.25 }],
  };

  const enumerated = enumerateReflexMRSSubsetsV1(tieProblem);
  const expected = referenceEnumerate(tieProblem);
  assert.equal(enumerated.status, 'complete');
  assert.equal(enumerated.enumeratedSubsets, 64);
  assert.deepEqual(
    enumerated.subsets.map((s) => s.selectedAtomIds),
    expected.map((s) => s.selectedAtomIds)
  );

  // Tie-break: lowest cost (10), fewest atoms (1 beats 2), lowest UTF-8 bytes ('a-atom' beats 'z-atom' and '\u5E22-atom').
  const optimal = optimizeMinimumReflexSetV1(tieProblem);
  assert.equal(optimal.status, 'optimal');
  assert.deepEqual(optimal.selectedAtomIds, ['a-atom']);
  assert.equal(optimal.tokenCost, 10);
  assert.equal(optimal.enumeratedSubsets, 64);

  // Required atom conflicting with transitive dependency is infeasible while still reporting enumeratedSubsets.
  const impossible = optimizeMinimumReflexSetV1({
    atoms: [
      { id: 'req', tokenCost: 1, contribution: 1, requires: ['mid'] },
      { id: 'mid', tokenCost: 1, contribution: 1, requires: ['leaf'] },
      { id: 'leaf', tokenCost: 1, contribution: 1, conflicts: ['req'] },
    ],
    requiredAtomIds: ['req'],
    intercept: 0,
    successThreshold: 0.5,
  });
  assert.equal(impossible.status, 'infeasible');
  assert.equal(impossible.enumeratedSubsets, 8);
});

test('MRS optimizer preserves exact floating-point sums for fractional costs and subnormal/huge contributions', () => {
  const fractional = optimizeMinimumReflexSetV1({
    atoms: [
      { id: 'a', tokenCost: 0.1, contribution: 1e-320 },
      { id: 'b', tokenCost: 0.2, contribution: 1e308 },
      { id: 'c', tokenCost: 0.3, contribution: -1e308 },
    ],
    requiredAtomIds: ['a', 'b', 'c'],
    intercept: 1.5,
    successThreshold: 0.8,
  });
  assert.equal(fractional.status, 'optimal');
  assert.deepEqual(fractional.selectedAtomIds, ['a', 'b', 'c']);
  assert.equal(fractional.tokenCost, 0.6);
  assert.ok(fractional.predictedSuccess >= 0.8);

  const empty = optimizeMinimumReflexSetV1({
    atoms: [],
    intercept: 2.0,
    successThreshold: 0.8,
  });
  assert.equal(empty.status, 'optimal');
  assert.deepEqual(empty.selectedAtomIds, []);
  assert.equal(empty.tokenCost, 0);
  assert.equal(empty.enumeratedSubsets, 1);
});

test('MRS optimizer scales to 18-atom pools within the default search limit', () => {
  const problem16 = makeProblem(16);
  const opt16 = optimizeMinimumReflexSetV1(problem16);
  const enum16 = enumerateReflexMRSSubsetsV1(problem16);
  assert.equal(opt16.status, 'optimal');
  assert.equal(enum16.status, 'complete');
  assert.equal(opt16.enumeratedSubsets, 65536);
  assert.equal(enum16.enumeratedSubsets, 65536);
  assert.ok(enum16.subsets.length > 0);

  const problem18 = makeProblem(18, {
    requiredAtomIds: ['atom-00'],
    maxTokenCost: 420,
  });
  const start = performance.now();
  const opt18 = optimizeMinimumReflexSetV1(problem18);
  const elapsedMs = performance.now() - start;
  assert.equal(opt18.status, 'optimal');
  assert.equal(opt18.enumeratedSubsets, 262144);
  assert.equal(opt18.tokenCost, 224);
  assert.ok(
    elapsedMs < 2000,
    `expected 18-atom optimization to finish quickly, took ${elapsedMs.toFixed(1)}ms`
  );
});
