import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack, mountPack, query, serializePackV4 } from '../dist/index.js';
import { buildIndex } from '../dist/indexer.js';
import { tokenize } from '../dist/tokenize.js';
import {
  createLegacyLexicalPostingsReader,
  toOffsetLexicalPostings,
} from '../dist/compression/vqf1/lexical_postings.js';
import { attachVqfLexicalIndex } from '../dist/compression/vqf1/postings.js';

const DOCS = [
  { id: 'brew', text: 'Cold brew steeps overnight.' },
  { id: 'milk', text: 'Cold milk foams well, warm milk does not.' },
  { id: 'rinse', text: 'Rinse the filter with cold water.' },
];
const OLD_VERSIONS = [
  { version: 1, writer: '0.1.4' },
  { version: 2, writer: '0.2.3' },
  { version: 3, writer: '0.3.0 to 3.2.2' },
];

// Stored form of the old writers: positions as they are, and before pack
// version 3 also block ids as they are.
function oldPostings(blocks, offsetBlockIds) {
  const out = [];
  const current = createLegacyLexicalPostingsReader(
    buildIndex(blocks).postings
  );
  for (const termId of current.termIds()) {
    out.push(termId);
    for (const { blockId, positions } of current.read(termId)) {
      out.push(offsetBlockIds ? blockId + 1 : blockId, ...positions, 0);
    }
    out.push(0);
  }
  return Uint32Array.from(out);
}

// Writes the same bytes as buildPack() of the published old versions. Versions
// 3.1.2 to 3.2.2 only add an empty claim graph at the end.
function oldPack(version) {
  const blocks = DOCS.map(({ text }, id) => ({ id, text }));
  const lens = DOCS.map(({ text }) => tokenize(text).length);
  const { lexicon } = buildIndex(blocks);
  const stats = { docs: 3, blocks: 3, terms: lexicon.length };
  if (version > 1) stats.avgBlockLen = lens.reduce((a, b) => a + b, 0) / 3;
  const stored = DOCS.map(({ id, text }, i) => {
    if (version === 1) return text;
    const block = { text, heading: null, docId: id };
    return version === 2 ? block : { ...block, namespace: null, len: lens[i] };
  });
  const section = (bytes, length = bytes.byteLength) => {
    const size = Buffer.alloc(4);
    size.writeUInt32LE(length);
    return [size, bytes];
  };
  const json = (value) => section(Buffer.from(JSON.stringify(value)));
  const postings = oldPostings(blocks, version >= 3);
  return new Uint8Array(
    Buffer.concat([
      ...json({ version, stats }),
      ...json(lexicon),
      ...section(Buffer.from(postings.buffer), postings.length),
      ...json(stored),
    ])
  );
}

function wordsOf(docs) {
  return new Set(docs.flatMap(({ text }) => tokenize(text).map((t) => t.term)));
}

function assertAnswers(pack) {
  for (const word of wordsOf(DOCS)) {
    const expected = DOCS.filter(({ text }) => wordsOf([{ text }]).has(word));
    const hits = query(pack, word, { queryExpansion: { enabled: false } });
    assert.deepEqual(
      hits.map((hit) => hit.text).sort(),
      expected.map(({ text }) => text).sort(),
      word
    );
  }
  const phrase = query(pack, '"cold water"');
  assert.deepEqual(
    phrase.map((hit) => hit.text),
    [DOCS[2].text]
  );
}

for (const { version, writer } of OLD_VERSIONS) {
  test(`a version ${version} pack written by ${writer} finds every word`, async () => {
    const pack = await mountPack({ src: oldPack(version) });
    assert.equal(pack.meta.version, version);
    assertAnswers(pack);
    assertAnswers(attachVqfLexicalIndex(pack));
  });

  test(`a version ${version} pack written by ${writer} migrates to V4 postings of today`, async () => {
    const pack = await mountPack({ src: oldPack(version) });
    const before = Array.from(pack.postings);
    const migrated = await mountPack({ src: serializePackV4(pack, DOCS) });
    const rebuilt = await mountPack({ src: await buildPack(DOCS) });
    assert.deepEqual([...migrated.lexicon], [...rebuilt.lexicon]);
    assert.deepEqual(migrated.postings, rebuilt.postings);
    assertAnswers(migrated);
    assert.deepEqual(Array.from(pack.postings), before);
  });
}

test('old and current postings of the same blocks are read as the same lists', () => {
  let state = 20261225;
  const next = (limit) => {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    return (state >>> 16) % limit;
  };
  const read = (postings, offsetBlockIds) => {
    const reader = createLegacyLexicalPostingsReader(postings, {
      offsetBlockIds,
    });
    return Array.from(reader.termIds(), (id) => [id, [...reader.read(id)]]);
  };
  for (let round = 0; round < 300; round++) {
    const blocks = Array.from({ length: 1 + next(6) }, (_, id) => ({
      id,
      text: Array.from({ length: next(6) }, () => `w${next(5)}`).join(' '),
    }));
    const { postings } = buildIndex(blocks);
    const expected = read(postings, true);
    for (const offsetBlockIds of [true, false]) {
      const old = oldPostings(blocks, offsetBlockIds);
      assert.deepEqual(read(old, offsetBlockIds), expected);
      assert.deepEqual(
        toOffsetLexicalPostings(old, { offsetBlockIds }),
        postings
      );
    }
    assert.equal(toOffsetLexicalPostings(postings), postings);
  }
});

test('a V4 pack that an earlier migration filled with version 2 postings is readable', async () => {
  const { postings } = await mountPack({ src: oldPack(2) });
  const current = await mountPack({ src: await buildPack(DOCS) });
  assertAnswers({ ...current, postings });
});

test('damaged old postings are still refused', () => {
  const blocks = DOCS.map(({ text }, id) => ({ id, text }));
  for (const offsetBlockIds of [true, false]) {
    const old = oldPostings(blocks, offsetBlockIds);
    assert.throws(
      () =>
        createLegacyLexicalPostingsReader(old.slice(0, -1), { offsetBlockIds }),
      /Truncated V4 postings/
    );
    assert.throws(
      () =>
        createLegacyLexicalPostingsReader(Uint32Array.from([...old, ...old]), {
          offsetBlockIds,
        }),
      /Duplicate V4 posting term/
    );
  }
});
