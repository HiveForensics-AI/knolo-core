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
