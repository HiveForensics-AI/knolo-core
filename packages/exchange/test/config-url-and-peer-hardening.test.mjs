import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { loadExchangeConfig, peerByName } from '../dist/config.js';

function baseConfig(overrides = {}) {
  return {
    identity: {
      principal: 'agent-a',
      keyId: 'k1',
      privateKeyPath: 'key.pem',
      keyringPath: 'keyring.json',
    },
    listen: '127.0.0.1:0',
    tls: { cert: 'cert.pem', key: 'tls.key' },
    store: 'store',
    peers: {
      'agent-b': {
        principal: 'agent-b',
        keyId: 'k2',
        url: 'https://peer.example.test///',
      },
    },
    policy: {
      receive: {
        senders: ['agent-b'],
        kinds: ['knowledge-image'],
        maxBytes: 1024,
        namespaces: ['support'],
      },
      adopt: 'deny',
    },
    ...overrides,
  };
}

test('loadExchangeConfig rejects invalid configPath, leading-zero ports, padded/control adminToken, control namespaces, and bad peer URLs', () => {
  assert.throws(() => loadExchangeConfig('   '), /configPath/);
  assert.throws(() => loadExchangeConfig('/tmp/bad\0.json'), /configPath/);

  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-exchange-cfg-harden-'));
  const file = path.join(dir, 'exchange.json');
  try {
    // Multiple trailing slashes on peer URL are collapsed cleanly.
    writeFileSync(file, JSON.stringify(baseConfig()));
    const ok = loadExchangeConfig(file);
    assert.equal(ok.peers['agent-b'].url, 'https://peer.example.test');

    // Leading-zero listen ports are rejected.
    for (const listen of ['127.0.0.1:00', '127.0.0.1:08080']) {
      writeFileSync(file, JSON.stringify(baseConfig({ listen })));
      assert.throws(() => loadExchangeConfig(file), /listen must be/);
    }

    // Control characters or whitespace padding in adminToken are rejected.
    for (const adminToken of [' token', 'token ', 'tok\r\nen']) {
      writeFileSync(file, JSON.stringify(baseConfig({ adminToken })));
      assert.throws(() => loadExchangeConfig(file), /adminToken is malformed/);
    }

    // Control characters in namespaces are rejected.
    const badNs = baseConfig();
    badNs.policy.receive.namespaces = ['support\n'];
    writeFileSync(file, JSON.stringify(badNs));
    assert.throws(() => loadExchangeConfig(file), /namespaces are malformed/);

    // Whitespace, ?, #, control chars, and empty @ authority in peer URLs are rejected.
    for (const badUrl of [
      ' https://peer.example.test',
      'https://peer.example.test ',
      'https://peer.example.test?',
      'https://peer.example.test#',
      'https://@peer.example.test',
      'https://peer.example.test/\r\n',
    ]) {
      const cfg = baseConfig();
      cfg.peers['agent-b'].url = badUrl;
      writeFileSync(file, JSON.stringify(cfg));
      assert.throws(() => loadExchangeConfig(file), /url must be https/);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('peerByName handles Symbol, null-prototype, revoked Proxy, and malformed config safely', () => {
  const cfg = {
    peers: Object.assign(Object.create(null), {
      'agent-b': {
        principal: 'agent-b',
        keyId: 'k2',
        url: 'https://peer.example.test',
      },
    }),
  };
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();
  assert.throws(
    () => peerByName(cfg, Symbol('x')),
    /peer name must be a non-empty string/
  );
  assert.throws(
    () => peerByName(cfg, Object.create(null)),
    /peer name must be a non-empty string/
  );
  assert.throws(
    () => peerByName(null, 'agent-b'),
    /config peers must be an object/
  );
  assert.throws(
    () => peerByName(revoked, 'agent-b'),
    (err) =>
      !(err instanceof TypeError) &&
      /config peers must be an object/.test(err.message)
  );
  assert.throws(
    () => peerByName({ peers: revoked }, 'agent-b'),
    (err) =>
      !(err instanceof TypeError) &&
      /config peers must be an object/.test(err.message)
  );
  assert.equal(peerByName(cfg, 'agent-b').principal, 'agent-b');
});
