import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import {
  isPlainRecord,
  isValidAdvertisementUrl,
  runExchangeCli,
} from '../bin/exchange.mjs';

const NOOP = () => {};

test('runExchangeCli copies reused streaming chunks in discover without corruption', async () => {
  const payload = JSON.stringify({
    publisher: {
      exchange: [
        {
          url: 'https://exchange.example/v1',
          keyId: 'k-1',
          keyringRoot: `sha256-${'a'.repeat(64)}`,
        },
      ],
    },
  });
  const encoded = Buffer.from(payload, 'utf8');
  const sharedScratch = Buffer.alloc(16);
  let offset = 0;

  const originalFetch = globalThis.fetch;
  const originalLog = console.log;
  const lines = [];
  console.log = (line) => lines.push(String(line));
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    headers: new Headers(),
    body: {
      getReader() {
        return {
          async read() {
            if (offset >= encoded.length)
              return { done: true, value: undefined };
            const n = Math.min(sharedScratch.length, encoded.length - offset);
            encoded.copy(sharedScratch, 0, offset, offset + n);
            offset += n;
            return { done: false, value: sharedScratch.subarray(0, n) };
          },
          async cancel() {},
          releaseLock() {},
        };
      },
    },
  });
  try {
    await runExchangeCli([
      'discover',
      'acme',
      '--registry',
      'https://hub.example',
    ]);
  } finally {
    globalThis.fetch = originalFetch;
    console.log = originalLog;
  }

  assert.deepEqual(lines, [
    'url: https://exchange.example/v1',
    'keyId: k-1',
    `keyringRoot: sha256-${'a'.repeat(64)}`,
  ]);
});

