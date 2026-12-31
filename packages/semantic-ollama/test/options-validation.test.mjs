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

test('OllamaEmbeddingProvider uses and checks inherited options and accepts valid boundary values', () => {
  class RemoteOllama {
    batchSize = 4;
    get modelId() {
      return 'team-model';
    }
    get endpoint() {
      return 'https://ollama.example/';
    }
    get timeoutMs() {
      return 5_000;
    }
    get dimensions() {
      return 8;
    }
    get api() {
      return 'embed';
    }
  }
  const provider = new OllamaEmbeddingProvider(new RemoteOllama());
  assert.equal(provider.modelId, 'team-model');
  assert.equal(provider.endpoint, 'https://ollama.example');
  assert.equal(provider.timeoutMs, 5_000);
  assert.equal(provider.batchSize, 4);
  assert.equal(provider.dimensions, 8);
  assert.equal(provider.api, 'embed');
  assert.throws(
    () =>
      new OllamaEmbeddingProvider(Object.create({ endpoint: 'file:///tmp/x' })),
    /endpoint/
  );

  const boundary = new OllamaEmbeddingProvider({
    endpoint: 'https://ollama.example///',
    timeoutMs: 2_147_483_647,
  });
  assert.equal(boundary.endpoint, 'https://ollama.example');
  assert.equal(boundary.timeoutMs, 2_147_483_647);

  const fractional = new OllamaEmbeddingProvider({ timeoutMs: 1.5 });
  assert.equal(fractional.timeoutMs, 1.5);
});
