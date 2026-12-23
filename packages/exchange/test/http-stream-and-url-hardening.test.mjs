import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import {
  headerValue,
  httpsJson,
  readLimitedBody,
  tlsServerName,
} from '../dist/http.js';

test('readLimitedBody settles on aborted/closed streams and converts string chunks safely', async () => {
  const closedStream = new EventEmitter();
  closedStream.complete = false;
  closedStream.destroy = () => {};
  const closedPromise = readLimitedBody(closedStream, 64);
  closedStream.emit('close');
  await assert.rejects(closedPromise, /closed unexpectedly/);

  const abortedStream = new EventEmitter();
  abortedStream.complete = false;
  abortedStream.destroy = () => {};
  const abortedPromise = readLimitedBody(abortedStream, 64);
  abortedStream.emit('aborted');
  await assert.rejects(abortedPromise, /was aborted/);

  // UTF-8 multi-byte string chunks are byte-counted and concatenated without crashing.
  const strStream = new EventEmitter();
  strStream.complete = true;
  strStream.destroy = () => {};
  const okPromise = readLimitedBody(strStream, 16);
  strStream.emit('data', 'héllo');
  strStream.emit('end');
  const bytes = await okPromise;
  assert.equal(new TextDecoder().decode(bytes), 'héllo');

  const overStream = new EventEmitter();
  overStream.complete = false;
  overStream.destroy = () => {};
  const overPromise = readLimitedBody(overStream, 4);
  overStream.emit('data', 'héllo'); // 6 UTF-8 bytes > 4
  await assert.rejects(overPromise, /exceeds the size limit/);
});

test('tlsServerName strips brackets before IP check and omits empty hostnames', () => {
  assert.deepEqual(tlsServerName('[::1]'), {});
  assert.deepEqual(tlsServerName('::1'), {});
  assert.deepEqual(tlsServerName('127.0.0.1'), {});
  assert.deepEqual(tlsServerName(''), {});
  assert.deepEqual(tlsServerName('   '), {});
  assert.deepEqual(tlsServerName('peer.example.test'), {
    servername: 'peer.example.test',
  });
});

test('httpsJson rejects whitespace, fragments, empty @ userinfo, and invalid options', async () => {
  for (const badUrl of [
    ' https://peer.example/v1/offers',
    'https://peer.example/v1/offers ',
    'https://peer.example/v1/offers#frag',
    'https://@peer.example/v1/offers',
  ]) {
    await assert.rejects(() => httpsJson(badUrl, { method: 'GET' }));
  }
  await assert.rejects(
    () => httpsJson('https://peer.example/v1/offers', null),
    /options must be an object/
  );
  await assert.rejects(
    () => httpsJson('https://peer.example/v1/offers', { method: 'GET\r\n' }),
    /method is invalid/
  );
  await assert.rejects(
    () =>
      httpsJson('https://peer.example/v1/offers', {
        method: 'GET',
        range: 'bytes=0-1\r\nX: 1',
      }),
    /range header is invalid/
  );
});

test('headerValue rejects array headers and non-string names safely', () => {
  assert.equal(headerValue(['not-a-map'], '0'), undefined);
  assert.equal(headerValue({ accept: 'application/json' }, null), undefined);
  assert.equal(headerValue({ accept: 'application/json' }, 123), undefined);
  assert.equal(headerValue({ accept: 'application/json' }, 'Accept'), 'application/json');
});
