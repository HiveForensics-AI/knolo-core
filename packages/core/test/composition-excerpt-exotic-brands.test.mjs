import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { createBoundedExcerpt } from '../dist/composition/excerpt.js';
import { CompositionError } from '../dist/composition/errors.js';

test('createBoundedExcerpt rejects reparented exotic built-ins', () => {
  const image = createKnowledgeImageV5({
    actor: 'excerpt-exotic-test',
    sequence: 1,
    objects: [{ kind: 'chunk', bytes: Buffer.from('body'), meta: { source: 'a.txt' } }],
  });
  const objectIds = [image.objects[0].id];
  const ok = createBoundedExcerpt({ image: image.bytes, objectIds });
  assert.ok(ok.excerptRoot);

  for (const ctor of [() => new Map(), () => new Set(), () => new Date(), () => new RegExp('a')]) {
    const exotic = ctor();
    Object.setPrototypeOf(exotic, Object.prototype);
    exotic.image = image.bytes;
    exotic.objectIds = objectIds;
    assert.throws(
      () => createBoundedExcerpt(exotic),
      (err) => err instanceof CompositionError && err.code === 'EXCERPT_INVALID'
    );
  }
});
