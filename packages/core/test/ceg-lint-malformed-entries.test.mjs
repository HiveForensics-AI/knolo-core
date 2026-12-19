import assert from 'node:assert/strict';
import test from 'node:test';
import { lintCegSource } from '../dist/experimental/kar/authoring/index.js';

test('lintCegSource returns diagnostics instead of throwing on null or malformed relations and bindings', () => {
  const diagsNullRel = lintCegSource({
    format: 'ceg-source-1',
    concepts: { a: { label: 'A' } },
    evidence: {},
    relations: [null, { from: 123, type: 'supports', to: 'a' }],
    bindings: [],
    requirements: [],
  });
  assert.equal(
    diagsNullRel.filter((d) => d.code === 'CEG_INVALID_RELATION').length,
    2
  );

  const diagsNullBind = lintCegSource({
    format: 'ceg-source-1',
    concepts: { a: { label: 'A' } },
    evidence: {},
    relations: [],
    bindings: [null, { concept: 'a', evidence: 'e1', requirements: 'not-array' }],
    requirements: ['req-1'],
  });
  assert.equal(
    diagsNullBind.filter((d) => d.code === 'CEG_SOURCE_INVALID').length,
    2
  );
  assert.equal(
    diagsNullBind.some((d) => d.code === 'CEG_UNUSED_REQUIREMENT'),
    true
  );
});
