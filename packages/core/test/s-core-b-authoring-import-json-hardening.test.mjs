import assert from 'node:assert/strict';
import test from 'node:test';
import { importJsonGraph } from '../dist/experimental/kar/authoring/import-json.js';

const baseMapping = {
  format: 'ceg-import-map-1',
  concepts: { path: 'nodes', name: 'id', label: 'label' },
  bindings: { path: 'bindings', concept: 'c', evidence: 'e', requirements: 'reqs' },
};

test('importJsonGraph fails closed on throwing getters, revoked Proxies, and huge sparse row/requirement arrays', () => {
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();

  const revokedRes = importJsonGraph(revoked, baseMapping);
  assert.equal(revokedRes.ok, false);

  const throwingRow = {};
  Object.defineProperty(throwingRow, 'id', {
    enumerable: true,
    get() {
      throw new Error('getter boom');
    },
  });
  const throwingRes = importJsonGraph({ nodes: [throwingRow], bindings: [] }, baseMapping);
  assert.equal(throwingRes.ok, false);
  assert.equal(throwingRes.diagnostics[0].code, 'CEG_IMPORT_FIELD');

  // Huge sparse row array fails instantaneously
  const sparseRows = importJsonGraph({ nodes: new Array(10_000_000), bindings: [] }, baseMapping);
  assert.equal(sparseRows.ok, false);
  assert.equal(sparseRows.diagnostics[0].code, 'CEG_IMPORT_FIELD');

  // Huge sparse requirements array fails instantaneously
  const sparseReqs = importJsonGraph(
    {
      nodes: [{ id: 'c1' }],
      bindings: [{ c: 'c1', e: 'ev1', reqs: new Array(10_000_000) }],
    },
    baseMapping
  );
  assert.equal(sparseReqs.ok, false);
  assert.equal(sparseReqs.diagnostics[0].code, 'CEG_IMPORT_FIELD');
});

test('importJsonGraph rejects NUL bytes and lone UTF-16 surrogates in mapping fields, row values, and requirements', () => {
  for (const bad of ['bad\u0000name', 'bad\ud800name', 'bad\udc00name']) {
    const badConcept = importJsonGraph({ nodes: [{ id: bad }], bindings: [] }, baseMapping);
    assert.equal(badConcept.ok, false);

    const badLabel = importJsonGraph(
      { nodes: [{ id: 'c1', label: bad }], bindings: [] },
      baseMapping
    );
    assert.equal(badLabel.ok, false);

    const badReq = importJsonGraph(
      { nodes: [{ id: 'c1' }], bindings: [{ c: 'c1', e: 'ev1', reqs: [bad] }] },
      baseMapping
    );
    assert.equal(badReq.ok, false);

    const badMap = importJsonGraph(
      { nodes: [], bindings: [] },
      { format: 'ceg-import-map-1', concepts: { path: bad, name: 'id' } }
    );
    assert.equal(badMap.ok, false);
  }
});
