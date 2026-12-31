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
    actor: 'kite-session-b-test',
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

function detachArrayBuffer(ab) {
  structuredClone(ab, { transfer: [ab] });
  return ab;
}

test('createKiteSession and evaluateKiteSession reject prototype-stripped Errors, spoofed toStringTag, and arguments', async () => {
  const base = makeInput();
  const session = createKiteSession(base);

  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  const tagSpoofedError = Object.setPrototypeOf(new Error('x'), null);
  Object.defineProperty(tagSpoofedError, Symbol.toStringTag, { value: 'Object' });
  const protoTagSpoofedError = Object.setPrototypeOf(
    new Error('x'),
    Object.create(null, { [Symbol.toStringTag]: { value: 'Object' } })
  );
  const argsObj = (function () {
    return arguments;
  })();

  const exotics = [
    strippedError,
    tagSpoofedError,
    protoTagSpoofedError,
    argsObj,
    Object.setPrototypeOf(new Date(), null),
    Object.setPrototypeOf(new Map(), null),
    Object.setPrototypeOf(new Set(), null),
    Object.setPrototypeOf(Promise.resolve(), null),
    Object.setPrototypeOf(new WeakRef({}), null),
  ];

  for (const exotic of exotics) {
    assert.throws(
      () => createKiteSession(exotic),
      (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
    );
    await assert.rejects(
      () => evaluateKiteSession(exotic),
      (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
    );
    await assert.rejects(
      () => evaluateKiteSession(session, exotic),
      (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
    );
  }
});

test('copyImage rejects zero-length detached buffers and revoked Proxies with KiteError', async () => {
  const base = makeInput();

  // Node 20.20.2-compatible detach via structuredClone (no ArrayBuffer.prototype.transfer).
  const detachedZero = detachArrayBuffer(new ArrayBuffer(0));
  const backing = new ArrayBuffer(8);
  const detachedView = new Uint8Array(backing);
  detachArrayBuffer(backing);
  const { proxy: revokedImage, revoke } = Proxy.revocable(new Uint8Array(4), {});
  revoke();

  for (const badImage of [detachedZero, detachedView, revokedImage]) {
    assert.throws(
      () => createKiteSession({ ...base, image: badImage }),
      (err) => err instanceof KiteError && err.code === 'KITE_IMAGE_INVALID'
    );
  }
});

test('evaluateKiteSession validates own session fields and rejects tampered NaN/-0 bounds or inherited session properties', async () => {
  const base = makeInput();
  const session = createKiteSession(base);

  // Local inherited session prototype must be rejected.
  const inheritedSession = Object.create(session);
  await assert.rejects(
    () => evaluateKiteSession(inheritedSession),
    (err) => err instanceof KiteError
  );

  // Mutated NaN maxGraphNodes before evaluation must fail closed instead of bypassing bound check.
  const tamperedBounds = {
    ...session,
    bounds: { ...session.bounds, maxGraphNodes: Number.NaN },
  };
  await assert.rejects(
    () => evaluateKiteSession(tamperedBounds),
    (err) => err instanceof KiteError
  );

  const tamperedSemantic = {
    ...session,
    semanticRoot: 'not-a-digest',
  };
  await assert.rejects(
    () => evaluateKiteSession(tamperedSemantic),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );
});
