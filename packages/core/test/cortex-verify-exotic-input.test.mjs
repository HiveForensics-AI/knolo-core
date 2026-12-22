import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack } from '../dist/index.js';
import {
  askCortex,
  createCortexSession,
  verifyCortexAnswer,
} from '../dist/cortex/index.js';

test('verifyCortexAnswer rejects exotic built-in input objects', async () => {
  const bytes = await buildPack([
    { id: 'alpha', text: 'Alpha inspection of the valve passed on Monday.' },
  ]);
  const session = await createCortexSession({ image: bytes });
  const trace = await askCortex(session, {
    question: 'valve',
    mode: 'find_relevant',
  });

  const base = { image: bytes, question: 'valve', result: trace };
  const ok = await verifyCortexAnswer(base);
  assert.equal(ok.ok, true);

  for (const exotic of [
    Object.assign(new Date(), base),
    Object.assign(new Map(), base),
    Object.assign(new RegExp('a'), base),
    Object.assign(new Error('boom'), base),
  ]) {
    const res = await verifyCortexAnswer(exotic);
    assert.equal(res.ok, false);
    assert.equal(res.code, 'CORTEX_TRACE_INVALID');
  }

  const reparented = Object.assign(new Set(), base);
  Object.setPrototypeOf(reparented, Object.prototype);
  const res = await verifyCortexAnswer(reparented);
  assert.equal(res.ok, false);
  assert.equal(res.code, 'CORTEX_TRACE_INVALID');
});
