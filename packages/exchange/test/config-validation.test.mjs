import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import test from 'node:test';
import { loadExchangeConfig } from '../dist/index.js';

function baseConfig(overrides = {}) {
  return {
    identity: {
      principal: 'agent-a',
      keyId: 'key-a',
      privateKeyPath: './agent-a.pem',
      keyringPath: './keyring.json',
    },
    listen: '127.0.0.1:8443',
    tls: {
      cert: './cert.pem',
      key: './key.pem',
    },
    store: './store',
    peers: {
      'agent-b': {
        principal: 'agent-b',
        keyId: 'key-b',
        url: 'https://127.0.0.1:8444',
      },
    },
    policy: {
      receive: {
        senders: ['agent-b'],
        kinds: ['knowledge-image'],
        maxBytes: 1024,
        namespaces: ['docs'],
      },
      adopt: 'deny',
    },
    ...overrides,
  };
}

test('loadExchangeConfig rejects blank adminToken, malformed keyIds, credential/query peer URLs, NUL paths, and invalid UTF-8', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-exchange-cfg-'));
  try {
    const writeConfig = async (name, value) => {
      const file = path.join(dir, name);
      await writeFile(file, JSON.stringify(value), 'utf8');
      return file;
    };

    // Whitespace-only adminToken must not satisfy non-loopback listen requirement.
    const blankAdmin = await writeConfig(
      'blank-admin.json',
      baseConfig({ listen: '0.0.0.0:8443', adminToken: '   ' })
    );
    assert.throws(
      () => loadExchangeConfig(blankAdmin),
      /adminToken must be a string/
    );

    // Malformed identity.keyId and peer keyId (whitespace/control chars).
    const badIdentityKey = await writeConfig(
      'bad-id-key.json',
      baseConfig({
        identity: {
          ...baseConfig().identity,
          keyId: 'key with space',
        },
      })
    );
    assert.throws(
      () => loadExchangeConfig(badIdentityKey),
      /identity\.keyId is malformed/
    );

    const badPeerKey = await writeConfig(
      'bad-peer-key.json',
      baseConfig({
        peers: {
          'agent-b': {
            principal: 'agent-b',
            keyId: 'bad\nkey',
            url: 'https://127.0.0.1:8444',
          },
        },
      })
    );
    assert.throws(
      () => loadExchangeConfig(badPeerKey),
      /peers\.agent-b\.keyId is malformed/
    );

    // Peer URL with embedded credentials or query/fragment must be rejected.
    const credUrl = await writeConfig(
      'cred-url.json',
      baseConfig({
        peers: {
          'agent-b': {
            principal: 'agent-b',
            keyId: 'key-b',
            url: 'https://user:pass@127.0.0.1:8444',
          },
        },
      })
    );
    assert.throws(() => loadExchangeConfig(credUrl), /url must be https/);

    const queryUrl = await writeConfig(
      'query-url.json',
      baseConfig({
        peers: {
          'agent-b': {
            principal: 'agent-b',
            keyId: 'key-b',
            url: 'https://127.0.0.1:8444?token=1',
          },
        },
      })
    );
    assert.throws(() => loadExchangeConfig(queryUrl), /url must be https/);

    // Blank or NUL-byte paths must be rejected.
    const nulStore = await writeConfig(
      'nul-store.json',
      baseConfig({ store: './store\0bad' })
    );
    assert.throws(() => loadExchangeConfig(nulStore), /store must be a string/);

    // Invalid UTF-8 bytes in config file must fail closed.
    const badUtf8 = path.join(dir, 'bad-utf8.json');
    await writeFile(badUtf8, Buffer.from([0x7b, 0xff, 0x7d]));
    assert.throws(() => loadExchangeConfig(badUtf8));

    // Normal config still loads cleanly.
    const validFile = await writeConfig('valid.json', baseConfig());
    const loaded = loadExchangeConfig(validFile);
    assert.equal(loaded.identity.keyId, 'key-a');
    assert.equal(loaded.peers['agent-b'].url, 'https://127.0.0.1:8444');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
