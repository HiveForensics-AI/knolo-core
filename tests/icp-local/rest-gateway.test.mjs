import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import {
  createGatewayServer,
  encodeCandidText,
  parsePort,
  parseSearchK,
} from './rest-gateway.mjs';

test('parsePort rejects trailing garbage, NaN, out-of-range ports, Symbols, and revoked Proxies', () => {
  assert.equal(parsePort(undefined), 8787);
  assert.equal(parsePort('9000'), 9000);
  const rev = Proxy.revocable({}, {});
  rev.revoke();
  for (const bad of [
    '8787abc',
    '0',
    '-1',
    '65536',
    'NaN',
    '   ',
    Symbol('p'),
    rev.proxy,
  ]) {
    assert.throws(() => parsePort(bad), /KNOLO_REST_PORT/i);
  }
});

test('parseSearchK rejects trailing garbage, booleans, -0, and nat32 overflows', () => {
  assert.equal(parseSearchK('5'), 5);
  assert.equal(parseSearchK(4294967295), 4294967295);
  for (const bad of [
    '5abc',
    '0',
    -0,
    '-3',
    '4294967296',
    4294967296,
    true,
    false,
    null,
    1.5,
  ]) {
    assert.equal(
      parseSearchK(bad),
      null,
      `expected ${String(bad)} to be rejected`
    );
  }
});

test('encodeCandidText escapes control chars with Candid \\u{...} and rejects lone surrogates', () => {
  const encoded = encodeCandidText('a\u0000b\u001fc"d\\e\nf');
  assert.equal(encoded.includes('\\u0000'), false);
  assert.equal(encoded.includes('\\u001f'), false);
  assert.equal(encoded, '"a\\u{0}b\\u{1f}c\\"d\\\\e\\nf"');
  assert.throws(
    () => encodeCandidText('bad\ud800surrogate'),
    /lone surrogates/i
  );
});

test('gateway validates canister name, returns 400/413 on bad inputs, and safely formats hostile throws', async () => {
  assert.throws(
    () => createGatewayServer({ canister: '--evil' }),
    /KNOLO_CANISTER/
  );
  assert.throws(
    () => createGatewayServer({ canister: 'bad name' }),
    /KNOLO_CANISTER/
  );

  const dfxCalls = [];
  let nextThrow = null;
  const server = createGatewayServer({
    canister: 'test_canister',
    dfxCwd: '/tmp/dfx',
    port: 9999,
    runDfxImpl(args, opts) {
      if (nextThrow !== null) {
        const err = nextThrow;
        nextThrow = null;
        throw err;
      }
      dfxCalls.push({ args, opts });
      return { hits: [] };
    },
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  async function req(method, urlPath, body) {
    return new Promise((resolve, reject) => {
      const r = http.request(
        {
          hostname: '127.0.0.1',
          port,
          path: urlPath,
          method,
          headers: { 'Content-Type': 'application/json' },
        },
        (res) => {
          const chunks = [];
          res.on('data', (c) => chunks.push(c));
          res.on('end', () =>
            resolve({
              status: res.statusCode,
              body: JSON.parse(Buffer.concat(chunks).toString('utf8')),
            })
          );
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

    // 3. Boolean k, nat32 overflow, or lone surrogate returns 400
    assert.equal(
      (await req('POST', '/search', JSON.stringify({ q: 'hi', k: true })))
        .status,
      400
    );
    assert.equal(
      (await req('POST', '/search', JSON.stringify({ q: 'hi', k: 4294967296 })))
        .status,
      400
    );
    assert.equal((await req('GET', '/search?q=hi&k=5abc')).status, 400);
    assert.equal((await req('GET', '/search?q=hi&k=4294967296')).status, 400);
    assert.equal(
      (await req('POST', '/search', '{"q":"bad\\ud800surrogate","k":3}'))
        .status,
      400
    );

    // 4. Oversize body (>1 MiB) returns 413
    const huge = JSON.stringify({ q: 'a'.repeat(1024 * 1024 + 16), k: 1 });
    assert.equal((await req('POST', '/search', huge)).status, 413);

    // 5. Hostile throws from runDfx return 500 with safe non-empty message
    const rev = Proxy.revocable({}, {});
    rev.revoke();
    for (const hostile of [
      new Error(''),
      Object.create(null),
      Symbol('boom'),
      rev.proxy,
    ]) {
      nextThrow = hostile;
      const res = await req('GET', '/health');
      assert.equal(res.status, 500);
      assert.equal(typeof res.body.error, 'string');
      assert.ok(res.body.error.length > 0);
    }

    // 6. Valid POST passes properly escaped Candid text
    const ok = await req(
      'POST',
      '/search',
      JSON.stringify({ q: 'hi\u0007', k: 3 })
    );
    assert.equal(ok.status, 200);
    assert.equal(dfxCalls.length, 1);
    assert.equal(dfxCalls[0].opts.argument, '("hi\\u{7}", 3 : nat32)\n');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
