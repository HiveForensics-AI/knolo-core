import assert from 'node:assert/strict';
import test from 'node:test';
import { semanticArtifactRoot, sha256Text } from '../src/canonicalize.mjs';

test('semanticArtifactRoot rejects cycles, depth overflow, sparse arrays, mutating length, non-finite numbers, and exotic objects', () => {
  const cyc = {};
  cyc.self = cyc;
  assert.throws(() => semanticArtifactRoot(cyc), /circular/);

  let deep = {};
  for (let i = 0; i < 140; i += 1) deep = { a: deep };
  assert.throws(() => semanticArtifactRoot(deep), /depth exceeded/);

  const sparseProto = Object.create(Array.prototype);
  sparseProto[1] = 2;
  const sparse = Object.setPrototypeOf([1, , 3], sparseProto);
  assert.throws(() => semanticArtifactRoot(sparse), /sparse/);

  const hugeSparse = [];
  hugeSparse[10_000_000] = 1;
  const t0 = performance.now();
  assert.throws(() => semanticArtifactRoot(hugeSparse), /length|sparse/);
  assert.ok(performance.now() - t0 < 50);

  let lenCalls = 0;
  const mutLen = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenCalls += 1;
        return lenCalls === 1 ? 0 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(() => semanticArtifactRoot(mutLen), /mutation/);

  assert.throws(() => semanticArtifactRoot({ v: Number.NaN }), /non-finite/);
  assert.throws(
    () => semanticArtifactRoot({ v: Number.POSITIVE_INFINITY }),
    /non-finite/
  );
  assert.throws(() => semanticArtifactRoot({ v: 1n }), /unsupported type/);

  const rev = Proxy.revocable({}, {});
  rev.revoke();
  assert.throws(() => semanticArtifactRoot(rev.proxy), /exotic/);

  const rej = Promise.reject(new Error('handled'));
  rej.catch(() => {});
  const tagSpoofedErr = Object.defineProperty(
    Object.setPrototypeOf(new Error('y'), null),
    Symbol.toStringTag,
    { value: 'Object', configurable: true }
  );
  const exotics = [
    new Date(),
    new Map(),
    new Set(),
    new Error('x'),
    tagSpoofedErr,
    new WeakRef({}),
    new FinalizationRegistry(() => {}),
    new URL('https://example.com'),
    new URLSearchParams(),
    new EventTarget(),
    new Event('x'),
    new Headers(),
    new FormData(),
    new Response(),
    new Request('https://example.com'),
    new ReadableStream(),
    new WritableStream(),
    new TransformStream(),
    new Intl.DateTimeFormat(),
    new Intl.NumberFormat(),
    new Intl.Segmenter(),
    new Intl.DisplayNames(['en'], { type: 'language' }),
    new Map().entries(),
    new Set().values(),
    [][Symbol.iterator](),
    rej,
  ];
  for (const ex of exotics) {
    Object.setPrototypeOf(ex, Object.prototype);
    assert.throws(() => semanticArtifactRoot(ex), /exotic/);
    Object.setPrototypeOf(ex, null);
    assert.throws(() => semanticArtifactRoot(ex), /exotic/);
  }

  const ok = semanticArtifactRoot({ b: -0, a: [1, 2] });
  assert.equal(ok.canonical, '{"a":[1,2],"b":0}');
  assert.match(ok.root, /^sha256-[0-9a-f]{64}$/);
});

test('sha256Text requires string input', () => {
  assert.match(sha256Text('hello'), /^sha256-[0-9a-f]{64}$/);
  for (const bad of [null, undefined, 123, {}]) {
    assert.throws(() => sha256Text(bad), TypeError);
  }
});
