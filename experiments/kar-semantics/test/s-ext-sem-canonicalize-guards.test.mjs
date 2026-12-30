import assert from 'node:assert/strict';
import test from 'node:test';
import { semanticArtifactRoot, sha256Text } from '../src/canonicalize.mjs';

function makeExoticSamples() {
  const rejected = Promise.reject(new Error('expected-rejection'));
  rejected.catch(() => {});
  const raw = [
    ['Error', new Error('e')],
    ['Date', new Date(0)],
    ['RegExp', /abc/g],
    ['Map', new Map()],
    ['Set', new Set()],
    ['WeakMap', new WeakMap()],
    ['WeakSet', new WeakSet()],
    ['WeakRef', new WeakRef({})],
    ['FinalizationRegistry', new FinalizationRegistry(() => {})],
    ['ArrayBuffer', new ArrayBuffer(4)],
    ['SharedArrayBuffer', new SharedArrayBuffer(4)],
    ['DataView', new DataView(new ArrayBuffer(4))],
    ['Uint8Array', new Uint8Array(4)],
    ['Promise.resolve', Promise.resolve(1)],
    ['Promise.reject', rejected],
    ['BoxedBoolean', new Boolean(false)],
    ['BoxedNumber', new Number(1)],
    ['BoxedString', new String('s')],
    ['BoxedBigInt', Object(1n)],
    ['BoxedSymbol', Object(Symbol('s'))],
    [
      'Arguments',
      (function () {
        return arguments;
      })(),
    ],
    ['ArrayIterator', [][Symbol.iterator]()],
    ['StringIterator', ''[Symbol.iterator]()],
    ['RegExpStringIterator', 'a'.matchAll(/a/g)],
    ['MapIterator', new Map()[Symbol.iterator]()],
    ['SetIterator', new Set()[Symbol.iterator]()],
    ['Generator', (function* () {})()],
    ['AsyncGenerator', (async function* () {})()],
    ['URL', new URL('https://example.invalid')],
    ['URLSearchParams', new URLSearchParams('a=1')],
    ['DOMException', new DOMException('x')],
    ['AbortController', new AbortController()],
    ['AbortSignal', new AbortController().signal],
    ['Event', new Event('x')],
    ['EventTarget', new EventTarget()],
    ['Headers', new Headers([['a', '1']])],
    ['FormData', new FormData()],
    ['Request', new Request('https://example.invalid')],
    ['Response', new Response('ok')],
    ['ReadableStream', new ReadableStream()],
    ['WritableStream', new WritableStream()],
    ['TransformStream', new TransformStream()],
    ['Blob', new Blob(['x'])],
    ['TextEncoder', new TextEncoder()],
    ['TextDecoder', new TextDecoder()],
    ['Intl.DateTimeFormat', new Intl.DateTimeFormat('en')],
    ['Intl.NumberFormat', new Intl.NumberFormat('en')],
    ['Intl.Collator', new Intl.Collator('en')],
    ['Intl.PluralRules', new Intl.PluralRules('en')],
    ['Intl.RelativeTimeFormat', new Intl.RelativeTimeFormat('en')],
    ['Intl.ListFormat', new Intl.ListFormat('en')],
    ['Intl.Segmenter', new Intl.Segmenter('en')],
    ['Intl.DisplayNames', new Intl.DisplayNames('en', { type: 'language' })],
    ['Intl.Locale', new Intl.Locale('en')],
  ];
  const samples = [];
  for (const [label, inst] of raw) {
    samples.push([label, inst]);
  }
  const strippedObj = (make) => Object.setPrototypeOf(make(), Object.prototype);
  const strippedNull = (make) => Object.setPrototypeOf(make(), null);
  const stripMakers = [
    ['Error', () => new Error('e')],
    ['Date', () => new Date(0)],
    ['RegExp', () => /abc/],
    ['Map', () => new Map()],
    ['Set', () => new Set()],
    ['WeakMap', () => new WeakMap()],
    ['WeakSet', () => new WeakSet()],
    ['WeakRef', () => new WeakRef({})],
    ['FinalizationRegistry', () => new FinalizationRegistry(() => {})],
    ['ArrayBuffer', () => new ArrayBuffer(4)],
    ['DataView', () => new DataView(new ArrayBuffer(4))],
    ['Uint8Array', () => new Uint8Array(4)],
    ['Promise.resolve', () => Promise.resolve(1)],
    [
      'Promise.reject',
      () => {
        const p = Promise.reject(new Error('r'));
        p.catch(() => {});
        return p;
      },
    ],
    [
      'Arguments',
      () =>
        (function () {
          return arguments;
        })(),
    ],
    ['ArrayIterator', () => [][Symbol.iterator]()],
    ['StringIterator', () => ''[Symbol.iterator]()],
    ['RegExpStringIterator', () => 'a'.matchAll(/a/g)],
    ['MapIterator', () => new Map()[Symbol.iterator]()],
    ['SetIterator', () => new Set()[Symbol.iterator]()],
    ['Generator', () => (function* () {})()],
    ['AsyncGenerator', () => (async function* () {})()],
    ['URL', () => new URL('https://example.invalid')],
    ['URLSearchParams', () => new URLSearchParams('a=1')],
    ['DOMException', () => new DOMException('x')],
    ['AbortController', () => new AbortController()],
    ['AbortSignal', () => new AbortController().signal],
    ['Event', () => new Event('x')],
    ['EventTarget', () => new EventTarget()],
    ['Headers', () => new Headers([['a', '1']])],
    ['FormData', () => new FormData()],
    ['Request', () => new Request('https://example.invalid')],
    ['Response', () => new Response('ok')],
    ['ReadableStream', () => new ReadableStream()],
    ['WritableStream', () => new WritableStream()],
    ['TransformStream', () => new TransformStream()],
    ['Blob', () => new Blob(['x'])],
    ['TextEncoder', () => new TextEncoder()],
    ['TextDecoder', () => new TextDecoder()],
    ['Intl.DateTimeFormat', () => new Intl.DateTimeFormat('en')],
    ['Intl.NumberFormat', () => new Intl.NumberFormat('en')],
    ['Intl.Collator', () => new Intl.Collator('en')],
    ['Intl.PluralRules', () => new Intl.PluralRules('en')],
    ['Intl.RelativeTimeFormat', () => new Intl.RelativeTimeFormat('en')],
    ['Intl.ListFormat', () => new Intl.ListFormat('en')],
    ['Intl.Segmenter', () => new Intl.Segmenter('en')],
    [
      'Intl.DisplayNames',
      () => new Intl.DisplayNames('en', { type: 'language' }),
    ],
    ['Intl.Locale', () => new Intl.Locale('en')],
  ];
  for (const [label, make] of stripMakers) {
    samples.push([`stripObj:${label}`, strippedObj(make)]);
    samples.push([`stripNull:${label}`, strippedNull(make)]);
  }
  const tagSpoofedErr = Object.defineProperty(
    Object.setPrototypeOf(new Error('y'), null),
    Symbol.toStringTag,
    { value: 'Object', configurable: true }
  );
  samples.push(['tagSpoofedErr', tagSpoofedErr]);
  return samples;
}

