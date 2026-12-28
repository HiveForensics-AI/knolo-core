import assert from 'node:assert/strict';
import test from 'node:test';
import {
  renderCegReview,
  reviewCegSource,
} from '../dist/experimental/kar/authoring/index.js';

function baseSource(overrides = {}) {
  return {
    format: 'ceg-source-1',
    concepts: { alpha: { label: 'Alpha' } },
    evidence: { e1: { source: 'doc.md' } },
    relations: [],
    bindings: [
      {
        concept: 'alpha',
        evidence: 'e1',
        requirements: ['r1'],
      },
    ],
    requirements: ['r1'],
    ...overrides,
  };
}

test('reviewCegSource emits CEG_INVALID_IDENTIFIER instead of throwing on NUL bytes or lone UTF-16 surrogates in concept names', () => {
  for (const badName of ['bad\u0000name', 'lone\uD800high', 'lone\uDC00low']) {
    const res = reviewCegSource(
      baseSource({
        concepts: {
          [badName]: { label: 'Bad' },
          alpha: { label: 'Alpha' },
        },
      })
    );
    const entry = res.concepts.find((c) => c.name === badName);
    assert.equal(entry?.label, 'Bad');
    assert.equal(entry?.nodeId, '');
    assert.ok(
      res.concepts.find((c) => c.name === 'alpha')?.nodeId.startsWith('sha256-')
    );
    assert.ok(
      res.diagnostics.some(
        (d) =>
          d.severity === 'error' &&
          d.code === 'CEG_INVALID_IDENTIFIER' &&
          d.path === `concepts.${badName}`
      )
    );
    assert.match(renderCegReview(res), /CEG_INVALID_IDENTIFIER/);
  }
});

test('reviewCegSource emits CEG_INVALID_RELATION instead of throwing on NUL bytes or lone UTF-16 surrogates in relation types', () => {
  for (const badType of [
    'supports\u0000extra',
    'supports\uD800',
    '\uDC00supports',
  ]) {
    const res = reviewCegSource(
      baseSource({
        relations: [{ from: 'alpha', type: badType, to: 'alpha' }],
      })
    );
    assert.equal(res.relations.length, 1);
    assert.equal(res.relations[0]?.type, badType);
    assert.equal(res.relations[0]?.relationId, '');
    assert.ok(
      res.diagnostics.some(
        (d) =>
          d.severity === 'error' &&
          d.code === 'CEG_INVALID_RELATION' &&
          d.path === 'relations[0].type'
      )
    );
    assert.match(renderCegReview(res), /CEG_INVALID_RELATION/);
  }
});
