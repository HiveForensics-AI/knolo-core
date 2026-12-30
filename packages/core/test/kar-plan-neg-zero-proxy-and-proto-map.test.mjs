import assert from 'node:assert/strict';
import test from 'node:test';
import { validatePlan } from '../dist/experimental/kar/plan.js';
import { FRONTIERS, PROFILES } from '../dist/experimental/kar/types.js';

function makeValidPlan(overrides = {}) {
  const requirements = {};
  const floors = {};
  for (const f of FRONTIERS) {
    requirements[f] = [];
    floors[f] = '0';
  }
  return {
    version: 1,
    anchor: { mode: 'recompute', procedure: 'member-id-v1' },
    frontierMap: {},
    depth: 2,
    cardinalityBound: 4,
    coverageMode: 'requirements',
    requirements,
    floors,
    profile: PROFILES[0],
    asOf: '2026-12-21',
    minAuthority: null,
    bounds: {
      maxAnchorNodes: 10,
      maxClosureNodes: 10,
      maxClosureEdges: 10,
      maxFrontierEvidence: 10,
      maxRequirementsPerFrontier: 10,
      maxEvidenceBindings: 10,
      maxCoverVisits: 10,
    },
    lexical: null,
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

test('validatePlan rejects -0 across depth, cardinalityBound, minAuthority, and all 7 bounds fields', () => {
  assert.equal(validatePlan(makeValidPlan({ depth: -0 })), null);
  assert.equal(validatePlan(makeValidPlan({ cardinalityBound: -0 })), null);
  assert.equal(validatePlan(makeValidPlan({ minAuthority: -0 })), null);
  const boundKeys = [
    'maxAnchorNodes',
    'maxClosureNodes',
    'maxClosureEdges',
    'maxFrontierEvidence',
    'maxRequirementsPerFrontier',
    'maxEvidenceBindings',
    'maxCoverVisits',
  ];
  for (const key of boundKeys) {
    const plan = makeValidPlan({
      bounds: { ...makeValidPlan().bounds, [key]: -0 },
    });
    assert.equal(
      validatePlan(plan),
      null,
      `bounds.${key}: -0 must be rejected`
    );
  }
  // Positive 0 remains valid.
  assert.ok(
    validatePlan(
      makeValidPlan({ depth: 0, cardinalityBound: 0, minAuthority: 0 })
    )
  );
});

test('validatePlan fails closed on revoked Proxies, throwing traps, sparse 10M, and preserves __proto__ in frontierMap', () => {
  const { proxy: revTop, revoke: revokeTop } = Proxy.revocable(
    makeValidPlan(),
    {}
  );
  revokeTop();
  assert.equal(validatePlan(revTop), null);

  const { proxy: revWitness, revoke: revokeWitness } = Proxy.revocable([], {});
  revokeWitness();
  assert.equal(
    validatePlan(
      makeValidPlan({ anchor: { mode: 'supplied', witness: revWitness } })
    ),
    null
  );

  const { proxy: revLex, revoke: revokeLex } = Proxy.revocable([], {});
  revokeLex();
  assert.equal(
    validatePlan(
      makeValidPlan({
        lexical: { frontier: 'F_S', evidenceIds: revLex },
      })
    ),
    null
  );

  const { proxy: revReq, revoke: revokeReq } = Proxy.revocable([], {});
  revokeReq();
  assert.equal(
    validatePlan(
      makeValidPlan({
        requirements: { ...makeValidPlan().requirements, F_S: revReq },
      })
    ),
    null
  );

  // Throwing Proxy traps return null instead of escaping.
  const throwingKeys = new Proxy(makeValidPlan(), {
    ownKeys() {
      throw new Error('BOOM_KEYS');
    },
  });
  assert.equal(validatePlan(throwingKeys), null);

  const throwingGetter = makeValidPlan();
  Object.defineProperty(throwingGetter, 'depth', {
    enumerable: true,
    configurable: true,
    get() {
      throw new Error('BOOM_DEPTH');
    },
  });
  assert.equal(validatePlan(throwingGetter), null);

  // Sparse 10M array fails fast in O(1).
  const t0 = Date.now();
  assert.equal(
    validatePlan(
      makeValidPlan({
        requirements: {
          ...makeValidPlan().requirements,
          F_S: new Array(10_000_000),
        },
      })
    ),
    null
  );
  assert.ok(Date.now() - t0 < 500);

  // 0 -> -0 length mutation in witness array returns null.
  let lenReads = 0;
  const mutWitness = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenReads += 1;
        return lenReads === 1 ? 0 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.equal(
    validatePlan(
      makeValidPlan({ anchor: { mode: 'supplied', witness: mutWitness } })
    ),
    null
  );

  // Own __proto__ key in frontierMap is preserved on null-prototype output without prototype mutation.
  const parsed = validatePlan(
    makeValidPlan({ frontierMap: JSON.parse('{"__proto__":"F_S"}') })
  );
  assert.ok(parsed);
  assert.equal(Object.getPrototypeOf(parsed.frontierMap), null);
  assert.equal(
    Object.prototype.hasOwnProperty.call(parsed.frontierMap, '__proto__'),
    true
  );
  assert.deepEqual(Object.keys(parsed.frontierMap), ['__proto__']);
  assert.equal(parsed.frontierMap['__proto__'], 'F_S');
});

test('validatePlan rejects stripped WebIDL/Intl/EventTarget/Streams exotics across Node 22 and Sim Node 20', async () => {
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
        const inst = attachProps(make(), makeValidPlan(), proto);
        assert.equal(
          validatePlan(inst),
          null,
          `validatePlan should reject stripped ${name} (proto=${String(proto)})`
        );
      }
    }

    // Proxy must not be WeakSet-cached across calls.
    const evSyms = Object.getOwnPropertySymbols(new EventTarget());
    let flip = false;
    const planTarget = makeValidPlan();
    const proxyPlan = new Proxy(planTarget, {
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
    assert.ok(validatePlan(proxyPlan));
    flip = true;
    assert.equal(validatePlan(proxyPlan), null);

    await new Promise((r) => setTimeout(r, 20));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
    if (origDesc) {
      Object.defineProperty(Error, 'stackTraceLimit', origDesc);
    }
  }
});
