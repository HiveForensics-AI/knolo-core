import test from 'node:test';
import assert from 'node:assert/strict';
import { buildIndex } from '../dist/indexer.js';

test('buildIndex: revoked Proxy as blocks or block entry throws clean TypeError', () => {
  const { proxy: revokedBlocks, revoke: revokeBlocks } = Proxy.revocable(
    [],
    {}
  );
  revokeBlocks();
  assert.throws(() => buildIndex(revokedBlocks), {
    name: 'TypeError',
    message: 'Blocks must be an array.',
  });

  const { proxy: revokedBlock, revoke: revokeBlock } = Proxy.revocable({}, {});
  revokeBlock();
  assert.throws(() => buildIndex([revokedBlock]), {
    name: 'TypeError',
    message: 'Each block must be an object.',
  });
});

test('buildIndex: invalid Proxy lengths (-0, negative, NaN, huge DoS) are rejected immediately', () => {
  for (const badLen of [-0, -1, Number.NaN, 1.5, Number.POSITIVE_INFINITY]) {
    const proxy = new Proxy([], {
      getOwnPropertyDescriptor(target, prop) {
        if (prop === 'length') {
          return {
            value: badLen,
            writable: true,
            enumerable: false,
            configurable: false,
          };
        }
        return Reflect.getOwnPropertyDescriptor(target, prop);
      },
      get(target, prop, receiver) {
        if (prop === 'length') return badLen;
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.throws(() => buildIndex(proxy), {
      name: 'TypeError',
    });
  }

  const hugeProxy = new Proxy([], {
    getOwnPropertyDescriptor(target, prop) {
      if (prop === 'length') {
        return {
          value: 2_000_000_000,
          writable: true,
          enumerable: false,
          configurable: false,
        };
      }
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
    get(target, prop, receiver) {
      if (prop === 'length') return 2_000_000_000;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(() => buildIndex(hugeProxy), {
    name: 'RangeError',
  });
});

test('buildIndex: single-pass descriptor reads avoid double-trap TOCTOU and detect mid-loop length mutation', () => {
  let idReads = 0;
  let textReads = 0;
  let observedIdThis = null;
  let observedTextThis = null;
  const block = {};
  Object.defineProperty(block, 'id', {
    enumerable: true,
    configurable: true,
    get() {
      idReads += 1;
      observedIdThis = this;
      return 1;
    },
  });
  Object.defineProperty(block, 'text', {
    enumerable: true,
    configurable: true,
    get() {
      textReads += 1;
      observedTextThis = this;
      return 'hello world';
    },
  });

  const result = buildIndex([block]);
  assert.equal(idReads, 1);
  assert.equal(textReads, 1);
  assert.equal(observedIdThis, block);
  assert.equal(observedTextThis, block);
  assert.ok(result.lexicon.length >= 2);

  // Mid-loop length mutation via getter
  const mutatingBlocks = [];
  mutatingBlocks.push({
    get id() {
      mutatingBlocks.push({ id: 2, text: 'extra' });
      return 1;
    },
    text: 'first',
  });
  assert.throws(() => buildIndex(mutatingBlocks), {
    name: 'TypeError',
    message: 'Blocks array length changed during indexing.',
  });
});

test('buildIndex: throwing getter on block property is normalized to TypeError', () => {
  const badBlock = {
    get id() {
      throw new Error('secret boom');
    },
    text: 'hello',
  };
  assert.throws(() => buildIndex([badBlock]), {
    name: 'TypeError',
  });
});

test('buildIndex: accepts real zero blockId and token position 0 while rejecting -0', () => {
  const result = buildIndex([{ id: 0, text: 'alpha beta' }]);
  assert.ok(result.lexicon.includes('alpha'));
  assert.throws(() => buildIndex([{ id: -0, text: 'alpha' }]), RangeError);
});
