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
  decodeCanonicalCbor,
  deserializeKnowledgeQueryHistoryV1,
  digestDomain,
  evaluateKnowledgeQueryPolicyV5,
  foldUnicodeNfkcCasefoldV2,
  isUnicode17WhiteSpace,
  isUnicode17WordCodePoint,
  mountKnowledgeImageV5,
  queryKnowledgeImageV5,
  serializeKnowledgeQueryHistoryV1,
  textQueryMatcherOfV1,
  verifyKnoloReceiptBundleV1,
  verifyKnowledgeQueryHistoryV5,
  verifyKnowledgeQueryResultV5,
} from '../dist/index.js';

const V2 = 'unicode-nfkc-v2';
// unicode-nfkc-v2 plans use plan version 2; other plans use 1.
const versionOf = (textQuery) =>
  textQuery !== null &&
  typeof textQuery === 'object' &&
  Object.getOwnPropertyDescriptor(textQuery, 'matcher')?.value === V2
    ? 2
    : 1;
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
    version: matcher === V2 ? 2 : 1,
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

test('in-memory history validation matches asTextQuery on polluted prototypes and null textQuery', () => {
  const image = imageOf({ a: 'cafe' });
  const base = queryKnowledgeImageV5(image, {
    version: 1,
    source: 'knowledge-image-v5',
    kind: null,
    filters: [],
    search: null,
    limit: 10,
    textQuery: {
      mode: 'any',
      rank: 'id',
      terms: [{ text: 'cafe', phrase: false }],
    },
  });
  const historyBytes = serializeKnowledgeQueryHistoryV1(
    appendKnowledgeQueryHistoryV5(createKnowledgeQueryHistoryV5(), base, 1)
  );
  Object.prototype.matcher = 'unsupported-v3';
  try {
    assert.doesNotThrow(() => deserializeKnowledgeQueryHistoryV1(historyBytes));
    assert.doesNotThrow(() =>
      verifyKnowledgeQueryHistoryV5(
        deserializeKnowledgeQueryHistoryV1(historyBytes)
      )
    );
  } finally {
    delete Object.prototype.matcher;
  }
  const withPlan = (textQuery) => ({
    ...base,
    plan: { ...base.plan, textQuery },
  });
  assert.throws(
    () =>
      appendKnowledgeQueryHistoryV5(
        createKnowledgeQueryHistoryV5(),
        withPlan({
          mode: 'any',
          rank: 'id',
          terms: [{ text: 'cafe', phrase: false }],
          matcher: undefined,
        }),
        1
      ),
    /Malformed V5 query history text query/
  );
  assert.throws(
    () =>
      appendKnowledgeQueryHistoryV5(
        createKnowledgeQueryHistoryV5(),
        withPlan(null),
        1
      ),
    /Malformed V5 query history text query/
  );
});

test('legacy plans still accept extra textQuery keys; matcher plans and lone surrogates do not', () => {
  const image = imageOf({ a: 'cafe', b: '\u{10400}' });
  const plan = (textQuery) => ({
    version: 1,
    source: 'knowledge-image-v5',
    kind: null,
    filters: [],
    search: null,
    limit: 10,
    textQuery,
  });
  assert.equal(
    queryKnowledgeImageV5(
      image,
      plan({
        mode: 'any',
        rank: 'id',
        terms: [{ text: 'cafe', phrase: false }],
        custom: true,
      })
    ).hits.length,
    1
  );
  assert.throws(
    () =>
      queryKnowledgeImageV5(
        image,
        plan({
          mode: 'any',
          rank: 'id',
          matcher: 'unicode-nfkc-v2',
          terms: [{ text: 'cafe', phrase: false }],
          custom: true,
        })
      ),
    /Unknown V5 text query key/
  );
  assert.throws(
    () =>
      queryKnowledgeImageV5(
        image,
        plan({
          mode: 'any',
          rank: 'id',
          matcher: 'unicode-nfkc-v2',
          terms: [{ text: '\uDC00', phrase: false }],
        })
      ),
    /well-formed UTF-16/
  );
  const ne = {
    mode: 'any',
    rank: 'id',
    terms: [{ text: 'cafe', phrase: false }],
  };
  Object.defineProperty(ne, 'matcher', {
    value: 'unicode-nfkc-v2',
    enumerable: false,
  });
  assert.throws(
    () => queryKnowledgeImageV5(image, plan(ne)),
    /enumerable data propert|accessors are rejected/
  );
});

