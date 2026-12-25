import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import test from 'node:test';
import { loadExchangeConfig } from '../dist/index.js';
import { readEndpoint, writeEndpoint } from '../dist/store.js';

// Base URLs get `/v1/...` appended by the client, so a query or fragment
// would swallow the route (`https://host?x=1/v1/offers`) and repeated
// trailing slashes would produce `//v1/offers`, which the server's exact
// route patterns do not match. Peer URLs in the config already reject
// query/fragment; the endpoint file must apply the same rule, and every
// base URL must shed all trailing slashes, not just one.
test('endpoint base URLs reject query/fragment and shed repeated trailing slashes', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'knolo-exchange-base-url-'));
  try {
    for (const badUrl of [
      'https://127.0.0.1:8443?token=abc',
      'https://127.0.0.1:8443/exchange#frag',
      'https://127.0.0.1:8443/?token=abc',
      'https://127.0.0.1:8443/?',
      'https://127.0.0.1:8443/#',
    ]) {
      await assert.rejects(
        () => writeEndpoint(dir, badUrl),
        /V5 exchange endpoint url must be https\./
      );
      await writeFile(
        path.join(dir, 'endpoint.json'),
        JSON.stringify({ url: badUrl }),
        'utf8'
      );
      await assert.rejects(
        () => readEndpoint(dir),
        /V5 exchange endpoint url must be https\./
      );
    }

    await writeEndpoint(dir, 'https://127.0.0.1:8443/exchange///');
    assert.equal(await readEndpoint(dir), 'https://127.0.0.1:8443/exchange');

    await writeEndpoint(dir, 'https://127.0.0.1:8443///');
    assert.equal(await readEndpoint(dir), 'https://127.0.0.1:8443');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('peer base URLs shed repeated trailing slashes', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'knolo-exchange-peer-url-'));
  try {
    const file = path.join(dir, 'exchange.json');
    await writeFile(
      file,
      JSON.stringify({
        identity: {
          principal: 'agent-a',
          keyId: 'key-a',
          privateKeyPath: './agent-a.pem',
          keyringPath: './keyring.json',
        },
        listen: '127.0.0.1:8443',
        tls: { cert: './cert.pem', key: './key.pem' },
        store: './store',
        peers: {
          'agent-b': {
            principal: 'agent-b',
            keyId: 'key-b',
            url: 'https://127.0.0.1:8444/exchange///',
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
      }),
      'utf8'
    );
    const config = loadExchangeConfig(file);
    assert.equal(
      config.peers['agent-b'].url,
      'https://127.0.0.1:8444/exchange'
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
