import assert from 'node:assert/strict';
import test from 'node:test';
import { createOllamaReflexAdapterV1 } from '../dist/index.js';

const judge = () => ({ failure: false });
const input = {
  taskId: 'task-1',
  query: 'reset account',
  context: 'Use recovery policy.',
  selectedAtomIds: [],
};

test('preserves underlying error as cause when fetch or response handling fails', async () => {
  const rootError = new TypeError('connect ECONNREFUSED 127.0.0.1:11434');
  const adapter = createOllamaReflexAdapterV1({
    modelId: 'local-test',
    fetchImpl: async () => {
      throw rootError;
    },
    judge,
  });

  await assert.rejects(
    () => adapter.run(input),
    (error) =>
      error instanceof Error &&
      error.message ===
        'Failed to run Ollama model at http://localhost:11434: connect ECONNREFUSED 127.0.0.1:11434' &&
      error.cause === rootError
  );
});

test('preserves cause and avoids crashing when thrown value cannot be stringified', async () => {
  const nullProtoError = Object.assign(Object.create(null), {
    code: 'EPROTO',
  });
  const nullProtoAdapter = createOllamaReflexAdapterV1({
    modelId: 'local-test',
    fetchImpl: async () => {
      throw nullProtoError;
    },
    judge,
  });

  await assert.rejects(
    () => nullProtoAdapter.run(input),
    (error) =>
      error instanceof Error &&
      error.message ===
        'Failed to run Ollama model at http://localhost:11434: Unknown error' &&
      error.cause === nullProtoError
  );

  const throwingToString = {
    toString() {
      throw new Error('broken toString');
    },
  };
  const throwingAdapter = createOllamaReflexAdapterV1({
    modelId: 'local-test',
    fetchImpl: async () => {
      throw throwingToString;
    },
    judge,
  });

  await assert.rejects(
    () => throwingAdapter.run(input),
    (error) =>
      error instanceof Error &&
      error.message ===
        'Failed to run Ollama model at http://localhost:11434: Unknown error' &&
      error.cause === throwingToString
  );

  const brokenError = new Error('ignored');
  Object.defineProperty(brokenError, 'message', {
    get() {
      throw new Error('broken message getter');
    },
  });
  const brokenErrorAdapter = createOllamaReflexAdapterV1({
    modelId: 'local-test',
    fetchImpl: async () => {
      throw brokenError;
    },
    judge,
  });

  await assert.rejects(
    () => brokenErrorAdapter.run(input),
    (error) =>
      error instanceof Error &&
      error.message ===
        'Failed to run Ollama model at http://localhost:11434: Error' &&
      error.cause === brokenError
  );
});
