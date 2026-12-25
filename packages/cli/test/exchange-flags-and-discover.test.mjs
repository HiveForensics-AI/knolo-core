import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { runExchangeCli } from '../bin/exchange.mjs';

test('runExchangeCli rejects duplicate flags, whitespace-only values, and unknown single-dash flags', async () => {
  await assert.rejects(
    () =>
      runExchangeCli([
        'offer',
        'img.knolo',
        '--to',
        'alice',
        '--to',
        'bob',
        '--config',
        'c.json',
      ]),
    /Duplicate flag for exchange: --to/
  );
  await assert.rejects(
    () =>
      runExchangeCli([
        'offer',
        'img.knolo',
        '--to',
        '   ',
        '--config',
        'c.json',
      ]),
    /Missing value for --to/
  );
  await assert.rejects(
    () => runExchangeCli(['discover', 'alice', '-x']),
    /Unknown flag for exchange: -x/
  );
});

test('runExchangeCli discover rejects malformed endpoint entries instead of printing undefined', async (t) => {
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(
      JSON.stringify({
        publisher: {
          exchange: [{ url: 'https://peer.example' }],
        },
      })
    );
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const { port } = server.address();

  await assert.rejects(
    () =>
      runExchangeCli([
        'discover',
        'alice',
        '--registry',
        `http://127.0.0.1:${port}`,
      ]),
    /V5 exchange advertisement entry is invalid/
  );
});

test('runExchangeCli rejects non-array, sparse, non-string, and NUL-byte arguments', async () => {
  await assert.rejects(
    () => runExchangeCli('discover alice'),
    /must be an array/
  );
  const sparse = ['discover'];
  sparse.length = 2;
  await assert.rejects(() => runExchangeCli(sparse), /must be strings/);
  await assert.rejects(
    () => runExchangeCli(['discover', 'alice\0bob']),
    /must not contain NUL bytes/
  );
  await assert.rejects(
    () =>
      runExchangeCli(['discover', 'alice', '--registry', 'https://a.test\0b']),
    /Missing value for --registry/
  );
});

test('runExchangeCli discover rejects redirects and oversized or invalid UTF-8 responses', async (t) => {
  const redirectServer = http.createServer((_req, res) => {
    res.writeHead(302, { location: 'http://127.0.0.1:1/secret' });
    res.end();
  });
  await new Promise((resolve) =>
    redirectServer.listen(0, '127.0.0.1', resolve)
  );
  t.after(() => new Promise((resolve) => redirectServer.close(resolve)));
  await assert.rejects(() =>
    runExchangeCli([
      'discover',
      'alice',
      '--registry',
      `http://127.0.0.1:${redirectServer.address().port}`,
    ])
  );

  const bigServer = http.createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(' '.repeat(1024 * 1024 + 1));
  });
  await new Promise((resolve) => bigServer.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => bigServer.close(resolve)));
  await assert.rejects(
    () =>
      runExchangeCli([
        'discover',
        'alice',
        '--registry',
        `http://127.0.0.1:${bigServer.address().port}`,
      ]),
    /exceeds size limit/
  );

  const badUtf8Server = http.createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(Buffer.from([0x7b, 0x22, 0xff, 0x22, 0x3a, 0x31, 0x7d]));
  });
  await new Promise((resolve) => badUtf8Server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => badUtf8Server.close(resolve)));
  await assert.rejects(
    () =>
      runExchangeCli([
        'discover',
        'alice',
        '--registry',
        `http://127.0.0.1:${badUtf8Server.address().port}`,
      ]),
    /V5 exchange discover returned invalid JSON/
  );
});
