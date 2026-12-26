import assert from 'node:assert/strict';
import test from 'node:test';
import {
  factorLexicalPhrases,
  postingListSize,
  reconstructLexicalStreams,
  resolveVqfPhraseOptions,
} from '../dist/compression/vqf1/phrase_factor.js';

function makeCorpusStreams(numDocs, vocabSize) {
  const termIds = new Map();
  const docsByTerm = new Map();
  const phrases = [
    ['knowledge', 'image', 'verification', 'failed'],
    ['durable', 'authority', 'keyring', 'store'],
    ['canonical', 'cbor', 'encoding', 'error'],
    ['policy', 'evaluation', 'returned', 'deny'],
    ['query', 'index', 'segment', 'digest'],
    ['evidence', 'span', 'offset', 'range'],
    ['deterministic', 'replay', 'receipt', 'bundle'],
    ['lexical', 'postings', 'compression', 'profile'],
    ['signed', 'rotation', 'validity', 'window'],
    ['merkle', 'state', 'root', 'mismatch'],
    ['access', 'control', 'principal', 'rule'],
    ['snapshot', 'materialization', 'byte', 'limit'],
  ];
  const getTid = (word) => {
    let id = termIds.get(word);
    if (id === undefined) {
      id = termIds.size + 1;
      termIds.set(word, id);
    }
    return id;
  };
  for (let blockId = 0; blockId < numDocs; blockId += 1) {
    let pos = 0;
    const words = [];
    for (let k = 0; k < 4; k += 1) {
      const phrase = phrases[(blockId + k * 3) % phrases.length];
      words.push(...phrase);
      words.push(
        `ctx${(blockId * 7 + k) % vocabSize}`,
        `item${(blockId + k) % 17}`,
        `v${k}`
      );
    }
    const perTerm = new Map();
    for (const word of words) {
      const tid = getTid(word);
      let arr = perTerm.get(tid);
      if (!arr) {
        arr = [];
        perTerm.set(tid, arr);
      }
      arr.push(pos);
      pos += 1;
    }
    for (const [tid, positions] of perTerm) {
      let list = docsByTerm.get(tid);
      if (!list) {
        list = [];
        docsByTerm.set(tid, list);
      }
      list.push({ blockId, positions });
    }
  }
  const streams = [];
  const ordinals = new Map();
  let ordinal = 0;
  for (const [term, termId] of [...termIds.entries()].sort((a, b) =>
    a[0].localeCompare(b[0])
  )) {
    ordinals.set(termId, ordinal);
    ordinal += 1;
    streams.push({ termId, term, documents: docsByTerm.get(termId) });
  }
  return { streams, ordinals };
}

function varintSize(value) {
  let remaining = value;
  let size = 1;
  while (remaining >= 0x80) {
    remaining = Math.floor(remaining / 0x80);
    size += 1;
  }
  return size;
}

