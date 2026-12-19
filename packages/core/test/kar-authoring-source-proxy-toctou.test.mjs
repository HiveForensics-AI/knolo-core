import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createCegSource,
  mergeCegSources,
} from '../dist/experimental/kar/authoring/index.js';

test('mergeCegSources fails closed on revoked Proxies, throwing getters, sparse arrays, and invalid lengths', () => {
  const revokedParts = Proxy.revocable([], {});
  revokedParts.revoke();
  const resRevParts = mergeCegSources(revokedParts.proxy);
  assert.ok(resRevParts.diagnostics.some((d) => d.severity === 'error'));

  const revokedPart = Proxy.revocable({ concepts: { a: {} } }, {});
  revokedPart.revoke();
  const resRevPart = mergeCegSources([revokedPart.proxy]);
  assert.ok(resRevPart.diagnostics.some((d) => d.severity === 'error'));

  const revokedConcepts = Proxy.revocable({ a: {} }, {});
  revokedConcepts.revoke();
  const resRevConcepts = mergeCegSources([{ concepts: revokedConcepts.proxy }]);
  assert.ok(resRevConcepts.diagnostics.some((d) => d.severity === 'error'));

  const throwingPart = {};
  Object.defineProperty(throwingPart, 'concepts', {
    enumerable: true,
    get() {
      throw new Error('boom concepts');
    },
  });
  const resThrow = mergeCegSources([throwingPart]);
  assert.ok(resThrow.diagnostics.some((d) => d.severity === 'error'));

  const throwingEntry = {};
  Object.defineProperty(throwingEntry, 'a', {
    enumerable: true,
    get() {
      throw new Error('boom entry');
    },
  });
  const resThrowEntry = mergeCegSources([{ concepts: throwingEntry }]);
  assert.ok(resThrowEntry.diagnostics.some((d) => d.severity === 'error'));

  const sparse = [];
  sparse[1] = { concepts: { a: {} } };
  const resSparse = mergeCegSources(sparse);
  assert.ok(resSparse.diagnostics.some((d) => d.severity === 'error'));

  for (const badLen of [-0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
    const badLenProxy = new Proxy([], {
      getOwnPropertyDescriptor(target, prop) {
        if (prop === 'length') {
          return {
            value: badLen,
            writable: true,
            enumerable: false,
            configurable: false,
          };
        }
        return Reflect.getOwnPropertyDescriptor(target, prop);
      },
      get(target, prop, receiver) {
        if (prop === 'length') return badLen;
        return Reflect.get(target, prop, receiver);
      },
    });
    const resBadLen = mergeCegSources(badLenProxy);
    assert.ok(resBadLen.diagnostics.some((d) => d.severity === 'error'));
  }
});

test('mergeCegSources reads part getters once (no TOCTOU) and ignores inherited properties', () => {
  let conceptReads = 0;
  let evidenceReads = 0;
  let relReads = 0;
  const part = {};
  Object.defineProperty(part, 'concepts', {
    enumerable: true,
    get() {
      conceptReads += 1;
      return conceptReads === 1 ? { c1: { label: 'One' } } : null;
    },
  });
  Object.defineProperty(part, 'evidence', {
    enumerable: true,
    get() {
      evidenceReads += 1;
      return evidenceReads === 1 ? { e1: { source: 'doc.md' } } : null;
    },
  });
  Object.defineProperty(part, 'relations', {
    enumerable: true,
    get() {
      relReads += 1;
      return relReads === 1 ? [] : null;
    },
  });
  const merged = mergeCegSources([part]);
  assert.equal(merged.diagnostics.length, 0);
  assert.equal(conceptReads, 1);
  assert.equal(evidenceReads, 1);
  assert.equal(relReads, 1);
  assert.equal(merged.source.concepts.c1.label, 'One');

  const inherited = Object.create({
    concepts: { leaked: { label: 'bad' } },
    evidence: { evLeaked: { source: 'bad.md' } },
    requirements: ['leaked-req'],
  });
  const mergedInherited = mergeCegSources([inherited]);
  assert.equal(mergedInherited.diagnostics.length, 0);
  assert.equal(Object.keys(mergedInherited.source.concepts).length, 0);
  assert.equal(Object.keys(mergedInherited.source.evidence).length, 0);
  assert.equal(mergedInherited.source.requirements.length, 0);
});

test('CegSourceBuilder reads fields once from own properties only and ignores inherited selector meta', () => {
  let labelReads = 0;
  const fields = {};
  Object.defineProperty(fields, 'label', {
    enumerable: true,
    get() {
      labelReads += 1;
      return labelReads === 1 ? 'Valid' : 'Tampered';
    },
  });
  let metaReads = 0;
  const selector = {};
  Object.defineProperty(selector, 'meta', {
    enumerable: true,
    get() {
      metaReads += 1;
      return metaReads === 1 ? { source: 'a.md' } : null;
    },
  });
  const built = createCegSource()
    .concept('c1', fields)
    .evidence('e1', selector)
    .build();
  assert.equal(built.diagnostics.length, 0);
  assert.equal(labelReads, 1);
  assert.equal(metaReads, 1);
  assert.equal(built.source.concepts.c1.label, 'Valid');
  assert.equal(built.source.evidence.e1.meta.source, 'a.md');

  const inheritedSelector = Object.assign(
    Object.create({ meta: { leaked: 'yes' } }),
    { source: 'own.md' }
  );
  const built2 = createCegSource().evidence('e2', inheritedSelector).build();
  assert.equal(built2.diagnostics.length, 0);
  assert.equal(built2.source.evidence.e2.source, 'own.md');
  assert.equal('meta' in built2.source.evidence.e2, false);
});
