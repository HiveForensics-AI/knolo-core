import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
  isDisallowedIp,
  isLocalOnlyHostname,
  validateAndResolveRemoteUrl,
  safeFetch,
} from '../bin/registry/url-safety.mjs';
import { getJson, putBytes } from '../bin/registry/http.mjs';
import { downloadBlobToTemp } from '../bin/registry/artifacts.mjs';

const PUBLIC = { address: '93.184.216.34', family: 4 };

function lookupReturning(...answers) {
  let calls = 0;
  return async (hostname, opts) => {
    calls += 1;
    const answer = answers[Math.min(calls - 1, answers.length - 1)];
    if (answer === 'throw') {
      const err = new Error('ENOTFOUND');
      err.code = 'ENOTFOUND';
      throw err;
    }
    return typeof answer === 'function' ? answer(hostname, opts, calls) : answer;
  };
}

function fakeFetch(handler) {
  const calls = [];
  const fn = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    return handler(String(url), init, calls.length);
  };
  fn.calls = calls;
  return fn;
}

function redirectResponse(location, status = 302) {
  return new Response(null, {
    status,
    headers: { location },
  });
}

test('isDisallowedIp classifies IPv4 and IPv6 ranges', () => {
  const blocked = [
    '0.0.0.0', '0.0.0.1', '10.0.0.1', '10.255.255.255', '100.64.0.1',
    '100.127.255.254', '127.0.0.1', '127.1.2.3', '169.254.169.254',
    '172.16.0.1', '172.31.255.255', '192.0.0.1', '192.0.2.1',
    '192.168.1.1', '198.18.0.1', '198.19.255.255', '198.51.100.1',
    '203.0.113.1', '224.0.0.1', '239.1.1.1', '240.0.0.1', '255.255.255.255',
    '::', '::1', 'fc00::1', 'fd00::1', 'fdff::1', 'fe80::1', 'febf::1',
    'ff00::1', 'ff02::1', '::ffff:127.0.0.1', '::ffff:7f00:1',
    '::ffff:10.0.0.1', '::ffff:a9fe:a9fe', '::ffff:169.254.169.254',
    '[::1]', '[fe80::1%25eth0]', 'fe80::1%eth0', '::ffff:192.168.1.1',
  ];
  for (const ip of blocked) {
    assert.equal(isDisallowedIp(ip), true, `expected ${ip} to be disallowed`);
  }
  const allowed = [
    '8.8.8.8', '1.1.1.1', '93.184.216.34', '2606:2800:220:1:248:1893:25c8:1946',
    '[2606:2800:220:1:248:1893:25c8:1946]', '2001:4860:4860::8888',
  ];
  for (const ip of allowed) {
    assert.equal(isDisallowedIp(ip), false, `expected ${ip} to be allowed`);
  }
});

test('isLocalOnlyHostname flags local names', () => {
  for (const host of [
    'localhost', 'LOCALHOST', 'foo.localhost', 'bar.local', 'svc.internal',
    'x.home.arpa', 'home.arpa', 'localhost.',
  ]) {
    assert.equal(isLocalOnlyHostname(host), true, `expected ${host} local-only`);
  }
  for (const host of ['cdn.example.com', 'hub.knolo.ai', 'notlocalhost.com']) {
    assert.equal(isLocalOnlyHostname(host), false, `expected ${host} public`);
  }
});

