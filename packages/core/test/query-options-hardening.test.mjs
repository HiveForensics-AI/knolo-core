import assert from 'node:assert/strict';
import test from 'node:test';
import { validateQueryOptions, validateSemanticQueryOptions } from '../dist/query.js';

test('validateQueryOptions rejects -0 thresholds, unsafe integers, sparse string arrays, and detached/spoofed Float32Array', () => {
  assert.throws(() => validateQueryOptions({ minScore: -0 }), /minScore/);
  assert.throws(() => validateQueryOptions({ topK: Number.MAX_SAFE_INTEGER + 2 }), /topK/);
  const sparse = ['alpha'];
  sparse.length = 2;
  assert.throws(() => validateQueryOptions({ requirePhrases: sparse }), /requirePhrases/);
  assert.throws(() => validateQueryOptions({ graph: { predicates: sparse } }), /predicates/);
  assert.throws(() => validateQueryOptions({ queryExpansion: { weight: -0 } }), /weight/);
  assert.throws(() => validateSemanticQueryOptions({ minLexConfidence: -0 }), /minLexConfidence/);
  assert.throws(() => validateSemanticQueryOptions({ minSemanticScore: -0 }), /minSemanticScore/);
  assert.throws(() => validateSemanticQueryOptions({ blend: { wLex: -0 } }), /wLex/);
  assert.throws(() => validateSemanticQueryOptions({ blend: { wSem: -0 } }), /wSem/);
  const ab = new ArrayBuffer(16);
  const vec = new Float32Array(ab);
  if (typeof ab.transfer === 'function') {
    ab.transfer();
    assert.throws(() => validateSemanticQueryOptions({ queryEmbedding: vec }), /Float32Array/);
  }
  const spoof = Object.create(Float32Array.prototype);
  assert.throws(() => validateSemanticQueryOptions({ queryEmbedding: spoof }), /Float32Array/);
});
