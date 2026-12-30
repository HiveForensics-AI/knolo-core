import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  createLegacyLexicalPostingsReader,
  encodeLegacyLexicalPostings,
  toOffsetLexicalPostings,
} from '../dist/compression/vqf1/lexical_postings.js';

test('encodeLegacyLexicalPostings rejects coerced non-number blockIds, negative zero, sparse/huge-sparse/mutating arrays, and revoked Proxies', () => {
  for (const badBlockId of [null, false, true, -0, '0']) {
    assert.throws(
      () =>
        encodeLegacyLexicalPostings([
          { termId: 1, documents: [{ blockId: badBlockId, positions: [0] }] },
        ]),
      RangeError
    );
  }

  assert.throws(
    () =>
      encodeLegacyLexicalPostings([
        { termId: -0, documents: [{ blockId: 0, positions: [0] }] },
      ]),
    RangeError
  );

  assert.throws(
    () =>
      encodeLegacyLexicalPostings([
        { termId: 1, documents: [{ blockId: 0, positions: [-0] }] },
      ]),
    RangeError
  );

  // eslint-disable-next-line no-sparse-arrays
  const sparseStreams = [, { termId: 1, documents: [] }];
  assert.throws(() => encodeLegacyLexicalPostings(sparseStreams), TypeError);

  const hugeSparse = [];
  hugeSparse[10_000_000] = { termId: 1, documents: [] };
  assert.throws(() => encodeLegacyLexicalPostings(hugeSparse), TypeError);

  // eslint-disable-next-line no-sparse-arrays
  const sparseDocs = [, { blockId: 0, positions: [0] }];
  assert.throws(
    () => encodeLegacyLexicalPostings([{ termId: 1, documents: sparseDocs }]),
    TypeError
  );

  // eslint-disable-next-line no-sparse-arrays
  const sparsePositions = [0, , 2];
  assert.throws(
    () =>
      encodeLegacyLexicalPostings([
        {
          termId: 1,
          documents: [{ blockId: 0, positions: sparsePositions }],
        },
      ]),
    TypeError
  );

  const { proxy: revokedStreams, revoke } = Proxy.revocable([], {});
  revoke();
  assert.throws(() => encodeLegacyLexicalPostings(revokedStreams), TypeError);

  // 0 -> -0 length mutation check.
  let lenReads = 0;
  const mutLen = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenReads += 1;
        return lenReads === 1 ? 0 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(() => encodeLegacyLexicalPostings(mutLen), TypeError);
});

