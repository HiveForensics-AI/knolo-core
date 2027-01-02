import assert from 'node:assert/strict';
import test from 'node:test';
import { semanticArtifactRoot, sha256Text } from './canonicalize.mjs';

test('kar-generalization canonicalize rejects cycles, non-finite numbers, sparse arrays, and non-string sha256Text', () => {
  const cyclic = {};
  cyclic.self = cyclic;
  assert.throws(() => semanticArtifactRoot(cyclic), /circular/);
  assert.throws(() => semanticArtifactRoot({ n: Number.NaN }), /NaN or Infinity/);
  assert.throws(() => semanticArtifactRoot({ n: Number.POSITIVE_INFINITY }), /NaN or Infinity/);
  assert.throws(() => semanticArtifactRoot(new Array(1)), /sparse/);
  assert.throws(() => sha256Text(null), /string/);

  assert.equal(
    semanticArtifactRoot({ a: -0 }).canonical,
    semanticArtifactRoot({ a: 0 }).canonical
  );
});
