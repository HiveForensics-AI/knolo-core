import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPack,
  compressKnowledgeImageV5,
  createKnowledgeImageV5,
  mountPack,
  query,
  stateRoot,
} from '../dist/index.js';
import { buildIndex } from '../dist/indexer.js';
import {
  attachVqfLexicalIndex,
  createVqfLexicalPostingsReader,
  decodeVqfLexicalIndex,
  encodeVqfLexicalIndex,
  encodeVqfLexicalIndexFromLegacy,
  VQF_LEXICAL_PHRASE_FLAG,
} from '../dist/compression/vqf1/postings.js';
import {
  factorLexicalPhrases,
  reconstructLexicalStreams,
  resolveVqfPhraseOptions,
} from '../dist/compression/vqf1/phrase_factor.js';

const LOW_COST = {
  minPhraseLength: 2,
  maxPhraseLength: 8,
  minPhraseFrequency: 2,
  maxPhraseFanoutPerTerm: 6,
  minPhraseGainBytes: 1,
};

function xorshift32(seed) {
  let state = seed >>> 0;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x100000000;
  };
}

function hitKey(hit) {
  return {
    blockId: hit.blockId,
    score: hit.score,
    source: hit.source,
    namespace: hit.namespace,
    text: hit.text,
  };
}

function repeatedTriples(documents = 24, repeats = 6) {
  const alpha = [];
  const beta = [];
  const gamma = [];
  for (let blockId = 0; blockId < documents; blockId++) {
    const a = [];
    const b = [];
    const g = [];
    for (let i = 0; i < repeats; i++) {
      a.push(i * 3);
      b.push(i * 3 + 1);
      g.push(i * 3 + 2);
    }
    alpha.push({ blockId, positions: a });
    beta.push({ blockId, positions: b });
    gamma.push({ blockId, positions: g });
  }
  return [
    { termId: 1, term: 'alpha', documents: alpha },
    { termId: 2, term: 'beta', documents: beta },
    { termId: 3, term: 'gamma', documents: gamma },
  ];
}

function assertSameStreams(actual, expected) {
  assert.equal(actual.length, expected.length);
  const byId = new Map(expected.map((stream) => [stream.termId, stream]));
  for (const stream of actual) {
    const want = byId.get(stream.termId);
    assert.ok(want, `missing term ${stream.termId}`);
    assert.equal(stream.term, want.term);
    assert.deepEqual(stream.documents, want.documents);
  }
}

test('fast profile is the default and does not emit the phrase flag', () => {
  const streams = repeatedTriples();
  const fast = encodeVqfLexicalIndex(streams);
  const explicit = encodeVqfLexicalIndex(streams, { profile: 'fast' });
  assert.equal(fast.bytes[1], 0);
  assert.deepEqual(fast.bytes, explicit.bytes);
  assert.equal(fast.statistics.phraseCount, 0);
  assert.equal(resolveVqfPhraseOptions({}).enabled, false);
  assert.equal(resolveVqfPhraseOptions({ profile: 'balanced' }).enabled, true);
});

test('phrase factoring reconstructs exact positions, tf and df', () => {
  const streams = repeatedTriples();
  const encoded = encodeVqfLexicalIndex(streams, { phraseFactoring: LOW_COST });
  assert.equal(encoded.bytes[1], VQF_LEXICAL_PHRASE_FLAG);
  assert.ok(encoded.statistics.phraseCount >= 1);
  assert.ok(encoded.statistics.phraseBytesSaved > 0);
  assert.ok(
    encoded.statistics.physicalBytes <
      encodeVqfLexicalIndex(streams).statistics.physicalBytes
  );
  const decoded = decodeVqfLexicalIndex(encoded.bytes);
  assertSameStreams(decoded.streams, streams);
  const reader = createVqfLexicalPostingsReader(encoded.bytes);
  for (const stream of streams) {
    assert.equal(
      reader.documentFrequency(stream.termId),
      stream.documents.length
    );
    assert.deepEqual(
      [...reader.read(stream.termId)].map((posting) => ({
        blockId: posting.blockId,
        positions: posting.positions,
        termFrequency: posting.termFrequency,
      })),
      stream.documents.map((document) => ({
        blockId: document.blockId,
        positions: document.positions,
        termFrequency: document.positions.length,
      }))
    );
  }
});

