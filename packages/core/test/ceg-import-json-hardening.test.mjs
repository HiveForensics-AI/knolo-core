import assert from 'node:assert/strict';
import test from 'node:test';
import { importJsonGraph } from '../dist/experimental/kar/authoring/index.js';

const FMT = 'ceg-import-map-1';
const hasDiag = (res, code, path) => res.diagnostics.some((d) => d.code === code && (!path || d.path === path));

test('importJsonGraph rejects reserved keys in concepts, evidence, relations, and bindings', () => {
  for (const key of ['__proto__', 'prototype', 'constructor']) {
    const c = importJsonGraph({ n: [{ id: key }] }, { format: FMT, concepts: { path: 'n', name: 'id' } });
    assert.equal(c.ok, false);
    assert.equal(hasDiag(c, 'CEG_INVALID_IDENTIFIER', `concepts.${key}`), true);
    const e = importJsonGraph({ i: [{ a: key, s: 'p.md' }] }, { format: FMT, evidence: { path: 'i', alias: 'a', source: 's' } });
    assert.equal(e.ok, false);
    assert.equal(hasDiag(e, 'CEG_INVALID_IDENTIFIER', `evidence.${key}`), true);
    const r = importJsonGraph({ e: [{ f: key, t: 'permits', to: key }] }, { format: FMT, relations: { path: 'e', from: 'f', type: 't', to: 'to' } });
    assert.equal(r.ok, false);
    assert.equal(hasDiag(r, 'CEG_INVALID_IDENTIFIER', 'relations.from') && hasDiag(r, 'CEG_INVALID_IDENTIFIER', 'relations.to'), true);
    const b = importJsonGraph({ b: [{ c: key, e: key }] }, { format: FMT, bindings: { path: 'b', concept: 'c', evidence: 'e' } });
    assert.equal(b.ok, false);
    assert.equal(hasDiag(b, 'CEG_INVALID_IDENTIFIER', 'bindings.concept') && hasDiag(b, 'CEG_INVALID_IDENTIFIER', 'bindings.evidence'), true);
  }
});

test('importJsonGraph requires own properties for paths, rows, mappings, and dense requirements', () => {
  const cMap = { format: FMT, concepts: { path: 'nodes', name: 'id', label: 'label' } };
  assert.equal(importJsonGraph(Object.create({ nodes: [{ id: 'x' }] }), cMap).ok, false);
  assert.equal(importJsonGraph({ nodes: [Object.create({ id: 'x', label: 'L' })] }, cMap).ok, false);
  assert.deepEqual(importJsonGraph({ nodes: [Object.assign(Object.create({ label: 'L' }), { id: 'own' })] }, cMap).source.concepts.own, {});
  assert.equal(importJsonGraph({ nodes: [Object.assign(Object.create(null), { id: 'ok', label: 'Safe' })] }, cMap).source.concepts.ok.label, 'Safe');
  for (const badMap of [Object.create(cMap), { format: FMT, concepts: Object.create(cMap.concepts) }, Object.assign([], { format: FMT }), { format: FMT, concepts: { path: 123, name: 'id' } }, { format: FMT, concepts: true }]) {
    assert.equal(importJsonGraph({ nodes: [{ id: 'x' }] }, badMap).ok, false);
  }
  const sparse = [];
  sparse[1] = 'req-1';
  const sparseRes = importJsonGraph({ b: [{ c: 'a', e: 'ev', reqs: sparse }] }, { format: FMT, bindings: { path: 'b', concept: 'c', evidence: 'e', requirements: 'reqs' } });
  assert.equal(sparseRes.ok, false);
  assert.equal(hasDiag(sparseRes, 'CEG_IMPORT_FIELD', 'reqs'), true);
});

test('non-object rows are reported instead of silently dropped', () => {
  const res = importJsonGraph(
    { e: [{ s: 'a', t: 'r', o: 'b' }, 'not-an-object', 42] },
    { format: FMT, relations: { path: 'e', from: 's', type: 't', to: 'o' } }
  );
  assert.equal(res.ok, false);
  assert.equal(hasDiag(res, 'CEG_IMPORT_FIELD', 'e[1]'), true);
  assert.equal(hasDiag(res, 'CEG_IMPORT_FIELD', 'e[2]'), true);
});