test('query history rejects what queryKnowledgeImageV5 rejects: matcher descriptor, lone surrogates and extra term keys', () => {
  const image = imageOf({ a: 'cafe' });
  const good = queryKnowledgeImageV5(image, plan(['cafe']));
  const terms = (text) => [{ text, phrase: false }];
  const withTextQuery = (textQuery) => ({
    ...good,
    plan: { ...good.plan, version: versionOf(textQuery), textQuery },
  });
  const rejectedByBoth = (textQuery, queryMessage, label) => {
    assert.throws(
      () =>
        queryKnowledgeImageV5(image, {
          ...good.plan,
          version: versionOf(textQuery),
          textQuery,
        }),
      queryMessage,
      'query: ' + label
    );
    assert.throws(
      () =>
        appendKnowledgeQueryHistoryV5(
          createKnowledgeQueryHistoryV5(),
          withTextQuery(textQuery),
          1
        ),
      /Malformed V5 query history text query\.|Malformed V5 query history plan\./,
      'append: ' + label
    );
    const valid = appendKnowledgeQueryHistoryV5(
      createKnowledgeQueryHistoryV5(),
      good,
      1
    );
    assert.throws(
      () =>
        verifyKnowledgeQueryHistoryV5({
          ...valid,
          entries: [
            {
              ...valid.entries[0],
              plan: { ...good.plan, version: versionOf(textQuery), textQuery },
            },
          ],
        }),
      /Malformed V5 query history text query\.|Malformed V5 query history plan\./,
      'verify: ' + label
    );
  };

  // M1: the matcher must be an own enumerable data property.
  const base = () => ({ mode: 'any', rank: 'relevance', terms: terms('cafe') });
  const hidden = base();
  Object.defineProperty(hidden, 'matcher', { value: V2, enumerable: false });
  rejectedByBoth(
    hidden,
    /enumerable data propert|accessors are rejected/,
    'non-enumerable matcher'
  );
  const getter = base();
  Object.defineProperty(getter, 'matcher', {
    get: () => V2,
    enumerable: true,
  });
  rejectedByBoth(
    getter,
    /enumerable data propert|accessors are rejected/,
    'accessor matcher'
  );
  const hiddenGetter = base();
  Object.defineProperty(hiddenGetter, 'matcher', {
    get: () => V2,
    enumerable: false,
  });
  rejectedByBoth(
    hiddenGetter,
    /enumerable data propert|accessors are rejected/,
    'non-enumerable accessor matcher'
  );

  // M2: unicode-nfkc-v2 terms must be well-formed UTF-16.
  for (const text of ['\uDC00', '\uD801', 'a\uD800', '\uDC28b'])
    rejectedByBoth(
      { ...base(), terms: terms(text), matcher: V2 },
      /well-formed UTF-16/,
      'lone surrogate ' + hex(text)
    );
  // A well-formed pair is fine, and legacy-v1 keeps accepting lone
  // surrogates, as on main.
  for (const textQuery of [
    { ...base(), terms: terms('\u{10400}'), matcher: V2 },
    { ...base(), terms: terms('\uDC00'), matcher: 'legacy-v1' },
  ]) {
    const result = queryKnowledgeImageV5(image, {
      ...good.plan,
      version: versionOf(textQuery),
      textQuery,
    });
    const history = appendKnowledgeQueryHistoryV5(
      createKnowledgeQueryHistoryV5(),
      result,
      1
    );
    assert.doesNotThrow(() => verifyKnowledgeQueryHistoryV5(history));
  }

  // M3: an extra key in a term is rejected in memory and on deserialization.
  rejectedByBoth(
    {
      ...base(),
      terms: [{ text: 'cafe', phrase: false, extra: true }],
      matcher: V2,
    },
    /terms with a matcher allow only text and phrase/,
    'extra term key'
  );
  const bytes = serializeKnowledgeQueryHistoryV1(
    appendKnowledgeQueryHistoryV5(createKnowledgeQueryHistoryV5(), good, 1)
  );
  assert.doesNotThrow(() =>
    deserializeKnowledgeQueryHistoryV1(
      canonicalCbor(decodeCanonicalCbor(bytes))
    )
  );
  const tampered = decodeCanonicalCbor(bytes);
  tampered.entries[0].plan.textQuery.terms[0].extra = true;
  assert.throws(
    () => deserializeKnowledgeQueryHistoryV1(canonicalCbor(tampered)),
    /Malformed V5 query history text query term\./
  );
});

