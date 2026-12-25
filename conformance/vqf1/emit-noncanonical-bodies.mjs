/**
 * Noncanonical VQF-1 bodies that every reader must reject.
 *
 *   node conformance/vqf1/emit-noncanonical-bodies.mjs
 *   node conformance/vqf1/emit-noncanonical-bodies.mjs --check
 *
 * KIP-0027 requires a decoder to re-encode the body and compare it with its
 * input. Each case below rewrites a canonical body without changing what it
 * decodes to, then repairs the envelope digest, the segment length and the
 * superblocks. The segment digest, roots, commit and state root stay valid, so
 * only the canonical-body rule can reject the image.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  compressKnowledgeImageV5,
  createKnowledgeImageV5,
} from '../../packages/core/dist/index.js';

const outPath = fileURLToPath(
  new URL('./noncanonical-bodies.json', import.meta.url)
);
const DATA_START = 272;
const SEGMENT_HEADER = 48;
const ENVELOPE_HEADER = 56;
const OBJECT = 1;
const EVENT = 2;

const sha256 = (...parts) => {
  const hash = createHash('sha256');
  for (const part of parts) hash.update(part);
  return hash.digest();
};
const compare = (left, right) => Buffer.compare(left, right);

function uvarint(value) {
  const out = [];
  for (; value >= 0x80; value = Math.floor(value / 0x80))
    out.push((value % 0x80) + 0x80);
  return Buffer.from([...out, value]);
}
const field = (bytes) => Buffer.concat([uvarint(bytes.length), bytes]);
const indexOf = (table, entry) => {
  const index = table.findIndex((item) => compare(item, entry) === 0);
  if (index < 0) throw new Error('Case names an entry its table lacks.');
  return uvarint(index);
};

class Reader {
  offset = 0;
  constructor(bytes) {
    this.bytes = bytes;
  }
  uvarint() {
    let value = 0;
    for (let scale = 1; ; scale *= 0x80) {
      const byte = this.bytes[this.offset++];
      value += (byte & 0x7f) * scale;
      if (byte < 0x80) return value;
    }
  }
  take(length) {
    return this.bytes.subarray(this.offset, (this.offset += length));
  }
  list(read) {
    return Array.from({ length: this.uvarint() }, () => read());
  }
  field() {
    return this.take(this.uvarint());
  }
  tables() {
    const digests = new Reader(this.field());
    const strings = new Reader(this.field());
    return {
      digests: digests.list(() => digests.take(32)),
      strings: strings.list(() => strings.field()),
    };
  }
  string(strings) {
    const inline = this.take(1)[0] === 0;
    return { inline, bytes: inline ? this.field() : strings[this.uvarint()] };
  }
  /** The two trailing canonical CBOR maps, copied verbatim. */
  maps() {
    const start = this.offset;
    this.field();
    this.field();
    return this.bytes.subarray(start, this.offset);
  }
}

const writeTables = ({ digests, strings }) =>
  Buffer.concat([
    field(Buffer.concat([uvarint(digests.length), ...digests])),
    field(Buffer.concat([uvarint(strings.length), ...strings.map(field)])),
  ]);
const writeString = (strings, { inline, bytes }) =>
  inline
    ? Buffer.concat([Buffer.from([0]), field(bytes)])
    : Buffer.concat([Buffer.from([1]), indexOf(strings, bytes)]);

/** Object body as values. Ordinals are resolved on read and rebuilt on write. */
function readObjects(body) {
  const reader = new Reader(body);
  const [version, flags] = reader.take(2);
  const tables = reader.tables();
  const blobs = reader.list(() => reader.field());
  const records = reader.list(() => {
    const id = tables.digests[reader.uvarint()];
    const kind = reader.string(tables.strings);
    const mode = reader.take(1)[0];
    const blob = blobs[reader.uvarint()];
    const span = mode ? [reader.uvarint(), reader.uvarint()] : undefined;
    return { id, kind, blob, span, maps: reader.maps() };
  });
  return { version, flags, ...tables, blobs, records };
}
function writeObjects({ version, flags, blobs, records, ...tables }) {
  return Buffer.concat([
    Buffer.from([version, flags]),
    writeTables(tables),
    uvarint(blobs.length),
    ...blobs.map(field),
    uvarint(records.length),
    ...records.flatMap(({ id, kind, blob, span, maps }) => [
      indexOf(tables.digests, id),
      writeString(tables.strings, kind),
      Buffer.from([span ? 1 : 0]),
      indexOf(blobs, blob),
      ...(span ?? []).map(uvarint),
      maps,
    ]),
  ]);
}

