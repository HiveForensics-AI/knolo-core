import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  canonicalCbor,
  createKnowledgeImageV5,
  createKnowledgeQueryIndexV5,
} from '../dist/index.js';
import {
  decodeVqfQueryIndexPayload,
  encodeVqfQueryIndexPayload,
} from '../dist/compression/vqf1/query_index_codec.js';

function makeLogicalIndexPayload() {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'source',
        bytes: new TextEncoder().encode('query index codec test'),
        meta: { tag: 'alpha' },
      },
    ],
  });
  const index = createKnowledgeQueryIndexV5(image);
  return canonicalCbor(index);
}

test('VQF query-index codec validates options/limits objects, ignores inherited limits, rejects -0 bounds, and uses intrinsic Uint8Array slots', () => {
  const logical = makeLogicalIndexPayload();
  const encoded = encodeVqfQueryIndexPayload(logical);

  // Cross-realm Uint8Array round-trips cleanly.
  const crossLogical = vm.runInNewContext(
    `new Uint8Array([${Array.from(logical).join(',')}])`
  );
  const crossEncoded = encodeVqfQueryIndexPayload(crossLogical);
  const crossPhysical = vm.runInNewContext(
    `new Uint8Array([${Array.from(crossEncoded.bytes).join(',')}])`
  );
  const crossDecoded = decodeVqfQueryIndexPayload(crossPhysical);
  assert.deepEqual(crossDecoded.logicalPayload, logical);

  // Forged Uint8Array prototype and detached ArrayBuffer fail closed.
  const forged = Object.create(Uint8Array.prototype);
  assert.throws(
    () => encodeVqfQueryIndexPayload(forged),
    /Expected VQF logical/i
  );
  assert.throws(
    () => decodeVqfQueryIndexPayload(forged),
    /Expected VQF query-index body/i
  );

  const ab = new ArrayBuffer(8);
  const detached = new Uint8Array(ab);
  structuredClone(ab, { transfer: [ab] });
  assert.throws(
    () => encodeVqfQueryIndexPayload(detached),
    /Expected VQF logical/i
  );
  assert.throws(
    () => decodeVqfQueryIndexPayload(detached),
    /Expected VQF query-index body/i
  );

  // Non-plain options and limits objects throw TypeError.
  for (const bad of [null, 'fast', 42, []]) {
    assert.throws(() => encodeVqfQueryIndexPayload(logical, bad), TypeError);
    assert.throws(
      () => decodeVqfQueryIndexPayload(encoded.bytes, bad),
      TypeError
    );
    assert.throws(
      () => encodeVqfQueryIndexPayload(logical, { limits: bad }),
      TypeError
    );
    assert.throws(
      () => decodeVqfQueryIndexPayload(encoded.bytes, { limits: bad }),
      TypeError
    );
  }

  // Prototype-inherited options/limits are ignored rather than altering bounds.
  const inheritedOpts = Object.create({ limits: { maxObjects: 0 } });
  assert.throws(
    () => encodeVqfQueryIndexPayload(logical, inheritedOpts),
    TypeError
  );
  const plainWithInheritedLimit = { limits: Object.create({ maxObjects: 0 }) };
  assert.throws(
    () => encodeVqfQueryIndexPayload(logical, plainWithInheritedLimit),
    TypeError
  );

  // Negative zero (-0) limits must fail closed with RangeError.
  for (const key of [
    'maxLogicalBytes',
    'maxPhysicalBytes',
    'maxObjects',
    'maxPostings',
    'maxKeys',
    'maxDigests',
    'maxStrings',
    'maxEntries',
    'maxBytes',
  ]) {
    assert.throws(
      () => encodeVqfQueryIndexPayload(logical, { limits: { [key]: -0 } }),
      RangeError
    );
    assert.throws(
      () =>
        decodeVqfQueryIndexPayload(encoded.bytes, { limits: { [key]: -0 } }),
      RangeError
    );
  }
});
