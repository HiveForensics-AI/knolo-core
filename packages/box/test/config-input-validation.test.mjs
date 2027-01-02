import assert from 'node:assert/strict';
import test from 'node:test';

import { BoxError, defaultBoxConfig } from '../dist/index.js';

test('defaultBoxConfig rejects invalid home paths and non-object env', () => {
  assert.throws(
    () => defaultBoxConfig({}, ''),
    (e) => e instanceof BoxError && e.code === 'BOX_CONFIG'
  );
  assert.throws(
    () => defaultBoxConfig({}, '/tmp/bad\0home'),
    (e) => e instanceof BoxError && e.code === 'BOX_CONFIG'
  );
  assert.throws(
    () => defaultBoxConfig(null, '/tmp'),
    (e) => e instanceof BoxError && e.code === 'BOX_CONFIG'
  );
  assert.throws(
    () => defaultBoxConfig([], '/tmp'),
    (e) => e instanceof BoxError && e.code === 'BOX_CONFIG'
  );
});
