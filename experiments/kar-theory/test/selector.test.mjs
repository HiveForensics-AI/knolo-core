import test from 'node:test';
import assert from 'node:assert/strict';
import { isApplicable, maskOf, selfTestSelectors } from '../src/selector.mjs';

test('maskOf fails closed on >31 facts, sparse arrays, mutating length, and revoked proxies', () => {
  const required = Array.from({ length: 33 }, (_, i) => `f${i}`);
  assert.throws(() => maskOf(['f32'], required), /at most 31 required facts/i);
  assert.equal(
    maskOf(['f0', 'f30'], required.slice(0, 31)),
    (1 << 0) | (1 << 30)
  );

  const rev = Proxy.revocable(['f0'], {});
  rev.revoke();
  assert.throws(() => maskOf(['f0'], rev.proxy), TypeError);
  assert.throws(() => maskOf(rev.proxy, ['f0']), TypeError);

  const sparse = [];
  sparse[10_000_000] = 'f0';
  const t0 = performance.now();
  assert.throws(() => maskOf(['f0'], sparse), RangeError);
  assert.ok(performance.now() - t0 < 50);

  let lenCalls = 0;
  const mutLen = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenCalls += 1;
        return lenCalls === 1 ? 0 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(() => maskOf(['f0'], mutLen), TypeError);
});

test('isApplicable fails closed on NaN authority, missing asOf, inherited props, revoked proxies, and stripped exotics', () => {
  assert.equal(
    isApplicable(
      { authority: Number.NaN },
      { minAuthority: 5, asOf: '2024-06-15' }
    ),
    false
  );
  assert.equal(
    isApplicable(
      { authority: 10 },
      { minAuthority: Number.NaN, asOf: '2024-06-15' }
    ),
    false
  );
  assert.equal(
    isApplicable(
      { validFrom: '2024-01-01' },
      { minAuthority: null, asOf: undefined }
    ),
    false
  );
  assert.equal(
    isApplicable({ validTo: '2024-01-01' }, { minAuthority: null, asOf: null }),
    false
  );
  assert.equal(
    isApplicable(
      { validFrom: '2024-01-01', validTo: '2025-01-01', authority: 5 },
      { minAuthority: 5, asOf: '2024-06-15' }
    ),
    true
  );

  assert.equal(
    isApplicable(Object.create({ authority: 10 }), {
      minAuthority: 5,
      asOf: '2024-06-15',
    }),
    false
  );

  const rev = Proxy.revocable({}, {});
  rev.revoke();
  assert.equal(isApplicable(rev.proxy, { minAuthority: null }), false);
  assert.equal(isApplicable({}, rev.proxy), false);

  const rej = Promise.reject(new Error('handled'));
  rej.catch(() => {});
  for (const ex of [
    new Error('x'),
    new EventTarget(),
    new Headers(),
    new FormData(),
    new Response(),
    new Request('https://example.com'),
    new Intl.Segmenter(),
    new Intl.DisplayNames(['en'], { type: 'language' }),
    new WeakRef({}),
    new Map().entries(),
    new Set().values(),
    rej,
  ]) {
    Object.setPrototypeOf(ex, Object.prototype);
    ex.authority = 10;
    assert.equal(isApplicable(ex, { minAuthority: 5 }), false);
    Object.setPrototypeOf(ex, null);
    assert.equal(isApplicable(ex, { minAuthority: 5 }), false);
  }
});

test('built-in selector self-tests remain green', () => {
  selfTestSelectors();
});
