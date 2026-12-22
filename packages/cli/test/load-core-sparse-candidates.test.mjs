import assert from 'node:assert/strict';
import test from 'node:test';
import { loadCoreModule } from '../bin/load-core.mjs';

test('loadCoreModule rejects sparse arrays and reparented boxed String objects', async () => {
  const sparse = new Array(2);
  sparse[0] = 'node:path';
  await assert.rejects(
    () => loadCoreModule(sparse, () => true),
    (err) =>
      err instanceof TypeError &&
      /sparse array/.test(err.message)
  );

  const reparentedString = new String('node:path');
  Object.setPrototypeOf(reparentedString, Object.prototype);
  await assert.rejects(
    () => loadCoreModule(reparentedString, () => true),
    (err) =>
      err instanceof TypeError &&
      /must be an iterable/.test(err.message)
  );
});
