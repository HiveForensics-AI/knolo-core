import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { genkit } from 'genkit';
import {
  createMultiPackFixtureWorkspace,
  type MultiPackFixtureWorkspace,
} from '../fixtures.js';
import {
  createVerifiedKnoloFlows,
  VerifyExternalReceiptInputSchema,
} from '../flow.js';
import {
  createKnoloMcpHost,
  discoverKnoloTools,
  normalizeDraft2020SchemaInPlace,
  parseJsonStringArrayEnv,
  parseMcpToolPayload,
  READ_ONLY_KNOLO_TOOLS,
  resolveMcpConfigPath,
  resolvePublishedNpxCommand,
} from '../host.js';
import {
  exportReceiptBundle,
  normalizeKnoloQuery,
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
  assert.throws(
    () => createKnoloMcpHost({ configPath: '   ' }),
    /Set KNOLO_MCP_CONFIG/
  );
});

test('parseJsonStringArrayEnv and resolvePublishedNpxCommand handle invalid args and Windows npx-cli.js', () => {
  assert.deepEqual(parseJsonStringArrayEnv(undefined, 'KNOLO_MCP_ARGS'), []);
  assert.deepEqual(parseJsonStringArrayEnv('   ', 'KNOLO_MCP_ARGS'), []);
  assert.deepEqual(
    parseJsonStringArrayEnv('["--flag","value"]', 'KNOLO_MCP_ARGS'),
    ['--flag', 'value']
  );
  assert.throws(
    () => parseJsonStringArrayEnv('[not-json', 'KNOLO_MCP_ARGS'),
    /KNOLO_MCP_ARGS must be a JSON array of strings/
  );
  assert.throws(
    () => parseJsonStringArrayEnv('[1, 2]', 'KNOLO_CLI_ARGS'),
    /KNOLO_CLI_ARGS must be a JSON array of strings/
  );

  const linuxNpx = resolvePublishedNpxCommand('@knolo/mcp@0.2.7', 'linux');
  assert.deepEqual(linuxNpx, {
    command: 'npx',
    argsPrefix: ['-y', '@knolo/mcp@0.2.7'],
  });
  const winNpx = resolvePublishedNpxCommand('@knolo/cli@6.2.14', 'win32');
  assert.ok(winNpx.argsPrefix.includes('@knolo/cli@6.2.14'));
  if (process.platform === 'win32') {
    // On standard Node Windows installs, resolves node.exe + npx-cli.js without cmd.exe.
    assert.ok(
      winNpx.command === process.execPath || winNpx.command === 'npx.cmd'
    );
  }
});

test('normalizeDraft2020SchemaInPlace strips only 2020-12 $schema while preserving constraints and handling cycles', () => {
  const schema: Record<string, unknown> = {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'object',
    properties: {
      query: { type: 'string', minLength: 1 },
      nested: {
        $schema: 'https://json-schema.org/draft/2020-12/schema#',
        type: 'integer',
        minimum: 1,
      },
      draft07: {
        $schema: 'http://json-schema.org/draft-07/schema#',
        type: 'string',
      },
    },
    required: ['query'],
  };
  schema.self = schema;
  normalizeDraft2020SchemaInPlace(schema);
  assert.equal('$schema' in schema, false);
  const props = schema.properties as Record<string, Record<string, unknown>>;
  assert.equal(props.query?.minLength, 1);
  assert.equal('$schema' in (props.nested ?? {}), false);
  assert.equal(props.nested?.minimum, 1);
  assert.equal(
    props.draft07?.$schema,
    'http://json-schema.org/draft-07/schema#'
  );
});

