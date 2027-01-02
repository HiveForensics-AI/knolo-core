import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { makeContextPatch } from '../dist/index.js';

function makeExoticsWithFields(fields = {}) {
  const rejected = Promise.reject(new Error('probe'));
  rejected.catch(() => {});
  const xrRejected = vm.runInNewContext(
    'const p = Promise.reject(new Error("xr")); p.catch(() => {}); Object.setPrototypeOf(p, null); p'
  );
  const factories = [
    () => new Error('e'),
    () => new TypeError('t'),
    () => new DOMException('d'),
    () => new Date(),
    () => /abc/,
    () => new Map(),
    () => new Set(),
    () => new WeakMap(),
    () => new WeakSet(),
    () => new WeakRef({}),
    () => new FinalizationRegistry(() => {}),
    () => new ArrayBuffer(8),
    () => new Uint8Array(4),
    () => new DataView(new ArrayBuffer(8)),
    () => new Boolean(true),
    () => new Number(1),
    () => new String('s'),
    () => new URL('https://example.com'),
    () => new URLSearchParams('a=1'),
    () => new AbortController(),
    () => new AbortController().signal,
    () => new Blob(['x']),
    () => new Headers(),
    () => new FormData(),
    () => new Request('https://example.com'),
    () => new Response('ok'),
    () => new EventTarget(),
    () => new TextEncoder(),
    () => new TextDecoder(),
    () => new Event('x'),
    () => new ReadableStream(),
    () => new WritableStream(),
    () => new TransformStream(),
    () => [][Symbol.iterator](),
    () => ''[Symbol.iterator](),
    () => 'a'.matchAll(/a/g),
    () => (function* () {})(),
    () => new Intl.Collator('en-US'),
    () => new Intl.DateTimeFormat('en-US'),
    () => new Intl.DisplayNames(['en'], { type: 'region' }),
    () => new Intl.ListFormat('en-US'),
    () => new Intl.Locale('en-US'),
    () => new Intl.NumberFormat('en-US'),
    () => new Intl.PluralRules('en-US'),
    () => new Intl.RelativeTimeFormat('en-US'),
    () => new Intl.Segmenter('en-US'),
    () => {
      const mc = new MessageChannel();
      mc.port1.close();
      mc.port2.close();
      return mc.port1;
    },
  ];
  const out = [
    Object.assign(Object.setPrototypeOf(rejected, null), fields),
    Object.assign(xrRejected, fields),
  ];
  for (const make of factories) {
    out.push(Object.assign(Object.setPrototypeOf(make(), null), fields));
    out.push(
      Object.assign(Object.setPrototypeOf(make(), Object.prototype), fields)
    );
  }
  const revoked = Proxy.revocable({ ...fields }, {});
  revoked.revoke();
  out.push(revoked.proxy);
  return out;
}

test('makeContextPatch rejects all prototype-stripped exotic built-ins as opts or hits without unhandled rejections', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    for (const badOpt of makeExoticsWithFields({ budget: 'mini' })) {
      assert.throws(() => makeContextPatch([], badOpt), TypeError);
    }
    for (const badHit of makeExoticsWithFields({ text: 'spoofed hit text' })) {
      assert.throws(() => makeContextPatch([badHit]), TypeError);
    }
    const revokedHits = Proxy.revocable([], {});
    revokedHits.revoke();
    assert.throws(() => makeContextPatch(revokedHits.proxy), TypeError);

    await new Promise((r) => setTimeout(r, 15));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('makeContextPatch rejects 0 -> -0 mutating hits.length and sparse 10M hits in O(1)', () => {
  let lenReads = 0;
  const mutLen = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenReads += 1;
        return lenReads === 1 ? 0 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(() => makeContextPatch(mutLen), TypeError);

  const sparse = new Array(10_000_000);
  assert.throws(() => makeContextPatch(sparse), TypeError);

  const valid = makeContextPatch([{ text: 'Hello world. More text here.' }]);
  assert.equal(valid.snippets.length, 1);
});
