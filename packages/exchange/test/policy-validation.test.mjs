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

test('evaluateReceivePolicy rejects string policy lists instead of substring-matching', () => {
  assert.deepEqual(
    evaluateReceivePolicy(
      {
        senders: 'agent-alpha',
        kinds: 'knowledge-image',
        maxBytes: 1024,
        namespaces: 'contracts',
      },
      {
        sender: 'a',
        artifactKind: 'image',
        sizeBytes: 10,
        namespace: '',
      }
    ),
    { ok: false, code: 'policy-denied' }
  );
});

test('evaluateReceivePolicy ignores inherited properties on policy and offer', () => {
  assert.deepEqual(
    evaluateReceivePolicy(Object.create(validPolicy), validOffer),
    { ok: false, code: 'policy-denied' }
  );
  assert.deepEqual(
    evaluateReceivePolicy(validPolicy, Object.create(validOffer)),
    { ok: false, code: 'policy-denied' }
  );
});

test('evaluateReceivePolicy fails closed on null, malformed lists, and blank fields', () => {
  assert.deepEqual(evaluateReceivePolicy(null, validOffer), {
    ok: false,
    code: 'policy-denied',
  });
  assert.deepEqual(evaluateReceivePolicy(validPolicy, null), {
    ok: false,
    code: 'policy-denied',
  });
  assert.deepEqual(
    evaluateReceivePolicy(
      { ...validPolicy, senders: [undefined] },
      { ...validOffer, sender: undefined }
    ),
    { ok: false, code: 'policy-denied' }
  );
  assert.deepEqual(
    evaluateReceivePolicy(
      { ...validPolicy, namespaces: [] },
      { ...validOffer, namespace: null }
    ),
    { ok: false, code: 'policy-denied' }
  );
  assert.deepEqual(
    evaluateReceivePolicy(
      { ...validPolicy, namespaces: [] },
      { ...validOffer, namespace: '   ' }
    ),
    { ok: false, code: 'policy-denied' }
  );
  assert.deepEqual(
    evaluateReceivePolicy(
      { ...validPolicy, namespaces: undefined },
      validOffer
    ),
    { ok: false, code: 'policy-denied' }
  );
});

test('evaluateReceivePolicy preserves normal allowed offers with own fields', () => {
  assert.deepEqual(evaluateReceivePolicy(validPolicy, validOffer), {
    ok: true,
    rule: 'receive',
  });
  assert.deepEqual(
    evaluateReceivePolicy(
      { ...validPolicy, namespaces: [] },
      { sender: 'agent-a', artifactKind: 'knowledge-image', sizeBytes: 0 }
    ),
    { ok: true, rule: 'receive' }
  );
});
