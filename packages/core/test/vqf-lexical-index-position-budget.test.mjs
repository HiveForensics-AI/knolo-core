import assert from 'node:assert/strict';
import test from 'node:test';
import { digestBytes, digestDomain } from '../dist/index.js';
import { VqfByteWriter } from '../dist/compression/vqf1/byte_writer.js';
import { encodeFrontCodedPage } from '../dist/compression/vqf1/lexicon.js';
import {
  decodeVqfLexicalIndex,
  encodeVqfLexicalIndex,
} from '../dist/compression/vqf1/postings.js';

const encoder = new TextEncoder();

function writeLengthDelimited(writer, bytes) {
  writer.writeUVarint(bytes.length);
  writer.writeBytes(bytes);
}

function postingList(documents) {
  const writer = new VqfByteWriter();
  writer.writeUVarint(documents.length);
  let previousBlock = -1;
  for (const { blockId, positions } of documents) {
    writer.writeUVarint(
      previousBlock < 0 ? blockId + 1 : blockId - previousBlock
    );
    writer.writeUVarint(positions.length);
    let previous = -1;
    for (const position of positions) {
      writer.writeUVarint(previous < 0 ? position + 1 : position - previous);
      previous = position;
    }
    previousBlock = blockId;
  }
  return writer.finish();
}

// Hand-built lexical index body. `terms` must already be in UTF-8 byte order;
// each term may declare a documentFrequency that differs from its list.
function lexicalIndexBody(terms, phrase) {
  const writer = new VqfByteWriter();
  writer.writeByte(1);
  writer.writeByte(phrase ? 1 : 0);
  writer.writeUVarint(128);
  writer.writeUVarint(512 * 1024 * 1024);
  writer.writeUVarint(terms.length);
  writer.writeUVarint(1);
  const page = encodeFrontCodedPage(
    terms.map((entry) => entry.term),
    1024 * 1024
  );
  writeLengthDelimited(writer, encoder.encode(terms[0].term));
  writer.writeUVarint(0);
  writer.writeUVarint(page.length);
  writeLengthDelimited(writer, page);
  for (const entry of terms) writer.writeUVarint(entry.termId);
  const lists = terms.map((entry) => postingList(entry.documents));
  let offset = 0;
  terms.forEach((entry, i) => {
    writer.writeUVarint(entry.termId);
    writer.writeUVarint(offset);
    writer.writeUVarint(lists[i].length);
    writer.writeUVarint(entry.documentFrequency ?? entry.documents.length);
    offset += lists[i].length;
  });
  const stream = new Uint8Array(offset);
  offset = 0;
  for (const list of lists) {
    stream.set(list, offset);
    offset += list.length;
  }
  writer.writeUVarint(1);
  writer.writeUVarint(0);
  writer.writeUVarint(terms.length - 1);
  writer.writeUVarint(0);
  writer.writeUVarint(stream.length);
  writer.writeBytes(digestBytes(digestDomain('vqf-microblock', stream)));
  writeLengthDelimited(writer, stream);
  if (phrase) {
    const length = phrase.offsets.length;
    writer.writeUVarint(length);
    writer.writeUVarint(length);
    writer.writeUVarint(1);
    writer.writeUVarint(1);
    writer.writeUVarint(1);
    writer.writeByte(0);
    writer.writeUVarint(1);
    const list = postingList(phrase.documents);
    writer.writeUVarint(length);
    for (let i = 0; i < length; i++) writer.writeUVarint(0);
    writer.writeUVarint(0);
    writer.writeUVarint(list.length);
    writer.writeUVarint(phrase.documents.length);
    writeLengthDelimited(writer, list);
    terms.forEach((_, ordinal) => {
      if (ordinal !== 0) {
        writer.writeUVarint(0);
        return;
      }
      writer.writeUVarint(1);
      writer.writeUVarint(0);
      writer.writeUVarint(length);
      for (const value of phrase.offsets) writer.writeUVarint(value);
    });
  }
  return writer.finish();
}

// A 64-term phrase made of one repeated term: each stored start becomes 64
// positions of that term once phrase references are merged.
function repeatedPhrase(starts) {
  return {
    offsets: Array.from({ length: 64 }, (_, i) => i),
    documents: [
      {
        blockId: 0,
        positions: Array.from({ length: starts }, (_, i) => i * 64),
      },
    ],
  };
}

const positions = (count) => Array.from({ length: count }, (_, i) => i);

test('VQF lexical decoding enforces maxPositions across literal posting lists', () => {
  const body = lexicalIndexBody([
    {
      term: 'a',
      termId: 1,
      documents: [{ blockId: 0, positions: positions(600) }],
    },
    {
      term: 'b',
      termId: 2,
      documents: [{ blockId: 1, positions: positions(600) }],
      documentFrequency: 2,
    },
  ]);
  assert.throws(
    () => decodeVqfLexicalIndex(body, { limits: { maxPositions: 1000 } }),
    RangeError
  );
});

test('VQF lexical decoding charges phrase expansion before merging it', () => {
  // 100 stored starts expand to 6,400 positions; the frequency mismatch is
  // only reachable after that expansion has been materialized.
  const body = lexicalIndexBody(
    [{ term: 'a', termId: 1, documents: [], documentFrequency: 2 }],
    repeatedPhrase(100)
  );
  assert.throws(
    () => decodeVqfLexicalIndex(body, { limits: { maxPositions: 1000 } }),
    /VQF lexical index exceeds the position limit/
  );
});

test('VQF lexical decoding rejects phrase expansion past the default limit', () => {
  // About 260 KiB of phrase starts would expand past 16,777,216 positions.
  const body = lexicalIndexBody(
    [{ term: 'a', termId: 1, documents: [], documentFrequency: 1 }],
    repeatedPhrase(262_200)
  );
  assert.ok(body.length < 300 * 1024);
  assert.throws(
    () => decodeVqfLexicalIndex(body),
    /VQF lexical index exceeds the position limit/
  );
});

test('VQF lexical decoding still accepts phrase-factored indexes at the limit', () => {
  const tokens = ['alpha', 'beta', 'gamma', 'delta'];
  const streams = tokens.map((term, i) => ({
    termId: i + 1,
    term,
    documents: Array.from({ length: 8 }, (_, blockId) => ({
      blockId,
      positions: [i, i + 4, i + 8, i + 12],
    })),
  }));
  const encoded = encodeVqfLexicalIndex(streams, { profile: 'max' });
  assert.ok(encoded.statistics.phraseCount > 0);
  const total = encoded.statistics.positionCount;
  const decoded = decodeVqfLexicalIndex(encoded.bytes, {
    limits: { maxPositions: total },
  });
  assert.deepEqual(decoded.streams, encoded.streams);
  assert.throws(
    () =>
      decodeVqfLexicalIndex(encoded.bytes, {
        limits: { maxPositions: total - 1 },
      }),
    RangeError
  );
});
