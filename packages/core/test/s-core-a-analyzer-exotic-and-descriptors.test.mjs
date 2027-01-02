import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  analyzerProfileDigest,
  resolveAnalyzerProfile,
} from '../dist/index.js';

test('analyzerProfileDigest rejects prototype-stripped exotics, WebIDL/Intl/iterators, sticky RegExp mutation, forged Object ctors, and revoked proxies', () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const base = resolveAnalyzerProfile();
    const rejected = Promise.reject(new Error('silent'));
    rejected.catch(() => {});
    const stickyRe = /abc/g;
    stickyRe.lastIndex = 2;

    const strippedError = Object.assign(
      Object.setPrototypeOf(new Error('x'), null),
      base
    );
    const tagSpoofedError = Object.defineProperty(
      Object.assign(Object.setPrototypeOf(new Error('x'), null), base),
      Symbol.toStringTag,
      { value: 'Object', configurable: true }
    );
    const customProto = Object.create(null, {
      [Symbol.toStringTag]: { value: 'Object', configurable: true },
    });
    const protoTagError = Object.assign(
      Object.setPrototypeOf(new Error('x'), customProto),
      base
    );
    const forgedProto = Object.create(null);
    function ObjectCtor() {}
    forgedProto.constructor = ObjectCtor;
    ObjectCtor.prototype = forgedProto;
    const forgedObj = Object.assign(Object.create(forgedProto), base);

    const argsObj = (function () {
      return Object.assign(arguments, base);
    })();
    const revoked = Proxy.revocable({ ...base }, {});
    revoked.revoke();

    const badCandidates = [
      strippedError,
      tagSpoofedError,
      protoTagError,
      forgedObj,
      argsObj,
      revoked.proxy,
      Object.assign(Object.setPrototypeOf(new WeakRef({}), null), base),
      Object.assign(
        Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
        base
      ),
      Object.assign(Object.setPrototypeOf(new Map(), null), base),
      Object.assign(Object.setPrototypeOf(rejected, null), base),
      Object.assign(Object.setPrototypeOf(stickyRe, null), base),
      Object.assign(
        Object.setPrototypeOf(new URL('https://example.com'), null),
        base
      ),
      Object.assign(Object.setPrototypeOf(new DOMException('x'), null), base),
      Object.assign(Object.setPrototypeOf(new EventTarget(), null), base),
      Object.assign(Object.setPrototypeOf(new Headers(), null), base),
      Object.assign(Object.setPrototypeOf(new FormData(), null), base),
      Object.assign(Object.setPrototypeOf(new Response(), null), base),
      Object.assign(
        Object.setPrototypeOf(new Request('https://example.invalid'), null),
        base
      ),
      Object.assign(Object.setPrototypeOf(new WritableStream(), null), base),
      Object.assign(Object.setPrototypeOf(new TransformStream(), null), base),
      Object.assign(Object.setPrototypeOf(new Map().entries(), null), base),
      Object.assign(Object.setPrototypeOf(new Set().values(), null), base),
      Object.assign(Object.setPrototypeOf((function* () {})(), null), base),
      Object.assign(Object.setPrototypeOf([][Symbol.iterator](), null), base),
      Object.assign(Object.setPrototypeOf(''[Symbol.iterator](), null), base),
      Object.assign(Object.setPrototypeOf('a'.matchAll(/a/g), null), base),
      Object.assign(Object.setPrototypeOf(new Intl.PluralRules(), null), base),
      Object.assign(
        Object.setPrototypeOf(new Intl.RelativeTimeFormat(), null),
        base
      ),
      Object.assign(Object.setPrototypeOf(new Intl.ListFormat(), null), base),
      Object.assign(Object.setPrototypeOf(new Intl.Segmenter(), null), base),
      Object.assign(
        Object.setPrototypeOf(
          new Intl.DisplayNames(['en'], { type: 'language' }),
          null
        ),
        base
      ),
      Object.assign(Object.setPrototypeOf(new Intl.Locale('en'), null), base),
      ...(typeof process?.getBuiltinModule === 'function'
        ? [
            Object.assign(
              Object.setPrototypeOf((async function* () {})(), null),
              base
            ),
          ]
        : []),
    ];

    for (const bad of badCandidates) {
      assert.throws(
        () => analyzerProfileDigest(bad),
        /Invalid analyzer profile/
      );
    }
    assert.equal(stickyRe.lastIndex, 2);

    // Cross-realm plain object must still succeed and match canonical digest.
    const crossRealm = vm.runInNewContext(`(${JSON.stringify(base)})`);
    assert.equal(
      analyzerProfileDigest(crossRealm),
      analyzerProfileDigest(base)
    );
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('analyzerProfileDigest reads each own property once and handles throwing Proxy traps and getters cleanly', () => {
  const base = resolveAnalyzerProfile();
  let idReads = 0;
  const singleRead = { ...base };
  Object.defineProperty(singleRead, 'id', {
    enumerable: true,
    get() {
      idReads += 1;
      return idReads === 1 ? base.id : 'evil';
    },
  });
  assert.equal(analyzerProfileDigest(singleRead), analyzerProfileDigest(base));
  assert.equal(idReads, 1);

  const throwingKeys = new Proxy(base, {
    ownKeys() {
      throw new Error('trap');
    },
  });
  assert.throws(
    () => analyzerProfileDigest(throwingKeys),
    /Invalid analyzer profile/
  );

  const throwingGetter = { ...base };
  Object.defineProperty(throwingGetter, 'id', {
    enumerable: true,
    get() {
      throw new Error('getter boom');
    },
  });
  assert.throws(
    () => analyzerProfileDigest(throwingGetter),
    /Invalid analyzer profile/
  );
});