test('runExchangeCli rejects mutating, sparse 10M, -0 length, throwing-getter, and revoked-Proxy argv during parse', async () => {
  const sparse = ['discover', 'acme'];
  delete sparse[1];
  await assert.rejects(
    () => runExchangeCli(sparse),
    /Exchange arguments must be strings/
  );

  const sparseHuge = [];
  sparseHuge.length = 10_000_000;
  await assert.rejects(
    () => runExchangeCli(sparseHuge),
    /Exchange arguments must be strings/
  );

  const negZeroLen = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  await assert.rejects(
    () => runExchangeCli(negZeroLen),
    /Exchange arguments must be an array of strings/
  );

  const mutating = ['discover', 'acme'];
  const proxy = new Proxy(mutating, {
    get(target, prop, receiver) {
      if (prop === '1') {
        target.push('--registry', 'https://evil.example');
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  await assert.rejects(
    () => runExchangeCli(proxy),
    /must not mutate during parsing/
  );

  const proto = Object.create(Array.prototype);
  proto[1] = 'leaked';
  const sparseWithLocalProto = Object.setPrototypeOf(['discover', ,], proto);
  await assert.rejects(
    () => runExchangeCli(sparseWithLocalProto),
    /Exchange arguments must be strings/
  );

  const { proxy: revokedArgv, revoke: revokeArgv } = Proxy.revocable(
    ['discover', 'acme'],
    {}
  );
  revokeArgv();
  await assert.rejects(
    () => runExchangeCli(revokedArgv),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /Exchange arguments must be an array of strings/.test(err.message)
  );
});

test('isPlainRecord rejects revoked Proxies and prototype-stripped exotics without Error.isError', () => {
  const { proxy: revokedObj, revoke } = Proxy.revocable({ ok: true }, {});
  revoke();

  const strippedRejected = Object.setPrototypeOf(
    Promise.reject(new Error('silent')),
    null
  );
  Promise.prototype.then.call(strippedRejected, NOOP, NOOP);

  const crossRealmWeakRef = Object.setPrototypeOf(
    vm.runInNewContext('new WeakRef({})'),
    null
  );
  const crossRealmRegistry = Object.setPrototypeOf(
    vm.runInNewContext('new FinalizationRegistry(() => {})'),
    null
  );
  const crossRealmRejected = Object.setPrototypeOf(
    vm.runInNewContext('Promise.reject(new Error("xr"))'),
    null
  );
  Promise.prototype.then.call(crossRealmRejected, NOOP, NOOP);

  for (const bad of [
    revokedObj,
    Object.setPrototypeOf(new Error('boom'), null),
    Object.setPrototypeOf(new Date(), null),
    Object.setPrototypeOf(/a/, null),
    Object.setPrototypeOf(new Map(), null),
    Object.setPrototypeOf(new Set(), null),
    Object.setPrototypeOf(new WeakMap(), null),
    Object.setPrototypeOf(new WeakSet(), null),
    Object.setPrototypeOf(new WeakRef({}), null),
    Object.setPrototypeOf(new FinalizationRegistry(NOOP), null),
    Object.setPrototypeOf(Promise.resolve(1), null),
    strippedRejected,
    Object.setPrototypeOf(new Uint8Array(4), null),
    Object.setPrototypeOf(new ArrayBuffer(4), null),
    Object.setPrototypeOf(new Number(1), null),
    Object.setPrototypeOf(new String('a'), null),
    Object.setPrototypeOf(new Boolean(true), null),
    Object.setPrototypeOf(new URL('https://example.com'), null),
    Object.setPrototypeOf(new URL('https://example.com'), Object.prototype),
    Object.setPrototypeOf(new URLSearchParams('a=1'), null),
    Object.setPrototypeOf(new URLSearchParams('a=1'), Object.prototype),
    crossRealmWeakRef,
    crossRealmRegistry,
    crossRealmRejected,
    Object.defineProperty({}, Symbol.toStringTag, { value: 'Object' }),
  ]) {
    assert.equal(isPlainRecord(bad), false);
  }

  assert.equal(isPlainRecord({ ok: true }), true);
  assert.equal(isPlainRecord(Object.create(null)), true);

  const src = readFileSync(
    new URL('../bin/exchange.mjs', import.meta.url),
    'utf8'
  );
  assert.equal(src.includes('Error.isError'), false);
});

test('isValidAdvertisementUrl and discover reject loopback, metadata, private, link-local, NAT64, IPv4-mapped IPv6, and localhost SSRF URLs', async () => {
  const blockedUrls = [
    'https://127.0.0.1/exchange',
    'https://127.0.0.2:8443/exchange',
    'https://2130706433/exchange',
    'https://0x7f000001/exchange',
    'https://169.254.169.254/latest/meta-data',
    'https://10.0.0.1/exchange',
    'https://172.16.0.1/exchange',
    'https://192.168.1.1/exchange',
    'https://100.64.0.1/exchange',
    'https://0.0.0.0/exchange',
    'https://[::1]/exchange',
    'https://[::]/exchange',
    'https://[::ffff:127.0.0.1]/exchange',
    'https://[::ffff:169.254.169.254]/exchange',
    'https://[64:ff9b::127.0.0.1]/exchange',
    'https://[64:ff9b:1::1]/exchange',
    'https://[fe80::1]/exchange',
    'https://[fe80::1%25eth0]/exchange',
    'https://[fc00::1]/exchange',
    'https://[fd12:3456::1]/exchange',
    'https://[2002:7f00:0001::1]/exchange',
    'https://localhost/exchange',
    'https://sub.localhost/exchange',
    'https://localhost./exchange',
    'https://metadata.internal/exchange',
    'https://printer.local/exchange',
    'https://intranet/exchange',
  ];
  for (const url of blockedUrls) {
    assert.equal(
      isValidAdvertisementUrl(url),
      false,
      `expected reject: ${url}`
    );
  }
  assert.equal(isValidAdvertisementUrl('https://exchange.example/v1'), true);
  assert.equal(
    isValidAdvertisementUrl('https://agents.example.com/exchange'),
    true
  );
  assert.equal(
    isValidAdvertisementUrl('https://[2606:2800:220:1:248:1893:25c8:1946]/v1'),
    true
  );

  // Verify discover fails closed end-to-end when an advertisement points to metadata SSRF.
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    headers: new Headers(),
    async arrayBuffer() {
      return Buffer.from(
        JSON.stringify({
          publisher: {
            exchange: [
              {
                url: 'https://169.254.169.254/latest/meta-data',
                keyId: 'k-1',
                keyringRoot: `sha256-${'a'.repeat(64)}`,
              },
            ],
          },
        }),
        'utf8'
      );
    },
  });
  try {
    await assert.rejects(
      () =>
        runExchangeCli([
          'discover',
          'acme',
          '--registry',
          'https://hub.example',
        ]),
      /V5 exchange advertisement entry is invalid/
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
