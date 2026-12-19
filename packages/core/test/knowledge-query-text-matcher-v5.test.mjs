import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  appendKnowledgeQueryHistoryV5,
  canonicalCbor,
  createKnowledgeImageV5,
  createKnowledgeQueryHistoryV5,
  createKnowledgeQueryIndexV5,
  deserializeKnowledgeQueryHistoryV1,
  digestDomain,
  queryKnowledgeImageV5,
  serializeKnowledgeQueryHistoryV1,
  verifyKnowledgeQueryHistoryV5,
  verifyKnowledgeQueryResultV5,
} from '../dist/index.js';

const V2 = 'unicode-nfkc-v2';
const encoder = new TextEncoder();

function imageOf(documents) {
  return createKnowledgeImageV5({
    objects: Object.entries(documents).map(([name, doc]) => ({
      kind: 'chunk',
      bytes: encoder.encode(typeof doc === 'string' ? doc : doc.text),
      meta: typeof doc === 'string' ? { name } : { name, path: doc.path },
    })),
  });
}

function plan(terms, { matcher, mode = 'all', limit = 10 } = {}) {
  return {
    version: matcher === V2 ? 2 : 1,
    source: 'knowledge-image-v5',
    kind: 'chunk',
    filters: [],
    search: null,
    limit,
    textQuery: {
      mode,
      rank: 'relevance',
      terms: terms.map((term) =>
        typeof term === 'string' ? { text: term, phrase: false } : term
      ),
      ...(matcher === undefined ? {} : { matcher }),
    },
  };
}

// Runs the query, verifies and replays it, and returns hit names in result
// order. The order is part of what is checked, so callers do not sort.
function names(image, queryPlan) {
  const result = queryKnowledgeImageV5(image, queryPlan);
  verifyKnowledgeQueryResultV5(image, result);
  const replay = queryKnowledgeImageV5(image, result.plan);
  assert.equal(replay.planRoot, result.planRoot);
  assert.equal(replay.resultRoot, result.resultRoot);
  const byId = new Map(image.objects.map((o) => [o.id, o.meta.name]));
  return result.hits.map((hit) => byId.get(hit.objectId));
}

function resultRoot(result, objectIds) {
  return digestDomain(
    'query-result',
    canonicalCbor({
      stateRoot: result.stateRoot,
      planRoot: result.planRoot,
      objectIds,
    })
  );
}

// Rewrites the hits and recomputes resultRoot, so only replay can catch it.
function forge(result, objectIds, image) {
  const hits = objectIds.map((objectId) => ({
    objectId,
    kind: image.objects.find((o) => o.id === objectId).kind,
  }));
  return { ...result, hits, resultRoot: resultRoot(result, objectIds) };
}

// Results produced by @knolo/core at 4040c3b, before textQuery.matcher.
const legacy = JSON.parse(
  readFileSync(
    new URL('./fixtures/text-query-legacy-v1.json', import.meta.url),
    'utf8'
  )
);
const legacyImage = new Uint8Array(Buffer.from(legacy.image, 'base64'));

test('textQuery results recorded before matcher existed still verify', () => {
  for (const [term, result] of Object.entries(legacy.results)) {
    assert.equal('matcher' in result.plan.textQuery, false, term);
    verifyKnowledgeQueryResultV5(legacyImage, result);
    const replay = queryKnowledgeImageV5(legacyImage, result.plan);
    assert.equal(replay.planRoot, result.planRoot, term);
    assert.equal(replay.resultRoot, result.resultRoot, term);
    assert.deepEqual(replay.hits, result.hits, term);
    // Replay must not add the field to the recorded plan.
    assert.equal('matcher' in result.plan.textQuery, false, term);
    assert.equal('matcher' in replay.plan.textQuery, false, term);
  }
  // The legacy answers stay as recorded: no ligature folding, and the bare
  // word still matches the decomposed accent.
  assert.equal(legacy.results.file.hits.length, 0);
  assert.equal(legacy.results.cafe.hits.length, 2);
});

