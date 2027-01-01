import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { startExchangeServer } from '../dist/server.js';

function reparent(value, proto, props = {}) {
  Object.setPrototypeOf(value, proto);
  return Object.assign(value, props);
}

test('startExchangeServer rejects exotic built-in options and revoked proxies', async () => {
  const dummyConfig = {
    listen: { host: '127.0.0.1', port: 0 },
  };
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();

  for (const badOpts of [
    reparent(new WeakRef({}), Object.prototype),
    reparent(new FinalizationRegistry(() => {}), null),
    reparent(new Date(), Object.prototype),
    reparent(new Map(), null),
    reparent(Promise.resolve(), null),
    vm.runInNewContext('Object.setPrototypeOf(new WeakRef({}), null)'),
    revoked.proxy,
  ]) {
    await assert.rejects(
      () => startExchangeServer(dummyConfig, badOpts),
      /V5 exchange server options must be an object/
    );
  }
});