test('validateAndResolveRemoteUrl rejects credentials, bad schemes and private literals', async () => {
  await assert.rejects(
    validateAndResolveRemoteUrl('https://user:pass@cdn.example.com/x', { dnsLookup: lookupReturning([PUBLIC]) }),
    /credentials/i,
  );
  await assert.rejects(
    validateAndResolveRemoteUrl('http://cdn.example.com/x', { dnsLookup: lookupReturning([PUBLIC]) }),
    /HTTP is not allowed/i,
  );
  await assert.rejects(
    validateAndResolveRemoteUrl('file:///etc/passwd'),
    /Unsupported protocol/i,
  );
  await assert.rejects(
    validateAndResolveRemoteUrl('https://127.0.0.1/x', { dnsLookup: lookupReturning([PUBLIC]) }),
    /disallowed IP/i,
  );
  await assert.rejects(
    validateAndResolveRemoteUrl('https://169.254.169.254/latest/meta-data', { dnsLookup: lookupReturning([PUBLIC]) }),
    /disallowed IP/i,
  );
  await assert.rejects(
    validateAndResolveRemoteUrl('https://[::1]/x', { dnsLookup: lookupReturning([PUBLIC]) }),
    /disallowed IP/i,
  );
  await assert.rejects(
    validateAndResolveRemoteUrl('https://printer.local/x', { dnsLookup: lookupReturning([PUBLIC]) }),
    /local-only hostname/i,
  );
  // Loopback origin escape hatch only permits direct http loopback.
  const loop = await validateAndResolveRemoteUrl('http://127.0.0.1:8080/api', {
    allowLoopbackOrigin: true,
  });
  assert.equal(loop.url.hostname, '127.0.0.1');
  // With allowLoopbackOrigin, external hostnames still need https.
  await assert.rejects(
    validateAndResolveRemoteUrl('http://cdn.example.com/x', {
      allowLoopbackOrigin: true,
      dnsLookup: lookupReturning([PUBLIC]),
    }),
    /HTTP is not allowed/i,
  );
});

test('validateAndResolveRemoteUrl rejects DNS answers in private ranges', async () => {
  const cases = [
    '10.0.0.5',
    '100.64.0.1',
    '169.254.169.254',
    '127.0.0.1',
    '192.168.1.1',
    '172.16.0.5',
    'fd00::1',
    'fe80::1',
    '::ffff:127.0.0.1',
    '::1',
  ];
  for (const address of cases) {
    await assert.rejects(
      validateAndResolveRemoteUrl('https://cdn.example.com/a', {
        dnsLookup: lookupReturning([{ address, family: address.includes(':') ? 6 : 4 }]),
      }),
      /disallowed address|disallowed IP/i,
      `expected ${address} to be rejected`,
    );
  }
  // Mixed public + private answer must reject.
  await assert.rejects(
    validateAndResolveRemoteUrl('https://cdn.example.com/a', {
      dnsLookup: lookupReturning([PUBLIC, { address: '10.0.0.5', family: 4 }]),
    }),
    /disallowed address/i,
  );
  // Empty resolution must reject.
  await assert.rejects(
    validateAndResolveRemoteUrl('https://cdn.example.com/a', {
      dnsLookup: lookupReturning([]),
    }),
    /resolve/i,
  );
  // Lookup error must reject.
  await assert.rejects(
    validateAndResolveRemoteUrl('https://cdn.example.com/a', {
      dnsLookup: lookupReturning('throw'),
    }),
    /resolve/i,
  );
  // All-public answer resolves and returns addresses.
  const ok = await validateAndResolveRemoteUrl('https://cdn.example.com/a', {
    dnsLookup: lookupReturning([PUBLIC, { address: '2606:2800:220:1:248:1893:25c8:1946', family: 6 }]),
  });
  assert.equal(ok.addresses.length, 2);
  assert.equal(ok.url.hostname, 'cdn.example.com');
});

