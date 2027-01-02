import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { adoptExchangeReceipt } from '../dist/adopt.js';
import { receiptPath } from '../dist/paths.js';

function makeValidConfig(overrides = {}) {
  return {
    identity: { principal: 'agent-b' },
    policy: {
      adopt: 'allow',
      receive: {
        senders: ['agent-a'],
        maxBytes: 1024 * 1024,
      },
    },
    ...overrides,
  };
}

test('adoptExchangeReceipt rejects exotic/prototype-stripped built-ins for config, policy, and input', async () => {
  const strippedErr = new Error('exotic');
  Object.setPrototypeOf(strippedErr, null);
  const tagSpoofedErr = Object.assign(new Error('spoof'), {
    [Symbol.toStringTag]: 'Object',
    policy: {
      adopt: 'allow',
      receive: { senders: ['agent-a'], maxBytes: 1024 },
    },
    identity: { principal: 'agent-b' },
  });
  const reparentedDate = new Date();
  Object.setPrototypeOf(reparentedDate, Object.prototype);

  const validInput = { receiptId: 'r1', storePath: 'store.v5' };
  await assert.rejects(
    () => adoptExchangeReceipt(strippedErr, validInput),
    /config must be an object/
  );
  await assert.rejects(
    () => adoptExchangeReceipt(tagSpoofedErr, validInput),
    /config must be an object/
  );
  await assert.rejects(
    () => adoptExchangeReceipt(reparentedDate, validInput),
    /config must be an object/
  );

  const validCfg = makeValidConfig();
  await assert.rejects(
    () => adoptExchangeReceipt(validCfg, strippedErr),
    /input must be an object/
  );
  await assert.rejects(
    () => adoptExchangeReceipt(validCfg, reparentedDate),
    /input must be an object/
  );
  const fakeArgs = (function () {
    return arguments;
  })();
  await assert.rejects(
    () => adoptExchangeReceipt(validCfg, fakeArgs),
    /input must be an object/
  );

  const rejected = Promise.reject(new Error('probe'));
  rejected.catch(() => {});
  const strippedExotics = [
    Object.setPrototypeOf(new WeakRef({}), null),
    Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
    Object.setPrototypeOf(Promise.resolve(), null),
    Object.setPrototypeOf(rejected, null),
  ];
  for (const exotic of strippedExotics) {
    await assert.rejects(
      () => adoptExchangeReceipt(exotic, validInput),
      /V5 exchange adopt config must be an object\./
    );
    await assert.rejects(
      () => adoptExchangeReceipt(validCfg, exotic),
      /V5 exchange adopt input must be an object\./
    );
  }

  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  await assert.rejects(
    () => adoptExchangeReceipt(revoked.proxy, validInput),
    /V5 exchange adopt config must be an object\./
  );
  await assert.rejects(
    () => adoptExchangeReceipt(validCfg, revoked.proxy),
    /V5 exchange adopt input must be an object\./
  );
});

