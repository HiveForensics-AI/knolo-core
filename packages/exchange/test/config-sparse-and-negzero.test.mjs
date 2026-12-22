import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import test from 'node:test';
import { loadExchangeConfig } from '../dist/config.js';

function withTempConfig(configObj, fn) {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-exchange-cfg-'));
  try {
    const file = path.join(dir, 'exchange.json');
    writeFileSync(file, JSON.stringify(configObj));
    return fn(file);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function validConfig(overrides = {}) {
  return {
    identity: {
      principal: 'agent:alice',
      keyId: 'k1',
      privateKeyPath: 'priv.pem',
      keyringPath: 'keyring.json',
    },
    listen: '127.0.0.1:8443',
    tls: { cert: 'cert.pem', key: 'key.pem' },
    store: 'store',
    peers: {},
    policy: {
      adopt: 'deny',
      receive: {
        kinds: ['knowledge-image'],
        senders: ['agent:bob'],
        namespaces: ['default'],
        maxBytes: 1024,
      },
    },
    ...overrides,
  };
}

test('loadExchangeConfig rejects leading-zero ports while accepting port 0 and canonical ports', () => {
  withTempConfig(validConfig({ listen: '127.0.0.1:0' }), (file) => {
    assert.equal(loadExchangeConfig(file).listen.port, 0);
  });

  for (const badListen of ['127.0.0.1:00', '127.0.0.1:08443', '::1:001']) {
    withTempConfig(validConfig({ listen: badListen }), (file) => {
      assert.throws(() => loadExchangeConfig(file), /listen/);
    });
  }
});
