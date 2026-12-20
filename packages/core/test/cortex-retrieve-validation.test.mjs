import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack } from '../dist/index.js';
import {
  CortexError,
  askCortex,
  createCortexSession,
} from '../dist/cortex/index.js';
import { mountCortexImage, roundScore } from '../dist/cortex/retrieve.js';

test('mountCortexImage rejects non-binary inputs with CortexError, roundScore avoids -0, and host retriever requires own fields', async () => {
  const pack = await buildPack([
    { id: 'doc-1', text: 'Service outages require notice within 24 hours.' },
  ]);

  // Negative numbers, Symbols, plain arrays, and null must throw CortexError('CORTEX_IMAGE_INVALID'), never RangeError/TypeError.
  for (const bad of [-1, Symbol('img'), Array.from(pack), null, 'bytes']) {
    assert.throws(
      () => mountCortexImage(bad),
      (err) => err instanceof CortexError && err.code === 'CORTEX_IMAGE_INVALID'
    );
  }

  // roundScore must never return -0.
  assert.equal(Object.is(roundScore(-0), 0), true);
  assert.equal(Object.is(roundScore(-1e-9), 0), true);

  // Host retriever returning prototype-inherited hits must fail closed with CORTEX_EVIDENCE_UNBOUND.
  const badSession = await createCortexSession({
    image: pack,
    retriever: () =>
      Object.create({ hits: [{ id: 'block:0', score: 1 }] }),
  });
  await assert.rejects(
    () =>
      askCortex(badSession, {
        question: 'When is notice required?',
        mode: 'find_relevant',
      }),
    (err) =>
      err instanceof CortexError && err.code === 'CORTEX_EVIDENCE_UNBOUND'
  );

  // Inherited hit.id and hit.score must be ignored; valid own hits with -1e-9 normalize score to +0.
  const goodSession = await createCortexSession({
    image: pack,
    retriever: () => ({
      hits: [
        Object.create({ id: 'block:0', score: 9 }),
        { id: 'block:0', score: -1e-9 },
      ],
    }),
  });
  const res = await askCortex(goodSession, {
    question: 'When is notice required?',
    mode: 'find_relevant',
  });
  assert.equal(res.selectedEvidence.length, 1);
  assert.equal(res.selectedEvidence[0].id, 'block:0');
  assert.equal(Object.is(res.selectedEvidence[0].score, 0), true);
});
