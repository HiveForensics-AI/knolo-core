import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import test from 'node:test';
import { loadExchangeConfig } from '../dist/index.js';

function baseConfig(overrides = {}) {
  return {
    identity: {
      principal: 'agent-a',
      keyId: 'agent-a-1',
      privateKeyPath: './key.pem',
      keyringPath: './keyring.json',
    },
    listen: '127.0.0.1:8443',
    tls: {
      cert: './cert.pem',
      key: './key.pem',
    },
    store: './store',
    peers: {},
    policy: {
      receive: {
        senders: ['agent-b'],
        kinds: ['knowledge-image'],
        maxBytes: 1024,
        namespaces: ['default'],
      },
      adopt: 'deny',
    },
    ...overrides,
  };
}

test('loadExchangeConfig enforces fatal UTF-8, supports UTF-8 BOM, and rejects whitespace-only adminToken', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-exchange-cfg-'));
  try {
    // Valid config with UTF-8 BOM still loads cleanly.
    const bomPath = path.join(dir, 'bom.json');
    writeFileSync(
      bomPath,
      Buffer.concat([
        Buffer.from([0xef, 0xbb, 0xbf]),
        Buffer.from(JSON.stringify(baseConfig()), 'utf8'),
      ])
    );
    const loaded = loadExchangeConfig(bomPath);
    assert.equal(loaded.identity.principal, 'agent-a');

    // Invalid UTF-8 byte inside a JSON string fails closed.
    const badUtf8Path = path.join(dir, 'bad-utf8.json');
    const raw = Buffer.from(JSON.stringify(baseConfig()), 'utf8');
    const idx = raw.indexOf(Buffer.from('default'));
    assert.ok(idx >= 0);
    const corrupt = Buffer.from(raw);
    corrupt[idx] = 0xff;
    writeFileSync(badUtf8Path, corrupt);
    assert.throws(() => loadExchangeConfig(badUtf8Path));

    // Whitespace-only adminToken fails closed (cannot satisfy non-loopback listen).
    const blankTokenPath = path.join(dir, 'blank-token.json');
    writeFileSync(
      blankTokenPath,
      JSON.stringify(
        baseConfig({ listen: '0.0.0.0:8443', adminToken: '   ' })
      ),
      'utf8'
    );
    assert.throws(
      () => loadExchangeConfig(blankTokenPath),
      /adminToken must be non-empty/i
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
