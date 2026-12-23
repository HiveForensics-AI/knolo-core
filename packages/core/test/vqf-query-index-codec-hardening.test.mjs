import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compressKnowledgeImageV5,
  createKnowledgeImageV5,
  createKnowledgeQueryIndexV5,
  deserializeKnowledgeQueryIndexV1,
  parseKnowledgeQueryV5,
  queryIndexFromKnowledgeImageV5,
  queryKnowledgeImageV5,
  serializeCompressedKnowledgeQueryIndexV1,
  serializeKnowledgeQueryIndexV1,
  verifyKnowledgeQueryIndexV5,
  candidateObjectIdsForKnowledgeQueryIndexV1,
} from '../dist/index.js';
import {
  decodeVqfQueryIndexPayload,
  encodeVqfQueryIndexPayload,
} from '../dist/compression/vqf1/query_index_codec.js';

function defineOwn(target, key, value) {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
  return target;
}

test('VQF-1 query-index codec preserves __proto__ and prototype-named posting keys across round-trips', () => {
  const protoMeta = {};
  defineOwn(protoMeta, '__proto__', 'alpha');
  defineOwn(protoMeta, 'constructor', 'beta');
  defineOwn(protoMeta, 'toString', 7);

  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: '__proto__',
        bytes: new TextEncoder().encode('Proto kind payload'),
        meta: protoMeta,
      },
      {
        kind: 'constructor',
        bytes: new TextEncoder().encode('Constructor kind payload'),
        meta: { normal: 'ok' },
      },
    ],
  });

  const index = createKnowledgeQueryIndexV5(image);
  assert.equal(
    Object.prototype.hasOwnProperty.call(index.kindPostings, '__proto__'),
    true
  );

  const logical = serializeKnowledgeQueryIndexV1(index);
  const encoded = encodeVqfQueryIndexPayload(logical);
  const decoded = decodeVqfQueryIndexPayload(encoded.bytes);
  assert.deepEqual(decoded.logicalPayload, logical);
  assert.deepEqual(decoded.statistics, encoded.statistics);

  const compressedSidecar = serializeCompressedKnowledgeQueryIndexV1(index);
  const restored = deserializeKnowledgeQueryIndexV1(compressedSidecar);
  assert.equal(restored.indexRoot, index.indexRoot);
  assert.equal(
    Object.prototype.hasOwnProperty.call(restored.kindPostings, '__proto__'),
    true
  );
  assert.deepEqual(
    restored.kindPostings['__proto__'],
    index.kindPostings['__proto__']
  );

  const compressedImage = compressKnowledgeImageV5(image.bytes, {
    objects: false,
    events: false,
    index: true,
  });
  const embeddedIndex = queryIndexFromKnowledgeImageV5(compressedImage);
  assert.ok(embeddedIndex);
  verifyKnowledgeQueryIndexV5(image, embeddedIndex);

  const plan = parseKnowledgeQueryV5('FROM __proto__ LIMIT 5');
  assert.deepEqual(
    [...candidateObjectIdsForKnowledgeQueryIndexV1(embeddedIndex, plan)],
    [...candidateObjectIdsForKnowledgeQueryIndexV1(index, plan)]
  );
  assert.deepEqual(
    queryKnowledgeImageV5(
      compressedImage,
      'FROM __proto__ LIMIT 5',
      embeddedIndex
    ).hits,
    queryKnowledgeImageV5(image, 'FROM __proto__ LIMIT 5').hits
  );
});

test('VQF-1 query-index codec enforces intrinsic Uint8Array slots, detached checks, and pre-copy byte ceilings', () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'note',
        bytes: new TextEncoder().encode('hello'),
        meta: { tag: 'v1' },
      },
    ],
  });
  const logical = serializeKnowledgeQueryIndexV1(
    createKnowledgeQueryIndexV5(image)
  );
  const encoded = encodeVqfQueryIndexPayload(logical);

  const forgedProto = Object.create(Uint8Array.prototype);
  assert.throws(
    () => encodeVqfQueryIndexPayload(forgedProto),
    /Expected VQF logical query-index bytes/
  );
  assert.throws(
    () => decodeVqfQueryIndexPayload(forgedProto),
    /Expected VQF query-index body bytes/
  );
  assert.throws(
    () => encodeVqfQueryIndexPayload(new Int8Array(logical.buffer)),
    /Expected VQF logical query-index bytes/
  );
  assert.throws(
    () => decodeVqfQueryIndexPayload(new Uint16Array(4)),
    /Expected VQF query-index body bytes/
  );

  if (typeof ArrayBuffer.prototype.transfer === 'function') {
    const ab1 = new ArrayBuffer(16);
    const detachedView = new Uint8Array(ab1);
    ab1.transfer();
    assert.throws(
      () => encodeVqfQueryIndexPayload(detachedView),
      /Expected VQF logical query-index bytes/
    );
    assert.throws(
      () => decodeVqfQueryIndexPayload(detachedView),
      /Expected VQF query-index body bytes/
    );
  }

  class HostileUint8Array extends Uint8Array {
    get length() {
      return 1;
    }
    subarray() {
      throw new Error('subarray override must not run');
    }
  }
  const hostileLogical = new HostileUint8Array(logical.length);
  Uint8Array.prototype.set.call(hostileLogical, logical);
  const fromHostile = encodeVqfQueryIndexPayload(hostileLogical);
  assert.deepEqual(fromHostile, encoded);

  const hostilePhysical = new HostileUint8Array(encoded.bytes.length);
  Uint8Array.prototype.set.call(hostilePhysical, encoded.bytes);
  const decodedHostile = decodeVqfQueryIndexPayload(hostilePhysical);
  assert.deepEqual(decodedHostile.logicalPayload, logical);

  assert.throws(
    () =>
      encodeVqfQueryIndexPayload(logical, {
        limits: { maxLogicalBytes: logical.byteLength - 1 },
      }),
    RangeError
  );
  assert.throws(
    () =>
      decodeVqfQueryIndexPayload(encoded.bytes, {
        limits: { maxPhysicalBytes: encoded.bytes.byteLength - 1 },
      }),
    RangeError
  );
});

