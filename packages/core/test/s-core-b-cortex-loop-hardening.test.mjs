import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack } from '../dist/index.js';
import {
  CORTEX_LIMITS,
  CortexError,
  createCortexSession,
  runCortexRetrievalRound,
} from '../dist/cortex/index.js';

test('runCortexRetrievalRound validates session, throwing session/input getters, revoked Proxies, exotic built-ins, queries, and round cap', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const pack = await buildPack([
      { id: 'doc-1', text: 'Service outages require notice within 24 hours.' },
    ]);
    const session = await createCortexSession({ image: pack });

    const okRound = await runCortexRetrievalRound(session, {
      query: 'notice',
      round: 1,
    });
    assert.equal(okRound.round, 1);

    // Throwing session.policy, session.mounted, and session.policy.allowSemanticRerank getters fail closed as CortexError
    const throwingPolicySession = {
      get policy() {
        throw new Error('policy boom');
      },
      mounted: session.mounted,
    };
    const throwingMountedSession = {
      policy: session.policy,
      get mounted() {
        throw new Error('mounted boom');
      },
    };
    const throwingPolicyFlagSession = {
      policy: {
        get allowSemanticRerank() {
          throw new Error('flag boom');
        },
      },
      mounted: session.mounted,
    };

    const { proxy: revokedSession, revoke: revokeSession } = Proxy.revocable(
      {},
      {}
    );
    revokeSession();
    const strippedWeakRef = Object.setPrototypeOf(new WeakRef({}), null);
    const strippedRegistry = Object.setPrototypeOf(
      new FinalizationRegistry(() => {}),
      null
    );
    const strippedPromise = Object.setPrototypeOf(Promise.resolve(1), null);
    const rejected = Promise.reject(new Error('silent'));
    rejected.catch(() => {});
    const strippedRejectedPromise = Object.setPrototypeOf(rejected, null);
    const strippedError = Object.setPrototypeOf(new Error('err'), null);
    const protoTagSpoofedError = Object.setPrototypeOf(
      new Error('err'),
      Object.create(null, { [Symbol.toStringTag]: { value: 'Object' } })
    );
    const strippedUrl = Object.setPrototypeOf(
      new URL('https://example.com'),
      null
    );
    const stickyRe = /abc/g;
    stickyRe.lastIndex = 2;
    const strippedRe = Object.setPrototypeOf(stickyRe, null);

    for (const badSession of [
      null,
      undefined,
      [],
      {},
      throwingPolicySession,
      throwingMountedSession,
      throwingPolicyFlagSession,
      revokedSession,
      strippedWeakRef,
      strippedRegistry,
      strippedPromise,
      strippedRejectedPromise,
      strippedError,
      protoTagSpoofedError,
      strippedUrl,
      strippedRe,
    ]) {
      await assert.rejects(
        () => runCortexRetrievalRound(badSession, { query: 'notice' }),
        (err) =>
          err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
      );
    }

    assert.equal(stickyRe.lastIndex, 2);

    // Revoked Proxy and exotic built-ins as input fail closed as CortexError
    const { proxy: revokedInput, revoke: revokeInput } = Proxy.revocable(
      { query: 'notice' },
      {}
    );
    revokeInput();
    for (const badInput of [
      revokedInput,
      strippedWeakRef,
      strippedRegistry,
      strippedPromise,
      strippedRejectedPromise,
      strippedError,
      protoTagSpoofedError,
      strippedUrl,
      strippedRe,
    ]) {
      await assert.rejects(
        () => runCortexRetrievalRound(session, badInput),
        (err) =>
          err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
      );
    }

    // Throwing input getter fails closed as CortexError
    const throwingInput = {};
    Object.defineProperty(throwingInput, 'query', {
      enumerable: true,
      get() {
        throw new Error('getter boom');
      },
    });
    await assert.rejects(
      () => runCortexRetrievalRound(session, throwingInput),
      (err) =>
        err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
    );

    // Empty, NUL, lone surrogate, and overlong queries rejected
    for (const badQuery of [
      '   ',
      'notice\u0000x',
      'notice\ud800x',
      'notice\udc00x',
      'a'.repeat(CORTEX_LIMITS.maxQuestionChars + 1),
    ]) {
      await assert.rejects(
        () => runCortexRetrievalRound(session, { query: badQuery }),
        (err) =>
          err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
      );
    }

    // Round exceeding hard cap or -0 rejected
    for (const badRound of [-0, 0, CORTEX_LIMITS.maxRounds + 1, 999999]) {
      await assert.rejects(
        () =>
          runCortexRetrievalRound(session, {
            query: 'notice',
            round: badRound,
          }),
        (err) =>
          err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
      );
    }

    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
