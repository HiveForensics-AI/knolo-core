import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createLegacyLexicalPostingsReader,
  encodeLegacyLexicalPostings,
} from '../dist/compression/vqf1/lexical_postings.js';

function referenceDecode(postings, offsetBlockIds = true) {
  let first = 0;
  while (first < postings.length && postings[first] === 0) first++;
  const rawBlockIds = !offsetBlockIds || postings[first + 1] === 0;
  const rawPositions = postings[first + 2] === 0;
  const terms = new Map();
  let i = 0;
  let constructionIntegers = 0;
  let documentPostingCount = 0;
  let positionCount = 0;
  while (i < postings.length) {
    const termId = postings[i++];
    constructionIntegers++;
    if (termId === 0) continue;
    const docs = [];
    while (true) {
      const encodedBid = postings[i++];
      constructionIntegers++;
      if (encodedBid === 0 && !(rawBlockIds && docs.length === 0)) break;
      const blockId = rawBlockIds ? encodedBid : encodedBid - 1;
      const positions = [];
      while (true) {
        const encodedPos = postings[i++];
        constructionIntegers++;
        if (encodedPos === 0 && !(rawPositions && positions.length === 0)) {
          break;
        }
        positions.push(rawPositions ? encodedPos : encodedPos - 1);
      }
      docs.push({ blockId, positions });
      documentPostingCount++;
      positionCount += positions.length;
    }
    terms.set(termId, { order: terms.size, docs });
  }
  return {
    terms,
    stats: {
      termCount: terms.size,
      documentPostingCount,
      positionCount,
      constructionIntegers,
    },
  };
}

function makePrng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state;
  };
}

test('compact legacy postings reader matches reference across randomized streams', () => {
  const next = makePrng(0x5eed1234);
  const streams = [];
  for (let t = 1; t <= 400; t++) {
    const docCount = 1 + (next() % 8);
    const documents = [];
    let blockId = next() % 5;
    for (let d = 0; d < docCount; d++) {
      const posCount = 1 + (next() % 10);
      const positions = [];
      let pos = d === 0 && t === 1 ? 0 : next() % 4;
      for (let p = 0; p < posCount; p++) {
        positions.push(pos);
        pos += 1 + (next() % 5);
      }
      documents.push({ blockId, positions });
      blockId += 1 + (next() % 7);
    }
    streams.push({ termId: t * 3, documents });
  }

  const encoded = encodeLegacyLexicalPostings(streams);
  const ref = referenceDecode(encoded, true);
  const reader = createLegacyLexicalPostingsReader(encoded);

  assert.deepEqual(Array.from(reader.termIds()), Array.from(ref.terms.keys()));
  const st = reader.stats();
  assert.equal(st.termCount, ref.stats.termCount);
  assert.equal(st.documentPostingCount, ref.stats.documentPostingCount);
  assert.equal(st.positionCount, ref.stats.positionCount);
  assert.equal(st.constructionIntegers, ref.stats.constructionIntegers);

  let expectedReads = 0;
  let expectedDocs = 0;
  let expectedPosCopied = 0;

  for (const [termId, expected] of ref.terms) {
    assert.equal(reader.hasTerm(termId), true);
    assert.equal(reader.termOrder(termId), expected.order);
    assert.equal(reader.documentFrequency(termId), expected.docs.length);

    const withPos = Array.from(reader.read(termId));
    expectedReads++;
    assert.equal(withPos.length, expected.docs.length);
    for (let i = 0; i < expected.docs.length; i++) {
      assert.equal(withPos[i].blockId, expected.docs[i].blockId);
      assert.deepEqual(withPos[i].positions, expected.docs[i].positions);
      assert.equal(withPos[i].termFrequency, expected.docs[i].positions.length);
      expectedDocs++;
      expectedPosCopied += expected.docs[i].positions.length;
    }

    // Mutating returned positions must not affect subsequent reads.
    if (withPos[0]?.positions.length) {
      withPos[0].positions[0] = 999999;
      const reread = Array.from(reader.read(termId));
      expectedReads++;
      for (const doc of expected.docs) {
        expectedDocs++;
        expectedPosCopied += doc.positions.length;
      }
      assert.equal(reread[0].positions[0], expected.docs[0].positions[0]);
    }

    const withoutPos = Array.from(reader.read(termId, { positions: false }));
    expectedReads++;
    assert.equal(withoutPos.length, expected.docs.length);
    for (let i = 0; i < expected.docs.length; i++) {
      assert.equal(withoutPos[i].blockId, expected.docs[i].blockId);
      assert.deepEqual(withoutPos[i].positions, []);
      assert.equal(
        withoutPos[i].termFrequency,
        expected.docs[i].positions.length
      );
      expectedDocs++;
    }
  }

  assert.equal(reader.hasTerm(999999), false);
  const finalStats = reader.stats();
  assert.equal(finalStats.postingListsRead, expectedReads);
  assert.equal(finalStats.documentsVisited, expectedDocs);
  assert.equal(finalStats.positionsCopied, expectedPosCopied);
  assert.equal(finalStats.missingTermLookups, 1);

  reader.resetQueryStats();
  const afterReset = reader.stats();
  assert.equal(afterReset.postingListsRead, 0);
  assert.equal(afterReset.documentsVisited, 0);
  assert.equal(afterReset.positionsCopied, 0);
  assert.equal(afterReset.termCount, ref.stats.termCount);
});

test('compact legacy postings reader preserves pre-3.2.4 raw positions and pre-0.3.0 raw block ids', () => {
  // Raw block ids (0-based) and raw positions (0-based):
  // term 1 -> block 0: [0, 4], block 2: [0, 7]
  // term 2 -> block 0: [2]
  const raw = Uint32Array.from([
    1, 0, 0, 4, 0, 2, 0, 7, 0, 0,
    2, 0, 2, 0, 0,
  ]);
  const reader = createLegacyLexicalPostingsReader(raw, {
    offsetBlockIds: false,
  });
  assert.deepEqual(Array.from(reader.read(1)), [
    { blockId: 0, positions: [0, 4], termFrequency: 2 },
    { blockId: 2, positions: [0, 7], termFrequency: 2 },
  ]);
  assert.deepEqual(Array.from(reader.read(1, { positions: false })), [
    { blockId: 0, positions: [], termFrequency: 2 },
    { blockId: 2, positions: [], termFrequency: 2 },
  ]);
  assert.deepEqual(Array.from(reader.read(2)), [
    { blockId: 0, positions: [2], termFrequency: 1 },
  ]);
});

test('compact legacy postings reader rejects duplicate terms, truncated streams, and absent terms', () => {
  const dup = Uint32Array.from([1, 1, 1, 0, 0, 1, 2, 1, 0, 0]);
  assert.throws(
    () => createLegacyLexicalPostingsReader(dup),
    /Duplicate V4 posting term/
  );

  const trunc = Uint32Array.from([1, 1, 1]);
  assert.throws(
    () => createLegacyLexicalPostingsReader(trunc),
    /Truncated V4 postings/
  );

  const valid = encodeLegacyLexicalPostings([
    { termId: 7, documents: [{ blockId: 0, positions: [0] }] },
  ]);
  const reader = createLegacyLexicalPostingsReader(valid);
  assert.throws(() => reader.documentFrequency(99), /Absent V4 posting term/);
  assert.throws(() => reader.termOrder(99), /Absent V4 posting term/);
  assert.throws(() => reader.read(99), /Absent V4 posting term/);
});