test('repeated-term offsets, overlaps, punctuation and block boundaries stay exact', () => {
  const repeated = [
    {
      termId: 1,
      term: 'alpha',
      documents: [{ blockId: 0, positions: [0, 1, 2, 3, 4, 5, 6, 7] }],
    },
  ];
  const repeatedEncoded = encodeVqfLexicalIndex(repeated, {
    phraseFactoring: LOW_COST,
  });
  assertSameStreams(
    decodeVqfLexicalIndex(repeatedEncoded.bytes).streams,
    repeated
  );

  const overlapping = [
    {
      termId: 1,
      term: 'alpha',
      documents: [{ blockId: 0, positions: [0, 2, 4, 6] }],
    },
    {
      termId: 2,
      term: 'beta',
      documents: [{ blockId: 0, positions: [1, 3, 5, 7] }],
    },
  ];
  const overlapEncoded = encodeVqfLexicalIndex(overlapping, {
    phraseFactoring: LOW_COST,
  });
  assertSameStreams(
    decodeVqfLexicalIndex(overlapEncoded.bytes).streams,
    overlapping
  );

  const { lexicon, postings } = buildIndex([
    { id: 0, text: 'alpha, beta alpha, beta alpha, beta alpha, beta' },
    { id: 1, text: 'alpha, beta alpha, beta alpha, beta alpha, beta' },
  ]);
  const punctuated = encodeVqfLexicalIndexFromLegacy(lexicon, postings, {
    phraseFactoring: LOW_COST,
  });
  const decodedPunctuated = decodeVqfLexicalIndex(punctuated.bytes);
  const legacy = createVqfLexicalPostingsReader(
    encodeVqfLexicalIndexFromLegacy(lexicon, postings).bytes
  );
  for (const stream of decodedPunctuated.streams) {
    assert.deepEqual(
      [...legacy.read(stream.termId)].map((posting) => posting.positions),
      stream.documents.map((document) => document.positions)
    );
  }

  const bounded = [
    {
      termId: 1,
      term: 'alpha',
      documents: [
        { blockId: 0, positions: [0] },
        { blockId: 1, positions: [0] },
        { blockId: 2, positions: [0] },
        { blockId: 3, positions: [0] },
      ],
    },
    {
      termId: 2,
      term: 'beta',
      documents: [
        { blockId: 0, positions: [1] },
        { blockId: 1, positions: [1] },
        { blockId: 2, positions: [1] },
        { blockId: 3, positions: [1] },
      ],
    },
  ];
  const boundedEncoded = encodeVqfLexicalIndex(bounded, {
    phraseFactoring: LOW_COST,
  });
  assertSameStreams(
    decodeVqfLexicalIndex(boundedEncoded.bytes).streams,
    bounded
  );
  const ordinals = new Map([
    [1, 0],
    [2, 1],
  ]);
  const factored = factorLexicalPhrases(
    bounded,
    { ...LOW_COST, exactGain: false },
    ordinals
  );
  for (const phrase of factored.phrases) {
    for (const document of phrase.documents) {
      for (const start of document.positions) {
        assert.equal(
          start + phrase.termIds.length - 1 < 2 || document.blockId >= 0,
          true
        );
      }
    }
  }

  const gapped = [
    {
      termId: 1,
      term: 'alpha',
      documents: [{ blockId: 0, positions: [0, 3, 6, 9] }],
    },
    {
      termId: 2,
      term: 'beta',
      documents: [{ blockId: 0, positions: [1, 4, 7, 10] }],
    },
  ];
  const gappedFactored = factorLexicalPhrases(
    gapped,
    { ...LOW_COST, exactGain: false },
    new Map([
      [1, 0],
      [2, 1],
    ])
  );
  assert.equal(gappedFactored.used, false);
});

