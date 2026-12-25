import assert from 'node:assert/strict';
import test from 'node:test';
import { canonicalCbor, digestDomain } from '../dist/index.js';
import {
  decodeVqfObjectPayload,
  encodeVqfObjectPayload,
} from '../dist/compression/vqf1/object_codec.js';
import { VqfByteWriter } from '../dist/compression/vqf1/byte_writer.js';
import { VqfDigestTable } from '../dist/compression/vqf1/digest_table.js';
import { VqfStringTable } from '../dist/compression/vqf1/string_table.js';

const encoder = new TextEncoder();

function objectId(kind, bytes, meta) {
  return digestDomain('object', canonicalCbor({ kind, bytes, meta }));
}

function writeLengthDelimited(writer, bytes) {
  writer.writeUVarint(bytes.length);
  writer.writeBytes(bytes);
}

// One stored blob, then `copies` records that each rebuild all of it. The
// last copy carries the source's digest, so it can only fail its identity
// check after every earlier copy has been rebuilt and hashed.
function amplifiedBody(blob, copies, { sourceSpans }) {
  const meta = {};
  const sourceId = objectId('source', blob, meta);
  const chunkId = objectId('chunk', blob, meta);
  const digests = VqfDigestTable.build([sourceId, chunkId]);
  const strings = VqfStringTable.build([]);
  const writer = new VqfByteWriter();
  writer.writeByte(1);
  writer.writeByte(sourceSpans ? 1 : 0);
  writeLengthDelimited(writer, digests.encode());
  writeLengthDelimited(writer, strings.encode());
  writer.writeUVarint(1);
  writeLengthDelimited(writer, blob);
  writer.writeUVarint(1 + copies);
  writer.writeUVarint(digests.ordinalOf(sourceId));
  strings.writeValue('source', writer);
  writer.writeByte(0);
  writer.writeUVarint(0);
  writeLengthDelimited(writer, canonicalCbor(meta));
  writeLengthDelimited(writer, canonicalCbor({}));
  for (let i = 0; i < copies; i++) {
    const id = i === copies - 1 ? sourceId : chunkId;
    writer.writeUVarint(digests.ordinalOf(id));
    strings.writeValue('chunk', writer);
    if (sourceSpans) {
      writer.writeByte(1);
      writer.writeUVarint(0);
      writer.writeUVarint(0);
      writer.writeUVarint(blob.length);
    } else {
      writer.writeByte(0);
      writer.writeUVarint(0);
    }
    writeLengthDelimited(writer, canonicalCbor(meta));
    writeLengthDelimited(writer, canonicalCbor({}));
  }
  return writer.finish();
}

const blob = new Uint8Array(64 * 1024).fill(0x61);
const limits = { maxLogicalBytes: 1024 * 1024 };

test('VQF object decoding stops source-span expansion at maxLogicalBytes', () => {
  // About 65 KiB of body names 4 MiB of logical bytes.
  const body = amplifiedBody(blob, 64, { sourceSpans: true });
  assert.ok(body.length < 70 * 1024);
  assert.throws(
    () => decodeVqfObjectPayload(body, { limits }),
    /VQF reconstructed object payload exceeds its limit/
  );
});

test('VQF object decoding stops shared-blob expansion at maxLogicalBytes', () => {
  const body = amplifiedBody(blob, 64, { sourceSpans: false });
  assert.ok(body.length < 70 * 1024);
  assert.throws(
    () => decodeVqfObjectPayload(body, { limits }),
    /VQF reconstructed object payload exceeds its limit/
  );
});

test('VQF object decoding still accepts a payload exactly at maxLogicalBytes', () => {
  const source = encoder.encode('alpha beta gamma delta');
  const sourceId = objectId('source', source, {});
  const chunkBytes = source.slice(6, 16);
  const chunkMeta = { sourceObject: sourceId };
  const logical = canonicalCbor([
    { id: sourceId, kind: 'source', bytes: source, meta: {} },
    {
      id: objectId('chunk', chunkBytes, chunkMeta),
      kind: 'chunk',
      bytes: chunkBytes,
      meta: chunkMeta,
    },
  ]);
  for (const sourceSpans of [false, true]) {
    const encoded = encodeVqfObjectPayload(logical, { sourceSpans });
    const decoded = decodeVqfObjectPayload(encoded.bytes, {
      limits: { maxLogicalBytes: logical.length },
    });
    assert.deepEqual(decoded.logicalPayload, logical);
    assert.throws(
      () =>
        decodeVqfObjectPayload(encoded.bytes, {
          limits: { maxLogicalBytes: logical.length - 1 },
        }),
      RangeError
    );
  }
});
