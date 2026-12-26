import assert from 'node:assert/strict';
import test from 'node:test';
import { deriveKiteWorld } from '../dist/kite/derivation.js';
import { KiteError } from '../dist/kite/errors.js';

function makeWorld(boundsOverride) {
  return {
    format: 'knolo-kite-world-1',
    question: 'test?',
    asOf: null,
    stateRoot: 'sha256-' + 'a'.repeat(64),
    semanticRoot: null,
    obligations: [{ id: 'ob1', kind: 'authority', met: true, hitIds: ['h1'], sources: ['s1'] }],
    rules: {
      format: 'knolo-kite-rules-1',
      proposition: 'test',
      support: ['ob1'],
      oppose: [],
      require: [],
      conflicts: [],
      completeness: [],
    },
    completeness: { format: 'knolo-kite-completeness-1', declarations: [] },
    changes: [],
    bounds: {
      maxVariants: 4,
      maxCounterfactualChanges: 2,
      maxRetrievals: 8,
      maxGraphNodes: 32,
      ...boundsOverride,
    },
  };
}

test('deriveKiteWorld rejects -0 maxVariants and maxCounterfactualChanges', () => {
  assert.ok(deriveKiteWorld(makeWorld({})));
  assert.throws(
    () => deriveKiteWorld(makeWorld({ maxVariants: -0 })),
    (err) => err instanceof KiteError && err.code === 'BOUND_EXCEEDED'
  );
  assert.throws(
    () => deriveKiteWorld(makeWorld({ maxCounterfactualChanges: -0 })),
    (err) => err instanceof KiteError && err.code === 'BOUND_EXCEEDED'
  );
});
