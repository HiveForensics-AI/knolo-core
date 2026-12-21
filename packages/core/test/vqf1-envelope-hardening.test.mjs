import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  createKnowledgeImageV5,
  mountKnowledgeImageV5,
} from '../dist/index.js';
import {
  VQF_OBJECT_CODEC_KIND,
  decodeVqfEnvelope,
  encodeVqfEnvelope,
  isVqfEnvelope,
} from '../dist/compression/vqf1/envelope.js';

function makeObjectsPayload() {
  const image = createKnowledgeImageV5({
    actor: 'vqf-envelope-hardening',
    objects: [
      {
        kind: 'chunk',
        bytes: Buffer.from('Hello VQF envelope hardening.\n'),
        meta: { source: 'doc.md' },
      },
    ],
  });
  const mounted = mountKnowledgeImageV5(image.bytes);
  const seg = mounted.segments.find((s) => s.kind === 1);
  assert.ok(seg);
  return image.bytes.slice(seg.offset + 48, seg.offset + seg.length);
}

test('isVqfEnvelope accepts cross-realm Uint8Array and never throws on detached buffers, spoofed prototypes, or revoked proxies', () => {
  const crossMagic = vm.runInNewContext('Uint8Array.of(0x56, 0x51, 0x46, 0x31, 0)');
  assert.equal(isVqfEnvelope(crossMagic), true);

  const spoofed = Object.create(Uint8Array.prototype);
  assert.equal(isVqfEnvelope(spoofed), false);

  const { proxy: revoked, revoke } = Proxy.revocable(new Uint8Array(8), {});
  revoke();
  assert.equal(isVqfEnvelope(revoked), false);

  const ab = new ArrayBuffer(8);
  const view = new Uint8Array(ab);
  view.set([0x56, 0x51, 0x46, 0x31]);
  if (typeof ab.transfer === 'function') {
    ab.transfer();
    assert.equal(isVqfEnvelope(view), false);
  }
});

test('encodeVqfEnvelope and decodeVqfEnvelope validate options, codecKind, cross-realm bytes, and detached buffers', () => {
  const payload = makeObjectsPayload();
  const crossPayload = vm.runInNewContext('new Uint8Array(buf)', { buf: payload });
  const encoded = encodeVqfEnvelope(VQF_OBJECT_CODEC_KIND, crossPayload, { sourceSpans: false });
  const crossEncoded = vm.runInNewContext('new Uint8Array(buf)', { buf: encoded.bytes });
  const decoded = decodeVqfEnvelope(crossEncoded, VQF_OBJECT_CODEC_KIND);
  assert.deepEqual(decoded.logicalPayload, payload);

  // Invalid options rejected
  for (const badOpts of [null, [], new Date(), Object.setPrototypeOf(new Date(), null), { sourceSpans: 'yes' }]) {
    assert.throws(() => encodeVqfEnvelope(VQF_OBJECT_CODEC_KIND, payload, badOpts), TypeError);
  }

  // Unsupported codecKind rejected upfront
  assert.throws(() => encodeVqfEnvelope(99, payload), /Unsupported VQF envelope codec kind/);
  assert.throws(() => decodeVqfEnvelope(encoded.bytes, 99), /Unsupported VQF envelope codec kind/);

  // Detached buffer rejected cleanly
  const ab = new ArrayBuffer(encoded.bytes.length);
  const view = new Uint8Array(ab);
  view.set(encoded.bytes);
  if (typeof ab.transfer === 'function') {
    ab.transfer();
    assert.throws(() => encodeVqfEnvelope(VQF_OBJECT_CODEC_KIND, view), /Expected VQF logical payload bytes/);
    assert.throws(() => decodeVqfEnvelope(view, VQF_OBJECT_CODEC_KIND), /Expected VQF envelope bytes/);
  }
});
