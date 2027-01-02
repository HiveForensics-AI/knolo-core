import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { knoloHome } from '../dist/index.js';

test('knoloHome rejects prototype-stripped, cross-realm, and spoofed-toStringTag env objects', () => {
  const strippedDate = new Date();
  Object.setPrototypeOf(strippedDate, Object.prototype);
  strippedDate.KNOLO_HOME = '/tmp/knolo-home';
  assert.throws(() => knoloHome(strippedDate, '/tmp/fallback'), /env/i);

  const spoofedMap = vm.runInNewContext('new Map()');
  Object.setPrototypeOf(spoofedMap, Object.prototype);
  Object.defineProperty(spoofedMap, Symbol.toStringTag, { value: 'Object' });
  spoofedMap.KNOLO_HOME = '/tmp/knolo-home';
  assert.throws(() => knoloHome(spoofedMap, '/tmp/fallback'), /env/i);

  const strippedRegExp = /abc/;
  Object.setPrototypeOf(strippedRegExp, Object.prototype);
  assert.throws(() => knoloHome(strippedRegExp, '/tmp/fallback'), /env/i);

  assert.equal(
    knoloHome(
      Object.assign(Object.create(null), { KNOLO_HOME: '/tmp/knolo-ok' }),
      '/tmp/fallback'
    ),
    '/tmp/knolo-ok'
  );
});