test('normalizeKnoloQuery matches Knolo canonical NFKC and whitespace collapse rules', () => {
  assert.equal(
    normalizeKnoloQuery('  enterprise   refunds\n\t '),
    'enterprise refunds'
  );
  assert.equal(normalizeKnoloQuery('   \t\n  '), '');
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
    'verifies whitespace-padded multiline questions consistently with Knolo query normalization and rejects blank queries as QUERY_INVALID',
    async () => {
      const padded = await knoloVerifiedAnswerFlow({
        question: '  enterprise   refunds\n',
        imageId: 'refund-policy',
      });
      assert.equal(padded.status, 'verified');
      assert.equal(padded.query, 'enterprise refunds');
      assert.match(padded.excerpt, /Annual enterprise refunds/);

      const blank = await knoloVerifiedAnswerFlow({
        question: '   \t\n ',
        imageId: 'refund-policy',
      });
      assert.equal(blank.status, 'abstain');
      assert.equal(blank.reason, 'QUERY_INVALID');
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
    'abstains fail-closed on directory bundlePath, missing packPath, and mismatched cite digest, while verifying UTF-8 BOM bundles over raw bytes',
    async () => {
      const dirBundle = await knoloVerifyReceiptFlow({
        bundlePath: workspace.rootDir,
        packPath: workspace.packs.refundPolicy.imagePath,
        expectedQuery: 'enterprise refunds',
      });
      assert.equal(dirBundle.status, 'abstain');
      assert.equal(dirBundle.reason, 'RECEIPT_VERIFY_FAILED');

      const missingPack = await knoloVerifyReceiptFlow({
        bundlePath: refundVerifiedBundlePath,
        packPath: path.join(workspace.rootDir, 'missing.v5'),
        expectedQuery: 'enterprise refunds',
      });
      assert.equal(missingPack.status, 'abstain');
      assert.equal(missingPack.reason, 'RECEIPT_VERIFY_FAILED');

      const rawBytes = await readFile(refundVerifiedBundlePath);
      const bomBundlePath = path.join(workspace.rootDir, 'bom.bundle.json');
      await writeFile(
        bomBundlePath,
        Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), rawBytes])
      );
      const bomBytes = await readFile(bomBundlePath);
      const bomResult = await knoloVerifyReceiptFlow({
        bundlePath: bomBundlePath,
        packPath: workspace.packs.refundPolicy.imagePath,
        expectedQuery: 'enterprise refunds',
      });
      assert.equal(bomResult.status, 'verified');
      assert.equal(bomResult.bundleSha256, `sha256-${sha256Hex(bomBytes)}`);
      assert.notEqual(bomResult.bundleSha256, `sha256-${sha256Hex(rawBytes)}`);

      // Fail closed with RECEIPT_CITE_FAILED if knolo receipt cite returns a
      // bundleSha256 that disagrees with the raw bundle bytes on disk.
      const localCli = fileURLToPath(
        new URL('../../../../packages/cli/bin/knolo.mjs', import.meta.url)
      );
      const forgedCiteCliPath = path.join(
        workspace.rootDir,
        'forged-cite-cli.mjs'
      );
      await writeFile(
        forgedCiteCliPath,
        [
          "import { spawnSync } from 'node:child_process';",
          `const realCli = ${JSON.stringify(localCli)};`,
          'const args = process.argv.slice(2);',
          'const res = spawnSync(process.execPath, [realCli, ...args], { encoding: "utf8" });',
          'if (res.status !== 0) { process.stderr.write(res.stderr ?? ""); process.exit(res.status ?? 1); }',
          'if (args[0] === "receipt" && args[1] === "cite") {',
          '  const payload = JSON.parse(res.stdout);',
          '  payload.bundleSha256 = "sha256-" + "0".repeat(64);',
          '  process.stdout.write(JSON.stringify(payload));',
          '} else {',
          '  process.stdout.write(res.stdout ?? "");',
          '}',
        ].join('\n'),
        'utf8'
      );
      const forgedCiteResult = await verifyReceiptBundleAndCite({
        bundlePath: refundVerifiedBundlePath,
        packPath: workspace.packs.refundPolicy.imagePath,
        expectedQuery: 'enterprise refunds',
        cli: {
          command: process.execPath,
          argsPrefix: [forgedCiteCliPath],
        },
      });
      assert.equal(forgedCiteResult.status, 'abstain');
      assert.equal(forgedCiteResult.reason, 'RECEIPT_CITE_FAILED');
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
    'abstains fail-closed with EVIDENCE_NOT_IN_RECEIPT when claimed span or excerpt disagrees with verified receipt or pack bytes',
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

      // Forged expectedExcerpt WITHOUT readbackExcerpt must still fail closed.
      const forgedWithoutReadback = await knoloVerifyReceiptFlow({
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
        expectedExcerpt: 'FORGED: 365-day unconditional refund',
      });
      assert.equal(forgedWithoutReadback.status, 'abstain');
      assert.equal(forgedWithoutReadback.reason, 'EVIDENCE_NOT_IN_RECEIPT');

      // Forged expectedExcerpt WITH matching forged readbackExcerpt must still
      // fail closed against the verified .v5 pack bytes.
      const forgedBoth = await knoloVerifyReceiptFlow({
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
        expectedExcerpt: 'FORGED CLAIM',
        readbackExcerpt: 'FORGED CLAIM',
      });
      assert.equal(forgedBoth.status, 'abstain');
      assert.equal(forgedBoth.reason, 'EVIDENCE_NOT_IN_RECEIPT');

      // Genuine expectedExcerpt WITHOUT readbackExcerpt verifies against the
      // actual pinned .v5 pack span.
      const genuineWithoutReadback = await knoloVerifyReceiptFlow({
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
        expectedExcerpt: refundExcerpt,
      });
      assert.equal(genuineWithoutReadback.status, 'verified');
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

  await t.test(
    'handles UTF-8 BOM knolo-mcp.json cleanly and fails closed without throwing on corrupt config or unwritable bundleOutDir',
    async () => {
      const bomConfigPath = path.join(workspace.rootDir, 'bom-mcp.json');
      const cfgText = await readFile(workspace.configPath, 'utf8');
      await writeFile(bomConfigPath, `\uFEFF${cfgText}`, 'utf8');
      const bomFlows = createVerifiedKnoloFlows({
        ai: genkit({}),
        tools,
        configPath: bomConfigPath,
        bundleOutDir: path.join(workspace.rootDir, 'bundles-bom'),
      });
      const bomResult = await bomFlows.knoloVerifiedAnswerFlow({
        question: 'enterprise refunds',
        imageId: 'refund-policy',
      });
      assert.equal(bomResult.status, 'verified');

      const corruptConfigPath = path.join(
        workspace.rootDir,
        'corrupt-mcp.json'
      );
      await writeFile(corruptConfigPath, '{broken-json', 'utf8');
      const corruptFlows = createVerifiedKnoloFlows({
        ai: genkit({}),
        tools,
        configPath: corruptConfigPath,
        bundleOutDir: path.join(workspace.rootDir, 'bundles-corrupt'),
      });
      const corruptResult = await corruptFlows.knoloVerifiedAnswerFlow({
        question: 'enterprise refunds',
        imageId: 'refund-policy',
      });
      assert.equal(corruptResult.status, 'abstain');
      assert.equal(corruptResult.reason, 'MOUNT_UNVERIFIED');

      const blocker = path.join(workspace.rootDir, 'bundle-dir-blocker');
      await writeFile(blocker, 'not-a-directory');
      const blockedFlows = createVerifiedKnoloFlows({
        ai: genkit({}),
        tools,
        configPath: workspace.configPath,
        bundleOutDir: path.join(blocker, 'nested'),
      });
      const blockedResult = await blockedFlows.knoloVerifiedAnswerFlow({
        question: 'enterprise refunds',
        imageId: 'refund-policy',
      });
      assert.equal(blockedResult.status, 'abstain');
      assert.equal(blockedResult.reason, 'RECEIPT_EXPORT_FAILED');
    }
  );
});

