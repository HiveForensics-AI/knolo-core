import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  createOntologyCegProducer,
  runOntologyProducer,
} from '../dist/experimental/kar/authoring/ontology.js';

test('ontology producer rejects prototype-stripped WeakRef and FinalizationRegistry inputs', () => {
  const strippedWeakRef = Object.setPrototypeOf(
    new WeakRef({}),
    Object.prototype
  );
  const strippedReg = vm.runInNewContext(
    'Object.setPrototypeOf(new FinalizationRegistry(() => {}), Object.prototype)'
  );
  assert.throws(() => createOntologyCegProducer(strippedWeakRef));
  assert.throws(() => createOntologyCegProducer(strippedReg));
  assert.equal(runOntologyProducer(strippedWeakRef).ok, false);
  assert.equal(runOntologyProducer(strippedReg).ok, false);
});
