import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertProviderCompatible,
  ensureProviderModelId,
} from '../dist/semantic/provider.js';

test('semantic provider helpers reject reparented exotic built-in options', () => {
  const reparentedOpts = new Date();
  Object.setPrototypeOf(reparentedOpts, Object.prototype);
  reparentedOpts.enabled = false;
  reparentedOpts.provider = { modelId: 'embed-v1' };

  assert.equal(ensureProviderModelId(reparentedOpts), undefined);
  assert.throws(() => assertProviderCompatible(reparentedOpts), TypeError);

  const reparentedProviderCfg = new Map();
  Object.setPrototypeOf(reparentedProviderCfg, null);
  reparentedProviderCfg.modelId = 'embed-v1';

  assert.equal(
    ensureProviderModelId({ provider: reparentedProviderCfg }),
    undefined
  );
  assert.throws(
    () =>
      assertProviderCompatible({
        enabled: true,
        queryEmbedding: new Float32Array([1, 0]),
        provider: reparentedProviderCfg,
      }),
    /plain object/
  );
});
