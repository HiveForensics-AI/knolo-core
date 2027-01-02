import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyProducerDecisions,
  mergeProducerFragments,
  validateModelProposals,
} from '../dist/experimental/kar/authoring/index.js';

const PROTOTYPE_NAMES = [
  'toString',
  'valueOf',
  'hasOwnProperty',
  'toLocaleString',
];

test('mergeProducerFragments and applyProducerDecisions preserve Object.prototype-named keys without crashing or false diagnostics', () => {
  for (const key of PROTOTYPE_NAMES) {
    const single = mergeProducerFragments([
      {
        concepts: { [key]: {} },
        evidence: { [key]: { objectId: `obj-${key}` } },
      },
    ]);
    assert.deepEqual(
      single.diagnostics,
      [],
      `unexpected diagnostics for ${key}`
    );
    assert.equal(
      Object.prototype.hasOwnProperty.call(single.source.concepts, key),
      true
    );
    assert.deepEqual(single.source.concepts[key], {});
    assert.equal(
      Object.prototype.hasOwnProperty.call(single.source.evidence, key),
      true
    );
    assert.deepEqual(single.source.evidence[key], { objectId: `obj-${key}` });
  }

  const left = {
    concepts: { toString: { label: 'Zeta' } },
    evidence: { valueOf: { source: 'a.md' } },
  };
  const right = {
    concepts: { toString: { label: 'Alpha' } },
    evidence: { valueOf: { source: 'b.md' } },
  };
  const forward = mergeProducerFragments([left, right]);
  const backward = mergeProducerFragments([right, left]);
  assert.equal(JSON.stringify(forward.source), JSON.stringify(backward.source));
  assert.deepEqual(forward.source.concepts.toString, { label: 'Alpha' });
  assert.deepEqual(
    forward.diagnostics.map((item) => [item.code, item.path]),
    [
      ['CEG_DUPLICATE_EVIDENCE', 'evidence.valueOf'],
      ['CEG_PRODUCER_CONCEPT_DIVERGENCE', 'concepts.toString'],
    ]
  );

  const validated = validateModelProposals({
    output: {
      format: 'ceg-model-proposals-1',
      model: { id: 'm1', version: '1' },
      concepts: [],
      relations: [
        {
          from: 'toString',
          type: 'supports',
          to: 'valueOf',
          evidenceId: 'toString',
        },
      ],
      bindings: [],
    },
  });
  assert.equal(validated.ok, true);
  const applied = applyProducerDecisions(validated.run, {
    format: 'ceg-decisions-1',
    decisions: [{ id: validated.run.proposals[0].id, state: 'ACCEPTED' }],
  });
  assert.equal(applied.ok, true);
  assert.deepEqual(applied.diagnostics, []);
  assert.deepEqual(applied.source.concepts, { toString: {}, valueOf: {} });
  assert.deepEqual(applied.source.evidence, {
    toString: { objectId: 'toString' },
  });
});

test('mergeProducerFragments handles null-prototype inputs, ignores inherited fields, and reads getters once', () => {
  const nullConcepts = Object.assign(Object.create(null), {
    toString: Object.assign(Object.create(null), { label: 'NullProto' }),
  });
  const nullEvidence = Object.assign(Object.create(null), {
    hasOwnProperty: Object.assign(Object.create(null), { source: 'terms.md' }),
  });
  const fromNull = mergeProducerFragments([
    Object.assign(Object.create(null), {
      concepts: nullConcepts,
      evidence: nullEvidence,
    }),
  ]);
  assert.deepEqual(fromNull.diagnostics, []);
  assert.deepEqual(fromNull.source.concepts.toString, { label: 'NullProto' });
  assert.deepEqual(fromNull.source.evidence.hasOwnProperty, {
    source: 'terms.md',
  });

  const inheritedFrag = Object.create({
    concepts: { leaked: { label: 'Bad' } },
    evidence: { leaked: { objectId: 'bad' } },
  });
  const reads = { concepts: 0, evidence: 0, label: 0 };
  const getterFrag = {
    get concepts() {
      reads.concepts += 1;
      return {
        alpha: {
          get label() {
            reads.label += 1;
            return 'A';
          },
        },
      };
    },
    get evidence() {
      reads.evidence += 1;
      return { ev: { objectId: 'e1' } };
    },
  };
  const merged = mergeProducerFragments([inheritedFrag, getterFrag]);
  assert.deepEqual(merged.diagnostics, []);
  assert.deepEqual(merged.source.concepts, { alpha: { label: 'A' } });
  assert.deepEqual(merged.source.evidence, { ev: { objectId: 'e1' } });
  assert.deepEqual(reads, { concepts: 1, evidence: 1, label: 1 });
});