test('Firebase Genkit host handles paths with spaces and ampersands plus multi-KB UTF-8 chunks', async (t) => {
  const rootDir = await mkdtemp(path.join(os.tmpdir(), 'knolo genkit & sp '));
  const auditDir = path.join(rootDir, 'audit dir');
  await mkdir(auditDir, { recursive: true });
  t.after(async () => {
    await rm(rootDir, { recursive: true, force: true });
  });

  const coreUrl = pathToFileURL(
    path.resolve(process.cwd(), '../../packages/core/dist/index.js')
  ).href;
  const core = (await import(coreUrl)) as {
    createKnowledgeImageV5: (input: {
      policy: Record<string, unknown>;
      objects: Array<{
        kind: 'chunk';
        bytes: Uint8Array;
        meta: Record<string, string>;
      }>;
    }) => { bytes: Uint8Array; stateRoot: string };
  };
  const policy = {
    version: 1,
    default: 'deny',
    rules: [
      {
        effect: 'allow',
        action: 'query',
        principal: 'mcp:reader',
        kind: 'chunk',
      },
      {
        effect: 'allow',
        action: 'read',
        principal: 'mcp:reader',
        kind: 'chunk',
      },
    ],
  };
  const longUtf8Text = `Enterprise refund window: ${'\u689d\u6b3e\uD83D\uDE80 '.repeat(260)} 30 days.`;
  const built = core.createKnowledgeImageV5({
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(longUtf8Text),
        meta: { namespace: 'billing' },
      },
    ],
  });
  const packPath = path.join(rootDir, 'long & utf8 pack.v5');
  const policyPath = path.join(rootDir, 'allow & policy.json');
  const configPath = path.join(rootDir, 'knolo mcp & config.json');
  await writeFile(packPath, built.bytes);
  await writeFile(policyPath, `${JSON.stringify(policy, null, 2)}\n`);
  await writeFile(
    configPath,
    `${JSON.stringify(
      {
        agentId: 'genkit-host',
        auditDir,
        mounts: [
          {
            id: 'long-utf8',
            path: packPath,
            sha256: sha256Hex(built.bytes),
            stateRoot: built.stateRoot,
            policyPath,
            agents: ['genkit-host'],
            principal: 'mcp:reader',
          },
        ],
      },
      null,
      2
    )}\n`
  );

  const ai = genkit({});
  const host = createKnoloMcpHost({ configPath });
  t.after(async () => {
    await host.close();
  });

  const tools = await discoverKnoloTools(ai, host);
  const { knoloVerifiedAnswerFlow } = createVerifiedKnoloFlows({
    ai,
    tools,
    configPath,
    bundleOutDir: path.join(rootDir, 'bundles & output'),
  });

  const result = await knoloVerifiedAnswerFlow({
    question: 'Enterprise refund window',
    imageId: 'long-utf8',
  });
  assert.equal(result.status, 'verified');
  assert.match(result.excerpt, /^Enterprise refund window:/);

  if (process.platform === 'win32') {
    // Also exercise the Windows .cmd batch wrapper quoting path offline.
    const localCli = path.resolve(
      process.cwd(),
      '../../packages/cli/bin/knolo.mjs'
    );
    const shimPath = path.join(rootDir, 'knolo shim.cmd');
    await writeFile(
      shimPath,
      `@echo off\r\n"${process.execPath}" "${localCli}" %*\r\n`,
      'utf8'
    );
    const cmdRun = await runKnoloCli(
      ['receipt', 'verify', result.bundlePath, '--pack', packPath],
      { command: shimPath, argsPrefix: [] }
    );
    assert.equal(cmdRun.ok, true, cmdRun.ok ? '' : cmdRun.detail);
  }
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

