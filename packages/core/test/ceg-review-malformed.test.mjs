import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createCegSource,
  renderCegReview,
  reviewCegSource,
} from '../dist/experimental/kar/authoring/index.js';

test('reviewCegSource rejects non-record concepts/evidence and wrong format without crashing', () => {
  const wrongFormat = reviewCegSource({
    format: 'wrong-format',
    concepts: { a: {} },
    evidence: {},
    relations: [null],
    bindings: [],
  });
  assert.equal(wrongFormat.concepts.length, 0);
  assert.equal(wrongFormat.diagnostics[0]?.code, 'CEG_SOURCE_INVALID');

  const stringConcepts = reviewCegSource({
    format: 'ceg-source-1',
    concepts: 'abc',
    evidence: {},
    relations: [],
    bindings: [],
  });
  assert.equal(stringConcepts.concepts.length, 0);
  assert.equal(stringConcepts.diagnostics[0]?.code, 'CEG_SOURCE_INVALID');

  const stringEvidence = reviewCegSource({
    format: 'ceg-source-1',
    concepts: {},
    evidence: 'abc',
    relations: [],
    bindings: [],
  });
  assert.equal(stringEvidence.diagnostics[0]?.code, 'CEG_SOURCE_INVALID');
});

test('reviewCegSource and renderCegReview handle non-array requirements, non-string labels, and copy requirements', () => {
  const malformed = reviewCegSource({
    format: 'ceg-source-1',
    concepts: { a: { label: 123 } },
    evidence: {},
    relations: [{ from: 'a', type: 'supports', to: 'a' }],
    bindings: [{ concept: 'a', evidence: 'e1', requirements: null }],
  });
  assert.equal(malformed.concepts[0]?.label, null);
  assert.equal(malformed.relations.length, 1);
  assert.equal(malformed.bindings.length, 1);
  assert.deepEqual(malformed.bindings[0]?.requirements, []);
  const rendered = renderCegReview(malformed);
  assert.match(rendered, /\(no requirements\)/);

  // Valid review should not alias the caller's mutable requirements array.
  const built = createCegSource()
    .concept('a', { label: 'Alpha' })
    .evidence('e1', { source: 'doc.md' })
    .bind('a', { evidence: 'e1', requirements: ['req-1'] })
    .requirement('req-1')
    .build();
  const review = reviewCegSource(built.source);
  built.source.bindings[0].requirements.push('mutated');
  assert.deepEqual(review.bindings[0].requirements, ['req-1']);
});
