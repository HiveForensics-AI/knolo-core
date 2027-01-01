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
  requirements: ['req-1', 'req-2'],
  authority: null,
  unauthorized: null,
  validFrom: null,
  validUntil: null,
  provenance: null,
};

test('cegNodeId and cegRelationId reject non-string or empty node names while keeping relation empty-endpoint compatibility', () => {
  assert.throws(() => cegNodeId(undefined), TypeError);
  assert.throws(() => cegNodeId(null), TypeError);
  assert.throws(() => cegNodeId(123), TypeError);
  assert.throws(() => cegNodeId(''), TypeError);

  assert.throws(() => cegRelationId(undefined, 'supports', 'b'), TypeError);
  assert.throws(() => cegRelationId('a', null, 'b'), TypeError);
  assert.throws(() => cegRelationId('a', 'supports', 42), TypeError);

  assert.match(cegNodeId('alpha'), /^sha256-[0-9a-f]{64}$/);
  assert.match(cegRelationId('a', 'supports', 'b'), /^sha256-[0-9a-f]{64}$/);
  // review.ts passes empty string endpoints for unresolved relation targets
  assert.match(cegRelationId('', 'supports', ''), /^sha256-[0-9a-f]{64}$/);
});

test('cegBindingId canonicalizes requirements order and rejects invalid authority, duplicate/empty/sparse requirements, and inherited fields', () => {
  const idAB = cegBindingId(validParts);
  const idBA = cegBindingId({
    ...validParts,
    requirements: ['req-2', 'req-1'],
  });
  assert.match(idAB, /^sha256-[0-9a-f]{64}$/);
  assert.equal(idAB, idBA);

  for (const badAuth of [
    Number.NaN,
    Infinity,
    -Infinity,
    -0,
    1.5,
    Number.MAX_SAFE_INTEGER + 1,
    '1',
  ]) {
    assert.throws(
      () => cegBindingId({ ...validParts, authority: badAuth }),
      TypeError
    );
  }
  assert.match(
    cegBindingId({ ...validParts, authority: 0 }),
    /^sha256-[0-9a-f]{64}$/
  );

  assert.throws(() => cegBindingId({ ...validParts, nodeId: '' }), TypeError);
  assert.throws(
    () => cegBindingId({ ...validParts, evidenceId: '' }),
    TypeError
  );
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
    () => cegBindingId({ ...validParts, requirements: 'ab' }),
    TypeError
  );
  assert.throws(
    () => cegBindingId({ ...validParts, requirements: ['req-1', 'req-1'] }),
    TypeError
  );
  assert.throws(
    () => cegBindingId({ ...validParts, requirements: [''] }),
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
