import assert from 'node:assert/strict';
import test from 'node:test';
import { proposeCegWithOllama } from '../dist/ceg-producer.js';

test('proposeCegWithOllama trims endpoint whitespace, strips trailing slashes, and trims model name', async () => {
  let seenUrl;
  let seenBody;
  const fetchImpl = async (url, init) => {
    seenUrl = url;
    seenBody = JSON.parse(init.body);
    return {
      ok: true,
      async json() {
        return {
          message: {
            content: JSON.stringify({
              format: 'ceg-model-proposals-1',
              model: 'qwen3:4b',
              concepts: [],
              relations: [],
              bindings: [],
              aliases: [],
            }),
          },
        };
      },
    };
  };

  const result = await proposeCegWithOllama({
    evidence: [{ id: 'ev-1', text: 'Policy requires annual review.' }],
    schema: { id: 'demo' },
    endpoint: '  http://127.0.0.1:11434///  ',
    model: '  qwen3:4b  ',
    fetchImpl,
  });

  assert.equal(seenUrl, 'http://127.0.0.1:11434/api/chat');
  assert.equal(seenBody.model, 'qwen3:4b');
  assert.equal(result.output.format, 'ceg-model-proposals-1');
});
