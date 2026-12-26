import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import test from 'node:test';
import { loadRelayConfig } from '../dist/relay.js';

function withRelayConfig(listen, fn) {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-relay-cfg-'));
  try {
    const file = path.join(dir, 'relay.json');
    writeFileSync(
      file,
      JSON.stringify({
        listen,
        tls: { cert: 'cert.pem', key: 'key.pem' },
        store: 'store',
        maxBytes: 1024,
        retentionMs: 1000,
        senders: ['key-1'],
      })
    );
    return fn(file);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('loadRelayConfig rejects leading-zero ports while accepting canonical ports', () => {
  withRelayConfig('127.0.0.1:0', (file) => {
    assert.equal(loadRelayConfig(file).listen.port, 0);
  });
  withRelayConfig('127.0.0.1:8443', (file) => {
    assert.equal(loadRelayConfig(file).listen.port, 8443);
  });
  for (const bad of ['127.0.0.1:00', '127.0.0.1:08443', '::1:001']) {
    withRelayConfig(bad, (file) => {
      assert.throws(() => loadRelayConfig(file), /listen/);
    });
  }
});
