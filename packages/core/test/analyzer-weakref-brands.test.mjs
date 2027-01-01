import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { ANALYZER_PROFILES, analyzerProfileDigest } from '../dist/index.js';

function reparentProfile(obj, proto) {
  Object.setPrototypeOf(obj, proto);
  Object.assign(obj, ANALYZER_PROFILES['knolo-analyzer/en-technical-v1']);
  return obj;
}

test('analyzerProfileDigest rejects prototype-stripped and cross-realm WeakRef and FinalizationRegistry', () => {
  const candidates = [
    reparentProfile(new WeakRef({}), Object.prototype),
    reparentProfile(new WeakRef({}), null),
    reparentProfile(vm.runInNewContext('new WeakRef({})'), Object.prototype),
    reparentProfile(new FinalizationRegistry(() => {}), Object.prototype),
    reparentProfile(new FinalizationRegistry(() => {}), null),
    reparentProfile(
      vm.runInNewContext('new FinalizationRegistry(() => {})'),
      Object.prototype
    ),
  ];
  for (const profile of candidates) {
    assert.throws(
      () => analyzerProfileDigest(profile),
      /Invalid analyzer profile/i
    );
  }
});
