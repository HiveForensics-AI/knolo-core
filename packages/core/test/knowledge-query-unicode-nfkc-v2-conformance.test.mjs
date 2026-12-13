import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  OPENCLAW_KNOLO_QUERY_RECEIPT_VERSION_V2,
  appendKnowledgeQueryHistoryV5,
  canonicalCbor,
  collapseUnicode17WhiteSpace,
  createKnowledgeImageV5,
  createKnowledgeQueryHistoryV5,
  deserializeKnowledgeQueryHistoryV1,
  digestDomain,
  evaluateKnowledgeQueryPolicyV5,
  foldUnicodeNfkcCasefoldV2,
  mountKnowledgeImageV5,
  queryKnowledgeImageV5,
  serializeKnowledgeQueryHistoryV1,
  textQueryMatcherOfV1,
  verifyKnoloReceiptBundleV1,
  verifyKnowledgeQueryHistoryV5,
  verifyKnowledgeQueryResultV5,
} from '../dist/index.js';

const V2 = 'unicode-nfkc-v2';
const encoder = new TextEncoder();
const fixture = (name) =>
  JSON.parse(readFileSync(new URL('./fixtures/' + name, import.meta.url)));
const decodeHex = (hex) =>
  String.fromCodePoint(...hex.split(' ').map((h) => parseInt(h, 16)));
const hex = (text) =>
  [...text].map((c) => c.codePointAt(0).toString(16).toUpperCase()).join(' ');

function imageOf(texts, policy) {
  return createKnowledgeImageV5({
    ...(policy ? { policy } : {}),
    objects: Object.entries(texts).map(([name, text]) => ({
      kind: 'chunk',
      bytes: encoder.encode(text),
      meta: { name, path: name + '.md' },
    })),
  });
}

function plan(terms, { matcher = V2, mode = 'any' } = {}) {
  return {
    version: 1,
    source: 'knowledge-image-v5',
    kind: 'chunk',
    filters: [],
    search: null,
    limit: 10,
    textQuery: {
      mode,
      rank: 'relevance',
      terms: terms.map((term) =>
        typeof term === 'string' ? { text: term, phrase: false } : term
      ),
      ...(matcher === null ? {} : { matcher }),
    },
  };
}

function names(image, queryPlan) {
  const result = queryKnowledgeImageV5(image, queryPlan);
  verifyKnowledgeQueryResultV5(image, result);
  const byId = new Map(image.objects.map((o) => [o.id, o.meta.name]));
  return result.hits.map((hit) => byId.get(hit.objectId)).sort();
}

// Replaces the host's Unicode case mapping and normalization for the duration
// of fn: normalize always throws, and the case mappings throw on any
// non-ASCII string. ASCII case mapping is left alone because it is the same
// on every host (the policy check lower-cases ASCII kinds).
async function withHostUnicodeSabotaged(fn) {
  const names = [
    'normalize',
    'toLowerCase',
    'toUpperCase',
    'toLocaleLowerCase',
    'toLocaleUpperCase',
  ];
  const saved = Object.fromEntries(
    names.map((name) => [name, String.prototype[name]])
  );
  const nonAscii = /[^\u0000-\u007f]/u;
  const calls = [];
  String.prototype.normalize = function () {
    calls.push('normalize');
    throw new Error('host String.prototype.normalize was called');
  };
  for (const name of names.slice(1)) {
    String.prototype[name] = function () {
      if (nonAscii.test(String(this))) {
        calls.push(name);
        throw new Error('host String.prototype.' + name + ' was called');
      }
      return saved[name].call(this);
    };
  }
  try {
    return await fn();
  } finally {
    for (const name of names) String.prototype[name] = saved[name];
    assert.deepEqual(calls, [], 'host Unicode functions were called');
  }
}

test('unicode-nfkc-v2 matches the Unicode 17.0 NormalizationTest.txt parts 0 and 2 to 5', () => {
  const data = fixture('unicode17-normalization-test.json');
  assert.equal(
    data.sha256,
    '5019ffd530751a741900c849c0e010332f142a3612234639bd200b82138a87db'
  );
  assert.equal(data.cases.length, 2948);
  let checked = 0;
  for (const line of data.cases) {
    const [columns, expected] = line.split('>');
    const want = decodeHex(expected);
    for (const column of columns.split(';')) {
      assert.equal(
        hex(foldUnicodeNfkcCasefoldV2(decodeHex(column))),
        hex(want),
        line
      );
      checked += 1;
    }
    // The pinned output is a fixed point of the fold.
    assert.equal(hex(foldUnicodeNfkcCasefoldV2(want)), hex(want), line);
  }
  assert.ok(checked > 2948);
});

