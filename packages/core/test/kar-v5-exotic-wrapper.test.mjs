import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  mountKnowledgeImageV5,
} from '../dist/index.js';
import { imageBytes } from '../dist/experimental/kar/v5.js';

test('imageBytes rejects exotic built-ins impersonating mounted KnowledgeImageV5', () => {
  const created = createKnowledgeImageV5({
    actor: 'kar-v5-exotic',
    sequence: 1,
    objects: [{ kind: 'chunk', bytes: Buffer.from('hello'), meta: { source: 'a.txt' } }],
  });
  const mounted = mountKnowledgeImageV5(created.bytes);
  assert.ok(imageBytes(mounted).length > 0);

  for (const ctor of [() => new Date(), () => new Map(), () => new Set()]) {
    const exotic = ctor();
    Object.setPrototypeOf(exotic, Object.prototype);
    Object.assign(exotic, mounted);
    assert.throws(
      () => imageBytes(exotic),
      (err) => err?.code === 'KAR_IMAGE_REJECTED'
    );
  }
});
