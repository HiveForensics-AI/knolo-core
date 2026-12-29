import assert from 'node:assert/strict';
import test from 'node:test';
import {
  cegBindingId,
  cegNodeId,
  cegRelationId,
} from '../dist/experimental/kar/authoring/ids.js';

const validParts = {
  nodeId: 'sha256-' + 'a'.repeat(64),
  evidenceId: 'sha256-' + 'b'.repeat(64),
  requirements: ['req-1'],
  authority: null,
  unauthorized: null,
  validFrom: null,
  validUntil: null,
  provenance: null,
};

test('cegNodeId, cegRelationId, and cegBindingId reject NUL bytes and lone UTF-16 surrogates', () => {
  for (const bad of ['bad\u0000id', 'bad\ud800id', 'bad\udc00id']) {
    assert.throws(() => cegNodeId(bad), TypeError);
    assert.throws(() => cegRelationId(bad, 'supports', 'b'), TypeError);
    assert.throws(() => cegRelationId('a', bad, 'b'), TypeError);
    assert.throws(() => cegRelationId('a', 'supports', bad), TypeError);

    assert.throws(() => cegBindingId({ ...validParts, nodeId: bad }), TypeError);
    assert.throws(() => cegBindingId({ ...validParts, evidenceId: bad }), TypeError);
    assert.throws(() => cegBindingId({ ...validParts, requirements: [bad] }), TypeError);
    assert.throws(() => cegBindingId({ ...validParts, validFrom: bad }), TypeError);
    assert.throws(() => cegBindingId({ ...validParts, validUntil: bad }), TypeError);
    assert.throws(() => cegBindingId({ ...validParts, provenance: bad }), TypeError);
  }

  // Valid surrogate pair emoji is still accepted
  assert.match(cegNodeId('concept-\ud83d\ude80'), /^sha256-[0-9a-f]{64}$/);
});

test('cegBindingId rejects negative authority and large sparse requirements arrays fast', () => {
  assert.throws(() => cegBindingId({ ...validParts, authority: -1 }), TypeError);
  assert.throws(() => cegBindingId({ ...validParts, authority: -100 }), TypeError);

  const largeSparse = new Array(50_000);
  largeSparse[0] = 'req-1';
  assert.throws(
    () => cegBindingId({ ...validParts, requirements: largeSparse }),
    TypeError
  );
});
