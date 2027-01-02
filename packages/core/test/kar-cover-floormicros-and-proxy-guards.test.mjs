import assert from 'node:assert/strict';
import test from 'node:test';
import {
  coversPlan,
  floorMicros,
  inspectCoverShape,
  selectCover,
} from '../dist/experimental/kar/cover.js';

function makePlan(overrides = {}) {
  return {
    version: 1,
    anchor: { mode: 'recompute', procedure: 'member-id-v1' },
    frontierMap: {},
    depth: 1,
    cardinalityBound: 2,
    coverageMode: 'requirements',
    requirements: {
      F_S: ['r1'],
      F_O: [],
      F_Q: [],
      F_T: [],
      F_A: [],
    },
    floors: {
      F_S: '1',
      F_O: '0',
      F_Q: '0',
      F_T: '0',
      F_A: '0',
    },
    profile: 'minimum-cover',
    asOf: '2026-06-15',
    minAuthority: null,
    bounds: {
      maxAnchorNodes: 10,
      maxClosureNodes: 10,
      maxClosureEdges: 10,
      maxFrontierEvidence: 10,
      maxRequirementsPerFrontier: 10,
      maxEvidenceBindings: 10,
      maxCoverVisits: 64,
    },
    lexical: null,
    ...overrides,
  };
}

function makeAdmission(overrides = {}) {
  return {
    evidenceId: 'e1',
    frontier: 'F_S',
    anchorId: 'n1',
    applicable: true,
    requirements: ['r1'],
    path: [],
    ...overrides,
  };
}

function attachProps(target, props, proto) {
  Object.setPrototypeOf(target, proto);
  for (const [k, v] of Object.entries(props)) {
    Object.defineProperty(target, k, {
      value: v,
      enumerable: true,
      configurable: true,
      writable: true,
    });
  }
  return target;
}

test('floorMicros rejects safe-integer overflows and non-strings without coercion or throwing', () => {
  assert.equal(floorMicros('0'), 0);
  assert.equal(floorMicros('0.5'), 500_000);
  assert.equal(floorMicros('1.000001'), 1_000_001);
  assert.equal(floorMicros('00001.25'), 1_250_000);
  assert.equal(floorMicros('9007199254.740991'), Number.MAX_SAFE_INTEGER);

  // Overflows beyond Number.MAX_SAFE_INTEGER must return null.
  assert.equal(floorMicros('9007199254.740992'), null);
  assert.equal(floorMicros('9007199255'), null);
  assert.equal(floorMicros('9007199254740991'), null);
  assert.equal(floorMicros('99999999999999999999999999999'), null);

  // Non-strings must return null without coercing or throwing on Symbol.
  for (const bad of [
    1,
    0,
    -0,
    null,
    undefined,
    true,
    Symbol('x'),
    { toString: () => '1' },
    ['1'],
  ]) {
    assert.equal(floorMicros(bad), null, `expected null for ${String(bad)}`);
  }
});

test('selectCover, inspectCoverShape, and coversPlan fail closed with domain TypeError on revoked Proxies, -0 length, and sparse 10M arrays', () => {
  const plan = makePlan();
  const texts = new Map([['e1', 'alpha']]);

  const { proxy: revArr, revoke: revokeArr } = Proxy.revocable([], {});
  revokeArr();
  assert.throws(
    () => selectCover(plan, revArr, texts),
    /admissions must be an array/i
  );
  assert.throws(
    () => inspectCoverShape(plan, revArr, texts),
    /admissions must be an array/i
  );
  assert.throws(
    () => coversPlan(plan, revArr, texts, ['e1']),
    /admissions must be an array/i
  );
  assert.throws(
    () => coversPlan(plan, [], texts, revArr),
    /evidenceIds must be an array/i
  );

  const { proxy: revPlan, revoke: revokePlan } = Proxy.revocable(
    makePlan(),
    {}
  );
  revokePlan();
  assert.throws(
    () => selectCover(revPlan, [], texts),
    /plan must be a plain object/i
  );

  const negZeroArr = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(() => selectCover(plan, negZeroArr, texts), TypeError);

  let lenReads = 0;
  const mutZeroArr = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenReads += 1;
        return lenReads === 1 ? 0 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => selectCover(plan, mutZeroArr, texts),
    /mutated during validation/i
  );

  const t0 = Date.now();
  assert.throws(
    () => selectCover(plan, new Array(10_000_000), texts),
    TypeError
  );
  assert.ok(Date.now() - t0 < 500);
});

test('selectCover rejects stripped WebIDL/Intl/EventTarget/Streams exotics across Node 22 and Sim Node 20 with frozen stackTraceLimit', async () => {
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
    const plan = makePlan();
    const texts = new Map([['e1', 'alpha']]);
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
        const exoticPlan = attachProps(make(), makePlan(), proto);
        assert.throws(
          () => selectCover(exoticPlan, [makeAdmission()], texts),
          TypeError,
          `selectCover should reject stripped ${name} plan (proto=${String(proto)})`
        );
        const exoticAdm = attachProps(make(), makeAdmission(), proto);
        assert.throws(
          () => selectCover(plan, [exoticAdm], texts),
          TypeError,
          `selectCover should reject stripped ${name} admission (proto=${String(proto)})`
        );
      }
    }

    // Proxy must not be WeakSet-cached across calls.
    const evSyms = Object.getOwnPropertySymbols(new EventTarget());
    let flip = false;
    const admTarget = makeAdmission();
    const proxyAdm = new Proxy(admTarget, {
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
    assert.equal(selectCover(plan, [proxyAdm], texts).status, 'SATISFIED');
    flip = true;
    assert.throws(() => selectCover(plan, [proxyAdm], texts), TypeError);

    await new Promise((r) => setTimeout(r, 20));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
    if (origDesc) {
      Object.defineProperty(Error, 'stackTraceLimit', origDesc);
    }
  }
});
