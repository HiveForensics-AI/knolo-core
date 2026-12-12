import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { genkit } from 'genkit';
import {
  createMultiPackFixtureWorkspace,
  type MultiPackFixtureWorkspace,
} from '../fixtures.js';
import { createVerifiedKnoloFlows } from '../flow.js';
import {
  createKnoloMcpHost,
  discoverKnoloTools,
  normalizeDraft2020SchemaInPlace,
  parseMcpToolPayload,
  READ_ONLY_KNOLO_TOOLS,
  resolveMcpConfigPath,
} from '../host.js';
import {
  exportReceiptBundle,
  RECEIPT_INTEGRITY_DISCLAIMER,
  runKnoloCli,
  verifyReceiptBundleAndCite,
} from '../receipt-gate.js';

function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

test('resolveMcpConfigPath fails closed on relative paths and returns undefined when unset', () => {
  assert.equal(resolveMcpConfigPath({}), undefined);
  assert.throws(
    () => resolveMcpConfigPath({ KNOLO_MCP_CONFIG: 'relative/knolo-mcp.json' }),
    /absolute path/
  );
  const abs = path.resolve('knolo-mcp.json');
  assert.equal(resolveMcpConfigPath({ KNOLO_MCP_CONFIG: abs }), abs);
});

test('createKnoloMcpHost rejects relative or missing configPath fail-closed', () => {
  assert.throws(
    () => createKnoloMcpHost({ configPath: 'relative/config.json' }),
    /absolute path/
  );
});

test('normalizeDraft2020SchemaInPlace strips only 2020-12 $schema while preserving constraints', () => {
  const schema: Record<string, unknown> = {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'object',
    properties: {
      query: { type: 'string', minLength: 1 },
      nested: {
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        type: 'integer',
        minimum: 1,
      },
    },
    required: ['query'],
  };
  normalizeDraft2020SchemaInPlace(schema);
  assert.equal('$schema' in schema, false);
  const props = schema.properties as Record<string, Record<string, unknown>>;
  assert.equal(props.query?.minLength, 1);
  assert.equal('$schema' in (props.nested ?? {}), false);
  assert.equal(props.nested?.minimum, 1);
});

