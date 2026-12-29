import assert from 'node:assert/strict';
import test from 'node:test';
import { KarError } from '../dist/experimental/kar/types.js';

test('KarError rejects lone UTF-16 surrogates in code and message while allowing valid surrogate pairs', () => {
  assert.throws(() => new KarError('KAR_\uD800', 'bad plan'), TypeError);
  assert.throws(() => new KarError('KAR_\uDC00', 'bad plan'), TypeError);
  assert.throws(() => new KarError('KAR_ERR', 'bad \uD800 plan'), TypeError);
  assert.throws(() => new KarError('KAR_ERR', 'bad \uDC00 plan'), TypeError);
  assert.throws(() => new KarError('KAR_ERR', '\uDC00\uD800'), TypeError);

  const valid = new KarError('KAR_ERR', 'valid pair \uD83D\uDE00', [
    {
      code: 'OK_\uD800',
      path: 'plan\0bad',
      message: 'keep \uD83D\uDE00',
    },
  ]);
  assert.equal(valid.code, 'KAR_ERR');
  assert.equal(valid.message, 'valid pair \uD83D\uDE00');
  assert.deepEqual(valid.errors, [
    { code: '', path: '', message: 'keep \uD83D\uDE00' },
  ]);
});

test('KarError freezes cloned errors list and each cloned issue object', () => {
  const err = new KarError('KAR_PLAN_INVALID', 'bad plan', [
    { code: 'E1', path: 'plan.depth', message: 'negative' },
  ]);
  assert.equal(Object.isFrozen(err.errors), true);
  assert.equal(Object.isFrozen(err.errors[0]), true);
  assert.throws(() => {
    err.errors.push({ code: 'E2', path: 'p', message: 'm' });
  }, TypeError);
  assert.throws(() => {
    err.errors[0].message = 'mutated';
  }, TypeError);

  const empty = new KarError('KAR_PLAN_INVALID', 'bad plan');
  assert.equal(Object.isFrozen(empty.errors), true);
  assert.deepEqual(empty.errors, []);
});

test('KarError handles huge sparse arrays, MAX_SAFE_INTEGER Proxy length, and -0 length without hanging', () => {
  const sparse = [];
  sparse[2_000_000_000] = {
    code: 'KAR_SPARSE',
    path: 'plan.rules[2000000000]',
    message: 'found without O(length) scan',
  };
  const t0 = performance.now();
  const fromSparse = new KarError('KAR_ERR', 'sparse test', sparse);
  const sparseMs = performance.now() - t0;
  assert.ok(sparseMs < 200, `Expected <200ms, got ${sparseMs}ms`);
  assert.deepEqual(fromSparse.errors, [
    {
      code: 'KAR_SPARSE',
      path: 'plan.rules[2000000000]',
      message: 'found without O(length) scan',
    },
  ]);
  assert.equal(Object.isFrozen(fromSparse.errors), true);

  const maxLenProxy = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return Number.MAX_SAFE_INTEGER;
      return Reflect.get(target, prop, receiver);
    },
  });
  const t1 = performance.now();
  const fromMaxProxy = new KarError('KAR_ERR', 'proxy max len', maxLenProxy);
  const proxyMs = performance.now() - t1;
  assert.ok(proxyMs < 200, `Expected <200ms, got ${proxyMs}ms`);
  assert.deepEqual(fromMaxProxy.errors, []);
  assert.equal(Object.isFrozen(fromMaxProxy.errors), true);

  const negZeroProxy = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  const fromNegZero = new KarError('KAR_ERR', 'neg zero len', negZeroProxy);
  assert.deepEqual(fromNegZero.errors, []);

  const throwingKeysProxy = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return 5000;
      return Reflect.get(target, prop, receiver);
    },
    ownKeys() {
      throw new Error('ownKeys boom');
    },
  });
  const fromThrowingKeys = new KarError(
    'KAR_ERR',
    'throwing ownKeys',
    throwingKeysProxy
  );
  assert.deepEqual(fromThrowingKeys.errors, []);
});

test('KarError sorts sparse Proxy numeric indices deterministically and caps huge dense issue lists', () => {
  const backing = Object.assign([], {
    3000: { code: 'C3000', path: 'p3000', message: 'second' },
    1500: { code: 'C1500', path: 'p1500', message: 'first' },
  });
  const unsortedProxy = new Proxy(backing, {
    ownKeys() {
      return ['3000', '1500', 'length'];
    },
  });
  const errOrdered = new KarError(
    'KAR_ERR',
    'ordered sparse proxy',
    unsortedProxy
  );
  assert.deepEqual(errOrdered.errors, [
    { code: 'C1500', path: 'p1500', message: 'first' },
    { code: 'C3000', path: 'p3000', message: 'second' },
  ]);

  const dense = [];
  for (let i = 0; i < 1500; i += 1) {
    dense.push({ code: `E_${i}`, path: `p[${i}]`, message: 'issue' });
  }
  const errCapped = new KarError('KAR_ERR', 'capped dense', dense);
  assert.equal(errCapped.errors.length, 1024);
  assert.equal(errCapped.errors[0].code, 'E_0');
  assert.equal(errCapped.errors[1023].code, 'E_1023');
  assert.equal(Object.isFrozen(errCapped.errors), true);
  assert.equal(Object.isFrozen(errCapped.errors[1023]), true);
});
