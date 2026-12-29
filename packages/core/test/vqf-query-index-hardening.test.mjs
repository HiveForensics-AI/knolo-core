import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canonicalCbor,
  createKnowledgeImageV5,
  createKnowledgeQueryIndexV5,
  decodeCanonicalCbor,
  digestDomain,
  serializeKnowledgeQueryIndexV1,
} from '../dist/index.js';
import { VqfByteWriter } from '../dist/compression/vqf1/byte_writer.js';
import { VqfDigestTable } from '../dist/compression/vqf1/digest_table.js';
import { VqfStringTable } from '../dist/compression/vqf1/string_table.js';
import {
  decodeVqfQueryIndexPayload,
  encodeVqfQueryIndexPayload,
} from '../dist/compression/vqf1/query_index_codec.js';

function makeObjectId(label) {
  return digestDomain(
    'object',
    canonicalCbor({
      kind: 'source',
      bytes: new TextEncoder().encode(label),
      meta: {},
    })
  );
}

function makeSignedIndexPayload({
  stateRoot = digestDomain('state', new Uint8Array([1, 2, 3])),
  objectIds,
  kindPostings,
  fieldPostings,
  extraTopLevel = {},
}) {
  const body = {
    fieldPostings,
    kindPostings,
    objectIds,
    stateRoot,
    version: 1,
  };
  const indexRoot = digestDomain('query-index', canonicalCbor(body));
  const full = Object.create(null);
  for (const [k, v] of Object.entries({ ...body, indexRoot })) {
    Object.defineProperty(full, k, {
      value: v,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  for (const [k, v] of Object.entries(extraTopLevel)) {
    Object.defineProperty(full, k, {
      value: v,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return canonicalCbor(full);
}

function sampleLogicalAndEncoded() {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'source',
        bytes: new TextEncoder().encode('Alpha document'),
        meta: { owner: 'Team A', rank: 1 },
      },
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Beta chunk'),
        meta: { owner: 'Team B', rank: 2 },
      },
    ],
  });
  const index = createKnowledgeQueryIndexV5(image);
  const logical = serializeKnowledgeQueryIndexV1(index);
  const encoded = encodeVqfQueryIndexPayload(logical);
  return { index, logical, encoded };
}

test('encodeVqfQueryIndexPayload rejects unknown top-level fields instead of silently dropping them', () => {
  const id = makeObjectId('extra-key-doc');
  const withExtra = makeSignedIndexPayload({
    objectIds: [id],
    kindPostings: { source: [id] },
    fieldPostings: {},
    extraTopLevel: { smuggled: 'metadata' },
  });
  assert.throws(
    () => encodeVqfQueryIndexPayload(withExtra),
    /Invalid VQF query-index fields/
  );

  const protoExtra = Object.create(null);
  protoExtra['__proto__'] = 'polluted';
  const withProtoTopLevel = makeSignedIndexPayload({
    objectIds: [id],
    kindPostings: { source: [id] },
    fieldPostings: {},
    extraTopLevel: protoExtra,
  });
  assert.throws(
    () => encodeVqfQueryIndexPayload(withProtoTopLevel),
    /Invalid VQF query-index fields/
  );
});

test('posting maps preserve __proto__, constructor, and toString keys losslessly without prototype mutation', () => {
  const id = makeObjectId('proto-posting-doc');
  const kindPostings = Object.create(null);
  kindPostings['__proto__'] = [id];
  kindPostings.constructor = [id];
  kindPostings.toString = [id];

  const fieldPostings = Object.create(null);
  fieldPostings['__proto__'] = [id];
  fieldPostings.hasOwnProperty = [id];

  const logical = makeSignedIndexPayload({
    objectIds: [id],
    kindPostings,
    fieldPostings,
  });

  const encoded = encodeVqfQueryIndexPayload(logical);
  const decoded = decodeVqfQueryIndexPayload(encoded.bytes);
  assert.deepEqual(decoded.logicalPayload, logical);

  const roundTripped = decodeCanonicalCbor(decoded.logicalPayload);
  assert.equal(
    Object.prototype.hasOwnProperty.call(
      roundTripped.kindPostings,
      '__proto__'
    ),
    true
  );
  assert.deepEqual(roundTripped.kindPostings['__proto__'], [id]);
  assert.deepEqual(roundTripped.kindPostings.constructor, [id]);
  assert.deepEqual(roundTripped.kindPostings.toString, [id]);
  assert.equal(
    Object.prototype.hasOwnProperty.call(
      roundTripped.fieldPostings,
      '__proto__'
    ),
    true
  );
  assert.deepEqual(roundTripped.fieldPostings['__proto__'], [id]);
  assert.deepEqual(roundTripped.fieldPostings.hasOwnProperty, [id]);
});

test('decodeVqfQueryIndexPayload enforces maxLogicalBytes before hashing or verifying indexRoot', () => {
  const { logical, encoded } = sampleLogicalAndEncoded();

  // Exact logical byte boundary succeeds, 1 byte less fails with RangeError.
  const exact = decodeVqfQueryIndexPayload(encoded.bytes, {
    limits: { maxLogicalBytes: logical.length },
  });
  assert.deepEqual(exact.logicalPayload, logical);
  assert.throws(
    () =>
      decodeVqfQueryIndexPayload(encoded.bytes, {
        limits: { maxLogicalBytes: logical.length - 1 },
      }),
    RangeError
  );

  // Even when indexRoot is corrupted (swapping trailing stateRoot/indexRoot ordinals),
  // an over-budget payload must fail with RangeError BEFORE canonicalCbor/digestDomain runs.
  const tamperedRoot = encoded.bytes.slice();
  const last = tamperedRoot.length - 1;
  [tamperedRoot[last - 1], tamperedRoot[last]] = [
    tamperedRoot[last],
    tamperedRoot[last - 1],
  ];
  assert.throws(
    () => decodeVqfQueryIndexPayload(tamperedRoot),
    /VQF query-index root mismatch/
  );
  assert.throws(
    () =>
      decodeVqfQueryIndexPayload(tamperedRoot, {
        limits: { maxLogicalBytes: logical.length - 1 },
      }),
    RangeError
  );

  // Tiny budget smaller than the fixed top-level CBOR envelope fails immediately.
  assert.throws(
    () =>
      decodeVqfQueryIndexPayload(tamperedRoot, {
        limits: { maxLogicalBytes: 100 },
      }),
    RangeError
  );
});

test('decodeVqfQueryIndexPayload rejects truncated posting keyCount headers immediately', () => {
  const id = makeObjectId('truncated-postings');
  const digestTable = VqfDigestTable.build([id]);
  const stringTable = VqfStringTable.build(['source']);
  const writer = new VqfByteWriter();
  writer.writeByte(1); // version
  writer.writeByte(0); // flags
  const dt = digestTable.encode();
  writer.writeUVarint(dt.length);
  writer.writeBytes(dt);
  const st = stringTable.encode();
  writer.writeUVarint(st.length);
  writer.writeBytes(st);
  writer.writeUVarint(0); // objectCount = 0
  writer.writeUVarint(100); // kindPostings keyCount > remaining bytes
  const bytes = writer.finish();
  assert.throws(
    () => decodeVqfQueryIndexPayload(bytes),
    /Truncated VQF query-index postings/
  );
});

test('encode/decode reject malformed options, inherited limits, and negative zero limits', () => {
  const { logical, encoded } = sampleLogicalAndEncoded();

  for (const badOptions of [null, 42, 'strict', [], new Uint8Array(1)]) {
    assert.throws(
      () => encodeVqfQueryIndexPayload(logical, badOptions),
      TypeError
    );
    assert.throws(
      () => decodeVqfQueryIndexPayload(encoded.bytes, badOptions),
      TypeError
    );
  }

  for (const badLimits of [null, 42, 'strict', [], new Uint8Array(1)]) {
    assert.throws(
      () => encodeVqfQueryIndexPayload(logical, { limits: badLimits }),
      TypeError
    );
    assert.throws(
      () => decodeVqfQueryIndexPayload(encoded.bytes, { limits: badLimits }),
      TypeError
    );
  }

  // Inherited options.limits or inherited properties on limits must be ignored.
  const inheritedOptions = Object.create({ limits: { maxObjects: 0 } });
  assert.deepEqual(
    encodeVqfQueryIndexPayload(logical, inheritedOptions).bytes,
    encoded.bytes
  );
  assert.deepEqual(
    decodeVqfQueryIndexPayload(encoded.bytes, inheritedOptions).logicalPayload,
    logical
  );

  const inheritedLimits = Object.create({
    maxEntries: 0,
    maxBytes: 0,
    maxLogicalBytes: 0,
    maxPhysicalBytes: 0,
    maxObjects: 0,
    maxPostings: 0,
    maxKeys: 0,
    maxDigests: 0,
    maxStrings: 0,
  });
  assert.deepEqual(
    encodeVqfQueryIndexPayload(logical, { limits: inheritedLimits }).bytes,
    encoded.bytes
  );
  assert.deepEqual(
    decodeVqfQueryIndexPayload(encoded.bytes, { limits: inheritedLimits })
      .logicalPayload,
    logical
  );

  // Negative zero is rejected for every numeric limit.
  for (const key of [
    'maxEntries',
    'maxBytes',
    'maxLogicalBytes',
    'maxPhysicalBytes',
    'maxObjects',
    'maxPostings',
    'maxKeys',
    'maxDigests',
    'maxStrings',
  ]) {
    assert.throws(
      () => encodeVqfQueryIndexPayload(logical, { limits: { [key]: -0 } }),
      RangeError,
      `encode should reject -0 for ${key}`
    );
    assert.throws(
      () =>
        decodeVqfQueryIndexPayload(encoded.bytes, { limits: { [key]: -0 } }),
      RangeError,
      `decode should reject -0 for ${key}`
    );
  }
});
