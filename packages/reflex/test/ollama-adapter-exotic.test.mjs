import assert from 'node:assert/strict';
import test from 'node:test';
import { createOllamaReflexAdapterV1 } from '../dist/adapters/ollama.js';

test('createOllamaReflexAdapterV1 rejects exotic built-in options and credential/query/hash endpoints', () => {
  const exoticOpts = Object.setPrototypeOf(new Date(), Object.prototype);
  exoticOpts.modelId = 'llama3';
  exoticOpts.judge = () => ({ failure: false });
  assert.throws(
    () => createOllamaReflexAdapterV1(exoticOpts),
    /must be an object/
  );

  for (const badEndpoint of [
    'http://user:pass@localhost:11434',
    'http://localhost:11434?x=1',
    'http://localhost:11434#frag',
  ]) {
    assert.throws(
      () =>
        createOllamaReflexAdapterV1({
          modelId: 'llama3',
          endpoint: badEndpoint,
          judge: () => ({ failure: false }),
        }),
      /valid http\(s\) URL/
    );
  }
});
