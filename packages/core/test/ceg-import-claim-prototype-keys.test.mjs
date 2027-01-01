import assert from 'node:assert/strict';
import test from 'node:test';
import { importClaimGraph } from '../dist/experimental/kar/authoring/index.js';

test('importClaimGraph requires own blockEvidence keys and rejects reserved node ids', () => {
  const unmappedProto = importClaimGraph(
    {
      version: 1,
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ from: 'a', p: 'supports', to: 'b', evidence: ['toString'] }],
    },
    { blockEvidence: {} }
  );
  assert.equal(unmappedProto.ok, true);
  assert.deepEqual(unmappedProto.source.evidence, {});
  assert.equal(
    unmappedProto.diagnostics.some((d) => d.code === 'CEG_CLAIM_EVIDENCE_UNMAPPED'),
    true
  );

  const reservedNode = importClaimGraph({
    version: 1,
    nodes: [
      { id: '__proto__', label: 'one' },
      { id: 'constructor', label: 'two' },
    ],
    edges: [],
  });
  assert.equal(reservedNode.ok, false);
  assert.equal(
    reservedNode.diagnostics.some((d) => d.code === 'CEG_INVALID_IDENTIFIER'),
    true
  );
});
