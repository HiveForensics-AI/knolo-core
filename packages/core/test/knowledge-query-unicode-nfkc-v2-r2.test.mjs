import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import test from 'node:test';

import {
  appendKnowledgeQueryHistoryV5,
  canonicalCbor,
  createKnowledgeImageV5,
  createKnowledgeQueryHistoryV5,
  decodeCanonicalCbor,
  deserializeKnowledgeQueryHistoryV1,
  queryKnowledgeImageV5,
  serializeKnowledgeQueryHistoryV1,
  textQueryMatcherOfV1,
  verifyKnowledgeQueryHistoryV5,
  verifyKnowledgeQueryResultV5,
} from '../dist/index.js';

const V2 = 'unicode-nfkc-v2';
const encoder = new TextEncoder();
const imageOf = (texts) =>
  createKnowledgeImageV5({
    objects: Object.entries(texts).map(([name, text]) => ({
      kind: 'chunk',
      bytes: encoder.encode(text),
      meta: { name, path: name + '.md' },
    })),
  });
const plan = (textQuery, version) => ({
  version:
    version ??
    (Object.getOwnPropertyDescriptor(textQuery, 'matcher')?.value === V2
      ? 2
      : 1),
  source: 'knowledge-image-v5',
  kind: 'chunk',
  filters: [],
  search: null,
  limit: 10,
  textQuery,
});
const tq = (extra = {}) => ({
  mode: 'any',
  rank: 'id',
  terms: [{ text: 'cafe', phrase: false }],
  ...extra,
});

test('B1: unicode-nfkc-v2 plans use plan version 2, and only they do', async () => {
  const image = await imageOf({ a: 'Le cafe\u0301 ouvre.', b: 'A cafe.' });
  const v2 = queryKnowledgeImageV5(image, plan(tq({ matcher: V2 })));
  assert.equal(v2.plan.version, 2);
  assert.equal(v2.version, 1);
  assert.doesNotThrow(() => verifyKnowledgeQueryResultV5(image, v2));
  for (const matcher of [undefined, 'legacy-v1']) {
    const legacy = queryKnowledgeImageV5(
      image,
      plan(tq(matcher ? { matcher } : {}))
    );
    assert.equal(legacy.plan.version, 1, String(matcher));
  }
  assert.throws(
    () => queryKnowledgeImageV5(image, plan(tq({ matcher: V2 }), 1)),
    /version must be 2 when textQuery\.matcher is 'unicode-nfkc-v2'/
  );
  for (const textQuery of [tq(), tq({ matcher: 'legacy-v1' })])
    assert.throws(
      () => queryKnowledgeImageV5(image, plan(textQuery, 2)),
      /version 2 requires textQuery\.matcher 'unicode-nfkc-v2'/
    );
  for (const version of [0, 3, '2', null])
    assert.throws(
      () => queryKnowledgeImageV5(image, { ...plan(tq()), version }),
      /Malformed V5 query plan\./
    );

  // Query history applies the same rule.
  const history = appendKnowledgeQueryHistoryV5(
    createKnowledgeQueryHistoryV5(),
    v2,
    1
  );
  const bytes = serializeKnowledgeQueryHistoryV1(history);
  assert.equal(
    deserializeKnowledgeQueryHistoryV1(bytes).entries[0].plan.version,
    2
  );
  assert.throws(
    () =>
      appendKnowledgeQueryHistoryV5(
        createKnowledgeQueryHistoryV5(),
        { ...v2, plan: { ...v2.plan, version: 1 } },
        1
      ),
    /Malformed V5 query history plan\./
  );
  const tampered = decodeCanonicalCbor(bytes);
  tampered.entries[0].plan.version = 1;
  assert.throws(
    () => deserializeKnowledgeQueryHistoryV1(canonicalCbor(tampered)),
    /Malformed V5 query history plan\./
  );
});

const OLD_CORE =
  process.env.KNOLO_CORE_625 ?? '/tmp/core625/package/dist/index.js';
