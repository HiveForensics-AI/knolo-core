import assert from 'node:assert/strict';
import test from 'node:test';

import { runReceiptRedactionWalkthrough } from './walkthrough.mjs';

test('search-to-share receipt walkthrough exports, redacts caller, verifies, cites, and fails closed on hidden query', async () => {
  const result = await runReceiptRedactionWalkthrough();

  assert.match(result.receiptId, /^qr_[a-f0-9]{24}$/);

  // Unredacted bundle retains caller and recordDigest
  assert.equal(result.unredactedHasCaller, true);
  assert.equal(result.unredactedHasRecordDigest, true);

  // Redacted bundle strips caller and recordDigest, marks redacted.caller=true,
  // and keeps the query text because the query plan is part of replay verification.
  assert.deepEqual(result.redactedFlag, { caller: true });
  assert.equal(result.redactedHasCaller, false);
  assert.equal(result.redactedHasRecordDigest, false);
  assert.equal(result.redactedQueryRetained, 'enterprise refunds');

  // Redacted bundle still replays queryResult and authorization cleanly
  assert.equal(result.verifyReport.ok, true);
  assert.equal(result.verifyReport.redactedCaller, true);
  assert.equal(result.verifyReport.integrity, 'record-and-replay');
  assert.equal(result.verifyReport.decision, 'allow');

  // knolo receipt cite emits a valid knolo-verified-answer-v1 object
  assert.equal(result.verifiedAnswer.version, 'knolo-verified-answer-v1');
  assert.equal(
    result.verifiedAnswer.pack.byteSha256,
    result.packPin.byteSha256
  );
  assert.equal(result.verifiedAnswer.pack.stateRoot, result.packPin.stateRoot);
  assert.match(result.verifiedAnswer.bundleSha256, /^sha256-[a-f0-9]{64}$/);

  // Every attempt to hide or strip the query must fail closed in both CLI and @knolo/core
  assert.equal(result.tamperCases.length, 3);
  for (const tc of result.tamperCases) {
    assert.equal(
      tc.cliRejected,
      true,
      `CLI failed to reject tamper case: ${tc.case}`
    );
    assert.equal(
      tc.coreRejected,
      true,
      `Core failed to reject tamper case: ${tc.case}`
    );
    assert.ok(tc.error && tc.error.length > 0);
  }
});
