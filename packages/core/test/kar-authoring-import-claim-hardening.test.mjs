import assert from 'node:assert/strict';
import test from 'node:test';
import { importClaimGraph } from '../dist/experimental/kar/authoring/index.js';

test('importClaimGraph rejects empty meta/conflicting selectors, sparse arrays, and prototype-inherited fields', () => {
  const base = {
    version: 1,
    nodes: [{ id: 'a' }, { id: 'b' }],
    edges: [{ from: 'a', p: 'supports', to: 'b', evidence: [0] }],
  };

  const emptyMeta = importClaimGraph(base, {
    blockEvidence: { 0: { meta: {} } },
  });
  assert.equal(emptyMeta.ok, false);
  assert.ok(emptyMeta.diagnostics.some((d) => d.code === 'CEG_SOURCE_INVALID'));

  const multiStrategy = importClaimGraph(base, {
    blockEvidence: { 0: { objectId: 'o1', source: 'a.md' } },
  });
  assert.equal(multiStrategy.ok, false);

  const extraKey = importClaimGraph(base, {
    blockEvidence: { 0: { objectId: 'o1', extra: true } },
  });
  assert.equal(extraKey.ok, false);

  const inherited = Object.create(base);
  assert.equal(importClaimGraph(inherited).ok, false);

  const localArrProto = Object.create(Array.prototype);
  localArrProto[1] = { id: 'injected' };
  const sparseNodes = Object.setPrototypeOf([{ id: 'a' }], localArrProto);
  sparseNodes.length = 2;
  const sparseRes = importClaimGraph({
    version: 1,
    nodes: sparseNodes,
    edges: [],
  });
  assert.equal(sparseRes.ok, false);

  const strippedErrInput = Object.assign(
    Object.setPrototypeOf(new Error('input'), null),
    base
  );
  assert.equal(importClaimGraph(strippedErrInput).ok, false);

  const spoofedErrInput = Object.assign(
    Object.setPrototypeOf(new Error('spoofed'), null),
    { [Symbol.toStringTag]: 'Object', ...base }
  );
  assert.equal(importClaimGraph(spoofedErrInput).ok, false);

  const spoofedErrNode = Object.assign(
    Object.setPrototypeOf(new Error('node'), null),
    { [Symbol.toStringTag]: 'Object', id: 'a' }
  );
  assert.equal(
    importClaimGraph({ version: 1, nodes: [spoofedErrNode], edges: [] }).ok,
    false
  );
});