test('unicode-nfkc-v2 needs canonical reordering and composition blocking', () => {
  // Marks in the wrong canonical order reorder, then compose with the base.
  assert.equal(foldUnicodeNfkcCasefoldV2('D\u0307\u0323'), '\u1E0D\u0307');
  // Each mark composes with the result of the previous composition.
  assert.equal(foldUnicodeNfkcCasefoldV2('a\u0302\u0301'), '\u1EA5');
  // U+0305 (ccc 230, no composite) blocks a later ccc 230 mark from the base.
  assert.equal(foldUnicodeNfkcCasefoldV2('a\u0305\u0301'), 'a\u0305\u0301');
  assert.equal(foldUnicodeNfkcCasefoldV2('a\u0301\u0301'), '\u00E1\u0301');
});

test('unicode-nfkc-v2 never matches a term that folds to the empty string', () => {
  const image = imageOf({
    digits: '1 2 3, 4.',
    word: 'menu: 42 - ok',
    empty: '   ',
  });
  const soft = '\u00AD\u00AD\u00AD';
  assert.equal(foldUnicodeNfkcCasefoldV2(soft), '');
  for (const mode of ['all', 'any', 'partial']) {
    assert.deepEqual(names(image, plan([soft], { mode })), [], mode);
    assert.deepEqual(
      names(image, plan([{ text: soft, phrase: true }], { mode })),
      [],
      mode
    );
  }
  // With a real term, the empty one adds nothing in any mode and blocks all.
  assert.deepEqual(names(image, plan([soft, 'menu'], { mode: 'any' })), [
    'word',
  ]);
  assert.deepEqual(names(image, plan([soft, 'menu'], { mode: 'all' })), []);
  // White_Space only terms fold and collapse to the empty string too.
  assert.deepEqual(names(image, plan(['\u2028\u0085\u3000'])), []);
});

test('unicode-nfkc-v2 collapses U+2028, U+1680 and U+0085 like a space', () => {
  const image = imageOf({
    ls: 'alpha\u2028beta',
    ogham: 'alpha\u1680beta',
    nel: 'alpha\u0085beta',
    joined: 'alphabeta',
    zwsp: 'alpha\u200Bbeta',
  });
  for (const separator of [' ', '\u2028', '\u1680', '\u0085']) {
    assert.equal(
      collapseUnicode17WhiteSpace('alpha' + separator + 'beta'),
      'alpha beta'
    );
    assert.deepEqual(
      names(
        image,
        plan([{ text: 'alpha' + separator + 'beta', phrase: true }])
      ),
      ['ls', 'nel', 'ogham'],
      hex(separator)
    );
  }
  assert.equal(collapseUnicode17WhiteSpace('\u0085\u1680a\u2028'), 'a');
  // U+200B ZERO WIDTH SPACE is not White_Space: it is removed by the fold.
  assert.deepEqual(names(image, plan(['alphabeta'])), ['joined', 'zwsp']);
  // Each one is a word boundary for a single word.
  assert.deepEqual(names(image, plan(['beta'])), ['ls', 'nel', 'ogham']);
});

test('unicode-nfkc-v2 is not idempotent past 30 combining marks, as documented', () => {
  const input = 'a' + '\u0316'.repeat(29) + '\u0345\u0301';
  const once = foldUnicodeNfkcCasefoldV2(input);
  const twice = foldUnicodeNfkcCasefoldV2(once);
  // The Stream-Safe joiner before U+0301 blocks it from U+03B9 (from U+0345).
  assert.equal(once, 'a' + '\u0316'.repeat(29) + '\u03B9\u0301');
  // Folded again, the run is short enough and U+03B9 U+0301 compose.
  assert.equal(twice, 'a' + '\u0316'.repeat(29) + '\u03AF');
  assert.notEqual(once, twice);
  // 29 marks before U+0345 stay within the limit and are idempotent.
  const short = 'a' + '\u0316'.repeat(28) + '\u0345\u0301';
  const shortOnce = foldUnicodeNfkcCasefoldV2(short);
  assert.equal(foldUnicodeNfkcCasefoldV2(shortOnce), shortOnce);
});