test('kar-semantics canonicalize rejects cycles, depth overflow, sparse arrays, non-finite numbers, and exotic objects', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const cyc = {};
    cyc.self = cyc;
    assert.throws(() => semanticArtifactRoot(cyc), /circular/);

    let deep = {};
    for (let i = 0; i < 140; i += 1) deep = { next: deep };
    assert.throws(() => semanticArtifactRoot(deep), /depth exceeded/);

    const sparseProto = Object.create(Array.prototype);
    sparseProto[1] = 2;
    const sparse = Object.setPrototypeOf([1, , 3], sparseProto);
    assert.throws(() => semanticArtifactRoot(sparse), /sparse/);

    const hugeSparse = [];
    hugeSparse[10_000_000] = 1;
    const t0 = Date.now();
    assert.throws(() => semanticArtifactRoot(hugeSparse), /sparse/);
    assert.ok(Date.now() - t0 < 500, 'huge sparse array must fail in O(1)');

    const mutating = [1];
    Object.defineProperty(mutating, 0, {
      enumerable: true,
      get() {
        mutating.push(2);
        return 1;
      },
    });
    assert.throws(() => semanticArtifactRoot(mutating), /mutation/);

    assert.throws(() => semanticArtifactRoot({ v: Number.NaN }), /non-finite/);
    assert.throws(
      () => semanticArtifactRoot({ v: Number.POSITIVE_INFINITY }),
      /non-finite/
    );
    assert.throws(() => semanticArtifactRoot({ v: 1n }), /unsupported type/);

    const revoked = Proxy.revocable({ a: 1 }, {});
    revoked.revoke();
    assert.throws(() => semanticArtifactRoot(revoked.proxy), TypeError);

    let protoCalls = 0;
    const statefulProxy = new Proxy(
      { a: 1 },
      {
        getPrototypeOf() {
          protoCalls += 1;
          return protoCalls <= 1 ? Object.prototype : Date.prototype;
        },
      }
    );
    assert.equal(semanticArtifactRoot(statefulProxy).canonical, '{"a":1}');
    assert.throws(() => semanticArtifactRoot(statefulProxy), /exotic/);

    const taggedLater = { a: 1 };
    assert.equal(semanticArtifactRoot(taggedLater).canonical, '{"a":1}');
    Object.defineProperty(taggedLater, Symbol.toStringTag, {
      value: 'Spoofed',
      configurable: true,
    });
    assert.throws(() => semanticArtifactRoot(taggedLater), /exotic/);

    for (const [label, exotic] of makeExoticSamples()) {
      assert.throws(
        () => semanticArtifactRoot(exotic),
        /exotic/,
        `expected exotic rejection for ${label}`
      );
    }

    const origLimitDesc = Object.getOwnPropertyDescriptor(
      Error,
      'stackTraceLimit'
    );
    Object.defineProperty(Error, 'stackTraceLimit', {
      value: 10,
      writable: false,
      configurable: true,
    });
    try {
      assert.equal(semanticArtifactRoot({ a: 1 }).canonical, '{"a":1}');
      assert.throws(
        () =>
          semanticArtifactRoot(
            Object.setPrototypeOf(new URL('https://example.invalid'), null)
          ),
        /exotic/
      );
    } finally {
      if (origLimitDesc) {
        Object.defineProperty(Error, 'stackTraceLimit', origLimitDesc);
      }
    }

    const nullProto = Object.assign(Object.create(null), { b: -0, a: 1 });
    assert.equal(semanticArtifactRoot(nullProto).canonical, '{"a":1,"b":0}');
    assert.equal(
      semanticArtifactRoot({ b: -0, a: 1 }).canonical,
      '{"a":1,"b":0}'
    );
    assert.throws(() => sha256Text(null), TypeError);
    assert.match(sha256Text('ok'), /^sha256-[0-9a-f]{64}$/);

    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
