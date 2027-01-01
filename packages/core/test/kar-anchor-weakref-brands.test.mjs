import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { anchorRoot } from '../dist/experimental/kar/anchor.js';
import { KarError } from '../dist/experimental/kar/index.js';

function reparentCommitment(obj, proto) {
  Object.setPrototypeOf(obj, proto);
  Object.assign(obj, { mode: null, procedure: null, witness: null, nodes: [] });
  return obj;
}

test('anchorRoot rejects prototype-stripped and cross-realm WeakRef and FinalizationRegistry', () => {
  const candidates = [
    reparentCommitment(new WeakRef({}), Object.prototype),
    reparentCommitment(new WeakRef({}), null),
    reparentCommitment(vm.runInNewContext('new WeakRef({})'), Object.prototype),
    reparentCommitment(new FinalizationRegistry(() => {}), Object.prototype),
    reparentCommitment(new FinalizationRegistry(() => {}), null),
    reparentCommitment(
      vm.runInNewContext('new FinalizationRegistry(() => {})'),
      Object.prototype
    ),
  ];
  for (const commitment of candidates) {
    assert.throws(
      () => anchorRoot(commitment),
      (err) =>
        err instanceof KarError &&
        /anchor commitment must be an object/i.test(err.message)
    );
  }
});
