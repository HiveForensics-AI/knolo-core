import assert from 'node:assert/strict';
import test from 'node:test';
import { KiteError, evaluateKite } from '../dist/kite/index.js';
import { createKnowledgeImageV5 } from '../dist/knowledge_image_v5.js';

function makeImage() {
  return createKnowledgeImageV5({
    actor: 'kite-obligations-test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('invoice approved by finance'),
        meta: { source: 'finance.txt' },
      },
    ],
  }).bytes;
}

const sampleContract = {
  format: 'knolo-kite-contract-1',
  question: 'Was the invoice approved?',
  obligations: [
    { id: 'approval', kind: 'evidence', term: 'approved' },
    { id: 'audit', kind: 'authority', term: 'audit' },
  ],
};

test('evaluateKite rejects non-object inputs and ignores prototype-inherited fields', async () => {
  const image = makeImage();

  for (const badInput of [null, undefined, 'bad', 42, []]) {
    await assert.rejects(
      () => evaluateKite(badInput),
      (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
    );
  }

  // Prototype-inherited contract/image must be rejected
  await assert.rejects(
    () => evaluateKite(Object.create({ image, contract: sampleContract })),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );

  // Prototype-inherited bounds must NOT override default bounds (would fail with BOUND_EXCEEDED if read)
  const withInheritedBounds = Object.create({ bounds: { maxRetrievals: 1 } });
  withInheritedBounds.image = image;
  withInheritedBounds.contract = sampleContract;
  const result = await evaluateKite(withInheritedBounds);
  assert.equal(result.met.length, 1);
  assert.equal(result.unmet.length, 1);
});