test('redirects to http, loopback, IMDS, IPv6 and internal hosts are rejected for blob + hub calls', async () => {
  const targets = [
    'http://cdn.example.com/blob',
    'https://127.0.0.1/blob',
    'https://169.254.169.254/latest/meta-data',
    'https://[::1]/blob',
    'https://[::ffff:127.0.0.1]/blob',
    'https://metadata.internal/latest/meta-data',
    'https://localhost/blob',
  ];
  for (const status of [301, 302, 307, 308]) {
    for (const location of targets) {
      const fetchImpl = fakeFetch((url) => {
        if (url === 'https://cdn.example.com/blob') {
          return redirectResponse(location, status);
        }
        throw new Error(`unexpected fetch to ${url}`);
      });
      await assert.rejects(
        downloadBlobToTemp('https://cdn.example.com/blob', {
          tempDir: path.join(tmpdir(), 'knolo-ssrf-unused'),
          fetchImpl,
          dnsLookup: lookupReturning([PUBLIC]),
        }),
        /ERR_UNSAFE|Refusing|not allowed|disallowed|local-only/i,
        `blob redirect ${status} -> ${location}`,
      );
      assert.equal(fetchImpl.calls.length, 1, 'must not follow the unsafe redirect');

      const putFetch = fakeFetch((url) => {
        if (url === 'https://cdn.example.com/put') return redirectResponse(location, status);
        throw new Error(`unexpected fetch to ${url}`);
      });
      await assert.rejects(
        putBytes('https://cdn.example.com/put', Buffer.from('x'), {
          fetchImpl: putFetch,
          dnsLookup: lookupReturning([PUBLIC]),
        }),
        /ERR_UNSAFE|Refusing|not allowed|disallowed|local-only|Could not upload/i,
        `put redirect ${status} -> ${location}`,
      );
      assert.equal(putFetch.calls.length, 1, 'must not follow the unsafe redirect');

      const hubFetch = fakeFetch((url) => {
        if (url === 'https://cdn.example.com/hub') return redirectResponse(location, status);
        throw new Error(`unexpected fetch to ${url}`);
      });
      await assert.rejects(
        getJson('https://cdn.example.com/hub', {
          fetchImpl: hubFetch,
          dnsLookup: lookupReturning([PUBLIC]),
        }),
        /ERR_UNSAFE|Refusing|not allowed|disallowed|local-only/i,
        `hub redirect ${status} -> ${location}`,
      );
      assert.equal(hubFetch.calls.length, 1, 'must not follow the unsafe redirect');
    }
  }
});

