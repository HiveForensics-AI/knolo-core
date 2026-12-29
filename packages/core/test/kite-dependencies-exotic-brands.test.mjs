import assert from 'node:assert/strict';
import test from 'node:test';

import { dependenciesFromDerivation } from '../dist/kite/dependencies.js';
import { KiteError } from '../dist/kite/index.js';

function attachDerivationFields(target, proto = null) {
  Object.setPrototypeOf(target, proto);
  Object.defineProperty(target, 'obligationIds', {
    value: ['ob-1'],
    enumerable: true,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(target, 'sourcePartitions', {
    value: ['src-1'],
    enumerable: true,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(target, 'negativeCollections', {
    value: [],
    enumerable: true,
    configurable: true,
    writable: true,
  });
  return target;
}

function getArgumentsObject() {
  return arguments;
}

test('dependenciesFromDerivation rejects prototype-stripped exotic built-ins', () => {
  const candidates = [
    attachDerivationFields(new Date()),
    attachDerivationFields(new RegExp('a')),
    attachDerivationFields(new Map()),
    attachDerivationFields(new Set()),
    attachDerivationFields(new WeakMap()),
    attachDerivationFields(new WeakSet()),
    attachDerivationFields(new Error('boom'), Object.prototype),
    attachDerivationFields(Promise.resolve()),
    attachDerivationFields(new ArrayBuffer(8)),
    attachDerivationFields(new Uint8Array(4)),
    attachDerivationFields(new Boolean(true)),
    attachDerivationFields(new Number(1)),
    attachDerivationFields(new String('x')),
    attachDerivationFields(getArgumentsObject()),
  ];

  for (const candidate of candidates) {
    assert.throws(
      () => dependenciesFromDerivation(candidate),
      (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
    );
  }
});

test('dependenciesFromDerivation rejects prototype-stripped Error with spoofed Symbol.toStringTag', () => {
  const errObj = attachDerivationFields(new Error('boom'), Object.prototype);
  Object.defineProperty(errObj, Symbol.toStringTag, {
    value: 'Object',
    enumerable: false,
    configurable: true,
  });
  assert.throws(
    () => dependenciesFromDerivation(errObj),
    (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
  );
});

test('dependenciesFromDerivation accepts plain and null-prototype derivations', () => {
  const nullProto = Object.assign(Object.create(null), {
    obligationIds: ['ob-1'],
    sourcePartitions: ['src-1'],
    negativeCollections: ['neg-1'],
  });
  assert.deepEqual(dependenciesFromDerivation(nullProto), {
    obligationIds: ['ob-1'],
    sourcePartitions: ['src-1'],
    negativeCollections: ['neg-1'],
  });
});
