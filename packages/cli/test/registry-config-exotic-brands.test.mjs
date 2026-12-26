import assert from 'node:assert/strict';
import test from 'node:test';
import { registryApiUrl } from '../bin/registry/config.mjs';

test('registryApiUrl rejects reparented exotic built-ins and -0 searchParams', () => {
  const ok = registryApiUrl('https://hub.knolo.dev', ['packs'], { limit: 10 });
  assert.equal(ok.searchParams.get('limit'), '10');

  const reparentedDate = Object.assign(new Date(), { limit: 10 });
  Object.setPrototypeOf(reparentedDate, Object.prototype);
  assert.throws(
    () => registryApiUrl('https://hub.knolo.dev', ['packs'], reparentedDate),
    /searchParams must be a plain object/
  );

  const reparentedMap = Object.assign(new Map(), { q: 'test' });
  Object.setPrototypeOf(reparentedMap, null);
  assert.throws(
    () => registryApiUrl('https://hub.knolo.dev', ['packs'], reparentedMap),
    /searchParams must be a plain object/
  );

  assert.throws(
    () => registryApiUrl('https://hub.knolo.dev', ['packs'], { offset: -0 }),
    /must be a primitive value/
  );
});