function referenceFactorLexicalPhrases(streams, parameters, termOrdinals) {
  const tokens = new Map();
  for (const stream of streams) {
    for (const doc of stream.documents) {
      let map = tokens.get(doc.blockId);
      if (!map) {
        map = new Map();
        tokens.set(doc.blockId, map);
      }
      for (const pos of doc.positions) map.set(pos, stream.termId);
    }
  }
  const grouped = new Map();
  for (const [blockId, posMap] of [...tokens.entries()].sort(
    (a, b) => a[0] - b[0]
  )) {
    const ordered = [...posMap.keys()].sort((a, b) => a - b);
    let run = [];
    const flush = () => {
      for (
        let len = parameters.minPhraseLength;
        len <= parameters.maxPhraseLength && len <= run.length;
        len += 1
      ) {
        for (let start = 0; start + len <= run.length; start += 1) {
          if (run[start + len - 1].pos !== run[start].pos + len - 1) continue;
          const termIds = run.slice(start, start + len).map((t) => t.termId);
          const key = termIds.join(',');
          let cand = grouped.get(key);
          if (!cand) {
            cand = {
              termIds,
              termOrdinals: termIds.map((id) => termOrdinals.get(id)),
              occurrences: [],
            };
            grouped.set(key, cand);
          }
          cand.occurrences.push({ blockId, start: run[start].pos });
        }
      }
      run = [];
    };
    for (const pos of ordered) {
      const termId = posMap.get(pos);
      if (run.length === 0 || pos === run[run.length - 1].pos + 1) {
        run.push({ pos, termId });
      } else {
        flush();
        run.push({ pos, termId });
      }
    }
    flush();
  }
  const candidates = [...grouped.values()]
    .map((c) => {
      c.occurrences.sort((a, b) =>
        a.blockId === b.blockId ? a.start - b.start : a.blockId - b.blockId
      );
      return c;
    })
    .filter((c) => c.occurrences.length >= parameters.minPhraseFrequency);
  if (candidates.length === 0) {
    return {
      used: false,
      phrases: [],
      references: new Map(),
      literals: streams,
    };
  }
  const literals = new Map(
    streams.map((s) => [
      s.termId,
      s.documents.map((d) => ({
        blockId: d.blockId,
        positions: d.positions.slice(),
      })),
    ])
  );
  const references = new Map();
  const covered = new Map();
  const selected = [];
  const fanout = new Map();
  const nonOverlap = (occs, len) => {
    const out = [];
    const local = new Map();
    for (const o of occs) {
      let hit = false;
      for (let k = 0; k < len; k += 1) {
        if (
          covered.get(o.blockId)?.has(o.start + k) ||
          local.get(o.blockId)?.has(o.start + k)
        ) {
          hit = true;
          break;
        }
      }
      if (hit) continue;
      out.push(o);
      let s = local.get(o.blockId);
      if (!s) {
        s = new Set();
        local.set(o.blockId, s);
      }
      for (let k = 0; k < len; k += 1) s.add(o.start + k);
    }
    return out;
  };
  const asDocs = (occs) => {
    const m = new Map();
    for (const o of occs) {
      const a = m.get(o.blockId);
      if (a) a.push(o.start);
      else m.set(o.blockId, [o.start]);
    }
    return [...m.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([blockId, positions]) => ({
        blockId,
        positions: positions.sort((a, b) => a - b),
      }));
  };
  const refSize = (refs) => {
    let sz = varintSize(refs.length);
    for (const r of refs) {
      sz += varintSize(r.phraseIndex) + varintSize(r.offsets.length);
      for (const o of r.offsets) sz += varintSize(o);
    }
    return sz;
  };
  const rmPos = (docs, cov) => {
    const out = [];
    for (const d of docs) {
      const c = cov.get(d.blockId);
      const pos = c
        ? d.positions.filter((p) => !c.has(p))
        : d.positions.slice();
      if (pos.length > 0) out.push({ blockId: d.blockId, positions: pos });
    }
    return out;
  };
  const covFor = (occs, tid, tids) => {
    const offs = [];
    for (let i = 0; i < tids.length; i += 1) if (tids[i] === tid) offs.push(i);
    const m = new Map();
    for (const o of occs) {
      let s = m.get(o.blockId);
      if (!s) {
        s = new Set();
        m.set(o.blockId, s);
      }
      for (const off of offs) s.add(o.start + off);
    }
    return m;
  };
  const ranked = candidates.map((candidate) => ({
    candidate,
    occurrences: candidate.occurrences,
    gain: 0,
  }));
  while (ranked.length > 0) {
    for (const entry of ranked) {
      entry.occurrences = nonOverlap(
        entry.candidate.occurrences,
        entry.candidate.termIds.length
      );
      const docs = asDocs(entry.occurrences);
      const listBytes = postingListSize(docs);
      let phraseBytes =
        varintSize(entry.candidate.termOrdinals.length) +
        entry.candidate.termOrdinals.reduce((a, b) => a + varintSize(b), 0) +
        varintSize(0) +
        varintSize(listBytes) +
        varintSize(docs.length) +
        listBytes;
      let saved = 0;
      for (const tid of [...new Set(entry.candidate.termIds)]) {
        const cur = literals.get(tid) ?? [];
        const nxt = rmPos(
          cur,
          covFor(entry.occurrences, tid, entry.candidate.termIds)
        );
        saved += postingListSize(cur) - postingListSize(nxt);
        const offs = [];
        for (let i = 0; i < entry.candidate.termIds.length; i += 1) {
          if (entry.candidate.termIds[i] === tid) offs.push(i);
        }
        const curR = references.get(tid) ?? [];
        saved +=
          refSize(curR) -
          refSize([...curR, { phraseIndex: selected.length, offsets: offs }]);
      }
      entry.gain = saved - phraseBytes;
    }
    ranked.sort((l, r) => {
      if (l.gain !== r.gain) return r.gain - l.gain;
      if (l.candidate.termIds.length !== r.candidate.termIds.length) {
        return r.candidate.termIds.length - l.candidate.termIds.length;
      }
      const n = Math.min(
        l.candidate.termOrdinals.length,
        r.candidate.termOrdinals.length
      );
      for (let i = 0; i < n; i += 1) {
        if (l.candidate.termOrdinals[i] !== r.candidate.termOrdinals[i]) {
          return l.candidate.termOrdinals[i] - r.candidate.termOrdinals[i];
        }
      }
      return l.candidate.termIds
        .join(',')
        .localeCompare(r.candidate.termIds.join(','));
    });
    const next = ranked.shift();
    if (!next) break;
    if (next.occurrences.length < parameters.minPhraseFrequency) continue;
    if (next.gain < parameters.minPhraseGainBytes) continue;
    const terms = [...new Set(next.candidate.termIds)];
    if (
      terms.some(
        (t) => (fanout.get(t) ?? 0) + 1 > parameters.maxPhraseFanoutPerTerm
      )
    ) {
      continue;
    }
    const phraseIndex = selected.length;
    selected.push({
      termIds: next.candidate.termIds,
      termOrdinals: next.candidate.termOrdinals,
      documents: asDocs(next.occurrences),
    });
    for (const tid of terms) {
      fanout.set(tid, (fanout.get(tid) ?? 0) + 1);
      const offs = [];
      for (let i = 0; i < next.candidate.termIds.length; i += 1) {
        if (next.candidate.termIds[i] === tid) offs.push(i);
      }
      const refs = references.get(tid) ?? [];
      refs.push({ phraseIndex, offsets: offs });
      references.set(tid, refs);
      literals.set(
        tid,
        rmPos(
          literals.get(tid) ?? [],
          covFor(next.occurrences, tid, next.candidate.termIds)
        )
      );
    }
    for (const o of next.occurrences) {
      let s = covered.get(o.blockId);
      if (!s) {
        s = new Set();
        covered.set(o.blockId, s);
      }
      for (let k = 0; k < next.candidate.termIds.length; k += 1)
        s.add(o.start + k);
    }
  }
  return {
    used: selected.length > 0,
    phrases: selected,
    references,
    literals: streams.map((s) => ({
      termId: s.termId,
      term: s.term,
      documents: literals.get(s.termId) ?? [],
    })),
  };
}

