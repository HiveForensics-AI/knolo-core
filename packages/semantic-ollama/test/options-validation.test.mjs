import assert from 'node:assert/strict';
import test from 'node:test';
import { OllamaEmbeddingProvider } from '../dist/index.js';

test('OllamaEmbeddingProvider validates plain options, endpoint URL, modelId, and timeoutMs', () => {
  assert.throws(() => new OllamaEmbeddingProvider(null), /plain object/i);
  assert.throws(() => new OllamaEmbeddingProvider([]), /plain object/i);
  assert.throws(() => new OllamaEmbeddingProvider(new Date()), /plain object/i);
  assert.throws(() => new OllamaEmbeddingProvider({ modelId: '   ' }), /modelId/i);
  assert.throws(() => new OllamaEmbeddingProvider({ endpoint: 'ftp://localhost:11434' }), /http\(s\)/i);
  assert.throws(() => new OllamaEmbeddingProvider({ endpoint: 'http://user:pass@localhost:11434' }), /credentials/i);
  assert.throws(() => new OllamaEmbeddingProvider({ endpoint: 'not a url' }), /valid http\(s\)/i);
  assert.throws(() => new OllamaEmbeddingProvider({ timeoutMs: 0 }), /timeoutMs/i);
  assert.throws(() => new OllamaEmbeddingProvider({ timeoutMs: -5 }), /timeoutMs/i);
  assert.throws(() => new OllamaEmbeddingProvider({ timeoutMs: 1.5 }), /timeoutMs/i);

  const inherited = Object.create({ endpoint: 'http://evil.invalid:11434', modelId: 'bad' });
  const provider = new OllamaEmbeddingProvider(inherited);
  assert.equal(provider.endpoint, 'http://localhost:11434');
  assert.equal(provider.modelId, 'qwen3-embedding:4b');

  const trimmed = new OllamaEmbeddingProvider({ endpoint: 'http://127.0.0.1:11434///' });
  assert.equal(trimmed.endpoint, 'http://127.0.0.1:11434');
});
