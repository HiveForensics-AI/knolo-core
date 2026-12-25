import assert from 'node:assert/strict';
import test from 'node:test';
import {
  KNOWLEDGE_CATEGORIES,
  normalizeCategories,
} from '../bin/registry/categories.mjs';

test('KNOWLEDGE_CATEGORIES is frozen against mutation', () => {
  assert.equal(Object.isFrozen(KNOWLEDGE_CATEGORIES), true);
  assert.throws(() => {
    KNOWLEDGE_CATEGORIES.push('tampered');
  }, TypeError);
});

test('normalizeCategories rejects -0 bounds, reads min/max once, and ignores array options', () => {
  assert.throws(
    () => normalizeCategories([], { min: -0, max: 0 }),
    RangeError
  );
  assert.throws(
    () => normalizeCategories([], { min: 0, max: -0 }),
    RangeError
  );

  // Single-read of opts.min and opts.max prevents getter TOCTOU.
  let minReads = 0;
  let maxReads = 0;
  const opts = {};
  Object.defineProperty(opts, 'min', {
    enumerable: true,
    get() {
      minReads += 1;
      return minReads === 1 ? 1 : undefined;
    },
  });
  Object.defineProperty(opts, 'max', {
    enumerable: true,
    get() {
      maxReads += 1;
      return maxReads === 1 ? 2 : -1;
    },
  });
  assert.deepEqual(normalizeCategories(['coding'], opts), ['coding']);
  assert.equal(minReads, 1);
  assert.equal(maxReads, 1);

  // Array passed as options must not supply min/max overrides.
  const arrayOpts = [];
  arrayOpts.min = 0;
  assert.throws(
    () => normalizeCategories([], arrayOpts),
    /Choose 1 to 8 categories/
  );
});

test('normalizeCategories rejects sparse arrays, prototype hole lookups, and custom Symbol.iterator spoofing', () => {
  // Sparse array with prototype value at index 0 must not resolve via prototype.
  const sparseWithProto = new Array(1);
  Object.setPrototypeOf(
    sparseWithProto,
    Object.assign(Object.create(Array.prototype), { 0: 'coding' })
  );
  assert.throws(
    () => normalizeCategories(sparseWithProto),
    /--category must be one of/
  );

  // Custom Symbol.iterator yielding valid categories over invalid own elements must be ignored.
  const spoofedIter = ['invalid'];
  spoofedIter[Symbol.iterator] = function* () {
    yield 'coding';
  };
  assert.throws(
    () => normalizeCategories(spoofedIter),
    /--category must be one of/
  );

  // Mid-iteration length mutation must be rejected.
  const growing = ['coding'];
  let reads = 0;
  Object.defineProperty(growing, 0, {
    enumerable: true,
    get() {
      reads += 1;
      growing.push('math');
      return 'coding';
    },
  });
  assert.throws(() => normalizeCategories(growing), /--category must be one of/);
  assert.equal(reads, 1);
});
