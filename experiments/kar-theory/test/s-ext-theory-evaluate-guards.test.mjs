import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUDGETS,
  DEPTHS,
  alignRanking,
  metricCell,
  ndcgAtK,
  oppositionRanks,
  poolRecall,
  prepareCorpus,
  sensitivityOracle,
  unionByScore,
} from '../src/evaluate.mjs';
import { factMask } from '../src/selector.mjs';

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

function makeTokenize(text) {
  return text
    .toLowerCase()
    .split(/\W+/)
    .filter(Boolean)
    .map((term) => ({ term }));
}

function makeInstance() {
  return {
    id: 'inst-1',
    asOf: '2026-06-01',
    required: { support: ['s1'], opposition: ['o1'], qualifiers: [] },
    passages: [
      {
        id: 'p1',
        relation: 'support',
        facts: ['s1'],
        text: 'alpha support text',
        sourceId: 'regulator-memo',
        authority: 5,
      },
      {
        id: 'p2',
        relation: 'contradict',
        facts: ['o1'],
        text: 'beta opposition text',
        sourceId: 'contract',
        authority: 3,
      },
    ],
  };
}

test('BUDGETS and DEPTHS are frozen and valid evaluation pipeline succeeds', () => {
  assert.equal(Object.isFrozen(BUDGETS), true);
  assert.equal(Object.isFrozen(DEPTHS), true);
  const instance = makeInstance();
  const corpus = prepareCorpus(instance, makeTokenize, factMask);
  assert.equal(corpus.length, 2);
  const { scored, ceiling } = alignRanking(
    corpus,
    [{ blockId: 0, score: 2.5 }],
    ['p1', 'p2']
  );
  assert.equal(scored.length, 1);
  assert.equal(ceiling.length, 2);

  const cell = metricCell(
    { ids: ['p1', 'p2'], status: 'SATISFIED' },
    ceiling,
    instance,
    { K: 2, tau: 1, gamma: 1, qTau: 1 },
    'kar'
  );
  assert.equal(cell.dual, 1);
  assert.equal(cell.independent, true);

  assert.equal(ndcgAtK(['p1', 'p2'], ceiling, 2), 1);
  assert.equal(ndcgAtK(['p1'], ceiling, 0), null);
  assert.deepEqual(oppositionRanks(ceiling, instance), { first: 2, full: 2 });
  assert.equal(sensitivityOracle(ceiling, instance, 2, 1, 1).dual, 1);
});

test('evaluate guards reject exotic built-ins, sparse/mutating arrays, proxies, negative/NaN bounds, and inherited fields', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const instance = makeInstance();
    const corpus = prepareCorpus(instance, makeTokenize, factMask);
    const { ceiling } = alignRanking(
      corpus,
      [{ blockId: 0, score: 1.5 }],
      ['p1', 'p2']
    );

    for (const [label, exotic] of makeExoticSamples()) {
      assert.throws(
        () => prepareCorpus(exotic, makeTokenize, factMask),
        TypeError,
        `prepareCorpus must reject exotic ${label}`
      );
      assert.throws(
        () =>
          metricCell(
            exotic,
            ceiling,
            instance,
            { K: 2, tau: 1, gamma: 1, qTau: 1 },
            'kar'
          ),
        TypeError,
        `metricCell must reject exotic ${label}`
      );
    }

    const revoked = Proxy.revocable({}, {});
    revoked.revoke();
    assert.throws(
      () => prepareCorpus(revoked.proxy, makeTokenize, factMask),
      TypeError
    );
    assert.throws(() => poolRecall(revoked.proxy, instance), TypeError);

    let protoCalls = 0;
    const statefulSelection = new Proxy(
      { ids: ['p1', 'p2'], status: 'SATISFIED' },
      {
        getPrototypeOf() {
          protoCalls += 1;
          return protoCalls <= 1 ? Object.prototype : Date.prototype;
        },
      }
    );
    assert.equal(
      metricCell(
        statefulSelection,
        ceiling,
        instance,
        { K: 2, tau: 1, gamma: 1, qTau: 1 },
        'kar'
      ).dual,
      1
    );
    assert.throws(
      () =>
        metricCell(
          statefulSelection,
          ceiling,
          instance,
          { K: 2, tau: 1, gamma: 1, qTau: 1 },
          'kar'
        ),
      TypeError
    );

    assert.throws(() => prepareCorpus(instance, 'not-fn', factMask), TypeError);

    const hugeSparse = [];
    hugeSparse[10_000_000] = instance.passages[0];
    const t0 = Date.now();
    assert.throws(
      () =>
        prepareCorpus(
          { ...instance, passages: hugeSparse },
          makeTokenize,
          factMask
        ),
      TypeError
    );
    assert.ok(Date.now() - t0 < 500, 'huge sparse passages must fail in O(1)');

    const mutating = [instance.passages[0]];
    Object.defineProperty(mutating, 0, {
      enumerable: true,
      get() {
        mutating.push(instance.passages[1]);
        return instance.passages[0];
      },
    });
    assert.throws(
      () =>
        prepareCorpus(
          { ...instance, passages: mutating },
          makeTokenize,
          factMask
        ),
      TypeError
    );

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
      assert.throws(
        () =>
          prepareCorpus(
            Object.setPrototypeOf(new URL('https://example.invalid'), null),
            makeTokenize,
            factMask
          ),
        TypeError
      );
      assert.equal(prepareCorpus(instance, makeTokenize, factMask).length, 2);
    } finally {
      if (origLimitDesc) {
        Object.defineProperty(Error, 'stackTraceLimit', origLimitDesc);
      }
    }

    const inheritedToken = Object.create({ term: 'inherited' });
    assert.throws(
      () => prepareCorpus(instance, () => [inheritedToken], factMask),
      TypeError
    );

    assert.throws(
      () =>
        alignRanking(corpus, [{ blockId: 0, score: Number.NaN }], ['p1', 'p2']),
      RangeError
    );
    assert.throws(
      () => alignRanking(corpus, [{ blockId: -0, score: 1 }], ['p1', 'p2']),
      RangeError
    );

    assert.throws(() => ndcgAtK(['p1'], ceiling, -1), RangeError);
    assert.throws(() => ndcgAtK(['p1'], ceiling, -0), RangeError);
    assert.throws(() => ndcgAtK(['p1'], ceiling, 1.5), RangeError);

    assert.throws(
      () => unionByScore([[{ id: 'p1', score: Number.NaN, blockId: 0 }]]),
      RangeError
    );
    assert.throws(() => poolRecall(new Array(1), instance), TypeError);
    assert.throws(
      () =>
        metricCell(
          { ids: ['p1'] },
          ceiling,
          instance,
          { K: 2, tau: 1, gamma: 1, qTau: 1 },
          'unknown'
        ),
      RangeError
    );

    assert.throws(
      () => sensitivityOracle(ceiling, instance, -1, 1, 1),
      RangeError
    );
    assert.throws(
      () => sensitivityOracle(ceiling, instance, 2, -0, 1),
      RangeError
    );
    assert.throws(
      () => sensitivityOracle(ceiling, instance, 2, 1.2, 1),
      RangeError
    );
    assert.throws(
      () => sensitivityOracle(ceiling, instance, 2, 1, Number.NaN),
      RangeError
    );

    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
