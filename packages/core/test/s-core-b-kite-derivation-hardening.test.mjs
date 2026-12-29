import assert from 'node:assert/strict';
import test from 'node:test';
import {
  KiteError,
  deriveKiteWorld,
  labelKiteWorld,
} from '../dist/kite/index.js';

function baseWorld(overrides = {}) {
  return {
    format: 'knolo-kite-world-1',
    question: 'Is deployment approved?',
    stateRoot: 'sha256-' + 'a'.repeat(64),
    semanticRoot: null,
    asOf: null,
    obligations: [
      { id: 'approval', kind: 'authority', met: true, sources: ['s1'], hitIds: ['h1'] },
    ],
    rules: {
      format: 'knolo-kite-rules-1',
      proposition: 'deployment-approved',
      support: ['approval'],
      oppose: [],
      require: [],
      conflicts: [],
      completeness: [],
    },
    completeness: {
      format: 'knolo-kite-completeness-1',
      declarations: [],
    },
    changes: [{ id: 'c1', kind: 'retract', obligationId: 'approval' }],
    bounds: {
      maxGraphNodes: 5000,
      maxVariants: 2048,
      maxCounterfactualChanges: 1,
      maxRetrievals: 64,
    },
    ...overrides,
  };
}

test('deriveKiteWorld rejects -0 bounds and reads bounds/changes/obligations once (no TOCTOU)', () => {
  for (const badBounds of [
    { ...baseWorld().bounds, maxVariants: -0 },
    { ...baseWorld().bounds, maxCounterfactualChanges: -0 },
  ]) {
    assert.throws(
      () => deriveKiteWorld(baseWorld({ bounds: badBounds })),
      (err) => err instanceof KiteError && err.code === 'BOUND_EXCEEDED'
    );
  }

  let maxCfReads = 0;
  let changesReads = 0;
  let obligationsReads = 0;
  const w = baseWorld();
  const bounds = { ...w.bounds };
  Object.defineProperty(bounds, 'maxCounterfactualChanges', {
    enumerable: true,
    get() {
      maxCfReads += 1;
      return maxCfReads === 1 ? 0 : 1;
    },
  });
  Object.defineProperty(w, 'bounds', { enumerable: true, value: bounds });
  const origChanges = w.changes;
  Object.defineProperty(w, 'changes', {
    enumerable: true,
    get() {
      changesReads += 1;
      return origChanges;
    },
  });
  const origObligations = w.obligations;
  Object.defineProperty(w, 'obligations', {
    enumerable: true,
    get() {
      obligationsReads += 1;
      return origObligations;
    },
  });

  const derived = deriveKiteWorld(w);
  assert.equal(maxCfReads, 1);
  assert.equal(changesReads, 1);
  assert.equal(obligationsReads, 1);
  assert.equal(derived.worldsChecked, 1);
});

test('deriveKiteWorld and labelKiteWorld reject exotic built-ins, sparse arrays, inherited fields, and forged met Sets', () => {
  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  const tagSpoofedError = Object.setPrototypeOf(new Error('x'), null);
  Object.defineProperty(tagSpoofedError, Symbol.toStringTag, { value: 'Object' });
  const argsObj = (function () {
    return arguments;
  })();

  for (const exotic of [strippedError, tagSpoofedError, argsObj, new Date(), new Map()]) {
    assert.throws(() => deriveKiteWorld(exotic), (err) => err instanceof KiteError);
    assert.throws(
      () => labelKiteWorld(new Set(), exotic),
      (err) => err instanceof KiteError
    );
    assert.throws(
      () => deriveKiteWorld(baseWorld({ bounds: exotic })),
      (err) => err instanceof KiteError
    );
  }

  // Sparse arrays rejected without mutating Array.prototype.
  const sparseProto = Object.create(Array.prototype);
  sparseProto[1] = { id: 'c2', kind: 'retract', obligationId: 'approval' };
  // eslint-disable-next-line no-sparse-arrays
  const sparseChanges = Object.setPrototypeOf([baseWorld().changes[0], ,], sparseProto);
  assert.throws(
    () => deriveKiteWorld(baseWorld({ changes: sparseChanges })),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );

  // Forged met object (not a real Set) rejected via intrinsic Set.prototype.has.
  assert.throws(
    () => labelKiteWorld({ has: () => true }, baseWorld()),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );
});
