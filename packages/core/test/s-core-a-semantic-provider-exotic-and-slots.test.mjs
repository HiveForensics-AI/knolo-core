import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  assertProviderCompatible,
  ensureProviderModelId,
} from '../dist/index.js';

function detachArrayBuffer(ab) {
  structuredClone(ab, { transfer: [ab] });
  return ab;
}

const mockProvider = {
  modelId: 'nomic-embed-text',
  async embedQuery() {
    return new Float32Array([1, 0]);
  },
  async embedTexts() {
    return [];
  },
};

function makeExotics(fields) {
  const strippedError = Object.assign(Object.setPrototypeOf(new Error('x'), null), fields);
  const tagSpoofedError = Object.defineProperty(
    Object.assign(Object.setPrototypeOf(new Error('x'), null), fields),
    Symbol.toStringTag,
    { value: 'Object', configurable: true }
  );
  const argsObj = (function () {
    return Object.assign(arguments, fields);
  })();
  const strippedMap = Object.assign(Object.setPrototypeOf(new Map(), null), fields);
  const revoked = Proxy.revocable({ ...fields }, {});
  revoked.revoke();
  return [strippedError, tagSpoofedError, argsObj, strippedMap, revoked.proxy];
}

test('semantic provider rejects prototype-stripped Errors, tag-spoofed Errors, arguments, exotic built-ins, and revoked proxies', () => {
  for (const bad of makeExotics({ enabled: true, provider: { type: 'ollama', modelId: 'nomic-embed-text' } })) {
    assert.equal(ensureProviderModelId(bad), undefined);
    assert.throws(() => assertProviderCompatible(bad, mockProvider), TypeError);
  }
  for (const badProvCfg of makeExotics({ type: 'ollama', modelId: 'nomic-embed-text' })) {
    assert.equal(ensureProviderModelId({ provider: badProvCfg }), undefined);
    assert.throws(
      () => assertProviderCompatible({ enabled: true, provider: badProvCfg }, mockProvider),
      /plain object/i
    );
  }
});

test('assertProviderCompatible reads each property once and validates Float32Array queryEmbedding via intrinsic slots', () => {
  let embReads = 0;
  let provReads = 0;
  let modelReads = 0;
  const provCfg = { type: 'ollama' };
  Object.defineProperty(provCfg, 'modelId', {
    enumerable: true,
    get() {
      modelReads += 1;
      return modelReads === 1 ? 'nomic-embed-text' : 'evil-model';
    },
  });
  const opts = { enabled: true };
  Object.defineProperty(opts, 'queryEmbedding', {
    enumerable: true,
    get() {
      embReads += 1;
      return embReads === 1 ? vm.runInNewContext('new Float32Array([1, 0])') : null;
    },
  });
  Object.defineProperty(opts, 'provider', {
    enumerable: true,
    get() {
      provReads += 1;
      return provReads === 1 ? provCfg : null;
    },
  });
  assert.doesNotThrow(() => assertProviderCompatible(opts, mockProvider));
  assert.equal(embReads, 1);
  assert.equal(provReads, 1);
  assert.equal(modelReads, 1);

  // Detached Float32Array and non-finite Float32Array must be rejected cleanly on Node 20 and Node 22.
  const ab = new ArrayBuffer(8);
  const detached = new Float32Array(ab);
  detachArrayBuffer(ab);
  assert.throws(
    () => assertProviderCompatible({ enabled: true, queryEmbedding: detached }),
    /Float32Array/i
  );
  assert.throws(
    () => assertProviderCompatible({ enabled: true, queryEmbedding: new Float32Array([1, Number.NaN]) }),
    /Float32Array/i
  );
  assert.throws(
    () => assertProviderCompatible({ enabled: true, queryEmbedding: new Float64Array([1, 0]) }),
    /Float32Array/i
  );
});