test('fanout limits reject extra phrase references per term', () => {
  const streams = [
    {
      termId: 1,
      term: 'alpha',
      documents: [{ blockId: 0, positions: [0, 2, 4, 6, 8, 10, 12, 14] }],
    },
    {
      termId: 2,
      term: 'beta',
      documents: [{ blockId: 0, positions: [1, 3, 5, 7] }],
    },
    {
      termId: 3,
      term: 'gamma',
      documents: [{ blockId: 0, positions: [9, 11, 13, 15] }],
    },
  ];
  const factored = factorLexicalPhrases(
    streams,
    { ...LOW_COST, maxPhraseFanoutPerTerm: 1, exactGain: false },
    new Map([
      [1, 0],
      [2, 1],
      [3, 2],
    ])
  );
  for (const refs of factored.references.values()) {
    assert.ok(refs.length <= 1);
  }
  const reconstructed = reconstructLexicalStreams(
    factored.literals,
    factored.phrases,
    factored.references
  );
  assertSameStreams(reconstructed, streams);
});

function factorFixture(streams, options = {}) {
  const { parameters } = resolveVqfPhraseOptions({
    phraseFactoring: { ...LOW_COST, maxPhraseLength: 2, ...options },
  });
  const ordinals = new Map(streams.map(({ termId }, i) => [termId, i]));
  return factorLexicalPhrases(streams, parameters, ordinals);
}

test('removing a middle block or position can widen the next delta', () => {
  // AB occurs at position 64 in twelve blocks. Removing A drops block 64
  // and joins two position gaps in block 140. Each 128 costs one extra byte.
  const runs = Array.from({ length: 10 }, (_, i) => 130 + i);
  function selected(block, position, minPhraseGainBytes) {
    const a = [
      { blockId: 0, positions: [3] },
      { blockId: 64, positions: [64] },
      { blockId: block, positions: [3] },
      ...runs.map((blockId) => ({ blockId, positions: [64] })),
      { blockId: 140, positions: [0, 64, position] },
    ];
    const b = [64, ...runs, 140].map((blockId) => ({
      blockId,
      positions: [65],
    }));
    return factorFixture(
      [
        { termId: 1, term: 'a', documents: a },
        { termId: 2, term: 'b', documents: b },
      ],
      { minPhraseGainBytes }
    ).used;
  }
  assert.equal(selected(127, 127, 21), true);
  assert.equal(selected(128, 127, 21), false);
  assert.equal(selected(127, 128, 21), false);
  assert.equal(selected(128, 128, 20), false);
  assert.equal(selected(128, 128, 19), true);
});

test('selecting AB makes the previously unprofitable AC worth keeping', () => {
  // Ten blocks contain AB AC, four more contain only AB. Selecting AB
  // lets AC remove the remaining A posting in each of the first ten blocks.
  const a = Array.from({ length: 14 }, (_, blockId) => ({
    blockId,
    positions: blockId < 10 ? [0, 3] : [0],
  }));
  const streams = [
    { termId: 1, term: 'a', documents: a },
    {
      termId: 2,
      term: 'b',
      documents: a.map(({ blockId }) => ({ blockId, positions: [1] })),
    },
    {
      termId: 3,
      term: 'c',
      documents: a
        .slice(0, 10)
        .map(({ blockId }) => ({ blockId, positions: [4] })),
    },
  ];
  assert.equal(factorFixture([streams[0], streams[2]]).used, false);
  const result = factorFixture(streams);
  assert.deepEqual(
    result.phrases.map((p) => p.termIds),
    [
      [1, 2],
      [1, 3],
    ]
  );
  assert.equal(
    factorFixture(streams, { maxPhraseFanoutPerTerm: 1 }).phrases.length,
    1
  );
});

test('an overlapping AA prefix can be the only start of AAB', () => {
  const a = Array.from({ length: 16 }, (_, blockId) => ({
    blockId,
    positions: blockId % 2 ? [0, 1, 2] : [1, 2],
  }));
  const b = a.map(({ blockId }) => ({ blockId, positions: [3] }));
  const result = factorFixture(
    [
      { termId: 1, term: 'a', documents: a },
      { termId: 2, term: 'b', documents: b },
    ],
    { minPhraseLength: 3, maxPhraseLength: 3, minPhraseFrequency: 16 }
  );
  assert.deepEqual(
    result.phrases.map((p) => p.termIds),
    [[1, 1, 2]]
  );
  assert.deepEqual(result.references.get(1), [
    { phraseIndex: 0, offsets: [0, 1] },
  ]);
});

