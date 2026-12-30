import assert from 'node:assert/strict';
import test from 'node:test';
import { diffCegGraphs } from '../dist/experimental/kar/authoring/diff.js';

const ROOT_A = `sha256-${'a'.repeat(64)}`;

function makeGraph(overrides = {}) {
  return {
    version: 1,
    knowledgeRoot: ROOT_A,
    provenance: { producer: 'test' },
    nodes: [{ id: 'n1' }, { id: 'n2' }],
    relations: [{ id: 'r1', from: 'n1', relation: 'supports', to: 'n2' }],
    bindings: [
      {
        id: 'b1',
        nodeId: 'n1',
        evidenceId: 'e1',
        requirements: ['req-1'],
        authority: 10,
      },
    ],
    ...overrides,
  };
}

function makeRevokedArray() {
  const { proxy, revoke } = Proxy.revocable([], {});
  revoke();
  return proxy;
}

test('diffCegGraphs guards revoked proxies on beforeInput and afterInput without throwing', () => {
  const base = makeGraph();
  const revoked = makeRevokedArray();

  const resBefore = diffCegGraphs({ ...base, nodes: revoked }, base);
  assert.equal(resBefore.ok, false);
  assert.equal(resBefore.diagnostics[0].code, 'CEG_SOURCE_INVALID');

  const resAfter = diffCegGraphs(base, { ...base, bindings: revoked });
  assert.equal(resAfter.ok, false);
  assert.equal(resAfter.diagnostics[0].code, 'CEG_SOURCE_INVALID');

  const resSidecar = diffCegGraphs(
    { graph: { ...base, relations: revoked } },
    base
  );
  assert.equal(resSidecar.ok, false);
  assert.equal(resSidecar.diagnostics[0].code, 'CEG_SOURCE_INVALID');
});

test('diffCegGraphs bounds array lengths in O(1), rejects 0 -> -0 length mutations, single-reads own fields, and rejects non-plain prototype provenance traps', () => {
  const base = makeGraph();
  const t0 = Date.now();
  assert.equal(
    diffCegGraphs({ ...base, nodes: new Array(10_000_000) }, base).ok,
    false
  );
  assert.ok(Date.now() - t0 < 500, 'giant sparse array must reject in O(1)');

  let lenReads = 0;
  const mutNodes = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenReads += 1;
        return lenReads === 1 ? 0 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.equal(diffCegGraphs({ ...base, nodes: mutNodes }, base).ok, false);

  let graphReads = 0;
  let rootReads = 0;
  const sidecar = {};
  Object.defineProperty(sidecar, 'graph', {
    enumerable: true,
    configurable: true,
    get() {
      graphReads += 1;
      return base;
    },
  });
  Object.defineProperty(sidecar, 'knowledgeRoot', {
    enumerable: true,
    configurable: true,
    get() {
      rootReads += 1;
      return ROOT_A;
    },
  });

  const res = diffCegGraphs(sidecar, base);
  assert.equal(res.ok, true);
  assert.equal(graphReads, 1);
  assert.equal(rootReads, 1);

  const localProto = {};
  Object.defineProperty(localProto, 'provenance', {
    set() {
      throw new Error('local prototype setter trap');
    },
    configurable: true,
  });
  const inheritedSidecar = Object.assign(Object.create(localProto), {
    graph: base,
    knowledgeRoot: ROOT_A,
  });
  assert.equal(diffCegGraphs(inheritedSidecar, base).ok, false);
  assert.equal(
    diffCegGraphs({ ...base, provenance: { producer: 'local-test' } }, base).ok,
    true
  );
});

test('diffCegGraphs rejects stripped exotic built-ins without unhandled rejections or mutating Error.stackTraceLimit', async () => {
  const base = makeGraph();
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
          base
        );
        assert.equal(diffCegGraphs(exoticGraph, base).ok, false);
        const exoticProv = Object.assign(Object.setPrototypeOf(make(), proto), {
          producer: 'test',
        });
        assert.equal(
          diffCegGraphs({ ...base, provenance: exoticProv }, base).ok,
          false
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
