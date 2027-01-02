import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { encodeLegacyLexicalPostings } from '../dist/compression/vqf1/lexical_postings.js';
import {
  attachVqfLexicalIndex,
  createVqfLexicalPostingsReader,
  decodeVqfLexicalIndex,
  encodeVqfLexicalIndex,
  encodeVqfLexicalIndexFromLegacy,
  lookupVqfLexicalTerm,
} from '../dist/compression/vqf1/postings.js';

function sampleStreams() {
  return [
    {
      termId: 1,
      term: 'alpha',
      documents: [
        { blockId: 0, positions: [0, 3] },
        { blockId: 2, positions: [1] },
      ],
    },
    {
      termId: 2,
      term: 'beta',
      documents: [{ blockId: 1, positions: [4] }],
    },
  ];
}

function buildStrippedExotics(validFields) {
  const factories = [
    () => new Error('err'),
    () => new Date(),
    () => /re/,
    () => new Map(),
    () => new Set(),
    () => new WeakMap(),
    () => new WeakSet(),
    () => new WeakRef({}),
    () => new FinalizationRegistry(() => {}),
    () => {
      const p = Promise.reject(new Error('rejected'));
      p.catch(() => {});
      return p;
    },
    () => new ArrayBuffer(4),
    () => new URL('https://example.com'),
    () => new URLSearchParams('a=1'),
    () => new AbortController(),
    () => new AbortController().signal,
    () => new Blob(['x']),
    () => new TextEncoder(),
    () => new TextDecoder(),
    () => new DOMException('x'),
    () => new EventTarget(),
    () => new Event('x'),
    () => new ReadableStream(),
    () => new WritableStream(),
    () => new TransformStream(),
    () => new Headers(),
    () => new FormData(),
    () => new Response('x'),
    () => new Request('https://example.com'),
    () => new Intl.DateTimeFormat('en'),
    () => new Intl.NumberFormat('en'),
    () => new Intl.Collator('en'),
    () => new Intl.PluralRules('en'),
    () => new Intl.RelativeTimeFormat('en'),
    () => new Intl.ListFormat('en'),
    () => new Intl.Segmenter('en'),
    () => new Intl.DisplayNames('en', { type: 'region' }),
    () => new Intl.Locale('en'),
    () => [][Symbol.iterator](),
    () => ''[Symbol.iterator](),
    () => 'a'.matchAll(/a/g),
    () => new Map().values(),
    () => new Set().values(),
  ];
  const out = [];
  for (const make of factories) {
    out.push(Object.assign(Object.setPrototypeOf(make(), null), validFields));
    out.push(
      Object.assign(
        Object.setPrototypeOf(make(), Object.prototype),
        validFields
      )
    );
  }
  return out;
}

test('createVqfLexicalPostingsReader isolates query stats, defends termIds(), enforces limits on cache hits, and detects caller buffer mutation', () => {
  const encoded = encodeVqfLexicalIndex(sampleStreams());
  const bytes = Uint8Array.from(encoded.bytes);

  const reader1 = createVqfLexicalPostingsReader(bytes);
  const reader2 = createVqfLexicalPostingsReader(bytes);
  assert.notEqual(reader1, reader2);

  // Isolated query stats and seenMicroblocks per reader
  const hits1 = [...reader1.read(1)];
  assert.equal(hits1.length, 2);
  assert.equal(reader1.stats().postingListsRead, 1);
  assert.equal(reader2.stats().postingListsRead, 0);
  reader2.resetQueryStats();
  assert.equal(reader1.stats().postingListsRead, 1);

  // termIds() returns a defensive copy so caller mutation cannot corrupt internal order
  const ids = [...reader1.termIds()];
  assert.deepEqual(ids, [1, 2]);
  const maybeArr = reader1.termIds();
  if (Array.isArray(maybeArr)) {
    maybeArr.push(999);
    maybeArr.length = 0;
  }
  assert.deepEqual([...reader1.termIds()], [1, 2]);
  assert.deepEqual([...reader2.termIds()], [1, 2]);

  // Stricter or invalid limits MUST be enforced even when bytes are cached
  assert.throws(
    () => createVqfLexicalPostingsReader(bytes, { limits: { maxTerms: 1 } }),
    RangeError
  );
  assert.throws(
    () =>
      createVqfLexicalPostingsReader(bytes, { limits: { maxDocuments: 1 } }),
    RangeError
  );
  assert.throws(
    () =>
      createVqfLexicalPostingsReader(bytes, { limits: { maxPositions: 2 } }),
    RangeError
  );
  assert.throws(
    () => createVqfLexicalPostingsReader(bytes, { limits: { maxBytes: 4 } }),
    RangeError
  );
  assert.throws(
    () => createVqfLexicalPostingsReader(bytes, { limits: { maxTerms: -1 } }),
    RangeError
  );

  // Mutating caller buffer invalidates cache and fails closed on corrupted bytes
  bytes[bytes.length - 1] ^= 0xff;
  assert.throws(() => createVqfLexicalPostingsReader(bytes));
  // Already-constructed reader1 stays isolated via its own immutable snapshot
  assert.equal([...reader1.read(2)].length, 1);
});

