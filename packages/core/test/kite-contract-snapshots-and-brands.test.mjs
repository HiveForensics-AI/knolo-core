import assert from 'node:assert/strict';
import test from 'node:test';

import {
  KiteError,
  parseKiteContract,
  resolveKiteBounds,
} from '../dist/kite/index.js';

function attachProps(target, props, proto = null) {
  Object.setPrototypeOf(target, proto);
  for (const [key, value] of Object.entries(props)) {
    Object.defineProperty(target, key, {
      value,
      enumerable: true,
      configurable: true,
      writable: true,
    });
  }
  return target;
}

const VALID_OBLIGATION = {
  id: 'policy',
  kind: 'authority',
  term: 'security policy',
};

const VALID_CONTRACT = {
  format: 'knolo-kite-contract-1',
  question: 'Can contractor A access production?',
  obligations: [VALID_OBLIGATION],
};

test('parseKiteContract and resolveKiteBounds reject exotic built-ins including prototype-stripped Error', () => {
  const exoticContract = attachProps(new Map(), VALID_CONTRACT);
  assert.throws(
    () => parseKiteContract(exoticContract),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );

  const exoticObligation = attachProps(
    new Error('boom'),
    VALID_OBLIGATION,
    Object.prototype
  );
  Object.defineProperty(exoticObligation, Symbol.toStringTag, {
    value: 'Object',
    enumerable: false,
    configurable: true,
  });
  assert.throws(
    () =>
      parseKiteContract({
        ...VALID_CONTRACT,
        obligations: [exoticObligation],
      }),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );

  const exoticBounds = attachProps(new Date(), { maxGraphNodes: 10 });
  assert.throws(
    () => resolveKiteBounds(exoticBounds),
    (err) => err instanceof KiteError && err.code === 'BOUND_EXCEEDED'
  );
});

test('parseKiteContract reads fields once and rejects sparse or length-mutating obligations arrays', () => {
  let idReads = 0;
  let kindReads = 0;
  let termReads = 0;
  let obligationsReads = 0;

  const contract = {
    format: 'knolo-kite-contract-1',
    question: 'Can contractor A access production?',
    get obligations() {
      obligationsReads += 1;
      return [
        {
          get id() {
            idReads += 1;
            return 'policy';
          },
          get kind() {
            kindReads += 1;
            return 'authority';
          },
          get term() {
            termReads += 1;
            return 'security policy';
          },
        },
      ];
    },
  };

  const parsed = parseKiteContract(contract);
  assert.equal(obligationsReads, 1);
  assert.equal(idReads, 1);
  assert.equal(kindReads, 1);
  assert.equal(termReads, 1);
  assert.equal(parsed.obligations[0].id, 'policy');

  // Sparse hole must be rejected
  // eslint-disable-next-line no-sparse-arrays
  const sparse = [VALID_OBLIGATION, ,];
  assert.throws(
    () => parseKiteContract({ ...VALID_CONTRACT, obligations: sparse }),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );

  // Mid-loop length mutation must be rejected
  const mutating = [
    VALID_OBLIGATION,
    { id: 'approval', kind: 'evidence', term: 'contractor approval' },
  ];
  Object.defineProperty(mutating, 0, {
    enumerable: true,
    configurable: true,
    get() {
      mutating.length = 1;
      return VALID_OBLIGATION;
    },
  });
  assert.throws(
    () => parseKiteContract({ ...VALID_CONTRACT, obligations: mutating }),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );
});

test('parseKiteContract rejects comma-key bypasses', () => {
  const commaKeyContract = {
    'format,obligations': 'knolo-kite-contract-1',
    question: 'Can contractor A access production?',
  };
  assert.throws(
    () => parseKiteContract(commaKeyContract),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );
});
