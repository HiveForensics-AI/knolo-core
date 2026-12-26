import assert from 'node:assert/strict';
import test from 'node:test';
import { canonicalCbor, digestDomain } from '../dist/index.js';
import {
  encodeVqfEnvelope,
  VQF_QUERY_INDEX_CODEC_KIND,
} from '../dist/compression/vqf1/envelope.js';
import { encodeVqfQueryIndexPayload } from '../dist/compression/vqf1/query_index_codec.js';

function makeDigest(byte) {
  return `sha256-${byte.toString(16).padStart(2, '0').repeat(32)}`;
}

function buildValidIndexRecord() {
  const stateRoot = makeDigest(0x11);
  const objectId = makeDigest(0x22);
  const body = {
    fieldPostings: {},
    kindPostings: { chunk: [objectId] },
    objectIds: [objectId],
    stateRoot,
    version: 1,
  };
  const indexRoot = digestDomain('query-index', canonicalCbor(body));
  return { ...body, indexRoot };
}

test('encodeVqfQueryIndexPayload and encodeVqfEnvelope reject unknown top-level CBOR fields', () => {
  const valid = buildValidIndexRecord();
  const withExtra = canonicalCbor({
    ...valid,
    extraField: 'must-not-be-silently-dropped',
  });

  assert.throws(
    () => encodeVqfQueryIndexPayload(withExtra),
    /Unexpected VQF query-index field/
  );
  assert.throws(
    () => encodeVqfEnvelope(VQF_QUERY_INDEX_CODEC_KIND, withExtra),
    /Unexpected VQF query-index field/
  );

  // Confirm the canonical 6-field payload still encodes cleanly.
  const encoded = encodeVqfQueryIndexPayload(canonicalCbor(valid));
  assert.ok(encoded.bytes.length > 0);
});
