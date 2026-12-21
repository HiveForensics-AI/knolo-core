import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { mountKnowledgeImageV5, queryKnowledgeImageV5 } from '../dist/index.js';

// The shared vector freezes how ORDER BY treats a stored null beside integer
// metadata. @knolo/core reads canonical-CBOR integers as bigint, so a null
// sorts after integers in ascending order; the Python runtime must derive the
// same object order, plan root, and result root from the same bytes.
const fixture = JSON.parse(
  readFileSync('../../conformance/v5/eql-order-null.fixture.json', 'utf8')
);
const bytes = Uint8Array.from(
  Buffer.from(
    readFileSync(`../../conformance/v5/${fixture.image}`, 'utf8').trim(),
    'base64'
  )
);

test('ORDER BY places stored null metadata after integer metadata in the shared vector', () => {
  const image = mountKnowledgeImageV5(bytes);
  assert.equal(image.stateRoot, fixture.stateRoot);
  const names = new Map(
    image.objects.map((object) => [object.id, object.meta.name])
  );
  const expectedNames = {
    'FROM row ORDER BY meta.n': ['r', 't', 'q', 'p', 's'],
    'FROM row ORDER BY meta.n DESC': ['p', 's', 'q', 't', 'r'],
    'FROM row WHERE meta.n = 2': ['q'],
    'FROM row WHERE meta.n = null': ['p', 's'],
  };

  for (const { expression, planRoot, resultRoot, objectIds } of fixture.cases) {
    const result = queryKnowledgeImageV5(bytes, expression);
    assert.equal(result.planRoot, planRoot, `${expression}: plan root`);
    assert.equal(result.resultRoot, resultRoot, `${expression}: result root`);
    const ids = result.hits.map((hit) => hit.objectId);
    assert.deepEqual(ids, objectIds, `${expression}: object order`);
    assert.deepEqual(
      ids.map((id) => names.get(id)),
      expectedNames[expression],
      `${expression}: readable order`
    );
  }
});
