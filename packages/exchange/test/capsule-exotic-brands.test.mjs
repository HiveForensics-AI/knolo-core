import assert from 'node:assert/strict';
import test from 'node:test';
import { attachExchangeCapsule } from '../dist/capsule.js';

test('attachExchangeCapsule rejects reparented exotic built-ins and -0/non-finite now', async () => {
  const exoticInput = Object.setPrototypeOf(new Date(), Object.prototype);
  exoticInput.expectedRecipient = 'agent-a';
  exoticInput.offer = {};
  exoticInput.keyring = {};
  exoticInput.now = 100;
  await assert.rejects(
    () => attachExchangeCapsule(exoticInput),
    /input must be an object/
  );

  const exoticOffer = Object.setPrototypeOf(new Map(), Object.prototype);
  await assert.rejects(
    () =>
      attachExchangeCapsule({
        expectedRecipient: 'agent-a',
        offer: exoticOffer,
        capsule: {},
        keyring: {},
        now: 100,
      }),
    /offer must be an object/
  );

  const exoticKeyring = Object.setPrototypeOf(new Set(), Object.prototype);
  await assert.rejects(
    () =>
      attachExchangeCapsule({
        expectedRecipient: 'agent-a',
        offer: {},
        capsule: {},
        keyring: exoticKeyring,
        now: 100,
      }),
    /keyring must be an object/
  );

  for (const badNow of [-0, Number.NaN, Infinity, '100']) {
    await assert.rejects(
      () =>
        attachExchangeCapsule({
          expectedRecipient: 'agent-a',
          offer: {},
          capsule: {},
          keyring: {},
          now: badNow,
        }),
      /timestamp must be a finite number/
    );
  }
});
