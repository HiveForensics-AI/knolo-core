import assert from 'node:assert/strict';
import test from 'node:test';
import {
  diagnostic,
  hasErrors,
  sortDiagnostics,
} from '../dist/experimental/kar/authoring/diagnostics.js';

function validDiag(severity = 'info', code = 'I1') {
  return { severity, code, path: 'p', message: 'm' };
}

function attachDiagFields(target, proto) {
  Object.setPrototypeOf(target, proto);
  Object.defineProperties(target, {
    severity: {
      value: 'info',
      enumerable: true,
      configurable: true,
      writable: true,
    },
    code: { value: 'I1', enumerable: true, configurable: true, writable: true },
    path: { value: 'p', enumerable: true, configurable: true, writable: true },
    message: {
      value: 'm',
      enumerable: true,
      configurable: true,
      writable: true,
    },
  });
  return target;
}

test('hasErrors validates all diagnostic fields and trailing entries without short-circuiting', () => {
  assert.throws(
    () =>
      hasErrors([
        { severity: 'error', code: 123, path: null, message: {} },
        null,
      ]),
    TypeError
  );
  assert.throws(
    () => hasErrors([diagnostic('error', 'E1', 'p', 'm'), null]),
    TypeError
  );
  assert.throws(
    () =>
      hasErrors([
        diagnostic('error', 'E1', 'p', 'm'),
        { severity: 'info', code: 42, path: 'p', message: 'm' },
      ]),
    TypeError
  );
  assert.throws(
    () => hasErrors([{ severity: 'info', code: 123, path: 'p', message: 'm' }]),
    TypeError
  );

  // Valid entries with own getters are read once and return expected boolean.
  let sevReads = 0;
  let codeReads = 0;
  let pathReads = 0;
  let msgReads = 0;
  const entry = {
    get severity() {
      sevReads += 1;
      return sevReads === 1 ? 'error' : 'info';
    },
    get code() {
      codeReads += 1;
      return codeReads === 1 ? 'E1' : 123;
    },
    get path() {
      pathReads += 1;
      return pathReads === 1 ? 'p' : null;
    },
    get message() {
      msgReads += 1;
      return msgReads === 1 ? 'm' : {};
    },
  };
  assert.equal(hasErrors([entry, validDiag('warning', 'W1')]), true);
  assert.equal(sevReads, 1);
  assert.equal(codeReads, 1);
  assert.equal(pathReads, 1);
  assert.equal(msgReads, 1);
});