test('encodeVqfLexicalIndexFromLegacy rejects duplicate termIds instead of silently dropping lexicon terms', () => {
  const legacyPostings = encodeLegacyLexicalPostings([
    { termId: 1, documents: [{ blockId: 0, positions: [0] }] },
  ]);
  assert.throws(
    () =>
      encodeVqfLexicalIndexFromLegacy(
        new Map([
          ['alpha', 1],
          ['beta', 1],
        ]),
        legacyPostings
      ),
    /Duplicate VQF posting term id/
  );
  assert.throws(
    () =>
      encodeVqfLexicalIndexFromLegacy(
        [
          ['alpha', 1],
          ['alpha', 2],
        ],
        legacyPostings
      ),
    /Duplicate VQF lexicon term/
  );

  const hugeSparseLexicon = new Array(10_000_000);
  hugeSparseLexicon[9_999_999] = ['alpha', 1];
  assert.throws(() =>
    encodeVqfLexicalIndexFromLegacy(hugeSparseLexicon, legacyPostings)
  );

  const crossRealmMap = vm.runInNewContext("new Map([['alpha', 1]])");
  const crossRealmPostings = vm.runInNewContext(
    `new Uint32Array([${Array.from(legacyPostings).join(',')}])`
  );
  const encoded = encodeVqfLexicalIndexFromLegacy(
    crossRealmMap,
    crossRealmPostings
  );
  assert.equal(encoded.streams.length, 1);
  assert.equal(encoded.streams[0].term, 'alpha');
});

test('VQF postings codecs handle cross-realm/SAB/RAB views and reject spoofed, detached, and shrunk OOB resizable buffers', () => {
  const encoded = encodeVqfLexicalIndex(sampleStreams());
  const rawList = Array.from(encoded.bytes).join(',');
  const crossRealmBytes = vm.runInNewContext(`new Uint8Array([${rawList}])`);
  const decoded = decodeVqfLexicalIndex(crossRealmBytes);
  assert.equal(decoded.streams.length, 2);
  assert.equal(lookupVqfLexicalTerm(crossRealmBytes, 'alpha')?.termId, 1);

  const sab = new SharedArrayBuffer(encoded.bytes.byteLength);
  const sabView = new Uint8Array(sab);
  sabView.set(encoded.bytes);
  assert.equal(decodeVqfLexicalIndex(sabView).streams.length, 2);

  const rab = new ArrayBuffer(encoded.bytes.byteLength + 8, {
    maxByteLength: encoded.bytes.byteLength + 32,
  });
  const oobView = new Uint8Array(rab, 4, encoded.bytes.byteLength);
  oobView.set(encoded.bytes);
  assert.equal(decodeVqfLexicalIndex(oobView).streams.length, 2);
  rab.resize(2);
  assert.throws(() => decodeVqfLexicalIndex(oobView));
  assert.throws(() => createVqfLexicalPostingsReader(oobView));

  const detached = Uint8Array.from(encoded.bytes);
  const mc = new MessageChannel();
  mc.port1.postMessage(detached.buffer, [detached.buffer]);
  mc.port1.close();
  mc.port2.close();
  assert.throws(() => decodeVqfLexicalIndex(detached));
  assert.throws(() => createVqfLexicalPostingsReader(detached));

  const spoofed = Object.setPrototypeOf(
    { length: encoded.bytes.length, byteLength: encoded.bytes.length },
    Uint8Array.prototype
  );
  assert.throws(() => decodeVqfLexicalIndex(spoofed));
  assert.throws(() => createVqfLexicalPostingsReader(spoofed));
});

