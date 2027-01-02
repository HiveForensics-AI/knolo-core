import assert from 'node:assert/strict';
import test from 'node:test';
import { collectRegistryList } from '../bin/registry/pages.mjs';

test('collectRegistryList rejects exotic built-ins for options and searchParams', async () => {
  const base = {
    registry: 'https://hub.knolo.dev',
    segments: ['packs'],
    itemKey: 'packs',
    fetchImpl: async () => new Response(JSON.stringify({ packs: [] }), { status: 200 }),
  };

  const reparentedOptions = Object.assign(new Date(), base);
  Object.setPrototypeOf(reparentedOptions, Object.prototype);
  await assert.rejects(
    () => collectRegistryList(reparentedOptions),
    /options must be an object/
  );

  const reparentedParams = Object.assign(new Map(), { q: 'test' });
  Object.setPrototypeOf(reparentedParams, Object.prototype);
  await assert.rejects(
    () => collectRegistryList({ ...base, searchParams: reparentedParams }),
    /searchParams must be an object/
  );
});
