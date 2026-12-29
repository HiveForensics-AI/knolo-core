import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateDevelopment,
  generateHoldout,
  generateNegative,
  DEV_COUNT,
  HOLDOUT_COUNT,
  NEGATIVE_COUNT,
} from '../src/corpus.mjs';

function simpleTokenize(text) {
  return (
    String(text)
      .toLowerCase()
      .match(/[a-z0-9]+(?:-[a-z0-9]+)*/g)
      ?.map((term) => ({ term })) ?? []
  );
}

test('corpus generators validate tokenize and reject revoked function Proxies', () => {
  const revokedFn = Proxy.revocable(() => [], {});
  revokedFn.revoke();

  for (const fn of [generateDevelopment, generateHoldout, generateNegative]) {
    for (const bad of [
      null,
      undefined,
      42,
      'tokenize',
      {},
      [],
      revokedFn.proxy,
    ]) {
      assert.throws(() => fn(bad), {
        name: 'TypeError',
        message: /tokenize must be a/i,
      });
    }
  }
});

test('corpus generators reject malformed, sparse, inherited-term, oversized, and mutated tokenize results', () => {
  assert.throws(() => generateDevelopment(() => ({})), {
    name: 'TypeError',
    message: /array/i,
  });
  assert.throws(() => generateHoldout(() => undefined), {
    name: 'TypeError',
    message: /array/i,
  });
  assert.throws(() => generateNegative(() => 'bad'), {
    name: 'TypeError',
    message: /array/i,
  });

  const revokedArr = Proxy.revocable([{ term: 'lantern' }], {});
  revokedArr.revoke();
  assert.throws(() => generateDevelopment(() => revokedArr.proxy), {
    name: 'TypeError',
    message: /array/i,
  });

  assert.throws(
    () =>
      generateDevelopment(() => {
        const arr = new Array(2);
        arr[0] = { term: 'lantern' };
        return arr;
      }),
    { name: 'TypeError', message: /sparse|token/i }
  );

  const protoToken = Object.create({ term: 'lantern' });
  assert.throws(() => generateHoldout(() => [protoToken]), {
    name: 'TypeError',
    message: /term/i,
  });

  assert.throws(() => generateNegative(() => [{ term: null }]), {
    name: 'TypeError',
    message: /term/i,
  });

  const revokedTok = Proxy.revocable({ term: 'lantern' }, {});
  revokedTok.revoke();
  assert.throws(() => generateDevelopment(() => [revokedTok.proxy]), {
    name: 'TypeError',
    message: /token|term/i,
  });

  assert.throws(() => generateDevelopment(() => new Array(100_000)), {
    name: 'RangeError',
    message: /maximum/i,
  });

  const mutatingArr = [];
  const mutatingToken = {
    get term() {
      mutatingArr.push({ term: 'extra' });
      return 'lantern';
    },
  };
  mutatingArr.push(mutatingToken);
  assert.throws(() => generateDevelopment(() => mutatingArr), {
    name: 'TypeError',
    message: /mutated/i,
  });
});

test('corpus generators respect Proxy get traps and return isolated passage facts', () => {
  const proxiedTokenize = (text) =>
    simpleTokenize(text).map(
      (tok) =>
        new Proxy(
          { term: tok.term },
          {
            get(target, prop, receiver) {
              return Reflect.get(target, prop, receiver);
            },
          }
        )
    );

  const dev = generateDevelopment(proxiedTokenize);
  assert.equal(dev.length, DEV_COUNT);
  const holdout = generateHoldout(proxiedTokenize);
  assert.equal(holdout.length, HOLDOUT_COUNT);
  const negative = generateNegative(proxiedTokenize);
  assert.equal(negative.length, NEGATIVE_COUNT);

  dev[0].passages[0].facts.push('mutated');
  const dev2 = generateDevelopment(simpleTokenize);
  assert.ok(!dev2[0].passages[0].facts.includes('mutated'));
});

test('rejects tokenizer output exceeding cumulative character budget', () => {
  const hugeTokenize = () => [{ term: 'a'.repeat(100_001) }];
  assert.throws(() => generateDevelopment(hugeTokenize), RangeError);
  assert.throws(() => generateHoldout(hugeTokenize), RangeError);
  assert.throws(() => generateNegative(hugeTokenize), RangeError);
});
