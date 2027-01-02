import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createKnowledgeImageV5 } from '../dist/index.js';

test('knowledge_image_v5 sorts objects, transactionObjects, and events without localeCompare', () => {
  const src = readFileSync(
    new URL('../src/knowledge_image_v5.ts', import.meta.url),
    'utf8',
  );
  assert.equal(
    src.includes('.localeCompare('),
    false,
    'knowledge_image_v5.ts must not use locale-dependent localeCompare() when computing segment/transaction roots',
  );

  const encoder = new TextEncoder();
  const imgA = createKnowledgeImageV5({
    actor: 'determinism-test',
    sequence: 1,
    objects: [
      { kind: 'chunk', bytes: encoder.encode('alpha'), meta: {} },
      { kind: 'chunk', bytes: encoder.encode('beta'), meta: {} },
    ],
  });
  const imgB = createKnowledgeImageV5({
    actor: 'determinism-test',
    sequence: 1,
    objects: [
      { kind: 'chunk', bytes: encoder.encode('beta'), meta: {} },
      { kind: 'chunk', bytes: encoder.encode('alpha'), meta: {} },
    ],
  });

  assert.equal(imgA.stateRoot, imgB.stateRoot);
  assert.equal(imgA.objectRoot, imgB.objectRoot);
  const ids = imgA.objects.map((o) => o.id);
  const sorted = [...ids].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0));
  assert.deepEqual(ids, sorted);
});
