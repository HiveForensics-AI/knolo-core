import assert from 'node:assert/strict';
import test from 'node:test';
import { adoptExchangeReceipt } from '../dist/adopt.js';

test('adoptExchangeReceipt rejects reparented exotic built-ins for config, policy, and input', async () => {
  const exoticConfig = Object.setPrototypeOf(new Date(), Object.prototype);
  exoticConfig.policy = { adopt: 'allow' };
  await assert.rejects(
    () =>
      adoptExchangeReceipt(exoticConfig, {
        receiptId: 'r1',
        storePath: '/tmp/s',
      }),
    /config must be an object/
  );

  const exoticPolicy = Object.setPrototypeOf(new Map(), Object.prototype);
  exoticPolicy.adopt = 'allow';
  await assert.rejects(
    () =>
      adoptExchangeReceipt(
        { policy: exoticPolicy },
        { receiptId: 'r1', storePath: '/tmp/s' }
      ),
    /adopt is deny/
  );

  const exoticInput = Object.setPrototypeOf(new Set(), Object.prototype);
  exoticInput.receiptId = 'r1';
  exoticInput.storePath = '/tmp/s';
  await assert.rejects(
    () => adoptExchangeReceipt({ policy: { adopt: 'allow' } }, exoticInput),
    /input must be an object/
  );
});
