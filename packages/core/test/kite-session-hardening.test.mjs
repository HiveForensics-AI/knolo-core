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
    actor: 'kite-session-test',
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

test('createKiteSession rejects non-binary, spoofed, and detached image inputs', () => {
  let iteratorCalls = 0;
  const evilIterable = {
    [Symbol.iterator]() {
      iteratorCalls += 1;
      throw new Error('iterator executed');
    },
  };
  const fakeUint8 = Object.create(Uint8Array.prototype);
  const detached = new ArrayBuffer(8);
  if (typeof detached.transfer === 'function') detached.transfer();
  const base = makeInput();
  for (const badImage of [
    1_000_000_000,
    'not-binary',
    null,
    [1, 2, 3],
    evilIterable,
    new Uint16Array(4),
    fakeUint8,
    ...(typeof detached.transfer === 'function' ? [detached] : []),
  ]) {
    assert.throws(
      () => createKiteSession({ ...base, image: badImage }),
      (err) => err instanceof KiteError && err.code === 'KITE_IMAGE_INVALID'
    );
  }
  assert.equal(iteratorCalls, 0);
  assert.throws(
    () => createKiteSession(new Date()),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );
  assert.throws(
    () => createKiteSession(Object.create(base)),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );
});

test('evaluateKiteSession rejects non-plain options and ignores inherited question', async () => {
  const session = createKiteSession(makeInput());
  for (const badOptions of [null, [], new Date()]) {
    await assert.rejects(
      () => evaluateKiteSession(session, badOptions),
      (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
    );
  }
  const inherited = Object.create({ question: 'Different question?' });
  await assert.rejects(
    () => evaluateKiteSession(session, inherited),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );
  const nullProto = Object.create(null);
  const result = await evaluateKiteSession(session, nullProto);
  assert.equal(result.question, session.contract.question);
});

test('evaluateKiteSession snapshots session state before async discovery', async () => {
  const baseline = await evaluateKiteSession(createKiteSession(makeInput()));
  const session = createKiteSession(makeInput());
  const pending = evaluateKiteSession(session);
  session.image.fill(0);
  session.contract.obligations[0].term = 'tampered';
  session.rules.oppose.length = 0;
  session.bounds.maxGraphNodes = 0;
  session.semanticRoot = `sha256-${'f'.repeat(64)}`;
  const actual = await pending;
  assert.deepEqual(actual, baseline);
});