function readEvents(body) {
  const reader = new Reader(body);
  const [version, flags] = reader.take(2);
  const tables = reader.tables();
  const digest = () => tables.digests[reader.uvarint()];
  const records = reader.list(() => ({
    version: reader.uvarint(),
    id: digest(),
    transaction: digest(),
    parents: reader.list(digest),
    actor: reader.string(tables.strings),
    counter: reader.uvarint(),
    kind: reader.string(tables.strings),
    target: digest(),
    payload: digest(),
    maps: reader.maps(),
  }));
  return { version, flags, ...tables, records };
}
function writeEvents({ version, flags, records, ...tables }) {
  const digest = (value) => indexOf(tables.digests, value);
  return Buffer.concat([
    Buffer.from([version, flags]),
    writeTables(tables),
    uvarint(records.length),
    ...records.flatMap((event) => [
      uvarint(event.version),
      digest(event.id),
      digest(event.transaction),
      uvarint(event.parents.length),
      ...event.parents.map(digest),
      writeString(tables.strings, event.actor),
      uvarint(event.counter),
      writeString(tables.strings, event.kind),
      digest(event.target),
      digest(event.payload),
      event.maps,
    ]),
  ]);
}

const CODECS = {
  [OBJECT]: { read: readObjects, write: writeObjects },
  [EVENT]: { read: readEvents, write: writeEvents },
};

/** Replace one VQF body and repair every physical length, offset and digest. */
function replaceBody(image, kind, edit) {
  for (let offset = DATA_START; offset < image.length;) {
    const length = Number(image.readBigUInt64LE(offset + 8));
    const start = offset + SEGMENT_HEADER;
    if (image[offset + 4] !== kind) {
      offset = start + length;
      continue;
    }
    const codec = CODECS[kind];
    const layout = codec.read(
      image.subarray(start + ENVELOPE_HEADER, start + length)
    );
    edit(layout);
    const body = codec.write(layout);
    const head = Buffer.from(image.subarray(0, start + ENVELOPE_HEADER));
    head.writeBigUInt64LE(BigInt(ENVELOPE_HEADER + body.length), offset + 8);
    head.writeBigUInt64LE(BigInt(body.length), start + 16);
    sha256('knolo:vqf-physical:v1\0', body).copy(head, start + 24);
    for (const block of [16, 144]) {
      const commit = Number(head.readBigUInt64LE(block + 16));
      if (commit <= offset) continue;
      const moved = commit + ENVELOPE_HEADER + body.length - length;
      head.writeBigUInt64LE(BigInt(moved), block + 16);
      const signed = head.subarray(block, block + 96);
      sha256('knolo:superblock:v1\0', signed).copy(head, block + 96);
    }
    return Buffer.concat([head, body, image.subarray(start + length)]);
  }
  throw new Error(`Image has no segment of kind ${kind}.`);
}

const REFUND = 'Annual plans refund within 30 days.';
const SOURCE = `Refund policy. ${REFUND} ${REFUND} Monthly plans never refund.`;
const document = createKnowledgeImageV5({
  actor: 'conformance',
  objects: [{ kind: 'source', bytes: Buffer.from(SOURCE), meta: {} }],
});
const sourceObject = document.objects[0].id;
const chunk = (text, ordinal, meta = { sourceObject }) => ({
  kind: 'chunk',
  bytes: Buffer.from(text),
  meta: { ordinal, ...meta },
});
const canonical = Buffer.from(
  compressKnowledgeImageV5(
    createKnowledgeImageV5({
      actor: 'conformance',
      objects: [
        { kind: 'source', bytes: Buffer.from(SOURCE), meta: {} },
        chunk(REFUND, 1),
        chunk('Monthly plans never refund.', 2),
        // One byte: a span costs exactly as much as a blob, so a blob wins.
        chunk('R', 3),
        // Found in the source, but the record does not name the source.
        chunk('Refund policy.', 4, {}),
      ],
    }).bytes,
    { mode: 'balanced' }
  ).bytes
);