test('hub getJson allows local http loopback origin but blocks loopback redirects', async () => {
  const okFetch = fakeFetch((url) => {
    return new Response(JSON.stringify({ ok: true, url }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });
  const body = await getJson('http://127.0.0.1:4010/api/skills', { fetchImpl: okFetch });
  assert.deepEqual(body, { ok: true, url: 'http://127.0.0.1:4010/api/skills' });

  const redirecting = fakeFetch((url) => {
    if (url === 'http://127.0.0.1:4010/api/skills') {
      return redirectResponse('https://169.254.169.254/latest/meta-data', 302);
    }
    throw new Error(`unexpected fetch to ${url}`);
  });
  await assert.rejects(
    getJson('http://127.0.0.1:4010/api/skills', { fetchImpl: redirecting }),
    /disallowed|Refusing|ERR_UNSAFE/i,
  );
  assert.equal(redirecting.calls.length, 1);
});

test('DNS rebinding: pinned address wins and never connects to re-resolved loopback', async () => {
  const lookups = [];
  const dnsLookup = async (hostname, opts) => {
    lookups.push({ hostname, opts });
    // First validation returns a public address; every later lookup rebinds.
    if (lookups.length === 1) return [PUBLIC];
    return [{ address: '127.0.0.1', family: 4 }];
  };
  const fetchImpl = fakeFetch(() => new Response('ok', { status: 200 }));
  const response = await safeFetch(
    'https://cdn.example.com/blob',
    {},
    { fetchImpl, dnsLookup },
  );
  assert.equal(response.status, 200);
  assert.equal(lookups.length, 1, 'second lookup must not be consulted after validation');
  assert.deepEqual(lookups[0].opts, { all: true });
});

test('DNS rebinding via connectDnsLookup is detected and aborts before fetch', async () => {
  const dnsLookup = lookupReturning([PUBLIC]);
  let connectCalls = 0;
  const connectDnsLookup = async () => {
    connectCalls += 1;
    return [{ address: '127.0.0.1', family: 4 }];
  };
  const fetchImpl = fakeFetch(() => new Response('should not be reached'));
  await assert.rejects(
    safeFetch('https://cdn.example.com/blob', {}, { fetchImpl, dnsLookup, connectDnsLookup }),
    /DNS rebinding|disallowed/i,
  );
  assert.equal(connectCalls, 1);
  assert.equal(fetchImpl.calls.length, 0, 'must not fetch after rebinding detected');
});

test('cross-origin redirect strips Authorization/Cookie, keeps same-origin headers', async () => {
  const seen = [];
  const fetchImpl = fakeFetch((url, init) => {
    seen.push({ url, headers: init.headers });
    if (url === 'https://hub.example.com/start') {
      return redirectResponse('https://cdn.example.org/final', 302);
    }
    if (url === 'https://cdn.example.org/final') {
      return new Response('done', { status: 200 });
    }
    throw new Error(`unexpected ${url}`);
  });
  const dnsLookup = lookupReturning([PUBLIC], [{ address: '93.184.216.35', family: 4 }]);
  const response = await safeFetch(
    'https://hub.example.com/start',
    {
      headers: {
        Authorization: 'Bearer secret-token',
        Cookie: 'session=abc',
        'Proxy-Authorization': 'Basic xyz',
        Accept: 'application/json',
      },
    },
    { fetchImpl, dnsLookup },
  );
  assert.equal(response.status, 200);
  assert.equal(seen.length, 2);
  assert.equal(seen[0].headers.Authorization, 'Bearer secret-token');
  const forwarded = Object.fromEntries(
    Object.entries(seen[1].headers).map(([k, v]) => [k.toLowerCase(), v]),
  );
  assert.equal(forwarded.authorization, undefined);
  assert.equal(forwarded.cookie, undefined);
  assert.equal(forwarded['proxy-authorization'], undefined);
  assert.equal(forwarded.accept, 'application/json');
  assert.equal(response.url, 'https://cdn.example.org/final');
});

test('same-origin redirect preserves Authorization and 303 switches to GET without body', async () => {
  const seen = [];
  const fetchImpl = fakeFetch((url, init) => {
    seen.push({ url, method: init.method, body: init.body, headers: init.headers });
    if (url === 'https://hub.example.com/post') {
      return redirectResponse('/result', 303);
    }
    return new Response('ok', { status: 200 });
  });
  const dnsLookup = lookupReturning([PUBLIC]);
  const response = await safeFetch(
    'https://hub.example.com/post',
    {
      method: 'POST',
      body: '{"a":1}',
      headers: {
        Authorization: 'Bearer keep-me',
        'Content-Type': 'application/json',
      },
    },
    { fetchImpl, dnsLookup },
  );
  assert.equal(response.status, 200);
  assert.equal(seen.length, 2);
  assert.equal(seen[1].method, 'GET');
  assert.equal(seen[1].body, undefined);
  assert.equal(seen[1].headers.Authorization, 'Bearer keep-me');
  assert.equal(seen[1].headers['Content-Type'], undefined);
});

test('public https redirect between validated public hosts succeeds', async () => {
  const fetchImpl = fakeFetch((url) => {
    if (url === 'https://cdn.example.com/a') {
      return redirectResponse('https://cdn.example.org/b', 301);
    }
    return new Response('blob', { status: 200 });
  });
  const dnsLookup = lookupReturning([PUBLIC], [{ address: '93.184.216.35', family: 4 }]);
  const response = await safeFetch(
    'https://cdn.example.com/a',
    { method: 'GET' },
    { fetchImpl, dnsLookup, allowHttp: false, allowPrivate: false },
  );
  assert.equal(response.status, 200);
  assert.equal(response.url, 'https://cdn.example.org/b');
});

test('too many redirects fails closed', async () => {
  const fetchImpl = fakeFetch((url) => {
    const n = Number(new URL(url).searchParams.get('n') || 0);
    return redirectResponse(`https://cdn.example.com/hop?n=${n + 1}`, 302);
  });
  const dnsLookup = lookupReturning([PUBLIC]);
  await assert.rejects(
    safeFetch('https://cdn.example.com/hop?n=0', {}, { fetchImpl, dnsLookup, maxRedirects: 2 }),
    /Too many redirects/i,
  );
  assert.equal(fetchImpl.calls.length, 3);
});

test('pinned Node transport: real loopback server + SNI hostname preserved', async () => {
  const requests = [];
  const server = http.createServer((req, res) => {
    requests.push({ url: req.url, host: req.headers.host, authorization: req.headers.authorization });
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end('hello from pinned server');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const dnsLookup = lookupReturning([{ address: '127.0.0.1', family: 4 }]);
    // Explicit allowPrivate for the local test, exercising node:http pinning path.
    const response = await safeFetch(
      `http://pinned.example.test:${port}/hello`,
      { headers: { 'x-test': '1' } },
      {
        dnsLookup,
        allowHttp: true,
        allowPrivate: true,
        maxRedirects: 0,
      },
    );
    assert.equal(response.status, 200);
    assert.equal(response.url, `http://pinned.example.test:${port}/hello`);
    assert.equal(await response.text(), 'hello from pinned server');
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, '/hello');
    assert.equal(requests[0].host, `pinned.example.test:${port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('pinned Node transport rejects a live re-resolution that rebinds to loopback', async () => {
  let hits = 0;
  const server = http.createServer((req, res) => {
    hits += 1;
    res.writeHead(200);
    res.end('should not be reached');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const connectDnsLookup = async () => [{ address: '127.0.0.1', family: 4 }];
    await assert.rejects(
      safeFetch(
        `https://cdn.example.com:${port}/x`,
        {},
        {
          dnsLookup: lookupReturning([PUBLIC]),
          connectDnsLookup,
          allowPrivate: false,
        },
      ),
      /DNS rebinding|disallowed/i,
    );
    assert.equal(hits, 0, 'rebound request must never hit the loopback server');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('pinned Node transport handles bodyless HTTP statuses 204, 205 and 304', async () => {
  // The Fetch Response constructor throws for a body on 204/205/304. The
  // adapter must not pass one, must not crash the process, and must still
  // return the status, headers and URL.
  const hits = [];
  const server = http.createServer((req, res) => {
    const code = Number(new URL(req.url, 'http://x').searchParams.get('code'));
    hits.push(code);
    if (code === 304) {
      res.writeHead(304, { etag: '"v1"', 'x-empty': '1' });
      res.end();
      return;
    }
    res.writeHead(code, { 'x-empty': '1' });
    res.end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const uncaught = [];
  const onUncaught = (err) => uncaught.push(err);
  process.on('uncaughtException', onUncaught);
  try {
    const dnsLookup = lookupReturning([{ address: '127.0.0.1', family: 4 }]);
    for (const code of [204, 205, 304]) {
      const url = `http://pinned.example.test:${port}/empty?code=${code}`;
      const response = await safeFetch(url, {}, { dnsLookup, allowHttp: true, allowPrivate: true, maxRedirects: 0 });
      assert.equal(response.status, code);
      assert.equal(response.url, url);
      assert.equal(response.headers.get('x-empty'), '1');
      if (code === 304) assert.equal(response.headers.get('etag'), '"v1"');
      assert.equal(await response.text(), '', `status ${code} must read as an empty body`);
    }
    assert.deepEqual(hits, [204, 205, 304]);
    assert.deepEqual(uncaught, [], 'no uncaught exception may escape the response callback');
  } finally {
    process.removeListener('uncaughtException', onUncaught);
    await new Promise((resolve) => server.close(resolve));
  }
});

test('pinned lookup only hands back validated addresses', async () => {
  // Exercises the internal pinned lookup through a fake fetch path that does
  // not need a network: validation resolves one public IP; no second lookup.
  let lookupCalls = 0;
  const dnsLookup = async () => {
    lookupCalls += 1;
    return [PUBLIC];
  };
  const fetchImpl = fakeFetch(() => new Response('ok', { status: 200 }));
  await safeFetch('https://cdn.example.com/a', {}, { fetchImpl, dnsLookup });
  assert.equal(lookupCalls, 1);
});

test('downloadBlobToTemp works for a validated public blob with no redirect', async () => {
  const tempDir = await mkdtemp(path.join(tmpdir(), 'knolo-ssrf-blob-'));
  try {
    const payload = Buffer.from('artifact-bytes');
    const fetchImpl = fakeFetch((url) => {
      assert.equal(url, 'https://blobs.example.com/abc');
      return new Response(payload, {
        status: 200,
        headers: { 'content-length': String(payload.length) },
      });
    });
    const result = await downloadBlobToTemp('https://blobs.example.com/abc', {
      tempDir,
      expectedSize: payload.length,
      fetchImpl,
      dnsLookup: lookupReturning([PUBLIC]),
    });
    assert.equal(result.sizeBytes, payload.length);
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});
