import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { validateReflexMRSProblemV1 } from '../dist/index.js';

test('validateReflexMRSProblemV1 rejects exotic built-ins and reads atom numeric fields once', () => {
  const strippedDate = new Date();
  Object.setPrototypeOf(strippedDate, Object.prototype);
  strippedDate.atoms = [];
  strippedDate.intercept = 0;
  strippedDate.successThreshold = 0.5;
  assert.throws(
    () => validateReflexMRSProblemV1(strippedDate),
    /MRS atoms are required/i
  );

  const crossRealmMap = vm.runInNewContext('new Map()');
  Object.setPrototypeOf(crossRealmMap, Object.prototype);
  crossRealmMap.id = 'a1';
  crossRealmMap.tokenCost = 10;
  crossRealmMap.contribution = 1;
  assert.throws(
    () =>
      validateReflexMRSProblemV1({
        atoms: [crossRealmMap],
        intercept: 0,
        successThreshold: 0.5,
      }),
    /MRS atom must be an object/i
  );

  let costReads = 0;
  const atom = { id: 'a1', contribution: 1 };
  Object.defineProperty(atom, 'tokenCost', {
    enumerable: true,
    get() {
      costReads += 1;
      return costReads === 1 ? 10 : -1;
    },
  });
  validateReflexMRSProblemV1({
    atoms: [atom],
    intercept: 0,
    successThreshold: 0.5,
  });
  assert.equal(costReads, 1);
});
