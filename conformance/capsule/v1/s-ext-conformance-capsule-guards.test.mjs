import assert from 'node:assert/strict';
import test from 'node:test';
import { runCapsuleConformance } from './run.mjs';

test('runCapsuleConformance is re-entrant, verifies deterministic round-trip, and returns sorted cases', async () => {
  const first = await runCapsuleConformance();
  const second = await runCapsuleConformance();
  assert.deepEqual(first, second);
  assert.deepEqual(first.cases, [
    'object-root-mismatch',
    'state-root-mismatch',
    'swapped-object-body',
    'valid-capsule',
  ]);
  assert.match(first.stateRoot, /^sha256-[0-9a-f]{64}$/);
});