test('a forged textQuery result is rejected under both matchers', () => {
  const recorded = legacy.results.cafe;
  const v2Answer = queryKnowledgeImageV5(legacyImage, {
    ...recorded.plan,
    version: 2,
    textQuery: { ...recorded.plan.textQuery, matcher: V2 },
  });
  assert.equal(v2Answer.hits.length, 1);
  // The v2 answer under the recorded legacy plan, with resultRoot recomputed.
  assert.throws(
    () =>
      verifyKnowledgeQueryResultV5(legacyImage, {
        ...recorded,
        hits: v2Answer.hits,
        resultRoot: resultRoot(
          recorded,
          v2Answer.hits.map((hit) => hit.objectId)
        ),
      }),
    /mismatch/i
  );
  // Claiming the v2 matcher while keeping the recorded plan root.
  assert.throws(
    () =>
      verifyKnowledgeQueryResultV5(legacyImage, {
        ...recorded,
        plan: v2Answer.plan,
      }),
    /mismatch/i
  );

  const image = imageOf({
    decomposed: 'Le cafe\u0301 ouvre.',
    plain: 'A cafe on the corner.',
  });
  const id = (name) => image.objects.find((o) => o.meta.name === name).id;
  for (const matcher of [undefined, 'legacy-v1', V2]) {
    const label = String(matcher);
    const result = queryKnowledgeImageV5(image, plan(['cafe'], { matcher }));
    // Each forgery is the other matcher's answer.
    const expected = matcher === V2 ? 1 : 2;
    const other =
      matcher === V2 ? [id('decomposed'), id('plain')] : [id('plain')];
    assert.equal(result.hits.length, expected, label);
    verifyKnowledgeQueryResultV5(image, result);
    assert.throws(
      () => verifyKnowledgeQueryResultV5(image, forge(result, other, image)),
      /mismatch/i,
      label
    );
    assert.throws(
      () => verifyKnowledgeQueryResultV5(image, { ...result, hits: [] }),
      /mismatch/i,
      label
    );
  }
});

test('textQuery rejects an unknown matcher', () => {
  const image = imageOf({ plain: 'A cafe on the corner.' });
  for (const matcher of ['unicode-nfkc-v3', 'NFKC', '', 2, null]) {
    assert.throws(
      () => queryKnowledgeImageV5(image, plan(['cafe'], { matcher })),
      /Unsupported V5 text query matcher/,
      String(matcher)
    );
  }
  const result = queryKnowledgeImageV5(image, plan(['cafe'], { matcher: V2 }));
  assert.throws(
    () =>
      verifyKnowledgeQueryResultV5(image, {
        ...result,
        plan: {
          ...result.plan,
          textQuery: { ...result.plan.textQuery, matcher: 'auto' },
        },
      }),
    /Unsupported V5 text query matcher/
  );
});

test('the matcher is part of the plan root', () => {
  const image = imageOf({ plain: 'A cafe on the corner.' });
  const absent = queryKnowledgeImageV5(image, plan(['cafe']));
  const explicit = queryKnowledgeImageV5(
    image,
    plan(['cafe'], { matcher: 'legacy-v1' })
  );
  const v2 = queryKnowledgeImageV5(image, plan(['cafe'], { matcher: V2 }));
  assert.deepEqual(absent.hits, explicit.hits);
  assert.deepEqual(absent.hits, v2.hits);
  assert.equal(new Set([absent, explicit, v2].map((r) => r.planRoot)).size, 3);
});

test('unicode-nfkc-v2 matches every NFC and NFD pairing', () => {
  const forms = [
    ['NFC', 'caf\u00e9'],
    ['NFD', 'cafe\u0301'],
  ];
  for (const [documentForm, word] of forms) {
    const image = imageOf({ doc: 'Le ' + word + ' ouvre.' });
    for (const [queryForm, query] of forms) {
      assert.deepEqual(
        names(image, plan([query], { matcher: V2 })),
        ['doc'],
        'document ' + documentForm + ', query ' + queryForm
      );
    }
  }
});

test('unicode-nfkc-v2 keeps the combining accent in the word', () => {
  const image = imageOf({
    nfc: 'Le caf\u00e9 ouvre.',
    nfd: 'Le cafe\u0301 ouvre.',
  });
  assert.deepEqual(names(image, plan(['cafe'], { matcher: V2 })), []);
  // legacy-v1 is kept as recorded: it still finds the decomposed form.
  assert.deepEqual(names(image, plan(['cafe'])), ['nfd']);
});

