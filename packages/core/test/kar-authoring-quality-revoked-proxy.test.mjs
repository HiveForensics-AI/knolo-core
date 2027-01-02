import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  compileCegSource,
  createCegSource,
  inspectCegQuality,
  inspectKarReadiness,
} from '../dist/experimental/kar/authoring/index.js';

function makeValidSidecar() {
  const image = createKnowledgeImageV5({
    actor: 'quality-revoked-proxy-test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Contract fact.'),
        meta: { source: 'doc.md', namespace: 'legal' },
      },
    ],
  });
  const built = createCegSource()
    .concept('a', { label: 'Alpha' })
    .concept('b', { label: 'Beta' })
    .evidence('e1', { source: 'doc.md', namespace: 'legal' })
    .relation('a', 'supports', 'b')
    .bind('b', { evidence: 'e1', requirements: ['req-1'] })
    .requirement('req-1')
    .build();
  const compiled = compileCegSource({
    source: built.source,
    image: image.bytes,
  });
  assert.equal(compiled.ok, true);
  return compiled.sidecar;
}

function makeRevokedArray() {
  const { proxy, revoke } = Proxy.revocable([], {});
  revoke();
  return proxy;
}

test('inspectCegQuality and inspectKarReadiness guard revoked proxies across all entry points', () => {
  const sidecar = makeValidSidecar();
  const revoked = makeRevokedArray();

  const qRes = inspectCegQuality({ nodes: revoked });
  assert.equal(qRes.ok, false);
  assert.equal(qRes.diagnostics[0].code, 'CEG_SOURCE_INVALID');

  const rTop = inspectKarReadiness(sidecar, revoked);
  assert.equal(rTop.ok, false);
  assert.equal(rTop.diagnostics[0].code, 'CEG_PLAN_INVALID');

  const rNested = inspectKarReadiness(sidecar, [{ a: revoked }]);
  assert.equal(rNested.ok, true);
  assert.equal(
    rNested.readiness.diagnostics.some(
      (d) => d.code === 'CEG_PLAN_INVALID' && d.path === 'plans[0]'
    ),
    true
  );
});

test('inspectCegQuality and inspectKarReadiness bound array lengths, reject -0 and 0 -> -0 length mutations in O(1), and single-read own fields', () => {
  const sidecar = makeValidSidecar();
  const t0 = Date.now();
  assert.equal(inspectCegQuality({ nodes: new Array(10_000_000) }).ok, false);
  assert.equal(inspectKarReadiness(sidecar, new Array(10_000_000)).ok, false);
  const nestedGiant = inspectKarReadiness(sidecar, [
    { nested: new Array(10_000_000) },
  ]);
  assert.equal(nestedGiant.ok, true);
  assert.equal(
    nestedGiant.readiness.diagnostics.some(
      (d) => d.code === 'CEG_PLAN_INVALID' && d.path === 'plans[0]'
    ),
    true
  );
  assert.ok(Date.now() - t0 < 500, 'giant sparse arrays must reject in O(1)');

  const makeZeroToNegZero = () => {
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
  };
  assert.equal(inspectKarReadiness(sidecar, makeZeroToNegZero()).ok, false);
  assert.equal(
    inspectCegQuality({ ...sidecar.graph, nodes: makeZeroToNegZero() }).ok,
    false
  );

  // Single-read getter on wrapper.graph & wrapper.knowledgeRoot + prototype setter-trap tolerance
  let graphReads = 0;
  let rootReads = 0;
  const wrapper = {};
  Object.defineProperty(wrapper, 'graph', {
    enumerable: true,
    configurable: true,
    get() {
      graphReads += 1;
      return sidecar.graph;
    },
  });
  Object.defineProperty(wrapper, 'knowledgeRoot', {
    enumerable: true,
    configurable: true,
    get() {
      rootReads += 1;
      return sidecar.knowledgeRoot;
    },
  });
  const res = inspectCegQuality(wrapper);
  assert.equal(res.ok, true);
  assert.equal(graphReads, 1);
  assert.equal(rootReads, 1);

  const localProto = {};
  Object.defineProperty(localProto, 'supports', {
    set() {
      throw new Error('local prototype setter trap');
    },
    configurable: true,
  });
  const inheritedWrapper = Object.assign(Object.create(localProto), {
    graph: sidecar.graph,
    knowledgeRoot: sidecar.knowledgeRoot,
  });
  assert.equal(inspectCegQuality(inheritedWrapper).ok, false);

  const ownSupportsWrapper = {
    graph: sidecar.graph,
    knowledgeRoot: sidecar.knowledgeRoot,
    supports: 'own-value',
  };
  assert.equal(inspectCegQuality(ownSupportsWrapper).ok, true);
});

test('inspectCegQuality and inspectKarReadiness reject stripped exotic built-ins without unhandled rejections or mutating Error.stackTraceLimit', async () => {
  const sidecar = makeValidSidecar();
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  const origDesc = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
  Object.defineProperty(Error, 'stackTraceLimit', {
    value: 10,
    writable: false,
    configurable: true,
  });
  try {
    const makeExoticFactories = () => [
      () => new Error('e'),
      () => {
        const err = new Error('spoof');
        Object.defineProperty(err, Symbol.toStringTag, {
          value: 'Object',
          configurable: true,
        });
        return err;
      },
      () => {
        const p = Promise.reject(new Error('handled'));
        p.catch(() => {});
        return p;
      },
      () => new WeakRef({}),
      () => new FinalizationRegistry(() => {}),
      () => new Map().entries(),
      () => new Set().values(),
      () => [][Symbol.iterator](),
      () => ''[Symbol.iterator](),
      () => ''.matchAll(/a/g),
      () => (function* () {})(),
      ...(typeof process.getBuiltinModule === 'function'
        ? [() => (async function* () {})()]
        : []),
      () => new URL('https://example.com'),
      () => new URLSearchParams('a=1'),
      () => new DOMException('x'),
      () => new AbortController(),
      () => new AbortController().signal,
      () => new EventTarget(),
      () => new Event('x'),
      () => new Headers(),
      () => new FormData(),
      () => new Response('ok'),
      () => new Request('https://example.com'),
      () => new ReadableStream(),
      () => new Intl.DateTimeFormat(),
      () => new Intl.Segmenter(),
      () => new Intl.DisplayNames(['en'], { type: 'region' }),
    ];
    for (const proto of [Object.prototype, null]) {
      for (const make of makeExoticFactories()) {
        const exoticGraph = Object.assign(
          Object.setPrototypeOf(make(), proto),
          sidecar.graph
        );
        assert.equal(inspectCegQuality(exoticGraph).ok, false);
        const exoticProv = Object.assign(Object.setPrototypeOf(make(), proto), {
          producer: 'test',
        });
        assert.equal(
          inspectCegQuality({ ...sidecar.graph, provenance: exoticProv }).ok,
          false
        );
        const r = inspectKarReadiness(sidecar, [exoticProv]);
        assert.equal(r.ok, true);
        assert.equal(
          r.readiness.diagnostics.some(
            (d) => d.code === 'CEG_PLAN_INVALID' && d.path === 'plans[0]'
          ),
          true
        );
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(unhandled, 0);
    assert.equal(Error.stackTraceLimit, 10);
  } finally {
    process.off('unhandledRejection', onUnhandled);
    if (origDesc) Object.defineProperty(Error, 'stackTraceLimit', origDesc);
  }
});
