import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CORTEX_DEFAULT_POLICY,
  CortexError,
  resolveCortexPolicy,
  validateCortexPolicy,
} from '../dist/cortex/index.js';

function stripProto(value) {
  return Object.setPrototypeOf(value, null);
}

function attachValidPolicyFields(target) {
  for (const [key, value] of Object.entries(CORTEX_DEFAULT_POLICY)) {
    Object.defineProperty(target, key, {
      value,
      enumerable: true,
      configurable: true,
      writable: true,
    });
  }
  return target;
}

function getArgumentsObject() {
  return arguments;
}

test('resolveCortexPolicy rejects prototype-stripped exotic built-ins', () => {
  const exotics = [
    stripProto(new Date()),
    stripProto(new RegExp('a')),
    stripProto(new Map()),
    stripProto(new Set()),
    stripProto(new WeakMap()),
    stripProto(new WeakSet()),
    stripProto(new Error('boom')),
    stripProto(Promise.resolve()),
    stripProto(new ArrayBuffer(8)),
    stripProto(new Uint8Array(4)),
    stripProto(new Boolean(true)),
    stripProto(new Number(1)),
    stripProto(new String('x')),
    stripProto(getArgumentsObject()),
  ];

  for (const candidate of exotics) {
    assert.throws(
      () => resolveCortexPolicy(candidate),
      (err) =>
        err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
    );
  }
});

test('validateCortexPolicy rejects prototype-stripped Error and spoofed Symbol.toStringTag', () => {
  const strippedError = attachValidPolicyFields(
    Object.setPrototypeOf(new Error('boom'), Object.prototype)
  );
  delete strippedError.message;
  delete strippedError.stack;
  Object.defineProperty(strippedError, Symbol.toStringTag, {
    value: 'Object',
    enumerable: false,
    configurable: true,
  });

  assert.throws(
    () => validateCortexPolicy(strippedError),
    (err) => err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
  );

  const spoofedProto = Object.create(null, {
    [Symbol.toStringTag]: { value: 'Object', enumerable: false },
  });
  const spoofed = attachValidPolicyFields(Object.create(spoofedProto));
  assert.throws(
    () => validateCortexPolicy(spoofed),
    (err) => err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
  );
});

test('resolveCortexPolicy and validateCortexPolicy still accept plain and null-prototype records', () => {
  const nullProto = Object.assign(Object.create(null), { maxRounds: 2 });
  const resolved = resolveCortexPolicy(nullProto);
  assert.equal(resolved.maxRounds, 2);
  assert.deepEqual(validateCortexPolicy(resolved), resolved);
});
