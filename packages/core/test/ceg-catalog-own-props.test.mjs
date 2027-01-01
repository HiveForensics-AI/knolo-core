import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { openEvidenceCatalog, resolveEvidenceSelector } from '../dist/experimental/kar/authoring/catalog.js';

function makeCatalog() {
  const image = createKnowledgeImageV5({
    actor: 'test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Alpha evidence'),
        meta: { source: 'doc.md', topic: 'policy' },
      },
    ],
  });
  const opened = openEvidenceCatalog(image.bytes);
  assert.equal(opened.ok, true);
  return opened.catalog;
}

test('resolveEvidenceSelector ignores inherited selector and metadata properties', () => {
  const catalog = makeCatalog();
  const obj = catalog.objects[0];

  // Inherited objectId on prototype must not hijack a source selector
  const inheritedSelector = Object.create({ objectId: 'wrong-id' });
  inheritedSelector.source = 'doc.md';
  const matched = resolveEvidenceSelector(inheritedSelector, catalog, 'evidence.doc');
  assert.equal(matched.ok, true);
  if (matched.ok) assert.equal(matched.id, obj.id);

  // Meta selector must not match inherited Object.prototype properties on object.meta
  const protoMeta = resolveEvidenceSelector(
    { meta: { toString: Object.prototype.toString } },
    catalog,
    'evidence.proto'
  );
  assert.equal(protoMeta.ok, false);

  // Empty meta selector must not match every object
  const emptyMeta = resolveEvidenceSelector({ meta: {} }, catalog, 'evidence.empty');
  assert.equal(emptyMeta.ok, false);

  // Normal own meta match still works
  const ownMeta = resolveEvidenceSelector({ meta: { topic: 'policy' } }, catalog, 'evidence.topic');
  assert.equal(ownMeta.ok, true);
  if (ownMeta.ok) assert.equal(ownMeta.id, obj.id);
});