test('query history does not record an array as a term or as textQuery, as before; without a matcher the query accepts it as on main', () => {
  const image = imageOf({ a: 'cafe' });
  const good = queryKnowledgeImageV5(image, plan(['cafe']));
  const planRootOf = (p) => digestDomain('query-plan', canonicalCbor(p));
  const append = (p) =>
    appendKnowledgeQueryHistoryV5(
      createKnowledgeQueryHistoryV5(),
      { ...good, plan: p, planRoot: planRootOf(p) },
      1
    );
  for (const matcher of [null, 'legacy-v1', V2]) {
    const arrayTerm = Object.assign([], { text: 'cafe', phrase: false });
    const textQuery = {
      mode: 'any',
      rank: 'relevance',
      terms: [arrayTerm],
      ...(matcher === null ? {} : { matcher }),
    };
    const p = { ...good.plan, version: versionOf(textQuery), textQuery };
    if (matcher === null) {
      // Without a matcher the query ran an array term on main. The snapshot
      // rejects an array with own keys other than its indices.
      assert.throws(
        () => queryKnowledgeImageV5(image, p),
        /accessors are rejected/,
        String(matcher)
      );
    } else {
      // With a matcher, an array term is not committed by planRoot, so the
      // query rejects it.
      assert.throws(
        () => queryKnowledgeImageV5(image, p),
        /terms with a matcher must be plain objects|accessors are rejected/,
        String(matcher)
      );
    }
    assert.throws(
      () => append(p),
      /Malformed V5 query history text query\.|Malformed V5 query history plan\./,
      'array term, matcher ' + matcher
    );
    const valid = append(good.plan);
    assert.throws(
      () =>
        verifyKnowledgeQueryHistoryV5({
          ...valid,
          entries: [{ ...valid.entries[0], plan: p, planRoot: planRootOf(p) }],
        }),
      /Malformed V5 query history text query\.|Malformed V5 query history plan\./,
      'verify array term, matcher ' + matcher
    );
  }
  // The terms array may carry its own methods; the check does not call them.
  for (const matcher of [null, 'legacy-v1', V2]) {
    const arrayTerm = () => Object.assign([], { text: 'cafe', phrase: false });
    const valid = append(good.plan);
    for (const [label, override, hasArrayTerm] of [
      ['some returns false', () => false, true],
      ['some is not callable', null, true],
      ['some is not callable', null, false],
    ]) {
      const terms = hasArrayTerm
        ? [arrayTerm()]
        : [{ text: 'cafe', phrase: false }];
      terms.some = override;
      const textQuery = {
        mode: 'any',
        rank: 'relevance',
        terms,
        ...(matcher === null ? {} : { matcher }),
      };
      const p = { ...good.plan, version: versionOf(textQuery), textQuery };
      const name =
        label + ', array term ' + hasArrayTerm + ', matcher ' + matcher;
      if (hasArrayTerm) {
        assert.throws(
          () => append(p),
          /Malformed V5 query history text query\.|Malformed V5 query history plan\./,
          'append: ' + name
        );
        assert.throws(
          () =>
            verifyKnowledgeQueryHistoryV5({
              ...valid,
              entries: [
                { ...valid.entries[0], plan: p, planRoot: planRootOf(p) },
              ],
            }),
          /Malformed V5 query history text query\.|Malformed V5 query history plan\./,
          'verify: ' + name
        );
      } else {
        // An own "some" on the terms array is an own key other than the
        // indices, so the snapshot rejects the plan.
        assert.throws(
          () => append(p),
          /Malformed V5 query history plan\./,
          'append: ' + name
        );
        const history = append(good.plan);
        assert.throws(
          () =>
            verifyKnowledgeQueryHistoryV5({
              ...history,
              entries: [
                { ...history.entries[0], plan: p, planRoot: planRootOf(p) },
              ],
            }),
          /Malformed V5 query history plan\./,
          'verify: ' + name
        );
      }
    }
  }
  for (const matcher of [null, 'legacy-v1', V2]) {
    const arrayTextQuery = Object.assign([], {
      mode: 'any',
      rank: 'relevance',
      terms: [{ text: 'cafe', phrase: false }],
      ...(matcher === null ? {} : { matcher }),
    });
    assert.throws(
      () =>
        append({
          ...good.plan,
          version: versionOf(arrayTextQuery),
          textQuery: arrayTextQuery,
        }),
      /Malformed V5 query history text query\.|Malformed V5 query history plan\./,
      'append array textQuery, matcher ' + matcher
    );
    const validHistory = append(good.plan);
    assert.throws(
      () =>
        verifyKnowledgeQueryHistoryV5({
          ...validHistory,
          entries: [
            {
              ...validHistory.entries[0],
              plan: {
                ...good.plan,
                version: versionOf(arrayTextQuery),
                textQuery: arrayTextQuery,
              },
            },
          ],
        }),
      /Malformed V5 query history text query\.|Malformed V5 query history plan\./,
      'verify array textQuery, matcher ' + matcher
    );
  }
  // A null-prototype term is a plain record and stays accepted. A Date term
  // is not plain: the snapshot rejects it instead of copying it.
  assert.throws(
    () =>
      append({
        ...good.plan,
        version: 1,
        textQuery: {
          mode: 'any',
          rank: 'relevance',
          terms: [Object.assign(new Date(0), { text: 'cafe', phrase: false })],
        },
      }),
    /Malformed V5 query history plan\./
  );
  for (const term of [
    Object.assign(Object.create(null), { text: 'cafe', phrase: false }),
  ]) {
    const history = append({
      ...good.plan,
      version: 1,
      textQuery: { mode: 'any', rank: 'relevance', terms: [term] },
    });
    assert.doesNotThrow(() => verifyKnowledgeQueryHistoryV5(history));
  }
});