test('indexed phrase factoring matches naive reference across overlaps, repeated terms, and fanout caps', () => {
  const { streams, ordinals } = makeCorpusStreams(24, 16);
  for (const opts of [
    { profile: 'balanced' },
    {
      profile: 'max',
      phraseFactoring: { maxPhraseFanoutPerTerm: 2, minPhraseGainBytes: 1 },
    },
  ]) {
    const { parameters } = resolveVqfPhraseOptions(opts);
    const actual = factorLexicalPhrases(streams, parameters, ordinals);
    const expected = referenceFactorLexicalPhrases(
      streams,
      parameters,
      ordinals
    );
    assert.equal(actual.used, expected.used);
    assert.deepEqual(actual.phrases, expected.phrases);
    assert.deepEqual(actual.literals, expected.literals);
    assert.deepEqual(
      [...actual.references.entries()],
      [...expected.references.entries()]
    );
    assert.deepEqual(
      reconstructLexicalStreams(
        actual.literals,
        actual.phrases,
        actual.references
      ),
      streams
    );
  }
});

test('self-overlapping repeated-term runs match naive reference selection exactly', () => {
  // Block with "a a a a a b a a a b" repeated across blocks exercises repeated-term offsets
  const docs = [];
  for (let b = 0; b < 12; b += 1) {
    docs.push({ blockId: b, a: [0, 1, 2, 3, 4, 6, 7, 8], bPos: [5, 9] });
  }
  const streams = [
    {
      termId: 1,
      term: 'a',
      documents: docs.map((d) => ({ blockId: d.blockId, positions: d.a })),
    },
    {
      termId: 2,
      term: 'b',
      documents: docs.map((d) => ({ blockId: d.blockId, positions: d.bPos })),
    },
  ];
  const ordinals = new Map([
    [1, 0],
    [2, 1],
  ]);
  const { parameters } = resolveVqfPhraseOptions({
    profile: 'max',
    phraseFactoring: {
      minPhraseLength: 2,
      maxPhraseLength: 5,
      minPhraseFrequency: 2,
      minPhraseGainBytes: 1,
    },
  });
  const actual = factorLexicalPhrases(streams, parameters, ordinals);
  const expected = referenceFactorLexicalPhrases(streams, parameters, ordinals);
  assert.deepEqual(actual.phrases, expected.phrases);
  assert.deepEqual(actual.literals, expected.literals);
  assert.deepEqual(
    [...actual.references.entries()],
    [...expected.references.entries()]
  );
  assert.deepEqual(
    reconstructLexicalStreams(
      actual.literals,
      actual.phrases,
      actual.references
    ),
    streams
  );
});

