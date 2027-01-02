import assert from 'node:assert/strict';
import test from 'node:test';
import { canonicalCbor, digestDomain } from '../dist/index.js';
import {
  decodeVqfEventPayload,
  encodeVqfEventPayload,
} from '../dist/compression/vqf1/event_codec.js';
import { VqfByteWriter } from '../dist/compression/vqf1/byte_writer.js';
import { VqfDigestTable } from '../dist/compression/vqf1/digest_table.js';
import { VqfStringTable } from '../dist/compression/vqf1/string_table.js';

const digest = (value) => digestDomain('test', canonicalCbor(value));

function writeLengthDelimited(writer, bytes) {
  writer.writeUVarint(bytes.length);
  writer.writeBytes(bytes);
}

function identity(actor, anchor) {
  return {
    version: 1,
    transactionId: anchor,
    parents: [],
    actor,
    actorCounter: 1,
    kind: 'note',
    target: anchor,
    payload: anchor,
    provenance: {},
  };
}

// One stored actor string, then `copies` events that each name it by ordinal.
// The last event carries the wrong digest, so it can only fail its identity
// check after every earlier event has been rebuilt and hashed.
function amplifiedBody(actor, copies) {
  const anchor = digest('anchor');
  const id = digestDomain('event', canonicalCbor(identity(actor, anchor)));
  const digests = VqfDigestTable.build([id, anchor]);
  const strings = VqfStringTable.build([actor, actor, actor]);
  assert.equal(strings.ordinalOf(actor), 0);
  const writer = new VqfByteWriter();
  writer.writeByte(1);
  writer.writeByte(0);
  writeLengthDelimited(writer, digests.encode());
  writeLengthDelimited(writer, strings.encode());
  writer.writeUVarint(copies);
  for (let i = 0; i < copies; i++) {
    writer.writeUVarint(1);
    writer.writeUVarint(digests.ordinalOf(i === copies - 1 ? anchor : id));
    writer.writeUVarint(digests.ordinalOf(anchor));
    writer.writeUVarint(0);
    strings.writeValue(actor, writer);
    writer.writeUVarint(1);
    strings.writeValue('note', writer);
    writer.writeUVarint(digests.ordinalOf(anchor));
    writer.writeUVarint(digests.ordinalOf(anchor));
    writeLengthDelimited(writer, canonicalCbor({}));
    writeLengthDelimited(writer, canonicalCbor({}));
  }
  return writer.finish();
}

test('VQF event decoding stops shared-string expansion at maxLogicalBytes', () => {
  // About 65 KiB of body names 4 MiB of logical bytes.
  const body = amplifiedBody('a'.repeat(64 * 1024), 64);
  assert.ok(body.length < 70 * 1024);
  assert.throws(
    () =>
      decodeVqfEventPayload(body, {
        limits: { maxLogicalBytes: 1024 * 1024 },
      }),
    (error) =>
      error instanceof RangeError && /limit/.test(String(error.message))
  );
});

test('VQF event decoding still accepts a payload exactly at maxLogicalBytes', () => {
  const anchor = digest('anchor');
  const fields = identity('agent:a', anchor);
  const logical = canonicalCbor([
    {
      ...fields,
      id: digestDomain('event', canonicalCbor(fields)),
    },
  ]);
  const encoded = encodeVqfEventPayload(logical);
  const decoded = decodeVqfEventPayload(encoded.bytes, {
    limits: { maxLogicalBytes: logical.length },
  });
  assert.deepEqual(decoded.logicalPayload, logical);
  assert.throws(
    () =>
      decodeVqfEventPayload(encoded.bytes, {
        limits: { maxLogicalBytes: logical.length - 1 },
      }),
    RangeError
  );
});
