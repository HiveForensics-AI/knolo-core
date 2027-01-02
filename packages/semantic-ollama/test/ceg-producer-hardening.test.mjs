import assert from 'node:assert/strict';
import test from 'node:test';
import { proposeCegWithOllama } from '../dist/ceg-producer.js';

test('proposeCegWithOllama rejects null, exotic built-ins, and non-function fetchImpl', async () => {
  const exotic = Object.setPrototypeOf(new Date(), Object.prototype);
  exotic.evidence = [];
  for (const bad of [null, undefined, 'bad', [], exotic]) {
    await assert.rejects(() => proposeCegWithOllama(bad), /must be a plain object/);
  }

  await assert.rejects(
    () => proposeCegWithOllama({ evidence: [], schema: {}, fetchImpl: 'not-a-fn' }),
    /fetchImpl must be a function/
  );
});
