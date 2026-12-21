import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack } from '../dist/index.js';
import { askCortex, createCortexSession } from '../dist/cortex/index.js';

const docs = [
  { id: 'alpha', text: 'Alpha inspection of the valve passed on Monday.' },
  { id: 'beta', text: 'Beta inspection of the pump failed on Tuesday.' },
];

test('mounting an ArrayBuffer image does not alias the caller buffer', async () => {
  const bytes = await buildPack(docs);
  const buffer = bytes.slice().buffer;
  const session = await createCortexSession({ image: buffer });
  const before = session.mounted.bytes.slice();
  new Uint8Array(buffer).fill(0xff);
  assert.deepEqual(session.mounted.bytes, before);
});

test('an ArrayBuffer image still mounts and answers', async () => {
  const bytes = await buildPack(docs);
  const buffer = bytes.slice().buffer;
  const session = await createCortexSession({ image: buffer });
  const trace = await askCortex(session, {
    question: 'valve inspection',
    mode: 'find_relevant',
  });
  assert.equal(trace.selectedEvidence.length > 0, true);
  assert.equal(trace.image.kind, 'v4-pack');
});
