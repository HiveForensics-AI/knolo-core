import assert from 'node:assert/strict';
import test from 'node:test';
import { makeContextPatch } from '../dist/index.js';

function makeExotics(fields) {
  const strippedError = Object.assign(Object.setPrototypeOf(new Error('x'), null), fields);
  const tagSpoofedError = Object.defineProperty(
    Object.assign(Object.setPrototypeOf(new Error('x'), null), fields),
    Symbol.toStringTag,
    { value: 'Object', configurable: true }
  );
  const argsObj = (function () {
    return Object.assign(arguments, fields);
  })();
  const strippedWeakRef = Object.assign(Object.setPrototypeOf(new WeakRef({}), null), fields);
  const strippedFR = Object.assign(
    Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
    fields
  );
  const revoked = Proxy.revocable({ ...fields }, {});
  revoked.revoke();
  return [strippedError, tagSpoofedError, argsObj, strippedWeakRef, strippedFR, revoked.proxy];
}

test('makeContextPatch rejects prototype-stripped Errors, WeakRef/FinalizationRegistry, arguments, and revoked proxies', () => {
  const validHit = { text: 'First sentence. Second sentence.', source: 'doc-1' };
  for (const badOpts of makeExotics({ budget: 'small' })) {
    assert.throws(() => makeContextPatch([validHit], badOpts), TypeError);
  }
  for (const badHit of makeExotics(validHit)) {
    assert.throws(() => makeContextPatch([badHit]), TypeError);
  }
  const revokedHits = Proxy.revocable([validHit], {});
  revokedHits.revoke();
  assert.throws(() => makeContextPatch(revokedHits.proxy), TypeError);
});

test('makeContextPatch detects immediate mid-hit hits.length mutation and sparse local-prototype holes', () => {
  const hits = [{ text: 'hello world' }];
  Object.defineProperty(hits[0], 'text', {
    enumerable: true,
    get() {
      hits.length = 0;
      return 'hello world';
    },
  });
  assert.throws(() => makeContextPatch(hits), /mutated/i);

  const localProto = Object.create(Array.prototype);
  localProto[1] = { text: 'leaked' };
  const sparse = Object.setPrototypeOf([{ text: 'ok' }, ,], localProto);
  assert.throws(() => makeContextPatch(sparse), /sparse/i);

  const valid = makeContextPatch([{ text: 'A valid sentence here. More text.' }], {
    budget: 'mini',
  });
  assert.equal(valid.snippets.length, 1);
  assert.equal(valid.background[0], 'A valid sentence here.');
});
