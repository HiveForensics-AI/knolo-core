import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  renderCegReview,
  reviewCegSource,
} from '../dist/experimental/kar/authoring/index.js';

const NOOP = () => {};

function baseSource(overrides = {}) {
  return {
    format: 'ceg-source-1',
    concepts: { alpha: { label: 'Alpha' } },
    evidence: { e1: { source: 'doc.md' } },
    relations: [],
    bindings: [
      {
        concept: 'alpha',
        evidence: 'e1',
        requirements: ['r1'],
        authority: 5,
      },
    ],
    requirements: ['r1'],
    ...overrides,
  };
}

function makeRevokedProxy(target) {
  const { proxy, revoke } = Proxy.revocable(target, {});
  revoke();
  return proxy;
}

function stripProto(value, extra = {}) {
  Object.setPrototypeOf(value, null);
  return Object.assign(value, extra);
}

test('reviewCegSource and renderCegReview fail closed on revoked Proxies without throwing TypeError', () => {
  const revokedObj = makeRevokedProxy({});
  const revokedArr = makeRevokedProxy([]);

  for (const badSource of [
    revokedObj,
    revokedArr,
    baseSource({ concepts: revokedObj }),
    baseSource({ evidence: revokedObj }),
    baseSource({ relations: revokedArr }),
    baseSource({ bindings: revokedArr }),
  ]) {
    const res = reviewCegSource(badSource);
    assert.ok(
      res.diagnostics.some((d) => d.code === 'CEG_SOURCE_INVALID'),
      'expected CEG_SOURCE_INVALID for revoked Proxy source field'
    );
  }

  const revokedNested = reviewCegSource(
    baseSource({
      evidence: { e1: revokedObj },
      relations: [revokedObj],
      bindings: [revokedObj],
    })
  );
  assert.ok(
    revokedNested.diagnostics.some((d) => d.code === 'CEG_SOURCE_INVALID')
  );

  const revokedBindReqs = reviewCegSource(
    baseSource({
      bindings: [
        {
          concept: 'alpha',
          evidence: 'e1',
          requirements: revokedArr,
        },
      ],
    })
  );
  assert.ok(
    revokedBindReqs.diagnostics.some(
      (d) => d.code === 'CEG_SOURCE_INVALID' && d.path === 'bindings[0]'
    )
  );

  const revokedSourceReqs = reviewCegSource(
    baseSource({ requirements: revokedArr })
  );
  assert.ok(
    revokedSourceReqs.diagnostics.some(
      (d) => d.code === 'CEG_SOURCE_INVALID' && d.path === 'requirements'
    )
  );

  const revokedCatalog = reviewCegSource(baseSource(), { objects: revokedArr });
  assert.ok(
    revokedCatalog.diagnostics.some(
      (d) => d.code === 'CEG_IMAGE_REJECTED' && d.path === 'catalog'
    )
  );

  for (const badReview of [
    revokedObj,
    revokedArr,
    { concepts: revokedArr, relations: [], bindings: [], diagnostics: [] },
    { concepts: [], relations: revokedArr, bindings: [], diagnostics: [] },
    { concepts: [], relations: [], bindings: revokedArr, diagnostics: [] },
    { concepts: [], relations: [], bindings: [], diagnostics: revokedArr },
  ]) {
    assert.equal(
      renderCegReview(badReview),
      'CEG SOURCE REVIEW\ninvalid review'
    );
  }

  const renderedWithRevokedReqs = renderCegReview({
    concepts: [],
    relations: [],
    bindings: [
      {
        concept: 'alpha',
        evidence: 'e1',
        evidenceId: null,
        excerpt: null,
        requirements: revokedArr,
        authority: null,
        validFrom: null,
        validUntil: null,
      },
    ],
    diagnostics: [],
  });
  assert.match(renderedWithRevokedReqs, /\(no requirements\)/);
});

