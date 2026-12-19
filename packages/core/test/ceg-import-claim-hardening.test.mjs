import assert from 'node:assert/strict';
import test from 'node:test';
import { importClaimGraph } from '../dist/experimental/kar/authoring/index.js';

const validGraph = {
  version: 1,
  nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }],
  edges: [{ from: 'a', p: 'supports', to: 'b', evidence: [0] }],
};

test('importClaimGraph fails closed on null/non-object options, malformed blockEvidence, and invalid selectors', () => {
  for (const badOptions of [null, 'bad', [], 42]) {
    const res = importClaimGraph(validGraph, badOptions);
    assert.equal(res.ok, false);
    assert.ok(res.diagnostics.some((d) => d.code === 'CEG_SOURCE_INVALID'));
  }

  for (const badBlockEvidence of ['abc', [], 123, null]) {
    const res = importClaimGraph(validGraph, { blockEvidence: badBlockEvidence });
    assert.equal(res.ok, false);
    assert.ok(res.diagnostics.some((d) => d.code === 'CEG_SOURCE_INVALID'));
  }

  const badSelector = importClaimGraph(validGraph, { blockEvidence: { '0': {} } });
  assert.equal(badSelector.ok, false);
  assert.ok(badSelector.diagnostics.some((d) => d.code === 'CEG_SOURCE_INVALID'));
});

test('importClaimGraph rejects empty or reserved edge endpoints and handles non-primitive evidence keys without crashing', () => {
  const emptyEndpoints = importClaimGraph({
    version: 1,
    nodes: [{ id: 'a' }],
    edges: [{ from: '', p: 'supports', to: '' }],
  });
  assert.equal(emptyEndpoints.ok, false);
  assert.ok(emptyEndpoints.diagnostics.some((d) => d.code === 'CEG_INVALID_RELATION'));

  const reservedEndpoints = importClaimGraph({
    version: 1,
    nodes: [{ id: 'a' }],
    edges: [{ from: 'a', p: 'supports', to: '__proto__', evidence: [0] }],
  });
  assert.equal(reservedEndpoints.ok, false);
  assert.ok(reservedEndpoints.diagnostics.some((d) => d.code === 'CEG_INVALID_RELATION'));

  // Non-primitive / null-prototype / symbol / array block keys must not crash String(block) or coerce [0] -> '0'.
  const weirdEvidence = importClaimGraph(
    {
      version: 1,
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [
        {
          from: 'a',
          p: 'supports',
          to: 'b',
          evidence: [Object.create(null), Symbol('x'), [0]],
        },
      ],
    },
    { blockEvidence: { '0': { source: 'doc.md' } } }
  );
  assert.equal(weirdEvidence.ok, true);
  assert.equal(weirdEvidence.source.bindings.length, 0);
  assert.ok(weirdEvidence.diagnostics.some((d) => d.code === 'CEG_CLAIM_EVIDENCE_UNMAPPED'));
});