test('deserialized history keeps the legacy rules for extra keys without a matcher and with legacy-v1', () => {
  const image = imageOf({ a: 'cafe' });
  const roundTrip = (textQuery) => {
    const result = queryKnowledgeImageV5(image, {
      version: 1,
      source: 'knowledge-image-v5',
      kind: 'chunk',
      filters: [],
      search: null,
      limit: 10,
      textQuery,
    });
    const history = appendKnowledgeQueryHistoryV5(
      createKnowledgeQueryHistoryV5(),
      result,
      1
    );
    return {
      history,
      bytes: serializeKnowledgeQueryHistoryV1(history),
    };
  };
  const term = () => [{ text: 'cafe', phrase: false }];

  // No matcher: an extra term key is dropped on deserialization, as on main,
  // and the recorded roots still verify.
  {
    const { history, bytes } = roundTrip({
      mode: 'any',
      rank: 'relevance',
      terms: term(),
    });
    const back = deserializeKnowledgeQueryHistoryV1(bytes);
    assert.equal(back.historyRoot, history.historyRoot);
    const tampered = decodeCanonicalCbor(bytes);
    tampered.entries[0].plan.textQuery.terms[0].extra = true;
    const decoded = deserializeKnowledgeQueryHistoryV1(canonicalCbor(tampered));
    assert.deepEqual(
      decoded.entries[0].plan.textQuery.terms.map((item) => ({ ...item })),
      term()
    );
    assert.doesNotThrow(() => verifyKnowledgeQueryHistoryV5(decoded));
  }

  // No matcher: an extra textQuery key is dropped on deserialization, as on
  // main, and the recorded roots still verify.
  {
    const { bytes } = roundTrip({
      mode: 'any',
      rank: 'relevance',
      terms: term(),
    });
    const tampered = decodeCanonicalCbor(bytes);
    tampered.entries[0].plan.textQuery.custom = 1;
    const decoded = deserializeKnowledgeQueryHistoryV1(canonicalCbor(tampered));
    assert.deepEqual(
      JSON.parse(JSON.stringify(decoded.entries[0].plan.textQuery)),
      { mode: 'any', rank: 'relevance', terms: term() }
    );
    assert.doesNotThrow(() => verifyKnowledgeQueryHistoryV5(decoded));
  }

  // Explicit legacy-v1: an extra term key is rejected, as for v2.
  {
    const { history, bytes } = roundTrip({
      mode: 'any',
      rank: 'relevance',
      terms: term(),
      matcher: 'legacy-v1',
    });
    const back = deserializeKnowledgeQueryHistoryV1(bytes);
    assert.equal(back.historyRoot, history.historyRoot);
    assert.equal(back.entries[0].plan.textQuery.matcher, 'legacy-v1');
    const tampered = decodeCanonicalCbor(bytes);
    tampered.entries[0].plan.textQuery.terms[0].extra = true;
    assert.throws(
      () => deserializeKnowledgeQueryHistoryV1(canonicalCbor(tampered)),
      /Malformed V5 query history text query term\./
    );
  }
});

