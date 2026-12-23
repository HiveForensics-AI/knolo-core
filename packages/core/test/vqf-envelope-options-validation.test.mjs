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

test('encodeVqfEnvelope rejects prototype-stripped exotic built-ins, revoked Proxies, and custom prototypes without global prototype mutation', () => {
  const objectPayload = segmentPayload(1);
  const strippedErr = Object.setPrototypeOf(new Error('x'), null);
  const spoofedErr = Object.assign(
    Object.setPrototypeOf(new Error('x'), null),
    { [Symbol.toStringTag]: 'Object', sourceSpans: false }
  );
  const strippedWeakRef = Object.setPrototypeOf(new WeakRef({}), null);
  const strippedRegistry = Object.setPrototypeOf(
    new FinalizationRegistry(() => {}),
    null
  );
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();
  const customNullParent = Object.create(
    Object.assign(Object.create(null), { sourceSpans: false })
  );
  for (const bad of [
    strippedErr,
    spoofedErr,
    strippedWeakRef,
    strippedRegistry,
    revoked,
    customNullParent,
  ]) {
    assert.throws(
      () => encodeVqfEnvelope(VQF_OBJECT_CODEC_KIND, objectPayload, bad),
      /options/i
    );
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
