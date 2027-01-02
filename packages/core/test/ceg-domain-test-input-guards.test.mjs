import assert from 'node:assert/strict';
import test from 'node:test';

import { testDomainFixtures } from '../dist/experimental/kar/authoring/index.js';

test('testDomainFixtures rejects exotic pack objects, non-arrays, and sparse fixture arrays', () => {
  const strippedPack = new WeakRef({});
  Object.setPrototypeOf(strippedPack, Object.prototype);
  Object.assign(strippedPack, { id: 'p1', rules: [] });
  assert.throws(
    () => testDomainFixtures(strippedPack, []),
    /Domain pack must be a plain object/i
  );
  assert.throws(
    () => testDomainFixtures({ id: 'p1', rules: [] }, null),
    /Domain fixtures must be an array/i
  );
  const sparse = [undefined];
  delete sparse[0];
  assert.throws(
    () => testDomainFixtures({ id: 'p1', rules: [] }, sparse),
    /sparse holes/i
  );
});
