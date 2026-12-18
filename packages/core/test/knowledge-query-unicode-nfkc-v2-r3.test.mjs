import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
  verifyKnowledgeQueryHistoryV5,
  verifyKnowledgeQueryResultV5,
} from '../dist/index.js';

const V2 = 'unicode-nfkc-v2';
const encoder = new TextEncoder();
const imageOf = async (texts) =>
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
const historyOf = (result) =>
  appendKnowledgeQueryHistoryV5(createKnowledgeQueryHistoryV5(), result, 1);

test('r3 B1: a getter at a terms index is rejected before it runs', async () => {
  const image = await imageOf({ a: 'A cafe.' });
  for (const matcher of ['legacy-v1', V2]) {
    const good = { text: 'cafe', phrase: false };
    const bad = { text: '\uD800', phrase: false };
    const terms = [good];
    let calls = 0;
    Object.defineProperty(terms, '0', {
      enumerable: true,
      configurable: true,
      get() {
        calls += 1;
        Object.defineProperty(terms, '0', {
          value: bad,
          enumerable: true,
          configurable: true,
          writable: true,
        });
        return good;
      },
    });
    assert.throws(
      () => queryKnowledgeImageV5(image, plan(tq({ matcher, terms }))),
      /enumerable data properties|accessors are rejected|Malformed V5 query plan/,
      matcher
    );
    assert.equal(calls, 0, 'getter ran for ' + matcher);
    // History uses the same validation.
    const honest = queryKnowledgeImageV5(image, plan(tq({ matcher })));
    const terms2 = [good];
    let calls2 = 0;
    Object.defineProperty(terms2, '0', {
      enumerable: true,
      configurable: true,
      get() {
        calls2 += 1;
        return good;
      },
    });
    assert.throws(() =>
      historyOf({
        ...honest,
        plan: { ...honest.plan, textQuery: tq({ matcher, terms: terms2 }) },
      })
    );
    assert.equal(calls2, 0, 'history getter ran for ' + matcher);
  }
  // Plain data terms still run.
  assert.equal(
    queryKnowledgeImageV5(image, plan(tq({ matcher: V2 }))).hits.length,
    1
  );
});

test('r3 B2: plan.version and plan.textQuery must be own enumerable data properties', async () => {
  const image = await imageOf({ a: 'A cafe.' });
  const hide = (object, key) =>
    Object.defineProperty(object, key, { enumerable: false });
  const accessor = (object, key, counter) => {
    const value = object[key];
    Object.defineProperty(object, key, {
      enumerable: true,
      configurable: true,
      get() {
        counter.calls += 1;
        return value;
      },
    });
  };
  for (const matcher of ['legacy-v1', V2]) {
    for (const key of ['version', 'textQuery']) {
      assert.throws(
        () => queryKnowledgeImageV5(image, hide(plan(tq({ matcher })), key)),
        /enumerable data properties|accessors are rejected|Malformed V5 query plan/,
        'hidden ' + key + ' ' + matcher
      );
      const counter = { calls: 0 };
      const p = plan(tq({ matcher }));
      accessor(p, key, counter);
      assert.throws(
        () => queryKnowledgeImageV5(image, p),
        /must not be accessors|accessors are rejected/,
        'accessor ' + key + ' ' + matcher
      );
      assert.equal(counter.calls, 0, 'accessor ran: ' + key + ' ' + matcher);
    }
    // A plan that is an array is not a plain object.
    assert.throws(
      () =>
        queryKnowledgeImageV5(image, Object.assign([], plan(tq({ matcher })))),
      /enumerable data properties|accessors are rejected|Malformed V5 query plan/,
      'array plan ' + matcher
    );
    // Replay applies the same rule.
    const honest = queryKnowledgeImageV5(image, plan(tq({ matcher })));
    assert.throws(
      () =>
        verifyKnowledgeQueryResultV5(image, {
          ...honest,
          plan: hide({ ...honest.plan }, 'textQuery'),
        }),
      /enumerable data properties|accessors are rejected|Malformed V5 query plan/,
      'replay hidden textQuery ' + matcher
    );
    // History applies it too, on append and on verification.
    assert.throws(
      () => historyOf({ ...honest, plan: hide({ ...honest.plan }, 'version') }),
      /Malformed V5 query history plan\./,
      'history hidden version ' + matcher
    );
    const history = historyOf(honest);
    assert.doesNotThrow(() => verifyKnowledgeQueryHistoryV5(history));
    const entry = history.entries[0];
    assert.throws(
      () =>
        verifyKnowledgeQueryHistoryV5({
          ...history,
          entries: [{ ...entry, plan: hide({ ...entry.plan }, 'textQuery') }],
        }),
      /Malformed V5 query history plan\./,
      'history verify hidden textQuery ' + matcher
    );
  }
  // An accessor that returns a legacy textQuery first cannot switch later.
  let reads = 0;
  const switching = plan(tq());
  Object.defineProperty(switching, 'textQuery', {
    enumerable: true,
    configurable: true,
    get() {
      reads += 1;
      return reads === 1 ? tq() : tq({ matcher: V2 });
    },
  });
  assert.throws(
    () => queryKnowledgeImageV5(image, switching),
    /must not be accessors|accessors are rejected/
  );
  assert.equal(reads, 0);
  // A hidden known field is not committed by canonical CBOR, so it is
  // rejected for legacy plans too.
  assert.throws(
    () => queryKnowledgeImageV5(image, hide(plan(tq(), 1), 'textQuery')),
    /accessors are rejected/
  );
  // Serialized histories still deserialize and verify.
  const v2 = queryKnowledgeImageV5(image, plan(tq({ matcher: V2 })));
  const bytes = serializeKnowledgeQueryHistoryV1(historyOf(v2));
  assert.doesNotThrow(() =>
    verifyKnowledgeQueryHistoryV5(deserializeKnowledgeQueryHistoryV1(bytes))
  );
});

