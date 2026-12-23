import assert from 'node:assert/strict';
import test from 'node:test';
import {
  decodeFrontCodedPage,
  encodeFrontCodedPage,
  encodeLexiconPages,
  lookupLexiconTerm,
} from '../dist/compression/vqf1/lexicon.js';

test('lexicon encoders reject sparse term arrays and non-plain options', () => {
  const sparse = [];
  sparse.length = 2;
  sparse[0] = 'alpha';
  assert.throws(() => encodeFrontCodedPage(sparse, 128), /sparse/);
  assert.throws(() => encodeLexiconPages(sparse), /sparse/);
  assert.throws(() => encodeLexiconPages(['alpha'], null), /options/);
  const inherited = Object.create({ pageSize: 0 });
  assert.throws(() => encodeLexiconPages(['alpha'], inherited), /options/);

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
  for (const exotic of [strippedErr, tagSpoofedErr, argsObj]) {
    assert.throws(() => encodeLexiconPages(['alpha'], exotic), /options/);
  }
});

test('decodeFrontCodedPage validates plain options and non-detached Uint8Array bytes', () => {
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

test('lookupLexiconTerm enforces maxBytes, directory bounds, and firstTerm match', () => {
  const encoded = encodeLexiconPages(['alpha', 'beta', 'delta', 'gamma'], {
    pageSize: 2,
  });
  assert.throws(
    () => lookupLexiconTerm(encoded, '000', { maxBytes: -1 }),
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
