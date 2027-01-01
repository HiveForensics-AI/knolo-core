import assert from 'node:assert/strict';
import test from 'node:test';

import { FRONTIERS, KAR_VERSION } from '../dist/experimental/kar/types.js';
import {
  certificateOf,
  validateKarResult,
  validateKarSidecar,
} from '../dist/experimental/kar/validate.js';

const DIGEST = `sha256-${'a'.repeat(64)}`;

function makeValidCert() {
  const frontiers = {};
  for (const name of FRONTIERS) {
    frontiers[name] = [];
  }
  return {
    version: KAR_VERSION,
    status: 'SATISFIED',
    evidenceIds: ['ev-1'],
    choices: [],
    witnesses: [],
    frontiers,
    decision: { status: 'SATISFIED' },
    roots: {
      knowledgeRoot: DIGEST,
      semanticRoot: DIGEST,
      queryRoot: DIGEST,
      planRoot: DIGEST,
      anchorRoot: DIGEST,
      frontierRoot: DIGEST,
      frontierWitnessRoot: DIGEST,
      evidenceSetRoot: DIGEST,
      decisionRoot: DIGEST,
      karRoot: DIGEST,
    },
  };
}

function attachProps(target, props, proto = null) {
  Object.setPrototypeOf(target, proto);
  for (const [key, value] of Object.entries(props)) {
    Object.defineProperty(target, key, {
      value,
      enumerable: true,
      configurable: true,
      writable: true,
    });
  }
  return target;
}

test('validateKarSidecar and certificateOf reject exotic built-ins including prototype-stripped Error', () => {
  const exoticSidecar = attachProps(new Map(), { version: 1 });
  const sidecarRes = validateKarSidecar(exoticSidecar);
  assert.equal(sidecarRes.ok, false);

  const exoticCert = attachProps(
    new Error('boom'),
    makeValidCert(),
    Object.prototype
  );
  Object.defineProperty(exoticCert, Symbol.toStringTag, {
    value: 'Object',
    enumerable: false,
    configurable: true,
  });
  assert.equal(certificateOf(exoticCert), null);
  assert.equal(validateKarResult(exoticCert).ok, false);

  const certWithExoticRoots = {
    ...makeValidCert(),
    roots: attachProps(new Date(), makeValidCert().roots),
  };
  assert.equal(certificateOf(certWithExoticRoots), null);
});

test('certificateOf reads fields once and rejects sparse or length-mutating string arrays', () => {
  const cert = makeValidCert();
  let statusReads = 0;
  Object.defineProperty(cert, 'status', {
    enumerable: true,
    configurable: true,
    get() {
      statusReads += 1;
      return 'SATISFIED';
    },
  });
  assert.ok(certificateOf(cert));
  assert.equal(statusReads, 1);

  // Sparse array in evidenceIds must be rejected
  // eslint-disable-next-line no-sparse-arrays
  const sparse = ['ev-1', ,];
  assert.equal(
    certificateOf({ ...makeValidCert(), evidenceIds: sparse }),
    null
  );

  // Mid-loop length mutation in evidenceIds must be rejected
  const mutating = ['ev-1', 'ev-2'];
  Object.defineProperty(mutating, 0, {
    enumerable: true,
    configurable: true,
    get() {
      mutating.length = 1;
      return 'ev-1';
    },
  });
  assert.equal(
    certificateOf({ ...makeValidCert(), evidenceIds: mutating }),
    null
  );
});