test('r3 m1: with a matcher, symbol and non-enumerable extra keys are rejected', async () => {
  const image = await imageOf({ a: 'A cafe.' });
  const symbolKey = tq({ matcher: V2 });
  symbolKey[Symbol('extra')] = 1;
  const hiddenKey = tq({ matcher: V2 });
  Object.defineProperty(hiddenKey, 'extra', { value: 1, enumerable: false });
  const termSymbol = tq({
    matcher: V2,
    terms: [{ text: 'cafe', phrase: false, [Symbol('extra')]: 1 }],
  });
  for (const textQuery of [symbolKey, hiddenKey, termSymbol]) {
    assert.throws(
      () => queryKnowledgeImageV5(image, plan(textQuery)),
      /Unknown V5 text query key|allow only text and phrase|accessors are rejected/
    );
    const honest = queryKnowledgeImageV5(image, plan(tq({ matcher: V2 })));
    assert.throws(() =>
      historyOf({
        ...honest,
        plan: { ...honest.plan, textQuery },
      })
    );
  }
});

// Older @knolo/core releases without matcher support (6.2.5/6.2.6) accept a plan only when plan.version is 1: their
// assertExecutablePlan starts with plan.version !== 1, and its history
// validatePlan does the same. This check runs in CI without any download.
const acceptsOn625 = (version) => version === 1 || version === 1n;

test('r3 M1: committed fixture, unicode-nfkc-v2 plans are version 2 and older cores without matcher support (6.2.5/6.2.6) reject them', async () => {
  const fixture = JSON.parse(
    readFileSync(
      new URL('./fixtures/plan-version-2-compat.json', import.meta.url),
      'utf8'
    )
  );
  const image = await imageOf({ a: 'Le cafe\u0301 ouvre.', b: 'A cafe.' });
  assert.equal(image.stateRoot, fixture.stateRoot);
  const fromHex = (hex) => new Uint8Array(Buffer.from(hex, 'hex'));
  const v2Plan = decodeCanonicalCbor(fromHex(fixture.v2.planCbor));
  const legacyPlan = decodeCanonicalCbor(fromHex(fixture.legacy.planCbor));
  assert.equal(Number(v2Plan.version), 2);
  assert.equal(v2Plan.textQuery.matcher, V2);
  assert.equal(acceptsOn625(v2Plan.version), false);
  assert.equal(Number(legacyPlan.version), 1);
  assert.equal(acceptsOn625(legacyPlan.version), true);

  // The fixture still matches what this branch produces.
  const v2 = queryKnowledgeImageV5(image, plan(tq({ matcher: V2 })));
  const legacy = queryKnowledgeImageV5(image, plan(tq(), 1));
  assert.equal(
    Buffer.from(canonicalCbor(v2.plan)).toString('hex'),
    fixture.v2.planCbor
  );
  assert.equal(v2.resultRoot, fixture.v2.resultRoot);
  assert.equal(v2.hits.length, fixture.v2.hits);
  assert.equal(legacy.hits.length, fixture.legacy.hits);
  assert.doesNotThrow(() => verifyKnowledgeQueryResultV5(image, v2));

  for (const [label, result, expected] of [
    ['v2', v2, fixture.v2.history],
    ['legacy', legacy, fixture.legacy.history],
  ]) {
    assert.equal(
      Buffer.from(serializeKnowledgeQueryHistoryV1(historyOf(result))).toString(
        'hex'
      ),
      expected,
      label
    );
    const decoded = decodeCanonicalCbor(fromHex(expected));
    const version = decoded.entries[0].plan.version;
    assert.equal(acceptsOn625(version), label === 'legacy', label);
  }
  assert.doesNotThrow(() =>
    deserializeKnowledgeQueryHistoryV1(fromHex(fixture.v2.history))
  );
});
