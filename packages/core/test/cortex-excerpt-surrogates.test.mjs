import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack, createKnowledgeImageV5 } from '../dist/index.js';
import { askCortex, createCortexSession, verifyCortexAnswer } from '../dist/cortex/index.js';

test('Cortex evidence excerpt truncation preserves UTF-16 surrogate pairs on V4 packs and V5 images', async () => {
  const splitText = 'valve inspection ' + 'a'.repeat(482) + '🚀 passed';
  const fitText = 'valve ' + 'b'.repeat(492) + '🚀 ok';

  const v4 = await buildPack([
    { id: 'split', text: splitText },
    { id: 'fit', text: fitText },
  ]);
  const v4Session = await createCortexSession({ image: v4 });
  const v4Trace = await askCortex(v4Session, {
    question: 'valve inspection',
    mode: 'find_relevant',
  });
  const v4Split = v4Trace.selectedEvidence.find((ev) => ev.excerpt.startsWith('valve inspection a'));
  assert.ok(v4Split);
  assert.equal(v4Split.excerpt.isWellFormed(), true);
  assert.equal(v4Split.excerpt, splitText.slice(0, 499));
  assert.equal(
    (await verifyCortexAnswer({ image: v4, question: v4Trace.question, result: v4Trace })).ok,
    true
  );

  const v5 = createKnowledgeImageV5({
    actor: 'test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(splitText),
        meta: { source: 'split.txt' },
      },
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(fitText),
        meta: { source: 'fit.txt' },
      },
    ],
  });
  const v5Session = await createCortexSession({ image: v5.bytes });
  const v5Trace = await askCortex(v5Session, {
    question: 'valve inspection',
    mode: 'find_relevant',
  });
  const v5Split = v5Trace.selectedEvidence.find((ev) => ev.source === 'split.txt');
  const v5Fit = v5Trace.selectedEvidence.find((ev) => ev.source === 'fit.txt');
  assert.ok(v5Split);
  assert.equal(v5Split.excerpt.isWellFormed(), true);
  assert.equal(v5Split.excerpt, splitText.slice(0, 499));
  if (v5Fit) {
    assert.equal(v5Fit.excerpt.isWellFormed(), true);
    assert.equal(v5Fit.excerpt, fitText.slice(0, 500));
  }
  assert.equal(
    (await verifyCortexAnswer({ image: v5.bytes, question: v5Trace.question, result: v5Trace })).ok,
    true
  );
});
