import assert from 'node:assert/strict';
import test from 'node:test';

import { resolveEvidenceSelector } from '../dist/experimental/kar/authoring/catalog.js';

function attachProps(target, props, proto = null) {
  Object.setPrototypeOf(target, proto);
  for (const [key, value] of Object.entries(props)) {
    Object.defineProperty(target, key, {
      value,
      enumerable: true,
      configurable: true,
      writable: true,
    });
  }
  return target;
}

const VALID_OBJECT = {
  id: 'obj-1',
  kind: 'chunk',
  source: 'doc.md',
  meta: { source: 'doc.md' },
  text: 'hello',
};

const VALID_CATALOG = {
  objects: [VALID_OBJECT],
  stateRoot: 'sha256-0',
  objectRoot: 'sha256-0',
  commitDigest: 'sha256-0',
  knowledgeRoot: 'sha256-0',
};

test('resolveEvidenceSelector rejects exotic built-ins for catalog, selector, and object', () => {
  const exoticCatalog = attachProps(new Map(), VALID_CATALOG);
  assert.equal(
    resolveEvidenceSelector({ objectId: 'obj-1' }, exoticCatalog, 'ev.a').ok,
    false
  );

  const exoticSelector = attachProps(
    new Error('boom'),
    { objectId: 'obj-1' },
    Object.prototype
  );
  Object.defineProperty(exoticSelector, Symbol.toStringTag, {
    value: 'Object',
    enumerable: false,
    configurable: true,
  });
  assert.equal(
    resolveEvidenceSelector(exoticSelector, VALID_CATALOG, 'ev.a').ok,
    false
  );

  const exoticObject = attachProps(new Date(), VALID_OBJECT);
  assert.equal(
    resolveEvidenceSelector(
      { objectId: 'obj-1' },
      { ...VALID_CATALOG, objects: [exoticObject] },
      'ev.a'
    ).ok,
    false
  );
});

test('resolveEvidenceSelector reads selector fields once and rejects sparse/length-mutating catalog.objects', () => {
  let reads = 0;
  const selector = {
    get objectId() {
      reads += 1;
      return 'obj-1';
    },
  };
  const ok = resolveEvidenceSelector(selector, VALID_CATALOG, 'ev.a');
  assert.equal(ok.ok, true);
  assert.equal(reads, 1);

  // eslint-disable-next-line no-sparse-arrays
  const sparse = [VALID_OBJECT, ,];
  assert.equal(
    resolveEvidenceSelector(
      { objectId: 'obj-1' },
      { ...VALID_CATALOG, objects: sparse },
      'ev.a'
    ).ok,
    false
  );

  const mutating = [VALID_OBJECT, { ...VALID_OBJECT, id: 'obj-2' }];
  Object.defineProperty(mutating, 0, {
    enumerable: true,
    configurable: true,
    get() {
      mutating.length = 1;
      return VALID_OBJECT;
    },
  });
  assert.equal(
    resolveEvidenceSelector(
      { objectId: 'obj-1' },
      { ...VALID_CATALOG, objects: mutating },
      'ev.a'
    ).ok,
    false
  );
});
