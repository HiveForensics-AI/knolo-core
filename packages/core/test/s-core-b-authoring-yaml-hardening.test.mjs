import assert from 'node:assert/strict';
import test from 'node:test';
import { CEG_LIMITS } from '../dist/experimental/kar/authoring/constants.js';
import { parseYamlSubset } from '../dist/experimental/kar/authoring/yaml.js';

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

test('parseYamlSubset rejects YAML anchors/aliases/tags, NUL bytes, lone UTF-16 surrogates, exotic and inherited limits, and defines own data properties', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    // Negative zero is preserved for downstream domain validators (e.g. CEG_INVALID_AUTHORITY)
    const negZero = parseYamlSubset('authority: -0\n', CEG_LIMITS);
    assert.equal(negZero.ok, true);
    assert.equal(Object.is(negZero.value.authority, -0), true);

    const posZero = parseYamlSubset('authority: 0\ncount: -5\n', CEG_LIMITS);
    assert.equal(posZero.ok, true);
    assert.equal(Object.is(posZero.value.authority, 0), true);
    assert.equal(posZero.value.count, -5);

    // Anchors, aliases, and tags fail closed as CEG_YAML_UNSUPPORTED
    for (const line of [
      'val: &anchor foo',
      'val: *alias',
      'val: !!str hello',
      '&badkey: 1',
      '*badkey: 1',
      '!tagkey: 1',
    ]) {
      const res = parseYamlSubset(`${line}\n`, CEG_LIMITS);
      assert.equal(res.ok, false);
      assert.equal(res.diagnostics[0].code, 'CEG_YAML_UNSUPPORTED');
    }

    // NUL bytes and lone UTF-16 surrogates rejected in keys and scalars
    for (const badYaml of [
      'key: val\u0000x\n',
      'key: "val\\u0000x"\n',
      "key: 'val\ud800x'\n",
      'key: val\udc00x\n',
      'bad\u0000key: ok\n',
      'bad\ud800key: ok\n',
    ]) {
      const res = parseYamlSubset(badYaml, CEG_LIMITS);
      assert.equal(res.ok, false);
      assert.equal(res.diagnostics[0].code, 'CEG_PARSE');
    }

    // Valid surrogate pair emoji and keys shadowing built-in prototype methods define own data properties
    const validEmoji = parseYamlSubset(
      'label: "hello \ud83d\ude80"\ntoString: custom\nitems:\n  - id: a\n    val: 1\n    hasOwnProperty: safe\n',
      CEG_LIMITS
    );
    assert.equal(validEmoji.ok, true);
    assert.equal(validEmoji.value.label, 'hello \ud83d\ude80');
    assert.deepEqual(
      Object.getOwnPropertyDescriptor(validEmoji.value, 'toString'),
      {
        value: 'custom',
        writable: true,
        enumerable: true,
        configurable: true,
      }
    );
    assert.deepEqual(
      Object.getOwnPropertyDescriptor(validEmoji.value.items[0], 'val'),
      { value: 1, writable: true, enumerable: true, configurable: true }
    );
    assert.deepEqual(
      Object.getOwnPropertyDescriptor(
        validEmoji.value.items[0],
        'hasOwnProperty'
      ),
      { value: 'safe', writable: true, enumerable: true, configurable: true }
    );

    // Prototype-pollution keys fail closed as CEG_PARSE
    for (const badKey of ['__proto__', 'prototype', 'constructor']) {
      const res = parseYamlSubset(`${badKey}: 1\n`, CEG_LIMITS);
      assert.equal(res.ok, false);
      assert.equal(res.diagnostics[0].code, 'CEG_PARSE');
    }

    // Stripped exotic limits objects & inherited limits fail closed as CEG_LIMIT_EXCEEDED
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
      for (const [label, exoticLimits] of makeExoticSamples(CEG_LIMITS)) {
        const res = parseYamlSubset('a: 1\n', exoticLimits);
        assert.equal(
          res.ok,
          false,
          `expected exotic limits rejection for ${label}`
        );
        assert.equal(res.diagnostics[0].code, 'CEG_LIMIT_EXCEEDED');
      }
    } finally {
      if (origLimitDesc) {
        Object.defineProperty(Error, 'stackTraceLimit', origLimitDesc);
      }
    }

    const inheritedLimits = Object.create(CEG_LIMITS);
    const inheritedRes = parseYamlSubset('a: 1\n', inheritedLimits);
    assert.equal(inheritedRes.ok, false);
    assert.equal(inheritedRes.diagnostics[0].code, 'CEG_LIMIT_EXCEEDED');

    // Local prototype carrying throwing getter/setter accessors fails closed without invoking accessors
    let localAccessorHit = false;
    const localLimitsProto = Object.create(null);
    Object.defineProperty(localLimitsProto, 'val', {
      configurable: true,
      enumerable: true,
      get() {
        localAccessorHit = true;
        throw new Error('local prototype val getter invoked');
      },
      set() {
        localAccessorHit = true;
        throw new Error('local prototype val setter invoked');
      },
    });
    Object.defineProperty(localLimitsProto, 'maxSourceBytes', {
      configurable: true,
      enumerable: true,
      get() {
        localAccessorHit = true;
        throw new Error('local prototype maxSourceBytes getter invoked');
      },
      set() {
        localAccessorHit = true;
        throw new Error('local prototype maxSourceBytes setter invoked');
      },
    });
    const localProtoLimits = Object.create(localLimitsProto);
    const localProtoRes = parseYamlSubset('a: 1\n', localProtoLimits);
    assert.equal(localProtoRes.ok, false);
    assert.equal(localProtoRes.diagnostics[0].code, 'CEG_LIMIT_EXCEEDED');
    assert.equal(localAccessorHit, false);

    // Local prototype with own-shadowed limits is still rejected without invoking prototype accessors
    const shadowedLimits = Object.create(localLimitsProto);
    for (const [k, v] of Object.entries(CEG_LIMITS)) {
      Object.defineProperty(shadowedLimits, k, {
        value: v,
        writable: true,
        enumerable: true,
        configurable: true,
      });
    }
    const shadowedRes = parseYamlSubset('a: 1\n', shadowedLimits);
    assert.equal(shadowedRes.ok, false);
    assert.equal(shadowedRes.diagnostics[0].code, 'CEG_LIMIT_EXCEEDED');
    assert.equal(localAccessorHit, false);

    // Stateful Proxy limits must not be cached across calls
    let flipProto = false;
    const statefulLimits = new Proxy(
      { ...CEG_LIMITS },
      {
        getPrototypeOf() {
          return flipProto ? Date.prototype : Object.prototype;
        },
      }
    );
    assert.equal(parseYamlSubset('a: 1\n', statefulLimits).ok, true);
    flipProto = true;
    assert.equal(parseYamlSubset('a: 1\n', statefulLimits).ok, false);

    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
