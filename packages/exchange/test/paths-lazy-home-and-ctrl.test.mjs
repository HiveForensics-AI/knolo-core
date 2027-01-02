import assert from 'node:assert/strict';
import * as path from 'node:path';
import test from 'node:test';
import {
  contentCachePath,
  endpointPath,
  knoloHome,
  receiptPath,
} from '../dist/paths.js';

const HEX64 = 'b'.repeat(64);
const OFFER_ID = `sha256-${HEX64}`;

test('exchange path helpers reject C1 control characters (NEL, CSI) while keeping astral Unicode', () => {
  for (const bad of [
    '/tmp/home\u0085dir',
    '/tmp/home\u009b31mdir',
    '/tmp/home\u0080dir',
  ]) {
    assert.throws(
      () => contentCachePath(bad, HEX64),
      /Malformed V5 exchange home directory/
    );
    assert.throws(
      () => receiptPath(bad, OFFER_ID),
      /Malformed V5 exchange home directory/
    );
    assert.throws(
      () => endpointPath(bad),
      /Malformed V5 exchange store directory/
    );
    assert.throws(
      () => knoloHome({ KNOLO_HOME: bad }, '/tmp/home'),
      /Malformed V5 exchange KNOLO_HOME/
    );
  }

  assert.equal(
    endpointPath('/tmp/knolo-\uD83D\uDE80'),
    path.join('/tmp/knolo-\uD83D\uDE80', 'endpoint.json')
  );
});

test('knoloHome fails closed on revoked Proxy env and throwing KNOLO_HOME getter', () => {
  const { proxy, revoke } = Proxy.revocable({ KNOLO_HOME: '/tmp/ok' }, {});
  revoke();
  assert.throws(
    () => knoloHome(proxy, '/tmp/home'),
    /Malformed V5 exchange env/
  );

  const throwingEnv = {
    get KNOLO_HOME() {
      throw new TypeError('env-boom');
    },
  };
  assert.throws(
    () => knoloHome(throwingEnv, '/tmp/home'),
    /Malformed V5 exchange KNOLO_HOME/
  );

  assert.equal(
    knoloHome({ KNOLO_HOME: '  /tmp/custom-knolo  ' }),
    path.resolve('/tmp/custom-knolo')
  );
});
