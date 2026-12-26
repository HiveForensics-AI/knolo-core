import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  KiteError,
  createKiteSession,
  evaluateKiteSession,
  reviewKiteDelta,
} from '../dist/kite/index.js';

function makeImage(chunks) {
  return createKnowledgeImageV5({
    actor: 'kite-delta-sets',
    sequence: 1,
    objects: chunks.map((chunk) => ({
      kind: 'chunk',
      bytes: new TextEncoder().encode(`${chunk.text}\n`),
      meta: { source: chunk.source },
    })),
  });
}

function makeBaseInput() {
  return {
    contract: {
      format: 'knolo-kite-contract-1',
      question: 'Can contractor A access production?',
      obligations: [
        { id: 'alpha', kind: 'authority', term: 'security policy' },
        { id: 'beta', kind: 'evidence', term: 'contractor approval' },
      ],
    },
    rules: {
      format: 'knolo-kite-rules-1',
      proposition: 'contractor access',
      support: ['alpha'],
      oppose: [],
      require: ['beta'],
      conflicts: [],
      completeness: [
        { id: 'reg-a', collection: 'col-a', obligationId: 'alpha' },
        { id: 'reg-b', collection: 'col-b', obligationId: 'beta' },
      ],
    },
    completeness: {
      format: 'knolo-kite-completeness-1',
      declarations: [
        { id: 'reg-a', collection: 'col-a', signed: true },
        { id: 'reg-b', collection: 'col-b', signed: true },
      ],
    },
  };
}

test('reviewKiteDelta compares obligationIds and negativeCollections as sets regardless of array order while rejecting duplicates', async () => {
  const before = makeImage([
    { text: 'The security policy applies.', source: 'policy.md' },
    { text: 'Contractor approval is recorded.', source: 'approval.md' },
  ]);
  const after = makeImage([
    { text: 'The security policy applies.', source: 'policy.md' },
    { text: 'Contractor approval is recorded.', source: 'approval.md' },
    { text: 'Unrelated office notice.', source: 'notes.md' },
  ]);

  const input = makeBaseInput();
  const prev = await evaluateKiteSession(
    createKiteSession({ image: before.bytes, ...input })
  );
  const next = await evaluateKiteSession(
    createKiteSession({ image: after.bytes, ...input })
  );
  const delta = {
    format: 'knolo-kite-delta-1',
    fromStateRoot: prev.stateRoot,
    toStateRoot: next.stateRoot,
    retractedSources: [],
    insertedCollections: ['notes'],
    changedObligationIds: [],
  };

  // Same contract sets in reversed order must be accepted.
  const reorderedCert = {
    ...prev.certificate,
    obligationIds: [...prev.certificate.obligationIds].reverse(),
    negativeCollections: [...prev.certificate.negativeCollections].reverse(),
  };
  const review = reviewKiteDelta({
    certificate: reorderedCert,
    delta,
    next,
  });
  assert.equal(review.invalidated, false);
  assert.equal(review.verdict, prev.verdict);
  assert.equal(review.same, true);

  // Duplicate entries in obligationIds or negativeCollections must fail closed.
  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: {
          ...prev.certificate,
          obligationIds: ['alpha', 'alpha'],
        },
        delta,
        next: {
          ...next,
          dependencies: {
            ...next.dependencies,
            obligationIds: ['alpha', 'alpha'],
          },
        },
      }),
    (err) =>
      err instanceof KiteError &&
      err.code === 'KITE_DELTA_INVALID' &&
      err.path === 'next.obligationIds'
  );

  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: {
          ...prev.certificate,
          negativeCollections: ['col-a', 'col-a'],
        },
        delta,
        next: {
          ...next,
          dependencies: {
            ...next.dependencies,
            negativeCollections: ['col-a', 'col-a'],
          },
        },
      }),
    (err) =>
      err instanceof KiteError &&
      err.code === 'KITE_DELTA_INVALID' &&
      err.path === 'next.negativeCollections'
  );
});
