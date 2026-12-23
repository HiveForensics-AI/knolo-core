import assert from 'node:assert/strict';
import test from 'node:test';
import { KiteError } from '../dist/kite/errors.js';
import {
  certificateFromResult,
  parseKiteCertificate,
} from '../dist/kite/certificate.js';

function makeValidCert() {
  return {
    format: 'knolo-kite-certificate-1',
    verdict: 'WARRANTED_IN_SCOPE',
    baseWorld: 'SUPPORTED_CLOSED',
    question: 'Does policy allow export?',
    asOf: null,
    stateRoot: 'sha256-' + 'a'.repeat(64),
    semanticRoot: null,
    invarianceRoot: 'sha256-' + 'b'.repeat(64),
    worldsChecked: 1,
    agrees: true,
    witness: null,
    variantsChecked: 1,
    counterfactualChanges: 0,
    met: ['ob1'],
    unmet: [],
    negativeCollections: [],
    obligationIds: ['ob1'],
    sourcePartitions: ['doc.md'],
  };
}

test('parseKiteCertificate rejects comma-key collisions, reads verdict/list items once, and rejects exotic built-ins', () => {
  const isMismatch = (err) =>
    err instanceof KiteError && err.code === 'KITE_CERTIFICATE_MISMATCH';

  // Key literally named "agrees,asOf" must NOT collide with separate "agrees" and "asOf" keys.
  const forgedKeys = { ...makeValidCert() };
  delete forgedKeys.agrees;
  delete forgedKeys.asOf;
  forgedKeys['agrees,asOf'] = true;
  assert.throws(() => parseKiteCertificate(forgedKeys), isMismatch);

  // verdict getter and list element getters read exactly once (no TOCTOU).
  let verdictReads = 0;
  let itemReads = 0;
  const cert = makeValidCert();
  Object.defineProperty(cert, 'verdict', {
    enumerable: true,
    get() {
      verdictReads += 1;
      return verdictReads === 1 ? 'WARRANTED_IN_SCOPE' : 'BOUND_EXCEEDED';
    },
  });
  const metArr = ['ob1'];
  Object.defineProperty(metArr, 0, {
    enumerable: true,
    get() {
      itemReads += 1;
      return itemReads === 1 ? 'ob1' : '';
    },
  });
  cert.met = metArr;
  const parsed = parseKiteCertificate(cert);
  assert.equal(verdictReads, 1);
  assert.equal(itemReads, 1);
  assert.equal(parsed.verdict, 'WARRANTED_IN_SCOPE');
  assert.deepEqual(parsed.met, ['ob1']);

  // Prototype-stripped/tag-spoofed Error and arguments rejected.
  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  Object.defineProperty(strippedError, Symbol.toStringTag, { value: 'Object' });
  Object.assign(strippedError, makeValidCert());

  const argsObj = (function () {
    return arguments;
  })();
  Object.assign(argsObj, makeValidCert());

  for (const exotic of [strippedError, argsObj, new Date(), new Map()]) {
    assert.throws(() => parseKiteCertificate(exotic), isMismatch);
    assert.throws(() => certificateFromResult(exotic, {}), isMismatch);
  }
});

test('parseKiteCertificate and certificateFromResult reject huge sparse arrays, mutating arrays, and throwing getters', () => {
  const isMismatch = (err) =>
    err instanceof KiteError && err.code === 'KITE_CERTIFICATE_MISMATCH';

  assert.throws(
    () => parseKiteCertificate({ ...makeValidCert(), met: new Array(10_000_000) }),
    isMismatch
  );

  const mutating = ['ob1'];
  Object.defineProperty(mutating, 0, {
    enumerable: true,
    get() {
      mutating.push('ob2');
      return 'ob1';
    },
  });
  assert.throws(
    () => parseKiteCertificate({ ...makeValidCert(), met: mutating }),
    isMismatch
  );

  const throwingCert = makeValidCert();
  Object.defineProperty(throwingCert, 'question', {
    enumerable: true,
    get() {
      throw new Error('getter boom');
    },
  });
  assert.throws(() => parseKiteCertificate(throwingCert), isMismatch);
});
