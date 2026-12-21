import assert from 'node:assert/strict';
import test from 'node:test';
import { discoverObligation, namedRetrieval } from '../dist/kite/discover.js';
import { KiteError } from '../dist/kite/errors.js';

test('namedRetrieval wraps throwing Proxy traps on hitIds in KiteError(KITE_OBLIGATION_UNBOUND)', () => {
  const throwingLength = new Proxy(['hit-1'], {
    getOwnPropertyDescriptor(target, prop) {
      if (prop === 'length') throw new Error('length trap exploded');
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
  });
  assert.throws(
    () => namedRetrieval('ob-1', 'q', 'q', throwingLength),
    (err) => err instanceof KiteError && err.code === 'KITE_OBLIGATION_UNBOUND'
  );

  const throwingElem = new Proxy(['hit-1'], {
    getOwnPropertyDescriptor(target, prop) {
      if (prop === '0') throw new Error('elem trap exploded');
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
  });
  assert.throws(
    () => namedRetrieval('ob-1', 'q', 'q', throwingElem),
    (err) => err instanceof KiteError && err.code === 'KITE_OBLIGATION_UNBOUND'
  );

  const getterElem = [];
  Object.defineProperty(getterElem, '0', {
    enumerable: true,
    get() {
      throw new Error('getter exploded');
    },
  });
  assert.throws(
    () => namedRetrieval('ob-1', 'q', 'q', getterElem),
    (err) => err instanceof KiteError && err.code === 'KITE_OBLIGATION_UNBOUND'
  );
});

test('discoverObligation rejects non-plain objects and wraps throwing Proxy/getter traps in typed KiteError', async () => {
  const exoticMounted = new Date();
  exoticMounted.v5 = {};
  await assert.rejects(
    () => discoverObligation(exoticMounted, { id: 'ob-1', term: 'term' }),
    (err) => err instanceof KiteError && err.code === 'KITE_IMAGE_INVALID'
  );

  const throwingMounted = new Proxy(
    {},
    {
      getPrototypeOf() {
        throw new Error('proto trap');
      },
    }
  );
  await assert.rejects(
    () => discoverObligation(throwingMounted, { id: 'ob-1', term: 'term' }),
    (err) => err instanceof KiteError && err.code === 'KITE_IMAGE_INVALID'
  );

  const throwingV5Getter = {};
  Object.defineProperty(throwingV5Getter, 'v5', {
    enumerable: true,
    get() {
      throw new Error('v5 getter failed');
    },
  });
  await assert.rejects(
    () => discoverObligation(throwingV5Getter, { id: 'ob-1', term: 'term' }),
    (err) => err instanceof KiteError && err.code === 'KITE_IMAGE_INVALID'
  );

  const exoticObligation = new Map();
  exoticObligation.id = 'ob-1';
  exoticObligation.term = 'term';
  await assert.rejects(
    () => discoverObligation({ v5: {} }, exoticObligation),
    (err) => err instanceof KiteError && err.code === 'KITE_OBLIGATION_UNBOUND'
  );

  const throwingObligationTerm = { id: 'ob-1' };
  Object.defineProperty(throwingObligationTerm, 'term', {
    enumerable: true,
    get() {
      throw new Error('term getter failed');
    },
  });
  await assert.rejects(
    () => discoverObligation({ v5: {} }, throwingObligationTerm),
    (err) => err instanceof KiteError && err.code === 'KITE_OBLIGATION_UNBOUND'
  );
});