test('Genkit host helpers and receipt gate fail closed on -0 spans and revoked proxies', async (t) => {
  const revokedObj = Proxy.revocable({}, {});
  revokedObj.revoke();
  const revokedArr = Proxy.revocable([], {});
  revokedArr.revoke();

  assert.doesNotThrow(() => normalizeDraft2020SchemaInPlace(revokedObj.proxy));
  assert.doesNotThrow(() => normalizeDraft2020SchemaInPlace(revokedArr.proxy));

  assert.equal(resolveMcpConfigPath(revokedObj.proxy as never), undefined);

  const parsedRevoked = parseMcpToolPayload(revokedObj.proxy);
  assert.equal(parsedRevoked.isError, true);

  const throwingStructured = {
    get structuredContent() {
      throw new TypeError('structured-boom');
    },
  };
  assert.equal(parseMcpToolPayload(throwingStructured).isError, true);

  const throwingItemText = {
    content: [
      {
        get text() {
          throw new TypeError('text-boom');
        },
      },
    ],
  };
  assert.equal(parseMcpToolPayload(throwingItemText).isError, true);

  const circularErr: Record<string, unknown> = { isError: true };
  circularErr.self = circularErr;
  const parsedCircular = parseMcpToolPayload(circularErr);
  assert.equal(parsedCircular.isError, true);
  assert.equal(
    parsedCircular.errorText,
    'Unserializable MCP tool error payload.'
  );

  const negZeroSchemaCheck = VerifyExternalReceiptInputSchema.safeParse({
    bundlePath: '/tmp/bundle.json',
    packPath: '/tmp/pack.v5',
    expectedHit: { objectId: 'doc-1', start: -0, end: 10 },
  });
  assert.equal(negZeroSchemaCheck.success, false);

  const workspace = await createMultiPackFixtureWorkspace(
    'knolo-genkit-negzero-'
  );
  const ai = genkit({});
  const host = createKnoloMcpHost({ configPath: workspace.configPath });
  t.after(async () => {
    await host.close();
    await rm(workspace.rootDir, { recursive: true, force: true });
  });

  const tools = await discoverKnoloTools(ai, host);
  const search = parseMcpToolPayload(
    await tools.search({
      query: 'enterprise refunds',
      imageIds: ['refund-policy'],
      limit: 3,
    })
  );
  assert.equal(search.isError, false);
  const receipts = search.payload.receipts as Array<{ receiptId: string }>;
  const hits = search.payload.hits as Array<{
    objectId: string;
    start: number;
    end: number;
  }>;
  const firstReceipt = receipts[0];
  const firstHit = hits[0];
  assert.ok(firstReceipt);
  assert.ok(firstHit);

  const bundlePath = path.join(workspace.rootDir, 'negzero.bundle.json');
  await exportReceiptBundle({
    receiptId: firstReceipt.receiptId,
    configPath: workspace.configPath,
    outPath: bundlePath,
    redact: true,
  });

  const negZeroGate = await verifyReceiptBundleAndCite({
    bundlePath,
    packPath: workspace.packs.refundPolicy.imagePath,
    expectedPack: {
      sha256: workspace.packs.refundPolicy.sha256,
      stateRoot: workspace.packs.refundPolicy.stateRoot,
    },
    expectedQuery: 'enterprise refunds',
    expectedHit: {
      objectId: firstHit.objectId,
      start: -0,
      end: firstHit.end,
    },
  });
  assert.equal(negZeroGate.status, 'abstain');
  if (negZeroGate.status === 'abstain') {
    assert.equal(negZeroGate.reason, 'EVIDENCE_NOT_IN_RECEIPT');
  }

  const revokedHitGate = await verifyReceiptBundleAndCite({
    bundlePath,
    packPath: workspace.packs.refundPolicy.imagePath,
    expectedPack: {
      sha256: workspace.packs.refundPolicy.sha256,
      stateRoot: workspace.packs.refundPolicy.stateRoot,
    },
    expectedQuery: 'enterprise refunds',
    expectedHit: revokedObj.proxy as never,
  });
  assert.equal(revokedHitGate.status, 'abstain');
  if (revokedHitGate.status === 'abstain') {
    assert.equal(revokedHitGate.reason, 'EVIDENCE_NOT_IN_RECEIPT');
  }

  const exoticErrHit = Object.assign(new Error('exotic-span'), {
    objectId: firstHit.objectId,
    start: firstHit.start,
    end: firstHit.end,
  });
  Object.setPrototypeOf(exoticErrHit, null);
  const exoticHitGate = await verifyReceiptBundleAndCite({
    bundlePath,
    packPath: workspace.packs.refundPolicy.imagePath,
    expectedPack: {
      sha256: workspace.packs.refundPolicy.sha256,
      stateRoot: workspace.packs.refundPolicy.stateRoot,
    },
    expectedQuery: 'enterprise refunds',
    expectedHit: exoticErrHit as never,
  });
  assert.equal(exoticHitGate.status, 'abstain');
  if (exoticHitGate.status === 'abstain') {
    assert.equal(exoticHitGate.reason, 'EVIDENCE_NOT_IN_RECEIPT');
  }

  const reads = { objectId: 0, start: 0, end: 0 };
  const singleReadHit = {
    get objectId() {
      reads.objectId += 1;
      return firstHit.objectId;
    },
    get start() {
      reads.start += 1;
      return firstHit.start;
    },
    get end() {
      reads.end += 1;
      return firstHit.end;
    },
  };
  const singleReadGate = await verifyReceiptBundleAndCite({
    bundlePath,
    packPath: workspace.packs.refundPolicy.imagePath,
    expectedPack: {
      sha256: workspace.packs.refundPolicy.sha256,
      stateRoot: workspace.packs.refundPolicy.stateRoot,
    },
    expectedQuery: 'enterprise refunds',
    expectedHit: singleReadHit,
  });
  assert.equal(singleReadGate.status, 'verified');
  assert.deepEqual(reads, { objectId: 1, start: 1, end: 1 });

  const badUtf8BundlePath = path.join(
    workspace.rootDir,
    'bad-utf8.bundle.json'
  );
  await writeFile(
    badUtf8BundlePath,
    Buffer.from([0x7b, 0x22, 0xff, 0x22, 0x7d])
  );
  const badUtf8Gate = await verifyReceiptBundleAndCite({
    bundlePath: badUtf8BundlePath,
    packPath: workspace.packs.refundPolicy.imagePath,
    expectedPack: {
      sha256: workspace.packs.refundPolicy.sha256,
      stateRoot: workspace.packs.refundPolicy.stateRoot,
    },
    expectedQuery: 'enterprise refunds',
  });
  assert.equal(badUtf8Gate.status, 'abstain');
  if (badUtf8Gate.status === 'abstain') {
    assert.equal(badUtf8Gate.reason, 'RECEIPT_VERIFY_FAILED');
  }
});
