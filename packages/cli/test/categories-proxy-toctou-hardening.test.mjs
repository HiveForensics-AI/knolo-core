import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeCategories } from '../bin/registry/categories.mjs';

test('normalizeCategories rejects revoked Proxy values and revoked Proxy options without raw TypeError', () => {
  const { proxy: revokedValues, revoke: revokeValues } = Proxy.revocable(
    ['coding'],
    {}
  );
  revokeValues();
  assert.throws(
    () => normalizeCategories(revokedValues),
    /--category must be one of/
  );

  const { proxy: revokedOptions, revoke: revokeOptions } = Proxy.revocable(
    { min: 1 },
    {}
  );
  revokeOptions();
  assert.throws(
    () => normalizeCategories(['coding'], revokedOptions),
    RangeError
  );
});

test('normalizeCategories rejects negative, -0, fractional, and throwing Proxy array lengths', () => {
  for (const badLength of [-1, -0, 1.5, Number.POSITIVE_INFINITY]) {
    const proxy = new Proxy(['coding'], {
      get(target, prop, receiver) {
        if (prop === 'length') return badLength;
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.throws(
      () => normalizeCategories(proxy, { min: 0 }),
      /--category must be one of/
    );
  }

  const throwingLength = new Proxy(['coding'], {
    get(target, prop, receiver) {
      if (prop === 'length') throw new Error('length boom');
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => normalizeCategories(throwingLength, { min: 0 }),
    /--category must be one of/
  );
});

test('normalizeCategories reads array elements and options in a single pass via getOwnPropertyDescriptor without TOCTOU prototype leak', () => {
  Object.defineProperty(Object.prototype, '0', {
    value: 'coding',
    configurable: true,
    writable: true,
  });
  Object.defineProperty(Object.prototype, 'min', {
    value: 0,
    configurable: true,
    writable: true,
  });
  try {
    // Proxy that deletes index 0 during getOwnPropertyDescriptor; a hasOwnProperty + values[0]
    // double-read would fall through to Object.prototype[0] ('coding').
    const targetArr = ['math'];
    let elemGetCalls = 0;
    const toctouArr = new Proxy(targetArr, {
      getOwnPropertyDescriptor(target, prop) {
        const desc = Reflect.getOwnPropertyDescriptor(target, prop);
        if (prop === '0') {
          delete target[0];
        }
        return desc;
      },
      get(target, prop, receiver) {
        if (prop === '0') elemGetCalls += 1;
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.deepEqual(normalizeCategories(toctouArr), ['math']);
    assert.equal(elemGetCalls, 0);

    // Proxy that deletes min during getOwnPropertyDescriptor; a hasOwnProperty + record.min
    // double-read would fall through to Object.prototype.min (0) instead of reading 2.
    const targetOpts = { min: 2, max: 3 };
    let minGetCalls = 0;
    const toctouOpts = new Proxy(targetOpts, {
      getOwnPropertyDescriptor(target, prop) {
        const desc = Reflect.getOwnPropertyDescriptor(target, prop);
        if (prop === 'min') {
          delete target.min;
        }
        return desc;
      },
      get(target, prop, receiver) {
        if (prop === 'min') minGetCalls += 1;
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.throws(
      () => normalizeCategories(['coding'], toctouOpts),
      /Choose 2 to 3 categories/
    );
    assert.equal(minGetCalls, 0);
  } finally {
    delete Object.prototype['0'];
    delete Object.prototype.min;
  }
});

test('normalizeCategories resists Object.prototype.value, Object.prototype.get, and Array.prototype.includes pollution', () => {
  const arr = [];
  Object.defineProperty(arr, 0, {
    enumerable: true,
    configurable: true,
    get() {
      return 'coding';
    },
  });
  Object.defineProperty(arr, 1, {
    enumerable: true,
    configurable: true,
    get() {
      return 'math';
    },
  });
  arr.length = 2;

  // Write-only accessor property must not invoke polluted Object.prototype.get.
  const writeOnly = [];
  Object.defineProperty(writeOnly, 0, {
    enumerable: true,
    configurable: true,
    set() {},
  });
  writeOnly.length = 1;

  Object.defineProperty(Object.prototype, 'value', {
    value: 'science',
    configurable: true,
    writable: true,
  });
  Object.defineProperty(Object.prototype, 'get', {
    value: () => 'news',
    configurable: true,
    writable: true,
  });
  const origIncludes = Array.prototype.includes;
  Array.prototype.includes = () => true;
  try {
    assert.deepEqual(normalizeCategories(arr), ['coding', 'math']);
    assert.throws(
      () => normalizeCategories(writeOnly),
      /--category must be one of/
    );
  } finally {
    delete Object.prototype.value;
    delete Object.prototype.get;
    Array.prototype.includes = origIncludes;
  }
});
