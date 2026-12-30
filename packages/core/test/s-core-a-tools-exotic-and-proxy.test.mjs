import assert from 'node:assert/strict';
import test from 'node:test';
import { isToolCallV1, isToolResultV1 } from '../dist/tools.js';

function withFields(obj, props, proto) {
  Object.setPrototypeOf(obj, proto);
  for (const [k, v] of Object.entries(props)) {
    Object.defineProperty(obj, k, {
      value: v,
      enumerable: true,
      configurable: true,
      writable: true,
    });
  }
  return obj;
}

const VALID_CALL = {
  type: 'tool_call',
  callId: 'c1',
  tool: 'search',
  args: { q: 'knolo' },
};

const VALID_RESULT = {
  type: 'tool_result',
  callId: 'c1',
  tool: 'search',
  ok: false,
  error: { message: 'failed' },
};

test('isToolCallV1 and isToolResultV1 reject WebIDL, Streams, Intl, Iterator, and Error exotics on Node 22 and Sim Node 20', async () => {
  let unhandled = 0;
  const onRej = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onRej);
  const origDesc = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
  Object.defineProperty(Error, 'stackTraceLimit', {
    value: 10,
    writable: false,
    configurable: true,
  });
  try {
    const rej = Promise.reject(new Error('handled'));
    rej.catch(() => {});
    const mc = new MessageChannel();
    mc.port1.close();
    mc.port2.close();
    const makeExotics = () => [
      new Error('e'),
      new DOMException('d'),
      new Date(),
      new Map(),
      new Set(),
      /a/,
      Promise.resolve(1),
      rej,
      new WeakMap(),
      new WeakSet(),
      new WeakRef({}),
      new FinalizationRegistry(() => {}),
      new Number(1),
      new String('a'),
      new Boolean(true),
      Object(1n),
      Object(Symbol('s')),
      new ArrayBuffer(4),
      new SharedArrayBuffer(4),
      new DataView(new ArrayBuffer(4)),
      new Uint8Array(4),
      (function () {
        return arguments;
      })(),
      (function* () {
        yield 1;
      })(),
      new Map().entries(),
      new Set().values(),
      [][Symbol.iterator](),
      ''[Symbol.iterator](),
      'a'.matchAll(/a/g),
      new URL('https://example.com'),
      new URLSearchParams(),
      new EventTarget(),
      new Event('x'),
      new AbortController(),
      new AbortController().signal,
      new Blob(['a']),
      new TextEncoder(),
      new TextDecoder(),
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
      new Intl.Segmenter(),
      new Intl.DisplayNames(['en'], { type: 'language' }),
      new Intl.Locale('en'),
      mc.port1,
    ];
    for (const proto of [Object.prototype, null]) {
      for (const ex of makeExotics()) {
        assert.equal(isToolCallV1(withFields(ex, VALID_CALL, proto)), false);
      }
      for (const ex of makeExotics()) {
        assert.equal(
          isToolResultV1(withFields(ex, VALID_RESULT, proto)),
          false
        );
      }
      for (const ex of makeExotics()) {
        assert.equal(
          isToolCallV1({
            ...VALID_CALL,
            args: withFields(ex, { q: 'x' }, proto),
          }),
          false
        );
      }
    }
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onRej);
    if (origDesc) Object.defineProperty(Error, 'stackTraceLimit', origDesc);
  }
});

test('isToolCallV1 and isToolResultV1 use single-pass descriptor reads and do not cache stateful Proxies', () => {
  let descCalls = 0;
  let getCalls = 0;
  const proxy = new Proxy(
    { ...VALID_CALL },
    {
      getOwnPropertyDescriptor(target, prop) {
        descCalls += 1;
        return Reflect.getOwnPropertyDescriptor(target, prop);
      },
      get(target, prop, receiver) {
        if (
          prop === 'type' ||
          prop === 'callId' ||
          prop === 'tool' ||
          prop === 'args'
        )
          getCalls += 1;
        return Reflect.get(target, prop, receiver);
      },
    }
  );
  assert.equal(isToolCallV1(proxy), true);
  assert.equal(getCalls, 0);
  const firstDescCalls = descCalls;
  assert.equal(isToolCallV1(proxy), true);
  assert.ok(descCalls > firstDescCalls);

  const rev = Proxy.revocable({ ...VALID_CALL }, {});
  rev.revoke();
  assert.equal(isToolCallV1(rev.proxy), false);
  assert.equal(isToolResultV1(rev.proxy), false);

  assert.equal(isToolCallV1({ ...VALID_CALL }), true);
  assert.equal(isToolResultV1({ ...VALID_RESULT }), true);
});
