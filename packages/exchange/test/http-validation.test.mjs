import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import test from 'node:test';
import { headerValue, httpsJson, readLimitedBody } from '../dist/http.js';

test('httpsJson rejects non-https URLs, embedded credentials, and control characters', async () => {
  await assert.rejects(
    () => httpsJson('http://127.0.0.1:8443/offer', { method: 'GET' }),
    /must use https/
  );
  await assert.rejects(
    () =>
      httpsJson('https://user:pass@127.0.0.1:8443/offer', { method: 'GET' }),
    /without embedded credentials/
  );
  await assert.rejects(
    () => httpsJson('https://127.0.0.1:8443/offer\r\n', { method: 'GET' }),
    /valid https URL/
  );
});

test('httpsJson rejects an idle timeout that Node timers cannot honor', async () => {
  // Node fires a delay above 2^31 - 1 after 1 ms.
  for (const idleTimeoutMs of [0, 1.5, 2 ** 31]) {
    await assert.rejects(
      () =>
        httpsJson('https://127.0.0.1:9/offer', {
          method: 'GET',
          idleTimeoutMs,
        }),
      /idleTimeoutMs must be an integer from 1 to 2147483647/
    );
  }
});

test('readLimitedBody rejects non-positive/non-safe-integer limits and still reads valid bodies', async () => {
  for (const badLimit of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, 1.5]) {
    const stream = Readable.from([Buffer.from('abc')]);
    await assert.rejects(
      () => readLimitedBody(stream, badLimit),
      /positive safe integer/
    );
  }

  const okStream = Readable.from([Buffer.from('hello')]);
  const body = await readLimitedBody(okStream, 16);
  assert.equal(Buffer.from(body).toString('utf8'), 'hello');
});

test('headerValue ignores Object.prototype properties and returns own headers', () => {
  assert.equal(headerValue({}, 'toString'), undefined);
  assert.equal(headerValue({}, 'constructor'), undefined);
  assert.equal(headerValue(null, 'content-type'), undefined);
  assert.equal(
    headerValue({ 'content-type': 'application/cbor' }, 'Content-Type'),
    'application/cbor'
  );
});
