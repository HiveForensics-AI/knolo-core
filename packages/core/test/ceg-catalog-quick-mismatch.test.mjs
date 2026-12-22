import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  openEvidenceCatalog,
  resolveEvidenceSelector,
} from '../dist/experimental/kar/authoring/catalog.js';

const COUNT = 50;

function openCatalog() {
  const image = createKnowledgeImageV5({
    actor: 'test',
    sequence: 1,
    objects: Array.from({ length: COUNT }, (_, i) => ({
      kind: i === 7 ? 'event' : 'chunk',
      bytes: new TextEncoder().encode(`Evidence ${i}`),
      meta: { source: `doc-${i}.md`, locator: `line ${i}`, topic: `t${i}` },
    })),
  });
  const opened = openEvidenceCatalog(image.bytes);
  assert.equal(opened.ok, true);
  return opened.catalog;
}

// Counts the objects that get the full plain-record check. It starts with the
// prototype, and the first comparison only reads the compared field.
function watched(catalog) {
  const checked = new Set();
  const objects = catalog.objects.map(
    (object) =>
      new Proxy(object, {
        getPrototypeOf(target) {
          checked.add(target.id);
          return Reflect.getPrototypeOf(target);
        },
      })
  );
  return { catalog: { ...catalog, objects }, checked };
}

test('a selector runs the full checks only on objects that can match', () => {
  const plain = openCatalog();
  const target = plain.objects.find((object) => object.kind === 'event');
  const selectors = [
    { objectId: target.id },
    { source: target.source },
    { locator: target.locator },
    { meta: { topic: target.meta.topic } },
    { meta: { kind: 'event' } },
  ];
  for (const selector of selectors) {
    const { catalog, checked } = watched(plain);
    const found = resolveEvidenceSelector(selector, catalog, 'evidence.a');
    assert.deepEqual(found, { ok: true, id: target.id, text: target.text });
    assert.deepEqual([...checked], [target.id], JSON.stringify(selector));
  }
});

test('the first comparison does not accept what the full checks reject', () => {
  const catalog = openCatalog();
  const [first, second] = catalog.objects;
  const twice = { ...catalog, objects: [first, { ...first }, second] };
  const relabeled = Object.assign(new Map(), first);
  const code = (selector, from = catalog) => {
    const found = resolveEvidenceSelector(selector, from, 'evidence.a');
    return found.ok ? found.id : found.diagnostic.code;
  };
  const missing = 'CEG_EVIDENCE_NOT_FOUND';

  assert.equal(code({ objectId: first.id }), first.id);
  assert.equal(code({ objectId: first.id }, twice), 'CEG_EVIDENCE_AMBIGUOUS');
  assert.equal(code({ objectId: first.id, source: first.source }), missing);
  assert.equal(code({ source: first.source, namespace: 'other' }), missing);
  assert.equal(code({ meta: { topic: 't0', source: 'doc-1.md' } }), missing);
  assert.equal(code({ meta: { constructor: 'Object' } }), missing);
  assert.equal(
    code({ objectId: first.id }, { ...catalog, objects: [relabeled, null, 1] }),
    missing
  );
});

test('a selector that cannot be read finds nothing in a catalog without objects', () => {
  const catalog = { ...openCatalog(), objects: [] };
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  for (const selector of [proxy, { meta: proxy }]) {
    const found = resolveEvidenceSelector(selector, catalog, 'evidence.a');
    assert.equal(found.ok, false);
    assert.equal(found.diagnostic.code, 'CEG_EVIDENCE_NOT_FOUND');
  }
});
