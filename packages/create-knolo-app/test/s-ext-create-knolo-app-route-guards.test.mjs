import assert from 'node:assert/strict';
import test from 'node:test';
import { POST, truncateSnippet } from '../template/app/api/chat/route.js';

test('truncateSnippet handles non-strings, invalid limits, and UTF-16 surrogate pairs cleanly', () => {
  assert.equal(truncateSnippet(null, 10), '');
  assert.equal(truncateSnippet('hello', 0), '');
  assert.equal(truncateSnippet('hello', -5), '');
  assert.equal(truncateSnippet('hello', Number.NaN), '');
  assert.equal(truncateSnippet('a\u{1F680}b', 2), 'a');
  assert.equal(truncateSnippet('a\u{1F680}b', 3), 'a\u{1F680}');
});

test('POST rejects malformed requests, oversized messages, NUL/lone surrogates, inherited fields, and exotic bodies', async () => {
  const resNull = await POST(null);
  assert.equal(resNull.status, 400);

  const resBadJson = await POST({
    async json() {
      throw new SyntaxError('bad');
    },
  });
  assert.equal(resBadJson.status, 400);

  const inheritedBody = Object.create({ message: 'leaked' });
  const resInherited = await POST({ async json() { return inheritedBody; } });
  assert.equal(resInherited.status, 400);

  const strippedError = Object.assign(
    Object.setPrototypeOf(new Error('x'), null),
    { message: 'ok' }
  );
  const tagSpoofedError = Object.assign(
    Object.defineProperty(
      Object.setPrototypeOf(new Error('y'), null),
      Symbol.toStringTag,
      { value: 'Object', configurable: true }
    ),
    { message: 'ok' }
  );
  const { proxy: revokedBody, revoke: revokeBody } = Proxy.revocable(
    { message: 'ok' },
    {}
  );
  revokeBody();
  const strippedWeakRef = Object.assign(
    Object.setPrototypeOf(new WeakRef({}), null),
    { message: 'ok' }
  );
  const strippedRegistry = Object.assign(
    Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
    { message: 'ok' }
  );
  const strippedPromise = Object.assign(
    Object.setPrototypeOf(Promise.resolve(1), null),
    { message: 'ok' }
  );
  for (const exotic of [
    strippedError,
    tagSpoofedError,
    Object.assign(new Date(), { message: 'ok' }),
    revokedBody,
    strippedWeakRef,
    strippedRegistry,
    strippedPromise,
  ]) {
    const res = await POST({ async json() { return exotic; } });
    assert.equal(res.status, 400);
  }

  for (const badMsg of [
    'hello\0world',
    'bad\uD800surrogate',
    'bad\uDC00surrogate',
    'a'.repeat(4097),
  ]) {
    const res = await POST({ async json() { return { message: badMsg }; } });
    assert.equal(res.status, 400);
  }
});
