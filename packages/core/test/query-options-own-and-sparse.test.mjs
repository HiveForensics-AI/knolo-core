import assert from 'node:assert/strict';
import test from 'node:test';
import { validateQueryOptions } from '../dist/index.js';

test('validateQueryOptions rejects non-plain options, sparse string arrays, and negative zero bounds', () => {
  assert.throws(
    () => validateQueryOptions(Object.create({ topK: 5 })),
    /plain object/i
  );
  assert.throws(
    () => validateQueryOptions({ queryExpansion: null }),
    /plain object/i
  );
  assert.throws(() => validateQueryOptions({ graph: [] }), /plain object/i);
  assert.throws(
    () => validateQueryOptions({ semantic: Object.create({ enabled: true }) }),
    /plain object/i
  );

  const sparse = new Array(2);
  sparse[1] = 'refund';
  assert.throws(() => validateQueryOptions({ requirePhrases: sparse }));
  assert.throws(() => validateQueryOptions({ namespace: sparse }));
  assert.throws(() => validateQueryOptions({ source: sparse }));
  assert.throws(() => validateQueryOptions({ graph: { predicates: sparse } }));

  assert.throws(() => validateQueryOptions({ minScore: -0 }));
  assert.throws(() => validateQueryOptions({ queryExpansion: { weight: -0 } }));
  assert.throws(() =>
    validateQueryOptions({ semantic: { minLexConfidence: -0 } })
  );
  assert.throws(() =>
    validateQueryOptions({ semantic: { minSemanticScore: -0 } })
  );
  assert.throws(() =>
    validateQueryOptions({ semantic: { blend: { wLex: -0 } } })
  );
  assert.throws(() =>
    validateQueryOptions({ semantic: { blend: { wSem: -0 } } })
  );
});

test('validateQueryOptions rejects detached or non-finite Float32Array embeddings', () => {
  assert.throws(() =>
    validateQueryOptions({
      semantic: { queryEmbedding: new Float32Array([1, Number.NaN]) },
    })
  );
  assert.throws(() =>
    validateQueryOptions({
      semantic: {
        queryEmbedding: new Float32Array([Number.POSITIVE_INFINITY, 0]),
      },
    })
  );

  const detached = new Float32Array([1, 0]);
  structuredClone(detached.buffer, { transfer: [detached.buffer] });
  assert.throws(() =>
    validateQueryOptions({ semantic: { queryEmbedding: detached } })
  );

  validateQueryOptions({
    topK: 5,
    minScore: 0,
    semantic: { enabled: true, queryEmbedding: new Float32Array([0.5, 0.5]) },
  });
});
