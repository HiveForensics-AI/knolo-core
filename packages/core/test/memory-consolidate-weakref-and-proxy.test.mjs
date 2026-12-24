import assert from 'node:assert/strict';
import test from 'node:test';
import { consolidateMemories } from '../dist/index.js';

test('consolidateMemories rejects stripped WeakRef, FinalizationRegistry, and revoked Proxy inputs', () => {
  const strippedWeakRef = Object.setPrototypeOf(new WeakRef({}), null);
  assert.throws(
    () => consolidateMemories([], strippedWeakRef),
    /options must be an object/i
  );

  const strippedFinReg = Object.setPrototypeOf(
    new FinalizationRegistry(() => {}),
    null
  );
  assert.throws(
    () => consolidateMemories([], strippedFinReg),
    /options must be an object/i
  );

  const revokedOpts = Proxy.revocable({}, {});
  revokedOpts.revoke();
  assert.throws(
    () => consolidateMemories([], revokedOpts.proxy),
    /options must be an object/i
  );

  const revokedInput = Proxy.revocable([], {});
  revokedInput.revoke();
  assert.throws(
    () => consolidateMemories(revokedInput.proxy),
    /requires a cortex or memories array/i
  );
});
