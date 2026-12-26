import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { assertProviderCompatible } from '../dist/index.js';

test('assertProviderCompatible validates queryEmbedding via intrinsic Float32Array slots and snapshots options once', () => {
  // Cross-realm Float32Array must be accepted.
  const crossVec = vm.runInNewContext('new Float32Array([0.5, 0.25])');
  assert.equal(crossVec instanceof Float32Array, false);
  assert.doesNotThrow(() =>
    assertProviderCompatible({ enabled: true, queryEmbedding: crossVec })
  );

  // Forged Float32Array prototype passing instanceof must fail closed.
  const forged = Object.create(Float32Array.prototype);
  Object.defineProperty(forged, 'length', { value: 4 });
  assert.equal(forged instanceof Float32Array, true);
  assert.throws(
    () => assertProviderCompatible({ enabled: true, queryEmbedding: forged }),
    /Float32Array/i
  );

  // Detached Float32Array must fail closed.
  const ab = new ArrayBuffer(8);
  const detached = new Float32Array(ab);
  detached.set([1, 2]);
  structuredClone(ab, { transfer: [ab] });
  assert.throws(
    () => assertProviderCompatible({ enabled: true, queryEmbedding: detached }),
    /Float32Array/i
  );

  // Single-pass getter read on options.queryEmbedding and options.provider.
  let embReads = 0;
  let provReads = 0;
  const opts = { enabled: true };
  Object.defineProperty(opts, 'queryEmbedding', {
    enumerable: true,
    get() {
      embReads += 1;
      return embReads === 1 ? new Float32Array([1, 2]) : null;
    },
  });
  Object.defineProperty(opts, 'provider', {
    enumerable: true,
    get() {
      provReads += 1;
      return provReads === 1 ? { modelId: 'm1' } : { modelId: 'wrong' };
    },
  });
  assert.doesNotThrow(() =>
    assertProviderCompatible(opts, { modelId: 'm1', embed: async () => [] })
  );
  assert.equal(embReads, 1);
  assert.equal(provReads, 1);
});
