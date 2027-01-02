import assert from 'node:assert/strict';
import test from 'node:test';
import { validateReflexMRSFrontierV1 } from '../dist/frontier.js';

test('validateReflexMRSFrontierV1 rejects reparented exotic built-ins as frontier envelope', () => {
  const exotic = Object.setPrototypeOf(new Date(), Object.prototype);
  exotic.schema = 'knolo.reflex.mrs-frontier/v1';
  assert.throws(
    () => validateReflexMRSFrontierV1(exotic),
    /Invalid Reflex MRS frontier schema/
  );

  const exoticMap = Object.setPrototypeOf(new Map(), Object.prototype);
  exoticMap.schema = 'knolo.reflex.mrs-frontier/v1';
  assert.throws(
    () => validateReflexMRSFrontierV1(exoticMap),
    /Invalid Reflex MRS frontier schema/
  );
});
