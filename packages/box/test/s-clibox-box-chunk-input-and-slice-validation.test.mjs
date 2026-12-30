import assert from 'node:assert/strict';
import test from 'node:test';
import { citationHeader, sliceText } from '../dist/chunk.js';

test('sliceText requires string text and boolean markdown flag', () => {
  assert.throws(() => sliceText(123, false), TypeError);
  assert.throws(() => sliceText('hello', 'yes'), TypeError);
  assert.deepEqual(sliceText('hello\nworld', false), [
    { startLine: 1, endLine: 2, text: 'hello\nworld' },
  ]);
});

test('citationHeader requires plain own input fields, snapshots getters once, and rejects stripped exotics without unhandledRejection', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const valid = { source: 'doc.md', locator: 'L1', body: 'text' };

    // Custom prototype with non-null grandProto is rejected as non-plain
    const customProto = Object.assign(
      Object.create({ agent: 'injected' }),
      valid
    );
    assert.throws(() => citationHeader(customProto), TypeError);

    // Custom prototype whose parent prototype is null is also rejected, while true null-prototype records remain accepted
    const nullGrandProto = Object.assign(Object.create(null), {
      agent: 'injected',
      when: '2026',
    });
    const inherited = Object.assign(Object.create(nullGrandProto), valid);
    assert.throws(() => citationHeader(inherited), TypeError);

    const nullProtoInput = Object.assign(Object.create(null), valid);
    assert.equal(
      citationHeader(nullProtoInput),
      'source: doc.md\nlocator: L1\n\ntext'
    );

    // Revoked Proxy and prototype-stripped built-ins (JS, iterators, WebIDL, Fetch, Streams, EventTarget, all Intl) fail closed
    const { proxy: revokedInput, revoke } = Proxy.revocable({ ...valid }, {});
    revoke();
    assert.throws(() => citationHeader(revokedInput), TypeError);

    const exotics = [
      new Error('x'),
      new Date(),
      /a/,
      new Map(),
      new Set(),
      new WeakMap(),
      new WeakSet(),
      new WeakRef({}),
      new FinalizationRegistry(() => {}),
      Promise.resolve(1),
      Promise.reject(new Error('unhandled-probe')),
      new Map().entries(),
      new Set().values(),
      [1][Symbol.iterator](),
      'a'[Symbol.iterator](),
      'a'.matchAll(/a/g),
      (function* () {
        yield 1;
      })(),
      new DOMException('x'),
      new URL('https://example.com'),
      new URLSearchParams('a=1'),
      new AbortController(),
      new AbortController().signal,
      new Blob(['x']),
      new TextEncoder(),
      new TextDecoder(),
      new Event('x'),
      new EventTarget(),
      new ReadableStream(),
      new WritableStream(),
      new TransformStream(),
      new Headers(),
      new FormData(),
      new Response(),
      new Request('https://example.com'),
      new Intl.DateTimeFormat(),
      new Intl.NumberFormat(),
      new Intl.Collator(),
      new Intl.PluralRules(),
      new Intl.RelativeTimeFormat(),
      new Intl.ListFormat(),
      new Intl.DisplayNames(['en'], { type: 'language' }),
      new Intl.Segmenter(),
      new Intl.Locale('en'),
    ];
    for (const inst of exotics) {
      Object.setPrototypeOf(inst, Object.prototype);
      Object.assign(inst, valid);
      assert.throws(() => citationHeader(inst), TypeError);
      Object.setPrototypeOf(inst, null);
      assert.throws(() => citationHeader(inst), TypeError);
    }

    // Mutating Proxy is never cached across calls (Proxy non-caching on Node 22 & Sim Node 20)
    let flip = false;
    const mutProxy = new Proxy(
      { ...valid },
      {
        getOwnPropertyDescriptor(target, prop) {
          if (flip && prop === Symbol.toStringTag) {
            return { value: 'Spoofed', configurable: true, enumerable: false };
          }
          return Reflect.getOwnPropertyDescriptor(target, prop);
        },
        has(target, prop) {
          if (flip && prop === Symbol.toStringTag) return true;
          return Reflect.has(target, prop);
        },
      }
    );
    assert.equal(
      citationHeader(mutProxy),
      'source: doc.md\nlocator: L1\n\ntext'
    );
    flip = true;
    assert.throws(() => citationHeader(mutProxy), TypeError);

    let whenReads = 0;
    const singleRead = {
      source: 'doc.md',
      locator: 'L1',
      get when() {
        whenReads += 1;
        return whenReads === 1 ? '2026-01-01' : 'tampered';
      },
      body: 'ok',
    };
    assert.equal(
      citationHeader(singleRead),
      'source: doc.md\nlocator: L1\nwhen: 2026-01-01\n\nok'
    );
    assert.equal(whenReads, 1);

    assert.throws(
      () => citationHeader({ source: 's', locator: 'l', body: 'b', agent: 42 }),
      TypeError
    );

    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
