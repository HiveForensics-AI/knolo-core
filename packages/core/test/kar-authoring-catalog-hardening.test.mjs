import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveEvidenceSelector } from '../dist/experimental/kar/authoring/catalog.js';

test('resolveEvidenceSelector snapshots selectors once and requires own fields on plain catalog objects', () => {
  const catalog = {
    stateRoot: 's',
    objectRoot: 'o',
    commitDigest: 'c',
    knowledgeRoot: 'k',
    objects: [
      { id: 'obj-1', kind: 'chunk', meta: {}, text: 'first' },
      { id: 'obj-2', kind: 'chunk', meta: {}, text: 'second' },
    ],
  };

  let reads = 0;
  const getterSelector = {};
  Object.defineProperty(getterSelector, 'objectId', {
    enumerable: true,
    get() {
      reads += 1;
      return reads === 1 ? 'obj-1' : 'obj-2';
    },
  });
  const resolved = resolveEvidenceSelector(getterSelector, catalog, 'binding');
  assert.equal(resolved.ok, true);
  assert.equal(resolved.id, 'obj-1');
  assert.equal(reads, 1);

  Object.defineProperty(Object.prototype, 'source', {
    value: 'polluted.md',
    configurable: true,
    writable: true,
  });
  try {
    const miss = resolveEvidenceSelector(
      { source: 'polluted.md' },
      catalog,
      'binding'
    );
    assert.equal(miss.ok, false);
    assert.equal(miss.diagnostic.code, 'CEG_EVIDENCE_NOT_FOUND');
  } finally {
    delete Object.prototype.source;
  }

  const exoticSelector = Object.assign(new Date(), { objectId: 'obj-1' });
  const exoticRes = resolveEvidenceSelector(exoticSelector, catalog, 'binding');
  assert.equal(exoticRes.ok, false);
  assert.equal(exoticRes.diagnostic.code, 'CEG_EVIDENCE_NOT_FOUND');
});
