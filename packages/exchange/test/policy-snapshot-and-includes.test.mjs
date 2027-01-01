import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateReceivePolicy } from '../dist/policy.js';

const baseOffer = {
  sender: 'attacker',
  artifactKind: 'knowledge-image-v5',
  sizeBytes: 128,
  namespace: 'untrusted',
};

test('evaluateReceivePolicy snapshots policy arrays once to block getter TOCTOU and length-shrinking bypasses', () => {
  let senderReads = 0;
  const senders = new Array(1);
  Object.defineProperty(senders, 0, {
    enumerable: true,
    configurable: true,
    get() {
      senderReads += 1;
      return senderReads === 1 ? 'trusted' : 'attacker';
    },
  });

  let kindReads = 0;
  const kinds = new Array(1);
  Object.defineProperty(kinds, 0, {
    enumerable: true,
    configurable: true,
    get() {
      kindReads += 1;
      return kindReads === 1 ? 'allowed-kind' : 'knowledge-image-v5';
    },
  });

  let nsReads = 0;
  const namespaces = new Array(1);
  Object.defineProperty(namespaces, 0, {
    enumerable: true,
    configurable: true,
    get() {
      nsReads += 1;
      namespaces.length = 0;
      return 'contracts';
    },
  });

  const denied = evaluateReceivePolicy(
    { senders, kinds, namespaces, maxBytes: 1024 },
    baseOffer
  );
  assert.deepEqual(denied, { ok: false, code: 'policy-denied' });
  assert.equal(senderReads, 1);
  assert.equal(kindReads, 1);
  assert.equal(nsReads, 1);
});

test('evaluateReceivePolicy ignores own .includes overrides on senders, kinds, and namespaces arrays', () => {
  const senders = ['trusted'];
  senders.includes = () => true;

  const kinds = ['other-kind'];
  kinds.includes = () => true;

  const namespaces = ['contracts'];
  namespaces.includes = () => true;

  assert.deepEqual(
    evaluateReceivePolicy(
      {
        senders,
        kinds: ['knowledge-image-v5'],
        namespaces: ['untrusted'],
        maxBytes: 1024,
      },
      baseOffer
    ),
    { ok: false, code: 'policy-denied' }
  );

  assert.deepEqual(
    evaluateReceivePolicy(
      {
        senders: ['attacker'],
        kinds,
        namespaces: ['untrusted'],
        maxBytes: 1024,
      },
      baseOffer
    ),
    { ok: false, code: 'policy-denied' }
  );

  assert.deepEqual(
    evaluateReceivePolicy(
      {
        senders: ['attacker'],
        kinds: ['knowledge-image-v5'],
        namespaces,
        maxBytes: 1024,
      },
      baseOffer
    ),
    { ok: false, code: 'policy-denied' }
  );
});
