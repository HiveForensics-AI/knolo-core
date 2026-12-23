import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  createRuleCegProducer,
  runRuleProducer,
} from '../dist/experimental/kar/authoring/rules.js';

function makeFixture() {
  const image = createKnowledgeImageV5({
    actor: 's-core-b-authoring-rules',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('The customer agrees to pay within 30 days.'),
        meta: { source: 'terms.txt' },
      },
    ],
  });
  const pack = {
    format: 'ceg-domain-1',
    id: 'test-rules',
    version: '1',
    conceptKinds: [],
    concepts: [{ name: 'customer' }],
    relations: ['supports'],
    rules: [],
    planTemplates: {},
  };
  return { image: image.bytes, pack };
}

test('runRuleProducer and createRuleCegProducer reject exotic built-ins, non-plain limits, non-Map cache, and throwing getters', () => {
  const fx = makeFixture();
  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  Object.defineProperty(strippedError, Symbol.toStringTag, { value: 'Object' });
  const argsObj = (function () {
    return arguments;
  })();

  for (const exotic of [
    null,
    [],
    strippedError,
    argsObj,
    new Date(),
    new Map(),
    Promise.resolve(1),
    new WeakRef({}),
    new FinalizationRegistry(() => {}),
  ]) {
    assert.throws(() => createRuleCegProducer(exotic), TypeError);
    const res = runRuleProducer(exotic);
    assert.equal(res.ok, false);
    assert.equal(res.diagnostics[0].code, 'CEG_PRODUCER_INPUT');
  }

  // Non-plain limits (e.g. Date, array, number, stripped Error) must NOT silently spread empty!
  for (const badLimits of [42, [], new Date(), strippedError, new Map()]) {
    const res = runRuleProducer({ pack: fx.pack, image: fx.image, limits: badLimits });
    assert.equal(res.ok, false);
    assert.equal(res.diagnostics[0].code, 'CEG_DOMAIN_INVALID');
  }

  // Non-Map cache (fake Map-like object) rejected via intrinsic Map brand check
  const fakeMap = { get: () => undefined, set: () => {} };
  const badCacheRes = runRuleProducer({ pack: fx.pack, image: fx.image, cache: fakeMap });
  assert.equal(badCacheRes.ok, false);
  assert.equal(badCacheRes.diagnostics[0].code, 'CEG_PRODUCER_INPUT');

  // Non-plain catalog fails closed with diagnostic
  const badCatRes = runRuleProducer({ pack: fx.pack, catalog: strippedError });
  assert.equal(badCatRes.ok, false);
  assert.equal(badCatRes.diagnostics[0].code, 'CEG_PRODUCER_INPUT');

  // Throwing getter on input returns diagnostic instead of uncaught throw
  const throwingInput = { pack: fx.pack };
  Object.defineProperty(throwingInput, 'image', {
    enumerable: true,
    get() {
      throw new Error('getter boom');
    },
  });
  const throwingRes = runRuleProducer(throwingInput);
  assert.equal(throwingRes.ok, false);
  assert.equal(throwingRes.diagnostics[0].code, 'CEG_PRODUCER_INPUT');
});

test('runRuleProducer single-reads input fields and fails closed on corrupted cache entries', () => {
  const fx = makeFixture();
  let reads = 0;
  const input = { pack: fx.pack };
  Object.defineProperty(input, 'image', {
    enumerable: true,
    get() {
      reads += 1;
      return reads === 1 ? fx.image : undefined;
    },
  });
  const okRes = runRuleProducer(input);
  assert.equal(okRes.ok, true);
  assert.equal(reads, 1);

  // Corrupted cache entry fails closed cleanly instead of throwing raw SyntaxError
  const cache = new Map();
  const seeded = runRuleProducer({ pack: fx.pack, image: fx.image, cache });
  assert.equal(seeded.ok, true);
  const [cacheKey] = [...cache.keys()];
  cache.set(cacheKey, '{broken json');
  const badCached = runRuleProducer({ pack: fx.pack, image: fx.image, cache });
  assert.equal(badCached.ok, false);
  assert.equal(badCached.diagnostics[0].code, 'CEG_PRODUCER_INPUT');
});
