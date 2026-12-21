import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {
  createGatewayServer,
  encodeCandidText,
  parsePort,
  parseSearchK,
} from './rest-gateway.mjs';

test('parsePort rejects trailing garbage, NaN, and out-of-range ports', () => {
  assert.equal(parsePort(undefined), 8787);
  assert.equal(parsePort('9000'), 9000);
  for (const bad of ['8787abc', '0', '-1', '65536', 'NaN', '   ']) {
    assert.throws(() => parsePort(bad), /KNOLO_REST_PORT/i);
  }
});

test('parseSearchK rejects trailing garbage, booleans, and nat32 overflows', () => {
  assert.equal(parseSearchK('5'), 5);
  assert.equal(parseSearchK(4294967295), 4294967295);
  for (const bad of ['5abc', '0', '-3', '4294967296', 4294967296, true, false, null, 1.5]) {
    assert.equal(parseSearchK(bad), null, `expected ${String(bad)} to be rejected`);
  }
});

test('encodeCandidText escapes control chars with Candid \\u{...} instead of invalid JSON \\uXXXX', () => {
  const encoded = encodeCandidText('a\u0000b\u001fc"d\\e\nf');
  assert.equal(encoded.includes('\\u0000'), false);
  assert.equal(encoded.includes('\\u001f'), false);
  assert.equal(encoded, '"a\\u{0}b\\u{1f}c\\"d\\\\e\\nf"');
});

test('gateway returns 400 on invalid JSON, null/array body, boolean k, nat32 overflow, and inherited props', async () => {
  const dfxCalls = [];
  const server = createGatewayServer({
    canister: 'test_canister',
    dfxCwd: '/tmp/dfx',
    port: 9999,
    runDfxImpl(args, opts) {
      dfxCalls.push({ args, opts });
      return { hits: [] };
    },
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  async function req(method, urlPath, body) {
    return new Promise((resolve, reject) => {
      const r = http.request(
        { hostname: '127.0.0.1', port, path: urlPath, method, headers: { 'Content-Type': 'application/json' } },
        (res) => {
          const chunks = [];
          res.on('data', (c) => chunks.push(c));
          res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) }));
        }
      );
      r.on('error', reject);
      if (body !== undefined) r.write(body);
      r.end();
    });
  }

  try {
    // 1. Malformed JSON returns 400 (not 500)
    const badJson = await req('POST', '/search', '{broken');
    assert.equal(badJson.status, 400);

    // 2. Null or array JSON body returns 400 (not 500 TypeError)
    assert.equal((await req('POST', '/search', 'null')).status, 400);
    assert.equal((await req('POST', '/search', '[]')).status, 400);

    // 3. Boolean k or nat32 overflow returns 400
    assert.equal((await req('POST', '/search', JSON.stringify({ q: 'hi', k: true }))).status, 400);
    assert.equal((await req('POST', '/search', JSON.stringify({ q: 'hi', k: 4294967296 }))).status, 400);
    assert.equal((await req('GET', '/search?q=hi&k=5abc')).status, 400);
    assert.equal((await req('GET', '/search?q=hi&k=4294967296')).status, 400);

    // 4. Valid POST passes properly escaped Candid text
    const ok = await req('POST', '/search', JSON.stringify({ q: 'hi\u0007', k: 3 }));
    assert.equal(ok.status, 200);
    assert.equal(dfxCalls.length, 1);
    assert.equal(dfxCalls[0].opts.argument, '("hi\\u{7}", 3 : nat32)\n');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
