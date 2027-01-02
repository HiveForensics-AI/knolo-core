import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createOntologyCegProducer,
  runOntologyProducer,
} from '../dist/experimental/kar/authoring/ontology.js';

const validOntology = {
  docs: [{ alias: 'e1', source: 'doc.md' }],
  links: [{ concept: 'a', evidence: 'e1' }],
};

const validMapping = {
  format: 'ceg-ontology-map-1',
  evidence: { path: 'docs', alias: 'alias', source: 'source' },
  bindings: { path: 'links', concept: 'concept', evidence: 'evidence' },
};

function makeValidCatalog(overrides = {}) {
  return {
    objects: [
      {
        id: 'sha256-' + 'a'.repeat(64),
        kind: 'chunk',
        source: 'doc.md',
        meta: { tag: 'policy' },
        text: 'Evidence text',
      },
    ],
    stateRoot: 'sha256-' + '1'.repeat(64),
    objectRoot: 'sha256-' + '2'.repeat(64),
    commitDigest: 'sha256-' + '3'.repeat(64),
    knowledgeRoot: 'sha256-' + '4'.repeat(64),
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

test('runOntologyProducer fails closed on revoked Proxy catalog.objects, -0 length, sparse 10M, and single-reads fields', () => {
  const { proxy: revArr, revoke } = Proxy.revocable([], {});
  revoke();
  const revRes = runOntologyProducer({
    ontology: validOntology,
    mapping: validMapping,
    catalog: makeValidCatalog({ objects: revArr }),
  });
  assert.equal(revRes.ok, false);
  assert.equal(revRes.diagnostics[0].code, 'CEG_PRODUCER_OUTPUT_INVALID');

  const negZeroArr = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  const negRes = runOntologyProducer({
    ontology: validOntology,
    mapping: validMapping,
    catalog: makeValidCatalog({ objects: negZeroArr }),
  });
  assert.equal(negRes.ok, false);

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
  const mutRes = runOntologyProducer({
    ontology: validOntology,
    mapping: validMapping,
    catalog: makeValidCatalog({ objects: mutZeroArr }),
  });
  assert.equal(mutRes.ok, false);

  const t0 = Date.now();
  const sparseRes = runOntologyProducer({
    ontology: validOntology,
    mapping: validMapping,
    catalog: makeValidCatalog({ objects: new Array(10_000_000) }),
  });
  assert.equal(sparseRes.ok, false);
  assert.ok(Date.now() - t0 < 500);

  // Single-read TOCTOU check on input, mapping, catalog, and object meta fields.
  let ontReads = 0;
  let mapFmtReads = 0;
  let rootReads = 0;
  let metaReads = 0;
  const singleInput = {
    get ontology() {
      ontReads += 1;
      return ontReads === 1 ? validOntology : null;
    },
    mapping: {
      get format() {
        mapFmtReads += 1;
        return mapFmtReads === 1 ? 'ceg-ontology-map-1' : 'bad';
      },
      evidence: validMapping.evidence,
      bindings: validMapping.bindings,
    },
    catalog: {
      objects: [
        {
          id: 'sha256-' + 'a'.repeat(64),
          kind: 'chunk',
          source: 'doc.md',
          meta: {
            get tag() {
              metaReads += 1;
              return metaReads === 1 ? 'policy' : 999;
            },
          },
          text: 'Evidence text',
        },
      ],
      get stateRoot() {
        rootReads += 1;
        return rootReads === 1 ? 'sha256-' + '1'.repeat(64) : 123;
      },
      objectRoot: 'sha256-' + '2'.repeat(64),
      commitDigest: 'sha256-' + '3'.repeat(64),
      knowledgeRoot: 'sha256-' + '4'.repeat(64),
    },
  };
  const okRes = runOntologyProducer(singleInput);
  assert.equal(okRes.ok, true, JSON.stringify(okRes.diagnostics));
  assert.equal(ontReads, 1);
  assert.equal(mapFmtReads, 1);
  assert.equal(rootReads, 1);
  assert.equal(metaReads, 1);
});

test('runOntologyProducer and createOntologyCegProducer reject stripped WebIDL/Intl/EventTarget/Streams exotics across Node 22 and Sim Node 20', async () => {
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
        const exoticInput = attachProps(
          make(),
          { ontology: validOntology, mapping: validMapping },
          proto
        );
        const res = runOntologyProducer(exoticInput);
        assert.equal(
          res.ok,
          false,
          `runOntologyProducer should reject stripped ${name} (proto=${String(proto)})`
        );
        assert.throws(
          () => createOntologyCegProducer(exoticInput),
          /options must be an object/i
        );

        const exoticCatalog = attachProps(make(), makeValidCatalog(), proto);
        const catRes = runOntologyProducer({
          ontology: validOntology,
          mapping: validMapping,
          catalog: exoticCatalog,
        });
        assert.equal(
          catRes.ok,
          false,
          `snapshotCatalog should reject stripped ${name} (proto=${String(proto)})`
        );
      }
    }

    // Proxy must not be WeakSet-cached across calls (even when proto stays Object.prototype).
    const evSyms = Object.getOwnPropertySymbols(new EventTarget());
    let flip = false;
    const catTarget = makeValidCatalog();
    const proxyCat = new Proxy(catTarget, {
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
    assert.equal(
      runOntologyProducer({
        ontology: validOntology,
        mapping: validMapping,
        catalog: proxyCat,
      }).ok,
      true
    );
    flip = true;
    assert.equal(
      runOntologyProducer({
        ontology: validOntology,
        mapping: validMapping,
        catalog: proxyCat,
      }).ok,
      false
    );

    await new Promise((r) => setTimeout(r, 20));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
    if (origDesc) {
      Object.defineProperty(Error, 'stackTraceLimit', origDesc);
    }
  }
});