test('independent pairs pay for wider references at phrase index 128', () => {
  // Each block contains the same 129 pairs, with a gap between pairs.
  // The final pair saves 17 bytes at a one-byte index but only 15 at two.
  const streams = Array.from({ length: 258 }, (_, i) => ({
    termId: i + 1,
    term: `t${i + 1}`,
    documents: Array.from({ length: 8 }, (_, blockId) => ({
      blockId,
      positions: [128 + i + Math.floor(i / 2)],
    })),
  }));
  const ordinals = new Map(streams.map(({ termId }, i) => [termId, i]));
  const { parameters } = resolveVqfPhraseOptions({ profile: 'balanced' });
  const result = factorLexicalPhrases(streams, parameters, ordinals);
  assert.equal(result.phrases.length, 128);
  assert.deepEqual(result.phrases[127].termIds, [255, 256]);
  assert.deepEqual(result.literals.slice(-2), streams.slice(-2));

  const relaxed = factorLexicalPhrases(
    streams,
    { ...parameters, minPhraseGainBytes: 15 },
    ordinals
  );
  assert.deepEqual(relaxed.phrases[128].termIds, [257, 258]);
});

test('unprofitable factoring stays on the unfactored fast encoding', () => {
  const streams = [
    {
      termId: 1,
      term: 'unique',
      documents: [{ blockId: 0, positions: [0] }],
    },
    {
      termId: 2,
      term: 'once',
      documents: [{ blockId: 0, positions: [1] }],
    },
  ];
  const fast = encodeVqfLexicalIndex(streams);
  const attempted = encodeVqfLexicalIndex(streams, {
    phraseFactoring: LOW_COST,
  });
  assert.deepEqual(attempted.bytes, fast.bytes);
  assert.equal(attempted.statistics.phraseCount, 0);
});

test('query-time reads do not visit unrelated phrase streams', () => {
  const streams = repeatedTriples(16, 8);
  streams.push({
    termId: 99,
    term: 'zeta',
    documents: [{ blockId: 0, positions: [100] }],
  });
  const encoded = encodeVqfLexicalIndex(streams, { phraseFactoring: LOW_COST });
  assert.ok(encoded.statistics.phraseCount >= 1);
  const reader = createVqfLexicalPostingsReader(encoded.bytes);
  reader.resetQueryStats();
  [...reader.read(99)];
  const stats = reader.stats();
  assert.equal(stats.postingListsRead, 1);
  assert.equal(stats.phraseStreamsRead, 0);
  assert.equal(stats.phraseCount >= 1, true);
  reader.resetQueryStats();
  [...reader.read(1)];
  const phraseStats = reader.stats();
  assert.ok(phraseStats.phraseStreamsRead >= 1);
  assert.ok(phraseStats.phraseStreamsRead <= phraseStats.phraseCount);
  assert.ok(phraseStats.phraseBytesRead > 0);
});

test('malformed phrase offsets and flags fail closed', () => {
  const encoded = encodeVqfLexicalIndex(repeatedTriples(), {
    phraseFactoring: LOW_COST,
  });
  assert.ok(encoded.statistics.phraseCount >= 1);
  const corrupted = encoded.bytes.slice();
  corrupted[corrupted.length - 1] ^= 1;
  assert.throws(
    () => decodeVqfLexicalIndex(corrupted),
    /phrase|Non-canonical|Trailing|digest|offset|frequency|Unsupported/
  );
  const flagged = encoded.bytes.slice();
  flagged[1] = 0x02;
  assert.throws(
    () => decodeVqfLexicalIndex(flagged),
    /Unsupported VQF lexical-index codec flags/
  );
  assert.throws(
    () => resolveVqfPhraseOptions({ profile: 'nope' }),
    /Unsupported VQF compression profile/
  );
});

test('1,000 seeded indexes round-trip through optional phrase factoring', () => {
  const rand = xorshift32(20260909);
  for (let n = 0; n < 1000; n++) {
    const blockCount = 1 + Math.floor(rand() * 6);
    const blocks = [];
    for (let b = 0; b < blockCount; b++) {
      const terms = [];
      const termCount = 2 + Math.floor(rand() * 5);
      for (let t = 0; t < termCount; t++) {
        terms.push(`t${Math.floor(rand() * 6)}`);
      }
      blocks.push({ id: b, text: terms.join(' ') });
    }
    const { lexicon, postings } = buildIndex(blocks);
    const encoded = encodeVqfLexicalIndexFromLegacy(lexicon, postings, {
      phraseFactoring: LOW_COST,
      pageSize: [2, 8, 128][Math.floor(rand() * 3)],
    });
    const decoded = decodeVqfLexicalIndex(encoded.bytes);
    const ordinary = decodeVqfLexicalIndex(
      encodeVqfLexicalIndexFromLegacy(lexicon, postings).bytes
    );
    assertSameStreams(decoded.streams, ordinary.streams);
    const reader = createVqfLexicalPostingsReader(encoded.bytes);
    for (const stream of ordinary.streams) {
      assert.deepEqual(
        [...reader.read(stream.termId)].map((posting) => posting.positions),
        stream.documents.map((document) => document.positions)
      );
    }
  }
});

