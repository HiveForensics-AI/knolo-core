import assert from 'node:assert/strict';
import test from 'node:test';
import {
  constantTimeBearerMatch,
  parseRange,
  startExchangeServer,
} from '../dist/server.js';

test('parseRange rejects invalid sizes, multi-element Range arrays, and non-string headers', () => {
  assert.deepEqual(parseRange(undefined, 10), { start: 0, end: 9 });
  assert.deepEqual(parseRange(['bytes=0-3'], 10), { start: 0, end: 3 });

  for (const badSize of [0, -1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => parseRange(undefined, badSize), /range is malformed/);
  }
  assert.throws(
    () => parseRange(['bytes=0-3', 'bytes=4-7'], 10),
    /range is malformed/
  );
  assert.throws(() => parseRange([], 10), /range is malformed/);
  assert.throws(() => parseRange(123, 10), /range is malformed/);
});

test('constantTimeBearerMatch requires non-blank string tokens and matches exact Bearer header', () => {
  assert.equal(constantTimeBearerMatch('Bearer s3cr3t', 's3cr3t'), true);
  assert.equal(constantTimeBearerMatch('Bearer wrong', 's3cr3t'), false);
  assert.equal(constantTimeBearerMatch('Bearer   ', '   '), false);
  assert.equal(constantTimeBearerMatch('Bearer token', ''), false);
  assert.equal(constantTimeBearerMatch(undefined, 's3cr3t'), false);
  assert.equal(constantTimeBearerMatch('Bearer s3cr3t', 123), false);
});

test('startExchangeServer validates options and non-loopback adminToken before binding', async () => {
  const dummyConfig = {
    listen: { host: '127.0.0.1', port: 0 },
  };
  await assert.rejects(
    () => startExchangeServer(dummyConfig, null),
    /options must be an object/
  );
  await assert.rejects(
    () => startExchangeServer(dummyConfig, { truncateAfter: 0 }),
    /truncateAfter/
  );
  await assert.rejects(
    () => startExchangeServer(dummyConfig, { truncateAfter: -1 }),
    /truncateAfter/
  );
  await assert.rejects(
    () => startExchangeServer(dummyConfig, { now: 'bad' }),
    /now option must be a function/
  );
  await assert.rejects(
    () => startExchangeServer(dummyConfig, { homeDir: '   ' }),
    /homeDir/
  );
  await assert.rejects(
    () =>
      startExchangeServer({
        listen: { host: '0.0.0.0', port: 0 },
        adminToken: '   ',
      }),
    /requires adminToken/
  );
});
