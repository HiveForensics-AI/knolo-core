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

function makeExoticObjects() {
  const strippedError = Object.setPrototypeOf(new Error('boom'), null);
  const reparentedError = Object.setPrototypeOf(
    new Error('boom'),
    Object.prototype
  );
  const taggedOwnError = Object.defineProperty(
    new Error('boom'),
    Symbol.toStringTag,
    { value: 'Object', configurable: true }
  );
  const taggedProtoError = Object.setPrototypeOf(new Error('boom'), {
    [Symbol.toStringTag]: 'Object',
  });
  const taggedPlain = Object.defineProperty({}, Symbol.toStringTag, {
    value: 'Custom',
    configurable: true,
  });

  const reparented = [
    Object.setPrototypeOf(new Date(), Object.prototype),
    Object.setPrototypeOf(new Map(), Object.prototype),
    Object.setPrototypeOf(new Set(), Object.prototype),
    Object.setPrototypeOf(/abc/g, Object.prototype),
    Object.setPrototypeOf(new WeakMap(), Object.prototype),
    Object.setPrototypeOf(new WeakSet(), Object.prototype),
    Object.setPrototypeOf(Promise.resolve(), Object.prototype),
    Object.setPrototypeOf(new ArrayBuffer(4), Object.prototype),
    Object.setPrototypeOf(new DataView(new ArrayBuffer(4)), Object.prototype),
    Object.setPrototypeOf(new Uint8Array(4), Object.prototype),
    Object.setPrototypeOf(new Boolean(true), Object.prototype),
    Object.setPrototypeOf(new Number(1), Object.prototype),
    Object.setPrototypeOf(new String('x'), Object.prototype),
    Object.setPrototypeOf(Object(Symbol('s')), Object.prototype),
    Object.setPrototypeOf(Object(1n), Object.prototype),
    Object.setPrototypeOf(new WeakRef({}), Object.prototype),
  ];

  return [
    new Date(),
    new Map(),
    new Set(),
    /abc/g,
    new Error('boom'),
    strippedError,
    reparentedError,
    taggedOwnError,
    taggedProtoError,
    taggedPlain,
    ...reparented,
  ];
}

test('evaluateReceivePolicy rejects exotic built-ins and prototype-stripped Errors for policy and offer', () => {
  for (const target of makeExoticObjects()) {
    const forgedPolicy = Object.assign(target, validPolicy);
    assert.deepEqual(evaluateReceivePolicy(forgedPolicy, validOffer), {
      ok: false,
      code: 'policy-denied',
    });
  }

  for (const target of makeExoticObjects()) {
    const forgedOffer = Object.assign(target, validOffer);
    assert.deepEqual(evaluateReceivePolicy(validPolicy, forgedOffer), {
      ok: false,
      code: 'policy-denied',
    });
  }
});

test('evaluateReceivePolicy accepts null-prototype plain records and avoids invoking ordinary getters during brand checks', () => {
  const nullPolicy = Object.assign(Object.create(null), validPolicy);
  const nullOffer = Object.assign(Object.create(null), validOffer);
  assert.deepEqual(evaluateReceivePolicy(nullPolicy, nullOffer), {
    ok: true,
    rule: 'receive',
  });

  let senderReads = 0;
  const getterOffer = { ...validOffer };
  Object.defineProperty(getterOffer, 'sender', {
    enumerable: true,
    get() {
      senderReads += 1;
      return 'agent-a';
    },
  });

  let maxBytesReads = 0;
  const getterPolicy = { ...validPolicy };
  Object.defineProperty(getterPolicy, 'maxBytes', {
    enumerable: true,
    get() {
      maxBytesReads += 1;
      return 1024;
    },
  });

  assert.deepEqual(evaluateReceivePolicy(getterPolicy, getterOffer), {
    ok: true,
    rule: 'receive',
  });
  assert.equal(senderReads, 1);
  assert.equal(maxBytesReads, 1);
});