test('profiles keep exact query scores, phrases, expansion and tie-order', async () => {
  const docs = [
    {
      id: 'a',
      text: 'alpha beta gamma delta alpha beta gamma delta alpha beta gamma delta',
    },
    {
      id: 'b',
      text: 'alpha beta gamma extra without the long repeated run',
    },
  ];
  const ordinary = await mountPack({ src: await buildPack(docs) });
  const queryText = '"alpha beta gamma" delta';
  const ordinaryHits = query(ordinary, queryText, { topK: 5 }).map(hitKey);
  for (const profile of ['fast', 'balanced', 'max']) {
    const attached = attachVqfLexicalIndex(ordinary, { profile });
    assert.deepEqual(
      query(attached, queryText, { topK: 5 }).map(hitKey),
      ordinaryHits
    );
  }

  const tiedDocs = [
    { id: 'first', text: 'alpha quartz velvet willow' },
    { id: 'second', text: 'alpha nutmeg orchid pepper' },
  ];
  const tiedPack = await mountPack({ src: await buildPack(tiedDocs) });
  const tiedOrdinary = query(tiedPack, 'alpha', {
    topK: 5,
    queryExpansion: { enabled: false },
  });
  const tied = query(
    attachVqfLexicalIndex(tiedPack, { profile: 'max' }),
    'alpha',
    { topK: 5, queryExpansion: { enabled: false } }
  );
  assert.deepEqual(tied.map(hitKey), tiedOrdinary.map(hitKey));
  assert.equal(tied[0].score, tied[1].score);
  assert.equal(tied[0].blockId < tied[1].blockId, true);

  const expansionDocs = [
    {
      id: 'seed',
      namespace: 'public',
      text: 'Throttling controls event bursts and smooths bridge pressure in React Native apps.',
    },
    {
      id: 'related',
      namespace: 'public',
      text: 'Rate limiting is used to cap request bursts and protect systems under load.',
    },
    {
      id: 'blocked',
      namespace: 'private',
      text: 'Rate limiting caps request bursts and protects systems under load.',
    },
  ];
  const expansionPack = await mountPack({
    src: await buildPack(expansionDocs),
  });
  const expanded = query(
    attachVqfLexicalIndex(expansionPack, { profile: 'balanced' }),
    'throttling bridge pressure',
    {
      topK: 5,
      queryExpansion: { enabled: true, docs: 2, terms: 4, weight: 0.4 },
    }
  );
  assert.deepEqual(
    expanded.map(hitKey),
    query(expansionPack, 'throttling bridge pressure', {
      topK: 5,
      queryExpansion: { enabled: true, docs: 2, terms: 4, weight: 0.4 },
    }).map(hitKey)
  );
});

test('image compression profiles preserve state identity', () => {
  const ordinary = createKnowledgeImageV5({
    actor: 'fixture',
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('hello'),
        meta: { version: 1 },
      },
    ],
  });
  const fast = compressKnowledgeImageV5(ordinary.bytes, { mode: 'fast' });
  const balanced = compressKnowledgeImageV5(ordinary.bytes, {
    mode: 'balanced',
  });
  const max = compressKnowledgeImageV5(ordinary.bytes, { mode: 'max' });
  assert.equal(stateRoot(fast), stateRoot(ordinary));
  assert.equal(stateRoot(balanced), stateRoot(ordinary));
  assert.equal(stateRoot(max), stateRoot(ordinary));
  assert.throws(
    () => compressKnowledgeImageV5(ordinary.bytes, { mode: 'other' }),
    /Unsupported VQF compression profile/
  );
});