test('V4 lexical postings helpers validate plain options, reject exotics/inherited protos/throwing getters, and validate intrinsic Uint32Array slots', () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const encoded = encodeLegacyLexicalPostings([
      { termId: 7, documents: [{ blockId: 0, positions: [2, 5] }] },
    ]);
    const reader = createLegacyLexicalPostingsReader(encoded);

    assert.throws(() => encodeLegacyLexicalPostings([], null), TypeError);
    assert.throws(
      () => encodeLegacyLexicalPostings([], { offsetBlockIds: 'false' }),
      TypeError
    );
    assert.throws(
      () => createLegacyLexicalPostingsReader(encoded, null),
      TypeError
    );
    assert.throws(
      () => createLegacyLexicalPostingsReader(encoded, { offsetBlockIds: 0 }),
      TypeError
    );
    assert.throws(() => reader.read(7, null), TypeError);
    assert.throws(() => reader.read(7, { positions: 'false' }), TypeError);
    assert.equal(reader.stats().postingListsRead, 0);

    const rejected = Promise.reject(new Error('silent'));
    rejected.catch(() => {});
    const strippedErr = Object.setPrototypeOf(new Error('x'), null);
    const tagSpoofedErr = Object.defineProperty(
      Object.setPrototypeOf(new Error('x'), null),
      Symbol.toStringTag,
      { value: 'Object', configurable: true }
    );
    const argsObj = (function () {
      return arguments;
    })();
    const { proxy: revokedOpts, revoke: revokeOpts } = Proxy.revocable({}, {});
    revokeOpts();
    const stickyRe = /abc/g;
    stickyRe.lastIndex = 2;

    const badOptions = [
      Object.create({ offsetBlockIds: false }),
      Object.create(
        Object.assign(Object.create(null), { offsetBlockIds: false })
      ),
      strippedErr,
      tagSpoofedErr,
      argsObj,
      revokedOpts,
      Object.setPrototypeOf(new WeakRef({}), null),
      Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
      Object.setPrototypeOf(rejected, null),
      Object.setPrototypeOf(new URL('https://example.com'), null),
      Object.setPrototypeOf(stickyRe, null),
      Object.setPrototypeOf(new Map().entries(), null),
      Object.setPrototypeOf(new Set().values(), null),
      Object.setPrototypeOf((function* () {})(), null),
      Object.setPrototypeOf([][Symbol.iterator](), null),
      Object.setPrototypeOf(''[Symbol.iterator](), null),
      Object.setPrototypeOf('a'.matchAll(/a/g), null),
      Object.setPrototypeOf(new DOMException('x'), null),
      Object.setPrototypeOf(new EventTarget(), null),
      Object.setPrototypeOf(new Headers(), null),
      Object.setPrototypeOf(new FormData(), null),
      Object.setPrototypeOf(new Response(), null),
      Object.setPrototypeOf(new Request('https://example.invalid'), null),
      Object.setPrototypeOf(new WritableStream(), null),
      Object.setPrototypeOf(new TransformStream(), null),
      Object.setPrototypeOf(new Intl.PluralRules(), null),
      Object.setPrototypeOf(new Intl.RelativeTimeFormat(), null),
      Object.setPrototypeOf(new Intl.ListFormat(), null),
      Object.setPrototypeOf(new Intl.Segmenter(), null),
      Object.setPrototypeOf(
        new Intl.DisplayNames(['en'], { type: 'language' }),
        null
      ),
      Object.setPrototypeOf(new Intl.Locale('en'), null),
      ...(typeof process?.getBuiltinModule === 'function'
        ? [Object.setPrototypeOf((async function* () {})(), null)]
        : []),
    ];
    for (const bad of badOptions) {
      assert.throws(() => encodeLegacyLexicalPostings([], bad), TypeError);
      assert.throws(
        () => createLegacyLexicalPostingsReader(encoded, bad),
        TypeError
      );
      assert.throws(() => toOffsetLexicalPostings(encoded, bad), TypeError);
      assert.throws(() => reader.read(7, bad), TypeError);
    }
    assert.equal(stickyRe.lastIndex, 2);

    assert.throws(
      () =>
        encodeLegacyLexicalPostings([], {
          get offsetBlockIds() {
            throw new Error('boom');
          },
        }),
      TypeError
    );

    // Null-prototype plain options remain accepted.
    const nullOpts = Object.create(null);
    const withNull = encodeLegacyLexicalPostings(
      [{ termId: 7, documents: [{ blockId: 0, positions: [2] }] }],
      nullOpts
    );
    const r = createLegacyLexicalPostingsReader(withNull, nullOpts);
    assert.deepEqual(
      [...r.read(7, nullOpts)],
      [{ blockId: 0, positions: [2], termFrequency: 1 }]
    );

    // Intrinsic Uint32Array validation: cross-realm & SharedArrayBuffer accepted; detached, shrunk OOB RAB, and revoked Proxy rejected.
    const crossPostings = vm.runInNewContext(
      `new Uint32Array([${Array.from(encoded).join(',')}])`
    );
    assert.equal(
      createLegacyLexicalPostingsReader(crossPostings).hasTerm(7),
      true
    );
    assert.equal(toOffsetLexicalPostings(crossPostings), crossPostings);

    const sab = new SharedArrayBuffer(encoded.byteLength);
    const sabView = new Uint32Array(sab);
    sabView.set(encoded);
    assert.equal(createLegacyLexicalPostingsReader(sabView).hasTerm(7), true);

    const ab = encoded.buffer.slice(0);
    const detached = new Uint32Array(ab);
    structuredClone(ab, { transfer: [ab] });
    assert.throws(() => createLegacyLexicalPostingsReader(detached), TypeError);
    assert.throws(() => toOffsetLexicalPostings(detached), TypeError);

    const rab = new ArrayBuffer(64, { maxByteLength: 128 });
    const oob = new Uint32Array(rab, 32, 4);
    rab.resize(8);
    assert.throws(() => createLegacyLexicalPostingsReader(oob), TypeError);
    assert.throws(() => toOffsetLexicalPostings(oob), TypeError);

    const { proxy: revokedArr, revoke: revokeArr } = Proxy.revocable(
      encoded.slice(),
      {}
    );
    revokeArr();
    assert.throws(() => createLegacyLexicalPostingsReader(revokedArr), Error);

    // Pre-3.2.4 legacy conversion preserved on origin/staging.
    const rawPre324 = new Uint32Array([7, 1, 0, 0, 0]);
    const converted = toOffsetLexicalPostings(rawPre324);
    assert.deepEqual(Array.from(converted), [7, 1, 1, 0, 0]);

    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
