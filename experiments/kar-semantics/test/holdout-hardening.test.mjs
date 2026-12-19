import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateHoldout,
  generateNegative,
  HOLDOUT_COUNT,
  NEGATIVE_COUNT,
} from '../src/holdout.mjs';

function simpleTokenize(text) {
  return (
    String(text)
      .toLowerCase()
      .match(/[a-z0-9]+(?:-[a-z0-9]+)*/g)
      ?.map((term) => ({ term })) ?? []
  );
}

test('generateHoldout and generateNegative validate tokenize and reject revoked function Proxies', () => {
  const revokedFn = Proxy.revocable(() => [], {});
  revokedFn.revoke();

  for (const bad of [
    null,
    undefined,
    123,
    'tokenize',
    {},
    [],
    revokedFn.proxy,
  ]) {
    assert.throws(() => generateHoldout(bad), {
      name: 'TypeError',
      message: /tokenize must be a/i,
    });
    assert.throws(() => generateNegative(bad), {
      name: 'TypeError',
      message: /tokenize must be a/i,
    });
  }
});

test('generateHoldout and generateNegative reject malformed, sparse, inherited-term, oversized, and mutated tokenize results', () => {
  assert.throws(() => generateHoldout(() => 'not-an-array'), {
    name: 'TypeError',
    message: /array/i,
  });
  assert.throws(() => generateNegative(() => null), {
    name: 'TypeError',
    message: /array/i,
  });

  const revokedArr = Proxy.revocable([{ term: 'alpha' }], {});
  revokedArr.revoke();
  assert.throws(() => generateHoldout(() => revokedArr.proxy), {
    name: 'TypeError',
    message: /array/i,
  });

  assert.throws(
    () =>
      generateHoldout(() => {
        const arr = new Array(2);
        arr[0] = { term: 'alpha' };
        return arr;
      }),
    { name: 'TypeError', message: /sparse|token/i }
  );

  const protoToken = Object.create({ term: 'inherited' });
  assert.throws(() => generateHoldout(() => [protoToken]), {
    name: 'TypeError',
    message: /term/i,
  });

  assert.throws(() => generateNegative(() => [{ term: 42 }]), {
    name: 'TypeError',
    message: /term/i,
  });

  const revokedTok = Proxy.revocable({ term: 'alpha' }, {});
  revokedTok.revoke();
  assert.throws(() => generateHoldout(() => [revokedTok.proxy]), {
    name: 'TypeError',
    message: /token|term/i,
  });

  assert.throws(() => generateHoldout(() => new Array(100_000)), {
    name: 'RangeError',
    message: /maximum/i,
  });

  const mutatingArr = [];
  const mutatingToken = {
    get term() {
      mutatingArr.push({ term: 'extra' });
      return 'alpha';
    },
  };
  mutatingArr.push(mutatingToken);
  assert.throws(() => generateHoldout(() => mutatingArr), {
    name: 'TypeError',
    message: /mutated/i,
  });
});

test('generateHoldout and generateNegative respect Proxy get traps and return isolated passage facts', () => {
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

  const holdout = generateHoldout(proxiedTokenize);
  assert.equal(holdout.length, HOLDOUT_COUNT);
  const negative = generateNegative(proxiedTokenize);
  assert.equal(negative.length, NEGATIVE_COUNT);

  holdout[0].passages[0].facts.push('mutated');
  const holdout2 = generateHoldout(simpleTokenize);
  assert.ok(!holdout2[0].passages[0].facts.includes('mutated'));
});

test('rejects tokenizer output exceeding cumulative character budget', () => {
  const hugeTokenize = () => [{ term: 'a'.repeat(100_001) }];
  assert.throws(() => generateHoldout(hugeTokenize), RangeError);
  assert.throws(() => generateNegative(hugeTokenize), RangeError);
});
