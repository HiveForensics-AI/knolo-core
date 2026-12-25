import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack, mountPack, queryWithPlan } from '../dist/index.js';

test('queryWithPlan canonicalizes quoted phrases the same way query enforces them', async () => {
  const pack = await mountPack({
    src: await buildPack([
      { id: 'doc-1', text: "don't stop believing in hello, world examples" },
      { id: 'doc-2', text: 'unrelated filler about shipping invoices' },
    ]),
  });
  // Punctuation inside a quoted phrase normalizes to token boundaries when
  // the phrase is enforced, so the plan must record the enforced tokens and
  // semantically identical queries must share a planHash.
  const punctuated = queryWithPlan(pack, '"don\'t stop"');
  const plain = queryWithPlan(pack, '"don t stop"');
  assert.deepEqual(punctuated.plan.scope.requiredPhrases, [
    ['don', 't', 'stop'],
  ]);
  assert.equal(punctuated.plan.planHash, plain.plan.planHash);
  assert.deepEqual(
    punctuated.hits.map((h) => h.id ?? h.blockId),
    plain.hits.map((h) => h.id ?? h.blockId)
  );

  const comma = queryWithPlan(pack, '"hello, world"');
  const spaced = queryWithPlan(pack, '"hello world"');
  assert.deepEqual(comma.plan.scope.requiredPhrases, [['hello', 'world']]);
  assert.equal(comma.plan.planHash, spaced.plan.planHash);

  // A punctuation-only phrase enforces nothing and records nothing.
  const empty = queryWithPlan(pack, '"!!!"');
  assert.deepEqual(empty.plan.scope.requiredPhrases, []);
});

