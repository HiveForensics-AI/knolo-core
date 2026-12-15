import assert from 'node:assert/strict';
import test from 'node:test';
import {
  cegBindingId,
  cegNodeId,
  cegRelationId,
} from '../dist/experimental/kar/authoring/index.js';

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

test('cegNodeId and cegRelationId reject non-string inputs instead of colliding undefined with null', () => {
  assert.throws(() => cegNodeId(undefined), TypeError);
  assert.throws(() => cegNodeId(null), TypeError);
  assert.throws(() => cegNodeId(123), TypeError);

  assert.throws(() => cegRelationId(undefined, 'supports', 'b'), TypeError);
  assert.throws(() => cegRelationId('a', null, 'b'), TypeError);
  assert.throws(() => cegRelationId('a', 'supports', 42), TypeError);

  assert.match(cegNodeId('alpha'), /^sha256-[0-9a-f]{64}$/);
  assert.match(cegRelationId('a', 'supports', 'b'), /^sha256-[0-9a-f]{64}$/);
});

test('cegBindingId rejects NaN/Infinity/-0 authority, sparse requirements, invalid unauthorized, and prototype-inherited fields', () => {
  assert.match(cegBindingId(validParts), /^sha256-[0-9a-f]{64}$/);

  for (const badAuth of [Number.NaN, Infinity, -Infinity, -0, '1']) {
    assert.throws(
      () => cegBindingId({ ...validParts, authority: badAuth }),
      TypeError
    );
  }

  assert.throws(
    () => cegBindingId({ ...validParts, unauthorized: false }),
    TypeError
  );

  // eslint-disable-next-line no-sparse-arrays
  const sparseReqs = ['req-1', , 'req-2'];
  assert.throws(
    () => cegBindingId({ ...validParts, requirements: sparseReqs }),
    TypeError
  );
  assert.throws(
    () => cegBindingId({ ...validParts, requirements: [123] }),
    TypeError
  );

  assert.throws(() => cegBindingId(null), TypeError);
  assert.throws(() => cegBindingId(Object.create(validParts)), TypeError);

  assert.throws(
    () => cegBindingId({ ...validParts, validFrom: 123 }),
    TypeError
  );
  assert.throws(
    () => cegBindingId({ ...validParts, provenance: undefined }),
    TypeError
  );
});
