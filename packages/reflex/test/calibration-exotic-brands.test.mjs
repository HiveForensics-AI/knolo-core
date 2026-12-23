import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { calibrateReflexCapabilityV1 } from '../dist/index.js';

function reparent(value, proto, props) {
  Object.setPrototypeOf(value, proto);
  return Object.assign(value, props);
}

test('calibrateReflexCapabilityV1 rejects prototype-stripped exotic built-ins in config', () => {
  const validConfig = {
    modelId: 'gemma4:e2b',
    modelRevision: 'gemma4:e2b',
    family: 'recovery',
    candidateAtomIds: ['atom-a'],
    datasetSplitDigest: 'sha256-' + 'a'.repeat(64),
    minObservations: 1,
  };
  const revoked = Proxy.revocable({ ...validConfig }, {});
  revoked.revoke();

  const exotics = [
    reparent(new WeakRef({}), Object.prototype, validConfig),
    reparent(new WeakRef({}), null, validConfig),
    reparent(new FinalizationRegistry(() => {}), null, validConfig),
    reparent(new Date(), Object.prototype, validConfig),
    reparent(new Map(), null, validConfig),
    reparent(Promise.resolve(), null, validConfig),
    reparent(Object(Symbol('s')), null, validConfig),
    reparent(Object(1n), null, validConfig),
    Object.assign(
      vm.runInNewContext('Object.setPrototypeOf(new WeakRef({}), null)'),
      validConfig
    ),
    revoked.proxy,
  ];
  for (const badConfig of exotics) {
    assert.throws(
      () => calibrateReflexCapabilityV1([], badConfig),
      /Calibration config must be an object/
    );
  }
});