test('VQF-1 query-index codec rejects exotic options, inherited or -0 limits, and reads each limit once', () => {
  const image = createKnowledgeImageV5({ objects: [] });
  const logical = serializeKnowledgeQueryIndexV1(
    createKnowledgeQueryIndexV5(image)
  );
  const encoded = encodeVqfQueryIndexPayload(logical);

  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  const reparentedExotics = [
    [],
    'bad',
    123,
    Object.setPrototypeOf(new Date(), Object.prototype),
    Object.setPrototypeOf(new Map(), Object.prototype),
    Object.setPrototypeOf(new Set(), null),
    Object.setPrototypeOf(/re/, Object.prototype),
    Object.setPrototypeOf(Promise.resolve(), Object.prototype),
    Object.setPrototypeOf(new Number(1), Object.prototype),
    strippedError,
    ...(typeof WeakRef === 'function'
      ? [Object.setPrototypeOf(new WeakRef({}), Object.prototype)]
      : []),
    ...(typeof FinalizationRegistry === 'function'
      ? [
          Object.setPrototypeOf(
            new FinalizationRegistry(() => {}),
            Object.prototype
          ),
        ]
      : []),
  ];

  for (const bad of reparentedExotics) {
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
      RangeError
    );
    assert.throws(
      () =>
        decodeVqfQueryIndexPayload(encoded.bytes, { limits: { [key]: -0 } }),
      RangeError
    );
  }

  const inheritedLimits = Object.create({ maxLogicalBytes: 1, maxObjects: -1 });
  assert.throws(
    () => encodeVqfQueryIndexPayload(logical, { limits: inheritedLimits }),
    TypeError
  );
  assert.throws(
    () =>
      decodeVqfQueryIndexPayload(encoded.bytes, { limits: inheritedLimits }),
    TypeError
  );

  let reads = 0;
  const singleReadOptions = {};
  Object.defineProperty(singleReadOptions, 'limits', {
    enumerable: true,
    get() {
      reads += 1;
      if (reads > 1) throw new Error('options.limits read more than once');
      const lim = {};
      let maxObjReads = 0;
      Object.defineProperty(lim, 'maxObjects', {
        enumerable: true,
        get() {
          maxObjReads += 1;
          if (maxObjReads > 1)
            throw new Error('maxObjects read more than once');
          return 10;
        },
      });
      return lim;
    },
  });
  assert.deepEqual(
    encodeVqfQueryIndexPayload(logical, singleReadOptions),
    encoded
  );
  assert.equal(reads, 1);

  for (const target of [{}, []]) {
    const { proxy, revoke } = Proxy.revocable(target, {});
    revoke();
    assert.throws(
      () => encodeVqfQueryIndexPayload(logical, proxy),
      /VQF query-index codec options must be a plain object\./
    );
    assert.throws(
      () => decodeVqfQueryIndexPayload(encoded.bytes, proxy),
      /VQF query-index codec options must be a plain object\./
    );
    assert.throws(
      () => encodeVqfQueryIndexPayload(logical, { limits: proxy }),
      /VQF query-index codec limits must be a plain object\./
    );
    assert.throws(
      () => decodeVqfQueryIndexPayload(encoded.bytes, { limits: proxy }),
      /VQF query-index codec limits must be a plain object\./
    );
    assert.throws(
      () => encodeVqfQueryIndexPayload(proxy),
      /Expected VQF logical query-index bytes\./
    );
    assert.throws(
      () => decodeVqfQueryIndexPayload(proxy),
      /Expected VQF query-index body bytes\./
    );
  }
});
