import assert from 'node:assert/strict';
import test from 'node:test';
import {
  KNOWLEDGE_CATEGORIES,
  normalizeCategories,
} from '../bin/registry/categories.mjs';

test('normalizeCategories ignores exotic built-ins and prototype-stripped Errors as options', () => {
  const dateOpts = new Date();
  dateOpts.min = 0;
  assert.throws(
    () => normalizeCategories([], dateOpts),
    /Choose 1 to 8 categories/
  );

  const mapOpts = new Map();
  mapOpts.min = 0;
  assert.throws(
    () => normalizeCategories([], mapOpts),
    /Choose 1 to 8 categories/
  );

  const strippedError = Object.setPrototypeOf(new Error('boom'), null);
  strippedError.min = 0;
  assert.throws(
    () => normalizeCategories([], strippedError),
    /Choose 1 to 8 categories/
  );

  const spoofedError = Object.setPrototypeOf(new Error('boom'), null);
  Object.defineProperty(spoofedError, Symbol.toStringTag, {
    value: 'Object',
    configurable: true,
  });
  spoofedError.min = 0;
  assert.throws(
    () => normalizeCategories([], spoofedError),
    /Choose 1 to 8 categories/
  );

  const { proxy: revokedOpts, revoke } = Proxy.revocable({ min: 0 }, {});
  revoke();
  assert.throws(
    () => normalizeCategories([], revokedOpts),
    /Choose 1 to 8 categories/
  );

  // Null-prototype plain options still work as intended.
  const nullProtoOpts = Object.create(null);
  nullProtoOpts.min = 0;
  nullProtoOpts.max = 2;
  assert.deepEqual(normalizeCategories([], nullProtoOpts), []);
});

test('normalizeCategories rejects unsatisfiable min bounds, oversized/spoofed Proxy lengths, and revoked Proxy values', () => {
  assert.throws(
    () =>
      normalizeCategories(null, {
        min: KNOWLEDGE_CATEGORIES.length + 1,
        max: KNOWLEDGE_CATEGORIES.length + 2,
      }),
    RangeError
  );

  const oversizedProxy = new Proxy(['coding'], {
    get(target, prop, receiver) {
      if (prop === 'length') return 10_000_000;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => normalizeCategories(oversizedProxy),
    /--category must be one of/
  );

  const negZeroLengthProxy = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => normalizeCategories(negZeroLengthProxy, { min: 0 }),
    /--category must be one of/
  );

  const { proxy: revokedValues, revoke } = Proxy.revocable(['coding'], {});
  revoke();
  assert.throws(
    () => normalizeCategories(revokedValues),
    /--category must be one of/
  );

  // Inherited options keys are ignored while own valid categories deduplicate cleanly.
  const inheritedOpts = Object.create({ min: 0, max: 1 });
  assert.throws(
    () => normalizeCategories([], inheritedOpts),
    /Choose 1 to 8 categories/
  );
  assert.deepEqual(
    normalizeCategories(['coding', 'math', 'coding'], { min: 1, max: 2 }),
    ['coding', 'math']
  );
});
