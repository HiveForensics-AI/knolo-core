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

test('normalizeCategories rejects WebIDL/Streams/EventTarget/Intl/Iterator/rejected Promise exotics without unhandledRejection, preserves Proxy non-caching, and guards 0->-0 mutating length', () => {
  const exotics = [
    new URL('https://example.test'),
    new URLSearchParams('a=1'),
    new DOMException('boom'),
    new Map().entries(),
    new Set().values(),
    (function* () {})(),
    new WeakRef({}),
    new FinalizationRegistry(() => {}),
    new EventTarget(),
    new Headers(),
    new FormData(),
    new Response(),
    new Request('https://example.invalid'),
    new ReadableStream(),
    new Intl.NumberFormat('en-US'),
    new Intl.Segmenter('en-US'),
    new Intl.DisplayNames(['en'], { type: 'region' }),
    Promise.reject(new Error('probe-reject')),
  ];
  for (const raw of exotics) {
    const stripped = Object.assign(Object.setPrototypeOf(raw, null), {
      min: 0,
    });
    assert.throws(
      () => normalizeCategories([], stripped),
      /Choose 1 to 8 categories/
    );
  }

  // Proxy must not be cached across calls if its tag changes dynamically.
  let tagOn = false;
  const mutProxy = new Proxy(
    { min: 0, max: 2 },
    {
      has(target, prop) {
        if (prop === Symbol.toStringTag) return tagOn;
        return Reflect.has(target, prop);
      },
      getOwnPropertyDescriptor(target, prop) {
        if (prop === Symbol.toStringTag) {
          return tagOn
            ? { value: 'Spoof', configurable: true, enumerable: false }
            : undefined;
        }
        return Reflect.getOwnPropertyDescriptor(target, prop);
      },
    }
  );
  assert.deepEqual(normalizeCategories([], mutProxy), []);
  tagOn = true;
  assert.throws(
    () => normalizeCategories([], mutProxy),
    /Choose 1 to 8 categories/
  );

  // 0 -> -0 length mutation is rejected.
  let reads = 0;
  const mutZero = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        reads += 1;
        return reads === 1 ? 0 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => normalizeCategories(mutZero, { min: 0 }),
    /--category must be one of/
  );
});
