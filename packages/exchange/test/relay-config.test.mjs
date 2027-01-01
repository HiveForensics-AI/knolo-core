import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import test from 'node:test';
import { loadRelayConfig } from '../dist/index.js';

function baseRelayConfig(overrides = {}) {
  return {
    listen: '127.0.0.1:8444',
    tls: {
      cert: './cert.pem',
      key: './key.pem',
    },
    store: './relay-store',
    maxBytes: 1024,
    retentionMs: 0,
    senders: ['agent-a-1'],
    ...overrides,
  };
}

test('loadRelayConfig supports UTF-8 BOM, rejects invalid UTF-8 bytes, and rejects -0 retentionMs', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-relay-cfg-'));
  try {
    // Valid relay config with UTF-8 BOM loads cleanly.
    const bomPath = path.join(dir, 'bom.json');
    writeFileSync(
      bomPath,
      Buffer.concat([
        Buffer.from([0xef, 0xbb, 0xbf]),
        Buffer.from(JSON.stringify(baseRelayConfig()), 'utf8'),
      ])
    );
    const loaded = loadRelayConfig(bomPath);
    assert.deepEqual(loaded.senders, ['agent-a-1']);
    assert.equal(loaded.retentionMs, 0);

    // Invalid UTF-8 byte inside JSON string fails closed.
    const badUtf8Path = path.join(dir, 'bad-utf8.json');
    const raw = Buffer.from(JSON.stringify(baseRelayConfig()), 'utf8');
    const idx = raw.indexOf(Buffer.from('relay-store'));
    assert.ok(idx >= 0);
    const corrupt = Buffer.from(raw);
    corrupt[idx] = 0xff;
    writeFileSync(badUtf8Path, corrupt);
    assert.throws(() => loadRelayConfig(badUtf8Path));

    // Negative zero retentionMs fails closed.
    const negZeroPath = path.join(dir, 'neg-zero.json');
    writeFileSync(
      negZeroPath,
      JSON.stringify(baseRelayConfig()).replace('"retentionMs":0', '"retentionMs":-0'),
      'utf8'
    );
    assert.throws(
      () => loadRelayConfig(negZeroPath),
      /integer of at least 0/i
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
