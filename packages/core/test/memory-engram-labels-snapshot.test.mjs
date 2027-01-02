import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeMemoryInput } from '../dist/index.js';

test('normalizeMemoryInput snapshots labels once to prevent TOCTOU swaps, length mutation, O(1) sparse DoS, and revoked Proxies', () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    let reads = 0;
    const labels = [];
    Object.defineProperty(labels, '0', {
      enumerable: true,
      configurable: true,
      get() {
        reads += 1;
        return reads === 1 ? 'safe.tag' : 'injected.tag';
      },
    });
    labels.length = 1;

    const engram = normalizeMemoryInput({
      kind: 'note',
      text: 'Check TOCTOU snapshot',
      labels,
    });
    assert.equal(reads, 1);
    assert.deepEqual(engram.labels, ['safe.tag']);

    const shrinking = [];
    Object.defineProperty(shrinking, '0', {
      enumerable: true,
      configurable: true,
      get() {
        shrinking.length = 0;
        return 'safe.tag';
      },
    });
    shrinking.length = 1;
    assert.throws(
      () =>
        normalizeMemoryInput({
          kind: 'note',
          text: 'Mutated length',
          labels: shrinking,
        }),
      /length changed/
    );

    const hugeSparse = [];
    hugeSparse[10_000_000] = 'safe.tag';
    assert.throws(
      () =>
        normalizeMemoryInput({
          kind: 'note',
          text: 'Huge sparse',
          labels: hugeSparse,
        }),
      /Memory labels must be strings/
    );

    let mutLenReads = 0;
    const mutLen = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') {
          mutLenReads += 1;
          return mutLenReads === 1 ? 0 : -0;
        }
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.throws(
      () =>
        normalizeMemoryInput({
          kind: 'note',
          text: 'Mutated -0 length',
          labels: mutLen,
        }),
      /length changed/
    );

    const { proxy: revokedLabels, revoke: revokeLabels } = Proxy.revocable(
      ['a'],
      {}
    );
    revokeLabels();
    assert.throws(
      () =>
        normalizeMemoryInput({
          kind: 'note',
          text: 'Revoked labels',
          labels: revokedLabels,
        }),
      /Memory labels must be/
    );

    // Reject prototype-stripped/tag-spoofed exotic built-ins, WebIDL/Intl/iterators, and revoked Proxies without structuredClone.
    const props = { kind: 'note', text: 'hello' };
    const strippedErr = Object.assign(new Error('x'), props);
    Object.defineProperty(strippedErr, Symbol.toStringTag, {
      value: 'Object',
      configurable: true,
    });
    Object.setPrototypeOf(strippedErr, null);
    const rejectedPromise = Promise.reject(new Error('silent'));
    rejectedPromise.catch(() => {});
    const stickyRe = /abc/g;
    stickyRe.lastIndex = 2;
    const { proxy: revokedProxy, revoke } = Proxy.revocable({ ...props }, {});
    revoke();

    for (const exotic of [
      strippedErr,
      Object.setPrototypeOf(Object.assign(new WeakRef({}), props), null),
      Object.setPrototypeOf(
        Object.assign(new FinalizationRegistry(() => {}), props),
        null
      ),
      Object.setPrototypeOf(Object.assign(Promise.resolve(1), props), null),
      Object.setPrototypeOf(Object.assign(rejectedPromise, props), null),
      Object.setPrototypeOf(Object.assign(stickyRe, props), null),
      Object.setPrototypeOf(
        Object.assign(new URL('https://example.com'), props),
        null
      ),
      Object.setPrototypeOf(Object.assign(new DOMException('x'), props), null),
      Object.setPrototypeOf(Object.assign(new EventTarget(), props), null),
      Object.setPrototypeOf(Object.assign(new Headers(), props), null),
      Object.setPrototypeOf(Object.assign(new FormData(), props), null),
      Object.setPrototypeOf(Object.assign(new Response(), props), null),
      Object.setPrototypeOf(
        Object.assign(new Request('https://example.invalid'), props),
        null
      ),
      Object.setPrototypeOf(Object.assign(new WritableStream(), props), null),
      Object.setPrototypeOf(Object.assign(new TransformStream(), props), null),
      Object.setPrototypeOf(Object.assign(new Map().entries(), props), null),
      Object.setPrototypeOf(Object.assign(new Set().values(), props), null),
      Object.setPrototypeOf(Object.assign((function* () {})(), props), null),
      Object.setPrototypeOf(Object.assign([][Symbol.iterator](), props), null),
      Object.setPrototypeOf(Object.assign(''[Symbol.iterator](), props), null),
      Object.setPrototypeOf(Object.assign('a'.matchAll(/a/g), props), null),
      Object.setPrototypeOf(Object.assign(new Intl.PluralRules(), props), null),
      Object.setPrototypeOf(
        Object.assign(new Intl.RelativeTimeFormat(), props),
        null
      ),
      Object.setPrototypeOf(Object.assign(new Intl.ListFormat(), props), null),
      Object.setPrototypeOf(Object.assign(new Intl.Segmenter(), props), null),
      Object.setPrototypeOf(
        Object.assign(
          new Intl.DisplayNames(['en'], { type: 'language' }),
          props
        ),
        null
      ),
      Object.setPrototypeOf(Object.assign(new Intl.Locale('en'), props), null),
      revokedProxy,
      ...(typeof process?.getBuiltinModule === 'function'
        ? [
            Object.setPrototypeOf(
              Object.assign((async function* () {})(), props),
              null
            ),
          ]
        : []),
    ]) {
      assert.throws(
        () => normalizeMemoryInput(exotic),
        /Memory input must be an object/
      );
    }
    assert.equal(stickyRe.lastIndex, 2);

    assert.throws(
      () =>
        normalizeMemoryInput({
          get kind() {
            throw new Error('getter boom');
          },
          text: 'hello',
        }),
      /Memory input must be an object/
    );
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
