import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateReceivePolicy } from '../dist/policy.js';

const validPolicy = {
  senders: ['agent-a'],
  kinds: ['knowledge-image'],
  maxBytes: 1024,
  namespaces: ['contracts'],
};

const validOffer = {
  sender: 'agent-a',
  artifactKind: 'knowledge-image',
  sizeBytes: 128,
  namespace: 'contracts',
};

function sparseWith(value) {
  const list = new Array(2);
  list[1] = value;
  return list;
}

test('evaluateReceivePolicy rejects sparse policy arrays for senders, kinds, and namespaces', () => {
  assert.deepEqual(
    evaluateReceivePolicy(
      { ...validPolicy, senders: sparseWith('agent-a') },
      validOffer
    ),
    { ok: false, code: 'policy-denied' }
  );
  assert.deepEqual(
    evaluateReceivePolicy(
      { ...validPolicy, kinds: sparseWith('knowledge-image') },
      validOffer
    ),
    { ok: false, code: 'policy-denied' }
  );
  assert.deepEqual(
    evaluateReceivePolicy(
      { ...validPolicy, namespaces: sparseWith('contracts') },
      validOffer
    ),
    { ok: false, code: 'policy-denied' }
  );
});

test('evaluateReceivePolicy rejects negative zero sizeBytes while allowing positive zero', () => {
  assert.deepEqual(
    evaluateReceivePolicy(validPolicy, { ...validOffer, sizeBytes: -0 }),
    { ok: false, code: 'policy-denied' }
  );
  assert.deepEqual(
    evaluateReceivePolicy(validPolicy, { ...validOffer, sizeBytes: 0 }),
    { ok: true, rule: 'receive' }
  );
});