test(
  'B1: older @knolo/core releases without matcher support (e.g. 6.2.5/6.2.6) reject unicode-nfkc-v2 results and histories',
  { skip: existsSync(OLD_CORE) ? false : 'KNOLO_CORE_625 not installed' },
  async () => {
    const old = await import(pathToFileURL(OLD_CORE).href);
    const texts = { a: 'Le cafe\u0301 ouvre.', b: 'A cafe.' };
    const image = await imageOf(texts);
    const oldImage = await old.createKnowledgeImageV5({
      objects: Object.entries(texts).map(([name, text]) => ({
        kind: 'chunk',
        bytes: encoder.encode(text),
        meta: { name, path: name + '.md' },
      })),
    });
    assert.equal(oldImage.stateRoot, image.stateRoot);

    const honest = queryKnowledgeImageV5(image, plan(tq({ matcher: V2 })));
    const legacy = queryKnowledgeImageV5(image, plan(tq()));
    assert.equal(honest.hits.length, 1);
    assert.equal(legacy.hits.length, 2);
    // A result with the legacy hits, presented under the v2 plan.
    const forged = {
      ...honest,
      hits: legacy.hits,
      resultRoot: legacy.resultRoot,
    };
    for (const result of [honest, forged])
      assert.throws(
        () => old.verifyKnowledgeQueryResultV5(oldImage, result),
        /Malformed V5 query plan\./
      );
    // The same plans with version 1 are what 6.2.5 would replay as legacy.
    assert.throws(
      () =>
        old.verifyKnowledgeQueryResultV5(oldImage, {
          ...honest,
          plan: { ...honest.plan, version: 1 },
        }),
      /query result root mismatch/
    );

    const history = appendKnowledgeQueryHistoryV5(
      createKnowledgeQueryHistoryV5(),
      honest,
      1
    );
    const bytes = serializeKnowledgeQueryHistoryV1(history);
    assert.throws(
      () => old.deserializeKnowledgeQueryHistoryV1(bytes),
      /Malformed V5 query history plan\./
    );
    // Legacy histories still deserialize on 6.2.5.
    const legacyHistory = appendKnowledgeQueryHistoryV5(
      createKnowledgeQueryHistoryV5(),
      legacy,
      1
    );
    assert.doesNotThrow(() =>
      old.deserializeKnowledgeQueryHistoryV1(
        serializeKnowledgeQueryHistoryV1(legacyHistory)
      )
    );
  }
);

test('B2: with a matcher, arrays and non-plain objects are rejected where planRoot would not bind them', async () => {
  const image = await imageOf({ a: 'A cafe.' });
  const arrayTextQuery = (matcher) => Object.assign([], tq({ matcher }));
  const arrayTerm = (matcher) =>
    tq({
      matcher,
      terms: [Object.assign([], { text: 'cafe', phrase: false })],
    });
  for (const matcher of ['legacy-v1', V2]) {
    assert.throws(
      () => queryKnowledgeImageV5(image, plan(arrayTextQuery(matcher))),
      /with a matcher must be a plain object|accessors are rejected|Malformed V5 query plan/,
      'array textQuery ' + matcher
    );
    assert.throws(
      () => queryKnowledgeImageV5(image, plan(arrayTerm(matcher))),
      /terms with a matcher must be plain objects|accessors are rejected/,
      'array term ' + matcher
    );
    for (const odd of [new Date(0), new Map()]) {
      // A non-plain textQuery is rejected, never copied into a plain record.
      assert.throws(
        () =>
          queryKnowledgeImageV5(
            image,
            plan(Object.assign(odd, tq({ matcher })))
          ),
        /accessors are rejected/,
        'non-plain textQuery ' + matcher
      );
      assert.throws(
        () =>
          queryKnowledgeImageV5(
            image,
            plan(
              tq({
                matcher,
                terms: [
                  Object.assign(new Date(0), { text: 'cafe', phrase: false }),
                ],
              })
            )
          ),
        /accessors are rejected/,
        'non-plain term ' + matcher
      );
    }
    // Plain records, including null-prototype ones, still run.
    assert.equal(
      queryKnowledgeImageV5(
        image,
        plan(
          tq({
            matcher,
            terms: [
              Object.assign(Object.create(null), {
                text: 'cafe',
                phrase: false,
              }),
            ],
          })
        )
      ).hits.length,
      1
    );
  }
  // Without a matcher, an array textQuery ran on main. The snapshot rejects
  // every array that has own keys other than "length" and its indices, with or
  // without a matcher.
  assert.throws(
    () => queryKnowledgeImageV5(image, plan(Object.assign([], tq()), 1)),
    /accessors are rejected/
  );
});

