import assert from 'node:assert/strict';
import test from 'node:test';
import { importJsonGraph } from '../dist/experimental/kar/authoring/index.js';

const FMT = 'ceg-import-map-1';

test('importJsonGraph fails closed on sparse or non-object rows instead of dropping them silently', () => {
  const sparse = [{ id: 'a' }];
  sparse.length = 2;
  const sparseRes = importJsonGraph(
    { nodes: sparse },
    { format: FMT, concepts: { path: 'nodes', name: 'id' } }
  );
  assert.equal(sparseRes.ok, false);
  assert.equal(
    sparseRes.diagnostics.some((d) => d.code === 'CEG_IMPORT_FIELD' && d.path === 'concepts[1]'),
    true
  );

  for (const badRow of [null, 'not-an-object', 42, []]) {
    const res = importJsonGraph(
      { nodes: [{ id: 'a' }, badRow] },
      { format: FMT, concepts: { path: 'nodes', name: 'id' } }
    );
    assert.equal(res.ok, false);
    assert.equal(
      res.diagnostics.some((d) => d.code === 'CEG_IMPORT_FIELD' && d.path === 'concepts[1]'),
      true
    );
  }
});

test('importJsonGraph rejects malformed optional authority/string fields and blank requirements', () => {
  const badAuth = importJsonGraph(
    { b: [{ c: 'a', e: 'ev', auth: 1.5 }] },
    { format: FMT, bindings: { path: 'b', concept: 'c', evidence: 'e', authority: 'auth' } }
  );
  assert.equal(badAuth.ok, false);
  assert.equal(
    badAuth.diagnostics.some((d) => d.code === 'CEG_IMPORT_FIELD' && d.path === 'bindings.authority'),
    true
  );

  const negZeroAuth = importJsonGraph(
    { b: [{ c: 'a', e: 'ev', auth: -0 }] },
    { format: FMT, bindings: { path: 'b', concept: 'c', evidence: 'e', authority: 'auth' } }
  );
  assert.equal(negZeroAuth.ok, false);

  const badLabel = importJsonGraph(
    { n: [{ id: 'a', label: 123 }] },
    { format: FMT, concepts: { path: 'n', name: 'id', label: 'label' } }
  );
  assert.equal(badLabel.ok, false);
  assert.equal(
    badLabel.diagnostics.some((d) => d.code === 'CEG_IMPORT_FIELD' && d.path === 'concepts.label'),
    true
  );

  const blankReq = importJsonGraph(
    { b: [{ c: 'a', e: 'ev', reqs: ['ok', '   '] }] },
    { format: FMT, bindings: { path: 'b', concept: 'c', evidence: 'e', requirements: 'reqs' } }
  );
  assert.equal(blankReq.ok, false);
  assert.equal(
    blankReq.diagnostics.some((d) => d.code === 'CEG_IMPORT_FIELD' && d.path === 'reqs'),
    true
  );
});
