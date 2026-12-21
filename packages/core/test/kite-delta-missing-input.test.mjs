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

function image(chunks, sequence) {
  return createKnowledgeImageV5({
    actor: 'kite-delta-next-result',
    sequence,
    objects: chunks.map((chunk) => ({
      kind: 'chunk',
      bytes: Buffer.from(`${chunk.text}\n`),
      meta: { source: chunk.source },
    })),
  });
}

const sessionInput = {
  contract: {
    format: 'knolo-kite-contract-1',
    question: QUESTION,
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

const chunks = [
  {
    text: 'The contractor exception allows restricted access.',
    source: 'exception.md',
  },
  { text: 'Contractor approval is recorded for A.', source: 'approval.md' },
];

async function evaluate(bytes) {
  return evaluateKiteSession(
    createKiteSession({ image: bytes, ...sessionInput })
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

async function fixture() {
  const previous = await evaluate(image(chunks, 1).bytes);
  const next = await evaluate(
    image(
      [
        ...chunks,
        { text: 'The office calendar lists a meeting.', source: 'calendar.md' },
      ],
      2
    ).bytes
  );
  const delta = quietDelta(previous, next);
  return { previous, next, delta };
}

function inputError(error) {
  return (
    error instanceof KiteError &&
    error.code === 'KITE_DELTA_INVALID' &&
    error.message === 'Delta review input must be an object.' &&
    error.path === 'input'
  );
}

function certificateError(error) {
  return (
    error instanceof KiteError &&
    error.code === 'KITE_CERTIFICATE_MISMATCH' &&
    error.message === 'Certificate must be an object.' &&
    error.path === 'certificate'
  );
}

test('reviewKiteDelta reports missing and non-object inputs as KITE_DELTA_INVALID on input', () => {
  for (const input of [null, undefined, 1, 'x', [], true]) {
    assert.throws(() => reviewKiteDelta(input), inputError, String(input));
  }
  assert.throws(() => reviewKiteDelta({}), certificateError);
});

test('reviewKiteDelta ignores prototype-inherited input properties', async () => {
  const { previous, next, delta } = await fixture();
  const inheritedInput = Object.create({
    certificate: previous.certificate,
    delta,
    next,
  });
  assert.throws(() => reviewKiteDelta(inheritedInput), certificateError);
  assert.throws(
    () => reviewKiteDelta(Object.create({ certificate: null })),
    certificateError
  );
});

test('reviewKiteDelta converts a revoked Proxy input or throwing certificate/delta/next getter into KiteError', async () => {
  const { previous, delta } = await fixture();
  const rev = Proxy.revocable({}, {});
  rev.revoke();
  assert.throws(() => reviewKiteDelta(rev.proxy), inputError);

  assert.throws(
    () =>
      reviewKiteDelta({
        get certificate() {
          throw new Error('boom cert');
        },
        delta: null,
        next: null,
      }),
    certificateError
  );

  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: previous.certificate,
        get delta() {
          throw new Error('boom delta');
        },
        next: null,
      }),
    (error) =>
      error instanceof KiteError &&
      error.code === 'KITE_DELTA_INVALID' &&
      error.message === 'Expected an object.' &&
      error.path === 'delta'
  );

  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: previous.certificate,
        delta,
        get next() {
          throw new Error('boom next');
        },
      }),
    (error) =>
      error instanceof KiteError &&
      error.code === 'KITE_DELTA_INVALID' &&
      error.message === 'Next result must be an object.' &&
      error.path === 'next'
  );
});
