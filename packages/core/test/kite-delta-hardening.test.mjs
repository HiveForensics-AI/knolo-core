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
    actor: 'kite-delta-hardening',
    sequence: 1,
    objects: chunks.map((chunk) => ({
      kind: 'chunk',
      bytes: new TextEncoder().encode(`${chunk.text}\n`),
      meta: { source: chunk.source },
    })),
  });
}

const baseInput = {
  contract: {
    format: 'knolo-kite-contract-1',
    question: 'Can contractor A access production?',
    obligations: [
      { id: 'policy', kind: 'authority', term: 'security policy' },
      { id: 'exception', kind: 'qualification', term: 'contractor exception' },
      { id: 'approval', kind: 'evidence', term: 'contractor approval' },
    ],
  },
  rules: {
    format: 'knolo-kite-rules-1',
    proposition: 'contractor access',
    support: ['exception'],
    oppose: ['policy'],
    require: ['approval'],
    conflicts: [{ left: 'exception', right: 'policy' }],
    completeness: [
      { id: 'register', collection: 'approvals', obligationId: 'approval' },
    ],
  },
  completeness: {
    format: 'knolo-kite-completeness-1',
    declarations: [{ id: 'register', collection: 'approvals', signed: true }],
  },
};

const before = makeImage([
  { text: 'The contractor exception allows restricted access.', source: 'exception.md' },
  { text: 'Contractor approval is recorded for A.', source: 'approval.md' },
]);
const after = makeImage([
  { text: 'The contractor exception allows restricted access.', source: 'exception.md' },
  { text: 'Contractor approval is recorded for A.', source: 'approval.md' },
  { text: 'An unrelated office note.', source: 'notes.md' },
]);

function quietDelta(from, to) {
  return {
    format: 'knolo-kite-delta-1',
    fromStateRoot: from.stateRoot,
    toStateRoot: to.stateRoot,
    retractedSources: [],
    insertedCollections: ['notes'],
    changedObligationIds: [],
  };
}

function isDeltaInvalid(path) {
  return (error) =>
    error instanceof KiteError &&
    error.code === 'KITE_DELTA_INVALID' &&
    error.path === path;
}

test('reviewKiteDelta rejects sparse arrays and duck-typed arrays in next.dependencies', async () => {
  const previous = await evaluateKiteSession(
    createKiteSession({ image: before.bytes, ...baseInput })
  );
  const next = await evaluateKiteSession(
    createKiteSession({ image: after.bytes, ...baseInput })
  );

  const sparseObligations = new Array(previous.certificate.obligationIds.length);
  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: previous.certificate,
        delta: quietDelta(previous, next),
        next: {
          ...next,
          dependencies: {
            ...next.dependencies,
            obligationIds: sparseObligations,
          },
        },
      }),
    isDeltaInvalid('next.obligationIds')
  );

  const duckTyped = {
    length: previous.certificate.obligationIds.length,
    every: () => true,
  };
  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: previous.certificate,
        delta: quietDelta(previous, next),
        next: {
          ...next,
          dependencies: {
            ...next.dependencies,
            obligationIds: duckTyped,
          },
        },
      }),
    isDeltaInvalid('next.obligationIds')
  );

  const sparseCollections = new Array(
    previous.certificate.negativeCollections.length
  );
  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: previous.certificate,
        delta: quietDelta(previous, next),
        next: {
          ...next,
          dependencies: {
            ...next.dependencies,
            negativeCollections: sparseCollections,
          },
        },
      }),
    isDeltaInvalid('next.negativeCollections')
  );
});

test('reviewKiteDelta binds semanticRoot and rejects forged verdicts, malformed inputs, and inherited fields', async () => {
  const rootA = 'sha256-' + 'a'.repeat(64);
  const rootB = 'sha256-' + 'b'.repeat(64);
  const previous = await evaluateKiteSession(
    createKiteSession({
      image: before.bytes,
      ...baseInput,
      graph: { semanticRoot: rootA },
    })
  );
  const nextDifferentGraph = await evaluateKiteSession(
    createKiteSession({
      image: after.bytes,
      ...baseInput,
      graph: { semanticRoot: rootB },
    })
  );
  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: previous.certificate,
        delta: quietDelta(previous, nextDifferentGraph),
        next: nextDifferentGraph,
      }),
    isDeltaInvalid('next.semanticRoot')
  );

  const nextSameGraph = await evaluateKiteSession(
    createKiteSession({
      image: after.bytes,
      ...baseInput,
      graph: { semanticRoot: rootA },
    })
  );

  // Forged verdict must fail closed.
  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: previous.certificate,
        delta: quietDelta(previous, nextSameGraph),
        next: { ...nextSameGraph, verdict: 'FORGED' },
      }),
    isDeltaInvalid('next.verdict')
  );

  // Non-object input and prototype-inherited next must fail with KiteError.
  for (const bad of [null, undefined, [], 'bad']) {
    assert.throws(() => reviewKiteDelta(bad), isDeltaInvalid('input'));
  }
  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: previous.certificate,
        delta: quietDelta(previous, nextSameGraph),
        next: Object.create(nextSameGraph),
      }),
    isDeltaInvalid('next.stateRoot')
  );
});

test('reviewKiteDelta snapshots input.next once to prevent getter TOCTOU verdict swapping', async () => {
  const previous = await evaluateKiteSession(
    createKiteSession({ image: before.bytes, ...baseInput })
  );
  const next = await evaluateKiteSession(
    createKiteSession({ image: after.bytes, ...baseInput })
  );

  let reads = 0;
  const review = reviewKiteDelta({
    certificate: previous.certificate,
    delta: quietDelta(previous, next),
    get next() {
      reads += 1;
      if (reads === 1) return next;
      return { ...next, verdict: 'REFUTED_IN_SCOPE' };
    },
  });
  assert.equal(reads, 1);
  assert.equal(review.invalidated, false);
  assert.equal(review.verdict, 'WARRANTED_IN_SCOPE');
  assert.equal(review.fullVerdict, 'WARRANTED_IN_SCOPE');
  assert.equal(review.same, true);
});
