import assert from 'node:assert/strict';
import test from 'node:test';
import { createOllamaReflexAdapterV1 } from '../dist/index.js';

const judge = (output) => ({ failure: output !== 'approved' });

function slowFetch(delayMs) {
  return (url, init) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(
        () =>
          resolve(
            new Response(JSON.stringify({ response: 'approved' }), {
              status: 200,
            })
          ),
        delayMs
      );
      init.signal.addEventListener('abort', () => {
        clearTimeout(timer);
        reject(new Error('This operation was aborted'));
      });
    });
}

const input = {
  taskId: 'support-001',
  query: 'reset account',
  context: 'Use recovery policy.',
  selectedAtomIds: [],
};

test('rejects timeouts that setTimeout would shorten to 1 ms', () => {
  for (const timeoutMs of [Infinity, 2 ** 31, NaN, 0, -1, 0.5, '1000']) {
    assert.throws(
      () =>
        createOllamaReflexAdapterV1({
          modelId: 'local-test',
          timeoutMs,
          fetchImpl: slowFetch(0),
          judge,
        }),
      /Ollama timeoutMs must be a number from 1 to 2147483647\./,
      String(timeoutMs)
    );
  }
});

test('keeps valid timeouts, including fractional and maximum values', async () => {
  for (const timeoutMs of [undefined, 1500.5, 2_147_483_647]) {
    const adapter = createOllamaReflexAdapterV1({
      modelId: 'local-test',
      timeoutMs,
      fetchImpl: slowFetch(25),
      judge,
    });
    const result = await adapter.run(input);
    assert.equal(result.failure, false, String(timeoutMs));
    assert.equal(result.output, 'approved');
  }
});

test('still aborts a request that outlives a valid timeout', async () => {
  const adapter = createOllamaReflexAdapterV1({
    modelId: 'local-test',
    timeoutMs: 5,
    fetchImpl: slowFetch(1_000),
    judge,
  });
  await assert.rejects(
    adapter.run(input),
    /Failed to run Ollama model at http:\/\/localhost:11434: This operation was aborted/
  );
});
