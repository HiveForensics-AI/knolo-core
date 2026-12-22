import assert from 'node:assert/strict';
import test from 'node:test';
import { canonicalCbor, digestDomain } from '../dist/index.js';
import { decodeCanonicalCbor } from '../dist/cbor.js';
import {
  decodeVqfQueryIndexPayload,
  encodeVqfQueryIndexPayload,
} from '../dist/compression/vqf1/query_index_codec.js';

const OBJECT_ID = `sha256-${'11'.repeat(32)}`;
const STATE_ROOT = `sha256-${'22'.repeat(32)}`;

function mapWith(entries) {
  const map = Object.create(null);
  for (const [key, value] of entries) map[key] = value;
  return map;
}

function indexBody({ kindPostings, fieldPostings }) {
  return {
    fieldPostings,
    kindPostings,
    objectIds: [OBJECT_ID],
    stateRoot: STATE_ROOT,
    version: 1,
  };
}

function logicalIndex(body) {
  const indexRoot = digestDomain('query-index', canonicalCbor(body));
  return canonicalCbor({ ...body, indexRoot });
}

test('a "__proto__" kind posting survives the query-index codec', () => {
  const logical = logicalIndex(
    indexBody({
      kindPostings: mapWith([['__proto__', [OBJECT_ID]]]),
      fieldPostings: mapWith([]),
    })
  );
  const encoded = encodeVqfQueryIndexPayload(logical);
  assert.equal(encoded.statistics.kindKeyCount, 1);
  const decoded = decodeVqfQueryIndexPayload(encoded.bytes);
  const parsed = decodeCanonicalCbor(decoded.logicalPayload);
  assert.deepEqual(Object.getOwnPropertyNames(parsed.kindPostings), [
    '__proto__',
  ]);
  assert.deepEqual(parsed.kindPostings['__proto__'], [OBJECT_ID]);
  assert.deepEqual(decoded.logicalPayload, logical);
});

test('a "__proto__" field posting survives the query-index codec', () => {
  const logical = logicalIndex(
    indexBody({
      kindPostings: mapWith([]),
      fieldPostings: mapWith([['__proto__', [OBJECT_ID]]]),
    })
  );
  const encoded = encodeVqfQueryIndexPayload(logical);
  assert.equal(encoded.statistics.fieldKeyCount, 1);
  const decoded = decodeVqfQueryIndexPayload(encoded.bytes);
  const parsed = decodeCanonicalCbor(decoded.logicalPayload);
  assert.deepEqual(Object.getOwnPropertyNames(parsed.fieldPostings), [
    '__proto__',
  ]);
  assert.deepEqual(decoded.logicalPayload, logical);
});

test('a posting key the index root does not cover is rejected, not dropped', () => {
  const withKey = indexBody({
    kindPostings: mapWith([['__proto__', [OBJECT_ID]]]),
    fieldPostings: mapWith([]),
  });
  const withoutKey = indexBody({
    kindPostings: mapWith([]),
    fieldPostings: mapWith([]),
  });
  const indexRoot = digestDomain(
    'query-index',
    canonicalCbor(withoutKey)
  );
  const logical = canonicalCbor({ ...withKey, indexRoot });
  assert.throws(
    () => encodeVqfQueryIndexPayload(logical),
    /query-index root mismatch/u
  );
});