test('VQF postings codecs reject sparse arrays, -0 values, revoked proxies, inherited keys, and all 84 stripped exotic built-ins', () => {
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();

  const sparseStreams = new Array(2);
  sparseStreams[1] = sampleStreams()[0];
  assert.throws(() => encodeVqfLexicalIndex(sparseStreams));

  const hugeSparsePositions = new Array(10_000_000);
  hugeSparsePositions[9_999_999] = 1;
  assert.throws(() =>
    encodeVqfLexicalIndex([
      {
        termId: 1,
        term: 'a',
        documents: [{ blockId: 0, positions: hugeSparsePositions }],
      },
    ])
  );

  // Reject -0 in blockId, positions, and limits
  assert.throws(
    () =>
      encodeVqfLexicalIndex([
        { termId: 1, term: 'a', documents: [{ blockId: -0, positions: [0] }] },
      ]),
    RangeError
  );
  assert.throws(
    () =>
      encodeVqfLexicalIndex([
        { termId: 1, term: 'a', documents: [{ blockId: 0, positions: [-0] }] },
      ]),
    RangeError
  );
  assert.throws(
    () => encodeVqfLexicalIndex(sampleStreams(), { limits: { maxTerms: -0 } }),
    RangeError
  );
  assert.throws(
    () => encodeVqfLexicalIndex(sampleStreams(), { pageSize: -0 }),
    RangeError
  );

  // Reject revoked proxies and inherited prototype properties (no global Object.prototype mutation)
  assert.throws(() => encodeVqfLexicalIndex(revoked));
  assert.throws(() => encodeVqfLexicalIndex(sampleStreams(), revoked));
  assert.throws(() =>
    encodeVqfLexicalIndex(sampleStreams(), Object.create({ pageSize: 16 }))
  );
  assert.throws(() =>
    encodeVqfLexicalIndex([Object.create(sampleStreams()[0])])
  );
  assert.throws(() => attachVqfLexicalIndex(revoked));

  // All 84 stripped exotic built-ins rejected as options, limits, and reader.read options
  const encoded = encodeVqfLexicalIndex(sampleStreams());
  const reader = createVqfLexicalPostingsReader(encoded.bytes);
  const exotics = buildStrippedExotics({ pageSize: 16, positions: false });
  assert.equal(exotics.length, 84);
  for (const exotic of exotics) {
    assert.throws(() => encodeVqfLexicalIndex(sampleStreams(), exotic));
    assert.throws(() => decodeVqfLexicalIndex(encoded.bytes, exotic));
    assert.throws(() => createVqfLexicalPostingsReader(encoded.bytes, exotic));
    assert.throws(() => reader.read(1, exotic));
  }
  assert.throws(() => reader.read(1, { positions: 'false' }));
});

test('VQF postings codecs suppress unhandled rejected Promises and reject post-last-element length mutations', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const encoded = encodeVqfLexicalIndex(sampleStreams());
    const reader = createVqfLexicalPostingsReader(encoded.bytes);
    assert.throws(() =>
      encodeVqfLexicalIndex(sampleStreams(), Promise.reject(new Error('raw')))
    );
    assert.throws(() =>
      encodeVqfLexicalIndex(
        sampleStreams(),
        Object.setPrototypeOf(Promise.reject(new Error('null-opt')), null)
      )
    );
    assert.throws(() =>
      createVqfLexicalPostingsReader(encoded.bytes, {
        limits: Object.setPrototypeOf(
          Promise.reject(new Error('null-lim')),
          null
        ),
      })
    );
    assert.throws(() =>
      reader.read(
        1,
        Object.setPrototypeOf(
          Promise.reject(new Error('obj-read')),
          Object.prototype
        )
      )
    );
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }

  const mutatingStreams = new Proxy([sampleStreams()[0]], {
    get(target, prop, receiver) {
      const val = Reflect.get(target, prop, receiver);
      if (prop === '0') {
        target.push(sampleStreams()[1]);
      }
      return val;
    },
  });
  assert.throws(() => encodeVqfLexicalIndex(mutatingStreams));

  const mutatingPositions = new Proxy([0], {
    get(target, prop, receiver) {
      const val = Reflect.get(target, prop, receiver);
      if (prop === '0') {
        target.push(1);
      }
      return val;
    },
  });
  assert.throws(() =>
    encodeVqfLexicalIndex([
      {
        termId: 1,
        term: 'alpha',
        documents: [{ blockId: 0, positions: mutatingPositions }],
      },
    ])
  );
});