test('isUnicode17WordCodePoint and isUnicode17WhiteSpace reject non-code-points', () => {
  for (const bad of [Number.NaN, 65.5, -1, 0x110000, Infinity, -Infinity]) {
    assert.equal(isUnicode17WordCodePoint(bad), false, String(bad));
    assert.equal(isUnicode17WhiteSpace(bad), false, String(bad));
  }
  assert.equal(isUnicode17WordCodePoint(0x61), true);
  assert.equal(isUnicode17WhiteSpace(0x20), true);
});

test('unicode-nfkc-v2 matches the pinned fold of every code point where it differs from the host mapping', () => {
  // Independent of the host's ICU: the code points where the fold is not host
  // NFKC + toLowerCase, with the exact expected fold of each. Recorded once on
  // a Unicode 17.0 host; the ICU test below recomputes them there.
  // scripts/generate-unicode17-fold-deviations-fixture.mjs recomputes them
  // from the UCD 17.0.0 files without importing this implementation.
  const pinned = fixture('unicode17-fold-host-deviations.json');
  const failures = [];
  for (const group of ['fullCaseFolding', 'uppercaseFolding', 'other'])
    for (const [cp, expected] of pinned[group]) {
      const actual = hex(foldUnicodeNfkcCasefoldV2(decodeHex(cp)));
      if (actual !== expected)
        failures.push({ group, cp: 'U+' + cp, expected, actual });
    }
  assert.deepEqual(failures, []);
  assert.deepEqual(
    Object.fromEntries(
      Object.entries(pinned).map(([group, rows]) => [
        group,
        Array.isArray(rows) ? rows.length : rows,
      ])
    ),
    { unicode: '17.0', fullCaseFolding: 76, uppercaseFolding: 172, other: 7 }
  );
  // Without ICU: ASCII folds like toLowerCase on every host, and the fold of
  // every code point is its own fold (idempotent below 31 marks).
  const notAscii = [];
  const notIdempotent = [];
  let notIdempotentCount = 0;
  for (let cp = 0; cp <= 0x10ffff; cp++) {
    if (cp >= 0xd800 && cp <= 0xdfff) continue;
    const c = String.fromCodePoint(cp);
    const f = foldUnicodeNfkcCasefoldV2(c);
    if (cp < 0x80 && f !== c.toLowerCase())
      notAscii.push('U+' + cp.toString(16).toUpperCase());
    if (foldUnicodeNfkcCasefoldV2(f) !== f) {
      notIdempotentCount += 1;
      if (notIdempotent.length < 20)
        notIdempotent.push('U+' + cp.toString(16).toUpperCase());
    }
  }
  assert.deepEqual(notAscii, []);
  assert.deepEqual(notIdempotent, [], notIdempotentCount + ' failures');
});

