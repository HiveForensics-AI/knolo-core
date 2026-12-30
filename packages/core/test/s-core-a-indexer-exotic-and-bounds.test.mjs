import assert from 'node:assert/strict';
import test from 'node:test';
import { buildIndex } from '../dist/indexer.js';

function makeExoticSamples(fields) {
  const withFields = (inst, proto) => {
    if (proto !== undefined) Object.setPrototypeOf(inst, proto);
    return Object.assign(inst, fields);
  };
  const makers = [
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
  const samples = [];
  for (const [label, make] of makers) {
    samples.push([`stripObj:${label}`, withFields(make(), Object.prototype)]);
    samples.push([`stripNull:${label}`, withFields(make(), null)]);
  }
  const tagSpoofedErr = Object.defineProperty(
    withFields(new Error('y'), null),
    Symbol.toStringTag,
    { value: 'Object', configurable: true }
  );
  samples.push(['tagSpoofedErr', tagSpoofedErr]);
  return samples;
}

test('buildIndex rejects all stripped exotic built-ins, tag-spoofed Errors, arguments, revoked/stateful proxies, and non-writable Error.stackTraceLimit', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const fields = { id: 0, text: 'alpha beta' };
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
      for (const [label, exotic] of makeExoticSamples(fields)) {
        assert.throws(
          () => buildIndex([exotic]),
          TypeError,
          `expected exotic rejection for ${label}`
        );
      }
    } finally {
      if (origLimitDesc) {
        Object.defineProperty(Error, 'stackTraceLimit', origLimitDesc);
      }
    }

    const revokedBlock = Proxy.revocable({ ...fields }, {});
    revokedBlock.revoke();
    assert.throws(() => buildIndex([revokedBlock.proxy]), TypeError);
    assert.throws(() => buildIndex([Object.create(fields)]), TypeError);

    let flipProto = false;
    const statefulBlock = new Proxy(
      { ...fields },
      {
        getPrototypeOf() {
          return flipProto ? Date.prototype : Object.prototype;
        },
      }
    );
    assert.equal(buildIndex([statefulBlock]).lexicon.length, 2);
    flipProto = true;
    assert.throws(() => buildIndex([statefulBlock]), TypeError);

    const revokedArr = Proxy.revocable([fields], {});
    revokedArr.revoke();
    assert.throws(() => buildIndex(revokedArr.proxy), TypeError);

    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('buildIndex aborts on mid-indexing blocks length mutation (incl. 0 -> -0) and sparse local-prototype holes', () => {
  const mutBlocks = [
    { id: 0, text: 'first' },
    { id: 1, text: 'second' },
  ];
  Object.defineProperty(mutBlocks[0], 'text', {
    enumerable: true,
    get() {
      mutBlocks.length = 1;
      return 'first';
    },
  });
  assert.throws(() => buildIndex(mutBlocks), /length changed/i);

  let lenCalls = 0;
  const zeroToNegZero = new Proxy([], {
    getOwnPropertyDescriptor(target, prop) {
      if (prop === 'length') {
        lenCalls += 1;
        return {
          value: lenCalls === 1 ? 0 : -0,
          writable: true,
          enumerable: false,
          configurable: false,
        };
      }
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
  });
  assert.throws(() => buildIndex(zeroToNegZero), /length changed/i);

  const localProto = Object.create(Array.prototype);
  localProto[1] = { id: 1, text: 'leaked' };
  const sparse = Object.setPrototypeOf([{ id: 0, text: 'ok' }, ,], localProto);
  assert.throws(() => buildIndex(sparse), /dense/i);

  const idx = buildIndex([
    { id: 0, text: 'knolo core' },
    { id: 1, text: 'core index' },
  ]);
  assert.equal(idx.lexicon.length, 3);
  assert.ok(idx.postings.length > 0);
});
