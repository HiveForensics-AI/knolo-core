import assert from 'node:assert/strict';
import test from 'node:test';
import { compareReflexVariantsV1 } from '../dist/index.js';

test('compareReflexVariantsV1 rejects non-boolean policyViolation and malformed variant sessions fail-fast', async () => {
  const tasks = [{ id: 't1', family: 'support', query: 'reset password' }];
  let called = 0;
  const okModel = {
    modelId: 'test-model',
    revision: 'r1',
    run: async () => {
      called += 1;
      return { failure: false };
    },
  };

  // Falsy or malformed session must fail fast before invoking model.run().
  for (const badSession of [null, false, '', 0, { broken: true }]) {
    await assert.rejects(
      () =>
        compareReflexVariantsV1(tasks, [
          { id: 'reflex', session: badSession, model: okModel },
        ]),
      /session must be a Reflex session/i
    );
  }
  await assert.rejects(
    () =>
      compareReflexVariantsV1(
        [],
        [{ id: 'reflex', session: { broken: true }, model: okModel }]
      ),
    /session must be a Reflex session/i
  );
  assert.equal(called, 0);

  // Non-boolean policyViolation must reject instead of coercing via JS truthiness.
  for (const badFlag of ['false', 'no', 1, 0, null, {}]) {
    await assert.rejects(
      () =>
        compareReflexVariantsV1(tasks, [
          {
            id: 'v1',
            model: {
              modelId: 'test-model',
              revision: 'r1',
              run: async () => ({
                failure: false,
                policyViolation: badFlag,
              }),
            },
          },
        ]),
      /policyViolation must be a boolean/i
    );
  }
});