test('a polluted Object.prototype.matcher does not change a legacy plan', () => {
  const legacy = fixture('text-query-legacy-v1.json');
  const legacyImage = mountKnowledgeImageV5(
    Uint8Array.from(atob(legacy.image), (c) => c.charCodeAt(0))
  );
  const image = imageOf({ nfd: 'Le cafe\u0301 ouvre.', plain: 'A cafe here.' });
  const legacyPlan = plan(['cafe'], { matcher: null });
  const clean = queryKnowledgeImageV5(image, legacyPlan);
  assert.equal(clean.hits.length, 2);
  const historyBytes = serializeKnowledgeQueryHistoryV1(
    appendKnowledgeQueryHistoryV5(
      createKnowledgeQueryHistoryV5(),
      legacy.results.cafe,
      7
    )
  );
  Object.prototype.matcher = V2;
  try {
    // A legacy query history entry stays legacy when it is read back.
    const restored = deserializeKnowledgeQueryHistoryV1(historyBytes);
    const restoredQuery = restored.entries[0].plan.textQuery;
    assert.equal(Object.hasOwn(restoredQuery, 'matcher'), false);
    assert.equal(restored.entries[0].planRoot, legacy.results.cafe.planRoot);
    verifyKnowledgeQueryHistoryV5(restored);
    assert.equal(legacyPlan.textQuery.matcher, V2);
    assert.equal(textQueryMatcherOfV1(legacyPlan.textQuery), 'legacy-v1');
    const polluted = queryKnowledgeImageV5(image, legacyPlan);
    assert.equal(polluted.planRoot, clean.planRoot);
    assert.equal(polluted.resultRoot, clean.resultRoot);
    assert.deepEqual(polluted.hits, clean.hits);
    verifyKnowledgeQueryResultV5(image, clean);
    for (const [term, result] of Object.entries(legacy.results)) {
      verifyKnowledgeQueryResultV5(legacyImage, result);
      assert.equal(
        queryKnowledgeImageV5(legacyImage, result.plan).resultRoot,
        result.resultRoot,
        term
      );
    }
  } finally {
    delete Object.prototype.matcher;
  }
  // Other textQuery fields are read as own properties too.
  Object.prototype.mode = 'all';
  try {
    const { mode, ...noMode } = legacyPlan.textQuery;
    assert.equal(mode, 'any');
    assert.throws(
      () => queryKnowledgeImageV5(image, { ...legacyPlan, textQuery: noMode }),
      /Malformed V5 text query\./
    );
  } finally {
    delete Object.prototype.mode;
  }
});

const policy = {
  version: 1,
  default: 'deny',
  rules: [
    { effect: 'allow', action: 'query', principal: 'r', kind: 'chunk' },
    { effect: 'allow', action: 'read', principal: 'r', kind: 'chunk' },
  ],
};

// U+A7DA LATIN CAPITAL LETTER LAMBDA (Unicode 16.0) folds to U+A7DB.
function lambdaBundle(query, termText) {
  const image = imageOf({ doc: 'The \uA7DBambda rule.' }, policy);
  const queryResult = queryKnowledgeImageV5(image, plan([termText]));
  const authorization = evaluateKnowledgeQueryPolicyV5(
    image,
    queryResult,
    policy,
    'r',
    'query'
  );
  const body = {
    version: OPENCLAW_KNOLO_QUERY_RECEIPT_VERSION_V2,
    receiptId: 'qr_0123456789abcdef01234567',
    createdAt: '2026-12-12T00:00:00.000Z',
    imageId: 'doc',
    byteSha256: createHash('sha256').update(image.bytes).digest('hex'),
    stateRoot: image.stateRoot,
    caller: { agentId: 'mcp' },
    query,
    match: authorization.allowedHits.length ? 'any' : 'none',
    hitCount: authorization.allowedHits.length,
    queryResult,
    authorization,
    returned: [],
  };
  return {
    image,
    hits: queryResult.hits.length,
    bundle: {
      version: 'knolo-receipt-bundle-v1',
      type: OPENCLAW_KNOLO_QUERY_RECEIPT_VERSION_V2,
      pack: { byteSha256: body.byteSha256, stateRoot: body.stateRoot },
      principal: 'r',
      policy,
      redacted: null,
      receipt: {
        ...body,
        recordDigest: digestDomain(
          'openclaw-query-receipt',
          canonicalCbor(body)
        ),
      },
    },
  };
}

test('unicode-nfkc-v2 query and receipt checks never call host normalize or toLowerCase', async () => {
  await withHostUnicodeSabotaged(() => {
    assert.equal(foldUnicodeNfkcCasefoldV2('\uA7DAAMBDA'), '\uA7DBambda');
    // The plan term as a caller wrote it, and as @knolo/tools folds it.
    for (const term of ['\uA7DAAMBDA', '\uA7DBambda']) {
      const { image, hits, bundle } = lambdaBundle(
        'Find the \uA7DAAMBDA  rule',
        term
      );
      assert.equal(hits, 1);
      const report = verifyKnoloReceiptBundleV1(bundle, image.bytes);
      assert.equal(report.type, OPENCLAW_KNOLO_QUERY_RECEIPT_VERSION_V2);
    }
    // A query text that does not name the term still fails, for that reason.
    const { image, bundle } = lambdaBundle('Find the rule', '\uA7DAAMBDA');
    assert.throws(
      () => verifyKnoloReceiptBundleV1(bundle, image.bytes),
      /query text does not match its plan/
    );
  });
});
