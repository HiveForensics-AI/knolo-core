import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { loadExchangeConfig } from '../dist/index.js';

function writeConfig(dir, overrides = {}) {
  const cfgPath = path.join(dir, 'exchange.json');
  const base = {
    identity: {
      principal: 'agent:alpha',
      keyId: 'k1',
      privateKeyPath: './alpha.pem',
      keyringPath: './keyring.json',
    },
    listen: '[::1]:8443',
    tls: {
      cert: './cert.pem',
      key: './key.pem',
    },
    store: './store.v5',
    peers: {
      'agent:beta': {
        principal: 'agent:beta',
        keyId: 'k2',
        url: '  https://beta.example.test///  ',
      },
    },
    policy: {
      receive: {
        senders: ['agent:beta'],
        kinds: ['knowledge-image'],
        maxBytes: 1024 * 1024,
        namespaces: [],
      },
      adopt: 'deny',
    },
    ...overrides,
  };
  writeFileSync(cfgPath, JSON.stringify(base, null, 2), 'utf8');
  return cfgPath;
}

test('loadExchangeConfig accepts bracketed IPv6 loopback [::1]:port without adminToken', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-exchange-ipv6-'));
  try {
    const cfgPath = writeConfig(dir, {
      listen: '[::1]:8443',
      peers: {
        'agent:beta': {
          principal: 'agent:beta',
          keyId: 'k2',
          url: 'https://beta.example.test',
        },
      },
    });
    const config = loadExchangeConfig(cfgPath);
    assert.deepEqual(config.listen, { host: '::1', port: 8443 });

    const badPortPath = writeConfig(dir, { listen: '[::1]:70000' });
    assert.throws(
      () => loadExchangeConfig(badPortPath),
      /listen port is invalid/
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('loadExchangeConfig trims peer URL whitespace and collapses multiple trailing slashes', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-exchange-peer-url-'));
  try {
    const cfgPath = writeConfig(dir, {
      listen: '127.0.0.1:8443',
      peers: {
        'agent:beta': {
          principal: 'agent:beta',
          keyId: 'k2',
          url: '  https://beta.example.test///  ',
        },
        'agent:gamma': {
          principal: 'agent:gamma',
          keyId: 'k3',
          url: 'https://gamma.example.test/exchange///',
        },
      },
    });
    const config = loadExchangeConfig(cfgPath);
    assert.equal(config.peers['agent:beta'].url, 'https://beta.example.test');
    assert.equal(
      config.peers['agent:gamma'].url,
      'https://gamma.example.test/exchange'
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
