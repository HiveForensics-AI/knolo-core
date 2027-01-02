import assert from 'node:assert/strict';
import test from 'node:test';
import { lintCegSource } from '../dist/experimental/kar/authoring/index.js';
import { conceptNodeIds } from '../dist/experimental/kar/authoring/lint.js';

function baseSource(overrides = {}) {
  return {
    format: 'ceg-source-1',
    concepts: { a: { label: 'A' } },
    evidence: { e1: { objectId: 'obj-1' } },
    relations: [],
    bindings: [{ concept: 'a', evidence: 'e1', requirements: ['r1'] }],
    requirements: ['r1'],
    ...overrides,
  };
}

function makeRevokedArray() {
  const { proxy, revoke } = Proxy.revocable([], {});
  revoke();
  return proxy;
}

test('lintCegSource guards revoked proxies across all 6 array check sites without throwing', () => {
  const revoked = makeRevokedArray();

  const relDiags = lintCegSource(baseSource({ relations: revoked }));
  assert.equal(
    relDiags.some((d) => d.code === 'CEG_SOURCE_INVALID'),
    true
  );

  const bindDiags = lintCegSource(baseSource({ bindings: revoked }));
  assert.equal(
    bindDiags.some((d) => d.code === 'CEG_SOURCE_INVALID'),
    true
  );

  const reqDiags = lintCegSource(baseSource({ requirements: revoked }));
  assert.equal(
    reqDiags.some(
      (d) => d.code === 'CEG_SOURCE_INVALID' && d.path === 'requirements'
    ),
    true
  );

  const bindReqDiags = lintCegSource(
    baseSource({
      bindings: [{ concept: 'a', evidence: 'e1', requirements: revoked }],
    })
  );
  assert.equal(
    bindReqDiags.some(
      (d) => d.code === 'CEG_SOURCE_INVALID' && d.path === 'bindings[0]'
    ),
    true
  );

  const catDiags = lintCegSource(baseSource(), {
    catalog: { objects: revoked },
  });
  assert.equal(
    catDiags.some(
      (d) => d.code === 'CEG_SOURCE_INVALID' && d.path === 'catalog'
    ),
    true
  );

  const planDiags = lintCegSource(baseSource(), {
    plan: { version: 1, requirements: { F_S: revoked } },
  });
  assert.equal(
    planDiags.some((d) => d.code === 'CEG_PLAN_INVALID' && d.path === 'plan'),
    true
  );
});

test('lintCegSource rejects sparse giant arrays and 0 -> -0 mutating length proxies in O(1)', () => {
  const giant = new Array(10_000_000);
  const t0 = Date.now();
  assert.equal(
    lintCegSource(baseSource({ relations: giant })).some(
      (d) => d.code === 'CEG_SOURCE_INVALID'
    ),
    true
  );
  assert.equal(
    lintCegSource(baseSource({ bindings: giant })).some(
      (d) => d.code === 'CEG_SOURCE_INVALID'
    ),
    true
  );
  assert.equal(
    lintCegSource(baseSource({ requirements: giant })).some(
      (d) => d.code === 'CEG_SOURCE_INVALID' && d.path === 'requirements'
    ),
    true
  );
  assert.equal(
    lintCegSource(baseSource(), { catalog: { objects: giant } }).some(
      (d) => d.code === 'CEG_SOURCE_INVALID' && d.path === 'catalog'
    ),
    true
  );
  assert.equal(
    lintCegSource(baseSource(), { plan: { nested: giant } }).some(
      (d) => d.code === 'CEG_PLAN_INVALID'
    ),
    true
  );
  assert.ok(Date.now() - t0 < 500, 'giant sparse arrays must reject in O(1)');

  const makeZeroToNegZero = () => {
    let calls = 0;
    return new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') {
          calls += 1;
          return calls === 1 ? 0 : -0;
        }
        return Reflect.get(target, prop, receiver);
      },
    });
  };

  assert.equal(
    lintCegSource(baseSource({ relations: makeZeroToNegZero() })).some(
      (d) => d.code === 'CEG_SOURCE_INVALID' && d.path === 'relations'
    ),
    true
  );
  assert.equal(
    lintCegSource(baseSource({ bindings: makeZeroToNegZero() })).some(
      (d) => d.code === 'CEG_SOURCE_INVALID' && d.path === 'bindings'
    ),
    true
  );
  assert.equal(
    lintCegSource(baseSource({ requirements: makeZeroToNegZero() })).some(
      (d) => d.code === 'CEG_SOURCE_INVALID' && d.path === 'requirements'
    ),
    true
  );
  assert.equal(
    lintCegSource(baseSource(), {
      plan: { nested: makeZeroToNegZero() },
    }).some((d) => d.code === 'CEG_PLAN_INVALID'),
    true
  );
});

test('conceptNodeIds safely skips NUL and lone-surrogate concept keys, handles own get properties, and rejects non-plain prototype containers', () => {
  const ids = conceptNodeIds({
    get: () => 'own-get',
    concepts: {
      valid: { get: () => 'own-get' },
      'bad\0name': {},
      'bad\ud800surrogate': {},
      'bad\udffftrail': {},
    },
  });
  assert.deepEqual(Object.keys(ids), ['valid']);
  assert.equal(typeof ids.valid, 'string');
  assert.ok(ids.valid.length > 0);

  const localProto = { get: () => 'inherited', extra: {} };
  const inheritedConcepts = Object.assign(Object.create(localProto), {
    valid: {},
  });
  assert.deepEqual(conceptNodeIds({ concepts: inheritedConcepts }), {});
});

test('lintCegSource and conceptNodeIds reject stripped exotic built-ins with zero unhandled rejections and preserved Error.stackTraceLimit', async () => {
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
        const exoticSource = Object.assign(
          Object.setPrototypeOf(make(), proto),
          baseSource()
        );
        assert.equal(
          lintCegSource(exoticSource).some(
            (d) => d.code === 'CEG_SOURCE_INVALID'
          ),
          true
        );
        const exoticConcepts = Object.assign(
          Object.setPrototypeOf(make(), proto),
          { concepts: { a: {} } }
        );
        assert.deepEqual(conceptNodeIds(exoticConcepts), {});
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
