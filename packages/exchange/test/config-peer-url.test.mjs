import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import test from 'node:test';
import { loadExchangeConfig } from '../dist/index.js';

function writeConfig(dir, name, peerUrl) {
  const file = path.join(dir, `${name}.json`);
  writeFileSync(
    file,
    JSON.stringify({
      identity: {
        principal: 'agent-b',
        keyId: 'agent-b-1',
        privateKeyPath: './agent-b.pem',
        keyringPath: './keyring.json',
      },
      listen: '127.0.0.1:0',
      tls: { cert: './tls.crt', key: './tls.key' },
      store: './store',
      peers: {
        'agent-a': { principal: 'agent-a', keyId: 'agent-a-1', url: peerUrl },
      },
      policy: {
        receive: {
          senders: ['agent-a'],
          kinds: ['knowledge-image'],
          maxBytes: 1024,
          namespaces: [],
        },
        adopt: 'deny',
      },
    }),
    'utf8'
  );
  return file;
}

test('peer URLs require strict https:// authority without credentials, query, hash, or whitespace', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-exchange-peer-url-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  for (const [i, [input, expected]] of [
    ['https://agent-a.example:8443///', 'https://agent-a.example:8443'],
    ['HTTPS://agent-a.example:8443//', 'HTTPS://agent-a.example:8443'],
    ['https://agent-a.example/prefix//', 'https://agent-a.example/prefix'],
    ['https://[::1]:8443//', 'https://[::1]:8443'],
    [
      'https://agent-a.example/team@1/api/',
      'https://agent-a.example/team@1/api',
    ],
  ].entries()) {
    const loaded = loadExchangeConfig(writeConfig(dir, `ok-${i}`, input));
    assert.equal(loaded.peers['agent-a'].url, expected);
  }

  for (const [i, badUrl] of [
    'https://user:pass@agent-a.example:8443',
    'https://@agent-a.example:8443',
    'https:@agent-a.example',
    'https:/@agent-a.example',
    'https:///@agent-a.example',
    'https:agent-a.example:8443',
    'https:/agent-a.example:8443',
    'https:///agent-a.example:8443',
    'https://agent-a.example:8443?token=1',
    'https://agent-a.example:8443?',
    'https://agent-a.example:8443#frag',
    'https://agent-a.example:8443#',
    ' https://agent-a.example:8443',
    'https://agent-a.example:8443/a b',
    'https://agent-a.example:8443/a\u00A0b',
    'https://agent-a.example:8443/\r\nX-Bad: 1',
    'https://agent-a.example:8443/\tpath',
    'https://agent-a.example\\@evil.example',
  ].entries()) {
    assert.throws(
      () => loadExchangeConfig(writeConfig(dir, `bad-${i}`, badUrl)),
      /url must be https/
    );
  }
});
