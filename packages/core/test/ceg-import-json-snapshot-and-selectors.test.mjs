import assert from 'node:assert/strict';
import test from 'node:test';
import { importJsonGraph } from '../dist/experimental/kar/authoring/index.js';

test('importJsonGraph closes Symbol.iterator spoofing, getter TOCTOU, and sparse OOM in requirements', () => {
  const mapping = {
    format: 'ceg-import-map-1',
    bindings: { path: 'rows', concept: 'c', evidence: 'e', requirements: 'reqs' },
  };

  // Stateless Symbol.iterator spoof must not inject non-strings.
  const spoofed = ['req-1'];
  spoofed[Symbol.iterator] = function* () {
    yield 123;
  };
  const spoofRes = importJsonGraph(
    { rows: [{ c: 'alpha', e: 'ev1', reqs: spoofed }] },
    mapping
  );
  assert.equal(spoofRes.ok, true);
  assert.deepEqual(spoofRes.source.bindings[0].requirements, ['req-1']);

  // Single-read getter TOCTOU must read reqs[0] exactly once.
  let reads = 0;
  const toctouReqs = [];
  Object.defineProperty(toctouReqs, '0', {
    enumerable: true,
    configurable: true,
    get() {
      reads += 1;
      return reads === 1 ? 'req-1' : '';
    },
  });
  const toctouRes = importJsonGraph(
    { rows: [{ c: 'alpha', e: 'ev1', reqs: toctouReqs }] },
    mapping
  );
  assert.equal(toctouRes.ok, true);
  assert.equal(reads, 1);
  assert.deepEqual(toctouRes.source.bindings[0].requirements, ['req-1']);

  // Huge sparse requirements array fails in O(1) without OOM.
  const sparseReqRes = importJsonGraph(
    { rows: [{ c: 'alpha', e: 'ev1', reqs: new Array(100_000_000) }] },
    mapping
  );
  assert.equal(sparseReqRes.ok, false);
  assert.ok(sparseReqRes.diagnostics.some((d) => d.code === 'CEG_IMPORT_FIELD'));
});

test('importJsonGraph rejects huge sparse row arrays, self-growing arrays, and non-plain built-in rows', () => {
  const mapping = {
    format: 'ceg-import-map-1',
    concepts: { path: 'items', name: 'id' },
  };

  const hugeSparse = importJsonGraph({ items: new Array(100_000_000) }, mapping);
  assert.equal(hugeSparse.ok, false);
  assert.equal(hugeSparse.diagnostics[0].code, 'CEG_IMPORT_FIELD');
  assert.equal(hugeSparse.diagnostics[0].path, 'concepts[0]');

  const growing = [];
  Object.defineProperty(growing, '0', {
    enumerable: true,
    configurable: true,
    get() {
      growing.push({ id: 'extra' });
      return { id: 'first' };
    },
  });
  const growRes = importJsonGraph({ items: growing }, mapping);
  assert.equal(growRes.ok, false);
  assert.ok(growRes.diagnostics.some((d) => d.code === 'CEG_IMPORT_FIELD'));

  for (const builtIn of [
    Object.assign(new Date(), { id: 'c1' }),
    Object.assign(new Map(), { id: 'c1' }),
    Object.assign(new Set(), { id: 'c1' }),
  ]) {
    const res = importJsonGraph({ items: [builtIn] }, mapping);
    assert.equal(res.ok, false);
    assert.ok(res.diagnostics.some((d) => d.code === 'CEG_IMPORT_FIELD'));
  }
});

test('importJsonGraph enforces evidence selector exclusivity and rejects unknown mapping keys', () => {
  // Multiple selectors must fail with CEG_EVIDENCE_SELECTOR even on empty rows.
  const multi = importJsonGraph(
    { docs: [] },
    {
      format: 'ceg-import-map-1',
      evidence: { path: 'docs', alias: 'a', objectId: 'id', source: 'src' },
    }
  );
  assert.equal(multi.ok, false);
  assert.ok(multi.diagnostics.some((d) => d.code === 'CEG_EVIDENCE_SELECTOR'));

  // Namespace without source must fail.
  const badNs = importJsonGraph(
    { docs: [] },
    {
      format: 'ceg-import-map-1',
      evidence: { path: 'docs', alias: 'a', objectId: 'id', namespace: 'ns' },
    }
  );
  assert.equal(badNs.ok, false);
  assert.ok(badNs.diagnostics.some((d) => d.code === 'CEG_EVIDENCE_SELECTOR'));

  // Zero selectors must fail even on empty rows.
  const missingSel = importJsonGraph(
    { docs: [] },
    {
      format: 'ceg-import-map-1',
      evidence: { path: 'docs', alias: 'a' },
    }
  );
  assert.equal(missingSel.ok, false);
  assert.ok(missingSel.diagnostics.some((d) => d.code === 'CEG_EVIDENCE_SELECTOR'));

  // Unknown top-level and section keys (including own __proto__) must fail.
  const unknownTop = importJsonGraph(
    { items: [] },
    { format: 'ceg-import-map-1', concept: { path: 'items', name: 'id' } }
  );
  assert.equal(unknownTop.ok, false);
  assert.ok(unknownTop.diagnostics.some((d) => d.code === 'CEG_SOURCE_INVALID'));

  const unknownSec = importJsonGraph(
    { items: [] },
    {
      format: 'ceg-import-map-1',
      concepts: { path: 'items', name: 'id', extraTypo: 'x' },
    }
  );
  assert.equal(unknownSec.ok, false);
  assert.ok(unknownSec.diagnostics.some((d) => d.code === 'CEG_SOURCE_INVALID'));

  const ownProtoMap = JSON.parse('{"format":"ceg-import-map-1","__proto__":{"x":1}}');
  const protoRes = importJsonGraph({}, ownProtoMap);
  assert.equal(protoRes.ok, false);
  assert.ok(protoRes.diagnostics.some((d) => d.code === 'CEG_SOURCE_INVALID'));
});