test('Firebase Genkit host mounts multi-pack stdio MCP, verifies receipts, and fails closed across all abstention paths', async (t) => {
  const workspace: MultiPackFixtureWorkspace =
    await createMultiPackFixtureWorkspace('knolo-genkit-test-');
  const ai = genkit({});
  const host = createKnoloMcpHost({ configPath: workspace.configPath });
  const bundlesDir = path.join(workspace.rootDir, 'bundles');

  t.after(async () => {
    await host.close();
    await rm(workspace.rootDir, { recursive: true, force: true });
  });

  const tools = await discoverKnoloTools(ai, host);
  const { knoloVerifiedAnswerFlow, knoloVerifyReceiptFlow } =
    createVerifiedKnoloFlows({
      ai,
      tools,
      configPath: workspace.configPath,
      bundleOutDir: bundlesDir,
    });

  await t.test(
    'discovers exactly the 4 read-only Knolo tools, enforces Ajv input validation, and verifies all 4 pinned mounts',
    async () => {
      assert.deepEqual(tools.names, [...READ_ONLY_KNOLO_TOOLS]);
      await assert.rejects(async () => {
        await tools.search({ query: '' });
      }, /Schema validation failed|INVALID_ARGUMENT/);
      const status = parseMcpToolPayload(await tools.status({}));
      assert.equal(status.isError, false);
      const mounts = status.payload.mounts as Array<{ imageId: string }>;
      assert.equal(mounts.length, 4);
      assert.deepEqual(mounts.map((m) => m.imageId).sort(), [
        'query-only-policy',
        'refund-policy',
        'restricted-hr',
        'security-runbook',
      ]);
    }
  );

  let refundVerifiedBundlePath = '';
  let refundCoordinate = {
    imageId: '',
    objectId: '',
    stateRoot: '',
    start: 0,
    end: 0,
  };
  let refundExcerpt = '';

  await t.test(
    'verified answer flow replays caller-redacted receipt and matches knolo receipt cite pin',
    async () => {
      const result = await knoloVerifiedAnswerFlow({
        question: 'enterprise refunds',
        imageId: 'refund-policy',
      });
      assert.equal(result.status, 'verified');
      assert.match(result.excerpt, /Annual enterprise refunds/);
      assert.equal(result.verifyReport.ok, true);
      assert.equal(result.verifyReport.redactedCaller, true);
      assert.equal(result.verifyReport.decision, 'allow');
      assert.equal(result.verifyReport.integrity, 'record-and-replay');
      assert.equal(
        result.verifyReport.byteSha256,
        workspace.packs.refundPolicy.sha256
      );
      assert.equal(
        result.verifyReport.stateRoot,
        workspace.packs.refundPolicy.stateRoot
      );
      const rawBundle = await readFile(result.bundlePath);
      assert.equal(result.citation.version, 'knolo-verified-answer-v1');
      assert.equal(
        result.citation.bundleSha256,
        `sha256-${sha256Hex(rawBundle)}`
      );
      assert.equal(
        result.citation.pack.byteSha256,
        workspace.packs.refundPolicy.sha256
      );
      assert.equal(
        result.citation.pack.stateRoot,
        workspace.packs.refundPolicy.stateRoot
      );
      assert.equal(result.disclaimer, RECEIPT_INTEGRITY_DISCLAIMER);

      refundVerifiedBundlePath = result.bundlePath;
      refundCoordinate = result.coordinate;
      refundExcerpt = result.excerpt;
    }
  );

  await t.test(
    'independently verifies queries against a second mounted pinned .v5 pack',
    async () => {
      const result = await knoloVerifiedAnswerFlow({
        question: 'hardware security keys rotate',
        imageId: 'security-runbook',
      });
      assert.equal(result.status, 'verified');
      assert.match(result.excerpt, /rotate every 90 days/);
      assert.equal(
        result.verifyReport.byteSha256,
        workspace.packs.securityRunbook.sha256
      );
      assert.equal(
        result.verifyReport.stateRoot,
        workspace.packs.securityRunbook.stateRoot
      );
      assert.notEqual(
        result.verifyReport.byteSha256,
        workspace.packs.refundPolicy.sha256
      );
    }
  );

  await t.test(
    'abstains fail-closed with POLICY_DENIED on a deny-all mounted pack',
    async () => {
      const result = await knoloVerifiedAnswerFlow({
        question: 'executive compensation',
        imageId: 'restricted-hr',
      });
      assert.equal(result.status, 'abstain');
      assert.equal(result.reason, 'POLICY_DENIED');
    }
  );

  await t.test(
    'abstains fail-closed with POLICY_DENIED when search is allowed but knolo_get readback is denied',
    async () => {
      const result = await knoloVerifiedAnswerFlow({
        question: 'audit escalation tickets',
        imageId: 'query-only-policy',
      });
      assert.equal(result.status, 'abstain');
      assert.equal(result.reason, 'POLICY_DENIED');
    }
  );

  await t.test(
    'abstains fail-closed with NO_VERIFIED_EVIDENCE when a valid search returns zero hits',
    async () => {
      const result = await knoloVerifiedAnswerFlow({
        question: 'nonexistent quantum zebra',
        imageId: 'refund-policy',
      });
      assert.equal(result.status, 'abstain');
      assert.equal(result.reason, 'NO_VERIFIED_EVIDENCE');
    }
  );

  await t.test(
    'abstains fail-closed with NO_VERIFIED_EVIDENCE even when a valid zero-hit receipt bundle passes knolo receipt verify',
    async () => {
      const zeroSearch = parseMcpToolPayload(
        await tools.search({
          query: 'nonexistent quantum zebra',
          imageIds: ['refund-policy'],
          limit: 3,
        })
      );
      assert.equal(zeroSearch.isError, false);
      const receipts = zeroSearch.payload.receipts as Array<{
        receiptId: string;
      }>;
      const receiptId = receipts[0]?.receiptId ?? '';
      assert.match(receiptId, /^qr_[a-f0-9]{24}$/);

      const zeroBundlePath = path.join(
        workspace.rootDir,
        'zero-hit.bundle.json'
      );
      const exp = await exportReceiptBundle({
        receiptId,
        configPath: workspace.configPath,
        outPath: zeroBundlePath,
        redact: true,
      });
      assert.equal(exp.ok, true);

      // Confirm CLI receipt verify itself succeeds on the zero-hit bundle.
      const cliVerify = await runKnoloCli([
        'receipt',
        'verify',
        zeroBundlePath,
        '--pack',
        workspace.packs.refundPolicy.imagePath,
      ]);
      assert.equal(cliVerify.ok, true);
      if (cliVerify.ok) {
        const parsed = JSON.parse(cliVerify.stdout) as { ok: boolean };
        assert.equal(parsed.ok, true);
      }

      // Host gate must still abstain because zero evidence was returned.
      const gateResult = await knoloVerifyReceiptFlow({
        bundlePath: zeroBundlePath,
        packPath: workspace.packs.refundPolicy.imagePath,
        expectedPack: {
          sha256: workspace.packs.refundPolicy.sha256,
          stateRoot: workspace.packs.refundPolicy.stateRoot,
        },
        expectedQuery: 'nonexistent quantum zebra',
      });
      assert.equal(gateResult.status, 'abstain');
      assert.equal(gateResult.reason, 'NO_VERIFIED_EVIDENCE');
    }
  );

  await t.test(
    'abstains fail-closed with MOUNT_UNVERIFIED for an unknown mount id',
    async () => {
      const result = await knoloVerifiedAnswerFlow({
        question: 'enterprise refunds',
        imageId: 'not-configured-pack',
      });
      assert.equal(result.status, 'abstain');
      assert.equal(result.reason, 'MOUNT_UNVERIFIED');
    }
  );

  await t.test(
    'abstains fail-closed with RECEIPT_MISSING when the receipt bundle file does not exist',
    async () => {
      const result = await knoloVerifyReceiptFlow({
        bundlePath: path.join(workspace.rootDir, 'missing.bundle.json'),
        packPath: workspace.packs.refundPolicy.imagePath,
        expectedQuery: 'enterprise refunds',
      });
      assert.equal(result.status, 'abstain');
      assert.equal(result.reason, 'RECEIPT_MISSING');
    }
  );

  await t.test(
    'abstains fail-closed with RECEIPT_VERIFY_FAILED on a malformed JSON bundle file',
    async () => {
      const malformedPath = path.join(
        workspace.rootDir,
        'malformed.bundle.json'
      );
      await writeFile(malformedPath, '{not-valid-json');
      const result = await knoloVerifyReceiptFlow({
        bundlePath: malformedPath,
        packPath: workspace.packs.refundPolicy.imagePath,
        expectedQuery: 'enterprise refunds',
      });
      assert.equal(result.status, 'abstain');
      assert.equal(result.reason, 'RECEIPT_VERIFY_FAILED');
    }
  );

  await t.test(
    'abstains fail-closed with RECEIPT_VERIFY_FAILED on a tampered receipt bundle',
    async () => {
      const tamperedPath = path.join(
        workspace.rootDir,
        'tampered-query.bundle.json'
      );
      const parsed = JSON.parse(
        await readFile(refundVerifiedBundlePath, 'utf8')
      ) as { receipt: { query: string } };
      parsed.receipt.query = 'forged unrelated billing question';
      await writeFile(tamperedPath, `${JSON.stringify(parsed, null, 2)}\n`);

      const result = await knoloVerifyReceiptFlow({
        bundlePath: tamperedPath,
        packPath: workspace.packs.refundPolicy.imagePath,
        expectedQuery: 'forged unrelated billing question',
      });
      assert.equal(result.status, 'abstain');
      assert.equal(result.reason, 'RECEIPT_VERIFY_FAILED');
    }
  );

  await t.test(
    'abstains fail-closed with RECEIPT_VERIFY_FAILED on a 1-byte tampered .v5 pack',
    async () => {
      const tamperedPackPath = path.join(
        workspace.rootDir,
        'refund-tampered-byte.v5'
      );
      const bytes = Buffer.from(
        await readFile(workspace.packs.refundPolicy.imagePath)
      );
      bytes[bytes.length - 1] = (bytes[bytes.length - 1] ?? 0) ^ 0xff;
      await writeFile(tamperedPackPath, bytes);

      const result = await knoloVerifyReceiptFlow({
        bundlePath: refundVerifiedBundlePath,
        packPath: tamperedPackPath,
        expectedQuery: 'enterprise refunds',
      });
      assert.equal(result.status, 'abstain');
      assert.equal(result.reason, 'RECEIPT_VERIFY_FAILED');
    }
  );

  await t.test(
    'abstains fail-closed when a valid receipt from Pack A is presented for Pack B (both wrong pack file and wrong expected pin)',
    async () => {
      const wrongPackFile = await knoloVerifyReceiptFlow({
        bundlePath: refundVerifiedBundlePath,
        packPath: workspace.packs.securityRunbook.imagePath,
        expectedPack: {
          sha256: workspace.packs.securityRunbook.sha256,
          stateRoot: workspace.packs.securityRunbook.stateRoot,
        },
        expectedQuery: 'enterprise refunds',
      });
      assert.equal(wrongPackFile.status, 'abstain');
      assert.equal(wrongPackFile.reason, 'RECEIPT_VERIFY_FAILED');

      const wrongExpectedPin = await knoloVerifyReceiptFlow({
        bundlePath: refundVerifiedBundlePath,
        packPath: workspace.packs.refundPolicy.imagePath,
        expectedPack: {
          sha256: workspace.packs.securityRunbook.sha256,
          stateRoot: workspace.packs.securityRunbook.stateRoot,
        },
        expectedQuery: 'enterprise refunds',
      });
      assert.equal(wrongExpectedPin.status, 'abstain');
      assert.equal(wrongExpectedPin.reason, 'PACK_MISMATCH');
    }
  );

  await t.test(
    'abstains fail-closed with QUERY_MISMATCH when a valid receipt for Question X is reused for Question Y',
    async () => {
      const result = await knoloVerifyReceiptFlow({
        bundlePath: refundVerifiedBundlePath,
        packPath: workspace.packs.refundPolicy.imagePath,
        expectedPack: {
          sha256: workspace.packs.refundPolicy.sha256,
          stateRoot: workspace.packs.refundPolicy.stateRoot,
        },
        expectedQuery: 'monthly prorated cancellation',
      });
      assert.equal(result.status, 'abstain');
      assert.equal(result.reason, 'QUERY_MISMATCH');
    }
  );

  await t.test(
    'abstains fail-closed with EVIDENCE_NOT_IN_RECEIPT when claimed span or excerpt disagrees with verified receipt',
    async () => {
      const wrongSpan = await knoloVerifyReceiptFlow({
        bundlePath: refundVerifiedBundlePath,
        packPath: workspace.packs.refundPolicy.imagePath,
        expectedPack: {
          sha256: workspace.packs.refundPolicy.sha256,
          stateRoot: workspace.packs.refundPolicy.stateRoot,
        },
        expectedQuery: 'enterprise refunds',
        expectedHit: {
          objectId: refundCoordinate.objectId,
          start: refundCoordinate.start,
          end: refundCoordinate.end + 1,
        },
      });
      assert.equal(wrongSpan.status, 'abstain');
      assert.equal(wrongSpan.reason, 'EVIDENCE_NOT_IN_RECEIPT');

      const wrongExcerpt = await verifyReceiptBundleAndCite({
        bundlePath: refundVerifiedBundlePath,
        packPath: workspace.packs.refundPolicy.imagePath,
        expectedPack: {
          sha256: workspace.packs.refundPolicy.sha256,
          stateRoot: workspace.packs.refundPolicy.stateRoot,
        },
        expectedQuery: 'enterprise refunds',
        expectedHit: {
          objectId: refundCoordinate.objectId,
          start: refundCoordinate.start,
          end: refundCoordinate.end,
        },
        expectedExcerpt: refundExcerpt.replace('30 days', '90 days'),
        readbackExcerpt: refundExcerpt,
      });
      assert.equal(wrongExcerpt.status, 'abstain');
      assert.equal(wrongExcerpt.reason, 'EVIDENCE_NOT_IN_RECEIPT');
    }
  );

  await t.test(
    'abstains fail-closed with CALLER_NOT_REDACTED when caller redaction is required on an unredacted bundle',
    async () => {
      const unredactedAttempt = await knoloVerifiedAnswerFlow({
        question: 'enterprise refunds',
        imageId: 'refund-policy',
        redactCaller: false,
        requireRedactedCaller: true,
      });
      assert.equal(unredactedAttempt.status, 'abstain');
      assert.equal(unredactedAttempt.reason, 'CALLER_NOT_REDACTED');
    }
  );
});

