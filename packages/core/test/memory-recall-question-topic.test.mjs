import assert from 'node:assert/strict';
import test from 'node:test';
import { createCortex, recall, remember } from '../dist/index.js';

let cortex = createCortex({ actor: 'agent', now: () => 1 });
for (const text of [
  'The wifi password of the office is on the board in the kitchen.',
  'Joon has his birthday in October.',
  'The dentist appointment is at 9 on 3 March.',
  'I like a quiet room when I travel for work.',
  'My bike has a flat tyre.',
]) {
  ({ cortex } = remember(cortex, { kind: 'fact', text }));
}
const texts = (query, options) =>
  recall(cortex, query, options).map((hit) => hit.text);

test('recall() matches the topic of a question', () => {
  assert.deepEqual(texts('When is the birthday of Joon?'), [
    'Joon has his birthday in October.',
  ]);
  assert.deepEqual(texts('Can you tell me what is wrong with my bike?'), [
    'My bike has a flat tyre.',
  ]);
  assert.deepEqual(texts('What is the wifi password?'), [
    'The wifi password of the office is on the board in the kitchen.',
  ]);
});

test('recall() returns no memory for a question about something else', () => {
  assert.deepEqual(texts('What is the capital of France?'), []);
  assert.deepEqual(texts('How do I bake bread?', { topK: 50 }), []);
});

test('a query without question words gives the same memories and scores', () => {
  for (const query of ['flat tyre', 'quiet room', 'October', 'the']) {
    assert.ok(texts(query).length > 0, query);
  }
  assert.deepEqual(
    recall(cortex, 'What is the wifi password?'),
    recall(cortex, 'wifi password')
  );
});
