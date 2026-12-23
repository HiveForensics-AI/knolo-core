import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack } from '../dist/index.js';
import {
  CORTEX_LIMITS,
  CortexError,
  createCortexSession,
  runCortexRetrievalRound,
} from '../dist/cortex/index.js';

test('runCortexRetrievalRound validates session, throwing getters, NUL/lone-surrogate/overlong queries, and round hard cap', async () => {
  const pack = await buildPack([
    { id: 'doc-1', text: 'Service outages require notice within 24 hours.' },
  ]);
  const session = await createCortexSession({ image: pack });

  const okRound = await runCortexRetrievalRound(session, { query: 'notice', round: 1 });
  assert.equal(okRound.round, 1);

  // Invalid session fails closed as CortexError
  for (const badSession of [null, undefined, [], {}]) {
    await assert.rejects(
      () => runCortexRetrievalRound(badSession, { query: 'notice' }),
      (err) => err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
    );
  }

  // Throwing getter fails closed as CortexError
  const throwingInput = {};
  Object.defineProperty(throwingInput, 'query', {
    enumerable: true,
    get() {
      throw new Error('getter boom');
    },
  });
  await assert.rejects(
    () => runCortexRetrievalRound(session, throwingInput),
    (err) => err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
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
      (err) => err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
    );
  }

  // Round exceeding hard cap or -0 rejected
  for (const badRound of [-0, 0, CORTEX_LIMITS.maxRounds + 1, 999999]) {
    await assert.rejects(
      () => runCortexRetrievalRound(session, { query: 'notice', round: badRound }),
      (err) => err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
    );
  }
});