test('unicode-nfkc-v2 agrees with the host ICU on every code point, except the pinned deviations', (t) => {
  // An oracle that does not come from this implementation or its tables: the
  // host's ICU normalization and lowercase mapping. It is only exact when the
  // host also implements Unicode 17.0, so other hosts skip this test and rely
  // on the pinned fold above.
  if (process.versions.unicode !== '17.0') {
    t.skip('host ICU implements Unicode ' + process.versions.unicode);
    return;
  }
  const fold = foldUnicodeNfkcCasefoldV2;
  const host = (s) =>
    s
      .normalize('NFKC')
      .toLowerCase()
      .normalize('NFKC')
      .replace(/\p{Default_Ignorable_Code_Point}/gu, '');
  const broken = [];
  let brokenCount = 0;
  const note = (label) => {
    brokenCount += 1;
    if (broken.length < 20) broken.push(label);
  };
  // Full case folding differs from toLowerCase (for example U+00DF to "ss",
  // 76 code points), the 172 Cherokee letters (86 capitals and 86 small
  // letters) fold to the capitals, and seven more: U+037A (NFKC gives U+0345,
  // which folds to iota), U+1E9E (capital sharp s to "ss") and the five
  // mathematical final sigmas (folded to sigma).
  // Each deviation is compared with the pinned fixture as it is found, so a
  // broken fold cannot make the lists grow: only the first 20 differences of
  // each group are kept, with their total.
  const pinned = fixture('unicode17-fold-host-deviations.json');
  const groups = ['fullCaseFolding', 'uppercaseFolding', 'other'];
  const pinnedRows = Object.fromEntries(
    groups.map((group) => [group, new Map(pinned[group])])
  );
  const seen = Object.fromEntries(groups.map((group) => [group, new Set()]));
  const differences = Object.fromEntries(groups.map((group) => [group, []]));
  const differenceCount = Object.fromEntries(groups.map((group) => [group, 0]));
  const differ = (group, text) => {
    differenceCount[group] += 1;
    if (differences[group].length < 20) differences[group].push(text);
  };
  for (let cp = 0; cp <= 0x10ffff; cp++) {
    if (cp >= 0xd800 && cp <= 0xdfff) continue;
    const c = String.fromCodePoint(cp);
    const f = fold(c);
    // Canonical and compatibility equivalents fold alike, the result is NFC
    // and folding it again changes nothing.
    const label = cp.toString(16).toUpperCase();
    if (fold(c.normalize('NFD')) !== f) note(label + ' NFD');
    if (fold(c.normalize('NFKD')) !== f) note(label + ' NFKD');
    if (fold(c.normalize('NFKC')) !== f) note(label + ' NFKC');
    if (f.normalize('NFC') !== f) note(label + ' not NFC');
    if (fold(f) !== f) note(label + ' not idempotent');
    const expected = host(c);
    if (f === expected) continue;
    const folded = hex(f);
    const group =
      f === host(c.toUpperCase())
        ? 'fullCaseFolding'
        : f === expected.toUpperCase().normalize('NFKC')
          ? 'uppercaseFolding'
          : 'other';
    // Only pinned labels are recorded, so seen stays bounded by the fixture.
    if (!pinnedRows[group].has(label))
      differ(group, 'U+' + label + ' unexpected, folds to ' + folded);
    else {
      seen[group].add(label);
      if (pinnedRows[group].get(label) !== folded)
        differ(
          group,
          'U+' +
            label +
            ' folds to ' +
            folded +
            ', expected ' +
            pinnedRows[group].get(label)
        );
    }
  }
  // Pinned deviations that were not found.
  for (const group of groups)
    for (const [label] of pinned[group])
      if (!seen[group].has(label)) differ(group, 'U+' + label + ' missing');
  assert.deepEqual(broken, [], brokenCount + ' failures');
  for (const group of groups)
    assert.deepEqual(
      differences[group],
      [],
      group + ': ' + differenceCount[group] + ' differences'
    );
  assert.deepEqual(
    Object.fromEntries(
      Object.entries(pinned).map(([group, rows]) => [
        group,
        Array.isArray(rows) ? rows.length : rows,
      ])
    ),
    { unicode: '17.0', fullCaseFolding: 76, uppercaseFolding: 172, other: 7 }
  );
});