test('unicode-nfkc-v2 treats marks without a precomposed form as part of the word', () => {
  const image = imageOf({ plural: 'किताबें पढ़ो', singular: 'एक किताब' });
  assert.deepEqual(names(image, plan(['किताब'], { matcher: V2 })), [
    'singular',
  ]);
  assert.deepEqual(names(image, plan(['किताबें'], { matcher: V2 })), [
    'plural',
  ]);
});

test('unicode-nfkc-v2 folds compatibility forms and legacy-v1 does not', () => {
  const image = imageOf({
    ligature: 'The \uFB01le header.',
    fullwidth: 'Plan \uFF21\uFF22\uFF23 today.',
  });
  assert.deepEqual(names(image, plan(['file'], { matcher: V2 })), ['ligature']);
  assert.deepEqual(names(image, plan(['abc'], { matcher: V2 })), ['fullwidth']);
  assert.deepEqual(names(image, plan(['file'])), []);
  assert.deepEqual(names(image, plan(['abc'])), []);
});

test('unicode-nfkc-v2 applies NFKC before lower-casing', () => {
  // U+03F9 lowers to U+03F2, and NFKC maps that to the final sigma U+03C2.
  // NFKC first maps U+03F9 to U+03A3, which lowers like a typed sigma.
  assert.notEqual(
    '\u03F9'.toLowerCase().normalize('NFKC'),
    '\u03A3'.normalize('NFKC').toLowerCase()
  );
  const image = imageOf({
    word: 'Η \u03F9ΟΦΙΑ μένει.',
    letter: 'Το γράμμα \u03F9 εδώ.',
  });
  assert.deepEqual(names(image, plan(['\u03A3ΟΦΙΑ'], { matcher: V2 })), [
    'word',
  ]);
  assert.deepEqual(names(image, plan(['\u03A3'], { matcher: V2 })), ['letter']);
  assert.deepEqual(names(image, plan(['\u03A3ΟΦΙΑ'])), []);
});

test('unicode-nfkc-v2 reads boundaries as whole code points', () => {
  const image = imageOf({
    before: '\u{10400}cat',
    after: 'cat\u{10400}',
    han: '\u{20000}\u732B',
    alone: 'a cat and a \u732B',
  });
  assert.deepEqual(names(image, plan(['cat'], { matcher: V2 })), ['alone']);
  assert.deepEqual(names(image, plan(['\u732B'], { matcher: V2 })), ['alone']);
  // legacy-v1 reads one UTF-16 unit next to the match and is kept as recorded.
  assert.equal(names(image, plan(['cat'])).length, 3);
});

test('unicode-nfkc-v2 keeps digits and underscores as word boundaries', () => {
  const image = imageOf({ doc: 'caf\u00e92 and caf\u00e9_bar' });
  assert.deepEqual(names(image, plan(['cafe\u0301'], { matcher: V2 })), [
    'doc',
  ]);
});

test('unicode-nfkc-v2 ranks by the folded path and text and honors limit', () => {
  const image = imageOf({
    titled: { text: 'Notes\nUn cafe\u0301 ici.', path: 'menus/Cafe\u0301.md' },
    body: { text: 'Notes\nUn caf\u00e9 ici. Un caf\u00e9 la.', path: 'b.md' },
    other: { text: 'Rien.', path: 'c.md' },
  });
  // Both match once; the path segment outranks two body occurrences.
  assert.deepEqual(names(image, plan(['caf\u00e9'], { matcher: V2 })), [
    'titled',
    'body',
  ]);
  assert.deepEqual(
    names(image, plan(['caf\u00e9'], { matcher: V2, limit: 1 })),
    ['titled']
  );
});

