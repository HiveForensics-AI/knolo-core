import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  KiteError,
  createKiteSession,
  evaluateKiteSession,
  reviewKiteDelta,
} from '../dist/kite/index.js';

const QUESTION = 'Can contractor A access production?';

function image(chunks) {
  return createKnowledgeImageV5({
    actor: 'kite-delta-binding',
    sequence: 1,
    objects: chunks.map((chunk) => ({
      kind: 'chunk',
      bytes: Buffer.from(`${chunk.text}\n`),
      meta: { source: chunk.source },
    })),
  });
}

const obligations = [
  { id: 'policy', kind: 'authority', term: 'security policy' },
  { id: 'exception', kind: 'qualification', term: 'contractor exception' },
  { id: 'approval', kind: 'evidence', term: 'contractor approval' },
];

function input(overrides = {}) {
  return {
    contract: {
      format: 'knolo-kite-contract-1',
      question: overrides.question ?? QUESTION,
      obligations: overrides.obligations ?? obligations,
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
      ...overrides.rules,
    },
    completeness: {
      format: 'knolo-kite-completeness-1',
      declarations: [{ id: 'register', collection: 'approvals', signed: true }],
    },
  };
}

const before = image([
  {
    text: 'The contractor exception allows restricted access.',
    source: 'exception.md',
  },
  { text: 'Contractor approval is recorded for A.', source: 'approval.md' },
]);
const after = image([
  {
    text: 'The contractor exception allows restricted access.',
    source: 'exception.md',
  },
  { text: 'Contractor approval is recorded for A.', source: 'approval.md' },
  { text: 'The office calendar lists a meeting.', source: 'calendar.md' },
]);

async function evaluate(bytes, sessionInput, asOf) {
  return evaluateKiteSession(
    createKiteSession({ image: bytes, ...sessionInput }),
    asOf === undefined ? {} : { asOf }
  );
}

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

test('a certificate is not reused for a different question', async () => {
  const previous = await evaluate(before.bytes, input());
  assert.equal(previous.verdict, 'WARRANTED_IN_SCOPE');
  const other = await evaluate(
    after.bytes,
    input({
      question: 'Is contractor A blocked from production?',
      rules: { support: ['policy'], oppose: ['exception'] },
    })
  );
  assert.notEqual(other.verdict, previous.verdict);
  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: previous.certificate,
        delta: quietDelta(previous, other),
        next: other,
      }),
    isDeltaInvalid('next.question')
  );
});

test('a certificate is not reused for a different asOf', async () => {
  const previous = await evaluate(before.bytes, input(), '2026-01-01');
  const next = await evaluate(after.bytes, input(), '2026-06-01');
  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: previous.certificate,
        delta: quietDelta(previous, next),
        next,
      }),
    isDeltaInvalid('next.asOf')
  );
});

test('a certificate is not reused for a different obligation set', async () => {
  const previous = await evaluate(before.bytes, input());
  const next = await evaluate(
    after.bytes,
    input({
      obligations: [
        ...obligations,
        { id: 'waiver', kind: 'evidence', term: 'security waiver' },
      ],
      rules: { require: ['approval', 'waiver'] },
    })
  );
  assert.equal(next.verdict, 'UNDERDETERMINED');
  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: previous.certificate,
        delta: quietDelta(previous, next),
        next,
      }),
    isDeltaInvalid('next.obligationIds')
  );
});

test('a quiet delta under the same contract still reuses the verdict', async () => {
  const previous = await evaluate(before.bytes, input());
  const next = await evaluate(after.bytes, input());
  const review = reviewKiteDelta({
    certificate: previous.certificate,
    delta: quietDelta(previous, next),
    next,
  });
  assert.equal(review.invalidated, false);
  assert.equal(review.verdict, 'WARRANTED_IN_SCOPE');
  assert.equal(review.same, true);
});
