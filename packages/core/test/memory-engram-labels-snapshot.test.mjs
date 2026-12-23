import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeMemoryInput } from '../dist/index.js';

test('normalizeMemoryInput snapshots labels once to prevent TOCTOU getter swaps', () => {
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

  // Reject prototype-stripped/tag-spoofed exotic built-ins and revoked Proxies without structuredClone.
  const strippedErr = Object.assign(new Error('x'), {
    kind: 'note',
    text: 'hello',
  });
  Object.defineProperty(strippedErr, Symbol.toStringTag, {
    value: 'Object',
    configurable: true,
  });
  Object.setPrototypeOf(strippedErr, null);
  const strippedWeakRef = Object.setPrototypeOf(
    Object.assign(new WeakRef({}), { kind: 'note', text: 'hello' }),
    null
  );
  const strippedRegistry = Object.setPrototypeOf(
    Object.assign(new FinalizationRegistry(() => {}), {
      kind: 'note',
      text: 'hello',
    }),
    null
  );
  const strippedPromise = Object.setPrototypeOf(
    Object.assign(Promise.resolve(1), { kind: 'note', text: 'hello' }),
    null
  );
  const rejectedPromise = Promise.reject(new Error('silent'));
  rejectedPromise.catch(() => {});
  const strippedRejected = Object.setPrototypeOf(
    Object.assign(rejectedPromise, { kind: 'note', text: 'hello' }),
    null
  );
  const { proxy: revokedProxy, revoke } = Proxy.revocable(
    { kind: 'note', text: 'hello' },
    {}
  );
  revoke();
  for (const exotic of [
    strippedErr,
    strippedWeakRef,
    strippedRegistry,
    strippedPromise,
    strippedRejected,
    revokedProxy,
  ]) {
    assert.throws(
      () => normalizeMemoryInput(exotic),
      /Memory input must be an object/
    );
  }
});