test('unicode-nfkc-v2 modes all, any and partial', () => {
  const image = imageOf({
    doc: 'Cre\u0300me bru\u0302le\u0301e',
    other: 'tea',
  });
  const terms = ['cr\u00e8me', 'br\u00fbl\u00e9e', 'flan'];
  assert.deepEqual(names(image, plan(terms, { matcher: V2 })), []);
  assert.deepEqual(names(image, plan(terms, { matcher: V2, mode: 'any' })), [
    'doc',
  ]);
  assert.deepEqual(
    names(image, plan(terms, { matcher: V2, mode: 'partial' })),
    ['doc']
  );
  assert.deepEqual(names(image, plan(terms.slice(0, 2), { matcher: V2 })), [
    'doc',
  ]);
});

test('unicode-nfkc-v2 gives the same result with and without a query index', () => {
  const image = imageOf({
    a: 'Le cafe\u0301 ouvre.',
    b: 'A cafe on the corner.',
    c: 'The \uFB01le header.',
  });
  const index = createKnowledgeQueryIndexV5(image);
  for (const term of ['caf\u00e9', 'cafe', 'file']) {
    const queryPlan = plan([term], { matcher: V2, mode: 'any' });
    const direct = queryKnowledgeImageV5(image, queryPlan);
    const indexed = queryKnowledgeImageV5(image, queryPlan, index);
    assert.equal(direct.hits.length, 1, term);
    assert.deepEqual(indexed.hits, direct.hits, term);
    assert.equal(indexed.resultRoot, direct.resultRoot, term);
  }
});

test('EQL SEARCH and WHERE keep their substring and equality semantics', () => {
  // EQL plans have no textQuery, so the matcher never applies to them.
  const image = imageOf({
    'Caf\u00e9': 'Un caf\u00e9 ici.',
    'Cafe\u0301': 'Un cafe\u0301 ici.',
  });
  const byId = new Map(image.objects.map((o) => [o.id, o.meta.name]));
  const run = (expression) => {
    const result = queryKnowledgeImageV5(image, expression);
    assert.equal(result.plan.textQuery, undefined, expression);
    verifyKnowledgeQueryResultV5(image, result);
    return result.hits.map((hit) => byId.get(hit.objectId)).sort();
  };
  // SEARCH is a lower-cased substring test on code units.
  assert.deepEqual(run('FROM chunk SEARCH "cafe" LIMIT 10'), ['Cafe\u0301']);
  assert.deepEqual(run('FROM chunk SEARCH "caf\u00e9" LIMIT 10'), [
    'Caf\u00e9',
  ]);
  // WHERE compares lower-cased values without Unicode normalization.
  assert.deepEqual(run('FROM chunk WHERE meta.name = "caf\u00e9" LIMIT 10'), [
    'Caf\u00e9',
  ]);
  assert.deepEqual(run('FROM chunk WHERE meta.name = "cafe\u0301" LIMIT 10'), [
    'Cafe\u0301',
  ]);
});

test('query history round-trips the matcher and rejects an unknown one', () => {
  const image = imageOf({ doc: 'Le cafe\u0301 ouvre.' });
  const result = queryKnowledgeImageV5(
    image,
    plan(['caf\u00e9'], { matcher: V2 })
  );
  const history = appendKnowledgeQueryHistoryV5(
    createKnowledgeQueryHistoryV5(),
    result,
    7
  );
  const restored = deserializeKnowledgeQueryHistoryV1(
    serializeKnowledgeQueryHistoryV1(history)
  );
  assert.equal(restored.entries[0].plan.textQuery.matcher, V2);
  assert.equal(restored.entries[0].planRoot, result.planRoot);
  verifyKnowledgeQueryHistoryV5(restored);
  const legacyHistory = appendKnowledgeQueryHistoryV5(
    createKnowledgeQueryHistoryV5(),
    legacy.results.cafe,
    7
  );
  const legacyRestored = deserializeKnowledgeQueryHistoryV1(
    serializeKnowledgeQueryHistoryV1(legacyHistory)
  );
  assert.equal('matcher' in legacyRestored.entries[0].plan.textQuery, false);
  assert.equal(
    legacyRestored.entries[0].planRoot,
    legacy.results.cafe.planRoot
  );
  assert.throws(() =>
    appendKnowledgeQueryHistoryV5(
      createKnowledgeQueryHistoryV5(),
      {
        ...result,
        plan: {
          ...result.plan,
          textQuery: { ...result.plan.textQuery, matcher: 'auto' },
        },
      },
      8
    )
  );
});