test('adoptExchangeReceipt validates own receive policy senders, maxBytes, and identity principal after receipt read', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-adopt-guards-'));
  try {
    const receiptId = `sha256-${'aa'.repeat(32)}`;
    const rPath = receiptPath(dir, receiptId);
    await mkdir(path.dirname(rPath), { recursive: true });
    await writeFile(rPath, new Uint8Array([0xa0]));
    const validInput = {
      receiptId,
      storePath: path.join(dir, 'store.v5'),
      homeDir: dir,
    };

    const sparseSenders = new Array(2);
    sparseSenders[0] = 'agent-a';
    await assert.rejects(
      () =>
        adoptExchangeReceipt(
          makeValidConfig({
            policy: {
              adopt: 'allow',
              receive: { senders: sparseSenders, maxBytes: 1024 },
            },
          }),
          validInput
        ),
      /senders must contain strings/
    );
    await assert.rejects(
      () =>
        adoptExchangeReceipt(
          makeValidConfig({
            policy: {
              adopt: 'allow',
              receive: { senders: ['agent-a'], maxBytes: -0 },
            },
          }),
          validInput
        ),
      /maxBytes must be a positive safe integer/
    );
    await assert.rejects(
      () =>
        adoptExchangeReceipt(
          makeValidConfig({
            identity: Object.create({ principal: 'agent-b' }),
          }),
          validInput
        ),
      /identity config must be an object/
    );
    await assert.rejects(
      () =>
        adoptExchangeReceipt(
          makeValidConfig({
            identity: { principal: '   ' },
          }),
          validInput
        ),
      /principal must be a non-empty string/
    );
    class CustomIdentity {
      principal = 'agent-b';
    }
    await assert.rejects(
      () =>
        adoptExchangeReceipt(
          makeValidConfig({
            identity: new CustomIdentity(),
          }),
          validInput
        ),
      /identity config must be an object/
    );
    await assert.rejects(
      () =>
        adoptExchangeReceipt(
          makeValidConfig({ identity: Object.create(null) }),
          validInput
        ),
      /principal must be a non-empty string/
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('adoptExchangeReceipt rejects stripped URL/URLSearchParams/DOMException, sparse 10M senders in O(1), and 0->-0 mutating senders length', async () => {
  const validInput = { receiptId: 'r1', storePath: 'store.v5' };
  const validCfg = makeValidConfig();
  for (const exotic of [
    Object.setPrototypeOf(new URL('https://example.com'), null),
    Object.setPrototypeOf(new URL('https://example.com'), Object.prototype),
    Object.setPrototypeOf(new URLSearchParams('a=1'), null),
    Object.setPrototypeOf(new DOMException('boom'), null),
    Object.setPrototypeOf(new DOMException('boom'), Object.prototype),
  ]) {
    await assert.rejects(
      () => adoptExchangeReceipt(exotic, validInput),
      /V5 exchange adopt config must be an object\./
    );
    await assert.rejects(
      () => adoptExchangeReceipt(validCfg, exotic),
      /V5 exchange adopt input must be an object\./
    );
  }

  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-adopt-sparse-'));
  try {
    const receiptId = `sha256-${'bb'.repeat(32)}`;
    const rPath = receiptPath(dir, receiptId);
    await mkdir(path.dirname(rPath), { recursive: true });
    await writeFile(rPath, new Uint8Array([0xa0]));
    const input = {
      receiptId,
      storePath: path.join(dir, 'store.v5'),
      homeDir: dir,
    };

    const sparse10M = new Array(10_000_000);
    const t0 = performance.now();
    await assert.rejects(
      () =>
        adoptExchangeReceipt(
          makeValidConfig({
            policy: {
              adopt: 'allow',
              receive: { senders: sparse10M, maxBytes: 1024 },
            },
          }),
          input
        ),
      /senders must contain strings/
    );
    assert.ok(performance.now() - t0 < 500);

    let reads = 0;
    const mutLen = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') {
          reads += 1;
          return reads === 1 ? 0 : -0;
        }
        return Reflect.get(target, prop, receiver);
      },
    });
    await assert.rejects(
      () =>
        adoptExchangeReceipt(
          makeValidConfig({
            policy: {
              adopt: 'allow',
              receive: { senders: mutLen, maxBytes: 1024 },
            },
          }),
          input
        ),
      /senders must be an array/
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('adoptExchangeReceipt fails closed on throwing homeDir/now getters and mid-call Proxy revocation', async () => {
  const validCfg = makeValidConfig();
  const baseInput = {
    storePath: 'store.v5',
    receiptId: 'rec-missing-xyz',
  };

  await assert.rejects(
    () =>
      adoptExchangeReceipt(validCfg, {
        ...baseInput,
        get homeDir() {
          throw new Error('HOSTILE_HOMEDIR_GETTER');
        },
      }),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /homeDir could not be read/.test(err.message)
  );

  await assert.rejects(
    () =>
      adoptExchangeReceipt(validCfg, {
        ...baseInput,
        get now() {
          throw new Error('HOSTILE_NOW_GETTER');
        },
      }),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /now could not be read/.test(err.message)
  );

  let revoked = false;
  const rev = Proxy.revocable(
    { storePath: 'store.v5', receiptId: 'rec-missing-xyz' },
    {
      get(target, prop, receiver) {
        const val = Reflect.get(target, prop, receiver);
        if (prop === 'storePath' && !revoked) {
          revoked = true;
          rev.revoke();
        }
        return val;
      },
    }
  );
  await assert.rejects(
    () => adoptExchangeReceipt(validCfg, rev.proxy),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /could not be read/.test(err.message)
  );
});
