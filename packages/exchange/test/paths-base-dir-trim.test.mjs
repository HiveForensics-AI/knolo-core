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

test('exchange path helpers trim padded base directories like knoloHome trims KNOLO_HOME', () => {
  assert.equal(
    contentCachePath('  /tmp/knolo-home  ', HEX64),
    path.join('/tmp/knolo-home', 'cache', 'sha256', `${HEX64}.knolo`)
  );
  assert.equal(
    receiptPath('\t/tmp/knolo-home ', OFFER_ID),
    path.join('/tmp/knolo-home', 'exchange', 'receipts', `${OFFER_ID}.cbor`)
  );
  assert.equal(
    partialPath(' /tmp/knolo-home', OFFER_ID),
    path.join('/tmp/knolo-home', 'exchange', 'partial', `${OFFER_ID}.part`)
  );
  assert.equal(
    offerClaimPath('/tmp/knolo-home  ', OFFER_ID),
    path.join('/tmp/knolo-home', 'exchange', 'claims', OFFER_ID)
  );
  assert.equal(
    endpointPath('  /tmp/knolo-store\t'),
    path.join('/tmp/knolo-store', 'endpoint.json')
  );
  assert.equal(
    knoloHome({}, '  /tmp/fallback-home  '),
    path.join('/tmp/fallback-home', '.knolo')
  );
});

test('exchange path helpers preserve interior spaces in base directories', () => {
  assert.equal(
    contentCachePath('/tmp/my knolo home', HEX64),
    path.join('/tmp/my knolo home', 'cache', 'sha256', `${HEX64}.knolo`)
  );
});