const text = (value) => Buffer.from(value);
const spare = Buffer.alloc(32, 0xab);
const without = (table, entry) =>
  table.filter((item) => compare(item, entry) !== 0);
const add = (table, entry) => table.push(entry) && table.sort(compare);
const findRecord = ({ records }, value) => {
  const found = records.find(
    ({ blob, span: [offset, length] = [0, blob.length] }) =>
      compare(blob.subarray(offset, offset + length), text(value)) === 0
  );
  if (!found) throw new Error(`No record holds ${value}.`);
  return found;
};
const inlineEverything = (layout, ...names) => {
  layout.strings = [];
  for (const record of layout.records)
    for (const name of names) record[name].inline = true;
};
const useSpan = (layout, value) => {
  const record = findRecord(layout, value);
  record.blob = text(SOURCE);
  record.span = [SOURCE.indexOf(value), value.length];
  layout.blobs = without(layout.blobs, text(value));
};
const useBlob = (layout, value) => {
  const record = findRecord(layout, value);
  record.blob = text(value);
  delete record.span;
  add(layout.blobs, record.blob);
};
const useTable = (layout, string) => {
  string.inline = false;
  add(layout.strings, string.bytes);
};

const CASES = {
  [OBJECT]: {
    'unused digest': (layout) => add(layout.digests, spare),
    'unused string': (layout) => add(layout.strings, text('zebra')),
    'unused blob': (layout) => add(layout.blobs, text('zebra')),
    'inline string that the table holds': (layout) => {
      layout.records.find(({ kind }) => !kind.inline).kind.inline = true;
    },
    'no table for a repeated string': (layout) =>
      inlineEverything(layout, 'kind'),
    'table entry for a string used once': (layout) =>
      useTable(layout, findRecord(layout, SOURCE).kind),
    'span at a later offset': (layout) => {
      findRecord(layout, REFUND).span[0] = SOURCE.lastIndexOf(REFUND);
    },
    'span that saves nothing': (layout) => useSpan(layout, 'R'),
    'span into a source the record does not name': (layout) =>
      useSpan(layout, 'Refund policy.'),
    'blob where a span is shorter': (layout) => useBlob(layout, REFUND),
  },
  [EVENT]: {
    'unused digest': (layout) => add(layout.digests, spare),
    'unused string': (layout) => add(layout.strings, text('zebra')),
    'inline string that the table holds': (layout) => {
      layout.records[0].actor.inline = true;
    },
    'no table for a repeated string': (layout) =>
      inlineEverything(layout, 'actor', 'kind'),
    'table entry for a string used once': (layout) =>
      useTable(layout, layout.records.find(({ kind }) => kind.inline).kind),
  },
};

// Rewriting a body without an edit must reproduce the encoder's own bytes.
for (const kind of [OBJECT, EVENT])
  if (
    compare(
      replaceBody(canonical, kind, () => {}),
      canonical
    ) !== 0
  )
    throw new Error(`Segment ${kind} does not survive a rewrite.`);

const noncanonical = [OBJECT, EVENT].flatMap((kind) =>
  Object.entries(CASES[kind]).map(([name, edit]) => ({
    name: `${kind === OBJECT ? 'object' : 'event'} body: ${name}`,
    image: replaceBody(canonical, kind, edit).toString('base64'),
  }))
);
const output = `${JSON.stringify(
  {
    version: 1,
    stateRoot: compressKnowledgeImageV5(canonical).stateRoot,
    canonical: canonical.toString('base64'),
    noncanonical,
  },
  null,
  2
)}\n`;

if (process.argv.includes('--check')) {
  if (readFileSync(outPath, 'utf8') !== output) {
    console.error(`${outPath} is stale. Run this script without --check.`);
    process.exit(1);
  }
  console.log(`${noncanonical.length} noncanonical VQF-1 bodies are current.`);
} else {
  writeFileSync(outPath, output);
  console.log(`Wrote ${noncanonical.length} noncanonical VQF-1 bodies.`);
}
