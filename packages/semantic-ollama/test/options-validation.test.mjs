import assert from 'node:assert/strict';
import test from 'node:test';
import { OllamaEmbeddingProvider } from '../dist/index.js';

test('OllamaEmbeddingProvider rejects invalid options, blank modelId, bad endpoints, and unsafe timeoutMs', () => {
  assert.throws(() => new OllamaEmbeddingProvider(null), /must be an object/);
  assert.throws(() => new OllamaEmbeddingProvider([]), /must be an object/);
  const revoked = Proxy.revocable({ modelId: 'm' }, {});
  revoked.revoke();
  assert.throws(
    () => new OllamaEmbeddingProvider(revoked.proxy),
    /must be an object/
  );

  for (const modelId of ['', '   ', 42]) {
    assert.throws(
      () => new OllamaEmbeddingProvider({ modelId }),
      /modelId must be a non-empty string/
    );
  }

  for (const endpoint of [
    '',
    '   ',
    'file:///etc/passwd',
    'ftp://localhost:11434',
    'http://user:pass@localhost:11434',
    'http://localhost:11434?token=1',
    'http://localhost:11434#frag',
    ' http://localhost:11434',
    'http://localhost:11434\n',
    'not-a-url',
  ]) {
    assert.throws(
      () => new OllamaEmbeddingProvider({ endpoint }),
      /endpoint must be a valid http\(s\) URL/
    );
  }

  for (const timeoutMs of [
    0,
    -1,
    0.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    2_147_483_648,
    '1000',
  ]) {
    assert.throws(
      () => new OllamaEmbeddingProvider({ timeoutMs }),
      /timeoutMs must be a finite number from 1 through 2147483647/
    );
  }
});

test('OllamaEmbeddingProvider ignores inherited prototype options and accepts valid boundary values', () => {
  const inherited = Object.create({
    modelId: 'evil-model',
    endpoint: 'https://evil.example',
    timeoutMs: 1,
    batchSize: 1,
    dimensions: 1,
    api: 'embeddings',
  });
  const provider = new OllamaEmbeddingProvider(inherited);
  assert.equal(provider.modelId, 'qwen3-embedding:4b');
  assert.equal(provider.endpoint, 'http://localhost:11434');
  assert.equal(provider.timeoutMs, 30_000);
  assert.equal(provider.batchSize, 32);
  assert.equal(provider.dimensions, undefined);
  assert.equal(provider.api, 'auto');

  const boundary = new OllamaEmbeddingProvider({
    endpoint: 'https://ollama.example///',
    timeoutMs: 2_147_483_647,
  });
  assert.equal(boundary.endpoint, 'https://ollama.example');
  assert.equal(boundary.timeoutMs, 2_147_483_647);

  const fractional = new OllamaEmbeddingProvider({ timeoutMs: 1.5 });
  assert.equal(fractional.timeoutMs, 1.5);
});
