import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { evaluateReceivePolicy } from '../dist/index.js';

test('evaluateReceivePolicy rejects exotic built-ins (including prototype-stripped and cross-realm) for policy and offer', () => {
  const validPolicy = {
    senders: ['alice'],
    kinds: ['image'],
    maxBytes: 1024,
    namespaces: ['default'],
  };
  const validOffer = {
    sender: 'alice',
    artifactKind: 'image',
    sizeBytes: 100,
    namespace: 'default',
  };
  assert.deepEqual(evaluateReceivePolicy(validPolicy, validOffer), {
    ok: true,
    rule: 'receive',
  });

  const strippedDatePolicy = new Date();
  Object.setPrototypeOf(strippedDatePolicy, Object.prototype);
  Object.assign(strippedDatePolicy, validPolicy);
  assert.deepEqual(evaluateReceivePolicy(strippedDatePolicy, validOffer), {
    ok: false,
    code: 'policy-denied',
  });

  const crossRealmMapOffer = vm.runInNewContext('new Map()');
  Object.setPrototypeOf(crossRealmMapOffer, Object.prototype);
  Object.assign(crossRealmMapOffer, validOffer);
  assert.deepEqual(evaluateReceivePolicy(validPolicy, crossRealmMapOffer), {
    ok: false,
    code: 'policy-denied',
  });
});