test('phrase factoring handles >128 selected phrases across varint width boundary cleanly', () => {
  // 140 independent repeated 3-word phrases so selected.length crosses 128 (varint width 1 -> 2 bytes)
  const streams = [];
  const ordinals = new Map();
  let tid = 1;
  for (let p = 0; p < 140; p += 1) {
    const t0 = tid++;
    const t1 = tid++;
    const t2 = tid++;
    const d0 = [];
    const d1 = [];
    const d2 = [];
    for (let b = 0; b < 8; b += 1) {
      const base = p * 4;
      d0.push({ blockId: b, positions: [base] });
      d1.push({ blockId: b, positions: [base + 1] });
      d2.push({ blockId: b, positions: [base + 2] });
    }
    ordinals.set(t0, t0 - 1);
    ordinals.set(t1, t1 - 1);
    ordinals.set(t2, t2 - 1);
    streams.push(
      { termId: t0, term: `p${p}_a`, documents: d0 },
      { termId: t1, term: `p${p}_b`, documents: d1 },
      { termId: t2, term: `p${p}_c`, documents: d2 }
    );
  }
  const { parameters } = resolveVqfPhraseOptions({
    profile: 'max',
    phraseFactoring: {
      minPhraseLength: 3,
      maxPhraseLength: 3,
      minPhraseFrequency: 4,
      minPhraseGainBytes: 1,
    },
  });
  const actual = factorLexicalPhrases(streams, parameters, ordinals);
  assert.equal(actual.used, true);
  assert.ok(
    actual.phrases.length >= 135,
    `expected >=135 phrases, got ${actual.phrases.length}`
  );
  assert.deepEqual(
    reconstructLexicalStreams(
      actual.literals,
      actual.phrases,
      actual.references
    ),
    streams
  );
});

test('balanced phrase factoring scales cleanly on a 140-document corpus with exact reconstruction', () => {
  const { streams, ordinals } = makeCorpusStreams(140, 40);
  const { parameters } = resolveVqfPhraseOptions({ profile: 'balanced' });
  const actual = factorLexicalPhrases(streams, parameters, ordinals);
  assert.equal(actual.used, true);
  assert.equal(actual.phrases.length, 12);
  assert.deepEqual(
    reconstructLexicalStreams(
      actual.literals,
      actual.phrases,
      actual.references
    ),
    streams
  );
});
