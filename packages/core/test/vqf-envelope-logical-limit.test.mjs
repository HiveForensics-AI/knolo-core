import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  createKnowledgeQueryIndexV5,
  digestDomain,
  serializeKnowledgeQueryIndexV1,
} from '../dist/index.js';
import {
  VQF_ENVELOPE_HEADER_SIZE,
  VQF_EVENT_CODEC_KIND,
  VQF_OBJECT_CODEC_KIND,
  VQF_QUERY_INDEX_CODEC_KIND,
  decodeVqfEnvelope,
  encodeVqfEnvelope,
} from '../dist/compression/vqf1/envelope.js';

function segmentPayload(bytes, segment) {
  return bytes.slice(segment.offset + 48, segment.offset + segment.length);
}

function withLogicalLength(envelopeBytes, logicalLength) {
  const copy = envelopeBytes.slice();
  new DataView(copy.buffer, copy.byteOffset, copy.byteLength).setBigUint64(
    8,
    BigInt(logicalLength),
    true
  );
  return copy;
}

function digestBytes(digest) {
  return Uint8Array.from(Buffer.from(digest.slice(7), 'hex'));
}

test('decodeVqfEnvelope enforces header logicalLength budget inside object, event, and query-index decoders before full reconstruction', () => {
  const sharedBlob = new TextEncoder().encode('alpha-payload-'.repeat(400));
  const image = createKnowledgeImageV5({
    actor: 'budget-test',
    objects: [
      { kind: 'chunk', bytes: sharedBlob, meta: { seq: 1 } },
      { kind: 'chunk', bytes: sharedBlob, meta: { seq: 2 } },
      { kind: 'chunk', bytes: sharedBlob, meta: { seq: 3 } },
    ],
  });

  const objectSeg = image.segments.find((s) => s.kind === 1);
  const eventSeg = image.segments.find((s) => s.kind === 2);
  assert.ok(objectSeg && eventSeg);

  const objectLogical = segmentPayload(image.bytes, objectSeg);
  const eventLogical = segmentPayload(image.bytes, eventSeg);
  const indexLogical = serializeKnowledgeQueryIndexV1(
    createKnowledgeQueryIndexV5(image)
  );

  for (const [kind, logical] of [
    [VQF_OBJECT_CODEC_KIND, objectLogical],
    [VQF_EVENT_CODEC_KIND, eventLogical],
    [VQF_QUERY_INDEX_CODEC_KIND, indexLogical],
  ]) {
    const encoded = encodeVqfEnvelope(kind, logical);
    assert.deepEqual(
      decodeVqfEnvelope(encoded.bytes, kind).logicalPayload,
      logical
    );

    const underDeclared = withLogicalLength(encoded.bytes, 16);
    assert.throws(
      () => decodeVqfEnvelope(underDeclared, kind),
      (err) => err instanceof RangeError,
      `expected RangeError budget abort for codecKind=${kind}`
    );

    const overDeclared = withLogicalLength(encoded.bytes, logical.length + 1);
    assert.throws(
      () => decodeVqfEnvelope(overDeclared, kind),
      /logical payload length mismatch/
    );
  }
});

test('decodeVqfEnvelope rejects under-declared object envelope before verifying corrupted object records', () => {
  const image = createKnowledgeImageV5({
    actor: 'budget-order',
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('z'.repeat(2048)),
        meta: { n: 1 },
      },
    ],
  });
  const objectSeg = image.segments.find((s) => s.kind === 1);
  assert.ok(objectSeg);
  const logical = segmentPayload(image.bytes, objectSeg);
  const encoded = encodeVqfEnvelope(VQF_OBJECT_CODEC_KIND, logical);

  const tampered = withLogicalLength(encoded.bytes, 32);
  tampered[tampered.length - 1] ^= 0xff;
  const body = tampered.slice(VQF_ENVELOPE_HEADER_SIZE);
  tampered.set(digestBytes(digestDomain('vqf-physical', body)), 24);

  assert.throws(
    () => decodeVqfEnvelope(tampered, VQF_OBJECT_CODEC_KIND),
    (err) => err instanceof RangeError
  );
});

test('decodeVqfEnvelope rejects unsupported codec kinds before verifying physical body digest', () => {
  const fake = new Uint8Array(VQF_ENVELOPE_HEADER_SIZE);
  fake.set([0x56, 0x51, 0x46, 0x31], 0);
  fake[4] = 1;
  fake[5] = 99;
  assert.throws(
    () => decodeVqfEnvelope(fake, 99),
    /Unsupported VQF envelope codec kind/
  );
});
