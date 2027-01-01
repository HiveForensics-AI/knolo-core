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
