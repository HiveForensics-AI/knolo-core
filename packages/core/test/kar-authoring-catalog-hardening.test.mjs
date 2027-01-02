import assert from 'node:assert/strict';
import test from 'node:test';
import {
  openEvidenceCatalog,
  resolveEvidenceSelector,
} from '../dist/experimental/kar/authoring/catalog.js';

const NOOP = () => {};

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

  const inheritedProto = Object.assign(Object.create(null), {
    source: 'polluted.md',
  });
  const inheritedCatalog = {
    ...catalog,
    objects: [
      Object.assign(Object.create(inheritedProto), {
        id: 'obj-1',
        kind: 'chunk',
        meta: {},
        text: 'first',
      }),
      Object.assign(Object.create({ source: 'polluted.md' }), {
        id: 'obj-2',
        kind: 'chunk',
        meta: {},
        text: 'second',
      }),
    ],
  };
  const miss = resolveEvidenceSelector(
    { source: 'polluted.md' },
    inheritedCatalog,
    'binding'
  );
  assert.equal(miss.ok, false);
  assert.equal(miss.diagnostic.code, 'CEG_EVIDENCE_NOT_FOUND');

  const inheritedSelector = Object.create({ objectId: 'obj-1' });
  const inheritedSelRes = resolveEvidenceSelector(
    inheritedSelector,
    catalog,
    'binding'
  );
  assert.equal(inheritedSelRes.ok, false);
  assert.equal(inheritedSelRes.diagnostic.code, 'CEG_EVIDENCE_NOT_FOUND');

  const exoticSelector = Object.assign(new Date(), { objectId: 'obj-1' });
  const exoticRes = resolveEvidenceSelector(exoticSelector, catalog, 'binding');
  assert.equal(exoticRes.ok, false);
  assert.equal(exoticRes.diagnostic.code, 'CEG_EVIDENCE_NOT_FOUND');

  const strippedErrSelector = Object.assign(
    Object.setPrototypeOf(new Error('x'), null),
    { [Symbol.toStringTag]: 'Object', objectId: 'obj-1' }
  );
  const errRes = resolveEvidenceSelector(
    strippedErrSelector,
    catalog,
    'binding'
  );
  assert.equal(errRes.ok, false);
  assert.equal(errRes.diagnostic.code, 'CEG_EVIDENCE_NOT_FOUND');
});

test('resolveEvidenceSelector and openEvidenceCatalog fail closed on revoked proxies, throwing getters, exotic brands, sparse arrays, and -0 length', () => {
  const catalog = {
    stateRoot: 's',
    objectRoot: 'o',
    commitDigest: 'c',
    knowledgeRoot: 'k',
    objects: [{ id: 'obj-1', kind: 'chunk', meta: {}, text: 'first' }],
  };

  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();

  assert.equal(openEvidenceCatalog(revoked).ok, false);
  assert.equal(resolveEvidenceSelector(revoked, catalog, 'binding').ok, false);
  assert.equal(
    resolveEvidenceSelector({ objectId: 'obj-1' }, revoked, 'binding').ok,
    false
  );
  assert.equal(
    resolveEvidenceSelector(
      { objectId: 'obj-1' },
      { ...catalog, objects: revoked },
      'binding'
    ).ok,
    false
  );
  assert.equal(
    resolveEvidenceSelector(
      { objectId: 'obj-1' },
      { ...catalog, objects: [revoked] },
      'binding'
    ).ok,
    false
  );

  const throwingCatalog = {
    get objects() {
      throw new Error('objects boom');
    },
  };
  assert.equal(
    resolveEvidenceSelector({ objectId: 'obj-1' }, throwingCatalog, 'binding')
      .ok,
    false
  );

  const throwingSelector = {
    get objectId() {
      throw new Error('selector boom');
    },
  };
  assert.equal(
    resolveEvidenceSelector(throwingSelector, catalog, 'binding').ok,
    false
  );

  const hugeSparse = new Array(10_000_000);
  hugeSparse[9_999_999] = catalog.objects[0];
  assert.equal(
    resolveEvidenceSelector(
      { objectId: 'obj-1' },
      { ...catalog, objects: hugeSparse },
      'binding'
    ).ok,
    false
  );

  const negZeroLenProxy = new Proxy([catalog.objects[0]], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.equal(
    resolveEvidenceSelector(
      { objectId: 'obj-1' },
      { ...catalog, objects: negZeroLenProxy },
      'binding'
    ).ok,
    false
  );

  const rejectedPromise = Promise.reject(new Error('rejected'));
  rejectedPromise.catch(NOOP);
  const strippedRejected = Object.assign(
    Object.setPrototypeOf(rejectedPromise, null),
    { objectId: 'obj-1' }
  );
  const strippedWeakRef = Object.assign(
    Object.setPrototypeOf(new WeakRef({}), null),
    { objectId: 'obj-1' }
  );
  const strippedReg = Object.assign(
    Object.setPrototypeOf(new FinalizationRegistry(NOOP), null),
    { objectId: 'obj-1' }
  );
  const protoTagErr = Object.assign(
    Object.setPrototypeOf(
      new Error('tagged'),
      Object.create(null, { [Symbol.toStringTag]: { value: 'Object' } })
    ),
    { objectId: 'obj-1' }
  );
  const strippedUrl = Object.assign(
    Object.setPrototypeOf(new URL('https://example.com'), null),
    { objectId: 'obj-1' }
  );
  const strippedSearchParams = Object.assign(
    Object.setPrototypeOf(new URLSearchParams('a=1'), null),
    { objectId: 'obj-1' }
  );
  let lenReads = 0;
  const zeroToNegZeroObjects = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenReads += 1;
        return lenReads === 1 ? 0 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.equal(
    resolveEvidenceSelector(
      { objectId: 'obj-1' },
      { ...catalog, objects: zeroToNegZeroObjects },
      'binding'
    ).ok,
    false
  );
  assert.equal(
    resolveEvidenceSelector(DOMException.prototype, catalog, 'binding').ok,
    false
  );
  assert.equal(
    resolveEvidenceSelector(
      { objectId: 'obj-1' },
      {
        ...catalog,
        objects: [
          {
            id: 'obj-1',
            kind: 'chunk',
            meta: {},
            text: 'first',
            name: 'x',
            message: 'y',
            code: 1,
          },
        ],
      },
      'binding'
    ).ok,
    true
  );
  for (const exotic of [
    strippedRejected,
    strippedWeakRef,
    strippedReg,
    protoTagErr,
    strippedUrl,
    strippedSearchParams,
    Object.assign(Object.setPrototypeOf(new AbortController().signal, null), {
      objectId: 'obj-1',
    }),
    Object.assign(Object.setPrototypeOf(new Blob(['x']), null), {
      objectId: 'obj-1',
    }),
    Object.assign(Object.setPrototypeOf(new TextEncoder(), null), {
      objectId: 'obj-1',
    }),
    Object.assign(Object.setPrototypeOf(new TextDecoder(), null), {
      objectId: 'obj-1',
    }),
    Object.assign(Object.setPrototypeOf(new DOMException('x'), null), {
      objectId: 'obj-1',
    }),
    Object.assign(
      Object.setPrototypeOf(new DOMException('x'), Object.prototype),
      { objectId: 'obj-1' }
    ),
    Object.assign(Object.setPrototypeOf((async function* () {})(), null), {
      objectId: 'obj-1',
    }),
  ]) {
    assert.equal(resolveEvidenceSelector(exotic, catalog, 'binding').ok, false);
  }
});
