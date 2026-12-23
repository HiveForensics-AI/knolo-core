import assert from 'node:assert/strict';
import test from 'node:test';
import { isPlainRecord, runExchangeCli } from '../bin/exchange.mjs';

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
            if (offset >= encoded.length) return { done: true, value: undefined };
            const n = Math.min(sharedScratch.length, encoded.length - offset);
            encoded.copy(sharedScratch, 0, offset, offset + n);
            offset += n;
            // Reuse the same underlying Uint8Array view across chunks.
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

test('runExchangeCli rejects mutating argv arrays and sparse holes during parse', async () => {
  const sparse = ['discover', 'acme'];
  delete sparse[1];
  await assert.rejects(
    () => runExchangeCli(sparse),
    /Exchange arguments must be strings/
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

  // Local prototype chain must not satisfy own-property checks on sparse argv
  const proto = Object.create(Array.prototype);
  proto[1] = 'leaked';
  const sparseWithLocalProto = Object.setPrototypeOf(['discover', ,], proto);
  await assert.rejects(
    () => runExchangeCli(sparseWithLocalProto),
    /Exchange arguments must be strings/
  );

  // Revoked Proxy argv fails closed as a non-array
  const { proxy: revokedArgv, revoke: revokeArgv } = Proxy.revocable(
    ['discover', 'acme'],
    {}
  );
  revokeArgv();
  await assert.rejects(
    () => runExchangeCli(revokedArgv),
    /Exchange arguments must be an array of strings/
  );
});

test('isPlainRecord rejects revoked Proxies and prototype-stripped WeakRef, FinalizationRegistry, Promise, and Error', () => {
  const { proxy: revokedObj, revoke } = Proxy.revocable({ ok: true }, {});
  revoke();
  assert.equal(isPlainRecord(revokedObj), false);

  const strippedWeakRef = Object.setPrototypeOf(new WeakRef({}), null);
  assert.equal(isPlainRecord(strippedWeakRef), false);

  const strippedRegistry = Object.setPrototypeOf(
    new FinalizationRegistry(() => {}),
    null
  );
  assert.equal(isPlainRecord(strippedRegistry), false);

  const strippedPromise = Object.setPrototypeOf(Promise.resolve(1), null);
  assert.equal(isPlainRecord(strippedPromise), false);

  const strippedRejected = Object.setPrototypeOf(
    Promise.reject(new Error('silent')),
    null
  );
  Promise.prototype.then.call(
    strippedRejected,
    () => {},
    () => {}
  );
  assert.equal(isPlainRecord(strippedRejected), false);

  const strippedError = Object.setPrototypeOf(new Error('boom'), null);
  assert.equal(isPlainRecord(strippedError), false);

  assert.equal(isPlainRecord({ ok: true }), true);
  assert.equal(isPlainRecord(Object.create(null)), true);
});