test('reviewCegSource and renderCegReview defeat bypassable sparse-array DoS in O(populated) time', () => {
  // Index 0 + high index previously bypassed the L460 !hasOwn(arr, 0) guard.
  const sparseBindReqs = [];
  sparseBindReqs[0] = 'r1';
  sparseBindReqs[12_000_000] = 'r2';

  const t0 = performance.now();
  const bindRes = reviewCegSource(
    baseSource({
      bindings: [
        {
          concept: 'alpha',
          evidence: 'e1',
          requirements: sparseBindReqs,
        },
      ],
    })
  );
  const bindMs = performance.now() - t0;
  assert.ok(
    bindMs < 250,
    `sparse binding.requirements took ${bindMs.toFixed(1)}ms (expected < 250ms)`
  );
  assert.ok(
    bindRes.diagnostics.some(
      (d) => d.code === 'CEG_SOURCE_INVALID' && d.path === 'bindings[0]'
    )
  );

  // Sparse source.requirements with index 0 + high index.
  const sparseSourceReqs = [];
  sparseSourceReqs[0] = 'r1';
  sparseSourceReqs[12_000_000] = 'r2';

  const t1 = performance.now();
  const reqRes = reviewCegSource(
    baseSource({ requirements: sparseSourceReqs })
  );
  const reqMs = performance.now() - t1;
  assert.ok(
    reqMs < 250,
    `sparse source.requirements took ${reqMs.toFixed(1)}ms (expected < 250ms)`
  );
  assert.ok(
    reqRes.diagnostics.some(
      (d) => d.code === 'CEG_SOURCE_INVALID' && d.path === 'requirements'
    )
  );

  // Sparse catalog.objects with index 0 + high index.
  const sparseCatalogObjects = [];
  sparseCatalogObjects[0] = {
    id: 'obj-1',
    kind: 'chunk',
    source: 'doc.md',
    meta: {},
    text: 'hello',
  };
  sparseCatalogObjects[12_000_000] = {
    id: 'obj-2',
    kind: 'chunk',
    source: 'doc.md',
    meta: {},
    text: 'world',
  };
  const t2 = performance.now();
  const catRes = reviewCegSource(baseSource(), {
    objects: sparseCatalogObjects,
    stateRoot: 's',
    objectRoot: 'o',
    commitDigest: 'c',
    knowledgeRoot: 'k',
  });
  const catMs = performance.now() - t2;
  assert.ok(
    catMs < 250,
    `sparse catalog.objects took ${catMs.toFixed(1)}ms (expected < 250ms)`
  );
  assert.ok(
    catRes.diagnostics.some(
      (d) => d.code === 'CEG_IMAGE_REJECTED' && d.path === 'catalog'
    )
  );

  // Sparse renderCegReview concepts with index 15_000_000 must finish in O(populated) time.
  const sparseRenderConcepts = [];
  sparseRenderConcepts[15_000_000] = {
    name: 'alpha',
    label: 'Alpha',
    nodeId: 'n1',
  };
  const t3 = performance.now();
  const rendered = renderCegReview({
    concepts: sparseRenderConcepts,
    relations: [],
    bindings: [],
    diagnostics: [],
  });
  const renderMs = performance.now() - t3;
  assert.ok(
    renderMs < 250,
    `sparse renderCegReview took ${renderMs.toFixed(1)}ms (expected < 250ms)`
  );
  assert.match(rendered, /Alpha/);
});

test('reviewCegSource and renderCegReview catch 0 -> -0 Proxy length mutations and exotic prototype-stripped built-ins', () => {
  function makeNegZeroMutatingArray() {
    let reads = 0;
    return new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') {
          reads += 1;
          return reads === 1 ? 0 : -0;
        }
        return Reflect.get(target, prop, receiver);
      },
    });
  }

  const relNegZero = reviewCegSource(
    baseSource({ relations: makeNegZeroMutatingArray() })
  );
  assert.ok(
    relNegZero.diagnostics.some((d) => d.code === 'CEG_SOURCE_INVALID')
  );

  const bindNegZero = reviewCegSource(
    baseSource({ bindings: makeNegZeroMutatingArray() })
  );
  assert.ok(
    bindNegZero.diagnostics.some((d) => d.code === 'CEG_SOURCE_INVALID')
  );

  const bindReqsNegZero = reviewCegSource(
    baseSource({
      bindings: [
        {
          concept: 'alpha',
          evidence: 'e1',
          requirements: makeNegZeroMutatingArray(),
        },
      ],
    })
  );
  assert.ok(
    bindReqsNegZero.diagnostics.some(
      (d) => d.code === 'CEG_SOURCE_INVALID' && d.path === 'bindings[0]'
    )
  );

  const srcReqsNegZero = reviewCegSource(
    baseSource({ requirements: makeNegZeroMutatingArray() })
  );
  assert.ok(
    srcReqsNegZero.diagnostics.some(
      (d) => d.code === 'CEG_SOURCE_INVALID' && d.path === 'requirements'
    )
  );

  const renderNegZero = renderCegReview({
    concepts: makeNegZeroMutatingArray(),
    relations: [],
    bindings: [],
    diagnostics: [],
  });
  assert.equal(renderNegZero, 'CEG SOURCE REVIEW\ninvalid review');

  // Prototype-stripped exotic built-ins (including non-cloneable Error, WeakRef,
  // FinalizationRegistry, handled rejected Promise, URL, URLSearchParams,
  // AbortController, AbortSignal, Blob, MapIterator, SetIterator, vm.WeakRef).
  const rejected = Promise.reject(new Error('rejected-fixture'));
  rejected.catch(NOOP);
  const exotics = [
    stripProto(new Error('e', { cause: () => {} }), {
      [Symbol.toStringTag]: 'Object',
    }),
    stripProto(new DOMException('dom')),
    Object.setPrototypeOf(new DOMException('dom-obj'), Object.prototype),
    stripProto(new WeakRef({})),
    stripProto(new FinalizationRegistry(NOOP)),
    stripProto(rejected),
    stripProto(new URL('https://example.com')),
    stripProto(new URLSearchParams('a=1')),
    stripProto(new AbortController()),
    stripProto(new AbortController().signal),
    stripProto(new Blob(['x'])),
    stripProto(new Map().entries()),
    stripProto(new Set().values()),
    stripProto(vm.runInNewContext('new WeakRef({})')),
  ];

  for (const exotic of exotics) {
    Object.assign(exotic, {
      format: 'ceg-source-1',
      concepts: { alpha: { label: 'Alpha' } },
      evidence: {},
      relations: [],
      bindings: [],
    });
    const res = reviewCegSource(exotic);
    assert.equal(
      res.diagnostics[0]?.code,
      'CEG_SOURCE_INVALID',
      'expected exotic prototype-stripped source to be rejected'
    );
  }

  // Plain object carrying DOMException-like field names must not false-positive.
  const plainLikeDom = reviewCegSource(
    baseSource({
      concepts: {
        alpha: { label: 'Alpha', name: 'x', message: 'y', code: 1 },
      },
    })
  );
  assert.equal(
    plainLikeDom.diagnostics.some((d) => d.code === 'CEG_SOURCE_INVALID'),
    false
  );
});
