import assert from 'node:assert/strict';
import test from 'node:test';
import { OllamaEmbeddingProvider } from '../dist/index.js';

test('OllamaEmbeddingProvider validates plain options, endpoint URL, modelId, and timeoutMs bounds', () => {
  const exotic = Object.setPrototypeOf(new Date(), Object.prototype);
  assert.throws(() => new OllamaEmbeddingProvider(exotic), /plain object/);
  assert.throws(() => new OllamaEmbeddingProvider(null), /plain object/);

  assert.throws(() => new OllamaEmbeddingProvider({ modelId: '   ' }), /modelId/);
  for (const badUrl of ['ftp://localhost:11434', 'http://u:p@localhost:11434', 'http://localhost:11434?x=1']) {
    assert.throws(() => new OllamaEmbeddingProvider({ endpoint: badUrl }), /valid http\(s\) URL/);
  }
  for (const badTimeout of [-0, 0, -100, Number.NaN, 2_147_483_648]) {
    assert.throws(() => new OllamaEmbeddingProvider({ timeoutMs: badTimeout }), /timeoutMs/);
  }

  const ok = new OllamaEmbeddingProvider({ endpoint: 'http://127.0.0.1:11434///', timeoutMs: 5000 });
  assert.equal(ok.endpoint, 'http://127.0.0.1:11434');
  assert.equal(ok.timeoutMs, 5000);
});
