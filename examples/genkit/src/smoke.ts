/**
 * Offline smoke for the Firebase Genkit + Knolo verified MCP host integration.
 * No model call, no API key, no network listener.
 * Usage: npm run smoke (from examples/genkit)
 */

import assert from 'node:assert/strict';
import { readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { genkit } from 'genkit';
import { createMultiPackFixtureWorkspace } from './fixtures.js';
import { createVerifiedKnoloFlows } from './flow.js';
import {
  createKnoloMcpHost,
  discoverKnoloTools,
  READ_ONLY_KNOLO_TOOLS,
} from './host.js';

const workspace = await createMultiPackFixtureWorkspace('knolo-genkit-smoke-');
try {
  const ai = genkit({});
  const host = createKnoloMcpHost({ configPath: workspace.configPath });
  try {
    const tools = await discoverKnoloTools(ai, host);
    assert.deepEqual(tools.names, [...READ_ONLY_KNOLO_TOOLS]);

    const bundlesDir = path.join(workspace.rootDir, 'bundles');
    const { knoloVerifiedAnswerFlow, knoloVerifyReceiptFlow } =
      createVerifiedKnoloFlows({
        ai,
        tools,
        configPath: workspace.configPath,
        bundleOutDir: bundlesDir,
      });

    // 1. Allowed query against pinned refund-policy pack -> verified.
    const verified = await knoloVerifiedAnswerFlow({
      question: 'enterprise refunds',
      imageId: 'refund-policy',
    });
    assert.equal(verified.status, 'verified');
    assert.match(verified.excerpt, /Annual enterprise refunds/);
    assert.equal(verified.verifyReport.ok, true);
    assert.equal(verified.verifyReport.redactedCaller, true);
    assert.equal(verified.citation.version, 'knolo-verified-answer-v1');

    // 2. Policy-denied mount -> fail-closed abstention.
    const denied = await knoloVerifiedAnswerFlow({
      question: 'executive compensation',
      imageId: 'restricted-hr',
    });
    assert.equal(denied.status, 'abstain');
    assert.equal(denied.reason, 'POLICY_DENIED');

    // 3. Zero-hit query -> fail-closed abstention.
    const zeroHit = await knoloVerifiedAnswerFlow({
      question: 'nonexistent quantum zebra',
      imageId: 'refund-policy',
    });
    assert.equal(zeroHit.status, 'abstain');
    assert.equal(zeroHit.reason, 'NO_VERIFIED_EVIDENCE');

    // 4. Cross-pack receipt substitution -> fail-closed abstention.
    const wrongPack = await knoloVerifyReceiptFlow({
      bundlePath: verified.bundlePath,
      packPath: workspace.packs.securityRunbook.imagePath,
      expectedPack: {
        sha256: workspace.packs.securityRunbook.sha256,
        stateRoot: workspace.packs.securityRunbook.stateRoot,
      },
      expectedQuery: 'enterprise refunds',
    });
    assert.equal(wrongPack.status, 'abstain');
    assert.equal(wrongPack.reason, 'RECEIPT_VERIFY_FAILED');

    // 5. Cross-question receipt substitution -> fail-closed abstention.
    const wrongQuestion = await knoloVerifyReceiptFlow({
      bundlePath: verified.bundlePath,
      packPath: workspace.packs.refundPolicy.imagePath,
      expectedPack: {
        sha256: workspace.packs.refundPolicy.sha256,
        stateRoot: workspace.packs.refundPolicy.stateRoot,
      },
      expectedQuery: 'monthly prorated cancellation',
    });
    assert.equal(wrongQuestion.status, 'abstain');
    assert.equal(wrongQuestion.reason, 'QUERY_MISMATCH');

    // 6. Tampered .v5 image (1-byte flip) -> fail-closed abstention.
    const tamperedPackPath = path.join(workspace.rootDir, 'refund-tampered.v5');
    const packBytes = Buffer.from(
      await readFile(workspace.packs.refundPolicy.imagePath)
    );
    packBytes[packBytes.length - 1] =
      (packBytes[packBytes.length - 1] ?? 0) ^ 0xff;
    await writeFile(tamperedPackPath, packBytes);
    const tamperedPack = await knoloVerifyReceiptFlow({
      bundlePath: verified.bundlePath,
      packPath: tamperedPackPath,
      expectedQuery: 'enterprise refunds',
    });
    assert.equal(tamperedPack.status, 'abstain');
    assert.equal(tamperedPack.reason, 'RECEIPT_VERIFY_FAILED');

    process.stdout.write(
      `${JSON.stringify(
        {
          ok: true,
          host: 'firebase-genkit',
          tools: tools.names,
          verifiedReceiptId: verified.receiptId,
          bundleSha256: verified.citation.bundleSha256,
          packSha256: verified.verifyReport.byteSha256,
          stateRoot: verified.verifyReport.stateRoot,
          abstentionsVerified: {
            policyDenied: denied.reason,
            zeroHit: zeroHit.reason,
            wrongPack: wrongPack.reason,
            wrongQuestion: wrongQuestion.reason,
            tamperedPack: tamperedPack.reason,
          },
          modelCalled: false,
        },
        null,
        2
      )}\n`
    );
  } finally {
    await host.close();
  }
} finally {
  await rm(workspace.rootDir, { recursive: true, force: true });
}
