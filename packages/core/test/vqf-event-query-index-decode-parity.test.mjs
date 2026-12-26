import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canonicalCbor,
  createKnowledgeImageV5,
  createKnowledgeQueryIndexV5,
  decodeCanonicalCbor,
  digestDomain,
  serializeKnowledgeQueryIndexV1,
} from '../dist/index.js';
import { VqfByteWriter } from '../dist/compression/vqf1/byte_writer.js';
import { VqfDigestTable } from '../dist/compression/vqf1/digest_table.js';
import {
  decodeVqfEventPayload,
  encodeVqfEventPayload,
} from '../dist/compression/vqf1/event_codec.js';
import { writeIncreasingUIntList } from '../dist/compression/vqf1/integer_list.js';
import {
  decodeVqfQueryIndexPayload,
  encodeVqfQueryIndexPayload,
} from '../dist/compression/vqf1/query_index_codec.js';
import { VqfStringTable } from '../dist/compression/vqf1/string_table.js';

const digest = (value) => digestDomain('test', canonicalCbor(value));

function writeLengthDelimited(writer, bytes) {
  writer.writeUVarint(bytes.length);
  writer.writeBytes(bytes);
}

function makeEvent(i, parents = [], extra = {}) {
  const identity = {
    version: 1,
    transactionId: digest(['tx', Math.floor(i / 4)]),
    parents,
    actor: `actor-${i % 5}`,
    actorCounter: i + 1,
    kind: i % 2 === 0 ? 'document.put' : 'metadata.put',
    target: digest(['target', i % 25]),
    payload: digest(['payload', i]),
    provenance: { seq: i, tag: `東京-${i % 3}` },
  };
  return {
    ...extra,
    id: digestDomain('event', canonicalCbor(identity)),
    ...identity,
  };
}

test('decodeVqfEventPayload preserves exact logical bytes and statistics on 1,000 events', () => {
  const events = [];
  let prevId = null;
  for (let i = 0; i < 1000; i++) {
    const record = makeEvent(i, prevId ? [prevId] : [], {
      ext: { batch: i % 7 },
    });
    events.push(record);
    prevId = record.id;
  }
  const logical = canonicalCbor(events);
  const encoded = encodeVqfEventPayload(logical);
  const decoded = decodeVqfEventPayload(encoded.bytes);
  assert.deepEqual(decoded.logicalPayload, logical);
  assert.deepEqual(decoded.statistics, encoded.statistics);
  assert.equal(decoded.statistics.eventCount, 1000);
  assert.equal(decoded.statistics.parentReferenceCount, 999);
  assert.deepEqual(
    decodeCanonicalCbor(decoded.logicalPayload),
    decodeCanonicalCbor(logical)
  );
});

test('decodeVqfEventPayload still rejects non-canonical physical bodies with unused table entries', () => {
  const record = makeEvent(0, [], { note: 'extra' });
  const unusedDigest = digest('unused-digest');
  const digestTable = VqfDigestTable.build([
    record.id,
    record.transactionId,
    record.target,
    record.payload,
    unusedDigest,
  ]);
  const stringTable = VqfStringTable.build([
    record.actor,
    record.kind,
    'unused-string',
  ]);
  const writer = new VqfByteWriter();
  writer.writeByte(1);
  writer.writeByte(0);
  writeLengthDelimited(writer, digestTable.encode());
  writeLengthDelimited(writer, stringTable.encode());
  writer.writeUVarint(1);
  writer.writeUVarint(record.version);
  writer.writeUVarint(digestTable.ordinalOf(record.id));
  writer.writeUVarint(digestTable.ordinalOf(record.transactionId));
  writer.writeUVarint(0);
  stringTable.writeValue(record.actor, writer);
  writer.writeUVarint(record.actorCounter);
  stringTable.writeValue(record.kind, writer);
  writer.writeUVarint(digestTable.ordinalOf(record.target));
  writer.writeUVarint(digestTable.ordinalOf(record.payload));
  writeLengthDelimited(writer, canonicalCbor(record.provenance));
  writeLengthDelimited(writer, canonicalCbor({ note: 'extra' }));

  assert.throws(
    () => decodeVqfEventPayload(writer.finish()),
    /Non-canonical VQF event body/
  );
});

test('decodeVqfQueryIndexPayload preserves exact logical bytes and statistics on 1,000 objects', () => {
  const kinds = ['source', 'chunk', 'metadata', 'claims', 'agents'];
  const objects = [];
  for (let i = 0; i < 1000; i++) {
    objects.push({
      kind: kinds[i % kinds.length],
      bytes: new TextEncoder().encode(`obj-${i}`),
      meta: { owner: `team-${i % 10}`, rank: i % 15 },
    });
  }
  const image = createKnowledgeImageV5({ objects });
  const index = createKnowledgeQueryIndexV5(image);
  const logical = serializeKnowledgeQueryIndexV1(index);
  const encoded = encodeVqfQueryIndexPayload(logical);
  const decoded = decodeVqfQueryIndexPayload(encoded.bytes);
  assert.deepEqual(decoded.logicalPayload, logical);
  assert.deepEqual(decoded.statistics, encoded.statistics);
  assert.equal(decoded.statistics.objectCount, 1000);
});

test('decodeVqfQueryIndexPayload still rejects non-canonical physical bodies with unused table entries', () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'source',
        bytes: new TextEncoder().encode('alpha'),
        meta: { owner: 'team-a' },
      },
    ],
  });
  const index = createKnowledgeQueryIndexV5(image);
  const unusedDigest = digest('unused-query-index-digest');
  const digestTable = VqfDigestTable.build([
    ...index.objectIds,
    index.stateRoot,
    index.indexRoot,
    unusedDigest,
  ]);
  const stringTable = VqfStringTable.build([
    ...Object.keys(index.kindPostings),
    ...Object.keys(index.fieldPostings),
    'unused-key',
  ]);
  const objectOrdinals = new Map(index.objectIds.map((id, i) => [id, i]));
  const writer = new VqfByteWriter();
  writer.writeByte(1);
  writer.writeByte(0);
  writeLengthDelimited(writer, digestTable.encode());
  writeLengthDelimited(writer, stringTable.encode());
  writer.writeUVarint(index.objectIds.length);
  for (const id of index.objectIds) {
    writer.writeUVarint(digestTable.ordinalOf(id));
  }
  for (const postings of [index.kindPostings, index.fieldPostings]) {
    const keys = Object.keys(postings).sort();
    writer.writeUVarint(keys.length);
    for (const key of keys) {
      stringTable.writeValue(key, writer);
      writeIncreasingUIntList(
        postings[key].map((id) => objectOrdinals.get(id)),
        writer
      );
    }
  }
  writer.writeUVarint(digestTable.ordinalOf(index.stateRoot));
  writer.writeUVarint(digestTable.ordinalOf(index.indexRoot));

  assert.throws(
    () => decodeVqfQueryIndexPayload(writer.finish()),
    /Non-canonical VQF query-index body/
  );
});
