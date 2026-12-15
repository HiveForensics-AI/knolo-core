import assert from 'node:assert/strict';
import test from 'node:test';
import {
  cegBindingId,
  cegNodeId,
  cegRelationId,
} from '../dist/experimental/kar/authoring/index.js';

test('cegBindingId canonicalizes requirements order and rejects malformed, colliding, or inherited inputs', () => {
  const base = {
    nodeId: 'n1',
    evidenceId: 'e1',
    requirements: ['a', 'b'],
    authority: null,
    unauthorized: null,
    validFrom: null,
    validUntil: null,
    provenance: null,
  };

  // Requirement order must not change cegBindingId.
  assert.equal(
    cegBindingId(base),
    cegBindingId({ ...base, requirements: ['b', 'a'] })
  );

  // String iterables, NaN/Infinity/-0 authority, invalid unauthorized, sparse arrays, and inherited objects must fail closed.
  assert.throws(() => cegBindingId({ ...base, requirements: 'ab' }), TypeError);
  assert.throws(
    () => cegBindingId({ ...base, requirements: ['a', , 'b'] }),
    TypeError
  );
  assert.throws(
    () => cegBindingId({ ...base, authority: Number.NaN }),
    TypeError
  );
  assert.throws(
    () => cegBindingId({ ...base, authority: Number.POSITIVE_INFINITY }),
    TypeError
  );
  assert.throws(() => cegBindingId({ ...base, authority: -0 }), TypeError);
  assert.throws(() => cegBindingId({ ...base, unauthorized: false }), TypeError);
  assert.throws(() => cegBindingId(Object.create(base)), TypeError);
  assert.throws(() => cegBindingId(null), TypeError);

  // cegNodeId rejects empty/non-string names; cegRelationId allows empty string endpoints (used by review.ts) but rejects non-strings.
  assert.throws(() => cegNodeId(''), TypeError);
  assert.throws(() => cegNodeId(undefined), TypeError);
  assert.throws(() => cegRelationId(undefined, 'permits', 'n2'), TypeError);
  assert.match(cegRelationId('', 'permits', ''), /^sha256-[0-9a-f]{64}$/);
});