test('Firebase Genkit host abstains fail-closed with MOUNT_UNVERIFIED when a mounted .v5 image is tampered on disk at runtime', async (t) => {
  const workspace = await createMultiPackFixtureWorkspace(
    'knolo-genkit-live-tamper-'
  );
  const ai = genkit({});
  const host = createKnoloMcpHost({ configPath: workspace.configPath });
  t.after(async () => {
    await host.close();
    await rm(workspace.rootDir, { recursive: true, force: true });
  });

  const tools = await discoverKnoloTools(ai, host);
  const { knoloVerifiedAnswerFlow } = createVerifiedKnoloFlows({
    ai,
    tools,
    configPath: workspace.configPath,
    bundleOutDir: path.join(workspace.rootDir, 'bundles'),
  });

  const beforeTamper = await knoloVerifiedAnswerFlow({
    question: 'enterprise refunds',
    imageId: 'refund-policy',
  });
  assert.equal(beforeTamper.status, 'verified');

  // Flip 1 byte in the mounted image on disk while the MCP server is running.
  const bytes = Buffer.from(
    await readFile(workspace.packs.refundPolicy.imagePath)
  );
  bytes[bytes.length - 1] = (bytes[bytes.length - 1] ?? 0) ^ 0xff;
  await writeFile(workspace.packs.refundPolicy.imagePath, bytes);

  const afterTamper = await knoloVerifiedAnswerFlow({
    question: 'enterprise refunds',
    imageId: 'refund-policy',
  });
  assert.equal(afterTamper.status, 'abstain');
  assert.equal(afterTamper.reason, 'MOUNT_UNVERIFIED');
});

