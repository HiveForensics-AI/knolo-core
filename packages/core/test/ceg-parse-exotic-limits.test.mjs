import assert from 'node:assert/strict';
import test from 'node:test';
import {
  parseAuthoringDocument,
  parseCegSource,
} from '../dist/experimental/kar/authoring/index.js';

function withPrototype(value, proto) {
  Object.setPrototypeOf(value, proto);
  return value;
}

function makeArguments() {
  return arguments;
}

test('parseAuthoringDocument and parseCegSource reject prototype-stripped built-ins and exotic objects as limits', () => {
  const rejectedPromise = Promise.reject(new Error('rejected'));
  rejectedPromise.catch(() => {});

  const spoofedTagError = withPrototype(new Error('spoofed'), null);
  Object.defineProperty(spoofedTagError, Symbol.toStringTag, {
    value: 'Object',
    configurable: true,
  });

  const revocable = Proxy.revocable({}, {});
  revocable.revoke();

  const exoticCandidates = [
    withPrototype(new Error('null-proto error'), null),
    withPrototype(new Error('obj-proto error'), Object.prototype),
    spoofedTagError,
    withPrototype(new Date(0), null),
    withPrototype(new Date(0), Object.prototype),
    withPrototype(/pattern/, null),
    withPrototype(new Map(), null),
    withPrototype(new Set(), null),
    withPrototype(new WeakMap(), null),
    withPrototype(new WeakSet(), null),
    withPrototype(Promise.resolve(1), null),
    withPrototype(rejectedPromise, Object.prototype),
    withPrototype(new WeakRef({}), null),
    withPrototype(new FinalizationRegistry(() => {}), null),
    withPrototype(new ArrayBuffer(8), null),
    withPrototype(new DataView(new ArrayBuffer(8)), null),
    withPrototype(new Uint8Array(4), null),
    withPrototype(new String(''), null),
    withPrototype(new Number(1), null),
    withPrototype(new Boolean(true), null),
    withPrototype(Object(Symbol('s')), null),
    withPrototype(Object(1n), null),
    withPrototype(makeArguments(), null),
    withPrototype(makeArguments(), Object.prototype),
    { [Symbol.toStringTag]: 'Error' },
    {
      get [Symbol.toStringTag]() {
        throw new Error('tag getter boom');
      },
    },
    revocable.proxy,
  ];

  if (typeof SharedArrayBuffer === 'function') {
    exoticCandidates.push(withPrototype(new SharedArrayBuffer(8), null));
  }

  for (const badLimits of exoticCandidates) {
    const doc = parseAuthoringDocument('{"a":1}', badLimits);
    assert.equal(doc.ok, false);
    assert.equal(doc.diagnostics[0].code, 'CEG_LIMIT_INVALID');
    assert.equal(
      doc.diagnostics[0].message,
      'CEG limits must be a plain object.'
    );

    const src = parseCegSource('{"format":"ceg-source-1"}', badLimits);
    assert.equal(src.ok, false);
    assert.equal(src.diagnostics[0].code, 'CEG_LIMIT_INVALID');
    assert.equal(
      src.diagnostics[0].message,
      'CEG limits must be a plain object.'
    );
  }
});

test('parseAuthoringDocument accepts plain and null-prototype limits without cloning ordinary getters', () => {
  let reads = 0;
  const plainWithGetter = {
    get maxSourceBytes() {
      reads += 1;
      return 64;
    },
  };
  const ok = parseAuthoringDocument('{"a":1}', plainWithGetter);
  assert.equal(ok.ok, true);
  assert.equal(reads, 1);

  const nullProto = Object.assign(Object.create(null), { maxSourceBytes: 64 });
  const nullProtoOk = parseAuthoringDocument('{"a":1}', nullProto);
  assert.equal(nullProtoOk.ok, true);
});
