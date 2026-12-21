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
    actor: 'kite-delta-exotic',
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
  {
    text: 'The contractor exception allows restricted access.',
    source: 'exception.md',
  },
  { text: 'Contractor approval is recorded for A.', source: 'approval.md' },
]);
const after = makeImage([
  {
    text: 'The contractor exception allows restricted access.',
    source: 'exception.md',
  },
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

function attachProps(target, source, proto = null) {
  Object.setPrototypeOf(target, proto);
  for (const [k, v] of Object.entries(source)) {
    Object.defineProperty(target, k, {
      value: v,
      enumerable: true,
      configurable: true,
      writable: true,
    });
  }
  return target;
}

test('reviewKiteDelta rejects exotic built-ins for input, next, and next.dependencies', async () => {
  const previous = await evaluateKiteSession(
    createKiteSession({ image: before.bytes, ...baseInput })
  );
  const next = await evaluateKiteSession(
    createKiteSession({ image: after.bytes, ...baseInput })
  );
  const delta = quietDelta(before, after);

  const exoticInput = attachProps(new Map(), {
    certificate: previous.certificate,
    delta,
    next,
  });
  assert.throws(
    () => reviewKiteDelta(exoticInput),
    (err) =>
      err instanceof KiteError &&
      err.code === 'KITE_DELTA_INVALID' &&
      err.path === 'input'
  );

  const exoticNext = attachProps(new Error('boom'), next, Object.prototype);
  Object.defineProperty(exoticNext, Symbol.toStringTag, {
    value: 'Object',
    enumerable: false,
    configurable: true,
  });
  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: previous.certificate,
        delta,
        next: exoticNext,
      }),
    (err) =>
      err instanceof KiteError &&
      err.code === 'KITE_DELTA_INVALID' &&
      err.path === 'next'
  );

  const exoticDeps = attachProps(new Date(), next.dependencies);
  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: previous.certificate,
        delta,
        next: { ...next, dependencies: exoticDeps },
      }),
    (err) =>
      err instanceof KiteError &&
      err.code === 'KITE_DELTA_INVALID' &&
      err.path === 'next.dependencies'
  );
});

test('reviewKiteDelta rejects mid-loop array length mutation in next.dependencies lists', async () => {
  const previous = await evaluateKiteSession(
    createKiteSession({ image: before.bytes, ...baseInput })
  );
  const next = await evaluateKiteSession(
    createKiteSession({ image: after.bytes, ...baseInput })
  );
  const delta = quietDelta(before, after);

  const shrinking = [...next.dependencies.obligationIds];
  const first = shrinking[0];
  Object.defineProperty(shrinking, 0, {
    enumerable: true,
    configurable: true,
    get() {
      shrinking.length = 1;
      return first;
    },
  });

  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: previous.certificate,
        delta,
        next: {
          ...next,
          dependencies: {
            ...next.dependencies,
            obligationIds: shrinking,
          },
        },
      }),
    (err) =>
      err instanceof KiteError &&
      err.code === 'KITE_DELTA_INVALID' &&
      err.path === 'next.obligationIds'
  );
});
