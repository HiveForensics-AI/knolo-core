import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { prepareGraph, prepareImage } from '../dist/graph.js';

const ROOT = `sha256-${'a'.repeat(64)}`;

function baseGraph(bindingOverrides = {}) {
  return {
    version: 1,
    knowledgeRoot: ROOT,
    provenance: { producer: 'test' },
    nodes: [{ id: 'n1' }],
    relations: [],
    bindings: [
      {
        id: 'b1',
        nodeId: 'n1',
        evidenceId: 'e1',
        requirements: [],
        ...bindingOverrides,
      },
    ],
  };
}

test('prepareGraph rejects impossible calendar dates, inverted validity windows, unsafe authority, and -0', () => {
  assert.notEqual(
    prepareGraph(
      baseGraph({ validFrom: '2024-02-29', validUntil: '2025-03-01' })
    ),
    null
  );

  for (const badDate of [
    '2026-02-30',
    '2025-02-29',
    '2026-13-01',
    '2026-00-10',
    '2026-04-31',
  ]) {
    assert.equal(
      prepareGraph(baseGraph({ validFrom: badDate })),
      null,
      badDate
    );
    assert.equal(
      prepareGraph(baseGraph({ validUntil: badDate })),
      null,
      badDate
    );
  }
  assert.equal(
    prepareGraph(
      baseGraph({ validFrom: '2026-06-01', validUntil: '2026-06-01' })
    ),
    null
  );
  assert.equal(
    prepareGraph(
      baseGraph({ validFrom: '2026-07-01', validUntil: '2026-06-01' })
    ),
    null
  );

  assert.equal(prepareGraph(baseGraph({ authority: 1e20 })), null);
  assert.equal(prepareGraph(baseGraph({ authority: -0 })), null);
});

test('prepareImage and prepareGraph reject exotic built-ins, sparse 10M arrays, throwing getters, and revoked Proxies', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const imageFields = { version: 1, evidence: [] };
    const graphFields = baseGraph();
    assert.notEqual(
      prepareImage(Object.assign(Object.create(null), imageFields)),
      null
    );
    assert.notEqual(
      prepareGraph(Object.assign(Object.create(null), graphFields)),
      null
    );

    const makeStrippedExotics = (fields) => {
      const rejected = Promise.reject(new Error('probe'));
      rejected.catch(() => {});
      const xrRejected = vm.runInNewContext(
        'const p = Promise.reject(new Error("xr")); p.catch(() => {}); Object.setPrototypeOf(p, null); p'
      );
      return [
        Object.assign(Object.setPrototypeOf(new Error('x'), null), fields),
        Object.assign(new Date(), fields),
        Object.assign(Object.setPrototypeOf(new Date(), null), fields),
        Object.assign(Object.setPrototypeOf(new Map(), null), fields),
        Object.assign(Object.setPrototypeOf(new Set(), null), fields),
        Object.assign(Object.setPrototypeOf(new WeakRef({}), null), fields),
        Object.assign(
          Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
          fields
        ),
        Object.assign(Object.setPrototypeOf(Promise.resolve(), null), fields),
        Object.assign(Object.setPrototypeOf(rejected, null), fields),
        Object.assign(
          vm.runInNewContext('Object.setPrototypeOf(new Error("xr"), null)'),
          fields
        ),
        Object.assign(
          vm.runInNewContext('Object.setPrototypeOf(new WeakRef({}), null)'),
          fields
        ),
        Object.assign(
          vm.runInNewContext(
            'Object.setPrototypeOf(new FinalizationRegistry(() => {}), null)'
          ),
          fields
        ),
        Object.assign(xrRejected, fields),
        Object.assign(
          Object.setPrototypeOf(new DOMException('d'), null),
          fields
        ),
        Object.assign(
          Object.setPrototypeOf(new URL('https://example.test'), null),
          fields
        ),
        Object.assign(
          Object.setPrototypeOf(
            new URL('https://example.test'),
            Object.prototype
          ),
          fields
        ),
        Object.assign(
          Object.setPrototypeOf(new URLSearchParams('a=1'), null),
          fields
        ),
        Object.assign(
          Object.setPrototypeOf(new URLSearchParams('a=1'), Object.prototype),
          fields
        ),
        Object.create(fields),
      ];
    };
    for (const exotic of makeStrippedExotics(imageFields)) {
      assert.equal(prepareImage(exotic), null);
    }
    for (const exotic of makeStrippedExotics(graphFields)) {
      assert.equal(prepareGraph(exotic), null);
    }

    const sparseProto = Object.create(Array.prototype);
    sparseProto[0] = { id: 'e1', text: 'x' };
    const sparseEv = Object.setPrototypeOf([,], sparseProto);
    assert.equal(prepareImage({ version: 1, evidence: sparseEv }), null);

    const sparseNodesProto = Object.create(Array.prototype);
    sparseNodesProto[0] = { id: 'n1' };
    const sparseNodes = Object.setPrototypeOf([,], sparseNodesProto);
    assert.equal(prepareGraph({ ...baseGraph(), nodes: sparseNodes }), null);

    const sparse10m = new Array(10_000_000);
    const sparseTail = [];
    sparseTail[10_000_000] = { id: 'n1' };
    const negZeroLen = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') return -0;
        return Reflect.get(target, prop, receiver);
      },
    });
    const t0 = Date.now();
    assert.equal(prepareImage({ version: 1, evidence: sparse10m }), null);
    assert.equal(prepareImage({ version: 1, evidence: sparseTail }), null);
    assert.equal(prepareImage({ version: 1, evidence: negZeroLen }), null);
    assert.equal(prepareGraph({ ...baseGraph(), nodes: sparse10m }), null);
    assert.equal(prepareGraph({ ...baseGraph(), relations: sparseTail }), null);
    assert.equal(prepareGraph({ ...baseGraph(), bindings: sparse10m }), null);
    assert.equal(prepareGraph(baseGraph({ requirements: sparse10m })), null);
    assert.ok(Date.now() - t0 < 500, 'sparse 10M rejection must be O(1)');

    const revoked = Proxy.revocable({}, {});
    revoked.revoke();
    assert.equal(prepareImage(revoked.proxy), null);
    assert.equal(prepareImage({ version: 1, evidence: revoked.proxy }), null);
    assert.equal(prepareGraph(revoked.proxy), null);
    assert.equal(prepareGraph({ ...baseGraph(), nodes: revoked.proxy }), null);

    const throwingImage = { version: 1 };
    Object.defineProperty(throwingImage, 'evidence', {
      enumerable: true,
      get() {
        throw new Error('boom');
      },
    });
    assert.equal(prepareImage(throwingImage), null);

    const throwingGraph = baseGraph();
    Object.defineProperty(throwingGraph.bindings[0], 'authority', {
      enumerable: true,
      get() {
        throw new Error('boom');
      },
    });
    assert.equal(prepareGraph(throwingGraph), null);

    const withSym = { version: 1, evidence: [], [Symbol('extra')]: 1 };
    assert.equal(prepareImage(withSym), null);

    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
