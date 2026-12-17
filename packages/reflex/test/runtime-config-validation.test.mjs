import assert from 'node:assert/strict';
import test from 'node:test';
import { openReflexSessionV1 } from '../dist/runtime.js';

test('openReflexSessionV1 rejects array/inherited configs, -0/unsafe bounds, and sparse availableInputs', async () => {
  const dummyBytes = new Uint8Array();

  await assert.rejects(
    () =>
      openReflexSessionV1(dummyBytes, Object.assign([], { namespace: 'a' })),
    /namespace is required/
  );

  await assert.rejects(
    () => openReflexSessionV1(dummyBytes, Object.create({ namespace: 'a' })),
    /namespace is required/
  );

  for (const field of ['topK', 'maxContextAtoms', 'maxInputTokens']) {
    await assert.rejects(
      () =>
        openReflexSessionV1(dummyBytes, {
          namespace: 'a',
          [field]: -0,
        }),
      /non-negative integer/
    );
    await assert.rejects(
      () =>
        openReflexSessionV1(dummyBytes, {
          namespace: 'a',
          [field]: Number.MAX_SAFE_INTEGER + 1,
        }),
      /non-negative integer/
    );
  }

  const sparseInputs = [];
  sparseInputs.length = 1;
  await assert.rejects(
    () =>
      openReflexSessionV1(dummyBytes, {
        namespace: 'a',
        availableInputs: sparseInputs,
      }),
    /availableInputs must be a string array/
  );

  await assert.rejects(
    () =>
      openReflexSessionV1(dummyBytes, {
        namespace: 'a',
        availableInputs: ['ok', 123],
      }),
    /availableInputs must be a string array/
  );
});
