import assert from 'node:assert/strict';
import test from 'node:test';
import * as core from '../dist/index.js';
import {
  KiteError,
  createKiteSession,
  evaluateKiteSession,
} from '../dist/kite/index.js';

function makeInput() {
  const image = core.createKnowledgeImageV5({
    actor: 'kite-session-exotic-test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: Buffer.from('The security policy forbids contractor access.\n'),
        meta: { source: 'policy.md' },
      },
    ],
  });
  return {
    image: image.bytes,
    contract: {
      format: 'knolo-kite-contract-1',
      question: 'Can contractor A access production?',
      obligations: [
        { id: 'policy', kind: 'authority', term: 'security policy' },
      ],
    },
    rules: {
      format: 'knolo-kite-rules-1',
      proposition: 'contractor access',
      support: [],
      oppose: ['policy'],
      require: [],
      conflicts: [],
      completeness: [],
    },
  };
}

test('createKiteSession and evaluateKiteSession reject reparented exotic built-ins', async () => {
  const base = makeInput();
  const reparentedDate = Object.assign(new Date(), base);
  Object.setPrototypeOf(reparentedDate, Object.prototype);

  assert.throws(
    () => createKiteSession(reparentedDate),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );

  const session = createKiteSession(base);
  const reparentedMap = new Map();
  Object.setPrototypeOf(reparentedMap, null);

  await assert.rejects(
    () => evaluateKiteSession(session, reparentedMap),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );

  const reparentedSession = Object.assign(new Set(), session);
  Object.setPrototypeOf(reparentedSession, Object.prototype);
  await assert.rejects(
    () => evaluateKiteSession(reparentedSession),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );
});
