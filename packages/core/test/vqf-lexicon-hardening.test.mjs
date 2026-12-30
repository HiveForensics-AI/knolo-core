import assert from 'node:assert/strict';
import test from 'node:test';
import {
  decodeFrontCodedPage,
  encodeFrontCodedPage,
  encodeLexiconPages,
  lookupLexiconTerm,
} from '../dist/compression/vqf1/lexicon.js';

test('lexicon encoders reject sparse term arrays, -0, revoked Proxies, throwing getters, and exotic options', () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const sparse = [];
    sparse.length = 2;
    sparse[0] = 'alpha';
    assert.throws(() => encodeFrontCodedPage(sparse, 128), /sparse/);
    assert.throws(() => encodeLexiconPages(sparse), /sparse/);

    const hugeSparse = [];
    hugeSparse[10_000_000] = 'alpha';
    assert.throws(() => encodeFrontCodedPage(hugeSparse, 128), /sparse/);
    assert.throws(() => encodeLexiconPages(hugeSparse), /sparse/);

    const { proxy: revokedTerms, revoke: revokeTerms } = Proxy.revocable(
      ['alpha'],
      {}
    );
    revokeTerms();
    assert.throws(() => encodeFrontCodedPage(revokedTerms, 128), /terms/);
    assert.throws(() => encodeLexiconPages(revokedTerms), /terms/);

    assert.throws(() => encodeLexiconPages(['alpha'], null), /options/);
    const inherited = Object.create({ pageSize: 0 });
    assert.throws(() => encodeLexiconPages(['alpha'], inherited), /options/);

    // Single-read TOCTOU: mutating getter on terms[0] only read once.
    let reads = 0;
    const toctouTerms = [];
    Object.defineProperty(toctouTerms, 0, {
      enumerable: true,
      get() {
        reads += 1;
        return reads === 1 ? 'alpha' : 'zeta';
      },
    });
    toctouTerms.length = 1;
    const encodedToctou = encodeLexiconPages(toctouTerms);
    assert.equal(reads, 1);
    assert.equal(encodedToctou.directory[0].firstTerm, 'alpha');

    // -0 rejected on pageSize and maxBytes
    assert.throws(
      () => encodeLexiconPages(['alpha'], { pageSize: -0 }),
      RangeError
    );
    assert.throws(
      () => encodeLexiconPages(['alpha'], { maxBytes: -0 }),
      RangeError
    );
    assert.throws(() => encodeFrontCodedPage(['alpha'], -0), RangeError);

    const rejected = Promise.reject(new Error('silent'));
    rejected.catch(() => {});
    const strippedErr = Object.assign(new Error('x'), { pageSize: 2 });
    Object.setPrototypeOf(strippedErr, null);
    const tagSpoofedErr = Object.assign(new Error('x'), { pageSize: 2 });
    Object.defineProperty(tagSpoofedErr, Symbol.toStringTag, {
      value: 'Object',
      configurable: true,
    });
    Object.setPrototypeOf(tagSpoofedErr, null);
    const argsObj = (function () {
      return arguments;
    })();
    const { proxy: revokedOpts, revoke: revokeOpts } = Proxy.revocable({}, {});
    revokeOpts();
    const stickyRe = /abc/g;
    stickyRe.lastIndex = 2;
    const exotics = [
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
    ];
    if (typeof process?.getBuiltinModule === 'function') {
      exotics.push(Object.setPrototypeOf((async function* () {})(), null));
    }
    for (const exotic of exotics) {
      assert.throws(() => encodeLexiconPages(['alpha'], exotic), /options/);
    }
    assert.equal(stickyRe.lastIndex, 2);
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('decodeFrontCodedPage validates plain options and non-detached/non-OOB Uint8Array bytes', () => {
  const bytes = encodeFrontCodedPage(['alpha', 'beta'], 128);
  assert.throws(() => decodeFrontCodedPage(bytes, null), /options/);
  assert.throws(
    () => decodeFrontCodedPage([1, 2, 3], { pageSize: 2 }),
    /bytes/
  );
  const inherited = Object.create({ pageSize: 2 });
  assert.throws(() => decodeFrontCodedPage(bytes, inherited), /options/);
  const buf = bytes.slice().buffer;
  const view = new Uint8Array(buf);
  structuredClone(buf, { transfer: [buf] });
  assert.throws(() => decodeFrontCodedPage(view, { pageSize: 2 }), /bytes/);

  // Shrunk OOB resizable ArrayBuffer view rejected
  const rab = new ArrayBuffer(32, { maxByteLength: 64 });
  const oob = new Uint8Array(rab, 16, bytes.length);
  oob.set(bytes);
  rab.resize(8);
  assert.throws(() => decodeFrontCodedPage(oob, { pageSize: 2 }), /bytes/);

  const strippedErr = Object.assign(new Error('x'), { pageSize: 2 });
  Object.setPrototypeOf(strippedErr, null);
  const tagSpoofedErr = Object.assign(new Error('x'), { pageSize: 2 });
  Object.defineProperty(tagSpoofedErr, Symbol.toStringTag, {
    value: 'Object',
    configurable: true,
  });
  Object.setPrototypeOf(tagSpoofedErr, null);
  for (const exotic of [strippedErr, tagSpoofedErr]) {
    assert.throws(() => decodeFrontCodedPage(bytes, exotic), /options/);
  }
});

test('lookupLexiconTerm enforces maxBytes, directory bounds, -0, revoked directory, and firstTerm match', () => {
  const encoded = encodeLexiconPages(['alpha', 'beta', 'delta', 'gamma'], {
    pageSize: 2,
  });
  assert.throws(
    () => lookupLexiconTerm(encoded, '000', { maxBytes: -1 }),
    RangeError
  );
  assert.throws(
    () => lookupLexiconTerm(encoded, '000', { maxBytes: -0 }),
    RangeError
  );
  assert.throws(
    () => lookupLexiconTerm(encoded, '000', { maxBytes: NaN }),
    RangeError
  );

  const badLength = {
    ...encoded,
    directory: [
      { ...encoded.directory[0], length: encoded.pages.byteLength + 1 },
    ],
  };
  assert.throws(() => lookupLexiconTerm(badLength, 'alpha'), RangeError);

  const badOffset = {
    ...encoded,
    directory: [{ ...encoded.directory[0], offset: -1 }],
  };
  assert.throws(() => lookupLexiconTerm(badOffset, 'alpha'), RangeError);

  const negZeroOffset = {
    ...encoded,
    directory: [{ ...encoded.directory[0], offset: -0 }],
  };
  assert.throws(() => lookupLexiconTerm(negZeroOffset, 'alpha'), RangeError);

  const { proxy: revokedDir, revoke: revokeDir } = Proxy.revocable([], {});
  revokeDir();
  assert.throws(
    () => lookupLexiconTerm({ ...encoded, directory: revokedDir }, 'alpha'),
    /pages/
  );

  const swapped = {
    ...encoded,
    directory: [
      {
        ...encoded.directory[0],
        offset: encoded.directory[1].offset,
        length: encoded.directory[1].length,
      },
      encoded.directory[1],
    ],
  };
  assert.throws(() => lookupLexiconTerm(swapped, 'beta'), /directory entry/);
});