test('M1: with a matcher, executed fields must be enumerable data properties read by index', async () => {
  const image = await imageOf({ a: 'A cafe.', b: 'Tea.' });
  const hidden = (object, key, value) => {
    Object.defineProperty(object, key, { value, enumerable: false });
    return object;
  };
  const getter = (object, key, value) => {
    Object.defineProperty(object, key, { get: () => value, enumerable: true });
    return object;
  };
  const cases = [];
  for (const matcher of ['legacy-v1', V2]) {
    cases.push(['hidden mode', hidden(tq({ matcher }), 'mode', 'any')]);
    cases.push(['getter rank', getter(tq({ matcher }), 'rank', 'id')]);
    cases.push(['hidden terms', hidden(tq({ matcher }), 'terms', tq().terms)]);
    cases.push([
      'getter text',
      tq({ matcher, terms: [getter({ phrase: false }, 'text', 'cafe')] }),
    ]);
    cases.push([
      'hidden phrase',
      tq({ matcher, terms: [hidden({ text: 'cafe' }, 'phrase', false)] }),
    ]);
    const iterated = tq({ matcher, terms: [{ text: 'zzz', phrase: false }] });
    iterated.terms[Symbol.iterator] = function* () {
      yield { text: 'cafe', phrase: false };
    };
    cases.push(['own terms iterator', iterated]);
    const mapped = tq({ matcher });
    mapped.terms.map = () => [{ text: 'zzz', phrase: false }];
    cases.push(['own terms map', mapped]);
    const subclassed = tq({ matcher });
    Object.setPrototypeOf(subclassed.terms, Object.create(Array.prototype));
    cases.push(['terms with foreign prototype', subclassed]);
  }
  for (const [label, textQuery] of cases) {
    // The snapshot rejects an own key other than "length" and the indices, a
    // symbol key and a foreign prototype, so every case is rejected.
    const expectReject = true;
    if (expectReject)
      assert.throws(
        () => queryKnowledgeImageV5(image, plan(textQuery)),
        /enumerable data propert|plain array|accessors are rejected/,
        label
      );
    else
      assert.equal(
        queryKnowledgeImageV5(image, plan(textQuery)).hits.length,
        label === 'own terms iterator' ? 0 : 1,
        label
      );
  }
  // History agrees.
  const good = queryKnowledgeImageV5(image, plan(tq({ matcher: V2 })));
  assert.throws(() =>
    appendKnowledgeQueryHistoryV5(
      createKnowledgeQueryHistoryV5(),
      { ...good, plan: plan(hidden(tq({ matcher: V2 }), 'mode', 'any')) },
      1
    )
  );
});

test('m2: textQueryMatcherOfV1 reads the matcher descriptor like validation', () => {
  const hidden = tq();
  Object.defineProperty(hidden, 'matcher', { value: V2, enumerable: false });
  assert.equal(textQueryMatcherOfV1(hidden), 'legacy-v1');
  let called = 0;
  const accessor = tq();
  Object.defineProperty(accessor, 'matcher', {
    get: () => {
      called += 1;
      return V2;
    },
    enumerable: true,
  });
  assert.equal(textQueryMatcherOfV1(accessor), 'legacy-v1');
  assert.equal(called, 0);
  assert.equal(textQueryMatcherOfV1(tq({ matcher: V2 })), V2);
  assert.equal(textQueryMatcherOfV1(undefined), 'legacy-v1');
});

test('M2: without a matcher, an extra textQuery key survives deserialization as on main', async () => {
  const image = await imageOf({ a: 'A cafe.' });
  const result = queryKnowledgeImageV5(image, plan(tq(), 1));
  const history = appendKnowledgeQueryHistoryV5(
    createKnowledgeQueryHistoryV5(),
    result,
    1
  );
  const tamperedLegacy = decodeCanonicalCbor(
    serializeKnowledgeQueryHistoryV1(history)
  );
  tamperedLegacy.entries[0].plan.textQuery.custom = 1;
  const back = deserializeKnowledgeQueryHistoryV1(
    canonicalCbor(tamperedLegacy)
  );
  assert.equal(Object.hasOwn(back.entries[0].plan.textQuery, 'custom'), false);
  assert.equal(back.historyRoot, history.historyRoot);
  assert.doesNotThrow(() => verifyKnowledgeQueryHistoryV5(back));
  // With a matcher, an extra key is still rejected.
  const strict = queryKnowledgeImageV5(image, plan(tq({ matcher: V2 })));
  const strictHistory = appendKnowledgeQueryHistoryV5(
    createKnowledgeQueryHistoryV5(),
    strict,
    1
  );
  const tampered = decodeCanonicalCbor(
    serializeKnowledgeQueryHistoryV1(strictHistory)
  );
  tampered.entries[0].plan.textQuery.custom = 1;
  assert.throws(
    () => deserializeKnowledgeQueryHistoryV1(canonicalCbor(tampered)),
    /Malformed V5 query history text query\./
  );
});
