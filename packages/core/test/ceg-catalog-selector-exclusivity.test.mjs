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
        meta: { source: 'doc.md', namespace: 'ns-a', locator: 'loc-1', topic: 'policy' },
      },
    ],
  });
  const opened = openEvidenceCatalog(image.bytes);
  assert.equal(opened.ok, true);
  return opened.catalog;
}

test('resolveEvidenceSelector rejects multi-strategy, stray-namespace, and unknown-key selectors', () => {
  const catalog = makeCatalog();
  const obj = catalog.objects[0];

  const badSelectors = [
    { objectId: obj.id, source: 'WRONG.md' },
    { objectId: obj.id, namespace: 'WRONG' },
    { objectId: obj.id, locator: 'WRONG' },
    { objectId: obj.id, meta: { topic: 'WRONG' } },
    { locator: 'loc-1', meta: { topic: 'WRONG' } },
    { locator: 'loc-1', namespace: 'ns-a' },
    { source: 'doc.md', locator: 'WRONG' },
    { meta: { topic: 'policy' }, namespace: 'ns-a' },
    { objectId: obj.id, extra: 'unexpected' },
    { source: 'doc.md', namespace: 123 },
  ];
  for (const selector of badSelectors) {
    const res = resolveEvidenceSelector(selector, catalog, 'evidence.bad');
    assert.equal(res.ok, false, `expected selector to fail closed: ${JSON.stringify(selector)}`);
    assert.equal(res.diagnostic.code, 'CEG_EVIDENCE_NOT_FOUND');
  }

  // Valid single-strategy selectors still resolve
  assert.equal(resolveEvidenceSelector({ objectId: obj.id }, catalog, 'e').ok, true);
  assert.equal(resolveEvidenceSelector({ source: 'doc.md', namespace: 'ns-a' }, catalog, 'e').ok, true);
  assert.equal(resolveEvidenceSelector({ locator: 'loc-1' }, catalog, 'e').ok, true);
  assert.equal(resolveEvidenceSelector({ meta: { topic: 'policy' } }, catalog, 'e').ok, true);
});

test('resolveEvidenceSelector fails closed on malformed catalog or null object metadata without throwing', () => {
  assert.equal(resolveEvidenceSelector({ objectId: 'a' }, null, 'e').ok, false);
  assert.equal(resolveEvidenceSelector({ objectId: 'a' }, {}, 'e').ok, false);
  assert.equal(resolveEvidenceSelector({ objectId: 'a' }, { objects: 'bad' }, 'e').ok, false);

  const malformedCatalog = {
    objects: [
      null,
      { id: 'obj-1', kind: 'chunk', meta: null, text: 'hi' },
      { id: 'obj-2', kind: 'chunk', meta: { topic: 'policy' }, text: 'ok' },
    ],
  };
  const missingMeta = resolveEvidenceSelector({ meta: { topic: 'other' } }, malformedCatalog, 'e');
  assert.equal(missingMeta.ok, false);
  const found = resolveEvidenceSelector({ meta: { topic: 'policy' } }, malformedCatalog, 'e');
  assert.equal(found.ok, true);
  if (found.ok) assert.equal(found.id, 'obj-2');
});