test('Firebase Genkit host abstains with AUDIT_UNAVAILABLE when auditDir is unwritable', async (t) => {
  const workspace = await createMultiPackFixtureWorkspace(
    'knolo-genkit-audit-blocked-'
  );
  const blocker = path.join(workspace.rootDir, 'not-a-directory');
  await writeFile(blocker, 'blocked');

  const cfg = JSON.parse(await readFile(workspace.configPath, 'utf8')) as {
    auditDir: string;
  };
  cfg.auditDir = path.join(blocker, 'nested-audit');
  const blockedConfigPath = path.join(
    workspace.rootDir,
    'knolo-mcp-blocked.json'
  );
  await writeFile(blockedConfigPath, `${JSON.stringify(cfg, null, 2)}\n`);

  const ai = genkit({});
  const host = createKnoloMcpHost({ configPath: blockedConfigPath });
  t.after(async () => {
    await host.close();
    await rm(workspace.rootDir, { recursive: true, force: true });
  });

  const tools = await discoverKnoloTools(ai, host);
  const { knoloVerifiedAnswerFlow } = createVerifiedKnoloFlows({
    ai,
    tools,
    configPath: blockedConfigPath,
    bundleOutDir: path.join(workspace.rootDir, 'bundles'),
  });

  const result = await knoloVerifiedAnswerFlow({
    question: 'enterprise refunds',
    imageId: 'refund-policy',
  });
  assert.equal(result.status, 'abstain');
  assert.equal(result.reason, 'AUDIT_UNAVAILABLE');
});
