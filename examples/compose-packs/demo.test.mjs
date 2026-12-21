import assert from 'node:assert/strict';
import test from 'node:test';

import { runTwoPackComposeDemo } from './demo.mjs';

test('derived pack cites two Apache-2.0 upstream packs via compose and attest without altering their stateRoots', async () => {
  const result = await runTwoPackComposeDemo();

  assert.equal(result.stateRootsUnchanged, true);
  assert.notEqual(result.beforeRoots.sla, result.beforeRoots.security);
  assert.notEqual(result.beforeRoots.derived, result.beforeRoots.sla);
  assert.notEqual(result.beforeRoots.derived, result.beforeRoots.security);

  assert.deepEqual(result.memberAliases, ['security-policy', 'sla-baseline']);
  assert.match(result.compositionRoot, /^sha256-[a-f0-9]{64}$/);
  assert.match(result.composeVerifyStdout, /VERIFIED/);

  assert.equal(result.attestStatement, 'cited');
  assert.match(result.attestVerifyStdout, /VERIFIED/);

  assert.equal(result.tamperedRejected, true);
  assert.match(result.tamperedOutput, /COMPOSITION_DIGEST_MISMATCH/);
});
