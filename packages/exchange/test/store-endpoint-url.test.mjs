import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import test from 'node:test';
import { readEndpoint, writeEndpoint } from '../dist/store.js';

test('writeEndpoint and readEndpoint reject query/hash, empty-userinfo @, whitespace, and backslashes, and strip multiple trailing slashes', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'knolo-store-endpoint-url-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const endpointFile = path.join(dir, 'endpoint.json');

  // Multiple trailing slashes normalize cleanly without leaving a trailing slash.
  await writeEndpoint(dir, 'https://127.0.0.1:8443///');
  assert.equal(await readEndpoint(dir), 'https://127.0.0.1:8443');

  await writeEndpoint(dir, 'https://peer.example.com/exchange//');
  assert.equal(await readEndpoint(dir), 'https://peer.example.com/exchange');

  // IPv6 host and @ in path segment remain valid.
  await writeEndpoint(dir, 'https://[::1]:8443/');
  assert.equal(await readEndpoint(dir), 'https://[::1]:8443');
  await writeEndpoint(dir, 'https://peer.example.com/@org/exchange/');
  assert.equal(
    await readEndpoint(dir),
    'https://peer.example.com/@org/exchange'
  );

  const badUrls = [
    'https://127.0.0.1:8443?token=evil',
    'https://127.0.0.1:8443?',
    'https://127.0.0.1:8443#frag',
    'https://127.0.0.1:8443#',
    'https://@127.0.0.1:8443',
    'https://:@127.0.0.1:8443',
    ' https://127.0.0.1:8443/ ',
    'https://127.0.0.1:8443\t',
    'https://127.0.0.1:8443\\@evil.com',
    'https:///127.0.0.1:8443',
  ];

  for (const badUrl of badUrls) {
    await assert.rejects(
      () => writeEndpoint(dir, badUrl),
      /V5 exchange endpoint url must be https\./
    );
    await writeFile(endpointFile, JSON.stringify({ url: badUrl }), 'utf8');
    await assert.rejects(
      () => readEndpoint(dir),
      /V5 exchange endpoint url must be https\./
    );
  }
});
