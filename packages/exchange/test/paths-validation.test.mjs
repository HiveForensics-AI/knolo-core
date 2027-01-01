import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import {
  contentCachePath,
  knoloHome,
  offerClaimPath,
  partialPath,
  receiptPath,
} from '../dist/paths.js';

const HEX64 = 'a'.repeat(64);
const DIGEST = `sha256-${HEX64}`;

test('knoloHome ignores blank or inherited KNOLO_HOME values and resolves explicit paths', () => {
  assert.equal(
    knoloHome({ KNOLO_HOME: '   ' }, '/tmp/home'),
    path.join('/tmp/home', '.knolo')
  );
  assert.equal(
    knoloHome(Object.create({ KNOLO_HOME: '/tmp/inherited' }), '/tmp/home'),
    path.join('/tmp/home', '.knolo')
  );
  assert.equal(
    knoloHome({ KNOLO_HOME: '/tmp/custom-knolo' }, '/tmp/home'),
    path.resolve('/tmp/custom-knolo')
  );
});

test('exchange path helpers reject non-string digest values instead of coercing arrays/objects', () => {
  for (const badHex of [[HEX64], { toString: () => HEX64 }, null, 123]) {
    assert.throws(
      () => contentCachePath('/tmp/home', badHex),
      /Malformed V5 exchange sha256/
    );
  }
  for (const badDigest of [[DIGEST], { toString: () => DIGEST }, null, 123]) {
    assert.throws(
      () => receiptPath('/tmp/home', badDigest),
      /Malformed V5 exchange receipt id/
    );
    assert.throws(
      () => partialPath('/tmp/home', badDigest),
      /Malformed V5 exchange offer id/
    );
    assert.throws(
      () => offerClaimPath('/tmp/home', badDigest),
      /Malformed V5 exchange offer id/
    );
  }

  assert.equal(
    contentCachePath('/tmp/home', HEX64),
    path.join('/tmp/home', 'cache', 'sha256', `${HEX64}.knolo`)
  );
  assert.equal(
    receiptPath('/tmp/home', DIGEST),
    path.join('/tmp/home', 'exchange', 'receipts', `${DIGEST}.cbor`)
  );
  assert.equal(
    partialPath('/tmp/home', DIGEST),
    path.join('/tmp/home', 'exchange', 'partial', `${DIGEST}.part`)
  );
  assert.equal(
    offerClaimPath('/tmp/home', DIGEST),
    path.join('/tmp/home', 'exchange', 'claims', DIGEST)
  );
});
