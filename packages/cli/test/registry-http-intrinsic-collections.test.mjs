import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { getJson } from '../bin/registry/http.mjs';

test('getJson ignores cross-realm and prototype-stripped Map/Set header inputs via intrinsic slots', async () => {
  let seenHeaders = null;
  const fakeFetch = async (_url, init) => {
    seenHeaders = init.headers;
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  const crossRealmMap = vm.runInNewContext(
    'const m = new Map([["x-injected", "1"]]); m.append = () => {}; m'
  );
  assert.equal(crossRealmMap instanceof Map, false);
  await getJson('https://registry.example.com/packs', {
    fetchImpl: fakeFetch,
    headers: crossRealmMap,
  });
  assert.equal(seenHeaders['x-injected'], undefined);

  const strippedSet = new Set(['a']);
  Object.setPrototypeOf(strippedSet, Object.prototype);
  strippedSet['x-smuggled'] = 'bad';
  assert.equal(strippedSet instanceof Set, false);
  await getJson('https://registry.example.com/packs', {
    fetchImpl: fakeFetch,
    headers: strippedSet,
  });
  assert.equal(seenHeaders['x-smuggled'], undefined);
});