test('hasErrors and sortDiagnostics convert Proxy traps, -0 length mutations, and sparse arrays to TypeError', () => {
  const pThrowLen = new Proxy([validDiag()], {
    get(target, prop, receiver) {
      if (prop === 'length') throw new Error('BOOM_LEN');
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(() => hasErrors(pThrowLen), TypeError);
  assert.throws(() => sortDiagnostics(pThrowLen), TypeError);

  const { proxy: revokedArr, revoke } = Proxy.revocable([validDiag()], {});
  revoke();
  assert.throws(() => hasErrors(revokedArr), TypeError);
  assert.throws(() => sortDiagnostics(revokedArr), TypeError);

  const pThrowKeys = new Proxy([validDiag()], {
    ownKeys() {
      throw new Error('BOOM_KEYS');
    },
  });
  assert.throws(() => hasErrors(pThrowKeys), TypeError);
  assert.throws(() => sortDiagnostics(pThrowKeys), TypeError);

  let lenReadCount = 0;
  const pNegZeroMut = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenReadCount += 1;
        return lenReadCount === 1 ? 0 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(() => hasErrors(pNegZeroMut), TypeError);
  lenReadCount = 0;
  assert.throws(() => sortDiagnostics(pNegZeroMut), TypeError);

  const throwingEntry = {
    severity: 'info',
    get code() {
      throw new Error('BOOM_CODE');
    },
    path: 'p',
    message: 'm',
  };
  assert.throws(() => hasErrors([throwingEntry]), TypeError);
  assert.throws(() => sortDiagnostics([throwingEntry]), TypeError);

  const throwingElem = [];
  Object.defineProperty(throwingElem, 0, {
    enumerable: true,
    configurable: true,
    get() {
      throw new Error('BOOM_ELEM');
    },
  });
  assert.throws(() => hasErrors(throwingElem), TypeError);
  assert.throws(() => sortDiagnostics(throwingElem), TypeError);

  // Sparse 10M array fails fast in O(1).
  const t0 = Date.now();
  assert.throws(() => hasErrors(new Array(10_000_000)), TypeError);
  assert.ok(Date.now() - t0 < 500);
});

test('diagnostics rejects prototype-stripped exotic built-ins across Node 22 and Sim Node 20 with frozen stackTraceLimit', async () => {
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
    const factories = [
      ['Date', () => new Date()],
      ['RegExp', () => /a/g],
      ['Map', () => new Map()],
      ['Set', () => new Set()],
      ['WeakMap', () => new WeakMap()],
      ['WeakSet', () => new WeakSet()],
      ['WeakRef', () => new WeakRef({})],
      ['FinalizationRegistry', () => new FinalizationRegistry(() => {})],
      [
        'Promise(rejected)',
        () => {
          const p = Promise.reject(new Error('rejected'));
          p.catch(() => {});
          return p;
        },
      ],
      ['ArrayBuffer', () => new ArrayBuffer(8)],
      ['SharedArrayBuffer', () => new SharedArrayBuffer(8)],
      ['DataView', () => new DataView(new ArrayBuffer(8))],
      ['Uint8Array', () => new Uint8Array(4)],
      ['Error', () => new Error('boom')],
      ['BoxedNumber', () => new Number(1)],
      ['BoxedString', () => new String('x')],
      ['BoxedBoolean', () => new Boolean(true)],
      ['BoxedBigInt', () => Object(1n)],
      ['BoxedSymbol', () => Object(Symbol('s'))],
      [
        'Generator',
        () =>
          (function* () {
            yield 1;
          })(),
      ],
      ['ArrayIterator', () => [][Symbol.iterator]()],
      ['StringIterator', () => ''[Symbol.iterator]()],
      ['MapIterator', () => new Map()[Symbol.iterator]()],
      ['SetIterator', () => new Set()[Symbol.iterator]()],
      ['RegExpStringIterator', () => 'a'.matchAll(/a/g)],
      ['URL', () => new URL('https://example.com')],
      ['URLSearchParams', () => new URLSearchParams('a=1')],
      ['AbortController', () => new AbortController()],
      ['AbortSignal', () => new AbortController().signal],
      ['Blob', () => new Blob(['x'])],
      ['DOMException', () => new DOMException('x')],
      ['Event', () => new Event('x')],
      ['EventTarget', () => new EventTarget()],
      ['Headers', () => new Headers()],
      ['FormData', () => new FormData()],
      ['Response', () => new Response('ok')],
      ['Request', () => new Request('https://example.com')],
      ['ReadableStream', () => new ReadableStream()],
      ['WritableStream', () => new WritableStream()],
      ['TransformStream', () => new TransformStream()],
      ['TextEncoder', () => new TextEncoder()],
      ['TextDecoder', () => new TextDecoder()],
      ['Intl.DateTimeFormat', () => new Intl.DateTimeFormat('en-US')],
      ['Intl.NumberFormat', () => new Intl.NumberFormat('en-US')],
      ['Intl.Collator', () => new Intl.Collator('en-US')],
      ['Intl.PluralRules', () => new Intl.PluralRules('en-US')],
      ['Intl.RelativeTimeFormat', () => new Intl.RelativeTimeFormat('en-US')],
      ['Intl.ListFormat', () => new Intl.ListFormat('en-US')],
      ['Intl.Segmenter', () => new Intl.Segmenter('en-US')],
      [
        'Intl.DisplayNames',
        () => new Intl.DisplayNames('en-US', { type: 'region' }),
      ],
      ['Intl.Locale', () => new Intl.Locale('en-US')],
      [
        'MessagePort',
        () => {
          const ch = new MessageChannel();
          const port = ch.port1;
          ch.port1.close();
          ch.port2.close();
          return port;
        },
      ],
    ];

    for (const [name, make] of factories) {
      for (const proto of [null, Object.prototype]) {
        const inst = attachDiagFields(make(), proto);
        assert.throws(
          () => hasErrors([inst]),
          TypeError,
          `hasErrors should reject stripped ${name} (proto=${String(proto)})`
        );
        assert.throws(
          () => sortDiagnostics([inst]),
          TypeError,
          `sortDiagnostics should reject stripped ${name} (proto=${String(proto)})`
        );
      }
    }

    // Proxy must not be WeakSet-cached across calls (even when proto stays Object.prototype).
    const evSyms = Object.getOwnPropertySymbols(new EventTarget());
    let flip = false;
    const target = validDiag();
    const proxyEntry = new Proxy(target, {
      getOwnPropertyDescriptor(t, prop) {
        if (flip && evSyms.includes(prop)) {
          return { value: true, enumerable: false, configurable: true };
        }
        return Reflect.getOwnPropertyDescriptor(t, prop);
      },
      getPrototypeOf(t) {
        if (flip && evSyms.length === 0) return Map.prototype;
        return Reflect.getPrototypeOf(t);
      },
    });
    assert.equal(hasErrors([proxyEntry]), false);
    flip = true;
    assert.throws(() => hasErrors([proxyEntry]), TypeError);

    await new Promise((r) => setTimeout(r, 20));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
    if (origDesc) {
      Object.defineProperty(Error, 'stackTraceLimit', origDesc);
    }
  }
});
