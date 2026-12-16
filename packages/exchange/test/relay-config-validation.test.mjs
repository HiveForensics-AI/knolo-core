import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import test from 'node:test';
import { loadRelayConfig } from '../dist/index.js';

function baseRelayConfig(overrides = {}) {
  return {
    listen: '127.0.0.1:8444',
    tls: { cert: './cert.pem', key: './key.pem' },
    store: './relay-store',
    maxBytes: 1024,
    retentionMs: 0,
    senders: ['agent-a-1'],
    ...overrides,
  };
}

test('loadRelayConfig rejects blank/NUL paths and ignores inherited prototype fields', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-relay-val-'));
  try {
    // Reject non-string, blank, and NUL-byte configPath before resolving cwd.
    for (const badPath of ['', '   ', 'relay\0.json', null, 123]) {
      assert.throws(() => loadRelayConfig(badPath), /configPath must be/i);
    }

    // Reject whitespace-only and NUL-byte values for store, tls.cert, and tls.key.
    const badConfigs = [
      baseRelayConfig({ store: '   ' }),
      baseRelayConfig({ store: 'relay\0store' }),
      baseRelayConfig({ tls: { cert: '   ', key: './key.pem' } }),
      baseRelayConfig({ tls: { cert: './cert.pem', key: 'key\0.pem' } }),
    ];
    for (const [i, cfg] of badConfigs.entries()) {
      const file = path.join(dir, `bad-${i}.json`);
      writeFileSync(file, JSON.stringify(cfg), 'utf8');
      assert.throws(() => loadRelayConfig(file), /must be a non-empty string/i);
    }

    // Inherited Object.prototype fields must not satisfy missing config properties.
    const missingSenders = baseRelayConfig();
    delete missingSenders.senders;
    const protoFile = path.join(dir, 'missing-senders.json');
    writeFileSync(protoFile, JSON.stringify(missingSenders), 'utf8');
    Object.defineProperty(Object.prototype, 'senders', {
      value: ['injected-key'],
      configurable: true,
      writable: true,
    });
    try {
      assert.throws(() => loadRelayConfig(protoFile), /senders must be/i);
    } finally {
      delete Object.prototype.senders;
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
