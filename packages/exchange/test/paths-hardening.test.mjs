import assert from 'node:assert/strict';
import * as path from 'node:path';
import test from 'node:test';
import {
  contentCachePath,
  endpointPath,
  knoloHome,
  offerClaimPath,
  partialPath,
  receiptPath,
} from '../dist/paths.js';

const HEX64 = 'a'.repeat(64);
const OFFER_ID = `sha256-${HEX64}`;

test('knoloHome trims whitespace-padded KNOLO_HOME and rejects NUL bytes or blank fallback home', () => {
  const customDir = path.resolve('/tmp/knolo-custom-home');
  assert.equal(
    knoloHome({ KNOLO_HOME: `  ${customDir}  ` }, '/tmp/fallback-home'),
    customDir
  );

  assert.throws(
    () => knoloHome({ KNOLO_HOME: '/tmp/bad\0home' }, '/tmp/fallback-home'),
    /KNOLO_HOME/i
  );

  for (const badHome of ['', '   ', '/tmp/bad\0home', null, 123]) {
    assert.throws(() => knoloHome({}, badHome), /home directory/i);
  }
});

test('exchange path helpers reject blank, non-string, or NUL-byte base directories', () => {
  for (const badDir of ['', '   ', '/tmp/bad\0dir', null, undefined, 42]) {
    assert.throws(() => contentCachePath(badDir, HEX64), /home directory/i);
    assert.throws(() => receiptPath(badDir, OFFER_ID), /home directory/i);
    assert.throws(() => partialPath(badDir, OFFER_ID), /home directory/i);
    assert.throws(() => offerClaimPath(badDir, OFFER_ID), /home directory/i);
    assert.throws(() => endpointPath(badDir), /store directory/i);
  }
});
