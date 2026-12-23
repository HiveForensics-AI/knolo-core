import assert from 'node:assert/strict';
import test from 'node:test';
import { calibrateReflexCapabilityV1 } from '../dist/index.js';

const SPLIT_DIGEST = `sha256-${'a'.repeat(64)}`;

function makeConfig(overrides = {}) {
  return {
    modelId: 'm1',
    modelRevision: 'rev-1',
    family: 'support',
    candidateAtomIds: ['a1', 'a2'],
    datasetSplitDigest: SPLIT_DIGEST,
    minObservations: 4,
    ...overrides,
  };
}

function makeObservation(index, overrides = {}) {
  return {
    schema: 'knolo.reflex.ablation-observation/v1',
    id: `obs-${index + 1}`,
    modelId: 'm1',
    modelRevision: 'rev-1',
    family: 'support',
    queryId: `q-${index + 1}`,
    datasetSplit: 'calibration',
    atomIds: index % 2 === 0 ? ['a1'] : ['a2'],
    success: index % 2 === 0,
    ...overrides,
  };
}

function makeExoticTargets() {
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
  const inheritedTaggedPlain = Object.create({
    [Symbol.toStringTag]: 'Custom',
  });

  const targets = [
    new Date(),
    new Map([['a1', 1]]),
    new Set(['a1']),
    /abc/g,
    new Error('boom'),
    strippedError,
    reparentedError,
    taggedOwnError,
    taggedProtoError,
    taggedPlain,
    inheritedTaggedPlain,
    new Int32Array([0]),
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

  if (typeof SharedArrayBuffer === 'function') {
    targets.push(
      Object.setPrototypeOf(new SharedArrayBuffer(4), Object.prototype)
    );
  }

  return targets;
}

test('calibrateReflexCapabilityV1 rejects exotic built-ins and prototype-stripped Errors in config and observations', () => {
  const validObservations = Array.from({ length: 4 }, (_, index) =>
    makeObservation(index)
  );
  const validConfig = makeConfig();

  for (const target of makeExoticTargets()) {
    const forgedConfig = Object.assign(target, makeConfig());
    assert.throws(
      () => calibrateReflexCapabilityV1(validObservations, forgedConfig),
      /Calibration config must be an object\./
    );
  }

  for (const target of makeExoticTargets()) {
    const forgedObservation = Object.assign(target, makeObservation(0));
    assert.throws(
      () =>
        calibrateReflexCapabilityV1(
          [forgedObservation, ...validObservations.slice(1)],
          validConfig
        ),
      /Invalid Reflex ablation observation schema\./
    );
  }
});

test('calibrateReflexCapabilityV1 accepts null-prototype records, class instances, and uncloned getters', () => {
  let unusedGetterReads = 0;
  const config = Object.assign(Object.create(null), makeConfig());
  Object.defineProperty(config, 'unusedExtra', {
    enumerable: true,
    get() {
      unusedGetterReads += 1;
      throw new Error('unrelated getter must not be evaluated');
    },
  });

  class PlainObservation {
    constructor(index) {
      Object.assign(this, makeObservation(index));
    }
  }

  const observations = [
    Object.assign(Object.create(null), makeObservation(0)),
    new PlainObservation(1),
    new PlainObservation(2),
    new PlainObservation(3),
  ];

  const result = calibrateReflexCapabilityV1(observations, config);
  assert.equal(unusedGetterReads, 0);
  assert.equal(result.observations, 4);
  assert.equal(result.successes, 2);
});
