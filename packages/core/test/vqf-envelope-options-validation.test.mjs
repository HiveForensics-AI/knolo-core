import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  decodeVqfEnvelope,
  encodeVqfEnvelope,
  VQF_EVENT_CODEC_KIND,
  VQF_OBJECT_CODEC_KIND,
} from '../dist/compression/vqf1/envelope.js';

function segmentPayload(kind) {
  const image = createKnowledgeImageV5({
    actor: 'fixture',
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('hello world'),
        meta: { source: 'doc-1' },
      },
    ],
  });
  const seg = image.segments.find((entry) => entry.kind === kind);
  assert.ok(seg);
  return image.bytes.slice(seg.offset + 48, seg.offset + seg.length);
}

test('encodeVqfEnvelope rejects non-plain options and non-boolean sourceSpans', () => {
  const objectPayload = segmentPayload(1);
  const eventPayload = segmentPayload(2);

  for (const badOptions of [
    null,
    [],
    'false',
    123,
    true,
    Object.create({ sourceSpans: false }),
  ]) {
    assert.throws(
      () => encodeVqfEnvelope(VQF_OBJECT_CODEC_KIND, objectPayload, badOptions),
      /options/i
    );
    assert.throws(
      () => encodeVqfEnvelope(VQF_EVENT_CODEC_KIND, eventPayload, badOptions),
      /options/i
    );
  }

  for (const badSourceSpans of ['false', 0, 1, null, {}]) {
    assert.throws(
      () =>
        encodeVqfEnvelope(VQF_OBJECT_CODEC_KIND, objectPayload, {
          sourceSpans: badSourceSpans,
        }),
      /sourceSpans/i
    );
  }

  const nullProto = Object.assign(Object.create(null), { sourceSpans: false });
  const encoded = encodeVqfEnvelope(
    VQF_OBJECT_CODEC_KIND,
    objectPayload,
    nullProto
  );
  assert.deepEqual(
    decodeVqfEnvelope(encoded.bytes, VQF_OBJECT_CODEC_KIND).logicalPayload,
    objectPayload
  );
});

test('encodeVqfEnvelope ignores prototype-inherited sourceSpans', () => {
  const objectPayload = segmentPayload(1);
  const baseline = encodeVqfEnvelope(VQF_OBJECT_CODEC_KIND, objectPayload, {});
  const key = 'sourceSpans';
  Object.defineProperty(Object.prototype, key, {
    value: false,
    configurable: true,
    writable: true,
  });
  try {
    const withInherited = encodeVqfEnvelope(
      VQF_OBJECT_CODEC_KIND,
      objectPayload,
      {}
    );
    assert.deepEqual(withInherited.bytes, baseline.bytes);
  } finally {
    delete Object.prototype[key];
  }
});

test('decodeVqfEnvelope rejects unsupported expectedCodecKind upfront', () => {
  const eventPayload = segmentPayload(2);
  const encoded = encodeVqfEnvelope(VQF_EVENT_CODEC_KIND, eventPayload);

  for (const badKind of [0, 99, Number.NaN, '2', undefined]) {
    assert.throws(
      () => decodeVqfEnvelope(encoded.bytes, badKind),
      /Unsupported VQF envelope codec kind/
    );
  }
});
