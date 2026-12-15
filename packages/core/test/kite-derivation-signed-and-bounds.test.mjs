import assert from 'node:assert/strict';
import test from 'node:test';
import {
  KiteError,
  deriveKiteWorld,
  labelKiteWorld,
} from '../dist/kite/index.js';

function baseWorld(overrides = {}) {
  return {
    format: 'kite-world-1',
    question: 'Is deployment approved?',
    stateRoot: 'sha256-' + 'a'.repeat(64),
    semanticRoot: null,
    asOf: null,
    obligations: [
      { id: 'approval', kind: 'record', met: false, sources: ['s1'], hitIds: [] },
      { id: 'policy', kind: 'record', met: true, sources: ['s1'], hitIds: ['h1'] },
    ],
    rules: {
      format: 'kite-rules-1',
      proposition: 'deployment-approved',
      support: ['policy'],
      oppose: [],
      require: ['approval'],
      conflicts: [],
      completeness: [
        {
          id: 'decl-approvals',
          collection: 'approvals',
          obligationId: 'approval',
        },
      ],
    },
    completeness: {
      declarations: [
        {
          id: 'decl-approvals',
          collection: 'approvals',
          signed: false,
        },
      ],
    },
    changes: [],
    bounds: {
      maxGraphNodes: 5000,
      maxVariants: 2048,
      maxCounterfactualChanges: 2,
      maxRetrievals: 64,
    },
    ...overrides,
  };
}

test('labelKiteWorld and deriveKiteWorld ignore unsigned or collection-mismatched completeness declarations', () => {
  const unsigned = baseWorld();
  // Unsigned declaration must not cover unmet required obligation 'approval' as known absent.
  assert.equal(labelKiteWorld(new Set(['policy']), unsigned), 'UNDERDETERMINED');
  assert.equal(deriveKiteWorld(unsigned).verdict, 'UNDERDETERMINED');

  // Mismatched collection even with signed: true must not cover the rule.
  const wrongCollection = baseWorld({
    completeness: {
      declarations: [
        { id: 'decl-approvals', collection: 'other', signed: true },
      ],
    },
  });
  assert.equal(
    labelKiteWorld(new Set(['policy']), wrongCollection),
    'UNDERDETERMINED'
  );

  // Matching signed declaration still refutes unmet required obligation.
  const signed = baseWorld({
    completeness: {
      declarations: [
        { id: 'decl-approvals', collection: 'approvals', signed: true },
      ],
    },
  });
  assert.equal(labelKiteWorld(new Set(['policy']), signed), 'REFUTED');
  assert.equal(deriveKiteWorld(signed).verdict, 'REFUTED_IN_SCOPE');
});

test('deriveKiteWorld rejects negative/NaN bounds and returns BOUND_EXCEEDED on subsetCount overflow', () => {
  const signed = baseWorld({
    completeness: {
      declarations: [
        { id: 'decl-approvals', collection: 'approvals', signed: true },
      ],
    },
  });

  for (const badBounds of [
    { ...signed.bounds, maxCounterfactualChanges: -1 },
    { ...signed.bounds, maxCounterfactualChanges: Number.NaN },
    { ...signed.bounds, maxVariants: -1 },
    { ...signed.bounds, maxVariants: Number.NaN },
  ]) {
    assert.throws(
      () => deriveKiteWorld({ ...signed, bounds: badBounds }),
      (err) => err instanceof KiteError && err.code === 'BOUND_EXCEEDED'
    );
  }

  // Large change count causing subsetCount safe-integer overflow must return BOUND_EXCEEDED cleanly.
  const manyChanges = Array.from({ length: 70 }, (_, i) => ({
    id: `c${i}`,
    kind: 'add_record',
    obligationId: 'approval',
  }));
  const overflow = deriveKiteWorld({
    ...signed,
    changes: manyChanges,
    bounds: { ...signed.bounds, maxVariants: 2048, maxCounterfactualChanges: 20 },
  });
  assert.equal(overflow.verdict, 'BOUND_EXCEEDED');
  assert.equal(overflow.baseWorld, null);
  assert.equal(overflow.invarianceRoot, null);
  assert.equal(overflow.worldsChecked, 0);
});
